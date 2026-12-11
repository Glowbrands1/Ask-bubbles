import { expect, vi } from "vitest";

/**
 * ============================================================================
 * THE REPLAY PACK'S CASES — ONE PER REPORTED CHAT
 * ============================================================================
 *
 * Each case is a production chat a manager, HR or QA reported: their exact
 * words, every person invented (the repository is public), and the shared
 * login, store and roles as they were. `run` drives the chat through the real
 * route (see `replay-pack-e2e.test.ts`) and asserts what must hold — an
 * invariant, never a model's wording.
 *
 * `status`: "fixed" holds with production's flags today; `{ open: … }` is still
 * broken in production and says what would fix it. `fixFlags`: with these on
 * (and production's), the case must hold — the fix covers the path production
 * takes. Add a case for every new report, before the fix.
 */

export interface ReplayAnswer {
  content: string;
  /** FORM_EDIT_SOURCE_TURN_ENABLED: the reply was about the open form; `unwritten` is the manager's turn it did not write. */
  formReply?: { instanceId: string; unwritten?: string; answer?: true };
  formProposal?: { templateKey?: string; employeeName?: string | null; employeeRole?: string | null; status?: string; subject?: string; locationId?: string | null; closeMatchNote?: string; formDate?: string | null; supportsInlineDraft?: boolean };
  formUpdate?: { instanceId: string; updated: string[] };
  formOpened?: { instanceId: string };
  /** A calendar reminder card (propose_reminder): shown, never saved by the AI. */
  reminderProposal?: { title: string; date: string; time: string | null; visibility: "only_me" | "my_team" };
  /** The answer's source cards, as the route returns them. */
  citations?: { documentTitle?: string; locator?: string; excerpt?: string }[];
}

export interface ReplayThread {
  /** `reading`: what the stand-in reading models return this turn (e.g. `{ employeeName }`, the name as typed); none by default. */
  /** `extra`: other request fields the browser can send (e.g. the answer mode, ANSWER_MODE_ON_LOOP). */
  say(text: string, reading?: Record<string, unknown>, extra?: Record<string, unknown>): Promise<ReplayAnswer>;
  /** `store`: the store the manager picks on the card before Create (the browser's picker; board f140). */
  create(store?: string): Promise<string>;
  /** Create from the latest card for this person (an earlier card still on screen). */
  createCard?(employeeName: string, store?: string): Promise<string>;
  /** The chat as the browser holds it. */
  readonly conversation?: readonly import("@/types").ChatMessage[];
  readonly proposal: ReplayAnswer["formProposal"] | null;
  readonly instanceId: string | null;
}

