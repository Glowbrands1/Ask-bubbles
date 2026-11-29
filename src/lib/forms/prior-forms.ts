import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase/server";

import type { FormsActor } from "./access";
import { chatFormsActor, type FormRecordsActor } from "./chat-form-records";
import { instanceListFilterFor, visibleInstances } from "./instance-scope";
import { listInstances } from "./instances";
import {
  classifyPriorForms,
  priorFormsFromRows,
  withHr,
  sameName,
  type PriorFormOnFile,
  type PriorFormsReading,
} from "./prior-forms-lines";
import { privateAwareLimit } from "./private-creators";
import { amPriorWarningsEnabled, priorActionsPolicyEnabled } from "@/lib/config/chat-quality-flags";

export type { PriorFormOnFile, PriorFormsReading } from "./prior-forms-lines";

/**
 * How many forms one read may return. A full page means older forms may be
 * missing, so the reading is "incomplete" and nothing is attached (QA F-11).
 */
const READ_LIMIT = 200;

const NOTHING: PriorFormsReading = { attach: [], possible: [], identity: "none" };

/**
 * ============================================================================
 * THE COACHING AND CORRECTIVE ACTION FORMS ALREADY ON FILE FOR THIS EMPLOYEE
 * ============================================================================
 *
 * Ported from the reference platform (District Manager feedback, 21 Oct 2026): a Corrective
 * Action's history line was filled only from what the manager typed in chat,
 * although the employee's earlier Coaching Form and Verbal CA were sitting in
 * the Form Monitoring, filed through this same app. So the record is read too,
 * and each finalized step becomes a line on the list — read back in chat
 * before the form is created and written onto it when it is drafted.
 *
 * THE SAME VISIBILITY AS THE FORMS REGISTER, AND NOTHING WIDER: the read goes
 * through `instanceListFilterFor` and `visibleInstances`, so a manager sees on
 * the line exactly the forms they could open on the screen.
 *
 * A RECORD, NOT A GUESS. Only FINALIZED forms count — a draft was never
 * signed, and a revised one has been replaced by its revision — and only where
 * the employee's name matches word for word; see `prior-forms-lines.ts`.
 *
 * A NAME IS NOT AN IDENTITY (QA F-11, 22 Oct 2026). What comes back is split
 * by `classifyPriorForms`: `attach` only when the name can mean one person at
 * the form's own store; everything else is `possible`, for the manager to
 * confirm, and is never written onto a form. Never throws: a failed read lists
 * nothing, and the manager's own account stands; `lookUpPriorFormsOnFile` says it failed, so nothing claims "N/A" from
 * it. Nothing on file is changed.
 */
export async function readPriorFormsOnFile(input: {
  actor: FormsActor;
  employeeName: string;
  /** The form being drafted, which is never its own history. */
  excludeInstanceId?: string;
  /** The store on the form being drafted; null when it has none. */
  locationId: string | null;
  /** The form being drafted's own date: anything dated after it is not "previous". */
  before?: string;
}): Promise<PriorFormsReading> {
  const looked = await lookUpPriorFormsOnFile(input);
  return looked.status === "ok" ? looked.reading : NOTHING;
}

/**
 * THE SAME READING, AND WHETHER IT COULD BE READ (audit, 29 Nov 2026). A Forms Register read that fails is not "nothing
 * on file": "N/A" in a frozen Corrective Action's Prior actions is a statement that there is no history, and the level
 * can be chosen from it. `failed` (logged as `prior_forms.read_failed`) is a read that errored; `ok` with nothing
 * attached or possible is the record really holding nothing for this name. A name with no word to search by is `ok`,
 * nothing, as before.
 */
export type PriorFormsLookup = { readonly status: "ok"; readonly reading: PriorFormsReading } | { readonly status: "failed" };

export async function lookUpPriorFormsOnFile(input: {
  actor: FormsActor;
  employeeName: string;
  excludeInstanceId?: string;
  locationId: string | null;
  before?: string;
}): Promise<PriorFormsLookup> {
  const found = await readOnFile(input);
  if (found === "failed") return { status: "failed" };
  return { status: "ok", reading: found ? classifyPriorForms({ ...found, employeeName: input.employeeName, locationId: input.locationId }) : NOTHING };
}

/**
 * Whether a lookup succeeded and found no form on file it would list for this person (`attach`, the lines a draft
 * writes): the only time Finalize writes "N/A". A failed lookup is never "none found".
 */
export function foundNoPriorForms(lookup: PriorFormsLookup): boolean {
  return lookup.status === "ok" && lookup.reading.attach.length === 0;
}

interface OnFile {
  forms: PriorFormOnFile[];
  sameNameLocations: (string | null)[];
  complete: boolean;
}

