import { BCS_STEPS, type BcsRunRecord, type BcsStep, type RunStatus, type StepResult } from "./parse";

/**
 * ============================================================================
 * THE DATA STATUS PANEL'S VIEW (Reports > Store Performance, administrators; Pau, 15 Dec 2026)
 * ============================================================================
 *
 * Built from the stored runs (newest first) and the clock. The panel and the chat's reader both use it, so they say
 * the same thing:
 *
 *   latest        the newest run, its steps in the server's order. While it is RUNNING, a step not reported yet is
 *                 WAITING and the current step RUNNING.
 *   running       the newest run is RUNNING: how long it has been going, and `stalled` once 45 minutes pass with no
 *                 new update ("Stalled? No update since <time>").
 *   notReported   it is 9:30 PM Manila or later (until noon the next day) and no run has started since noon of that
 *                 night: "Tonight's run hasn't reported yet".
 *   recent        the last 7 runs: start, as-of date, result, and the steps that failed or warned.
 *
 * Times are ISO instants; the panel shows them in the viewer's own time zone and in Manila time. Pure.
 */

export const STALLED_AFTER_MS = 45 * 60 * 1000;
export const RECENT_RUNS = 7;
/** The run starts at 8:30 PM Manila; by 9:30 PM it should have reported. */
const REPORT_BY_MANILA_MINUTES = 21 * 60 + 30;
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface DataStatusStep extends BcsStep {
  readonly label: string;
  /** What the step does, in a line ("Downloads the stores' sales export from Domo."); null for a step this app does not know. */
  readonly does: string | null;
  /** What its result means, in plain words, with the server's note explained where it is a known one. */
  readonly meaning: string;
}

export interface DataStatusRun {
  readonly runId: string;
  readonly status: RunStatus;
  readonly reason: string | null;
  readonly asOf: string | null;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly receivedAt: string;
  readonly currentStep: string | null;
  readonly warnings: string | null;
  /** The warning codes one by one, readable ("domo_all_zeros" → "Domo all zeros"). */
  readonly warningList: readonly string[];
  /** One plain sentence or two on what happened, for the top of the tab ("The report for Dec 14, 2026 was built. …"). */
  readonly summary: string;
  readonly steps: readonly DataStatusStep[];
}

export interface DataStatusView {
  readonly latest: DataStatusRun | null;
  readonly running: { readonly elapsedMs: number; readonly stalled: boolean; readonly lastUpdateAt: string } | null;
  readonly notReported: { readonly night: "tonight" | "last night"; readonly date: string } | null;
  readonly recent: readonly {
    readonly runId: string;
    readonly startedAt: string;
    readonly asOf: string | null;
    readonly status: RunStatus;
    readonly problems: readonly { readonly label: string; readonly result: StepResult; readonly detail: string | null }[];
  }[];
}

export type StoredRun = BcsRunRecord & { readonly received_at: string };

const labelOf = (name: string) => BCS_STEPS.find((step) => step.name === name)?.label ?? name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const doesOf = (name: string): string | null => BCS_STEPS.find((step) => step.name === name)?.does ?? null;

/** The server's note on a step, explained where it is a known one. */
function noteMeaning(step: BcsStep): string {
  const detail = step.detail?.trim();
  if (!detail || /^enabled=[01]$/i.test(detail)) return "";
  if (/all[ _]?zeros?/i.test(detail)) return ` The server's note: "${detail}": the export held only zeros, so its figures may be missing (0) in the report.`;
  if (/^\d+$/.test(detail)) return ` The server's note: ${detail}${step.result === "FAIL" || step.result === "WARN" ? " (its error code)" : ""}.`;
  return ` The server's note: "${detail}".`;
}

/** A step's result in plain words. */
export function stepMeaning(step: BcsStep): string {
  const note = noteMeaning(step);
  switch (step.result) {
    case "OK":
      return `Worked.${note}`;
    case "WARN":
      return `Finished with a warning; the run carried on.${note}`;
    case "FAIL":
      return `Failed.${note}${step.log_tail ? " Its log lines are below." : " The server sent no log lines for it."}`;
    case "DISABLED":
      return step.name === "send"
        ? "Switched off on the BCS server, so nothing was uploaded to Ask Bubbles."
        : `Switched off on the BCS server, so this step was skipped.${note}`;
    case "RUNNING":
      return "Running now.";
    case "WAITING":
      return "Hasn't started yet.";
  }
}

