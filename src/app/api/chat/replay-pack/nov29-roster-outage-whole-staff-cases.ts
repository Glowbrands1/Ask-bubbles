import { expect, vi } from "vitest";

import { STAFF, WEST_DODGE, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_FENNA, LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * A STAFF-LIST OUTAGE IS NEVER "I COULDN'T FIND ANYONE" (the audit of 29 Nov 2026, item 5)
 * ============================================================================
 *
 * E1 (#1238, `nov28-roster-outage-not-off-roster-cases.ts`) fixed the agent loop's roster read. Two paths read the
 * roster without it, and on a directory outage still said the store had nobody:
 *
 *   "a coaching form for my whole staff"                 the staff picker: "I couldn't find anyone on the directory
 *                                                        for **<store>**."
 *   "create this coaching form for everyone on my team"  one draft each: "I couldn't find anyone on the directory for
 *                                                        **<store>**, so nothing was created." Reached from the chat
 *                                                        route and from the loop's coach_team.
 *
 * Each must say the staff list couldn't be checked right now and to try again in a moment. With production's flags a
 * COACHING form for the whole staff is the team card (WHOLE_TEAM_COACHING), so the picker is reached by any other
 * form for the whole staff; the case below asks for a Corrective Action Form in the same words. Invented people only
 * (`STAFF`, `loop-roster.ts`).
 */
const REPORT = "The audit of 29 Nov 2026, item 5: the E1 staff-list fix covers the agent loop only; the whole-staff picker and coaching for everyone still say \"I couldn't find anyone on the directory\" on an outage";
const WHOLE_STAFF = "a coaching form for my whole staff";
const EVERYONE = "create this coaching form for everyone on my team";
const NOBODY = /couldn['’]t find anyone|could not find anyone|no one on the directory|nobody on the directory/i;
const UNCHECKED = /staff list couldn't be checked right now[\s\S]*try again in a moment/;

/** The team Coaching card, created while the directory answers; the thread has it open. */
async function teamDraft(t: ReplayContext) {
  t.directory([...STAFF]);
  t.as("location_manager", WEST_DODGE);
  const thread = t.thread();
  await thread.say("Create a coaching form.");
  await thread.say("for the whole store");
  expect(thread.proposal).toMatchObject({ templateKey: "coaching", subject: "team" });
  t.draftWrites({ coaching_details: "All guests must be greeted at the door. Everyone restocks the soap shelf before close." });
  await thread.create();
  return thread;
}

export const NOV29_ROSTER_OUTAGE_WHOLE_STAFF_CASES: ReplayCase[] = [
  {
    id: "nov29-roster-outage-everyone-on-my-team-route",
    title: `"${EVERYONE}" with the team card open while the staff list cannot be read: couldn't be checked, try again; never "couldn't find anyone"; nothing created`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      const thread = await teamDraft(t);
      const before = t.forms().length;
      t.rosterFails!();
      const reply = await thread.say(EVERYONE);
      expect(reply.content, reply.content).toMatch(UNCHECKED);
      expect(reply.content, reply.content).not.toMatch(NOBODY);
      expect(reply.content, reply.content).not.toMatch(/create all \d+/);
      expect(t.forms().length, "a draft was created while the staff list could not be read").toBe(before);
    },
  },
  {
    id: "nov29-roster-outage-everyone-on-my-team-loop",
    title: `"${EVERYONE}" through the loop's coach_team while the staff list cannot be read: app_reply says it couldn't be checked, never "couldn't find anyone"`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1") return;
      vi.setSystemTime(new Date("2026-11-29T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      let said = "";
      const standIn = loopStandIn((view: LoopView) => {
        const last = view.turns.filter((turn) => turn.role === "user").at(-1)?.text ?? "";
        // The loop's own check hands a reply back as a new turn: the stand-in says app_reply as given again.
        if (last.startsWith("[app check]") && said) return { text: said };
        if (/everyone/i.test(last)) {
          const team = lastResult(view, "coach_team") as { app_reply?: { untrusted_text?: string }; error?: string } | null;
          if (!team) return { tool: "coach_team", input: {} };
          said = team.app_reply?.untrusted_text ?? String(team.error);
          return { text: said };
        }
        if (lastResult(view, "propose_form")) return { text: "Here is the card." };
        return { tool: "propose_form", input: { template_key: "coaching", employee_id: LOOP_FENNA.id, what_happened: "Fenna Prewitt was coached on restocking the soap shelf before close on 11/27/26." } };
      });
      t.loopModel!(standIn);
      const thread = t.thread();
      await thread.say("coaching for fenna prewitt, she was coached on restocking the soap shelf before close on 11/27/26");
      t.draftWrites({ coaching_details: "Fenna Prewitt was coached on restocking the soap shelf before close on 11/27/26." });
      await thread.create();
      const before = t.forms().length;
      t.rosterFails!();
      const reply = await thread.say(EVERYONE);
      const team = standIn.views.map((view) => lastResult(view, "coach_team")).find(Boolean) as { app_reply?: { untrusted_text?: string } } | null;
      expect(team?.app_reply?.untrusted_text ?? "", JSON.stringify(team)).toMatch(UNCHECKED);
      // The loop's own honesty check takes "try again" sentences out of a reply (`PROMISES_LATER_WORK` in run.ts), as it
      // does for E1's find_staff reply; what is left still says the list couldn't be checked.
      expect(reply.content, reply.content).toMatch(/staff list couldn't be checked right now/);
      expect(reply.content, reply.content).not.toMatch(NOBODY);
      expect(t.forms().length).toBe(before);
    },
  },
  {
    id: "nov29-roster-outage-whole-staff-never-nobody",
    title: `"${WHOLE_STAFF}" while the staff list cannot be read: never "couldn't find anyone on the directory"`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-11-29T16:00:00Z"));
      t.directory([...STAFF]);
      t.as("location_manager", WEST_DODGE);
      t.rosterFails!();
      const reply = await t.thread().say(WHOLE_STAFF);
      expect(reply.content, reply.content).not.toMatch(NOBODY);
    },
  },
  {
    id: "nov29-roster-outage-whole-staff-picker",
    title: '"a corrective action form for my whole staff" (the picker, with production\'s flags) while the staff list cannot be read: couldn\'t be checked, try again; never "couldn\'t find anyone"',
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-11-29T16:00:00Z"));
      t.directory([...STAFF]);
      t.as("location_manager", WEST_DODGE);
      t.rosterFails!();
      const reply = await t.thread().say("a corrective action form for my whole staff");
      expect(reply.formProposal ?? null, "a card was made for the whole staff").toBeNull();
      expect(reply.content, reply.content).toMatch(UNCHECKED);
      expect(reply.content, reply.content).not.toMatch(NOBODY);
    },
  },
];
