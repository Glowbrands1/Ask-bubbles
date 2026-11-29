import type { OpsAlertEvent } from "./alerts";

/**
 * ============================================================================
 * THE SCHEDULED JOBS THAT USED TO FAIL WITH NOBODY TOLD (audit, 29 Nov 2026)
 * ============================================================================
 *
 * Owner, 29 Nov 2026: "make sure we see problem first before manager see it". The ops alert (`./alerts.ts`) covered
 * the Woven knowledge sync, the Woven access apply step and the HR-approval reminders. Every other scheduled job in
 * `vercel.json` could fail, or half-fail, and answer 200 (or a status code nobody reads), so a manager was the first
 * to notice: stale Google reviews, no follow-up bell, a new hire never invited, a Woven directory that stopped
 * updating (and with it, a terminated employee who keeps their sign-in).
 *
 * Each function here reads one job's outcome and returns the ops alerts it calls for, or none. They are pure, so the
 * cron routes stay thin and each rule has its own test (`cron-alerts.test.ts`). The details are CODES AND COUNTS ONLY,
 * never a name, an email or a review, and a repeat of the same failure has the same detail, so `notifyOps` rings the
 * owner at most once a day for it.
 */

// ---- Google reviews (hourly) ------------------------------------------------------------------------------------

export const GOOGLE_REVIEWS_HREF = "/admin/integrations/google-reviews";

export interface GoogleReviewsRun {
  status: string;
  code: string | null;
  missing?: string[];
  storesTotal: number;
  stores: { read: boolean; complete: boolean; failure: string | null }[];
}

export function googleReviewsRunAlert(outcome: GoogleReviewsRun): OpsAlertEvent | null {
  switch (outcome.status) {
    case "succeeded":
    case "disabled":
    case "busy":
      return null;
    case "partial": {
      const short = outcome.stores.filter((s) => !s.read || !s.complete || s.failure);
      const codes = [...new Set(short.map((s) => s.failure).filter((c): c is string => !!c))].sort();
      const why = [outcome.code, ...codes].filter(Boolean).join(", ") || "incomplete";
      return {
        kind: "google_reviews_sync_partial",
        title: "Google reviews: some stores were not refreshed",
        detail: `The scheduled Google reviews sync did not fully read ${short.length} of ${outcome.storesTotal} stores (${why}). Their reviews and ratings on screen and in the chat may be out of date.`,
        href: GOOGLE_REVIEWS_HREF,
      };
    }
    case "not_configured":
      return {
        kind: "google_reviews_not_configured",
        title: "Google reviews: the scheduled sync is not configured",
        detail: `The scheduled Google reviews sync is on but cannot run: missing ${[...(outcome.missing ?? [])].sort().join(", ") || "settings"}.`,
        href: GOOGLE_REVIEWS_HREF,
      };
    default:
      if (outcome.code === "authorization_expired" || outcome.code === "not_connected") {
        return {
          kind: "google_reviews_auth_expired",
          title: "Google reviews: reconnect the Google account",
          detail: `Google no longer accepts the saved connection (${outcome.code}). No store's reviews are refreshed until the account is reconnected.`,
          href: GOOGLE_REVIEWS_HREF,
        };
      }
      return {
        kind: "google_reviews_sync_failed",
        title: "Google reviews: the scheduled sync failed",
        detail: `The scheduled Google reviews sync ended ${outcome.status} (${outcome.code ?? "unknown"}). No store's reviews were refreshed.`,
        href: GOOGLE_REVIEWS_HREF,
      };
  }
}

// ---- Woven employees (twice a day) ------------------------------------------------------------------------------

export const WOVEN_EMPLOYEES_HREF = "/admin/integrations/woven";

type StepOutcome = { status: string; code?: string; failed?: number; webhookFailed?: number };

export interface WovenEmployeeRun {
  sync: { status: string; code?: string };
  accountLinks: StepOutcome;
  positionSync: StepOutcome;
  newHireNotices: StepOutcome;
}