const withMeaning = (step: BcsStep, label: string): DataStatusStep => ({ ...step, label, does: doesOf(step.name), meaning: stepMeaning(step) });

/** "domo_all_zeros revel_late" → ["Domo all zeros", "Revel late"]; a masked code is left out. */
export function warningList(warnings: string | null): string[] {
  if (!warnings) return [];
  return warnings
    .split(/[\s,;]+/)
    // A code masked before it was saved can't be shown; listing a placeholder for it only confused (Pau, 15 Dec 2026).
    .filter((code) => code && !code.includes("[masked]"))
    .map((code) => code.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase()));
}

const fmtDay = (date: string | null) =>
  date ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)) : null;

/** What happened, in a sentence or two. */
export function runSummary(run: { status: RunStatus; asOf: string | null; reason: string | null; steps: readonly DataStatusStep[] }): string {
  const day = fmtDay(run.asOf);
  const report = day ? `the report for ${day}` : "the report";
  const label = (step: DataStatusStep) => `${step.label}${step.detail && !/^enabled=/i.test(step.detail) ? ` (${step.detail})` : ""}`;
  const warned = run.steps.filter((step) => step.result === "WARN");
  const failed = run.steps.filter((step) => step.result === "FAIL");
  const send = run.steps.find((step) => step.name === "send");
  if (run.status === "RUNNING") {
    const current = run.steps.find((step) => step.result === "RUNNING");
    const done = run.steps.filter((step) => step.result !== "WAITING" && step.result !== "RUNNING").length;
    return `Building ${report} now${current ? `: ${current.label}` : ""} (${done} of ${run.steps.length} steps done).`;
  }
  const parts: string[] = [];
  if (run.status === "PASS") {
    parts.push(`${report.replace(/^t/, "T")} was built.`);
    if (send?.result === "DISABLED") parts.push("It was not sent to Ask Bubbles: the upload is switched off on the BCS server.");
    else if (send?.result === "OK") parts.push("It was sent to Ask Bubbles.");
  } else {
    parts.push(`The run failed${failed[0] ? ` at ${label(failed[0])}` : ""}${run.reason ? `: ${run.reason}` : ""}.`);
    parts.push(`${report.replace(/^t/, "T")} may be missing or incomplete.`);
    if (failed.length > 1) parts.push(`Also failed: ${failed.slice(1).map(label).join(", ")}.`);
  }
  if (warned.length > 0) parts.push(`${warned.length === 1 ? "1 warning" : `${warned.length} warnings`}: ${warned.map(label).join(", ")}.`);
  return parts.join(" ");
}

function stepsForView(run: StoredRun): DataStatusStep[] {
  const reported = new Map(run.steps.map((step) => [step.name, step]));
  const out: DataStatusStep[] = [];
  const running = run.status === "RUNNING";
  for (const known of BCS_STEPS) {
    const step = reported.get(known.name);
    reported.delete(known.name);
    if (step) {
      const isCurrent = running && run.current_step === known.name && step.result === "WAITING";
      out.push(withMeaning({ ...step, result: isCurrent ? "RUNNING" : step.result }, known.label));
    } else if (running) {
      out.push(
        withMeaning(
          { name: known.name, result: run.current_step === known.name ? "RUNNING" : "WAITING", detail: null, started_at: null, finished_at: null, log_tail: null },
          known.label,
        ),
      );
    }
  }
  // Steps the server added that this app does not know yet: shown after the known ones, never dropped.
  for (const step of reported.values()) out.push(withMeaning(step, labelOf(step.name)));
  return out;
}

function toRun(run: StoredRun): DataStatusRun {
  const steps = stepsForView(run);
  return {
    runId: run.run_id,
    status: run.status,
    reason: run.reason,
    asOf: run.asof_date,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    receivedAt: run.received_at,
    currentStep: run.current_step,
    warnings: run.warnings,
    warningList: warningList(run.warnings),
    summary: runSummary({ status: run.status, asOf: run.asof_date, reason: run.reason, steps }),
    steps,
  };
}

/** The Manila calendar date and minute of the day of an instant. */
function manila(instant: Date): { date: string; minutes: number } {
  const shifted = new Date(instant.getTime() + MANILA_OFFSET_MS);
  return { date: shifted.toISOString().slice(0, 10), minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() };
}

