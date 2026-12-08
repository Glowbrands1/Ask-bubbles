import { expect, vi } from "vitest";

import { STAFF, type DirectoryRow, type ReplayCase, type ReplayContext } from "./cases";
import { evidenceFrom, lastResult, loopStandIn, type LoopDecision, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * A POLICY REVIEW FOR SOMEONE AT THE CORPORATE OFFICE NEVER ASKS WHICH STORE (NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED)
 * ============================================================================
 *
 * Port from the sibling app (Pau, 7 Dec 2026: "A policy review for a non-store employee (corporate office) must not ask for a
 * store."). An Admin's card with no store asks which store (board f140), and no_store_evidence only helped a global
 * non-admin, so a Policy Review for someone who works at the corporate office got "Which store is this about?" though no
 * store fits. On: the staff list carries Woven's non-store marker (a primary location reviewed as not a store), and the
 * card for that person, or for someone the manager says works at the corporate or home office, is filed with no store:
 * ready, no which-store question, and the no_store line said once. Every person is invented.
 */
const FLAG = "NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED";
const REPORT = "Pau, 7 Dec 2026: \"A policy review for a non-store employee (corporate office) must not ask for a store.\"";
const ADMIN = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] };
/* Woven's primary location for her is a corporate office, reviewed as not a store: no store, and the marker. */
const MORGAN: DirectoryRow = { id: "e-morgan-vale", firstName: "Morgan", lastName: "Vale", preferredFirstName: null, employmentStatus: "active", locationIds: [], positionName: "Payroll Specialist", nonLocation: true };
/* No marker on the staff list: only the manager's words say where he works. */
const ROWAN: DirectoryRow = { id: "e-rowan-ashby", firstName: "Rowan", lastName: "Ashby", preferredFirstName: null, employmentStatus: "active", locationIds: [], positionName: "Recruiter" };

type Facts = { which_store?: boolean; which_store_woven_and_forms?: unknown; no_store?: { say_exactly: string } };

function model(name: string) {
  return loopStandIn((view: LoopView): LoopDecision => {
    const card = lastResult(view, "propose_form") as { facts?: Facts; card?: unknown } | null;
    if (!card) {
      return { tool: "propose_form", input: { template_key: "policy-review", employee_name: name, person_evidence: evidenceFrom(view, name), what_happened: "A review of the attendance policy." } };
    }
    const facts = card.facts ?? {};
    const ask = facts.which_store ? "Which store is this about? The card is ready — choose the store before you create the draft, so it is not filed with no store." : "";
    return { text: `Here's the Policy Review.${facts.no_store ? ` ${facts.no_store.say_exactly}` : ""}${ask ? `\n\n${ask}` : ""}` };
  });
}

async function run(t: ReplayContext, said: string, name: string) {
  vi.setSystemTime(new Date("2026-12-07T18:00:00Z"));
  t.directory([...STAFF, MORGAN, ROWAN]);
  t.as("admin", ADMIN);
  const standIn = model(name);
  t.loopModel!(standIn);
  const thread = t.thread();
  const reply = await thread.say(said);
  const facts = ([...standIn.views].reverse().map((view) => lastResult(view, "propose_form")).find(Boolean) as { facts?: Facts } | null)?.facts ?? {};
  return { reply, card: thread.proposal as { locationId?: string | null; locationResolution?: string; status?: string; employeeName?: string | null; noStoreStated?: boolean } | null, facts };
}

const loopCase = (id: string, title: string, said: string, name: string, saidNoStore: boolean): ReplayCase => ({
  id,
  title,
  report: REPORT,
  status: { open: `${FLAG} is off in production` },
  fixFlags: ["AGENT_LOOP_ENABLED", FLAG],
  async run(t) {
    if (!t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1") throw new Error("the loop is off in this run");
    const { reply, card, facts } = await run(t, said, name);
    expect(card?.employeeName, JSON.stringify(card)).toBe(name);
    expect(card?.locationId ?? null, "the card took a store").toBeNull();
    expect(card?.status, "the card was held").toBe("ready");
    expect(card?.locationResolution, "the card still asks which store").toBe("not_applicable");
    // Create files a loop card with no store only when it says so (`create-inline-form.ts`).
    expect(card?.noStoreStated, "Create would refuse the card for its missing store").toBe(true);
    expect(facts.which_store, "the card asked which store").toBeUndefined();
    expect(facts.which_store_woven_and_forms).toBeUndefined();
    expect(reply.content, "the reply asked which store").not.toMatch(/which store/i);
    expect(facts.no_store?.say_exactly, "the reply was not told the form is filed with no store").toBe(saidNoStore ? "Filed with no store, as you said." : "Filed with no store: Woven places Morgan at no store.");
  },
});

export const DEC7_AGENT_LOOP_NON_STORE_POLICY_REVIEW_CASES: ReplayCase[] = [
  loopCase(
    "dec7-agent-loop-non-store-policy-review-corporate-office",
    "\"policy review for Morgan Vale, she works at the corporate office\" (an Admin): filed with no store, never asked which store",
    "policy review for Morgan Vale, she works at the corporate office",
    "Morgan Vale",
    true,
  ),
  loopCase(
    "dec7-agent-loop-non-store-policy-review-woven-marker",
    "\"policy review for Morgan Vale\" (an Admin; Woven places her at a corporate office, no store): filed with no store, never asked which store",
    "policy review for Morgan Vale",
    "Morgan Vale",
    false,
  ),
  loopCase(
    "dec7-agent-loop-non-store-policy-review-home-office-said",
    "\"policy review for Rowan Ashby, he works at the home office\" (an Admin; no marker on the staff list): the manager's words file it with no store",
    "policy review for Rowan Ashby, he works at the home office",
    "Rowan Ashby",
    true,
  ),
];
