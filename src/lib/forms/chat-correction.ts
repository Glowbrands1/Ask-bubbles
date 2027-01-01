import "server-only";

import { companyFormFor, type ChatCorrectableField } from "@/config/company/forms";
import type { AskResponse } from "@/lib/ai/types";

import {
  answerStatementText,
  blocksForVariant,
  checkboxGroupsForVariant,
  displayDate,
  fieldsForVariant,
  parseFormDocument,
  responsibilityMap,
  type FormDocument,
} from "./document";
import { CORRECTABLE_KEYS, correctionValues, employmentChangeKind, syncNarrative } from "./employment-change";
import { changeOnEditableDraft } from "./editable-draft";
import { EXIT_CORRECTABLE_KEYS, exitCorrectionValues } from "./exit-details";
import { isExitDocumentKeys } from "./exit-draft";
import { EXIT_TYPE_GROUP } from "./exit-library";
import { waivedNoticeLine, withWaivedNotice, withoutWaivedNotice } from "./exit-facts";
import { formDateChange, formDateChangeUnclear, formDateReply } from "./form-date-answer";
import { resolveFormDate, withDateMoved } from "./form-date-grounding";
import { authorizeInstance } from "./instance-scope";
import { caNameFromChat } from "./ca-name-from-chat";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import {
  PAYROLL_DEDUCT_KEY,
  payrollDeductChecked,
  payrollDeductCorrection,
  payrollDeductReply,
  payrollDeductUnclear,
} from "./payroll-deduct";
import {
  PAYROLL_DEDUCT_AMOUNT_KEY,
  PAYROLL_DEDUCT_AMOUNT_QUESTION,
  payrollAmountPrompt,
  statedPayrollDeductAmount,
} from "./payroll-deduct-amount";
import { formEditSingleWriterEnabled, nameLineCommaEnabled, payrollDeductAmountFieldEnabled, priorActionsNoSignedEnabled } from "@/lib/config/chat-quality-flags";
import { syncCorrectiveActionPlan } from "./ca-action-plan-sync";
import { extractEmployeeNames, samePerson as samePersonByName } from "./proposal";
import { clausesOf, LEAD_IN, separateQuestions } from "./message-parts";
import { isQuestion } from "./question";
import { singleSpokenDate } from "./relative-date";
import { detectTemplateIntent } from "./template-intent";
import { applyAssistantDraft, saveInstanceValues } from "./instances";
import { correctCaFromChat } from "./ca-chat-corrections";

/** The header line a Corrective Action may take from chat under CA_NAME_FROM_CHAT_ENABLED. */
const EMPLOYEE_NAME_KEY = "employee_name";
import { enforcePersonEdit } from "./responsibility";
import { namesIncidentTopic } from "./corrective-action-intake";
import { isNoHistoryLine, NO_PRIOR_ACTION, priorLineDate, statedPriorActions } from "./prior-actions";
import {
  WARNING_LEVEL_KEYS,
  WARNING_TYPE_KEY,
  warningLevelChecked,
  warningLevelCorrection,
} from "./warning-level";

/** The form's own Date line. */
const FORM_DATE_KEY = "form_date";

/**
 * ============================================================================
 * CORRECTING A FORM THAT ALREADY EXISTS, FROM THE CONVERSATION
 * ============================================================================
 *
 * "Change her new location to salon 24", typed after the Demotion or Position
 * Transfer Form was created in this conversation, updates that form rather
 * than starting the interview again. So does "actually she did return her
 * key" or "her last day was 9/16" on the Resignation/Exit Form — read with
 * the exit form's own readers (`exitCorrectionValues`), so the same words
 * that filled the draft are what correct it.
 *
 * EVERYTHING IS RE-CHECKED. The browser names the instance; this loads it and
 * runs `authorizeInstance` with the "edit" action, which applies the TEMPLATE'S
 * own permission and the salon scope exactly as the inline editor's save does.
 * An id that fails, or that is not an employment change form, returns null and
 * the turn is answered as it always would have been.
 *
 * IT IS THE MANAGER'S OWN EDIT. Saved through `saveInstanceValues` — the same
 * path as typing into the field — so it is recorded as the manager's and
 * limited to fields a person may edit. A finalized form is never written: the
 * reader marks the turn `finalized`, and `correctActiveForm` makes the same
 * correction on a new draft of it (`editable-draft.ts`).
 */
