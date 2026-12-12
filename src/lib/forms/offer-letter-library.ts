import { FORM_LETTERHEAD_BRAND_NAME, FORM_LETTER_ADDRESS_FOOTER } from "@/config/company/forms/letterhead";
import { offerStoreCheckEarlyEnabled } from "@/lib/config/chat-quality-flags";
import { ROLE_LABEL, ROLES } from "@/lib/permissions";
import { parseStoreName, resolveStoreText } from "@/lib/stores/resolver";
import type { Role } from "@/types";

import { field, type TemplateSeed } from "./catalog";
import { fieldsForVariant, type FormBlock, type FormDocument, type FormField } from "./document";
import { datesInText } from "./form-date-answer";

/**
 * ============================================================================
 * OFFER LETTERS — ONE TEMPLATE PER ROLE
 * ============================================================================
 *
 * Buff City Soap's offer letters (Pau, 4 Dec 2026), read from the Assistant
 * Manager and General Manager samples. Two documents, not one with a blank
 * role: the opening, the bonus line and the hours sentence are not the same
 * document, and folding them would lose the wording each one prints.
 *
 * EVERY PERSON-SPECIFIC VALUE IS A FIELD. The samples named a candidate, a
 * store, a supervisor's title, a signer and a set of numbers. None of that is in the
 * template. What a role always starts from — the position, the bonus program,
 * the hours, the discount line, the entity — is a default the manager edits
 * before the letter is sent. Pay, dates, names, the phone and any allowance
 * start blank.
 *
 * WHAT STAYS WORD FOR WORD. The benefits list, the acceptance paragraph and
 * the signature block. They are paragraphs and a signature row, not fields,
 * so a draft cannot drift them. The printed letter (`composeOfferLetter`)
 * uses the same constants, so the screen and the PDF cannot disagree.
 *
 * WHO APPROVES. `create_hiring_form`, which is not the coaching exemption, so
 * Finalize and send for approval waits for HR (Colene, on the approver list).
 * A draft that has not been sent is private to its creator; HR and an
 * administrator can still open it, which is what the employee search reads.
 */

export const ASSISTANT_MANAGER_OFFER_KEY = "offer-letter-assistant-manager";
export const GENERAL_MANAGER_OFFER_KEY = "offer-letter-general-manager";

export const OFFER_LETTER_TEMPLATE_KEYS: ReadonlySet<string> = new Set([
  ASSISTANT_MANAGER_OFFER_KEY,
  GENERAL_MANAGER_OFFER_KEY,
]);

/**
 * The Offer Letter shortcut's two roles. Each phrase is what chat already
 * reads as that template (`template-intent.ts`), so choosing a role opens it.
 */
export const OFFER_LETTER_ROLES = [
  { label: "Assistant Manager", phrase: "Create an Assistant Manager offer letter." },
  { label: "General Manager", phrase: "Create a General Manager offer letter." },
] as const;

export type OfferLetterRole = "assistant-manager" | "general-manager";

/** The legal entity the samples open with. Editable: a letter can name another entity. */
export const OFFER_ENTITY_DEFAULT = "Midwest Soap Makers LLC. dba Buff City Soap";

/**
 * The acceptance, word for word from both samples. The entity here is the
 * legal wording, not the editable entity line at the top of the letter.
 */
export const OFFER_ACCEPTANCE =
  "I hereby accept Midwest Soap Makers LLC employment offer as described in this letter. I understand that my acceptance of this offer does not constitute an employment contract and that my employment with Midwest Soap Makers LLC may be terminated, either by my employer or myself at any time, for any reason, with or without notice.";

/** The benefits list, word for word, including the en dash in the paid-time-off line. */
export const OFFER_BENEFIT_LINES = [
  "- Health, Dental, and Vision Insurance - Per corporate insurance policies.",
  "- Participation in a 401K - Per corporate policies.",
  "- Paid time off – Accrual per corporate policies.",
  "- Life Insurance provided by company.",
] as const;

export const OFFER_CLOSING =
  "We are pleased to offer you the above-mentioned position and hope that you will find your employment with us to be a rewarding experience. If you have any questions, please call me at";

const ALLOWANCE_HELP = "Write the line as it should appear, or N/A if it does not apply.";