export interface ReplayContext {
  /**
   * A browser tab's thread. `options.conversationId`: join this conversation id (a second tab on the same chat, e.g.
   * a duplicated tab); `options.idPrefix`: this tab's message ids (browsers mint distinct ids; default "m").
   */
  thread(options?: { readonly conversationId?: string; readonly idPrefix?: string }): ReplayThread & { readonly conversationId?: string };
  /** `subject`: who is signed in (default "qa-manager"), for a case with two people (port from the sibling app, HR approval). */
  as(role: string, scope: unknown, subject?: string): void;
  directory(rows: readonly DirectoryRow[]): void;
  /** Every knowledge search's query this case, in order (POLICY_CARRY_RETRIEVAL, 12 Nov 2026). */
  searches?(): string[];
  /** What the knowledge search returns this case, as indexed rows (port of the sibling app's helper, 26 Nov 2026). */
  knowledgeHas?(rows: readonly Record<string, unknown>[]): void;
  /**
   * The full policy manual a policy question reads (`loadFullManualPlan`), as indexed chunks; this case only. Without
   * it the pack reads no manual. Used to put a source excerpt through the production path.
   */
  fullManual?(document: { id: string; title: string; chunks: readonly unknown[] }): void;
  /** Chunks the pinned policy manual also has, this case only (ported from the sibling app's pack); none by default. */
  manualAlsoHas?(chunks: readonly Record<string, unknown>[]): void;
  /** The pinned policy manual's chunks in place of the pack's CA sections (e.g. production's rows), this case only. */
  manualIs?(chunks: readonly Record<string, unknown>[]): void;
  /** What the drafting model writes at Create. */
  /** `extra`: other fields of the draft tool's input, e.g. `{ offense_basis: "sales" }` (CA_SALES_POLICY_ENABLED). */
  draftWrites(values: Record<string, string>, checked?: Record<string, string[]>, extra?: Record<string, unknown>): void;
  /** What the revision model writes on the next revision. */
  /** `checked`: boxes the revision ticks too, e.g. `{ offense_type: ["standards_of_conduct"] }` (Coding-2, 14 Nov 2026). */
  revisionWrites(values: Record<string, string>, checked?: Record<string, string[]>): void;
  /** What the answering model says on its next turns (null: the default answer). */
  modelSays(text: string | null): void;
  /** What the slot model reads on the next turns (record_intent_slots), as a production trace shows it. */
  slotsRead(slots: Record<string, unknown>): void;
  /**
   * FORM_EDIT_TOOL_IN_STREAM_ENABLED: on its next turn that is offered
   * `edit_form`, the answering model calls it with this input (null: it does
   * not). Its text that turn is `modelSays`'s.
   */
  modelCallsEditTool?(input: unknown | null): void;
  /** FORM_EDIT_TOOL_IN_STREAM_ENABLED: how many answering calls were offered `edit_form`, and its DATA block on the last. */
  editToolOffers?(): { offered: number; lastData: string | null };
  /** Step B's form-patch model: its raw outputs, one per call in order (null: the call falls back). Unscripted calls fall back. */
  patchWrites(outputs: readonly unknown[]): void;
  /** Step B's form-patch model, by the manager's latest message (exact text): its raw output for that turn; a message not listed falls back. */
  patchReads?(byLatest: Readonly<Record<string, unknown>>): void;
  /**
   * EDIT_SEES_SAVED_FORM_ENABLED: the patch model's outputs on the check rounds (after a write, with the saved form), in
   * order. Past the end it confirms (no set, no clear); `null` is a fallback. Every scripted round is in the case file.
   */
  patchChecks?(outputs: readonly unknown[]): void;
  /** EDIT_SEES_SAVED_FORM_ENABLED: how many check rounds the patch model was asked this case. */
  patchCheckCalls?(): number;
  /** CARD_CHECKED_AGAINST_WORDS_ENABLED: the card check's model outputs, in order; past the end it falls back. */
  cardChecks?(outputs: readonly unknown[]): void;
  /** CARD_CHECKED_AGAINST_WORDS_ENABLED: how many card-check model calls this case made. */
  cardCheckCalls?(): number;
  /** Fault injection (QA, 9 Nov 2026): from now on, a save of the form's values that includes this field fails (the save throws). */
  failSavesOf?(field: string): void;
  /** Fault injection (DRAFT_WRITE_NEVER_SILENT_ENABLED): the draft route's next one-writer write also carries this field, once; the real writer refuses it and, all or nothing, the whole write. */
  draftWriteCarries?(field: string): void;
  calls(): { chat: number; draft: number; revision: number; tool: number; patch: number };
  forms(): Record<string, unknown>[];
  /** The FORMS ON FILE block the answering model was last given (empty when none): FORMS_ON_FILE_DATE_RANGE, 18 Nov 2026. */
  lastFormRecords?(): string;
  /** The attached files the answering model (the older path) was last given, as content blocks (none: []). Chat attachments, 26 Nov 2026. */
  lastAttachments?(): readonly unknown[];
  /** The REPORT DATA block the answering model was last given (empty when none): Google reviews in chat, 18 Nov 2026. */
  lastReportData?(): string;
  /**
   * The Google Reviews page's day, month-by-month figures and removed reviews for this case (10 Dec 2026; see
   * `GoogleReviewsMonthsOnFile`). Unset, the fixed figures of 18 Nov 2026 and no removed review.
   */
  googleReviewsMonthsOnFile?(data: GoogleReviewsMonthsOnFile): void;
  /** The answering model's last system prompt (its report-figure rule): Google reviews in chat, 18 Nov 2026. */
  lastSystem?(): string;
  values(instanceId: string): Record<string, string>;
  /** The ticked options of each checkbox group (form_instance_values.checked); groups with none are left out. */
  checked(instanceId: string): Record<string, string[]>;
  /** What the drafting model was given, one entry per draft written. */
  draftPrompts(): string[];
  /**
   * What the revision model was HANDED, one prompt per revision call (its user message, as text).
   * Assert on this, not only on the saved form: the stand-in writes whatever `revisionWrites` scripts,
   * whatever it was handed.
   */
  revisionPrompts(): string[];
  /** The drafting model's system prompt, one entry per draft written. */
  draftSystems?(): string[];
  /** The draft call's tools as sent, one JSON string per call. */
  draftTools(): string[];
  /** The draft route's POST for this form, as a redraft sends it (`keepManagerValues`); the route's response. */
  redraft(instanceId: string, notes: string): Promise<Record<string, unknown>>;
  /** The card's Save, through the real PATCH route as the current identity (owner, 24 Nov 2026: editing a form waiting for HR). */
  saveOnCard?(instanceId: string, values: Record<string, string>): Promise<Record<string, unknown>>;
  /** The manager types on the form and saves (filled by the manager). */
  typeOnForm(instanceId: string, values: Record<string, string>): void;
  /** Tick a form's checkbox groups (form_instance_values.checked), as a form on file holds them: its warning level, its boxes. */
  checkOnForm?(instanceId: string, checked: Record<string, string[]>): void;
  /** The real template and current version ids of a form, for a row a case puts on file directly (its values then load as a saved form's). */
  templateIds?(key: string): { template_id: string; template_version_id: string };
  /** Production's race: the next message arrives before the drafting model's values are saved. */
  draftNotYetSaved(instanceId: string): void;
  /** The rows a table holds now (HR approval, 23 Nov 2026: the form a case marks as sent to HR). */
  rows?(table: string): Record<string, unknown>[];
  /** Adds rows to a table of the case's database (HR approval, 23 Nov 2026: the approver's `form_hr_approvers` row). */
  addRows?(table: string, rows: readonly Record<string, unknown>[]): void;
  /*
   * THE AGENT LOOP (AGENT_LOOP_ENABLED; ported from the sibling app's pack, QA 21 Nov 2026). Off in this app's production,
   * so a case that never calls `loopModel` runs exactly as before.
   */
  /** Whether AGENT_LOOP_ENABLED is on for this run. */
  loopOn?(): boolean;
  /**
   * The loop's model for this case (`loop-stand-in.ts`), and the loop turned on for this case's signed-in manager only
   * (AGENT_LOOP_ENABLED on, AGENT_LOOP_USERS listing them); both switches are restored after the case.
   * `scripted` (QA's live regression triage, 22 Nov 2026): the stand-in plays even in a live run (AGENT_LOOP_LIVE), for a
   * case whose condition is the app's own (a timeout, a stalled model) or a tool input the stand-in sends on purpose (a
   * control with evidence the manager never wrote): the real model would not produce it, so the case would test nothing.
   */
  loopModel?(standIn: import("./loop-stand-in").LoopStandIn, options?: { readonly scripted?: boolean }): void;
  /** Fault injection: from now on, the loop's roster read (find_staff) fails, as a directory outage would. */
  rosterFails?(): void;
  /**
   * Fault injection (audit, 29 Nov 2026): from now on, every Forms Register read by an employee's name (the forms on
   * file) answers an error; `false` ends it (the blip is over). `which` "history": only the reads of a person's whole
   * history (no form-date filter) fail, so the same-incident check for one day still reads.
   */
  formsOnFileFail?(on?: boolean, which?: "all" | "history"): void;
  /**
   * The signed-in manager's forms visibility designation (`forms_all_store_access`), this case only: mode `all` reads
   * every store's forms on file, as production's district managers have it (the round-2 tester's harness patch, QA 22 Nov).
   */
  formsAllStoreAccess?(mode?: "all" | "woven_affiliations"): void;
  /** Woven's own name for a registered store, by store id (`woven_location_map`), this case only (U54, 22 Nov 2026). */
  wovenStoreNames?(names: Readonly<Record<string, string>>): void;
  /** Watches the loop's entry point (`runAgentTurn`): how many turns entered it since, and `stop` to unwatch. */
  watchLoopEntries?(): { entered(): number; stop(): void };
}

