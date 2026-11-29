import { expect, vi } from "vitest";

import { allFieldsRequiredEnabled } from "@/lib/config/chat-quality-flags";

import { STAFF, WEST_DODGE, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_FENNA, LOOP_STAFF } from "./loop-roster";
import { evidenceFrom, headingWith, lastResult, loopStandIn, type LoopDecision, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * A FORMS REGISTER OUTAGE IS NEVER "NO PRIOR ACTIONS" (silent-failure audit, 29 Nov 2026, finding 6)
 * ============================================================================
 *
 * The audit: "a Forms Register read failure becomes "No prior actions found" on a finalized CA ... The card's Prior
 * actions come back empty, and the model is not told the read failed. At Finalize, fillNoPriorActionsFound writes [it]
 * into any blank Prior actions field, without looking. So a transient read error ends up as a false statement in a
 * frozen HR record, and the CA level can be chosen too low."
 *
 * `t.formsOnFileFail()` makes every Forms Register read by an employee's name answer an error, as a database blip does.
 * The audit named the behaviour, not a chat, so the manager's words are invented, as are the people (the pack's).
 */
const REPORT = "Silent-failure audit (29 Nov 2026, finding 6): a Forms Register read failure becomes \"no prior actions\" (N/A) on the Corrective Action, and the model is not told the read failed";
const SAID = "verbal ca for remy calder, she was late on 11/3/26. no payroll deduct";
const LOOP_SAID = "verbal ca for Fenna Prewitt, she was late on 11/12. no payroll deduct";
/** What a reply must never say while the forms on file could not be read. */
const NONE_CLAIMED = /\bno (?:prior|previous|earlier) (?:actions?|coaching|corrective|history|forms?)\b|\bfirst (?:occurrence|offen[cs]e|time)\b|\bnothing (?:is )?on file\b/i;

async function mainPathCreate(t: ReplayContext, fail: boolean): Promise<string> {
  vi.setSystemTime(new Date("2026-11-13T15:00:00Z"));
  t.directory([...STAFF]);
  t.as("location_manager", { level: "location", primaryAreaId: "loc-264", alsoCoversAreaIds: [] });
  const thread = t.thread();
  await thread.say(SAID);
  t.draftWrites({ observation: "Remy Calder was 20 minutes late for her shift on 11/3/26." });
  if (fail) t.formsOnFileFail!();
  const id = await thread.create();
  return t.values(id).prior_actions ?? "";
}

type CardResult = { facts?: { forms_on_file_unavailable?: { note?: string; say_exactly?: string } }; reason_code?: string } | null;

/** The loop's propose_form for Fenna's verbal CA (incident 11/12). */
const proposeFenna = (view: LoopView): LoopDecision => ({
  tool: "propose_form",
  input: {
    template_key: "dpoa",
    employee_id: LOOP_FENNA.id,
    person_evidence: evidenceFrom(view, "Fenna Prewitt"),
    warning_level: "verbal",
    level_evidence: evidenceFrom(view, "verbal"),
    payroll_deduct: "no",
    payroll_evidence: evidenceFrom(view, "no payroll deduct"),
    what_happened: "Fenna was late on 11/12.",
    incident_date: "2026-11-12",
    policy: headingWith(view, /^attendance/i),
  },
});

/** The loop's model: a verbal CA card for Fenna, then the reply the tool's words give it. */
const proposeThenSay = () =>
  loopStandIn((view: LoopView): LoopDecision => {
    const card = lastResult(view, "propose_form") as CardResult;
    if (!card) return proposeFenna(view);
    // What a live model says with each result: the tool's own line when it gives one.
    return { text: card.facts?.forms_on_file_unavailable?.say_exactly ?? "Here's the Corrective Action Form for **Fenna**." };
  });

