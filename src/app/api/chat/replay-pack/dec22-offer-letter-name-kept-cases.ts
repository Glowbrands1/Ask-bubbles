import { expect, vi } from "vitest";

import { WEST_DODGE, type ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { evidenceFrom, lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * THE OFFER LETTER'S CANDIDATE IS NOT ASKED FOR AGAIN (the sibling app's production chats, 9 and 22 Dec 2026): "create an
 * offer letter for <P>", the role question, the role, then "Who is this … Offer Letter for?". The sibling app read only
 * the latest message; this app reads the whole request. This case keeps it so. The candidate is invented.
 */
const CANDIDATE = "Isolde Quennell";

export const DEC22_OFFER_LETTER_NAME_KEPT_CASES: ReplayCase[] = [
  {
    id: "dec22-offer-letter-role-answer-keeps-candidate",
    title: `"create an offer letter for ${CANDIDATE}", then "Assistant Manager": that letter's card for ${CANDIDATE}, never "Who is this … for?"`,
    report: "Daily scan, 22 Dec 2026, the sibling app: the offer letter asks who it is for after the manager already named the candidate",
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1") return;
      vi.setSystemTime(new Date("2026-12-21T23:56:00Z"));
      t.directory(LOOP_STAFF);
      t.as("location_manager", WEST_DODGE);
      t.loopModel!(loopStandIn((view: LoopView) => {
        const result = lastResult(view, "propose_form");
        if (result) return { text: typeof result.ask_exactly === "string" ? result.ask_exactly : result.card ? "Here's the offer letter." : `refused: ${JSON.stringify(result)}` };
        const roleSaid = view.turns.filter((turn) => turn.role === "user").some((turn) => turn.text === "Assistant Manager");
        return { tool: "propose_form", input: { template_key: "offer-letter-assistant-manager", employee_name: CANDIDATE, person_evidence: evidenceFrom(view, CANDIDATE, roleSaid ? 1 : 0) } };
      }));
      const thread = t.thread();
      expect((await thread.say(`create an offer letter for ${CANDIDATE}`)).content).toMatch(/Which one: /);
      const reply = await thread.say("Assistant Manager");
      expect(reply.content).not.toMatch(/Who is this/);
      expect(thread.proposal, reply.content).toMatchObject({ employeeName: CANDIDATE });
    },
  },
];
