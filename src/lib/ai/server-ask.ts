import "server-only";

import { withManagerFormChoice } from "./manager-form-choice";
import { withStoreAliases } from "./store-alias";
import { approvedManualConfirmed, manualDisplayTitle } from "@/lib/forms/official-policy-manual";
import { describedAttendanceKeys } from "@/lib/forms/ca-policy";
import { mayDescribeSection } from "@/lib/forms/named-policy-section";

import { MULTI_BRAND_MANUAL_TITLES, NAMED_HANDBOOK, PINNED_KNOWLEDGE_ROLES } from "@/config/company/knowledge";
import { COMPANY_REPORT_LOADERS } from "@/config/company/reports.server";
import { ACTIVE_BRAND } from "@/lib/brand";
import { CLAUDE_MAX_TOKENS, RETRIEVAL } from "@/lib/config/models";
import { MissingConfigurationError, liveReadiness } from "@/lib/config/server-env";
import { activePermissionMatrix, hasPermission } from "@/lib/permissions";
import { asksOnlyAboutFormsOnFile, isFormListQuestion, isFormRangeQuestion, isFormRecordsQuestion, loadFormRecords } from "@/lib/forms/chat-form-records";
import { asksHistoryFirstAdvice } from "@/lib/ai/coaching-how-to";
import { extractEmployeeNames } from "@/lib/forms/proposal";
import { namesAPerson } from "@/lib/forms/names-a-person";
import { priorFormsReadingForChat } from "@/lib/forms/prior-forms";
import { answersFormClarification } from "@/lib/forms/form-clarification";
import { buildFormInventory, publishedEntries } from "@/lib/forms/inventory";
import { detectInventoryQuestion, type InventoryQuestion } from "@/lib/forms/inventory-question";
import { withRosterOnlyNames } from "@/lib/forms/roster-only-names";
import {
  isEllipticalRegisterReference,
  resolveRegisterAnchor,
} from "@/lib/forms/register-anchor";
import { listTemplateSummaries, type TemplateSummary } from "@/lib/forms/repository";
import { asksAboutForms, detectTemplateIntent } from "@/lib/forms/template-intent";
import { PERFORMANCE_MANAGEMENT_FRAMEWORK } from "@/lib/knowledge/document-roles";
import { isFrameworkAvailable } from "@/lib/knowledge/framework-availability";
import { rowToCitation, type MatchedChunkRow } from "@/lib/knowledge/mappers";
import { buildHandbookNote, namesHandbook, selectHandbookCoverage } from "@/lib/knowledge/named-handbook";
import { isMultiBrandManual } from "@/lib/knowledge/brand-sections";
import { loadFullManualPlan, loadManualCitationPlan } from "@/lib/knowledge/full-manual-load";
import { SupabaseKnowledgeProvider } from "@/lib/knowledge/providers/supabase";
import type { RoleGrounding } from "@/lib/knowledge/role-grounding";
import { recallPeople } from "@/lib/chat/person-memory-store";
import {
  asksAboutRecords,
  CROSS_CHAT_NEUTRAL_REPLY,
  refersBack,
  withoutCrossChatClaims,
  type CrossChatCheck,
} from "@/lib/chat/cross-chat-guard";
import { reportById, routeReportQuestion } from "@/lib/reporting/registry";
import { resolveScopeFor } from "@/lib/reporting/scope/server";
import type { SourceCitation } from "@/types";

import { markStage } from "./chat-stage-timings";
import { held } from "./held-promise";
import { callClaude } from "./call-claude";
import { glossaryBlock } from "./glossary";
import { loadChatDataBlock } from "./chat-data-tools";
import { loadGoogleReviewsChatBlock } from "./google-reviews-chat-read";
import { factsVisibleInConversation, formatRecalledMemory, memoryCue } from "./chat-memory";
import { deliverFormProposal } from "./grounded-turn";
import { withTerseSlots } from "./terse-slots";
import { loadFewShotBlock } from "./feedback-examples";
import { applySelfCheck } from "./self-check-repair";
import { applyIntentExtraction } from "./intent-extraction";
import { turnPlanSteps, withPlanStepsTurn } from "./plan-steps-turn";
import { isQuestionNotForm } from "./question-not-form";
import { pinnedManualBlock, printedPageFromRetrieval } from "./policy-citation-fields";
import { recallMemory, rememberFact } from "./chat-memory-store";
import { finishChatTrace, openChatTrace, redactTraceText } from "./chat-trace";
import { chatTraceDraft, updateChatTrace } from "./chat-trace-store";
import {
  chatDataToolsEnabled,
  chatMemoryEnabled,
  chatParallelLoadsEnabled,
  chatStyleRulesEnabled,
  chatTraceEnabled,
  statedPlanStepsEnabled,
  fieldAccuracyEnabled,
  formToolsEnabled,
  hybridSearchEnabled,
  longContextEnabled,
  actionPlanSentencesEnabled,
  policyCitationEnabled,
  priorCoachingOptionalEnabled,
  queryRewriteEnabled,
  followupNewTopicRetrievalEnabled,
  reportBreakdownEnabled,
  intentExtractionEnabled,
  retrievalRecallEnabled,
  slotRetentionEnabled,
  printedPageOnlyEnabled,
  typedNameEnabled,
  antiLoopEnabled,
  formFullRemapEnabled,
  fullManualContextEnabled,
  fullManualWideGateEnabled,
  frameworkGeneralSectionsEnabled,
  reformatKeepsSourcesEnabled,
  crossChatReplyGuardEnabled,
  formsOnFileDateRangeEnabled,
  manualNegatedListNoteEnabled,
  questionNotFormEnabled,
  googleReviewsInChatEnabled,
  typoReadingCopyEnabled,
  caSalesPolicyEnabled,
  pastFormsBeforeLibraryEnabled,
  coachingCardPolicyEnabled,
  outOfDateIsTheProposalEnabled,
  policyPageOnCardEnabled,
  generalAdviceEnabled,
} from "@/lib/config/chat-quality-flags";
import { gateTexts, searchWithPlan } from "./continuation";
import { fieldsFromManagerText, mergeConfirmed, retainFieldsInReply } from "./form-field-state";
import { loadConversationFormState, saveConversationFormState } from "./form-state-store";
import { formCommandBypassesSearch, routeUnderstoodFormTurn } from "./form-tool-route";
import { understandFormTurn } from "./form-tool-understand";
import { formNameNotInLibrary, namesFormNotInLibrary, remapFormTurn, remapShouldRun, type FormRemapSlots } from "./form-full-remap";
import { formNotInLibraryReply, libraryOffersForm, namedFormsNotInChatReply } from "./form-not-in-library";
import { historyForRemap } from "./form-remap-scope";
import { withRemapDraftSources } from "./remap-draft-sources";
import { augmentIntakeQuestion } from "./intake-augment";
import { incidentFingerprint } from "@/lib/forms/incident-key";
import { prepareLongContext } from "./long-context-claude";
import { applyOptionalPriorCoaching } from "./prior-coaching-optional";
import { priorCoachingManagerText } from "./prior-coaching-denial";
import { rewriteRetrievalQuery } from "./query-rewrite-claude";
import { followUpOwnQuery } from "./query-rewrite";
import { matchHybridKnowledge } from "@/lib/knowledge/hybrid-match";
import { readRowsForBrand } from "@/lib/knowledge/brand-rows";
import { matchRecallKnowledge } from "@/lib/knowledge/recall-match";
import { withCardPolicyQuoted, withMappedPolicy } from "./violation-policy";
import type { RemapManual } from "./remap-incident";
import { withPolicyPagesOnCard } from "@/lib/forms/policy-page-on-card";
import { loadScopedRoster } from "@/lib/forms/employee-roster";
import { AiError } from "./errors";
import {
  answerInventoryQuestion,
  answerRegisterClarification,
  buildFormInventoryBlock,
} from "./form-answers";
import { resolveChatEntities } from "./entity-facts";
import { proposeFormForTurn, suggestFormsForTurn, type ChatActor } from "./form-proposal";
import { acceptedCaOffer, acceptedCaOfferTurn, caOfferLine, withCaOffer } from "./ca-offer";
import { rowsForQuestion } from "@/lib/knowledge/credential-redaction";
import { assembleGrounding } from "./grounding-assembly";
import { withManualReadingNotes } from "./manual-reading-notes";
import {
  citePolicyAnswer,
  citeRetrievedAnswer,
  retrievedLocatorPages,
  fullManualGroundingNote,
  keepRestatedFallbackMarkers,
  validateManualCitations,
  type CitedManualAnswer,
  type FullManualPlan,
  type FullManualSource,
} from "./full-manual-context";
import {
  buildGroundingBlock,
  buildSystemPrompt,
  extractUsedMarkers,
  stripMarkers,
  isCoachingFrameworkTitle,
  withGeneralAdviceRule,
  type GroundingChunk,
} from "./prompts";
import { ASKS_FOR_WRITING, generalAdviceVerdict, restrictedTopic, settledGeneralAdvice, settledGeneralPractice } from "./general-advice";
import { retrievalPlanFor } from "./retrieval-query";
import { earlierAnsweredTurn, isReformatTurn, keepEarlierSources } from "./reformat-turn";
import { slotOnlyRetrievalTopic } from "./slot-only-turn";
import { carriedPolicyTopic } from "./policy-carry-retrieval";
import { appPasswordHelpFor } from "./app-password-help";
import { redactSensitiveDefaults, withoutSensitiveDefaults } from "./sensitive-defaults";
import { withoutSharedSourceClaims } from "./sources-not-shared";
import { withNameBeforeTitle } from "./name-before-title";
import { withTypoReadingCopy } from "./typo-reading-copy";
import { protectedNameWords } from "./typo-name-words";
import type { AskRequest, AskResponse } from "./types";
import { keepManagerActionPlan } from "./manager-action-plan-reply";
import { withoutReportTurnsForForm } from "./report-turns";
import { withoutSourceMarkers, withoutSourceNotes } from "./source-note";
import { asksWhatOutOfDateMeans, cardTurn, outOfDateAnswer } from "./out-of-date-is-the-proposal";
import { withManagerNameGuard } from "./manager-name-guard";
import { withJobTitleFromWords } from "./job-title-from-words";
import { withCaWhatHappened } from "./ca-what-happened";
import { withCoachingWhatHappened } from "./coaching-what-happened";
import { withFreshDateReask } from "./date-reask-fresh";
import { withFirstNameAsk } from "./first-name-ask";
import { withCarriedPersonNotice } from "./carried-person-notice";
import { withoutPoliteLeadOnCard } from "./polite-about-request";
import { withExitOtherPersonNotOffered } from "./exit-other-person";
import { withoutLetterSigner } from "./letter-signer";
import { withFirstNameAnswerFor, withFirstNameSuggestFor } from "./first-name-suggest";
import { withManagerStatedTitle } from "./manager-title";
import { withReplyMatchesCard } from "./reply-matches-card";
import { withStarterFollowUp } from "./starter-follow-up";
import { withTitleOfTheEmployee } from "./title-of-the-employee";
import { withFullPositionTitle } from "./full-position-title";
import { withUnderPerformanceExplained } from "./under-performance-explained";
import { withProposalEditRules } from "./proposal-edit-rules";
import { cardTurnQuestion, takeOffStaysCard } from "./take-off-stays-card";
import { cardRequestTurn, listPolicyOnCard, withPolicyListedAtCreate } from "./list-policy-ask";
import { cardMetaTurn } from "./card-meta-turn";
import { withFormTypeSwitch, withSwitchNote, withSwitchSources } from "./form-type-switch";
import { withAdditionalStore } from "./additional-store";
import { withOutOfScopePlace } from "./out-of-scope-place";
import { withOwnPlace } from "./keeps-own-place";
import { withAmountUnknownAck } from "./amount-unknown-ack";
import { withUnreadDateAsk } from "./unread-date-ask";
import { withUnknownNameAsk } from "./unknown-name-ask";
import { amountTurnReply } from "./amount-turn";
import { withPayrollTypoAnswer } from "./payroll-typo-answer";
import { withTerminationStated } from "./termination-stated";
import { withWarningLevelFromClause } from "./warning-level-clause";
import { readerPropose, startFormReading, withoutStaleRosterNote } from "./reader/hook";