export interface DirectoryRow {
  id: string;
  firstName: string;
  lastName: string;
  preferredFirstName: string | null;
  employmentStatus: string;
  locationIds: string[];
  positionName: string | null;
  /** Woven's primary store for this person (the loop's store_from_woven); none unless a case gives one. */
  primaryLocationId?: string;
  /** NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED: Woven places this person at no store (a corporate office), as the staff list marks them. */
  nonLocation?: boolean;
}

/**
 * `t.googleReviewsMonthsOnFile(data)` (10 Dec 2026): the Google Reviews page's day (`today`, Central `yyyy-mm-dd`), each
 * store's qualifying reviews per month (store code → `yyyy-mm` → count; a month not given is 0; every store counts from
 * Dec 2025), and the reviews Google removed (read only with GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED on).
 */
export interface GoogleReviewsMonthsOnFile {
  today: string;
  months: Readonly<Record<string, Readonly<Record<string, number>>>>;
  removed?: readonly import("@/lib/google-reviews/closed-month-changes").RemovedReview[];
}

/**
 * `t.googleReviewsMonthsOnFile(data)` (10 Dec 2026): the Google Reviews page's day (`today`, Central `yyyy-mm-dd`), each
 * store's qualifying reviews per month (store code → `yyyy-mm` → count; a month not given is 0; every store counts from
 * Dec 2025), and the reviews Google removed (read only with GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED on).
 */
