import { expect, vi } from "vitest";

import { seedTemplates } from "@/lib/forms/forms-guide-answer";
import { activePermissionMatrix, hasPermission } from "@/lib/permissions";
import type { Permission } from "@/types";

import { STAFF, WEST_DODGE, type ReplayCase, type ReplayContext } from "./cases";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * "WHAT IS A CA?" AND "WHICH FORMS CAN I CREATE HERE?" REACH THE MODEL FROM THE FORMS LIBRARY, IN THE LOOP (FORMS_GUIDE_ENABLED)
 * ============================================================================
 *
 * The owner, 26 Oct 2026: "guide managers on the differences of each form, like what is a CA, what is coaching and so
 * on. Read the forms and that should be the answer." (CLAUDE.md section 5). The chat route answers it on its own path
 * (`nov10-forms-guide-cases.ts`), after the tool loop; production's loop answers most turns and never reaches it: from
 * 21 to 25 Nov 2026 production's loop answered "Which forms can I create here?" ten times with no tool call, from the
 * per-turn form list alone, and the lists differed. With the flag on, the loop reads the guide as a tool,
 * read_forms_guide. These cases run the real chat route with production's flags, ask in a manager's words, and assert
 * the forms' own template words reach the model: the prompt names the tool, and its result carries the Corrective
 * Action Form's own description and what this Location Manager may create.
 */
const FLAG = "FORMS_GUIDE_ENABLED";
const REPORT = "The owner, 26 Oct 2026: \"guide managers on the differences of each form, like what is a CA\"; production's loop, 21-25 Nov 2026: \"Which forms can I create here?\" answered with no read of the forms library";
const offline = process.env.AGENT_LOOP_LIVE !== "1";

type GuideOutput = {
  guide_answer?: { untrusted_text: string };
  forms?: { form: string; what_it_is?: { untrusted_text: string }; records?: { untrusted_text: string }; who_can_create: string[]; you_can_create: boolean }[];
};

const seed = (key: string) => seedTemplates().find((entry) => entry.key === key)!;
const firstSentence = (text: string) => /^(.+?[.!?])(?:\s|$)/.exec(text.trim())?.[1] ?? text.trim();

async function ask(t: ReplayContext, words: string) {
  vi.setSystemTime(new Date("2026-11-29T16:00:00Z"));
  t.directory([...STAFF]);
  t.as("location_manager", WEST_DODGE);
  const model = loopStandIn((view: LoopView) => (lastResult(view, "read_forms_guide") ? { text: "Here's what the forms library says." } : { tool: "read_forms_guide", input: { question: words } }));
  t.loopModel!(model);
  const reply = await t.thread().say(words);
  const output = model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_forms_guide")).at(-1)?.output as GuideOutput | undefined;
  return { model, output, reply };
}

const loopCase = (id: string, words: string, title: string, check: (got: Awaited<ReturnType<typeof ask>>) => void): ReplayCase => ({
  id,
  title,
  report: REPORT,
  // Production has FORMS_GUIDE_ENABLED on (production-flags.json): the case holds there once the loop has the tool.
  status: "fixed",
  fixFlags: [FLAG],
  async run(t) {
    // Production's loop only (a stand-in model): the stand-in calls the tool, so it does not run against the live model.
    if (!offline) return;
    expect(t.loopOn?.(), "the loop is off in this run").toBe(true);
    const got = await ask(t, words);
    expect(got.model.views[0]?.system, "the prompt does not name read_forms_guide").toContain("- read_forms_guide:");
    expect(got.output, `read_forms_guide did not reach the model:\n${got.reply.content}`).toBeDefined();
    check(got);
    expect(got.reply.formProposal, "a forms question made a card").toBeUndefined();
  },
});

export const NOV29_FORMS_GUIDE_LOOP_CASES: ReplayCase[] = [
  loopCase(
    "nov29-forms-guide-loop-what-is-a-ca",
    "What is a CA?",
    "\"What is a CA?\" (a Location Manager, the loop): read_forms_guide gives the model the Corrective Action Form's own description and sections from the template, and that this manager can create it",
    ({ output }) => {
      const ca = seed("dpoa");
      expect(output!.guide_answer?.untrusted_text, "the guide's answer is not the template's").toContain(`**${ca.name}** — ${ca.description}`);
      expect(output!.guide_answer?.untrusted_text).toContain("What it records: ");
      expect(output!.guide_answer?.untrusted_text).toContain("You can create it");
      const listed = output!.forms!.find((entry) => entry.form === ca.name);
      expect(listed?.what_it_is?.untrusted_text, "the Corrective Action Form's own words are not in the result").toBe(firstSentence(ca.description));
      expect(listed?.you_can_create, "a Location Manager may create a Corrective Action Form").toBe(true);
      expect(listed?.who_can_create).toContain("Location Manager");
    },
  ),
  loopCase(
    "nov29-forms-guide-loop-which-forms-can-i-create",
    "which forms can I create here?",
    "\"which forms can I create here?\" (a Location Manager, the loop): read_forms_guide gives the model exactly the forms the role matrix lets a Location Manager create, and the ones it does not",
    ({ output }) => {
      const mine = seedTemplates()
        .filter((entry) => hasPermission(activePermissionMatrix(), "location_manager", entry.requiredPermission as Permission))
        .map((entry) => entry.name)
        .sort();
      expect(mine.length).toBeGreaterThan(1);
      expect(output!.guide_answer?.untrusted_text, "the guide's list is not the role's").toContain(`As a Location Manager you can create these ${mine.length} forms in Ask Bubbles:`);
      for (const name of mine) expect(output!.guide_answer?.untrusted_text).toContain(`- ${name}`);
      expect(output!.forms!.filter((entry) => entry.you_can_create).map((entry) => entry.form).sort(), "you_can_create is not the role matrix's answer").toEqual(mine);
      // EPPs are District Manager and above: listed as forms, never as this manager's.
      const epp = output!.forms!.find((entry) => entry.form === seed("tsd-epp").name);
      expect(epp?.you_can_create).toBe(false);
    },
  ),
];