/** SENSITIVE_DEFAULTS_REDACT_ENABLED: a default password format or SSN digits are never shown to the model. */
function withoutSensitiveChunks<T extends { content: string }>(chunks: T[]): T[] {
  return chunks.map((chunk) => {
    const content = redactSensitiveDefaults(chunk.content);
    return content === chunk.content ? chunk : { ...chunk, content };
  });
}

/**
 * ============================================================================
 * THE GROUNDED ANSWER PATH — server-side, and only server-side
 * ============================================================================
 *
 *   question
 *     -> answer from the FORMS LIBRARY  (inventory / proposal gates, first)
 *     -> embed + retrieve top-k chunks  (match_knowledge_chunks / pgvector;
 *                                        a follow-up that finds nothing is
 *                                        retried with its anchor)
 *     -> pin required rule documents    (company knowledge config; a
 *                                        follow-up keeps its anchor's)
 *     -> pin a named handbook           (by identity, when the question
 *                                        names it; degrades)
 *     -> REFUSE if a required one is unhealthy      <- no model call at all
 *     -> attach report figures          (company report registry, when routed)
 *     -> merge into one ordered set     (assembleGrounding)
 *     -> Claude                         (Anthropic SDK, server-side)
 *     -> AskResponse + SourceCitation[] (built from RETRIEVED ROWS)
 *
 * Two properties this function is written to guarantee:
 *
 *   1. Citations are built from RETRIEVED ROWS, never from model output. The
 *      model chooses which of the numbered sources it used; the server decides
 *      what those numbers mean. A fabricated title or page number has no path
 *      into a SourceCitation.
 *
 *   2. Nothing here falls back to MockAIProvider. If configuration is missing
 *      or a service fails, this throws AiError and the route says so.
 *
 * @param actor The AUTHORIZED caller — role and scope, from the route's
 *   `authorizeRequest` context. A separate parameter from `request`, which is
 *   parsed from the request body: a caller must never be able to assert its own
 *   role or its own location assignment.
 * @param memory Whose earlier conversations may be recalled — the validated
 *   session's subject, from the route. Omitted, nothing is recalled.
 */
export async function answerQuestion(
  asked: AskRequest,
  actor: ChatActor,
  memory: { memoryOwnerId?: string } = {},
): Promise<AskResponse> {
  // OUT_OF_DATE_IS_THE_PROPOSAL_ENABLED: "what does out of date mean" in a form chat is about the card (ai/out-of-date-is-the-proposal.ts).
  const outOfDateTurn = outOfDateIsTheProposalEnabled() && asksWhatOutOfDateMeans(asked) ? cardTurn(asked) : null;
  if (outOfDateTurn) return outOfDateAnswer(await answerQuestion(outOfDateTurn, actor, memory));
  // CREATE_COMMAND_POINTS_TO_CARD_ENABLED / CARD_COMPLAINT_NOT_ACCOUNT_ENABLED: "create it" or "this proposal is out of
  // date" with only a card open is about the card: kept as it was, answered in one line (`ai/card-meta-turn.ts`).
  const aboutTheCard = cardMetaTurn(asked);
  if (aboutTheCard) return aboutTheCard.card ?? aboutTheCard.answer(await answerQuestion({ ...asked, question: aboutTheCard.from }, actor, memory));
  // TITLE_OF_THE_EMPLOYEE_ENABLED: a title the manager attached to another named person is never the card's Position (`ai/title-of-the-employee.ts`).
  // UNDER_PERFORMANCE_EXPLAINED_ENABLED: Under Performance asked for, the Standards of Conduct cited: the reply says why (`ai/under-performance-explained.ts`).
  const titled = withUnderPerformanceExplained(
    await withTitleOfTheEmployee(await answerQuestionAnyPath(asked, actor, memory), asked, () => loadRosterQuiet(actor)),
    asked,
  );
  // FULL_POSITION_TITLE_ENABLED: a whole typed company position ("Team Member Part Time") is the card's Position, not the shorter title inside it (`ai/full-position-title.ts`).
  const answered = withFullPositionTitle(titled, asked);
  // CARRIED_PERSON_NOTICE_ENABLED: a card whose person the manager last named before their last six turns says so (`ai/carried-person-notice.ts`).
  const noticed = withCarriedPersonNotice(answered, asked);
  // FORM_NAME_FROM_ROSTER_ENABLED, last: only roster people are the employee or a choice (`forms/roster-only-names.ts`).
  // REPLY_MATCHES_CARD_ENABLED, the very last step: the reply agrees with the finished card (`ai/reply-matches-card.ts`).
  // EXIT_OTHER_PERSON_NOT_SUBJECT_ENABLED: the letter's other person ("your General Manager, <B>") is never offered as the exit form's subject (`ai/exit-other-person.ts`).
  // STARTER_FOLLOW_UP_EXAMPLE_ENABLED: outermost — a home starter's "who?" / "which?" carries one example answer (`ai/starter-follow-up.ts`).
  return withStarterFollowUp(withReplyMatchesCard(withRosterOnlyNames(withExitOtherPersonNotOffered(noticed, asked))), asked);
}

async function answerQuestionAnyPath(
  asked: AskRequest,
  actor: ChatActor,
  memory: { memoryOwnerId?: string },
): Promise<AskResponse> {
  // CA_SALES_POLICY_ENABLED: "yes" to the Corrective Action offer is the request it offered (`ca-offer.ts`). Off, unchanged.
  const accepted = acceptedCaOffer({ question: asked.question, history: asked.history });
  /*
   * CA_OFFER_KEEPS_ACCOUNT_ENABLED: the accepted yes is first answered as the
   * turn the offer answered — her own words, asked for as a Corrective Action
   * Form — so the card's account is never the rewritten request sentence
   * (QA's MSB case M5). When her turn alone makes no card (the offer followed
   * words with no account), the yes is the employee the offer named, as the
   * answer to a Corrective Action Form: still no sentence of the app's, so
   * the card asks for what happened or shows only her words (and only if that
   * makes no card either, the request as before). Off, the request as before.
   */
  const kept = accepted ? acceptedCaOfferTurn({ question: asked.question, history: asked.history }) : null;
  // REPORT_NAME_NOT_A_PERSON_ENABLED: a form is never built from a question about a report. See `report-turns.ts`.
  const plain = withoutReportTurnsForForm(accepted ? { ...asked, question: accepted } : asked);
  let request = kept
    ? withoutReportTurnsForForm({
        ...asked,
        question: kept.account.content,
        questionMessageId: kept.account.id ?? asked.questionMessageId,
        history: kept.history,
        continueProposalTemplateKey: kept.templateKey,
      })
    : plain;
  /*
   * APP_PASSWORD_HELP_ENABLED: "I forgot my password" is answered about this
   * app's own sign-in, the "Forgot your password?" link (QA and Pau, 25 Oct
   * 2026). SENSITIVE_DEFAULTS_REDACT_ENABLED: no reply or cited excerpt ever
   * repeats a default password format or SSN digits (QA P0). Off, both are
   * the turn as before.
   */
  const passwordHelp = appPasswordHelpFor(request.question, request.history);
  if (passwordHelp) {
    return { content: passwordHelp, citations: [], coverage: "grounded" };
  }
  // FORM_TYPE_SWITCH: the switched card is drafted from the account, never from the switch turn (read on the turns as sent).
  // MANAGER_NAME_NOT_EMPLOYEE_ENABLED: last — the manager's own name is never the employee.
  // SOURCE_NOTE_GUARD_ENABLED: no note about a source ("[S1 doesn't actually cover …]") and no bare marker group ("[S12, S14]") reaches the reply on any path (`ai/source-note.ts`).
  const answer = async (turn: AskRequest) => {
    const guarded = withManagerNameGuard(withSwitchSources(withoutSensitiveDefaults(await answerQuestionTraced(turn, actor, memory), turn.question), turn), turn);
    return { ...guarded, content: withoutSourceMarkers(withoutSourceNotes(guarded.content)) };
  };
  let answered = await answer(request);
  const fallbacks = kept ? [withoutReportTurnsForForm({ ...asked, question: kept.employee, continueProposalTemplateKey: kept.templateKey }), plain] : [];
  for (const next of fallbacks) {
    if (madeCard(answered)) break;
    request = next;
    answered = await answer(request);
  }
  /*
   * CA_SALES_POLICY_ENABLED: a reply about a policy and an employee the roster
   * recognises ends with ONE offer to start a Corrective Action citing that
   * policy, on whichever path answered; a menu offering the Corrective Action
   * Form is replaced by it. Nothing is made until the manager says yes (Pau,
   * 4 Nov 2026; QA's live traces). Off, nothing is read or added.
   */
  if (!caSalesPolicyEnabled()) return answered;
  const offer = caOfferLine({
    history: request.history,
    question: request.question,
    questionMessageId: request.questionMessageId,
    roster: await loadRosterQuiet(actor),
  });
  return withCaOffer(answered, offer);
}

/** A reply that made, changed or opened a form: the accepted offer's card (CA_OFFER_KEEPS_ACCOUNT_ENABLED). */
function madeCard(response: AskResponse): boolean {
  return Boolean(response.formProposal || response.formUpdate || response.formOpened);
}

async function answerQuestionTraced(
  request: AskRequest,
  actor: ChatActor,
  memory: { memoryOwnerId?: string },
): Promise<AskResponse> {
  // TERSE_SLOT_READ_ENABLED: a terse "ca …" line is read as the long form.
  // NAME_BEFORE_TITLE_ENABLED: a two-word name right before a job title is the name.
  // TYPO_READING_COPY_ENABLED: "coahed", "amont", "Manger" are read as the words they can only be; names never.
  const names = typoReadingCopyEnabled() ? await protectedNameWords() : new Set<string>();
  // FORM_TYPE_SWITCH_ENABLED: "change to coaching" with the card open switches it to the other form.
  // ADDITIONAL_LOCATION_TAKEN_ENABLED: "Store: Kearney." from a manager who covers Kearney is read as the change it is.
  // FIRST_NAME_SUGGEST_ENABLED: "yes" to "Is this for **Quinn Marlowe**?" is read as that name.
  // STORE_ALIAS_ENABLED: a store named the managers' way ("dodge ne") is read as its roster name.
  // MANAGER_FORM_CHOICE_ENABLED: "needs CA", "write ca" are read as the form the manager chose.
  const read = withFormTypeSwitch(withAdditionalStore(withManagerFormChoice(withStoreAliases(withTerseSlots(withNameBeforeTitle(withTypoReadingCopy(await withFirstNameAnswerFor(request, actor), names))))), actor));
  if (!chatTraceEnabled()) return answerQuestionBody(read, actor, memory);
  const draft = openChatTrace({
    conversationId: request.conversationId,
    messageId: request.questionMessageId,
    userId: actor.subject,
    originalQuery: request.question,
    formInProgress: Boolean(request.continueProposalTemplateKey || request.openForm || request.activeFormInstanceId),
  });
  // FORM_EDIT_TOOL_IN_STREAM_ENABLED: slots.form_edit, keys and reasons only.
  if (request.formEditTool) draft.formEdit = request.formEditTool.trace;
  return finishChatTrace(draft, () => answerQuestionBody(read, actor, memory));
}