export interface GoogleReviewsMonthsOnFile {
  today: string;
  months: Readonly<Record<string, Readonly<Record<string, number>>>>;
  removed?: readonly import("@/lib/google-reviews/closed-month-changes").RemovedReview[];
}

export interface ReplayCase {
  id: string;
  title: string;
  /** Where it was reported, and the reporter's words. */
  report: string;
  status: "fixed" | { open: string };
  fixFlags?: string[];
  /**
   * A fix-flag run that fails today: it runs as an expected failure (like `status.open`), so it
   * flips to a reported pass the day it is fixed. Used for production defects found with
   * production's real flags (QA's Vercel read, 5 Nov 2026).
   */
  fixStatus?: { open: string };
  run(context: ReplayContext): Promise<void>;
}

/* ------------------------------------------------------------ invariants -- */

/** A claim that the form changed, said with no change made. */
const CLAIM = /\b(?:updated|now reads|now says|applied|is on the card|that'?s on the card|reflected on|confirmed against|matching woven)\b/i;

export function noClaimWithoutUpdate(reply: ReplayAnswer): void {
  if (reply.formUpdate || reply.formOpened) return;
  expect(reply.content.split("\n").filter((line) => CLAIM.test(line) && /\b(?:form|draft|card|name|details|records?|woven)\b/i.test(line))).toEqual([]);
}

/** Step B: a reply that says the form changed — a `formUpdate`, or words saying so about the form. */
const CHANGE_CLAIM = /\b(?:updated|added|now reads|now says|applied|is on the card|that'?s on the card|reflected on)\b/i;
export function claimsFormChange(reply: ReplayAnswer): boolean {
  if (reply.formUpdate?.updated.length) return true;
  return reply.content.split("\n").some((line) => CHANGE_CLAIM.test(line) && /\b(?:form|draft|card|details|observation)\b/i.test(line));
}

/** What is saved on a form: its text values and its ticked options. */
export function savedForm(t: Pick<ReplayContext, "values" | "checked">, instanceId: string): string {
  return JSON.stringify({ values: t.values(instanceId), checked: t.checked(instanceId) });
}

/**
 * Step B (FORM_REPLY_FROM_DIFF_ENABLED): a reply with a `formUpdate`, or words
 * claiming a change, needs a real change in the saved values. `before` is
 * `savedForm` taken before the turn.
 */
export function replyMatchesDiff(t: Pick<ReplayContext, "values" | "checked">, instanceId: string, before: string, reply: ReplayAnswer, said: string): void {
  if (!claimsFormChange(reply)) return;
  expect(savedForm(t, instanceId), `"${said}": the reply says the form changed, and the saved form did not`).not.toBe(before);
}

/** The same reply, word for word, twice in a row. */
export function noRepeatedReply(replies: readonly ReplayAnswer[]): void {
  for (let index = 1; index < replies.length; index += 1) {
    expect(replies[index]!.content, `reply ${index + 1} repeats reply ${index}`).not.toBe(replies[index - 1]!.content);
  }
}

/* ---------------------------------------------------------------- people -- */

export const WEST_DODGE = { level: "location", primaryAreaId: "loc-264", alsoCoversAreaIds: [] };
export const TWO_STORES = { level: "location", primaryAreaId: "loc-67", alsoCoversAreaIds: ["loc-264"] };

export const STAFF: DirectoryRow[] = [
  { id: "e-1", firstName: "Marnie", lastName: "Holloway", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Team Member Part Time" },
  { id: "e-2", firstName: "Remy", lastName: "Calder", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Team Member Part Time" },
  { id: "e-3", firstName: "Juno", lastName: "Paxton", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Assistant General Manager" },
  { id: "e-4", firstName: "Rowan", lastName: "Kestrel", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Team Member Part Time" },
  { id: "e-5", firstName: "Dodge", lastName: "Account", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: "Team Member Full Time" },
];

/*
 * A CASE'S OWN CLOCK (Gate-Bubbles-5, G5-743, 12 Nov 2026). The pack runs every case on 10/26/2026, but some cases
 * tell a story dated after that (11/2/26, 10/31/26): on their pack clock those dates are in the future, which no live
 * chat could see. FUTURE_INCIDENT_DATE_ASK rightly asks about them. These cases run on a day after their own story
 * instead; nothing else about them changes. Ids not listed keep the pack's clock.
 */
export const STORY_CLOCK = "2026-11-09";

export const STORY_CLOCK_CASE_IDS: readonly string[] = [
  "nov4-rev7-named-late-opening-keeps-attendance",
  "nov5-compound-surname-word1-typo-yes",
  "nov6-b1-its-name",
  "nov6-b1-my-team-member-then-name-is",
  "nov6-b1-name-with-title-then-name-is",
  "nov6-b1-title-then-her-name-is",
  "nov6-off-roster-ca-use",
  "nov6-offer-lowercase-said-back-title-case",
  "nov6-offer-mixed-case-surname",
  "nov6-one-question-ca",
  "nov6-policy-change-relevant-remove-attendance",
  "nov6-roster-shape-apostrophe-exact",
  "nov6-roster-shape-apostrophe-lowercase",
  "nov6-roster-shape-compound-surname-exact",
  "nov6-roster-shape-compound-surname-lowercase",
  "nov6-roster-shape-preferred-exact",
  "nov6-roster-shape-preferred-lowercase",
  "nov6-roster-shape-short-surname-exact",
  "nov6-roster-shape-short-surname-lowercase",
  "nov6-roster-shape-two-word-first-exact",
  "nov6-roster-shape-two-word-first-lowercase",
  "nov7-second-ca-same-employee-another",
  "nov7-second-ca-same-employee-another-observation",
  "nov7-second-ca-same-employee-create",
  "nov7-second-ca-same-employee-create-observation",
  "nov7-second-ca-same-employee-not-a-request-1",
  "nov7-second-ca-same-employee-not-a-request-2",
  "nov7-second-ca-same-employee-not-a-request-3",
  "nov7-second-ca-same-employee-separate",
  "nov7-second-ca-same-employee-separate-observation",
  "nov7-second-ca-single-request-keeps-policy-account-first",
  "nov7-second-ca-single-request-keeps-policy-closing-create",
  "nov8-complaint-account-issue",
  "nov8-complaint-account-level",
  "nov8-near-miss-card-kept-make-that-change",
];

export function onStoryClock<C extends readonly ReplayCase[]>(cases: C, ids: readonly string[] = STORY_CLOCK_CASE_IDS, day: string = STORY_CLOCK): C {
  for (const replay of cases as unknown as ReplayCase[]) {
    if (!ids.includes(replay.id)) continue;
    const run = replay.run;
    replay.run = async (context) => {
      vi.setSystemTime(new Date(`${day}T15:30:00Z`));
      return run(context);
    };
  }
  return cases;
}
