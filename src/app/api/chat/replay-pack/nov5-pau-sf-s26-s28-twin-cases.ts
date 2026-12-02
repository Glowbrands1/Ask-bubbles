import { expect, vi } from "vitest";

import { STAFF, WEST_DODGE, type DirectoryRow, type ReplayCase, type ReplayContext } from "./cases";

/**
 * ============================================================================
 * PAU'S sf-s26, sf-s27, sf-s28, TWINS (the sibling app's production, relayed
 * by QA, 5 Nov 2026), in this app's terms (store): names and chat flow
 * ============================================================================
 *
 * Cases only: OPEN with today's production flags, no fixFlags until a fix
 * exists. The manager's turns are verbatim; "Employee R" is invented
 * (Thessaly Brandt; "Thesaly Brant" for the misspelling). The manager is the
 * actor.
 *
 *   sf-s26  "Edit [misspelled Employee R] CA" asked who the form is for; in a
 *           new chat "Change Employee R CA" started a new form ("You haven't
 *           told me what happened yet"). Expected: the existing CA opens for
 *           editing.
 *   sf-s27  "Create a coaching form." → "Employee R" → "Everything I need is
 *           here … I have the employee and the store." with no incident.
 *           Expected: it asks what happened; never says it is ready.
 *   sf-s28  "can i give a ca for not signing off on the cleaning check list" →
 *           "can you write me a ca for Employee R from <store>" → "You
 *           haven't told me what happened yet", and the Observation was the
 *           question. Expected: the previous turn's incident is used.
 */

type T = ReplayContext;

const THESSALY: DirectoryRow = {
  id: "e-thessaly-brandt",
  firstName: "Thessaly",
  lastName: "Brandt",
  preferredFirstName: null,
  employmentStatus: "active",
  locationIds: ["loc-264"],
  positionName: "Team Member Part Time",
};

/** The invented person of this file (a function: the registry reads exported arrays as cases). */
export function pauSfS26S28TwinPeople(): readonly DirectoryRow[] {
  return [THESSALY];
}

const READY = /Everything I need is here|I have the employee/i;
const ASKS_WHAT = /what happened|tell me (?:more )?(?:about )?what|haven't told me what happened/i;
const NO_ACCOUNT = /haven't told me what happened yet/i;
const ASKS_WHO = /Who is this (?:\*\*[^*]+\*\* |form )?for\?/i;

function start(t: T) {
  vi.setSystemTime(new Date("2026-11-05T15:00:00Z"));
  t.directory([...STAFF, THESSALY]);
  t.as("location_manager", WEST_DODGE);
}

/** A Corrective Action already on file for Thessaly Brandt (made in an earlier chat). */
async function existingCa(t: T): Promise<string> {
  const earlier = t.thread();
  await earlier.say("I need a corrective action for Thessaly Brandt, she was late opening the store on Monday");
  t.draftWrites({ observation: "Observed:\nThessaly Brandt opened the store late on Monday." });
  return earlier.create();
}