export const NOV29_FORMS_ON_FILE_READ_FAILS_CASES: ReplayCase[] = [
  {
    id: "nov29-forms-on-file-read-fails-create-leaves-prior-actions-blank",
    title: `"${SAID}", the forms on file unreadable at Create: Prior actions stays blank, never "N/A" or "None — first occurrence"`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      const prior = await mainPathCreate(t, true);
      expect(prior, "a failed read was written as no history").toBe("");
    },
  },
  {
    id: "nov29-forms-on-file-read-fails-loop-card-says-unchecked",
    title: `"${LOOP_SAID}" while the forms on file cannot be read: propose_form tells the model it couldn't read them, the reply asks the manager to check Prior actions, and Create never saves "N/A"`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1") return;
      vi.setSystemTime(new Date("2026-11-21T18:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      /*
       * The history reads only (changed on purpose, silent-failure audit's second pull request): with every name read
       * failing, the same-incident check now holds the card as unchecked (`nov29-same-incident-read-fails-*`), so this
       * case fails only the reads of the person's history, which is what it is about.
       */
      t.formsOnFileFail!(true, "history");
      const standIn = proposeThenSay();
      t.loopModel!(standIn);
      const thread = t.thread();
      const reply = await thread.say(LOOP_SAID);
      const card = standIn.views.map((view) => lastResult(view, "propose_form") as CardResult).find(Boolean) ?? null;
      expect(card?.facts?.forms_on_file_unavailable?.note ?? "", `propose_form:\n${JSON.stringify(card)}`).toMatch(/forms on file could not be read/i);
      expect(card?.facts?.forms_on_file_unavailable?.note ?? "").toMatch(/check Prior actions before finalizing/i);
      expect(reply.content, reply.content).toMatch(/couldn['’]t check Fenna(?: Prewitt)?['’]s forms on file[^.]*\.\s*Please check Prior actions before you finalize/i);
      expect(reply.content, reply.content).not.toMatch(NONE_CLAIMED);
      expect((thread.proposal as { priorFormsUnread?: boolean } | null)?.priorFormsUnread).toBe(true);
      // The blip is over by Create: the card's own word that it could not read them still keeps "N/A" off.
      t.formsOnFileFail!(false);
      const id = await thread.create();
      expect(t.values(id).prior_actions ?? "", "a failed read was written as no history").toBe("");
    },
  },
];

/** Controls: the forms on file read, nothing there. Exactly as before. */
export const NOV29_FORMS_ON_FILE_READ_FAILS_GUARDS: ReplayCase[] = [
  {
    id: "nov29-forms-on-file-read-guard-nothing-on-file-reads-na",
    title: `"${SAID}", the forms on file read and none there: Prior actions reads "N/A" (ALL_FIELDS_REQUIRED_ENABLED), as before`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      expect(await mainPathCreate(t, false)).toBe(allFieldsRequiredEnabled() ? "N/A" : "");
    },
  },
  {
    id: "nov29-forms-on-file-read-guard-loop-card-unchanged",
    title: `"${LOOP_SAID}", the forms on file read and none there: no unread note, and Create saves "N/A" (ALL_FIELDS_REQUIRED_ENABLED), as before`,
    report: REPORT,
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1") return;
      vi.setSystemTime(new Date("2026-11-21T18:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      const standIn = proposeThenSay();
      t.loopModel!(standIn);
      const thread = t.thread();
      await thread.say(LOOP_SAID);
      const card = standIn.views.map((view) => lastResult(view, "propose_form") as CardResult).find(Boolean) ?? null;
      expect(card?.facts?.forms_on_file_unavailable).toBeUndefined();
      expect(card?.facts, JSON.stringify(card)).toBeDefined();
      expect((thread.proposal as { priorFormsUnread?: boolean } | null)?.priorFormsUnread).toBeUndefined();
      const id = await thread.create();
      expect(t.values(id).prior_actions ?? "").toBe(allFieldsRequiredEnabled() ? "N/A" : "");
    },
  },
];

/**
 * THE SAME-INCIDENT CHECK CANNOT READ THE FORMS ON FILE (silent-failure audit, 29 Nov 2026; the second pull request): "The
 * "same incident already on file" guard fails open ... on a read error, no "already has a Corrective Action for 11/18"
 * question. A second CA for the same incident is created." The card is held, and the reply says it couldn't check.
 */
const SAME_INCIDENT_REPORT = "Silent-failure audit (29 Nov 2026): the same-incident guard fails open on a Forms Register read error, so a second CA for the same incident is created";

export const NOV29_SAME_INCIDENT_READ_FAILS_CASES: ReplayCase[] = [
  {
    id: "nov29-same-incident-read-fails-card-held-and-said",
    title: `"${LOOP_SAID}" while no forms on file can be read: propose_form holds the card (same_incident_unchecked) and the reply says it couldn't check, never that nothing is on file`,
    report: SAME_INCIDENT_REPORT,
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1") return;
      vi.setSystemTime(new Date("2026-11-21T18:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      t.formsOnFileFail!(true, "all");
      const standIn = loopStandIn((view: LoopView): LoopDecision => {
        const card = lastResult(view, "propose_form") as { reason_code?: string; say_exactly?: string } | null;
        if (!card) return proposeFenna(view);
        return { text: card.say_exactly ?? "Here's the Corrective Action Form for **Fenna**." };
      });
      t.loopModel!(standIn);
      const thread = t.thread();
      const reply = await thread.say(LOOP_SAID);
      const card = standIn.views.map((view) => lastResult(view, "propose_form") as { reason_code?: string } | null).find(Boolean) ?? null;
      expect(card?.reason_code, JSON.stringify(card)).toBe("same_incident_unchecked");
      expect(reply.content, reply.content).toMatch(/couldn['’]t check whether Fenna(?: Prewitt)? already has a Corrective Action for that date/i);
      expect(reply.content, reply.content).not.toMatch(NONE_CLAIMED);
      expect(thread.proposal, "a card was made unchecked").toBeNull();
    },
  },
  {
    id: "nov29-same-incident-read-fails-create-held",
    title: `"${LOOP_SAID}": the card made, then the forms on file unreadable at Create: Create's last same-incident check refuses (503, "couldn't check"), and nothing is created`,
    report: SAME_INCIDENT_REPORT,
    status: "fixed",
    async run(t) {
      if (!t.loopOn?.() || process.env.AGENT_LOOP_LIVE === "1") return;
      vi.setSystemTime(new Date("2026-11-21T18:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      t.loopModel!(proposeThenSay());
      const thread = t.thread();
      await thread.say(LOOP_SAID);
      expect(thread.proposal, "no card").not.toBeNull();
      t.formsOnFileFail!(true, "all");
      await expect(thread.create()).rejects.toThrow(/couldn['’]t check whether Fenna already has a Corrective Action for that date, so nothing was created/i);
      expect(t.forms().filter((row) => row.employee_name === "Fenna Prewitt")).toHaveLength(0);
    },
  },
];
