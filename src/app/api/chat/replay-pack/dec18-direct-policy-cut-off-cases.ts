import { expect, vi } from "vitest";

import production from "@/test/fixtures/jba-manual-production-151.json";

import { WEST_DODGE, type DirectoryRow, type ReplayCase, type ReplayContext } from "./cases";
import { evidenceFrom, lastResult, loopStandIn, type LoopDecision } from "./loop-stand-in";

/**
 * ============================================================================
 * DIRECT POLICY IS NOT CUT OFF (ported from the sibling app, 18 Dec 2026)
 * ============================================================================
 *
 * A manager's note to HR in the sibling app (16 Dec 2026): the policy on a Corrective Action was cut off and they pasted
 * it in themselves. The pinned manual holds the Standards of Conduct across chunks 36-39 (production's rows,
 * `jba-manual-production-151.json`; the same rows here) and Direct policy was read from the heading's chunk alone, which
 * ends after the list's first item. A loop card citing the Standards of Conduct for a deep clean not completed, on the
 * real Create path; the drafting model is a stand-in. People invented.
 */

const FLAG = "POLICY_SECTION_WHOLE_ENABLED";
const REPORT = "Ported from the sibling app (a manager's note to HR, 16 Dec 2026): Direct policy was cut off inside the Standards of Conduct's list";
const offline = process.env.AGENT_LOOP_LIVE !== "1";
const NAME = "Corvina Ashgrove";
const CORVINA: DirectoryRow = { id: "e-corvina-ashgrove", firstName: "Corvina", lastName: "Ashgrove", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Team Member Part Time" };
const ACCOUNT = "On 12/01/2026, the store manager assigned Corvina the back room for her deep clean. Corvina failed to complete the deep clean by 12/15/2026.";

type Row = (typeof production.chunks)[number];
/* The pinned manual is production's rows in place of the pack's CA sections (which hold this app's own Standards of Conduct). */
const PRODUCTION_ROWS = production.chunks.map((row: Row) => ({
    chunkIndex: row.chunk_index,
    chunkId: `jba-${row.chunk_index}`,
    locator: row.locator,
    page: row.page,
    printedPage: row.metadata.printedPage,
    section: row.section,
    sections: row.metadata.sections,
    content: row.content,
  }));

async function directPolicy(t: ReplayContext): Promise<string> {
  vi.setSystemTime(new Date("2026-12-16T16:01:00Z"));
  t.directory([CORVINA]);
  t.as("location_manager", WEST_DODGE);
  t.manualIs?.(PRODUCTION_ROWS);
  t.loopModel!(
    loopStandIn((view): LoopDecision =>
      lastResult(view, "propose_form")
        ? { text: `Here's the Corrective Action Form for **${NAME}**.` }
        : {
            tool: "propose_form",
            input: {
              template_key: "dpoa",
              employee_id: CORVINA.id,
              person_evidence: evidenceFrom(view, NAME),
              policy: "Standards of Conduct",
              what_happened: ACCOUNT,
              incident_date: "2026-12-15",
            },
          },
    ),
  );
  t.draftWrites({ observation: `Observed:\n${ACCOUNT}` });
  const thread = t.thread();
  await thread.say(`Can you create a deep clean CA for ${NAME}. Policy would be standards of conduct. ${ACCOUNT}`);
  const id = await thread.create();
  return t.values(id).policy_language ?? "";
}

export const DEC18_DIRECT_POLICY_CUT_OFF_CASES: ReplayCase[] = [
  {
    id: "dec18-direct-policy-standards-of-conduct-not-cut-off",
    title: "A loop card citing the Standards of Conduct for a deep clean not completed: Direct policy quotes the rule and its closing, never ending inside the list",
    report: REPORT,
    status: { open: `${FLAG} is off in production` },
    fixFlags: [FLAG],
    async run(t) {
      if (!t.loopOn?.() || !offline) return;
      const quoted = await directPolicy(t);
      expect(quoted, "no Direct policy was saved (the case proves nothing)").not.toBe("");
      expect(quoted, `Direct policy has no opening rule:\n${quoted}`).toMatch(/The Company expects Employees to follow rules of conduct/);
      expect(quoted, `Direct policy has no closing sentence:\n${quoted}`).toMatch(/with or without cause\./);
      expect(quoted).toMatch(/Failing to follow the policies and procedures of The Company/);
      // QA, 18 Dec 2026, "make sure policy doesnt get cut off": the whole section, every item, nothing left out.
      expect(quoted, `Direct policy left items out:\n${quoted}`).toMatch(/o Fighting or threatening violence/);
      expect(quoted, `Direct policy left items out:\n${quoted}`).not.toMatch(/^…$/m);
    },
  },
];