export const NOV5_PAU_SF_S26_S28_TWIN_CASES: ReplayCase[] = [
  {
    id: "nov5-twin-sf-s26-edit-misspelled-ca",
    title: "sf-s26: \"Edit Thesaly Brant CA\" (misspelled) opens Thessaly Brandt's existing Corrective Action; never \"Who is this form for?\"",
    report: "Pau via QA, 5 Nov 2026, sf-s26: \"Edit [misspelled Employee R] CA\" → the bot asked who the form is for",
    status: { open: "asks who the form is for instead of opening the existing Corrective Action" },
    // QA's B4 (10 Nov 2026): the sibling app's fix, ported (`forms/reopen-close-spelling.ts`).
    fixFlags: ["REOPEN_BY_ANY_OPEN_VERB_ENABLED", "REOPEN_CLOSE_SPELLING_ENABLED"],
    async run(t: T) {
      start(t);
      const id = await existingCa(t);
      const reply = await t.thread().say("Edit Thesaly Brant CA");
      expect(reply.content, `asks who instead of opening the CA on file:\n${reply.content}`).not.toMatch(ASKS_WHO);
      expect(reply.formOpened?.instanceId, `the existing Corrective Action is not opened:\n${reply.content}`).toBe(id);
    },
  },
  {
    id: "nov5-twin-sf-s26-change-ca-new-chat",
    title: "sf-s26: in a new chat, \"Change Thessaly Brandt CA\" opens her existing Corrective Action; never a new form \"You haven't told me what happened yet\"",
    report: "Pau via QA, 5 Nov 2026, sf-s26: in a new chat \"Change Employee R CA\" → a new form, \"You haven't told me what happened yet\"",
    status: { open: "starts a new Corrective Action instead of opening the one on file" },
    // REOPEN_BY_ANY_OPEN_VERB_ENABLED (QA, 6 Nov 2026): "CA" after the name is read as the Corrective Action Form.
    fixFlags: ["REOPEN_BY_ANY_OPEN_VERB_ENABLED"],
    async run(t: T) {
      start(t);
      const id = await existingCa(t);
      const reply = await t.thread().say("Change Thessaly Brandt CA");
      expect(reply.content, `a new form is started:\n${reply.content}`).not.toMatch(NO_ACCOUNT);
      expect(reply.formOpened?.instanceId, `the existing Corrective Action is not opened:\n${reply.content}`).toBe(id);
    },
  },
  {
    id: "nov5-twin-sf-s27-coaching-name-only-asks-what-happened",
    title: "sf-s27: \"Create a coaching form.\" → \"Thessaly Brandt\": asks what happened; never \"Everything I need is here\"",
    report: "Pau via QA, 5 Nov 2026, sf-s27: \"Create a coaching form.\" → \"Employee R\" → \"Everything I need is here … I have the employee and the store.\" with no incident",
    // Changed on purpose (flag now on in production, 29 Nov): COACHING_ASKS_WHAT_HAPPENED_ENABLED is on in Vercel production, so
    // this holds there; it was open (said "Everything I need is here … I have the employee and the store." with no incident).
    status: "fixed",
    fixFlags: ["COACHING_ASKS_WHAT_HAPPENED_ENABLED"],
    async run(t: T) {
      start(t);
      const thread = t.thread();
      await thread.say("Create a coaching form.");
      const reply = await thread.say("Thessaly Brandt");
      expect(reply.content, `says it is ready with no incident:\n${reply.content}`).not.toMatch(READY);
      expect(reply.content, `does not ask what happened:\n${reply.content}`).toMatch(ASKS_WHAT);
    },
  },
  {
    id: "nov5-twin-sf-s28-incident-from-previous-turn",
    title: "sf-s28: \"can i give a ca for not signing off on the cleaning check list\" → \"can you write me a ca for Thessaly Brandt from west dodge\": the card uses the earlier incident",
    report:
      "Pau via QA, 5 Nov 2026, sf-s28 (twin): \"can i give a ca for not signing off on the cleaning check list\" → \"can you write me a ca for Employee R from <store>\" → \"You haven't told me what happened yet\", the Observation was the question",
    status: { open: "\"You haven't told me what happened yet\"; the earlier turn's incident is not used" },
    // QA's audit of open cases (11 Nov 2026): holds with INCIDENT_FROM_EARLIER_TURN (merged, off in production), as its twin s28-incident-scope.
    fixFlags: ["INCIDENT_FROM_EARLIER_TURN_ENABLED"],
    async run(t: T) {
      // This app writes "You haven't told me what happened yet" with no flag.
      try {
        start(t);
        const thread = t.thread();
        await thread.say("can i give a ca for not signing off on the cleaning check list");
        const reply = await thread.say("can you write me a ca for Thessaly Brandt from west dodge");
        expect(reply.content, `the earlier turn's incident is not used:\n${reply.content}`).not.toMatch(NO_ACCOUNT);
        expect(reply.content, `the question is the Observation:\n${reply.content}`).not.toMatch(/Observation[^\n]*can you write me/i);
        expect(thread.proposal, `no Corrective Action card for Thessaly Brandt:\n${reply.content}`).toMatchObject({ templateKey: "dpoa", employeeName: "Thessaly Brandt" });
      } finally {
        // nothing to restore
      }
    },
  },
  {
    id: "nov5-twin-sf-s28-incident-scope",
    title: "sf-s28: \"can i give a ca for not signing off on the cleaning check list\" → \"write a ca for Thessaly Brandt from west dodge\": the question is the account",
    report:
      "Pau via QA, 5 Nov 2026, sf-s28 (twin): the earlier question that says what happened was dropped from the form's turns, so the card said \"You haven't told me what happened yet\". Turn 2 says \"write a ca\" here: \"can you write me a ca\" makes no card in this app until the WRITES_THE_FORM change (the case above).",
    status: { open: "\"You haven't told me what happened yet\": the question naming nobody is dropped from the form's turns" },
    fixFlags: ["INCIDENT_FROM_EARLIER_TURN_ENABLED"],
    async run(t: T) {
      start(t);
      const thread = t.thread();
      await thread.say("can i give a ca for not signing off on the cleaning check list");
      const reply = await thread.say("write a ca for Thessaly Brandt from west dodge");
      expect(thread.proposal, `no Corrective Action card for Thessaly Brandt:\n${reply.content}`).toMatchObject({ templateKey: "dpoa", employeeName: "Thessaly Brandt" });
      expect(reply.content, `the earlier question's incident is not used:\n${reply.content}`).not.toMatch(NO_ACCOUNT);
    },
  },
  {
    id: "nov5-twin-sf-s28-control-policy-question",
    title: "sf-s28 control: \"what does the manual say about shirts?\" → \"write a ca for Thessaly Brandt from west dodge\": a policy question is still no account, with INCIDENT_FROM_EARLIER_TURN on",
    report: "Pau via QA, 5 Nov 2026: the sf-s28 change keeps only a question about the Corrective Action that says what happened; any other question stays out of the account.",
    status: "fixed",
    async run(t: T) {
      vi.stubEnv("INCIDENT_FROM_EARLIER_TURN_ENABLED", "true");
      try {
        start(t);
        const thread = t.thread();
        await thread.say("what does the manual say about shirts?");
        const reply = await thread.say("write a ca for Thessaly Brandt from west dodge");
        expect(thread.proposal, `no Corrective Action card for Thessaly Brandt:\n${reply.content}`).toMatchObject({ templateKey: "dpoa", employeeName: "Thessaly Brandt" });
        expect(reply.content, `the shirt question was read as the account:\n${reply.content}`).toMatch(NO_ACCOUNT);
        expect(reply.content, `the shirt question is on the card:\n${reply.content}`).not.toMatch(/Observation[^\n]*shirts/i);
      } finally {
        vi.unstubAllEnvs();
      }
    },
  },
];
