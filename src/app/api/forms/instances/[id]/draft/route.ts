import { NextResponse } from "next/server";
import { readersLineBox } from "@/lib/forms/readers-line-headings";
import { keptPlanSteps, withPlanSteps } from "@/lib/forms/stated-plan-steps";
import { allFieldsRequiredEnabled, policySectionWholeEnabled, priorFormsUpToTodayEnabled, statedPlanStepsEnabled } from "@/lib/config/chat-quality-flags";
import { cardSectionQuote } from "@/lib/forms/section-quote";
import { TERMINATION_OPTION, withTerminationPlan } from "@/lib/forms/termination-stated";
import { salesResultsOffenseLine, withCaChosenRule } from "@/lib/ai/ca-sales-prompt-lines";
import { noteSpendUser } from "@/lib/ai/spend-meter";
import { withSpendMeter } from "@/lib/ai/spend-meter-run";

import { typoReadingText } from "@/lib/ai/typo-reading-copy";
import { protectedNameWords } from "@/lib/ai/typo-name-words";
import { getAnthropicClient } from "@/lib/ai/anthropic";
import { AiError } from "@/lib/ai/errors";
import { withTruncationRetry } from "@/lib/ai/truncation";
import {
  EVIDENCE_BASIS_RULES,
  EVIDENCE_REMOVED_NOTICE,
  guardEvidenceBasis,
  UNATTRIBUTED_REPORT_NOTICE,
} from "@/lib/forms/evidence-basis";
import {
  assertLiveMode,
  assertNoConfigurationProblems,
  assertWithinRateLimit,
  errorResponse,
} from "@/lib/api/respond";
import { ACTIVE_BRAND } from "@/lib/brand";
import { CLAUDE_MAX_TOKENS, CLAUDE_MODEL } from "@/lib/config/models";
import { currentFormRequestText } from "@/lib/forms/current-request";
import { authorizeInstance, InstanceNotVisibleError } from "@/lib/forms/instance-scope";
import { lookUpPriorFormsOnFile, type PriorFormsLookup } from "@/lib/forms/prior-forms";
import {
  parseFormVariants,
  interpolate,
  objectiveRowFields,
  type FormField,
} from "@/lib/forms/document";
import { applyAssistantDraft, applyStatedFacts } from "@/lib/forms/instances";
import {
  employmentChangeKind,
  readEmploymentChange,
  statedFactValues,
} from "@/lib/forms/employment-change";
import {
  PERFORMANCE_MANAGEMENT_DRAFT_RULES,
  UNPINNED_PERFORMANCE_MANAGEMENT_DRAFT_RULES,
  SENSITIVE_ACTION_NOTICE,
  refuseSensitiveSelections,
} from "@/lib/forms/escalation-guard";
import {
  PM_DRAFT_UNAVAILABLE_NOTICE,
  performanceManagementGovernance,
} from "@/lib/forms/pm-governance";
import { policyValueForDisplay } from "@/lib/knowledge/manual-display-words";
import { PERFORMANCE_MANAGEMENT_FRAMEWORK } from "@/lib/knowledge/document-roles";
import {
  SupabaseKnowledgeProvider,
  type OfficialPolicyManualResult,
} from "@/lib/knowledge/providers/supabase";
import {
  draftableCheckboxGroups,
  draftableFields,
  draftableNumberedLists,
  enforceResponsibilities,
} from "@/lib/forms/responsibility";
import { accountOnlyRules, policyQueryNotes, withoutInventedDetail } from "@/lib/forms/account-only-policy-query";
import { stripPlaceholdersFromDraft } from "@/lib/forms/drafted-text";
import {
  FOLLOW_UP_TIMEFRAME_RULES,
  guardFollowUpTimeframe,
} from "@/lib/forms/follow-up-timeframe";
import {
  EXPECTATION_LABEL,
  GOING_FORWARD_LABEL,
  OBSERVED_EXPECTATION,
  OBSERVED_LABEL,
  PLAN_OF_ACTION,
  guardNarrativeDraft,
  managerTypedGoingForward, withoutGoingForward,
} from "@/lib/forms/narrative-draft";
import {
  dropUngroundedPolicy,
  groundPolicy,
  groundingNotice,
  provenanceFor,
  refuseOffenseLabelEchoes,
} from "@/lib/forms/policy-grounding";
import {
  POLICY_ATTRIBUTION_REMOVED_NOTICE,
  POLICY_CLAIM_REMOVED_NOTICE,
  POLICY_REQUIREMENT_REMOVED_NOTICE,
  POLICY_SEPARATION_RULES,
  genericCompliancePlan,
  stripUnsupportedPolicyAttributions,
  stripUnsupportedPolicyClaims,
  stripUnsupportedPolicyRequirements,
} from "@/lib/forms/policy-claim-guard";
import {
  DERIVED_POLICY_FIELD_KEYS,
  applyDerivedPolicyFields,
  formDerivedProvenance,
} from "@/lib/forms/policy-fields";
import {
  approvedManualConfirmed,
  boxSectionNames,
  headingKey as manualHeadingKey,
  sectionHeadingsFor,
  isApprovedPolicyManualTitle,
  manualSectionsFor,
  officialManualProvenance,
  type ManualSection,
  unconfirmedManualNotice,
  offenseKeyForManualHeading,
} from "@/lib/forms/official-policy-manual";
import { manualGroundedPolicies, policyFieldValue } from "@/lib/forms/policy-citation";
import { cardPolicyHeading, cardPolicyPhrase } from "@/lib/forms/card-policy";
// Agent-loop card hooks (ported from the sibling app, 17–20 Nov 2026): each is used only with `body.cardFromLoop`.
import { absenceWriteUp } from "@/lib/forms/absence-write-up";
import { withAccountFactsKept } from "@/lib/forms/account-facts-kept";
import { splitAppCitationLine } from "@/lib/forms/app-citation-line";
import { cardNotesPayrollAmount } from "@/lib/forms/card-payroll-amount";
import { withCardTimes } from "@/lib/forms/card-times";
import { loopCoachingWriteUp } from "@/lib/forms/loop-coaching-write-up";
import { loopWriteUpSections } from "@/lib/forms/loop-write-up-sections";
import {
  EPP_POLICY_REFERENCE_KEY,
  EPP_POLICY_RULES,
  eppPolicyBlock,
  eppPolicyPassages,
  eppPolicyReference,
  eppPolicyTopics,
} from "@/lib/forms/epp-policy";
import {
  EXIT_DETAILS_TRIMMED_NOTICE,
  EXIT_DRAFT_RULES,
  applyExitDraft,
  isExitDocumentKeys,
  withoutDerivedKeys,
} from "@/lib/forms/exit-draft";
import { EXIT_DERIVED_KEYS, readExitFacts } from "@/lib/forms/exit-facts";
import { terminationDetails } from "@/lib/forms/exit-termination-details";
import { EXIT_DETAIL_FIELDS, EXIT_OPTION, EXIT_TYPE_GROUP } from "@/lib/forms/exit-library";
import { describesIncident, describesMoreThanTheRequest } from "@/lib/forms/corrective-action-intake";
import {
  SPECIFIC_SECTION_BOXES,
  describedManualChoices,
  describedManualSection,
  manualSectionNamedBy,
  namedManualSection,
} from "@/lib/forms/named-policy-section";
import { OTHER_WRITE_IN_INSTRUCTION, specificTopic, withConductLinePage, withConductLineWording, withoutPrimedTopic } from "@/lib/forms/specific-policy-topics";
import {
  PAYROLL_DEDUCT_KEY,
  isPayrollDeductAnswer,
  statedPayrollDeduct,
} from "@/lib/forms/payroll-deduct";
import {
  PAYROLL_DEDUCT_AMOUNT_KEY,
  PAYROLL_DEDUCT_AMOUNT_STATED_KEYS,
  managerPayrollAmount,
  payrollAmountForDraft,
} from "@/lib/forms/payroll-deduct-amount";
import {
  actionPlanProvenance,
  correctiveActionPlan,
  fixedActionPlanKey,
  planPayrollAmount,
  type ActionPlanInput,
} from "@/lib/forms/ca-action-plan";
import { twoSentenceActionPlan } from "@/lib/forms/action-plan-sentences";
import { attendanceActionPlan, isAttendancePlan, missedMeetingNotLateness } from "@/lib/forms/attendance-action-plan";
import { withPayrollSentence } from "@/lib/forms/plan-payroll-sentence";
import { managerTypedActionPlan } from "@/lib/forms/manager-action-plan";
import { retainFilledFields } from "@/lib/forms/draft-merge";
import {
  holdsNarrative,
  managerWordsObservation,
  notesHoldAccount,
  readDraftedCall,
  recordDraftOutcome,
  DRAFT_RETRY_BACKOFF_MS,
  withinDraftBudget,
  callSaidAnything,
  emptyCallReason,
  modelFailureReason,
  pauseBeforeRetry,
  type DraftedCall,
} from "@/lib/forms/draft-never-blank";
import { flaggedCitationWrite } from "@/lib/ai/policy-citation-fields";
import { fieldLines } from "@/lib/ai/intake-augment";
import {
  actionPlanManagerOnlyEnabled,
  checkedReadingEnabled,
  actionPlanSentencesEnabled,
  attendanceActionPlanEnabled,
  hideNoPolicyMatchNoticeEnabled,
  draftEditMergeEnabled,
  draftNeverBlankEnabled,
  draftNoInventedPlanEnabled,
  fieldAccuracyEnabled,
  frameworkUnpinEnabled,
  payrollDeductAmountFieldEnabled,
  policyCitationEnabled,
  policySpecificTopicsEnabled,
  sameFormCopyEnabled,
  sameFormCopyNewPersonEnabled,
  typoReadingRoutesEnabled,
  teamCardWordingEnabled,
  cardPolicyToDraftEnabled,
  draftWriteNeverSilentEnabled,
  formEditSingleWriterEnabled,
  formPatchReducerEnabled,
  caProcedureBasisEnabled,
  caSalesPolicyEnabled,
  priorActionsNoSignedEnabled,
  secondRequestOwnAccountEnabled,
  proposalMakeItAboutEnabled,
  proposalPolicySetAsideEnabled,
  negatedLatenessTopicEnabled,
  coachingObservedSavedEnabled,
  dateOnceEnabled,
  sameRequestOtherPersonEnabled,
  outlineOnOpenProposalEnabled,
} from "@/lib/config/chat-quality-flags";
import { NOTHING_SET_ASIDE, policiesSetAside, setAsideAnything, valuesWithPolicySetAside, withoutPolicyTakeOff } from "@/lib/forms/policy-set-aside";
import { notesMadeAbout } from "@/lib/ai/make-it-about";
import {
  STANDARDS_OF_CONDUCT,
  caPolicyAmbiguousNotice,
  describedPolicyChoiceNotice,
  groundConductPolicy,
  groundMissedEvent,
  MISSED_EVENT_OFFENSE,
  missedEventPhrase,
  describedAttendanceKeys,
  readCaPolicy,
  statedOffenseKeys,
  withConductOffense,
  withStatedOffense,
  withoutCleaningDuty,
} from "@/lib/forms/ca-policy";
import { CA_SALES_POLICY_RULE, withSalesOffense } from "@/lib/forms/ca-sales-policy";
import { ATTENDANCE_POLICY, CA_REVISION_7_OFFENSE_RULE, offeredOffenseKey, withOfferedOffense } from "@/lib/forms/offense-keys";
import { datesInText, priorStepDate } from "@/lib/forms/form-date-answer";
import {
  COACHING_CONTEXT_RULES,
  COACHING_TYPE_KEY,
  LANGUAGE_CLEANUP_RULES,
  guardCoachingFraming,
} from "@/lib/forms/coaching-framing";
import { offenseBasisProperty, onlyBareComplaint, PROCEDURE_BASIS, readOffenseBasis, withoutUnreasonedConduct, type OffenseBasis } from "@/lib/forms/ca-conduct-reason";
import { guardOtherWriteIn } from "@/lib/forms/other-write-in";
import { withoutNegatedLatenessTopic } from "@/lib/forms/negated-lateness";
import { withoutRequestInObservation } from "@/lib/forms/request-observation";
import {
  MANAGER_FOLLOW_UP_RULES,
  guardManagerFollowUp,
  hasManagerFollowUpKeys,
} from "@/lib/forms/follow-up-observation";
import { TEAM_SUBJECT_RULES, isTeamSubject } from "@/lib/forms/team-subject";
import { teamCardNotes } from "@/lib/forms/whole-team-coaching";
import { applyEmployeeName, employeeFirstName, employeeNameRules } from "@/lib/forms/employee-reference";
import {
  LEGACY_PREVIOUS_ACTION_DATE_KEY,
  NO_PRIOR_ACTION,
  NO_PRIOR_ACTIONS_FOUND,
  PRIOR_ACTIONS_KEY,
  groundPriorActions,
  isNoHistoryLine,
} from "@/lib/forms/prior-actions";

/**
 * The revision-4 Corrective Action Form's "Date of previous corrective action"
 * line. Still filled on drafts pinned to that version; revision 5 replaced it
 * with the prior-actions list (`prior-actions.ts`).
 */
const PREVIOUS_ACTION_DATE_KEY = LEGACY_PREVIOUS_ACTION_DATE_KEY;
import { EXIT_PERMANENT_ADDRESS_KEY, exitDetailValues, exitStatedKeys, readExitDetails } from "@/lib/forms/exit-details";
import {
  WARNING_LEVEL_KEYS,
  WARNING_LEVEL_STATED_KEYS,
  WARNING_TYPE_KEY,
  warningLevelChecked,
  withoutModelWarningLevel,
} from "@/lib/forms/warning-level";
import { warningLevelFromConversation } from "@/lib/forms/warning-level-conversation";
import { readerPriorLines, withReaderPriorLines } from "@/lib/ai/reader/recheck";
import { JOIN } from "@/lib/forms/turn-join";
import { businessToday } from "@/lib/business-date";
import { updateChatTrace } from "@/lib/ai/chat-trace-store";
import { conductLineWithoutUnderPerformance, leaveOutOtherWriteInLine, leaveOutUnderPerformanceLine } from "@/lib/ai/stale-prompt-lines";
import {
  correctDraftedDates,
  draftBriefDates,
  formDateBrief,
  groundedSourceWithFormDate,
  resolveFormDate,
} from "@/lib/forms/form-date-grounding";
import { unreadDayBrief, unreadDayNotice, unreadIncidentDay } from "@/lib/forms/unread-day-date";
import { draftDateApplies, fidelityGivenDates } from "@/lib/forms/form-input-fidelity";
import { heldForHr } from "@/lib/forms/hr-approval-rules";

/**
 * POST /api/forms/instances/[id]/draft
 *
 * Ask Bubbles drafts a form the manager has already started. It is the SAME
 * assistant as the rest of the app — same client, same model configuration —
 * doing a different job, not a second chatbot.
 *
 * WHAT THE MODEL IS AND IS NOT TRUSTED WITH:
 *
 *   The field list comes from the STORED TEMPLATE VERSION, not from the
 *   request. A client cannot widen what may be written by sending a longer
 *   list, which is exactly what the previous prototype allowed.
 *
 *   Only fields the template marks `ai` are described to it, and whatever comes
 *   back is filtered again by `applyAssistantDraft` before anything is stored.
 *   Signature fields have no key to address in the first place.
 *
 *   Policy-quoting fields are drafted only from retrieved approved policy. When
 *   retrieval finds nothing, those fields are withheld — the response says so
 *   and the manager writes them. An invented policy quotation on a disciplinary
 *   record is the single worst thing this feature could produce.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

interface DraftBody {
  /** What the manager described, in their own words. */
  notes?: string;
  /**
   * The notes are the card's own lines (`draftNotesFromCard`, NEXT_PUBLIC_REMAP_DRAFT_SOURCES_ENABLED), not the
   * manager's turns. Port from the sibling app's #1119: no address is kept from those lines.
   */
  notesFromCard?: boolean;
  /** AI_READS_CODE_CHECKS_ENABLED: the reader's quotes from the card, never values: each is checked again against `notes`. */
  readerQuotes?: unknown;
  topic?: string;
  /**
   * A REDRAFT FROM CHAT, of a form the manager may already have filled in by
   * hand. What they typed stays; their offense tick decides the citation;
   * only the policy lines are replaced, and only by a cited value. See
   * `lib/forms/chat-redraft.ts`.
   */
  keepManagerValues?: boolean;
  /**
   * The amount already stored on chat_form_state. Used only when these notes
   * do not state one, and only into an empty line. A redraft that does not
   * repeat the figure keeps it.
   */
  savedPayrollAmount?: string;
  /**
   * NEXT_PUBLIC_CARD_POLICY_TO_DRAFT_ENABLED: the policy heading the card the
   * manager pressed Create on cited. Used only where the pinned manual has
   * that heading. See `lib/forms/card-policy.ts`.
   */
  cardPolicy?: string;
  /*
   * AGENT-LOOP CARDS (ported from the sibling app, 17–20 Nov 2026). The client sends these only for a card the agent loop
   * made (`proposal.fromAgentLoop`); every hook below that reads them is keyed on `cardFromLoop === true`, so a draft
   * from any other card is as before.
   */
  /** The card came from the agent loop, so its policy is the form's (`loopCardHeading`). */
  cardFromLoop?: boolean;
  /** The card's whole policy line ("<Heading> Policy, JBA Policy Manual p.N[; …]"): a second heading, and a Coaching Form's citation line. */
  cardPolicyLine?: string;
  /** The coaching topic the loop's card carried (`coachingTopic`), for the form's Other topic. */
  cardTopic?: string;
  /** QA's Bubbles live round 3 (A1(b)): the loop card's earlier spellings of its person; each re-checked as a close spelling. */
  cardEarlierNames?: unknown;
  /** The loop card's attendance record ("absence" / "lateness" / "both"): an absence is never written up as lateness. */
  cardAttendance?: string;
  /**
   * STATED_PLAN_STEPS_ENABLED (ported from the sibling app's f062): the plan steps the card carried, from the loop card or
   * the regular chat's intent reader, so it is read with or without `cardFromLoop`; re-checked before use.
   */
  cardPlanSteps?: unknown;
  /** The prior actions the loop's card recorded ("" for none). */
  cardPriorActions?: string;
  /**
   * The chat could not read this person's forms on file when it proposed the card (audit, 29 Nov 2026): its blank
   * prior actions are unknown, not none, so they are never saved as "N/A".
   */
  cardPriorFormsUnread?: boolean;
  /** The loop card's own account (`issue`): the saved account keeps its times (`withCardTimes`) and every fact on it (`account-facts-kept.ts`). */
  cardAccount?: string;
  /**
   * SAME_FORM_COPY_NEW_PERSON_ENABLED: the form the card was asked to copy
   * ("the same draft that we did with <name>"). Re-checked: this account's
   * own form of this template, still visible to it. See
   * `lib/forms/same-form-copy.ts`.
   */
  copyFromInstanceId?: string;
}

function fieldBrief(field: FormField, variantLabel: string | null): string {
  const label = interpolate(field.label, null).replace(/\{\{\w+\}\}/g, variantLabel ?? "the employee");
  /*
   * A NARRATIVE FIELD'S SHAPE COMES FROM THE RULES, NOT FROM ITS HELP TEXT.
   *
   * `help` is manager-facing guidance stored on the version, and a published
   * version is immutable — so a form published before the section contract
   * changed still carries the older wording. Sending both would put two
   * different instructions in front of the model about the same field. The
   * rules below are the contract; the marker is what points at them.
   */
  const help = field.help && !field.narrative ? ` (${field.help})` : "";
  const grounded = field.policyGrounded ? " [quote approved policy only]" : "";
  const narrative = field.narrative ? ` [${field.narrative}]` : "";
  return `- ${field.key}: ${label}${help}${grounded}${narrative}`;
}

/**
 * The pinned manual's rows, or a reason there are none.
 *
 * WRAPPED SO A KNOWLEDGE-BASE OUTAGE CANNOT FAIL A DRAFT. Every other field on
 * the form is still draftable without a citation, and the manager gets the
 * blank policy line and the notice that goes with it — which is the same
 * outcome as a manual that is not in the corpus, and the right one.
 */
async function readOfficialPolicyManual(
  wanted: boolean,
): Promise<OfficialPolicyManualResult> {
  if (!wanted) return { ok: false, reason: "" };
  try {
    return await new SupabaseKnowledgeProvider().fetchOfficialPolicyManual(
      ACTIVE_BRAND.knowledgeScopeId,
    );
  } catch {
    return { ok: false, reason: "The official policy manual could not be read." };
  }
}

/** SPEND_GUARD_ALL_CALLS_ENABLED: this route's Claude calls are counted (`ai/spend-meter.ts`). Off, as before. */
/* QA f071 / c259 (ported from the sibling app): the headings whose saved Policy Violated keeps "<box> — <section>" are `READERS_LINE_HEADINGS` (forms/readers-line-headings.ts). */

/**
 * QA's live re-run (23 Nov 2026, A1): the topic a loop card's policy line names after "Other — " ("Other — Opening
 * checklist"), the Coaching Form's Other write-in; null when the card cites "Other" alone or no Other.
 */
function cardOtherTopic(line: unknown): string | null {
  if (typeof line !== "string") return null;
  const topic = /(?:^|;\s*)other\s*[—–:-]\s*([^;]+)$/i.exec(line.trim())?.[1]?.trim() ?? "";
  return topic ? topic.slice(0, 120) : null;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withSpendMeter("forms_draft", () => postFormsDraft(request, context));
}