/*
 * WHO IS OFFERED A CELL PHONE ALLOWANCE (HR, 12 Dec 2026): "Assistant Salon Directors for STC and Assistant Store
 * Managers for BCS are NOT entitled to cell phone reimbursements so please update the offer letters accordingly." The
 * Assistant Manager letter has no allowance field, so the form and the chat never ask for one, and the printed letter
 * never carries one, even from a draft started on an earlier revision that stored a value. The General Manager letter
 * keeps the field.
 */
export function offerCarriesCellPhoneAllowance(role: OfferLetterRole): boolean {
  return role === "general-manager";
}

function managerLine(
  key: string,
  label: string,
  input: FormField["input"] = "text",
  extra: Partial<FormField> = {},
): FormField {
  return field(key, label, "manager", input, { required: true, ...extra });
}

function offerDocument(role: OfferLetterRole): FormDocument {
  const generalManager = role === "general-manager";
  const blocks: FormBlock[] = [
    { kind: "letterhead", brand: FORM_LETTERHEAD_BRAND_NAME, title: "Offer of Employment" },
    {
      kind: "note",
      text: "Edit every line before you send this for approval. Offer numbers, compensation bullets and dates stay editable until then. Benefits, the acceptance paragraph and the signature lines are the letter's own wording.",
    },
    { kind: "section", label: "The offer" },
    {
      kind: "field_row",
      fields: [
        field("form_date", "Letter date", "system", "date", {
          required: true,
          help: "The date printed at the top of the letter.",
        }),
        field("employee_name", "Candidate name", "system", "text", {
          required: true,
          help: "How the letter addresses them. A first name or the full name, whichever this letter uses.",
        }),
      ],
    },
    {
      kind: "field",
      field: managerLine("entity_line", "Entity", "text", {
        defaultValue: OFFER_ENTITY_DEFAULT,
        help: "The company the offer is made on behalf of.",
      }),
    },
    {
      kind: "field_row",
      fields: [
        managerLine("position", "Position", "text", {
          defaultValue: generalManager ? "full-time General Manager" : "full-time Assistant Manager",
        }),
        field("location", "Location", "system", "text", {
          required: true,
          help: "The store. The letter prints its state, then the place, then the word location. The state comes from the store record.",
        }),
      ],
    },
    {
      kind: "field",
      field: managerLine("supervisor_title", "Reports to", "text", {
        help: "The position title only. The letter prints \"reports to the\" and this title. It does not name a person.",
      }),
    },
    {
      kind: "field",
      field: managerLine("start_date", "Benefits and compensation start date", "date", {
        help: "The proposed start date of the benefits and compensation.",
      }),
    },

    { kind: "section", label: "Compensation" },
    {
      kind: "field",
      field: managerLine("pay_line", generalManager ? "Annual salary" : "Hourly pay", "text", {
        help: generalManager
          ? "The salary bullet, as it should read. For example: Annual Salary of $ 00,000."
          : "The hourly bullet, as it should read. For example: $00.00 per hour.",
      }),
    },
    {
      kind: "field",
      field: managerLine("bonus_program", "Bonus program", "long_text", {
        defaultValue: generalManager
          ? "Participation in the General Manager Store Bonus Program"
          : "Participation in the Assistant Manager Store Bonus Program",
        help: generalManager
          ? "The bonus bullet, without the location or the effective date. Those are the next two lines."
          : "The bonus bullet, without the effective date. The date is the next line.",
      }),
    },
    ...(generalManager
      ? [
          {
            kind: "field" as const,
            field: managerLine("bonus_location", "Bonus location", "text", {
              help: "The store on the bonus line. The letter prints its state, then the place, then the word location.",
            }),
          },
        ]
      : []),
    {
      kind: "field",
      field: managerLine("bonus_effective_date", "Bonus effective date", "date"),
    },
    ...(offerCarriesCellPhoneAllowance(role)
      ? [
          {
            kind: "field" as const,
            field: managerLine("cell_phone_allowance", "Cell phone allowance", "text", { help: ALLOWANCE_HELP }),
          },
        ]
      : []),
    {
      kind: "field",
      field: managerLine("discount_line", "Employee discount", "text", {
        defaultValue: generalManager
          ? "Exclusive employee discounts within JB & Associates locations"
          : "Exclusive employee discounts within JB & Associates Locations",
      }),
    },

    { kind: "section", label: "Benefits" },
    { kind: "paragraph", text: "Benefits:" },
    ...OFFER_BENEFIT_LINES.map((text): FormBlock => ({ kind: "paragraph", text })),

    { kind: "section", label: "Hours" },
    {
      kind: "field_row",
      fields: [
        managerLine("min_weekly_hours", "Minimum hours per week", "text", {
          defaultValue: generalManager ? "45" : "30",
        }),
        managerLine("peak_weekly_hours", "Peak-season hours per week", "text", {
          defaultValue: generalManager ? "45+" : "35-40",
        }),
      ],
    },
    {
      kind: "field",
      field: managerLine("peak_season", "Peak season", "text", {
        defaultValue: "November 1- December 31",
      }),
    },

    { kind: "section", label: "Closing" },
    {
      kind: "field_row",
      fields: [
        managerLine("signer_name", "Signer name", "text", {
          help: "The person who creates the letter. The letter prints their name. It is not the supervisor.",
        }),
        managerLine("signer_title", "Signer title", "text", {
          help: "The title of the person who creates the letter, from their role.",
        }),
      ],
    },
    {
      kind: "field",
      field: managerLine("signer_phone", "Signer phone", "text", {
        help: "The number in \"please call me at\".",
      }),
    },
    { kind: "paragraph", text: `${OFFER_CLOSING} the signer phone above.` },

    { kind: "section", label: "Acceptance" },
    { kind: "acknowledgement", text: OFFER_ACCEPTANCE },
    { kind: "signature_row", label: "Signature", dateLabel: "Date" },
  ];

  return {
    paper: "letter",
    style: {
      letterhead: "centered",
      headingStyle: "rule",
      signatureLayout: "ruled",
      dateFormat: "us",
      /*
       * The address in the JB & Associates footer band. The PDF draws that
       * letterhead; this is the wording on it.
       */
      addressFooter: FORM_LETTER_ADDRESS_FOOTER,
      compose: "offer-letter",
      offerRole: role,
      requireAllFields: true,
    },
    blocks,
  };
}