/*
 * STATED_PLAN_STEPS_ENABLED (ported from the sibling app's f062, Pau via QA, 20 Nov 2026): the turn keeps the plan
 * steps its intent reader kept, and a Corrective Action card built this turn carries them (`planSteps`); Create adds
 * them to the plan. Off, the turn is answered exactly as before (`answerQuestionTurn`).
 */
function answerQuestionBody(request: AskRequest, actor: ChatActor, memory: { memoryOwnerId?: string } = {}): Promise<AskResponse> {
  if (!statedPlanStepsEnabled()) return answerQuestionTurn(request, actor, memory);
  return withPlanStepsTurn(async () => withTurnPlanSteps(await answerQuestionTurn(request, actor, memory)));
}

/** STATED_PLAN_STEPS_ENABLED: a Corrective Action card built this turn carries the steps its intent reader kept. */
function withTurnPlanSteps(answered: AskResponse): AskResponse {
  const steps = turnPlanSteps();
  return answered.formProposal?.templateKey === "dpoa" && steps.length > 0 ? { ...answered, formProposal: { ...answered.formProposal, planSteps: steps } } : answered;
}

/** Last on every path: the Corrective Action card's Action Plan is the manager's or none. */
async function answerQuestionTurn(
  request: AskRequest,
  actor: ChatActor,
  memory: { memoryOwnerId?: string } = {},
): Promise<AskResponse> {
  // UNREAD_DATE_ASK_ENABLED: "last tuesday" the reader could not read is asked about, never dated today in silence.
  // CA_ASKS_WHAT_HAPPENED_ENABLED: a Corrective Action card with no account asks what happened (`ca-what-happened.ts`).
  // AMOUNT_UNKNOWN_ACK_ENABLED: "i dont know the amount" is answered, not met with the card alone.
  // OUT_OF_SCOPE_PLACE_SAID_ENABLED: "Store: Kearney." from a manager not assigned there is told so.
  // FORM_TYPE_SWITCH_AFTER_CREATE_NOTE_ENABLED: the form already created is said to stay as it is.
  // FIRST_NAME_SUGGEST_ENABLED: a first name alone is asked about from the manager's own roster.
  // FORM_EDIT_DATE_RULES_ENABLED: "add that …" / "change observation of offense to: …" edit the card's Issue.
  // MANAGER_WORDS_ONLY_ENABLED: the card's Position is the title the manager last stated ("ass't" is assistant).
  return keepManagerActionPlan(withManagerStatedTitle(withProposalEditRules(await withFirstNameSuggestFor(
    // OUT_OF_SCOPE_PLACE_KEEPS_OWN_ENABLED: the card goes back to the manager's own store, or asks which.
    withSwitchNote(withOutOfScopePlace(withOwnPlace(withAmountUnknownAck(
      withUnreadDateAsk(
        withPayrollTypoAnswer(
          withUnknownNameAsk(
            withFirstNameAsk(
              // TERMINATION_STATED_TICKS_ENABLED: a termination the manager stated is the card's level, with the approval line.
              withTerminationStated(withWarningLevelFromClause(withFreshDateReask(withJobTitleFromWords(withCoachingWhatHappened(withCaWhatHappened(await answerQuestionCore(request, actor, memory), request), request), request), request), request), request),
              request,
            ),
            request,
          ),
          request,
        ),
        request,
      ),
      request,
    ), request, actor), request, actor), request, "the Forms Register"),
    request,
    actor,
  ), request), request), request);
}

