import { expect, vi } from "vitest";

import { STAFF, WEST_DODGE, type ReplayCase } from "./cases";
import { evidenceFrom, firstMatch, lastResult, loopStandIn, type LoopDecision, type LoopView } from "./loop-stand-in";

/**
 * SIGNED_DAY_NOT_FORM_DATE_ENABLED (silent-failure scan of the sibling app, 2 Dec 2026): a Corrective Action request
 * that says a policy manual and a coaching were "signed" on earlier days was saved dated the manual's signing day. A
 * day written after "signed" is an earlier step's day, whatever the step was. The mechanism is shared; the words and
 * the person here are this app's (invented).
 */
const PERSON = "Remy Calder";
const SAID = "make a verbal CA for Remy Calder for not following the cleaning checklist in november, she has the Policy Manual signed 1/26/26 and Holiday kits coaching signed 11/24/26 on file for coaching";
const SIGNED_DAYS = ["2026-01-26", "2026-11-24"];

export const DEC2_SIGNED_DAY_NOT_FORM_DATE_CASES: ReplayCase[] = [
  {
    id: "dec2-signed-day-is-not-the-form-date",
    title: '"… the Policy Manual signed 1/26/26 and … coaching signed 11/24/26 on file": the card is not dated a signed day',
    report: "The sibling app's silent-failure scan, 2 Dec 2026: the saved CA was dated the day a manual was signed",
    // Changed on purpose (3 Dec 2026): its flag is on in production (production-flags.json), so it holds with production's flags. Was open.
    status: "fixed",
    fixFlags: ["SIGNED_DAY_NOT_FORM_DATE_ENABLED"],
    async run(t) {
      if (!t.loopOn?.()) return;
      vi.setSystemTime(new Date("2026-12-02T15:12:00Z"));
      t.directory(STAFF);
      t.as("location_manager", WEST_DODGE);
      t.loopModel!(
        loopStandIn((view: LoopView): LoopDecision => {
          if (!lastResult(view, "find_staff")) return { tool: "find_staff", input: { name: PERSON } };
          if (!lastResult(view, "propose_form")) {
            return { tool: "propose_form", input: { template_key: "dpoa", employee_id: firstMatch(view)?.employee_id, what_happened: SAID, incident_date: "2026-01-26", warning_level: "verbal", level_evidence: evidenceFrom(view, "make a verbal CA") } };
          }
          return { text: `Here is the Corrective Action Form for ${PERSON}.` };
        }),
      );
      const thread = t.thread();
      const reply = await thread.say(SAID);
      expect(thread.proposal, `no CA card:\n${reply.content}`).toMatchObject({ templateKey: "dpoa" });
      expect(SIGNED_DAYS, `the card is dated a day a prior action was signed: ${thread.proposal?.formDate}`).not.toContain(thread.proposal?.formDate);
    },
  },
];