export function assistantManagerOfferDocument(): FormDocument {
  return offerDocument("assistant-manager");
}

export function generalManagerOfferDocument(): FormDocument {
  return offerDocument("general-manager");
}

/* ------------------------------------------------------------ the seeds --- */

function offerSeed(role: OfferLetterRole): TemplateSeed {
  const generalManager = role === "general-manager";
  return {
    key: generalManager ? GENERAL_MANAGER_OFFER_KEY : ASSISTANT_MANAGER_OFFER_KEY,
    name: generalManager ? "General Manager Offer Letter" : "Assistant Manager Offer Letter",
    shortName: generalManager ? "GM Offer Letter" : "AM Offer Letter",
    description: generalManager
      ? "The full-time General Manager offer: salary, the store bonus, allowances, hours and the acceptance."
      : "The full-time Assistant Manager offer: hourly pay, the store bonus, the discount, hours and the acceptance.",
    category: "offers",
    layoutFamily: "standard",
    requiredPermission: "create_hiring_form",
    /*
     * 18 and 19: display_order is written only on insert. Position Transfer
     * already holds 17.
     */
    displayOrder: generalManager ? 19 : 18,
    document: offerDocument(role),
    variants: [],
    /*
     * Revision 2 publishes the letterhead, the reports-to line, the General
     * Manager hours, the store's state, and the creator's signature together.
     * Revision 3 (Assistant Manager only) takes the cell phone allowance off
     * that letter (HR, 12 Dec 2026). A production visit to Form Templates
     * installs it over the earlier revision.
     */
    revision: generalManager ? 2 : 3,
    revisionNote: generalManager
      ? "Revision 2 prints the JB & Associates letterhead. The letter reports to a position title, peak-season hours are 45+, each store prints with the state on its record, and the signature is the person who created the letter."
      : "Revision 2 prints the JB & Associates letterhead. The letter reports to a position title, each store prints with the state on its record, and the signature is the person who created the letter. Revision 3 removes the cell phone allowance: Assistant Store Managers are not entitled to cell phone reimbursement.",
    bundledPdfName: generalManager ? "General Manager Offer Letter.pdf" : "Assistant Manager Offer Letter.pdf",
  };
}

