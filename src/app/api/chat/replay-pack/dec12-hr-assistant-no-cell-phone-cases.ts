import { expect, vi } from "vitest";

import { STAFF, WEST_DODGE, type ReplayCase, type ReplayContext } from "./cases";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * THE ASSISTANT MANAGER OFFER LETTER HAS NO CELL PHONE ALLOWANCE (HR, 12 Dec 2026; CLAUDE.md §2)
 * ============================================================================
 *
 * HR, by email: "Assistant Salon Directors for STC and Assistant Store Managers for BCS are NOT entitled to cell phone
 * reimbursements so please update the offer letters accordingly." The chat asked for "Cell phone allowance" on every
 * offer letter it proposed. On the Assistant Manager letter it is no longer a field, so the card never asks for it; the
 * General Manager letter still does. The candidate is invented.
 */
const REPORT = 'HR, 12 Dec 2026: "Assistant Salon Directors for STC and Assistant Store Managers for BCS are NOT entitled to cell phone reimbursements so please update the offer letters accordingly."; invented candidate';
const CANDIDATE = "Jory Vance";

function proposeStandIn(t: ReplayContext, templateKey: string) {
  const model = loopStandIn((view: LoopView) => {
    if (!lastResult(view, "propose_form")) {
      return { tool: "propose_form", input: { template_key: templateKey, employee_name: CANDIDATE } };
    }
    return { text: `Here's the offer letter for ${CANDIDATE}.` };
  });
  t.loopModel!(model);
  return model;
}

function missingKeys(model: ReturnType<typeof loopStandIn>): string[] {
  const output = (model.views.flatMap((view) => view.results.filter((result) => result.tool === "propose_form")).at(-1)?.output ?? {}) as Record<string, unknown>;
  const facts = (output.facts as Record<string, unknown> | undefined) ?? output;
  const missing = (facts.missing_fields ?? output.missing_fields ?? []) as { key: string }[];
  return missing.map((entry) => entry.key);
}

function setUp(t: ReplayContext) {
  if (!t.loopOn?.()) throw new Error("needs AGENT_LOOP_ENABLED (on in production)");
  vi.setSystemTime(new Date("2026-12-12T16:00:00Z"));
  t.directory(STAFF);
  t.as("location_manager", WEST_DODGE);
}

export const DEC12_HR_ASSISTANT_NO_CELL_PHONE_CASES: ReplayCase[] = [
  {
    id: "dec12-hr-assistant-manager-offer-no-cell-phone",
    title: `"assistant manager offer letter for ${CANDIDATE}": the card never asks for a cell phone allowance`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      setUp(t);
      const model = proposeStandIn(t, "offer-letter-assistant-manager");
      const thread = t.thread();
      const reply = await thread.say(`assistant manager offer letter for ${CANDIDATE}`);
      expect(thread.proposal, `no offer letter card:\n${reply.content}`).toMatchObject({ templateKey: "offer-letter-assistant-manager" });
      const keys = missingKeys(model);
      expect(keys.length, "propose_form listed no missing fields; the case no longer reads them").toBeGreaterThan(0);
      expect(keys).not.toContain("cell_phone_allowance");
    },
  },
  {
    id: "dec12-hr-general-manager-offer-keeps-cell-phone",
    title: `"general manager offer letter for ${CANDIDATE}": the General Manager letter still asks for the cell phone allowance`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      setUp(t);
      const model = proposeStandIn(t, "offer-letter-general-manager");
      const thread = t.thread();
      const reply = await thread.say(`general manager offer letter for ${CANDIDATE}`);
      expect(thread.proposal, `no offer letter card:\n${reply.content}`).toMatchObject({ templateKey: "offer-letter-general-manager" });
      expect(missingKeys(model)).toContain("cell_phone_allowance");
    },
  },
];
