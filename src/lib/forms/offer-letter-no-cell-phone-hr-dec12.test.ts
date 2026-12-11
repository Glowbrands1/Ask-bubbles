import { beforeEach, describe, expect, it, vi } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";

import { fakeSupabase, type FakeStore } from "@/test/fake-supabase";

/**
 * ============================================================================
 * HR, 12 Dec 2026 (exact words): NO CELL PHONE ALLOWANCE FOR ASSISTANT STORE MANAGERS
 * ============================================================================
 *
 * "Assistant Salon Directors for STC and Assistant Store Managers for BCS are NOT entitled to cell phone reimbursements
 * so please update the offer letters accordingly."
 *
 * The Assistant Manager letter asked for "Cell phone allowance" (required, "or N/A") and printed whatever was typed.
 * It now has no such field, and its printed letter never carries one, even from a draft saved on revision 2. The
 * General Manager letter keeps it. Every person here is invented.
 */
const HR = "Assistant Salon Directors for STC and Assistant Store Managers for BCS are NOT entitled to cell phone reimbursements so please update the offer letters accordingly.";

const store: FakeStore = {
  form_instances: [],
  form_instance_values: [],
  form_instance_events: [],
  form_template_versions: [],
  form_templates: [],
  form_template_current: [],
  form_template_assets: [],
};

vi.mock("@/lib/supabase/server", () => ({ getSupabaseAdmin: () => fakeSupabase(store) }));

const { ensureTemplateLibrary } = await import("./repository");
const { createInstance, saveInstanceValues, loadInstance, finalizePreflight } = await import("./instances");
const { parseFormDocument, fieldsForVariant } = await import("./document");
const { renderFormPdf } = await import("./pdf-render");
const lib = await import("./offer-letter-library");

const ASSISTANT: Record<string, string> = {
  form_date: "2026-12-12",
  employee_name: "Jory Vance",
  entity_line: lib.OFFER_ENTITY_DEFAULT,
  position: "full-time Assistant Manager",
  location: "Omaha, NE",
  supervisor_title: "General Manager",
  start_date: "2026-12-28",
  pay_line: "$16.00 per hour",
  bonus_program: "Participation in the Assistant Manager Store Bonus Program",
  bonus_effective_date: "2027-01-01",
  discount_line: "Exclusive employee discounts within JB & Associates Locations",
  min_weekly_hours: "30",
  peak_weekly_hours: "35-40",
  peak_season: "November 1- December 31",
  signer_name: "Avery Quinn",
  signer_title: "General Manager",
  signer_phone: "402-555-0148",
};

describe(`HR, 12 Dec 2026: "${HR}"`, () => {
  beforeEach(() => {
    for (const rows of Object.values(store)) rows.length = 0;
  });

  it("the Assistant Manager letter has no cell phone allowance field, and the chat never asks for one", () => {
    const document = parseFormDocument(lib.assistantManagerOfferDocument());
    expect(fieldsForVariant(document, null).map((field) => field.key)).not.toContain("cell_phone_allowance");
    expect(JSON.stringify(lib.assistantManagerOfferDocument())).not.toMatch(/cell phone/i);
    expect(lib.offerLetterBlankFields(document).map((field) => field.key)).not.toContain("cell_phone_allowance");
    const seed = lib.OFFER_LETTER_TEMPLATE_SEEDS.find((entry) => entry.key === lib.ASSISTANT_MANAGER_OFFER_KEY)!;
    expect(seed.revision).toBe(3);
    expect(seed.description).not.toMatch(/allowance/i);
  });

  it("the General Manager letter keeps the field", () => {
    const keys = fieldsForVariant(parseFormDocument(lib.generalManagerOfferDocument()), null).map((field) => field.key);
    expect(keys).toContain("cell_phone_allowance");
  });

  it("a draft saved on revision 2 with an allowance typed in prints the Assistant Manager letter without it", async () => {
    const values = { ...ASSISTANT, cell_phone_allowance: "$30 monthly cell phone allowance" };
    expect(lib.composeOfferLetter("assistant-manager", values).join("\n")).not.toMatch(/cell phone/i);
    expect(lib.composeOfferLetter("general-manager", { ...values, bonus_location: "Omaha, NE" }).join("\n")).toContain("- $30 monthly cell phone allowance");
    const bytes = renderFormPdf(parseFormDocument(lib.assistantManagerOfferDocument()), null, { values, checked: {} }, {
      templateName: "Assistant Manager Offer Letter",
      templateVersion: 3,
      employeeName: "Jory Vance",
      formDate: "2026-12-12",
      status: "draft",
    });
    const text = String((await extractText(await getDocumentProxy(bytes.slice()), { mergePages: true })).text);
    expect(text).toContain("$16.00 per hour");
    expect(text).not.toMatch(/cell phone/i);
  });

  it("an Assistant Manager letter is sent for approval with no cell phone allowance filled in", async () => {
    await ensureTemplateLibrary("system");
    const instance = await createInstance({
      templateKey: lib.ASSISTANT_MANAGER_OFFER_KEY,
      variantKey: null,
      employeeName: "Jory Vance",
      locationId: "loc-66",
      locationName: "Omaha, NE",
      createdBy: "user-a",
      createdByName: "Avery Quinn",
      createdByRole: "location_manager",
      source: "manual",
      formDate: "2026-12-12",
    });
    await saveInstanceValues(instance.id, { values: ASSISTANT, checked: {} }, "user-a");
    const loaded = (await loadInstance(instance.id))!;
    expect(() => finalizePreflight(loaded)).not.toThrow();
  });
});