export const OFFER_LETTER_TEMPLATE_SEEDS: TemplateSeed[] = [
  offerSeed("assistant-manager"),
  offerSeed("general-manager"),
];

/**
 * Which offer letter a sentence names, when it names one role. Both roles, or
 * neither, is null: the manager picks the template. "Assistant general
 * manager" is not either of these letters.
 */
export function offerLetterTemplateKey(text: string): string | null {
  const q = text.toLowerCase();
  const assistantGeneral = /\bassistant general manager\b/.test(q);
  const assistant = /\bassistant manager\b/.test(q) || /\bagm\b/.test(q);
  const general = !assistantGeneral && (/\bgeneral manager\b/.test(q) || /\bgm\b/.test(q));
  if (assistant && general) return null;
  if (assistant) return ASSISTANT_MANAGER_OFFER_KEY;
  if (general) return GENERAL_MANAGER_OFFER_KEY;
  return null;
}

/**
 * An unsent offer letter is private to its creator. HR and an administrator
 * may still open it (employee search, and approval once it is sent). A filed
 * letter is an ordinary form. `"ordinary"` leaves the usual location rules in
 * charge, which is how the creator keeps the form they just started.
 */
export function offerLetterDraftAccess(
  reader: { id: string; hrApprover?: boolean; admin?: boolean },
  instance: { templateKey: string; status: string; createdBy: string },
): "ordinary" | "allow" | "deny" {
  if (!OFFER_LETTER_TEMPLATE_KEYS.has(instance.templateKey) || instance.status !== "draft") return "ordinary";
  if (reader.id === instance.createdBy) return "ordinary";
  if (reader.hrApprover === true || reader.admin === true) return "allow";
  return "deny";
}

/* ------------------------------------------------------- the printed letter --- */

export interface OfferLetterValues {
  readonly [key: string]: string | undefined;
}

/** A stored ISO date as the samples print one: "October 19, 2026". Anything else is kept. */
export function offerLetterDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return value.trim();
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/*
 * THE PAY BULLET IS WRITTEN AS THE LETTER PRINTS IT (HR, 8 Dec 2026): "The Buff City Soap offer letters should
 * reflect the compensation as $16.00 per hour or $42,000 per year, if you tell Bubbles 16 it doesnt add the $ or per
 * hour". A pay line that is only an amount, with or without "$", "an hour", "/hr", "k" or "per year", is written out:
 * hourly to the cent ("$16.00 per hour"), or a yearly salary with comma separators ("$42,000 per year"). A unit the
 * manager typed decides; otherwise the letter's own pay line does (the Assistant Manager letter is hourly, the General
 * Manager letter a salary), when the amount fits it (hourly under 1,000, a salary 1,000 and over). An amount that does
 * not fit ("42000" on the hourly letter) is unclear: it is kept as typed, and the chat asks which it is, never guesses.
 * A line with any other words is the manager's own wording and is kept as typed.
 */
const HOURLY_UNIT = /^(?:\/\s*(?:hr|hour)|(?:per|an?)\s+(?:hr|hour)|hourly|hr|hour)$/i;
const YEARLY_UNIT = /^(?:\/\s*(?:yr|year)|(?:per|an?)\s+(?:yr|year)|annually|annual|yearly|salary|yr|year)$/i;
const AMOUNT_ONLY = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*(k)?\s*(.*?)\.?$/i;

export type OfferPayReading =
  | { kind: "written"; line: string }
  | { kind: "as_typed" }
  | { kind: "unclear"; amount: string; ask: string };