async function correctFromFormReaders(
  input: {
    request: Request;
    instanceId: string;
    question: string;
    today: string;
    /** The whole message, when `question` is one clause of it. */
    message?: string;
    /** Ask Bubbles' last answer, read only for the question a bare "no" replies to. */
    lastAssistant?: string;
  },
  applied: AppliedBy = {},
): Promise<AskResponse | null> {
  // A cheap first reading, before anything is loaded: most turns are not corrections.
  const employmentCorrection = correctionValues(input.question, input.today);
  const exitCorrection = exitCorrectionValues(input.question, input.today);
  /*
   * "NO", straight after Ask Bubbles asked "Is payroll deduct applicable?" with
   * the form open — the answer to its own question, for the form on screen.
   * Ported from the reference platform: the manager was asked again instead.
   */
  const payroll =
    payrollDeductCorrection(input.question) ?? payrollDeductReply(input.question, input.lastAssistant ?? "");
  /*
   * The amount the manager stated for the deduction. A bare "$3.25" counts
   * only as the answer to the amount question. The cited policy is not read.
   */
  const statedAmount = payrollDeductAmountFieldEnabled()
    ? statedPayrollDeductAmount(input.question, input.lastAssistant ?? "")
    : null;
  /*
   * Something about the deduction that is not a clear Yes or No — "hold off on
   * the $25 payroll deduction". On a form that asks the question it clears the
   * answer and asks again (see below), never leaving a Yes in place.
   */
  const payrollUnclear = !payroll && payrollDeductUnclear(input.question);
  /*
   * "CHANGE THE DATE TO 10-19-26" on a form with no reader of its own for it
   * (the Corrective Action Form) — QA audit, 22 Oct 2026: it could not be
   * corrected from chat in any wording. Only where the date is named as what
   * is corrected; see `formDateChange`.
   */
  const newFormDate =
    formDateChange(input.question, input.today) ??
    readHeaderCorrection(input.question, input.today)?.values.form_date ??
    formDateReply(input.question, input.lastAssistant ?? "", input.today);
  // "change the date", "10-2 or 10-3": a date correction that does not settle the day — asked, never guessed.
  const dateUnclear = newFormDate === null ? formDateChangeUnclear(input.question, input.today) : null;
  /*
   * "CHANGE WRITTEN WARNING TO VERBAL", "make it verbal" — the Type of
   * Warning on a Corrective Action Form, as the manager now states it. A
   * warning described as already given is history and corrects nothing.
   */
  /*
   * ANOTHER INCIDENT IS NOT A CORRECTION. "sarah was late today, make it a
   * verbal warning" names somebody's conduct and asks for a level; with no
   * change verb it is a new request, and the ordinary flow proposes it.
   */
  /*
   * Read against the WHOLE message, not just the clause being retried
   * (`correctActiveForm` retries correction clauses on their own): "sarah was
   * late again today, make it a written warning" is about Sarah however it is
   * split.
   */
  const whole = input.message ?? input.question;
  const warning =
    namesIncidentTopic(whole) && !/\b(?:change|switch|set|update|correct)\b/i.test(whole)
      ? null
      : warningLevelCorrection(input.question, input.today);
  if (
    !employmentCorrection &&
    !exitCorrection &&
    !payroll &&
    !payrollUnclear &&
    !warning &&
    !newFormDate &&
    !dateUnclear &&
    !statedAmount
  ) {
    return null;
  }

  let authorized: Awaited<ReturnType<typeof authorizeInstance>>;
  try {
    authorized = await authorizeInstance(input.request, input.instanceId, "edit");
  } catch {
    // Not visible, not permitted, or gone: the turn goes on as a normal one.
    return null;
  }
  const { actor, loaded } = authorized;
  const document = parseFormDocument(loaded.version.document);
  const variantKey = loaded.instance.variantKey;
  const kind = employmentChangeKind(loaded.instance.templateKey);
  /*
   * "NO PAYROLL DEDUCTION" / "CHANGE PAYROLL DEDUCT TO YES" on a form whose
   * version asks "Is payroll deduct applicable?" — today the Corrective Action
   * Form. That answer, the Type of Warning and the form's date are what such a
   * form takes from chat; its other lines are edited on the form or revised.
   * Read off the version's keys, so no template key is special-cased.
   */
  const asksPayroll = checkboxGroupsForVariant(document, variantKey).some(
    (group) => group.key === PAYROLL_DEDUCT_KEY,
  );
  /*
   * THE TYPE OF WARNING, on a version whose group offers the level stated —
   * read off the version's keys, like the payroll question.
   */
  const warningOptions =
    checkboxGroupsForVariant(document, variantKey)
      .find((group) => group.key === WARNING_TYPE_KEY)
      ?.options.map((option) => option.key) ?? [];
  /*
   * Only the LEVEL changes. A Termination or Demotion a manager ticked by hand
   * on a leadership decision stays exactly as they left it.
   */
  const existingWarning = loaded.values.find((row) => row.fieldKey === WARNING_TYPE_KEY)?.checked ?? [];
  const level = warningLevelChecked(warning, warningOptions)[WARNING_TYPE_KEY];
  const warningChecked: Record<string, string[]> = level
    ? { [WARNING_TYPE_KEY]: [...existingWarning.filter((option) => !WARNING_LEVEL_KEYS.has(option)), ...level] }
    : {};
  /*
   * SOMEBODY ELSE, NAMED THE WAY MANAGERS TYPE: "kim was late too. change it
   * to verbal", "change it to verbal for sarah". A lowercase first name is not
   * caught by `extractEmployeeNames`, so the level is not changed on this
   * form when the message's subject, or who it is "for", is somebody else.
   */
  const correctsWarning =
    Object.keys(warningChecked).length > 0 &&
    !aboutSomebodyElse(input.message ?? input.question, loaded.instance.employeeName);
  // The Exit Form, read off the pinned version's keys as the drafting route does.
  const isExit = !kind && isExitDocumentKeys(responsibilityMap(document, variantKey).keys());
  /*
   * Only a form the company registry opts in (`formDateIsIncidentDate`,
   * listing the Date as chat-correctable) — today the Corrective Action Form.
   * Every other form's date is the header reader's, below, unchanged.
   */
  const registered = companyFormFor(loaded.instance.templateKey);
  const storedPayrollYes = (loaded.values.find((row) => row.fieldKey === PAYROLL_DEDUCT_KEY)?.checked ?? []).includes(
    "yes",
  );
  const payrollIsYes = payroll === "yes" || (payroll == null && storedPayrollYes);
  const amountToStore =
    payrollDeductAmountFieldEnabled() && statedAmount && payrollIsYes && asksPayroll ? statedAmount : null;
  const clearsAmount = payrollDeductAmountFieldEnabled() && asksPayroll && payroll === "no";
  const correctsDate =
    !kind &&
    !isExit &&
    newFormDate !== null &&
    registered?.formDateIsIncidentDate === true &&
    registered.chatCorrectableFields.includes(FORM_DATE_KEY) &&
    fieldsForVariant(document, variantKey).some((field) => field.key === FORM_DATE_KEY);
  const asksWhichDate =
    !kind &&
    !isExit &&
    dateUnclear !== null &&
    registered?.formDateIsIncidentDate === true &&
    registered.chatCorrectableFields.includes(FORM_DATE_KEY);
  const whichDate = asksWhichDate ? whichDateQuestion(loaded.instance, dateUnclear!.offered) : null;
  // CA_NAME_FROM_CHAT_ENABLED (Pau, 3 Nov 2026): "change her name to …" on a Corrective Action, roster-confirmed.
  const caNewName = !kind && !isExit && asksPayroll ? caNameFromChat(input.question, loaded.instance.employeeName) : null;
  const correctsOtherwise =
    kind ||
    isExit ||
    (asksPayroll && (payroll || payrollUnclear)) ||
    correctsWarning ||
    correctsDate ||
    Boolean(amountToStore) ||
    clearsAmount ||
    caNewName !== null;
  if (!correctsOtherwise && !whichDate) return null;
  /*
   * ==========================================================================
   * A NEW REQUEST IS NEVER A CORRECTION TO THE LAST FORM
   * ==========================================================================
   *
   * Found in hands-on QA: with a Demotion Form for one employee open, "pull
   * up a transfer form for jane doe, … from stc 12 to salon 18" was read as a
   * correction and wrote Jane's details onto the other employee's demotion.
   * So a turn that asks for a form (any other than this one), or that names a
   * person who is not this form's employee, is left to the ordinary flow —
   * which proposes the new form.
   */
  const intent = detectTemplateIntent(input.question);
  /*
   * "Verbal warning" and "written warning" NAME this form, so a correction of
   * its level reads as an explicit request for it. "Make it a verbal warning"
   * is still a correction; "make a new written warning for Jordan" is not.
   */
  const asksNewForm = correctsWarning
    ? /\b(?:create|start|pull up|new|another)\b|\bmake\s+(?:a|an)\b|\bneed\s+(?:a|an)\b/i.test(input.question)
    : /\b(?:create|make|start|pull up|new|another|need)\b/i.test(input.question);
  if (
    intent.kind === "ambiguous" ||
    intent.kind === "corrective_action" ||
    (intent.kind === "explicit" && intent.templateKey !== loaded.instance.templateKey) ||
    (intent.kind === "explicit" && asksNewForm)
  ) {
    return null;
  }
  // "change the name to …" is the one correction that names somebody new, on purpose.
  const renaming = /\b(?:change|update|correct|fix|set|make)\s+(?:the\s+|her\s+|his\s+|their\s+)?(?:employee(?:'s)?\s+)?name\b/i.test(input.question);
  // The WHOLE message: "Jordan Smith was late. Change it to verbal" is about Jordan, however it is split.
  const named = renaming ? [] : extractEmployeeNames(input.message ?? input.question);
  if (named.length > 0 && !named.some((name) => samePerson(name, loaded.instance.employeeName))) {
    return null;
  }
  // Only now, past the new-request and other-employee guards: nothing else to correct, so ask which date.
  if (!correctsOtherwise) return reply(whichDate!);

  /*
   * THE EXIT FORM'S CORRECTION is its own readers' reading, plus the one
   * header line a correction may name on purpose — the employee's name.
   */
  const heldDetails = loaded.values.find((row) => row.fieldKey === "details")?.value ?? "";
  const waivedDetails = isExit && exitCorrection && waivedNoticeLine(input.question)
    ? withWaivedNotice(heldDetails, input.question)
    : isExit && exitCorrection?.checked[EXIT_TYPE_GROUP] && withoutWaivedNotice(heldDetails) !== heldDetails.trim()
      ? withoutWaivedNotice(heldDetails)
      : null;
  const exitValues =
    exitCorrection || employmentCorrection?.values.employee_name
      ? {
          values: {
            ...(exitCorrection?.values ?? {}),
            /* QA, 1 Jan 2027: notice given and accepted effective immediately; added after what Additional Details holds. */
            ...(waivedDetails !== null ? { details: waivedDetails } : {}),
            ...(employmentCorrection?.values.employee_name
              ? { employee_name: employmentCorrection.values.employee_name }
              : {}),
          },
          checked: exitCorrection?.checked ?? {},
        }
      : null;
  const correction = kind
    ? employmentCorrection
    : isExit
      ? exitValues
      : {
          values: {
            ...(correctsDate ? { [FORM_DATE_KEY]: newFormDate! } : {}),
            ...(caNewName ? { [EMPLOYEE_NAME_KEY]: caNewName } : {}),
            ...(amountToStore ? { [PAYROLL_DEDUCT_AMOUNT_KEY]: amountToStore } : {}),
            ...(payrollDeductAmountFieldEnabled() && asksPayroll && payroll === "no"
              ? { [PAYROLL_DEDUCT_AMOUNT_KEY]: "" }
              : {}),
          },
          checked: {
            ...(asksPayroll ? (payrollUnclear ? { [PAYROLL_DEDUCT_KEY]: [] } : payrollDeductChecked(payroll)) : {}),
            ...warningChecked,
          },
        };
  if (!correction) return null;

  const who = `**${loaded.instance.templateName}** for **${loaded.instance.employeeName}**`;
  /*
   * A FINALIZED FORM IS CORRECTED ON A NEW DRAFT OF IT. Nothing is written
   * here: the turn is marked, and `correctActiveForm` opens the draft and
   * makes this same correction there. See `editable-draft.ts`.
   */
  if (loaded.instance.status !== "draft") {
    applied.finalized = true;
    return null;
  }

  const correctable: ReadonlySet<string> = kind
    ? CORRECTABLE_KEYS
    : isExit
      ? new Set([...EXIT_CORRECTABLE_KEYS, ...(waivedDetails !== null ? ["details"] : [])])
      : new Set([
          PAYROLL_DEDUCT_KEY,
          WARNING_TYPE_KEY,
          FORM_DATE_KEY,
          ...(caNewName ? [EMPLOYEE_NAME_KEY] : []),
          ...(payrollDeductAmountFieldEnabled() ? [PAYROLL_DEDUCT_AMOUNT_KEY] : []),
        ]);
  const restrict = <T,>(entries: Record<string, T>) =>
    Object.fromEntries(Object.entries(entries).filter(([key]) => correctable.has(key)));
  const values = restrict(correction.values);
  const checked = restrict(correction.checked);

  // Only keys this version actually has; the rest are not a correction to THIS form.
  const present = new Set([
    ...fieldsForVariant(document, variantKey).map((field) => field.key),
    ...checkboxGroupsForVariant(document, variantKey).map((group) => group.key),
  ]);
  const onForm = <T,>(entries: Record<string, T>) =>
    Object.fromEntries(Object.entries(entries).filter(([key]) => present.has(key)));
  const submitted = { values: onForm(values), checked: onForm(checked) };
  const keys = [...Object.keys(submitted.values), ...Object.keys(submitted.checked)];
  if (keys.length === 0) return null;

  /*
   * WHAT THE PERSON MAY WRITE, decided before anything is saved — the same
   * `enforcePersonEdit` the save applies — so the paragraph below is only
   * ever brought in line with a value that is actually going to be written.
   */
  const accepted = enforcePersonEdit(document, variantKey, submitted);
  const refused = new Set(accepted.rejected.map((entry) => entry.key));
  const updated = keys.filter((key) => !refused.has(key));
  if (updated.length === 0) return null;

  const reason =
    kind || isExit
      ? loaded.values.find((row) => row.fieldKey === "reason" || row.fieldKey === "details")
      : undefined;
  // The exit form's paragraph is printed as "Additional Details" from revision 2.
  const paragraph =
    reason?.fieldKey === "details"
      ? `${fieldsForVariant(document, variantKey).find((field) => field.key === "details")?.label ?? "Details"} paragraph`
      : "reason paragraph";

  /*
   * THE PARAGRAPH FOLLOWS THE FIELD — on the Demotion and Position Transfer
   * Forms. A value the correction replaced is also replaced where the reason
   * paragraph names it, so the form never says "Salon 24" in one place and
   * "salon 23" in another. See `syncNarrative`, which rewrites only what it
   * can prove is that value and reports the rest. The Exit Form's Details
   * paragraph is not rewritten here; it keeps its reminder below.
   */
  const narrative = reason?.value ?? "";
  let sync: ReturnType<typeof syncNarrative> | null = null;
  if (kind && reason && narrative.trim() !== "") {
    const previous = new Map(loaded.values.map((row) => [row.fieldKey, row.value ?? ""]));
    const changedText = updated.filter((key) => key in submitted.values);
    sync = syncNarrative({
      narrative,
      changes: changedText.map((key) => ({ from: previous.get(key) ?? "", to: submitted.values[key]! })),
      unchanged: loaded.values
        .filter((row) => row.fieldKey !== reason.fieldKey && !changedText.includes(row.fieldKey))
        .map((row) => row.value ?? "")
        .filter((value) => value.trim() !== ""),
    });
  }
  /*
   * ONLY A PARAGRAPH ASK BUBBLES DRAFTED IS REWRITTEN. Found in QA: a reason the
   * manager wrote themselves ("she asked to move to salon 23 because salon 23
   * is closer to home") became "…because Salon 24 is closer to home" — the
   * manager's own account, changed. A paragraph a person wrote or edited is
   * never rewritten; what would have changed is reported for them instead.
   */
  const drafted = reason?.filledBy === "ai";
  if (sync && !drafted) {
    sync = {
      text: narrative,
      replaced: [],
      left: [...new Set([...sync.left, ...sync.replaced.map((change) => change.from)])],
    };
  }
  const syncedKey = reason && sync && sync.text !== narrative ? reason.fieldKey : null;

  /*
   * ONE SAVE. The corrected field and the paragraph that names it are written
   * together, in the single upsert `saveInstanceValues` makes, so a failure
   * leaves neither: the form can never hold "Salon 24" beside a reason that
   * still says "salon 23" because a second write failed after the first.
   */
  /*
   * THE OBSERVATION MOVES WITH THE DATE. A corrected form date also moves the
   * day it replaces wherever a paragraph Ask Bubbles drafted names it — so the
   * form never says October 19 on its Date line and October 20 in what was
   * observed. Written as Ask Bubbles' own, after the date, the way the Action
   * Plan is kept in step, so the paragraph stays Ask Bubbles' for the next
   * correction. A paragraph a person wrote is never rewritten; it is named
   * for them to check instead.
   */
  const movedDate: Record<string, string> = {};
  const datedByHand: string[] = [];
  if (correctsDate && updated.includes(FORM_DATE_KEY)) {
    const was = loaded.values.find((row) => row.fieldKey === FORM_DATE_KEY)?.value ?? loaded.instance.formDate;
    for (const field of fieldsForVariant(document, variantKey)) {
      /*
       * WHAT WAS OBSERVED ONLY — the paragraph written about the day. Never
       * Prior Actions, the policy lines or a plan: a coaching signed the same
       * day as the incident, or a follow-up set for it, is still that day.
       */
      if (field.key === FORM_DATE_KEY || field.narrative !== "observed_expectation") continue;
      const row = loaded.values.find((entry) => entry.fieldKey === field.key);
      const text = row?.value ?? "";
      if (!was || text.trim() === "") continue;
      const moved = withDateMoved(text, was, newFormDate!);
      if (moved === text) continue;
      if (row!.filledBy === "ai") movedDate[field.key] = moved;
      else datedByHand.push(field.label);
    }
  }
  const toSave = {
    values: { ...accepted.values, ...(syncedKey ? { [syncedKey]: sync!.text } : {}) },
    checked: accepted.checked,
  };
  const storedAmount = (loaded.values.find((row) => row.fieldKey === PAYROLL_DEDUCT_AMOUNT_KEY)?.value ?? "").trim();
  const asksAmount =
    payroll === "yes" &&
    !statedAmount &&
    !storedAmount &&
    payrollAmountPrompt({
      payroll: "yes",
      managerText: input.question,
      assistantMessages: [input.lastAssistant ?? ""],
    }) === PAYROLL_DEDUCT_AMOUNT_QUESTION;
  // What THIS form's readers take from a clause — the test for "was that part done?".
  const readersRead = (clause: string) =>
    Boolean(
      (kind && correctionValues(clause, input.today)) ||
        (isExit && exitCorrectionValues(clause, input.today)) ||
        (asksPayroll && (payrollDeductCorrection(clause) ?? payrollDeductReply(clause, input.lastAssistant ?? "") ?? (payrollDeductUnclear(clause) || null))) ||
        (payrollDeductAmountFieldEnabled() &&
          Boolean(statedPayrollDeductAmount(clause, input.lastAssistant ?? ""))) ||
        (correctsDate && formDateChange(clause, input.today) !== null),
    );
  /*
   * FORM_EDIT_SINGLE_WRITER_ENABLED: the whole correction — the stated values,
   * the paragraph that follows them, the moved date, the subject column and the
   * Action Plan — through the one writer (`lib/forms/form-write.ts`), all or
   * nothing. A key that already held its value is not claimed.
   */
  const movedFollows = correctsDate && updated.includes(FORM_DATE_KEY) && Object.keys(movedDate).length > 0;
  const writer = formEditSingleWriterEnabled()
    ? await (await import("./form-write")).correctionWrite({
        instanceId: input.instanceId,
        loaded,
        stated: accepted,
        passThrough: { values: syncedKey ? { [syncedKey]: sync!.text } : {} },
        ...(movedFollows
          ? {
              assistant: {
                values: movedDate,
                provenance: Object.fromEntries(
                  Object.keys(movedDate).map((key) => [key, loaded.values.find((row) => row.fieldKey === key)?.provenance ?? {}]),
                ),
              },
            }
          : {}),
        actorId: actor.id,
        said: input.message ?? input.question,
        today: input.today,
        // The form readers' own reading of her words (QA, #410).
        readerValues: Object.values(correction.values).filter((value): value is string => typeof value === "string"),
        employeeColumn: caNewName,
        syncPlan: {
          after: PAYROLL_DEDUCT_KEY in accepted.checked ? [PAYROLL_DEDUCT_KEY, PAYROLL_DEDUCT_AMOUNT_KEY] : [],
          notes: input.message ?? input.question,
          loaded,
          checked: accepted.checked,
        },
      })
    : null;
  const saved = formEditSingleWriterEnabled() && writer ? writer : await saveInstanceValues(input.instanceId, toSave, actor.id);
  // The reply reports only what the save itself accepted.
  const refusedOnSave = new Set(saved.rejected.map((entry) => entry.key));
  const written = updated.filter((key) => !refusedOnSave.has(key));
  if (written.length === 0) {
    // FORM_EDIT_SINGLE_WRITER_ENABLED: every value was already on the form — said so, never "Updated" (#410).
    const unchanged = writer?.nothingChanged;
    if (!unchanged) return null;
    // The same Yes or No, said with a new amount: the Action Plan still follows what was said.
    const planMoved =
      formEditSingleWriterEnabled() && PAYROLL_DEDUCT_KEY in accepted.checked
        ? await (await import("./form-write")).syncPlan(input.instanceId, actor.id, {
            notes: input.message ?? input.question,
            loaded,
            checked: accepted.checked,
          })
        : [];
    applied.reads = (clause) => readersRead(clause);
    if (planMoved.length > 0) {
      return {
        ...reply(payroll === "no" ? "The Action Plan no longer states a payroll deduction." : "The Action Plan now states the payroll deduction."),
        formUpdate: { instanceId: input.instanceId, updated: planMoved },
      };
    }
    applied.unchanged = true;
    return reply([unchanged, ...(whichDate ? ["", whichDate] : []), ...(asksAmount ? ["", PAYROLL_DEDUCT_AMOUNT_QUESTION] : [])].join("\n"));
  }
  /*
   * CA_NAME_FROM_CHAT_ENABLED: the form's subject line moves with its Employee
   * Name line — the card, the Forms Register and the printed form read
   * `form_instances.employee_name`. Only after the line itself was saved.
   * (FORM_EDIT_SINGLE_WRITER_ENABLED: the one writer moved it.)
   */
  if (!formEditSingleWriterEnabled() && caNewName && written.includes(EMPLOYEE_NAME_KEY)) {
    const { error } = await getSupabaseAdmin().from("form_instances").update({ employee_name: caNewName }).eq("id", input.instanceId);
    if (error) throw new Error(`Could not save the form's employee name: ${error.message}`);
  }
  const rewritten = syncedKey && !refusedOnSave.has(syncedKey) ? syncedKey : null;
  /*
   * THE ACTION PLAN STATES THE DEDUCTION ONLY ON YES, so a corrected payroll
   * answer rebuilds a plan Ask Bubbles built (never one a person wrote). The
   * amount is read from this message. See `ca-action-plan.ts`.
   */
  const planKeys =
    formEditSingleWriterEnabled() && writer
      ? writer.planKeys
      : written.includes(PAYROLL_DEDUCT_KEY)
        ? await syncCorrectiveActionPlan(input.instanceId, actor.id, {
            notes: input.message ?? input.question,
            loaded,
            checked: accepted.checked,
          })
        : [];

  const before = Object.fromEntries(loaded.values.map((row) => [row.fieldKey, row.checked]));
  const after = { ...before, ...submitted.checked };
  const described = written
    .filter((key) => key !== PAYROLL_DEDUCT_AMOUNT_KEY || (submitted.values[key] ?? "").trim() !== "")
    .map((key) => describe(document, variantKey, key, submitted, { before, after }))
    .filter((line): line is string => line !== null);
  const lines = [
    // A Details line is its own sentence ("…eligible for rehire."), so no second full stop.
    `Updated the ${who}: ${described.length > 0 ? described.join("; ") : "Resignation Details boxes cleared"}.`.replace(/\.\.$/, "."),
  ];
  if (rewritten) {
    written.push(rewritten);
    const changes = sync!.replaced.map((change) => `"${change.from}" → "${change.to}"`).join(", ");
    lines.push("", `I changed ${changes} in the ${paragraph} too, so it matches the form.`);
  }
  if (sync && sync.left.length > 0) {
    const values = sync.left.map((value) => `"${value}"`).join(", ");
    lines.push(
      "",
      `The ${paragraph} still mentions ${values}, which I didn't change automatically because I can't be sure that mention means this line — check that it still says what you mean.`,
    );
  } else if (reason && narrative.trim() !== "" && !rewritten) {
    lines.push("", `The ${paragraph} was written before this change — give it a quick read to make sure it still matches.`);
  }

  const movedKeys =
    formEditSingleWriterEnabled() && writer
      ? writer.assistantKeys
      : Object.keys(movedDate).length > 0 && written.includes(FORM_DATE_KEY)
      ? Object.keys(
          (
            await applyAssistantDraft(
              input.instanceId,
              { values: movedDate, checked: {} },
              actor.id,
              Object.fromEntries(
                Object.keys(movedDate).map((key) => [key, loaded.values.find((row) => row.fieldKey === key)?.provenance ?? {}]),
              ),
            )
          ).accepted.values,
        )
      : [];
  if (movedKeys.length > 0) {
    written.push(...movedKeys);
    const labels = movedKeys.map((key) => fieldsForVariant(document, variantKey).find((field) => field.key === key)?.label ?? key);
    lines.push("", `I moved the date in the ${labels.join(" and ")} too, so it matches the form.`);
  }
  if (datedByHand.length > 0) {
    lines.push("", `The ${datedByHand.join(" and ")} still names the old date — you wrote that, so I left it; check it still says what you mean.`);
  }

  if (planKeys.length > 0) {
    written.push(...planKeys);
    lines.push(
      "",
      payroll === "yes" ? "The Action Plan now states the payroll deduction." : "The Action Plan no longer states a payroll deduction.",
    );
  }
  if (whichDate) lines.push("", whichDate);
  /*
   * AN UNCLEAR PAYROLL STATEMENT ABOUT THIS FORM CLEARS THE ANSWER AND ASKS.
   * QA, 22 Oct 2026: after a form with "Yes" was created, "hold off on the $25
   * payroll deduction" or "not sure about the payroll deduction anymore" left
   * the saved Yes — and the Action Plan's deduction sentence — in place while
   * the chat moved on. A Yes the manager may have withdrawn is never kept: the
   * box is cleared, the plan no longer states a deduction, and the manager is
   * asked. Their next "yes" or "no" answers it (`payrollDeductReply`).
   */
  if (payrollUnclear && written.includes(PAYROLL_DEDUCT_KEY)) {
    lines.push(
      "",
      `"${input.question.trim()}" isn't a clear Yes or No, so I cleared the answer rather than keep a Yes on the form. **Is payroll deduct applicable?** Yes or No?`,
    );
  }
  /*
   * Payroll is Yes and the manager has not stated an amount. Asked once.
   * A later turn whose last answer already asked it does not ask again.
   */
  if (asksAmount) {
    lines.push("", PAYROLL_DEDUCT_AMOUNT_QUESTION);
  }

  applied.reads = (clause) => readersRead(clause);
  return { ...reply(lines.join("\n")), formUpdate: { instanceId: input.instanceId, updated: written } };
}

/** Words that can stand where a person would and are not one. */
const NOT_A_PERSON = new Set([
  "she", "he", "they", "her", "him", "them", "it", "this", "that", "there", "i", "we", "you", "me", "us",
  "the", "a", "an", "today", "now", "being", "everyone", "nobody", "someone", "same",
  "attendance", "tardiness", "lateness", "absence", "conduct", "policy", "performance", "cash", "dress",
  "uniform", "safety", "warning", "verbal", "written", "also", "and", "too", "then", "actually",
  "but", "so", "my", "our", "your", "his", "their", "its", "traffic", "manager", "mistake", "sure", "real",
  "bus", "car", "hr", "nobody", "everybody", "everything", "nothing", "something", "store", "shift",
  "good", "it's", "that's", "what", "who", "which", "one", "please", "form", "draft", "change",
  "consistency", "fairness", "schedule", "dm", "payroll", "policy", "it", "everyone's", "team", "notes",
  // "the date was actually 10/18/26" names a field, not a person (QA, 22 Oct 2026, round 3).
  "date", "meeting", "incident", "deadline", "day", "time", "level", "deduction", "training", "salon",
  "drawer", "register", "observation", "plan", "amount", "coaching",
]);

/**
 * Whether the message is about a person other than `employee`: a sentence
 * whose subject is another first name ("kim was late too"), or a level asked
 * "for" another name ("change it to verbal for sarah").
 */
function aboutSomebodyElse(message: string, employee: string): boolean {
  const own = new Set(employee.toLowerCase().split(/\s+/).filter(Boolean));
  const other = (word: string) => {
    const w = word.toLowerCase().replace(/['’]s$/, "");
    return !NOT_A_PERSON.has(w) && !own.has(w) && !namesIncidentTopic(w);
  };
  // "kim was late", "and jo was late", "jordan smith was late": either word of the subject.
  const subjects = message.matchAll(
    /(?:^|[.!?;,]\s*|\b(?:and|also|too|but)\s+)([a-z][a-z'’-]+)(?:\s+([a-z][a-z'’-]+))?\s+(?:was|were|is|are|has|had|got|did|left|came|showed|called|didn'?t|wasn'?t|isn'?t|keeps|kept|needs|deserves)\b/gi,
  );
  for (const match of subjects) if (other(match[1]!) || (match[2] && other(match[2]))) return true;
  // "also jo.", "kim too, make it verbal" — a bare first name added on.
  for (const match of message.matchAll(/(?:^|[.!?;,]\s*)(?:also|and)\s+([a-z][a-z'’-]+)\s*(?:[.,!:]|too\b|$)|\b([a-z][a-z'’-]+)\s+too\b/gi)) {
    const word = match[1] ?? match[2]!;
    if (other(word)) return true;
  }
  // "kim's late too", "kim's out today".
  for (const match of message.matchAll(/\b([a-z][a-z-]+)['’]s\s+(?:late|absent|out|rude|also|been|not|on)\b/gi)) {
    if (other(match[1]!)) return true;
  }
  // "change kim to verbal".
  for (const match of message.matchAll(/\b(?:change|set|make|switch|move|put)\s+([a-z][a-z'’-]+)\s+(?:to|as|on)\b/gi)) {
    if (other(match[1]!)) return true;
  }
  // "…for kim", "for jordan:", "for kim please", "for kim's form".
  for (const match of message.matchAll(/\bfor\s+([a-z][a-z-]+)(?:['’]s\b|\s*(?:[.!:,]|$)|\s+(?:please|too|instead)\b)/gi)) {
    if (other(match[1]!)) return true;
  }
  return false;
}

/** "jane", "Jane Doe" and "JANE DOE" name the employee on a form for "Jane Doe". */
function samePerson(named: string, employee: string): boolean {
  // "change rosalyn's warning to verbal" names Rosalyn; the verb is not part of the name.
  const a = named
    .toLowerCase()
    .replace(/^(?:change|update|set|make|fix|correct|switch)\s+/, "")
    .replace(/['’]s$/, "")
    .split(/\s+/);
  const b = employee.toLowerCase().split(/\s+/);
  return a.join(" ") === b.join(" ") || (a.length === 1 && a[0] === b[0]);
}

/* ------------------------------------------------- header lines ------ */

/**
 * ============================================================================
 * CORRECTING A FORM THAT ALREADY EXISTS, FROM THE CONVERSATION
 * ============================================================================
 *
 * Ported from the reference platform's `chat-correction.ts`. "Change the date
 * to yesterday" or "change the name to Jane Doe-Smith", typed after a draft was
 * created in this conversation, updates THAT draft rather than starting the
 * interview again or answering with advice.
 *
 * WHAT WAS PORTED is the machinery, which names no form: the cheap first
 * reading, re-authorization, the "a new request is not a correction" and
 * "somebody else is not this employee" guards, the person-edit rules, one
 * save, and a reply in the form's own labels with a `formUpdate` the browser
 * uses to refresh the open form.
 *
 * THE FORMS' OWN READERS were ported too, unchanged, as
 * `correctFromFormReaders` (the transfer, demotion, exit and payroll lines);
 * they run first. This header reader is the generic fallback: a form opts in
 * through the company registry, `chatCorrectableFields`, and only the header
 * lines the platform can read generically are offered — the employee's name
 * and the form's date.
 *
 * EVERYTHING IS RE-CHECKED. The browser names the instance; this loads it and
 * runs `authorizeInstance` with the "edit" action, which applies the
 * template's own permission and the location scope exactly as the inline
 * editor's save does. An id that fails returns null and the turn is answered
 * as it always would have been.
 *
 * IT IS THE MANAGER'S OWN EDIT. Saved through `saveInstanceValues` — the same
 * path as typing into the field — so it is recorded as the manager's and
 * limited to fields a person may edit. On a finalized form it is made on a new
 * draft of it, as the form readers' corrections are.
 */

const VERB = String.raw`(?:change|update|correct|fix|set|make)`;
const NAME_CORRECTION = new RegExp(
  String.raw`\b${VERB}\s+(?:the\s+|her\s+|his\s+|their\s+)?(?:employee(?:'s)?\s+|team member(?:'s)?\s+)?name\s+(?:to|is|should be)\s+(.+?)\s*[.!]?$`,
  "i",
);
/* "Actually her name is Jane Doe-Smith." — the correction said as a statement. */
const NAME_STATEMENT =
  /^(?:(?:sorry|oops|actually|no)[,.!\s]+)*(?:her|his|their|the employee'?s|the team member'?s)\s+(?:full\s+)?name\s+is\s+(?:actually\s+)?(.+?)\s*[.!]?$/i;
/*
 * "Change Avery's date to …" / "change the date for Avery to …" — the person
 * named is how one of several open forms is picked (`activeFormInstanceFor`),
 * and the guard below still refuses it on anybody else's form.
 */
const DATE_CORRECTION = new RegExp(
  String.raw`\b${VERB}\s+(?:the\s+|[a-z][a-z-]*(?:\s+[a-z][a-z-]*)?['’]s\s+)?(?:form(?:'s)?\s+)?date\s+(?:(?:for|on)\s+[a-z][a-z-]*(?:\s+[a-z][a-z-]*)?(?:['’]s)?(?:\s+form)?\s+)?(?:to|is|should be|as)\s+`,
  "i",
);
const DATE_STATEMENT =
  /^(?:(?:sorry|oops|actually|no)[,.!\s]+)*(?:the\s+)?(?:form(?:'s)?\s+)?date\s+(?:should\s+(?:be|say|read)|is\s+(?:actually|wrong[,\s]+it(?:'s|\s+is|\s+should\s+be)))\s+/i;

export interface HeaderCorrection {
  readonly values: Partial<Record<ChatCorrectableField, string>>;
}

/**
 * The header lines `text` corrects, or null when it corrects none. Pure, so
 * the reading is testable without a form.
 */
export function readHeaderCorrection(text: string, today: string): HeaderCorrection | null {
  const trimmed = text.trim();
  if (isQuestion(trimmed)) return null;
  const values: Partial<Record<ChatCorrectableField, string>> = {};

  const name = NAME_CORRECTION.exec(trimmed) ?? NAME_STATEMENT.exec(trimmed);
  if (name) {
    const typed = name[1]!.replace(/^["'“‘(]+|["'”’)]+$/g, "").replace(/\s+/g, " ").trim();
    if (typed) values.employee_name = typed;
  }

  const date = DATE_CORRECTION.exec(trimmed) ?? DATE_STATEMENT.exec(trimmed);
  if (date) {
    const iso = singleSpokenDate(trimmed.slice(date.index + date[0].length), today);
    if (iso) values.form_date = iso;
  }

  return Object.keys(values).length > 0 ? { values } : null;
}

/*
 * ============================================================================
 * NOTHING IN THE MESSAGE IS SILENTLY DROPPED
 * ============================================================================
 *
 * A correction ends the turn: whatever it saved is answered, and nothing else
 * in the message reaches revision or retrieval. Release QA found what that
 * lost, on both platforms:
 *
 *   "change the date to yesterday and shorten the summary"   summary ignored
 *   "payroll deduct is not applicable and add that she was
 *    late twice"                                              addition ignored
 *   "last day was yesterday and change the date to today"     date ignored
 *   "new location salon 24. also what is the transfer policy?"
 *                                     NOTHING saved: the question made the
 *                                     whole message read as a question
 *
 * So the message is taken apart first. Its questions are set aside (they no
 * longer stop the statements around them from being read); the statements are
 * read as one, as before; and if that reads nothing, the clauses that say
 * "change/update/set/fix …" are read on their own. Whatever the applied path
 * did not read — an instruction or a question — is NAMED in the reply, word
 * for word, with how to get it done. Nothing is guessed about it.
 */
interface AppliedBy {
  /** Whether the readers that saved this correction read `clause`. Set on success. */
  reads?: (clause: string) => boolean;
  /**
   * The turn IS a correction to this form, and the form is finalized: nothing
   * was written. `correctActiveForm` makes it on a new draft of the form.
   */
  finalized?: boolean;
  /**
   * FORM_EDIT_SINGLE_WRITER_ENABLED: the turn was read as a correction and
   * every value was already on the form, so nothing was written. The reply
   * says so, and the leftover note is still added (#410).
   */
  unchanged?: boolean;
}

/** An instruction, or the name/date a header correction is about. */
const INSTRUCTION =
  /\b(?:rewrite|reword|shorten|lengthen|expand|add|remove|delete|drop|include|mention|change|update|fix|make|put|set|correct|tick|untick|check|uncheck|name|date)\b/i;
/** What only a correction says: an explicit verb that sets a value. */
const CORRECTION_VERB = /\b(?:change|update|correct|fix|set|make)\b/i;
/** The instruction clauses of `statements` that `reads` did not take. */
export function unreadInstructions(statements: string, reads: (clause: string) => boolean): string[] {
  const clauses = clausesOf(statements);
  if (clauses.length < 2) return [];
  return clauses.filter((clause) => INSTRUCTION.test(clause) && !reads(clause));
}

function leftoverNote(parts: readonly string[]): string {
  const quoted = parts.map((part) => `- "${part.replace(LEAD_IN, "")}"`).join("\n");
  return `I haven't done this part of your message yet:\n${quoted}\n\nSend ${parts.length === 1 ? "it" : "each one"} as its own message and I'll take care of it.`;
}

/** A turn that asks for a form — this one again, or another — is never a correction. */
async function correctHeaderLines(
  input: {
    request: Request;
    instanceId: string;
    question: string;
    today: string;
  },
  applied: AppliedBy = {},
): Promise<AskResponse | null> {
  // A cheap first reading, before anything is loaded: most turns are not corrections.
  const correction = readHeaderCorrection(input.question, input.today);
  if (!correction) return null;

  /*
   * A NEW REQUEST IS NEVER A CORRECTION TO THE LAST FORM. Found in the
   * reference platform's QA: with a form for one employee open, a request for
   * another form was read as a correction and wrote onto the wrong record.
   */
  const intent = detectTemplateIntent(input.question);
  if (intent.kind === "ambiguous") return null;
  if (intent.kind === "explicit" && /\b(?:create|make|start|pull up|new|another|need)\b/i.test(input.question)) return null;

  let authorized: Awaited<ReturnType<typeof authorizeInstance>>;
  try {
    authorized = await authorizeInstance(input.request, input.instanceId, "edit");
  } catch {
    // Not visible, not permitted, or gone: the turn goes on as a normal one.
    return null;
  }
  const { actor, loaded } = authorized;
  const instance = loaded.instance;
  if (intent.kind === "explicit" && intent.templateKey !== instance.templateKey) return null;

  const allowed = new Set<string>(companyFormFor(instance.templateKey)?.chatCorrectableFields ?? []);
  if (allowed.size === 0) return null;

  /*
   * SOMEBODY ELSE IS NOT THIS EMPLOYEE. "Change the date to yesterday for
   * Jordan" with Avery's form open is about another record. Renaming is the one
   * correction that names somebody new on purpose, so it is exempt.
   */
  if (!correction.values.employee_name) {
    const named = extractEmployeeNames(input.question);
    if (named.length > 0 && !named.some((name) => samePersonByName(name, instance.employeeName))) return null;
  }

  const document = parseFormDocument(loaded.version.document);
  const variantKey = instance.variantKey;
  const present = new Set([
    ...fieldsForVariant(document, variantKey).map((field) => field.key),
    ...checkboxGroupsForVariant(document, variantKey).map((group) => group.key),
  ]);
  const values = Object.fromEntries(
    Object.entries(correction.values).filter(
      (entry): entry is [string, string] => allowed.has(entry[0]) && present.has(entry[0]) && Boolean(entry[1]),
    ),
  );
  if (Object.keys(values).length === 0) return null;

  const who = `**${instance.templateName}** for **${instance.employeeName}**`;
  // Finalized: made on a new draft of it by `correctActiveForm`, never here.
  if (instance.status !== "draft") {
    applied.finalized = true;
    return null;
  }

  /*
   * WHAT THE PERSON MAY WRITE, decided before anything is saved — the same
   * `enforcePersonEdit` the save applies.
   */
  const accepted = enforcePersonEdit(document, variantKey, { values, checked: {} });
  const keys = Object.keys(accepted.values);
  if (keys.length === 0) return null;

  /*
   * NAME_LINE_COMMA_ENABLED (QA's ruling, 11 Nov 2026): a corrected Employee Name is followed by the account the app
   * drafted — "Isolde Pembrook was late …" becomes "Isolde Pembrooke was late …" — so the header and the Details agree.
   */
  const renamed: Record<string, string> = {};
  const newName = accepted.values.employee_name;
  if (nameLineCommaEnabled() && newName && instance.employeeName) {
    const { renamedInAccount } = await import("./name-correction-words");
    for (const row of loaded.values) {
      if (row.filledBy !== "ai" || row.fieldKey === "employee_name" || !(row.value ?? "").trim()) continue;
      const out = renamedInAccount(row.value!, instance.employeeName, newName);
      if (out) renamed[row.fieldKey] = out;
    }
  }
  const renamedProvenance = Object.fromEntries(Object.keys(renamed).map((key) => [key, { source: "name_correction" }]));

  // FORM_EDIT_SINGLE_WRITER_ENABLED: through the one writer (`lib/forms/form-write.ts`).
  const writer = formEditSingleWriterEnabled()
    ? await (await import("./form-write")).correctionWrite({
        instanceId: input.instanceId,
        loaded,
        stated: { values: accepted.values, checked: {} },
        ...(Object.keys(renamed).length > 0 ? { assistant: { values: renamed, provenance: renamedProvenance } } : {}),
        actorId: actor.id,
        said: input.question,
        today: input.today,
        // The header reader's own reading of her words (QA, #410).
        readerValues: Object.values(correction.values).filter((value): value is string => typeof value === "string"),
      })
    : null;
  const saved = formEditSingleWriterEnabled() && writer ? writer : await saveInstanceValues(input.instanceId, { values: { ...accepted.values, ...renamed }, checked: {} }, actor.id);
  const refused = new Set(saved.rejected.map((entry) => entry.key));
  const written = keys.filter((key) => !refused.has(key));
  if (written.length === 0) {
    const unchanged = writer?.nothingChanged;
    if (!unchanged) return null;
    applied.unchanged = true;
    applied.reads = (clause) => readHeaderCorrection(clause, input.today) !== null;
    return reply(unchanged);
  }

  const described = written.map((key) => {
    const field = fieldsForVariant(document, variantKey).find((entry) => entry.key === key);
    const value = accepted.values[key] ?? "";
    return `${field?.label ?? key} → ${field?.input === "date" ? displayDate(value, document.style) : value}`;
  });

  const lines = [`Updated the ${who}: ${described.join("; ")}.`];
  /*
   * A drafted paragraph that names the old value is not rewritten here — the
   * reference platform only rewrites paragraphs for its own field readers —
   * so the manager is told to give it a read.
   */
  const drafted = loaded.values.some(
    (row) => row.filledBy === "ai" && (row.value ?? "").trim() !== "" && !written.includes(row.fieldKey) && !(row.fieldKey in renamed),
  );
  if (drafted && written.includes("employee_name")) {
    lines.push("", "The drafted text was written before this change — give it a quick read to make sure it still names the right person.");
  }
  applied.reads = (clause) => readHeaderCorrection(clause, input.today) !== null;

  return { ...reply(lines.join("\n")), formUpdate: { instanceId: input.instanceId, updated: written } };
}


/**
 * ============================================================================
 * A CORRECTION TO THE ACTIVE FORM, IN ORDER
 * ============================================================================
 *
 * The reference platform's form readers come first and are unchanged: the
 * Demotion and Transfer lines, the Resignation/Exit answers and the Corrective
 * Action's payroll question. Only when none of them reads the turn as a
 * correction does the header reader look at it — "change the date to
 * yesterday", "her name is actually Jane Doe-Smith" — which works on every
 * form whose registry entry lists the header line as chat-correctable.
 */
export async function correctActiveForm(input: {
  request: Request;
  instanceId: string;
  question: string;
  today: string;
  /**
   * The conversation so far — read only for the last assistant turn, so a
   * bare "no" that answers Ask Bubbles' own payroll question is read as that
   * answer rather than asked for again.
   */
  history?: readonly { role: string; content: string; error?: unknown }[];
}): Promise<AskResponse | null> {
  const { statements, questions } = separateQuestions(input.question);
  if (!statements) return null;
  const lastAssistant =
    [...(input.history ?? [])].reverse().find((turn) => turn.role === "assistant" && !turn.error)?.content ?? "";
  const attempt = async (question: string) => {
    const applied: AppliedBy = {};
    const response =
      (await correctFromFormReaders({ ...input, question, message: statements, lastAssistant }, applied)) ??
      (await correctHeaderLines({ ...input, question }, applied));
    return { response, applied };
  };

  /*
   * ==========================================================================
   * A CORRECTION TO A FINALIZED FORM OPENS A NEW DRAFT OF IT
   * ==========================================================================
   *
   * Ported from the reference platform: this used to answer "it is finalized,
   * create a revision" and change nothing. Now the readers say the turn is a
   * correction to a finalized form, the draft is opened (or the open one
   * found), and the WHOLE correction — leftovers note included — is made on it.
   * The finalized record is never written.
   */
  const onNewDraft = () =>
    changeOnEditableDraft(input.request, input.instanceId, (draftId) =>
      correctActiveForm({ ...input, instanceId: draftId }),
    );

  let { response, applied } = await attempt(statements);
  if (applied.finalized) return onNewDraft();
  /*
   * A DATE ON AN OPEN CORRECTIVE ACTION THE READERS ABOVE DID NOT TAKE (owner
   * decision, 22 Oct 2026): "the meeting was actually on 10-19-26", a prior
   * action's date. The form's own readers own the Date line ("change the date
   * to 10-2-26"); the CA's reader (`ca-chat-corrections.ts`) answers what they
   * leave, and is null for anything else.
   */
  if (!response) {
    const caCorrection = await correctCaFromChat({ ...input, question: statements, lastAssistant });
    if (caCorrection) return caCorrection;
  }
  /*
   * The level, prior coaching, payroll and policy said after Create (QA, 22
   * Oct 2026, round 3) — what the readers above leave, nothing they take.
   */
  if (!response) {
    response = await correctCorrectiveActionFacts({ ...input, question: statements, message: statements }, applied);
    if (applied.finalized) return onNewDraft();
  }
  /*
   * "Change her new location to salon 24 and rewrite the reason …" reads as
   * nothing whole. Its explicit correction clauses are read alone — never a
   * clause without a correction verb, so a request that is all revision
   * ("rewrite the reason to say she starts at salon 24") still goes to the
   * revision path untouched.
   */
  if (!response) {
    const clauses = clausesOf(statements);
    const explicit = clauses.filter((clause) => CORRECTION_VERB.test(clause));
    if (explicit.length === 0 || explicit.length === clauses.length) return null;
    ({ response, applied } = await attempt(explicit.join(". ")));
    if (applied.finalized) return onNewDraft();
  }
  if (!response) return null;
  // Nothing was changed: there is no "rest" to speak of.
  if (!response.formUpdate && !applied.unchanged) return response;

  const leftovers = [...unreadInstructions(statements, applied.reads ?? (() => false)), ...questions];
  if (leftovers.length === 0) return response;
  return { ...response, content: `${response.content}\n\n${leftoverNote(leftovers)}` };
}

/*
 * ============================================================================
 * THE OPEN CORRECTIVE ACTION FORM, TOLD ONE MORE OF ITS FACTS
 * ============================================================================
 *
 * QA, 22 Oct 2026. With the form already created, "prior coaching JBA Policy
 * Manual 7-29-26", "she also had a verbal ca on 9-1-26", "first time, no prior
 * coaching" and "it happened on 10/19/26" changed nothing: none says "change",
 * so no reader above took it, and the manager had to type it onto the form.
 * Each is a fact this form records, stated on its own, and it now goes onto
 * the open draft:
 *
 *   an earlier step and its date   added to Prior Actions, as the drafting
 *                                  route writes it — never a line already
 *                                  there, and nothing on the list removed
 *   "first time", "no prior …"     "None — first occurrence", only where
 *                                  Prior Actions is empty
 *
 * The DATE is not taken here: a date correction goes through the form-date
 * reader above (`correctFromFormReaders`), which also moves the old day in the
 * paragraphs Ask Bubbles drafted, so the form never states two dates.
 *
 * Read only from the manager's statement; a question is answered as before.
 */
const NO_HISTORY =
  /\b(?:first\s+(?:time|offen[cs]e|occurrence|one)|no\s+(?:prior|previous|past|earlier)\b|no\s+(?:coaching|warnings?|write[- ]?ups?|corrective\s+actions?)\b|nothing\s+(?:on\s+file|prior|before))/i;

const PRIOR_ACTIONS_KEY = "prior_actions";

/** The step and the signed date a Prior Actions line names, for telling a repeat. */
function priorLineKey(line: string): string {
  const step = line.split(" — ")[0]!.trim().toLowerCase();
  // PRIOR_ACTIONS_NO_SIGNED_ENABLED: the date of "— signed <date>", "— finalized <date>" or "— <date>".
  const date = priorActionsNoSignedEnabled() ? priorLineDate(line) : (/signed\s+(\d{2}\/\d{2}\/\d{4})/i.exec(line)?.[1] ?? "");
  return `${step}|${date}`;
}

async function correctCorrectiveActionFacts(
  input: { request: Request; instanceId: string; question: string; today: string; message?: string },
  applied: AppliedBy = {},
): Promise<AskResponse | null> {
  const text = input.question;
  if (isQuestion(text)) return null;
  const whole = input.message ?? text;
  const priorLines = statedPriorActions(text, input.today);
  const firstTime = priorLines.length === 0 && NO_HISTORY.test(text);
  if (priorLines.length === 0 && !firstTime) return null;

  let authorized: Awaited<ReturnType<typeof authorizeInstance>>;
  try {
    authorized = await authorizeInstance(input.request, input.instanceId, "edit");
  } catch {
    return null;
  }
  const { actor, loaded } = authorized;
  const document = parseFormDocument(loaded.version.document);
  const variantKey = loaded.instance.variantKey;
  const keys = new Set(fieldsForVariant(document, variantKey).map((field) => field.key));
  const isCorrectiveAction =
    keys.has(PRIOR_ACTIONS_KEY) && checkboxGroupsForVariant(document, variantKey).some((group) => group.key === WARNING_TYPE_KEY);
  if (!isCorrectiveAction) return null;

  // A request for a form, or a turn about somebody else, is left to the ordinary flow.
  const intent = detectTemplateIntent(whole);
  if (intent.kind === "ambiguous" || (intent.kind === "corrective_action" && intent.requestedCreation)) return null;
  if (intent.kind === "explicit" && (intent.templateKey !== loaded.instance.templateKey || /\b(?:create|start|pull up|new|another)\b|\bmake\s+(?:a|an)\b|\bneed\s+(?:a|an)\b/i.test(whole))) {
    return null;
  }
  const named = extractEmployeeNames(whole);
  if (named.length > 0 && !named.some((name) => samePersonByName(name, loaded.instance.employeeName))) return null;
  if (aboutSomebodyElse(whole, loaded.instance.employeeName)) return null;

  if (loaded.instance.status !== "draft") {
    applied.finalized = true;
    return null;
  }

  const values: Record<string, string> = {};
  const notes: string[] = [];
  const existing = (loaded.values.find((row) => row.fieldKey === PRIOR_ACTIONS_KEY)?.value ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  // "N/A" (ALL_FIELDS_REQUIRED_ENABLED, written at send for approval) says no history, as "None — first occurrence" does.
  const kept = existing.filter((line) => line !== NO_PRIOR_ACTION && !isNoHistoryLine(line));
  const added = priorLines.filter((line) => !kept.some((have) => priorLineKey(have) === priorLineKey(line)));
  if (added.length > 0) values[PRIOR_ACTIONS_KEY] = [...kept, ...added].join("\n");
  if (firstTime) {
    if (kept.length === 0 && existing[0] !== NO_PRIOR_ACTION) values[PRIOR_ACTIONS_KEY] = NO_PRIOR_ACTION;
    else if (kept.length > 0) notes.push(`Prior Actions already lists ${kept.length === 1 ? "an earlier step" : "earlier steps"}, so I left it as it is — change it on the form if that list is wrong.`);
  }
  const submitted = { values, checked: {} as Record<string, string[]> };
  if (Object.keys(values).length === 0) {
    return notes.length > 0 ? reply(notes.join("\n\n")) : null;
  }
  const accepted = enforcePersonEdit(document, variantKey, submitted);
  const refused = new Set(accepted.rejected.map((entry) => entry.key));
  // FORM_EDIT_SINGLE_WRITER_ENABLED: through the one writer, Prior Actions united line by line (`lib/forms/form-write.ts`).
  const writer = formEditSingleWriterEnabled()
    ? await (await import("./form-write")).correctionWrite({
        instanceId: input.instanceId,
        loaded,
        stated: { values: accepted.values, checked: {} },
        actorId: actor.id,
        said: text,
        today: input.today,
        // The prior-action reader's own lines (QA, #410).
        readerValues: priorLines,
      })
    : null;
  const saved = formEditSingleWriterEnabled() && writer ? writer : await saveInstanceValues(input.instanceId, { values: accepted.values, checked: {} }, actor.id);
  const refusedOnSave = new Set(saved.rejected.map((entry) => entry.key));
  const written = Object.keys(values).filter((key) => !refused.has(key) && !refusedOnSave.has(key));
  if (written.length === 0) {
    const unchanged = writer?.nothingChanged;
    if (!unchanged) return null;
    applied.unchanged = true;
    applied.reads = (clause) => statedPriorActions(clause, input.today).length > 0 || NO_HISTORY.test(clause);
    return reply([unchanged, ...notes.map((note) => `\n${note}`)].join("\n"));
  }

  const who = `**${loaded.instance.templateName}** for **${loaded.instance.employeeName}**`;
  const label = (key: string) => fieldsForVariant(document, variantKey).find((field) => field.key === key)?.label ?? key;
  const described = written.map((key) =>
    key === PRIOR_ACTIONS_KEY
      ? added.length > 0
        ? `${label(key)} → added ${added.map((line) => `"${line}"`).join(", ")}`
        : `${label(key)} → ${NO_PRIOR_ACTION}`
      : `${label(key)} → ${fieldsForVariant(document, variantKey).find((field) => field.key === key)?.input === "date" ? displayDate(values[key]!, document.style) : values[key]}`,
  );
  applied.reads = (clause) =>
    statedPriorActions(clause, input.today).length > 0 || NO_HISTORY.test(clause);
  return {
    ...reply([`Updated the ${who}: ${described.join("; ")}.`, ...notes.map((note) => `\n${note}`)].join("\n")),
    formUpdate: { instanceId: input.instanceId, updated: written },
  };
}

/** The question a date correction that names no single day is answered with. Nothing is changed. */
function whichDateQuestion(instance: { templateName: string; employeeName: string }, offered: readonly string[]): string {
  const who = `**${instance.templateName}** for **${instance.employeeName}**`;
  const spelled = offered.map((iso) => resolveFormDate(iso)?.long ?? iso);
  return spelled.length > 1
    ? `Which date should the ${who} have — ${spelled.slice(0, -1).join(", ")} or ${spelled.at(-1)}? I haven't changed it.`
    : `What date should the ${who} have? I haven't changed it — tell me the day, for example "change the date to 10-19-26".`;
}

function reply(content: string): AskResponse {
  return { content, citations: [], coverage: "not_applicable" };
}

/**
 * "New Location → Salon 24", "Type of Demotion → Voluntary", in the form's own
 * labels. A yes/no the exit form states as a Details line is described in
 * that line's own sentence — "Salon Key Returned → Salon key was returned." —
 * so the chat says what the page now says. A group cleared by the correction
 * is named as unticked, or left out when nothing was ticked there.
 */
function describe(
  document: FormDocument,
  variantKey: string | null,
  key: string,
  submitted: { values: Record<string, string>; checked: Record<string, string[]> },
  ticks: { before: Record<string, string[]>; after: Record<string, string[]> },
): string | null {
  const field = fieldsForVariant(document, variantKey).find((entry) => entry.key === key);
  if (field) {
    const value = submitted.values[key] ?? "";
    return `${field.label} → ${field.input === "date" ? displayDate(value, document.style) : value}`;
  }
  const statement = blocksForVariant(document, variantKey)
    .flatMap((block) => (block.kind === "answer_statements" ? block.lines : []))
    .find((line) => line.parts.some((part) => part.key === key));
  if (statement) {
    const sentence = answerStatementText(statement, ticks.after);
    if (sentence) return `${statement.label} → ${sentence}`;
  }
  const group = checkboxGroupsForVariant(document, variantKey).find((entry) => entry.key === key);
  const label = (option: string) => group?.options.find((entry) => entry.key === option)?.label ?? option;
  if ((submitted.checked[key] ?? []).length === 0) {
    const was = ticks.before[key] ?? [];
    return was.length > 0 ? `Unticked ${was.map(label).join(", ")}` : null;
  }
  const options = (submitted.checked[key] ?? []).map(label).join(", ");
  /*
   * A group printed under a section heading — the Corrective Action Form's
   * Type of Warning — is described by that heading, and a box the correction
   * unticked is named, so "Written Warning" visibly went.
   */
  const heading = group?.label || (key === WARNING_TYPE_KEY ? sectionHeading(document, variantKey, key) : null);
  const unticked = (ticks.before[key] ?? []).filter((option) => !(submitted.checked[key] ?? []).includes(option));
  if (heading && key === WARNING_TYPE_KEY && unticked.length > 0) {
    return `${heading} → ${options} (${unticked.map(label).join(", ")} unticked)`;
  }
  // The separation boxes have no question of their own; the ticked box says it all.
  return heading ? `${heading} → ${options}` : `Ticked ${options}`;
}

/** The section heading a group is printed under, where it has no label of its own. */
function sectionHeading(document: FormDocument, variantKey: string | null, key: string): string | null {
  let heading: string | null = null;
  for (const block of blocksForVariant(document, variantKey)) {
    if (block.kind === "section") heading = block.label;
    if (block.kind === "checkbox_group" && block.key === key) return heading;
  }
  return null;
}

/**
 * ============================================================================
 * TWO FORMS FROM ONE MESSAGE, AND A CORRECTION THAT NAMES NEITHER
 * ============================================================================
 *
 * "Coaching form for Avery and a CA for Jordan" can leave two drafts open at
 * once. "Change the date to yesterday" is then a correction to ONE of them,
 * and which is not something to guess: the wrong employee's record would be
 * changed. Nor may it be dropped. So it is answered with the question, naming
 * the forms the manager can actually edit, and nothing is changed until they
 * say whose. A correction that names the person is routed by the browser to
 * that form (`activeFormInstanceFor`) and never reaches this.
 *
 * Every id is re-authorized for "edit" — a forged one is simply not named.
 */
export async function askWhichFormToCorrect(input: {
  request: Request;
  instanceIds: readonly string[];
  question: string;
}): Promise<AskResponse | null> {
  const { statements } = separateQuestions(input.question);
  if (!statements || !INSTRUCTION.test(statements)) return null;
  if (detectTemplateIntent(statements).kind !== "none") return null;

  const forms: string[] = [];
  for (const instanceId of input.instanceIds.slice(0, 6)) {
    try {
      const { loaded } = await authorizeInstance(input.request, instanceId, "edit");
      forms.push(
        `**${loaded.instance.templateName}**${loaded.instance.employeeName ? ` for **${loaded.instance.employeeName}**` : ""}`,
      );
    } catch {
      // Not visible to this person: not offered.
    }
  }
  if (forms.length < 2) return null;
  return {
    content: `You have ${forms.length === 2 ? "two" : String(forms.length)} forms open from that message — ${forms.slice(0, -1).join(", ")} or ${forms[forms.length - 1]}. Which one should I change? Say it again with the person's name, and I'll change only that form. Nothing has been changed yet.`,
    citations: [],
    coverage: "not_applicable",
  };
}
