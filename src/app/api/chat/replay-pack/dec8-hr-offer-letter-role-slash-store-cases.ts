import { expect, vi } from "vitest";

import { type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopDecision, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * "<TITLE> / <STORE>" NAMES THE STORE (port from the sibling app's ROLE_SLASH_SALON, 6efcb4c)
 * ============================================================================
 *
 * Found in HR's own chat on the sibling app's agent loop (7 Dec 2026, audited 8 Dec 2026): "create offer letter for <P>
 * for asd / kearney at 16/hr" made the offer letter with no location and asked "Location". The same shape here, in this
 * app's titles (the person invented): "for gm / dodge" named no store, though "for gm at dodge" does.
 * (ROLE_SLASH_STORE_ENABLED.)
 *
 * Found writing that case: in her shape, "create offer letter for <P> for gm / dodge at 20/hr", the loop asked "Which one:
 * Assistant Manager Offer Letter or General Manager Offer Letter?": "offer letter" names both titles, and "gm" was never
 * read on the loop. (OFFER_ROLE_SHORT_FORM_ENABLED.)
 */

const REPORT = "Port from the sibling app (6efcb4c; HR's own chat there, 7 Dec 2026, audited 8 Dec 2026): \"create offer letter for <P> for asd / kearney at 16/hr\" — the letter had no location and asked for it";
/* The letter named in full: this app reads "gm" alone as no letter (a separate question), so the store is all this tests. */
const SAID = "create a General Manager offer letter for Marlo Dresner, gm / dodge at 20/hr";
const HER_SHAPE = "create offer letter for Marlo Dresner for gm / dodge at 20/hr";
const EVERY_STORE = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] };

type Result = { card?: unknown; reason_code?: string; ask_exactly?: string; missing_fields?: { label?: string }[] } | null;
const lastId = (view: LoopView) => view.turns.filter((turn) => turn.role === "user").at(-1)?.messageIds?.at(-1) ?? "current";
const skip = (t: ReplayContext) => !t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1";

export const DEC8_HR_OFFER_LETTER_ROLE_SLASH_STORE_CASES: ReplayCase[] = [
  {
    id: "dec8-hr-offer-letter-role-slash-store",
    title: "\"create a General Manager offer letter for <P>, gm / dodge at 20/hr\": the General Manager letter's card at the West Dodge store",
    report: REPORT,
    // Changed on purpose: was open in production; ROLE_SLASH_STORE_ENABLED on there since 11 Dec 2026 (owner: "go do it", after the HR chat audit).
    status: "fixed",
    fixFlags: ["ROLE_SLASH_STORE_ENABLED"],
    async run(t) {
      if (skip(t)) return;
      vi.setSystemTime(new Date("2026-12-07T21:17:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("admin", EVERY_STORE);
      t.loopModel!(loopStandIn((view): LoopDecision => {
        const result = lastResult(view, "propose_form") as Result;
        if (result?.card) return { text: "I've started the General Manager offer letter for Marlo Dresner." };
        if (result) return { text: result.ask_exactly ?? `refused: ${result.reason_code}` };
        return { tool: "propose_form", input: { template_key: "offer-letter-general-manager", employee_name: "Marlo Dresner", form_asked_evidence: { message_id: lastId(view), quote: "offer letter" } } };
      }));
      const thread = t.thread();
      const reply = await thread.say(SAID);
      expect(thread.proposal?.templateKey, reply.content).toBe("offer-letter-general-manager");
      expect(thread.proposal?.locationId, `the store she named was not read:\n${reply.content}`).toBe("loc-264");
    },
  },
  {
    id: "dec8-hr-offer-letter-gm-short-form-picks-the-letter",
    title: "\"create offer letter for <P> for gm / dodge at 20/hr\": the General Manager letter's card at the West Dodge store, never \"Which one: …\"",
    report: REPORT,
    // Changed on purpose: was open in production; OFFER_ROLE_SHORT_FORM_ENABLED and ROLE_SLASH_STORE_ENABLED on there since 11 Dec 2026 (owner: "go do it", after the HR chat audit).
    status: "fixed",
    fixFlags: ["OFFER_ROLE_SHORT_FORM_ENABLED", "ROLE_SLASH_STORE_ENABLED"],
    async run(t) {
      if (skip(t)) return;
      const thread = await offer(t, "offer-letter-general-manager");
      const reply = await thread.say(HER_SHAPE);
      expect(reply.content).not.toMatch(/Which one:/);
      expect(thread.proposal?.templateKey, reply.content).toBe("offer-letter-general-manager");
      expect(thread.proposal?.locationId, reply.content).toBe("loc-264");
    },
  },
  {
    id: "dec8-hr-offer-letter-no-role-still-asks",
    title: "Control: \"create offer letter for <P>\" names no role: still \"Which one: …\", and no card",
    report: REPORT,
    status: "fixed",
    fixFlags: ["OFFER_ROLE_SHORT_FORM_ENABLED", "ROLE_SLASH_STORE_ENABLED"],
    async run(t) {
      if (skip(t)) return;
      const thread = await offer(t, "offer-letter-general-manager");
      const reply = await thread.say("create offer letter for Marlo Dresner");
      expect(reply.content).toMatch(/Which one:/);
      expect(thread.proposal?.templateKey).toBeUndefined();
    },
  },
];

/** The chat, with a model that proposes `key` and reads back what propose_form said. */
async function offer(t: ReplayContext, key: string) {
  vi.setSystemTime(new Date("2026-12-07T21:17:00Z"));
  t.directory([...LOOP_STAFF]);
  t.as("admin", EVERY_STORE);
  t.loopModel!(loopStandIn((view): LoopDecision => {
    const result = lastResult(view, "propose_form") as Result;
    if (result?.card) return { text: "I've started the offer letter for Marlo Dresner." };
    if (result) return { text: result.ask_exactly ?? `refused: ${result.reason_code}` };
    return { tool: "propose_form", input: { template_key: key, employee_name: "Marlo Dresner", form_asked_evidence: { message_id: lastId(view), quote: "offer letter" } } };
  }));
  return t.thread();
}
