import { expect, vi } from "vitest";

import { latestIncidentDateEnabled } from "@/lib/config/chat-quality-flags";

import { STAFF, WEST_DODGE, type DirectoryRow, type ReplayCase, type ReplayContext } from "./cases";

/**
 * ============================================================================
 * SHIFT DATES GIVEN IN A CA REQUEST REACH THE OBSERVATION (ported from the sibling app: QA's live test there, 8 Nov 2026)
 * ============================================================================
 *
 * The manager's words (the name invented and on no directory): "make me CA for Rhea failing to complete shifts" →
 * "Is this for **Rhea Calloway**? Tell me if that should change." → "make me CA for Rhea Calloway failing to complete
 * shifts 11/7 and 11/8" (also "… not showing up to her shifts on 11/7 and 11/8" and "Rhea Calloway 11/7 and 11/8").
 * There the card cited Attendance, but its Observation was "failing to complete shifts": 11/7 and 11/8 were lost, and no date
 * question was asked. The same code here: the card had no Issue at all, and no date question.
 * FIRST_NAME_ANSWER_KEEPS_ACCOUNT_ENABLED (`ai/first-name-suggest.ts`): the answer that names the person in full keeps
 * what it says besides the name. SHIFT_ACCOUNT_IS_INCIDENT_ENABLED (`forms/corrective-action-intake.ts`): "<name> not
 * showing up to her shifts on …" is an account.
 */
const RHEA: DirectoryRow = {
  id: "e-rhea-calloway",
  firstName: "Rhea",
  lastName: "Calloway",
  preferredFirstName: null,
  employmentStatus: "active",
  locationIds: ["loc-264"],
  positionName: "Team Member Part Time",
};
const T1 = "make me CA for Rhea failing to complete shifts";
const FIX = ["FIRST_NAME_ANSWER_KEEPS_ACCOUNT_ENABLED", "SHIFT_ACCOUNT_IS_INCIDENT_ENABLED"];
const REPORT = "Ported from the sibling app: QA's live test there, 8 Nov 2026";
const LOST = { open: "the card has no Issue: 11/7 and 11/8 are lost and no date question is asked" };

/** This app's card reply gives the account as its "**Issue:**" (`forms/incident-issue.ts`), before " · **Store:**". */
function observation(content: string): string {
  return /\*\*Issue:\*\*\s*([^\n·]*)/.exec(content)?.[1] ?? "";
}

async function told(t: ReplayContext, answer: string) {
  vi.setSystemTime(new Date("2026-11-08T15:00:00Z"));
  t.directory([...STAFF, RHEA]);
  t.as("location_manager", WEST_DODGE);
  const thread = t.thread();
  const asked = await thread.say(T1);
  expect(asked.content, "the first name is not asked about").toMatch(/Is this for \*\*Rhea Calloway\*\*\?/);
  const reply = await thread.say(answer);
  expect(thread.proposal, `no Corrective Action card:\n${reply.content}`).toMatchObject({ templateKey: "dpoa", employeeName: "Rhea Calloway" });
  expect(observation(reply.content), `the shift dates are lost:\n${reply.content}`).toMatch(/11\/7 and 11\/8/);
  /*
   * LATEST_INCIDENT_DATE_ENABLED (owner, 29 Nov 2026): several dates are no longer a question, on purpose; the card is
   * dated with the latest (11/8) instead. Off, the question is asked, as this case was written for.
   */
  if (latestIncidentDateEnabled()) {
    expect(reply.content, `the date is still asked about:\n${reply.content}`).not.toMatch(/Which date goes on the form\?/);
    expect((thread.proposal as { formDate?: string | null } | null)?.formDate ?? null, "the card is not dated 11/8, the latest date").toBe("2026-11-08");
  } else {
    expect(reply.content, `no date question:\n${reply.content}`).toMatch(/Which date goes on the form\?/);
  }
}

export const NOV8_CA_SHIFT_DATES_KEPT_CASES: ReplayCase[] = [
  {
    id: "nov8-ca-shift-dates-request-again",
    title: "\"Is this for Rhea Calloway?\" → \"make me CA for Rhea Calloway failing to complete shifts 11/7 and 11/8\": the dates reach the Observation",
    report: REPORT,
    status: LOST,
    fixFlags: FIX,
    run: (t) => told(t, "make me CA for Rhea Calloway failing to complete shifts 11/7 and 11/8"),
  },
  {
    id: "nov8-ca-shift-dates-not-showing-up",
    title: "→ \"make me CA for Rhea Calloway not showing up to her shifts on 11/7 and 11/8\": the dates reach the Observation",
    report: REPORT,
    status: LOST,
    fixFlags: FIX,
    run: (t) => told(t, "make me CA for Rhea Calloway not showing up to her shifts on 11/7 and 11/8"),
  },
  {
    id: "nov8-ca-shift-dates-name-and-dates",
    title: "→ \"Rhea Calloway 11/7 and 11/8\": the dates follow the request",
    report: REPORT,
    status: LOST,
    fixFlags: FIX,
    run: (t) => told(t, "Rhea Calloway 11/7 and 11/8"),
  },
  {
    id: "nov8-ca-shift-dates-name-only",
    title: "negative: → \"Rhea Calloway\": the card for the request, with no dates",
    report: `${REPORT} (the condition)`,
    status: "fixed",
    fixFlags: FIX,
    async run(t) {
      vi.setSystemTime(new Date("2026-11-08T15:00:00Z"));
      t.directory([...STAFF, RHEA]);
      t.as("location_manager", WEST_DODGE);
      const thread = t.thread();
      await thread.say(T1);
      const reply = await thread.say("Rhea Calloway");
      expect(thread.proposal, `no Corrective Action card:\n${reply.content}`).toMatchObject({ templateKey: "dpoa", employeeName: "Rhea Calloway" });
      expect(reply.content, `a date nobody gave:\n${reply.content}`).not.toMatch(/11\/7|11\/8/);
    },
  },
];