export function readOfferPay(value: string, letterPay: "hourly" | "salary"): OfferPayReading {
  const found = AMOUNT_ONLY.exec(value.trim());
  if (!found) return { kind: "as_typed" };
  const unit = (found[4] ?? "").trim();
  const hourlySaid = HOURLY_UNIT.test(unit);
  const yearlySaid = YEARLY_UNIT.test(unit);
  if (unit !== "" && !hourlySaid && !yearlySaid) return { kind: "as_typed" };
  const amount = Number(`${found[1]!.replace(/,/g, "")}${found[2] ?? ""}`) * (found[3] ? 1000 : 1);
  if (!Number.isFinite(amount) || amount <= 0) return { kind: "as_typed" };
  const hourly = `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} per hour`;
  const yearly = `$${Math.round(amount).toLocaleString("en-US")} per year`;
  if (hourlySaid) return { kind: "written", line: hourly };
  if (yearlySaid) return { kind: "written", line: yearly };
  if (letterPay === "hourly" && amount < 1000) return { kind: "written", line: hourly };
  if (letterPay === "salary" && amount >= 1000) return { kind: "written", line: yearly };
  const typed = value.trim();
  return { kind: "unclear", amount: typed, ask: `Is ${typed.startsWith("$") ? typed : `$${typed}`} per hour or per year?` };
}

/** The pay bullet as the letter prints it: written out when it reads clearly, else exactly as typed. */
export function offerPayLine(value: string, letterPay: "hourly" | "salary"): string {
  const read = readOfferPay(value, letterPay);
  return read.kind === "written" ? read.line : value;
}

/** Which pay the letter's own pay line is: the General Manager letter is a salary, every other offer letter hourly. */
export function offerLetterPay(document: FormDocument): "hourly" | "salary" {
  return document.style?.offerRole === "general-manager" ? "salary" : "hourly";
}

/** An offer letter's values with the pay bullet written out (`offerPayLine`); any other form's values unchanged. */
export function withOfferPayLine(document: FormDocument, values: Record<string, string>): Record<string, string> {
  if (document.style?.compose !== "offer-letter" || typeof values.pay_line !== "string") return values;
  const written = offerPayLine(values.pay_line, offerLetterPay(document));
  return written === values.pay_line ? values : { ...values, pay_line: written };
}

/** The question for a pay line the chat wrote that reads neither hourly nor yearly, or null. */
export function offerPayQuestion(document: FormDocument, values: Record<string, string>): string | null {
  if (document.style?.compose !== "offer-letter" || typeof values.pay_line !== "string") return null;
  const read = readOfferPay(values.pay_line, offerLetterPay(document));
  return read.kind === "unclear" ? read.ask : null;
}

/*
 * THE LETTER DATE IS THE DAY THE LETTER IS WRITTEN (HR, 8 Dec 2026): "when you enter the effective date (for
 * compensation) it uses that date as the date of the letter". The start date, the bonus effective date and every other
 * date in the manager's words belong to those lines. Only a date the manager gives the letter itself ("letter date
 * 12/1", "date the letter 12/1", "date of the letter is 12/1") is the letter date; otherwise it is today.
 */
const LETTER_DATE_BEFORE = /\b(?:letter\s+date|date\s+(?:of\s+)?the\s+letter|letter\s+(?:should\s+be\s+|is\s+)?dated)(?:\s+(?:is|as|to|of|should\s+be|will\s+be))?\s*[:=-]?\s*$/i;

export function offerLetterDateFromWords(text: string, today: string): string {
  const given = datesInText(text, today).filter((found) => LETTER_DATE_BEFORE.test(text.slice(Math.max(0, found.index - 40), found.index)));
  return given.at(-1)?.iso ?? today;
}

/** An allowance left blank or answered N/A is not a bullet on the letter. */
export function offerAllowanceLine(value: string | undefined): string | null {
  const trimmed = (value ?? "").trim().replace(/^[-\u2022]\s*/, "");
  if (trimmed === "" || /^(n\/a|na|none|not applicable)\.?$/i.test(trimmed)) return null;
  return trimmed;
}

function textOf(values: OfferLetterValues, key: string): string {
  return (values[key] ?? "").trim();
}

/**
 * How a store prints in an offer letter: the state on its record, then the
 * place ("NE Kearney", "NE Omaha (West Dodge Rd)"). A record with no state
 * is an error. The state is never typed in by store.
 */