async function postFormsDraft(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    /* When this request began: DRAFT_NEVER_BLANK_ENABLED stops retrying past its budget. */
    const startedAt = Date.now();
    assertLiveMode();
    assertNoConfigurationProblems();
    const { id } = await context.params;
    /*
     * The TEMPLATE'S OWN permission, and the form's salon. This asked for
     * `create_coaching_form` on every template, so a role that may draft a
     * coaching form could have Ask Bubbles write into a Disciplinary Plan of
     * Action — at any salon, on a guessed UUID.
     */
    const { actor, loaded } = await authorizeInstance(request, id, "edit");
    noteSpendUser(actor.id);
    assertWithinRateLimit(request, "chat");

    if (loaded.instance.status !== "draft") {
      return NextResponse.json(
        { error: "This form is finalized. Create a revision to change it." },
        { status: 409 },
      );
    }
    // HR APPROVAL: a waiting form is not redrafted by the assistant; its creator, a sender or HR edits it on the form (owner, 24 Nov 2026).
    if (heldForHr(loaded.instance.hrApprovalState)) {
      return NextResponse.json(
        { error: "This form is waiting for HR approval. Change it on the form itself; HR sees your changes.", code: "HELD_FOR_HR" },
        { status: 409 },
      );
    }

    const body = ((await request.json().catch(() => null)) ?? {}) as DraftBody;
    // CREATE_COMMAND_POINTS_TO_CARD_ENABLED / CARD_COMPLAINT_NOT_ACCOUNT_ENABLED: "create it" or "this proposal is out of
    // date" is no account (`ai/card-meta-turn.ts`).
    // PASTED_REVIEW_NOT_ACCOUNT_ENABLED: a pasted reviewer's notes are no account (`ai/pasted-review.ts`).
    const pasted = (await import("@/lib/ai/pasted-review")).readWithoutPastedReview(String(body.notes ?? "").trim().slice(0, 4000)).trim();
    /*
     * ONLY THE MANAGER'S OWN ADDRESS (port from the sibling app's #1119, item 19): notes drafted from the card's own lines lose
     * any labelled address the manager never typed, so it reaches neither the model nor the form.
     */
    const sent =
      body.notesFromCard === true
        ? (await import("@/lib/forms/exit-details")).withoutUntypedAddresses(pasted, (await import("@/lib/forms/draft-notes")).notesWithoutCardLines(pasted)).text
        : pasted;
    // SAME_REQUEST_OTHER_PERSON_ENABLED: "the same thing for <B>" is drafted from the earlier request, read with <B>'s name.
    const typed = sameRequestOtherPersonEnabled()
      ? (await import("@/lib/forms/same-request-other-person")).notesForOtherPerson({
          notes: sent,
          employeeName: loaded.instance.employeeName,
          templateKey: loaded.instance.templateKey,
          roster: await (await import("@/lib/forms/employee-roster")).loadScopedRoster(actor.scope).catch(() => []),
        })
      : sent;
    // OUTLINE_ON_OPEN_PROPOSAL_ENABLED: an outline pasted for another person, and "same outline …", are no account (`lib/forms/outline-on-proposal.ts`).
    const unoutlined = outlineOnOpenProposalEnabled() ? (await import("@/lib/forms/outline-on-proposal")).notesWithoutOutline(typed, loaded.instance.employeeName) : typed;
    const asTyped = (await import("@/lib/ai/card-meta-turn")).withoutCardMetaTurns(unoutlined);
    // TYPO_READING_ROUTES_ENABLED: the readers below see "coahed", "notcie", "amont" as the words they can only be.
    const read = typoReadingRoutesEnabled() ? typoReadingText(asTyped, await protectedNameWords()) : asTyped;
    // PROPOSAL_MAKE_IT_ABOUT_ENABLED: "make it about showing up late …" makes "Showing up late." the account from that turn on (`ai/make-it-about.ts`).
    const about = proposalMakeItAboutEnabled() ? notesMadeAbout(read) : read;
    // PROPOSAL_POLICY_SET_ASIDE_ENABLED: a policy the manager took off stays off the draft, and the take-off sentence is no account (`forms/policy-set-aside.ts`).
    const setAside = proposalPolicySetAsideEnabled() ? policiesSetAside(about.split(/\n{2,}/)) : NOTHING_SET_ASIDE;
    const notes = setAsideAnything(setAside) ? withoutPolicyTakeOff(about.split(/\n{2,}/)).join("\n\n") : about;
    if (notes.length < 10) {
      throw new AiError(
        "bad_request",
        "Tell Ask Bubbles what happened before asking for a draft.",
        400,
      );
    }

    /*
     * ========================================================================
     * THE FACTS OF A DEMOTION OR TRANSFER COME FROM THE MANAGER'S WORDS
     * ========================================================================
     *
     * Before the model runs, so the facts land even if drafting fails, and
     * never through the model: they are `manager` fields it cannot write. The
     * reading is deterministic over these same notes, and only empty fields
     * are filled — see `applyStatedFacts`. Keyed on the template because
     * reading "she's an SD" onto a coaching form's blank Job Title would be a
     * change to forms nobody asked about.
     */
    const changeKind = employmentChangeKind(loaded.instance.templateKey);
    // FORM_EDIT_SINGLE_WRITER_ENABLED: each stated-facts write through the one writer (`lib/forms/form-write.ts`).
    const statedFacts = changeKind
      ? formEditSingleWriterEnabled()
        ? await (await import("@/lib/forms/form-write")).statedWrite(
            id,
            statedFactValues(readEmploymentChange([notes], businessToday())),
            actor.id,
            undefined,
            { notes },
          )
        : await applyStatedFacts(
            id,
            statedFactValues(readEmploymentChange([notes], businessToday())),
            actor.id,
          )
      : [];

    /*
     * THE PAYROLL AMOUNT THE MANAGER STATED, into the blank line after Yes/No.
     * Only when that answer is Yes, and only from their words — never the
     * figure a cited section states. An amount already stored is left alone.
     */
    const payrollYes =
      (loaded.values ?? []).some(
        (row) => row.fieldKey === PAYROLL_DEDUCT_KEY && row.checked.includes("yes"),
      ) || statedPayrollDeduct(notes) === "yes";
    const existingAmount =
      (loaded.values ?? []).find((row) => row.fieldKey === PAYROLL_DEDUCT_AMOUNT_KEY)?.value ?? null;
    /*
     * Ported from the sibling app (QA's code audit, 20 Nov 2026, item 20): a loop card's amount is the card's own line in
     * the notes ("Payroll deduct amount: $25"), only where the saved answer is Yes and the line is empty.
     */
    const statedAmount =
      body.cardFromLoop === true
        ? payrollDeductAmountFieldEnabled() &&
          !(existingAmount ?? "").trim() &&
          (loaded.values ?? []).some((row) => row.fieldKey === PAYROLL_DEDUCT_KEY && row.checked.includes("yes"))
          ? cardNotesPayrollAmount(notes)
          : null
        : payrollYes
          ? payrollAmountForDraft({
              notes,
              saved: typeof body.savedPayrollAmount === "string" ? body.savedPayrollAmount : null,
              existing: existingAmount,
            })
          : null;
    if (statedAmount) {
      if (formEditSingleWriterEnabled()) {
        await (await import("@/lib/forms/form-write")).statedWrite(
          id,
          { values: { [PAYROLL_DEDUCT_AMOUNT_KEY]: statedAmount }, checked: {} },
          actor.id,
          PAYROLL_DEDUCT_AMOUNT_STATED_KEYS,
          { notes },
        );
      } else {
        await applyStatedFacts(
          id,
          { values: { [PAYROLL_DEDUCT_AMOUNT_KEY]: statedAmount }, checked: {} },
          actor.id,
          PAYROLL_DEDUCT_AMOUNT_STATED_KEYS,
        );
      }
    }

    const document = loaded.version.document;
    const variantKey = loaded.instance.variantKey;
    const variant =
      parseFormVariants(loaded.version.variants).find((entry) => entry.key === variantKey) ?? null;

    const fields = draftableFields(document, variantKey);
    const groups = draftableCheckboxGroups(document, variantKey);
    const lists = draftableNumberedLists(document, variantKey);
    /*
     * The plan rows of an objective table, which are ordinary fields in
     * `fields` above — this is only how many there are and what they are
     * called, for the rule that keeps the unsupported ones blank.
     */
    const objectiveRows = objectiveRowFields(document, variantKey).filter((row) =>
      fields.some((field) => field.key === row.key),
    );
    if (fields.length === 0 && groups.length === 0 && lists.length === 0) {
      return NextResponse.json({ values: {}, checked: {}, withheld: [], notice: null, statedFacts });
    }

    /*
     * SAME_FORM_COPY_NEW_PERSON_ENABLED: the card names the form it copies
     * (asked for before this person was named), so the copy comes from that
     * form, never from re-reading the card's wording.
     */
    if (sameFormCopyEnabled() && sameFormCopyNewPersonEnabled() && typeof body.copyFromInstanceId === "string") {
      const copy = await import("@/lib/forms/same-form-copy");
      const source = await copy.ownCopySourceById({
        actor,
        instanceId: body.copyFromInstanceId,
        templateKey: loaded.instance.templateKey,
        targetInstanceId: id,
        targetEmployeeName: loaded.instance.employeeName,
      });
      if (source) {
        const copied = await copy.copyFormContent({ source, target: loaded, actorId: actor.id, notes });
        if (Object.keys(copied.values).length > 0 || Object.keys(copied.checked).length > 0) {
          return NextResponse.json({
            values: copied.values,
            checked: copied.checked,
            withheld: [],
            notice: copy.copiedNotice(source.instance),
            statedFacts,
          });
        }
      }
    }
    /*
     * "DO THE SAME COACHING FORM FOR <ANOTHER PERSON>" (SAME_FORM_COPY_ENABLED).
     * The content of the manager's own earlier form of this template, name
     * swapped, instead of a draft from a conversation that never held it. No
     * model call. See `lib/forms/same-form-copy.ts`.
     */
    if (sameFormCopyEnabled()) {
      const copy = await import("@/lib/forms/same-form-copy");
      /*
       * Only the card's own request asks for a copy — the last turn of the
       * notes (Sunny live check B2, 31 Oct 2026: "create a coaching form for
       * remy calder" after an earlier "Do the same coaching form for remy
       * calder" in the same chat was copied too).
       */
      /*
       * QA's live re-test (21 Nov 2026, item 24): never for the agent loop's card, whose own account is what the manager
       * saw and pressed Create on (`implicitCopyAsked`).
       */
      if (copy.implicitCopyAsked({ notes, cardFromLoop: body.cardFromLoop === true })) {
        const source = await copy.findOwnCopySource({
          actor,
          templateKey: loaded.instance.templateKey,
          targetInstanceId: id,
          targetEmployeeName: loaded.instance.employeeName,
          text: notes,
        });
        if (source) {
          const copied = await copy.copyFormContent({ source, target: loaded, actorId: actor.id, notes });
          if (Object.keys(copied.values).length > 0 || Object.keys(copied.checked).length > 0) {
            return NextResponse.json({
              values: copied.values,
              checked: copied.checked,
              withheld: [],
              notice: copy.copiedNotice(source.instance),
              statedFacts,
            });
          }
        }
      }
    }

    /*
     * ========================================================================
     * THE RESIGNATION/EXIT FORM'S FACTS ARE NOT THE MODEL'S TO WRITE
     * ========================================================================
     *
     * Read off the stored version's KEYS, the way the derived policy fields
     * are, so no template key is special-cased here. The dates and the
     * Resignation Details ticks are taken out of what the model is shown and
     * computed from the manager's notes after it answers — see
     * `lib/forms/exit-draft.ts`. Every other template is untouched: none of
     * them carries these keys.
     */
    const isExitForm = isExitDocumentKeys([
      ...fields.map((field) => field.key),
      ...groups.map((group) => group.key),
    ]);
    /*
     * ========================================================================
     * THE TYPE OF WARNING IS THE MANAGER'S, NEVER THE MODEL'S
     * ========================================================================
     *
     * Production, 9 Oct 2026: "she was late again for 30 mins today. given
     * verbal warning on 9/21" came back ticked WRITTEN. The model was handed a
     * progression ladder, an earlier verbal warning and the word "again", and
     * it climbed one rung — the reasoning the framework asks for when a rung
     * is being CHOSEN, applied to a box whose level is the manager's decision.
     *
     * So the group is taken out of what the model is shown, any level it ticks
     * anyway is discarded below, and the box is filled from the manager's own
     * words by `warning-level.ts` — which reads a warning already given as
     * history, never as this form's level — as the manager's statement, and
     * only into an empty box. Unstated stays empty: the chat asks.
     *
     * Read off the stored version's keys: any version whose Type of Warning
     * offers a verbal / written level, and no other template.
     */
    const warningGroup =
      groups.find(
        (group) =>
          group.key === WARNING_TYPE_KEY && group.options.some((option) => WARNING_LEVEL_KEYS.has(option.key)),
      ) ?? null;
    /*
     * TURN BY TURN, AND ONLY THIS FORM'S TURNS. The notes are the manager's
     * recent turns joined (`boundManagerTurns`), and reading them as one text
     * let "give a written warning" said about somebody else's form earlier in
     * the chat tick this one. The same reading the proposal used.
     */
    const statedLevel = warningGroup
      ? warningLevelFromConversation(
          notes.split(JOIN).map((content) => ({ role: "user", content })),
          businessToday(),
        )
      : null;
    const statedWarning = warningGroup
      ? warningLevelChecked(
          statedLevel,
          warningGroup.options.map((option) => option.key),
          warningGroup.key,
        )
      : {};
    const warningStatedFacts =
      Object.keys(statedWarning).length > 0
        ? formEditSingleWriterEnabled()
          ? await (await import("@/lib/forms/form-write")).statedWrite(id, { values: {}, checked: statedWarning }, actor.id, WARNING_LEVEL_STATED_KEYS, { notes })
          : await applyStatedFacts(id, { values: {}, checked: statedWarning }, actor.id, WARNING_LEVEL_STATED_KEYS)
        : [];

    /*
     * THE CORRECTIVE ACTION FORM'S ACTION PLAN IS NOT DRAFTED. District
     * Manager feedback, 21 Oct 2026: two sentences, the policy reviewed and
     * the closing (plus the deduction, where payroll deduct is Yes). Built by
     * code after the policy is cited — see `ca-action-plan.ts` — so the model
     * is not shown the field, and anything it returns for it is dropped.
     */
    const fixedPlan = fixedActionPlanKey(loaded.instance.templateKey, document, variantKey);
    const promptFields = fields.filter(
      (field) => !EXIT_DERIVED_KEYS.has(field.key) && field.key !== fixedPlan?.key,
    );
    const promptGroups = groups.filter(
      (group) => !EXIT_DERIVED_KEYS.has(group.key) && group.key !== warningGroup?.key,
    );

    /*
     * THE EXIT FORM'S DETAILS LINES, FROM THE MANAGER'S OWN WORDS — the
     * resignation date, how and why they left, and the yes/no answers they
     * gave (items and key returned, payroll deduction, minimum wage, bonus,
     * rehire). The same path as a demotion's facts above: `manager` fields
     * the model never sees, read deterministically from these notes by
     * `exit-details.ts`, written before the model runs and only into empty
     * lines. Anything the manager did not say stays blank.
     */
    /*
     * ONLY THE MANAGER'S OWN ADDRESS (port from the sibling app's #1119, item 19), on every exit form: the Permanent Address is
     * kept only when it is in the manager's own lines of the notes, never the card's lines (`notesWithoutCardLines`).
     */
    const exitDetails = isExitForm ? readExitDetails(notes, businessToday()) : null;
    /*
     * A STATED TERMINATION HAS NO RESIGNATION DATE (port from the sibling app, QA's f077, 20 Nov 2026): where the exit
     * form's Create stated an involuntary separation (the agent loop's termination, written as the manager's statement),
     * the reader read "notice given 11/17" as a resignation date. Only then is the reader's resignation date left out;
     * every other exit form reads as before.
     */
    const statedInvoluntary = isExitForm && (loaded.values ?? []).some(
      (row) => row.provenance?.source === "manager_statement" && row.fieldKey === EXIT_TYPE_GROUP && row.checked.includes(EXIT_OPTION.immediateInvoluntary),
    );
    if (exitDetails && statedInvoluntary) exitDetails.resignationDate = null;
    /*
     * U26 (QA's Bubbles round 2, 22 Nov 2026): on a loop card's Create, How Employee Resigned is read only from the
     * sentences the exit form's own reader reads a resignation type from (`resignationStatementMethod`), never from a
     * voicemail someone else left in the account before it. The card's own method (the model's, checked) was written at
     * Create and is kept; with no stating sentence, the account is read as before.
     */
    if (exitDetails && body.cardFromLoop === true) {
      const { resignationStatementMethod } = await import("@/lib/forms/exit-details");
      const { notesWithoutCardLines } = await import("@/lib/forms/draft-notes");
      const stated = resignationStatementMethod(notesWithoutCardLines(notes), businessToday());
      if (stated !== undefined) exitDetails.resignationMethod = stated;
    }
    if (exitDetails?.permanentAddress) {
      const { addressTypedIn } = await import("@/lib/forms/exit-details");
      // A loop card's lines ("What happened: …") are the agent loop's words too (ported from the sibling app, item 19).
      const managerLines = body.notesFromCard === true || body.cardFromLoop === true ? (await import("@/lib/forms/draft-notes")).notesWithoutCardLines(notes) : notes;
      if (!addressTypedIn(exitDetails.permanentAddress, managerLines)) delete exitDetails.permanentAddress;
    }
    /*
     * Ported from the sibling app (Pau via its QA, 20 Nov 2026, item 15): on a loop card's Create the exit Details lines
     * name the employee by first name, never "she"/"her" ("Reason for resignation: she said her new job pays more").
     * Only with `cardFromLoop`; any other exit form reads as before.
     */
    const exitDetailsRead = async (details: NonNullable<typeof exitDetails>) => {
      const read = exitDetailValues(details);
      if (body.cardFromLoop !== true) return read;
      const { firstNameNotPronouns } = await import("@/lib/forms/first-name-write-up");
      return { ...read, values: firstNameNotPronouns(read.values, loaded.instance.employeeName, new Set(Object.keys(read.values))).values };
    };
    const exitStatedFacts = isExitForm && exitDetails
      ? formEditSingleWriterEnabled()
        ? await (await import("@/lib/forms/form-write")).statedWrite(
            id,
            await exitDetailsRead(exitDetails),
            actor.id,
            exitStatedKeys(),
            { notes },
          )
        : await applyStatedFacts(
            id,
            await exitDetailsRead(exitDetails),
            actor.id,
            // EXIT_INTAKE_FIX_ENABLED adds the Permanent Address the manager typed.
            exitStatedKeys(),
          )
      : [];
    /*
     * THE PERMANENT ADDRESS FROM WOVEN (Pau, 25 Nov 2026: "can we auto add the permanent address in exit form? from
     * woven?"). WOVEN_EXIT_ADDRESS_ENABLED: where the manager typed no address and the line is still empty, the
     * employee's home address is read live from Woven (`exit-woven-address.ts`: exactly one person by that name at a
     * store this manager may see) and written into that one line, with Woven as its provenance and a notice to confirm
     * it. Nothing is stored anywhere else. Off, or with any doubt, the line stays blank as before.
     */
    const wovenAddressFilled: string[] = [];
    if (
      isExitForm &&
      !exitDetails?.permanentAddress &&
      !exitStatedFacts.includes(EXIT_PERMANENT_ADDRESS_KEY) &&
      !(loaded.values ?? []).some((row) => row.fieldKey === EXIT_PERMANENT_ADDRESS_KEY && (row.value ?? "").trim() !== "")
    ) {
      const { wovenExitAddress, wovenExitAddressEnabled } = await import("@/lib/forms/exit-woven-address");
      const address = wovenExitAddressEnabled()
        ? await wovenExitAddress({
            employeeName: loaded.instance.employeeName,
            scope: actor.scope,
            role: actor.role,
            locationId: loaded.instance.locationId,
          })
        : null;
      if (address) {
        const only = new Set([EXIT_PERMANENT_ADDRESS_KEY]);
        const stated = { values: { [EXIT_PERMANENT_ADDRESS_KEY]: address }, checked: {} };
        wovenAddressFilled.push(
          ...(formEditSingleWriterEnabled()
            ? await (await import("@/lib/forms/form-write")).statedWrite(id, stated, actor.id, only, { notes, statedSource: "woven" })
            : await applyStatedFacts(id, stated, actor.id, only, "woven")),
        );
      }
    }

    /*
     * ========================================================================
     * DOES THE PROGRESSION FRAMEWORK GOVERN THIS FORM?
     * ========================================================================
     *
     * DERIVED FROM THE STORED VERSION, never from the request. Drafting a
     * Follow-Up Coaching Form means choosing a Next Step from Continue,
     * Role-play, EPP, DPOA and Leadership Review; drafting a DPOA means choosing
     * a Type of Warning. Those are positions on the approved ladder, and until
     * now the document that defines that ladder governed the chat answer path
     * and not the one place Ask Bubbles writes an escalation onto a record.
     *
     * See `pm-governance.ts` for the three signals and for why the plain
     * Coaching Form is deliberately NOT governed.
     */
    const governance = performanceManagementGovernance({
      layoutFamily: loaded.instance.layoutFamily,
      document,
      variantKey,
    });

    /*
     * FRAMEWORK_UNPIN_ENABLED (QA, 25 Oct 2026): the uploaded framework text
     * still carries the sibling company's examples and name, so with the flag
     * on its sections are not pinned here. The document is not read, its
     * absence does not withhold the draft, and the app's own escalation rules
     * still go in the system prompt. Off, nothing below changes.
     */
    const unpinFramework = governance.governed && frameworkUnpinEnabled();
    const readFramework = () =>
      new SupabaseKnowledgeProvider()
        .fetchRoleGrounding(
          PERFORMANCE_MANAGEMENT_FRAMEWORK,
          ACTIVE_BRAND.knowledgeScopeId,
        )
        .catch(() => null);
    let progression = governance.governed && !unpinFramework
      ? await readFramework()
      : null;
    /*
     * DRAFT_NEVER_BLANK_ENABLED: a framework read that failed (a timeout or a
     * dropped connection under load reads as `null` here) is tried again,
     * after 1 s and then 3 s, before the draft is withheld for want of it.
     */
    let frameworkReads = 1;
    while (
      draftNeverBlankEnabled() &&
      governance.governed &&
      !unpinFramework &&
      (progression === null || !progression.ok) &&
      frameworkReads <= DRAFT_RETRY_BACKOFF_MS.length &&
      withinDraftBudget(startedAt)
    ) {
      await pauseBeforeRetry(DRAFT_RETRY_BACKOFF_MS[frameworkReads - 1]!);
      frameworkReads += 1;
      progression = await readFramework();
    }

    /*
     * FAILS CLOSED, AND THE FORM STAYS USABLE.
     *
     * No AI draft, a controlled response, and no general-HR fallback — a
     * progression described from general knowledge is the failure being
     * refused, not a lesser service. What the manager keeps is the blank form,
     * which is fully editable by hand, so nobody is blocked from filing today.
     *
     * `.catch(() => null)` above collapses a retrieval OUTAGE into the same
     * unavailable state rather than a 500, so this branch covers both.
     */
    if (!unpinFramework && governance.governed && (progression === null || !progression.ok)) {
      /* Not silent either (DRAFT_NEVER_BLANK_ENABLED): why nothing was drafted. */
      if (draftNeverBlankEnabled()) {
        await recordDraftOutcome(id, actor.id, {
          attempts: frameworkReads,
          reasons: [
            progression === null ? "framework_read_failed" : "framework_unavailable",
            ...(frameworkReads <= DRAFT_RETRY_BACKOFF_MS.length && !withinDraftBudget(startedAt)
              ? ["time_budget_exceeded"]
              : []),
          ],
        });
      }
      return NextResponse.json({
        values: {},
        checked: {},
        withheld: [],
        rejected: [],
        placeholders: { cleaned: [], emptied: [] },
        narrative: { adjusted: [], emptied: [] },
        notice: PM_DRAFT_UNAVAILABLE_NOTICE,
        sources: [],
      });
    }

    /*
     * The framework's own rows, with their provenance. Real chunks from the
     * indexed document — same document id, same locators the Knowledge Base
     * shows — so the model is reasoning from the approved text rather than from
     * a paraphrase of it that lives in this file.
     */
    const progressionBlock = progression?.ok
      ? `\nPERFORMANCE MANAGEMENT FRAMEWORK (the approved progression; reason from this, do not restate it):\n${progression.grounding.rows
          .map((row) => `[${row.document_title} — ${row.locator}]\n${row.content}`)
          .join("\n\n")}`
      : "";

    /*
     * Policy is retrieved from the MANAGER'S words, before the model runs — so
     * the quotation the model is allowed to use cannot be steered by anything
     * the model itself produced.
     */
    /*
     * ========================================================================
     * TWO DIFFERENT QUESTIONS ABOUT POLICY, AND THEY ARE ANSWERED DIFFERENTLY
     * ========================================================================
     *
     * "WHICH RULE WAS BROKEN, AND WHAT DOES IT SAY" is the corrective forms'
     * question. It is answered by a similarity search over every approved
     * category, gated at the match floor, and the retrieved passage is the only
     * text the model may quote. That is `needsPolicy` and it is unchanged.
     *
     * "WHAT DOES THE COMPANY EXPECT ABOUT THIS" is the EPP's question, and a
     * similarity search is the wrong instrument for it. A manager writing
     * "she's been late several times" is not writing in the manual's
     * vocabulary, and an EPP is not asserting that anybody broke anything. So
     * the manual is reached the way the corrective form reaches it for its
     * CITATION — pinned by identity — and the SECTION comes from the topic the
     * manager's own words raise. See `epp-policy.ts`.
     *
     * `policy_references` is therefore held out of `needsPolicy`: sending "quote
     * only from this" and "APPROVED POLICY: none found" to a performance plan
     * would turn a coaching document into a policy review, and the value is
     * derived by this route rather than written by the model either way.
     */
    /*
     * SECOND_REQUEST_OWN_ACCOUNT_ENABLED (the sibling app's audit, QA, 7 Nov 2026): the policy is read from the request
     * this form is for, never the whole chat. Only the policy reads use it; payroll, exit and every other reader keep
     * the notes as sent.
     */
    /*
     * Ported from the sibling app (HOTFIX, QA, 17 Nov 2026): an agent-loop card's policy is the saved form's. The loop
     * checked it against the manual and the manager's words before the card was shown, so its heading is read here as the
     * manager naming that policy: every policy reader below (grounding, the CA reading, the citation line) cites it, and
     * the drafter only writes the text around it. "Other" is no heading. Any other card is read as before.
     */
    const loopCardHeading =
      body.cardFromLoop === true && cardPolicyToDraftEnabled() && typeof body.cardPolicy === "string" && body.cardPolicy.trim() && !/^other$/i.test(body.cardPolicy.trim())
        ? body.cardPolicy.trim().slice(0, 80)
        : null;
    /*
     * Pau's ruling (20 Nov 2026, via QA; the sibling app's c091): a loop Corrective Action may cite two headings
     * ("<Heading A> …; <Heading B> …"). The second is the card line's second part that is not Other; it is grounded and
     * ticked beside the first.
     */
    const loopCardSecondHeading = ((): string | null => {
      if (!loopCardHeading || typeof body.cardPolicyLine !== "string") return null;
      const second = body.cardPolicyLine.split(";").map((part) => part.trim()).filter((part) => part && !/^other\b/i.test(part))[1];
      const heading = second ? cardPolicyHeading(`**Policy:** ${second}`) : null;
      return heading && heading.toLowerCase() !== loopCardHeading.toLowerCase() ? heading.slice(0, 80) : null;
    })();
    const requestPolicyNotes = secondRequestOwnAccountEnabled() ? currentFormRequestText(notes) : notes;
    const policyNotes = loopCardHeading
      ? `${requestPolicyNotes}\nfor violating the ${cardPolicyPhrase(loopCardHeading)}${loopCardSecondHeading ? ` and the ${cardPolicyPhrase(loopCardSecondHeading)}` : ""}`
      : requestPolicyNotes;
    const wantsEppPolicy = fields.some((field) => field.key === EPP_POLICY_REFERENCE_KEY);
    const needsPolicy = fields.some(
      (field) => field.policyGrounded && field.key !== EPP_POLICY_REFERENCE_KEY,
    );
    const grounding = needsPolicy
      ? // ACCOUNT_ONLY_POLICY_QUERY_ENABLED: "yes payroll deduct" and "$25" do not choose the policy.
        await groundPolicy(`${body.topic ?? ""} ${policyQueryNotes(policyNotes)}`.trim())
      : { passages: [], sources: [], unverified: false, reason: null };

    /*
     * THE PINNED MANUAL, READ ONCE AND EARLY.
     *
     * It used to be read after the model call, because the only thing that
     * needed it was a citation built from a ticked box. The EPP needs the
     * manual's TEXT in front of the model, so the read moves up — one call,
     * both uses, and `manualSectionsFor` below still runs on what the manager
     * ticked because that is not known until the model has answered.
     */
    const manual = await readOfficialPolicyManual(
      wantsEppPolicy || fields.some((field) => field.key === "policy_language"),
    );

    /*
     * THE STANDARDS OF CONDUCT, WHERE THE MANAGER'S ACCOUNT POINTS AT IT.
     *
     * HR feedback, 30 Sep 2026: a Corrective Action for a missed Woven deadline
     * came back ticked Under Performance with no policy, until the manager said
     * "the policy violated is the standards of conduct". The manager's words
     * are read deterministically — a missed deadline, assigned work or Woven
     * items not completed, a direction not followed, or the policy named
     * outright — and Standards of Conduct is ticked ONLY when the pinned
     * manual's section, as it reads now, lists that infraction. Otherwise the
     * model's box stands and the policy is left blank, as before. Keyed on a
     * version whose Type of Offense offers the box and that has the policy
     * field. See `ca-policy.ts`.
     */
    /* The version's own Type of Offense keys (revision 7 replaced several; see `offense-keys.ts`). */
    const offenseOffered = groups.find((group) => group.key === "offense_type")?.options.map((option) => option.key) ?? [];
    const offersConductPolicy =
      fields.some((field) => field.key === "policy_language") &&
      groups.some(
        (group) =>
          group.key === "offense_type" && group.options.some((option) => option.key === STANDARDS_OF_CONDUCT),
      );
    /*
     * OTHER_POLICY_AGREES_ENABLED (QA's ruling (b) on Gate-Bubbles-5's #892 probes, 14 Nov 2026): a cleaning duty left
     * undone beside a second offense the account describes ("she was on her phone and did not do the 10 minute
     * sanitation"; "she was late on 11/3/26 and did not do the sanitation"). The policy is read from the account without
     * the cleaning duty, so the described offense keeps its box, Policy Violated, Direct policy and plan, and Other is
     * ticked beside it (below). A cleaning duty that is the only offense stays Other alone (Pau's rule). Off, as before.
     */
    const besideOther = ((): string | null => {
      const rest = offersConductPolicy ? withoutCleaningDuty(policyNotes) : null;
      if (rest === null) return null;
      const described = describedAttendanceKeys(rest) !== null || (manual.ok && describedManualSection({ text: rest, chunks: manual.chunks }) !== null);
      return described ? rest : null;
    })();
    const policyText = besideOther ?? policyNotes;
    const caPolicy = offersConductPolicy ? readCaPolicy(policyText) : null;
    /*
     * A POLICY THE MANAGER NAMED BY THE MANUAL'S OWN HEADING — "violating
     * visitors at work policy" is the manual's Visitors in the Workplace
     * (District Manager feedback, 21 Oct 2026). Matched against the pinned
     * manual's sheet headings, and only where exactly one answers; ticked
     * under the box that section is cited under. Only when no policy
     * `ca-policy.ts` knows by name was stated. See `named-policy-section.ts`.
     */
    /*
     * THE POLICY THE CARD CITED (NEXT_PUBLIC_CARD_POLICY_TO_DRAFT_ENABLED, QA
     * live check in the sibling app, 3 Nov 2026: the card read "Late Opening
     * p.15" and the draft made from it "Attendance p.14"). Where the pinned
     * manual has the card's heading and its box agrees with the manager's own
     * words, it is the policy named.
     */
    /*
     * QA's Bubbles round 2 (22 Nov 2026; U06/U09/U15/U17): a loop card citing "Care and Cleaning of Equipment and
     * Facilities, p.21" saved no Policy Violated and no Direct policy. Its heading went through `namedPolicies`, which
     * reads "of" as a sentence about a policy, not its name, so no section was found. A loop card's heading is already
     * a heading of the pinned manual (the tool checked it): it is looked up as that heading (`manualSectionNamedBy`).
     */
    const loopHeadingSection = (() => {
      if (!loopCardHeading || !manual.ok) return null;
      const section = manualSectionNamedBy(loopCardHeading, manual.chunks);
      return section ? { phrase: loopCardHeading, section, offenseKey: offenseKeyForManualHeading(section.heading) } : null;
    })();
    const cardHeading =
      caPolicy && manual.ok && cardPolicyToDraftEnabled() && typeof body.cardPolicy === "string" && body.cardPolicy.trim()
        ? (loopHeadingSection ?? namedManualSection({ text: cardPolicyPhrase(body.cardPolicy), chunks: manual.chunks }))
        : null;
    // Only where it ticks the box the manager's own words tick, or they tick none: a card's generic
    // "Attendance" never turns a missed meeting (Absenteeism) into Tardiness.
    const ownKeys = cardHeading && caPolicy ? statedOffenseKeys(caPolicy, policyText) : null;
    // A loop card's heading is the policy named (`loopCardHeading`), whatever box the account's own words tick.
    const cardSection = cardHeading && (loopCardHeading !== null || !ownKeys || ownKeys.includes(cardHeading.offenseKey)) ? cardHeading : null;
    const namedSection =
      cardSection ??
      (caPolicy && caPolicy.stated === null && manual.ok
        ? namedManualSection({ text: policyText, chunks: manual.chunks })
        : null);
    /*
     * NO POLICY NAMED, BUT ONE DESCRIBED — "talking on her cell phone" is the
     * manual's Cell Phone/Smart Watch Policy (District Manager feedback, 21
     * Oct 2026). Matched against the same headings, by their distinctive
     * words; silent wherever a policy was named or the account reads as
     * attendance, dress code or a conduct incident. Applied below only where
     * the draft ticked no box with its own specific section.
     */
    const describedSection =
      caPolicy && caPolicy.stated === null && !namedSection && manual.ok
        ? describedManualSection({ text: policyText, chunks: manual.chunks })
        : null;
    /*
     * A MEETING NOT ATTENDED, WHERE THE MANUAL SAYS WHAT THAT IS — its
     * Attendance section counts meetings as scheduled shifts (District
     * Manager feedback, 21 Oct 2026). Ticked Absenteeism and quoted, over
     * whatever box the model chose; a manual that says nothing leaves the
     * policy the question the proposal asked. See `groundMissedEvent`.
     */
    const missedEvent =
      caPolicy && (caPolicy.stated === null || caPolicy.stated === "attendance") && !namedSection && manual.ok
        ? groundMissedEvent({ reading: caPolicy, chunks: manual.chunks, jobTitle: loaded.instance.employeeRole })
        : null;
    const eventSection =
      missedEvent?.ok && caPolicy?.missedEvent
        ? { phrase: missedEventPhrase(caPolicy.missedEvent), section: missedEvent.section, offenseKey: MISSED_EVENT_OFFENSE }
        : null;
    /*
     * DESCRIBED AS MORE THAN ONE POLICY — "scrolling social media on her
     * phone" is the Cell Phone/Smart Watch Policy or the Social Media Policy.
     * Neither is chosen, and the draft's own catch-all guess is not kept
     * either (applied below): the policy is left for the manager, and they
     * are told which sections their account matched (QA follow-up, 22 Oct 2026).
     */
    const describedChoices =
      caPolicy && caPolicy.stated === null && !namedSection && !describedSection && !eventSection && manual.ok
        ? describedManualChoices({ text: policyText, chunks: manual.chunks })
        : null;

    /*
     * THE SECTIONS THE MANAGER'S OWN WORDS POINT AT — never the model's, so the
     * policy a plan is reasoned against cannot be steered by an earlier
     * hallucination. Empty when the observation raises no topic this manual
     * states a section for, and an empty list is a plan written as ordinary
     * coaching with no policy named.
     */
    const eppTopics = wantsEppPolicy ? eppPolicyTopics(`${body.topic ?? ""} ${notes}`) : [];
    const eppPassages =
      wantsEppPolicy && manual.ok
        ? eppPolicyPassages({ chunks: manual.chunks, topics: eppTopics })
        : [];

    const policyBlock = grounding.passages.length
      ? `\nAPPROVED POLICY (quote only from this, verbatim):\n${grounding.passages
          .map((passage) => `[${passage.source.documentTitle} ${passage.source.locator}]\n${passage.text}`)
          .join("\n\n")}`
      : needsPolicy
        ? "\nAPPROVED POLICY: none found. Leave every policy field empty."
        : "";

    const hasTimeframeField = fields.some(
      (field) => field.semantics === "follow_up_timeframe",
    );

    /*
     * ========================================================================
     * THE FORM'S OWN DATE, RESOLVED ONCE AND TREATED AS A FACT
     * ========================================================================
     *
     * SCOPED TO THE `corrective` FAMILY — the Corrective Action Form and the
     * Policy Review. Both open with a narrative Observation of Offense whose
     * first sentence is the whole factual record, and both are the forms where
     * losing that sentence to a mis-formatted date costs the most. Every other
     * template drafts exactly as it did; this changes no behaviour outside the
     * two documents it names.
     *
     * `form_date` is set when the record is created and defaults to today — so
     * a manager answering the intake's third question with "today" has already
     * had it resolved, server-side, from the application's clock. Nothing here
     * calculates a date and nothing asks the model to. See
     * `form-date-grounding.ts`.
     */
    const resolvedFormDate =
      draftDateApplies(loaded.instance.layoutFamily)
        ? resolveFormDate(loaded.instance.formDate)
        : null;
    /*
     * UNREAD_DAY_NOT_INCIDENT_DATE_ENABLED: "she was late last week", no date
     * read, the form left at today — today is not the incident's date, and is
     * not treated as one the manager gave. See `unread-day-date.ts`.
     */
    const unreadDay = resolvedFormDate
      ? unreadIncidentDay({
          notes,
          incidentDates: draftBriefDates(notes, businessToday()),
          formDate: loaded.instance.formDate,
          today: businessToday(),
        })
      : null;
    const narrativeFormDate = unreadDay ? null : resolvedFormDate;

    /*
     * The narrative fields, named once: the date correction runs on exactly
     * the set the narrative guard would otherwise gut.
     */
    const narrativeKeys = new Set(
      fields.filter((field) => field.narrative !== undefined).map((field) => field.key),
    );

    /*
     * WHAT THE GUARD TREATS AS SUPPLIED. The manager wrote "today"; the
     * application resolved it. They are the same fact, so the resolved
     * spellings travel with the notes — and a correctly-written date can no
     * longer cost the sentence around it.
     */
    const groundingSource = groundedSourceWithFormDate(notes, narrativeFormDate);

    /*
     * THE PLAN-OF-ACTION CONTRACT IS CONDITIONAL, and the condition is the
     * stored version rather than the template's name. Only the two corrective
     * forms declare the shape today; sending its rules to the Coaching Form
     * would put a second, differently-worded instruction about prose in front
     * of the model on a form that has no plan field to apply it to.
     */
    const hasPlanOfAction = promptFields.some((field) => field.narrative === PLAN_OF_ACTION);

    /*
     * THE PRIOR-ACTIONS LIST (Corrective Action Form, revision 5). Its history
     * is the manager's: the rules say so, and `groundPriorActions` holds it
     * after the model answers.
     */
    const hasPriorActions = fields.some((field) => field.key === PRIOR_ACTIONS_KEY);
    const PRIOR_ACTIONS_RULES = [
      /*
       * PRIOR_ACTIONS_NO_SIGNED_ENABLED (QA, a location manager's chat, 5 Nov 2026): the line format asked
       * for "signed", so the model wrote it for steps nobody signed. On, the format has the plain date and
       * "signed" is written only where the manager said so. Off, as before.
       */
      ...(priorActionsNoSignedEnabled()
        ? [
            `The field ${PRIOR_ACTIONS_KEY} lists every coaching or corrective action the employee PREVIOUSLY received, as the manager described it — one per line, each written as "<what it was> — <MM/DD/YYYY>".`,
            'Never write "signed" on this list unless the manager said that step was signed; then write "<what it was> — signed <MM/DD/YYYY>".',
          ]
        : [
            `The field ${PRIOR_ACTIONS_KEY} lists every coaching or corrective action the employee PREVIOUSLY received, as the manager described it — one per line, each written as "<what it was> — signed <MM/DD/YYYY>".`,
          ]),
      "List only steps and dates the manager actually gave. Never invent a prior step or a date; a step whose date the manager did not give is listed without one.",
      "List them oldest first. Keep each step exactly as the manager named it and what they said it was for; never upgrade a step (a verbal warning is not a written warning).",
      `If the manager said this is the first occurrence, write "${NO_PRIOR_ACTION}". If they said nothing about history, leave it empty.`,
      "A behaviour that happened again is not a prior coaching or corrective action.",
    ];

    const isCoachingFamily = loaded.instance.layoutFamily === "coaching";
    const hasFollowUpFindings = hasManagerFollowUpKeys([
      ...fields.map((field) => field.key),
      ...groups.map((group) => group.key),
    ]);
    const teamSubject = isTeamSubject(loaded.instance.employeeName);

    const system = [
      `You prepare drafts of ${ACTIVE_BRAND.brandName} management forms for a manager to review.`,
      "You are drafting, not deciding. A manager edits everything you write and signs it.",
      /*
       * THE MANAGER SUPPLIES THE INCIDENT; ASK BUBBLES SUPPLIES THE COACHING.
       *
       * The line between the two is FACTS versus GUIDANCE, and it is the whole
       * shape of this prompt. Facts about what happened come from the manager
       * and nowhere else. The professional standard, and what the employee
       * should do differently, are ordinary coaching and are this assistant's
       * job to write — a manager who has to type the expectation themselves is
       * doing the work the feature exists to remove.
       */
      "FACTS come only from what the manager described: what happened, to whom, when, how many, where.",
      "COACHING GUIDANCE is yours to write: the standard an employee is expected to meet, and what good looks like next time.",
      "Complete the form. Do not leave a field you can reasonably fill empty, and do not ask the manager for wording you can write yourself.",
      "Never invent dates, figures, policy names or policy wording.",
      /*
       * SAID EXPLICITLY BECAUSE THE MODEL DID IT. A bracketed placeholder is
       * how a language model writes "somebody fills this in later", and on a
       * form that is exactly the wrong instinct: the field IS the place it gets
       * filled in.
       */
      "Never write a placeholder such as [Follow-Up Date] or [Employee Name]. If you do not have a value, leave the field empty.",
      /*
       * CONDITIONAL, because §9.2 defines a Follow-Up Coaching field that asks
       * for exactly this. The blanket prohibition made that field come back
       * empty on every draft — see `follow-up-timeframe.ts` for the two
       * different things called "follow-up".
       */
      ...(hasTimeframeField
        ? FOLLOW_UP_TIMEFRAME_RULES
        : [
            "Do not mention follow-up dates or scheduling at all: the follow-up date is recorded separately by the manager, not in these fields.",
          ]),
      "If you cannot support a field from what you were given, return it empty.",
      // Reported vs observed vs documented vs confirmed — see `evidence-basis.ts`.
      ...EVIDENCE_BASIS_RULES,
      "Return only the fields you were asked for.",
      /*
       * THE OBSERVED / EXPECTATION SHAPE, asked for only by the fields whose
       * stored version requests it. A record that names the event and not the
       * expectation cannot show that anything was communicated to the employee.
       */
      `A field marked [${OBSERVED_EXPECTATION}] is written as three labelled sections, each label on its own line, separated by blank lines:`,
      `"${OBSERVED_LABEL}" then what happened, from the manager's account only.`,
      `"${EXPECTATION_LABEL}" then the standard the employee is expected to meet, stated neutrally and in the present tense.`,
      `"${GOING_FORWARD_LABEL}" then what the employee should do differently, as practical behaviour.`,
      "WRITE THE EXPECTATION YOURSELF. Infer a reasonable, neutral, behavioural standard for the issue described — for lateness, that an employee is expected to arrive on time and be ready to work at the start of their scheduled shift; for an unfinished task, that assigned work is expected to be completed within the shift; for weak client engagement, that clients are engaged with relevant questions and recommendations.",
      "This is general workplace coaching, NOT a quotation of any written rule. Never write that company policy, a handbook or a manual requires something, and never cite a policy section or attendance points.",
      "Keep every specific the manager gave — twenty minutes late stays twenty minutes late — and add none of your own.",
      "Never add a corrective step, a warning level, a suspension, a termination, an amount, a count of prior incidents, or a date the manager did not give you.",
      `"${GOING_FORWARD_LABEL}" is about the employee's behaviour, never about arranging a meeting: no follow-up, no check-in, no review date.`,
      `Only if the incident is too vague to infer a safe expectation, write the "${OBSERVED_LABEL}" section alone.`,
      /*
       * THE OBSERVATION / CATEGORY / POLICY SEPARATION, on the forms that have
       * policy fields to separate FROM. See `policy-claim-guard.ts`: the guard
       * that runs on the output is what holds, and these are what stop the
       * text being written in the first place.
       */
      ...(needsPolicy ? POLICY_SEPARATION_RULES : []),
      // ACCOUNT_ONLY_POLICY_QUERY_ENABLED: no role, shift or opening the manager did not write.
      ...accountOnlyRules(),
      /*
       * THE CHEAPEST OF THE THREE DATE FIXES, and the only one that prevents
       * rather than repairs: a model told the date does not invent one.
       */
      ...(resolvedFormDate
        ? [
            unreadDay
              ? unreadDayBrief(resolvedFormDate, unreadDay)
              : formDateBrief(resolvedFormDate, fidelityGivenDates(notes, businessToday(), draftBriefDates(notes, businessToday())), notes),
          ]
        : []),
      /*
       * THE PLAN OF ACTION — three beats, in order, and nothing else.
       *
       * Written as the order of a paragraph rather than as a list of
       * prohibitions because the failure was not that the model broke a rule:
       * it was that a field labelled "Plan of Action" with no shape at all
       * invited a plan, and the only material the model had for one was
       * invention. Saying what the three sentences ARE leaves nothing for a
       * follow-up date and a policy quotation to fill.
       */
      ...(hasPlanOfAction
        ? [
            /*
             * ================================================================
             * THE WORDING THE BUSINESS ASKED FOR, IN THREE SENTENCES
             * ================================================================
             *
             * The previous shape opened by naming the document, and the example
             * that illustrated it named the WRONG document — a Corrective
             * Action Form came back announcing itself as a policy review,
             * because the model copied the illustration.
             *
             * This is the wording the business actually wants, which is also
             * the one their managers already recognise: what the employee is
             * expected to do, what that means going forward, and that
             * management will monitor it. No document is named, so none can be
             * named wrongly.
             *
             * IT IS STILL POLICY-NEUTRAL. "Adhere to the dress code" names the
             * rule; it does not state what the rule REQUIRES, which is the
             * distinction `policy-claim-guard.ts` enforces and the reason a
             * generic sentence is safe where "must wear pants" is not.
             */
            `A field marked [${PLAN_OF_ACTION}] is ONE PARAGRAPH — no labels, no bullets, no headings — of exactly three sentences, in this order:`,
            `FIRST: "<employee> is expected to adhere to the ${ACTIVE_BRAND.brandName} <topic> policy by <what meeting it looks like, in general terms>." Use the topic the manager described — dress code, attendance, standards of conduct — and never state what the policy specifically requires.`,
            /*
             * THE EMPLOYEE'S FIRST NAME, NOT "<he/she/they>". HR feedback, 3
             * Oct 2026: forms name the employee rather than using a pronoun.
             */
            "SECOND: \"Moving forward, <the employee's first name> should <the practical behaviour, as something done on a shift>.\"",
            "THIRD: \"Management will monitor compliance and provide coaching as needed.\"",
            "NOTHING ELSE BELONGS IN THIS PARAGRAPH. No date and no timeframe, no follow-up review, meeting or check-in, no disciplinary level, no consequence of a further occurrence, no quoted or paraphrased policy wording, no named manual, and no bracketed placeholder.",
            /*
             * THE CLOSING IS THE FORM'S, NOT THE MODEL'S. A field whose
             * version requires one gets it from code after every guard (see
             * `required-closing.ts`); a model paraphrase of it would print
             * next to the real one.
             */
            ...(promptFields.some((field) => field.narrative === PLAN_OF_ACTION && field.requiredClosing)
              ? [
                  "Do not write any sentence about future violations or their consequences: the form adds its own required closing sentence to this paragraph automatically.",
                ]
              : []),
          ]
        : []),
      /*
       * ======================================================================
       * A PLAN WRITTEN AS FIXED CATEGORIES: ONLY THE SUPPORTED ONES
       * ======================================================================
       *
       * The TSD Management Performance Plan's plan of action is EIGHT named
       * objectives — Bench, Management Bench, the three productivity ones,
       * Coaching and Development, District Outreach, Salon Standards — and
       * every one of them is a field the model can see. Eight empty boxes in
       * front of a model asked to write a plan is eight invitations to invent
       * a weakness: a manager who described lateness would get a bench plan,
       * a hiring plan and a district-outreach plan for somebody nobody said
       * anything about.
       *
       * OMISSION IS THE CORRECT ANSWER, and the tool already says so ("Omit a
       * field you cannot support"). This says it again where it is easiest to
       * get wrong, because a blank row on this form reads as "not part of
       * this plan" — which is true — while a fabricated one reads as a
       * finding about the manager's work.
       *
       * DERIVED FROM THE DOCUMENT, not from a template key: any plan
       * published with `objective_rows` gets the rule.
       */
      ...(objectiveRows.length > 0
        ? [
            `A field labelled "${objectiveRows[0]!.label.split(" — ")[0]} — <category>" is one of ${objectiveRows.length} FIXED objectives printed on this form.`,
            "Write a plan ONLY for the categories the manager's own description actually supports, and omit every other one — an omitted category stays blank on the form, which is what a category outside this plan is supposed to look like.",
            "Never write a plan for a category merely because the row exists. A punctuality concern supports none of the bench, hiring, outreach or expense categories, and inventing a weakness to fill a row puts a finding on somebody's record that nobody made.",
            "Each plan you do write is one or two sentences, tied to what the manager described and to the objective printed beside the category. No dates, no disciplinary step, no quoted policy wording.",
          ]
        : []),
      // FRAMEWORK_UNPIN_ENABLED: `unpinFramework` is only ever true on a governed form.
      // CA_SALES_POLICY_ENABLED (Pau, 5 Nov 2026): one added rule after the lowest-rung rule. Off, the rules are as before.
      ...withCaChosenRule(unpinFramework
        ? UNPINNED_PERFORMANCE_MANAGEMENT_DRAFT_RULES
        : governance.governed ? PERFORMANCE_MANAGEMENT_DRAFT_RULES : []),
      /*
       * THE EPP'S OWN RULES, on the versions that have the appendix field.
       * They say what a performance plan IS — coaching, not a warning — and
       * they draw the line between an observation, a policy, a printed
       * expectation, a coaching suggestion and a supplied figure. See
       * `epp-policy.ts`.
       */
      ...(wantsEppPolicy ? EPP_POLICY_RULES : []),
      ...(isExitForm ? EXIT_DRAFT_RULES : []),
      /*
       * THE COACHING DOCUMENTS' OWN RULES, by layout family: the register
       * (coaching is not always a concern), the language cleanup a manager
       * should not have to ask for, the follow-up findings that stay the
       * manager's, and a team-wide subject. See `coaching-framing.ts`,
       * `follow-up-observation.ts` and `team-subject.ts`. No other family
       * receives any of them.
       */
      ...(isCoachingFamily ? COACHING_CONTEXT_RULES : []),
      ...(isCoachingFamily ? LANGUAGE_CLEANUP_RULES : []),
      ...(hasFollowUpFindings ? MANAGER_FOLLOW_UP_RULES : []),
      ...(teamSubject ? TEAM_SUBJECT_RULES : []),
      /*
       * THE EMPLOYEE BY NAME, ON EVERY FORM. Shared by every template rather
       * than bolted onto one: the feedback was about form language, not about
       * the Corrective Action Form. Empty on a team-wide form. The rewrite
       * after the model answers is the backstop — see `employee-reference.ts`.
       */
      ...(teamSubject ? [] : employeeNameRules(loaded.instance.employeeName)),
      ...(hasPriorActions ? PRIOR_ACTIONS_RULES : []),
    ].join(" ");

    const prompt = [
      `FORM: ${loaded.instance.templateName}`,
      variant ? `REVIEWER: ${variant.role}. SUBJECT: ${variant.roleAbbr}.` : "",
      teamSubject
        ? "SUBJECT: the whole team. This is team-wide coaching and is not about any one employee."
        : `EMPLOYEE: ${loaded.instance.employeeName}`,
      loaded.instance.locationName ? `LOCATION: ${loaded.instance.locationName}` : "",
      "",
      "WHAT THE MANAGER DESCRIBED:",
      // TEAM_CARD_WORDING_ENABLED: on a team card, "for the whole store" is who it is for, not what happened (QA, 3 Nov 2026).
      teamSubject && teamCardWordingEnabled() ? teamCardNotes(notes) : notes,
      progressionBlock,
      policyBlock,
      /*
       * THE APPLICABLE JBA SECTIONS, and only those. Targeted rather than the
       * whole manual: an EPP that was handed all 110 chunks would read as a
       * policy review of everything the company has ever written down.
       */
      manual.ok ? eppPolicyBlock(manual.documentTitle, eppPassages) : "",
      "",
      "FIELDS YOU MAY WRITE:",
      ...promptFields.map((field) => fieldBrief(field, variant?.roleAbbr ?? null)),
      ...lists.map(
        (list) =>
          `- ${list.key}: ${interpolate(list.label, variant)} (up to ${list.count} items, one per line)`,
      ),
      "",
      /*
       * "MAY TICK" LEFT THESE BLANK. Read alongside the never-invent rules, a
       * permission to tick is safest declined, so a clear tardiness case came
       * back with no type, no topic and no write-in — a form the manager still
       * had to finish by hand. Choosing the option that matches what the
       * manager described is classification, not invention.
       */
      promptGroups.length
        ? `CHECKBOXES TO TICK (use the option keys). Tick the options that match what the manager described; leave a group empty only when nothing in it fits:\n${promptGroups
            .map(
              (group) =>
                `- ${group.key}: ${group.options.map((option) => `${option.key} = ${option.label}`).join("; ")}`,
            )
            .join("\n")}`
        : "",
      /*
       * The "Other" pair. The option and its write-in field are two separate
       * things on the document, and ticking one without filling the other
       * prints a ticked box with no label beside it.
       */
      // STALE_PROMPT_LINES_OFF_ENABLED: left out when this version has no write-in beside Other (`stale-prompt-lines.ts`). Off, as before.
      promptGroups.some((group) => group.options.some((option) => option.key === "other")) && !leaveOutOtherWriteInLine(fields)
        ? policySpecificTopicsEnabled()
          ? OTHER_WRITE_IN_INSTRUCTION
          : 'When no listed option fits, tick "other" AND name the topic in the matching write-in field — for lateness that write-in is "Punctuality".'
        : "",
      // STALE_PROMPT_LINES_OFF_ENABLED: with no under_performance box, the line's first sentence alone. Off, as before.
      offersConductPolicy && leaveOutUnderPerformanceLine(offenseOffered)
        ? conductLineWithoutUnderPerformance(STANDARDS_OF_CONDUCT)
        : offersConductPolicy
        ? `Type of Offense: assigned work, a required deadline, or required Woven items or training not completed, and a manager's direction not followed, are ${STANDARDS_OF_CONDUCT}. under_performance is for results against a sales or performance target.`
        : "",
      // CA_SALES_POLICY_ENABLED: one added line after the one above, which stays as it is. Off, nothing is added.
      offersConductPolicy && caSalesPolicyEnabled() ? CA_SALES_POLICY_RULE : "",
      // Revision 7 (the line above is unchanged): this form has no under_performance, tardiness or absenteeism box.
      offersConductPolicy && offenseOffered.includes(ATTENDANCE_POLICY) && !offenseOffered.includes("under_performance")
        ? CA_REVISION_7_OFFENSE_RULE
        : "",
      // CA_SALES_POLICY_ENABLED (Pau, 5 Nov 2026): a form with no under_performance box reads sales results as standards_of_conduct. Off, nothing is added.
      offersConductPolicy ? salesResultsOffenseLine(offenseOffered) : "",
    ]
      .filter(Boolean)
      .join("\n");

    const client = getAnthropicClient();
    /* CA_SALES_POLICY_ENABLED: the tool's optional offense_basis, and what the last call said (`ca-conduct-reason.ts`). */
    // CA_PROCEDURE_BASIS_ENABLED (sf-b6): the basis is asked with that flag too.
    const basisAsked = (caSalesPolicyEnabled() || caProcedureBasisEnabled()) && offersConductPolicy && offenseOffered.includes("other");
    let offenseBasis: OffenseBasis | null = null;
    /*
     * CUT OFF IS NOT A DRAFT. A tool call stopped at the budget parses into
     * whatever fields were finished, and one ending mid-sentence would be
     * stored on the record and printed. Retried once with more room; refused
     * if cut off again, with none of the drafted text written. See
     * `lib/ai/truncation.ts`. (Facts the manager stated, recorded above, are
     * their own words and stand.)
     */
    const draftCall = () => withTruncationRetry(
      CLAUDE_MAX_TOKENS.detailed,
      (maxTokens) =>
        client.messages.create({
          model: CLAUDE_MODEL,
          max_tokens: maxTokens,
          system,
          messages: [{ role: "user", content: prompt }],
          tools: [
            {
              name: "write_form_fields",
              description: "Write the drafted values for the fields you were given.",
              input_schema: {
                type: "object",
                properties: {
                  values: {
                    type: "object",
                    additionalProperties: { type: "string" },
                    description: "Field key to drafted text. Omit a field you cannot support.",
                  },
                  checked: {
                    type: "object",
                    additionalProperties: { type: "array", items: { type: "string" } },
                    description: "Checkbox group key to the option keys that apply.",
                  },
                  // CA_SALES_POLICY_ENABLED only, on a form offering Other: added, optional (`ca-conduct-reason.ts`). Off, absent.
                  ...(basisAsked ? { offense_basis: offenseBasisProperty() } : {}),
                },
                required: ["values"],
              },
            },
          ],
          tool_choice: { type: "tool", name: "write_form_fields" },
        }),
      "The drafted text was cut off before it finished, so none of it was written to the form. Try again; if it happens again, shorten the notes or draft fewer fields at once.",
    );
    type DraftReply = Awaited<ReturnType<typeof draftCall>>;
    const toolCall = (reply: DraftReply) =>
      reply.content.find(
        (block): block is Extract<typeof block, { type: "tool_use" }> => block.type === "tool_use",
      );

    /*
     * DRAFT_NEVER_BLANK_ENABLED: the tool call read as the text and ticks it
     * carries, whatever shape they came back in, and a model error (429, 529,
     * overloaded) answered as a failed attempt rather than a failed draft —
     * see `draft-never-blank.ts`. Off, exactly what the call held, and an
     * error throws as before.
     */
    const neverBlank = draftNeverBlankEnabled();
    const readCall = (input: unknown): DraftedCall =>
      neverBlank
        ? readDraftedCall(input, { fields: promptFields, groups: promptGroups })
        : ((input ?? {}) as DraftedCall);
    /* Why each attempt that wrote nothing wrote nothing, for the drafted event. */
    const reasons: string[] = [];
    let lastError: unknown = null;
    const ask = async (): Promise<{ drafted: DraftedCall; failed: boolean }> => {
      let reply: DraftReply;
      try {
        reply = await draftCall();
      } catch (error) {
        if (!neverBlank) throw error;
        lastError = error;
        reasons.push(modelFailureReason(error));
        return { drafted: {}, failed: true };
      }
      const call = toolCall(reply);
      const read = readCall(call?.input);
      if (basisAsked) offenseBasis = readOffenseBasis(call?.input);
      if (neverBlank) {
        const empty = emptyCallReason(call?.input, read, reply.stop_reason ?? null);
        if (empty) reasons.push(empty);
      }
      return { drafted: read, failed: false };
    };
    const first = await ask();
    let drafted = first.drafted;

    /*
     * THE PROSE GUARDS, in order, over one tool call. A function only so a
     * retried call (DRAFT_NEVER_BLANK_ENABLED) runs through exactly the same
     * guards; the first call's path is unchanged. The body keeps its original
     * indentation, so the guards read (and diff) as they always have.
     */
    const guardDraft = (drafted: DraftedCall) => {

    /*
     * UNRESOLVED PLACEHOLDERS GO BEFORE ANYTHING IS STORED.
     *
     * Asked to draft Details, the model wrote "I will check in with Sarah on
     * [Follow-Up Date]" — and that string became a canonical field value, an
     * editor row and a line in the printed PDF. The prompt already forbids it;
     * this is the guard that runs on what came back, because a model
     * instruction is a request and not a boundary.
     *
     * See `lib/forms/drafted-text.ts` for why the whole sentence goes rather
     * than the bracket, and why follow-up belongs to instance metadata rather
     * than to a paragraph in Details.
     */
    // The Corrective Action Form's Action Plan is built below, never taken from the model.
    if (fixedPlan && drafted.values) delete drafted.values[fixedPlan.key];
    // FORM_EDIT_SINGLE_WRITER_ENABLED: the header's Employee Name is written only through the one writer, never by the drafting model.
    if (formEditSingleWriterEnabled() && drafted.values) delete drafted.values.employee_name;
    // ACCOUNT_ONLY_POLICY_QUERY_ENABLED: "scheduled to open" nobody wrote is the manager's words, dated.
    if (drafted.values) {
      drafted.values = withoutInventedDetail(drafted.values, narrativeKeys, {
        notes,
        managerWords: () => managerWordsObservation(notes, loaded.instance.employeeName),
        formDate: narrativeFormDate?.long ?? null,
        employeeName: loaded.instance.employeeName,
        datesIn: (text) => datesInText(text, businessToday()),
      });
    }
    const cleaned = stripPlaceholdersFromDraft(drafted.values ?? {});

    /*
     * THEN THE NARRATIVE GUARD, on the fields whose stored version asks for the
     * Observed/Expectation shape.
     *
     * Run against the MANAGER'S OWN NOTES, which is what makes it a grounding
     * check rather than a style check: a date, an amount, a count of prior
     * occurrences or a disciplinary consequence survives only if the manager
     * supplied it, and an Expectation section survives only if their words
     * carried an expectation at all. Scheduling talk goes unconditionally —
     * follow-up is instance metadata with its own control, and a sentence
     * narrating it here is the same failure as `[Follow-Up Date]` without the
     * brackets. See `lib/forms/narrative-draft`.
     */
    /*
     * THE DATE CORRECTION RUNS FIRST, so what the narrative guard sees is a
     * grounded date and a sentence it can keep. A date the manager actually
     * gave is left exactly as they wrote it; one they did not is replaced by
     * the form's own, so the invented value never reaches the record AND the
     * fact around it survives. See `form-date-grounding.ts` for why a date is
     * the one unsupported value worth replacing rather than removing.
     */
    const dated = correctDraftedDates(
      cleaned.values,
      narrativeKeys,
      notes,
      narrativeFormDate,
      businessToday(),
    );

    const narrated = guardNarrativeDraft(dated.values, fields, groundingSource);
    /*
     * DRAFT_NO_INVENTED_PLAN_ENABLED: on the Corrective Action Form (the one
     * with a fixed Action Plan) the Observation keeps Observed and Expectation
     * only. What the employee does next is the manager's Action Plan, never a
     * "Going Forward" the model wrote. See `withoutGoingForward`.
     */
    if (draftNoInventedPlanEnabled() && fixedPlan !== null) {
      narrated.values = withoutGoingForward(narrated.values, fields);
    }
    /*
     * And on the Coaching and Follow-up Coaching forms (QA, 26 Oct 2026): their
     * "Going Forward" is the model's too, so it stays only when the manager
     * stated a plan themselves ("going forward …", "action plan: …"); a negated
     * "no going forward needed" is not one (`managerTypedGoingForward`).
     */
    const coachingForm =
      loaded.instance.templateKey === "coaching" || loaded.instance.templateKey === "follow-up-coaching";
    if (
      draftNoInventedPlanEnabled() &&
      coachingForm &&
      !managerTypedGoingForward(notes) &&
      managerTypedActionPlan(notes) === null
    ) {
      narrated.values = withoutGoingForward(narrated.values, fields);
    }

    /*
     * THEN THE TIMEFRAME GUARD. A drafted "Next Follow-Up" survives only if the
     * manager's own notes referred to a time at all — otherwise it is an
     * agreement between a manager and an employee that neither of them made.
     * Untouched on the thirteen templates that declare no timeframe field.
     */
    /*
     * THEN THE EVIDENCE BASIS, on every drafted field: a sentence naming
     * evidence, a confirmation or an admission the manager never mentioned is
     * removed, and a draft that states as established what the manager only
     * relayed is flagged to them. See `lib/forms/evidence-basis.ts`.
     */
    const evidence = guardEvidenceBasis(narrated.values, groundingSource, notes);

    const timeframe = guardFollowUpTimeframe(evidence.values, fields, notes);

    /*
     * THEN THE FOLLOW-UP FINDINGS AND THE COACHING REGISTER.
     *
     * A Follow-Up Observation, Progress Level or Next Step survives only when
     * the manager's notes describe a follow-up that has actually happened —
     * see `follow-up-observation.ts`. And on the Coaching Form, notes with no
     * sign of a shortfall do not come back ticked "Underperformance" or
     * described as a concern — see `coaching-framing.ts`. Both are keyed on
     * fields only the coaching documents carry, so neither touches any other
     * template's draft.
     */
    const followUp = guardManagerFollowUp(
      { values: timeframe.values, checked: drafted.checked ?? {} },
      notes,
    );
    const framed = isCoachingFamily
      ? guardCoachingFraming({ values: followUp.values, checked: followUp.checked }, notes)
      : { values: followUp.values, checked: followUp.checked, adjusted: [] as string[], underperformanceRefused: false };
    /*
     * NEGATED_LATENESS_TOPIC_ENABLED (QA, 26 Oct 2026): notes that mention lateness only to deny it ("she was
     * not late today") do not come back ticked "Other: Punctuality". Before the write-in guard, so a cleared
     * Other is not refilled. See `negated-lateness.ts`.
     */
    const topical = isCoachingFamily && negatedLatenessTopicEnabled() ? withoutNegatedLatenessTopic(framed, notes) : framed;
    // OTHER_WRITE_IN_GUARD_ENABLED: a ticked "Other" gets its write-in in the manager's words, or is unticked.
    // A loop card's topic, and the topic after the person's name, come first (ported from the sibling app, QA, 17–18 Nov 2026).
    const otherWritten =
      body.cardFromLoop === true
        ? guardOtherWriteIn(topical, notes, new Set(fields.map((field) => field.key)), loaded.instance.employeeName, typeof body.cardTopic === "string" && body.cardTopic.trim() ? body.cardTopic.trim().slice(0, 120) : cardOtherTopic(body.cardPolicyLine), true)
        : guardOtherWriteIn(topical, notes, new Set(fields.map((field) => field.key)));
    /*
     * Ported from the sibling app (Pau via QA, 20 Nov 2026, item 14): a loop coaching card's Create saves Observed as what
     * was seen, an Expectation about the employee, and no Type of Coaching the manager did not name. See
     * `loop-coaching-write-up.ts`.
     */
    const coachingDetailsKey = [...narrativeKeys].find((key) => fields.some((field) => field.key === key));
    const framing =
      isCoachingFamily && body.cardFromLoop === true
        ? loopCoachingWriteUp(otherWritten, {
            detailsKey: coachingDetailsKey,
            notes,
            employeeName: loaded.instance.employeeName,
            typeOptions: groups.find((group) => group.key === COACHING_TYPE_KEY)?.options ?? [],
            drafted: coachingDetailsKey ? dated.values[coachingDetailsKey] : undefined,
          })
        : otherWritten;

    /*
     * ========================================================================
     * THEN THE POLICY-FINDING GUARD, ON THE FIELDS THAT ARE NOT POLICY FIELDS
     * ========================================================================
     *
     * "…wearing a mini skirt at the Kearny salon, WHICH IS NOT IN COMPLIANCE
     * WITH THE <COMPANY> DRESS CODE POLICY." — written into Observation of
     * Offense on a form whose Policy Violated field was blank, because nothing
     * had been retrieved to put in it. The record asserted a breach and
     * declined to name the rule.
     *
     * The two guards above could not reach it: `policy-grounding` protects the
     * fields MARKED `policyGrounded`, and Observation is deliberately not one
     * of them; `guardNarrativeDraft` carries the right rule but runs only on
     * fields whose stored version asks for the Observed/Expectation shape,
     * which this one does not.
     *
     * SKIPS THE GROUNDED FIELDS, because `dropUngroundedPolicy` below refuses
     * them outright when the grounding is unverified — a stronger rule than
     * this one, and tidying a value that is about to be refused would only risk
     * making it look keepable.
     *
     * RUNS ONLY WHEN THE POLICY IS UNVERIFIED. With approved policy retrieved
     * the finding is supportable and the form is meant to make it.
     */
    /*
     * WHAT THE PROSE GUARDS LEAVE ALONE: the fields `policy-grounding.ts` owns,
     * AND the two the server derives. Running a finding or requirement check
     * over a value that is about to be overwritten by a tick or a retrieval
     * only puts misleading noise in the response — "Dress Code Violation" reads
     * as a breach claim to a guard that has no idea it is a category label.
     */
    const groundedKeys = new Set([
      ...fields.filter((field) => field.policyGrounded).map((field) => field.key),
      ...DERIVED_POLICY_FIELD_KEYS,
    ]);
    /*
     * ========================================================================
     * AN EPP NEVER ASSERTS A BREACH, WHATEVER WAS RETRIEVED
     * ========================================================================
     *
     * On a corrective form the condition is right: with approved policy
     * retrieved the finding is supportable and the document is MEANT to make
     * it — that is what Policy Violated and the quotation are for.
     *
     * A performance plan is the opposite document. It records where somebody
     * is and what they will work on, and "which is not in compliance with the
     * attendance policy" on a development plan converts coaching into a
     * finding nobody reviewed. Retrieving the Attendance section does not
     * license that sentence; it licenses saying what the company expects. So
     * the guard runs on every EPP draft, retrieved policy or not.
     */
    const claims =
      grounding.unverified || wantsEppPolicy
        ? stripUnsupportedPolicyClaims(framing.values, groundedKeys)
        : { values: framing.values, adjusted: [] as string[], emptied: [] as string[] };

    /*
     * ========================================================================
     * THEN THE REQUIREMENT GUARD: A PLAN MAY SET AN EXPECTATION, NOT A RULE
     * ========================================================================
     *
     * "Sarah must wear pants instead of skirts" — written into the Action Plan
     * of a form whose policy fields were blank because nothing had been
     * retrieved. Nothing in the corpus says this company requires trousers.
     *
     * The claim guard above cannot see it: the sentence asserts no breach,
     * cites no manual and names no policy. It is a REQUIREMENT rather than a
     * finding, and it is the more dangerous of the two — it reads as the
     * manager's own instruction and is what the employee gets held to.
     *
     * UNLIKE THE CLAIM GUARD, THIS RUNS EVEN WHEN POLICY WAS RETRIEVED, because
     * a retrieved passage licenses only what it actually says: "skirts must
     * reach mid-thigh" is supportable once the manual says so, and "shoes must
     * be closed-toe" is not, on the same draft. The retrieved text is passed
     * in and the check is per requirement.
     *
     * WHAT REPLACES IT is the sentence that is always safe — the employee is
     * expected to meet the CURRENT requirement, and management will review it
     * with them — which is the step that makes the record defensible while the
     * manual is still to be read.
     */
    /*
     * THE SUPPORTING TEXT IS WHICHEVER RETRIEVAL THIS FORM ACTUALLY USED. A
     * requirement survives only where the text in front of the model states
     * it, and on an EPP that text is the pinned JBA sections rather than a
     * similarity search. "She should show more initiative" is the case this
     * catches: nothing in the manual makes initiative a requirement, so the
     * sentence is replaced by the generic one rather than becoming a rule the
     * employee is held to.
     */
    const requirements =
      needsPolicy || wantsEppPolicy
        ? stripUnsupportedPolicyRequirements(
            claims.values,
            groundedKeys,
            (wantsEppPolicy
              ? eppPassages.map((passage) => passage.text)
              : grounding.passages.map((passage) => passage.text)
            ).join(" "),
            genericCompliancePlan({
              employeeName: loaded.instance.employeeName,
              brandName: ACTIVE_BRAND.brandName,
              topic: null,
            }),
          )
        : { values: claims.values, adjusted: [] as string[], replaced: [] as string[] };

    /*
     * ========================================================================
     * AND THEN: DID THE MANUAL ACTUALLY SAY THAT?
     * ========================================================================
     *
     * "JBA policy requires employees to demonstrate initiative" asserts no
     * breach and names no policy artifact, so both guards above pass it
     * through — and it is the commonest way a manager's opinion becomes a
     * company rule on a development plan. It survives only where every
     * substantive word of what is being attributed is in the policy that was
     * really retrieved. See `stripUnsupportedPolicyAttributions`.
     *
     * SCOPED TO THE FORMS THAT REACH THE MANUAL BY TOPIC. The corrective forms
     * retrieve a passage in order to QUOTE it, under guards written for that
     * job, and adding a fourth pass over their output is a change to two
     * documents nobody asked about.
     */
    const attributions = wantsEppPolicy
      ? stripUnsupportedPolicyAttributions(
          requirements.values,
          groundedKeys,
          eppPassages.map((passage) => passage.text).join(" "),
        )
      : { values: requirements.values, adjusted: [] as string[], emptied: [] as string[] };

    return { cleaned, dated, narrated, evidence, timeframe, followUp, framing, claims, requirements, attributions };
    };

    let prose = guardDraft(drafted);

    /*
     * ========================================================================
     * A CORRECTIVE ACTION OR COACHING DRAFT IS NEVER FILED BLANK
     * ========================================================================
     *
     * DRAFT_NEVER_BLANK_ENABLED (production, 26 Oct 2026: `drafted` with no
     * fields and nothing rejected). When no narrative survived although the
     * notes hold an account, the model is asked once more; if it is still
     * empty, the narrative is the manager's own incident clause — the card's
     * "Issue" — through the same guards, and the draft says so. See
     * `draft-never-blank.ts`. Off, nothing here runs.
     */
    const narrativeTargets = promptFields
      .filter((field) => field.narrative === OBSERVED_EXPECTATION)
      .map((field) => field.key);
    const blankable =
      (loaded.instance.layoutFamily === "corrective" || isCoachingFamily) &&
      narrativeTargets.length > 0 &&
      notesHoldAccount(notes, loaded.instance.employeeName);
    const blank = (current: typeof prose) => blankable && !holdsNarrative(current.attributions.values, narrativeTargets);
    if (blank(prose) && neverBlank && !first.failed) reasons.push("no_narrative_after_guards");
    let attempts = 1;
    let succeeded = !first.failed;
    let lastFailed = first.failed;
    while (
      neverBlank &&
      (lastFailed || blank(prose)) &&
      attempts <= DRAFT_RETRY_BACKOFF_MS.length &&
      withinDraftBudget(startedAt)
    ) {
      await pauseBeforeRetry(DRAFT_RETRY_BACKOFF_MS[attempts - 1]!);
      attempts += 1;
      const next = await ask();
      lastFailed = next.failed;
      if (next.failed) continue;
      succeeded = true;
      const nextProse = guardDraft(next.drafted);
      if (!blank(nextProse) || !callSaidAnything(drafted)) {
        drafted = next.drafted;
        prose = nextProse;
      }
      if (blank(prose)) reasons.push("no_narrative_after_guards");
    }
    /* Out of time with retries left: say so, and go straight to what is in hand. */
    if (neverBlank && (lastFailed || blank(prose)) && attempts <= DRAFT_RETRY_BACKOFF_MS.length && !withinDraftBudget(startedAt)) {
      reasons.push("time_budget_exceeded");
    }
    const retried = attempts > 1;
    let fallback: "manager_words" | null = null;
    if (neverBlank && blank(prose)) {
      const words = managerWordsObservation(notes, loaded.instance.employeeName);
      if (words) {
        const withWords: DraftedCall = { ...drafted, values: { ...(drafted.values ?? {}), [narrativeTargets[0]!]: words } };
        const wordsProse = guardDraft(withWords);
        if (holdsNarrative(wordsProse.attributions.values, narrativeTargets)) {
          drafted = withWords;
          prose = wordsProse;
          fallback = "manager_words";
        }
      }
    }
    /*
     * Every attempt failed and nothing could be written from the manager's
     * words: the draft fails as it always has, and the client says so.
     */
    if (neverBlank && !succeeded && !fallback) throw lastError;

    /*
     * FORM_EDIT_SINGLE_WRITER_ENABLED: THE DRAFT KEEPS THE FACTS THE MANAGER
     * GAVE. The guarded account is read against the header's name (as the
     * notes name her) and every date and amount the notes state — known form
     * facts, no phrases (`lib/forms/draft-consistency.ts`). On a miss the
     * draft is saved and the reply says what it left out: no model call, no
     * retry. The trace gets kinds only, never the values.
     */
    let leftOut: string | null = null;
    if (formEditSingleWriterEnabled() && narrativeTargets.length > 0) {
      const consistency = await import("@/lib/forms/draft-consistency");
      const facts = consistency.draftFacts({ employeeName: loaded.instance.employeeName, notes, today: businessToday() });
      const labels = narrativeTargets.map((key) => promptFields.find((field) => field.key === key)?.label ?? key);
      const missing = consistency.missingFacts(prose.attributions.values, narrativeTargets, facts);
      if (missing.length > 0) leftOut = consistency.leftOutLine(missing, labels);
      updateChatTrace({ draftCheck: { checked: true, missing_keys: [...new Set(missing.map((fact) => fact.kind))] } });
    }
    const { cleaned, dated, narrated, evidence, timeframe, followUp, framing, claims, requirements, attributions } = prose;

    /*
     * ========================================================================
     * EVERY GUARD RUNS IN MEMORY. THE WRITE HAPPENS ONCE, AT THE END.
     * ========================================================================
     *
     * THE DEFECT THIS ORDERING REPLACES was not a style problem. The route used
     * to call `applyAssistantDraft` here — WRITING the model's output to
     * `form_instance_values` — and then run `dropUngroundedPolicy` on what came
     * back, blanking the ungrounded policy fields with a second write of empty
     * strings.
     *
     * That second write did nothing. `enforceResponsibilities` drops empty
     * strings rather than treating them as a clear, so the empty values never
     * reached the table and the row kept whatever the model had invented. An
     * unverified "Policy Violated" and a fabricated quotation under "Direct
     * policy from official manual" were persisted on a disciplinary record, and
     * the code that looked like it removed them removed nothing.
     *
     * So the order is now: validate the shape, then check the grounding, then
     * write what survived both. There is no window in which an unverified
     * policy quotation exists in the database, because it is never sent.
     *
     * `enforceResponsibilities` is called HERE rather than relied on inside the
     * write, so the policy check operates on the same values the write will —
     * a field the template does not allow must not be able to influence what
     * the policy filter sees. `applyAssistantDraft` enforces both again at the
     * write; see the guard there for why that redundancy is deliberate.
     */
    /*
     * ========================================================================
     * A TERMINATION IS NEVER AI-SELECTED
     * ========================================================================
     *
     * Runs on the model's OUTPUT and before validation, so a ticked Termination
     * has no path to `form_instance_values` and none to the printed PDF, which
     * renders from the stored values.
     *
     * The options stay on the template — they are legitimate parts of the
     * business form and a manager acting on a leadership decision ticks them by
     * hand. What is refused is the ASSISTANT selecting one. The prompt says so
     * too; this is the half that holds, because a prompt instruction is a
     * request and this is a box whose meaning is that somebody lost their job.
     */
    /*
     * THE EXIT FORM'S FACTS, PUT IN BY CODE — before the sensitive-selection
     * guard and the responsibility check, so both still run over what is about
     * to be stored. The model's own values for those keys never survive this.
     */
    /*
     * THE GUARD SEES THE MODEL'S TICKS, AND ONLY THOSE. On the exit form the
     * model's Resignation Details ticks are discarded before the guard runs —
     * they would be replaced anyway — so a code-derived "Immediate involuntary
     * separation", taken from a manager who said it already happened, is
     * never mistaken for the model deciding a termination. The model still
     * cannot select it: its output never reaches the box.
     */
    /*
     * A WARNING LEVEL THE MODEL TICKED ANYWAY IS DISCARDED — it was never shown
     * the group, and the level is the manager's (see `warningGroup` above).
     * Termination and Demotion, in the same group, are still refused by the
     * guard below and reported as such.
     */
    const modelWarning = warningGroup
      ? withoutModelWarningLevel(framing.checked, warningGroup.key)
      : { checked: framing.checked, dropped: [] as string[] };
    const sensitive = refuseSensitiveSelections({
      document,
      variantKey,
      checked: isExitForm ? withoutDerivedKeys(modelWarning.checked) : modelWarning.checked,
    });

    const exitDrafted = isExitForm
      ? applyExitDraft({
          values: attributions.values,
          checked: sensitive.checked,
          notes,
          today: businessToday(),
          header: {
            jobTitle: loaded.instance.employeeRole,
            locationName: loaded.instance.locationName,
          },
        })
      : null;
    /*
     * QA's f077 (port from the sibling app, 20 Nov 2026): on a stated involuntary separation the AI-written Details said
     * "<P> gave notice on 11/17", which reads as a resignation. Reads the MODEL's Details, never the manager's words: a
     * sentence saying the employee gave notice, resigned or quit is taken out, and the notice date the manager gave is said
     * in the form's own terms ("Notice date recorded: 11/17").
     */
    const exit = exitDrafted && statedInvoluntary && typeof exitDrafted.values.details === "string"
      ? { ...exitDrafted, values: { ...exitDrafted.values, details: terminationDetails(exitDrafted.values.details, readExitFacts(notes, businessToday()).noticeGiven) } }
      : exitDrafted;

    /*
     * ========================================================================
     * "GOT VERBAL WARNING ON SEPTEMBER 21" IS THE PREVIOUS ACTION'S DATE
     * ========================================================================
     *
     * Production: the prior warning's date reached the Observation narrative
     * and the Date of previous corrective action line stayed blank, because
     * that line was left to the model. Where the manager's own notes state a
     * date for an earlier warning, write-up, coaching or corrective action,
     * that date fills the line — read by the same rule that keeps it off the
     * form's own date (`priorStepDate`). Nothing is filled when they gave no
     * such date, and a stated date replaces anything else the model put there.
     * Keyed on the field, so only a version that has the line is touched.
     */
    const priorDate = fields.some((field) => field.key === PREVIOUS_ACTION_DATE_KEY)
      ? priorStepDate(notes, businessToday())
      : null;
    /*
     * REVISION 5'S LIST, held to the manager's words the same way: a dated
     * step they described is listed even if the model left it out, and a date
     * they never gave does not survive. See `prior-actions.ts`.
     */
    /*
     * The forms on file, and whether they could be read (audit, 29 Nov 2026): a failed read lists nothing, as before, and
     * is never "N/A" below.
     */
    const priorLookup: PriorFormsLookup | null = hasPriorActions
      ? await lookUpPriorFormsOnFile({
          actor,
          employeeName: loaded.instance.employeeName ?? "",
          excludeInstanceId: loaded.instance.id,
          locationId: loaded.instance.locationId ?? null,
          // PRIOR_FORMS_UP_TO_TODAY_ENABLED (Pau, 24 Nov 2026: "it needs to add all past forms"): every form on file up to today.
          before: priorFormsUpToTodayEnabled() ? businessToday() : loaded.instance.formDate,
        })
      : null;
    const priorFormsUnread = priorLookup?.status === "failed";
    const priorActions = hasPriorActions
      ? groundPriorActions({
          drafted: (exit?.values ?? attributions.values)[PRIOR_ACTIONS_KEY] ?? "",
          notes,
          today: businessToday(),
          /*
           * AND THE FORMS ALREADY ON FILE FOR THEM — their finalized Coaching
           * and Corrective Action forms, read from the Forms Register under
           * this manager's own visibility. See `prior-forms.ts`.
           *
           * ONLY WHERE THE NAME IS ONE PERSON (QA F-11, 22 Oct 2026): a full
           * name, on file only at this form's own store, dated on or before
           * this form. A same-name record elsewhere is never written here.
           */
          onFile: priorLookup?.status === "ok" ? priorLookup.reading.attach : [],
        })
      : null;
    /*
     * "PAYROLL DEDUCT OF $3.25 IS APPLICABLE" IS IN THE ACTION PLAN. District
     * Manager feedback, 21 Oct 2026: the plan never said what would be
     * deducted. The form's own Yes / No (the manager's answer, stored at
     * creation) decides whether the built plan states the amount the manager
     * gave — or that a deduction applies, with no figure, when they gave none.
     * See `ca-action-plan.ts`.
     */
    const payrollAnswer = fixedPlan
      ? ((loaded.values ?? []).find((row) => row.fieldKey === PAYROLL_DEDUCT_KEY)?.checked.find(isPayrollDeductAnswer) ??
        null)
      : null;
    // TERMINATION_STATED_TICKS_ENABLED: Termination, ticked at Create from the manager's statement, closes the plan.
    const terminationPlan = Boolean(fixedPlan) && ((loaded.values ?? []).find((row) => row.fieldKey === "warning_type")?.checked ?? []).includes(TERMINATION_OPTION);
    const draftedValues = (() => {
      const base = { ...(exit?.values ?? attributions.values) };
      if (priorActions) {
        /*
         * AI_READS_CODE_CHECKS_ENABLED: a prior step the chat's reader quoted
         * ("a verbal ca on 10.1"), when its quote and date are still in these
         * notes and it is before the form's date, is listed too
         * (`ai/reader/recheck.ts`). Off, as before.
         */
        // Never over the manager's own values: not on a redraft that keeps them, and only beside the rows already there.
        if (checkedReadingEnabled() && body.readerQuotes && !body.keepManagerValues) {
          priorActions.value = withReaderPriorLines(
            priorActions.value,
            readerPriorLines(body.readerQuotes, notes, businessToday(), loaded.instance.formDate),
          );
        }
        if (priorActions.value.trim() !== "") base[PRIOR_ACTIONS_KEY] = priorActions.value;
        /*
         * NOTHING FOUND READS "N/A" FROM THE DRAFT ON (Pau, 26 Nov 2026, port from the sibling app: "still not say N/A here").
         * With ALL_FIELDS_REQUIRED_ENABLED, no step the manager stated and no form on file (finalized, or with HR) writes
         * "N/A" now, not only at send time. A step added later replaces it.
         */
        /*
         * NOT WHEN THE FORMS ON FILE COULD NOT BE READ (audit, 29 Nov 2026): nothing found is then unknown, never "N/A";
         * the box is left as it is, and Finalize looks again before it writes "N/A" (`fillNoPriorActionsFound`).
         */
        else if (allFieldsRequiredEnabled() && !priorFormsUnread) base[PRIOR_ACTIONS_KEY] = NO_PRIOR_ACTIONS_FOUND;
        else delete base[PRIOR_ACTIONS_KEY];
      }
      return base;
    })();

    /*
     * CA_REASON_DUE_TO_ENABLED (QA, live, 4 Nov 2026): an Observation the
     * model began with the manager's request ("CA for <name> due to …") begins
     * with the request's reason instead. Off, null. See `request-observation.ts`.
     */
    const observationNotRequest =
      (loaded.instance.layoutFamily === "corrective"
        ? withoutRequestInObservation(draftedValues, narrativeTargets[0], loaded.instance.employeeName ?? null)
        : null) ?? draftedValues;
    const enforced = enforceResponsibilities(document, variantKey, {
      values: withoutPrimedTopic(
        priorDate ? { ...observationNotRequest, [PREVIOUS_ACTION_DATE_KEY]: priorDate } : observationNotRequest,
        `${body.topic ?? ""} ${notes}`,
      ),
      /*
       * A REMOVED BOX THE MODEL STILL NAMES (revision 7, 4 Nov 2026): "tardiness"
       * on a form that offers Attendance Policy is ticked as Attendance Policy,
       * rather than dropped as an unknown key. A version that offers the old
       * box is untouched. See `offense-keys.ts`.
       */
      checked: withOfferedOffense(exit?.checked ?? sensitive.checked, offenseOffered),
    });

    /*
     * THE OFFENSE BOX, GROUNDED BEFORE THE POLICY IS DERIVED FROM IT. Under
     * Performance and Other give way to Standards of Conduct only when the
     * manual supports it; every other box the model ticked stays.
     */
    /*
     * A POLICY THE MANAGER NAMED is ticked as named, whatever the model chose.
     * Otherwise a conduct incident ticks Standards of Conduct where the manual
     * supports it.
     */
    /*
     * THE SECTION THE MANAGER NAMED, or the one their account describes —
     * which leads the model's catch-all Standards of Conduct, as Late Opening
     * leads Attendance, but never a box whose own section is specific.
     */
    /*
     * CA_PROCEDURE_BASIS_ENABLED (QA / Gate-Bubbles-4, 12 Nov 2026; sf-b6 with ADDED_DETAIL_KEPT on): when the drafting
     * model names a store procedure as the basis, a section the app reads the account as describing (here "a customer
     * complaint") is not a policy the manager stated. It never becomes the form's policy, so the reply's "I'd leave
     * that field for you" still holds; a section the manager named, or a missed event's, still does.
     */
    const procedureBasis = caProcedureBasisEnabled() && offenseBasis === PROCEDURE_BASIS;
    const policySection =
      namedSection ??
      eventSection ??
      (describedSection && !procedureBasis && !(enforced.checked.offense_type ?? []).some((key) => SPECIFIC_SECTION_BOXES.has(key))
        ? describedSection
        : null);
    const ownStatedKeys = caPolicy
      ? ((cardSection ? [cardSection.offenseKey] : null) ??
        statedOffenseKeys(caPolicy, policyText) ??
        (policySection ? [policySection.offenseKey] : null))
      : null;
    // OTHER_POLICY_AGREES_ENABLED (QA's ruling (b)): the cleaning duty beside the described offense is ticked Other too.
    const besideKeys = besideOther !== null ? (ownStatedKeys ?? describedAttendanceKeys(besideOther)) : null;
    const statedKeys = besideKeys ? [...besideKeys.filter((key) => key !== "other"), "other"] : ownStatedKeys;
    const statedOffense = statedKeys
      ? withStatedOffense({
          checked: enforced.checked,
          values: enforced.values,
          keys: statedKeys,
          offered:
            groups.find((group) => group.key === "offense_type")?.options.map((option) => option.key) ?? [],
        })
      : null;
    const conduct =
      caPolicy && !statedOffense
        ? groundConductPolicy({
            reading: caPolicy,
            chunks: manual.ok ? manual.chunks : null,
            jobTitle: loaded.instance.employeeRole,
          })
        : null;
    const conductOffense = conduct?.ok
      ? withConductOffense({ checked: enforced.checked, values: enforced.values })
      : null;
    /*
     * CA_SALES_POLICY_ENABLED: an Under Performance tick is the Standards of
     * Conduct (client request, 4 Nov 2026), where nothing above settled the
     * box. Off, null. See `ca-sales-policy.ts`.
     */
    const salesOffense =
      caPolicy && !statedOffense && !conductOffense && caSalesPolicyEnabled()
        ? withSalesOffense({
            checked: enforced.checked,
            values: enforced.values,
            offered: groups.find((group) => group.key === "offense_type")?.options.map((option) => option.key) ?? [],
          })
        : null;
    const offenseChange = statedOffense ?? conductOffense ?? salesOffense;
    const offenseChosen = offenseChange
      ? { ...enforced, values: offenseChange.values, checked: offenseChange.checked }
      : enforced;
    /*
     * A POLICY NOBODY SETTLED IS LEFT FOR THE MANAGER (QA, 22 Oct 2026). Where
     * the manager was asked which policy applies and has not said, or has not
     * said what happened at all, the model's own Type of Offense is a guess on
     * a disciplinary record. It is not ticked, so Policy Violated, Direct
     * policy and the Action Plan's policy stay blank until the manager says —
     * in chat or on the form. A box they ticked themselves still stands below.
     */
    const unsettledPolicy =
      caPolicy !== null &&
      !offenseChange &&
      !policySection &&
      (caPolicy.ambiguous !== null ||
        (!describesIncident(notes) &&
          !describesMoreThanTheRequest(notes, {
            ignore: [loaded.instance.employeeName, loaded.instance.locationName ?? ""],
          })));
    const offenseSettled =
      unsettledPolicy && (offenseChosen.checked.offense_type ?? []).length > 0
        ? {
            ...offenseChosen,
            checked: { ...offenseChosen.checked, offense_type: [] },
            values: Object.fromEntries(Object.entries(offenseChosen.values).filter(([key]) => key !== "other_offense")),
          }
        : offenseChosen;
    const offenseStated = offenseSettled;
    /*
     * THE MODEL'S GUESS IS NOT KEPT where the account described more than one
     * policy: a catch-all box it ticked (Standards of Conduct, Violation of
     * Company Policies, Other) and its write-in go, so no policy is cited from
     * a guess. A box with its own specific section stays.
     */
    const guessed = describedChoices
      ? (offenseStated.checked.offense_type ?? []).filter((key) => !SPECIFIC_SECTION_BOXES.has(key))
      : [];
    const offenseApplied =
      describedChoices && !(offenseStated.checked.offense_type ?? []).some((key) => SPECIFIC_SECTION_BOXES.has(key))
        ? {
            ...offenseStated,
            values: Object.fromEntries(Object.entries(offenseStated.values).filter(([key]) => key !== "other_offense")),
            checked: {
              ...offenseStated.checked,
              offense_type: (offenseStated.checked.offense_type ?? []).filter((key) => !guessed.includes(key)),
            },
          }
        : offenseStated;
    /*
     * CA_SALES_POLICY_ENABLED (Pau, 4 Nov 2026): a Standards of Conduct tick
     * with no reason in the manager's words (a cleaning CA) moves to Other,
     * with their words beside it. Off, null. See `ca-conduct-reason.ts`.
     */
    const conductReasoned =
      withoutUnreasonedConduct({
        draft: offenseApplied,
        reading: caPolicy,
        stated: statedKeys !== null,
        offered: offenseOffered,
        notes,
        basis: offenseBasis,
        // QA's ruling (a): under a store-procedure basis, a bare "customer complaint" topic is the app's reading, not a reason.
        specific: specificTopic(notes) !== null && !(procedureBasis && onlyBareComplaint(specificTopic(notes))),
        writeInOffered: fields.some((field) => field.key === "other_offense"),
      }) ?? offenseApplied;
    const policyLeftForManager =
      describedChoices !== null && !(offenseApplied.checked.offense_type ?? []).some((key) => SPECIFIC_SECTION_BOXES.has(key));

    /*
     * THE WARNING LEVEL THE MANAGER STATED is already on the form — written
     * above as their statement, read turn by turn from this form's turns —
     * and the model's own level was discarded. Nothing is ticked here: an AI
     * write of the level would overwrite a box the manager set.
     */
    /*
     * A REDRAFT KEEPS WHAT THE MANAGER TYPED. Their lines and ticks are left
     * exactly as they are, and a Type of Offense they ticked is the one the
     * manual's section is looked up for — the citation follows their
     * classification, not the model's.
     */
    const managerRows = body.keepManagerValues
      ? loaded.values.filter(
          (row) => row.filledBy === "manager" && ((row.value ?? "").trim() !== "" || row.checked.length > 0),
        )
      : [];
    const managerKeys = new Set(managerRows.map((row) => row.fieldKey));
    const managerOffense = managerRows.find((row) => row.fieldKey === "offense_type" && row.checked.length > 0);
    const validated = managerOffense
      ? { ...conductReasoned, checked: { ...conductReasoned.checked, offense_type: [...managerOffense.checked] } }
      : conductReasoned;

    /*
     * ========================================================================
     * A CATEGORY IS NOT A POLICY
     * ========================================================================
     *
     * Ticking "Dress Code Violation" under Type of Offense is a
     * classification. Writing those same three words into Policy Violated
     * invents a policy out of a category name, and QA caught the model doing
     * exactly that. It only happens when retrieval SUCCEEDED — with nothing
     * retrieved the field is withheld below and there is nothing to echo — so
     * it needs its own check, against the text that was actually retrieved
     * rather than against a list of forbidden words. A real policy title that
     * resembles an option label survives, because the passage that named it
     * contains it.
     */
    const echoes = refuseOffenseLabelEchoes(
      fields,
      validated.values,
      groups.flatMap((group) => group.options.map((option) => option.label)),
      grounding,
    );

    /*
     * ========================================================================
     * THE TWO POLICY FIELDS ARE DERIVED, NOT TAKEN FROM THE MODEL
     * ========================================================================
     *
     * The business settled what these mean on their form: Policy Violated is
     * the offense CATEGORY ticked above it, and Direct policy names the
     * approved manual the category was checked against, with its section and
     * page.
     *
     * Both are facts the server already holds — a ticked option key and a
     * retrieved document's title — and asking a model to restate a fact it was
     * handed is how the fact acquires variations. So they are computed here and
     * OVERRIDE whatever came back, which is precisely the case this exists for:
     * a plausible policy title that matched no manual, and a placeholder where
     * the reference belonged.
     *
     * RUNS AFTER `enforceResponsibilities`, so a field this version does not
     * have cannot be conjured onto it, and BEFORE `provenanceFor`, so the
     * derived reference carries the same verified provenance as anything else
     * sourced from retrieval. See `policy-fields.ts`.
     */
    /*
     * ========================================================================
     * THE MANUAL IS NAMED BY IDENTITY, NOT FOUND BY SIMILARITY
     * ========================================================================
     *
     * "For corrective action please refer always to this" — so the official
     * policy manual is pinned the way the Performance Management Framework is,
     * and the ticked offense box says which of its sections to cite. Both the
     * section heading and the page come from the sheet's own opening lines.
     *
     * THIS IS WHAT FILLED A FIELD THAT HAD BEEN BLANK. The reference used to be
     * built from a general semantic search over every approved category, gated
     * at the similarity floor the OPEN-ENDED CHAT path uses. A manager writing
     * "she was wearing slippers today" does not write in the manual's
     * vocabulary, so the one document the form needs did not clear a bar tuned
     * for a different job — and the form correctly, uselessly, reported that no
     * approved policy had matched.
     *
     * IT STILL FAILS CLOSED, per offense. Only the offense boxes whose section
     * this manual prints as a page heading resolve; everything else yields
     * nothing, the field stays empty, and the manager completes it. See
     * `official-policy-manual.ts`, which holds the whole decision and is pure.
     *
     * THE OBSERVATION IS NOT AFFECTED. What licenses a statement that a rule
     * was BROKEN is still `grounding` — retrieved passages the model may quote
     * — and that guard is untouched here. Naming the manual a category was
     * checked against is a different claim from asserting a breach of it.
     */
    /*
     * ONLY FOR A VERSION THAT HAS THE FIELD. The twelve templates that cite no
     * manual never reach the knowledge base for one.
     */
    /* The section the manager named, first, while the box it is cited under is still ticked. */
    const namedManual =
      policySection &&
      (validated.checked.offense_type ?? []).includes(offeredOffenseKey(policySection.offenseKey, offenseOffered) ?? policySection.offenseKey)
        ? policySection.section
        : null;
    const tickedSections = manual.ok
      ? manualSectionsFor({
          chunks: manual.chunks,
          offenseKeys: validated.checked.offense_type ?? [],
          /*
           * THE ROLE RECORDED ON THE INSTANCE, which is the only place it can
           * come from: Job Title is a SYSTEM field, so the model cannot write
           * it and `enforceResponsibilities` would drop it if it tried. Unknown
           * reads as front-line — see `isManagementTitle`.
           */
          jobTitle: loaded.instance.employeeRole,
          /*
           * THE MANAGER'S OWN WORDS, never the model's: a late opening under
           * the Tardiness box also cites the manual's Late Opening section.
           * See `DESCRIBED_SECTIONS`.
           */
          notes: `${body.topic ?? ""} ${notes}`,
        })
      : [];
    /*
     * A SECTION FILED UNDER THE BOX THAT REPLACED ITS OWN (revision 7): the
     * Cell Phone or Visitors section, once cited under Violation of Company
     * Policies (a box with no section of its own), is now ticked under the
     * Standards of Conduct — and is still cited ALONE, never with the
     * Standards of Conduct's own section beside it (District Manager feedback,
     * 21 Oct 2026). A form whose version offers the old box is untouched.
     */
    // Only a section moved under the catch-all Standards of Conduct; Late Opening under Attendance Policy keeps its box's section (QA, 4 Nov 2026).
    const namedUnderReplacement =
      namedManual !== null &&
      policySection !== null &&
      offeredOffenseKey(policySection.offenseKey, offenseOffered) === STANDARDS_OF_CONDUCT &&
      policySection.offenseKey !== STANDARDS_OF_CONDUCT;
    const replacedBoxSections = namedUnderReplacement
      ? sectionHeadingsFor({ offenseKeys: [offeredOffenseKey(policySection!.offenseKey, offenseOffered)!] }).flat()
      : [];
    const tickedSectionsShown = tickedSections.filter(
      (section) => !replacedBoxSections.some((heading) => manualHeadingKey(heading) === manualHeadingKey(section.heading)),
    );
    /* POLICY_SPECIFIC_TOPICS_ENABLED: the further sections the same incident is cited under (Animals, then Visitors). */
    const alsoManual: readonly ManualSection[] =
      namedManual && policySection && "also" in policySection ? (policySection.also ?? []) : [];
    const manualSections = withConductLinePage(
      namedManual
        ? [
            namedManual,
            ...alsoManual.filter((section) => section.heading !== namedManual.heading),
            ...tickedSectionsShown.filter(
              (section) => section.heading !== namedManual.heading && !alsoManual.some((also) => also.heading === section.heading),
            ),
          ]
        : tickedSections,
      `${body.topic ?? ""} ${notes}`,
      manual.ok ? manual.chunks : [],
    );

    /*
     * POLICY_SECTION_WHOLE_ENABLED (ported from the sibling app): on a loop card's Create, a plain heading is quoted across its
     * chunks with the list items that fit the card's account (`section-quote.ts`). Off, or another Create, as before.
     */
    const wholeCardAccount = body.cardFromLoop === true ? (/^What happened:\s*(.+)$/im.exec(notes)?.[1]?.trim() ?? "") : "";
    const cardWholeSections = <P extends { sectionTitle: string | null; policyText: string }>(policies: P[]): P[] =>
      wholeCardAccount === "" || !manual.ok || !policySectionWholeEnabled()
        ? policies
        : policies.map((policy) => {
            const section = manualSections.find((entry) => entry.heading === policy.sectionTitle);
            const quote = section ? cardSectionQuote(manual.chunks, section, wholeCardAccount, loaded.instance.employeeName) : null;
            return quote ? { ...policy, policyText: quote } : policy;
          });
    const derivedPolicy = applyDerivedPolicyFields({
      document,
      variantKey,
      values: echoes.values,
      checked: validated.checked,
      grounding,
      fieldKeys: new Set(fields.map((field) => field.key)),
      /*
       * "Violation of Company Policies — Visitors in the Workplace",
       * "Tardiness/Leaving Early — Late Opening": the section Direct policy
       * cites under a box, where it is not the box's own.
       */
      sectionNames: boxSectionNames(
        manualSections.map((section) => section.heading),
        offenseOffered.includes(ATTENDANCE_POLICY) ? offenseOffered : undefined,
      ),
      /*
       * THE MANUAL'S OWN WORDING FOR EACH TICKED SECTION, THEN ITS SOURCE —
       * "Source: JBA Policy Manual — Dress Code for The Company, p. 15" — every
       * part copied from the pinned manual's rows. See `policy-citation.ts`.
       * The wording is saved in this company's words (`MANUAL_DISPLAY_WORDS`, "salon" → "store"; QA's live re-test,
       * 21 Nov 2026, item 7); the Source line stays as printed.
       */
      manualReference:
        manual.ok && manualSections.length > 0
          ? policyValueForDisplay(
              policyFieldValue(
                withConductLineWording(cardWholeSections(manualGroundedPolicies(manual, manualSections)), `${body.topic ?? ""} ${notes}`, manual.chunks),
              ),
              manual.documentTitle,
            )
          : null,
      manualAmbiguous: !manual.ok && manual.problem === "ambiguous",
      /*
       * Only for a version whose policy follows a Type of Offense box (the
       * Corrective Action). The Policy Review has no offense to match a section
       * to, and keeps its retrieval-built reference.
       */
      manualPinned: manual.ok && groups.some((group) => group.key === "offense_type"),
      /*
       * NARROWS THE RETRIEVAL FALLBACK to the manual itself. Without it, a form
       * ticked for an offense the manual states no section for could fall
       * through to a retrieval hit in another approved category — the live
       * corpus files twenty equipment troubleshooting guides under `safety` —
       * and name one of them as the policy violated.
       */
      officialManualDocumentId: manual.ok ? manual.documentId : null,
      /*
       * THE EPP APPENDIX LINE. Null when no topic resolved to a section this
       * manual states, which removes the field and reports it — a blank
       * "Relevant JBA Policy" is a manager's to fill, and a named policy
       * nobody checked is not.
       */
      wantsEppPolicyReference: wantsEppPolicy,
      eppPolicyReference: manual.ok
        ? eppPolicyReference(manual.documentTitle, eppPassages)
        : null,
    });

    /*
     * ========================================================================
     * THE RETRIEVAL GATE DOES NOT RUN OVER A VALUE TAKEN OFF THE FORM
     * ========================================================================
     *
     * `policy_violated` is the offense box the manager ticked. Both guards
     * below exist to stop an UNSOURCED CLAIM ABOUT A MANUAL reaching the
     * record, and a restatement of a tick box is not one — so it is held out of
     * the gate and carries its own provenance instead.
     *
     * THIS IS WHAT MADE THE FIELD COME BACK BLANK. An instance is pinned to the
     * published version it was created under, and on the version published
     * before the field was redefined `policy_violated` is still
     * `policyGrounded`. The gate therefore ran over it, found no verified
     * retrieval behind a value that never needed one, and withheld it — on
     * forms whose offense box was ticked in plain sight above the empty line.
     * Re-publishing cannot reach those instances, and should not: a pinned
     * version is immutable. So the exemption is keyed on the FIELD'S MEANING,
     * which does not change with the version. See `FORM_DERIVED_POLICY_KEYS`,
     * which is what `formDerivedProvenance` below is keyed on.
     *
     * `policy_language` is not exempt and must never be: it names an approved
     * manual, so it still fails closed, is still reported as withheld, and
     * still holds up finalization without an acknowledgement.
     */
    /*
     * The provenance a value carries because of WHERE IT CAME FROM rather than
     * because a retrieval scored well: the ticked box, and the pinned manual.
     * Both are evidence; neither is a similarity score.
     */
    const pinnedProvenance: Record<string, Record<string, unknown>> = {
      ...formDerivedProvenance(derivedPolicy.derived),
      ...(manual.ok &&
      manualSections.length > 0 &&
      derivedPolicy.derived.includes("policy_language")
        ? {
            policy_language: {
              ...officialManualProvenance({
                documentId: manual.documentId,
                documentTitle: manual.documentTitle,
                matchedBy: manual.matchedBy,
                ownerConfirmed: approvedManualConfirmed(manual),
                sections: manualSections,
              }),
              /* The structured citation the value was rendered from. */
              citation: manualGroundedPolicies(manual, manualSections),
            },
          }
        : {}),
      /*
       * THE SAME PROVENANCE SHAPE FOR THE EPP'S REFERENCE, because it rests on
       * the same evidence: a manual settled by identity, and sections found by
       * the headings that manual prints. `verified: true` is what the
       * write-time guard reads, and it is earned — the value exists only
       * because `eppPolicyPassages` resolved real sections in real rows.
       */
      ...(manual.ok &&
      eppPassages.length > 0 &&
      derivedPolicy.derived.includes(EPP_POLICY_REFERENCE_KEY)
        ? {
            [EPP_POLICY_REFERENCE_KEY]: officialManualProvenance({
              documentId: manual.documentId,
              documentTitle: manual.documentTitle,
              matchedBy: manual.matchedBy,
              ownerConfirmed: approvedManualConfirmed(manual),
              sections: eppPassages.map((passage) => passage.section),
            }),
          }
        : {}),
    };

    const gatedFields = fields.filter((field) => !(field.key in pinnedProvenance));

    const provenance = {
      ...provenanceFor(gatedFields, derivedPolicy.values, grounding),
      /*
       * MERGED RATHER THAN SUBSTITUTED, and it goes second so a pinned key
       * cannot be left with a retrieval's provenance. `applyAssistantDraft`
       * re-runs the write-time guard against the INSTANCE'S OWN fields, where
       * the key may still be grounded on an older pinned version, and absent
       * provenance is refusal there.
       */
      ...pinnedProvenance,
    };

    // The policy rule, on validated values, BEFORE anything is stored.
    const policyChecked = dropUngroundedPolicy(gatedFields, derivedPolicy.values, grounding);

    /*
     * ========================================================================
     * LAST: THE EMPLOYEE BY FIRST NAME, NOT BY PRONOUN
     * ========================================================================
     *
     * The prompt asks for the name; this replaces a pronoun that came back
     * anyway, where it can only mean the employee. Never in a policy field or
     * a value the server derived — those are the manual's words or the form's
     * own facts — never inside quotation marks, and never on a team-wide form.
     * Runs last so no guard after it can reintroduce one. See
     * `employee-reference.ts`.
     */
    const named = teamSubject
      ? { values: policyChecked.values, adjusted: [] as string[] }
      : applyEmployeeName({
          values: policyChecked.values,
          fields,
          employeeName: loaded.instance.employeeName,
          skipKeys: new Set<string>([
            ...DERIVED_POLICY_FIELD_KEYS,
            EPP_POLICY_REFERENCE_KEY,
            ...EXIT_DERIVED_KEYS,
            ...Object.keys(pinnedProvenance),
          ]),
          knownWords: [
            ACTIVE_BRAND.brandName,
            ...(loaded.instance.locationName ? [loaded.instance.locationName] : []),
          ],
        });

    /*
     * The manager's own lines are not overwritten — except a policy line this
     * draft could CITE from the manual, which replaces wording typed without a
     * section or page.
     */
    const keeps = (key: string) =>
      managerKeys.has(key) && !(DERIVED_POLICY_FIELD_KEYS.has(key) && derivedPolicy.derived.includes(key));

    const amountNotes = fieldAccuracyEnabled()
      ? [notes, ...fieldLines(notes, businessToday())].filter((line) => line.trim() !== "").join("\n")
      : notes;
    let draftValues = named.values;
    let draftProvenance = provenance;
    if (policyCitationEnabled() && manual.ok) {
      const cited = flaggedCitationWrite({
        enabled: true,
        templateKey: loaded.instance.templateKey,
        values: draftValues,
        notes,
        // CA_SALES_POLICY_ENABLED: the Direct policy fill follows the ticked Type of Offense.
        ticked: validated.checked.offense_type ?? [],
        chunks: manual.chunks,
        manual: {
          documentId: manual.documentId,
          documentTitle: manual.documentTitle,
          matchedBy: manual.matchedBy,
          ownerConfirmed: manual.ownerConfirmed,
        },
      });
      draftValues = cited.values;
      draftProvenance = { ...draftProvenance, ...cited.provenance };
    }

    /*
     * ========================================================================
     * THE ACTION PLAN, BUILT FROM WHAT THE FORM NOW SAYS
     * ========================================================================
     *
     * Last, once Direct policy is settled: the plan names the sections that
     * line cites (`manualSections`, only where they are what is being written
     * with the manual's provenance), else what Policy Violated names, else
     * "the applicable company policy". A plan the manager typed is kept on a
     * redraft, like every line of theirs. See `ca-action-plan.ts`.
     */
    const planInput: ActionPlanInput | null = fixedPlan
      ? {
          citedPolicies: "policy_language" in pinnedProvenance ? manualSections.map((section) => section.heading) : [],
          policyViolated: keeps("policy_violated")
            ? (managerRows.find((row) => row.fieldKey === "policy_violated")?.value ?? null)
            : (draftValues.policy_violated ?? null),
          employeeName: loaded.instance.employeeName,
          /*
           * The manager's amount; with none stated, the one the section
           * Direct policy quotes states for a payroll deduction ("$25.00"
           * under Late Opening) — only where that line is the manual's.
           */
          payroll: {
            answer: payrollAnswer,
            ...planPayrollAmount({
              answer: payrollAnswer,
              stated: managerPayrollAmount(amountNotes),
              quotedPolicy: "policy_language" in pinnedProvenance ? (draftValues.policy_language ?? null) : null,
            }),
          },
          closing: fixedPlan.closing,
          termination: terminationPlan,
        }
      : null;
    /*
     * A BLANK FORM STAYS BLANK. One created from a name alone, before the
     * manager has said what happened, is what the chat redraft looks for
     * (`chat-redraft.ts`), and a plan naming "the applicable company policy"
     * on it would say nothing anyone decided. So the plan is built when this
     * draft wrote something, or the form already holds a draft.
     */
    /*
     * The "N/A" written to an empty history box (ALL_FIELDS_REQUIRED_ENABLED; Pau, 26 Nov 2026: "yes i want it before") is
     * not something drafted: a form holding only that is still blank here.
     */
    const autoNoHistory = (key: string, value: string | null | undefined) => key === PRIOR_ACTIONS_KEY && isNoHistoryLine(value ?? "");
    const holdsDraft = (values: Record<string, string>, checked: Record<string, string[]>) =>
      Object.entries(values).some(([key, value]) => typeof value === "string" && value.trim() !== "" && !autoNoHistory(key, value)) ||
      Object.values(checked).some((options) => options.length > 0);
    const draftedAnything =
      holdsDraft(named.values, validated.checked) ||
      (loaded.values ?? []).some(
        (row) => row.filledBy === "ai" && !autoNoHistory(row.fieldKey, row.value) && ((row.value ?? "").trim() !== "" || row.checked.length > 0),
      );
    /*
     * THE MANAGER'S ACTION PLAN, OR NONE (ACTION_PLAN_MANAGER_ONLY_ENABLED; Pau,
     * 25 Oct 2026). No plan is built. A plan the manager typed in chat ("action
     * plan: …") goes on the blank line word for word, as their statement —
     * written like the other stated facts, so no sentence is added to it. With
     * none typed the line stays blank.
     */
    const managerOnlyPlan = fixedPlan !== null && actionPlanManagerOnlyEnabled();
    if (managerOnlyPlan && !keeps(fixedPlan.key)) {
      const typed = managerTypedActionPlan(notes);
      if (typed && formEditSingleWriterEnabled()) {
        await (await import("@/lib/forms/form-write")).statedWrite(id, { values: { [fixedPlan.key]: typed }, checked: {} }, actor.id, new Set([fixedPlan.key]), { notes });
      } else if (typed) {
        await applyStatedFacts(id, { values: { [fixedPlan.key]: typed }, checked: {} }, actor.id, new Set([fixedPlan.key]));
      }
    }
    /* f082 (ported from the sibling app): leaving early is not lateness either; it keeps the general plan as an absence does. */
    const loopCardNotLateness = body.cardFromLoop === true && (body.cardAttendance === "absence" || body.cardAttendance === "left_early") ? body.cardAttendance : null;
    const loopCardAbsence = loopCardNotLateness !== null;
    // MEETING_NOT_LATENESS_PLAN_ENABLED: a missed meeting keeps the general plan.
    // A loop card recording an absence keeps the general plan, as a missed shift does (ported from the sibling app; QA's
    // production audit, 20 Nov 2026, item 21).
    const builtPlan = planInput && !managerOnlyPlan
      ? attendanceActionPlanEnabled() && isAttendancePlan(planInput) && !missedMeetingNotLateness(notes) && !loopCardAbsence
        ? attendanceActionPlan(planInput)
        : actionPlanSentencesEnabled()
          ? twoSentenceActionPlan(planInput)
          : correctiveActionPlan(planInput)
      : null;
    // PLAN_PAYROLL_SENTENCE_ENABLED: the deduction the manager stated is said in the plan.
    // TERMINATION_STATED_TICKS_ENABLED: on a termination, the plan ends with the termination sentence.
    /*
     * STATED_PLAN_STEPS_ENABLED (ported from the sibling app's f062, Pau via QA, 20 Nov 2026): the steps the manager stated
     * are added before the plan's closing; the plan itself is unchanged. A loop card's steps were checked against the
     * manager's quoted words when the card was made (its notes hold only the card's lines), so here they are only tidied and
     * capped; the regular chat's are checked again against the notes, which are the manager's own turns (`keptPlanSteps`).
     */
    const cardSteps = Array.isArray(body.cardPlanSteps) ? body.cardPlanSteps.filter((step): step is string => typeof step === "string") : [];
    const statedSteps = statedPlanStepsEnabled() ? keptPlanSteps(cardSteps, body.cardFromLoop === true ? cardSteps.join(" ") : notes) : [];
    const standardPlanValue = builtPlan && planInput
      ? withTerminationPlan(withPayrollSentence(builtPlan, {
          answer: planInput.payroll.answer,
          amount: managerPayrollAmount(amountNotes),
          employeeName: loaded.instance.employeeName,
        }), terminationPlan)
      : builtPlan;
    const planValue = standardPlanValue ? withPlanSteps(standardPlanValue, statedSteps, loaded.instance.employeeName) : standardPlanValue;
    const planned =
      fixedPlan && planInput && planValue && draftedAnything && !keeps(fixedPlan.key)
        ? {
            values: { ...draftValues, [fixedPlan.key]: planValue },
            provenance: { ...draftProvenance, [fixedPlan.key]: actionPlanProvenance(planInput) },
          }
        : { values: draftValues, provenance: draftProvenance };

    // PROPOSAL_POLICY_SET_ASIDE_ENABLED: the policy fields and "Policy reference" lines leave a policy taken off out.
    const setAsideValues = setAsideAnything(setAside) ? valuesWithPolicySetAside(planned.values, setAside) : planned.values;
    // DATE_ONCE_ENABLED: the incident date is the Date field's; an account field does not say it again. See `lib/forms/date-once.ts`.
    const datedOnce = dateOnceEnabled()
      ? (await import("@/lib/forms/date-once")).withFormDateOnce(setAsideValues, loaded.instance.formDate, narrativeKeys)
      : setAsideValues;
    // COACHING_OBSERVED_SAVED_ENABLED (port from the sibling app): the saved coaching Details always have an "Observed:" with the account.
    const plannedValues = coachingObservedSavedEnabled()
      ? ((await import("@/lib/forms/coaching-observed-saved")).withCoachingObservedSaved({
          values: datedOnce,
          narrativeKeys: narrativeTargets,
          coaching: isCoachingFamily,
          notes,
          employeeName: loaded.instance.employeeName,
          // R678: only Details drafted this turn get the heading, never the form's saved (carried or kept) text.
          saved: Object.fromEntries((loaded.values ?? []).map((row) => [row.fieldKey, row.value ?? ""])),
        }) as typeof setAsideValues)
      : datedOnce;
    /*
     * ========================================================================
     * AN AGENT-LOOP CARD'S OWN RECORD, ON THE DRAFT (ported from the sibling app, 17–20 Nov 2026)
     * ========================================================================
     *
     * Only with `cardFromLoop`: any other draft goes to the merge below exactly as built above. A line the manager typed
     * (`keeps`) is never touched.
     */
    const loopCardDraft = body.cardFromLoop === true ? { values: { ...plannedValues }, checked: { ...validated.checked } } : null;
    if (loopCardDraft) {
      /*
       * LIVE FIX (QA, 18 Nov 2026): a loop card citing a dress code heading saved Type of Offense "Standards of Conduct"
       * and Policy Violated "Standards of Conduct — <dress code heading>": the box came from the manual section's place,
       * not the card. The box follows the card's heading, read against this form's own Type of Offense labels, and Policy
       * Violated is the card's own heading line with its page. A heading no label names keeps the box the readers set.
       */
      if (loopCardHeading && !keeps("policy_violated")) {
        const generic = new Set(["policy", "policies", "violation", "violations", "of", "the", "for", "and"]);
        const options = groups.find((group) => group.key === "offense_type")?.options ?? [];
        const boxFor = (heading: string) => {
          const headingWords = new Set(heading.toLowerCase().match(/[a-z0-9]+/g) ?? []);
          return options
            .filter((option) => option.key !== "other")
            .map((option) => ({ key: option.key, core: (option.label.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !generic.has(word)) }))
            .filter((option) => option.core.length > 0 && option.core.every((word) => headingWords.has(word)))
            .sort((a, b) => b.core.length - a.core.length)[0];
        };
        /*
         * QA's live re-test (21 Nov 2026, item 18): a heading no label names that the form records under another box
         * (`readersLineBox`: Standards of Conduct for a company policy, as revision 7 replaced Violation of Company Policies)
         * ticks that box, the box its saved line names, whatever the drafting model ticked.
         */
        const filedUnder = readersLineBox(loopCardHeading);
        const box = boxFor(loopCardHeading) ?? (filedUnder ? options.filter((option) => option.label.toLowerCase() === filedUnder.toLowerCase()).map((option) => ({ key: option.key, core: [] as string[] }))[0] : undefined);
        /* Pau's ruling (20 Nov 2026; c091): the card's second heading ticks its own box, and Policy Violated names both. */
        const secondBox = loopCardSecondHeading ? boxFor(loopCardSecondHeading) : undefined;
        const headingLines = typeof body.cardPolicyLine === "string" ? body.cardPolicyLine.split(";").map((part) => part.trim()).filter((part) => part && !/^other\b/i.test(part)) : [];
        /*
         * Port from the sibling app (its QA's f094, 21 Nov 2026 live retest): a second heading with no box of its own (Time
         * Records, filed under Standards of Conduct) was dropped from Policy Violated. The saved line names both whenever the
         * card has a second heading, joined as the card joins them.
         */
        const cardLine = (loopCardSecondHeading ? headingLines.slice(0, 2).join("; ") : (headingLines[0] ?? "")).slice(0, 400);
        if (box) {
          const boxes = [box.key, ...(secondBox && secondBox.key !== box.key ? [secondBox.key] : [])];
          loopCardDraft.checked = { ...loopCardDraft.checked, offense_type: boxes };
        }
        /*
         * QA f071 (20 Nov 2026, live item 15): the card's line is the saved Policy Violated whether or not a Type of Offense
         * label names its heading, so the card and the form show one label. QA's live re-run (23 Nov 2026, A7 / U09): the
         * headings filed under another box (`readers-line-headings.ts`) kept the readers' "<box> — <section>" and dropped the
         * card's ", JBA Policy Manual p.<n>"; since c259 the card's line names the box itself, so it is saved for them too.
         */
        if (cardLine && fields.some((field) => field.key === "policy_violated")) {
          loopCardDraft.values = { ...loopCardDraft.values, policy_violated: cardLine };
        }
      }
      /*
       * Pau via QA (20 Nov 2026, items 13 and f061): a loop card's Create saves the card's own prior actions, count and
       * all; with none recorded the line stays blank (never "None — first occurrence" the manager did not say).
       */
      if (typeof body.cardPriorActions === "string" && !keeps("prior_actions")) {
        const prior = body.cardPriorActions.trim();
        /*
         * ALL_FIELDS_REQUIRED_ENABLED (Pau, 26 Nov 2026, port from the sibling app: "still not say N/A here"): a card with no
         * step and no form on file saves "N/A" rather than a blank line. Off, blank as before.
         */
        /*
         * Never "N/A" when the forms on file could not be read (audit, 29 Nov 2026): not by the chat for its card
         * (`cardPriorFormsUnread`), not by this route just now. The line stays blank and Finalize looks again.
         */
        const none = allFieldsRequiredEnabled() && body.cardPriorFormsUnread !== true && !priorFormsUnread ? NO_PRIOR_ACTIONS_FOUND : "";
        if (prior === "" && fields.some((field) => field.key === "prior_actions") && (loopCardDraft.values.prior_actions ?? "").trim() !== none) {
          loopCardDraft.values = { ...loopCardDraft.values, prior_actions: none };
        } else if (prior !== "" && fields.some((field) => field.key === "prior_actions")) {
          loopCardDraft.values = { ...loopCardDraft.values, prior_actions: prior.slice(0, 600) };
        }
      }
      /*
       * COACHING FORMS ALWAYS HAVE THE POLICY AND PAGE (Pau's ruling, 17 Nov 2026). The Coaching Form has no policy field;
       * the card's own policy line is the Details' last line ("Policy reference: …", the app's citation-line format), in
       * place of one read otherwise. A card with no policy changes nothing.
       */
      const coachingPolicyLine =
        isCoachingFamily && cardPolicyToDraftEnabled() && typeof body.cardPolicyLine === "string" && body.cardPolicyLine.trim()
          ? body.cardPolicyLine.trim().slice(0, 200)
          : null;
      const accountKey = narrativeTargets[0];
      if (coachingPolicyLine && accountKey && !keeps(accountKey)) {
        const details = loopCardDraft.values[accountKey] ?? "";
        if (details.trim() !== "") {
          const { body: account } = splitAppCitationLine(details);
          loopCardDraft.values = { ...loopCardDraft.values, [accountKey]: `${account}\n\nPolicy reference: ${coachingPolicyLine}` };
        }
      }
      /*
       * QA (20 Nov 2026; c198, and the live test of #1121, f061): a clock time of the card's account that the drafted
       * account lost brings back the card's sentence that holds it (`withCardTimes`), and every other fact on the card's
       * account stays (`account-facts-kept.ts`), both before the app's citation line.
       */
      if (typeof body.cardAccount === "string" && accountKey && !keeps(accountKey)) {
        const drafted = loopCardDraft.values[accountKey] ?? "";
        if (drafted.trim() !== "") {
          const { body: account, line: citation } = splitAppCitationLine(drafted);
          const timed = withCardTimes(account, body.cardAccount.slice(0, 2_000));
          const facts = withAccountFactsKept(timed, body.cardAccount.trim().slice(0, 6_000), loaded.instance.employeeName);
          if (facts.text !== account) loopCardDraft.values = { ...loopCardDraft.values, [accountKey]: citation ? `${facts.text}\n\n${citation}` : facts.text };
        }
      }
      /*
       * The sibling app's QA (20 Nov 2026, live): a loop card's Create saved "<full name> was late to work on November 18,
       * 2026." in Observed, then the first name in Expectation and Going Forward. Pau's rule is the first name: in the
       * drafted prose fields (never the manual's quoted policy fields, never one the manager typed), the employee's full
       * name becomes the first name (`short-name.ts`).
       */
      /*
       * QA's Bubbles round 2 (22 Nov 2026, near-miss names; Pau's rule: the staff spelling once the person is confirmed): a
       * request that named the person by a close misspelling ("My employee <First> <Lastx> …") and then by the staff
       * list's name has its drafted prose copy the misspelling. A two-word name in the drafted prose fields that the
       * staff list reads as this form's person alone (`rosterSpellingOf`) becomes the staff spelling (`withCorrectedSpelling`).
       */
      if (loaded.instance.employeeName) {
        const [{ loadScopedRoster }, { rosterSpellingOf, displayName }, { withCorrectedSpelling }] = await Promise.all([
          import("@/lib/forms/employee-roster"),
          import("@/lib/forms/employee-match"),
          import("@/lib/forms/short-name"),
        ]);
        const roster = await loadScopedRoster(actor.scope).catch(() => []);
        const formName = loaded.instance.employeeName.trim().replace(/\s+/g, " ").toLowerCase();
        /*
         * QA's Bubbles live round 3 (22 Nov 2026, A1(b)): "della varnick" corrected to "della varnich", neither on the staff
         * list, so the staff-list pass below never runs, and the drafted write-up copied the first message's spelling. The
         * loop card's earlier spellings of its person (its record of the correction) become the form's name in the drafted
         * prose; each is re-checked here as a close spelling of the form's name.
         */
        if (body.cardFromLoop === true && Array.isArray(body.cardEarlierNames)) {
          const { closeSpellingOfFullName } = await import("@/lib/forms/short-name");
          const earlier = body.cardEarlierNames.filter((name): name is string => typeof name === "string" && name.trim() !== "" && closeSpellingOfFullName(name, loaded.instance.employeeName)).slice(0, 5);
          if (earlier.length > 0) {
            const prose = fields.filter((field) => !field.policyGrounded && !DERIVED_POLICY_FIELD_KEYS.has(field.key) && !keeps(field.key)).map((field) => field.key);
            for (const key of prose) {
              const value = loopCardDraft.values[key];
              if (typeof value !== "string" || value === "") continue;
              const fixed = withCorrectedSpelling(value, loaded.instance.employeeName, earlier);
              if (fixed.replaced > 0) loopCardDraft.values = { ...loopCardDraft.values, [key]: fixed.text };
            }
          }
        }
        /*
         * QA's live round-2 re-run (22 Nov 2026, U23): the card was "<preferred> <last>" (the manager typed the preferred
         * name), but the saved Observation used the Woven legal first name. The form's person is found by the preferred
         * name too, and the directory's other name for them (the legal one) is a spelling to replace with the card's name;
         * alone, the legal first name becomes the card's first name when no other staff member has it. The directory's
         * own names only.
         */
        const preferredName = (row: (typeof roster)[number]) => (row.preferredFirstName?.trim() ? `${row.preferredFirstName.trim()} ${row.lastName.trim()}`.toLowerCase() : null);
        const own = roster.filter((row) => displayName(row).toLowerCase() === formName || preferredName(row) === formName);
        const sameByRoster = own.length === 1 ? rosterSpellingOf(own[0]!.id, roster) : undefined;
        const byPreferred = own.length === 1 && preferredName(own[0]!) === formName && displayName(own[0]!).toLowerCase() !== formName ? own[0]! : null;
        const legalFirst = byPreferred?.firstName.trim() ?? "";
        const legalFirstOnlyTheirs =
          legalFirst !== "" && !roster.some((row) => row.id !== byPreferred!.id && [row.firstName, row.preferredFirstName ?? ""].some((first) => first.trim().toLowerCase() === legalFirst.toLowerCase()));
        if (sameByRoster) {
          const prose = fields.filter((field) => !field.policyGrounded && !DERIVED_POLICY_FIELD_KEYS.has(field.key) && !keeps(field.key)).map((field) => field.key);
          for (const key of prose) {
            const value = loopCardDraft.values[key];
            if (typeof value !== "string" || value === "") continue;
            const fixed = withCorrectedSpelling(value, loaded.instance.employeeName, byPreferred ? [displayName(byPreferred)] : [], sameByRoster);
            let text = fixed.text;
            let replaced = fixed.replaced;
            if (legalFirstOnlyTheirs) {
              const cardFirst = loaded.instance.employeeName.trim().split(/\s+/)[0]!;
              const bare = new RegExp(`(?<![\\p{L}'-])${legalFirst.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}-])`, "gu");
              text = text.replace(bare, () => {
                replaced += 1;
                return cardFirst;
              });
            }
            if (replaced > 0) loopCardDraft.values = { ...loopCardDraft.values, [key]: text };
          }
        }
      }
      if (loaded.instance.employeeName) {
        const first = employeeFirstName(loaded.instance.employeeName);
        if (first) {
          const { withShortName } = await import("@/lib/forms/short-name");
          const prose = fields.filter((field) => !field.policyGrounded && !DERIVED_POLICY_FIELD_KEYS.has(field.key) && !keeps(field.key)).map((field) => field.key);
          for (const key of prose) {
            const value = loopCardDraft.values[key];
            if (typeof value !== "string" || value.trim() === "") continue;
            const named = withShortName(value, loaded.instance.employeeName, first);
            if (named.replaced > 0) loopCardDraft.values = { ...loopCardDraft.values, [key]: named.text };
          }
        }
      }
      /*
       * QA's production audit (20 Nov 2026, item 21): the loop card recorded an absence, so no sentence of the drafted
       * write-up calls it lateness (`absence-write-up.ts`). Read from the card's record, never the manager's words.
       */
      if (loopCardAbsence) {
        const cardAccount = /^What happened:\s*(.+)$/im.exec(notes)?.[1]?.trim() ?? null;
        const absence = absenceWriteUp(loopCardDraft.values, narrativeTargets.filter((key) => !keeps(key)), { employeeName: loaded.instance.employeeName, cardAccount, kind: loopCardNotLateness ?? "absence" });
        if (absence.changed) loopCardDraft.values = absence.values;
      }
      /*
       * QA's live test of #1154 (20 Nov 2026, f075): the loop card's write-up keeps the first name throughout and a filled
       * Expectation (`loop-write-up-sections.ts`); the app's own drafted text only.
       */
      if (accountKey && !keeps(accountKey) && typeof loopCardDraft.values[accountKey] === "string") {
        const { body: account, line: citation } = splitAppCitationLine(loopCardDraft.values[accountKey]!);
        const laid = loopWriteUpSections(account, loaded.instance.employeeName);
        if (laid.changed) loopCardDraft.values = { ...loopCardDraft.values, [accountKey]: citation ? `${laid.text}\n\n${citation}` : laid.text };
      }
      /*
       * Ported from the sibling app (Pau via its QA, 20 Nov 2026, items 15 and 19; QA2's live re-test here, 21 Nov 2026):
       * a loop card's saved write-up calls the employee by first name, never a pronoun, and the person's second mention in
       * a sentence reads naturally ("was late on the last two shifts", never "on <P>'s last two shifts";
       * `first-name-write-up.ts`). The manual's quoted policy fields, the two the server derives, and a line the manager
       * typed are left as they are.
       */
      const { firstNameNotPronouns, otherRosterPeopleIn } = await import("@/lib/forms/first-name-write-up");
      const namedKeys = new Set(fields.filter((field) => !field.policyGrounded && !DERIVED_POLICY_FIELD_KEYS.has(field.key) && !keeps(field.key)).map((field) => field.key));
      /* QA (22 Nov 2026, production): a coworker the notes name who is "she" too keeps her own "she" (two people of one pronoun kind). */
      const roster = await (await import("@/lib/forms/employee-roster")).loadScopedRoster(actor.scope).catch(() => []);
      const named = firstNameNotPronouns(loopCardDraft.values, loaded.instance.employeeName, namedKeys, { others: otherRosterPeopleIn(notes, roster, loaded.instance.employeeName), managerWords: notes });
      if (named.changed.length > 0) loopCardDraft.values = named.values;
      /*
       * The sibling app's QA, live (20 Nov 2026): a coaching card's Observed opened with its topic ("Greeting guests, she
       * didn't greet 3 guests"). It starts with what was seen: the card's own topic prefix is dropped (`coaching-topic-prefix.ts`).
       */
      const cardTopicWords = typeof body.cardTopic === "string" ? body.cardTopic.trim().slice(0, 120) : "";
      if (isCoachingFamily && cardTopicWords && accountKey && !keeps(accountKey) && typeof loopCardDraft.values[accountKey] === "string") {
        const { withoutTopicPrefix } = await import("@/lib/forms/coaching-topic-prefix");
        const unprefixed = withoutTopicPrefix(loopCardDraft.values[accountKey]!, cardTopicWords);
        if (unprefixed !== loopCardDraft.values[accountKey]) loopCardDraft.values = { ...loopCardDraft.values, [accountKey]: unprefixed };
      }
    }
    const loopDraftValues = loopCardDraft ? loopCardDraft.values : plannedValues;
    const loopDraftChecked = loopCardDraft ? loopCardDraft.checked : validated.checked;
    const merged = draftEditMergeEnabled()
      ? retainFilledFields({
          question: notes,
          existing: loaded.values ?? [],
          values: loopDraftValues,
          checked: loopDraftChecked,
        })
      : { values: loopDraftValues, checked: loopDraftChecked };

    /*
     * FORM_PATCH_REDUCER_ENABLED: the same draft, merged by the reducer — only
     * what changes is written, a typed line is kept, Prior Actions are united.
     * See `lib/forms/form-reducer-draft.ts`.
     */
    // FORM_EDIT_SINGLE_WRITER_ENABLED reduces the same draft (the one writer's redraft preset).
    const reduced = formPatchReducerEnabled() || formEditSingleWriterEnabled()
      ? await (await import("@/lib/forms/form-reducer-draft")).reduceDraftWrite({
          id,
          values: Object.fromEntries(Object.entries(merged.values).filter(([key]) => !keeps(key))),
          checked: Object.fromEntries(Object.entries(merged.checked).filter(([key]) => !keeps(key))),
          typedExempt: new Set(derivedPolicy.derived.filter((key) => DERIVED_POLICY_FIELD_KEYS.has(key))),
          notes,
          actorId: actor.id,
        })
      : null;
    const draftProvenanceWritten = fallback
      ? {
          ...planned.provenance,
          [narrativeTargets[0]!]: { ...(planned.provenance[narrativeTargets[0]!] ?? {}), fallback },
        }
      : planned.provenance;
    /*
     * FORM_EDIT_SINGLE_WRITER_ENABLED: the reduced draft through the one writer
     * (`lib/forms/form-write.ts`, path "redraft") — all or nothing, a whole-text
     * rewrite keeps the form's protected values.
     */
    const redraftContext = {
      path: "redraft" as const,
      notes,
      typedExempt: new Set(derivedPolicy.derived.filter((key) => DERIVED_POLICY_FIELD_KEYS.has(key))),
    };
    const singleWriter = formEditSingleWriterEnabled() && reduced ? await import("@/lib/forms/form-write") : null;
    let written = singleWriter && reduced ? await singleWriter.draftWrite(id, reduced.write, actor.id, draftProvenanceWritten, redraftContext) : null;
    /*
     * DRAFT_WRITE_NEVER_SILENT_ENABLED (QA's live finding on the sibling app, round 17; port): the one writer refuses a
     * write as a whole when one field is refused. Retried once without the refused fields; nothing saved is said, never
     * a silent 200 (`lib/forms/draft-write-never-silent.ts`).
     */
    let draftNothingSaved = false;
    if (draftWriteNeverSilentEnabled() && singleWriter && reduced && written?.result.handoff === "refused") {
      const silent = await import("@/lib/forms/draft-write-never-silent");
      const rest = silent.withoutRefused(reduced.write, written.result.refused.map((refusal) => refusal.key));
      if (silent.fieldCount(rest) > 0) written = await singleWriter.draftWrite(id, rest, actor.id, draftProvenanceWritten, redraftContext);
      // Refused again, or nothing written; a retry that changed nothing (the form already says it) is not "nothing saved".
      draftNothingSaved = written.result.handoff === "refused" || (silent.fieldCount(written.accepted) === 0 && written.result.handoff !== "noop");
    }
    // The old writer only in the single writer's flag-off branch (form-write-one-writer.test.ts reads this shape).
    const guarded =
      formEditSingleWriterEnabled() && written
        ? written
        : await applyAssistantDraft(
            id,
            reduced ? reduced.write : {
              values: Object.fromEntries(Object.entries(merged.values).filter(([key]) => !keeps(key))),
              checked: Object.fromEntries(Object.entries(merged.checked).filter(([key]) => !keeps(key))),
            },
            actor.id,
            draftProvenanceWritten,
          );
    /*
     * NEVER A SILENT BLANK (DRAFT_NEVER_BLANK_ENABLED). Whenever an attempt
     * failed or wrote nothing, or the write itself holds no field, the reason
     * goes on a drafted event of its own (the write's event is
     * `applyAssistantDraft`'s, and stays as it is).
     */
    if (
      neverBlank &&
      (retried || fallback || reasons.length > 0 || Object.keys(guarded.accepted.values).length === 0)
    ) {
      await recordDraftOutcome(id, actor.id, {
        ...(fallback && guarded.accepted.values[narrativeTargets[0]!] ? { fallback, field: narrativeTargets[0]! } : {}),
        attempts,
        reasons: reasons.length > 0 ? reasons : ["nothing_to_write"],
      });
    }

    // FORM_PATCH_REDUCER_ENABLED: the plan's payroll sentence, then what the write really changed.
    const formDiff = reduced ? await reduced.settle() : null;
    /*
     * Ported from the sibling app (Pau, 20 Nov 2026): an agent-loop form whose drafted plan promises a follow-up gets a
     * follow-up date (the one the manager stated, or one week after the form date). A Corrective Action already has one
     * from Create. Only with `cardFromLoop`; a failure here never fails the draft.
     */
    const loopFollowUp = body.cardFromLoop === true
      ? await (async () => {
          const now = await (await import("@/lib/forms/instances")).loadInstance(id);
          const { applyLoopFollowUpDefault, PLAN_FIELD_KEYS } = await import("@/lib/forms/follow-up-default-write");
          if (!now) return null;
          const actionPlan = now.values.filter((row) => PLAN_FIELD_KEYS.has(row.fieldKey)).map((row) => row.value ?? "").join("\n");
          return applyLoopFollowUpDefault({ instance: now.instance, managerWords: sent, actorId: actor.id, actionPlan });
        })().catch(async (error: unknown) => (await import("@/lib/forms/follow-up-default-write")).followUpDefaultFailed("draft", error))
      : null;
    return NextResponse.json({
      ...(reduced ? { formDiff } : {}),
      ...(loopFollowUp ? { followUpNotice: loopFollowUp.notice } : {}),
      values: guarded.accepted.values,
      checked: guarded.accepted.checked,
      /*
       * What the policy rule withheld, plus anything the write itself refused.
       * The second list should always be empty — the filter above already
       * removed them — and it is surfaced rather than dropped so that a
       * disagreement between the two is visible instead of silent.
       */
      /*
       * `derivedPolicy.unresolved` is here because a field that could not be
       * derived is a field the manager now has to fill: no approved policy
       * matched, or no offense box was ticked. Reporting it keeps `withheld`
       * meaning "wanted, and not written" whichever guard made that true.
       */
      withheld: [
        ...new Set([
          ...echoes.withheld,
          ...derivedPolicy.unresolved,
          ...policyChecked.withheld,
          ...guarded.policyRefused,
        ]),
        /*
         * A FIELD THAT WAS FILLED IS NOT A FIELD THAT WAS WITHHELD, whichever
         * earlier guard had an opinion about the model's version of it. On an
         * older pinned version the echo check runs over `policy_violated` and
         * refuses what the model wrote — correctly — and the derived value then
         * replaces it. Reporting both would tell the manager to go and fill in
         * a line that is already filled.
         */
      ].filter((key) => !derivedPolicy.derived.includes(key)),
      rejected: guarded.rejected,
      /** Fields the placeholder guard rewrote, and those it emptied entirely. */
      placeholders: { cleaned: cleaned.cleaned, emptied: cleaned.emptied },
      /** Same, for the ungrounded-narrative guard. */
      narrative: { adjusted: narrated.adjusted, emptied: narrated.emptied },
      /** Fields a sentence naming unmentioned evidence or a confirmation was cut from; whether a relayed report reads as established. */
      evidenceBasis: { adjusted: evidence.adjusted, emptied: evidence.emptied, unattributed: evidence.unattributed },
      /** Fields an unsupported policy finding was cut out of, or emptied by. */
      policyClaims: { adjusted: claims.adjusted, emptied: claims.emptied },
      /** Fields an unsourced policy REQUIREMENT was removed from. */
      policyRequirements: {
        adjusted: requirements.adjusted,
        replaced: requirements.replaced,
      },
      /** Fields a rule attributed to a manual that does not state it was cut from. */
      policyAttributions: {
        adjusted: attributions.adjusted,
        emptied: attributions.emptied,
      },
      /** Narrative fields whose date was corrected to the form's own. */
      datesCorrected: dated.corrected,
      /** Policy fields filled from the form and the retrieval, not the model. */
      policyDerived: derivedPolicy.derived,
      /** Timeframe fields emptied for want of anything to base one on. */
      timeframeEmptied: timeframe.emptied,
      /** Follow-up findings emptied because no follow-up has been described yet. */
      followUpEmptied: followUp.emptied,
      /** Coaching Form fields a concern label was removed from, for notes that described none. */
      framingAdjusted: framing.adjusted,
      /** Fields where a pronoun for the employee was replaced by their first name. */
      employeeNamed: named.adjusted,
      /** The prior-actions list: steps added from the manager's words, lines with an unstated date removed. */
      ...(priorActions
        ? { priorActions: { added: priorActions.added, removed: priorActions.removed } }
        : {}),
      /*
       * All three notices can apply at once — a Corrective Action Form whose
       * policy could not be verified, whose observation lost an unsupported
       * finding, AND whose Termination box was refused — so they are joined
       * rather than one winning. A refused sensitive action must never be
       * silent: an unticked box reads as "Ask Bubbles judged this not to apply",
       * which is the opposite of what happened.
       */
      notice: [
        // HIDE_NO_POLICY_MATCH_NOTICE_ENABLED (Pau, 26 Oct 2026): "Woven does not see a matching policy…" is not shown.
        hideNoPolicyMatchNoticeEnabled() && (grounding.reason === null || /^Woven does not see\b/.test(grounding.reason))
          ? null
          : groundingNotice(grounding),
        /*
         * SAID OUT LOUD. A silently shortened observation is a change to an HR
         * record nobody signed off, and the manager may well be right that a
         * policy was broken — what is missing is the approved source saying so,
         * which is something they can go and check.
         */
        claims.adjusted.length + claims.emptied.length > 0
          ? POLICY_CLAIM_REMOVED_NOTICE
          : null,
        requirements.adjusted.length > 0 ? POLICY_REQUIREMENT_REMOVED_NOTICE : null,
        attributions.adjusted.length + attributions.emptied.length > 0
          ? POLICY_ATTRIBUTION_REMOVED_NOTICE
          : null,
        sensitive.anyRefused ? SENSITIVE_ACTION_NOTICE : null,
        // UNREAD_DAY_NOT_INCIDENT_DATE_ENABLED: only when no date was read and the form kept today's.
        unreadDay ? unreadDayNotice(unreadDay) : null,
        evidence.removed.length > 0 ? EVIDENCE_REMOVED_NOTICE : null,
        evidence.unattributed ? UNATTRIBUTED_REPORT_NOTICE : null,
        exit && exit.detailsRemoved.length > 0 ? EXIT_DETAILS_TRIMMED_NOTICE : null,
        // WOVEN_EXIT_ADDRESS_ENABLED: the Permanent Address came from Woven, so the manager confirms it.
        wovenAddressFilled.length > 0 ? (await import("@/lib/forms/exit-woven-address")).WOVEN_EXIT_ADDRESS_NOTICE : null,
        caPolicy && !eventSection ? caPolicyAmbiguousNotice(caPolicy) : null,
        /*
         * The manual's standing, said when the quoted manual is not the JBA
         * Policy Manual (Pau, 23 Oct 2026). That manual is the approved source.
         */
        manual.ok &&
        !isApprovedPolicyManualTitle(manual.documentTitle) &&
        !manual.ownerConfirmed &&
        (manualSections.length > 0 || eppPassages.length > 0)
          ? unconfirmedManualNotice(manual.documentTitle)
          : null,
        policyLeftForManager && !managerOffense
          ? describedPolicyChoiceNotice(describedChoices!.map((choice) => choice.section))
          : null,
        // FORM_EDIT_SINGLE_WRITER_ENABLED: what the draft left out of the account (detected, never retried).
        // DRAFT_WRITE_NEVER_SILENT_ENABLED: nothing saved is said instead — there is no account to have left anything out of.
        draftNothingSaved ? (await import("@/lib/forms/draft-write-never-silent")).DRAFT_NOTHING_SAVED_NOTICE : leftOut,
      ]
        .filter((line): line is string => Boolean(line))
        .join(" ") || null,
      /** Group key -> option keys the leadership-authority guard refused. */
      sensitiveRefused: sensitive.refused,
      /**
       * Corrective Action only: whether Standards of Conduct was ticked from
       * the manager's words, the manual line it rests on, and why not when not.
       */
      ...(caPolicy
        ? {
            caPolicy: statedOffense
              ? {
                  applied: true,
                  source: !caPolicy.stated && !namedSection && policySection ? "described" : "stated",
                  stated: caPolicy.stated,
                  ...(policySection && !caPolicy.stated
                    ? {
                        [namedSection ? "named" : "described"]: policySection.phrase,
                        section: policySection.section.heading,
                        page: policySection.section.page,
                      }
                    : {}),
                  ticked: statedOffense.ticked,
                  replaced: statedOffense.replaced,
                }
              : conduct?.ok
              ? {
                  applied: true,
                  source: caPolicy.source,
                  section: conduct.section.heading,
                  page: conduct.section.page,
                  anchor: conduct.anchor,
                  replaced: conductOffense?.replaced ?? [],
                }
              : {
                  applied: false,
                  reason: conduct && !conduct.ok ? conduct.reason : "no_suggestion",
                  ambiguous: caPolicy.ambiguous,
                  ...(unsettledPolicy ? { leftForManager: true } : {}),
                },
          }
        : {}),
      /** Exit form only: the facts filled from the manager's words, and what Details lost. */
      ...(exit
        ? {
            exitDerived: exit.derived,
            exitDetailsRemoved: exit.detailsRemoved,
            exitHeaderRestated: exit.headerRestated,
          }
        : {}),
      /* DRAFT_NEVER_BLANK_ENABLED only: the model was asked twice; the narrative is the manager's words. */
      ...(retried ? { retried: true } : {}),
      ...(fallback ? { fallback } : {}),
      sources: grounding.sources,
      /** Fields filled from the manager's own statements, not by the model. */
      statedFacts: [...statedFacts, ...exitStatedFacts, ...warningStatedFacts],
      /** WOVEN_EXIT_ADDRESS_ENABLED: lines filled from Woven rather than the manager's words (the exit form's Permanent Address). */
      ...(wovenAddressFilled.length > 0 ? { wovenFilled: wovenAddressFilled } : {}),
      /**
       * Type of Warning: the level the manager stated for THIS form (null when
       * they did not, and the box is left for them), and any level the model
       * ticked that was discarded.
       */
      ...(warningGroup
        ? { warningLevel: { stated: statedLevel, modelDiscarded: modelWarning.dropped } }
        : {}),
    });
  } catch (error) {
    if (error instanceof InstanceNotVisibleError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return errorResponse(error, "forms/instance/draft");
  }
}