/** One bounded read under the actor's visibility; null when there is no name to read by, "failed" when the read failed. */
async function readOnFile(input: {
  actor: FormsActor;
  employeeName: string;
  excludeInstanceId?: string;
  before?: string;
}): Promise<OnFile | null | "failed"> {
  const words = input.employeeName
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word.length >= 2);
  if (words.length === 0) return null;
  /* The reader's store list could not be fully read (audit, 29 Nov 2026): the forms on file may be missing some. */
  if (input.actor.visibilityIncomplete === true) {
    console.error(JSON.stringify({ event: "prior_forms.read_failed", level: "error", reason: "visibility_incomplete" }));
    return "failed";
  }

  try {
    // PRIVATE_CREATOR_FORMS: over-read, then trim to the page; off, READ_LIMIT itself.
    const read = await listInstances(privateAwareLimit(READ_LIMIT), {
      ...instanceListFilterFor(input.actor),
      employeeNameWords: words,
    });
    /*
     * AM_PRIOR_WARNINGS_ENABLED (Pau, 31 Oct 2026, "Yes option A"): an
     * Assistant Manager sees only their own forms, so their Corrective Action
     * counted only the warnings they had filed and could be drafted as a first
     * warning. The history is read without that one rule — location scope and
     * every other privacy rule still apply — and a form they could not open
     * shows only its level and date: no location label, nothing else of it.
     */
    const ownOnly = visibleInstances(input.actor, read);
    const visible = amPriorWarningsEnabled() ? visibleInstances(input.actor, read, { assistantOwnFormsRule: false }) : ownOnly;
    const theirs = new Set(ownOnly.map((row) => row.id));
    const rows = visible
      .slice(0, READ_LIMIT)
      .map((row) => (theirs.has(row.id) ? row : { ...row, locationName: null }));

    const correctiveIds = rows
      // Forms still with HR are history too (Pau, 26 Nov 2026; `withHr`).
      .filter((row) => row.templateKey === "dpoa" && (row.status === "finalized" || withHr(row) !== null))
      .map((row) => row.id);
    const warningLevels = new Map<string, string[]>();
    if (correctiveIds.length > 0) {
      const { data, error } = await getSupabaseAdmin()
        .from("form_instance_values")
        .select("instance_id, checked")
        .eq("field_key", "warning_type")
        .in("instance_id", correctiveIds);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) {
        warningLevels.set(
          String(row.instance_id),
          Array.isArray(row.checked) ? (row.checked as string[]) : [],
        );
      }
    }

    /*
     * PRIOR_ACTIONS_POLICY_ENABLED (Pau, 3 Nov 2026): each Corrective Action's
     * "Policy violated" is named on its line. Read only with the flag on; a
     * failed read names no policy and the lines read as before.
     */
    const policies = new Map<string, string>();
    if (priorActionsPolicyEnabled() && correctiveIds.length > 0) {
      const { data, error } = await getSupabaseAdmin()
        .from("form_instance_values")
        .select("instance_id, value")
        .eq("field_key", "policy_violated")
        .in("instance_id", correctiveIds);
      if (!error) {
        for (const row of data ?? []) {
          if (typeof row.value === "string" && row.value.trim()) policies.set(String(row.instance_id), row.value);
        }
      }
    }

    const forms = priorFormsFromRows({
      rows,
      employeeName: input.employeeName,
      excludeInstanceId: input.excludeInstanceId,
      before: input.before,
      warningLevels,
      policies,
    });
    return {
      forms,
      sameNameLocations: rows
        .filter((row) => row.id !== input.excludeInstanceId && sameName(row.employeeName, input.employeeName))
        .map((row) => row.locationId ?? null),
      /*
       * Complete only when every visible row was used (independent review, 31
       * Oct 2026, item 15b): with the private-creator over-read (4× while the
       * Assistant Manager rule is on) 201–799 matching rows read "complete"
       * though only the newest 200 were used. Off, the read is the page, so
       * this is the same test as before.
       */
      complete: visible.length <= READ_LIMIT && read.length < privateAwareLimit(READ_LIMIT),
    };
  } catch (error) {
    console.error(
      JSON.stringify({ event: "prior_forms.read_failed", level: "error", reason: error instanceof Error ? error.message : String(error) }),
    );
    return "failed";
  }
}

/**
 * The same reading for a chat turn, under the caller's Forms Register
 * visibility. Nothing when they may not read it or the read fails — the
 * manager's own account then stands alone.
 *
 * `locationId` is the store on the proposal — the same input the draft route
 * classifies with, so the chat promises exactly the lines the draft will write
 * (QA F-11 follow-up). Without one, nothing is verified yet: every same-name
 * form is a possible match until the form has a store.
 */
export async function priorFormsReadingForChat(
  actor: FormRecordsActor,
  employeeName: string,
  locationId?: string | null,
): Promise<PriorFormsReading> {
  try {
    const formsActor = await chatFormsActor(actor);
    if (!formsActor) return NOTHING;
    // A failed read (logged) promises nothing; the draft route reads again at Create and never writes "N/A" from it.
    const found = await readOnFile({ actor: formsActor, employeeName });
    if (!found || found === "failed") return NOTHING;
    return classifyPriorForms({ ...found, employeeName, locationId: locationId ?? null });
  } catch {
    return NOTHING;
  }
}

/**
 * The lines the chat may promise to put on the form: only those whose identity
 * is established. Possible matches are not among them (QA F-11).
 */
export async function priorFormsForChat(
  actor: FormRecordsActor,
  employeeName: string,
  locationId: string | null = null,
): Promise<PriorFormOnFile[]> {
  return [...(await priorFormsReadingForChat(actor, employeeName, locationId)).attach];
}
