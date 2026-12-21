/**
 * Chat-quality flags. Each one defaults off.
 *
 * Unset, empty, "0", "false", and "off" leave the existing chat path
 * untouched. Only an explicit on-value turns a feature on, so a preview can
 * try one change without the others. The variable names are shared so both
 * apps turn the same behaviour on with the same variable.
 */

import { flagFromEnv } from "./default-on";

const ON = new Set(["1", "true", "on", "yes"]);

/**
 * A flag's value from the environment. A flag in `DEFAULT_ON` (Pau, 3 Nov
 * 2026, "(E) batch 1") is on unless its variable says "0"/"false"/"off"/"no";
 * every other flag is off unless its variable says on. See `default-on.ts`.
 */
export function envFlag(name: string): boolean {
  return flagFromEnv(name, process.env[name]);
}

/**
 * REQUIRED_FIELDS_AT_FINALIZE_ENABLED (HR via Pau, 19 Nov 2026; default off). A field a published
 * version marks `required` (revision 8 of the Corrective Action Form: the policy manual's signed date and the past 90
 * days' history) must hold a value before Finalize; a draft may stay blank. Off, a blank required field files as before.
 */
export function requiredFieldsAtFinalizeEnabled(): boolean {
  return envFlag("REQUIRED_FIELDS_AT_FINALIZE_ENABLED");
}

/**
 * ALL_FIELDS_REQUIRED_ENABLED (Pau, 25 Nov 2026; default off; same flag in both apps; QA audits, then flips it): "update
 * all forms so that they cannot submit for approval if all field are not filled out". On: Finalize and "Finalize and
 * send for approval" refuse a form with anything its creator fills still blank (`required-fields.ts`
 * blankBeforeSubmission; signatures, hand-filled and employee lines are done in person and never asked for), and a
 * blank Corrective Action history box is written "N/A" instead of refused. Off, only fields a version marks `required`
 * are checked, and only with REQUIRED_FIELDS_AT_FINALIZE_ENABLED on.
 */
export function allFieldsRequiredEnabled(): boolean {
  return envFlag("ALL_FIELDS_REQUIRED_ENABLED");
}

/**
 * PRIOR_ON_FILE_ON_CARD_ENABLED (Pau, 26 Nov 2026; same flag in both apps): "Ai saw prior forms but i need them here".
 * On: a Corrective Action card's Prior actions hold this person's forms on file (finalized, or a draft with HR) on their
 * own, each saying what it is, and the reply no longer offers them. Off, they are offered in one line, as before.
 */
export function priorOnFileOnCardEnabled(): boolean {
  return envFlag("PRIOR_ON_FILE_ON_CARD_ENABLED");
}

/**
 * PRIOR_STATED_ONLY_ENABLED (Pau, 7 Dec 2026; decided; default off; same flag in both apps): "when a manager types prior
 * actions ("previous coaching: ..."), ONLY those go on the card. Never add forms-on-file on top of them. Instead, ask one
 * short question". On: a Corrective Action card whose manager stated prior actions holds those only, and the reply asks
 * once about the forms on file ("There's also a Written CA from 10/12/2026 on file — add it?"); a form on file already
 * offered is never added unasked. With no stated steps, PRIOR_ON_FILE_ON_CARD_ENABLED still decides. See
 * `agent-loop/prior-on-file-choice.ts`.
 */
export function priorStatedOnlyEnabled(): boolean {
  return envFlag("PRIOR_STATED_ONLY_ENABLED");
}

/**
 * ON_FILE_REMOVE_CLEARS_ENABLED (Pau, 7 Dec 2026; default off; same flag in both apps): "Remove everything listed as on
 * file" clears the forms on file from the card's Prior actions and they stay off (they are never added back unasked),
 * and the reply says what Prior actions holds now. Off, PRIOR_ON_FILE_ON_CARD_ENABLED put them back on the next card.
 */
export function onFileRemoveClearsEnabled(): boolean {
  return envFlag("ON_FILE_REMOVE_CLEARS_ENABLED");
}

/**
 * SOFT_LINE_BREAK_JOINED_ENABLED (Pau, 7 Dec 2026; default off; same flag in both apps): a sentence the manager broke
 * across lines ("<P> posted in⏎Woven asking if anyone could cover her shift …") is read as one sentence when the card's
 * added facts are read, so the Issue never holds a fragment ("…; <P> posted in; …", a live card, 19 Nov 2026). See
 * `forms/soft-line-breaks.ts`. Off, each line is read on its own, as before.
 */
export function softLineBreakJoinedEnabled(): boolean {
  return envFlag("SOFT_LINE_BREAK_JOINED_ENABLED");
}

/**
 * TERMINATION_FINALIZE_SENDS_TO_HR_WORDING_ENABLED (Pau, 7 Dec 2026; default off; same flag in both apps; the wording is
 * Pau's decision): a termination card says that "Finalize and send for approval" is how HR approval is requested, instead
 * of "Termination needs your DM/HR approval before you finalize." (`forms/termination-stated.ts` terminationApprovalLine).
 */
export function terminationFinalizeSendsToHrWordingEnabled(): boolean {
  return envFlag("TERMINATION_FINALIZE_SENDS_TO_HR_WORDING_ENABLED");
}

/**
 * EXIT_ALL_FIELDS_REQUIRED_ENABLED (Pau, 25 Nov 2026; default off; same flag in both apps): "On the Exit Form, can the
 * parameters be set so that every field must be completed or the form will not submit to HR?" On: the exit form is
 * held to `blankBeforeSubmission` at Finalize and "Finalize and send for approval" even while ALL_FIELDS_REQUIRED_ENABLED
 * is off (with it on, every form already is), so it also refuses an exit form with no Resignation Details box ticked.
 */
export function exitAllFieldsRequiredEnabled(): boolean {
  return envFlag("EXIT_ALL_FIELDS_REQUIRED_ENABLED");
}

/** Claude tool-use reading of a form turn, and routing that reading off search. */
export function formToolsEnabled(): boolean {
  return envFlag("FORM_TOOLS_ENABLED");
}

/** Keyword + vector fusion via match_knowledge_chunks_hybrid. */
export function hybridSearchEnabled(): boolean {
  return envFlag("HYBRID_SEARCH_ENABLED");
}

/** Haiku reading of a short follow-up before retrieval. */
/**
 * A follow-up that names its own documents or nouns ("The I-9 and W-4
 * forms, direct deposit agreements") is searched on them when the
 * retrieval rewrite kept none of them and searched only the earlier turn's
 * subject ("Employment Verification"). Off, the rewritten query is searched
 * as it is. Same name in both apps. Default off.
 */
export function followupNewTopicRetrievalEnabled(): boolean {
  return envFlag("FOLLOWUP_NEW_TOPIC_RETRIEVAL_ENABLED");
}

export function queryRewriteEnabled(): boolean {
  return envFlag("QUERY_REWRITE_ENABLED");
}

/** Extra system-prompt rules for name, payroll, and a chosen corrective action. */
export function chatStyleRulesEnabled(): boolean {
  return envFlag("CHAT_STYLE_RULES_ENABLED");
}

/** Write one chat_traces row per turn. Off leaves the table untouched. */
export function chatTraceEnabled(): boolean {
  return envFlag("CHAT_TRACE_ENABLED");
}

/**
 * Top-N keyword and vector candidates with no similarity floor, fuzzy
 * section titles, and a Haiku pick. Off keeps the existing cutoff.
 */
export function retrievalRecallEnabled(): boolean {
  return envFlag("RETRIEVAL_RECALL_ENABLED");
}

/**
 * Send a longer history window plus a stored summary of older turns.
 * Off keeps the last 10 messages.
 */
export function longContextEnabled(): boolean {
  return envFlag("LONG_CONTEXT_ENABLED");
}

/**
 * Read-only review and report tools, and the password-reset help text.
 * Off leaves both off the answer.
 */
export function chatDataToolsEnabled(): boolean {
  return envFlag("CHAT_DATA_TOOLS_ENABLED");
}

/**
 * A corrective action may be created when no prior coaching form is in the
 * app. Off, the existing intake still treats that history as required.
 */
export function priorCoachingOptionalEnabled(): boolean {
  return envFlag("PRIOR_COACHING_OPTIONAL_ENABLED");
}

/**
 * PRIOR_COACHING_DENIAL_ENABLED (QA, 5 Nov 2026; default off): "There's no
 * prior coaching on file." was quoted back by PRIOR_COACHING_OPTIONAL_ENABLED
 * as "Prior coaching note: prior coaching on file." — the protected note
 * reader starts at "prior coaching" and drops the "no". With the flag on, the
 * caller hands it the manager's turns with each sentence that denies prior
 * coaching left out, unless it names a further step after "except", "other
 * than" or "but" ("no prior coaching except a verbal in July", "… except a
 * verbal warning"; Pau's decision B, 6 Nov 2026), which is kept as that step
 * (`ai/prior-coaching-denial.ts`). Off, the turns as before.
 */
export function priorCoachingDenialEnabled(): boolean {
  return envFlag("PRIOR_COACHING_DENIAL_ENABLED");
}

/**
 * Carry a store, employee name, or job title from anywhere in the
 * conversation onto the current turn, including a persisted conversation
 * form state. Off, the proposal reads the turn exactly as it does today.
 */
export function slotRetentionEnabled(): boolean {
  return envFlag("SLOT_RETENTION_ENABLED");
}

/**
 * Restate a month-day the date reader skips, and a payroll amount it
 * skips, in a shape that reader already accepts. Off, those words are
 * left as typed.
 */
export function fieldAccuracyEnabled(): boolean {
  return envFlag("FIELD_ACCURACY_ENABLED");
}

/**
 * A resent create for the same employee, form, and incident reopens that
 * draft. A different incident does not. Off, a new card still files a new
 * draft, and the existing card-id match is unchanged.
 */
export function draftDedupeEnabled(): boolean {
  return envFlag("DRAFT_DEDUPE_ENABLED");
}

/**
 * SECOND_REQUEST_OWN_ACCOUNT_ENABLED (QA's audit, 7 Nov 2026; default off). With a Corrective Action for <A> already
 * created in a chat, a second request for <A> ("I need another corrective action for <A>, his cash drawer was short")
 * reopened the first draft (the reopen lookup read every turn of the chat as the incident), or its card carried the
 * first request's policy ("Late Opening, as you said"), Action Plan and, when not worded as a create request, its
 * account. On: a turn that starts a new form request does not carry the saved policy heading (`ai/form-state.ts`). Off, as before.
 */
export function secondRequestOwnAccountEnabled(): boolean {
  return envFlag("SECOND_REQUEST_OWN_ACCOUNT_ENABLED");
}

/**
 * CARD_POLICY_OWN_REQUEST_ENABLED (ported from the sibling app, QA's live tester, 7 Nov 2026; same flag in both apps;
 * default off). "Coaching form for <A> for being on her phone …", then "Coaching form for <B>": with
 * POLICY_CITATION_ENABLED on, B's card cites Cell Phone/Smart Watch from A's request, because the form answer's mapped
 * policy is read over every manager turn. On: it is read from the latest form request that names the card's employee,
 * when no earlier turn names them (`ai/card-policy-request.ts`). Off, as before.
 */
export function cardPolicyOwnRequestEnabled(): boolean {
  return envFlag("CARD_POLICY_OWN_REQUEST_ENABLED");
}

/**
 * A follow-up or second document is not revised into the form on screen.
 * Off, the open form keeps the revision path it has now.
 */
export function secondFormEnabled(): boolean {
  return envFlag("SECOND_FORM_ENABLED");
}

/**
 * Write a JBA Policy Manual name and printed page onto a coaching form
 * (and an empty Corrective Action policy line) from retrieved sections.
 * Off, those fields are written exactly as they are today.
 */
export function policyCitationEnabled(): boolean {
  return envFlag("POLICY_CITATION_ENABLED");
}

/**
 * Per-user memory tools and the recalled-memory prompt block.
 * Off, nothing is read or written and the prompt is unchanged.
 */
export function chatMemoryEnabled(): boolean {
  return envFlag("CHAT_MEMORY_ENABLED");
}

/**
 * Grouped Comp Report, Sales Totals, and review breakdowns.
 * Off, chat keeps the existing one-block data read.
 */
export function reportBreakdownEnabled(): boolean {
  return envFlag("REPORT_BREAKDOWN_ENABLED");
}

/**
 * The corrective-action plan must be exactly two sentences. Off, the
 * existing builder's text is stored as it is.
 */
export function actionPlanSentencesEnabled(): boolean {
  return envFlag("ACTION_PLAN_SENTENCES_ENABLED");
}

/**
 * Edits merge into a draft's existing fields. An empty edit does not blank
 * Offense or the Action Plan. Off, a draft write replaces fields as it does today.
 */
export function draftEditMergeEnabled(): boolean {
  return envFlag("DRAFT_EDIT_MERGE_ENABLED") || envFlag("DRAFT_MERGE_ENABLED");
}

/**
 * An employee, store, or policy counts only when it resolves against the
 * Woven roster, the store list, or the JBA manual. Off, a typed name is
 * accepted exactly as it is today.
 */
export function groundedEntitiesEnabled(): boolean {
  return envFlag("GROUNDED_ENTITIES_ENABLED");
}

/**
 * Read and write the per-conversation form state before asking again.
 * Off, nothing is read or written and the question is unchanged.
 */
export function formStateEnabled(): boolean {
  return envFlag("FORM_STATE_ENABLED");
}

/**
 * One tool call reads the form slots, then only the ones the roster, the
 * store list, or the manual headings confirm are kept. Off, the question
 * is unchanged and nothing is read or written.
 */
export function intentExtractionEnabled(): boolean {
  return envFlag("INTENT_EXTRACTION_ENABLED");
}

/**
 * Similar 5-star exchanges in the system prompt. Off, nothing is read and
 * the prompt is unchanged.
 */
export function fewShotExamplesEnabled(): boolean {
  return envFlag("FEWSHOT_EXAMPLES_ENABLED");
}

/**
 * After an answer: the citation is in the retrieved JBA chunks, an action
 * plan is two sentences, and a named employee is on the Woven roster. One
 * repair if a check fails. Off, the answer is unchanged and the model is
 * not called.
 */
export function selfCheckEnabled(): boolean {
  return envFlag("SELF_CHECK_ENABLED");
}

/** Same switch as `draftEditMergeEnabled`. The sibling app's variable name. */
export function draftMergeEnabled(): boolean {
  return draftEditMergeEnabled();
}

/**
 * A name the manager typed is the name on the form. Off, a close roster
 * match still asks "Did you mean", and a state or a document title can
 * still be offered as a person. On, one close roster name is a short note
 * under the card ("Woven has Jane Doe"), not a question and not a block.
 * The card in that same turn uses the typed spelling. No note when nothing
 * on the roster is close. Two different close matches are still a question.
 */
export function typedNameEnabled(): boolean {
  return envFlag("TYPED_NAME_ENABLED");
}

/**
 * Replay anti-loop. Off, chat is unchanged. On, a repeated failure is handled
 * in code: the model does not write the employee, an unmatched name is kept,
 * slots already stored are not cleared, the store is not a question, there is
 * no "Did you mean", a close name is the under-card note, roster refusals and
 * validator text are not shown, dates on the card are ISO, and a policy's
 * page comes from the manual's printed-page map.
 */
export function antiLoopEnabled(): boolean {
  return envFlag("ANTI_LOOP_ENABLED");
}

/**
 * A citation is checked against the page the manual prints. Off, the PDF
 * sheet number is still accepted. On, only `printedPage` counts.
 */
export function printedPageOnlyEnabled(): boolean {
  return envFlag("PRINTED_PAGE_ONLY_ENABLED");
}

/**
 * A Corrective Action line for the payroll amount, immediately after the
 * Yes/No question. The seed document includes the line. It is not published
 * to the database from this change. Off, chat does not ask for an amount and
 * does not fill one. On, the line is filled only from an amount the manager
 * stated — a figure in the cited policy is never written into it, and the
 * action plan does not repeat it.
 */
export function payrollDeductAmountFieldEnabled(): boolean {
  return envFlag("PAYROLL_DEDUCT_AMOUNT_ENABLED");
}

/**
 * For a corrective-action or policy question, prefer the current JBA Policy
 * Manual and the section a synonym names. Off, retrieval order is unchanged.
 */
export function caPolicyRetrievalEnabled(): boolean {
  return envFlag("CA_POLICY_RETRIEVAL_ENABLED");
}

/**
 * An open draft for the same employee, template, and incident date is reused
 * even when another chat or another manager started it. Off, only the
 * card-id match and DRAFT_DEDUPE_ENABLED run.
 */
export function crossChatDraftDedupeEnabled(): boolean {
  return envFlag("CROSS_CHAT_DRAFT_DEDUPE_ENABLED");
}

/**
 * A previous, prior, or past coaching question omits drafts. A question that
 * asks for drafts still lists them. Off, drafts stay in the list, labelled
 * as not finalized.
 */
export function priorRecordFinalOnlyEnabled(): boolean {
  return envFlag("PRIOR_RECORD_FINAL_ONLY_ENABLED");
}

/**
 * A global-scope account that is not an admin, owner, or developer is asked
 * once which store the form is for. The question is added after the create
 * sentence, and the card stays ready. A store named in the same message, on
 * an earlier turn, by a reviewed nickname, or as one in-scope typo is used
 * and is not asked again. Off, the existing "covers every store" copy is
 * unchanged, and a typo is still confirmed before it is used.
 */
export function globalStoreAskEnabled(): boolean {
  return envFlag("GLOBAL_STORE_ASK_ENABLED");
}

/**
 * When Woven publishes a revised document, keep the newest edition and
 * leave older editions out of search. A superseded knowledge document is
 * not re-indexed or re-activated: the same Woven record stays off, and a
 * re-filed copy of its content hash stays off. Identical sections from two
 * current copies collapse to one citation. Off, a sync still indexes every
 * current Woven copy, including an older edition of the same document.
 */
export function editionSupersessionEnabled(): boolean {
  return envFlag("EDITION_SUPERSESSION_ENABLED");
}

/**
 * WOVEN_PDF_OCR_ENABLED (QA's plan, approved by Pau, 7 Nov 2026; same flag in both apps; default off). Scanned Woven
 * PDFs have no text layer, so the sync left them in ERROR ("no_text") and their knowledge never reached an answer.
 * On: a Woven sync has a PDF with no text at all transcribed page by page by Claude (`ingestion/extract/pdf-ocr.ts`),
 * capped per document and per run, and indexes it like any PDF. Uploads, and PDFs with any text, are unchanged.
 * Off, as before.
 */
export function wovenPdfOcrEnabled(): boolean {
  return envFlag("WOVEN_PDF_OCR_ENABLED");
}

/**
 * Cache the static system prompt. Off, the answering call sends one system
 * string and does not set a cache breakpoint.
 */
export function promptCacheEnabled(): boolean {
  return envFlag("PROMPT_CACHE_ENABLED");
}

/**
 * Two retries, and a plain message when the model is overloaded, in
 * call-claude's path and the agent loop (port from the sibling app, 29 Nov
 * 2026). Off, the time limit's retry count and the existing failure text.
 */
export function modelRetryEnabled(): boolean {
  return envFlag("MODEL_RETRY_ENABLED");
}

/**
 * One extraction over the whole conversation fills the form. A field is
 * written only from the manager's words, a later edit replaces it, and a
 * blank required field is asked once. Off, the existing form path is used.
 */
export function formFullRemapEnabled(): boolean {
  return envFlag("FORM_FULL_REMAP_ENABLED");
}

/**
 * The remap path's What happened, prior actions and policy, read from the
 * manager's words and the manual. The request ("create a corrective action
 * form for …") is not the incident and not the action plan. "previous
 * coaching: …" is the prior-action list. A policy is "as you said" only
 * when the manager named it; otherwise the manual section and printed page
 * the account resolves are cited on the card. Off, the remap reads these
 * fields as before.
 */
export function remapIncidentFixEnabled(): boolean {
  return envFlag("REMAP_INCIDENT_FIX_ENABLED");
}

/**
 * Put the current brand manual in a cached system block for a policy
 * question. Off, retrieval and citation display stay as they are.
 *
 * On, the manual is rebuilt from indexed chunks in order. Each page is
 * marked with the number printed in the manual. Contents pages 3–6 are
 * left out. An unbranded question includes every brand in that manual.
 * A manual over the token budget is not sent, and retrieval stands.
 * After the answer, each cited section becomes a source on its printed
 * page. A page the manual does not contain is removed. An [S#] that is
 * not one of the sources shown is removed. An answer with no valid page
 * falls back to ordinary retrieval.
 */
export function fullManualContextEnabled(): boolean {
  return envFlag("FULL_MANUAL_CONTEXT_ENABLED");
}

/**
 * A policy or document phrase is not a place. Off, the store reader is
 * unchanged. On, a span that names a policy, manual, section or similar
 * document ("in the workplace policy") is never read as a typed store, and
 * a span-before-"store" match must sit inside one manager turn, so "cite
 * animals in the workplace policy" followed by "store location is …" does
 * not become "the workplace policy store". Also on, a field label is a place
 * cue and the newest turn's store replaces the saved one: "location kearney"
 * after "store is grand island" is Kearney (ported from the sibling app, QA Round 4).
 */
export function placeSpanGuardEnabled(): boolean {
  return envFlag("PLACE_SPAN_GUARD_ENABLED");
}

/**
 * The warning level kept for a Corrective Action is only one the manager
 * stated: read from their own turns, never from Ask Bubbles' ("the warning
 * level, verbal or written" is not a level), never from the slot model's
 * guess, and a bare "Yes" only where the assistant turn just before it asked
 * one yes/no question about that exact level. A bare Yes/No right after "Is
 * payroll deduct applicable?" is kept as the payroll answer before the stored
 * slots are put ahead of it. Off, the intent reading grounds both as it does
 * today. Ported from the sibling app.
 */
export function warningLevelManagerOnlyEnabled(): boolean {
  return envFlag("WARNING_LEVEL_MANAGER_ONLY_ENABLED");
}

/**
 * The intent read takes a payroll amount and the Yes/No only from the
 * manager's own turns. A figure the assistant quoted from policy ("reimburse
 * the company $25 via payroll deduction") is not an amount, and "verbal, no
 * payroll" is No (conv_mvmf4x1i2qxha7u, 24 Oct 2026). Off, every turn is
 * read for an amount, as before.
 */
export function intentPayrollManagerOnlyEnabled(): boolean {
  return envFlag("INTENT_PAYROLL_MANAGER_ONLY_ENABLED");
}

/**
 * Words that are not a person never become the employee: a placeholder
 * ("blank", "n/a", "unknown"), a phrase that starts with a verb ("require
 * practice"), a word of the brand or a report, a place on the store roster,
 * and the app's own lines and lists (the stored "Policy reference: …" line,
 * an assistant reply, a bulleted or priced offer list). Ported from the
 * sibling app. Off, the readers take names as they do today.
 */
export function notANameGuardEnabled(): boolean {
  return envFlag("NOT_A_NAME_GUARD_ENABLED");
}

/**
 * The job title and what happened are read only from the manager's own
 * words. The lines the app writes onto the question ("Job title: CA. It
 * happened at Kearney, NE.") are not read as what the manager said, a pasted
 * policy is not their title, and a turn that only names the employee or says
 * where they work is not what happened (ported from the sibling app). Off, every
 * reader is unchanged.
 */
export function managerWordsOnlyEnabled(): boolean {
  return envFlag("MANAGER_WORDS_ONLY_ENABLED");
}

/**
 * One draft per form in a conversation. A new card for the same form and
 * employee in the same chat opens the draft this chat already made, unless a
 * manager turn since that draft asked for another document. Off, every new
 * card creates as it does today.
 */
export function conversationDraftReuseEnabled(): boolean {
  return envFlag("CONVERSATION_DRAFT_REUSE_ENABLED");
}

/**
 * DRAFT_REUSE_SAME_CHAT_ONLY_ENABLED: an open draft is reused only when this
 * chat made it, for the same employee, form and incident or date. A card
 * dated differently from the chat's own draft makes a new draft, and a reuse
 * says so on the card ("Updated your open draft from <date>"). A draft from
 * another chat is never reopened, so it is never overwritten (QA, B18–B20,
 * 25 Oct 2026). Off, every lookup is as it was.
 */
export function draftReuseSameChatOnlyEnabled(): boolean {
  return envFlag("DRAFT_REUSE_SAME_CHAT_ONLY_ENABLED");
}

/**
 * DRAFT_REUSE_OWN_ONLY_ENABLED (QA, 25 Oct 2026; rebuilt 6 Nov 2026; default
 * off): a create from chat reopens an existing draft only when the manager
 * creating made it (`created_by`). Every lookup that can hand the create
 * route an existing draft reads only this manager's drafts, in the query
 * itself, and a create with no acting user reuses nothing. Another manager's
 * draft for the same employee, form and date is never handed over: a new
 * draft is filed. It holds whatever DRAFT_REUSE_SAME_CHAT_ONLY_ENABLED and
 * CROSS_CHAT_DRAFT_DEDUPE_ENABLED say and whatever chat key the browser sends.
 * Opening or editing a named draft at the same store is not a reuse and is
 * not changed. Off, every lookup is as it was.
 */
export function draftReuseOwnOnlyEnabled(): boolean {
  return envFlag("DRAFT_REUSE_OWN_ONLY_ENABLED");
}

/**
 * "Delete that draft" deletes the draft on screen where the manager may
 * delete forms (the forms API's own rule), and says truthfully who can where
 * they may not; "same incident", answering "is this the same incident as the
 * <form> for <name>?", opens that form instead of asking for a phrase to type
 * (ported from the sibling app, QA F8). Off, both turns are answered as before.
 */
export function draftActionsEnabled(): boolean {
  return envFlag("DRAFT_ACTIONS_ENABLED");
}

/**
 * A late opening, read as one (QA, 24 Oct 2026; ported from the sibling app).
 * "late to open 10-19" is the manual's Late Opening section and is dated 19
 * October: a yearless dashed month-day after a date cue is a date (the most
 * recent one, never a future day), the newest date the manager states dates
 * the form, "opened late" and "late to open" are Late Opening, and "payroll
 * deduct is not applicable" is No in the saved state. Off, as before.
 */
export function lateOpenDateEnabled(): boolean {
  return envFlag("LATE_OPEN_DATE_ENABLED");
}

/**
 * A request to start a corrective action ("create a Verbal CA for …", "I need
 * a CA for someone opening the store late") is the Corrective Action Form
 * when the intent read has no model reading. The template reader calls that
 * request the progression, and the intent slots used to keep no form for it,
 * so the next answer ("verbal", "no payroll") was not a form turn (QA F4,
 * 24 Oct 2026). A metric with no behaviour stays the progression, as in the
 * form proposal. Off, the form slot is left as before.
 */
export function caTemplateMapEnabled(): boolean {
  return envFlag("CA_TEMPLATE_MAP_ENABLED");
}

/**
 * The form is the one the manager named in their own words, newest turn
 * first. The model's formType, the assistant's "**Corrective Action Form**"
 * and the state lines never pick it, and a "Policy reference:" line is not a
 * form request. "Disciplinary Action" (the discipline procedure) is never the
 * violated policy. Ported from the sibling app (QA, 24 Oct 2026: coaching and
 * Policy Review requests became a Corrective Action). Off, the form is read
 * as before.
 */
export function formChoiceStatedEnabled(): boolean {
  return envFlag("FORM_CHOICE_STATED_ENABLED");
}

/**
 * Prior actions read the way managers write them. A list after "received …
 * coaching 9/8" keeps its later comma items that name a step; "prior verbal
 * 9-1-26" and "Her prior coaching is her policy manual acknowledgement on
 * 9/01" are earlier steps; a date governed by "previous / prior / coached /
 * jba manual / policy manual acknowledgement" never dates the form; and an
 * action plan that is only the history label is dropped. Off, the readers
 * are unchanged.
 */
export function priorActionsParseEnabled(): boolean {
  return envFlag("PRIOR_ACTIONS_PARSE_ENABLED");
}

/**
 * Keep other conversations out of the reply text. The person-memory recall
 * quotes another chat only when the manager refers back to it ("again", "last
 * time", "like before", "same as …"); a name read from a turn that is only
 * that name ("asdasd") is recalled only when it is on the roster; the prompt
 * labels the block as records from other conversations; and a reply sentence
 * that still says the manager raised or sent something in another chat or on
 * another date is taken out. Ported from the sibling app (QA, 24 Oct 2026). Off,
 * recall and the reply are exactly as before.
 */
export function crossChatReplyGuardEnabled(): boolean {
  return envFlag("CROSS_CHAT_REPLY_GUARD_ENABLED");
}

/**
 * A reading note beside the JBA Policy Manual p.19 cell-phone sentence when
 * the grounding holds it: "not in back pockets, charging in the break room,
 * or sitting on top of a drawer till" lists three places the phone may NOT
 * be (conv_mvnoscyz200gtat, QA 25 Oct 2026). The note goes in the per-turn
 * grounding block, never in the manual text or the cached manual prefix.
 * Off, the grounding is exactly as before.
 */
export function manualNegatedListNoteEnabled(): boolean {
  return envFlag("MANUAL_NEGATED_LIST_NOTE_ENABLED");
}

/**
 * An edit typed in chat is applied to its field or answered, and dates follow
 * the incident (QA history replay, 25 Oct 2026; the same flag as the sibling
 * app). "change observation of offense to: …" replaces What happened with the
 * manager's text; "add that …" appends their clause; "clean up my grammar" and
 * "change the date to …" never become What happened. "X instead of Y" names
 * X. A prior action's date is never the form's Date, and "today" dates the
 * form today. "can you edit the form I already finalized" opens it as a
 * revision. Off, every reader is as before.
 */
export function formEditDateRulesEnabled(): boolean {
  return envFlag("FORM_EDIT_DATE_RULES_ENABLED");
}

/**
 * The Corrective Action Form's Action Plan is the manager's, or blank (Pau,
 * 25 Oct 2026). A plan they typed ("action plan: …") goes on the card and the
 * form word for word. With none typed, nothing is written: no "Management
 * will review …" sentence, no closing, no model summary. Off, the plan is
 * built as it is today.
 */
export function actionPlanManagerOnlyEnabled(): boolean {
  return envFlag("ACTION_PLAN_MANAGER_ONLY_ENABLED");
}

/**
 * The form's employee stays the employee. A person the manager's account
 * mentions ("onboarding with new hire Test Newhire") does not replace them on
 * a later turn, and a bare first name ("test") keeps the fuller name already
 * on the form (ported from the sibling app, QA round 10). Here: the full
 * remap's own name reading, used when the model's name is not in the
 * manager's words, sets the employee from a passing mention only when there
 * is none yet. And the name the manager typed is the employee: "for Test
 * Employee" is Test Employee, not "Test" ("Employee" is a form word to the
 * name readers), on the full remap, the proposal flow and the intent reading
 * (ported from the sibling app, QA 25 Oct 2026). A lower-case "an employee"
 * or "my employee" is still nobody's name. Off, the latest name read wins
 * and the name is read as before.
 */
export function keepFormEmployeeEnabled(): boolean {
  return envFlag("KEEP_FORM_EMPLOYEE_ENABLED");
}

/**
 * A directory title counts as stated only as a whole word, and a short
 * all-capitals title only as the manager typed it ("1 hr late" is an hour).
 * A title the slot model typed is kept only when the manager's words carry
 * it. Ported from the sibling app (QA round 10, where "throught the rest"
 * contained a two-letter directory title). Off, the intent reading grounds
 * the title as before.
 */
export function titleWholeWordEnabled(): boolean {
  return envFlag("TITLE_WHOLE_WORD_ENABLED");
}

/**
 * Finalized-form edits carry a reason and a revision number, and the
 * revision chain shows: "Revised <date> (supersedes <ref>)" on a revision and
 * "Superseded <date> by <ref>" on the original, on the PDF and the form view,
 * plus "Revision N of <ref>" with a link to the previous version.
 *
 * Off (the default) leaves the shipped revise flow exactly as it is: no
 * reason is asked for or recorded, the history route answers 404, and the
 * PDF footer is byte-identical. On, the server refuses an edit of a
 * finalized form that gives no reason.
 *
 * The browser reads `NEXT_PUBLIC_FORM_REVISIONS_ENABLED` (see
 * `formRevisionsUiEnabled`). Turn both on together: the server refuses an
 * edit without a reason, and only the browser flag shows the reason dialog.
 * Either spelling turns the server side on.
 */
export function formRevisionsEnabled(): boolean {
  return envFlag("FORM_REVISIONS_ENABLED") || envFlag("NEXT_PUBLIC_FORM_REVISIONS_ENABLED");
}

// coding 2: REVISION_EDIT_NEEDS_EDIT
/**
 * REVISION_EDIT_NEEDS_EDIT_ENABLED / NEXT_PUBLIC_REVISION_EDIT_NEEDS_EDIT_ENABLED (QA, 8 Nov 2026, the sibling
 * app's round-5 live tester, item 1; default off; same flags in both apps). "Change <A> CA" opened a new draft of the finalized form
 * whose banner said "You edited the policy wording: … was changed by hand" when nobody had edited anything: on a
 * revision, every carried policy field without verified provenance counted as an edit. With this flag on, a revision
 * counts as edited only once it has an edit of its own (`forms/policy-verification.ts`). The banner is shown in the
 * browser and Finalize reads the same rule on the server, so there are two variables: FLIP BOTH TOGETHER
 * (NEXT_PUBLIC_ is inlined at build time). Off, as before.
 */
export function revisionEditNeedsEditEnabled(): boolean {
  if (typeof window === "undefined") return envFlag("REVISION_EDIT_NEEDS_EDIT_ENABLED");
  const inlined = process.env.NEXT_PUBLIC_REVISION_EDIT_NEEDS_EDIT_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * The browser half of `formRevisionsEnabled`: the reason dialog, the marks
 * and the history on the form card, the form page and the register row.
 * Next inlines only a statically written `process.env.NEXT_PUBLIC_*` name
 * into a client bundle, so the name is written out here.
 */
export function formRevisionsUiEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_FORM_REVISIONS_ENABLED;
  return typeof raw === "string" && ON.has(raw.trim().toLowerCase());
}

/**
 * The exit form's intake reads what the manager typed (live QA, 25 Oct 2026).
 * A Details answer ("items returned") or the Permanent Address the manager
 * typed is never offered as the employee; "change the reason for resignation
 * to: …" replaces the reason; a yearless "last day 10-24" is the most recent
 * 24 October; the Permanent Address is read; and "did not call in for her
 * last two shifts" is No Call No Show. Same name in the sibling app. Off, the
 * exit readers read as before.
 */
export function exitIntakeFixEnabled(): boolean {
  return envFlag("EXIT_INTAKE_FIX_ENABLED");
}

/**
 * A reformat turn keeps the sources of the answer it reformats. "Make this a
 * downloadable document", "put that in a table", "summarize that" is searched
 * again with the question the previous answer was written for, and those rows
 * go first, so the reply does not "correct" claims whose sources it can no
 * longer see. Removing [S#] markers also never leaves their grammar behind
 * ("two markers, and, that"). Ported from the sibling app. Off, retrieval and
 * marker stripping are as before.
 */
export function reformatKeepsSourcesEnabled(): boolean {
  return envFlag("REFORMAT_KEEPS_SOURCES_ENABLED");
}

/**
 * The coaching framework covers an issue it does not name. With the framework
 * among the sources, the prompt tells the model to answer from its general
 * sections (root cause, performance vs behavior, conversation structure), cite
 * them, and say only that no section names this exact issue, instead of "the
 * knowledge base does not have it" (QA, conv_mvb28ztb85z53mc). Off, the
 * prompt is byte-for-byte as before.
 */
export function frameworkGeneralSectionsEnabled(): boolean {
  return envFlag("FRAMEWORK_GENERAL_SECTIONS_ENABLED");
}

/**
 * A question is answered, never routed into a form (P0, live replay 25 Oct
 * 2026: "what policy does that fall under?" was written into the open card's
 * What happened). On, a turn `question-not-form.ts` reads as a question skips
 * the slot reader, the remap, the proposal and the open-form correction and
 * revision paths, and is answered. Off, every turn is routed as before. The
 * same flag as in the sibling app.
 */
export function questionNotFormEnabled(): boolean {
  return envFlag("QUESTION_NOT_FORM_ENABLED");
}

/**
 * The exit form's How Employee Resigned line also reads a resignation the
 * manager says was given verbally ("she told me verbally", "verbal notice"),
 * as "Verbal" (Pau's decision, 25 Oct 2026, ported from the sibling app). A
 * bare "she resigned" still leaves the line blank, and "verbal warning" is
 * never a method. Off, the methods read are exactly as before.
 */
export function resignMethodFollowupEnabled(): boolean {
  return envFlag("RESIGN_METHOD_FOLLOWUP_ENABLED");
}

/**
 * The Performance Management Framework document is not pinned into a
 * governed form's drafting prompt (QA, 25 Oct 2026). The uploaded framework
 * text still carries the sibling company's examples, metrics and name, and
 * the governed-form draft pinned up to sixteen of its sections. On, a
 * governed form drafts without the framework's sections: the document is not
 * read, its absence does not withhold the draft, and the app's own
 * escalation rules (lowest rung, no termination, demotion or suspension,
 * leave the step unset) still apply. Off, the sections are pinned as before.
 */
export function frameworkUnpinEnabled(): boolean {
  return envFlag("FRAMEWORK_UNPIN_ENABLED");
}

/**
 * The composer's reading of CHAT_LONG_MESSAGE_ENABLED. Only a statically
 * written `process.env.NEXT_PUBLIC_*` name reaches a client bundle, so the
 * browser reads the public twin and nothing else. Off, the composer renders
 * and sends exactly as it did.
 */
export function chatLongMessageClientEnabled(): boolean {
  const inlined = process.env.NEXT_PUBLIC_CHAT_LONG_MESSAGE_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * A chat message may be up to 12,000 characters instead of 4,000
 * (`LONG_MESSAGE_LIMIT` in `lib/chat/message-limit.ts`). Over the limit the
 * route returns a 400 that says how long the message is; nothing is cut. An
 * earlier turn in the history over `LIMITS.historyMessage` is refused with a
 * 400 instead of being shortened. Off (the default), the route keeps the
 * 4,000-character check, its wording and the history slice exactly as they
 * are.
 *
 * The composer is a client component, so the browser reads
 * `NEXT_PUBLIC_CHAT_LONG_MESSAGE_ENABLED`, written out statically for Next
 * to inline. The server reads either spelling, so a deployment that sets
 * only the public name never shows a 12,000 limit the route refuses.
 */
export function chatLongMessageEnabled(): boolean {
  const inlined = process.env.NEXT_PUBLIC_CHAT_LONG_MESSAGE_ENABLED;
  return (
    envFlag("CHAT_LONG_MESSAGE_ENABLED") ||
    envFlag("NEXT_PUBLIC_CHAT_LONG_MESSAGE_ENABLED") ||
    (typeof inlined === "string" && ON.has(inlined.trim().toLowerCase()))
  );
}

/**
 * A full-remap card names the manager's turns it was read from (QA H1, 25 Oct
 * 2026), so Create draft prefills the form from them instead of filing it
 * blank. Off, the remap card names no turns, as before. See
 * `lib/ai/remap-draft-sources.ts`.
 */
export function remapDraftSourcesEnabled(): boolean {
  return envFlag("REMAP_DRAFT_SOURCES_ENABLED");
}

/**
 * The browser's reading of REMAP_DRAFT_SOURCES_ENABLED, for the Create step
 * (`chat/create-inline-form.ts`): a draft whose notes are empty is written
 * from the card's own lines only with this on. Only a statically written
 * `process.env.NEXT_PUBLIC_…` is inlined by Next, so it is read here, not
 * through `envFlag`. Off, a card with no usable turns files a blank draft and
 * says so, as before.
 */
export function remapDraftSourcesClientEnabled(): boolean {
  const inlined = process.env.NEXT_PUBLIC_REMAP_DRAFT_SOURCES_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * The form's date is the incident date the manager stated, or the day the
 * form is created — never a deadline, due date, assignment date, prior-action
 * date or a "by <date>" (Pau's coordinator, 25 Oct 2026, D3). Off, the date
 * readers keep main's reading.
 */
export function formDateIncidentOnlyEnabled(): boolean {
  return envFlag("FORM_DATE_INCIDENT_ONLY_ENABLED");
}

/**
 * A new form asked for is never read as "show me the form on file" (QA B22,
 * 25 Oct 2026, both apps): "… for no call no show on 10/22" read "show" as
 * the verb and put another chat's corrective action back in the thread. On,
 * incident phrases that contain a reopen verb ("no call no show", "didn't
 * show up") are not read as one, and a turn that opens by asking for a
 * document ("Draft a …", "Write up …", "I need a …") is never a reopen. Off,
 * the reopen reading is exactly as before.
 */
export function reopenVerbGuardEnabled(): boolean {
  return envFlag("REOPEN_VERB_GUARD_ENABLED");
}

/**
 * A form on file is asked for with any verb that opens it, not only "edit"
 * (QA, 6 Nov 2026; QA's history review of a location manager's chats, 5 Nov
 * 2026: "bring up <name>'s corrective action", "bring up an old coaching form
 * for <first name>" started over). On, a request that leads with "bring up",
 * "pull up", "open" or "find" and names a person and a form opens that
 * person's form on file through the "edit" reopen path (a finalized one as a
 * new draft of it), or says none is on file; and a form named only as "CA" /
 * "corrective action" ("Change <name> CA") counts as named. A request to
 * create one ("write up", "create", "make") still creates. Off, the reopen
 * reading is exactly as before.
 */
export function reopenByAnyOpenVerbEnabled(): boolean {
  return envFlag("REOPEN_BY_ANY_OPEN_VERB_ENABLED");
}

// coding 2: POSSESSIVE_NO_APOSTROPHE
/**
 * POSSESSIVE_NO_APOSTROPHE_ENABLED (QA, Bubbles live tester with round 5, 8 Nov 2026; default off; same flag in both
 * apps; only with REOPEN_BY_ANY_OPEN_VERB). "bring up <first name>s corrective action" — the possessive typed without
 * its apostrophe, one roster person by that first name — asked "Who is this form for?" with a blank card, while
 * "<first name>'s" opened the form on file. With this flag on, a first name the roster does not have as typed is tried
 * without its final "s" ("ss" never), by the same one-person rule (`forms/chat-reopen.ts`). Off, as before.
 */
export function possessiveNoApostropheEnabled(): boolean {
  return envFlag("POSSESSIVE_NO_APOSTROPHE_ENABLED");
}

/**
 * A terse "ca <name> <store> <what happened> <date> verbal" line is written
 * out as the long form before it is read, so the name, store, date, warning
 * level and payroll amount are read as from a full sentence, and the card
 * appears (conv_mvofim8a2lqx6jn, 25 Oct 2026; ported from the sibling app).
 * See `ai/terse-slots.ts`. Off, the turn is read as typed.
 */
export function terseSlotReadEnabled(): boolean {
  return envFlag("TERSE_SLOT_READ_ENABLED");
}

/**
 * The exit form's chat prose and Additional Details say only what is true
 * (QA, 25 Oct 2026): the Date line shows the card's date when it has one, not
 * "the day the draft is created"; Additional Details is never promised as "a
 * short account drafted from what you've described" when nothing was
 * described; and a drafted Details sentence about working the notice or
 * calling in survives only when the manager raised it. Off, as before.
 */
export function exitProseFactsEnabled(): boolean {
  return envFlag("EXIT_PROSE_FACTS_ENABLED");
}

/**
 * Chat answers never repeat a default-password format or Social Security
 * digits from the knowledge base (QA P0, 25 Oct 2026; same flag in both
 * apps). The sentence is taken out of the excerpts the model is given and of
 * the reply and its cited excerpts, and the person is told to ask their
 * manager or HR to reset it. Knowledge rows are not changed. Off, the text is
 * as retrieved.
 */
export function sensitiveDefaultsRedactEnabled(): boolean {
  return envFlag("SENSITIVE_DEFAULTS_REDACT_ENABLED");
}

/**
 * "I forgot my password" (any spelling) is answered about this app first:
 * click "Forgot your password?" on the log-in screen (QA and Pau, 25 Oct
 * 2026; same flag in both apps). Another system is talked about only when
 * the manager names it. Off, the turn is answered as before.
 */
export function appPasswordHelpEnabled(): boolean {
  return envFlag("APP_PASSWORD_HELP_ENABLED");
}

/**
 * A source excerpt shown under an answer never quotes the sibling company's
 * lines (QA, 25 Oct 2026, B22-4). The JBA Policy Manual covers every brand;
 * a question that names no brand reads the whole manual, and the excerpt cut
 * from that reading quoted another company's peak-season PTO bullet. On, a
 * line, bullet or sentence of a multi-brand manual's excerpt that names a
 * brand in `EXCERPT_HIDDEN_BRANDS` (`config/company/knowledge.ts`) is left
 * out before the excerpt is cut; what is kept is verbatim. Retrieval,
 * ranking, the prompt, page numbers and titles are unchanged. Off, excerpts
 * are built exactly as before.
 */
export function excerptBrandFilterEnabled(): boolean {
  return envFlag("EXCERPT_BRAND_FILTER_ENABLED");
}

/**
 * A Google review question gets the Google Reviews page's month-to-date
 * figures, goal and pace for the caller's stores, and only with View reports.
 * Off, review questions keep the existing path. Ported from the sibling app (QA T11).
 * QA, 18 Nov 2026 ("How many Google reviews did we get this week?" got "I don't have report figures like review
 * counts"): the block also carries this week and last week (Monday–Sunday, Central), each store's average rating and
 * the newest reviews, from the page's own reads (`google-reviews-chat-read.ts`). Default off; not on in production.
 */
export function googleReviewsInChatEnabled(): boolean {
  return envFlag("GOOGLE_REVIEWS_IN_CHAT_ENABLED");
}

/**
 * A Corrective Action or coaching draft is never filed blank (production, 26
 * Oct 2026: `drafted` with no fields and nothing rejected, from Create clicks
 * fired several at once). The model's tool call is read when its `values` /
 * `checked` came back JSON-encoded, one object per section, keyed by label,
 * or with a single option as text; a model call that threw (429, 529,
 * overloaded), answered with no tool call, or left no narrative although the
 * notes hold an account is tried again up to twice (after 1 s, then 3 s), as
 * is a failed framework read; if it is still empty, the Observation is the
 * manager's own incident clause (the card's "Issue"). Every reason goes on a
 * drafted event, with `{"fallback": "manager_words"}` where used. See
 * `forms/draft-never-blank.ts`. Off, the draft route is unchanged.
 */
export function draftNeverBlankEnabled(): boolean {
  return envFlag("DRAFT_NEVER_BLANK_ENABLED");
}

/**
 * NAME_BEFORE_TITLE_ENABLED (QA, 26 Oct 2026): "ca for <first> <last>, team member at
 * <store>" in lowercase left the Employee unread, and "for <First> <Last> Team
 * Member at <store>" dropped the surname. A two-word name right before a job
 * title is read as the name, with the title after a comma. See
 * `ai/name-before-title.ts`. Off, the turn is read as typed.
 */
export function nameBeforeTitleEnabled(): boolean {
  return envFlag("NAME_BEFORE_TITLE_ENABLED");
}

/**
 * The form the manager named is the form: "needs CA" and "write ca" ask for
 * the Corrective Action Form, and a request for "a form" that names none uses
 * the form last named in the chat (conv_mvofmpei2c50lhp, 25 Oct 2026). See
 * `ai/manager-form-choice.ts`. Off, every turn is read as typed.
 */
export function managerFormChoiceEnabled(): boolean {
  return envFlag("MANAGER_FORM_CHOICE_ENABLED");
}

/**
 * The way managers name a store ("dodge ne", "dodge, ne", "kearney ne") is
 * written as the roster name before any reader sees the turn; the aliases are
 * built from the store list (25 Oct 2026, ported from the sibling app). See
 * `ai/store-alias.ts`. Off, every turn is read as typed.
 */
export function storeAliasEnabled(): boolean {
  return envFlag("STORE_ALIAS_ENABLED");
}

/**
 * An incident date after today is asked about once, in every register, and
 * never dates the form (QA, 26 Oct 2026, U4). A deadline or a follow-up in
 * the future is not asked about. Off, a future date is dropped silently, as
 * before.
 */
export function futureIncidentDateAskEnabled(): boolean {
  return envFlag("FUTURE_INCIDENT_DATE_ASK_ENABLED");
}

/**
 * "What is a ca?", "difference between coaching and ca", "which forms can I
 * create here?" are answered from the app's own published form templates and
 * role matrix (`lib/forms/forms-guide.ts`), never from model memory or a
 * knowledge-base miss. Off (the default), those turns are answered exactly as
 * before. Same flag name as the sibling app.
 */
export function formsGuideEnabled(): boolean {
  return envFlag("FORMS_GUIDE_ENABLED");
}

export const CHAT_QUALITY_FLAG_NAMES = [
  // PRIOR_FORMS_UP_TO_TODAY (Pau, 24 Nov 2026; default off; same flag in both apps).
  "PRIOR_FORMS_UP_TO_TODAY_ENABLED",
  // FORM_DATE_IS_TODAY (Pau, 24 Nov 2026; default off; same flag in both apps).
  "FORM_DATE_IS_TODAY_ENABLED",
  // LATEST_INCIDENT_DATE (owner, 29 Nov 2026; default off; same flag in both apps).
  "LATEST_INCIDENT_DATE_ENABLED",
  // OPEN_FORMS_IN_CHAT (owner, 29 Nov 2026; default off; same flag in both apps).
  "OPEN_FORMS_IN_CHAT_ENABLED",
  // Loop port, Phase 2 (ported from the sibling app at QA's direction, 21 Nov 2026; all default off, nothing reads them yet but switch.ts).
  "AGENT_LOOP_ENABLED",
  // THINKING_HEADROOM (the owner, 29 Nov 2026, the chat latency report; default off; same flag in both apps).
  "THINKING_HEADROOM_ENABLED",
  "CURRENT_MANUAL_SCOPE_ENABLED",
  "MANUAL_SECTION_DEDUPE_ENABLED",
  "NEAR_MISS_NEVER_SEATED_ENABLED",
  // PARALLEL_READS (the owner, 29 Nov 2026, the chat latency report; default off; same flag in both apps).
  "PARALLEL_READS_ENABLED",
  // coding 2: OTHER_POLICY_AGREES and OTHER_NOT_A_POLICY_NAME (ported from the sibling app at QA's direction, 14 Nov 2026; default off).
  "OTHER_POLICY_AGREES_ENABLED",
  "OTHER_NOT_A_POLICY_NAME_ENABLED",
  // coding 2: the sibling app's "what happened" check (Pau's direction, 13 Nov 2026; default off).
  "CA_ASKS_WHAT_HAPPENED_ENABLED",
  "WHAT_HAPPENED_NO_CREATE_ENABLED",
  // coding 2: ANSWER_IS_THE_ISSUE (QA's 17t item 4, 13 Nov 2026; default off).
  "ANSWER_IS_THE_ISSUE_ENABLED",
  // coding 2: ACCOUNT_CHANGE_REDERIVES_POLICY (QA's Bubbles 17u, 13 Nov 2026; default off).
  "ACCOUNT_CHANGE_REDERIVES_POLICY_ENABLED",
  // coding 2: ACCOUNT_REPLACED_CLOSE_SENTENCE_KEPT (QA's follow-up to it, 13 Nov 2026; default off).
  "ACCOUNT_REPLACED_CLOSE_SENTENCE_KEPT_ENABLED",
  // QA round 17r (13 Nov 2026): TEAM_CARD_NOT_PRODUCT (#668) and FORM_EDIT_SOURCE_TURN (#480) are switched on in production.
  "TEAM_CARD_NOT_PRODUCT_ENABLED",
  "FORM_EDIT_SOURCE_TURN_ENABLED",
  // coding 2: OFF_ROSTER_STORE_ANSWER_ONLY (QA's #735 ruling, 12 Nov 2026; default off).
  "OFF_ROSTER_STORE_ANSWER_ONLY_ENABLED",
  // coding 2: OFFERED_NAME_ACCEPTED (port from the sibling app, 12 Nov 2026; default off).
  "OFFERED_NAME_ACCEPTED_ENABLED",
  // coding 2: OFF_ROSTER_PLACE_ANSWER (port from the sibling app's 37b live bug, 12 Nov 2026; default off).
  "OFF_ROSTER_PLACE_ANSWER_ENABLED",
  "NOT_FOLLOWING_IS_VIOLATION_ENABLED",
  "INCIDENT_FROM_EARLIER_TURN_ENABLED",
  "LEVEL_REQUEST_DATE_ENABLED",
  "CA_SHORTCUT_WORDS_ENABLED",
  "EXIT_SHORTCUT_WORDS_ENABLED",
  "STREET_ADDRESS_NOT_A_NAME_ENABLED",
  "EXIT_TERMS_NOT_NAMES_ENABLED",
  "SUGGEST_ANSWER_REPLACES_TYPED_ENABLED",
  "UNREAD_DATE_PLAIN_ASK_ENABLED",
  "SEVERAL_FORMS_STAY_CURRENT_ENABLED",
  "SWITCH_KEEPS_NAMED_FORM_ENABLED",
  "PREFERRED_NAME_CARD_CURRENT_ENABLED",
  "PARTIAL_SURNAME_ASK_ENABLED",
  "PARTIAL_NAME_LOOSE_MATCH_ENABLED",
  "STALE_NEEDS_ROSTER_PERSON_ENABLED",
  "PARTIAL_NAME_CARD_CURRENT_ENABLED",
  "UNREAD_DAY_NOT_INCIDENT_DATE_ENABLED",
  "OTHER_WRITE_IN_GUARD_ENABLED",
  "OTHER_WRITE_IN_NOT_A_QUESTION_ENABLED",
  "CHAT_IMPORT_OWN_ONLY_ENABLED",
  "CHAT_HISTORY_STATE_CHUNKED_ENABLED",
  "NEXT_PUBLIC_CHAT_HISTORY_TOLERANT_ENABLED",
  "CHAT_IMPORT_PROVEN_OWN_ENABLED",
  "FORM_EDIT_PLAIN_WORDS_ENABLED",
  "FORM_EDIT_HONEST_REPLY_ENABLED",
  "PERSON_GUARD_ENABLED",
  "REFUSAL_NO_REPEAT_ENABLED",
  "TITLE_NOT_SPEAKERS_MANAGER_ENABLED",
  "NEW_REQUEST_OWN_TURNS_ENABLED",
  "OPEN_DRAFT_KEEPS_TURNS_ENABLED",
  "FORM_EDIT_REFERS_BACK_ENABLED",
  "CLAIM_GUARD_ENABLED",
  "NAME_CORRECTION_WORDS_ENABLED",
  // Coding: PROPOSAL_NAME_CORRECTION (round 5, 8 Nov 2026; default off): forced off with the others.
  "PROPOSAL_NAME_CORRECTION_ENABLED",
  // Coding: NEAR_MISS_QUESTION_RULES (round 5, 8 Nov 2026; port from the sibling app; default off): forced off with the others.
  "NEAR_MISS_QUESTION_RULES_ENABLED",
  // Coding 2: FORM_NAME_OFF_ROSTER_ASK (QA, 10 Nov 2026; port from the sibling app; default off; ships with the name set).
  "FORM_NAME_OFF_ROSTER_ASK_ENABLED",
  "POLICY_CHANGE_REST_OF_TURN_ENABLED",
  "OPEN_FORM_NO_SELECTION_ENABLED",
  "ANGLE_PLACEHOLDER_GUARD_ENABLED",
  "FORM_PLACEHOLDER_WORDS_ENABLED",
  "FIRST_NAME_YES_KEEPS_REQUEST_ENABLED",
  "REVISION_SAME_VALUE_ENABLED",
  "SAME_FORM_COPY_ENABLED",
  // Missing from this list since its PR (QA, 7 Nov 2026): forced off with the others.
  "SAME_FORM_COPY_NEW_PERSON_ENABLED",
  "STAFF_PICKER_ENABLED",
  "STAFF_PICKER_STORE_TITLES_ENABLED",
  "ROSTER_STORE_SCOPED_ENABLED",
  "FORM_EDIT_NAME_GATE_ROSTER_ENABLED",
  "STAFF_PICKER_BARE_ANSWER_ENABLED",
  "WHOLE_TEAM_COACHING_ENABLED",
  "SAME_ASK_NO_REPEAT_ENABLED",
  "FORM_PATCH_REDUCER_ENABLED",
  "FORM_REPLY_FROM_DIFF_ENABLED",
  "FORM_EDIT_SINGLE_WRITER_ENABLED",
  "FORM_EDIT_SAID_REPLACEMENT_ENABLED",
  "FORM_EDIT_TOOL_IN_STREAM_ENABLED",
  "CHAT_GLOSSARY_ENABLED",
  "CA_SALES_POLICY_ENABLED",
  // Default-off fix flags (#486, coding-3 items 4 and 5): forced off with the others.
  "CA_PERFORMANCE_REASON_ENABLED",
  "WRITE_ME_THE_FORM_ENABLED",
  // Missing from this list since its PR (QA, 7 Nov 2026): forced off with the others.
  "WOVEN_TRAINING_CONDUCT_ENABLED",
  "FORM_NAME_FROM_ROSTER_ENABLED",
  "FORM_EDIT_NOOP_GUARD_ENABLED",
  "CA_NAME_FROM_CHAT_ENABLED",
  "NEXT_PUBLIC_CARD_POLICY_TO_DRAFT_ENABLED",
  "NEW_REQUEST_OPEN_DRAFT_ENABLED",
  "NEXT_PUBLIC_TEAM_CARD_NO_POSITION_ENABLED",
  "TEAM_CARD_WORDING_ENABLED",
  "DRAFT_REUSE_NEW_REQUEST_ENABLED",
  "PRIOR_ACTIONS_POLICY_ENABLED",
  "STAFF_PICKER_REMEMBER_LOCATION_ENABLED",
  "SHARED_LOGIN_NOT_STAFF_ENABLED",
  "STAFF_PICKER_NO_REPEAT_ENABLED",
  "COACHING_FOR_EVERYONE_ENABLED",
  // COACHING_OBSERVED_SAVED (port from the sibling app; QA's P12, 10 Nov 2026; default off): in the list, as every chat flag.
  "COACHING_OBSERVED_SAVED_ENABLED",
  "CHAT_RESPONSE_STREAM_ENABLED",
  "TRUNCATION_RETRY_BUDGET_ENABLED",
  "REPORT_NAME_NOT_A_PERSON_ENABLED",
  "MANAGER_NAME_NOT_EMPLOYEE_ENABLED",
  "AM_PRIOR_WARNINGS_ENABLED",
  "SLOT_RETENTION_ENABLED",
  "FIELD_ACCURACY_ENABLED",
  "DRAFT_DEDUPE_ENABLED",
  "SECOND_FORM_ENABLED",
  "POLICY_CITATION_ENABLED",
  "RETRIEVAL_RECALL_ENABLED",
  "HYBRID_SEARCH_ENABLED",
  "QUERY_REWRITE_ENABLED",
  "PRIOR_COACHING_OPTIONAL_ENABLED",
  "CHAT_DATA_TOOLS_ENABLED",
  "REPORT_BREAKDOWN_ENABLED",
  "FORM_TOOLS_ENABLED",
  "CHAT_STYLE_RULES_ENABLED",
  "CHAT_TRACE_ENABLED",
  "LONG_CONTEXT_ENABLED",
  "CHAT_MEMORY_ENABLED",
  "ACTION_PLAN_SENTENCES_ENABLED",
  "ANTI_LOOP_ENABLED",
  "DRAFT_EDIT_MERGE_ENABLED",
  "DRAFT_MERGE_ENABLED",
  "GROUNDED_ENTITIES_ENABLED",
  "FORM_STATE_ENABLED",
  "INTENT_EXTRACTION_ENABLED",
  "FEWSHOT_EXAMPLES_ENABLED",
  "SELF_CHECK_ENABLED",
  "TYPED_NAME_ENABLED",
  "PRINTED_PAGE_ONLY_ENABLED",
  "PAYROLL_DEDUCT_AMOUNT_ENABLED",
  // Missing from this list since its PR (QA, 7 Nov 2026): forced off with the others.
  "PAYROLL_AMOUNT_SAME_MESSAGE_ENABLED",
  // PAYROLL_AMOUNT_AFTER_PAYROLL (default off; QA, 12 Nov 2026): in the list, as every chat flag.
  "PAYROLL_AMOUNT_AFTER_PAYROLL_ENABLED",
  "CA_POLICY_RETRIEVAL_ENABLED",
  "CROSS_CHAT_DRAFT_DEDUPE_ENABLED",
  "PRIOR_RECORD_FINAL_ONLY_ENABLED",
  "GLOBAL_STORE_ASK_ENABLED",
  "EDITION_SUPERSESSION_ENABLED",
  "PROMPT_CACHE_ENABLED",
  "MODEL_RETRY_ENABLED",
  "FORM_FULL_REMAP_ENABLED",
  "FULL_MANUAL_CONTEXT_ENABLED",
  "PLACE_SPAN_GUARD_ENABLED",
  "WARNING_LEVEL_MANAGER_ONLY_ENABLED",
  "INTENT_PAYROLL_MANAGER_ONLY_ENABLED",
  "NOT_A_NAME_GUARD_ENABLED",
  "MANAGER_WORDS_ONLY_ENABLED",
  "CONVERSATION_DRAFT_REUSE_ENABLED",
  "DRAFT_ACTIONS_ENABLED",
  "LATE_OPEN_DATE_ENABLED",
  "CA_TEMPLATE_MAP_ENABLED",
  "FORM_CHOICE_STATED_ENABLED",
  "REMAP_INCIDENT_FIX_ENABLED",
  "PRIOR_ACTIONS_PARSE_ENABLED",
  "CROSS_CHAT_REPLY_GUARD_ENABLED",
  // Missing from this list since its PR (QA, 7 Nov 2026): forced off with the others.
  "PAST_FORMS_BEFORE_LIBRARY_ENABLED",
  "FOLLOWUP_NEW_TOPIC_RETRIEVAL_ENABLED",
  "ACTION_PLAN_MANAGER_ONLY_ENABLED",
  "KEEP_FORM_EMPLOYEE_ENABLED",
  "TITLE_WHOLE_WORD_ENABLED",
  "EXIT_INTAKE_FIX_ENABLED",
  "MANUAL_NEGATED_LIST_NOTE_ENABLED",
  "FORM_REVISIONS_ENABLED",
  "NEXT_PUBLIC_FORM_REVISIONS_ENABLED",
  "REFORMAT_KEEPS_SOURCES_ENABLED",
  "FRAMEWORK_GENERAL_SECTIONS_ENABLED",
  "FORM_EDIT_DATE_RULES_ENABLED",
  // coding 2: REMOVE_POLICY_NOT_NAMED (A1; default off): forced off with the others.
  "REMOVE_POLICY_NOT_NAMED_ENABLED",
  "QUESTION_NOT_FORM_ENABLED",
  "DRAFT_REUSE_SAME_CHAT_ONLY_ENABLED",
  "DRAFT_REUSE_OWN_ONLY_ENABLED",
  "RESIGN_METHOD_FOLLOWUP_ENABLED",
  "FRAMEWORK_UNPIN_ENABLED",
  "CHAT_LONG_MESSAGE_ENABLED",
  "NEXT_PUBLIC_CHAT_LONG_MESSAGE_ENABLED",
  "REMAP_DRAFT_SOURCES_ENABLED",
  "NEXT_PUBLIC_REMAP_DRAFT_SOURCES_ENABLED",
  "FORM_DATE_INCIDENT_ONLY_ENABLED",
  "REOPEN_VERB_GUARD_ENABLED",
  "REOPEN_BY_ANY_OPEN_VERB_ENABLED",
  // coding 2: KEPT_REQUEST_SAME_FORM and CARRIED_PERSON_NOTICE (default off): forced off with the others.
  "KEPT_REQUEST_SAME_FORM_ENABLED",
  "NEXT_PUBLIC_KEPT_REQUEST_SAME_FORM_ENABLED",
  "CARRIED_PERSON_NOTICE_ENABLED",
  "TERSE_SLOT_READ_ENABLED",
  "POLICY_SPECIFIC_TOPICS_ENABLED",
  "EXIT_PROSE_FACTS_ENABLED",
  "SENSITIVE_DEFAULTS_REDACT_ENABLED",
  "APP_PASSWORD_HELP_ENABLED",
  "INCIDENT_CLAUSE_SPLIT_ENABLED",
  "EXCERPT_BRAND_FILTER_ENABLED",
  "STATE_CODE_NOT_A_PERSON_ENABLED",
  "GOOGLE_REVIEWS_IN_CHAT_ENABLED",
  "DRAFT_NEVER_BLANK_ENABLED",
  "NAME_BEFORE_TITLE_ENABLED",
  "LATE_OPEN_PAYROLL_FROM_FORM_ENABLED",
  "STORED_SLOTS_NOT_A_REQUEST_ENABLED",
  "ATTENDANCE_ACTION_PLAN_ENABLED",
  "HIDE_NO_POLICY_MATCH_NOTICE_ENABLED",
  "PRIOR_SENTENCE_FIX_ENABLED",
  "DATE_ANSWER_APPLIED_ENABLED",
  "DATE_ANSWER_KEEPS_OPEN_ENABLED",
  "REQUEST_LINE_ACCOUNT_ENABLED",
  "PAYROLL_TYPO_NOT_A_NAME_ENABLED",
  "POSITION_ANSWER_GUARD_ENABLED",
  "PRIOR_ROW_NOT_ON_INCIDENT_DATE_ENABLED",
  "NEXT_PUBLIC_ASD_NO_FORM_MONITORING_ENABLED",
  "NEXT_PUBLIC_ASSISTANT_MANAGER_CREATE_ENABLED",
  "NEXT_PUBLIC_CHAT_LOCAL_OWNER_ENABLED",
  "PRIVATE_CREATOR_FORMS_ENABLED",
  "NOT_DEDUCTIBLE_READ_ENABLED",
  "PRIOR_STEP_SENTENCE_ENABLED",
  // coding 2: PRIOR_STEP_PREVIOUSLY (A2; default off): forced off with the others.
  "PRIOR_STEP_PREVIOUSLY_ENABLED",
  "EXIT_FULFILLED_IS_LAST_DAY_ENABLED",
  "DATE_LINE_NO_ECHO_ENABLED",
  "FUTURE_PRIOR_ROW_DROP_ENABLED",
  "MEETING_NOT_LATENESS_PLAN_ENABLED",
  "PLAN_PAYROLL_SENTENCE_ENABLED",
  "NAME_QUESTION_ONLY_ENABLED",
  "ANIMAL_ANYWHERE_ENABLED",
  "ANSWER_NOT_A_NAME_ENABLED",
  "STORE_WORD_NOT_A_NAME_ENABLED",
  "STEP_DATE_NOT_INCIDENT_ENABLED",
  "JOB_TITLE_FROM_WORDS_ENABLED",
  "DATE_REASK_FRESH_ENABLED",
  "WARNING_LEVEL_AND_CLAUSE_ENABLED",
  "LEVEL_STEP_NOT_ACCOUNT_ENABLED",
  "FIRST_NAME_ASK_ENABLED",
  "UNKNOWN_NAME_ASK_ENABLED",
  "TYPO_READING_ROUTES_ENABLED",
  "TYPO_READING_COPY_ENABLED",
  "DAY_WORD_TYPOS_ENABLED",
  "AMOUNT_UNKNOWN_ACK_ENABLED",
  "ADDITIONAL_LOCATION_TAKEN_ENABLED",
  "OUT_OF_SCOPE_PLACE_SAID_ENABLED",
  "OUT_OF_SCOPE_PLACE_KEEPS_OWN_ENABLED",
  "FORM_TYPE_SWITCH_ENABLED",
  "FORM_TYPE_SWITCH_AFTER_CREATE_NOTE_ENABLED",
  "CARD_CHANGE_PLAN_REBUILD_ENABLED",
  "SPEND_GUARD_ALL_CALLS_ENABLED",
  "FIRST_NAME_SUGGEST_ENABLED",
  "NEXT_PUBLIC_CARD_CHANGE_ENABLED",
  "NEXT_PUBLIC_CARD_CHANGE_FINALIZED_ENABLED",
  "TERMINATION_REQUEST_IS_CA_ENABLED",
  "TERMINATION_TICK_NOTE_ENABLED",
  "ACCOUNT_ONLY_POLICY_QUERY_ENABLED",
  // coding 4: EXPECTATION_POLICY_LINE_KEPT (QA audit, 10 Nov 2026; default off).
  "EXPECTATION_POLICY_LINE_KEPT_ENABLED",
  "RELATIVE_DATE_READER_ENABLED",
  "UNREAD_DATE_ASK_ENABLED",
  "DECIMAL_NOT_SENTENCE_END_ENABLED",
  "AMOUNT_TURN_STAYS_ENABLED",
  "MODEL_CALL_DAILY_CAP_ENABLED",
  "MONTHLY_BUDGET_GUARD_ENABLED",
  "ORDINAL_DATE_IN_DRAFT_ENABLED",
  "PAYROLL_TYPO_ANSWER_ENABLED",
  "WIDER_DATE_READER_ENABLED",
  "JOB_TITLE_APPOSITION_ENABLED",
  "EXIT_READBACK_JOB_TITLE_ENABLED",
  "FOLLOW_UP_CITATION_FIELD_ENABLED",
  "AI_READS_CODE_CHECKS_ENABLED",
  "LAST_FIRST_NAME_READ_ENABLED",
  "POLICY_CITATION_CHECK_ENABLED",
  "NEGATED_LATENESS_TOPIC_ENABLED",
  "FULL_POSITION_TITLE_ENABLED",
  "PRIOR_ACTIONS_NO_SIGNED_ENABLED",
  "REQUEST_LEVEL_NOT_HISTORY_ENABLED",
  // The sibling app's gate fix flags (6 Nov 2026): forced off with the others by flags-off-parity's child run.
  "TITLE_ENDS_AT_LINE_ENABLED",
  "PLACE_FROM_CUE_ENABLED",
  // Port of the sibling app's fix flag after its flip (6 Nov 2026): forced off with the others.
  "SALES_SHORTFALL_OBJECT_ENABLED",
  "SALES_OBSERVATION_ACCOUNT_ENABLED",
  // coding 2: SOURCE_NOTE_GUARD (default off): forced off with the others.
  "SOURCE_NOTE_GUARD_ENABLED",
  "UNDER_PERFORMANCE_EXPLAINED_ENABLED",
  // coding 2: POLICY_CORRECTION_NOT_ACCOUNT (default off): forced off with the others.
  "POLICY_CORRECTION_NOT_ACCOUNT_ENABLED",
  // coding 2: REVISION_EDIT_NEEDS_EDIT (default off): forced off with the others.
  "REVISION_EDIT_NEEDS_EDIT_ENABLED",
  "NEXT_PUBLIC_REVISION_EDIT_NEEDS_EDIT_ENABLED",
  // coding 2: EXIT_TERMINATION_STATED (default off): forced off with the others.
  "EXIT_TERMINATION_STATED_ENABLED",
  // coding 2: EXIT_OTHER_PERSON_NOT_SUBJECT (default off): forced off with the others.
  "EXIT_OTHER_PERSON_NOT_SUBJECT_ENABLED",
  // coding 2: POSSESSIVE_NO_APOSTROPHE (default off): forced off with the others.
  "POSSESSIVE_NO_APOSTROPHE_ENABLED",
  // coding 2: FIELD_LABEL_NOT_A_QUESTION (default off): forced off with the others.
  "FIELD_LABEL_NOT_A_QUESTION_ENABLED",
  // coding 2: EXIT_ANSWER_NOT_A_CORRECTION (default off): forced off with the others.
  "EXIT_ANSWER_NOT_A_CORRECTION_ENABLED",
  "NO_NOTICE_NO_DATE_ENABLED",
  "ISSUE_IS_THE_ACCOUNT_ENABLED",
  // coding 2: DENIAL_NO_ACCOUNT (default off): forced off with the others.
  "DENIAL_NO_ACCOUNT_ENABLED",
  // Live in production since the 6 Nov flip, but missing from this list (QA, 6 Nov 2026): a gate run with them on
  // would keep them on inside flags-off-parity's child run. Test-only effect.
  "METRIC_GUARD_ENABLED",
  "REPLY_MATCHES_CARD_ENABLED",
  "TITLE_OF_THE_EMPLOYEE_ENABLED",

  "CA_OFFER_KEEPS_ACCOUNT_ENABLED",

  // Default-off fix flag (#483).
  "REPLY_MATCHES_CARD_EACH_CARD_ENABLED",
  // Default-off fix flag (the flip-3 gate, 6 Nov 2026).
  "OFF_ROSTER_CONFIRM_ENABLED",
  // Default-off fix flag (QA, 7 Nov 2026).
  "METRIC_CHOICE_ONE_QUESTION_ENABLED",
  // coding 5: POLICY_SET_ASIDE_PLAN (default off): forced off with the others.
  "POLICY_SET_ASIDE_PLAN_ENABLED",
  // coding 5: POLITE_ABOUT_STAYS_CARD (default off): forced off with the others.
  "POLITE_ABOUT_STAYS_CARD_ENABLED",
  // QA round-5 batch (8 Nov 2026): the round-5 PRs' entries (lost in the batch merge), forced off with the others.
  "ACCOUNT_VERB_NOT_A_NAME_ENABLED",
  "CARD_COMPLAINT_NOT_ACCOUNT_ENABLED",
  "COPY_OPEN_FORM_FOR_PERSON_ENABLED",
  "CREATE_COMMAND_POINTS_TO_CARD_ENABLED",
  "FINAL_REPLY_MARKER_GUARD_ENABLED",
  "ISSUE_AFTER_REQUEST_REASON_ENABLED",
  "LIST_POLICY_IS_EDIT_ENABLED",
  "OUT_OF_DATE_IS_THE_PROPOSAL_ENABLED",
  "PRIOR_STEP_DATE_LIST_ENABLED",
  "REOPEN_NOT_OPEN_FORM_ENABLED",
  "SIGNED_STEP_NOT_A_REQUEST_ENABLED",
  "STEP_DATES_NOT_FORM_DATE_ENABLED",
  // coding 4: STEP_SHORTHAND_OWN_DATE (QA's prod-env reading, 10 Nov 2026, D2; default off).
  "STEP_SHORTHAND_OWN_DATE_ENABLED",
  // coding 4: ATTENDANCE_PLAN_NEEDS_LATENESS (QA ruling, 11 Nov 2026; default off).
  "ATTENDANCE_PLAN_NEEDS_LATENESS_ENABLED",
  // coding 4: FORM_FOR_FOR_TYPO (B-C3, QA, 11 Nov 2026; default off).
  "FORM_FOR_FOR_TYPO_ENABLED",
  // coding 4: TITLE_NOT_PART_OF_NAME (B-C3 part 2, QA, 11 Nov 2026; default off).
  "TITLE_NOT_PART_OF_NAME_ENABLED",
  "NO_NAME_REPLY_WORDING_ENABLED",
  // coding 4: TITLE_BEFORE_NAME (Bubbles 17h live test, QA, 11 Nov 2026; default off).
  "TITLE_BEFORE_NAME_ENABLED",
  // TITLE_BEFORE_NAME_REPLY_LINES (QA 17o live, 12 Nov 2026; default off).
  "TITLE_BEFORE_NAME_REPLY_LINES_ENABLED",
  // APPROVER_TITLE_NOT_EMPLOYEE (ported from the sibling app, QA r37 live, 12 Nov 2026; default off).
  "APPROVER_TITLE_NOT_EMPLOYEE_ENABLED",
  // coding 4: FORMS_ON_FILE_ORDER_MATCH_POSSIBLE (Bubbles 17h live test, QA, 11 Nov 2026; default off).
  "FORMS_ON_FILE_ORDER_MATCH_POSSIBLE_ENABLED",
  "ACCOUNT_TYPOS_FIXED_ENABLED",
  "TAKE_OFF_STAYS_CARD_ENABLED",
  // coding 4: ACCOUNT_PLACE_LEAD (round 6; default off): forced off with the others.
  "ACCOUNT_PLACE_LEAD_ENABLED",
  // coding 5: STEP_B_DATE_WITH_ABOUT (default off): forced off with the others.
  "STEP_B_DATE_WITH_ABOUT_ENABLED",
  // coding 5: COMPLAINT_ACCOUNT (port of the sibling app's flag, default off): forced off with the others.
  "COMPLAINT_ACCOUNT_ENABLED",
  // coding 5: UNKNOWN_NAME_ASK_WHO_FOR (default off): forced off with the others.
  "UNKNOWN_NAME_ASK_WHO_FOR_ENABLED",
  // coding 5: CORRECTED_DATE_KEPT (default off): forced off with the others.
  "CORRECTED_DATE_KEPT_ENABLED",
  // coding 5: MISSED_SHIFT_NOT_LATENESS (default off): forced off with the others.
  "MISSED_SHIFT_NOT_LATENESS_ENABLED",
  // coding 5: REQUEST_PARTICIPLE_LEAD (port, default off): forced off with the others.
  "REQUEST_PARTICIPLE_LEAD_ENABLED",
  // Default-off fix flag (QA's live Create test, 8 Nov 2026).
  "UNDATED_ACCOUNT_BRIEF_ENABLED",
  // coding 4: FIRST_NAME_ANSWER_KEEPS_ACCOUNT and SHIFT_ACCOUNT_IS_INCIDENT (port from the sibling app, default off).
  "FIRST_NAME_ANSWER_KEEPS_ACCOUNT_ENABLED",
  "SHIFT_ACCOUNT_IS_INCIDENT_ENABLED",
  // Default-off fix flag (QA, the Bubbles round-6 live test, 9 Nov 2026).
  "EXIT_LETTER_SIGNER_NOT_SUBJECT_ENABLED",
  // Default-off fix flag (QA, the Bubbles round-6 live test, 9 Nov 2026).
  "POSSESSIVE_PLACE_NOT_PERSON_ENABLED",
  // Default-off fix flag (QA, the Bubbles round-6 live test, 9 Nov 2026).
  "OFF_ROSTER_ASK_BEFORE_CARD_ENABLED",
  // coding 4: WORK_AREA_ABSENCE_CITES_CONDUCT (Pau's decision, 9 Nov 2026; default off).
  "WORK_AREA_ABSENCE_CITES_CONDUCT_ENABLED",
  // Default-off fix flag (ported from the sibling app: QA's live test there, 9 Nov 2026).
  "EXIT_LETTER_ADDRESSEE_ENABLED",
  // Default-off fix flag (QA, the Bubbles round-7 live test, 9 Nov 2026).
  "POSSESSIVE_PLACE_ACCOUNT_ENABLED",
  "LETTER_GREETING_NOT_NAME_ENABLED",
  "EXIT_FORM_DATE_FROM_TERMINATION_ENABLED",
  // Default-off fix flag (QA, the Bubbles round-7 live test, 9 Nov 2026).
  "MISSED_SHIFT_CITES_ATTENDANCE_ENABLED",
  // Default-off fix flag (QA, the Bubbles round-7 live test, 9 Nov 2026).
  "EXIT_LINE_ANSWERS_ADD_UP_ENABLED",
  // coding 4: MADE_ABOUT_ALL_OR_NOTHING (QA's live round-7 test, 9 Nov 2026; default off).
  "MADE_ABOUT_ALL_OR_NOTHING_ENABLED",
  // coding 4: MADE_ABOUT_UNDATED_TOGETHER (QA, 9 Nov 2026; default off).
  "MADE_ABOUT_UNDATED_TOGETHER_ENABLED",
  // coding 4: MADE_ABOUT_READER_ACCOUNT (QA's live round-9 test, 9 Nov 2026; default off).
  "MADE_ABOUT_READER_ACCOUNT_ENABLED",
  // MAKE_THAT_UPDATE_ACCOUNT (QA's audit, 10 Nov 2026; default off): in the list, as every chat flag.
  "MAKE_THAT_UPDATE_ACCOUNT_ENABLED",
  // coding 5: POLICY_TOPIC_INTO_FIELD (QA, a manager's 1★ rating, 10 Nov 2026; default off).
  "POLICY_TOPIC_INTO_FIELD_ENABLED",
  // coding 4: MADE_ABOUT_REWRITE_FINISHES (the sibling app's live round-13 test, 9 Nov 2026; default off).
  "MADE_ABOUT_REWRITE_FINISHES_ENABLED",
  // coding 5: ACCOUNT_WIPE_GUARD (QA, a Bubbles manager's 1★ rating, 5–6 Nov 2026; default off).
  "ACCOUNT_WIPE_GUARD_ENABLED",
  // coding 5: CREATE_FROM_CONVERSATION_POINTS_TO_CARD (the sibling app's P6, 10 Nov 2026; default off).
  "CREATE_FROM_CONVERSATION_POINTS_TO_CARD_ENABLED",
  // coding 5: ONE_FORM_EACH_PERSON, CARD_NAMES_EMPLOYEE (the sibling app's P7, 10 Nov 2026; default off).
  "ONE_FORM_EACH_PERSON_ENABLED",
  "CARD_NAMES_EMPLOYEE_ENABLED",
  // coding 4: QA's live Bubbles round 13 (9 Nov 2026; default off).
  "MADE_ABOUT_TOPIC_EVIDENCE_ENABLED",
  "FORM_DATE_SAID_ALONE_ENABLED",
  "MADE_ABOUT_SAID_DATE_ENABLED",
  "SECTION_BREAKS_KEPT_ENABLED",
  "ADD_NOT_REPEATED_ENABLED",
  "MADE_FOR_IS_MADE_ABOUT_ENABLED",
  "ADD_NOT_REPEATED_SENTENCES_ENABLED",
  // coding 4: CHAT_STAGE_TIMINGS (QA, 9 Nov 2026; default off).
  "CHAT_STAGE_TIMINGS_ENABLED",
  // CHAT_PARALLEL_LOADS (ported from the sibling app, the owner, 29 Nov 2026; default off): beside the stage timings it was measured with.
  "CHAT_PARALLEL_LOADS_ENABLED",
  // coding 5: WOVEN_DOCUMENT_KEEP_OUT, WOVEN_DUPLICATE_CONTENT_HOLD (ported from the sibling app's duplicates, QA, 10 Nov 2026; default off).
  "WOVEN_DOCUMENT_KEEP_OUT_ENABLED",
  "WOVEN_DUPLICATE_CONTENT_HOLD_ENABLED",
  // coding 5: WRITE_UP_LEAD_NOT_ACCOUNT (ported from the sibling app's #167, QA's October triage, 10 Nov 2026; default off).
  "WRITE_UP_LEAD_NOT_ACCOUNT_ENABLED",
  "RELATIVE_DAY_NOT_HISTORY_ENABLED",
  "ADD_OUT_OF_OTHER_SECTIONS_ENABLED",
  "EXIT_TYPO_WORDS_ENABLED",
  "CA_REASON_DUE_TO_ENABLED",
  "REOPEN_IS_OPENING_ENABLED",
  "BARE_FORM_NAME_ASKS_WHAT_ENABLED",
  "THIS_FORM_IS_ABOUT_ENABLED",
  "PASTED_REVIEW_ASKS_WHAT_YOU_SAW_ENABLED",
  "CA_NO_POLICY_ASKS_WHICH_ENABLED",
  "COMPANY_METRIC_WORDS_NOT_NAMES_ENABLED",
  // coding 5: EXIT_NOTICE_VERB_TYPOS (QA's October triage, 10 Nov 2026; default off).
  "EXIT_NOTICE_VERB_TYPOS_ENABLED",
  // coding 5: TITLE_INITIALISM_CASE (QA, #207 "she is an HR assistant" read as "Hr Assistant"; default off).
  "TITLE_INITIALISM_CASE_ENABLED",
  // coding 6: REQUEST_ISSUE_KEPT, LATE_OPENING_OWN_WORDS, FIRST_NAME_ENOUGH (QA round 17b, 10 Nov 2026; default off).
  "REQUEST_ISSUE_KEPT_ENABLED",
  "LATE_OPENING_OWN_WORDS_ENABLED",
  "FIRST_NAME_ENOUGH_ENABLED",
  // coding 6: NO_SHOW_OPENING_IS_ATTENDANCE (QA ruling, 10 Nov 2026; default off; wiring in ca-policy.ts awaits Coding-2).
  "NO_SHOW_OPENING_IS_ATTENDANCE_ENABLED",
  // coding 5: WOVEN_TEXT_NUL_STRIP, WOVEN_FAILED_RETRY (ported from the sibling app's stuck Woven files, QA, 10 Nov 2026; default off).
  "WOVEN_TEXT_NUL_STRIP_ENABLED",
  "WOVEN_FAILED_RETRY_ENABLED",
  // coding 5: INGEST_FAILURE_KEEPS_LAST_GOOD, WOVEN_OCR_PAGE_BATCHES (QA, the recipe book's lost content, 10 Nov 2026; default off).
  "INGEST_FAILURE_KEEPS_LAST_GOOD_ENABLED",
  "WOVEN_OCR_PAGE_BATCHES_ENABLED",
  // coding 5: EXCERPT_BRAND_HEADING_DROP (QA's round 17c live test, 11 Nov 2026; default off).
  "EXCERPT_BRAND_HEADING_DROP_ENABLED",
  "NEAR_MISS_ANSWER_KEEPS_REQUEST_ENABLED",
  // coding 6: PRIOR_ACTIONS_NO_COMMA (October rebuild 4, #187 rebuilt on main; default off).
  "PRIOR_ACTIONS_NO_COMMA_ENABLED",
  "STORE_ALIAS_ENABLED",
  // coding 4: POLICY_NOT_FOUND_PLAIN_WORDING (QA, 13 Nov 2026; default off).
  "POLICY_NOT_FOUND_PLAIN_WORDING_ENABLED",
  // coding 4: REASON_PLACE_NOT_STORE (Gate-Bubbles-3 on #869, 13 Nov 2026; default off).
  "REASON_PLACE_NOT_STORE_ENABLED",
  // coding 4: FUZZY_STORE_ASKS (QA's ruling on Gate-Bubbles-3's #869 probes, 14 Nov 2026; default off).
  "FUZZY_STORE_ASKS_ENABLED",
  // coding 4: REQUEST_LINE_TITLE_KEPT (QA's Bubbles 17x live test, 14 Nov 2026; default off).
  "REQUEST_LINE_TITLE_KEPT_ENABLED",
  // coding 4: ISSUE_KEEPS_WORK_AREA (QA, 13 Nov 2026; default off).
  "ISSUE_KEEPS_WORK_AREA_ENABLED",
  // coding 4: RELATIVE_DAY_PART_WORDS (ported from the sibling app, QA 13 Nov 2026; default off).
  "RELATIVE_DAY_PART_WORDS_ENABLED",
  // coding 4: PRIOR_ACTIONS_UNSAID_BLANK (QA's Bubbles 17x live test, 14 Nov 2026; default off).
  "PRIOR_ACTIONS_UNSAID_BLANK_ENABLED",
  // coding 4: HEADING_DISTINCTIVE_WORDS (QA, 13 Nov 2026; default off).
  "HEADING_DISTINCTIVE_WORDS_ENABLED",
  // coding 4: PLACE_STRIP_WHOLE_PHRASE_ONLY (QA, 13 Nov 2026; default off).
  "PLACE_STRIP_WHOLE_PHRASE_ONLY_ENABLED",
  // coding 4: FORM_DATE_BUSINESS_TODAY (live bug, QA, 13 Nov 2026; default off).
  "FORM_DATE_BUSINESS_TODAY_ENABLED",
  // coding 4: CLOSE_SPELLING_MATCH (Pau via QA, 13 Nov 2026; default off).
  "CLOSE_SPELLING_MATCH_ENABLED",
  "FULL_MANUAL_WIDE_GATE_ENABLED",
  // coding 6: MANAGER_FORM_CHOICE (B#181 rebuilt; default off; wiring awaits Coding-2).
  "MANAGER_FORM_CHOICE_ENABLED",
  "EMPTY_REPLY_GUARD_ENABLED",
  "POLICY_PAGE_ON_CARD_ENABLED",
  "FORM_INPUT_FIDELITY_ENABLED",
  // coding 6: FUTURE_INCIDENT_DATE_ASK (S#285, B#217; default off).
  "FUTURE_INCIDENT_DATE_ASK_ENABLED",
  // coding 6: FORMS_GUIDE (B#194 rebuilt; default off).
  "FORMS_GUIDE_ENABLED",
  // SURNAME_PARTICLES (default off): in the list, as every chat flag.
  "SURNAME_PARTICLES_ENABLED",
  // coding 5: B3 (QA's backlog, 10 Nov 2026; default off).
  "COPY_PASTE_CLAIM_HONEST_ENABLED",
  "COPY_PASTE_POINTS_TO_CARD_ENABLED",
  "FORMS_BELOW_NEEDS_FORMS_ENABLED",
  "WORN_CLOTHING_IS_DRESS_CODE_ENABLED",
  "DATE_ONCE_ENABLED",
  "ADDRESS_ASKS_WHO_ENABLED",
  "LEAD_FULL_SENTENCE_ENABLED",
  "NAME_LINE_COMMA_ENABLED",
  // TEMPLATE_OUTLINE_FIELDS (default off): in the list, as every chat flag (Gate-Bubbles-2, 11 Nov 2026).
  "TEMPLATE_OUTLINE_FIELDS_ENABLED",
  // PASTED_OUTLINE_TO_OPEN_DRAFT (default off): in the list, as every chat flag (Gate-Bubbles-2, 11 Nov 2026).
  "PASTED_OUTLINE_TO_OPEN_DRAFT_ENABLED",
  // coding 6: PASTED_TEMPLATE_FIELDS_TO_OPEN_DRAFT (ported from the sibling app, 11 Nov 2026; default off).
  "PASTED_TEMPLATE_FIELDS_TO_OPEN_DRAFT_ENABLED",
  // coding 6: GROUP_WORDS_NOT_A_NAME (Problem 19, 11 Nov 2026; default off).
  "GROUP_WORDS_NOT_A_NAME_ENABLED",
  // ANSWER_TURN_LEVEL (default off; QA, 12 Nov 2026): in the list, as every chat flag.
  "ANSWER_TURN_LEVEL_ENABLED",
  // TERMINATION_CARD_TIDY (default off; QA's 17o live notes, 12 Nov 2026): in the list, as every chat flag.
  "TERMINATION_CARD_TIDY_ENABLED",
  // HUMAN_REPLIES (default off; rebuilt from the sibling app's S#898, QA's ruling (b)): in the list, as every chat flag.
  "HUMAN_REPLIES_ENABLED",
  "ACCOUNT_BEFORE_REQUEST_ENABLED",
  // LETTER_GREETING_ANY_CASE (default off): in the list, as every chat flag (QA round 17k, 12 Nov 2026).
  "LETTER_GREETING_ANY_CASE_ENABLED",
  // EXIT_NOTICE_STATED_ONLY (default off): in the list, as every chat flag (QA's 17j live test, 12 Nov 2026).
  "EXIT_NOTICE_STATED_ONLY_ENABLED",
  // coding 5: DRAFT_NO_INVENTED_PLAN (QA's October triage of #188, 10 Nov 2026; default off).
  "DRAFT_NO_INVENTED_PLAN_ENABLED",
  // REVISION_ARCHIVED_NOT_OPEN (default off): in the list, as every flag a release flips (QA round 17l, 12 Nov 2026).
  "REVISION_ARCHIVED_NOT_OPEN_ENABLED",
  "ADDED_DETAIL_KEPT_ENABLED",
  "REOPEN_CLOSE_SPELLING_ENABLED",
  "PASTED_FORM_NAME_NOT_REQUEST_ENABLED",
  "LATE_OPENING_NEEDS_OPENING_ENABLED",
  // In the list, as every flag a release flips (QA round 17n, 12 Nov 2026).
  "CA_PROCEDURE_BASIS_ENABLED",
  "NO_SELECTION_ON_OPEN_CARD_ENABLED",
  "PASTED_REVIEW_NOT_ACCOUNT_ENABLED",
  "STEP_B_REPLY_KEEPS_LINES_ENABLED",
  // coding 6: OUTLINE_ON_OPEN_PROPOSAL (QA's Bubbles 17i live test, 11 Nov 2026; default off).
  "OUTLINE_ON_OPEN_PROPOSAL_ENABLED",
  // QA round 17o (12 Nov 2026): switched on in production, missing from this list.
  "NAME_CORRECTION_KEEPS_DATE_ENABLED",
  "NEAR_MISS_TURNED_DOWN_EVERYWHERE_ENABLED",
  "STEP_B_ADD_UNDER_OBSERVED_ENABLED",
  // QA round 17q (13 Nov 2026): switched on in production, missing from this list.
  "REGISTER_ACCURACY_CONDUCT_ENABLED",
  "ANIMAL_VISITORS_ONLY_WHEN_VISITOR_ENABLED",
  // QA round 17p (12 Nov 2026): switched on in production, missing from this list.
  "DETAILS_FROM_EARLIER_ANSWER_ENABLED",
  "GUEST_ATTITUDE_CONDUCT_ENABLED",
  // #696 (QA, group 4): the two flags and the browser twin.
  "SAME_REQUEST_CARRIES_ACCOUNT_ENABLED",
  "SAME_REQUEST_KEEPS_EARLIER_CARD_ENABLED",
  "NEXT_PUBLIC_SAME_REQUEST_KEEPS_EARLIER_CARD_ENABLED",
  // #727 (stacked on #696).
  "SAME_REQUEST_OFF_ROSTER_ENABLED",
  // POLICY_CARRY_RETRIEVAL (default off; #180 rebuilt on main, 12 Nov 2026): in the list, as every chat flag.
  "POLICY_CARRY_RETRIEVAL_ENABLED",
  // coding 6: BARE_COACHING_REQUEST_LEAD (the sibling app's round 31, 12 Nov 2026; default off).
  "BARE_COACHING_REQUEST_LEAD_ENABLED",
  // TERMINATION_INTAKE (default off): in the list, as every chat flag (QA, 12 Nov 2026).
  "TERMINATION_INTAKE_ENABLED",
  // RESENT_REQUEST_IS_YES (default off; QA, 12 Nov 2026): in the list, as every chat flag.
  "RESENT_REQUEST_IS_YES_ENABLED",
  // CARD_PLAN_MATCHES_CREATE (default off; QA's 17l, 12 Nov 2026): in the list, as every chat flag.
  "CARD_PLAN_MATCHES_CREATE_ENABLED",
  // coding 6: TYPO_FULL_NAME_TO_ROSTER (audit item 15.10, sf-b5, 11 Nov 2026; default off).
  "TYPO_FULL_NAME_TO_ROSTER_ENABLED",
  // TERMINATION_TIDY_HELD_NAME (default off; QA's 17r live note, 12 Nov 2026): in the list, as every chat flag.
  "TERMINATION_TIDY_HELD_NAME_ENABLED",
  // SAME_NAME_ASKS_WHICH (default off; QA, 12 Nov 2026): in the list, as every chat flag.
  "SAME_NAME_ASKS_WHICH_ENABLED",
  // EDIT_SEES_SAVED_FORM (default off; Pau's direction via QA, 13 Nov 2026): in the list, as every chat flag.
  "EDIT_SEES_SAVED_FORM_ENABLED",
  // CARD_CHECKED_AGAINST_WORDS (default off; Pau's direction via QA, 13 Nov 2026): in the list, as every chat flag.
  "CARD_CHECKED_AGAINST_WORDS_ENABLED",
  // POSITION_ANSWER_NOT_A_SENTENCE (default off; QA's live 17w test, 13 Nov 2026): in the list, as every chat flag.
  "POSITION_ANSWER_NOT_A_SENTENCE_ENABLED",
  // MADE_ABOUT_EMPTY_PATCH_ANSWERS_SAVED (default off; QA's live 17u test, 13 Nov 2026): in the list, as every chat flag.
  "MADE_ABOUT_EMPTY_PATCH_ANSWERS_SAVED_ENABLED",
  // ADD_ALREADY_ON_FORM_SAYS_SO (default off; QA's live 17u test, item 5, 13 Nov 2026): in the list, as every chat flag.
  "ADD_ALREADY_ON_FORM_SAYS_SO_ENABLED",
  // GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES (port from the sibling app, 10 Dec 2026; default off; same flag in both apps).
  "GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED",
  // GOOGLE_REVIEWS_CLOSE_BUFFER (port from the sibling app; managers, 11 and 18 Dec 2026; default off; same flag in both apps).
  "GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED",
  // OFFER_STORE_CHECK_EARLY (offer letters, 7 Dec 2026, #1279; default off; this app only).
  "OFFER_STORE_CHECK_EARLY_ENABLED",
] as const;

/**
 * Specific incidents cite their own manual section, chosen by the code (policy
 * reading; QA, 26 Oct 2026): no wet floor sign -> Safety in the Workplace, a
 * long break -> Meal and Rest Policy, a social media post -> Social Media
 * Policy, sexual comments -> Sexual and Other Forms of Harassment, a pet at
 * work -> Animals in the Workplace, theft, cash shortages, insubordination and
 * talking badly about coworkers -> the Standards of Conduct page that lists
 * them. A coaching form's "other" topic is no longer primed with
 * "Punctuality". Off, the policy and the topic are read exactly as before.
 */
export function policySpecificTopicsEnabled(): boolean {
  return envFlag("POLICY_SPECIFIC_TOPICS_ENABLED");
}

/**
 * What happened (the card's Issue) is read from the clauses that say what
 * happened: a clause that only gives the employee's title, store or tenure,
 * a policy instruction or pasted policy text is never the incident, and
 * "dodge, ne", "$3.25", "9/25/26" and "st. joe" stay inside one clause
 * (`lib/ai/incident-clauses.ts`; QA, 26 Oct 2026). Off (the default), the
 * incident readers see the turn as typed.
 */
export function incidentClauseSplitEnabled(): boolean {
  return envFlag("INCIDENT_CLAUSE_SPLIT_ENABLED");
}

/**
 * A US state code after a place ("Dodge, NE", "lawrence, ks") is never a
 * second person when a chat card is created (26 Oct 2026: "…at Dodge, NE.
 * She did not clock in…" was refused as naming "Odalys Merriweather, NE";
 * ported from the sibling app, same flag in both apps). See
 * `forms/state-code-place.ts`. Off, the conversation is read as typed.
 */
export function stateCodeNotAPersonEnabled(): boolean {
  return envFlag("STATE_CODE_NOT_A_PERSON_ENABLED");
}

/**
 * With LATE_OPEN_DATE_ENABLED on, payroll deduct is read from this form only
 * (QA, 26 Oct 2026; ported from the sibling app, same flag in both apps): what
 * the manager's own turns state, and a bare Yes/No only as the reply to the
 * payroll question just asked on a Corrective Action Form. A bare "Yes" after
 * an exit form, a resignation or a Coaching Form is never saved as payroll
 * deduct on the intent read; the full remap's card (this app's live form
 * path) already never stored it. See `latePayrollFromForm` in
 * `ai/intent-slots.ts`. Off, exactly as before.
 */
export function latePayrollFromFormEnabled(): boolean {
  return envFlag("LATE_OPEN_PAYROLL_FROM_FORM_ENABLED");
}

/**
 * The stored-slot lines put ahead of a turn ("The form is the Corrective
 * Action Form. The employee is … Policy reference: …") are not a new request
 * for the form (ported from the sibling app, same flag in both apps; Pau
 * approved the form-proposal.ts edit on 26 Oct 2026). Live: a Corrective
 * Action, then "yes", then "$25", then Create draft gave a blank draft, since
 * the slot answer restarted the form and its draft was written from "$25"
 * alone. On, the proposal decides whether a turn starts a new form from the
 * manager's own words. Off, as before.
 */
export function storedSlotsNotARequestEnabled(): boolean {
  return envFlag("STORED_SLOTS_NOT_A_REQUEST_ENABLED");
}

/**
 * A Corrective Action whose policy is Attendance gets Pau's attendance Action
 * Plan, with no follow-up date (26 Oct 2026; same flag in both apps). See
 * `forms/attendance-action-plan.ts`. Off, the plan is built as before.
 */
export function attendanceActionPlanEnabled(): boolean {
  return envFlag("ATTENDANCE_ACTION_PLAN_ENABLED");
}

/**
 * The yellow note "Woven does not see a matching policy in the knowledge base,
 * so the policy fields are left for you to complete." is not shown on the form
 * (Pau, 26 Oct 2026; same flag in both apps). The policy fields still stay
 * blank for the manager as before; only the note goes. A real failure, such as
 * the manual not being searchable, still says so. Off, the note shows.
 */
export function hideNoPolicyMatchNoticeEnabled(): boolean {
  return envFlag("HIDE_NO_POLICY_MATCH_NOTICE_ENABLED");
}

/**
 * A coaching or prior step said as its own sentence on a Corrective Action
 * (QA, 26 Oct 2026, the sibling app's production; same flag in both apps): "i coached
 * her on 10-16 about being late", "coached her 10-16, written warning on
 * 10-20" are Prior actions rows, never the form's Date, and never the
 * Observation of Offense in place of the incident ("she was late again
 * today" stays). See `heldStepSpans` in `forms/form-date-answer.ts` and
 * the incident clause in `ai/remap-incident.ts`. Off, read as before.
 */
export function priorSentenceFixEnabled(): boolean {
  return envFlag("PRIOR_SENTENCE_FIX_ENABLED");
}

/**
 * The manager's answer to "Which date goes on the form?" sets the form's date
 * (QA, 26 Oct 2026; same flag in both apps): "10-15", "the 15th" and "most
 * recent" are answers, also after a turn in between ("She is at Dodge"), and
 * "most recent" is never read as a person. See `incident-dates.ts`. Off, read
 * as before.
 */
export function dateAnswerAppliedEnabled(): boolean {
  return envFlag("DATE_ANSWER_APPLIED_ENABLED");
}

/**
 * A one-line request carries its own account (QA, 26 Oct 2026; same flag in
 * both apps): in "create a verbal ca for <name> at omaha ne, she was late on
 * 10-15-26" the clause after the comma is what happened, so a draft the model
 * left blank is retried and then written from it (DRAFT_NEVER_BLANK). See
 * `managerAccountClause` in `forms/draft-never-blank.ts`. Off, as before.
 */
export function requestLineAccountEnabled(): boolean {
  return envFlag("REQUEST_LINE_ACCOUNT_ENABLED");
}

/**
 * "not payroll deductible" is a No (a manager in the sibling app, 26 Oct 2026;
 * same flag in both apps): it was not read, and "Is payroll deduct
 * applicable?" was asked on every turn. The reader
 * (`forms/payroll-deduct-answer.ts`, which imports nothing) reads the same
 * variable itself. Off, as before.
 */
export function notDeductibleReadEnabled(): boolean {
  return envFlag("NOT_DEDUCTIBLE_READ_ENABLED");
}

/**
 * An earlier step told in a sentence is a Prior actions row (managers in the
 * sibling app, 26 Oct 2026; same flag in both apps): "note a verbal ca was
 * given on 9-1-26" and "she was issued a verbal ca on 10.1 for this same
 * thing" listed none. See `sentenceSteps` in `forms/prior-actions.ts`. Off, as
 * before.
 */
export function priorStepSentenceEnabled(): boolean {
  return envFlag("PRIOR_STEP_SENTENCE_ENABLED");
}

/**
 * A notice worked to the last day was fulfilled on it (a manager in the
 * sibling app, 26 Oct 2026; same flag in both apps): "her last day worked was
 * 9-28-26" with "gave and worked 2 week notice" left "Date that notice was
 * fulfilled" blank. See `readExitFacts` in `forms/exit-facts.ts`. Off, as
 * before.
 */
export function exitFulfilledIsLastDayEnabled(): boolean {
  return envFlag("EXIT_FULFILLED_IS_LAST_DAY_ENABLED");
}

/**
 * The reply is not sent on with an "It happened on …" line the conversation
 * already dates (QA LS-B5, 26 Oct 2026; same flag in both apps): after "… for
 * previous coaching" that line read as a second earlier step and the form was
 * dated today. See `fieldLines` in `ai/intake-augment.ts`. Off, as before.
 */
export function dateLineNoEchoEnabled(): boolean {
  return envFlag("DATE_LINE_NO_ECHO_ENABLED");
}

/**
 * A Prior actions row dated after today is never kept (QA LS-B11, 26 Oct 2026;
 * same flag in both apps): a typo "11-1-26" the manager corrected to "11-1-25"
 * left "Coaching — signed 11/01/2026" on the draft. See `groundPriorActions`
 * in `forms/prior-actions.ts`. Off, as before.
 */
export function futurePriorRowDropEnabled(): boolean {
  return envFlag("FUTURE_PRIOR_ROW_DROP_ENABLED");
}

/**
 * A missed meeting with no lateness keeps the general Action Plan, not the
 * attendance (lateness) wording (QA LS-B8, 26 Oct 2026). The policy pick is
 * unchanged. See `missedMeetingNotLateness` in `forms/attendance-action-plan.ts`.
 * Off, as before.
 */
export function meetingNotLatenessPlanEnabled(): boolean {
  return envFlag("MEETING_NOT_LATENESS_PLAN_ENABLED");
}

/**
 * The Action Plan says the deduction: "<name> will be payroll deducted $3.25."
 * when payroll deduct is Yes and the manager stated an amount (QA LS-B6 /
 * LS-B9, 26 Oct 2026). See `forms/plan-payroll-sentence.ts`. Off, as before.
 */
export function planPayrollSentenceEnabled(): boolean {
  return envFlag("PLAN_PAYROLL_SENTENCE_ENABLED");
}

/**
 * With no employee named, the chat asks one plain question — "Who is this
 * form for? Tell me the employee's full name." — never a list of details
 * (Pau, 26 Oct 2026; QA LS-B3). This PR covers the Corrective Action intake
 * ("ca", "blank corrective action form"); the coaching card's list in the
 * protected `ai/form-proposal.ts` follows on Pau's approval. Off, as before.
 */
export function nameQuestionOnlyEnabled(): boolean {
  return envFlag("NAME_QUESTION_ONLY_ENABLED");
}

/**
 * A payroll answer with typos ("yes payrol ldeduct") is never read as the
 * employee's name, so the card is not called out of date for "payrol ldeduct"
 * (a manager in the sibling app, 26 Oct 2026; same flag in both apps). See `forms/payroll-words.ts`.
 * Off, names are read as before.
 */
export function payrollTypoNotANameEnabled(): boolean {
  return envFlag("PAYROLL_TYPO_NOT_A_NAME_ENABLED");
}

/**
 * An answer to another open question is never the job title (QA, 26 Oct 2026):
 * with "What is <name>'s position (job title)?" open, "This is a verbal",
 * "Written" or "Verbal" was saved as the Job Title. See `readPositionAnswer`
 * in `forms/employee-position.ts`. Off, read as before.
 */
export function positionAnswerGuardEnabled(): boolean {
  return envFlag("POSITION_ANSWER_GUARD_ENABLED");
}

/**
 * A drafted Prior actions row dated on an incident date is invented (QA BT4,
 * 26 Oct 2026; same flag in both apps): "Verbal coaching on lateness —
 * 10/15/2026" from "verbal" and "10-15", when the manager named no step on
 * 10/15. Such a row is removed unless the manager named a step on that day or
 * a form on file has it. See `groundPriorActions` in `forms/prior-actions.ts`.
 * Off, as before.
 */
export function priorRowNotOnIncidentDateEnabled(): boolean {
  return envFlag("PRIOR_ROW_NOT_ON_INCIDENT_DATE_ENABLED");
}

/**
 * On top of DATE_ANSWER_APPLIED_ENABLED (QA BT4, 26 Oct 2026; same flag in both
 * apps): the date question stays on every card until answered, the answer
 * counts after other answers (the app's own lines around it are skipped), and
 * a reply with two dates picks neither. Off, the live date answer is unchanged.
 * See `incident-dates.ts`.
 */
export function dateAnswerKeepsOpenEnabled(): boolean {
  return envFlag("DATE_ANSWER_KEEPS_OPEN_ENABLED");
}

/**
 * An animal anywhere in a sentence about being at work is the Animals in the
 * Workplace incident (QA LS-B11 / SX5, Pau 27 Oct 2026; same flag in both
 * apps): "came into the store to show her team her new puppy" cited Standards
 * of Conduct. See `specific-policy-topics.ts`. Off, as before.
 */
export function animalAnywhereEnabled(): boolean {
  return envFlag("ANIMAL_ANYWHERE_ENABLED");
}

/**
 * A step's date is not the incident date (ported from the sibling app, QA
 * SF4, 27 Oct 2026; same flag in both apps): "for opening late on 9-28-26" /
 * "note a verbal ca was given on 9-1-26" dated the card and the form 9/1.
 * See `forms/step-sentence-dates.ts`. Off, as before.
 */
export function stepDateNotIncidentEnabled(): boolean {
  return envFlag("STEP_DATE_NOT_INCIDENT_ENABLED");
}

/**
 * The job title the manager typed is the card's Job Title, as typed; with none
 * typed and none on record it is asked once (QA item 3 / LS-B2, 27 Oct 2026;
 * same flag in both apps): "<name> was a tanning consultant at dodge location",
 * a title not on this company's list, left the exit form's Job Title empty,
 * and an exit form never asked the position. See `ai/job-title-from-words.ts`.
 * Off, as before.
 */
export function jobTitleFromWordsEnabled(): boolean {
  return envFlag("JOB_TITLE_FROM_WORDS_ENABLED");
}

/**
 * The date question asked again leads the reply with fresh words (QA D3, 27
 * Oct 2026): after "10/5 and 10/15" the re-asked reply was the same text as
 * the one before, so the screen did not change. See `ai/date-reask-fresh.ts`.
 * Off, as before.
 */
export function dateReaskFreshEnabled(): boolean {
  return envFlag("DATE_REASK_FRESH_ENABLED");
}

/**
 * An answer to the app's question names nobody (ported from the sibling app,
 * QA BF7, 27 Oct 2026; same flag in both apps): "yes payrol ldeduct" became
 * the employee. See `forms/answer-not-a-name.ts`. Off, as before.
 */
export function answerNotANameEnabled(): boolean {
  return envFlag("ANSWER_NOT_A_NAME_ENABLED");
}

/**
 * A reply that is only a store's name is the store, not the employee (QA BF7,
 * 27 Oct 2026): "dodge" became the employee. See `forms/answer-not-a-name.ts`.
 * Off, as before.
 */
export function storeWordNotANameEnabled(): boolean {
  return envFlag("STORE_WORD_NOT_A_NAME_ENABLED");
}

/**
 * A warning level stated in an "and"-clause of its own is the card's level
 * (ported from the sibling app, QA S12 / SF4, 27 Oct 2026; same flag in both apps):
 * "this should be a written and note a verbal ca was given on 9-1-26" left the
 * level blank. See `ai/warning-level-clause.ts`. Off, as before.
 */
export function warningLevelAndClauseEnabled(): boolean {
  return envFlag("WARNING_LEVEL_AND_CLAUSE_ENABLED");
}

/**
 * The title set off by a comma right after the name is the typed title (QA
 * S12, 27 Oct 2026; same flag in both apps): "<name>, <title> at <store>". On
 * top of JOB_TITLE_FROM_WORDS_ENABLED, which fills an empty Job Title only.
 * See `ai/job-title-from-words.ts`. Off, as before.
 */
export function jobTitleAppositionEnabled(): boolean {
  return envFlag("JOB_TITLE_APPOSITION_ENABLED");
}

/**
 * The exit form's read-back shows the Job Title the card and the draft have
 * (QA, 27 Oct 2026): with JOB_TITLE_FROM_WORDS it said "Left blank for you to
 * review: Job Title" while the draft had "Tanning Consultant". See
 * `ai/job-title-from-words.ts`. Off, as before.
 */
export function exitReadbackJobTitleEnabled(): boolean {
  return envFlag("EXIT_READBACK_JOB_TITLE_ENABLED");
}

/**
 * The Follow-Up Coaching Form's policy citation goes with the Original
 * Expectation (ported from the sibling app, QA P5, 27 Oct 2026; same flag in
 * both apps): it went into Follow-Up Observation, which stays blank until the
 * follow-up has happened, so that field read "Policy reference: …". See
 * `ai/policy-citation-fields.ts`. Off, as before.
 */
export function followUpCitationFieldEnabled(): boolean {
  return envFlag("FOLLOW_UP_CITATION_FIELD_ENABLED");
}

/**
 * A clause that only sets the warning level or only lists a prior step is not
 * the account (ported from the sibling app, QA S12, 27 Oct 2026; same flag in
 * both apps): "this should be a written and note a verbal ca was given on
 * 9-1-26" was the card's Issue. See `forms/account-clauses.ts`. Off, as before.
 */
export function levelStepNotAccountEnabled(): boolean {
  return envFlag("LEVEL_STEP_NOT_ACCOUNT_ENABLED");
}

/**
 * The AI reads the fields of a form request, each with the manager's words it
 * took it from, and the code checks every one before it is used (QA, 27 Oct
 * 2026; same flag in both apps). A field both read differently is asked once.
 * A model error, a reply over two seconds or an unusable reply leaves the turn
 * to today's readers. See `ai/reader/`. Off, as before.
 */
export function aiReadsCodeChecksEnabled(): boolean {
  return envFlag("AI_READS_CODE_CHECKS_ENABLED");
}

/**
 * "Calder, Remy" is read as Remy Calder without a model (ported from the sibling
 * app, QA 27 Oct 2026; same flag in both apps): the AI reader's one measured win,
 * by the reader's own checks alone. A "Last, First" pair in the manager's turns
 * that fits exactly one person on the scoped roster fills an employee today's
 * readers left open. See `ai/reader/last-first.ts`. Off, as before.
 */
export function lastFirstNameReadEnabled(): boolean {
  return envFlag("LAST_FIRST_NAME_READ_ENABLED");
}

/** A checked reading reaches the card: the AI reader's, or the Last, First one. */
export function checkedReadingEnabled(): boolean {
  return aiReadsCodeChecksEnabled() || lastFirstNameReadEnabled();
}

/**
 * The name question uses the first name the manager gave, and is never asked
 * twice in the same words (ported from the sibling app, QA S15, 27 Oct 2026;
 * same flag in both apps): "I have an employee ivy …" then "Yes" got "Who is
 * this form for? Tell me the employee's full name." twice. See
 * `ai/first-name-ask.ts`. Off, as before.
 */
export function firstNameAskEnabled(): boolean {
  return envFlag("FIRST_NAME_ASK_ENABLED");
}

/**
 * A typed name that is not on the directory is named back once, and the name
 * question is never shown twice in a row (QA BF7 live, 27 Oct 2026): the same
 * "Who is this Corrective Action Form for?" came back five times while the
 * typed name was never read. See `ai/unknown-name-ask.ts`. Off, as before.
 */
export function unknownNameAskEnabled(): boolean {
  return envFlag("UNKNOWN_NAME_ASK_ENABLED");
}

/**
 * STARTER_FOLLOW_UP_EXAMPLE_ENABLED (port from the sibling app's #1127 and #1150, QA item 24; default off; QA flips it). A
 * home starter ("Create a coaching form.", "Help me prepare for a conversation with a team member.") sent as a chat's
 * first message got "who?" with nothing to go on, and managers left. On: that follow-up carries one short example
 * answer (`ai/starter-follow-up.ts`). Off, as before.
 */
export function starterFollowUpExampleEnabled(): boolean {
  return envFlag("STARTER_FOLLOW_UP_EXAMPLE_ENABLED");
}

/**
 * FORM_TOPIC_SEARCH_ENABLED (port of the sibling app's #1266, 23 Nov 2026; default off; QA flips it). The agent loop's
 * find_past_forms with a topic and no employee ("any forms about cash handling at my stores this month?", "who's been
 * written up for dress code?") searches the saved text of every form this manager may see in the forms page
 * (`forms/form-topic-search.ts`). Off, a topic-only call is refused with a plain "not available yet".
 */
export function formTopicSearchEnabled(): boolean {
  return envFlag("FORM_TOPIC_SEARCH_ENABLED");
}

/**
 * With a form card open, a turn that only answers the payroll amount stays
 * with the form (QA BF7b live, 27 Oct 2026): "i dont know the amount" was
 * answered as a policy question. See `ai/amount-turn.ts`. Off, as before.
 */
export function amountTurnStaysEnabled(): boolean {
  return envFlag("AMOUNT_TURN_STAYS_ENABLED");
}

/**
 * A payroll answer with a typo is the payroll answer (QA BF7b live, 27 Oct
 * 2026): "yes payrol ldeduct" set no Payroll deduct on the card. See
 * `ai/payroll-typo-answer.ts`. Off, as before.
 */
export function payrollTypoAnswerEnabled(): boolean {
  return envFlag("PAYROLL_TYPO_ANSWER_ENABLED");
}

/**
 * The date reader also reads "2 october", "the 2nd of october", "on 10.2" and
 * "on the 2nd" (ported from the sibling app, 27 Oct 2026; same flag in both
 * apps). See `forms/wider-dates.ts`. Off, as before.
 */
export function widerDateReaderEnabled(): boolean {
  return envFlag("WIDER_DATE_READER_ENABLED");
}

/**
 * A point between two digits ends no sentence in the Issue read-back (QA,
 * 27 Oct 2026; same flag in both apps): "late on 10.2" read "late on 10",
 * "$10.25" read "$10". See `forms/incident-issue.ts`. Off, as before.
 */
export function decimalNotSentenceEndEnabled(): boolean {
  return envFlag("DECIMAL_NOT_SENTENCE_END_ENABLED");
}

/**
 * One user's traced model calls per UTC day are capped at MODEL_CALL_DAILY_CAP
 * (default 40); over it, the chat answers without calling the model (Pau,
 * 27 Oct 2026; same flag in both apps). See `ai/spend-guard.ts`. Off, as before.
 */
export function modelCallDailyCapEnabled(): boolean {
  return envFlag("MODEL_CALL_DAILY_CAP_ENABLED");
}

/**
 * This month's traced model spend, at list prices, is held under
 * MONTHLY_BUDGET_USD (default 10); at it, no question reaches the model (Pau,
 * 27 Oct 2026; same flag in both apps). See `ai/spend-guard.ts`. Off, as before.
 */
export function monthlyBudgetGuardEnabled(): boolean {
  return envFlag("MONTHLY_BUDGET_GUARD_ENABLED");
}

/**
 * A bare "the 2nd" in the manager's notes is read against today when a draft's
 * dates are checked (QA, 27 Oct 2026; same flag in both apps): the drafted
 * "December 2, 2025" was kept beside a form dated 10/02/2026. See
 * `forms/form-date-grounding.ts`. Off, as before.
 */
export function ordinalDateInDraftEnabled(): boolean {
  return envFlag("ORDINAL_DATE_IN_DRAFT_ENABLED");
}

/**
 * The draft's policy search reads the manager's account only, never a payroll
 * or amount answer, and the drafting rules forbid an opening, shift or role the
 * manager did not write (QA, 27 Oct 2026; same flag in both apps). See
 * `forms/account-only-policy-query.ts`. Off, as before.
 */
export function accountOnlyPolicyQueryEnabled(): boolean {
  return envFlag("ACCOUNT_ONLY_POLICY_QUERY_ENABLED");
}

/**
 * EXPECTATION_POLICY_LINE_KEPT_ENABLED (QA's audit, 10 Nov 2026; default off; same flag in both apps). With
 * ACCOUNT_ONLY_POLICY_QUERY on (production), `withoutInventedDetail` dropped the Expectation "An employee scheduled to
 * open is expected to arrive on time and have the store ready to open." from the saved Observation: "scheduled to" and
 * "open" are details of what happened when said of the employee, but this sentence states the policy's expectation of
 * every employee, which the drafting rules ask for. On: in the Expectation and Going Forward sections, a sentence about
 * employees in general ("An employee …", "Employees …", "All team members …") that states what is expected is kept. A
 * sentence about the employee themself is still read as before. Off, as before.
 */
export function expectationPolicyLineKeptEnabled(): boolean {
  return envFlag("EXPECTATION_POLICY_LINE_KEPT_ENABLED");
}

/**
 * The date reader also reads "last tuesday", "this past monday", "on tuesday",
 * "yesterday" and "today" from the business date (QA, 27 Oct 2026; same flag
 * in both apps). See `forms/relative-dates.ts`. Off, as before.
 */
export function relativeDateReaderEnabled(): boolean {
  return envFlag("RELATIVE_DATE_READER_ENABLED");
}

/**
 * A card with no date says which of the manager's words it could not read as
 * one and asks for the date (QA, 27 Oct 2026; same flag in both apps). See
 * `ai/unread-date-ask.ts`. Off, as before.
 */
export function unreadDateAskEnabled(): boolean {
  return envFlag("UNREAD_DATE_ASK_ENABLED");
}

/**
 * "yesturday", "tuesdy" and "last tusday" are read by the relative date reader
 * as the day words they can only be (QA, 27 Oct 2026; same flag in both
 * apps). See `forms/typo-match.ts`. Off, as before.
 */
export function dayWordTyposEnabled(): boolean {
  return envFlag("DAY_WORD_TYPOS_ENABLED");
}

/**
 * The chat's readers see the manager's turns with each typo read as the one
 * known word it can only be; employee names never (QA, 27 Oct 2026; same flag
 * in both apps). See `ai/typo-reading-copy.ts`. Off, as before.
 */
export function typoReadingCopyEnabled(): boolean {
  return envFlag("TYPO_READING_COPY_ENABLED");
}

/**
 * ACCOUNT_TYPOS_FIXED_ENABLED (QA, the sibling app's sanitation report, 10 Nov 2026 18:49Z; port from the sibling app; default off;
 * same flag in both apps). "not doing th e10 minute sanitaion" went onto the card's Issue line word for word. On, the card
 * shows the manager's words with obvious slips mended ("the 10-minute sanitation"; `forms/account-spelling.ts`). The stored
 * messages and the record keep what was typed. Off, as before.
 */
export function accountTyposFixedEnabled(): boolean {
  return envFlag("ACCOUNT_TYPOS_FIXED_ENABLED");
}

/**
 * The form routes' readers (the draft's notes; the create route's payroll
 * amount and warning level) see the manager's words with each typo read as the
 * one known word it can only be; stored text stays as typed (QA, 27 Oct 2026;
 * same flag in both apps). See `ai/typo-reading-copy.ts`. Off, as before.
 */
export function typoReadingRoutesEnabled(): boolean {
  return envFlag("TYPO_READING_ROUTES_ENABLED");
}

/**
 * "i dont know the amount", right after the amount question, is answered with
 * one line instead of the card alone (QA, 27 Oct 2026; same flag in both
 * apps). See `ai/amount-unknown-ack.ts`. Off, as before.
 */
export function amountUnknownAckEnabled(): boolean {
  return envFlag("AMOUNT_UNKNOWN_ACK_ENABLED");
}

/**
 * A short turn naming one of the manager's own stores, primary or additional,
 * is read as the change of store it is (Pau, 28 Oct 2026; this app only).
 * See `ai/additional-store.ts`. Off, as before.
 */
export function additionalLocationTakenEnabled(): boolean {
  return envFlag("ADDITIONAL_LOCATION_TAKEN_ENABLED");
}

/**
 * A store-scoped manager who names a store they are not assigned to is told
 * so in the reply (QA, 28 Oct 2026; same flag in both apps). See
 * `ai/out-of-scope-place.ts`. Off, as before.
 */
export function outOfScopePlaceSaidEnabled(): boolean {
  return envFlag("OUT_OF_SCOPE_PLACE_SAID_ENABLED");
}

/**
 * A card never holds a store the manager is not assigned to: it goes back to
 * the manager's own, or asks which (Pau, 28 Oct 2026; same flag in both
 * apps). See `ai/keeps-own-place.ts`. Off, as before.
 */
export function outOfScopePlaceKeepsOwnEnabled(): boolean {
  return envFlag("OUT_OF_SCOPE_PLACE_KEEPS_OWN_ENABLED");
}

/**
 * While the card is open, "change to coaching" / "change to ca" switch it to
 * the other form (Pau, 28 Oct 2026; same flag in both apps). See
 * `ai/form-type-switch.ts`. Off, as before.
 */
export function formTypeSwitchEnabled(): boolean {
  return envFlag("FORM_TYPE_SWITCH_ENABLED");
}

/**
 * After the form was created, "change to coaching" starts the other form and
 * the reply says the existing one is left as it is (Pau, 28 Oct 2026; same
 * flag in both apps). See `ai/form-type-switch.ts`. Off, as before.
 */
export function formTypeSwitchAfterCreateNoteEnabled(): boolean {
  return envFlag("FORM_TYPE_SWITCH_AFTER_CREATE_NOTE_ENABLED");
}

/**
 * Payroll deduct changed in a finalized form's Change something panel rebuilds
 * the new draft's Action Plan (Pau, 28 Oct 2026; same flag in both apps). See
 * the forms instance route's PATCH. Off, the panel asks the manager to check
 * the plan, as before.
 */
export function cardChangePlanRebuildEnabled(): boolean {
  return envFlag("CARD_CHANGE_PLAN_REBUILD_ENABLED");
}

/**
 * Every Claude call is counted toward the monthly budget, not only the chat
 * answer and the reader: retries, helpers, form revision, the Create card's
 * draft and template ingest (Pau and QA, 28 Oct 2026; same flag in both
 * apps). See `ai/spend-meter.ts`. Counting only — nothing is blocked that was
 * not before. Off, the guard counts as before.
 */
export function spendGuardAllCallsEnabled(): boolean {
  return envFlag("SPEND_GUARD_ALL_CALLS_ENABLED");
}

/**
 * A first name alone ("quinn") is asked about from the manager's own roster —
 * "Did you mean **Quinn Marlowe** or **Quinn Ashby**?" or "Is this for
 * **Quinn Marlowe**?" — instead of a card for the bare name or a plain "who is
 * this for" (QA and Pau, 28 Oct 2026; same flag in both apps). See
 * `ai/first-name-suggest.ts`. Off, as before.
 */
export function firstNameSuggestEnabled(): boolean {
  return envFlag("FIRST_NAME_SUGGEST_ENABLED");
}

/**
 * A ticked "Other" box is never left with its write-in empty: the write-in
 * gets what happened in the manager's words, else "Other" is unticked (QA,
 * 29 Oct 2026; same flag in both apps). See `forms/other-write-in.ts`. Off,
 * the draft as the model returned it.
 */
export function otherWriteInGuardEnabled(): boolean {
  return envFlag("OTHER_WRITE_IN_GUARD_ENABLED");
}

/**
 * The Other write-in is never a question the manager asked: "Which forms can I
 * create here?" a turn before the coaching request came back as the topic in
 * the sibling app (QA, 30 Oct 2026; same flag in both apps). See
 * `forms/other-write-in.ts`. Off, as before.
 */
export function otherWriteInNotAQuestionEnabled(): boolean {
  return envFlag("OTHER_WRITE_IN_NOT_A_QUESTION_ENABLED");
}

/**
 * A chat another account wrote is never saved to this one: an Assistant
 * Manager's Import on a Location Manager's browser copied the manager's chats
 * into their account (QA, 30 Oct 2026; same flag in both apps). See
 * `chat/store.ts` `saveOwnConversation`. Off, as before.
 */
export function chatImportOwnOnlyEnabled(): boolean {
  return envFlag("CHAT_IMPORT_OWN_ONLY_ENABLED");
}

/**
 * The history-state read counts turns in batches of conversation ids, so an
 * account with thousands of chats no longer gets a 503 from
 * GET /api/chat/conversations/import (QA, 31 Oct 2026; same flag in both
 * apps). See `chat/store.ts` `ownHistoryState`. Off, as before.
 */
/**
 * "fix her last name …" on a Corrective Action changes the Employee Name on
 * the card and the draft, and says so (Pau, 3 Nov 2026) — only to a name that
 * shares a first or last name with the form's and that exactly one person on
 * the roster has. See `forms/ca-name-from-chat.ts`. Off, as before.
 */
export function caNameFromChatEnabled(): boolean {
  return envFlag("CA_NAME_FROM_CHAT_ENABLED");
}

/**
 * A card that still needs something never repeats the last reply word for
 * word: it says first that it is still waiting on the same answer (the team
 * card's store question, asked twice; the replay pack, 3 Nov 2026). Same flag
 * in both apps. See `forms/reply-guards.ts` `withoutRepeatedAsk`. Off, as
 * before.
 */
export function sameAskNoRepeatEnabled(): boolean {
  return envFlag("SAME_ASK_NO_REPEAT_ENABLED");
}

export function chatHistoryStateChunkedEnabled(): boolean {
  return envFlag("CHAT_HISTORY_STATE_CHUNKED_ENABLED");
}

/**
 * A freshly signed-in browser shows the account's chats even when the
 * history-state read fails: the list the server returned is merged on its own
 * (QA, 31 Oct 2026; same flag in both apps). Read in the browser, so only a
 * statically written `process.env.NEXT_PUBLIC_…` is inlined, at build time.
 * See `store/app-store.tsx`. Off, as before.
 */
/**
 * The draft cites the policy the card cited (QA live check in the sibling
 * app, 3 Nov 2026: the card read "Late Opening p.15", the draft made from it
 * "Attendance p.14"). The browser sends the card's heading with the draft
 * request; the draft route uses it where the pinned manual has it. Read on
 * both sides, so a statically written `process.env.NEXT_PUBLIC_…`, inlined at
 * build time. See `forms/card-policy.ts`. Off, as before.
 */
export function cardPolicyToDraftEnabled(): boolean {
  const inlined = process.env.NEXT_PUBLIC_CARD_POLICY_TO_DRAFT_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

export function chatHistoryTolerantEnabled(): boolean {
  const inlined = process.env.NEXT_PUBLIC_CHAT_HISTORY_TOLERANT_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * An import of a chat this account does not hold yet must prove it is its
 * own: every answered turn recorded for this account; a chat with no turn on
 * record is declined (independent review, 31 Oct 2026; same flag in both
 * apps). The activity read is batched. See `chat/store.ts`. Off, as before.
 */
export function chatImportProvenOwnEnabled(): boolean {
  return envFlag("CHAT_IMPORT_PROVEN_OWN_ENABLED");
}

/**
 * With a Coaching Form draft open, details given in plain words, "make that
 * update", and "update the draft with these details" (the previous answer's)
 * are written into the draft by the open-form revision (QA, 30 Oct 2026; same
 * flag in both apps). See `forms/form-content-turn.ts`. Off, as before.
 */
export function formEditPlainWordsEnabled(): boolean {
  return envFlag("FORM_EDIT_PLAIN_WORDS_ENABLED");
}

/**
 * With a form open, an answer that changed nothing never says it updated the
 * form (QA, 30 Oct 2026; same flag in both apps). See
 * `forms/form-content-turn.ts` `honestFormReply`. Off, as before.
 */
export function formEditHonestReplyEnabled(): boolean {
  return envFlag("FORM_EDIT_HONEST_REPLY_ENABLED");
}

/**
 * One answer to "is this a person?" for every reader of who a form is for:
 * somebody on the roster always is; a policy, a practice run ("Practice") or a
 * metric never is (QA, 3 Nov 2026; same flag in both apps). See
 * `forms/person-guard.ts`. Off, as before.
 */
export function personGuardEnabled(): boolean {
  return envFlag("PERSON_GUARD_ENABLED");
}

/**
 * A reply that would open with the same paragraph as the one before it, with
 * no card, is not said again — one line says what moves it on ("It also gave
 * the same refusal 3 times", the sibling app's 2 Nov 2026 scan; same flag in both apps). See
 * `forms/reply-guards.ts`. Off, as before.
 */
export function refusalNoRepeatEnabled(): boolean {
  return envFlag("REFUSAL_NO_REPEAT_ENABLED");
}

/**
 * "my DM told me …" is the manager's own District Manager, never the
 * employee's title on the card (the sibling app's 2 Nov 2026 scan; same flag in both apps).
 * See `forms/reply-guards.ts`. Off, as before.
 */
export function titleNotSpeakersManagerEnabled(): boolean {
  return envFlag("TITLE_NOT_SPEAKERS_MANAGER_ENABLED");
}

/**
 * A new form request for a person already in the chat draws its card from its
 * own turns, not an earlier request's (the sibling app's 2 Nov 2026 scan: "a
 * new late-opening request reused an older trash-and-rugs incident"; same flag
 * in both apps). See `forms/new-request-turns.ts`. Off, as before.
 */
export function newRequestOwnTurnsEnabled(): boolean {
  return envFlag("NEW_REQUEST_OWN_TURNS_ENABLED");
}

/**
 * With a draft open, a turn that names no form, no other person and is not a
 * question is content for that draft — never a new card (the sibling app's
 * 2 Nov 2026 scan: a Corrective Action's next message started a new draft
 * without what the manager had typed, and that one was finalized; same flag in
 * both apps). See `forms/open-draft-turn.ts`. Off, as before.
 */
export function openDraftKeepsTurnsEnabled(): boolean {
  return envFlag("OPEN_DRAFT_KEEPS_TURNS_ENABLED");
}

/**
 * With a Coaching draft open, "yes, do that", "the details we just
 * discussed!!!" and "include the details of rolling rack" are written into the
 * draft's Details, and the answer's "Updating the draft now" / "That's on the
 * card" claims are caught too (a Location Manager, 30 Oct 2026, 2 stars;
 * replayed 3 Nov; same flag in both apps). See `forms/form-content-turn.ts`.
 * Off, as before.
 */
export function formEditRefersBackEnabled(): boolean {
  return envFlag("FORM_EDIT_REFERS_BACK_ENABLED");
}

/**
 * A policy named with more in the same message: the rest goes to the revision
 * of the same draft, and the reply never says "everything else is as it was"
 * over a sentence it dropped (the 2 Nov 2026 scan: "Previous Coaching is when
 * she signed the Policy manual May 2025" left Prior Actions empty; same flag
 * in both apps). See `forms/policy-rest-of-turn.ts`. Off, as before.
 */
export function policyChangeRestOfTurnEnabled(): boolean {
  return envFlag("POLICY_CHANGE_REST_OF_TURN_ENABLED");
}

/**
 * No reply says the form changed, or that something was checked against the
 * records, unless this turn changed the form: "now reads …", "Confirmed
 * against records … matching Woven" are caught on every line about the form,
 * the name or the record (the 2 Nov 2026 scan; same flag in both apps). See
 * `forms/form-content-turn.ts`. Off, as before.
 */
export function claimGuardEnabled(): boolean {
  return envFlag("CLAIM_GUARD_ENABLED");
}

/**
 * "fix her last name …", "the name is supposed to be …", "the correct way is
 * …" correct the name on the open draft, as "change her name to …" does (the
 * 2 Nov 2026 scan; same flag in both apps). See `forms/name-correction-words.ts`.
 * Off, as before.
 */
export function nameCorrectionWordsEnabled(): boolean {
  return envFlag("NAME_CORRECTION_WORDS_ENABLED");
}

/**
 * With a draft open, a reply never offers a form selection ("Based on what
 * you've described, I can prepare:") — that heading was all the manager saw
 * (the 2 Nov 2026 scan; same flag in both apps). Off, as before.
 */
export function openFormNoSelectionEnabled(): boolean {
  return envFlag("OPEN_FORM_NO_SELECTION_ENABLED");
}

/**
 * A revised or drafted field never keeps an all-caps angle-bracket token such
 * as "<UNKNOWN>" (the sibling app's live check, 31 Oct 2026; same flag in both apps). See
 * `forms/drafted-text.ts`. Off, as before.
 */
export function anglePlaceholderGuardEnabled(): boolean {
  return envFlag("ANGLE_PLACEHOLDER_GUARD_ENABLED");
}

/**
 * A chat revision whose value for a field is the text already there is not a
 * change, so the reply never says "Updated" for it (the sibling app's live
 * check A3, 31 Oct 2026; same flag in both apps; protected-file edit approved
 * by Pau in writing). See `forms/chat-revision.ts`. Off, as before.
 */
export function revisionSameValueEnabled(): boolean {
  return envFlag("REVISION_SAME_VALUE_ENABLED");
}

/**
 * "Do the same coaching form for <another>": the new person's draft gets the
 * content of the manager's own earlier form of that template, name swapped
 * (QA, 30 Oct 2026; same flag in both apps). See `forms/same-form-copy.ts`.
 * Off, as before.
 */
export function sameFormCopyEnabled(): boolean {
  return envFlag("SAME_FORM_COPY_ENABLED");
}

/**
 * "A coaching form for my whole staff": no card for everyone. Several
 * locations in scope and none named → asks which; one → lists its staff from
 * the scoped Woven directory (name and position) and asks who the form is for
 * (Pau, 30 Oct 2026; same flag in both apps). See `forms/staff-picker.ts`.
 * Off, as before.
 */
export function staffPickerEnabled(): boolean {
  return envFlag("STAFF_PICKER_ENABLED");
}

/**
 * The whole-staff list shows the store's staff only — store titles, not the
 * office accounts the directory also affiliates with a store (QA, 31 Oct 2026;
 * same flag in both apps). See `forms/staff-picker.ts`. Off, as before.
 */
export function staffPickerStoreTitlesEnabled(): boolean {
  return envFlag("STAFF_PICKER_STORE_TITLES_ENABLED");
}

/**
 * An Assistant Manager's Corrective Action counts the employee's earlier
 * warnings filed by anyone at their locations, shown by level and date only
 * (Pau, 31 Oct 2026, "Yes option A"; same flag in both apps). See
 * `forms/prior-forms.ts`. Off, only their own forms, as before.
 */
export function amPriorWarningsEnabled(): boolean {
  return envFlag("AM_PRIOR_WARNINGS_ENABLED");
}

/**
 * The app's own report names are never read as an employee (the sibling app's
 * live QA, 1 Nov 2026; same flag in both apps). See `ai/report-name.ts`. Off,
 * as before.
 */
export function reportNameNotAPersonEnabled(): boolean {
  return envFlag("REPORT_NAME_NOT_A_PERSON_ENABLED");
}

/**
 * The manager's own name is only for addressing them, never an employee's in an
 * answer (QA, the sibling app's live chat, 1 Nov 2026; same flag in both apps).
 * See `ai/manager-name-guard.ts`. Off, as before.
 */
export function managerNameNotEmployeeEnabled(): boolean {
  return envFlag("MANAGER_NAME_NOT_EMPLOYEE_ENABLED");
}

/**
 * /api/chat streams a slow answer (a 200 with keep-alive bytes, then the
 * answer), so nothing between the browser and the function cuts it off at 30 s
 * (the sibling app's live QA, 1 Nov 2026; same flag in both apps). See
 * `api/streamed-response.ts`. Off, as before.
 */
export function chatResponseStreamEnabled(): boolean {
  return envFlag("CHAT_RESPONSE_STREAM_ENABLED");
}

/**
 * A cut-off answer whose first attempt took over 50 s starts no retry, so a
 * call never stacks past its route's 120 s ceiling (the sibling app's live QA,
 * 1 Nov 2026; same flag in both apps). See `ai/truncation.ts`. Off, as before.
 */
export function truncationRetryBudgetEnabled(): boolean {
  return envFlag("TRUNCATION_RETRY_BUDGET_ENABLED");
}

/**
 * With a draft open, a turn that is only "for whole staff" is the staff list,
 * not another answer about the open draft (QA, the sibling app's live retest,
 * 31 Oct 2026; same flag in both apps). See `forms/staff-picker.ts`. Off, as before.
 */
export function staffPickerBareAnswerEnabled(): boolean {
  return envFlag("STAFF_PICKER_BARE_ANSWER_ENABLED");
}

/**
 * "coaching form for all team members" makes the team Coaching card ("All
 * team members", one store) for every role that may create a coaching form,
 * in every chat — the staff picker no longer refuses it (a Location Manager,
 * 2 Nov 2026, rated 1 star; Pau, 3 Nov: "I need all managers to have it").
 * Same flag in both apps. See `forms/whole-team-coaching.ts`. Off, as before.
 */
export function wholeTeamCoachingEnabled(): boolean {
  return envFlag("WHOLE_TEAM_COACHING_ENABLED");
}

/**
 * With a draft open, "make me a CA for <the same person> for being late to
 * opening this morning" — a request for a form, for that person, mostly about
 * something not said before — is a new card, and the open draft is not
 * touched (QA live check in the sibling app, 3 Nov 2026: the open draft was
 * redrafted from both incidents; the same race reproduces here). See
 * `forms/new-request-open-draft.ts`. Off, as before.
 */
export function newRequestOpenDraftEnabled(): boolean {
  return envFlag("NEW_REQUEST_OPEN_DRAFT_ENABLED");
}

/**
 * The team Coaching card ("All team members") shows no Position row: the team
 * has no one position, and the row read "Not set — tell Bubbles their
 * position" (QA live check, 3 Nov 2026). Read in the browser, so only a
 * statically written `process.env.NEXT_PUBLIC_…` is inlined, at build time.
 * See `features/chat/message-bubble.tsx`. Off, as before.
 */
export function teamCardNoPositionEnabled(): boolean {
  const inlined = process.env.NEXT_PUBLIC_TEAM_CARD_NO_POSITION_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * Two more team-card wordings (QA live check, 3 Nov 2026), read only with
 * WHOLE_TEAM_COACHING on: "store wide everyone needs the reminder to call a
 * manager for cash drawer shortages, overages, and returns" — the team, then
 * what it needs, with no "coaching" in it — is the team Coaching card when no
 * draft is open; and words that only name the audience ("for the whole
 * store") are not handed on as the card's content, so Details does not echo
 * them. Same flag in both apps. See `forms/whole-team-coaching.ts`. Off, as
 * before.
 */
export function teamCardWordingEnabled(): boolean {
  return envFlag("TEAM_CARD_WORDING_ENABLED");
}

/**
 * With CONVERSATION_DRAFT_REUSE on, Create reuses this chat's earlier draft of
 * the same form for the same person. A manager turn since that draft that asks
 * for the form for that person and says what it is about ("make me a CA for
 * <name> for being late to opening this morning") is a new incident: it gets
 * its own draft (the 2 Nov scan, replay case nov2-p2; QA, 3 Nov 2026). See
 * `forms/new-request-turns.ts`. Off, as before.
 */
export function draftReuseNewRequestEnabled(): boolean {
  return envFlag("DRAFT_REUSE_NEW_REQUEST_ENABLED");
}

/**
 * Each line of a Corrective Action's "List previously received coaching
 * and/or corrective action with date signed" read from the Forms Register
 * names the earlier form's policy: "Verbal corrective action (Attendance) —
 * signed 11/02/2026" (Pau, 3 Nov 2026). Coaching lines are unchanged: a
 * Coaching Form has no policy violated. Same flag in both apps. See
 * `forms/prior-forms.ts`. Off, as before.
 */
export function priorActionsPolicyEnabled(): boolean {
  return envFlag("PRIOR_ACTIONS_POLICY_ENABLED");
}

/**
 * The staff picker reuses the store this conversation already settled
 * ("dodge"), instead of asking "Which location's staff…" again (same report;
 * same flag in both apps). See `forms/staff-picker.ts`. Off, as before.
 */
export function staffPickerRememberLocationEnabled(): boolean {
  return envFlag("STAFF_PICKER_REMEMBER_LOCATION_ENABLED");
}

/**
 * A directory row that is a shared or store login ("<Store> Account") is
 * never a team member: not listed, suggested or matched (same report; same
 * flag in both apps). See `forms/employee-match.ts`. Off, as before.
 */
export function sharedLoginNotStaffEnabled(): boolean {
  return envFlag("SHARED_LOGIN_NOT_STAFF_ENABLED");
}

/**
 * Once the staff picker has listed a store's staff in this conversation,
 * another whole-staff turn is told what to do next in one line, never the
 * same refusal and list again (same report; same flag in both apps). See
 * `forms/staff-picker.ts`. Off, as before.
 */
export function staffPickerNoRepeatEnabled(): boolean {
  return envFlag("STAFF_PICKER_NO_REPEAT_ENABLED");
}

/**
 * "Create this coaching form for everyone on my team": one DRAFT Coaching Form
 * per person at the open draft's store, each with the open draft's Details,
 * after one confirmation listing who (Pau, 3 Nov 2026: "also having to
 * replicate that coaching verbiage to all coaching forms so she doesn't have
 * to copy paste"; same flag in both apps). See
 * `forms/coaching-for-everyone.ts`. Off, as before.
 */
export function coachingForEveryoneEnabled(): boolean {
  return envFlag("COACHING_FOR_EVERYONE_ENABLED");
}

/**
 * "She was late last week" with no date read and the form left at today: the
 * Corrective Action draft is told today is not the incident's date, today is
 * not treated as a date the manager gave, and the manager is told to set the
 * date (QA, 29 Oct 2026; same flag in both apps). See
 * `forms/unread-day-date.ts`. Off, as before.
 */
export function unreadDayNotIncidentDateEnabled(): boolean {
  return envFlag("UNREAD_DAY_NOT_INCIDENT_DATE_ENABLED");
}

/**
 * The card's question about a day it cannot read says plainly that it can't
 * guess, and shows the format to type: I can't guess "last week" - what date
 * was it? Type it like 9/11/26. (Pau, 29 Oct 2026; same flag in both apps.)
 * Only with UNREAD_DATE_ASK_ENABLED, which asks the question. Off, the
 * question reads as before.
 */
export function unreadDatePlainAskEnabled(): boolean {
  return envFlag("UNREAD_DATE_PLAIN_ASK_ENABLED");
}

/**
 * Create accepts a card whose roster name the manager typed in part ("katrin
 * dov" for Katrin Dovetail, filled by the AI reader): every word they typed
 * begins a word of the card's name. A later turn naming somebody else still
 * makes the card stale (QA and Pau, 29 Oct 2026; same flag in both apps). See
 * `forms/proposal-currency.ts`. Off, as before.
 */
export function partialNameCardCurrentEnabled(): boolean {
  return envFlag("PARTIAL_NAME_CARD_CURRENT_ENABLED");
}

/**
 * Create accepts a card whose roster person was typed by preferred name and
 * last name ("kit dovetail" for Katrin Dovetail, preferred name Kit) — the
 * creation check otherwise reads the typed name as somebody else (audit, 29
 * Oct 2026; same flag in both apps). See `forms/preferred-name-current.ts`.
 * Off, as before.
 */
export function preferredNameCardCurrentEnabled(): boolean {
  return envFlag("PREFERRED_NAME_CARD_CURRENT_ENABLED");
}

/**
 * A switch turn that names a form of its own ("make it a follow up coaching")
 * is read as typed, not as "change this to a coaching form" (audit, 29 Oct
 * 2026; same flag in both apps). See `ai/form-type-switch.ts`. Off, as
 * before.
 */
export function switchKeepsNamedFormEnabled(): boolean {
  return envFlag("SWITCH_KEEPS_NAMED_FORM_ENABLED");
}

/**
 * Each card from a message that asked for several forms ("a coaching form for
 * A and a CA for B") stays current at Create after later turns that name
 * nobody else and ask for no form (audit, 29 Oct 2026; same flag in both
 * apps). See `forms/proposal-currency.ts`. Off, as before.
 */
export function severalFormsStayCurrentEnabled(): boolean {
  return envFlag("SEVERAL_FORMS_STAY_CURRENT_ENABLED");
}

/**
 * A card whose name, as typed, is a first or preferred name and the start of
 * a surname ("marisol co") is asked about from the manager's roster — "Is
 * this for **Marisol Corvane**?" or "Did you mean …" — in code, whatever the
 * AI reader read (QA and Pau, 29 Oct 2026; same flag in both apps). See
 * `ai/first-name-suggest.ts`. Needs FIRST_NAME_SUGGEST_ENABLED. Off, as before.
 */
export function partialSurnameAskEnabled(): boolean {
  return envFlag("PARTIAL_SURNAME_ASK_ENABLED");
}

/**
 * An answer to the first-name question ("no, jordan testperson") replaces
 * the whole name the manager typed ("marisol co"), not the first name alone
 * (QA live, 29 Oct 2026; same flag in both apps). See
 * `ai/first-name-suggest.ts`. Off, as before.
 */
export function suggestAnswerReplacesTypedEnabled(): boolean {
  return envFlag("SUGGEST_ANSWER_REPLACES_TYPED_ENABLED");
}

/**
 * At Create, a typed surname piece that does not begin the card's surname
 * but has its letters in order ("marisol co" for Marisol Camarillo,
 * "dovtail" for Dovetail) is the card's person when nobody else on the
 * manager's roster fits (QA and Pau, 29 Oct 2026; same flag in both apps).
 * See `forms/loose-name.ts`. Off, as before.
 */
export function partialNameLooseMatchEnabled(): boolean {
  return envFlag("PARTIAL_NAME_LOOSE_MATCH_ENABLED");
}

/**
 * At Create, a name in the conversation that is neither the card's person nor
 * anybody on the manager's roster ("drop wage", "forfeit bonus" in an exit
 * request) does not make the card name "more than one person" (a Buff City
 * manager, 29 Oct 2026; same flag in both apps). See
 * `forms/proposal-currency.ts`. Off, as before.
 */
export function staleNeedsRosterPersonEnabled(): boolean {
  return envFlag("STALE_NEEDS_ROSTER_PERSON_ENABLED");
}

/**
 * The exit form's own shortcut words ("drop wage", "forfeit bonus", "store
 * key", "not eligible for rehire") are never read as a person: not by the
 * chat's "Which of them is this … for" question, not by Create (a Buff City
 * manager, 29 Oct 2026; same flag in both apps). See
 * `forms/answer-not-a-name.ts`. Off, as before.
 */
export function exitTermsNotNamesEnabled(): boolean {
  return envFlag("EXIT_TERMS_NOT_NAMES_ENABLED");
}

/**
 * The Corrective Action form's shortcuts fill their fields: "no PD", "PD
 * applies", "deduct 25" the payroll deduction (Pau, 29 Oct 2026: "recognize
 * all form wording … so when manager type shortcuts, it can understand it";
 * same flag in both apps). Read inline by `forms/payroll-deduct-answer.ts`,
 * which imports nothing. Off, as before.
 */
export function caShortcutWordsEnabled(): boolean {
  return envFlag("CA_SHORTCUT_WORDS_ENABLED");
}

/**
 * REQUEST_LEVEL_NOT_HISTORY_ENABLED (QA, coding-3 item 6, 6 Nov 2026; same flag in both apps; default off).
 * "I need to write up <name> with a written warning for leaving the front desk unattended for 30 minutes on
 * 10/22" was answered "I've treated the earlier warning you mentioned as previous corrective action history"
 * and asked Verbal or Written: the incident's date (before today) made the level asked for history. On: a
 * level in the same clause as the request for this form is this form's level, whatever date the clause
 * carries (`forms/warning-level.ts` levelInRequestClause). A dated warning in a clause of its own ("she got
 * a written warning on 9/1") stays history. Off, as before.
 */
export function requestLevelNotHistoryEnabled(): boolean {
  return envFlag("REQUEST_LEVEL_NOT_HISTORY_ENABLED");
}

/**
 * The exit form's shortcuts fill their fields: "drop wage" the minimum-wage
 * line, "deducted for store key" the key line, "called to quit" How Employee
 * Resigned, "immediate voluntary term" / "quit, no notice given" the
 * Immediate Voluntary box, "abandoned job" / "job abandonment" No Call No
 * Show (Pau, 29 Oct 2026: "recognize all form wording … prioritize the exit form";
 * same flag in both apps). See `forms/exit-details.ts`, `forms/exit-facts.ts`.
 * Off, as before.
 */
export function exitShortcutWordsEnabled(): boolean {
  return envFlag("EXIT_SHORTCUT_WORDS_ENABLED");
}

/**
 * A name candidate inside a street address ("Ne Oakfield Lane", "lees
 * summit", "mo" in "125 Ne Oakfield Lane, lees summit, MO. 64064") is not a
 * person (QA, 29 Oct 2026; same flag in both apps). See
 * `forms/answer-not-a-name.ts`. Off, as before.
 */
export function streetAddressNotANameEnabled(): boolean {
  return envFlag("STREET_ADDRESS_NOT_A_NAME_ENABLED");
}

/**
 * A level request with a date before "for" ("create a written on 10/20 for
 * <name>, she was late again") is the request, not the account: the card's
 * Observation and a draft written from the manager's words start with what
 * happened (QA, the sibling app's live chat, 30 Oct 2026; same flag in both
 * apps). See `ai/remap-incident.ts` and `forms/draft-never-blank.ts`. Off, as
 * before.
 */
export function levelRequestDateEnabled(): boolean {
  return envFlag("LEVEL_REQUEST_DATE_ENABLED");
}

/**
 * Name checks and the staff list read only the manager's own stores' active
 * people from the Woven-synced directory, paged under the database's 1,000-row
 * cap, minus the reviewed store logins ("Dodge Account") in
 * `forms/roster-non-person.ts` (master plan step 1, 3 Nov 2026; same flag in
 * both apps). See `readStoreRoster` in `forms/employee-roster.ts`. Off, as
 * before: the whole directory is read and scoped in memory.
 */
export function rosterStoreScopedEnabled(): boolean {
  return envFlag("ROSTER_STORE_SCOPED_ENABLED");
}

/**
 * With a form open, a capitalised word in the manager's edit is "another
 * person" only when it matches somebody active at the manager's own stores
 * (master plan step 2, 3 Nov 2026; same flag in both apps). See
 * `forms/roster-name-gate.ts`. Off, as before.
 */
export function formEditNameGateRosterEnabled(): boolean {
  return envFlag("FORM_EDIT_NAME_GATE_ROSTER_ENABLED");
}

/**
 * "TBD", "TBA", "TBC", "to be determined", "to be confirmed" in a drafted field
 * are placeholders like `[Follow-Up Date]`: the sentence carrying one is left
 * out, and a field that was only that is left empty for the manager (master
 * plan step 5, 3 Nov 2026; same flag in both apps). "N/A" is one only as the
 * whole value of a field the model wrote, never on a payroll or prior-actions
 * field. See `forms/drafted-text.ts`. Off, as before.
 */
export function formPlaceholderWordsEnabled(): boolean {
  return envFlag("FORM_PLACEHOLDER_WORDS_ENABLED");
}

/**
 * "Yes" to "Is this for <name>?" keeps the form request the manager made in a
 * later turn than the one that gave the first name (replay set b2, 3 Nov 2026;
 * same flag in both apps). See `ai/first-name-suggest.ts`. Off, as before.
 */
export function firstNameYesKeepsRequestEnabled(): boolean {
  return envFlag("FIRST_NAME_YES_KEEPS_REQUEST_ENABLED");
}

/**
 * A chat edit or a redraft of an open form is read as a patch (field, value,
 * how, the manager's words it came from) and merged by code: typed fields are
 * never blanked, a "replace" on one needs the manager's own words, dates and
 * amounts must be ones the manager stated, prior actions are de-duplicated
 * (Step B, 3 Nov 2026). See `forms/form-reducer.ts` and
 * `forms/form-patch-model.ts`. Nothing reads it yet. Off, as before.
 */
export function formPatchReducerEnabled(): boolean {
  return envFlag("FORM_PATCH_REDUCER_ENABLED");
}

/**
 * The reply to a form edit says what the saved form now holds: "Changed
 * <Label> to <value>" per changed field, or that nothing changed — never
 * "Updated" without a change (Step B, 3 Nov 2026). See
 * `forms/form-diff-reply.ts`. Nothing reads it yet. Off, as before.
 */
export function formReplyFromDiffEnabled(): boolean {
  return envFlag("FORM_REPLY_FROM_DIFF_ENABLED");
}

/**
 * Every manual quote and "<Heading>, JBA Policy Manual p.N" label is checked
 * by code against the retrieved manual chunks: a quote must be a verbatim
 * part of one, the heading one of theirs, the page the manual's (Step A,
 * 3 Nov 2026). See `ai/policy-from-manual/`. Nothing reads it yet. Off, as
 * before.
 */
export function policyCitationCheckEnabled(): boolean {
  return envFlag("POLICY_CITATION_CHECK_ENABLED");
}

/**
 * One writer for every form edit (Step 2a, 4 Nov 2026): a chat correction, a
 * redraft, a same-form copy, a policy change, a reopen, the stated facts and
 * the Action Plan's sync hand their values to `writeFormEdits`
 * (`forms/form-write.ts`), which runs them through the form reducer — all or
 * nothing, protected values and dropped words refused — and saves through the
 * existing writers. Independent of the Step B flags. Off, every path calls its
 * old writer and `form-write` is never loaded.
 */
export function formEditSingleWriterEnabled(): boolean {
  return envFlag("FORM_EDIT_SINGLE_WRITER_ENABLED");
}

/**
 * FORM_EDIT_SAID_REPLACEMENT_ENABLED (QA's Step B gate, 6 Nov 2026; default
 * off; only with FORM_EDIT_SINGLE_WRITER_ENABLED). The single writer refused
 * "fix her last name, it is Laine" (drops_words) and an offense changed to
 * "absenteeism" (unknown_option). With this flag on, an old word the new text
 * replaces in place with a word the manager's latest message says may go, and
 * an old offense box is written as the box that replaced it; a word dropped
 * with nothing in its place is still refused (`forms/form-reducer.ts`). Off,
 * as before.
 */
export function formEditSaidReplacementEnabled(): boolean {
  return envFlag("FORM_EDIT_SAID_REPLACEMENT_ENABLED") && formEditSingleWriterEnabled();
}

// --- coding 5 flags (Step B edit reader; placed after FORM_EDIT_SAID_REPLACEMENT, not at a block end, so merges do not collide) ---

/**
 * FORM_PATCH_READER_FIXES_ENABLED (coding 5, 7 Nov 2026; QA's Step B target, the real "I haven't changed the
 * <form>" refusals; same flag in both apps; default off). Step B's reader, fixed where the real-AI trace (6 Nov)
 * refused faithful edits. Active only with FORM_PATCH_REDUCER_ENABLED. On:
 *   (1) a patch whose values are already on the form answers "<Field> already says that" (never "Updated"); an
 *       empty or "other" reading goes to the old path, whose writes may not repeat the field, echo the instruction
 *       or (after an empty reading) add nothing new;
 *   (2) the evidence and word checks read the form's own employee name as said (a "<Name> must practice …"
 *       for "Add that she Must Practice …"), match a word by its stem ("missed" for "missing"), and hold every
 *       FACT word — a number, a date, a capitalised word inside a sentence — to the manager's words or the
 *       form; only a few other added words (at most 2, or 15% of them) may be unsaid;
 *   (3) Pau's "yes rewrite" (7 Nov 2026): the reader may answer how "reword" when the latest message asks for
 *       the wording to change; the field's text is rewritten in new words, every fact still the manager's or
 *       the form's, every protected value (name, date, amount) kept (one prompt line added, never edited);
 *   (4) the form's Job Title is a field the reader may set, only to words of the latest message ("change her
 *       position to Team Member"), written as the manager's own edit.
 * Off, the reader, the schema, the prompt and the reducer are byte for byte as before.
 */
export function formPatchReaderFixesEnabled(): boolean {
  return envFlag("FORM_PATCH_READER_FIXES_ENABLED") && formPatchReducerEnabled();
}

/**
 * EDIT_POLICY_ASK_ENABLED (QA's live run, 7 Nov 2026; coding 5; same flag in both apps; default off; only with
 * FORM_PATCH_REDUCER_ENABLED). "I need you to make it about showing up late and please list the policy make the
 * date for 10/14/26." on an open Coaching Form changed Details and said nothing about the policy. On: the patch
 * reader says whether the latest message asks for the policy (`policy_asked`, a prompt line added after the
 * approved text), and the app lists it the way a first draft does — the manual sections the account reads as, as
 * its own "Policy reference" line on the account field — or the reply says it found none and asks which applies
 * (`forms/edit-policy-ask.ts`). Off, as before.
 */
export function editPolicyAskEnabled(): boolean {
  return envFlag("EDIT_POLICY_ASK_ENABLED") && formPatchReducerEnabled();
}
/**
 * STEP_B_DATE_WITH_ABOUT_ENABLED (the Bubbles round-5 gate, 8 Nov 2026; QA's ruling; coding 5; default off; only with
 * STEP_B_DATE_SAID_ENABLED and STEP_B_MAKE_IT_ABOUT_ACCOUNT_ENABLED). With both on, a turn that says what the form is
 * about AND its date ("… make it about showing up late … make the date for 10/14/26") was handed to the old path and
 * the Date was never written. On: that turn stays on Step B (the reader's edits and the date are written), and the
 * reply says plainly that the account field was kept (`forms/form-patch-turn.ts`). Off, as before.
 */
export function stepBDateWithAboutEnabled(): boolean {
  return envFlag("STEP_B_DATE_WITH_ABOUT_ENABLED");

}

/**
 * COMPLAINT_ACCOUNT_ENABLED (port of the sibling app's flag; QA's audit, 7 Nov 2026, a real manager's chat here on
 * 3 Nov 2026; default off). "create a ca form for <name>", then "verbal warning The date she complained was Oct 31st .
 * The customer said she was giving her an attitude …" made the card's Issue "verbal warning The date she complained
 * was Oct 31st" and read the level as an earlier warning ("I've treated the earlier warning you mentioned as previous
 * corrective action history"). On: a level that opens the turn and runs straight on into a new sentence is this
 * form's Type of Warning, the date after it belongs to that sentence (`forms/warning-level.ts`); the Issue never opens
 * with the level, and a sentence that only dates the account is not the account (`forms/incident-issue.ts`). Off, as
 * before.
 */
export function complaintAccountEnabled(): boolean {
  return envFlag("COMPLAINT_ACCOUNT_ENABLED");
}

/**
 * UNKNOWN_NAME_ASK_WHO_FOR_ENABLED (QA's round-6 audit, 8 Nov 2026; coding 5; default off; only with
 * UNKNOWN_NAME_ASK_ENABLED). The live repeat "I still need a name that is on the directory — **<name>** isn't. What is
 * the employee's full name as the directory has it?" says "I still need" beside no "Who is this … for?" (the replay
 * pack's `stillAsks` check refuses it). On: every ask is worded around "Who is this **<form>** for?", the wording of
 * the sibling app's port (`ai/unknown-name-ask.ts`). Off, as before.
 */
export function unknownNameAskWhoForEnabled(): boolean {
  return envFlag("UNKNOWN_NAME_ASK_WHO_FOR_ENABLED");
}

/**
 * CORRECTED_DATE_KEPT_ENABLED (the sibling app's round-5 trace of corrective-action-conversation-qa Q6, 8 Nov 2026;
 * coding 5; same flag in both apps; default off). "the meeting was actually on 10-19-26", then "sorry, the verbal ca
 * was on 9-2-26 not 9-1-26": the card's date became 09-02, the prior step's corrected date, and Create saved it. On: a
 * correction of a prior step's date is never the form's date (`forms/incident-dates.ts` correctedIncidentDate). Off,
 * as before.
 */
export function correctedDateKeptEnabled(): boolean {
  return envFlag("CORRECTED_DATE_KEPT_ENABLED");
}

/**
 * MISSED_SHIFT_NOT_LATENESS_ENABLED (the sibling app's live Create test, QA round 5, 8 Nov 2026; sf-s38; coding 5; same
 * flag in both apps; default off). A Corrective Action for missed weekend shifts was saved with the Attendance
 * lateness plan ("expected to arrive on time … Continued lateness …"), not the plan the card showed. On: an account of
 * a missed or no-show shift, a call-out or an absence that says nothing about lateness keeps the general plan, as a
 * missed meeting does under MEETING_NOT_LATENESS_PLAN (`forms/attendance-action-plan.ts`). Off, as before.
 */
export function missedShiftNotLatenessEnabled(): boolean {
  return envFlag("MISSED_SHIFT_NOT_LATENESS_ENABLED");
}

/**
 * POLICY_SET_ASIDE_PLAN_ENABLED (the Bubbles live tester, QA, 8 Nov 2026, round 5 on; coding 5; default off; with
 * PROPOSAL_POLICY_SET_ASIDE). "take the attendance policy off the form" made the card say "**Policy:** none", while
 * its Action plan still reviewed the Attendance policy. On: the plan names no policy that was taken off, the ones
 * left or "the applicable company policy" (`forms/policy-set-aside.ts`). Off, as before.
 */
export function policySetAsidePlanEnabled(): boolean {
  return envFlag("POLICY_SET_ASIDE_PLAN_ENABLED");
}

/**
 * POLITE_ABOUT_STAYS_CARD_ENABLED (the Bubbles live tester, QA, 8 Nov 2026; coding 5; default off). With a card open,
 * "can you make it for missing out monthly meeting" lost the card (a policy answer); without "can you" it kept it. On:
 * that polite request reaches the proposal without its polite lead (`ai/polite-about-request.ts`; the call is one
 * line in `ai/server-ask.ts`). Off, as before.
 */
export function politeAboutStaysCardEnabled(): boolean {
  return envFlag("POLITE_ABOUT_STAYS_CARD_ENABLED");
}

/**
 * REQUEST_PARTICIPLE_LEAD_ENABLED (port of the sibling app's flag; its round-5 live check, 8 Nov 2026; coding 5; same
 * flag in both apps; default off). "I need a corrective action made for under performance. <A> was below on PPTA, …"
 * made the card's Issue the whole request. On: "<form> made / done / written up for …" is read as the request, and a
 * request whose for-clause is only a sales reason leaves the Issue to the account (`forms/incident-issue.ts`). Off, as
 * before.
 */
export function requestParticipleLeadEnabled(): boolean {
  return envFlag("REQUEST_PARTICIPLE_LEAD_ENABLED");
}

/**
 * UNDATED_ACCOUNT_BRIEF_ENABLED (QA's live Create test, 8 Nov 2026; coding 5; same flag in both apps; default off). An
 * account with no date ("missing her saturday and sunday shifts …") was saved as "… scheduled shifts on November 8,
 * 2026", the day the form was created: the draft brief told the model the form's date was the incident's. On: with no
 * date stated (a stated "today" is one), the brief says the form is dated the day it is created and no date goes into
 * the account (`forms/form-date-grounding.ts` formDateBrief). Off, as before.
 */
export function undatedAccountBriefEnabled(): boolean {
  return envFlag("UNDATED_ACCOUNT_BRIEF_ENABLED");
}
/**
 * EXIT_LETTER_SIGNER_NOT_SUBJECT_ENABLED (QA, the Bubbles round-6 live test, 9 Nov 2026; coding 5; same flag in both
 * apps; default off). "create an exit form for <B>, team member … Here is the termination letter: '… <C>, District
 * Manager'" offered <B>, <C> and "District Manager'" as the exit form's person, and took "District Manager" as the
 * Position. On: when the turn names the form's person, the proposal reads it without a letter's closing "<Name>,
 * <Title>" sign-off of another person (`ai/letter-signer.ts`). Off, as before.
 */
export function exitLetterSignerNotSubjectEnabled(): boolean {
  return envFlag("EXIT_LETTER_SIGNER_NOT_SUBJECT_ENABLED");
}

/**
 * POSSESSIVE_PLACE_NOT_PERSON_ENABLED (QA, the Bubbles round-6 live test, 9 Nov 2026; coding 5; same flag in both apps;
 * default off). "create a CA for Lee's Summit Plaza, she was late on 10-20-26" made a card for Employee "Lee". On: a
 * card whose person is only ever the possessive of a place ("<Name>'s <store name>", "<Name>'s … Plaza") loses that
 * name and asks who the form is for (`forms/possessive-place.ts`, after PERSON_GUARD in the chat route). Off, as before.
 */
export function possessivePlaceNotPersonEnabled(): boolean {
  return envFlag("POSSESSIVE_PLACE_NOT_PERSON_ENABLED");
}

/**
 * OFF_ROSTER_ASK_BEFORE_CARD_ENABLED (QA, the Bubbles round-6 live test, 9 Nov 2026; coding 5; same flag in both apps;
 * default off). "create a coaching form for <full name not on the roster>" gave a ready card with no question. On: for a
 * store-scoped manager, such a card is held back once and the reply asks "I can't find <name> on your roster — is that
 * the right name, or are they at another store?", with OFF_ROSTER_CONFIRM's "reply use <name>" offer
 * (`forms/off-roster-ask.ts`). District, region and global managers are never held up. Off, as before.
 */
export function offRosterAskBeforeCardEnabled(): boolean {
  return envFlag("OFF_ROSTER_ASK_BEFORE_CARD_ENABLED");
}

/**
 * OFF_ROSTER_STORE_ANSWER_ONLY_ENABLED (Coding-2, 12 Nov 2026; default off; QA's ruling on the #735 gate, both apps).
 * Under the off-roster ask ("I can't find **<A>** … reply **use <A>**"), a reply that is only a store set the store and
 * made the card for <A> at once, skipping the "use <A>" confirmation. On: a store-only answer sets the store and the
 * name still needs "use <A>": the card is held, with its store, and the ask is made again (`forms/off-roster-ask.ts`).
 * Off, as before.
 */
export function offRosterStoreAnswerOnlyEnabled(): boolean {
  return envFlag("OFF_ROSTER_STORE_ANSWER_ONLY_ENABLED");
}

/**
 * OFFERED_NAME_ACCEPTED_ENABLED (Coding-2, 12 Nov 2026; default off; port from the sibling app, QA's top priority: "an
 * offer the bot makes must be acceptable"). "CA for <C>, do not terminate yet, she was late" → "reply use <C>" → "use
 * <C>" was refused here too ("\"<C>\" isn't a person on your team"), for an all-location admin and a store manager
 * alike: the request's slot reader takes "<C>," before the account as a capitalised list item, so the person guard
 * ruled the name out on the turn that takes the offer. On: the name the manager took with "use <C>" this turn is a
 * person (`forms/person-guard.ts`). Off, as before.
 */
export function offeredNameAcceptedEnabled(): boolean {
  return envFlag("OFFERED_NAME_ACCEPTED_ENABLED");
}

/**
 * OFF_ROSTER_PLACE_ANSWER_ENABLED (Coding-2, 12 Nov 2026; default off; port from the sibling app's 37b live bug, a gap
 * in OFF_ROSTER_STORE_ANSWER_ONLY). An all-store admin, "CA for <C>, do not terminate yet, she was late" → the "reply
 * use <C>" offer → a store alone: there, the store became the employee, the Observation and date were lost and "use
 * <C>" was not asked again. On, for any scope: while the offer is open, a reply that is only a place ("<City>, <ST>",
 * "<ST> <City>", or a roster store) is never a person. The card is drafted again from the turn that typed the name (its
 * account, date and policy kept), the store is set where the roster knows it and the scope allows, and the question
 * and offer are asked again (`forms/off-roster-place-answer.ts`). Off, as before.
 */
export function offRosterPlaceAnswerEnabled(): boolean {
  return envFlag("OFF_ROSTER_PLACE_ANSWER_ENABLED");
}

/**
 * EXIT_LETTER_ADDRESSEE_ENABLED (ported from the sibling app: QA's live test there, 9 Nov 2026; coding 5; same flag in
 * both apps; default off; with EXIT_LETTER_SIGNER_NOT_SUBJECT_ENABLED). "I need an exit form with this information." and
 * a termination letter to <A> signed "Sincerely,\n<C>\nDistrict Manager" gave the exit card the signer's title, and the
 * first no-show date as the Resignation Date; with <A> off the roster the signer was offered. On: the letter's
 * salutation names the form's person when no "form for <X>" does, a sign-off on lines of its own is not read
 * (`ai/letter-signer.ts`), another person's title on the exit read-back is the employee's own or goes
 * (`ai/title-of-the-employee.ts`), and a stated "terminated, effective <date>" is the Resignation Date. Off, as before.
 */
export function exitLetterAddresseeEnabled(): boolean {
  return envFlag("EXIT_LETTER_ADDRESSEE_ENABLED");
}

/**
 * POSSESSIVE_PLACE_ACCOUNT_ENABLED (QA, the Bubbles round-7 live test, 9 Nov 2026; coding 5; same flag in both apps;
 * default off; with POSSESSIVE_PLACE_NOT_PERSON_ENABLED). The ask-who card for "create a CA for Lee's Summit Plaza, she
 * was late on 10-20-26" read "What happened: Lee's Summit Plaza". On: that card's Issue is the words after the place
 * ("she was late on 10-20-26"), or blank (`forms/possessive-place.ts`). Off, as before.
 */
export function possessivePlaceAccountEnabled(): boolean {
  return envFlag("POSSESSIVE_PLACE_ACCOUNT_ENABLED");
}

/**
 * MISSED_SHIFT_CITES_ATTENDANCE_ENABLED (QA, the Bubbles round-7 live test, 9 Nov 2026; coding 5; same flag in both
 * apps; default off). "create a CA for <A>, not showing up to her shifts on 11/7 and 11/8" made a card with no Policy
 * line. On: an account that names no policy and says a shift was not shown up to, missed, skipped or not worked reads
 * as Attendance, said on the card as "Attendance — read from this request" (`forms/ca-policy.ts`). Off, as before.
 */
export function missedShiftCitesAttendanceEnabled(): boolean {
  return envFlag("MISSED_SHIFT_CITES_ATTENDANCE_ENABLED");
}

/**
 * EXIT_LINE_ANSWERS_ADD_UP_ENABLED (QA, the Bubbles round-7 live test, 9 Nov 2026; coding 5; same flag in both apps;
 * default off; with FIELD_LABEL_NOT_A_QUESTION_ENABLED). An exit form answered one field per turn lost How Employee
 * Resigned once a later turn filled another field: the earlier "how employee resigned - …" turn was read as a question
 * and left out of the form's turns. On: a turn that fills an exit field by its label is never a question
 * (`forms/employment-change.ts` isQuestion), so the line answers add up. Off, as before.
 */
export function exitLineAnswersAddUpEnabled(): boolean {
  return envFlag("EXIT_LINE_ANSWERS_ADD_UP_ENABLED");
}
/**
 * LETTER_GREETING_NOT_NAME_ENABLED (QA, 9 Nov 2026; coding 5; same flag in both apps; default off). A letter opening
 * "Dear <A>," gave the exit card the employee "Dear <A>", no Job Title and no store, on the roster or off it. On: a
 * letter's salutation word (Dear, Hi, Hello, Hey, To, Attn, Good morning, …) before the addressee is not part of the
 * name; the proposal reads "<A>," (`ai/letter-signer.ts`). Off, as before.
 */
export function letterGreetingNotNameEnabled(): boolean {
  return envFlag("LETTER_GREETING_NOT_NAME_ENABLED");
}

/**
 * EXIT_FORM_DATE_FROM_TERMINATION_ENABLED (ported from the sibling app: QA's live round 11 there, 9 Nov 2026; coding 5;
 * same flag in both apps; default off). A termination letter "… is terminated, effective 11/08/2026 … no-call no-shows
 * on 11/3, 11/5 and 11/7" gave the exit card the Date November 7 (the last no-show) beside Resignation Date November 8.
 * On: an exit card whose manager states the termination's effective date is dated that day, in the card and in the
 * reply's Date line (`forms/exit-form-date.ts`). Off, as before.
 */
export function exitFormDateFromTerminationEnabled(): boolean {
  return envFlag("EXIT_FORM_DATE_FROM_TERMINATION_ENABLED");
}

/**
 * ACCOUNT_WIPE_GUARD_ENABLED (QA, a Bubbles manager's 1★ rating, 5–6 Nov 2026; coding 5; same flag in both apps; default
 * off). "this is a verbal warning. previous coaching policy manual 10-15-26" on a reopened Coaching Form wiped Details of
 * Coaching: the form-patch reader's clear (or full replace) was written though nothing asked for it. On: a clear or full
 * replace of an account field that holds text (Details of Coaching, Observation of Offense, Follow-Up Observation) is
 * written only when the latest message names that field or asks to remove or rewrite it (`forms/account-wipe-guard.ts`).
 * Off, as before.
 */
export function accountWipeGuardEnabled(): boolean {
  return envFlag("ACCOUNT_WIPE_GUARD_ENABLED");
}

/**
 * CREATE_FROM_CONVERSATION_POINTS_TO_CARD_ENABLED (ported from the sibling app: QA's P6 there, 10 Nov 2026; coding 5;
 * same flag in both apps; default off; with CREATE_COMMAND_POINTS_TO_CARD_ENABLED). "Create a form from this
 * conversation." with a card open repeated the card's reply word for word. On: that wording, and "make a new draft from
 * our chat", "create the form based on this" and the like, are a create command, answered as "create it" is
 * (`ai/card-meta-turn.ts`). Off, as before.
 */
export function createFromConversationPointsToCardEnabled(): boolean {
  return envFlag("CREATE_FROM_CONVERSATION_POINTS_TO_CARD_ENABLED");
}

/**
 * ONE_FORM_EACH_PERSON_ENABLED (ported from the sibling app: QA's P7 there, 10 Nov 2026; coding 5; default off). "Make
 * me a coaching form for <A>, <B>, and <C> for not closing duties correctly" handled only <A>. On: one form each — <A>'s
 * card (or the question which <A>), then a "Next:" line; "yes" starts the next person's form with the same reason
 * (`forms/one-form-each.ts`, steps in the chat route). Off, as before.
 */
export function oneFormEachPersonEnabled(): boolean {
  return envFlag("ONE_FORM_EACH_PERSON_ENABLED");
}

/**
 * CARD_NAMES_EMPLOYEE_ENABLED (ported from the sibling app: QA's P7 there, 10 Nov 2026; coding 5; default off). A card's
 * reply said "I have the employee and the store" without naming them. On: "I have **<name>** and the store"
 * (`forms/one-form-each.ts`). Off, as before.
 */
export function cardNamesEmployeeEnabled(): boolean {
  return envFlag("CARD_NAMES_EMPLOYEE_ENABLED");
}

/**
 * POLICY_TOPIC_INTO_FIELD_ENABLED (QA, a manager's 1★ rating, 10 Nov 2026; coding 5; same flag in both apps; default
 * off). "In details of coaching inlude our woven policy on finding a cover for your shift" on a saved draft wrote a
 * sentence telling the manager to refer to the policy manual. On: an edit asking for "our policy on <topic>" in a field
 * writes the manual's section for that topic, quoted with its "Policy reference: …, JBA Policy Manual p.N" line, or
 * says no section matches and asks; never a pointer to the manual (`forms/policy-topic-field.ts`). Off, as before.
 */
export function policyTopicIntoFieldEnabled(): boolean {
  return envFlag("POLICY_TOPIC_INTO_FIELD_ENABLED");
}

/**
 * WOVEN_DOCUMENT_KEEP_OUT_ENABLED (ported from the sibling app: QA, 10 Nov 2026, duplicate titles there that Pau
 * wanted hidden; coding 5; same flag in both apps; default off). An administrator could keep out only a whole Woven
 * audience, not one document. On: the Content view offers "Keep out" per document, stored beside the audience
 * decisions (`document:<ref>`); every sync retires it if live and never ingests it while the choice stands; "Undo"
 * removes the choice (`knowledge-sync/reconcile.ts`, `/api/admin/knowledge-sync/woven/documents`). Off, as before.
 */
export function wovenDocumentKeepOutEnabled(): boolean {
  return envFlag("WOVEN_DOCUMENT_KEEP_OUT_ENABLED");
}

/**
 * WOVEN_DUPLICATE_CONTENT_HOLD_ENABLED (ported from the sibling app: QA, 10 Nov 2026, different Woven titles with
 * identical text all indexed there; coding 5; same flag in both apps; default off). On: a Woven file whose extracted
 * text matches another live document with a different title is not indexed; it fails with "Same file as <title>" and
 * the sync lists it under Needs attention, not retried (`ingestion/pipeline.ts`, `knowledge-sync/sink.ts`,
 * `engine.ts`). The first one indexed stays. Off, as before.
 */
export function wovenDuplicateContentHoldEnabled(): boolean {
  return envFlag("WOVEN_DUPLICATE_CONTENT_HOLD_ENABLED");
}

/**
 * WRITE_UP_LEAD_NOT_ACCOUNT_ENABLED (ported from the sibling app: QA's October triage of its #167, 10 Nov 2026; coding 5;
 * same flag in both apps; default off). "write up <employee> for cell phone use" gave the Corrective Action card the
 * Issue "write up <employee> for cell phone use", the raw message: the request's verb and the employee's name stayed in.
 * On: an Issue sentence that opens "write up <employee> for …" keeps only the account after "for" ("Cell phone use")
 * (`forms/write-up-lead.ts`, in `forms/incident-issue.ts`). Off, as before.
 */
export function writeUpLeadNotAccountEnabled(): boolean {
  return envFlag("WRITE_UP_LEAD_NOT_ACCOUNT_ENABLED");
}

/**
 * RELATIVE_DAY_NOT_HISTORY_ENABLED (QA, 10 Nov 2026; coding 5; same flag in both apps; default off). With
 * RELATIVE_DATE_READER_ENABLED on (live), "need a CA for <name>. she mishandled cash at close yesterday. written warning"
 * lost the Written level: "yesterday" became a date before today, which made the trailing level history. On: a
 * relative day word is the incident's day, never an earlier step, for that check (`forms/warning-level.ts`). Off, as
 * before.
 */
export function relativeDayNotHistoryEnabled(): boolean {
  return envFlag("RELATIVE_DAY_NOT_HISTORY_ENABLED");
}

/**
 * ADD_OUT_OF_OTHER_SECTIONS_ENABLED (QA's Bubbles round-16b live test, 10 Nov 2026; coding 5; same flag in both apps;
 * default off; works with STEP_B_ADD_UNDER_OBSERVED_ENABLED). "can you add that she was reminded of the policy" was
 * written glued onto the Expectation paragraph. On: a whole-text write that only adds words to the end of one section
 * other than Observed puts them under Observed instead (`forms/outline-sections.ts`). Off, as before.
 */
export function addOutOfOtherSectionsEnabled(): boolean {
  return envFlag("ADD_OUT_OF_OTHER_SECTIONS_ENABLED");
}

/**
 * EXIT_TYPO_WORDS_ENABLED (Pau's P17, the sibling app's production, 10 Nov 2026; coding 5; same flag in both apps; default off).
 * "store items will be returneded … they are eligiable for rehire" left Store Items Returned and Eligible for Rehire
 * blank. On: the exit answer readers read a word one or two letters off "returned", "eligible", "rehire" and the like as
 * that word (`forms/exit-details.ts`). Off, as before.
 */
export function exitTypoWordsEnabled(): boolean {
  return envFlag("EXIT_TYPO_WORDS_ENABLED");
}

/**
 * WOVEN_TEXT_NUL_STRIP_ENABLED (ported from the sibling app: QA, 10 Nov 2026, three Woven manuals stuck "failed" there
 * since 4 Nov 2026; coding 5; same flag in both apps; default off). A PDF whose text layer holds NUL characters (U+0000)
 * failed with "Chunks could not be saved: unsupported Unicode escape sequence": Postgres text and jsonb refuse NUL. On:
 * every extracted segment's text, locator and section lose their NUL characters before chunking
 * (`ingestion/extract/strip-nul.ts`), for an upload and a Woven sync alike. Off, as before.
 */
export function wovenTextNulStripEnabled(): boolean {
  return envFlag("WOVEN_TEXT_NUL_STRIP_ENABLED");
}

/**
 * WOVEN_FAILED_RETRY_ENABLED (ported from the sibling app: QA, 10 Nov 2026, six scanned Woven PDFs stuck "No text could
 * be extracted ... run OCR" there since 4 Nov 2026 although WOVEN_PDF_OCR is on; coding 5; same flag in both apps;
 * default off). They were never re-attempted: "no_text" was a permanent failure (retry count set to the maximum, so a
 * `continue` run skips the item), and a full sync applies previously failed items last, so a sync's time budget
 * deferred them. On: with WOVEN_PDF_OCR on, "no_text" is retryable, and a full sync applies previously failed items
 * right after the retirements, before the rest (`knowledge-sync/engine.ts` `orderDue`, `knowledge-sync/sink.ts`). Off,
 * as before.
 */
export function wovenFailedRetryEnabled(): boolean {
  return envFlag("WOVEN_FAILED_RETRY_ENABLED");
}

/**
 * INGEST_FAILURE_KEEPS_LAST_GOOD_ENABLED (QA, 10 Nov 2026: "Everyday Auxiliary Recipe Book v072726", searchable since 6
 * Oct 2026, dropped out of search when a newer Woven file failed to read; coding 5; same flag in both apps; default
 * off). A failed re-ingest marked the whole document "failed", hiding its last good version's chunks. On: when a new
 * version of a document that was indexed before fails and an earlier version's chunks are stored, the row is put back
 * on that version (status "indexed"), and the next version number is past every version in its history
 * (`ingestion/pipeline.ts` `keepLastGoodVersion`). Off, as before.
 */
export function ingestFailureKeepsLastGoodEnabled(): boolean {
  return envFlag("INGEST_FAILURE_KEEPS_LAST_GOOD_ENABLED");
}

/**
 * WOVEN_OCR_PAGE_BATCHES_ENABLED (QA, 10 Nov 2026: the 45-page scanned "Everyday Auxiliary Recipe Book v072726" was
 * refused at the 40-page OCR cap; coding 5; same flag in both apps; default off). On: a scanned PDF over 40 pages, up
 * to 100 (the API's PDF page limit), is read in requests of at most 20 pages each, run together, each asked for its
 * own page range of the same file (`ingestion/extract/pdf-ocr.ts`). The run's page budget is unchanged. Off, as before.
 */
export function wovenOcrPageBatchesEnabled(): boolean {
  return envFlag("WOVEN_OCR_PAGE_BATCHES_ENABLED");
}

/**
 * EXCERPT_BRAND_HEADING_DROP_ENABLED (QA, round 17c live test, 11 Nov 2026; coding 5; same flag in both apps; default
 * off). With EXCERPT_BRAND_FILTER on, "what are the holidays?" still showed a source card labelled "Page 42 — <the
 * sibling brand>" whose excerpt was that heading alone. On: a source card whose label names a hidden brand, or whose
 * excerpt is empty or only its heading, is left out, and the rest are numbered in order
 * (`knowledge/excerpt-brand-filter.ts` keepsSourceCard, `ai/full-manual-context.ts`). Off, as before.
 */
export function excerptBrandHeadingDropEnabled(): boolean {
  return envFlag("EXCERPT_BRAND_HEADING_DROP_ENABLED");
}

/**
 * COPY_PASTE_CLAIM_HONEST_ENABLED (QA's backlog B3; same report; coding 5; same flag in both apps; default off). "It
 * should update automatically — no copy-and-paste needed. The details are on the draft card." went out with nothing
 * written. On: those are claims the honest reply drops (`forms/form-content-turn.ts`). Off, as before.
 */
export function copyPasteClaimHonestEnabled(): boolean {
  return envFlag("COPY_PASTE_CLAIM_HONEST_ENABLED");
}

/**
 * DATE_ONCE_ENABLED (QA's backlog B7; HR's report of 21 Oct 2026; coding 5; same flag in both apps; default off). The
 * incident date was written twice: the Date field and again in the Observation ("… on 10-1-26"). On: a drafted account
 * field drops the form's own date (`forms/date-once.ts`). Off, as before.
 */
export function dateOnceEnabled(): boolean {
  return envFlag("DATE_ONCE_ENABLED");
}

/**
 * ADDRESS_ASKS_WHO_ENABLED (QA's backlog B7; QA, 4 Nov 2026; coding 5; same flag in both apps; default off).
 * "Corrective action for 123 Main Street" made no card and was answered as a policy question. On: it asks who the
 * form is for (`forms/address-asks-who.ts`). Off, as before.
 */
export function addressAsksWhoEnabled(): boolean {
  return envFlag("ADDRESS_ASKS_WHO_ENABLED");
}

/**
 * LEAD_FULL_SENTENCE_ENABLED (QA's backlog B7; Pau via QA, 5 Nov 2026, sf-b6; coding 5; same flag in both apps; default
 * off). A reply ended "Based on what you've described, I can prepare:" with nothing after it. On: the lead is a full
 * sentence when form choices follow, and goes when none do (`forms/lead-full-sentence.ts`). Off, as before.
 */
export function leadFullSentenceEnabled(): boolean {
  return envFlag("LEAD_FULL_SENTENCE_ENABLED");
}

/**
 * NAME_LINE_COMMA_ENABLED (QA's backlog B7; QA's live CA chat, 4 Nov 2026; coding 5; same flag in both apps; default
 * off). "fix her last name, it is Doe-Smith": the comma kept it from reading as a name correction. On: it reads as one,
 * and a name the form does not take from the chat is named back as a question (`forms/name-correction-words.ts`).
 * Off, as before.
 */
export function nameLineCommaEnabled(): boolean {
  return envFlag("NAME_LINE_COMMA_ENABLED");
}

/**
 * ACCOUNT_BEFORE_REQUEST_ENABLED (Pau's P14(a), QA 10 Nov 2026; coding 5; the same flag name as the sibling app's #776,
 * a different mechanism here; default off). An account given over several turns before "create a coaching form for
 * <first name>" → "yes" was not handed to the draft ("No specific incident … was described"): a turn that opens with a
 * question was left out of the card's turns. On: the turns just before the card's first cited turn that recount an
 * incident by this person join its turns (`forms/account-before-request.ts`). Off, as before.
 */
export function accountBeforeRequestEnabled(): boolean {
  return envFlag("ACCOUNT_BEFORE_REQUEST_ENABLED");
}

/**
 * DRAFT_NO_INVENTED_PLAN_ENABLED (QA's October triage of #188, 10 Nov 2026, rebuilt on main; coding 5; default off).
 * The Corrective Action Form's Observation (and the Coaching Form) carries no AI-written "Going Forward" section (QA,
 * 25 Oct 2026): a plan or commitment the manager never typed is not part of the HR record. What the employee does
 * next is the Action Plan, which is the manager's own. Only a Going Forward inside an observation narrative is
 * dropped; a negated "going forward" is no plan (`forms/narrative-draft.ts`, the draft route). Off, as before.
 */
export function draftNoInventedPlanEnabled(): boolean {
  return envFlag("DRAFT_NO_INVENTED_PLAN_ENABLED");
}

/**
 * ADDED_DETAIL_KEPT_ENABLED (Pau via QA, sf-b6; coding 5; same flag in both apps; default off). "can you have it include
 * that we recieved a customer complaint …" was left out of the card's turns (it reads as a question), so neither the
 * card nor the draft carried it. On: such a turn inside the card's span joins its turns and shows on the card
 * (`forms/added-detail-kept.ts`). Off, as before.
 */
export function addedDetailKeptEnabled(): boolean {
  return envFlag("ADDED_DETAIL_KEPT_ENABLED");
}

/**
 * REOPEN_CLOSE_SPELLING_ENABLED (ported from the sibling app, coding 5, 10 Nov 2026; default off; Pau via QA, sf-s26,
 * 5 Nov 2026). "Edit Thesaly Brant CA" with Thessaly Brandt's CA on file was answered "Who is this form for?". On:
 * when a reopen request names nobody it can find, the one employee on the forms the manager may open whose every name
 * word it spells closely (same first letter, one or two letters off) is the one meant, and that form is opened.
 * Nothing is created or written. See `forms/reopen-close-spelling.ts`. Off, as before.
 */
export function reopenCloseSpellingEnabled(): boolean {
  return envFlag("REOPEN_CLOSE_SPELLING_ENABLED");
}

/**
 * PASTED_FORM_NAME_NOT_REQUEST_ENABLED (QA's B4; Pau via QA, sf-s22; coding 5; same flag in both apps; default off).
 * "Make this:" + a reviewer's pasted notes naming a "Kit Coaching Document" switched the Corrective Action card back to
 * a Coaching Form. On: a short lead ending in ":" followed by pasted list lines is read for the form from the lead only
 * (`forms/template-intent.ts`). Off, as before.
 */
export function pastedFormNameNotRequestEnabled(): boolean {
  return envFlag("PASTED_FORM_NAME_NOT_REQUEST_ENABLED");
}

/**
 * LATE_OPENING_NEEDS_OPENING_ENABLED (QA's B4; Pau via QA, sf-s25; coding 5; same flag in both apps; default off). A
 * closing account (scheduled until close, clocked out early, closing work done before close) was cited as Late
 * Opening. On: a card citing Late Opening when the manager's words say closing and never opening cites no policy
 * instead (`forms/late-opening-needs-opening.ts`). Off, as before.
 */
export function lateOpeningNeedsOpeningEnabled(): boolean {
  return envFlag("LATE_OPENING_NEEDS_OPENING_ENABLED");
}

// --- end coding 5 flags ---

/**
 * The edit tool in the main call (Step 3, 4 Nov 2026): with a draft form open
 * and a turn that is not a correction or a policy change (a question-phrased
 * turn too, Pau's ruling A3), the
 * answering call is offered one tool, `edit_form`, with the open form as JSON
 * in one extra data block. A tool call is written through `writeFormEdits`
 * (path "tool", all or nothing) and the reply is the saved diff; the model's
 * text is not shown. No call, a refusal or nothing changed: the turn goes to
 * the redraft, the copy and the revision as before. One model call, no tool
 * result round trip. See `forms/form-edit-tool.ts`. Needs
 * FORM_EDIT_SINGLE_WRITER_ENABLED too: off unless both are on. Off, the main
 * request is byte for byte as before and the Step B patch turn runs as it did.
 */
export function formEditToolInStreamEnabled(): boolean {
  return envFlag("FORM_EDIT_TOOL_IN_STREAM_ENABLED") && formEditSingleWriterEnabled();
}

/**
 * The abbreviation glossary (QA's overnight scan, 4 Nov 2026, sf-s12: "I need
 * to make a corrective action for msb"). The approved table, `CHAT_GLOSSARY`
 * in `ai/glossary.ts`, is sent as one extra context block in the main
 * answering call and in the form-intake calls that read the employee from the
 * manager's words, and a name candidate that is a term in it ("msb") is never
 * the employee: the manager is asked who the form is for instead. Off, every
 * request and every reader is byte for byte as before.
 */
export function chatGlossaryEnabled(): boolean {
  return envFlag("CHAT_GLOSSARY_ENABLED");
}

/**
 * Sales and MSB corrective actions cite the Standards of Conduct (client
 * request relayed by Pau, 4 Nov 2026). A Corrective Action whose account reads
 * as the Under Performance offense type (results against a sales or
 * performance target, the reading `ca-policy.ts` already makes) or uses a term
 * from the approved glossary (`ai/glossary.ts`: MSB, Must See Behaviors) is
 * read as the Standards of Conduct: the card says so, the draft ticks that box
 * and Direct policy cites the manual's section by heading and page. The
 * drafting model is also told so, in one added line. Off, every reading, card
 * line, prompt and draft is byte for byte as before. See `forms/ca-sales-policy.ts`.
 */
export function caSalesPolicyEnabled(): boolean {
  return envFlag("CA_SALES_POLICY_ENABLED");
}

/**
 * CA_PERFORMANCE_REASON_ENABLED (QA, coding-3 item 5, 5 Nov 2026; default
 * off; same flag in both apps; only effective with CA_SALES_POLICY_ENABLED).
 * "can you write me a Ca for <name> for performance for october" got "You
 * haven't told me what happened yet": the bare "performance" is neither a
 * metric named and judged (`statesMetricShortfall`) nor the removed Under
 * Performance box's name. On, the sentence that asks for the Corrective
 * Action naming performance (the EPP reader's existing performance pattern,
 * `namesPerformance` in `forms/epp-policy.ts`), with nothing else read from
 * the account, is the sales-performance reading: the card cites the
 * Standards of Conduct and does not ask what happened. See `withSalesPolicy`
 * in `forms/ca-policy.ts`. Off, as before.
 */
export function caPerformanceReasonEnabled(): boolean {
  return envFlag("CA_PERFORMANCE_REASON_ENABLED");
}

/**
 * No false "Updated" after a form edit (Step 4, 4 Nov 2026). The one writer
 * refuses, on the tool, patch, revision and correction paths, an op that sets
 * a field to the value it already has (`same_value`) and an op whose value
 * holds the manager's whole latest message of 3 words or more
 * (`copies_message`, the overnight scan's sf-s11); both hand the turn off as
 * any refusal does. On a turn the edit tool was offered, the reply about the
 * form comes only from the saved diff ("Changed <label> to "<value>"."), and an
 * empty diff says "I didn't change anything on the form. Tell me which part
 * to change and what it should say." See `forms/form-noop-reply.ts`. Needs
 * FORM_EDIT_SINGLE_WRITER_ENABLED: off unless both are on. Off, nothing
 * changes.
 */
export function formEditNoopGuardEnabled(): boolean {
  return envFlag("FORM_EDIT_NOOP_GUARD_ENABLED") && formEditSingleWriterEnabled();
}

/**
 * Step 5, names from the roster: first piece, the overnight scan's sf-s19
 * "metrics read as people". A metric is never read as a person, and never
 * stripped from the text (Pau, 4 Nov 2026: "I need a corrective action verbal
 * for <name>. This is for Under Performance on PPTA, LPSVA, Club Average, Club
 * Close %, and Spa %.").
 *
 * When the message names somebody on the roster (an exact or close match, or
 * a roster first or preferred name typed in lowercase: "for perpetua"), a
 * name candidate that matches nobody exactly or closely and is not shaped
 * like anyone on the roster (`forms/roster-shape.ts`: a 2+ word candidate
 * whose first word is nobody's first name, one word that is nobody's first or
 * last name) is left in the question: not stripped, not announced as "I
 * couldn't find … in the Woven roster", and not cleared from the card; with
 * the person guard's roster read this turn the name reader drops it too, so it
 * is never the card's employee (`forms/answer-not-a-name.ts`). A message that
 * names nobody on the roster is read as before: "Zuleika Brightwell" typed
 * alone is still said back as not on the roster. One exception (QA for Pau,
 * 4 Nov 2026): one word typed all in lowercase that is nobody's first,
 * preferred or last name on the roster is never a name ("CA for under
 * performance on Club Close % and Spa %": "under" is not said back or put on
 * the card; the reply asks for the employee).
 *
 * Works with CA_SALES_POLICY_ENABLED off too (QA, 4 Nov 2026). It used to
 * need the sales policy: alone, "Under Performance" kept in the question is
 * read as a metric-only request and a Corrective Action card is refused ("I
 * won't open formal corrective action off a metric") — main only made a card
 * because "Under" was stripped. That refusal is the policy's answer with the
 * sales policy off. But a message that names another form where the person
 * goes ("I need a corrective action for Coaching Form. This is for Under
 * Performance on Club Close % and Spa %.") is not a Corrective Action, so the
 * refusal never runs, and the sibling app made a Coaching Form card for "Club
 * Close" in production; here the reply said "I couldn't find **Club Close**
 * or **Under** in the Woven roster". The request slot and the list rule need
 * no sales policy, so the flag is FORM_NAME alone.
 *
 * Part 2 (QA for Pau, 5 Nov 2026), roster-free: when the message's first
 * sentence asks for a form "… for <Name>", that name is its only employee
 * candidate, and a capitalised item of a list of three or more is never one
 * (`forms/request-slot.ts`). A first name typed with a surname that is not
 * close to a roster person's is never offered as them ("Remy Fenn" is not
 * Remy Calder). Off, as before.
 */
export function formNameFromRosterEnabled(): boolean {
  return envFlag("FORM_NAME_FROM_ROSTER_ENABLED");
}

/**
 * PAST_FORMS_BEFORE_LIBRARY_ENABLED (Pau, 5 Nov 2026; overnight scan sf-s29,
 * default off). "are there any coaching and ca's for <name>" was answered
 * from the forms library ("Yes. **Corrective Action Form** — …") instead of
 * the forms on file for that person. On: when the forms-library check
 * (`detectInventoryQuestion`) would answer a message that names a person or
 * asks about forms already on file, the past-forms lookup
 * (`chat-form-records.ts`) runs for it instead and the library answer steps
 * aside. "do we have a coaching form?" still gets the library answer. Off, as
 * before.
 */
export function pastFormsBeforeLibraryEnabled(): boolean {
  return envFlag("PAST_FORMS_BEFORE_LIBRARY_ENABLED");
}

/**
 * CA_ASKS_WHAT_HAPPENED_ENABLED (Coding-2, 13 Nov 2026; default off; ported from the sibling app's #331 at Pau's
 * direction: "the one fix that clearly worked"). "create corrective action form for <name>, Team Member Part Time" gave
 * a Corrective Action card that asked nothing: the protected proposal reader counts the job title (or a store) as the
 * account. On: a Corrective Action card for a named person with no account in the manager's turns for it carries the
 * intake's own "You haven't told me what happened yet" note, once per card. The account test is the Coaching card's
 * (`ai/coaching-what-happened.ts`) with the sibling's refinements: a duty not done ("not signing off on the cleaning
 * check list") is an account, a denied fault ("not late", "didn't do anything wrong") is not (`ai/ca-what-happened.ts`).
 * After the reply is built; no field of the card changes. Off, as before.
 */
export function caAsksWhatHappenedEnabled(): boolean {
  return envFlag("CA_ASKS_WHAT_HAPPENED_ENABLED");
}

/**
 * WHAT_HAPPENED_NO_CREATE_ENABLED (Coding-2, 13 Nov 2026; default off; ported from the sibling app's round 23). A card
 * whose reply asks "You haven't told me what happened yet" still offered an active **Create draft** and "Create the draft
 * here when you're ready": the ask and the button contradicted each other. On: while the reply asks what happened, the
 * card offers no Create and that line goes; the next card, built from the manager's answer, offers it as before
 * (`forms/what-happened-no-create.ts`). Off, as before.
 */
export function whatHappenedNoCreateEnabled(): boolean {
  return envFlag("WHAT_HAPPENED_NO_CREATE_ENABLED");
}

/**
 * ANSWER_IS_THE_ISSUE_ENABLED (Coding-2, 13 Nov 2026; default off; QA's 17t live finding, item 4). "create corrective
 * action form for <A>, Team Member Part Time" asks what happened (CA_ASKS_WHAT_HAPPENED, on); the answer "she skipped the
 * closing checklist on her shift last night" left "Issue: team member part time" (the protected reader rebuilds it from
 * the request turn; main d5e5ea22 already did). On, with CA_ASKS_WHAT_HAPPENED: when the manager's turns give an account
 * and the card's Issue is only who and where, the Issue is the latest turn that gives one (`ai/ca-what-happened.ts`).
 * Its own switch, so CA_ASKS_WHAT_HAPPENED's 17t behaviour is never rolled back with it. Off, as before.
 */
export function answerIsTheIssueEnabled(): boolean {
  return envFlag("ANSWER_IS_THE_ISSUE_ENABLED");
}

/**
 * ACCOUNT_CHANGE_REDERIVES_POLICY_ENABLED (Coding-2, 13 Nov 2026; default off; QA's Bubbles 17u live test). On a
 * Corrective Action draft about lateness, "make it about her phone use instead, she was on her phone the whole shift"
 * and "change the issue to not doing the 10-minute sanitation" rewrote the Observation, but Type of Offense, Policy
 * Violated, Direct policy and the synced Action Plan stayed on the old topic (Attendance). On: when an edit replaces the
 * whole account, the offense is read again from the new account and those lines and the plan follow it
 * (`forms/chat-policy-change.ts` rederivePolicyFromAccount). A policy the manager names in that edit is kept, and a line
 * or tick the manager wrote is never touched. Off, as before.
 */
export function accountChangeRederivesPolicyEnabled(): boolean {
  return envFlag("ACCOUNT_CHANGE_REDERIVES_POLICY_ENABLED");
}

/**
 * ACCOUNT_REPLACED_CLOSE_SENTENCE_KEPT_ENABLED (Coding-2, 13 Nov 2026; default off; QA's follow-up to
 * ACCOUNT_CHANGE_REDERIVES_POLICY). With that flag on, an Observation edit counted as a new account unless each old
 * sentence was still there word for word, so fixing a typo ("the whole shfit" → "the whole shift") or a date re-derived
 * the policy: an Attendance Corrective Action moved to Cell Phone. On: a sentence with only a typo or a date changed
 * is the same sentence (`forms/close-sentence.ts`), so such an edit keeps the policy. Off, as before.
 */
export function accountReplacedCloseSentenceKeptEnabled(): boolean {
  return envFlag("ACCOUNT_REPLACED_CLOSE_SENTENCE_KEPT_ENABLED");
}

/**
 * COACHING_ASKS_WHAT_HAPPENED_ENABLED (Pau, 5 Nov 2026, sf-s27; default off).
 * "Create a coaching form." → "<name>" answered "Everything I need is here …
 * I have the employee and the store." with no incident and no draft. On: a
 * Coaching Form card for a person with no account in the manager's turns for
 * it does not say it has everything; it asks what happened, once per card
 * (`ai/coaching-what-happened.ts`). Off, as before.
 */
export function coachingAsksWhatHappenedEnabled(): boolean {
  return envFlag("COACHING_ASKS_WHAT_HAPPENED_ENABLED");
}

/**
 * A question that asks about the Corrective Action and says what happened is
 * the account (Pau, sf-s28, 5 Nov 2026): "can i give a ca for not signing off
 * on the cleaning check list" was dropped from the form's turns as a question
 * naming nobody. See `turnsAboutThisForm` in `ai/form-proposal.ts`. Off, as
 * before.
 */
export function incidentFromEarlierTurnEnabled(): boolean {
  return envFlag("INCIDENT_FROM_EARLIER_TURN_ENABLED");
}

/**
 * An animal alone cites Animals in the Workplace only; Visitors in the
 * Workplace is cited beside it only when the animal is a customer's, guest's,
 * visitor's, friend's or family member's (Pau, 5 Nov 2026). Off, every
 * animal account also cites Visitors in the Workplace, as before.
 */
export function animalVisitorsOnlyWhenVisitorEnabled(): boolean {
  return envFlag("ANIMAL_VISITORS_ONLY_WHEN_VISITOR_ENABLED");
}

/**
 * TITLE_OF_THE_EMPLOYEE_ENABLED (QA, 5 Nov 2026, R2; default off). One
 * employee's story naming their district manager in passing ("When <employee>
 * spoke with District manager <name> …") gave the card Position "District
 * Manager". On: a title the manager's words attach to another named person
 * (`forms/title-of-another-person.ts`) is never the card's Position; the
 * employee's Woven position stands. Off, as before.
 */
export function titleOfTheEmployeeEnabled(): boolean {
  return envFlag("TITLE_OF_THE_EMPLOYEE_ENABLED");
}

/**
 * APPROVER_TITLE_NOT_EMPLOYEE_ENABLED (ported from the sibling app; QA's r37 live check there, 12 Nov 2026; same flag in
 * both apps; default off). "CA for <A>, probably termination once the DM approves" put District Manager on the card as
 * the title the manager gave: "DM" there names who approves. On: a title the manager wrote only in a clause about who
 * approves, signs off or is waited on is not the employee's; the card takes the roster's own position or none, and the
 * reply's line about the title the manager gave goes (`forms/approver-title.ts`, `ai/title-of-the-employee.ts`). Off,
 * as before.
 */
export function approverTitleNotEmployeeEnabled(): boolean {
  return envFlag("APPROVER_TITLE_NOT_EMPLOYEE_ENABLED");
}

/**
 * ROSTER_NAME_IN_CANDIDATE_ENABLED (QA, 5 Nov 2026, R2; found in the sibling
 * app, same flag in both; default off). One employee's story that names their
 * district manager in passing ("When <employee> spoke with District manager
 * <name> …"): with FORM_NAME_FROM_ROSTER_ENABLED on, the candidate
 * "When <employee>" is set aside as shaped like nobody on the roster (its
 * first word is nobody's first name). There the card went to the district
 * manager; here it stays on the employee, through another reader. On: a
 * candidate whose last words are a roster person's first name, or a
 * roster-shaped name, could be that person (`forms/roster-shape.ts`
 * couldBeOnRoster). Off, as before.
 */
export function rosterNameInCandidateEnabled(): boolean {
  return envFlag("ROSTER_NAME_IN_CANDIDATE_ENABLED");
}

/**
 * ROSTER_NEAR_MISS_ENABLED (QA's testers, 5 Nov 2026, R3/R5/R7; default off,
 * on with FORM_NAME_FROM_ROSTER_ENABLED). A real, active roster person's
 * surname typed with one letter wrong: before the flip the card's Employee was
 * the name as typed; with FORM_NAME on it was "Not yet", the Action Plan still
 * named the person, and the reply asked "Who is this form for?". On: (a) a
 * near-miss of exactly one roster name gets "Is this for <roster full name>?"
 * (`forms/roster-only-names.ts` oneCloseRosterPerson also reads the typed-name
 * matcher's close name); (b) with no employee on the card, no reply text names
 * the person who is not on it. Off, as before.
 */
/**
 * NEAR_MISS_ANSWER_KEEPS_REQUEST_ENABLED (QA, 10 Nov 2026, Bubbles s14 path 1; default off). "ok, create a follow-up
 * coaching form for rozline quellmar. i trained her …" was asked "Is this for **Rozlyn Quellmar**?"; the answer
 * "Oops, it's Rozlyn quellmar" became the name alone, because the request was looked for by the chosen first name
 * ("Rozlyn") and the manager had typed "rozline". The card went back to the earlier Coaching Form and lost its date.
 * On: when no turn typed the chosen name, the turn the question asked about is the request, with the near-miss
 * replaced by the chosen name (`ai/first-name-suggest.ts`). Off, as before.
 */
export function nearMissAnswerKeepsRequestEnabled(): boolean {
  return envFlag("NEAR_MISS_ANSWER_KEEPS_REQUEST_ENABLED");
}

export function rosterNearMissEnabled(): boolean {
  return envFlag("ROSTER_NEAR_MISS_ENABLED");
}

/**
 * NEAR_MISS_DETAILS_ACCEPT_ENABLED (QA's Bubbles gate on 4d42c342, 7 Nov 2026; default off). With FORM_NAME on, a
 * full name typed close to one roster person ("Corvina Ashdown Vellacot") got "Is this for **<roster name>**? Tell me
 * if that should change.", and the next turn ("verbal warning, no payroll deduct, part-time team member,") got the
 * same question again: the answer reader took only "yes" or a name, the details were dropped and no card came. On: a
 * turn after that question that gives form details (a warning level or a payroll answer, by the app's own readers)
 * and does not turn the name down accepts the asked name, when the manager typed that person's first name and a
 * surname close to theirs (`ai/first-name-suggest.ts` chosenName). A first name typed alone is still asked, as
 * before. Off, as before.
 */
export function nearMissDetailsAcceptEnabled(): boolean {
  return envFlag("NEAR_MISS_DETAILS_ACCEPT_ENABLED");
}

/**
 * REPLY_MATCHES_CARD_ENABLED (QA for Pau, 5 Nov 2026; default off). The last
 * step of every chat turn compares the finished reply with the finished card
 * and makes the reply agree with it: no employee on the card, no person named
 * and "Who is this form for?"; an employee on the card, never asked who; one
 * policy, the card's; no removed Type of Offense label; never "You haven't told
 * me what happened yet" beside an account (`ai/reply-matches-card.ts`). Off, as
 * before.
 */
export function replyMatchesCardEnabled(): boolean {
  return envFlag("REPLY_MATCHES_CARD_ENABLED");
}

/**
 * ROSTER_COMPOUND_SURNAME_ENABLED (the re-flip's rollback, 5 Nov 2026; default
 * off). The flip's live testers (R3/R5/R7): a real employee's surname is two
 * words, and the manager typed one with a transposed or swapped letter. The
 * matcher compared only the typed last word with the whole two-word surname,
 * so it was never close: with FORM_NAME + ROSTER_NEAR_MISS the card emptied and
 * asked who. On: a compound surname is compared word by word
 * (`forms/employee-match.ts` compoundSurnameScore). Off, as before.
 */
export function rosterCompoundSurnameEnabled(): boolean {
  return envFlag("ROSTER_COMPOUND_SURNAME_ENABLED");
}

/**
 * ROSTER_NOT_FOUND_ANY_PHRASING_ENABLED (QA-A/QA-B, the re-flip's live testers, 5 Nov 2026; default off). With
 * FORM_NAME + ROSTER_NEAR_MISS on, an off-roster full name got no "I couldn't find **<name>** in the Woven roster"
 * note when the request did not put it straight after "for" with a comma or period ("i have an employee, <name>
 * that needs …", or "… for <name>" at the end). On: the note also reads "employee, <Name>" and "for <Name>" at the
 * end of the message, Title Case names only (`forms/roster-only-names.ts` notFoundName). Off, as before.
 */
export function rosterNotFoundAnyPhrasingEnabled(): boolean {
  return envFlag("ROSTER_NOT_FOUND_ANY_PHRASING_ENABLED");
}

/**
 * METRIC_GUARD_ENABLED (QA's LIVE=1 on main f99ee58a, 5 Nov 2026; default off). With the smaller set
 * (CA_SALES + REPLY_MATCHES_CARD + TITLE, FORM_NAME off), a metrics CA for a person typed short was asked
 * "Which of them is this Corrective Action Form for — **Club Close**, **<first name>** or **Under**?": the
 * metric guards are all behind FORM_NAME_FROM_ROSTER_ENABLED. On: the final reply never offers a metric or
 * offense word as a choice (`forms/roster-only-names.ts` withoutMetricChoices). Off, as before.
 */
export function metricGuardEnabled(): boolean {
  return envFlag("METRIC_GUARD_ENABLED");
}

/**
 * NEGATED_LATENESS_TOPIC_ENABLED (QA tester 2, 26 Oct 2026, production; default off; rebuilds #234). "coaching
 * form for <employee>, she was not late today" came back with Topic of Coaching "Other: Punctuality". On: a
 * Coaching draft whose notes mention lateness only to deny it ("not late", "wasn't late", "never late", "was on
 * time") and name no other attendance problem keeps no Punctuality "Other" topic (`forms/negated-lateness.ts`),
 * and the Corrective Action policy reader does not read a denied lateness as attendance (`forms/ca-policy.ts`).
 * Off, as before.
 */
export function negatedLatenessTopicEnabled(): boolean {
  return envFlag("NEGATED_LATENESS_TOPIC_ENABLED");
}

/**
 * EDITS SAID IN CHAT REACH THE CARD (coding 3, item 1; same flag in both apps).
 * "can you upate the draft with these details of coaching?" → "it didnt edit in
 * the card" → "the details we just discussed!!!", and "Do i need to copy and
 * paste it?": the turn a refers-back edit means is chosen by the thread's
 * structure — the browser's markers for the card and for replies about the open
 * form (`formReply`), and the manager's turn a reply did not write — never "the
 * last reply". Off, as before. See `forms/form-content-turn.ts` (`sourceTurn`).
 */
export function formEditSourceTurnEnabled(): boolean {
  return envFlag("FORM_EDIT_SOURCE_TURN_ENABLED");
}

/**
 * CA_REASON_DUE_TO_ENABLED (QA, live, 4 Nov 2026; rebuilds #454; default off). With CA_SALES_POLICY on in
 * production, "CA for <name> due to under performance in salon metrics" put the whole request on the card's
 * Issue, and the draft's Observation of Offense was the request as the model copied it. On: "due to" and
 * "because (of)" join the reason after the person (`forms/incident-issue.ts`); "create a ca for <name> at
 * <store>, she was late …" reads the account after the comma; and a drafted Observation whose first sentence
 * is the request begins with its reason instead (`forms/request-observation.ts`). Off, as before.
 */
export function caReasonDueToEnabled(): boolean {
  return envFlag("CA_REASON_DUE_TO_ENABLED");
}

/**
 * SAME_FORM_COPY_NEW_PERSON_ENABLED (coding3, 5 Nov 2026; same flag in both
 * apps; default off). "can you create the same draft that we did with <C> by
 * changing the name and position?" with <C>'s own form open (or no form open
 * and <C>'s own form on file), the new person not named yet: asks who the new
 * form is for, leaves <C>'s form alone and makes no card for <C>. The reply
 * carries the form to copy from (`pendingCopy`); the next turn naming one
 * roster person starts that person's card with `copyFromInstanceId`, and
 * Create copies that form's content onto the new draft (creator and visibility
 * re-checked) — never re-read from the wording. Any other turn drops it. See
 * `forms/same-form-copy.ts`. Off, as before.
 */
export function sameFormCopyNewPersonEnabled(): boolean {
  return envFlag("SAME_FORM_COPY_NEW_PERSON_ENABLED");
}

/**
 * PAYROLL_AMOUNT_SAME_MESSAGE_ENABLED (live chat, 5 Nov 2026; default off). "…the register was off $20. which will
 * be payroll deducted from <name>'s check. … payroll deduct applies" still asked "**Payroll deduction amount?**":
 * "which" between the amount and "will be payroll deducted" hid the $20 from the amount reader. On: an amount
 * followed by "which / that / this / it … (payroll) deducted" is the stated amount
 * (`forms/payroll-amount-referent.ts`). Off, as before.
 */
export function payrollAmountSameMessageEnabled(): boolean {
  return envFlag("PAYROLL_AMOUNT_SAME_MESSAGE_ENABLED");
}

/**
 * PAYROLL_CLAUSE_NOT_ACCOUNT_ENABLED (port from the sibling app, where it is on; default off here). The agent loop's
 * account loses a bare payroll answer ("$20 payroll deduct applies", "yes payroll but I don't know the amount") and the
 * app's own "Payroll deduction amount: $X." line (`lib/ai/payroll-clause-not-account.ts`). Off, the text as it was.
 */
export function payrollClauseNotAccountEnabled(): boolean {
  return envFlag("PAYROLL_CLAUSE_NOT_ACCOUNT_ENABLED");
}

/**
 * PRIOR_ACTIONS_NO_SIGNED_ENABLED (QA, a location manager's chat, 5 Nov 2026; default off). "this is a verbal
 * warning. previous coaching policy manual 10-15-26" drafted Prior actions that said the earlier steps were
 * SIGNED; nothing was ever signed or given. Rule (Pau / QA): list only finalized forms, and never say "signed"
 * unless the record or the manager says so. On: the drafting prompt no longer asks for "— signed <date>",
 * `groundPriorActions` drops a "signed" the manager did not write for that date, and the code's own lines read
 * "<step> — finalized MM/DD/YYYY" for a form on file and "<step> — MM/DD/YYYY" for a step the manager told
 * ("signed" only when they said so). The list parsers read every format. Off, as before.
 */
export function priorActionsNoSignedEnabled(): boolean {
  return envFlag("PRIOR_ACTIONS_NO_SIGNED_ENABLED");
}

/**
 * WOVEN_TRAINING_CONDUCT_ENABLED (Pau's ruling, 6 Nov 2026; default off). Three managers asking for a Corrective
 * Action for assigned Woven policy acknowledgements or training not completed by a deadline got three answers: a
 * tentative Standards of Conduct, "Woven does not see a section … for \"not signing the woven\" … so I won't cite
 * one", and no policy line at all, with "the applicable company policy" in the Action Plan. On: such an account is
 * the Standards of Conduct, said on the card with the manual's section and page, ticked and quoted on the draft
 * (`forms/ca-policy.ts` wovenWork, `forms/named-policy-section.ts`), and a section the manual lacks is said in
 * the app's own voice ("I don't see a section …"), not with the product as its subject. Off, as before.
 */
export function wovenTrainingConductEnabled(): boolean {
  return envFlag("WOVEN_TRAINING_CONDUCT_ENABLED");
}

/**
 * Cleaning left undone cites the manual's Care and Cleaning of Equipment and
 * Facilities section, chosen by the code (Code 3, policy reading; QA T5,
 * 25 Oct 2026): "cleaning duties not being completed", "weren't done",
 * "didn't get done", "left dirty". Other duties left undone in those words are
 * the Standards of Conduct. Off, the policy is read exactly as before.
 */
export function policyCleaningIncidentEnabled(): boolean {
  return envFlag("POLICY_CLEANING_INCIDENT_ENABLED");
}

/**
 * CLEANING_OTHER_EVERY_WORDING_ENABLED (ported from the sibling app: QA's live eval and replay, 6 Nov 2026; same
 * flag in both apps; default off; Pau's ruling: cleaning left undone is Other, never the Standards of Conduct).
 * With CA_SALES_POLICY_ENABLED on, "for not completing his daily cleaning duties" and "for not completing closing
 * cleaning tasks" got no Policy line and a draft ticked Standards of Conduct (the cleaning reader missed
 * "completing"), and the live model's own reply named the Standards of Conduct for "he did not complete daily
 * cleaning duties". On: the cleaning reader also reads "not completing / finishing / doing … cleaning", an account
 * that reads only as cleaning is Other (`forms/ca-policy.ts` withCleaningOther), and the final reply's **Policy:**
 * line is the Other line whenever the account reads so (`ai/reply-matches-card.ts`). Off, as before.
 */
export function cleaningOtherEveryWordingEnabled(): boolean {
  return envFlag("CLEANING_OTHER_EVERY_WORDING_ENABLED");
}

/**
 * AS_YOU_SAID_MANAGER_WORDS_ENABLED (the sibling app's live chats, 4 Nov 2026; same flag in both apps; default off).
 * "**Policy:** Late Opening, as you said" for leaving early, and "Standards of Conduct, as you said" for "it should be
 * must see behaviors": the manager never named either. The intent reader's heading is written back onto the turn as
 * the app's own line ("Policy reference: <heading>, JBA Policy Manual p.N.", `ai/form-state.ts`), and the policy
 * reader took it as the manager naming that policy. On: `forms/ca-policy.ts` readCaPolicy reads without the app's
 * lines (`ai/app-sentences.ts` withoutAppLines). Off, as before.
 */
export function asYouSaidManagerWordsEnabled(): boolean {
  return envFlag("AS_YOU_SAID_MANAGER_WORDS_ENABLED");
}

/**
 * UNDER_PERFORMANCE_EXPLAINED_ENABLED (port of the sibling app's, Pau, 6 Nov
 * 2026; default off). When the manager's message names Under Performance and
 * the card cites the Standards of Conduct, the reply says why, once: "Under
 * Performance isn't on the CA form. Sales performance CAs use the Standards
 * of Conduct." (`ai/under-performance-explained.ts`). Off, as before.
 */
export function underPerformanceExplainedEnabled(): boolean {
  return envFlag("UNDER_PERFORMANCE_EXPLAINED_ENABLED");
}

// coding 2: POLICY_CORRECTION_NOT_ACCOUNT
/**
 * POLICY_CORRECTION_NOT_ACCOUNT_ENABLED (QA, 8 Nov 2026, ported from the sibling app's round-5 live tester, item 3;
 * default off; same flag in both apps). "it should be under performance not standard of conduct", turn 4 of a sales
 * Corrective Action, became the card's Issue. With this flag on, a short sentence that only says which policy or
 * category applies ("it should be X not Y", "it's X not Y", "wrong policy") is no account (`ai/policy-correction-turn.ts`,
 * `forms/incident-issue.ts`); the turn stays in the request for the policy readers. Off, as before.
 */
export function policyCorrectionNotAccountEnabled(): boolean {
  return envFlag("POLICY_CORRECTION_NOT_ACCOUNT_ENABLED");
}

/**
 * SALES_SHORTFALL_OBJECT_ENABLED (port of the sibling app's finding, 6 Nov
 * 2026, tester batch 1 after its flip; default off). "Not meeting sales
 * requirements for the month of October" got a Corrective Action with no
 * policy: the stated-shortfall reader (`forms/metric-shortfall.ts`) named
 * "sales" only as "sales are / is", so the CA_SALES_POLICY_ENABLED reading
 * never fired. With this flag on, "sales" is a named metric where a shortfall
 * verb of the reader's own judged list governs it, with only determiners or
 * possessives between ("not meeting her sales goals"); "missing from the sales
 * floor" is not. Off, as before.
 */
export function salesShortfallObjectEnabled(): boolean {
  return envFlag("SALES_SHORTFALL_OBJECT_ENABLED");
}

/**
 * WRITE_ME_THE_FORM_ENABLED (QA, 4 Nov 2026: "Can you write me a performace ca for an employee who … <name> - verbal"
 * made no card; default off). "write me a …" and one or two plain words before the form ("a performance CA", "a quick
 * CA") still ask to write the form; the object must still BE the form ("write a summary of the CA policy" does not
 * match; `forms/template-intent.ts` WRITES_THE_FORM_LOOSE). The sibling app ships it under CA_SALES_POLICY_ENABLED
 * (0d16be2a); here it has its own flag, because CA_SALES_POLICY is already live and nothing new may act under a live
 * flag (QA, 7 Nov 2026). Off, as before.
 */
export function writeMeTheFormEnabled(): boolean {
  return envFlag("WRITE_ME_THE_FORM_ENABLED");
}

/**
 * PLACE_FROM_CUE_ENABLED (port of the sibling app's gate finding, 6 Nov 2026,
 * sf-s28; default off). "create a corrective action for <name> from bellevue",
 * from a manager not assigned to Bellevue: "from" was no place cue, so the
 * store was not read and the card silently took the employee's own store with
 * no word about Bellevue (CA_SALES_POLICY_ENABLED on or off). With this flag
 * on, "for <name> from <store>" names the store (`forms/place-from-cue.ts`), so
 * a store outside the assignment gets the "isn't a store on your assignment"
 * question. Other "from"s ("transferred from", "a call from the store", "from
 * 10/5") are left alone. Off, as before.
 */
export function placeFromCueEnabled(): boolean {
  return envFlag("PLACE_FROM_CUE_ENABLED");
}

/**
 * TITLE_ENDS_AT_LINE_ENABLED (port from the sibling app's gate, 6 Nov 2026,
 * s16; default off). With TITLE_OF_THE_EMPLOYEE_ENABLED on, an exit form
 * typed as lines ("<name>\nTeam Member Part Time \nNE Omaha Dodge\n…") lost
 * the employee's own Position: the capitalised words on the NEXT line (the
 * store) were read as another person beside the title. With this flag on, the
 * name after a title must be on the title's own line
 * (`forms/title-of-another-person.ts`); a typed list's name on the line before
 * still owns the title below it, and "District manager <name>" on one line is
 * still that person's. Off, as before.
 */
export function titleEndsAtLineEnabled(): boolean {
  return envFlag("TITLE_ENDS_AT_LINE_ENABLED");
}

/**
 * FULL_POSITION_TITLE_ENABLED (QA task A, 6 Nov 2026; default off). An exit
 * form typed as lines with the position "Team Member Part Time" got the
 * Position "Team Member": the title reader (`config/company/job-titles.ts`)
 * reads the shorter title inside it. With this flag on, when the whole typed
 * title (a line of its own, or a "Position: …" line) is one of the company's
 * position names (`forms/staff-picker.ts`, `isCompanyPositionTitle`) and holds
 * the title the card read, the card keeps the whole position
 * (`ai/full-position-title.ts`). Off, as before.
 */
export function fullPositionTitleEnabled(): boolean {
  return envFlag("FULL_POSITION_TITLE_ENABLED");
}

/**
 * POLICY_CHANGE_RELEVANT_ENABLED (QA, 5 Nov 2026, severe; default off). A location manager's revision of a
 * Corrective Action ("in the previously recieved coaching include that <name> signed the jba policy manual on
 * 10-15-26") cited the manual's 401k sheet headed "Warning": the bare "that" read as a reference back, and the
 * app's own "**Verbal Warning** or **Written Warning**?" named the heading. On: a message whose only "policy" is
 * the manual's own name changes no policy; a reference back must refer to a policy; an earlier turn names a
 * section only as one (`forms/chat-policy-change.ts`). Off, as before.
 */
export function policyChangeRelevantEnabled(): boolean {
  return envFlag("POLICY_CHANGE_RELEVANT_ENABLED");
}

/**
 * EXIT_STATED_ONLY_ENABLED (ported from the sibling app: QA, 5 Nov 2026, severe; default off). There a manager pasted a termination letter and
 * asked for an exit form: How Employee Resigned became "Text message" (the text that caused the termination), Key
 * Returned "returned" (the letter told the employee to return them), and Last Day Worked the final paycheck's
 * "hours worked through" date. On: an Exit field is filled only from what the manager said happened — a termination
 * is not a resignation, an instruction or condition to return is not a return, a pay period is not a last day
 * (`forms/exit-details.ts`, `forms/exit-facts.ts`). Off, as before.
 */
export function exitStatedOnlyEnabled(): boolean {
  return envFlag("EXIT_STATED_ONLY_ENABLED");
}

// coding 2: EXIT_TERMINATION_STATED
/**
 * EXIT_TERMINATION_STATED_ENABLED (QA, 8 Nov 2026, ported from the sibling app's round-5 live tester, item 4; default
 * off; same flag in both apps). A termination letter pasted for an exit form: with EXIT_STATED_ONLY the card invented
 * nothing but also left the stated facts blank. With this flag on, "your employment … is terminated, effective
 * 11/06/2026" ticks the involuntary separation and is the Resignation Date, and the letter's stated reason ("This
 * decision follows …") is the Reason (`forms/exit-facts.ts`, `forms/exit-details.ts`). Keys or property "to return"
 * are still not returned, and "hours worked through" is still no last day. Off, as before.
 */
export function exitTerminationStatedEnabled(): boolean {
  return envFlag("EXIT_TERMINATION_STATED_ENABLED");
}

// coding 2: EXIT_OTHER_PERSON_NOT_SUBJECT
/**
 * EXIT_OTHER_PERSON_NOT_SUBJECT_ENABLED (QA, 8 Nov 2026, ported from the sibling app's round-5 live tester, item 4b;
 * default off; same flag in both apps). A termination letter naming "your General Manager, <B>" was answered "Which of
 * them is this **Resignation/Exit Form** for — **<B>** or **<A>**?". With this flag on, a candidate named only right
 * after a title is not offered as the subject, and a title line echoing that title goes too (`ai/exit-other-person.ts`,
 * one server-ask.ts step). Off, as before.
 */
export function exitOtherPersonNotSubjectEnabled(): boolean {
  return envFlag("EXIT_OTHER_PERSON_NOT_SUBJECT_ENABLED");
}

// coding 2: FIELD_LABEL_NOT_A_QUESTION
/**
 * FIELD_LABEL_NOT_A_QUESTION_ENABLED (QA, the Bubbles live tester, 8 Nov 2026; default off; same flag in both apps).
 * On an open exit card, "how employee resigned - told management" was answered as a policy question with no card:
 * "how" read as a question. With this flag on, a clause that opens with one of the exit form's field labels and gives
 * its value is no question (`ai/question-not-form.ts`); with "?" it still is. Off, as before.
 */
export function fieldLabelNotAQuestionEnabled(): boolean {
  return envFlag("FIELD_LABEL_NOT_A_QUESTION_ENABLED");
}

// coding 2: EXIT_ANSWER_NOT_A_CORRECTION
/**
 * EXIT_ANSWER_NOT_A_CORRECTION_ENABLED (QA, the Bubbles live tester, 8 Nov 2026; pre-existing; default off; same flag
 * in both apps). An exit request whose turn 1 says "store items not returned … not eligible for rehire" lost its
 * address, last day worked, items, key, wage/bonus and rehire from turn 2 on: "not returned" and "not eligible" were
 * read as names negated, so the turn counted as a name correction, its other words ("mo", "drop wage", the street)
 * as people, and the turns about this form started after it. With this flag on, a negated word that is one of the
 * exit form's own terms is no person corrected (`forms/proposal.ts`, `settle`). Off, as before.
 */
export function exitAnswerNotACorrectionEnabled(): boolean {
  return envFlag("EXIT_ANSWER_NOT_A_CORRECTION_ENABLED");
}

/**
 * CA_OFFER_KEEPS_ACCOUNT_ENABLED (QA's MSB case M5, 5 Nov 2026; same flag in
 * the sibling app; default off). "<name> did not follow must see behaviors
 * which violates standards of conduct policy" → the one Corrective Action
 * offer (CA_SALES_POLICY_ENABLED) → "yes": the card read "What happened: The
 * policy is Standards of Conduct", because "yes" was rewritten into the
 * request the offer accepts and the card read that sentence as her account.
 * With the flag on, the accepted yes is the turn the offer answered — her own
 * words — asked for as a Corrective Action Form, so the card's account is read
 * from what she said and never from the rewritten request (`ai/ca-offer.ts`
 * `acceptedCaOfferTurn`). Off, as before.
 */
export function caOfferKeepsAccountEnabled(): boolean {
  return envFlag("CA_OFFER_KEEPS_ACCOUNT_ENABLED");
}

/**
 * REPLY_MATCHES_CARD_EACH_CARD_ENABLED (QA's tester, 5 Nov 2026, item 6 "two forms"; default off). REPLY_MATCHES_CARD
 * read only the first card, so a two-form reply's second section ("I can create a **Corrective Action Form** for
 * **<its person>**") was rewritten to the first card's person. On: with two or more cards each such line gets the
 * person of its own form's card, and the single-card rules do not run (`ai/reply-matches-card.ts`). REPLY_MATCHES_CARD
 * is live in this app, so this has its own flag: off, the step is byte-identical to main.
 */
export function replyMatchesCardEachCardEnabled(): boolean {
  return envFlag("REPLY_MATCHES_CARD_EACH_CARD_ENABLED");
}

/**
 * OFF_ROSTER_CONFIRM_ENABLED (QA, the flip-3 gate, 6 Nov 2026; default off; ships with FORM_NAME_FROM_ROSTER). With
 * the name flags a card's employee comes from the roster only, so a form for somebody not in Woven (an exit form for
 * someone just removed) asked "Who is this form for?" on every answer and never made a card. On: the not-found note
 * offers "reply **use <name>**"; that, "yes", or the same name again puts the typed name on the card, which says it is
 * not from Woven. Another name is looked up as any name is (`forms/off-roster-confirm.ts`). Off, as before.
 */
export function offRosterConfirmEnabled(): boolean {
  return envFlag("OFF_ROSTER_CONFIRM_ENABLED");
}

/**
 * OWN_BRAND_ONLY_ENABLED (Pau, 6 Nov 2026; same flag in both apps; default off). A reply quoting the manual said
 * "This applies company-wide across all brands — <this brand>, <two other brands> — …". Pau: only this company's
 * brand. On: the finished reply names only this company's brand — a list of brands holding it becomes it, a line
 * headed by another brand goes, any other sentence naming one goes; a quotation is kept or dropped whole, never
 * reworded (`ai/own-brand-only.ts`). The brands are config data, not code. Off, as before.
 */
export function ownBrandOnlyEnabled(): boolean {
  return envFlag("OWN_BRAND_ONLY_ENABLED");
}

/**
 * OWN_BRAND_PARENT_ENABLED (QA's live tester, 7 Nov 2026; this app only — the sibling app's parent company is its
 * own; default off). With OWN_BRAND_ONLY on, "cite animals in the workplace policy" still answered "… across all
 * brands (Buff City Soap, and JB & Associates) …". On: the operating company's name (`PARENT_COMPANY_NAMES`) is not
 * shown either, and "across all brands (A, B)" reads "at Buff City Soap" (`ai/own-brand-only.ts`). The manual's
 * title is never touched. Off, as before.
 */
export function ownBrandParentEnabled(): boolean {
  return envFlag("OWN_BRAND_PARENT_ENABLED");
}

// --- coding 4 flags ---

/**
 * COACHING_OBSERVED_KEPT_ENABLED (ported from the sibling app; Pau's scan, sf-s37, 7 Nov 2026; same flag in both apps; default off). Three Coaching
 * Forms for "not hitting her numbers for the month of October" were saved with no "Observed:" section and with
 * Underperformance unticked: the framing guard (`forms/coaching-framing.ts`) did not read the account as a shortfall,
 * so it struck every "did not meet …" sentence and the label left empty. On: a metric named and judged — the reader
 * the progression already uses (`forms/metric-shortfall.ts` statesMetricShortfall) — is a shortfall too, and the
 * guard leaves the draft alone. Off, as before.
 */
export function coachingObservedKeptEnabled(): boolean {
  return envFlag("COACHING_OBSERVED_KEPT_ENABLED");
}

/**
 * EDIT_MAKE_IT_ABOUT_ENABLED (ported from the sibling app; Pau's scan, sf-s34, 7 Nov 2026; Pau-approved 7 Nov; same flag in both apps; default
 * off). On an open Coaching draft, "I need you to make it about showing up late and please list the policy make the
 * date for 10/14/26." was scoped to the date alone, so the Details rewrite was refused and the reply said nothing
 * changed. On: "make it / this / the form … about …" also allows the form's account (Coaching Details, or a CA's
 * Observation) in `forms/revision.ts` scopeRevision. Off, as before.
 */
export function editMakeItAboutEnabled(): boolean {
  return envFlag("EDIT_MAKE_IT_ABOUT_ENABLED");
}

/**
 * POLITE_REQUEST_OWN_TURNS_ENABLED (ported from the sibling app; Pau's scan, sf-s37, 7 Nov 2026; same flag in both apps; default off). Three
 * requests in one chat, each "Can you create me a coaching document for <name> for …": the second card's Observation
 * of Offense read back the first employee's request. A request opened with "can / could / would / will you" was not
 * read as a request, so a card read every earlier turn as its account. On: that lead is set aside before the request
 * is read (`ai/remap-incident.ts` currentRequestStart). Off, as before.
 */
export function politeRequestOwnTurnsEnabled(): boolean {
  return envFlag("POLITE_REQUEST_OWN_TURNS_ENABLED");
}

/**
 * MSB_PHRASE_SOC_ENABLED (ported from the sibling app; Pau via QA, 7 Nov 2026; same flag in both apps; default off). With CA_SALES_POLICY_ENABLED
 * on, "create a ca for MSB for <name>" cites the Standards of Conduct, and "create a ca for must see behaviors for
 * <name>" cited no policy: the glossary term was matched word by word. On: the phrase the approved glossary spells
 * the term out as counts as the term (`forms/ca-policy.ts` withSalesPolicy). Off, as before.
 */
export function msbPhraseSocEnabled(): boolean {
  return envFlag("MSB_PHRASE_SOC_ENABLED");
}

/**
 * CA_REQUEST_NOT_PRIOR_COACHING_ENABLED (ported from the sibling app; Pau's scan, sf-s35, 7 Nov 2026; same flag in both apps; default off). "Can you
 * draw me up a CA for <name> for being late on 10/23/26. <first> has signed a coaching document for being late on
 * 10/14/26. …" opened a Coaching Form: the coaching named as history was read as the form asked for. On: a form named
 * after a Corrective Action request in the same message is a detail of that request, unless the manager switches to
 * it (`forms/template-intent.ts` requestedNaming). Off, as before.
 */
export function caRequestNotPriorCoachingEnabled(): boolean {
  return envFlag("CA_REQUEST_NOT_PRIOR_COACHING_ENABLED");
}

/**
 * LEVEL_ENDS_REQUEST_ENABLED (QA, live tester, 7 Nov 2026; same flag in both apps; default off). "my team member
 * <name> was late on 10-20-26, verbal ca" got no card: the closing "verbal ca" had no request words before it, so the
 * level read as history and the turn as a question. On: a level clause naming the document (ca, corrective action,
 * write-up) as the turn's last clause is the form asked for (`forms/warning-level.ts`). Off, as before.
 */
export function levelEndsRequestEnabled(): boolean {
  return envFlag("LEVEL_ENDS_REQUEST_ENABLED");
}

/**
 * DESCRIBED_ATTENDANCE_CARD_ENABLED (Pau-approved 7 Nov 2026, option A; same flag name in both apps; default off). With
 * no policy named, an attendance account — "for opening store late", "was late on 10-20-26", absent — gave a CA card
 * with no Policy line, though the app reads it as attendance (`describedAttendanceKeys`). On: the card cites the
 * manual's Attendance section for it, as a reading ("from what you described"), never "as you said"
 * (`ai/form-proposal.ts` namedPolicyFor). Off, as before.
 */
export function describedAttendanceCardEnabled(): boolean {
  return envFlag("DESCRIBED_ATTENDANCE_CARD_ENABLED");
}

/**
 * AS_YOU_SAID_APP_READ_ENABLED (ported from the sibling app; QA's gate there, 7 Nov 2026: regressions from
 * AS_YOU_SAID_MANAGER_WORDS; ships with it; same flag in both apps; default off). With AS_YOU_SAID on, a CA whose
 * only Policy line was "<policy>, as you said" (read from the app's own line) lost the line. On: the policy the app's
 * own lines named is kept as its reading and said as one ("**Policy:** Attendance — read from this request …"),
 * never "as you said" and never nothing (`forms/ca-policy.ts` readCaPolicy, caPolicyProposalLine). Off, as before.
 */
export function asYouSaidAppReadEnabled(): boolean {
  return envFlag("AS_YOU_SAID_APP_READ_ENABLED");
}

// --- coding 2 flags ---

// coding 2: SALES_OBSERVATION_ACCOUNT
/**
 * SALES_OBSERVATION_ACCOUNT_ENABLED (port of the sibling app's flip-4 gate finding, QA 7 Nov 2026; default off;
 * acts only with SALES_SHORTFALL_OBJECT_ENABLED). Once "on performance" counts as the account, the request's own
 * words ("written CA for <name> on performance") became the card's Issue. With this flag on, the Issue and the
 * draft's account clause lose the request's head, the employee's name where it leads, the request's reason and a
 * payroll answer (`observationAccount` in `forms/ca-policy.ts`); nothing left, no Issue. Off, as before.
 */
export function salesObservationAccountEnabled(): boolean {
  return envFlag("SALES_OBSERVATION_ACCOUNT_ENABLED");
}

// coding 2: SOURCE_NOTE_GUARD
/**
 * SOURCE_NOTE_GUARD_ENABLED (QA, 5 Nov 2026, item 9; port back from the sibling app's #571, which extends this
 * app's d4ee64d2; default off). A reply reached a manager with the model's own note about a source in it: "[S1
 * doesn't actually cover general tardiness — it only covers failing to open the store…]". The marker stripping
 * removes only a bare marker ("[S1]") or a group of them. With the flag on, every reply's last step removes such a
 * note and any bare marker group left ("[S12, S14]"); a citation with only a page or section after its tag is kept
 * (`ai/source-note.ts`). Off, as before.
 */
export function sourceNoteGuardEnabled(): boolean {
  return envFlag("SOURCE_NOTE_GUARD_ENABLED");
}

/**
 * NO_NOTICE_NO_DATE_ENABLED (QA, flip-3 tester, 6 Nov 2026; default off).
 * "exit form for <X>, resigned 11-3-26 with no notice" printed "Date that
 * notice was given: November 3, 2026": "resigned" is a notice-given cue. With
 * this flag on, a stated "no notice" leaves the notice date empty, and the
 * date stays the resignation's (`forms/exit-facts.ts`). Off, as before.
 */
export function noNoticeNoDateEnabled(): boolean {
  return envFlag("NO_NOTICE_NO_DATE_ENABLED");
}

// coding 2: DENIAL_NO_ACCOUNT
/**
 * DENIAL_NO_ACCOUNT_ENABLED (coding 4's finding via QA, 7 Nov 2026; default off). "create a corrective action
 * for <name>, not late" made a card with "**Issue:** not late" and no "what happened" ask. With this flag on, an
 * Issue that only denies a fault is no Issue (`forms/denial-no-account.ts`, `forms/incident-issue.ts`
 * accountOnly). Off, as before.
 */
export function denialNoAccountEnabled(): boolean {
  return envFlag("DENIAL_NO_ACCOUNT_ENABLED");
}

// coding 2: ISSUE_IS_THE_ACCOUNT
/**
 * ISSUE_IS_THE_ACCOUNT_ENABLED (QA, flip-3 tester, 6 Nov 2026; default off).
 * "…<name>, verbal, she was late on 10-20-26" printed What happened =
 * "verbal", and with a nickname, the typed name: the first clause after the
 * person was taken. With this flag on, a bare level clause or a short clause
 * naming the person is passed over (`forms/incident-issue.ts`). Off, as before.
 */
export function issueIsTheAccountEnabled(): boolean {
  return envFlag("ISSUE_IS_THE_ACCOUNT_ENABLED");
}

// coding 2: PRIOR_STEP_PREVIOUSLY
/**
 * PRIOR_STEP_PREVIOUSLY_ENABLED (A2, one of Pau's 7; QA 6 Nov 2026; default off). "in the previously recieved
 * coaching include that <name> signed the jba policy manual on 10-15-26" listed no Prior actions row. With this
 * flag on, a dated step that "previous(ly) / prior / earlier" leads is an earlier step (`forms/prior-actions.ts`).
 * Off, as before.
 */
export function priorStepPreviouslyEnabled(): boolean {
  return envFlag("PRIOR_STEP_PREVIOUSLY_ENABLED");
}

// coding 2: REMOVE_POLICY_NOT_NAMED
/**
 * REMOVE_POLICY_NOT_NAMED_ENABLED (A1, QA 6 Nov 2026; default off). "take the attendance policy off the form"
 * got "Policy: Attendance, as you said". With this flag on, a policy the turn takes off ("take … off", "drop …")
 * is not the one it names (`forms/ca-policy.ts` statedIn). Off, as before.
 */
export function removePolicyNotNamedEnabled(): boolean {
  return envFlag("REMOVE_POLICY_NOT_NAMED_ENABLED");
}

// --- Coding flags ---

/**
 * METRIC_CHOICE_ONE_QUESTION_ENABLED (QA, 7 Nov 2026; same flag in both apps; default off). The same doubled ask as
 * the FORM_NAME re-flip gate regression, under METRIC_GUARD_ENABLED: a choice question with its own "Tell me and I'll
 * …" after it, every choice a metric, became "Who is this form for? Tell me the employee's full name. Tell me and I'll
 * fill in …". On: the question's tail goes with a choice that is replaced, and stays with one still asked
 * (`forms/roster-only-names.ts` withoutMetricChoices). Off, as before.
 */
export function metricChoiceOneQuestionEnabled(): boolean {
  return envFlag("METRIC_CHOICE_ONE_QUESTION_ENABLED");
}

/**
 * NEAR_MISS_QUESTION_RULES_ENABLED (ported from the sibling app: QA's gate there, 8 Nov 2026; default off; ships with
 * the name set, FORM_NAME_FROM_ROSTER and ROSTER_NEAR_MISS — the latter is live here, so this flag is its own). Two
 * rules for "Is this for **<roster name>**? Tell me if that should change.": (a) a reply that turns it down ("no,
 * verbal warning, …") never gets a card for that name, nor the same question again (`forms/near-miss-question-rules.ts`);
 * (b) a card already on screen is never replaced by the bare question: a near-miss of the card's own employee keeps
 * the card in the roster's spelling, another name keeps the card's details with the question under it
 * (`forms/roster-only-names.ts`). Off, as before.
 */
export function nearMissQuestionRulesEnabled(): boolean {
  return envFlag("NEAR_MISS_QUESTION_RULES_ENABLED");
}

// coding 2: FORM_NAME_OFF_ROSTER_ASK
/**
 * FORM_NAME_OFF_ROSTER_ASK_ENABLED (ported from the sibling app: QA's roster-set gate there, 10 Nov 2026; default off; ships with the name set, the
 * eighth FORM_NAME companion). With FORM_NAME on, three replies the off-roster flow should own went another way:
 * (a) a termination letter's own person ("Dear <name>,", a letter that opens "<name>,") was never offered as typed
 * ("reply **use <name>**"), only asked who; (b) for a store manager, a full name not on the roster got "I couldn't find
 * **<name>** in the Woven roster, so that name is not on the form." under an empty card, never OFF_ROSTER_ASK_BEFORE_CARD's
 * "I can't find **<name>** on your roster — is that the right name, or are they at another store?" with the card held;
 * (c) "create a CA for <Name>'s Crossing Plaza, …" said the place back as a name not found, never POSSESSIVE_PLACE's
 * question. On: (a) those letter places count as a person's (`forms/roster-only-names.ts` personPlaces); (b) the
 * not-found note and offer are OFF_ROSTER_ASK's question and offer, once per name, the card held (`forms/off-roster-
 * ask.ts`), store managers only, as OFF_ROSTER_ASK; (c) a possessive place is asked as POSSESSIVE_PLACE asks it. Off, as
 * before.
 */
export function formNameOffRosterAskEnabled(): boolean {
  return envFlag("FORM_NAME_OFF_ROSTER_ASK_ENABLED");
}

/**
 * STALE_PROMPT_LINES_OFF_ENABLED (QA, 5 Nov 2026; default off). Two lines of
 * the Corrective Action draft's prompt describe boxes the current template no
 * longer has: "name the topic in the matching write-in field" (revision 7 has
 * no write-in beside Other) and "under_performance is for results against a
 * sales or performance target" (revision 7 has no Under Performance box). With
 * the flag on, each line is left out when the version being drafted lacks what
 * it describes, read from the version's own fields and options
 * (`ai/stale-prompt-lines.ts`). A version that still has them keeps the line.
 * Off, the prompt is byte for byte as before.
 */
export function stalePromptLinesOffEnabled(): boolean {
  return envFlag("STALE_PROMPT_LINES_OFF_ENABLED");
}

/**
 * PROPOSAL_MAKE_IT_ABOUT_ENABLED (coding 5, port from the sibling app: QA's flip-9 tester item 9, 8 Nov 2026; same
 * flag in both apps; default off). On a proposal card (no draft yet), "I need you to make it about showing up late
 * and please list the policy make the date for 10/14/26." was read as more account: the drafting model's notes at
 * Create held the instruction word for word. On: a "make it / this / the form … about <X>" sentence makes <X> the
 * account from that turn on in the draft's notes (`forms/instances/[id]/draft/route.ts`), never the instruction,
 * and the account said before it is set aside (`ai/make-it-about.ts`). Off, as before.
 */
export function proposalMakeItAboutEnabled(): boolean {
  return envFlag("PROPOSAL_MAKE_IT_ABOUT_ENABLED");
}

/**
 * PROPOSAL_POLICY_SET_ASIDE_ENABLED (coding 5, port from the sibling app; QA, 8 Nov 2026: live here at 00:20; same
 * flag in both apps; default off). On a proposal card, "take the attendance policy off the form", sent after the
 * manager had named that policy, left "Policy: Attendance, as you said" on the card. REMOVE_POLICY_NOT_NAMED covers
 * only the take-off sentence naming the policy. On: a policy the manager took off (named, or "the policy" for
 * whatever the card cites) is set aside until named again: the card drops its policy row and manual citations and
 * says so (`ai/proposal-edit-rules.ts`), and at Create the take-off sentence is no account and the draft leaves the
 * policy off its policy fields and "Policy reference" lines (`forms/instances/[id]/draft/route.ts`). See
 * `forms/policy-set-aside.ts`. Off, as before.
 */
export function proposalPolicySetAsideEnabled(): boolean {
  return envFlag("PROPOSAL_POLICY_SET_ASIDE_ENABLED");
}

/**
 * STEP_DATES_NOT_FORM_DATE_ENABLED (QA round 5, 8 Nov 2026; default off; this app only). "i need a performance
 * corrective action for <name>, a team member. she is under performance for september. she already received a verbal
 * warning and coaching on 9/8/2026, 9/15/2026 and 9/25/2026. no payroll deduction applies. today's date is fine."
 * With STEP_DATE_NOT_INCIDENT on, every date was a step's, so no incident date was left and the card kept the first
 * date `extractFormDate` read (9/15, a coaching). On: when step dates are all the dates there are, the form is dated
 * today (`forms/incident-dates.ts` decideFormDate). Off, as before.
 */
export function stepDatesNotFormDateEnabled(): boolean {
  return envFlag("STEP_DATES_NOT_FORM_DATE_ENABLED");
}

/**
 * STEP_SHORTHAND_OWN_DATE_ENABLED (QA's prod-env reading, 10 Nov 2026, D2; default off; same flag in both apps). With
 * production's flags, "<name> - CA - written - no call no show to manager meeting 10/13/26 - payroll deduction no - prior
 * coaching 7/1/26" was dated today: the message is one sentence (no full stop), CA_SHORTCUT_WORDS' shorthand matched
 * "coaching 7/1", and `stepSentenceDates` then set aside EVERY date in that sentence, 10/13/26 included, so
 * STEP_DATES_NOT_FORM_DATE fell back to today. On: when only the shorthand marks a sentence, only the dates the
 * shorthand names are a step's. Off, as before.
 */
export function stepShorthandOwnDateEnabled(): boolean {
  return envFlag("STEP_SHORTHAND_OWN_DATE_ENABLED");
}

/**
 * ISSUE_AFTER_REQUEST_REASON_ENABLED (QA's round-5 Bubbles check, 8 Nov 2026; default off). "I need a corrective
 * action for under performance. <A> was below on …" printed "Issue: under performance" — the request's reason, and
 * the account was lost; "… made for under performance. <A> was below on …" printed the whole message. With this flag
 * on, a request whose for-clause (after "made / done / written up …" too) is only a sales reason gives no Issue of
 * its own, and that request sentence is no account: the account sentence after it is the Issue. Alone, the reason
 * stays the Issue (`forms/incident-issue.ts`). Ships only with CA_SALES_POLICY_ENABLED (live in both apps): without
 * it no reason reads as a sales one, and this flag changes nothing. Off, as before.
 */
export function issueAfterRequestReasonEnabled(): boolean {
  return envFlag("ISSUE_AFTER_REQUEST_REASON_ENABLED");
}

/**
 * PRIOR_STEP_DATE_LIST_ENABLED (QA round 5, 8 Nov 2026; same flag in both apps; default off). "she already received a
 * verbal warning and coaching on 9/8/2026, 9/15/2026 and 9/25/2026" listed only "Coaching — 09/08/2026". On: a step
 * told with a list of dates is one row per date, and a step named just before it with "and" is listed with no date,
 * since the manager tied no date to it (`forms/prior-actions.ts`). Off, as before.
 */
export function priorStepDateListEnabled(): boolean {
  return envFlag("PRIOR_STEP_DATE_LIST_ENABLED");
}

/**
 * The turn that asked for the form stays in the bounded manager window when
 * later turns push it out (the coordinator's replays R6/R7, 5 Nov 2026; see
 * `forms/bounded-context.ts`). The window is computed on the server (the
 * card) and in the browser (the draft), so there are two variables:
 * REQUEST_KEPT_IN_WINDOW_ENABLED for the server and
 * NEXT_PUBLIC_REQUEST_KEPT_IN_WINDOW_ENABLED for the browser. FLIP BOTH
 * TOGETHER: with one on and the other off the card and the draft read
 * different turns. NEXT_PUBLIC_ is inlined at build time, so a flip needs a
 * redeploy. Off, the window is exactly as before.
 */
export function requestKeptInWindowEnabled(): boolean {
  if (typeof window === "undefined") return envFlag("REQUEST_KEPT_IN_WINDOW_ENABLED");
  const inlined = process.env.NEXT_PUBLIC_REQUEST_KEPT_IN_WINDOW_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * TAKE_OFF_STAYS_CARD_ENABLED (QA, 8 Nov 2026, relayed by coding 5; default off). With a card open, "take the
 * attendance policy off the form" (a Coaching card) and "take the policy off" (any card) were answered as policy
 * questions with no card, so PROPOSAL_POLICY_SET_ASIDE could not take the policy off. With this flag on, a turn on an
 * open card that only takes a policy off is a card turn: never a question, and the card is proposed again from the
 * manager's last turn (`ai/take-off-stays-card.ts`). Off, as before.
 */
export function takeOffStaysCardEnabled(): boolean {
  return envFlag("TAKE_OFF_STAYS_CARD_ENABLED");
}

/**
 * FORM_DATE_SAID_SETTLES_ENABLED (coding 5, port from the sibling app; QA, 8 Nov 2026; same flag in both apps; default
 * off). "… make the date for 10/14/26." on a card about a meeting missed on 10/10/26 left the card's Date unset and
 * asked "You mentioned more than one date (10/10, 10/14)". On: a date the manager says the form takes ("make / set /
 * change the date to …", "date it …", "the date should be …") is the form's Date, and the question is not asked
 * (`forms/form-date-said.ts`, `forms/incident-dates.ts` decideFormDate). Off, as before.
 */
export function formDateSaidSettlesEnabled(): boolean {
  return envFlag("FORM_DATE_SAID_SETTLES_ENABLED");
}

/**
 * STEP_B_ADD_UNDER_OBSERVED_ENABLED (coding 5; QA's live draft test, Ask Bubbles production, 8 Nov 2026; same flag in
 * both apps; default off). "add to the details that she was reminded about the meeting twice" was appended after
 * "Going Forward" on a Details of Coaching written in sections. On: the one writer puts added text at the end of the
 * Observed section, for an "add" and for a whole-text write that is the old text with new lines after its last
 * section (`forms/outline-sections.ts`, `forms/form-write.ts`). Off, as before.
 */
export function stepBAddUnderObservedEnabled(): boolean {
  return envFlag("STEP_B_ADD_UNDER_OBSERVED_ENABLED");
}

/**
 * STEP_B_SECTION_SPACING_ENABLED (coding 5; QA's live draft test, 8 Nov 2026; same flag in both apps; default off).
 * After an edit, the blank lines between Observed / Expectation / Going Forward became single newlines. On: a write
 * of a field that had them keeps one blank line before each section heading (`forms/outline-sections.ts`). Off, as
 * before.
 */
export function stepBSectionSpacingEnabled(): boolean {
  return envFlag("STEP_B_SECTION_SPACING_ENABLED");
}

/**
 * STEP_B_REPLY_KEEPS_LINES_ENABLED (coding 5; QA's live draft test, 8 Nov 2026; same flag in both apps; default off).
 * Step B's reply quoted a multi-line field on one line joined with "; " ("Observed:; … ; Expectation:; …"). On: it
 * is quoted line by line, as the form shows it (`forms/form-diff-reply.ts` replyFromDiff). Off, as before.
 */
export function stepBReplyKeepsLinesEnabled(): boolean {
  return envFlag("STEP_B_REPLY_KEEPS_LINES_ENABLED");
}

/**
 * CONDUCT_INCIDENT_CITES_PAGE_ENABLED (coding 5, port from the sibling app; QA's live tester there, 8 Nov 2026, the
 * managers' Woven wordings; here too; same flag in both apps; default off). "create a verbal corrective action for <A>
 * for missing the 10-15-26 woven deadline" got "Policy: this reads as Standards of Conduct …" with no section or page;
 * "… a verbal due to not completing her woven courses by the deadline" got no Policy line at all. On: "not completing
 * / not finishing <task>" is unfinished assigned work (`forms/ca-policy.ts`), and the card keeps its "Standards of
 * Conduct Policy, JBA Policy Manual p.N" line: REPLY_MATCHES_CARD's one-policy rule read "this reads as **Standards of
 * Conduct**" as another heading and dropped it (`ai/reply-matches-card.ts`). Off, as before.
 */
export function conductIncidentCitesPageEnabled(): boolean {
  return envFlag("CONDUCT_INCIDENT_CITES_PAGE_ENABLED");
}

/**
 * REOPEN_NOT_OPEN_FORM_ENABLED (QA's round-4 gate in the sibling app, 8 Nov 2026; default off; same flag in both apps).
 * With REOPEN_BY_ANY_OPEN_VERB on, "I need the CA for the Must see behaviors … Make it in the format that I explained
 * above" with that CA open was answered "… is still a draft, so it's open to edit." with no edit ("see" read as a show
 * verb). With this flag on, a reopen of the form already open whose verb is not the request at the start of the turn
 * steps aside (`forms/chat-reopen.ts`); "show me the draft" still shows it. Off, as before.
 */
export function reopenNotOpenFormEnabled(): boolean {
  return envFlag("REOPEN_NOT_OPEN_FORM_ENABLED");
}

/**
 * REQUEST_FROM_NAMES_EMPLOYEE_ENABLED (coding 5; QA, 8 Nov 2026; this app only, see docs/parity-log; default off).
 * "Please create another corrective action from <A>. This would be a verbal …" ("from" typed for "for") named nobody,
 * and the card asked who. On: "<form> from <name>" reads as "<form> for <name>" (`forms/template-intent.ts`
 * canonicalShorthand), never before a word that cannot start a name. Off, as before.
 */
export function requestFromNamesEmployeeEnabled(): boolean {
  return envFlag("REQUEST_FROM_NAMES_EMPLOYEE_ENABLED");
}

/**
 * STEP_B_MAKE_IT_ABOUT_ACCOUNT_ENABLED (coding 5; QA's live draft test, Ask Bubbles production, 8 Nov 2026; same flag
 * in both apps; default off). On a saved Coaching draft, "I need you to make it about showing up late" answered
 * "Changed Other to 'Showing up late'": the live reader set only the Other topic, so Details of Coaching stayed about
 * the missed meeting. Active only with FORM_PATCH_READER_FIXES_ENABLED. On: the reader is told the account is the
 * form's Details / Observation, never the topic (a line added after the approved prompt, `forms/form-patch-
 * prompt.ts`), and a "make it about <X>" turn whose patch does not set the account goes to the old path before
 * anything is written, where EDIT_MAKE_IT_ABOUT's revision rewrites it (`forms/form-patch-turn.ts`). Off, as before.
 */
export function stepBMakeItAboutAccountEnabled(): boolean {
  return envFlag("STEP_B_MAKE_IT_ABOUT_ACCOUNT_ENABLED") && formPatchReaderFixesEnabled();
}

/**
 * COPY_OPEN_FORM_FOR_PERSON_ENABLED (QA, 8 Nov 2026; default off). With <A>'s Coaching Form open, "copy this form for
 * <B>" made no card: the answering model replied and the card stayed A's. With this flag on, a same-form copy request
 * naming one roster person other than the open form's is read as that person's request for the open template, the
 * open draft set aside for the turn (`forms/copy-open-form-for.ts`); Create copies A's form as before. Off, as before.
 */
export function copyOpenFormForPersonEnabled(): boolean {
  return envFlag("COPY_OPEN_FORM_FOR_PERSON_ENABLED");
}

/**
 * LIST_POLICY_IS_EDIT_ENABLED (QA, 8 Nov 2026; default off; works with EDIT_POLICY_ASK_ENABLED; same flag in both
 * apps). With a form open, a turn that was only "please list the policy" read as a question and was answered as a
 * general policy question, so EDIT_POLICY_ASK never saw it. With this flag on, such a turn is not a question and the
 * edit path takes it (`ai/list-policy-ask.ts`); "what policy covers lateness?" is still a question. Off, as before.
 */
export function listPolicyIsEditEnabled(): boolean {
  return envFlag("LIST_POLICY_IS_EDIT_ENABLED");
}

/**
 * COACHING_CARD_POLICY_ENABLED (coding 5; QA's live test, Ask Bubbles production, 8 Nov 2026; port of the sibling app's
 * card citation; default off). "my employee <A> was late on 10-20-26, create a coaching form" gave a Coaching card with
 * no policy line; the sibling app's card cites "Attendance Policy, JBA Policy Manual p.14". On: a Coaching or Follow-Up
 * Coaching card that cites no manual line yet cites the sections its account points at, with the page the manual
 * prints (`forms/coaching-card-policy.ts`, called on the forms path's answer by `ai/coaching-card-policy-answer.ts`).
 * Off, as before.
 */
export function coachingCardPolicyEnabled(): boolean {
  return envFlag("COACHING_CARD_POLICY_ENABLED");
}

/**
 * ACCOUNT_VERB_NOT_A_NAME_ENABLED (ported from the sibling app, QA round 5, sf-s38, 8 Nov 2026; same flag in both apps;
 * default off). "make me CA for <first name> failing to complete shifts" made the card for "<First> Failing". On, with
 * NOT_A_NAME_GUARD: a verb that opens the account ("failing", "missing", "not", "being", …) is never part of a name
 * (`forms/not-a-name.ts`). Off, as before.
 */
export function accountVerbNotANameEnabled(): boolean {
  return envFlag("ACCOUNT_VERB_NOT_A_NAME_ENABLED");
}

/**
 * OUT_OF_DATE_IS_THE_PROPOSAL_ENABLED (ported from the sibling app, QA round 5, sf-s38, 8 Nov 2026; default off).
 * After Create refused a card as "This proposal is out of date: …", "what does out of date mean" was answered from the
 * knowledge base. On: a question about "out of date" in a chat with a proposal card is answered about that card, with
 * no retrieval (`ai/out-of-date-is-the-proposal.ts`). Off, as before.
 */
export function outOfDateIsTheProposalEnabled(): boolean {
  return envFlag("OUT_OF_DATE_IS_THE_PROPOSAL_ENABLED");
}

/**
 * FINAL_REPLY_MARKER_GUARD_ENABLED (ported from the sibling app: QA's live tester there after round 4, 8 Nov 2026; default off; SOURCE_NOTE_GUARD is live here too). With
 * SOURCE_NOTE_GUARD on, a Corrective Action turn answered on the form path ("I need a corrective action for under
 * performance" → "must see behaviors", intent form|no_card) still reached the manager with "…their eyewear [S4][S3]."
 * and "…not an employee name [S1][S2]." — the guard never ran on that answer — and the bare-marker step itself left the
 * first of two side-by-side tags, or a tag followed by a dash ("…context [S1]- don't cover it.", coding 4's sf-s38).
 * With this flag on: the chat route runs the bare-marker step once more on the final reply, as the very last step on
 * every exit, whatever path made it; and the step takes a run of tags side by side as one, a dash after it no bar
 * (`ai/source-note.ts`). Off, as before.
 */
export function finalReplyMarkerGuardEnabled(): boolean {
  return envFlag("FINAL_REPLY_MARKER_GUARD_ENABLED");
}

/**
 * STEP_B_DATE_SAID_ENABLED (coding 5; QA's live test, Ask Bubbles production, 8 Nov 2026; same flag in both apps;
 * default off). On a saved draft, "I need you to make it about showing up late and please list the policy make the
 * date for 10/14/26" set the topic and the policy, and the Date stayed 10/10 with nothing said: Step B's reader is
 * never offered the form's Date. On: a date the manager says the form takes (`forms/form-date-said.ts`) is written on
 * Step B's path as their own statement, after the reader's edits, and the reply says "Changed Date to …"
 * (`forms/form-patch-turn.ts`). Off, as before.
 */
export function stepBDateSaidEnabled(): boolean {
  return envFlag("STEP_B_DATE_SAID_ENABLED");
}

/**
 * FORM_RECORDS_NO_JUDGEMENT_ENABLED (coding 5; QA's live test, Ask Bubbles, 8 Nov 2026; same flag in both apps; default
 * off). Listing someone's forms added "a notable number of Corrective Actions in under two weeks for one person" and
 * "worth reviewing … before deciding what comes next". On: the Forms Register block tells the model to list each form
 * with its date and status only, and `withoutRecordJudgement` drops such sentences from a records answer
 * (`forms/chat-form-records.ts`). Off, as before.
 */
export function formRecordsNoJudgementEnabled(): boolean {
  return envFlag("FORM_RECORDS_NO_JUDGEMENT_ENABLED");
}

/**
 * SIGNED_STEP_NOT_A_REQUEST_ENABLED (QA's Bubbles live tester, round 4, 8 Nov 2026; same flag in both apps; default
 * off). "… <A> has signed a coaching document for being late on 10/14/26. …" beside a CA request made a second,
 * Coaching Form card. On: a clause that tells a step already signed, given or received, and asks for nothing, is no
 * form request (`forms/form-requests.ts`); it stays the CA's Prior actions. Off, as before.
 */
export function signedStepNotARequestEnabled(): boolean {
  return envFlag("SIGNED_STEP_NOT_A_REQUEST_ENABLED");
}

/**
 * CREATE_COMMAND_POINTS_TO_CARD_ENABLED (QA's sf-s38, 8 Nov 2026; default off; same flag in both apps). With only a card
 * open, "create it" was answered as a policy question with no card. With this flag on, the card is kept and one line
 * says to press **Create draft** on it (`ai/card-meta-turn.ts`). Off, as before.
 */
export function createCommandPointsToCardEnabled(): boolean {
  return envFlag("CREATE_COMMAND_POINTS_TO_CARD_ENABLED");
}

/**
 * CARD_COMPLAINT_NOT_ACCOUNT_ENABLED (QA's sf-s38, 8 Nov 2026; default off; same flag in both apps). "this proposal is out
 * od fate" with a card open was answered as a policy question with no card. With this flag on, the card is kept with its
 * account and the reply asks what to change (`ai/card-meta-turn.ts`). Off, as before.
 */
export function cardComplaintNotAccountEnabled(): boolean {
  return envFlag("CARD_COMPLAINT_NOT_ACCOUNT_ENABLED");
}

/**
 * PROPOSAL_NAME_CORRECTION_ENABLED (QA, round 5, 8 Nov 2026; default off; reads with NAME_CORRECTION_WORDS_ENABLED,
 * live). On a card not yet created, "fix her last name <surname>" (and "her last name is …", "it's spelled …") was
 * not applied: the card kept the old name and the reply said nothing had changed. With this flag on, the turn is
 * read as "change her name to <the name>" against the card's employee, and the roster decides as for any typed name
 * (`forms/proposal-name-correction.ts`, called from the chat route). Off, as before.
 */
export function proposalNameCorrectionEnabled(): boolean {
  return envFlag("PROPOSAL_NAME_CORRECTION_ENABLED");
}

/**
 * ACCOUNT_PLACE_LEAD_ENABLED (QA's Bubbles round-5 final gate, 8 Nov 2026; same flag in both apps; default off). With
 * SALES_OBSERVATION_ACCOUNT, "create a written CA for <name> at <store> for missing the 10-15-26 woven deadline" made
 * the Issue "at <store> for missing …". On: once the request is cut, a named place ("at <Place>") that opens what is left, and the request's
 * "for" after it, go (`forms/ca-policy.ts` observationAccount). Off, as before.
 */
export function accountPlaceLeadEnabled(): boolean {
  return envFlag("ACCOUNT_PLACE_LEAD_ENABLED");
}

// coding 2: KEPT_REQUEST_SAME_FORM
/**
 * KEPT_REQUEST_SAME_FORM_ENABLED / NEXT_PUBLIC_KEPT_REQUEST_SAME_FORM_ENABLED (QA's round-6 item, 8 Nov 2026; default
 * off; only with REQUEST_KEPT_IN_WINDOW). "Create a Coaching Form from this conversation", asked well after "create
 * corrective action for <A> for Late Opening …", kept that Corrective Action request in the window, so the Coaching
 * card read <A> from the window and no longer said "I took <A> from earlier in this conversation — if this form is for
 * somebody else, tell me who." With this flag on, an earlier request is kept only when the current turn asks for the
 * same form or for none; a turn that asks for a different form keeps the window as it was without the flag, so the
 * person is carried from earlier turns with its notice (`forms/bounded-context.ts`). Same pair as
 * REQUEST_KEPT_IN_WINDOW: the server (the card) and the browser (the draft) read the window, so FLIP BOTH TOGETHER.
 * Off, as before.
 */
export function keptRequestSameFormEnabled(): boolean {
  if (typeof window === "undefined") return envFlag("KEPT_REQUEST_SAME_FORM_ENABLED");
  const inlined = process.env.NEXT_PUBLIC_KEPT_REQUEST_SAME_FORM_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

// coding 2: CARRIED_PERSON_NOTICE
/**
 * CARRIED_PERSON_NOTICE_ENABLED (QA's round-6 item, 8 Nov 2026; default off; same flag in both apps). On the route,
 * production's INTENT_EXTRACTION, SLOT_RETENTION and REQUEST_KEPT_IN_WINDOW each made a card that carried a person from
 * earlier turns drop "I took <A> from earlier in this conversation — if this form is for somebody else, tell me who."
 * With this flag on, a performance-form card whose person is not named in the manager's own last six turns, but is
 * named before them, says so (`ai/carried-person-notice.ts`, one server-ask.ts step). Off, as before.
 */
export function carriedPersonNoticeEnabled(): boolean {
  return envFlag("CARRIED_PERSON_NOTICE_ENABLED");
}

/**
 * FIRST_NAME_ANSWER_KEEPS_ACCOUNT_ENABLED (ported from the sibling app: QA's live test there, 8 Nov 2026; default off; same flag in both apps).
 * "make me CA for <first name> failing to complete shifts" → "Is this for **<full name>**?" → "make me CA for <full
 * name> failing to complete shifts 11/7 and 11/8" (or "<full name> 11/7 and 11/8") lost the dates: an answer that
 * named the person in full was read as the name alone. With this flag on, what the answer says besides the name is
 * kept (`ai/first-name-suggest.ts`). Off, as before.
 */
export function firstNameAnswerKeepsAccountEnabled(): boolean {
  return envFlag("FIRST_NAME_ANSWER_KEEPS_ACCOUNT_ENABLED");
}

/**
 * SHIFT_ACCOUNT_IS_INCIDENT_ENABLED (ported from the sibling app: QA's live test there, 8 Nov 2026; default off; same flag in both apps). "make me CA
 * for <name> not showing up to her shifts on 11/7 and 11/8" had no Observation: a shift not shown up to, not completed
 * or missed, told with no subject and no "for", was read as the request alone. With this flag on it is an account
 * (`forms/corrective-action-intake.ts` describesIncident). Off, as before.
 */
export function shiftAccountIsIncidentEnabled(): boolean {
  return envFlag("SHIFT_ACCOUNT_IS_INCIDENT_ENABLED");
}

/**
 * WORK_AREA_ABSENCE_CITES_CONDUCT_ENABLED (Pau's decision, 9 Nov 2026, via QA; default off; same flag in both apps).
 * "leaving the front desk unattended" (the desk, register, counter, work area or floor left unattended during the shift)
 * cites the Standards of Conduct line "Unauthorized absence from the work area during the workday", never Attendance, and
 * only it, whatever else the account says (`forms/specific-policy-topics.ts`). Off, as before.
 */
export function workAreaAbsenceCitesConductEnabled(): boolean {
  return envFlag("WORK_AREA_ABSENCE_CITES_CONDUCT_ENABLED");
}

/**
 * MADE_ABOUT_ALL_OR_NOTHING_ENABLED (QA's live round-7 test, Ask Bubbles, 9 Nov 2026; default off). "make it about leaving
 * the front desk unattended on 11/6/26" on a saved Coaching draft rewrote Details and left Other and the Date: the reader
 * read no this-form edit, the turn went to the old path, and its revision was let drop the old date. With the flag on, the
 * old path may drop it only while Step B writes the Date and the topic with the account, and Step B reads the topic from
 * the manager's words when the reader read none (`forms/form-patch-turn.ts`, `forms/form-write.ts`). Off, as before.
 */
export function madeAboutAllOrNothingEnabled(): boolean {
  return envFlag("MADE_ABOUT_ALL_OR_NOTHING_ENABLED");
}

/**
 * MADE_ABOUT_UNDATED_TOGETHER_ENABLED (QA's Sunny round-11 gate, 9 Nov 2026; default off; same flag in both apps). "I need
 * you to make it about showing up late" (no date) on a saved Coaching draft rewrote Details and left Other on the old
 * topic. An undated made-about turn changes the account and the topic together, or neither; the Date stays, and the reply
 * says so (`forms/form-patch-turn.ts`). Off, as before.
 */
export function madeAboutUndatedTogetherEnabled(): boolean {
  return envFlag("MADE_ABOUT_UNDATED_TOGETHER_ENABLED");
}

/**
 * MADE_ABOUT_READER_ACCOUNT_ENABLED (QA's live Bubbles round-9 test, 9 Nov 2026; default off; same flag in both apps).
 * "make it about leaving the front desk unattended on 11/6/26" on a saved Coaching draft changed Other and Details and
 * left the Date: the reader set Details itself (the new incident added under the old one), so the made-about path that
 * writes the Date never ran. With the flag on, a dated made-about turn's own account edit from the reader is set aside, and
 * the account is rewritten with the Date and the topic, all or nothing (`forms/form-patch-turn.ts`). Off, as before.
 */
export function madeAboutReaderAccountEnabled(): boolean {
  return envFlag("MADE_ABOUT_READER_ACCOUNT_ENABLED");
}

/**
 * MAKE_THAT_UPDATE_ACCOUNT_ENABLED (coding 6, 10 Nov 2026; default off; a manager's production wording relayed 5 Nov
 * 2026, no fix flag until QA's audit of 10 Nov): on the open coaching draft, after her account, "i don't see the
 * details updated in the draft card. Do i need to copy and paste it? or should it be automatically updating?" and
 * then "make that update" wrote nothing: the reply before it printed nothing to add. On, that "make that update" is
 * read by every reader of the open draft (Step B's patch reading included) as "make that update: <her latest account
 * of the employee>" (`forms/form-content-turn.ts`). Off, as before.
 */
export function makeThatUpdateAccountEnabled(): boolean {
  return envFlag("MAKE_THAT_UPDATE_ACCOUNT_ENABLED");
}

/**
 * MADE_ABOUT_REWRITE_FINISHES_ENABLED (ported from the sibling app: QA's live round-13 test there, 9 Nov 2026; default
 * off; same flag in both apps). On a saved Coaching draft, "make it about leaving the front desk unattended on 11/6/26"
 * ran the made-about revision (Details rewritten), then the reader's own edits were refused, the turn left the patch
 * path, and the old path's revision ran a second time: "Updated … Details of Coaching", Other and the Date stayed.
 * With the flag on, once the account is rewritten the turn always finishes there: a refused reader patch falls back to
 * the topic read from the manager's words, the Date is still written, and an error after the rewrite answers from what
 * was saved. Off, as before.
 */
export function madeAboutRewriteFinishesEnabled(): boolean {
  return envFlag("MADE_ABOUT_REWRITE_FINISHES_ENABLED");
}

/**
 * POSITION_ANSWER_NOT_A_SENTENCE_ENABLED (coding 6; QA's live Bubbles 17w test, 13 Nov 2026; default off). With the
 * position question open, "she gets a verbal warning" became the card's Position ("She Gets A Verbal Warning"). On, a
 * reply that is a sentence about her, or names a level, warning, earlier step or payment, is never a position answer
 * (`forms/employee-position.ts`). Off, as before.
 */
export function positionAnswerNotASentenceEnabled(): boolean {
  return envFlag("POSITION_ANSWER_NOT_A_SENTENCE_ENABLED");
}

/**
 * MADE_ABOUT_EMPTY_PATCH_ANSWERS_SAVED_ENABLED (coding 6; QA's live 17u test, Ask Bubbles production, 13 Nov 2026;
 * default off). On a saved CA draft, "make it about her phone use instead, she was on her phone the whole shift" rewrote
 * the observation by the old path's revision, then had nothing else to write (a CA has no Other topic, no date was said)
 * and handed the turn on: the route ran the revision a second time, which found the new account already saved and
 * replied "I haven't changed the Corrective Action Form … everything on it is as it was." With the flag on, a turn whose
 * account was rewritten answers from the saved form ("Changed Observation of Offense …"). Off, as before.
 */
export function madeAboutEmptyPatchAnswersSavedEnabled(): boolean {
  return envFlag("MADE_ABOUT_EMPTY_PATCH_ANSWERS_SAVED_ENABLED");
}

/**
 * ADD_ALREADY_ON_FORM_SAYS_SO_ENABLED (coding 6; QA's live 17u test, item 5, 13 Nov 2026; default off). "add that she was
 * on the phone for the entire shift" on a draft that already says it got the old path's generic "I haven't changed the
 * Corrective Action Form … everything on it is as it was." With the flag on, an add whose words are all on the saved form
 * and that changed nothing says the form already says that (`forms/add-already-on-form.ts`). Off, as before.
 */
export function addAlreadyOnFormSaysSoEnabled(): boolean {
  return envFlag("ADD_ALREADY_ON_FORM_SAYS_SO_ENABLED");
}

/**
 * COACHING_OBSERVED_SAVED_ENABLED (coding 6, 10 Nov 2026; default off; QA's
 * P12, live in both apps). "make me a coaching form for <name> not hitting
 * October numbers" → Create saved Details of Coaching with no "Observed:", or
 * an empty one. On: a coaching narrative about to be saved with text but no
 * heading gets "Observed:" over it; one with no Observed text gets
 * "Observed:" first, with the manager's own words. An Observed with text is
 * left as it is. See `forms/coaching-observed-saved.ts`. Off, as before.
 */
export function coachingObservedSavedEnabled(): boolean {
  return envFlag("COACHING_OBSERVED_SAVED_ENABLED");
}

/**
 * MADE_ABOUT_TOPIC_EVIDENCE_ENABLED (QA's live Bubbles round 13, 9 Nov 2026; default off; same flag in both apps). "make it
 * about being late on 11/5/26" left Other on the old topic: the topic read from the manager's words ("Being late") came
 * with "being late" as its evidence, two words, under the reducer's floor, so it was refused. With the flag on, its
 * evidence is the whole made-about clause the manager wrote (`forms/form-patch-turn.ts`). Off, as before.
 */
export function madeAboutTopicEvidenceEnabled(): boolean {
  return envFlag("MADE_ABOUT_TOPIC_EVIDENCE_ENABLED");
}

/**
 * FORM_DATE_SAID_ALONE_ENABLED (QA's live Bubbles round 13, 9 Nov 2026; default off; same flag in both apps). "make the date
 * 11/7/26" as the first edit of a fresh draft answered "I haven't changed …": the reader did not read the turn as this
 * form's. With the flag on, a turn that says the date the form takes (STEP_B_DATE_SAID's reading) is this form's, and
 * the Date is written (`forms/form-patch-turn.ts`). Off, as before.
 */
export function formDateSaidAloneEnabled(): boolean {
  return envFlag("FORM_DATE_SAID_ALONE_ENABLED");
}

/**
 * TEMPLATE_OUTLINE_FIELDS_ENABLED (coding 6, 10 Nov 2026; default off; Pau
 * via QA, sf-s21, 5 Nov 2026; port from the sibling app). With Wynne's Corrective Action created, the
 * manager pasted another employee's CA ("Observation of Offense: … Action
 * Plan: …") and asked "No this should be the same out line but with wynnes
 * info i told you in the first chat": the revision was scoped to the
 * Observation only, so the template's Action Plan was dropped (the CA's plan
 * is changed only when the request names it), and the next ask was answered
 * "I haven't changed the Corrective Action Form". On: a request for a pasted
 * template's outline ("the same outline", "in the format of / that …",
 * "look exactly the same as") is handed to the revision naming every field
 * the template heads, so it may write them all; and "Must See Behaviors and
 * not the standard of conduct" on a form citing Standards of Conduct is
 * answered with why it stays (the manual has no Must See Behaviors section;
 * QA's ruling). See `forms/template-outline.ts`. Off, as before.
 */
export function templateOutlineFieldsEnabled(): boolean {
  return envFlag("TEMPLATE_OUTLINE_FIELDS_ENABLED");
}

/**
 * PASTED_OUTLINE_TO_OPEN_DRAFT_ENABLED (coding 6, 10 Nov 2026; default off; QA's Sunny round-23 live test of Pau's
 * sf-s21, conv_mwb21a4z2rxf5y1): with <A>'s Corrective Action draft open, a pasted Corrective Action of <B>
 * ("Observation of Offense: … Action Plan: …") was read as a new request for <B> ("Is this for <B>?"), so a new card
 * covered the draft and the outline was never saved on it (TEMPLATE_OUTLINE_FIELDS only reads the open draft). On, a
 * turn with two or more of the open draft's field labels as headings goes to that draft as its outline, with the
 * draft's own facts (`forms/open-draft-turn.ts`). Off, as before.
 */
export function pastedOutlineToOpenDraftEnabled(): boolean {
  return envFlag("PASTED_OUTLINE_TO_OPEN_DRAFT_ENABLED");
}

/**
 * PASTED_REVIEW_NOT_ACCOUNT_ENABLED (coding 6, 10 Nov 2026; default off; Pau via
 * QA, sf-s22, 5 Nov 2026; port from the sibling app). "Use this to make it: Please make the following
 * edits and resubmit: 1. **Kit Coaching Document:** … signed by <C> …" — a
 * reviewer's notes on another employee's form, pasted to show the format —
 * turned the Corrective Action card into a Coaching Form, put <C>'s notes in
 * the Observation and their signing date on the card. On: a pasted review
 * ("Please make the following edits …", or a numbered list of "**Heading:**"
 * items) is read only for the manager's own words before it, in this turn and
 * the earlier ones, and the draft's account leaves it out. The stored
 * messages keep it. See `ai/pasted-review.ts`. Off, as before.
 */
export function pastedReviewNotAccountEnabled(): boolean {
  return envFlag("PASTED_REVIEW_NOT_ACCOUNT_ENABLED");
}

/**
 * MADE_ABOUT_SAID_DATE_ENABLED (ported from the sibling app: QA's live round 14 there, 10 Nov 2026; default off; same flag in
 * both apps). "I need you to make it about showing up late and please list the policy make the date for 10/14/26" on a
 * saved draft already about another incident answered "I haven't changed …": the reader wrote the policy into Details,
 * its patch was refused whole, and the old path's revision would not drop the old account's date. With the flag on, such
 * a refused patch is retried by the made-about path: the account rewritten (the said date as the incident's), the reader's
 * other edits written without it, then the Date (`forms/form-patch-turn.ts`). Off, as before.
 */
export function madeAboutSaidDateEnabled(): boolean {
  return envFlag("MADE_ABOUT_SAID_DATE_ENABLED");
}

/**
 * SECTION_BREAKS_KEPT_ENABLED (ported from the sibling app: QA's live round 15 there, 10 Nov 2026; default off; same flag in
 * both apps). A saved Details of Coaching came out as one paragraph ("Observed: … Expectation: … Going Forward: …") over a
 * field written in sections: the reader returned the new account on one line. With the flag on, each heading such a value
 * runs inline starts its own paragraph again (`forms/section-breaks.ts`). Off, as before.
 */
export function sectionBreaksKeptEnabled(): boolean {
  return envFlag("SECTION_BREAKS_KEPT_ENABLED");
}

/**
 * ADD_NOT_REPEATED_ENABLED (QA's live Bubbles round 15, 10 Nov 2026; default off; same flag in both apps). After "make it
 * about being late on 11/5/26", "add that she was reminded of the policy" saved the whole Observed/Expectation/Going
 * Forward block twice, then the new line: the reader returned the field's text (on one line) and the new sentence as an
 * "add". With the flag on, an "add" that repeats the field's text word for word adds only what follows it
 * (`forms/added-tail.ts`). Off, as before.
 */
export function addNotRepeatedEnabled(): boolean {
  return envFlag("ADD_NOT_REPEATED_ENABLED");
}

/**
 * MADE_FOR_IS_MADE_ABOUT_ENABLED (ported from the sibling app: QA's live round 20 there, 10 Nov 2026; default off; same flag
 * in both apps). "can you make it for missing out monthly meeting" on a saved Coaching draft in sections was refused there.
 * Here POLITE_ABOUT_STAYS_CARD already reads "make it for <X>" as a made-about; with this flag on too, a "for" turn keeps
 * its reader's own account, and the made-about path's revision is given the sentence as "make it about <X>"
 * (`ai/make-it-about.ts`, `forms/form-patch-turn.ts`). Off, as before.
 */
export function madeForIsMadeAboutEnabled(): boolean {
  return envFlag("MADE_FOR_IS_MADE_ABOUT_ENABLED");
}

/**
 * GUEST_ATTITUDE_CONDUCT_ENABLED (coding 6, 10 Nov 2026; default off; port; Pau's
 * sf-b5, the overnight scan of 4 Nov 2026). "The customer said she was giving
 * her an attitude when she brought up that the register was charging …" cited
 * no policy: the rude-to-a-guest reading (Standards of Conduct, page 12, as
 * Pau confirmed) needs "rude / attitude … to / at / with … a guest", and here
 * the customer comes first. On: a sentence in which a guest, customer or
 * client says the employee was giving / gave / had an attitude is that same
 * reading (`forms/specific-policy-topics.ts`). Off, as before.
 */
export function guestAttitudeConductEnabled(): boolean {
  return envFlag("GUEST_ATTITUDE_CONDUCT_ENABLED");
}

/**
 * ADD_NOT_REPEATED_SENTENCES_ENABLED (QA's live Bubbles r15b, 10 Nov 2026; default off; same flag in both apps). With
 * ADD_NOT_REPEATED on, "add that she was also on her phone" on a sectioned CA Observation saved the late sentence twice:
 * the reader's add repeated the field's FIRST sentence and heading, not the whole field. With this flag on too, an add's
 * leading sentences the field already holds word for word are dropped as well (`forms/added-tail.ts`). Off, as before.
 */
export function addNotRepeatedSentencesEnabled(): boolean {
  return envFlag("ADD_NOT_REPEATED_SENTENCES_ENABLED");
}

/**
 * NOT_FOLLOWING_IS_VIOLATION_ENABLED (QA's live Bubbles report, 10 Nov 2026; default off; same flag in both apps). "make it about not
 * following the dress code" was read as no policy named, so no Dress Code reference was written. With the flag on, "not
 * following / not wearing / not meeting / failed to follow <policy topic>" names that policy as broken (`forms/ca-policy.ts`,
 * NOT_FOLLOWING_BEFORE). Off, as before.
 */
export function notFollowingIsViolationEnabled(): boolean {
  return envFlag("NOT_FOLLOWING_IS_VIOLATION_ENABLED");
}

/**
 * SAME_REQUEST_OTHER_PERSON_ENABLED (coding 6, 10 Nov 2026; default off). With
 * <A>'s card on screen or <A>'s form just created, "Can you do the same thing
 * for <B> but switch it to a written" and "also make a coaching form for <B>"
 * gave <A>'s card back (the request sentence in <A>'s Observation, or a
 * Coaching card for <A>). On: a short turn of that shape naming one roster
 * person other than the card's subject is answered as a new request for that
 * person — <A>'s request with <A>'s name swapped for <B>'s and the level
 * switched ("the same thing"), or a plain request for the named form ("also
 * make") — without <A>'s card, open form or turns. <A>'s card and form are
 * never written. See `forms/same-request-other-person.ts`. Off, as before.
 */
export function sameRequestOtherPersonEnabled(): boolean {
  return envFlag("SAME_REQUEST_OTHER_PERSON_ENABLED");
}

/**
 * CHAT_STAGE_TIMINGS_ENABLED (ported from the sibling app; QA, 9 Nov 2026; default off; same flag in both apps). Each
 * awaited step of a chat turn before the answering model (intent extraction, the form paths, entities, the query
 * rewrite, retrieval, the reads, the briefing, the memory, context, data and grounding loads) is timed into
 * `chat_traces.slots.stages`: names and milliseconds only (`ai/chat-stage-timings.ts`). Changes nothing the manager
 * sees. Off, as before.
 */
export function chatStageTimingsEnabled(): boolean {
  return envFlag("CHAT_STAGE_TIMINGS_ENABLED");
}

/**
 * CHAT_PARALLEL_LOADS_ENABLED (ported from the sibling app; QA, 9 Nov 2026, port deferred until this app's stage timings;
 * the owner, 29 Nov 2026; default off; same flag in both apps). The chat turn's reads that need nothing more of the turn
 * (the few-shot examples, the cited-manual grounding, the Google-reviews block and the chat data block) start after the
 * turn's last early return (a pinned rule document that refuses), and the two loads that write (recalled memory, the
 * long-context summary) start right before the system prompt is built (nothing between there and their awaits can
 * throw), instead of each being awaited one after another before the answer. Each is awaited where it was with the same
 * inputs, so the prompt and the reply are the same (`ai/server-ask.ts`). Off, as before.
 */
export function chatParallelLoadsEnabled(): boolean {
  return envFlag("CHAT_PARALLEL_LOADS_ENABLED");
}

/**
 * DRAFT_WRITE_NEVER_SILENT_ENABLED (coding 6, 10 Nov 2026; default off; QA's
 * live finding, the sibling app's round 17; port). One Create in five saved only the Name and
 * Date: the drafting model ran (chat_traces: forms_draft succeeded), the
 * "left out <surname>" check saw filled Details, and the route answered 200 —
 * but nothing was saved. The one writer is all or nothing: a single refused
 * field drops every value. On: a draft write refused as a whole is retried
 * once without the refused fields; if that saves nothing either, the notice
 * says nothing was saved (and no "left out" line). Never a 200 with a silent
 * empty draft. See `forms/draft-write-never-silent.ts`. Off, as before.
 */
export function draftWriteNeverSilentEnabled(): boolean {
  return envFlag("DRAFT_WRITE_NEVER_SILENT_ENABLED");
}

/**
 * FAILURE_TO_OPEN_IS_LATE_OPENING_ENABLED (coding 6, 10 Nov 2026; default off;
 * ported from the sibling app, where a manager's "Can you make a CA for <name>
 * for failure to open on time?" was asked what happened). Here the card had
 * an empty Issue, no policy and a plan on "the applicable company policy": no
 * reader took "failure to open" as an account. On: "failure / failed to open",
 * "did not open on time", "didn't open the store" are the manual's Late
 * Opening and an account. "open the form / the drawer" is not. See
 * `forms/late-open.ts`. Off, as before.
 */
export function failureToOpenIsLateOpeningEnabled(): boolean {
  return envFlag("FAILURE_TO_OPEN_IS_LATE_OPENING_ENABLED");
}

/**
 * PAYROLL_BARE_SENTENCE_ENABLED (coding 6, 10 Nov 2026; default off; ported
 * from the sibling app, its P15). "I need a term CA for <name>. Didn't show
 * up for her opening shift. Payroll deduction." — the card still asked "Is
 * payroll deduct applicable?". On, a sentence that is only "Payroll
 * deduction." is a Yes. Read in `forms/payroll-deduct-answer.ts` (which
 * imports nothing). Off, as before.
 */
export function payrollBareSentenceEnabled(): boolean {
  return envFlag("PAYROLL_BARE_SENTENCE_ENABLED");
}

/**
 * REQUEST_ISSUE_KEPT_ENABLED (QA's live Bubbles round 17b, 10 Nov 2026, P16): "Can you make a CA for <name> for failure
 * to open on time?" carded with an empty Issue. The edit rules read the whole question as an instruction to the app,
 * so its account ("failure to open on time") was dropped and nothing was left. With the flag on, an Issue the edit
 * rules would empty is kept when the manager's turns hold no replace or add edit and the Issue itself is no
 * instruction (`ai/proposal-edit-rules.ts`). Off, as before.
 */
export function requestIssueKeptEnabled(): boolean {
  return envFlag("REQUEST_ISSUE_KEPT_ENABLED");
}

/**
 * LATE_OPENING_OWN_WORDS_ENABLED (QA's live Bubbles round 17b, 10 Nov 2026): a card citing Late Opening from an
 * account said 'from what you described ("opening late")' when the manager typed "did not show up for a scheduled
 * opening shift" or "failure to open on time". With the flag on, the quoted words are the ones the manager typed
 * that read as the late opening (`forms/late-open.ts`, `lateOpeningWords`); with none found, no quote. Off, as before.
 */
export function lateOpeningOwnWordsEnabled(): boolean {
  return envFlag("LATE_OPENING_OWN_WORDS_ENABLED");
}

/**
 * FIRST_NAME_ENOUGH_ENABLED (QA's live Bubbles round 17b, 10 Nov 2026; DRAFT_WRITE_NEVER_SILENT's note): "The draft
 * left out <surname> in Details of Coaching" while Details named the employee by first name. With the flag on, the
 * name is reported missing only when no word of it is in the account (`forms/draft-consistency.ts`). Off, as before.
 */
export function firstNameEnoughEnabled(): boolean {
  return envFlag("FIRST_NAME_ENOUGH_ENABLED");
}

/**
 * NO_SHOW_OPENING_IS_ATTENDANCE_ENABLED (QA's ruling on live round 17b, 10 Nov 2026): "did not show up for a scheduled
 * opening shift" was cited as Late Opening. A no-show to an opening shift is an absence, cited as Attendance (Pau's
 * missed-shift ruling, MISSED_SHIFT_CITES_ATTENDANCE); a Late Opening is the store opening late ("failure to open on
 * time", "opened late"). See `noShowNotLateOpening` (`forms/late-open.ts`), read by `ca-policy.ts`. Off, as before.
 */
export function noShowOpeningIsAttendanceEnabled(): boolean {
  return envFlag("NO_SHOW_OPENING_IS_ATTENDANCE_ENABLED");
}

/**
 * SAME_REQUEST_CARRIES_ACCOUNT_ENABLED (coding 6, 10 Nov 2026; default off;
 * QA's live check on the sibling app's r19; port). "create a corrective action for <A>, she was
 * late on 11/3/26" → "Can you do the same thing for <B> but make it a
 * written": <B>'s card came with no Observation of Offense live (in replay,
 * "she was late on 11/3/26 Written Warning."). On: <B>'s card from "the same
 * thing for <B>" shows <A>'s account with <B>'s name as its Observation ("<B>
 * was late on 11/3/26"), never the request lead, a pronoun for <B> or the
 * level line (`forms/same-request-other-person.ts`). Off, as before.
 */
export function sameRequestCarriesAccountEnabled(): boolean {
  return envFlag("SAME_REQUEST_CARRIES_ACCOUNT_ENABLED");
}

/**
 * SAME_REQUEST_KEEPS_EARLIER_CARD_ENABLED (coding 6, 10 Nov 2026; default
 * off; QA's live check on the sibling app's r19; port). After "Can you do the same thing for <B>
 * but make it a written", <A>'s card read "Superseded — nothing created", so
 * <A>'s form could no longer be created from this chat, though <B>'s card says
 * "The earlier card or form stays as it is." On: that card does not supersede
 * an earlier card for another person (the browser reads
 * NEXT_PUBLIC_SAME_REQUEST_KEEPS_EARLIER_CARD_ENABLED), and Create checks
 * <A>'s card against the conversation as it stood before "the same thing for
 * <B>" (`forms/same-request-other-person.ts`). Off, as before.
 */
export function sameRequestKeepsEarlierCardEnabled(): boolean {
  return envFlag("SAME_REQUEST_KEEPS_EARLIER_CARD_ENABLED");
}

/**
 * SAME_REQUEST_OFF_ROSTER_ENABLED (coding 6, 10 Nov 2026; default off; the sibling app's round-23 live test (Sunny),
 * conv_mwb1xng82tz2tyr): "Can you do the same thing for <B> but make it a written" after "create a corrective action
 * for <A>, she was late on 11/3/26", with <A> and <B> not on the directory, gave <B> a card with no Observation and
 * left <A>'s card "Superseded — nothing created": SAME_REQUEST_OTHER_PERSON read <A> and <B> from the roster only, so
 * SAME_REQUEST_CARRIES_ACCOUNT and SAME_REQUEST_KEEPS_EARLIER_CARD never ran. On, <A> is the latest card's employee
 * and <B> the one person typed after "for" when nobody on the roster is named. Off, as before.
 */
export function sameRequestOffRosterEnabled(): boolean {
  return envFlag("SAME_REQUEST_OFF_ROSTER_ENABLED");
}

/** The browser's reading of SAME_REQUEST_KEEPS_EARLIER_CARD_ENABLED (`lib/forms/proposal-continuation.ts`). */
export function sameRequestKeepsEarlierCardClientEnabled(): boolean {
  // NEXT_PUBLIC_ is inlined at build time; the server and the replay pack read it from the environment.
  const inlined = process.env.NEXT_PUBLIC_SAME_REQUEST_KEEPS_EARLIER_CARD_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * Prior actions typed with no comma between them (QA, 26 Oct 2026): "prior
 * coaching verbal 6/25 written 7/28 no deduct" read the second line as
 * "Written warning — verbal 6/25 — 07/28/2026". On, after a labelled earlier
 * step, an item that names a step and is set off only by spaces continues the
 * list, as a comma or "and" does, and keeps only its own words
 * (`lib/forms/form-date-answer.ts`). Server-only. Off (the default), prior
 * actions read exactly as before.
 *
 * QA, 26 Oct 2026 (the sibling app's round 3): "… verbal prior coachings 9/8
 * 9/15 9/25" — a label and a bare list of dates is one step per date, each
 * with only its own date, and the "verbal" before the label is this form's
 * level (`lib/forms/warning-level.ts`). Read as on only with
 * PRIOR_ACTIONS_PARSE_ENABLED, which it extends.
 *
 * QA, 26 Oct 2026 (both apps): "… no call no show today. I coached her on
 * 10-16 and gave a verbal on 10-21" lists both as prior actions, and neither
 * is "it happened on" (`lib/forms/form-date-answer.ts`).
 */
export function priorActionsNoCommaEnabled(): boolean {
  return envFlag("PRIOR_ACTIONS_NO_COMMA_ENABLED") && envFlag("PRIOR_ACTIONS_PARSE_ENABLED");
}

/**
 * ATTENDANCE_PLAN_NEEDS_LATENESS_ENABLED (QA's prod-env reading and ruling, 11 Nov 2026; default off; same flag in both
 * apps). With ATTENDANCE_ACTION_PLAN on (production), "create ca form for <name> for violating attendance policy on
 * 10-20-26. verbal. …" saved Pau's lateness plan ("expected to arrive on time … Continued lateness …") though no lateness
 * was described. On: an Attendance account that never states lateness (late, tardy, on time, clocked in, arrived) keeps
 * the general plan, as a missed meeting or shift already does (`forms/attendance-action-plan.ts`); an account that states
 * lateness keeps Pau's plan. Off, as before.
 */
export function attendancePlanNeedsLatenessEnabled(): boolean {
  return envFlag("ATTENDANCE_PLAN_NEEDS_LATENESS_ENABLED");
}

/**
 * A misspelled "submitted" before the notice ("she submited her notice on
 * 9/29/26", QA's October triage, 10 Nov 2026) names the notice date, as
 * "submitted" does. Without it the notice date stayed blank. Off, as before.
 */
export function exitNoticeVerbTyposEnabled(): boolean {
  return envFlag("EXIT_NOTICE_VERB_TYPOS_ENABLED");
}

/**
 * A job title the manager typed keeps an initialism upper case: "she is an HR
 * assistant" (or "an hr assistant") is "HR Assistant" on the card, never "Hr
 * Assistant" (QA, #207; the title casing of `job-title-from-words.ts`). Only
 * HR, IT, DM and GM; every other word is Capitalized as before. Off, as
 * before.
 */
export function titleInitialismCaseEnabled(): boolean {
  return envFlag("TITLE_INITIALISM_CASE_ENABLED");
}

/**
 * NO_NAME_REPLY_WORDING_ENABLED (QA, the sibling app's round 22 live test, 11 Nov 2026; port from the sibling app; default off; same
 * flag in both apps). "create a CA for ima employee" made no card, but the reply said "for the the employee" twice and
 * "You can create it now" with no Create button. On, the name's stand-in is never re-replaced and a card with no employee
 * says it can be created once the name is given (`forms/no-name-reply-wording.ts`). Off, as before.
 */
export function noNameReplyWordingEnabled(): boolean {
  return envFlag("NO_NAME_REPLY_WORDING_ENABLED");
}

/**
 * TITLE_NOT_PART_OF_NAME_ENABLED (B-C3 part 2 from QA's open-case list, 11 Nov 2026; the sibling app's Pau scan sf-s36;
 * default off; QA: the roster set goes on with Bubbles 16c). "… exit for <first> <last, one letter off> TM. Quit without
 * notice." put "<first> <last> TM" on the card, so the roster readers found nobody and never offered the roster's
 * spelling. On: a store title written short after a typed name of two words or more is taken off it before the roster is
 * read (`forms/roster-only-names.ts`). Off, as before.
 */
export function titleNotPartOfNameEnabled(): boolean {
  return envFlag("TITLE_NOT_PART_OF_NAME_ENABLED");
}

/**
 * With FULL_MANUAL_CONTEXT_ENABLED on, a question the policy words do not
 * catch ("Where should employees park?", "What is COBRA?") is still asked
 * with the whole manual when retrieval's best excerpt is from the manual or
 * the question names a word of a heading the manual prints. Off, only the
 * policy words choose the manual and every other question keeps retrieval.
 * Default off: it moves most manual questions onto the full-manual prompt.
 */
export function fullManualWideGateEnabled(): boolean {
  return envFlag("FULL_MANUAL_WIDE_GATE_ENABLED");
}

/**
 * A turn never saves or shows a blank answer. A successful answer whose prose
 * is empty after every post-processor, and which carries no form card, choice
 * or update, is returned as an honest failure instead ("Bubbles could not
 * produce an answer…"), so the thread shows an error card and the turn is
 * closed as failed. Ported from the sibling app. Off, the answer is returned as it is.
 */
export function emptyReplyGuardEnabled(): boolean {
  return envFlag("EMPTY_REPLY_GUARD_ENABLED");
}

/**
 * The form card's policy line carries the printed page from the JBA Policy
 * Manual's chunk metadata: "**Policy:** Standards of Conduct (JBA Policy
 * Manual p.12), as you said" (QA, 25 Oct 2026). Only a line the app wrote
 * with one of its own policy names changes; a heading without exactly one
 * printed page gets none. Off, the card is exactly as before.
 */
export function policyPageOnCardEnabled(): boolean {
  return envFlag("POLICY_PAGE_ON_CARD_ENABLED");
}

/**
 * REVISION_ARCHIVED_NOT_OPEN_ENABLED (QA's audit item 17a, 10 Nov 2026; default off; same flag in both apps).
 * `findOpenRevision` (`forms/instances.ts`, protected) handed back a revision draft an administrator had archived, so
 * "Edit as new draft" reopened the draft somebody had put away. On, an archived draft is not the open revision and a new
 * request opens a new one. Needs the migration 20261110201714_form_instances_one_open_revision_not_archived.sql applied
 * first: the one-open-revision index otherwise counts the archived draft and refuses the new one. Off, as before.
 */
export function revisionArchivedNotOpenEnabled(): boolean {
  return envFlag("REVISION_ARCHIVED_NOT_OPEN_ENABLED");
}

/**
 * Keep a date the manager typed, and send a one-word follow-up to the
 * question just asked. Off, a relative day such as "yesterday" still leaves
 * the form dated today, and a bare "verbal" can be saved as the job title.
 */
export function formInputFidelityEnabled(): boolean {
  return envFlag("FORM_INPUT_FIDELITY_ENABLED");
}

/**
 * SURNAME_PARTICLES_ENABLED (QA's audit item 17b, 10 Nov 2026; default off; same flag in both apps). A typed surname
 * that opens with a particle was cut at it ("maria de la cruz" → "maria de"). On, a first name followed by particles
 * ("de la", "van der", "von", …) and a surname word reads the whole surname (`forms/surname-particles.ts`, used by the
 * protected `forms/proposal.ts` reader). Off, as before.
 */
export function surnameParticlesEnabled(): boolean {
  return envFlag("SURNAME_PARTICLES_ENABLED");
}

/**
 * FORM_FOR_FOR_TYPO_ENABLED (B-C3 from QA's open-case list, 11 Nov 2026; the sibling app's Pau scan sf-s36, a real
 * manager: "I need a exit for for <name> TM. Quit without notice. …"; default off). The message was never read as an exit
 * request: "for for" is "form for" mistyped, and "exit for for" named no form. On: a form's name followed by "for for" is
 * read as "<form> form for" (`forms/template-intent.ts` canonicalFormWording). Off, as before.
 */
export function formForForTypoEnabled(): boolean {
  return envFlag("FORM_FOR_FOR_TYPO_ENABLED");
}

/**
 * PASTED_TEMPLATE_FIELDS_TO_OPEN_DRAFT_ENABLED (coding 6, 11 Nov 2026; default off; ported from the sibling app's round-25 live test of
 * sf-s21, dpl_E584Q17G): with <A>'s Corrective Action draft open, a pasted labelled template of <B>'s CA ("Observation
 * of Offense: … Action Plan: …") stayed on the draft (PASTED_OUTLINE_TO_OPEN_DRAFT) but nothing was saved ("Nothing on
 * the form has changed yet. I couldn't place that …"). On, when the revision writes nothing, each labelled section goes
 * into the draft's field of that label, with the template's person written as the draft's employee, never a person
 * switch (`forms/pasted-template-fields.ts`). Off, as before.
 */
export function pastedTemplateFieldsToOpenDraftEnabled(): boolean {
  return envFlag("PASTED_TEMPLATE_FIELDS_TO_OPEN_DRAFT_ENABLED");
}

/**
 * GROUP_WORDS_NOT_A_NAME_ENABLED (coding 6, 11 Nov 2026; default off; Problem 19, this app's production, 10 Nov 2026):
 * "I want the same form for multiple employees" put "multiple employees" on the coaching card as the employee, with
 * "Everything I need is here". On, a group of people ("multiple employees", "my employees", "several team members",
 * "the team", "everyone") is never a person's name (`forms/not-a-name.ts` isGroupOfPeople, with NOT_A_NAME_GUARD),
 * so the bot asks who they are and the coaching topic is kept. Off, as before.
 */
export function groupWordsNotANameEnabled(): boolean {
  return envFlag("GROUP_WORDS_NOT_A_NAME_ENABLED");
}

/**
 * LETTER_GREETING_ANY_CASE_ENABLED (coding 6, 10 Nov 2026; default off; QA's
 * live Bubbles tester, round 11). "… Dear <A>, Your employment with … is
 * terminated …" kept the salutation with LETTER_GREETING_NOT_NAME on: the
 * words after the addressee's comma that show the letter has begun were read
 * in lower case only, and the card's Name was sometimes "Dear <A>". On: they
 * are read in any case, and "I" is one of them, for the greeting and for
 * EXIT_LETTER_ADDRESSEE's addressee. See `ai/letter-signer.ts`. Off, as before.
 */
export function letterGreetingAnyCaseEnabled(): boolean {
  return envFlag("LETTER_GREETING_ANY_CASE_ENABLED");
}

/**
 * COMPANY_METRIC_WORDS_NOT_NAMES_ENABLED (QA, 11 Nov 2026; Coding-5's BCS-metrics probe; default off). "She was below
 * goal in IPT, AOV and Comp Sales % for October" on a sales Corrective Action lost its Issue: the name reader took
 * "Comp Sales" (and "Discount Rate") for a person, and the next turn's card was drawn from that turn alone. On: a
 * candidate made only of the company's own metric words (`config/company/metric-words.ts`), measure words and percent
 * signs is not a person (`forms/person-guard.ts`); somebody on the roster still always is. Off, as before.
 */
export function companyMetricWordsNotNamesEnabled(): boolean {
  return envFlag("COMPANY_METRIC_WORDS_NOT_NAMES_ENABLED");
}

/**
 * FORMS_BELOW_NEEDS_FORMS_ENABLED (QA's Bubbles 17i live test, 11 Nov 2026; default off). With LEAD_FULL_SENTENCE on,
 * "my team member keeps showing up out of uniform, wearing a hoodie, what do I do?" and "Do i need to copy and paste
 * it?" ended "Based on what you've described, I can prepare one of the forms below." with no forms below it. On: at the
 * turn's last exit, that sentence goes when the reply carries no form choices (`forms/lead-full-sentence.ts`). Off, as
 * before.
 */
export function formsBelowNeedsFormsEnabled(): boolean {
  return envFlag("FORMS_BELOW_NEEDS_FORMS_ENABLED");
}

/**
 * WORN_CLOTHING_IS_DRESS_CODE_ENABLED (QA's Bubbles 17i live test, 11 Nov 2026; default off). "can you make a CA for <C>
 * for wearing a hoodie to work?" made a Corrective Action card with no Policy line, and its plan said "review the
 * applicable company policy". On: a garment the person wore ("wearing a hoodie", "wore sweats", "in joggers") reads as
 * the Dress Code, as "leggings" already does (`forms/ca-policy.ts`). Off, as before.
 */
export function wornClothingIsDressCodeEnabled(): boolean {
  return envFlag("WORN_CLOTHING_IS_DRESS_CODE_ENABLED");
}

/**
 * COPY_PASTE_POINTS_TO_CARD_ENABLED (QA's Bubbles 17i live test, 11 Nov 2026; default off). With a Corrective Action
 * card on screen, "Do i need to copy and paste it?" was answered "No — … say 'create a corrective action for <C>' and
 * the form card will appear", as if there were no card. On: the turn is about the card on screen; the reply is one line
 * pointing to its **Create draft** button, and the card stays attached (`ai/card-meta-turn.ts`). Off, as before.
 */
export function copyPastePointsToCardEnabled(): boolean {
  return envFlag("COPY_PASTE_POINTS_TO_CARD_ENABLED");
}

/**
 * CA_PROCEDURE_BASIS_ENABLED (Pau via QA, 5 Nov 2026, sf-b6 in this app; default
 * off; same flag in both apps). A Corrective Action for closing a register
 * early and turning away a customer came back with Standards of Conduct
 * ticked and quoted, after the chat said no source states a policy for it.
 * On, the drafting call may name the basis store_procedure, which moves an
 * unreasoned Standards of Conduct tick to Other like upkeep does
 * (`forms/ca-conduct-reason.ts`). Off, the tool and the tick are as before.
 */
export function caProcedureBasisEnabled(): boolean {
  return envFlag("CA_PROCEDURE_BASIS_ENABLED");
}

/**
 * NO_SELECTION_ON_OPEN_CARD_ENABLED (coding 6, 10 Nov 2026; default off;
 * Pau's sf-b6; port from the sibling app). With a Corrective Action card on screen, a turn adding
 * a detail ended "Based on what you've described, I can prepare:" above a
 * choice offering the same form again. On: when the card on screen's form is
 * among the choices, the choice and its lead are left off. See
 * `forms/no-selection-on-open-card.ts`. Off, as before.
 */
export function noSelectionOnOpenCardEnabled(): boolean {
  return envFlag("NO_SELECTION_ON_OPEN_CARD_ENABLED");
}

/**
 * REOPEN_IS_OPENING_ENABLED (QA's Bubbles 17n live test, 12 Nov 2026; default off; same flag in both apps). "he was late
 * to reoepn the store on 11/9" cited Attendance p.14 from "late", not Late Opening; "late to reopen the store", spelled
 * right, did too. On: "late to reopen" and a slip within two letters of "reopen" are a late opening
 * (`forms/late-open.ts`). Off, as before.
 */
export function reopenIsOpeningEnabled(): boolean {
  return envFlag("REOPEN_IS_OPENING_ENABLED");
}

/**
 * BARE_FORM_NAME_ASKS_WHAT_ENABLED (QA's Bubbles 17n live test, 12 Nov 2026, 4c; default off; same flag in both apps).
 * A pasted bare "Corrective Action Form" got "Who is this form for? Tell me the employee's full name." and an empty
 * card. On: a turn that is only a form's name, with a card naming nobody, asks what the manager needs on that form,
 * with no card (`forms/bare-form-name.ts`). Off, as before.
 */
export function bareFormNameAsksWhatEnabled(): boolean {
  return envFlag("BARE_FORM_NAME_ASKS_WHAT_ENABLED");
}

/**
 * THIS_FORM_IS_ABOUT_ENABLED (QA's Bubbles 17n live test, 12 Nov 2026, item 3; default off; same flag in both apps). On
 * an open Coaching draft, "this form is about cash handling" was answered "I haven't changed the Coaching Form …
 * everything on it is as it was" and the topic was ignored: only "make it about <X>" was read. On: "this form is about
 * <X>" (and "the coaching form / CA is / should be about <X>") is a made-about, read by the same chain
 * (`ai/make-it-about.ts`, `forms/revision.ts`). Off, as before.
 */
export function thisFormIsAboutEnabled(): boolean {
  return envFlag("THIS_FORM_IS_ABOUT_ENABLED");
}

/**
 * PASTED_REVIEW_ASKS_WHAT_YOU_SAW_ENABLED (QA's Bubbles 17n live test, 12 Nov 2026, item 2; default off; same flag in both
 * apps). A pasted customer review was rightly not taken as the account, but the reply said "Everything I need is here"
 * and never mentioned it. On: the reply says the review is the customer's words and asks "What did you see happen?"
 * (`forms/pasted-customer-review.ts`). Off, as before.
 */
export function pastedReviewAsksWhatYouSawEnabled(): boolean {
  return envFlag("PASTED_REVIEW_ASKS_WHAT_YOU_SAW_ENABLED");
}

/**
 * CA_NO_POLICY_ASKS_WHICH_ENABLED (QA's Bubbles 17n live test, 12 Nov 2026, 4a; QA's ruling; default off; same flag in
 * both apps). "he forgot to clsoe the register at night" gave a Corrective Action card with no Policy line and no
 * question. On: such a card asks "**Which policy applies?**" and picks none (`forms/no-policy-asks-which.ts`). Off, as
 * before.
 */
export function caNoPolicyAsksWhichEnabled(): boolean {
  return envFlag("CA_NO_POLICY_ASKS_WHICH_ENABLED");
}

/**
 * TERMINATION_STATED_TICKS_ENABLED (coding 6, 10 Nov 2026; default off;
 * ported from the sibling app: Pau's P15 ruling "A" there). "I need a term CA for <name>. …" — the card
 * asked "Verbal Warning or Written Warning?" and the form's Type of
 * Warning was blank: chat never ticks Termination (`escalation-guard.ts`). On:
 * a termination the manager STATES for this form ("term CA", "termination",
 * "terminate her") is ticked at Create as their statement, the card says so
 * ("**Type of Warning:** Termination, as you said …") with one line, "Termination
 * needs your DM/HR approval before you finalize.", and the card's Action Plan
 * line ends with the termination sentence. A hedge ("she might be terminated if
 * this continues") states nothing. Suspension and demotion are unchanged; the
 * guard is unchanged when off. See `forms/termination-stated.ts`. Off, as before.
 */
export function terminationStatedTicksEnabled(): boolean {
  return envFlag("TERMINATION_STATED_TICKS_ENABLED");
}

/**
 * TERMINATION_STATED_TICKS_ENABLED where the Action Plan's required closing is read: on the server and in the browser
 * (the form on screen). The browser reads NEXT_PUBLIC_TERMINATION_STATED_TICKS_ENABLED, inlined at build time: FLIP
 * BOTH TOGETHER, or the screen re-adds the closing the saved plan replaced. Off, false.
 */
export function terminationClosingEnabled(): boolean {
  if (typeof window === "undefined") return envFlag("TERMINATION_STATED_TICKS_ENABLED");
  const inlined = process.env.NEXT_PUBLIC_TERMINATION_STATED_TICKS_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * NAME_CORRECTION_KEEPS_DATE_ENABLED (QA, 11 Nov 2026; Gate-Bubbles' probe of s14 path 1; default off). The answer to
 * "Is this for **<name>**?" ("Oops, it's Rozlyn quellmar") is read as the request again, and its card lost the date the
 * card already had (2026-10-01 → none), on production's flags too. On, a name correction never clears the card's date
 * (`ai/name-correction-keeps-date.ts`). Off, as before.
 */
export function nameCorrectionKeepsDateEnabled(): boolean {
  return envFlag("NAME_CORRECTION_KEEPS_DATE_ENABLED");
}

/**
 * NEAR_MISS_TURNED_DOWN_EVERYWHERE_ENABLED (QA, 10–11 Nov 2026; default off; with NEAR_MISS_QUESTION_RULES; same flag in
 * both apps). After "Is this for **<roster name>**?": (1) "no call no show on 11/3, verbal warning" is an account that
 * keeps the name, not a "no" — "no"/"nope" turn it down only on their own or with their own punctuation; (2) when the
 * name is turned down, it also leaves the reply's Action Plan line, and the "no," that turned it down leaves the
 * account line (`forms/near-miss-question-rules.ts`). Off, as before.
 */
export function nearMissTurnedDownEverywhereEnabled(): boolean {
  return envFlag("NEAR_MISS_TURNED_DOWN_EVERYWHERE_ENABLED");
}

/**
 * ANSWER_TURN_LEVEL_ENABLED (coding 6, 12 Nov 2026; default off; QA's ruling (a), from B#808's gate). After the app's own
 * question ("Is this for <name>?", "Who is this … for?", the open level question), "no call no show on 11/3, verbal
 * warning" read the level as history and kept it in the Issue. On: in such an answer, a trailing bare-level clause with no
 * history words is this form's level and leaves the Issue. Off, as before. See `forms/answer-turn-level.ts`.
 */
export function answerTurnLevelEnabled(): boolean {
  return envFlag("ANSWER_TURN_LEVEL_ENABLED");
}

/**
 * OUTLINE_ON_OPEN_PROPOSAL_ENABLED (coding 6, 11 Nov 2026; default off; QA's Bubbles 17i live test). On a proposal
 * (Create not pressed), a pasted "Observation of Offense: … / Action Plan: …" outline for another person, then "same
 * outline but with <A>'s info", cost the card its Issue and Policy. On: with no form open, a pasted outline and a
 * "same outline" turn are no account — left out of the proposal's re-read, which takes the request before them — and
 * the reply says the outline is kept as her form's layout (`forms/outline-on-proposal.ts`). Off, as before.
 */
export function outlineOnOpenProposalEnabled(): boolean {
  return envFlag("OUTLINE_ON_OPEN_PROPOSAL_ENABLED");
}

/**
 * TITLE_BEFORE_NAME_ENABLED (QA's Bubbles 17h live test, 11 Nov 2026; default off). As Admin, "Corrective action for
 * Team Member <name>" gave no card: the form's name then "for <words>" is a request only when the first word could be a
 * name, and "Team" cannot, so the message was read as a question about corrective action. "Create a corrective action
 * for Team Member <name>" carded with no employee. On: a store job title (or its short form) straight after "for" and
 * before a name is not part of the name (`forms/title-before-name.ts`). Off, as before.
 */
export function titleBeforeNameEnabled(): boolean {
  return envFlag("TITLE_BEFORE_NAME_ENABLED");
}

/**
 * FORMS_ON_FILE_ORDER_MATCH_POSSIBLE_ENABLED (QA's Bubbles 17h live test, 11 Nov 2026; default off). The FORMS ON FILE
 * block counts a row as naming the person when every word of its employee name is in the question, in any order, so
 * drafts filed as "<last> <first>" were listed as the asked person's own. On: a name whose words are all there but in
 * another order is a POSSIBLE match, for the model to ask about (`forms/chat-form-records.ts`). Off, as before.
 */
export function formsOnFileOrderMatchPossibleEnabled(): boolean {
  return envFlag("FORMS_ON_FILE_ORDER_MATCH_POSSIBLE_ENABLED");
}

/**
 * POLICY_CARRY_RETRIEVAL_ENABLED (Code 3, 26 Oct 2026; rebuilt on main by coding 6, 12 Nov 2026; default off; QA item 10,
 * conv_mvofuq3l2jae1be; same flag in both apps). A go-ahead turn ("just make it", "create it", "yes") is searched with the
 * policy the manager named earlier, not its own words: "Just make it" found unrelated pages, and the reply denied a
 * policy it had cited two turns before. Off, the turn is searched as before. The search reads it in `ai/server-ask.ts`.
 */
export function policyCarryRetrievalEnabled(): boolean {
  return envFlag("POLICY_CARRY_RETRIEVAL_ENABLED");
}

/**
 * BARE_COACHING_REQUEST_LEAD_ENABLED (coding 6, 12 Nov 2026; default off; ported from the sibling app's round 31 live
 * test, reproduced here in the draft). "create a coaching for <A>, she told a client …" put the request words at the head
 * of the drafted account: "coaching" without "form" was not read as the form. On: it is, only when "for" follows
 * (`ai/remap-incident.ts`, `forms/draft-never-blank.ts`). Off, as before.
 */
export function bareCoachingRequestLeadEnabled(): boolean {
  return envFlag("BARE_COACHING_REQUEST_LEAD_ENABLED");
}

/**
 * DETAILS_FROM_EARLIER_ANSWER_ENABLED (coding 6, 10 Nov 2026; default off; a
 * manager's production chat relayed by coding 3, 5 Nov 2026, both apps:
 * chat-edits (a)). The coaching details were in the app's own answer BEFORE
 * the card; then "can you upate the draft with these details of coaching?" →
 * "it didnt edit in the card" → "the details we just discussed!!!" left the
 * Details empty: "these details" and "the details we just discussed" were
 * read from the last reply only — the card, then the app's own "I haven't
 * changed …". On: they are read from the latest answer that is not the app's
 * own card or edit reply (`forms/form-content-turn.ts`). Off, as before.
 */
export function detailsFromEarlierAnswerEnabled(): boolean {
  return envFlag("DETAILS_FROM_EARLIER_ANSWER_ENABLED");
}

/**
 * TERMINATION_INTAKE_ENABLED (coding 6, 12 Nov 2026; default off; QA). "Termination CA for <A>, no call no show." opened
 * no card (the leading level read verbal / written / final only), and a pasted termination letter ("Dear <C>, Your
 * employment with … is terminated effective 11/10/26.", the 17k live test) got the general answer — live, a refusal —
 * instead of the Resignation/Exit Form. On: a leading "term / termination CA for <name>" asks for the Corrective Action
 * Form, and a termination letter asks for the exit form. Off, as before. See `forms/template-intent.ts`.
 */
export function terminationIntakeEnabled(): boolean {
  return envFlag("TERMINATION_INTAKE_ENABLED");
}

/**
 * RESENT_REQUEST_IS_YES_ENABLED (coding 6, 12 Nov 2026; default off; QA). The same request (or the same pasted letter)
 * sent again while "Is this for **<name>**?" waits was answered "Who is this … for?", losing the offered name. On: it is
 * read as "yes" to that question. Off, as before. See `forms/resent-request-is-yes.ts`.
 */
export function resentRequestIsYesEnabled(): boolean {
  return envFlag("RESENT_REQUEST_IS_YES_ENABLED");
}

/**
 * PAYROLL_AMOUNT_AFTER_PAYROLL_ENABLED (coding 6, 12 Nov 2026; default off; QA, Gate-Bubbles-2 on
 * INTENT_PAYROLL_MANAGER_ONLY). With INTENT_PAYROLL_MANAGER_ONLY on, "…showed up late on october 1, 2026. payroll $25."
 * and "…payroll of 25.00 dollars" kept no payroll amount: the manager's amount reader read only "deduct(ion) $N" and
 * "$N … deducted". On: "payroll $N", "payroll of N dollars", "payroll is $N", "payroll: $N" are the stated amount too
 * (`forms/payroll-deduct-amount.ts`). Off, as before.
 */
export function payrollAmountAfterPayrollEnabled(): boolean {
  return envFlag("PAYROLL_AMOUNT_AFTER_PAYROLL_ENABLED");
}

/**
 * TITLE_BEFORE_NAME_REPLY_LINES_ENABLED (QA's Bubbles 17o live test, 12 Nov 2026; default off). With TITLE_BEFORE_NAME on,
 * "Corrective action for Team Member <B>" names <B> on the card, but the reply's lines written from the name as first
 * read kept the title's first word: "… with Team." and "I couldn't verify a store for **Team** from Woven". On: those
 * lines take the person's first name (`forms/roster-only-names.ts`). Off, as before.
 */
export function titleBeforeNameReplyLinesEnabled(): boolean {
  return envFlag("TITLE_BEFORE_NAME_REPLY_LINES_ENABLED");
}

/**
 * REGISTER_ACCURACY_CONDUCT_ENABLED (coding 6, 10 Nov 2026; default off; port; QA's
 * CA sales batch, 4 Nov 2026, case (c), and Pau's ruling that a sale rung up
 * inaccurately is the Standards of Conduct). "create a corrective action for
 * <name> for ringing up the wrong items on a guest's sale" made a card that
 * cited no policy: nothing at card time reads a register mistake. On: a
 * NARROW word list in `forms/ca-policy.ts` (ringing / rang / rung up the
 * wrong or incorrect items, products or prices; a sale rung up wrong or
 * inaccurately; mis-rang) reads as the Standards of Conduct, said on the card
 * as "ringing up a sale inaccurately". No model call. Off, as before.
 */
export function registerAccuracyConductEnabled(): boolean {
  return envFlag("REGISTER_ACCURACY_CONDUCT_ENABLED");
}

/**
 * CARD_PLAN_MATCHES_CREATE_ENABLED (coding 6, 12 Nov 2026; default off; QA's Bubbles 17l, ruling B). An Attendance
 * Corrective Action's card showed the general plan while Create saved Pau's attendance plan. On: the card shows the plan
 * Create will save. Off, as before. See `forms/card-plan-matches-create.ts`.
 */
export function cardPlanMatchesCreateEnabled(): boolean {
  return envFlag("CARD_PLAN_MATCHES_CREATE_ENABLED");
}

/**
 * SAME_NAME_ASKS_WHICH_ENABLED (coding 6, 12 Nov 2026; default off; same flag in both apps; QA, high priority). Two
 * active people with one name at ONE store were asked "Which store is the one you mean?" — the store cannot tell them
 * apart — and then "Who is this form for?". On: two or more roster people with the typed name are a numbered choice
 * labelled with store and job title ("Did you mean 1. **<name>** (<store>, <title>) or 2. …?"), and the answer — the
 * number, the job title or the store — selects that person by identity (store AND title), never by name. Off, as before.
 */
export function sameNameAsksWhichEnabled(): boolean {
  return envFlag("SAME_NAME_ASKS_WHICH_ENABLED");
}

/**
 * POLICY_DASH_LINE_PAGE_ENABLED (coding 5, 12 Nov 2026; default off; QA's Bubbles 17q live test). "create a CA for <B>,
 * she rang up the wrong items on 11/9" cited "**Policy:** Standards of Conduct — ringing up a sale inaccurately. I'll
 * cite that section … with its page, on the draft" with no page, while Attendance and Animals gave theirs. On: a card
 * Policy line that opens with one of the app's own policy names and a dash carries that section's printed page, as the
 * Dress Code read-from-request line does (`forms/policy-page-on-card.ts`). Off, as before.
 */
export function policyDashLinePageEnabled(): boolean {
  return envFlag("POLICY_DASH_LINE_PAGE_ENABLED");
}

/**
 * NEXT_PUBLIC_REPLY_QUOTE_LINES_ENABLED (QA's Bubbles 17p live check, 12 Nov 2026; default off). With
 * STEP_B_REPLY_KEEPS_LINES on, an edit reply quotes the field line by line ("Changed Observation of Offense to:\n>
 * Observed:\n> <G> was late …\n> Expectation: …"), but the chat showed it as ONE line with ">" between the parts: the
 * renderer had no quote block, so the "> " lines were joined into a paragraph. On: a run of "> " lines renders as a
 * quote, each line on its own line (`components/rich-text.tsx`). The chat renders in the browser, so only the public
 * name is read, written out statically for Next to inline. Off, as before.
 */
export function replyQuoteLinesClientEnabled(): boolean {
  const inlined = process.env.NEXT_PUBLIC_REPLY_QUOTE_LINES_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * TERMINATION_CARD_TIDY_ENABLED (coding 6, 12 Nov 2026; default off; QA's 17o live notes on termination). "CA for <A>, do
 * not terminate yet, she was late" made the Issue "do not terminate yet"; a term CA card's Action plan line ran into the
 * next line with no blank line. On: the Issue is the account (`ai/termination-card-tidy.ts`) and the plan line keeps its
 * line break (`ai/termination-stated.ts`). Off, as before.
 */
export function terminationCardTidyEnabled(): boolean {
  return envFlag("TERMINATION_CARD_TIDY_ENABLED");
}

/**
 * TEAM_CARD_NOT_PRODUCT_ENABLED (coding 6, 10 Nov 2026; default off; QA's
 * overnight scan sf-s13). "a coaching form for the team at Kearney on selling
 * Spray Tan Kits …" made a card for "Spray Tan Kits", and "The employee needs
 * to be left blank for now" went into its Observation. On: a coaching card
 * whose name is nobody on the roster and was only written as the topic
 * ("selling …", "on …"), in a request for the team (or one that leaves the
 * employee blank), is the team card, and the blank-employee turn is no
 * account. See `forms/team-card-not-product.ts`. Off, as before.
 */
export function teamCardNotProductEnabled(): boolean {
  return envFlag("TEAM_CARD_NOT_PRODUCT_ENABLED");
}

/**
 * TYPO_FULL_NAME_TO_ROSTER_ENABLED (coding 6, 11 Nov 2026; default off; QA's audit item 15.10, overnight scan sf-b5,
 * invented names). "create a ca form for Delphine Marlwoe Ostrander" for the roster's Delphine Marlowe Ostrander made
 * the card for the name as typed (TYPED_NAME keeps the typed spelling; the near-miss question rides on
 * FORM_NAME_FROM_ROSTER, off in production), so Woven's position never reached it. On: a full name typed with the
 * roster person's own first name and every surname word that person's, exact or one typo (two for a long word), when
 * exactly one roster person is that close, is that person (`forms/employee-match.ts` matchEmployeeName). Off, as before.
 *
 * Reworked (12 Nov 2026, QA's ruling on Gate-Bubbles-4's NO-GO, G4-776): the typo is NOT matched straight to the roster
 * person — "Is this for **<roster name>**?" is still asked first (a typo can be a different person; the confirmation
 * costs one turn), and a preferred name stays as the roster has it. On: after that question, a turn that opens with a
 * level ("verbal warning …") on the asked person's Corrective Action card is the card's level
 * (`forms/confirmed-name-level.ts`). Off, as before.
 */
export function typoFullNameToRosterEnabled(): boolean {
  return envFlag("TYPO_FULL_NAME_TO_ROSTER_ENABLED");
}

/**
 * EXIT_NOTICE_STATED_ONLY_ENABLED (coding 6, 12 Nov 2026; default off; QA's Bubbles 17j live test). "exit form for <A>,
 * she resigned 11/8 …" filled "Date that notice was given: November 8" though the manager gave only the resignation
 * date. On: that line is filled only when the manager states notice; the date stays the Resignation Date. Off, as before.
 * See `forms/exit-facts.ts`.
 */
export function exitNoticeStatedOnlyEnabled(): boolean {
  return envFlag("EXIT_NOTICE_STATED_ONLY_ENABLED");
}

/**
 * EDIT_SEES_SAVED_FORM_ENABLED (coding 6, 13 Nov 2026; default off; Pau's direction via QA). The form edit read the turn
 * once as a patch and the code guessed what was written: an "Updated" that did not match the form, reasons that never
 * landed. On: after the turn's writes on the patch path (`forms/form-patch-turn.ts`), the stored form is read back and
 * handed to the patch model with the manager's ask ("SAVED AFTER YOUR LAST PATCH"); it confirms (an empty patch) or sends
 * a correction, written by the same writer. At most 3 patches a turn. The reply is always the stored form's diff. Off, as
 * before.
 */
export function editSeesSavedFormEnabled(): boolean {
  return envFlag("EDIT_SEES_SAVED_FORM_ENABLED");
}

/**
 * CARD_CHECKED_AGAINST_WORDS_ENABLED (coding 6, 13 Nov 2026; default off; Pau's direction via QA). Cards showed an Issue
 * that was a hedge ("do not terminate yet"), a job title, a store label or a name, and a person who was a title. On:
 * before a card is shown it is checked against the manager's own words (`forms/card-checked-against-words.ts`): code
 * checks on every card, a repair from the manager's clauses, and only then one structured model call (at most two) whose
 * corrections must quote the manager. Nothing is invented: an Issue nothing repairs is blank and the card asks "What
 * happened?". Off, as before.
 */
export function cardCheckedAgainstWordsEnabled(): boolean {
  return envFlag("CARD_CHECKED_AGAINST_WORDS_ENABLED");
}

/**
 * HUMAN_REPLIES_ENABLED (default off; rebuilt by coding 6 from the sibling app's S#898, 12 Nov 2026; QA's ruling (b);
 * supersedes this app's #200). A later card turn for the same form and employee replaces only the opener's long tail
 * with one line on what changed; every other card line stays as built. Off, as before. See `ai/human-replies.ts`.
 */
export function humanRepliesEnabled(): boolean {
  return envFlag("HUMAN_REPLIES_ENABLED");
}

/**
 * TERMINATION_TIDY_HELD_NAME_ENABLED (coding 6, 12 Nov 2026; default off; QA's 17r live note on #829). On the off-roster
 * ask path, "CA for <B>, do not terminate yet, she was late" still gave the card "Issue: do not terminate yet": the name
 * was held off the card (FORM_NAME_FROM_ROSTER), and TERMINATION_CARD_TIDY reads the account after the card's employee.
 * On: with no employee on the card, the account is read after the name the reply says it could not find
 * (`ai/termination-card-tidy.ts`). Off, as before.
 */
export function terminationTidyHeldNameEnabled(): boolean {
  return envFlag("TERMINATION_TIDY_HELD_NAME_ENABLED");
}

/**
 * FORM_DATE_BUSINESS_TODAY (live bug, QA, 13 Nov 2026; ported from the sibling app): every "today" used as a business
 * date (here, the day Woven's termination and new-hire dates are read against) is the business date in
 * BUSINESS_TIMEZONE, not the UTC date, which is already tomorrow in the evening. See `lib/business-today.ts`. Off, the
 * UTC date, as before.
 */
export function formDateBusinessTodayEnabled(): boolean {
  return envFlag("FORM_DATE_BUSINESS_TODAY_ENABLED");
}

/**
 * CLOSE_SPELLING_MATCH (Pau, via QA, 13 Nov 2026): the manager's words are matched against the app's own lists by
 * close spelling, not only exact spelling. A policy named "Care and Clening" cites the manual's "Care and Cleaning"
 * section; a store typed one letter off is read as the roster store. Two close matches, or one that is not confident,
 * are asked about ("Did you mean …?"), never taken. Names keep going through the roster readers. See
 * `forms/close-spelling.ts`. Off, only exact spellings match, as before.
 */
export function closeSpellingMatchEnabled(): boolean {
  return envFlag("CLOSE_SPELLING_MATCH_ENABLED");
}

/**
 * POLICY_NOT_FOUND_PLAIN_WORDING (QA, 13 Nov 2026; default off): the card's line for a policy the manual has no section
 * for says "I don't see a section of the current policy manual for "<phrase>" …" for every phrase, not "Woven does not
 * see …", which reads oddly to a manager. See `forms/ca-policy.ts` namedPolicyLine. Off, only a phrase about Woven
 * (WOVEN_TRAINING_CONDUCT) gets the plain wording, as before.
 */
export function policyNotFoundPlainWordingEnabled(): boolean {
  return envFlag("POLICY_NOT_FOUND_PLAIN_WORDING_ENABLED");
}

/**
 * POLICY_NOT_FOUND_PLAIN_WORDING for the notices outside the card (QA, 14 Nov 2026; default off): the Finalize
 * dialog's title and message (`forms/policy-verification.ts`) and the form card's policy notes (`features/chat/
 * inline-form.tsx`) say "I don't see this policy in the knowledge base …", not "Woven does not see …". The dialog
 * wording is also the server's refusal, and the notes are drawn in the browser, so there are two variables: FLIP BOTH
 * TOGETHER (POLICY_NOT_FOUND_PLAIN_WORDING_ENABLED and NEXT_PUBLIC_POLICY_NOT_FOUND_PLAIN_WORDING_ENABLED; NEXT_PUBLIC_
 * is inlined at build time). Off, as before.
 */
export function policyNotFoundPlainNoticesEnabled(): boolean {
  if (typeof window === "undefined") return envFlag("POLICY_NOT_FOUND_PLAIN_WORDING_ENABLED");
  const inlined = process.env.NEXT_PUBLIC_POLICY_NOT_FOUND_PLAIN_WORDING_ENABLED;
  return typeof inlined === "string" && ON.has(inlined.trim().toLowerCase());
}

/**
 * HEADING_DISTINCTIVE_WORDS (QA, 13 Nov 2026; default off): a manual heading is named by its distinctive words; the
 * generic heading words "is", "are", "prohibited" and "requirement" may be left off, as "policy" and "guidelines"
 * already may. "violating the retaliation policy" names "Retaliation is Prohibited". See
 * `forms/named-policy-section.ts`. Off, every heading word but the optional ones must be said, as before.
 */
export function headingDistinctiveWordsEnabled(): boolean {
  return envFlag("HEADING_DISTINCTIVE_WORDS_ENABLED");
}

/**
 * PLACE_STRIP_WHOLE_PHRASE_ONLY (QA, 13 Nov 2026; default off; from the sibling app's gate): a store named the managers'
 * way is written as the roster name only where its phrase ends, so "at kearney high" is never "at Kearney NE high". See
 * `ai/store-alias.ts`. Off, as before.
 */
export function placeStripWholePhraseOnlyEnabled(): boolean {
  return envFlag("PLACE_STRIP_WHOLE_PHRASE_ONLY_ENABLED");
}

/**
 * REASON_PLACE_NOT_STORE (Gate-Bubbles-3's #869 probes, 13 Nov 2026; default off): "she was late because she was at
 * sioux falls west" — where she was is why she was late, not the store the form is for. With the flag, a place in a
 * "because <she> was at/in …" clause is not read as a store: the store comes from Woven or is asked. The account keeps
 * the words. See `stores/resolver.ts` readStoreMentions. Off, as before.
 */
export function reasonPlaceNotStoreEnabled(): boolean {
  return envFlag("REASON_PLACE_NOT_STORE_ENABLED");
}

/**
 * FUZZY_STORE_ASKS (QA's ruling on Gate-Bubbles-3's #869 probes, 14 Nov 2026; default off): GLOBAL_STORE_ASK takes a
 * single misspelt store silently. That stays for a one-letter typo or an initialism; a close spelling further off
 * ("sioux falls west" read as Sioux Falls, SD (W 41st St)) is asked, never written "as you said". See
 * `stores/resolver.ts` (loose) and `forms/location-scope.ts` fromNamedLocations. Off, as before.
 */
export function fuzzyStoreAsksEnabled(): boolean {
  return envFlag("FUZZY_STORE_ASKS_ENABLED");
}

/**
 * REQUEST_LINE_TITLE_KEPT (QA's Bubbles 17x live test, 14 Nov 2026; default off): "create corrective action form for
 * <A>, Team Member Part Time" left the card with no Position: TITLE_OF_THE_EMPLOYEE read "Part Time" as another
 * person's name beside the title. With the flag, words that complete a company position name are the title. See
 * `forms/title-of-another-person.ts`. Off, as before.
 */
export function requestLineTitleKeptEnabled(): boolean {
  return envFlag("REQUEST_LINE_TITLE_KEPT_ENABLED");
}

/**
 * OTHER_POLICY_AGREES_ENABLED (Coding-2, 14 Nov 2026; default off; ported from the sibling app, QA's ruling on its
 * sanitation report). Cleaning or sanitation left undone is Other (Pau's rule): the cleaning reader reads the sanitation
 * family ("sanitaion", "sanitation"), the draft ticks Other, the card cites no manual section for it, and with only Other
 * ticked Direct policy is left blank rather than filled from whatever passage scored best. A manager naming Care and
 * Cleaning keeps that policy. Off, as before.
 */
export function otherPolicyAgreesEnabled(): boolean {
  return envFlag("OTHER_POLICY_AGREES_ENABLED");
}

/**
 * OTHER_NOT_A_POLICY_NAME_ENABLED (Coding-2, 14 Nov 2026; default off; ported from the sibling app). "Other" is a Type
 * of Offense box, never a policy name: a plan built from Policy Violated "Other" says "review the applicable company
 * policy", never "review the Other policy" (`forms/ca-action-plan.ts` policyNamesFromViolated). Off, as before.
 */
export function otherNotAPolicyNameEnabled(): boolean {
  return envFlag("OTHER_NOT_A_POLICY_NAME_ENABLED");
}

/**
 * LEVEL_LEADS_REQUEST_ENABLED (coding 5, 14 Nov 2026; default off; QA, from Gate-Sunny-3's probe; ported from the sibling app). "second verbal for
 * <A>, she was late on 11/12/26" got no card at all: a level leading straight into "for <name>", with no form word
 * ("CA", "corrective action", "warning") and no issuing verb, was not read as a request. On: "verbal for <A>", "second
 * verbal for <A>", "another verbal for <A>", "2nd written for <A>" ask for the Corrective Action Form, the same as "a
 * verbal CA for <A>" (`forms/template-intent.ts`). The word after "for" must still be able to be a name. Off, as before.
 */
export function levelLeadsRequestEnabled(): boolean {
  return envFlag("LEVEL_LEADS_REQUEST_ENABLED");
}

/**
 * REVISED_FORM_POINTS_TO_NEWER_ENABLED (coding 5, 14 Nov 2026; default off; QA, from a live runtime error; same flag in
 * both apps; ported from the sibling app). "Edit as new draft" (or the change panel, or the reason dialog) pressed on a card loaded while its form
 * was finalized, after a revision of it was finalized elsewhere, threw "That form has already been revised." as a 500:
 * the manager saw "Something went wrong" and a card that still looked editable. On: the refusal is a 409 with
 * `form_already_revised` and a line pointing to the newer version (`forms/revision-chain.ts`); the card reloads and shows
 * "Revised" with its link. Nothing is revised automatically. Off, as before.
 */
export function revisedFormPointsToNewerEnabled(): boolean {
  return envFlag("REVISED_FORM_POINTS_TO_NEWER_ENABLED");
}

/**
 * ISSUE_KEEPS_WORK_AREA (QA, 13 Nov 2026; default off): "a ca for <A> at the front desk, she was rude to a guest" — the
 * request names who and where, and the card's Issue was only the account ("she was rude to a guest"): the work area
 * was lost. With the flag, a work area said with the person ("front desk", "register", "back room"; `forms/work-area.ts`)
 * stays on the Issue: "she was rude to a guest at the front desk". A store is still left off. See
 * `forms/incident-issue.ts`. Off, as before.
 */
export function issueKeepsWorkAreaEnabled(): boolean {
  return envFlag("ISSUE_KEEPS_WORK_AREA_ENABLED");
}

/**
 * RELATIVE_DAY_PART_WORDS (ported from the sibling app: QA's live check there, 13 Nov 2026; default off): "she
 * no-call no-showed tonight" gave a card with no Date. With the flag "tonight", "this morning", "this afternoon" and
 * "this evening" read as the business today and "last night" as the business yesterday (`forms/relative-dates.ts`,
 * with RELATIVE_DATE_READER). Off, as before.
 */
export function relativeDayPartWordsEnabled(): boolean {
  return envFlag("RELATIVE_DAY_PART_WORDS_ENABLED");
}

/**
 * CLEANING_POLICY_IS_CARE_AND_CLEANING_ENABLED (coding 5, 14 Nov 2026; default off; QA, from Gate-Bubbles-5's side note;
 * same flag in both apps; ported from the sibling app). "for violating the cleaning policy, she did not do the sanitation" ticked no box and the card
 * said the manual had no section for "cleaning": the named phrase set Pau's cleaning-is-Other rule aside, then matched no
 * heading. On (QA's ruling): "the cleaning policy", "cleaning duties", "cleaning procedures" name the manual's heading
 * with "cleaning" in it (Care and Cleaning of Equipment and Facilities, p.21), as "care and cleaning policy" does; "the
 * sanitation policy" (not the heading's word) keeps the Other line and asks "Did you mean … (page 21)?"
 * (`forms/named-policy-section.ts`). Off, as before.
 */
export function cleaningPolicyIsCareAndCleaningEnabled(): boolean {
  return envFlag("CLEANING_POLICY_IS_CARE_AND_CLEANING_ENABLED");
}

/**
 * PRIOR_ACTIONS_UNSAID_BLANK (QA's Bubbles 17x live test, 14 Nov 2026; default off): at Create, prior_actions was
 * AI-filled "None — first occurrence" though the manager said nothing about history and the card said it would not
 * guess. With the flag a "None" line is kept only where the manager said this is the first occurrence; otherwise the
 * field stays blank. See `forms/prior-actions.ts` groundPriorActions. Off, as before.
 */
export function priorActionsUnsaidBlankEnabled(): boolean {
  return envFlag("PRIOR_ACTIONS_UNSAID_BLANK_ENABLED");
}

/**
 * TERMINATION_REQUEST_IS_CA_ENABLED (QA, 15 Nov 2026; default off; same flag in both apps): "create a termination for
 * <A>, …" is a Corrective Action request (`forms/template-intent.ts` canonicalFormWording): a filing verb, "a
 * termination", "for <someone>". Off, as before (a policy answer, no card).
 */
export function terminationRequestIsCaEnabled(): boolean {
  return envFlag("TERMINATION_REQUEST_IS_CA_ENABLED");
}

/**
 * TERMINATION_TICK_NOTE_ENABLED (QA, 15 Nov 2026; default off; same flag in both apps): a Corrective Action card whose
 * manager mentioned termination, with no level ticked, adds "If this form is a termination, tick Termination on the
 * form yourself; it needs DM/HR approval before it's finalized." beside the verbal/written question, never replacing
 * it (`ai/termination-tick-note.ts`). Off, as built.
 */
export function terminationTickNoteEnabled(): boolean {
  return envFlag("TERMINATION_TICK_NOTE_ENABLED");
}

/**
 * FORM_EDIT_TOUCHES_UPDATED_AT_ENABLED (ported from the sibling app, its batch F8, 15 Nov 2026; default off). A chat
 * edit that writes only values (the Observation, the Action Plan, a ticked level) left form_instances.updated_at
 * unchanged: the touch trigger fires on the instance row, and a value edit writes only form_instance_values; only a
 * form_date edit moved it. The Forms Register and any "recently changed" sort missed those edits. On: the one writer
 * (`forms/form-write.ts` writeFormEdits) touches the instance's updated_at whenever it writes a value, a checked group,
 * a clear or the plan. Off, as before.
 */
export function formEditTouchesUpdatedAtEnabled(): boolean {
  return envFlag("FORM_EDIT_TOUCHES_UPDATED_AT_ENABLED");
}

/**
 * FORMS_ON_FILE_DATE_RANGE_ENABLED (18 Nov 2026; the owner on this app's Leadership Assistant: "who got a CA this
 * month?" answered from "the 20 most recent forms … older November forms may not appear", "why capped at 20"; same flag
 * in both apps; default off). A FORMS ON FILE question that names a span of dates ("this month", "last week", "in
 * October", "since 11/1") or a kind of form ("CAs", "coachings", "exit forms") reads every such form by form date and
 * name, up to 100, instead of the newest 20 of every kind, and says whether the list is every such form or stopped at
 * its cap (`forms/chat-form-records.ts`). The Leadership Assistant's form tool narrows by its own date and form
 * inputs without this flag. Off, as before.
 */
export function formsOnFileDateRangeEnabled(): boolean {
  return envFlag("FORMS_ON_FILE_DATE_RANGE_ENABLED");
}

/**
 * FORMS_ON_FILE_COUNTS_ENABLED (port from the sibling app, QA's f081 follow-up, 20 Nov 2026; same flag in both apps; default
 * off). The chat's FORMS ON FILE block (`forms/chat-form-records.ts`) listed rows and the model counted them: a date's
 * count wrong, a different person's form folded into another's, totals that did not add up. With the flag, the block
 * carries counts built by code (per person as filed, per form, per date with statuses, and a total;
 * `forms/forms-on-file-counts.ts`) for the model to copy; a period is read up to 1000 rows and counted over all of them,
 * with up to 100 listed; and there is no archived form (Pau, 23 Nov 2026): every form counts under its own status,
 * draft or finalized. Off, as before.
 */
export function formsOnFileCountsEnabled(): boolean {
  return envFlag("FORMS_ON_FILE_COUNTS_ENABLED");
}

/**
 * STATED_PLAN_STEPS_ENABLED (port from the sibling app, its f062, Pau via QA, 20 Nov 2026; same flag in both apps; default
 * off; QA flips it after a live test). A Corrective Action's Action Plan keeps the standard plan exactly and adds each
 * step the manager stated ("the opening procedures reviewed with <P> this week"), in their words, before the closing.
 * The steps come from a record: the loop card's plan_steps (with evidence) or the intent reader's planSteps slot (so on
 * the regular chat only with INTENT_EXTRACTION_ENABLED too), each kept only when its words are the manager's. Off, the
 * tool schemas, the card and the plan are exactly as before. See `forms/stated-plan-steps.ts`.
 */
export function statedPlanStepsEnabled(): boolean {
  return envFlag("STATED_PLAN_STEPS_ENABLED");
}

/*
 * ============================================================================
 * THE AGENT LOOP'S OWN FLAGS (loop port, Phase 2; ported from the sibling app, QA, 21 Nov 2026)
 * ============================================================================
 *
 * The flags the sibling app's agent loop reads that this app did not have (its GLOBAL_SALON_ASK_ENABLED is this app's
 * GLOBAL_STORE_ASK_ENABLED / globalStoreAskEnabled, already here). Each defaults OFF and is listed as "off" in
 * production-flags.json. Until the loop itself is ported (Phase 3+4) only `agent-loop/switch.ts` reads
 * AGENT_LOOP_ENABLED, and nothing on today's chat path imports it, so nothing a manager sees changes.
 */

/**
 * AGENT_LOOP_ENABLED (same name as the sibling app): the HR chat answered by one model with tools, step by step, until
 * it writes the reply (`lib/ai/agent-loop/`, ported later). Only for the signed-in users listed in AGENT_LOOP_USERS;
 * with that list unset or empty, nobody (`agent-loop/switch.ts`). Off, every turn is answered exactly as before.
 */
export function agentLoopEnabled(): boolean {
  return envFlag("AGENT_LOOP_ENABLED");
}

/**
 * THINKING_HEADROOM_ENABLED (the owner, 29 Nov 2026, from the chat latency report; default off; same flag in both apps).
 * The agent loop thinks (adaptive) inside each step's output allowance: 2,048 tokens on a standard turn. A step that
 * spent all of it thinking ended "length" with nothing written and was asked again (about 25 s lost, most of the 50 s+
 * tail). On, every loop call (a step, a step asked again, a hand-back) asks for its answer allowance plus
 * LOOP_THINKING_HEADROOM_TOKENS, so thinking never uses up the room for the answer. How much the model may think is not
 * changed (no budget, the same effort); only the ceiling is raised. The trace records each step's thinking tokens.
 * Off, as before (the agent loop's `run.ts`).
 */
export function thinkingHeadroomEnabled(): boolean {
  return envFlag("THINKING_HEADROOM_ENABLED");
}

/**
 * CURRENT_MANUAL_SCOPE_ENABLED (same name as the sibling app): after a match, keep the current JBA Policy Manual edition
 * and collapse identical sections (`knowledge/current-manual-scope.ts`). Off, the rows the database returned are used as
 * they are.
 */
export function currentManualScopeEnabled(): boolean {
  return envFlag("CURRENT_MANUAL_SCOPE_ENABLED");
}

/**
 * MANUAL_SECTION_DEDUPE_ENABLED (same name as the sibling app): one chunk per section heading among the current year's
 * manuals. Off, two copies of the same section with different text both stay.
 */
export function manualSectionDedupeEnabled(): boolean {
  return envFlag("MANUAL_SECTION_DEDUPE_ENABLED");
}

/**
 * PARALLEL_READS_ENABLED (the owner, 29 Nov 2026, from the chat latency report; default off; same flag in both apps).
 * Independent reads on the agent-loop path run side by side instead of one after another: the turn's setup reads before
 * the first model call (the chat's loop records, the open form as saved, the form library, the attached files; the
 * policy manual already ran beside them), and the forms-on-file reader's two independent reads of the caller (forms
 * visibility, HR approver). The card's on-file reads (prior actions, forms with HR, same-day forms, …) read that caller
 * once per turn instead of once each (a failed read is never kept). The same reads with the same inputs, awaited where
 * they were, so a failed read fails as before and the results are the same. Off, as before (the agent loop's `run.ts`
 * and `tools.ts`, `forms/chat-form-records.ts`).
 */
export function parallelReadsEnabled(): boolean {
  return envFlag("PARALLEL_READS_ENABLED");
}

/**
 * NEAR_MISS_NEVER_SEATED_ENABLED (same name as the sibling app): in the agent loop's find_staff, a close spelling is
 * never seated as the person; it is asked about, with the option to keep the name as typed. Off, as before.
 */
export function nearMissNeverSeatedEnabled(): boolean {
  return envFlag("NEAR_MISS_NEVER_SEATED_ENABLED");
}

/**
 * CARD_PERSON_THIS_REQUEST_ENABLED (port from the sibling app; the outside audit's wrong-person risk, approved by Pau,
 * 21 Nov 2026; same flag in both apps; default off). The agent loop seated a card's or form's person when ANY manager turn
 * in the chat held their name, or any earlier card was theirs: a name from an unrelated turn four turns back could put a
 * form on the wrong person (this app, 18 Nov 2026). On: the person must be named by the manager in this request: the turn
 * that asks for the form, or a manager turn after the chat's last card, after the last turn that named a different roster
 * person, or after a "who is this for?" (never a name only in the app's reply or a tool note); an earlier card for them
 * counts only while no different person was named since. Otherwise the loop asks who the form is for
 * (`ai/agent-loop/person-in-request.ts`). Off, as before.
 */
export function cardPersonThisRequestEnabled(): boolean {
  return envFlag("CARD_PERSON_THIS_REQUEST_ENABLED");
}

/**
 * FORM_DATE_IS_TODAY (Pau, 24 Nov 2026; default off; same flag in both apps): a form's Date is the day it is written,
 * never the incident's date, which stays in the account. A date the manager gives the form, and the day a Coaching
 * Form's coaching was held, still date it. See `forms/incident-dates.ts` decideFormDate. Off, as before.
 */
export function formDateIsTodayEnabled(): boolean {
  return envFlag("FORM_DATE_IS_TODAY_ENABLED");
}

/**
 * LATEST_INCIDENT_DATE (owner, 29 Nov 2026; port from the sibling app; default off; same flag in both apps): two or more
 * incident dates are never a question. The card is dated with the latest of them ("today", "yesterday" and "last
 * night" count), the reply says so in one line, and every date stays in the account. The incident's date still dates
 * the form, so the same-incident and forms-with-HR checks are unchanged. With FORM_DATE_IS_TODAY on, that rule wins.
 * See `forms/incident-dates.ts` latestIncidentDate and propose_form (`ai/agent-loop/tools.ts`). Off, as before.
 */
export function latestIncidentDateEnabled(): boolean {
  return envFlag("LATEST_INCIDENT_DATE_ENABLED");
}

/**
 * OPEN_FORMS_IN_CHAT (owner, 29 Nov 2026; port from the sibling app; default off; same flag in both apps). Every form
 * created or opened in a chat stays on screen as its own live editor, but the loop was told only of the newest message's
 * forms, and read_form / edit_form / open_form of an earlier one went through the forms-on-file privacy gates as if the
 * manager had never opened it. On, the chat sends every form open in it (`openFormInstancesFor`); the loop is told of
 * each (form, person, state), and reading or editing one of them is working on a form on screen. Each is still
 * re-checked against the caller's own access. Off, as before.
 */
export function openFormsInChatEnabled(): boolean {
  return envFlag("OPEN_FORMS_IN_CHAT_ENABLED");
}

/**
 * PRIOR_FORMS_UP_TO_TODAY (Pau, 24 Nov 2026; default off; same flag in both apps): "it needs to add all past forms". The
 * forms on file listed for "List previously received coaching and/or corrective action with date signed" (the draft) and
 * offered by the agent loop are every finalized Coaching and Corrective Action up to today, not only those dated before
 * this form's date. The form keeps its Date (the incident's day), so the same-incident check and "which date?" are
 * unchanged. Off, as before.
 */
export function priorFormsUpToTodayEnabled(): boolean {
  return envFlag("PRIOR_FORMS_UP_TO_TODAY_ENABLED");
}

/**
 * TYPED_EMPLOYEE_EVERY_CARD (port from the sibling app; its QA, 24 Nov 2026, live as an Admin; default off; same flag in both apps): "Draft a coaching
 * form for a performance concern for a made-up employee named Test Employee" drafted the Observation "… named the
 * employee Employee" and asked who the form was for, also after the answer "Test Employee"; "Draft a corrective action
 * form for a till shortage for Test Employee" put **Test** on the loop's card. The full name the manager typed as the
 * person ("<First> Employee", `forms/typed-employee-name.ts`) is the card's name on every card type, on both paths:
 * "named <First> Employee" is read as typed, the roster step keeps it as typed (never "the employee"), and the agent
 * loop's propose_form puts it on the card when the model passed only one of its words or none. Off, as before.
 */
export function typedEmployeeEveryCardEnabled(): boolean {
  return envFlag("TYPED_EMPLOYEE_EVERY_CARD_ENABLED");
}

/**
 * ADMIN_CARD_ASKS_SALON (port from the sibling app; its QA, 24 Nov 2026, live as an Admin; default off; same flag in both
 * apps): an admin's card for a person Woven lists at one store silently took that store though their form on file in the
 * Forms Register is at another. With the flag on, a store taken from Woven while this person's forms on file are at
 * another store is not taken: the card asks which, naming both. (An admin's card with no store already asks here.)
 * Stores named in the request still win; non-admins are unchanged. Off, as before.
 */
export function adminCardAsksSalonEnabled(): boolean {
  return envFlag("ADMIN_CARD_ASKS_SALON_ENABLED");
}

/**
 * LOOP_CARD_CITES_CONDUCT_LINE (port from the sibling app; its QA's live test, 24 Nov 2026; default off; same flag in both
 * apps): a loop card citing the Standards of Conduct for an incident the manual lists on its own line (a register
 * shortage, theft, insubordination, disrespect, absence from the work area) names that line beside the heading, at the
 * line's printed page: "Standards of Conduct — <the line>, JBA Policy Manual p.<n>" (`forms/specific-policy-topics.ts`
 * conductLineCitation), as the saved draft quotes it. Off, as before (the line's page, the heading's name).
 */
export function loopCardCitesConductLineEnabled(): boolean {
  return envFlag("LOOP_CARD_CITES_CONDUCT_LINE_ENABLED");
}

/**
 * CREATE_FORM_BUTTON_PICKS_FORM (port from the sibling app; Pau, 25 Nov 2026; default off; same flag in both apps): in the
 * sibling app, a manager pressed "Create a form from this conversation" three times; the agent loop told them to press
 * Create draft themselves with no card under its reply, then said no new card was made because a draft was already open.
 * This app's loop answers the button the same way. On: the button's turn tells the loop it was pressed and what is on
 * screen, the model picks the form the conversation needs and makes its card, a card on screen is proposed again so it is
 * under the reply (handed back once when it is not), and an open draft is named (`agent-loop/create-form-button.ts`).
 * Off, as before.
 */
export function createFormButtonPicksFormEnabled(): boolean {
  return envFlag("CREATE_FORM_BUTTON_PICKS_FORM_ENABLED");
}

/**
 * ANSWER_MODE_ON_LOOP (port from the sibling app; the owner, 26 Nov 2026: one engine for every answer mode; default
 * off): Quick and Detailed turns are answered by the agent loop, like Standard, instead of the older chat path
 * (`agent-loop/switch.ts` no longer skips them). The chosen mode reaches the loop as one line about the answer's length
 * (`agent-loop/prompt.ts`); Quick never shortens a card, a question the card needs or a policy citation. Off, Quick and
 * Detailed go to the older path as before.
 */
export function answerModeOnLoopEnabled(): boolean {
  return envFlag("ANSWER_MODE_ON_LOOP_ENABLED");
}

/**
 * GENERAL_ADVICE (port from the sibling app; the owner, 28 Nov 2026, asked "Should the AI give clearly labelled general
 * advice when company documents don't cover something? Never for policy, pay or legal.": "yes"; default off): when the
 * company documents have nothing on a general management question ("how do I run a good team huddle?"), the agent loop
 * and the chat may give short general advice under "General advice (not from <brand> documents):". Never on company
 * policy, pay, wages, benefits, scheduling rules, discipline or Corrective Action levels, legal or HR-legal questions
 * (those say it is not in the documents and point to HR or their manager), never mixed into a cited answer, never on a
 * form card (`ai/general-advice.ts`). Off, as before: "not in the knowledge base".
 */
export function generalAdviceEnabled(): boolean {
  return envFlag("GENERAL_ADVICE_ENABLED");
}

/**
 * ONE_CARD_PER_INCIDENT_ENABLED (port from the sibling app; its silent-failure scan, 29 Nov 2026; default off; same flag in both
 * apps). "coaching for <P> for closing duties on 11/24 and being late on 11/7 11/12", then "this is seperate": the loop
 * called propose_form twice in one turn for the same person and form. A reply carries one card, so the second replaced
 * the first, which was never shown, while the reply began "And here's …". On: a second card this turn for the same person
 * and form whose account names none of the first card's dates (another incident, read from the two accounts' dates,
 * never a word list) is refused; the first card stays, and the reply offers the other one next (`agent-loop/tools.ts`).
 * A re-proposal of the same card is unchanged. Off, as before.
 */
export function oneCardPerIncidentEnabled(): boolean {
  return envFlag("ONE_CARD_PER_INCIDENT_ENABLED");
}

/**
 * SAME_INCIDENT_CREATOR_READ_ENABLED (port from the sibling app; its silent-failure scan, 29 Nov 2026; default off; same flag in
 * both apps). propose_form's same-incident check reads the forms on file as the Forms Register does; Create's own gate
 * reads them as the form's creator. For a role that may create a Coaching Form but not open the Forms Register (none in
 * this app's saved permissions today; the sibling app's production has one), the check found nothing, made the card, and Create
 * then refused it on the card with a question nothing could answer. On: the loop's check reads as Create does (the
 * form's create permission and the same visibility), so the question is asked in the chat; a manager who may not open
 * the Forms Register is asked only whether it is a separate incident, here and at Create (`forms/same-incident.ts`).
 * Off, as before.
 */
export function sameIncidentCreatorReadEnabled(): boolean {
  return envFlag("SAME_INCIDENT_CREATOR_READ_ENABLED");
}

/**
 * FORM_NAME_CLOSE_SPELLING_ENABLED (port from the sibling app; its silent-failure scan, 29 Nov 2026; default off; same flag in
 * both apps): "make me a coching document for <P>" was answered "There's no \"coching document\" form in the library". A
 * word of a library form's own name typed one slip away reads as that word when the loop checks which form was asked
 * for (`agent-loop/tools.ts` quoteNamesForm, the shared `forms/typo-match.ts` reader). Off, as before.
 */
export function formNameCloseSpellingEnabled(): boolean {
  return envFlag("FORM_NAME_CLOSE_SPELLING_ENABLED");
}

/**
 * FORM_NAME_LAST_WORD_ENABLED (port from the sibling app, a54dac9; HR's own chats there, audited 8 Dec 2026; default off;
 * same flag in both apps): "create a transfer form" and "create a transfer form for <P>" were answered "There's no transfer
 * form in the forms library" — the Position Transfer Form is in it. A form of two or more words answers to its name's last
 * word ("Transfer") when no other form in the library has that word (`agent-loop/tools.ts` quoteNamesForm, given the
 * library). Off, as before.
 */
export function formNameLastWordEnabled(): boolean {
  return envFlag("FORM_NAME_LAST_WORD_ENABLED");
}

/**
 * ROLE_SLASH_STORE_ENABLED (port from the sibling app's ROLE_SLASH_SALON, 6efcb4c; HR's own chat there, audited 8 Dec 2026;
 * default off): "<title> / <store>" ("gm / dodge") names no store, so the letter has no location. A
 * store title's short form followed by "/" reads as "<title> at" for the store readers (`forms/place-from-cue.ts`). Off, as
 * before.
 */
export function roleSlashStoreEnabled(): boolean {
  return envFlag("ROLE_SLASH_STORE_ENABLED");
}

/**
 * OFFER_ROLE_SHORT_FORM_ENABLED (HR's own chats audited 8 Dec 2026; default off): "create offer letter for <P> for gm /
 * dodge" asked which offer letter. On the loop, when the letters' titles leave more than one, the role's short form
 * ("gm", "agm", read by `offerLetterTemplateKey`) picks one (`agent-loop/tools.ts`). Off, as before.
 */
export function offerRoleShortFormEnabled(): boolean {
  return envFlag("OFFER_ROLE_SHORT_FORM_ENABLED");
}

/**
 * OFFER_STORE_CHECK_EARLY_ENABLED (offer letters, 7 Dec 2026, Cursor PR #1279; default off): a General Manager letter's
 * Bonus location of "Atlantis" was saved, and only the PDF refused it. On: an offer letter's Location or Bonus location
 * that is not exactly one Buff City Soap store is refused when the letter is started (422), when the line is saved or
 * written by the chat (rejected, with "Enter a valid store"), and at Finalize (422); the form says so under the field.
 * A blank line is still allowed until it is sent (`forms/offer-letter-library.ts`, `forms/instances.ts`). Off, as
 * before: the line is saved as typed, and the PDF refuses it with its old message.
 */
export function offerStoreCheckEarlyEnabled(): boolean {
  return envFlag("OFFER_STORE_CHECK_EARLY_ENABLED");
}

/**
 * OPEN_FORM_STATE_IN_LOOP_ENABLED (port from the sibling app; its silent-failure scan, 29 Nov 2026; default off; same flag in both apps): the
 * manager finalized <P>'s 11/28 Coaching Form, and the loop went on saying "The Coaching Form for <P> above (dated
 * 11/28) is still open — press Create", then "you already have an open Coaching Form draft … only one draft per
 * person/form can be open at a time", and she merged two incidents onto one form. The loop's line named the open form
 * only by its id. On: it says the saved form's form, person, date and state (finalized: nothing to create, a change goes
 * on a revising draft; a draft: already created), read from the form, and that there is no one-draft-per-person rule
 * (`agent-loop/prompt.ts` openFormStateLine). Off, as before.
 */
export function openFormStateInLoopEnabled(): boolean {
  return envFlag("OPEN_FORM_STATE_IN_LOOP_ENABLED");
}

/**
 * SEPARATED_CARD_KEEPS_DATE_ENABLED (port from the sibling app; its silent-failure scan, 29 Nov 2026; default off; same flag in both apps): "make a
 * seperate incident" rebuilt <P>'s closing-duties card, whose account says 11/24 and whose earlier card in this chat was
 * dated 11/24, with no date: the turn's own words give none, so it said "Dated today — tell me if it was another day."
 * On: an incident card the model left undated, whose account states exactly one date that the manager typed in this
 * chat and that this person's earlier card in this chat carried (the server's card record), keeps that date. A date the
 * manager gives now, or several dates, are unchanged; with FORM_DATE_IS_TODAY on the form is dated today by design.
 * Off, as before.
 */
export function separatedCardKeepsDateEnabled(): boolean {
  return envFlag("SEPARATED_CARD_KEEPS_DATE_ENABLED");
}

/**
 * SIGNED_DAY_NOT_FORM_DATE_ENABLED (sibling app's silent-failure scan, 2 Dec 2026; default off): a Corrective
 * Action request that says a policy manual and a coaching were "signed" on earlier days was saved dated the manual's
 * signing day. A day written after "signed", "received", "given", "issued", "coached", "previously" or "prior" is an
 * earlier step's day, whatever the step was (a manual, a guide, an acknowledgement), as the incident-date reader already
 * reads it. On: such a day is never the form's date, unless the manager also gives it as an incident date. Off, as before.
 */
export function signedDayNotFormDateEnabled(): boolean {
  return envFlag("SIGNED_DAY_NOT_FORM_DATE_ENABLED");
}

/**
 * EXIT_ADDRESS_BARE_LABEL_ENABLED (a district manager's report, owner Pau, 7 Dec 2026; default off; same flag in both
 * apps): "… last day 12/12/26, address 12 Elm St" left the exit form's Permanent Address blank: the reader took an
 * address only after "permanent / home / mailing / current address" or "address is / address:". On: "address" followed
 * straight by a house number, and "lives at <house number> …", are read too, only when the words after it read as a
 * street (a street word such as St, Ave, Rd, Ln, or a ZIP code). Off, as before.
 */
export function exitAddressBareLabelEnabled(): boolean {
  return envFlag("EXIT_ADDRESS_BARE_LABEL_ENABLED");
}

/**
 * EXIT_METHOD_VERBAL_TOLD_ENABLED (a district manager's report, owner Pau, 7 Dec 2026; default off; same flag in both
 * apps): "She told her store manager <B> she quits" filled no How Employee Resigned: "Verbal" was read only from
 * "verbally" / "verbal notice", and only with RESIGN_METHOD_FOLLOWUP_ENABLED. On: "told <someone> (that) she / he / they
 * quit(s) / was quitting / is resigning" and "said she quits" are the person's spoken resignation, "Verbal" (unless a more
 * exact spoken channel, in person or phone call, is named). Off, as before.
 */
export function exitMethodVerbalToldEnabled(): boolean {
  return envFlag("EXIT_METHOD_VERBAL_TOLD_ENABLED");
}

/**
 * EXIT_REASON_FOR_PHRASE_ENABLED (a district manager's report, owner Pau, 7 Dec 2026; default off; same flag in both
 * apps): "quit for better pay" left Reason for Resignation blank: after "quit for" the reader took only "a / another / a
 * new / personal / family / health / medical …". On: "quit / resigned / leaving for better pay / more hours / higher pay /
 * school / college / childcare …" is read too; "for <Name>", "for her", "for today", "for 2 weeks" never are. Off, as
 * before.
 */
export function exitReasonForPhraseEnabled(): boolean {
  return envFlag("EXIT_REASON_FOR_PHRASE_ENABLED");
}

/**
 * EXIT_REQUEST_NAME_IS_SUBJECT_ENABLED (a district manager's report, owner Pau, 7 Dec 2026; default off; same flag in
 * both apps): "create exit for <A>. She told her store manager <B> she quits …" could make <B>'s exit card: the person is
 * whatever the model passes, and <B> is named in the manager's words. On: on the exit form, when this message asks for it
 * for a named person ("create / make / start / need an exit (form) for <A>", "termination / term for <A>") and the
 * model passes someone else, no card: reason_code exit_subject_is_request_name tells it to propose for <A>. And a person
 * whose every mention follows a title ("store manager <B>", "SM <B>", "DM <B>") is never the exit form's subject unless
 * the request names them. Off, as before.
 */
export function exitRequestNameIsSubjectEnabled(): boolean {
  return envFlag("EXIT_REQUEST_NAME_IS_SUBJECT_ENABLED");
}

/**
 * EXIT_TERM_SHORTHAND_ASKS_ENABLED (a district manager's report, owner Pau, 7 Dec 2026; default off; same flag in both
 * apps): "create exit for <A>, involuntary term", "immediate term for <A> exit form", "exit form for <A> - term" must be a
 * termination, or one plain question; never a resignation filed silently. On: an exit card the model makes as a
 * resignation (or with no type) while the manager's words for this request carry a termination word (TERMINATION_WORD:
 * "term", "involuntary", "terminate", "fired" …) and no resignation word (resign, quit, notice, two weeks, voluntary …)
 * is not made; the reply asks "Is this a termination or a resignation for <A>?". And a quote's "involuntary" never names
 * an option's "Voluntary" (in- / non- / un- is the opposite word, not a close spelling). Off, as before.
 */
export function exitTermShorthandAsksEnabled(): boolean {
  return envFlag("EXIT_TERM_SHORTHAND_ASKS_ENABLED");
}

/**
 * READ_VERB_NOT_CREATE_ENABLED (Pau, 7 Dec 2026; a district manager's report; default off; same flag in both apps): "look
 * for the exit form for <P>" and "recall <P>'s forms" started a new card: the rules book named only open / edit / put up /
 * pull up / show me as words that bring a form on file to the screen. On: a message that asks with a read verb for forms
 * (look for, look up, search, recall, dig up, find, pull up, bring up, show me, get me, where is, do we have, any … on
 * file) and with no word that asks to make one (`forms/read-not-create.ts`) never gets a card; propose_form refuses it
 * (read_requested) and the model lists what find_past_forms has on file, and the rules book names those verbs. Off, as
 * before.
 */
export function readVerbNotCreateEnabled(): boolean {
  return envFlag("READ_VERB_NOT_CREATE_ENABLED");
}

/**
 * NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED (Pau, 7 Dec 2026; default off; port from the sibling app, whose flag is
 * NON_SALON_EMPLOYEE_NO_LOCATION_ENABLED): "A policy review for a non-store employee (corporate office) must not ask for a
 * store." A card for someone who works at no store was asked "Which store is this about?", and no_store_evidence only
 * helped a global non-admin after the manager said so. On: the staff list carries Woven's non-store marker (a primary
 * location reviewed as `ignored`, or one named Corporate / Home Office / Support Center; `employee-roster.ts`), and a
 * global login's card (an admin's too) for that person, or for someone the manager says works at the corporate or home
 * office or at no store (no_store_evidence, or those words in the request), with no store typed and none of theirs in
 * scope, is filed with no store: ready, never asked which store, and the reply says so once (no_store). Off, as before.
 */
export function nonStoreEmployeeNoLocationEnabled(): boolean {
  return envFlag("NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED");
}

/**
 * BLANK_TEMPLATE_PREVIEW_ENABLED (Pau, 7 Dec 2026; default off; same flag in both apps): "'Show a blank <form>' must show
 * the template without asking for an employee." No loop tool showed a blank template, so the model called propose_form
 * and asked who the form was for. On: read_forms_guide takes blank: true and returns the one form's sections and field
 * labels from its published template (and the template page's link for a login that may open it); the rules book says a
 * blank form or a "<form> template" uses it, never propose_form and never a who-question; and propose_form refuses a
 * blank/template request that names nobody (blank_template_asked) instead of asking who it is for. Off, as before.
 */
export function blankTemplatePreviewEnabled(): boolean {
  return envFlag("BLANK_TEMPLATE_PREVIEW_ENABLED");
}

/**
 * FOLLOW_UP_DATE_REQUIRED_ENABLED (HR meeting, 9 Dec 2026; port from the sibling app; default off; same flag in both apps): HR:
 * "the manager submitting either the corrective action or the exit form they should always be the one to put in the
 * follow-up date." On: the agent loop sets no automatic follow-up date (today: the form date plus seven days) on any form
 * it creates (a date the manager stated still wins); a Corrective Action, exit form or offer letter card with no date
 * asks for one ("Follow-up date: not set — enter <first name>'s next scheduled shift."; an offer letter: "usually within 3
 * days"); Finalize and "Finalize and send for approval" refuse those forms without one; and the form's follow-up date
 * control says it is required. See `lib/forms/follow-up-required.ts`. Off, as before.
 */
export function followUpDateRequiredEnabled(): boolean {
  return envFlag("FOLLOW_UP_DATE_REQUIRED_ENABLED");
}

/**
 * GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED (port from the sibling app, 10 Dec 2026; default off; same flag in both
 * apps). The report: a screenshot showed every location at 10+ November Google reviews, but several finished below the
 * minimum. A month's figure leaves out reviews Google removed, so a removal found after the month closed lowered it with
 * nothing on screen to say so. On: each closed month shown also says, per store, how many reviews counted in it Google
 * removed after the month ended (the Month by month table, the leaderboard's single closed month, the chat block and
 * read_reviews). The figures themselves are unchanged. See `lib/google-reviews/closed-month-changes.ts`. Off, nothing
 * reads the removed reviews and every reader is as before.
 */
export function googleReviewsClosedMonthChangesEnabled(): boolean {
  return envFlag("GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED");
}

/**
 * GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED (port from the sibling app; managers, 11 and 18 Dec 2026: "a 1–2 day buffer /
 * month-end close sync"; default off; same flag in both apps). For the first GOOGLE_REVIEWS_CLOSE_BUFFER_DAYS days of a
 * month (default 2, 1–3) the month before is "Closing — final on <day>" on the page, the chat and read_reviews; it is
 * final once a complete sync of every store has run after the closing instant, and "removed by Google after" counts
 * only removals after it. See `lib/google-reviews/close-buffer.ts`. Off, every reader is as before.
 */
export function googleReviewsCloseBufferEnabled(): boolean {
  return envFlag("GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED");
}

/**
 * FOLLOW_UP_ANSWER_KEEPS_CREATE_ENABLED (Andrea's Corrective Action chat, 10–11 Dec 2026; default off; QA flips it). The
 * card asked "Follow-up date: not set — enter <first name>'s next scheduled shift." and the manager answered "her next
 * shift is sunday dec 13, payroll deduct does not apply": Dec 13 was not taken as the follow-up date but read as an
 * incident date, which reopened the form date, cleared it and hid the Create draft button, while the replies kept saying
 * "press Create"; "Create a form from this conversation" after two plain replies did not recover the card. On:
 * - the follow-up date the manager gives is the card's (`follow-up-answer.ts`): the model's reading of the turn, checked
 *   against the manager's quoted words (follow_up_date with follow_up_evidence), or, from the context, a single day after
 *   today in the answer to the card's follow-up question (an incident is never after today); it is kept on later cards for
 *   the person, saved by Create, and never one of the incident's dates. No date is ever filled in that the manager did
 *   not give;
 * - a ready card with no Create button says what it waits for (create_not_offered), the card record keeps why, and a reply
 *   with no Create button on screen never sends the manager to it (`no-create-reply.ts`);
 * - "Create a form from this conversation" finds this chat's latest card not yet created, not only the last reply's.
 * Off, as before.
 */
export function followUpAnswerKeepsCreateEnabled(): boolean {
  return envFlag("FOLLOW_UP_ANSWER_KEEPS_CREATE_ENABLED");
}

/**
 * CONFIRMED_SPELLING_IS_THIS_PERSON_ENABLED (port from the sibling app: its scan of a manager's exit-form chat, 16–17 Dec 2026;
 * default off; QA flips it; same flag in both apps). The manager's first message typed the person's surname one letter
 * off, gave every fact (last day, notice, rehire, "No payroll deducation.") and named herself, a roster person, as the one
 * notice was given to. The app asked "Did you mean <P>?", she said "Yes", and the card that followed had no payroll
 * answer, no last day and no rehire line: the first message was read as the other roster person's turn, because the
 * confirmed spelling was not taken as naming <P> there (the request's own turns, request_evidence and the payroll/level
 * evidence checks). The chat then asked her to say "no payroll deduct" again. On: a spelling the manager confirmed as this
 * roster person in this chat's own Did-you-mean names this person in every one of those checks, as a recorded name
 * correction already does (`agent-loop/tools.ts`). Another roster person named in that turn is a party to it, not its
 * owner. Off, as before.
 */
export function confirmedSpellingIsThisPersonEnabled(): boolean {
  return envFlag("CONFIRMED_SPELLING_IS_THIS_PERSON_ENABLED");
}

/**
 * POLICY_SECTION_WHOLE_ENABLED (ported from the sibling app, 18 Dec 2026; a manager's note to HR there: the policy was cut off and
 * they pasted it in; default off; QA flips it; same flag in both apps). Direct policy was read from the one chunk that
 * carries the section's heading, so the Standards of Conduct (four chunks in the pinned manual) was quoted as its opening
 * rule and one list item. On: the section is read through the chunks that continue it, quoted whole when it fits, and a
 * long list as its opening rule, the items that fit a loop card's account and its closing sentence, never ending inside
 * the list (`forms/section-quote.ts`). Off, as before.
 */
export function policySectionWholeEnabled(): boolean {
  return envFlag("POLICY_SECTION_WHOLE_ENABLED");
}