/** Off codes that mean "switched off on purpose", not a failure. */
const STEP_OFF_ON_PURPOSE = new Set([undefined, "", "new_hire_invites_off"]);

function stepProblem(step: StepOutcome): string | null {
  if (step.status === "off") return STEP_OFF_ON_PURPOSE.has(step.code) ? null : (step.code ?? null);
  if (step.status === "blocked" || step.status === "failed") return step.code ?? step.status;
  if (step.status === "completed") {
    const failed = (step.failed ?? 0) + (step.webhookFailed ?? 0);
    return failed > 0 ? `${failed}_failed` : null;
  }
  return null;
}

export function wovenEmployeeRunAlerts(run: WovenEmployeeRun): OpsAlertEvent[] {
  const { sync } = run;
  if (sync.status === "rejected" || sync.status === "failed" || sync.status === "not_configured" || sync.status === "writes_disabled") {
    return [
      {
        kind: "woven_directory_sync_failed",
        title: "Woven employees: the scheduled directory sync did not run through",
        detail:
          `The scheduled Woven directory sync ended ${sync.status} (${sync.code ?? "no code"}). ` +
          "Nothing after it ran: terminated sign-ins, account links, position changes and hire notices wait for the next good run.",
        href: WOVEN_EMPLOYEES_HREF,
      },
    ];
  }
  if (sync.status !== "succeeded") return [];
  const steps: [string, StepOutcome][] = [
    ["account_links", run.accountLinks],
    ["position_sync", run.positionSync],
    ["new_hire_notices", run.newHireNotices],
  ];
  const problems = steps.map(([name, step]) => [name, stepProblem(step)] as const).filter(([, problem]) => problem);
  if (problems.length === 0) return [];
  return [
    {
      kind: "woven_employee_steps_failed",
      title: "Woven employees: a step after the directory sync failed",
      detail: `The directory sync succeeded, but: ${problems.map(([name, problem]) => `${name} ${problem}`).join("; ")}.`,
      href: WOVEN_EMPLOYEES_HREF,
    },
  ];
}

// ---- New-hire invitations (hourly) ------------------------------------------------------------------------------

export function newHireInvitesAlert(outcome: StepOutcome & { stoppedBy?: string | null }): OpsAlertEvent | null {
  const problem = stepProblem(outcome);
  if (!problem) return null;
  return {
    kind: "new_hire_invites_stalled",
    title: "New-hire invitations: the scheduled run did not invite everyone",
    detail: `The scheduled new-hire invitation run ended ${outcome.status} (${problem}). New hires it did not reach have no sign-in yet.`,
    href: WOVEN_EMPLOYEES_HREF,
  };
}

// ---- Corrective Action follow-up notices (daily) ----------------------------------------------------------------

export interface FollowUpRun {
  due: number;
  overdue: number;
  noRecipient: number;
  recipientUnread: number;
}

export function followUpNoticesAlert(outcome: FollowUpRun): OpsAlertEvent | null {
  const parts = [
    outcome.recipientUnread > 0 ? `${outcome.recipientUnread} whose manager could not be read` : null,
    outcome.noRecipient > 0 ? `${outcome.noRecipient} with no one to tell` : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return {
    kind: "form_follow_up_notices_missed",
    title: "Follow-up notices: some managers were not reminded",
    detail: `Today's Corrective Action follow-up run could not ring every manager: ${parts.join(", ")}.`,
    href: "/forms/monitoring",
  };
}

// ---- Any scheduled job that threw --------------------------------------------------------------------------------

/** A cron route's own code threw: the job is named, the error by its class name only (a message may carry data). */
export function cronThrewAlert(job: string, error: unknown): OpsAlertEvent {
  const name = error instanceof Error ? error.name || "Error" : typeof error;
  return {
    kind: "cron_job_threw",
    title: "A scheduled job stopped with an error",
    detail: `The scheduled job ${job} stopped with an unhandled ${name}. It answered 500 and did nothing more this run.`,
    href: null,
  };
}