export function offerStoreLabel(store: { code: string; name: string; state: string | null }): string {
  const state = (store.state ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) {
    throw new Error(
      `Store ${store.code} (${store.name}) has no state on its record. An offer letter will not print a location without one.`,
    );
  }
  const parsed = parseStoreName(store);
  const place = parsed.qualifier ? `${parsed.city} (${parsed.qualifier})` : parsed.city;
  if (!place) {
    throw new Error(`Store ${store.code} (${store.name}) has no place name to print on an offer letter.`);
  }
  return `${state} ${place}`;
}

/** The location and bonus-location lines: both print a store, and both are checked before the PDF. */
export const OFFER_STORE_LINE_KEYS = ["location", "bonus_location"] as const;

/**
 * A store line the letter will not print. Shown when the letter is drafted
 * or the line is typed, before a PDF is drawn. A blank is not an error: the
 * letter asks for the line later. The message asks for a valid store.
 */
export class OfferStoreError extends Error {
  readonly code = "offer_store";
  readonly status = 422;
  constructor(message: string) {
    super(message);
    this.name = "OfferStoreError";
  }
}

function offerStoreQuery(value: string): string {
  return value.trim().replace(/[,\s]+$/, "").replace(/\s+location$/i, "").trim();
}

function shownStoreQuery(trimmed: string): string {
  return trimmed.length > 80 ? `${trimmed.slice(0, 77)}...` : trimmed;
}

/**
 * A bonus location answered "none" or "N/A": the bonus line names no store.
 * A manager's General Manager letter (8 Dec 2026) had "none" there; the early
 * store check would have refused it as "not a Buff City Soap store".
 */
export function offerNoBonusStore(value: string | undefined): boolean {
  return /^(?:n\/?a|none|not applicable|no bonus(?:\s+location)?)\.?$/i.test(offerStoreQuery(value ?? ""));
}

/**
 * Why this text is not one store, or null when it is blank or exactly one
 * store. On the bonus location line, "none" or "N/A" is not an issue either.
 */
export function offerLocationIssue(value: string, key?: string): string | null {
  const trimmed = offerStoreQuery(value);
  if (trimmed === "") return null;
  if (key === "bonus_location" && offerNoBonusStore(trimmed)) return null;
  const shown = shownStoreQuery(trimmed);
  const resolution = resolveStoreText(trimmed);
  if (resolution.kind === "ambiguous") {
    const names = resolution.candidates.map((store) => store.name).join("; ");
    return `"${shown}" matches more than one store (${names}). Enter one store.`;
  }
  if (resolution.kind !== "resolved" || resolution.confirm) {
    return `"${shown}" is not a Buff City Soap store. Enter a valid store.`;
  }
  try {
    offerStoreLabel(resolution.store);
  } catch {
    return `"${shown}" is not a Buff City Soap store. Enter a valid store.`;
  }
  return null;
}

/**
 * The store, then the word "location" ("at our NE Kearney location"). The
 * state is the one on the store record the name resolves to. A blank is
 * still blank, so an unfilled draft can be drawn. Anything else that is
 * not exactly one store is refused, rather than printed with no state.
 */
export function offerLocationName(value: string): string {
  const trimmed = offerStoreQuery(value);
  if (trimmed === "") return "";
  /*
   * OFFER_STORE_CHECK_EARLY_ENABLED: the PDF says what the form already said ("Enter a valid store"), as an
   * OfferStoreError (422). Off, the PDF refuses with the messages it always had.
   */
  if (offerStoreCheckEarlyEnabled()) {
    const issue = offerLocationIssue(trimmed);
    if (issue) throw new OfferStoreError(issue);
  }
  const resolution = resolveStoreText(trimmed);
  if (resolution.kind === "ambiguous") {
    throw new Error(
      `"${trimmed}" matches more than one store (${resolution.candidates.map((store) => store.name).join("; ")}). The offer letter will not pick one.`,
    );
  }
  if (resolution.kind !== "resolved" || resolution.confirm) {
    throw new Error(
      `"${trimmed}" is not a Buff City Soap store with a state. The offer letter will not print a location without one.`,
    );
  }
  return `${offerStoreLabel(resolution.store)} location`;
}

/**
 * Drops a location or bonus location that is not exactly one store. Other
 * fields are kept. A blank line is kept, so a draft can be saved unfinished.
 */
