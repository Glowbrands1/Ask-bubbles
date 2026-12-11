import { expect, vi } from "vitest";

import { offerStoreCheckEarlyEnabled } from "@/lib/config/chat-quality-flags";

import { STAFF, WEST_DODGE, type ReplayCase, type ReplayContext } from "./cases";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * AN OFFER LETTER'S BONUS LOCATION MUST BE ONE STORE, SAID BEFORE THE PDF (7 Dec 2026; CLAUDE.md §2)
 * ============================================================================
 *
 * The offer-letter QA of 7 Dec 2026 (Cursor PR #1279): "A bonus location or store that is not exactly one Buff City Soap
 * store used to be caught only when the PDF was drawn", and "An HR approver's own offer letter used to skip HR, the same
 * as their other forms." HR's own words were not found in the repository, its history or the pull request, so the
 * report is the PR's.
 *
 * OFFER_STORE_CHECK_EARLY_ENABLED (default off): the General Manager letter's Bonus location of a place that is no store
 * is refused when the chat writes it and when the card saves it, with "Enter a valid store"; it never reaches the PDF.
 * The approver's own letter (unflagged, as in the sibling app's #1477) is a Finalize rule, covered in `hr-approval-lifecycle.test.ts`.
 *
 * Before the flag was turned on (11 Dec 2026), the store text on production's offer letters was checked: a finalized
 * General Manager letter of 8 Dec had "none" as its bonus location, which the check would have refused. "none" or "N/A"
 * on the bonus location line now means no store: it is saved, and the bonus line prints without one.
 * Every person is invented.
 */
const REPORT = `Offer-letter QA, 7 Dec 2026 (Cursor PR #1279): "A bonus location or store that is not exactly one Buff City Soap store used to be caught only when the PDF was drawn" and "An HR approver's own offer letter used to skip HR"; HR's own words not found; invented people`;
const FLAG = "OFFER_STORE_CHECK_EARLY_ENABLED";
const TEMPLATE = "offer-letter-general-manager";
const CANDIDATE = "Ingrith Mallowby";
const ASKED = `general manager offer letter for ${CANDIDATE}, $52,000 per year`;

/** The stand-in proposes the General Manager letter on the first message; later, it writes `edit` with edit_form once. */
function offerStandIn(t: ReplayContext, edit: () => Record<string, unknown> | null) {
  const model = loopStandIn((view: LoopView) => {
    const input = edit();
    if (input && !lastResult(view, "edit_form")) return { tool: "edit_form", input };
    if (input) return { text: JSON.stringify(lastResult(view, "edit_form")) };
    if (!lastResult(view, "propose_form")) return { tool: "propose_form", input: { template_key: TEMPLATE, employee_name: CANDIDATE } };
    return { text: `Here's the offer letter for ${CANDIDATE}.` };
  });
  t.loopModel!(model);
  return model;
}

function editOutput(model: ReturnType<typeof loopStandIn>): Record<string, unknown> {
  return (model.views.flatMap((view) => view.results.filter((result) => result.tool === "edit_form")).at(-1)?.output ?? {}) as Record<string, unknown>;
}

/** The General Manager letter, made in the chat and created, at the West Dodge store. */
async function createdLetter(t: ReplayContext, bonusLocation: string) {
  if (!t.loopOn?.()) throw new Error("needs AGENT_LOOP_ENABLED (on in production)");
  vi.setSystemTime(new Date("2026-12-07T17:00:00Z"));
  t.directory(STAFF);
  // A location manager holds create_hiring_form.
  t.as("location_manager", WEST_DODGE);
  let instanceId = "";
  let asked = false;
  const model = offerStandIn(t, () => (asked ? { instance_id: instanceId, values: { bonus_location: bonusLocation } } : null));
  const thread = t.thread();
  const first = await thread.say(ASKED);
  expect(thread.proposal, `no offer letter card:\n${first.content}`).toMatchObject({ templateKey: TEMPLATE });
  instanceId = await thread.create();
  asked = true;
  const reply = await thread.say(`the bonus location is ${bonusLocation}`);
  return { instanceId, model, reply };
}

export const DEC7_OFFER_LETTER_BONUS_LOCATION_STORE_CASES: ReplayCase[] = [
  {
    id: "dec7-offer-letter-bonus-location-not-a-store-refused-early",
    title: '"the bonus location is Atlantis" on a General Manager offer letter: refused with "Enter a valid store" when the chat writes it and when the card saves it, so it never reaches the PDF',
    report: REPORT,
    status: "fixed",
    fixFlags: [FLAG],
    async run(t) {
      const { instanceId, model, reply } = await createdLetter(t, "Atlantis");
      // The chat's write: not saved, and the reason reaches the model.
      expect(t.values(instanceId).bonus_location ?? "", `saved:\n${reply.content}`).not.toBe("Atlantis");
      const output = editOutput(model);
      expect(output.refused, `edit_form's result does not say why: ${JSON.stringify(output)}`).toEqual([
        { field: "bonus_location", reason_code: '"Atlantis" is not a Buff City Soap store. Enter a valid store.' },
      ]);

      // The card's Save: refused the same way, and the card is told to say so under the field.
      const saved = (await t.saveOnCard!(instanceId, { bonus_location: "Atlantis" })) as { rejected?: { key: string; reason: string }[]; offerStoreCheck?: boolean };
      expect(saved.rejected, JSON.stringify(saved.rejected)).toEqual([
        expect.objectContaining({ key: "bonus_location", reason: expect.stringMatching(/Enter a valid store/) }),
      ]);
      expect(saved.offerStoreCheck).toBe(true);
      expect(t.values(instanceId).bonus_location ?? "").not.toBe("Atlantis");
    },
  },
  {
    id: "dec11-offer-letter-bonus-location-none-is-saved",
    title: '"none" as a General Manager offer letter\'s bonus location (a manager\'s answer on a finalized letter, 8 Dec 2026): saved by the card, and never "Enter a valid store" from the chat or the card',
    report: `Production offer letters checked before turning ${FLAG} on, 11 Dec 2026: a finalized General Manager letter's bonus location was "none"; invented people`,
    status: "fixed",
    fixFlags: [FLAG],
    async run(t) {
      const { instanceId, model, reply } = await createdLetter(t, "none");
      // The chat saves a manager's field only from 8+ characters of their own message (edit_form's stated edits), so a
      // four-letter "none" is the card's to type. What the chat must not do is call it an unknown store.
      expect(JSON.stringify(editOutput(model))).not.toMatch(/Enter a valid store|not a Buff City Soap store/);
      expect(reply.content).not.toMatch(/Enter a valid store|not a Buff City Soap store/);

      for (const typed of ["none", "N/A"]) {
        const saved = (await t.saveOnCard!(instanceId, { bonus_location: typed })) as { rejected?: { key: string; reason: string }[] };
        expect(saved.rejected ?? [], typed).toEqual([]);
        expect(t.values(instanceId).bonus_location, typed).toBe(typed);
      }
    },
  },
  {
    id: "dec7-offer-letter-bonus-location-a-store-is-saved",
    title: 'Control: "the bonus location is Kearney, NE" is one store: saved by the chat and by the card, with production\'s flags and with the early check on',
    report: REPORT,
    status: "fixed",
    fixFlags: [FLAG],
    async run(t) {
      const { instanceId, model } = await createdLetter(t, "Kearney, NE");
      expect(t.values(instanceId).bonus_location, JSON.stringify(editOutput(model))).toBe("Kearney, NE");
      expect(JSON.stringify(editOutput(model))).not.toMatch(/Enter a valid store/);

      const saved = (await t.saveOnCard!(instanceId, { bonus_location: "NE Kearney" })) as { rejected?: { key: string; reason: string }[]; offerStoreCheck?: boolean };
      expect(saved.rejected ?? []).toEqual([]);
      expect(t.values(instanceId).bonus_location).toBe("NE Kearney");
      // Production's card as before: the store check is sent to the card only with the flag on.
      expect(saved.offerStoreCheck === true).toBe(offerStoreCheckEarlyEnabled());
    },
  },
];
