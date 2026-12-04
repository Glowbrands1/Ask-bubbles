import type { TemplateSeed } from "@/lib/forms/catalog";
import { TEMPLATE_SEEDS } from "@/lib/forms/library";

export { COMPANY_FORM_CATEGORIES } from "./categories";


/**
 * ============================================================================
 * BUFF CITY SOAP — FORMS REGISTRY (COMPANY CONFIGURATION)
 * ============================================================================
 *
 * THE CATALOG IS THE MIGRATED HR LIBRARY, PLUS THE OFFER LETTERS. The seventeen
 * migrated templates — coaching,
 * follow-up coaching, corrective action, policy review, the six EPP templates,
 * demotion, position transfer, resignation/exit and the four hiring forms —
 * are the reference platform's current published versions, carried over with
 * only the approved branding changes (`src/lib/forms/library.ts` and the
 * exit, employment-change and hiring libraries beside it). Chat intent, inline
 * drafting, the chooser and revision follow those forms' own rules, ported
 * unchanged (`template-intent.ts`, `inline-draft.ts`, `chooser.ts`,
 * `revision.ts`).
 *
 * What this registry adds per form:
 *
 *   chatCorrectableFields
 *                   the header lines a manager may correct by saying so in
 *                   chat after the draft exists ("change the date to
 *                   yesterday", "her name is actually Jane Doe-Smith"). Saved
 *                   as the manager's own edit. Read only when the form's own
 *                   correction readers found nothing in the turn.
 *   formDateIsIncidentDate
 *                   the form's Date is the day of what it records, so a date
 *                   corrected in chat also moves that day in the narrative
 *                   paragraphs Ask Bubbles drafted (never a paragraph a person
 *                   wrote). Only the Corrective Action Form, today.
 *   status          "placeholder" forms are labelled as such everywhere.
 *
 * The original placeholder, "Team Member Check-In (Example)", is no longer
 * seeded; it is retired (switched off, never deleted) through
 * `RETIRED_TEMPLATE_KEYS` in `retired.ts`.
 */

export type CompanyFormStatus = "placeholder" | "approved";

/** Header lines the platform knows how to read a chat correction for. */
export type ChatCorrectableField = "employee_name" | "form_date";

export interface CompanyFormDefinition {
  readonly seed: TemplateSeed;
  readonly chatCorrectableFields: readonly ChatCorrectableField[];
  /** The form's Date is the incident's: see `formDateIsIncidentDate` above. */
  readonly formDateIsIncidentDate?: boolean;
  readonly status: CompanyFormStatus;
}

export const COMPANY_FORMS: readonly CompanyFormDefinition[] = TEMPLATE_SEEDS.map((seed): CompanyFormDefinition => ({
  seed,
  /*
   * EVERY FORM'S NAME AND DATE LINES. "Change the date to yesterday" or "her
   * name is actually Jane Doe-Smith", typed after a Coaching or Corrective
   * Action draft exists, used to reach the AI revision path, which rewrites
   * DRAFTED text and has no business re-dating a record. The header reader is
   * deterministic, re-authorised for edit, refuses a finalized form, another
   * person or a new request, and writes only a line the template has and a
   * person may edit (`chat-correction.ts`). A form's own readers (transfer,
   * demotion, exit, payroll) still run first.
   *
   * THE CORRECTIVE ACTION FORM TAKES ITS DATE ONLY. Its chat corrections were
   * limited to the payroll-deduct answer by an explicit decision on the
   * reference platform (its `corrective-action-ca-alias-and-payroll-deduct.md`).
   * The business decided otherwise for the dates (owner decision, 22 Oct 2026,
   * after the QA audit of the District Manager's 21 Oct reports). The CA's own
   * reader (`ca-chat-corrections.ts`) runs first: it tells the incident date,
   * the Date line and a prior action's date apart, rewrites only an account
   * the assistant drafted, records each change, and never writes a finalized
   * form in place. What it does not read — "change the date to yesterday", a
   * date beside a payroll answer, "10-2 or 10-3" — is read here, by the form's
   * own readers (`chat-correction.ts`). Its employee name is still corrected
   * on the form, never from chat.
   */
  chatCorrectableFields: seed.key === "dpoa" ? ["form_date"] : ["employee_name", "form_date"],
  ...(seed.key === "dpoa" ? { formDateIsIncidentDate: true } : {}),
  status: "approved",
}));

export function companyFormFor(key: string): CompanyFormDefinition | undefined {
  return COMPANY_FORMS.find((entry) => entry.seed.key === key);
}