export function refuseUnknownOfferStores(
  compose: string | undefined,
  values: Record<string, string>,
): { values: Record<string, string>; rejected: { key: string; reason: string }[] } {
  if (compose !== "offer-letter") return { values, rejected: [] };
  const rejected: { key: string; reason: string }[] = [];
  const next = { ...values };
  for (const key of OFFER_STORE_LINE_KEYS) {
    if (!(key in next)) continue;
    const issue = offerLocationIssue(next[key] ?? "", key);
    if (!issue) continue;
    delete next[key];
    rejected.push({ key, reason: issue });
  }
  return { values: next, rejected };
}

/** A stored location or bonus location the letter cannot print, if one is filled in. */
export function offerStoredStoreProblem(
  values: readonly { fieldKey: string; value: string | null }[],
): { key: string; message: string } | null {
  for (const key of OFFER_STORE_LINE_KEYS) {
    const row = values.find((entry) => entry.fieldKey === key);
    if (!row) continue;
    const issue = offerLocationIssue(row.value ?? "", key);
    if (issue) return { key, message: issue };
  }
  return null;
}

function isAccountRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

/**
 * The signature is the person who creates the letter: their name, and the
 * title of their role. The reports-to line stays the supervisor's title.
 */
export function offerRequesterSignoff(requester: { name: string; role: string | null | undefined }): {
  signer_name: string;
  signer_title: string;
} {
  const name = requester.name.trim();
  if (!name) {
    throw new Error("The offer letter has no requester. The signature is the person who creates the letter, and that name is missing.");
  }
  const role = requester.role ?? "";
  if (!isAccountRole(role)) {
    throw new Error(
      `The offer letter's requester has no title on their account (role "${role || "missing"}"). The letter will not invent one.`,
    );
  }
  return { signer_name: name, signer_title: ROLE_LABEL[role] };
}

/**
 * The offer letter's own fields that are still blank. A field with a starting
 * value is not asked. The candidate, the store and the letter date are left
 * out once the card already has them. Everything else the template requires
 * and did not fill in is what the chat may ask.
 */
export function offerLetterBlankFields(
  document: FormDocument,
  known: { candidate?: string; hasLocation?: boolean; hasFormDate?: boolean } = {},
): { key: string; label: string }[] {
  if (document.style?.compose !== "offer-letter") return [];
  return fieldsForVariant(document, null).flatMap((entry) => {
    if (entry.defaultValue?.trim()) return [];
    if (entry.key === "employee_name" && known.candidate?.trim()) return [];
    if (entry.key === "location" && known.hasLocation) return [];
    if (entry.key === "form_date" && known.hasFormDate) return [];
    // The signature is the person who creates the letter, written when the form starts.
    if (entry.key === "signer_name" || entry.key === "signer_title") return [];
    return [{ key: entry.key, label: entry.label }];
  });
}

/**
 * One run of the printed letter. The PDF draws these; `composeOfferLetter`
 * is the words, in order, with the page break and the signature line left out.
 */
export type OfferLetterRun =
  | { kind: "gap"; pt: number }
  | { kind: "line"; text: string; face: "body" | "heading" | "bullet" }
  | { kind: "break" }
  | { kind: "signature" };

/**
 * The letter, in the sample's order, from the stored fields. Benefits and the
 * acceptance are the constants above, not a second copy of the wording.
 *
 * The page break is where that role's sample turns the page: the General
 * Manager letter ends page 1 on the hours paragraph, and the Assistant
 * Manager letter carries the closing call onto page 1 and starts page 2 at
 * "Sincerely,".
 */