async function answerQuestionCore(
  request: AskRequest,
  actor: ChatActor,
  memory: { memoryOwnerId?: string } = {},
): Promise<AskResponse> {
  const readiness = liveReadiness();

  if (readiness.missing.length > 0) {
    throw new AiError(
      "not_configured",
      `${ACTIVE_BRAND.productName} is running in live mode but is not fully configured. Missing: ${readiness.missing.join(", ")}.`,
      503,
      readiness.missing,
    );
  }
  if (readiness.problems.length > 0) {
    throw new AiError("not_configured", readiness.problems.join(" "), 503);
  }

  /*
   * A QUESTION IS NEVER A FORM TURN (P0, live replay 25 Oct 2026). "what
   * policy does that fall under?" with a card open was written into What
   * happened, and "employee has been late twice. should i do a coaching or
   * corrective action" became a card filled from the turn before it. A
   * question skips the slot reader, the remap and the proposal and is
   * answered; an inventory question is still answered from the library, and an
   * open card is left as it was. A create or edit request, however it is
   * phrased, is not a question. See `question-not-form.ts`. Behind
   * QUESTION_NOT_FORM_ENABLED; off, every turn is routed as before.
   */
  // TAKE_OFF_STAYS_CARD_ENABLED: "take the policy off" with a card open is a card turn, never a question.
  const takeOffOnCard = takeOffStaysCard(request);
  // LIST_POLICY_IS_EDIT_ENABLED: "please list the policy" with only a card open is a card turn, never a question.
  const listPolicyCard = listPolicyOnCard(request);
  /* FORMS_ON_FILE_COUNTS_ENABLED (port from the sibling app, f081): "list ca for the month" lists forms on file; it never starts a new form. */
  const listsForms = isFormListQuestion(request.question, request.context.todayIso);
  const askedQuestion = listsForms || (!takeOffOnCard && !listPolicyCard && questionNotFormEnabled() && isQuestionNotForm(request.question, request.history));
  if (intentExtractionEnabled() && !askedQuestion) {
    markStage("intent_extraction");
    const prepared = await applyIntentExtraction({ request, actor });
    if (prepared.clarification) return prepared.clarification;
    request = prepared.request;
  }

  /* ---------------------------------------------------------- forms -- */
  /*
   * THE LIBRARY IS THE AUTHORITY FOR ANYTHING ABOUT FORMS. A question about
   * the library is answered from the library; only a request for a form
   * proposes one. Both detectors are pure and run before anything is read.
   */
  const libraryReading = detectInventoryQuestion(request.question);
  const formReading = detectTemplateIntent(request.question);
  /*
   * PAST_FORMS_BEFORE_LIBRARY_ENABLED (Pau, 5 Nov 2026, sf-s29): a message
   * the forms library would answer — a question about the library, or a form
   * named without asking to make one ("are there any coaching and ca's for
   * <name>" reads as the Corrective Action, not requested) — that names a
   * person or asks about forms already on file is answered from the forms on
   * file: the past-forms lookup below runs for it, and the library answer
   * steps aside. A request to make a form is never one of these.
   */
  const pastFormsFirst =
    pastFormsBeforeLibraryEnabled() &&
    (libraryReading.kind !== "none" || (formReading.kind === "corrective_action" && !formReading.requestedCreation)) &&
    // Only a message that names a person: a library question naming nobody keeps the library answer (`forms/names-a-person.ts`).
    namesAPerson(request.question);
  const detected: InventoryQuestion = pastFormsFirst ? { kind: "none" } : libraryReading;
  /*
   * A QUESTION ABOUT FORMS ALREADY ON FILE NAMES A FORM WITHOUT ASKING FOR ONE.
   * "Does Dana have a previous CA form?" reads as naming the Corrective Action
   * Form, and "past corrective action form for Marcus" as asking for one for
   * Marcus; either would get a proposal card nobody asked for. Unless the
   * sentence also says to make one, it is answered from the Forms Register
   * below. See `chat-form-records.ts`.
   */
  const spokenIntent: ReturnType<typeof detectTemplateIntent> =
    pastFormsFirst || asksOnlyAboutFormsOnFile(request.question) ? { kind: "none" } : formReading;
  const elliptical = isEllipticalRegisterReference(request.question);

  /*
   * ONE READ OF THE LIBRARY PER TURN, SETTLED RATHER THAN AWAITED: on a forms
   * turn a failure is fatal (the question IS about the library); on any other
   * turn it is survivable and the forms block is simply omitted.
   */
  const summariesPromise = listTemplateSummaries().then(
    (rows) => ({ ok: true as const, rows }),
    (error: unknown) => ({ ok: false as const, error }),
  );

  const knowledge = new SupabaseKnowledgeProvider();

  let inventoryQuestion: InventoryQuestion = detected;
  if (elliptical) {
    const settled = await summariesPromise;
    if (settled.ok) {
      const anchor = resolveRegisterAnchor({
        history: request.history,
        templateNames: publishedEntries(buildFormInventory(settled.rows, actor)).map(
          (entry) => entry.name,
        ),
      });
      if (anchor.ambiguous) {
        return answerRegisterClarification({ named: anchor.named, role: actor.role });
      }
      if (anchor.register === "knowledge") {
        inventoryQuestion = { kind: "none" };
      } else if (anchor.register === "forms" && inventoryQuestion.kind === "none") {
        inventoryQuestion = { kind: "location" };
      }
    }
  }

  const formsTurn =
    inventoryQuestion.kind !== "none" ||
    spokenIntent.kind !== "none" ||
    Boolean(request.continueProposalTemplateKey) ||
    // "The form", answering "guidance, or a … Form?".
    answersFormClarification(request.history, request.question) ||
    // Board f099: "create a store manager interview for …" asks for a form the library has no title for.
    namesFormNotInLibrary(request.question);

  if (formsTurn) {
    const settled = await summariesPromise;
    if (!settled.ok) {
      throw new AiError(
        "retrieval_failed",
        "The form library could not be read, so nothing was said about which forms exist. Nothing was answered from memory.",
        502,
      );
    }
    const summaries = settled.rows;

    const inventoryAnswer = answerInventoryQuestion({
      question: inventoryQuestion,
      inventory: buildFormInventory(summaries, actor),
      role: actor.role,
      namedTemplateKey: spokenIntent.kind === "explicit" ? spokenIntent.templateKey : null,
    });
    if (inventoryAnswer) return inventoryAnswer;

    // Board f099: a form the library has no title for is said so, with the forms that exist; an open card stays as it was.
    if (namesFormNotInLibrary(request.question) && !libraryOffersForm(summaries, actor, formNameNotInLibrary(request.question))) {
      return formNotInLibraryReply(summaries, actor, formNameNotInLibrary(request.question), request.continueProposalTemplateKey ?? null);
    }
    // f099 with the interviews published (Pau, 23 Nov: BCS terms in the forms): forms found by name that the chat cannot start are said so.
    const notInChat = namesFormNotInLibrary(request.question)
      ? namedFormsNotInChatReply(summaries, actor, formNameNotInLibrary(request.question), request.continueProposalTemplateKey ?? null)
      : null;
    if (notInChat) return notInChat;

    // Hidden templates are already left out of `summaries`; one listed but not published is not filled by the remap either.
    const unpublished = buildFormInventory(summaries, actor)
      .entries.filter((entry) => !entry.published)
      .map((entry) => entry.templateKey);
    if (
      !askedQuestion &&
      formFullRemapEnabled() &&
      remapShouldRun({
        question: request.question,
        history: request.history,
        formsTurn,
        continueTemplateKey: request.continueProposalTemplateKey ?? null,
        unpublished,
      })
    ) {
      const roster = await loadRosterQuiet(actor);
      let history: { role: string; content: string }[] = request.history;
      let saved: Partial<FormRemapSlots> | null = null;
      if (actor.subject && request.conversationId) {
        try {
          const scoped = await historyForRemap({
            userId: actor.subject,
            conversationId: request.conversationId,
            history: request.history,
          });
          history = scoped.history;
          saved = scoped.saved;
        } catch {
          // A store miss keeps this request's own history. It does not read another chat.
          history = request.history;
        }
      }
      // One manual read for the remap and the card's printed page (POLICY_PAGE_ON_CARD_ENABLED).
      let remapManual: Promise<RemapManual | null> | null = null;
      const readRemapManual = () =>
        (remapManual ??= new SupabaseKnowledgeProvider()
          .fetchOfficialPolicyManual(ACTIVE_BRAND.knowledgeScopeId)
          .then((manual) =>
            manual.ok
              ? { documentId: manual.documentId, documentTitle: manual.documentTitle, documentCategory: manual.documentCategory ?? null, chunks: manual.chunks }
              : null,
          ));
      const remapped = await remapFormTurn({
        question: request.question,
        history,
        today: request.context.todayIso,
        continueTemplateKey: request.continueProposalTemplateKey ?? null,
        people: roster,
        saved,
        unpublished,
        // Read only with REMAP_INCIDENT_FIX_ENABLED on, so the card cites the section and page.
        policyManual: readRemapManual,
      });
      // REMAP_DRAFT_SOURCES_ENABLED: the card names the turns its draft is written from.
      if (remapped) {
        const paged = policyPageOnCardEnabled() ? await withCardPolicyPages(remapped, readRemapManual) : remapped;
        return withRemapDraftSources(paged, request);
      }
    }

    let manualRead: ReturnType<SupabaseKnowledgeProvider["fetchOfficialPolicyManual"]> | null = null;
    const readManual = () =>
      (manualRead ??= new SupabaseKnowledgeProvider().fetchOfficialPolicyManual(ACTIVE_BRAND.knowledgeScopeId));
    /*
     * AI_READS_CODE_CHECKS_ENABLED: the reader starts here, beside the
     * proposal, and is merged into it once today's code reading is known
     * (`reader/hook.ts`). Off, `readerPropose` is the proposal call itself.
     */
    const reading = askedQuestion ? null : startFormReading(request, actor);
    // LIST_POLICY_IS_EDIT_ENABLED: with only a card open, the card is proposed again from the manager's last turn.
    // POLITE_ABOUT_STAYS_CARD_ENABLED: "can you make it for <topic>" on an open card is proposed without its polite lead (`ai/polite-about-request.ts`).
    // EXIT_LETTER_SIGNER_NOT_SUBJECT_ENABLED: a letter's "<C>, District Manager" sign-off is not proposed as the form's person (`ai/letter-signer.ts`).
    const proposalQuestion = listPolicyCard ? cardRequestTurn(request) : await questionForProposal({ ...request, question: withoutLetterSigner({ question: withoutPoliteLeadOnCard(request) }) }, actor);
    // AI_READS_CODE_CHECKS_ENABLED: no "couldn't find" line about the name the reader put on the card.
    const proposeFrom = async (question: string, questionMessageId = request.questionMessageId) => withoutStaleRosterNote(await deliverFormProposal({
      request,
      actor,
      question,
      // LIST_POLICY_IS_EDIT_ENABLED: the card shows its policy line, or says the policy is listed on the draft at Create.
      decorate: async (response) => (listPolicyCard ? withPolicyListedAtCreate(await decorateFormAnswer(request, actor, response)) : decorateFormAnswer(request, actor, response)),
      propose: readerPropose(reading, request, (question) => proposeFormForTurn({
      history: request.history,
      question,
      questionMessageId,
      actor,
      continueTemplateKey: request.continueProposalTemplateKey,
      summaries,
      today: request.context.todayIso,
      /*
       * WHETHER THE CORRECTIVE-ACTION LADDER CAN BE SHOWN, asked only when a
       * turn needs it (a metric on its own, "what comes after coaching?").
       * Read from the Performance Management Framework's own identity, as the
       * reference platform does; without the document the ladder is not
       * described from general knowledge.
       */
      progressionAvailable: () =>
        isFrameworkAvailable(
          new SupabaseKnowledgeProvider(),
          PERFORMANCE_MANAGEMENT_FRAMEWORK,
          ACTIVE_BRAND.knowledgeScopeId,
        ),
      /*
       * THE PINNED POLICY MANUAL, read only when a Corrective Action request
       * names a policy by a name the forms do not know ("violating visitors at
       * work policy"), so the reply can name the manual's own section.
       */
      policyManual: async () => {
        const manual = await readManual();
        return manual.ok ? manual.chunks : null;
      },
      /*
       * The JBA Policy Manual is the approved source whether it was tagged or
       * found by its name (Pau, 23 Oct 2026). The citation is still the
       * section and the printed page. One read serves both.
       */
      policyManualIdentity: async () => {
        const manual = await readManual();
        return manual.ok
          ? { title: manualDisplayTitle(manual.documentTitle), confirmed: approvedManualConfirmed(manual) }
          : null;
      },
      /*
       * THE EMPLOYEE'S FORMS ALREADY ON FILE, read only for a Corrective
       * Action so its history is read back before the form is created. See
       * `prior-forms.ts`.
       */
      priorFormsOnFile: (employeeName, locationId) => priorFormsReadingForChat(actor, employeeName, locationId),
    })),
    }));
    markStage("form_proposal");
    let proposal = askedQuestion ? null : await proposeFrom(proposalQuestion);
    // TAKE_OFF_STAYS_CARD_ENABLED: a take-off the open intake did not carry on is proposed again from the manager's
    // last turn; this turn's words stay in the request, for the card's own readers. Off, never.
    if (takeOffOnCard && !proposal) {
      // The card is proposed from the manager's last request turn, so its draft is written from that turn's words; this
      // take-off turn is added to its sources, so the draft also sees the policy taken off (coding 5, 8 Nov 2026).
      const card = await proposeFrom(cardTurnQuestion(request), (request.history ?? []).filter((turn) => turn.role === "user").at(-1)?.id ?? request.questionMessageId);
      const fp = card?.formProposal;
      proposal = fp && request.questionMessageId && !fp.sourceMessageIds.includes(request.questionMessageId)
        ? { ...card, formProposal: { ...fp, sourceMessageIds: [...fp.sourceMessageIds, request.questionMessageId] } }
        : card;
    }
    // Flags off: decoration returns the same proposal, and the forms-library
    // answer returns here, before retrieval.
    // COACHING_CARD_POLICY_ENABLED: a Coaching card cites the policy its account falls under (`forms/coaching-card-policy.ts`).
    if (proposal && coachingCardPolicyEnabled()) {
      return await quoteCardPolicy(await (await import("./coaching-card-policy-answer")).withCoachingCardPolicyOnAnswer(proposal, request, readManual), readManual);
    }
    if (proposal && policyCitationEnabled()) proposal = await quoteCardPolicy(proposal, readManual);
    if (proposal) return proposal;
    // AMOUNT_TURN_STAYS_ENABLED: "i dont know the amount" with a card open is the form's, not a policy question.
    const amountReply = amountTurnReply(request);
    if (amountReply) return amountReply;
  }

  /*
   * FORM COMMANDS THE PHRASE LIST MISSED. Off unless FORM_TOOLS_ENABLED.
   * A turn the existing detectors already claimed is left on that path.
   * A tool failure returns null and this falls through to retrieval.
   */
  if (formToolsEnabled() && !formsTurn) {
    markStage("form_understand");
    const roster = slotRetentionEnabled() ? await loadRosterQuiet(actor) : [];
    const stored = await storedFields(request, actor);
    // A question is answered, never read as a form command (`question-not-form.ts`).
    const understood = askedQuestion ? null : await understandFormTurn({
      question: request.question,
      history: request.history,
      today: request.context.todayIso,
      openTemplateKey: request.continueProposalTemplateKey ?? null,
    });
    if (understood && formCommandBypassesSearch(understood)) {
      const settled = await summariesPromise;
      if (!settled.ok) {
        throw new AiError(
          "retrieval_failed",
          "The form library could not be read, so nothing was said about which forms exist. Nothing was answered from memory.",
          502,
        );
      }
      const summaries = settled.rows;
      let manualRead: ReturnType<SupabaseKnowledgeProvider["fetchOfficialPolicyManual"]> | null = null;
      const readManual = () =>
        (manualRead ??= new SupabaseKnowledgeProvider().fetchOfficialPolicyManual(ACTIVE_BRAND.knowledgeScopeId));
      const routed = await routeUnderstoodFormTurn({
        reading: understood,
        question: request.question,
        history: request.history,
        today: request.context.todayIso,
        openTemplateKey: request.continueProposalTemplateKey ?? null,
        previous: stored ?? undefined,
        roster,
        propose: async (adjusted) =>
          deliverFormProposal({
            request,
            actor,
            question: await questionForProposal({ ...request, question: withoutLetterSigner(adjusted) }, actor),
            decorate: (response) => decorateFormAnswer(request, actor, response),
            propose: (question) => proposeFormForTurn({
            history: request.history,
            question,
            questionMessageId: request.questionMessageId,
            actor,
            continueTemplateKey: adjusted.continueTemplateKey,
            summaries,
            today: request.context.todayIso,
            progressionAvailable: () =>
              isFrameworkAvailable(
                new SupabaseKnowledgeProvider(),
                PERFORMANCE_MANAGEMENT_FRAMEWORK,
                ACTIVE_BRAND.knowledgeScopeId,
              ),
            policyManual: async () => {
              const manual = await readManual();
              return manual.ok ? manual.chunks : null;
            },
            policyManualIdentity: async () => {
              const manual = await readManual();
              return manual.ok
                ? { title: manualDisplayTitle(manual.documentTitle), confirmed: approvedManualConfirmed(manual) }
                : null;
            },
            priorFormsOnFile: (employeeName, locationId) => priorFormsReadingForChat(actor, employeeName, locationId),
          }),
          }),
      });
      if (routed) {
        await persistFields(request, actor, routed.fields);
        return routed.response;
      }
    }
  }

  /*
   * WHO AND WHICH STORE THE QUESTION NAMES — answered outright when the question
   * is only a lookup, otherwise attached as verified records. Deterministic and
   * read-only; see `entity-facts.ts`.
   */
  markStage("entities");
  const entities = await resolveChatEntities({ question: request.question, history: request.history, actor });
  if (entities.direct) return entities.direct;

  /* ------------------------------------------------------- retrieve -- */
  /*
   * WHAT THIS MANAGER TOLD BUBBLES BEFORE about the people this conversation
   * names — their own earlier conversations and the forms they filed, nobody
   * else's. Started here, after every forms branch and the direct lookup have
   * had their chance to return, so neither pays for it; it runs alongside
   * retrieval and never rejects. See `chat/person-memory-store.ts`.
   */
  /*
   * CROSS_CHAT_REPLY_GUARD_ENABLED: another chat is quoted only when the
   * manager refers back to one, and a name typed as a whole turn on its own
   * must be on this caller's roster. See `chat/cross-chat-guard.ts`.
   */
  const crossChatGuard = crossChatReplyGuardEnabled();
  const memoryPromise = memory.memoryOwnerId
    ? recallPeople({
        userId: memory.memoryOwnerId,
        question: request.question,
        history: request.history,
        conversationId: request.conversationId,
        userName: request.context.userName,
        ...(crossChatGuard
          ? {
              crossChatGuard: true,
              roster: () => loadScopedRoster(actor.scope),
              todayIso: request.context.todayIso,
            }
          : {}),
      })
    : Promise.resolve(null);

  /*
   * FORMS ALREADY ON FILE. "Does Wren have previous coachings?" used to be
   * answered with "I can't look that up — check the Forms Register", when the
   * register is this app's own table. A question about existing forms now
   * reads it, as the AUTHORIZED actor and under exactly the visibility that
   * screen applies — see `chat-form-records.ts`. Never rejects: a failed read
   * becomes a block that says so.
   */
  /*
   * CROSS_CHAT_REPLY_GUARD_ENABLED: the register is read for a QUESTION about
   * records ("does she have previous coachings?") or a refer-back, not for a
   * form request that mentions history ("do verbal for team member … previous
   * coaching jba manual 11-1-26"), and each row says who created it.
   */
  const readsFormRecords =
    listsForms ||
    pastFormsFirst ||
    /*
     * Port of the sibling app (the owner, 28 Nov 2026): coaching or corrective-action advice that names an employee
     * starts from their forms on file (`coaching-how-to.ts`, HISTORY_FIRST_LINE), so it reads them as a question does.
     */
    (asksHistoryFirstAdvice(request.question, request.history) && extractEmployeeNames(request.question).length > 0) ||
    ((isFormRecordsQuestion(request.question) ||
      (formsOnFileDateRangeEnabled() && isFormRangeQuestion(request.question, request.context.todayIso))) &&
      (!crossChatGuard || asksAboutRecords(request.question) || refersBack(request.question, request.history)));
  const formRecordsPromise = readsFormRecords
    ? loadFormRecords({
        actor,
        question: request.question,
        previousQuestion: previousManagerTurn(request),
        today: request.context.todayIso,
        ...(crossChatGuard ? { markCreator: true } : {}),
        ...(formsOnFileDateRangeEnabled() || listsForms ? { narrowFromQuestion: true } : {}),
      })
    : Promise.resolve(null);

  /*
   * THE RETRIEVALS RUN TOGETHER. None depends on another.
   *
   * WHICH REPORTS THIS QUESTION NEEDS: the question's own words route through
   * the company report registry, and a report context ("ask about this
   * report") always adds its own report. The scope passed to every loader is
   * the AUTHORIZED actor's — never anything from the request.
   */
  const routedReports = routeReportQuestion(request.question);
  const contextReport = request.reportContext?.reportId ?? null;
  const reportIds = [...new Set([...(contextReport ? [contextReport] : []), ...routedReports])].filter(
    (id) => reportById(id) !== undefined,
  );

  const briefingPromise =
    reportIds.length > 0 ? loadBriefings(reportIds, request, actor) : Promise.resolve(null);

  /*
   * PINNED RULE DOCUMENTS. Configured per company; each names the questions
   * that need it and whether its absence refuses the turn or degrades it.
   *
   * A FOLLOW-UP KEEPS ITS ANCHOR'S DOCUMENTS. "And for part-timers?" after a
   * question that pinned a rule document needs the same rules, so a fragment
   * is tested together with the nearest standalone manager turn — the
   * reference platform's continuation walk, bounded and never reading an
   * assistant turn. See `continuation.ts`.
   */
  const texts = gateTexts(request.question, request.history);
  const pinnedWanted = PINNED_KNOWLEDGE_ROLES.filter((entry) =>
    entry.isWanted
      ? entry.isWanted({ question: request.question, history: request.history })
      : entry.triggers.some((trigger) => texts.some((text) => trigger.test(text))),
  );
  const pinnedPromise = Promise.all(
    pinnedWanted.map(async (entry) => ({
      entry,
      result: await knowledge.fetchRoleGrounding(entry.role, request.scopeId),
    })),
  );

  /*
   * A HANDBOOK THE QUESTION NAMES, read by identity. Degrades: a failed lookup
   * leaves ordinary retrieval standing and adds no note. Off unless the
   * company configures `NAMED_HANDBOOK`.
   */
  const handbookPromise = namesHandbook(request.question, NAMED_HANDBOOK)
    ? knowledge.fetchNamedHandbook(NAMED_HANDBOOK!.identity, request.scopeId)
    : Promise.resolve(null);

  /*
   * Only the query changes: the model is still given the question as typed.
   * When the flag is on, a short follow-up is anchored to the earlier turn
   * and the query is then phrased in the manual's terms. SKIP keeps a form
   * command as typed. See `retrievalPlan` and `retrieval-query.ts`.
   */
  /*
   * A TURN THAT ONLY FILLS IN A DETAIL — "She works at Grand Island", "It
   * happened on 10-21" — is searched with the conversation's topic, not its
   * own words, which found recipe and event pages (conv_mvnljjl32xlit48).
   * See `slot-only-turn.ts`.
   */
  // POLICY_CARRY_RETRIEVAL_ENABLED: "just make it" is searched with the policy named earlier (QA item 10).
  const slotTopic = slotOnlyRetrievalTopic(request.question, request.history) ?? carriedPolicyTopic(request.question, request.history);
  markStage("query_rewrite");
  const rewrittenQuestion = slotTopic
    ? slotTopic
    : queryRewriteEnabled()
      ? await rewriteRetrievalQuery({
          question: request.question,
          history: request.history,
          fallback: request.question,
        })
      : request.question;
  /*
   * FOLLOWUP_NEW_TOPIC_RETRIEVAL_ENABLED: a follow-up that names documents of
   * its own is searched on them when the rewrite kept only the earlier
   * subject (ported from the sibling app, QA Round 17). See `followUpOwnQuery`.
   */
  const retrievalQuestion =
    followupNewTopicRetrievalEnabled() && !slotTopic
      ? followUpOwnQuery({
          question: request.question,
          history: request.history,
          rewritten: rewrittenQuestion,
          ownWords: request.question,
        })
      : rewrittenQuestion;
  updateChatTrace({ rewrittenQuery: retrievalQuestion === request.question ? null : retrievalQuestion });
  const plan = retrievalPlanFor({
    question: retrievalQuestion,
    history: request.history,
    openForm: request.openForm ?? null,
  });
  const limit = pinnedWanted.length > 0 ? RETRIEVAL.roleAugmentedTopK : RETRIEVAL.topK;

  let rows: MatchedChunkRow[];
  try {
    /* K1 port: the shared manual's rows reach the answer as this company reads them, on every retriever (`brand-rows.ts`). */
    const search = async (query: string) =>
      readRowsForBrand(
        await (retrievalRecallEnabled()
          ? matchRecallKnowledge({ query, scopeId: request.scopeId, limit })
          : hybridSearchEnabled()
            ? matchHybridKnowledge({ query, scopeId: request.scopeId, limit })
            : knowledge.match({ query, scopeId: request.scopeId, limit })),
      );
    markStage("retrieval");
    rows = await searchWithPlan(plan, search, limit);
    /*
     * A REFORMAT TURN KEEPS THE SOURCES OF THE ANSWER IT REFORMATS
     * (REFORMAT_KEEPS_SOURCES_ENABLED). "Make this a downloadable document" is
     * searched again with the question that answer was written for, and those
     * rows go first, so the model is not left "correcting" claims whose sources
     * it can no longer see. Ported from the sibling app. See `reformat-turn.ts`.
     */
    const earlier =
      reformatKeepsSourcesEnabled() && isReformatTurn(request.question, request.history)
        ? earlierAnsweredTurn(request.history)
        : null;
    if (earlier) {
      const earlierPlan = retrievalPlanFor({
        question: earlier.question,
        history: earlier.history,
        openForm: request.openForm ?? null,
      });
      rows = keepEarlierSources(await searchWithPlan(earlierPlan, search, limit), rows, limit);
    }
  } catch (error) {
    if (error instanceof MissingConfigurationError) {
      throw new AiError("not_configured", error.message, 503, error.missing);
    }
    throw new AiError(
      "retrieval_failed",
      "The company knowledge base could not be searched, so no answer was produced. Nothing was answered from memory.",
      502,
    );
  }

  markStage("parallel_reads");
  const pinnedResults = await pinnedPromise;
  const handbook = await handbookPromise;

  /*
   * A MANDATORY SOURCE THAT CANNOT BE GUARANTEED STOPS THE TURN. An answer
   * that needed a rule document and does not have it would be
   * indistinguishable from a good one.
   */
  const refused = pinnedResults.find(
    ({ entry, result }) => entry.onUnavailable === "refuse" && !result.ok,
  );
  if (refused) {
    /*
     * A QUERY THAT FAILED IS NOT A DOCUMENT THAT IS MISSING. A momentary
     * database error used to answer "this document is unavailable — ask an
     * administrator", with no Retry, on a turn that would have worked a
     * second later. A failed lookup is now the same retryable failure as a
     * failed search; a document that is genuinely absent, ambiguous or
     * incomplete still refuses with the configured wording, and in neither
     * case is anything answered from memory.
     */
    const failure = refused.result.ok ? null : refused.result.failure;
    if (failure && (failure.code === "role_document_query_failed" || failure.code === "role_chunk_query_failed")) {
      throw new AiError(
        "retrieval_failed",
        "A company document this answer depends on could not be read just now, so no answer was produced. Nothing was answered from memory.",
        502,
      );
    }
    return {
      content: refused.entry.unavailableMessage,
      citations: [],
      coverage: "insufficient",
    };
  }

  /*
   * CHAT_PARALLEL_LOADS_ENABLED (ported from the sibling app; QA, 9 Nov 2026; the owner, 29 Nov 2026): the reads below
   * that need nothing more of the turn start here, after its last early return (the pinned rule document that refuses,
   * above; the direct lookup and a failed search return or throw before it), so every read started is awaited on this
   * turn and a turn that stops earlier makes none it would not have made. They run alongside the full-manual plan, the
   * briefing, the summaries and the system prompt instead of one after another before the answer. Each is awaited where
   * it was, with the same inputs, so the prompt is the same. The two that write (recalled memory, the long-context
   * summary) start just before the system prompt is built (`turnWrites`).
   */
  const reads = chatParallelLoadsEnabled() ? turnReads({ request, actor, knowledge }) : null;

  const pinned: RoleGrounding[] = pinnedResults.flatMap(({ result }) =>
    result.ok ? [result.grounding] : [],
  );

  const handbookCoverage = handbook?.ok
    ? selectHandbookCoverage({
        question: request.question,
        documentId: handbook.documentId,
        documentTitle: handbook.documentTitle,
        documentCategory: handbook.documentCategory,
        chunks: handbook.chunks,
        notATopic: NAMED_HANDBOOK?.notATopic ?? [],
      })
    : null;

  const assembled = assembleGrounding({
    /* The handbook AFTER the rule documents, and not a role document itself. */
    mandatory: [...pinned.flatMap((entry) => entry.rows), ...(handbookCoverage?.rows ?? [])],
    retrieved: rows,
    roleDocumentIds: pinned.map((entry) => entry.documentId),
    evidenceBudget: RETRIEVAL.contextChunks,
  });

  /*
   * Default account passwords withheld unless the question is about them —
   * from the grounding and the source cards alike, since both derive from
   * these rows. Ported from the reference platform; see
   * `knowledge/credential-redaction.ts`.
   */
  const used = rowsForQuestion(request.question, assembled.rows);

  /*
   * The whole current manual, when the flag is on and the question is about
   * policy. Over budget, or not a policy question, leaves `used` as the
   * grounding. An unbranded question keeps every brand; the brand filter on
   * retrieval is not what the model reads in that case.
   */
  const policyText = [
    request.question,
    ...request.history.filter((turn) => turn.role === "user").slice(-2).map((turn) => turn.content),
  ].join("\n");
  let manualPlan: FullManualPlan | null = null;
  if (fullManualContextEnabled()) {
    try {
      markStage("full_manual");
      // FULL_MANUAL_WIDE_GATE_ENABLED: the wide gate's options only with the flag; off, the call as before.
      manualPlan = fullManualWideGateEnabled()
        ? await loadFullManualPlan(request.scopeId, request.question, policyText, {
            wideGate: true,
            topRowIsManual: rows[0] ? isMultiBrandManual(rows[0].document_title, MULTI_BRAND_MANUAL_TITLES) : false,
          })
        : await loadFullManualPlan(request.scopeId, request.question, policyText);
    } catch {
      manualPlan = null;
    }
  }
  const useManual = manualPlan?.ready === true && manualPlan.cachedBlock != null;
  /*
   * The manual itself is not a source card here. Section cards are built
   * after the answer, from the printed pages it cites. One card for the
   * whole manual is what showed up as JBA Policy Manual p.1.
   */
  /*
   * FULL_MANUAL_WIDE_GATE_ENABLED (QA parity with the sibling app, 25 Oct 2026): on a full-manual turn only a pinned
   * role document or a named handbook rides along; a retrieved excerpt from any other document (a wiring diagram for
   * "policy specific to uggs?") is not sent as OTHER COMPANY SOURCES. Off, as before.
   */
  const wideGate = fullManualWideGateEnabled();
  const mandatoryChunkIds = wideGate
    ? new Set([...pinned.flatMap((entry) => entry.rows), ...(handbookCoverage?.rows ?? [])].map((row) => row.chunk_id))
    : null;
  const supplemental = useManual
    ? used.filter(
        (row) =>
          !isMultiBrandManual(row.document_title, MULTI_BRAND_MANUAL_TITLES) && (!mandatoryChunkIds || mandatoryChunkIds.has(row.chunk_id)),
      )
    : used;
  const grounding: GroundingChunk[] = supplemental.map((row, index) => ({
    marker: index + 1,
    documentTitle: row.document_title,
    locator: row.locator,
    content: row.content,
  }));
  const citationRows: (MatchedChunkRow | null)[] = supplemental;

  /* Where the pinned handbook rows landed, so the note names real markers only. */
  const handbookChunkIds = new Set((handbookCoverage?.rows ?? []).map((row) => row.chunk_id));
  const handbookNote = handbookCoverage
    ? buildHandbookNote(
        handbookCoverage,
        citationRows.flatMap((row, index) => (row && handbookChunkIds.has(row.chunk_id) ? [index + 1] : [])),
      )
    : null;

  markStage("briefing");
  const briefing = await briefingPromise;
  /*
   * GOOGLE_REVIEWS_IN_CHAT_ENABLED: the Google Reviews page's month to date,
   * goal and pace for the caller's stores, read only on a Google review
   * question and only with View reports. Null otherwise.
   */
  markStage("google_reviews");
  const reviewBlock = googleReviewsInChatEnabled()
    ? await (reads?.reviews ?? loadGoogleReviewsChatBlock({ question: request.question, role: actor.role, scope: actor.scope }))
    : null;

  /*
   * Ported from the sibling app (board f066, 20 Nov 2026): "who deleted <name>'s form?" reads the append-only deletion record,
   * administrators only (`form-deletions-chat-read.ts`). Null for any other turn.
   */
  const deletionsBlock = await (await import("./form-deletions-chat-read")).loadFormDeletionsChatBlock({ question: request.question, role: actor.role });

  markStage("summaries_memory");
  const settledSummaries = await summariesPromise;
  const personMemory = await memoryPromise;
  const formRecords = await formRecordsPromise;
  /*
   * CHAT_PARALLEL_LOADS_ENABLED: the two loads that write start here, where nothing between their start and their
   * awaits can throw, and after everything that reads the conversation's memory (`memoryPromise`, above).
   */
  const writes = reads ? turnWrites({ request, actor }) : null;
  const formInventoryBlock = settledSummaries.ok
    ? buildFormInventoryBlock(buildFormInventory(settledSummaries.rows, actor))
    : null;

  const pinnedIds = new Set(assembled.pinnedDocumentIds);
  const pinnedTitles = pinned
    .filter((entry) => pinnedIds.has(entry.documentId))
    .map((entry) => entry.documentTitle);

  markStage("system_prompt");
  /*
   * GENERAL_ADVICE_ENABLED (port from the sibling app; the owner, 28 Nov 2026): labelled general advice when the
   * documents have nothing, never on a restricted topic (read from the manager's words this turn and the message
   * before). Off, the prompt is unchanged.
   */
  const generalAdvice = generalAdviceEnabled();
  const adviceWords = [[...request.history].reverse().find((turn) => turn.role === "user")?.content ?? "", request.question].map((part) => String(part)).join("\n");
  const builtSystem = buildSystemPrompt({
    assistantName: ACTIVE_BRAND.assistantName,
    brandName: ACTIVE_BRAND.brandName,
    productName: ACTIVE_BRAND.productName,
    locationNoun: ACTIVE_BRAND.vocabulary.locationNoun,
    context: request.context,
    mode: request.mode,
    /*
     * The manual lives in the cached prefix, not in `grounding`. Those rows
     * are the other documents. An empty grounding list must not tell the
     * model that no company document matched.
     */
    hasContext: grounding.length > 0 || useManual,
    hasReportData: (briefing?.present.length ?? 0) > 0 || reviewBlock?.figures === true,
    hasMissingReports: (briefing?.missing.length ?? 0) > 0,
    hasFormsLibrary: formInventoryBlock !== null,
    hasVerifiedRecords: entities.block !== null,
    /* Read from whether the block exists, like the forms library above. */
    hasPersonMemory: personMemory !== null,
    ...(crossChatGuard ? { crossChatGuard: true } : {}),
    hasFormRecords: formRecords !== null,
    pinnedDocumentTitles: pinnedTitles,
    handbookNote,
    /*
     * From the AUTHORIZED actor, the same matrix the report pages' guard
     * reads, so the assistant only sends somebody to Reports when the sidebar
     * would show it to them and the page would let them in.
     */
    canViewReports:
      actor.role !== null &&
      hasPermission(activePermissionMatrix(), actor.role, "view_reports"),
    /* Read from the instance by the route, never from the body. */
    openForm: request.openForm ?? null,
    styleRules: chatStyleRulesEnabled(),
    priorCoachingOptional: priorCoachingOptionalEnabled(),
    recalledMemory: await (writes?.recalled ?? recalledMemoryBlock(request, actor)),
    fewShotExamples: await (reads?.fewShot ?? loadFewShotBlock(request.question)),
    typedName: typedNameEnabled(),
    policyCitation: policyCitationEnabled(),
    printedPageOnly: printedPageOnlyEnabled(),
    actionPlanSentences: actionPlanSentencesEnabled(),
    /*
     * FRAMEWORK_GENERAL_SECTIONS_ENABLED, and only where the framework is a
     * marked source: an issue it does not name is still covered by its general
     * sections. See `FRAMEWORK_GENERAL_SECTIONS_RULE`.
     */
    ...(frameworkGeneralSectionsEnabled() &&
    grounding.some((chunk) => isCoachingFrameworkTitle(chunk.documentTitle))
      ? { frameworkGeneralSections: true }
      : {}),
  });

  const system = generalAdvice ? withGeneralAdviceRule(builtSystem, ACTIVE_BRAND.brandName, restrictedTopic(adviceWords, ACTIVE_BRAND.brandName)) : builtSystem;

  markStage("long_context");
  const longContext = longContextEnabled()
    ? await (writes?.longContext ??
        prepareLongContext({
          history: request.history,
          userId: actor.subject ?? null,
          conversationId: request.conversationId ?? null,
        }))
    : null;
  markStage("chat_data");
  const dataAddition = await (reads?.data ??
    loadChatDataBlock({
      enabled: chatDataToolsEnabled(),
      question: request.question,
      role: actor.role,
      breakdown: reportBreakdownEnabled(),
      reviewsHandled: reviewBlock !== null,
    }));
  markStage("cited_grounding");
  const pinnedPolicy = await (reads?.cited ?? citedManualGrounding(request, knowledge));
  const supplementalChunks = grounding;
  const supplementalText =
    useManual && supplementalChunks.length > 0
      ? `OTHER COMPANY SOURCES\n\n${supplementalChunks
          .map((chunk) => `[S${chunk.marker}] ${chunk.documentTitle}${chunk.locator ? ` — ${chunk.locator}` : ""}\n${chunk.content}`)
          .join("\n\n---\n\n")}`
      : null;
  /*
   * A reading note beside a manual sentence a reply read backwards (p.19's
   * list of places a phone may not be). It goes in this per-turn block, not
   * in the cached manual, so the prefix and its cache key stay the same.
   */
  const readingNotes = manualNegatedListNoteEnabled();
  const groundingParts = [
    useManual && manualPlan ? fullManualGroundingNote(manualPlan) : buildGroundingBlock(withoutSensitiveChunks(grounding)),
    supplementalText,
    useManual ? null : pinnedPolicy,
  ]
    .filter((part) => part && part.length > 0)
    .join("\n\n");
  const groundingText = readingNotes
    ? withManualReadingNotes(groundingParts, useManual ? manualPlan?.cachedBlock : null)
    : groundingParts;
  updateChatTrace({
    retrievalCount: rows.length,
    retrieved: rows.slice(0, 20).map((row) => ({
      id: row.chunk_id,
      title: row.document_title,
      section: row.section,
      score: row.similarity,
    })),
    prompt: redactTraceText(system),
  });
  const reportData =
    [briefing?.text ?? null, reviewBlock?.text ?? null, deletionsBlock, dataAddition.data].filter((part) => part && part.length > 0).join("\n\n") || null;
  // The files attached to this question (the composer's attach button), read for the model: `lib/chat/attachments.server.ts`.
  const attachedFiles = request.attachments && request.attachments.length > 0 ? await import("@/lib/chat/attachments.server") : null;
  const attachedRead = attachedFiles ? await attachedFiles.readAttachments(request.attachments) : [];
  const claudeBase = {
    system,
    ...(attachedFiles && attachedRead.length > 0
      ? { attachments: [...attachedFiles.attachmentAnthropicBlocks(attachedRead), { type: "text" as const, text: attachedFiles.attachmentsLead(attachedRead) }] }
      : {}),
    reportData,
    formsLibrary: formInventoryBlock,
    verifiedRecords: entities.block,
    personMemory,
    formRecords: formRecords?.block ?? null,
    history: request.history,
    ...(longContext ? { historyPolicy: "budget" as const, priorSummary: longContext.summary } : {}),
    question: request.question,
    maxTokens: CLAUDE_MAX_TOKENS[request.mode],
    // CHAT_GLOSSARY_ENABLED: the abbreviation table as one more context block. Off, no key at all.
    ...(glossaryBlock() ? { glossary: glossaryBlock() } : {}),
  };
  const retrievalChunks: GroundingChunk[] = used.map((row, index) => ({
    marker: index + 1,
    documentTitle: row.document_title,
    locator: row.locator,
    content: row.content,
  }));
  const supplementalMarkers = grounding.map((chunk) => chunk.marker);
  /*
   * FORM_EDIT_TOOL_IN_STREAM_ENABLED (Step 3): with a draft open, this call is
   * offered `edit_form` and the open form as JSON. A tool call is applied
   * through the one writer and the turn ends here — no second call, and the
   * model's text is not shown; the chat route answers from the saved diff or
   * hands the turn to the old chain. Absent, the call is as before.
   */
  const formEdit = request.formEditTool?.offer ? request.formEditTool : null;
  let toolInput: { readonly input: unknown } | null = null;
  /*
   * FORM_EDIT_TOOL_IN_STREAM_ENABLED: a failed main call is recorded on the
   * trace (the chat route hands the turn to the old chain) and rethrown —
   * never fail-open. Ported from the sibling app (4 Nov 2026).
   */
  let answer: Awaited<ReturnType<typeof callClaude>>;
  try {
    markStage("answer_model");
    answer = await callClaude({
      ...claudeBase,
      grounding: dataAddition.help ? `${groundingText}\n\n${dataAddition.help}` : groundingText,
      ...(useManual && manualPlan?.cachedBlock ? { cachedContext: manualPlan.cachedBlock } : {}),
      ...(formEdit && formEdit.offer
        ? {
            formEditTool: {
              tool: formEdit.offer.tool,
              data: formEdit.offer.data,
              onToolUse: (input: unknown) => {
                toolInput ??= { input };
              },
            },
          }
        : {}),
    });
  } catch (error) {
    formEdit?.failed();
    throw error;
  }
  if (formEdit) {
    formEdit.sent();
    const called = toolInput as { readonly input: unknown } | null;
    if (called) {
      await formEdit.apply(called.input);
      return { content: "", citations: [], coverage: "not_applicable" };
    }
  }

  let settled: CitedManualAnswer | null = null;
  let fellBack = false;
  if (useManual && manualPlan) {
    const checkedManual = citePolicyAnswer(answer, manualPlan, supplementalMarkers);
    if (checkedManual.ok) {
      settled = checkedManual;
    } else if (wideGate) {
      /*
       * FULL_MANUAL_WIDE_GATE_ENABLED (QA parity with the sibling app, 25 Oct 2026): an answer with the manual in
       * context is the answer, page or no page. Asked again without the manual, it could deny the manual existed
       * ("policy specific to uggs?" came back "I only have wiring diagrams"). It stands as written, no page marked.
       */
      settled = { text: checkedManual.text, sources: [], ok: false };
    } else {
      /*
       * The answer named no printed page from the manual that was loaded.
       * Ordinary retrieval is the same path the flag-off turn already uses.
       */
      fellBack = true;
      const fallbackParts = [buildGroundingBlock(withoutSensitiveChunks(retrievalChunks)), pinnedPolicy]
        .filter((part) => part && part.length > 0)
        .join("\n\n");
      const fallbackGrounding = [readingNotes ? withManualReadingNotes(fallbackParts) : fallbackParts, dataAddition.help]
        .filter((part) => part && part.length > 0)
        .join("\n\n");
      answer = await callClaude({ ...claudeBase, grounding: fallbackGrounding });
    }
  }

  const activeMarkers = (fellBack ? retrievalChunks : grounding).map((chunk) => chunk.marker);
  const activeRows: (MatchedChunkRow | null)[] = fellBack ? [...used] : citationRows;
  /*
   * The retrieval fallback's manual pages are kept only where the sentence
   * restates them (see `keepRestatedFallbackMarkers`).
   */
  const manualDocuments = new Set((manualPlan?.passages ?? []).map((passage) => passage.documentId));
  /*
   * FULL_MANUAL_WIDE_GATE_ENABLED: a reply answered from retrieved excerpts cites each manual excerpt as the printed
   * page its sentence restates, in the sentence (see `citeRetrievedAnswer`). Only when the reply cites a manual
   * excerpt is the manual read for this. Off, as before.
   */
  const manualRowPages = (marker: number): number[] | null => {
    const row = activeRows[marker - 1];
    if (!row || !isMultiBrandManual(row.document_title, MULTI_BRAND_MANUAL_TITLES)) return null;
    const printed = printedPageFromRetrieval(row);
    const pages = retrievedLocatorPages(row);
    return printed && !pages.includes(printed) ? [printed, ...pages] : pages;
  };
  let retrievalCited: CitedManualAnswer | null = null;
  if (wideGate && !settled && fullManualContextEnabled()) {
    const citesManual = extractUsedMarkers(answer, activeMarkers).some((marker) => manualRowPages(marker) !== null);
    if (citesManual || /\[pp?\.\s*\d/i.test(answer)) {
      const citePlan = manualPlan?.passages.length ? manualPlan : await loadManualCitationPlan(request.scopeId);
      const cited = citePlan ? citeRetrievedAnswer(answer, citePlan, manualRowPages) : null;
      retrievalCited = cited?.ok ? cited : null;
    }
  }
  const fallbackText = retrievalCited
    ? retrievalCited.text
    : fellBack && manualPlan
      ? keepRestatedFallbackMarkers(answer, manualPlan, (marker) => {
          const row = activeRows[marker - 1];
          return row && manualDocuments.has(row.document_id) ? printedPageFromRetrieval(row) : null;
        })
      : answer;
  const markers = extractUsedMarkers(settled?.text ?? fallbackText, activeMarkers);
  const guarded = settled
    ? settled.text
    : fullManualContextEnabled() && !fellBack
      ? validateManualCitations(retrievalCited ? fallbackText : answer, { shownMarkers: markers, index: manualPlan?.index ?? null })
      : fallbackText;
  const toCitation = (source: FullManualSource): SourceCitation => ({
    documentId: source.documentId,
    documentTitle: source.documentTitle,
    locator: source.locator,
    category: source.category,
    excerpt: source.excerpt,
    relevance: 1,
  });
  const citedRows = (usedMarkers: readonly number[], rows: readonly (MatchedChunkRow | null)[]): SourceCitation[] =>
    usedMarkers.flatMap((marker) => {
      const row = rows[marker - 1];
      return row ? [rowToCitation(row)] : [];
    });
  let citations: SourceCitation[] = settled
    ? [...settled.sources.map(toCitation), ...citedRows(markers, citationRows)]
    : retrievalCited
      ? [...retrievalCited.sources.map(toCitation), ...citedRows(markers, activeRows)]
      : citedRows(markers, activeRows);

  const suggested = await suggestedFormsFor({ summariesPromise, request, actor });

  const proseBody = stripMarkers(guarded, { tidy: reformatKeepsSourcesEnabled() });
  const prose = suggested ? `${proseBody}\n\n${suggested.lead}` : proseBody;
  const manualChunks = rows.map((row, index) => ({
    chunkIndex: index,
    page: row.page,
    printedPage: printedPageOnlyEnabled() ? printedPageFromRetrieval(row) : row.page,
    section: row.section,
    content: row.content,
  }));
  const cited =
    policyCitationEnabled() && !settled
      ? withMappedPolicy(
          prose,
          [...request.history.filter((turn) => turn.role === "user").map((turn) => turn.content), request.question],
          manualChunks,
          true,
        )
      : prose;
  const checked = antiLoopEnabled()
    ? cited
    : await applySelfCheck({
        answer: cited,
        chunks: manualChunks,
        loadRoster: () => loadRosterQuiet(actor),
      });
  let content = checked;
  if (settled && manualPlan) {
    const final = citePolicyAnswer(checked, manualPlan, supplementalMarkers);
    if (final.ok) {
      content = final.text;
      const finalMarkers = extractUsedMarkers(final.text, supplementalMarkers);
      citations = [...final.sources.map(toCitation), ...citedRows(finalMarkers, citationRows)];
    } else {
      const tidy = { tidy: reformatKeepsSourcesEnabled() };
      content = suggested ? `${stripMarkers(settled.text, tidy)}\n\n${suggested.lead}` : stripMarkers(settled.text, tidy);
      citations = wideGate ? [...settled.sources.map(toCitation), ...citedRows(markers, citationRows)] : settled.sources.map(toCitation);
    }
  }
  /*
   * THE BACKSTOP to the labelled block: with the guard on and no refer-back in
   * this conversation, a sentence saying the manager raised or sent something
   * in another chat or on another date is taken out. Only that sentence;
   * every other word the model wrote is kept.
   */
  if (crossChatGuard && !refersBack(request.question, request.history)) {
    const crossChatCheck = withoutCrossChatClaims(content, {
      question: request.question,
      history: request.history,
      todayIso: request.context.todayIso,
    });
    noteCrossChatRemoval(crossChatCheck);
    content = crossChatCheck.content;
  }
  /*
   * THE BACKSTOP to the retrieved-sources rule: a reply that still calls the
   * retrieved excerpts "the sources you shared" has that clause rewritten,
   * unless the manager pasted something. See `sources-not-shared.ts`.
   */
  content = withoutSharedSourceClaims(content, {
    question: request.question,
    history: request.history,
    attachedDocumentIds: request.attachedDocumentIds,
    attachments: request.attachments,
  }).content;
  /*
   * GENERAL_ADVICE_ENABLED: the answer's general advice settled by code, as the agent loop's after its hand-back
   * (`general-advice.ts`): a label on a restricted topic or beside a source card is cut (a restricted topic says "not in
   * the documents" and HR or their manager), and uncited general advice on a turn with no other data gets the label.
   */
  if (generalAdvice) {
    const verdict = generalAdviceVerdict({
      reply: content,
      words: adviceWords,
      brand: ACTIVE_BRAND.brandName,
      formTurn: Boolean(request.openForm),
      sourceTitles: citations.map((citation) => citation.documentTitle),
      cited: citations.length > 0,
      searchedOnly: (briefing?.present.length ?? 0) === 0 && formRecords === null && reviewBlock?.figures !== true && !dataAddition.data && !(request.attachments?.length),
      drafting: ASKS_FOR_WRITING.test(request.question),
    });
    content = settledGeneralAdvice(content, verdict, ACTIVE_BRAND.brandName);
    /*
     * The owner, 28 Nov 2026 ("ok good" to the same rule for the older chat's unlabelled "as a general approach…"
     * lines): unlabelled general practice is cut from an answer with source cards, a restricted topic or a form turn
     * (the cited text and the closing form offer stay), and labelled in an answer that cites nothing (`general-advice.ts`).
     */
    content = settledGeneralPractice({
      reply: content,
      words: adviceWords,
      brand: ACTIVE_BRAND.brandName,
      formTurn: Boolean(request.openForm),
      sourceTitles: citations.map((citation) => citation.documentTitle),
      cited: citations.length > 0,
      drafting: ASKS_FOR_WRITING.test(request.question),
    });
  }
  // CA_SALES_POLICY_ENABLED: the Corrective Action offer is added at the turn's one exit (`answerQuestion`, `withCaOffer`).
  return {
    content,
    formSelection: suggested?.selection,
    citations,
    coverage: answerCoverage({
      retrieved: fellBack ? used.length : grounding.length + (useManual ? 1 : 0),
      cited: citations.length,
      reportBacked: (briefing?.present.length ?? 0) > 0 || reviewBlock?.figures === true,
      recordBacked: formRecords !== null,
      aboutForms: asksAboutForms(request.question),
    }),
  };
}

/**
 * ============================================================================
 * AN ANSWER THAT CITES NOTHING IS NOT GROUNDED, WHATEVER WAS RETRIEVED
 * ============================================================================
 *
 * Coverage used to be "was anything retrieved?". A tangential chunk just over
 * the similarity floor — the Break Policy for "how much PTO do I get?" — made
 * the turn "grounded", the model answered from memory with no marker, and the
 * manager saw a confident entitlement with no sources AND no "not covered"
 * notice. Nothing on screen said it was not company policy.
 *
 * So a turn is grounded only when the answer actually cites a retrieved row,
 * or stands on report figures (which carry their period, not a marker) or
 * on the forms on file read from the Forms Register (a record, unmarked too).
 * Questions about the forms library are the one exception: forms-library
 * facts are deliberately unmarked (see the prompt's taxonomy), and the
 * library is exhaustive, so an uncited answer about a form is not general
 * guidance.
 */
export function answerCoverage(input: {
  retrieved: number;
  cited: number;
  reportBacked: boolean;
  /**
   * The answer stands on the FORMS ON FILE block: a record, read for this
   * question, which carries no marker either. Optional so the older callers
   * read as before.
   */
  recordBacked?: boolean;
  aboutForms: boolean;
}): "grounded" | "insufficient" {
  if (input.reportBacked || input.recordBacked) return "grounded";
  if (input.retrieved === 0) return "insufficient";
  return input.cited > 0 || input.aboutForms ? "grounded" : "insufficient";
}

interface ReportBriefings {
  readonly text: string;
  readonly present: readonly string[];
  readonly missing: readonly string[];
}

/**
 * Each routed report's loader, under the actor's resolved scope. A report the
 * question needed and that has no delivery is NAMED in the block: an answer
 * assembled from the reports that loaded, silent about the one that did not,
 * is the most confident wrong answer this pipeline could produce.
 */
async function loadBriefings(
  reportIds: readonly string[],
  request: AskRequest,
  actor: ChatActor,
): Promise<ReportBriefings> {
  const scope = await resolveScopeFor(actor.scope);
  const present: string[] = [];
  const missing: string[] = [];
  const blocks: string[] = [];

  for (const id of reportIds) {
    const definition = reportById(id)!;
    const loader = COMPANY_REPORT_LOADERS[id];
    let text: string | null = null;
    if (loader) {
      try {
        text = await loader({
          question: request.question,
          today: request.context.todayIso,
          scope,
          context: request.reportContext?.reportId === id ? request.reportContext : null,
        });
      } catch {
        text = null;
      }
    }
    if (text && text.trim()) {
      present.push(id);
      blocks.push(text.trim());
    } else {
      missing.push(id);
      blocks.push(
        `${definition.label}: NOT LOADED — there is no current delivery of this report for the question asked.`,
      );
    }
  }

  return { text: `REPORT DATA\n\n${blocks.join("\n\n")}`, present, missing };
}

async function suggestedFormsFor(input: {
  summariesPromise: Promise<{ ok: true; rows: TemplateSummary[] } | { ok: false; error: unknown }>;
  request: AskRequest;
  actor: ChatActor;
}): Promise<ReturnType<typeof suggestFormsForTurn>> {
  try {
    const settled = await input.summariesPromise;
    if (!settled.ok) return null;
    return suggestFormsForTurn({
      history: input.request.history,
      question: input.request.question,
      questionMessageId: input.request.questionMessageId,
      actor: input.actor,
      summaries: settled.rows,
    });
  } catch {
    return null;
  }
}

/** POLICY_PAGE_ON_CARD_ENABLED: the card's own policy line with the printed page from the manual's chunk metadata. A failed manual read leaves the card as the form path wrote it. */
async function withCardPolicyPages(response: AskResponse, read: () => Promise<RemapManual | null>): Promise<AskResponse> {
  if (!response.formProposal) return response;
  let manual: RemapManual | null = null;
  try {
    manual = await read();
  } catch {
    manual = null;
  }
  if (!manual) return response;
  const content = withPolicyPagesOnCard(response.content, manual.chunks);
  return content === response.content ? response : { ...response, content };
}

/**
 * POLICY_CITATION_ENABLED (Gate-Bubbles-2, 12 Nov 2026): once the card's own policy line is set (a Coaching card's comes
 * after `decorateFormAnswer`), the card quotes the sections it cites (`ai/violation-policy.ts` withCardPolicyQuoted).
 * Off, no card, a manual that cannot be read, or a block already there: the same response.
 */
async function quoteCardPolicy(
  response: AskResponse,
  readManual: () => ReturnType<SupabaseKnowledgeProvider["fetchOfficialPolicyManual"]>,
): Promise<AskResponse> {
  if (!policyCitationEnabled() || !response.formProposal) return response;
  try {
    const manual = await readManual();
    if (!manual.ok) return response;
    const content = withCardPolicyQuoted(response.content, manual.chunks, true);
    return content === response.content ? response : { ...response, content };
  } catch {
    // A manual read that fails leaves the card as it was.
    return response;
  }
}

async function decorateFormAnswer(request: AskRequest, actor: ChatActor, response: AskResponse): Promise<AskResponse> {
  const coachingOn = priorCoachingOptionalEnabled();
  const policyOn = policyCitationEnabled();
  const slotsOn = slotRetentionEnabled();
  const pageOn = policyPageOnCardEnabled();
  if (!coachingOn && !policyOn && !slotsOn && !pageOn) return response;
  const turns = [...request.history.filter((turn) => turn.role === "user").map((turn) => turn.content), request.question];
  let content = response.content;
  if (coachingOn) {
    // PRIOR_COACHING_DENIAL_ENABLED: "There's no prior coaching on file." is not read as a note; off, as before.
    content = applyOptionalPriorCoaching(content, {
      enabled: true,
      records: [],
      managerText: priorCoachingManagerText(turns, request.context.todayIso),
    });
  }
  if (slotsOn) {
    const roster = await loadRosterQuiet(actor);
    const stored = await storedFields(request, actor);
    const fields = mergeConfirmed(
      stored ?? {
        employeeName: null,
        employeeId: null,
        jobTitle: null,
        store: null,
        locationId: null,
        incidentDateIso: null,
        useToday: false,
        payrollDeduct: null,
        payrollAmount: null,
        warningLevel: null,
        policySection: null,
        whatHappened: false,
        deadline: null,
        pendingChoice: [],
      },
      fieldsFromManagerText(turns.join("\n"), request.context.todayIso, roster),
      false,
    );
    content = retainFieldsInReply(content, fields);
    await persistFields(request, actor, fields);
  }
  if (policyOn || (pageOn && response.formProposal)) {
    try {
      const manual = await new SupabaseKnowledgeProvider().fetchOfficialPolicyManual(ACTIVE_BRAND.knowledgeScopeId);
      // POLICY_PAGE_ON_CARD_ENABLED: the card's own policy line carries its printed page.
      if (manual.ok && pageOn && response.formProposal) content = withPolicyPagesOnCard(content, manual.chunks);
      // POLICY_CITATION_ENABLED: a card quotes the sections it cites itself, never a re-reading of the turns (Gate-Bubbles-2);
      // a forms-path reply with no card (a form menu, a question) quotes nothing (Gate-Bubbles-3, Rpcf).
      if (manual.ok && policyOn && response.formProposal) content = withCardPolicyQuoted(content, manual.chunks, true);
    } catch {
      // A manual read that fails leaves the proposal as the forms path wrote it.
    }
  }
  return content === response.content ? response : { ...response, content };
}

async function questionForProposal(request: AskRequest, actor: ChatActor): Promise<string> {
  if (!slotRetentionEnabled() && !fieldAccuracyEnabled()) return request.question;
  const roster = slotRetentionEnabled() ? await loadRosterQuiet(actor) : [];
  const stored = slotRetentionEnabled() ? await storedFields(request, actor) : null;
  const question = augmentIntakeQuestion({
    slots: slotRetentionEnabled(),
    fields: fieldAccuracyEnabled(),
    question: request.question,
    history: request.history,
    today: request.context.todayIso,
    roster,
    stored: stored,
  });
  if (slotRetentionEnabled() && actor.subject && request.conversationId) {
    const fields = mergeConfirmed(
      stored ?? {
        employeeName: null,
        employeeId: null,
        jobTitle: null,
        store: null,
        locationId: null,
        incidentDateIso: null,
        useToday: false,
        payrollDeduct: null,
        payrollAmount: null,
        warningLevel: null,
        policySection: null,
        whatHappened: false,
        deadline: null,
        pendingChoice: [],
      },
      fieldsFromManagerText(
        [...request.history.filter((turn) => turn.role === "user").map((turn) => turn.content), request.question].join("\n"),
        request.context.todayIso,
        roster,
      ),
      false,
    );
    const incidentKey = fields.employeeName
      ? incidentFingerprint({
          employeeName: fields.employeeName,
          formDate: fields.incidentDateIso,
          text: request.question,
        })
      : null;
    await saveConversationFormState({
      userId: actor.subject,
      conversationId: request.conversationId,
      fields,
      incidentKey,
    });
  }
  return question;
}

async function storedFields(request: AskRequest, actor: ChatActor) {
  if (!slotRetentionEnabled() || !actor.subject || !request.conversationId) return null;
  const stored = await loadConversationFormState({ userId: actor.subject, conversationId: request.conversationId });
  return stored?.fields ?? null;
}

async function persistFields(
  request: AskRequest,
  actor: { subject?: string },
  fields: Parameters<typeof saveConversationFormState>[0]["fields"],
): Promise<void> {
  if (!slotRetentionEnabled() || !actor.subject || !request.conversationId) return;
  await saveConversationFormState({
    userId: actor.subject,
    conversationId: request.conversationId,
    fields,
    incidentKey: fields.employeeName
      ? incidentFingerprint({ employeeName: fields.employeeName, formDate: fields.incidentDateIso, text: request.question })
      : null,
  });
}

async function loadRosterQuiet(actor: ChatActor) {
  try {
    return await loadScopedRoster(actor.scope);
  } catch {
    return [];
  }
}

/**
 * CHAT_PARALLEL_LOADS_ENABLED: the turn's reads that need nothing more of the turn, started together. The same calls,
 * with the same inputs, as where they are awaited (`answerQuestionCore`); a rejection is held until that await
 * (`held-promise.ts`). The chat data block still waits for the Google-reviews block, whose result it reads.
 */
function turnReads(input: {
  readonly request: AskRequest;
  readonly actor: ChatActor;
  readonly knowledge: Parameters<typeof citedManualGrounding>[1];
}) {
  const { request, actor } = input;
  const reviews = googleReviewsInChatEnabled()
    ? held(loadGoogleReviewsChatBlock({ question: request.question, role: actor.role, scope: actor.scope }))
    : Promise.resolve(null);
  return {
    reviews,
    fewShot: held(loadFewShotBlock(request.question)),
    data: held(
      reviews.then((reviewBlock) =>
        loadChatDataBlock({
          enabled: chatDataToolsEnabled(),
          question: request.question,
          role: actor.role,
          breakdown: reportBreakdownEnabled(),
          reviewsHandled: reviewBlock !== null,
        }),
      ),
    ),
    cited: held(citedManualGrounding(request, input.knowledge)),
  };
}

/** CHAT_PARALLEL_LOADS_ENABLED: the two loads that write (recalled memory, the long-context summary), started just before the system prompt. */
function turnWrites(input: { readonly request: AskRequest; readonly actor: ChatActor }) {
  const { request, actor } = input;
  return {
    recalled: held(recalledMemoryBlock(request, actor)),
    longContext: longContextEnabled()
      ? held(
          prepareLongContext({
            history: request.history,
            userId: actor.subject ?? null,
            conversationId: request.conversationId ?? null,
          }),
        )
      : null,
  };
}

async function recalledMemoryBlock(request: AskRequest, actor: ChatActor): Promise<string | null> {
  if (!chatMemoryEnabled() || !actor.subject) return null;
  try {
    const cue = memoryCue(request.question);
    if (cue) {
      await rememberFact({ userId: actor.subject, ...cue, sourceConversationId: request.conversationId ?? null });
    }
    return formatRecalledMemory(
      factsVisibleInConversation(await recallMemory(actor.subject), request.conversationId ?? null),
    );
  } catch {
    return null;
  }
}

async function citedManualGrounding(
  request: AskRequest,
  knowledge: { fetchOfficialPolicyManual(scopeId: string): Promise<{ ok: true; chunks: readonly import("@/lib/forms/official-policy-manual").ManualChunk[] } | { ok: false }> },
): Promise<string | null> {
  if (!policyCitationEnabled()) return null;
  const notes = [
    request.question,
    ...request.history.filter((turn) => turn.role === "user").slice(-3).map((turn) => turn.content),
  ].join("\n");
  if (describedAttendanceKeys(notes) === null && !mayDescribeSection(notes)) return null;
  try {
    const manual = await knowledge.fetchOfficialPolicyManual(ACTIVE_BRAND.knowledgeScopeId);
    if (!manual.ok) return null;
    return pinnedManualBlock(notes, manual.chunks);
  } catch {
    return null;
  }
}

/** The manager's turn before this one, for a question that names nobody. */
function previousManagerTurn(request: AskRequest): string | null {
  for (let index = request.history.length - 1; index >= 0; index -= 1) {
    const message = request.history[index]!;
    if (message.role === "user" && message.content.trim() !== request.question.trim()) {
      return message.content;
    }
  }
  return null;
}

/**
 * A reply the cross-chat backstop changed is logged and tagged on the trace's
 * intent column ("cross_chat_removed", or "cross_chat_neutral" when nothing
 * but the neutral line was left), so a read of chat_traces finds every one.
 * The count only: the removed sentences carry the manager's own words.
 */
function noteCrossChatRemoval(check: CrossChatCheck): void {
  if (check.removed.length === 0) return;
  const neutral = check.content === CROSS_CHAT_NEUTRAL_REPLY;
  console.info(
    JSON.stringify({ event: "reply.cross_chat.removed", sentences: check.removed.length, neutral }),
  );
  const tag = neutral ? "cross_chat_neutral" : "cross_chat_removed";
  updateChatTrace({ intent: [chatTraceDraft()?.intent, tag].filter(Boolean).join("|") });
}
