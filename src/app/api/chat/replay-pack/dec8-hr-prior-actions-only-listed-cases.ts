import { expect, vi } from "vitest";

import { WEST_DODGE, type DirectoryRow, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { caOnFile } from "./nov21-agent-loop-live-retest-u-cases";
import { evidenceFrom, lastResult, loopStandIn, type LoopDecision, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * "REMOVE ALL AND ONLY LIST <STEP>": PRIOR ACTIONS ARE WHAT SHE LISTS (HR's own chats, audited 8 Dec 2026)
 * ============================================================================
 *
 * Pau asked for an audit of how HR prompts Bubbles and Sunny. Her chat of 20 Nov 2026, her turns word for word (the
 * person invented): T1 "create CA, verbal, for <P>", T2 "under prior coaching remove all and only list JBA Policy Manual
 * 9-1-25". The card came back with the forms on file still listed beside the manual (on 17 Nov, "Remove everything
 * listed as being on file …" went the same way). Since 26 Nov the app itself puts the forms on file on the card
 * (PRIOR_ON_FILE_ON_CARD) and keeps them beside any step the model lists (A13: adding never removes), so on the agent
 * loop her "remove all" still could not take them off. PRIOR_ACTIONS_ONLY_STATED_ENABLED: with her words quoted
 * (prior_actions_only_evidence, this message), Prior actions are exactly the steps given.
 */

const REPORT = "HR's own chat, 20 Nov 2026 (audited 8 Dec 2026): \"under prior coaching remove all and only list JBA Policy Manual 9-1-25\" — the forms on file stayed in Prior actions";
const T = ["create CA, verbal, for Ottilie Tamberlane", "under prior coaching remove all and only list JBA Policy Manual 9-1-25"];
/* Invented; not on the directory. */
const OTTILIE: DirectoryRow = { id: "e-ottilie-tamberlane", firstName: "Ottilie", lastName: "Tamberlane", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Team Member Part Time" };
const ONLY = "JBA Policy Manual — 09/01/2025";

const users = (view: LoopView) => {
  const said = view.turns.filter((turn) => turn.role === "user" && (turn.messageIds?.length ?? 0) > 0).at(-1)?.text ?? "";
  const index = T.indexOf(said);
  return index >= 0 ? index + 1 : T.length + 1;
};

type Proposed = { card?: { prior_actions?: string | null } } | null;
const priorOf = (model: { views: LoopView[] }) => (model.views.flatMap((view) => view.results.filter((result) => result.tool === "propose_form")).at(-1)?.output as Proposed | undefined)?.card?.prior_actions ?? "";

function start(t: ReplayContext) {
  vi.setSystemTime(new Date("2026-11-20T16:36:00Z"));
  t.directory([...LOOP_STAFF, OTTILIE]);
  t.as("location_manager", WEST_DODGE);
  caOnFile(t, "ca-ottilie-on-file", "Ottilie Tamberlane", "2026-10-20");
}

/** T1: her CA card (the app adds the CA on file). T2: the model lists only the manual, with her words (`quote`, or none). */
const model = (quote: string | null) => loopStandIn((view): LoopDecision => {
  const turn = users(view);
  const proposed = lastResult(view, "propose_form") as Proposed;
  if (proposed) return { text: `Here's the Corrective Action Form for **Ottilie**.\n\n**Prior actions:** ${proposed.card?.prior_actions ?? ""}` };
  const card = { template_key: "dpoa", employee_id: OTTILIE.id, person_evidence: evidenceFrom(view, "Ottilie Tamberlane", turn - 1), warning_level: "verbal", level_evidence: evidenceFrom(view, "verbal", turn - 1) };
  if (turn === 1) return { tool: "propose_form", input: card };
  return { tool: "propose_form", input: { ...card, prior_actions: ONLY, ...(quote ? { prior_actions_only_evidence: evidenceFrom(view, quote, 0) } : {}) } };
});

export const DEC8_HR_PRIOR_ACTIONS_ONLY_LISTED_CASES: ReplayCase[] = [
  {
    id: "dec8-hr-prior-actions-remove-all-only-list",
    title: "\"under prior coaching remove all and only list JBA Policy Manual 9-1-25\": Prior actions hold the manual only, the CA on file (10/20/2026) is taken off, and Create saves it so",
    report: REPORT,
    status: { open: "PRIOR_ACTIONS_ONLY_STATED_ENABLED is off in production: the forms on file are added back beside the manual" },
    fixFlags: ["PRIOR_ACTIONS_ONLY_STATED_ENABLED"],
    async run(t) {
      start(t);
      const loop = model("remove all and only list");
      t.loopModel!(loop);
      const thread = t.thread();
      await thread.say(T[0]!);
      expect(priorOf(loop), "T1's card does not hold the CA on file (the case proves nothing)").toMatch(/10\/20\/2026/);
      const reply = await thread.say(T[1]!);
      expect(priorOf(loop), `the manual is not on the card:\n${reply.content}`).toMatch(/09\/01\/2025/);
      expect(priorOf(loop), `"remove all" left the CA on file on the card:\n${reply.content}`).not.toMatch(/10\/20\/2026/);
      const id = await thread.create();
      expect(JSON.stringify(t.values(id)), "the saved form kept the CA on file").not.toMatch(/10\/20\/2026/);
    },
  },
  {
    id: "dec8-hr-prior-actions-control-no-quote-keeps-on-file",
    title: "Control: a prior step given without her words saying the list is replaced (no prior_actions_only_evidence) keeps the CA on file beside it (A13: adding never removes)",
    report: REPORT,
    status: "fixed",
    fixFlags: ["PRIOR_ACTIONS_ONLY_STATED_ENABLED"],
    async run(t) {
      start(t);
      const loop = model(null);
      t.loopModel!(loop);
      const thread = t.thread();
      await thread.say(T[0]!);
      await thread.say(T[1]!);
      expect(priorOf(loop)).toMatch(/09\/01\/2025/);
      expect(priorOf(loop)).toMatch(/10\/20\/2026/);
    },
  },
];