/** Noon Manila on a Manila date, as an instant. */
const manilaNoon = (date: string) => new Date(`${date}T12:00:00+08:00`).getTime();

function notReported(runs: readonly StoredRun[], now: Date): DataStatusView["notReported"] {
  const { date, minutes } = manila(now);
  let night: string;
  let which: "tonight" | "last night";
  if (minutes >= REPORT_BY_MANILA_MINUTES) {
    night = date;
    which = "tonight";
  } else if (minutes < 12 * 60) {
    night = manila(new Date(now.getTime() - 24 * 60 * 60 * 1000)).date;
    which = "last night";
  } else {
    return null;
  }
  const since = manilaNoon(night);
  const arrived = runs.some((run) => Date.parse(run.started_at) >= since || Date.parse(run.received_at) >= since);
  return arrived ? null : { night: which, date: night };
}

export function buildDataStatusView(runs: readonly StoredRun[], now: Date): DataStatusView {
  const sorted = [...runs].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at) || Date.parse(b.received_at) - Date.parse(a.received_at));
  const newest = sorted[0];
  const latest = newest ? toRun(newest) : null;
  const running =
    newest && newest.status === "RUNNING"
      ? {
          elapsedMs: Math.max(0, now.getTime() - Date.parse(newest.started_at)),
          stalled: now.getTime() - Date.parse(newest.received_at) > STALLED_AFTER_MS,
          lastUpdateAt: newest.received_at,
        }
      : null;
  return {
    latest,
    running,
    notReported: notReported(sorted, now),
    recent: sorted.slice(0, RECENT_RUNS).map((run) => ({
      runId: run.run_id,
      startedAt: run.started_at,
      asOf: run.asof_date,
      status: run.status,
      problems: run.steps
        .filter((step) => step.result === "FAIL" || step.result === "WARN")
        .map((step) => ({ label: labelOf(step.name), result: step.result, detail: step.detail })),
    })),
  };
}

/** "1 h 5 min", "12 min", "under a minute". */
export function fmtElapsed(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

/** An instant in Manila time, "Dec 15, 5:19 PM PHT". */
export function fmtManila(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return `${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(date)} PHT`;
}

/**
 * The panel's data status as the chat's reader hands it to an administrator: the same facts, already in words, Manila
 * times. Log tails are left out (they are for reading on the page); a failed step's detail is kept.
 */
export function dataStatusForModel(view: DataStatusView, now: Date): Record<string, unknown> {
  if (!view.latest) {
    return { nightly_run: "No status received yet from the BCS reporting server. Say so plainly." };
  }
  const run = view.latest;
  return {
    panel: "Reports > Store Performance > Data status (administrators only)",
    latest_run: {
      summary: run.summary,
      run_id: run.runId,
      result: run.status === "RUNNING" ? (view.running?.stalled ? `RUNNING, stalled? no update since ${fmtManila(view.running.lastUpdateAt)}` : "RUNNING now") : run.status,
      ...(run.reason ? { reason: run.reason } : {}),
      as_of_business_date: run.asOf ?? "not reported",
      started: fmtManila(run.startedAt),
      ...(run.finishedAt ? { finished: fmtManila(run.finishedAt) } : {}),
      ...(view.running ? { running_for: fmtElapsed(view.running.elapsedMs), current_step: run.steps.find((step) => step.result === "RUNNING")?.label ?? "not reported" } : {}),
      status_last_received: fmtManila(run.receivedAt),
      steps: run.steps.map((step) => `${step.label}: ${step.result}${step.detail ? ` (${step.detail})` : ""}: ${step.meaning}`),
      ...(run.warnings ? { warnings: run.warnings } : {}),
    },
    ...(view.notReported ? { not_reported: `${view.notReported.night === "tonight" ? "Tonight's" : "Last night's"} run (${view.notReported.date}) hasn't reported yet.` } : {}),
    last_runs: view.recent.map((entry) => ({
      started: fmtManila(entry.startedAt),
      as_of: entry.asOf ?? "not reported",
      result: entry.status,
      failed_or_warned: entry.problems.length > 0 ? entry.problems.map((problem) => `${problem.label} ${problem.result}${problem.detail ? `(${problem.detail})` : ""}`).join(", ") : "none",
    })),
    checked_at: fmtManila(now.toISOString()),
  };
}
