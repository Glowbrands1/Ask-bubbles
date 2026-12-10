import { expect, vi } from "vitest";

import { STAFF, WEST_DODGE, type ReplayCase } from "./cases";
import { lastResult, loopStandIn, type LoopDecision, type LoopView } from "./loop-stand-in";

/**
 * HR, 8 Dec 2026 (the offer letter test): "when you enter the effective date (for compensation) it uses that date as
 * the date of the letter". The card took any date in the manager's words as the Letter date. An offer letter is dated
 * the day it is written, unless the manager gives the letter itself a date. The candidate is invented.
 */
const CANDIDATE = "Jory Vance";
const SAID = `create an assistant manager offer letter for ${CANDIDATE}, compensation effective 12/15/2026`;
const REPORT = "HR, 8 Dec 2026: when you enter the effective date (for compensation) it uses that date as the date of the letter";

function offerStandIn() {
  return loopStandIn((view: LoopView): LoopDecision => {
    if (!lastResult(view, "propose_form")) {
      return { tool: "propose_form", input: { template_key: "offer-letter-assistant-manager", employee_name: CANDIDATE, incident_date: "2026-12-15" } };
    }
    return { text: `Here's the Assistant Manager Offer Letter for ${CANDIDATE}.` };
  });
}

export const DEC8_HR_OFFER_LETTER_DATE_AND_PAY_CASES: ReplayCase[] = [
  {
    id: "dec8-offer-letter-effective-date-is-not-the-letter-date",
    title: `"${SAID}": the letter is dated today, not the compensation effective date`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.()) return;
      vi.setSystemTime(new Date("2026-12-08T16:00:00Z"));
      t.directory(STAFF);
      t.as("location_manager", WEST_DODGE);
      t.loopModel!(offerStandIn());
      const thread = t.thread();
      const reply = await thread.say(SAID);
      expect(thread.proposal, `no offer letter card:\n${reply.content}`).toMatchObject({ templateKey: "offer-letter-assistant-manager" });
      expect(thread.proposal?.formDate, "the letter is dated the compensation effective date").not.toBe("2026-12-15");
      expect(thread.proposal?.formDate).toBe("2026-12-08");
    },
  },
  {
    id: "dec8-offer-letter-date-the-manager-gives-the-letter",
    title: '"… letter date 12/1/2026": a date the manager gives the letter itself is the letter date',
    report: REPORT,
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.()) return;
      vi.setSystemTime(new Date("2026-12-08T16:00:00Z"));
      t.directory(STAFF);
      t.as("location_manager", WEST_DODGE);
      t.loopModel!(offerStandIn());
      const thread = t.thread();
      const reply = await thread.say(`${SAID}, letter date 12/1/2026`);
      expect(thread.proposal, `no offer letter card:\n${reply.content}`).toMatchObject({ templateKey: "offer-letter-assistant-manager" });
      expect(thread.proposal?.formDate).toBe("2026-12-01");
    },
  },
];