export function offerLetterRuns(role: OfferLetterRole, values: OfferLetterValues): OfferLetterRun[] {
  const generalManager = role === "general-manager";
  const candidate = textOf(values, "employee_name");
  const entity = textOf(values, "entity_line");
  const position = textOf(values, "position");
  const location = textOf(values, "location");
  const supervisorTitle = textOf(values, "supervisor_title");
  const supervision = `reports to the ${supervisorTitle}`;
  const place = generalManager
    ? `at our ${offerLocationName(location)}, `
    : `in the ${offerLocationName(location)}, `;
  const opening = `On behalf of ${entity}, we are pleased to offer you the position of ${position} ${place}${supervision}. The compensation for this full-time position and benefits are described below. The proposed start date of the following benefits and compensation is ${offerLetterDate(textOf(values, "start_date"))}.`;

  const bonusDate = offerLetterDate(textOf(values, "bonus_effective_date"));
  const bonusStore = textOf(values, "bonus_location");
  // OFFER_STORE_CHECK_EARLY_ENABLED: a bonus location of "none" or "N/A" prints the bonus line with no store.
  const bonus = generalManager
    ? offerStoreCheckEarlyEnabled() && offerNoBonusStore(bonusStore)
      ? `${textOf(values, "bonus_program")}, effective ${bonusDate}.`
      : `${textOf(values, "bonus_program")} for the ${offerLocationName(bonusStore)}, effective ${bonusDate}.`
    : `${textOf(values, "bonus_program")} effective ${bonusDate}.`;

  const bullets = [offerPayLine(textOf(values, "pay_line"), generalManager ? "salary" : "hourly"), bonus, offerCarriesCellPhoneAllowance(role) ? offerAllowanceLine(values.cell_phone_allowance) : null, textOf(values, "discount_line")]
    .filter((line): line is string => Boolean(line && line.trim() !== ""))
    .map((line) => `- ${line.replace(/^[-\u2022]\s*/, "")}`);

  const minHours = textOf(values, "min_weekly_hours");
  const peakHours = textOf(values, "peak_weekly_hours");
  const season = textOf(values, "peak_season");
  const hours = generalManager
    ? `This compensation offer is based on the duties and responsibilities discussed along with all future job responsibilities for the position. This Includes a minimum of ${minHours} hours of work per week and ${peakHours} hours per week during peak season (${season}) and when handling additional tasks assigned.`
    : `This compensation offer is based on the duties and responsibilities discussed along with all future job responsibilities for the position. This includes a minimum of ${minHours} hours of work per week and a maximum of ${peakHours} hours per week during peak seasons (${season}) and when handling additional tasks assigned.`;

  const closing = `${OFFER_CLOSING} ${textOf(values, "signer_phone")}.`;
  const afterHours: OfferLetterRun[] = generalManager
    ? [{ kind: "break" }, { kind: "line", text: closing, face: "body" }]
    : [
        { kind: "gap", pt: 16 },
        { kind: "line", text: closing, face: "body" },
        { kind: "break" },
      ];

  const runs: OfferLetterRun[] = [
    { kind: "line", text: offerLetterDate(textOf(values, "form_date")), face: "body" },
    { kind: "gap", pt: 26 },
    ...(candidate ? [{ kind: "line" as const, text: `${candidate},`, face: "body" as const }, { kind: "gap" as const, pt: 26 }] : []),
    { kind: "line", text: opening, face: "body" },
    { kind: "gap", pt: 22 },
    { kind: "line", text: "Compensation", face: "heading" },
    { kind: "gap", pt: 8 },
    ...bullets.map((text): OfferLetterRun => ({ kind: "line", text, face: "bullet" })),
    { kind: "gap", pt: 4 },
    { kind: "line", text: "Benefits:", face: "heading" },
    { kind: "gap", pt: 8 },
    ...OFFER_BENEFIT_LINES.map((text): OfferLetterRun => ({ kind: "line", text, face: "bullet" })),
    { kind: "gap", pt: 20 },
    { kind: "line", text: hours, face: "body" },
    ...afterHours,
    { kind: "gap", pt: 28 },
    { kind: "line", text: "Sincerely,", face: "body" },
    { kind: "gap", pt: 28 },
    { kind: "line", text: textOf(values, "signer_name"), face: "body" },
    { kind: "gap", pt: 2 },
    { kind: "line", text: textOf(values, "signer_title"), face: "body" },
    { kind: "gap", pt: 36 },
    { kind: "line", text: OFFER_ACCEPTANCE, face: "body" },
    { kind: "gap", pt: 40 },
    { kind: "signature" },
  ];
  return runs.filter((run) => run.kind !== "line" || run.text.trim() !== "");
}

/** The words of the letter, in order. Page breaks and the signature rule are not words. */
export function composeOfferLetter(role: OfferLetterRole, values: OfferLetterValues): string[] {
  return offerLetterRuns(role, values).flatMap((run) => (run.kind === "line" ? [run.text] : []));
}
