import { expect, vi } from "vitest";

import { WEST_DODGE, type DirectoryRow, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopDecision, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * "CREATE A TRANSFER FORM" IS THE POSITION TRANSFER FORM (port from the sibling app, a54dac9)
 * ============================================================================
 *
 * Found in HR's own chats on the sibling app's agent loop (25 Nov 2026, audited 8 Dec 2026); the same code and the same
 * form here. Her turns word for word (the person invented): "create a transfer form" got "Who is the Position Transfer
 * Form for? There's no transfer form in the forms library. The forms you can create are …"; "create a transfer form for
 * <P>" got "There's no transfer form in the forms library …", and no card. (FORM_NAME_LAST_WORD_ENABLED.)
 */

const REPORT = "Port from the sibling app (a54dac9; HR's own chat there, 25 Nov 2026, audited 8 Dec 2026): \"create a transfer form for <P>\" — \"There's no transfer form in the forms library …\", and no card";
/* Invented; not on the directory. */
const BRIAR: DirectoryRow = { id: "e-briar-lindqvist", firstName: "Briar", lastName: "Lindqvist", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Team Member Part Time" };
const NO_TRANSFER = /no "?transfer form"? in the forms library/i;

type Result = { card?: unknown; reason_code?: string; ask_exactly?: string } | null;
const lastId = (view: LoopView) => view.turns.filter((turn) => turn.role === "user").at(-1)?.messageIds?.at(-1) ?? "current";
const skip = (t: ReplayContext) => !t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1";

function start(t: ReplayContext, at: string) {
  vi.setSystemTime(new Date(at));
  t.directory([...LOOP_STAFF, BRIAR]);
  t.as("location_manager", WEST_DODGE);
}

export const DEC8_HR_TRANSFER_FORM_CASES: ReplayCase[] = [
  {
    id: "dec8-hr-transfer-form-for-p-is-the-position-transfer-form",
    title: "\"create a transfer form for <P>\": the Position Transfer Form's card, never \"There's no transfer form in the forms library\"",
    report: REPORT,
    // Changed on purpose: was open in production; FORM_NAME_LAST_WORD_ENABLED on there since 11 Dec 2026 (owner: "go do it", after the HR chat audit).
    status: "fixed",
    fixFlags: ["FORM_NAME_LAST_WORD_ENABLED"],
    async run(t) {
      if (skip(t)) return;
      start(t, "2026-11-25T17:41:00Z");
      t.loopModel!(loopStandIn((view): LoopDecision => {
        const result = lastResult(view, "propose_form") as Result;
        if (result?.card) return { text: "Here's the Position Transfer Form for **Briar**." };
        if (result) return { text: result.ask_exactly ?? `refused: ${result.reason_code}` };
        return { tool: "propose_form", input: { template_key: "position-transfer", employee_id: BRIAR.id, form_asked_evidence: { message_id: lastId(view), quote: "transfer form" } } };
      }));
      const thread = t.thread();
      const reply = await thread.say("create a transfer form for Briar Lindqvist");
      expect(reply.content, "the Position Transfer Form was read as no form").not.toMatch(NO_TRANSFER);
      expect(thread.proposal?.templateKey, reply.content).toBe("position-transfer");
    },
  },
  {
    id: "dec8-hr-transfer-form-bare-no-not-in-library-line",
    title: "\"create a transfer form\" answered \"Who is the Position Transfer Form for?\": no \"There's no transfer form in the forms library\" line added after it",
    report: REPORT,
    // Changed on purpose: was open in production; FORM_NAME_LAST_WORD_ENABLED on there since 11 Dec 2026 (owner: "go do it", after the HR chat audit).
    status: "fixed",
    fixFlags: ["FORM_NAME_LAST_WORD_ENABLED"],
    async run(t) {
      if (skip(t)) return;
      start(t, "2026-11-25T13:51:00Z");
      t.loopModel!(loopStandIn((): LoopDecision => ({ text: "Who is the Position Transfer Form for?" })));
      const thread = t.thread();
      const reply = await thread.say("create a transfer form");
      expect(reply.content).not.toMatch(NO_TRANSFER);
      expect(reply.content).toMatch(/Who is the Position Transfer Form for\?/);
    },
  },
];
