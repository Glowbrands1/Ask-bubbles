import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";

import { fakeSupabase, type FakeStore } from "@/test/fake-supabase";

/**
 * ============================================================================
 * HR, 9 Dec 2026 (exact words): TWO PAY BOXES ON EVERY OFFER LETTER
 * ============================================================================
 *
 * "if someone tells Bubbles in the offer letter that it's for a general manager and the pay is $45,000, Do they have to
 * be specific to say it's $45,000 per year? Because if they just— because obviously we're not paying $45 an hour. So
 * that's, that's where I think, I don't know if we give them boxes where they enter the hourly pay or an annual salary
 * so that it always transfers over to the letter correctly." Earlier: "if you just put in $16,000, then on the offer
 * letter it just says $16,000. There's no dollar sign in front of it. And it doesn't say per hour".
 *
 * OFFER_PAY_BOXES_ENABLED (`offer-pay-boxes.ts`; port from the sibling app). Every person here is invented.
 */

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
const { createInstance, saveInstanceValues, loadInstance, finalizePreflight, RequiredFieldsBlankError } = await import("./instances");
const { parseFormDocument, fieldsForVariant } = await import("./document");
const { renderFormPdf } = await import("./pdf-render");
const { assistantManagerOfferDocument, generalManagerOfferDocument, composeOfferLetter, offerLetterBlankFields, OFFER_ENTITY_DEFAULT } = await import("./offer-letter-library");
const pay = await import("./offer-pay-boxes");

const HR_GM = "if someone tells Bubbles in the offer letter that it's for a general manager and the pay is $45,000";
const HR_16000 = "if you just put in $16,000, then on the offer letter it just says $16,000. There's no dollar sign in front of it. And it doesn't say per hour";

const FILLED: Record<string, string> = {
  form_date: "2026-12-09",
  employee_name: "Quinn Adler",
  entity_line: OFFER_ENTITY_DEFAULT,
  position: "full-time General Manager",
  location: "Omaha, NE",
  supervisor_title: "District Manager",
  start_date: "2026-12-28",
  bonus_program: "Participation in the General Manager Store Bonus Program",
  bonus_location: "Omaha, NE",
  bonus_effective_date: "2027-01-01",
  cell_phone_allowance: "N/A",
  discount_line: "Exclusive employee discounts within JB & Associates locations",
  min_weekly_hours: "45",
  peak_weekly_hours: "45+",
  peak_season: "November 1- December 31",
  signer_name: "Avery Quinn",
  signer_title: "District Manager",
  signer_phone: "402-555-0148",
};

async function pdfText(values: Record<string, string>, raw = generalManagerOfferDocument()): Promise<string> {
  const bytes = renderFormPdf(parseFormDocument(raw), null, { values, checked: {} }, {
    templateName: "General Manager Offer Letter",
    templateVersion: 2,
    employeeName: "Quinn Adler",
    formDate: "2026-12-09",
    status: "draft",
  });
  return String((await extractText(await getDocumentProxy(bytes.slice()), { mergePages: true })).text).replace(/\s+/g, " ");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("HR, 9 Dec 2026: the offer letter takes the pay in two boxes", () => {
  it("on: both letters show Hourly pay ($ per hour) and Annual salary ($ per year) in place of the typed pay line", () => {
    vi.stubEnv(pay.OFFER_PAY_BOXES_FLAG, "true");
    for (const raw of [assistantManagerOfferDocument(), generalManagerOfferDocument()]) {
      const document = pay.withOfferPayBoxes(parseFormDocument(raw));
      const fields = fieldsForVariant(document, null);
      const keys = fields.map((field) => field.key);
      expect(keys).not.toContain("pay_line");
      const hourly = fields.find((field) => field.key === "pay_hourly");
      const annual = fields.find((field) => field.key === "pay_annual");
      expect(hourly?.label).toBe("Hourly pay ($ per hour)");
      expect(annual?.label).toBe("Annual salary ($ per year)");
      // Where the pay line stood: after the start date, before the bonus.
      expect(keys.indexOf("pay_hourly")).toBe(keys.indexOf("start_date") + 1);
      expect(keys.indexOf("pay_annual")).toBe(keys.indexOf("pay_hourly") + 1);
      expect(hourly?.defaultValue).toBeUndefined();
      expect(annual?.defaultValue).toBeUndefined();
      // The chat's still-needed list names the boxes, never the old pay line.
      expect(offerLetterBlankFields(document).map((field) => field.key)).toEqual(expect.arrayContaining(["pay_hourly", "pay_annual"]));
    }
  });

  it("off: the letter is read as stored (the one pay line)", () => {
    const keys = fieldsForVariant(pay.withOfferPayBoxes(parseFormDocument(generalManagerOfferDocument())), null).map((field) => field.key);
    expect(keys).toContain("pay_line");
    expect(keys).not.toContain("pay_hourly");
  });

  it(`"${HR_16000}": 16 in Hourly pay prints "$16.00 per hour"`, async () => {
    vi.stubEnv(pay.OFFER_PAY_BOXES_FLAG, "true");
    const text = await pdfText({ ...FILLED, position: "full-time Assistant Manager", pay_hourly: "16" }, assistantManagerOfferDocument());
    expect(text).toContain("- $16.00 per hour");
    expect(composeOfferLetter("assistant-manager", pay.withOfferPayPrinted({ ...FILLED, pay_hourly: "16.5" })).join("\n")).toContain("- $16.50 per hour");
  });

  it(`"${HR_GM}": 45000 in Annual salary prints "$45,000 per year", never $45 an hour`, async () => {
    vi.stubEnv(pay.OFFER_PAY_BOXES_FLAG, "true");
    const text = await pdfText({ ...FILLED, pay_annual: "45000" });
    expect(text).toContain("- $45,000 per year");
    expect(text).not.toMatch(/\$45(?:\.00)? per hour/);
    expect(composeOfferLetter("general-manager", pay.withOfferPayPrinted({ ...FILLED, pay_annual: "$45,000" })).join("\n")).toContain("- $45,000 per year");
  });

  it("a letter saved before the boxes, its pay line filled and the boxes empty, prints exactly as before", async () => {
    const old = { ...FILLED, pay_line: "Annual Salary of $52,000." };
    const before = await pdfText(old);
    expect(before).toContain("- Annual Salary of $52,000.");
    vi.stubEnv(pay.OFFER_PAY_BOXES_FLAG, "true");
    expect(await pdfText(old)).toBe(before);
  });
});

describe("HR, 9 Dec 2026: a box takes an amount, and the letter has exactly one", () => {
  it(`"${HR_16000}": $16,000 is refused in Hourly pay with the reason, and a word is refused in either box`, () => {
    expect(pay.offerPayBoxRefusal("pay_hourly", "$16,000")).toBe('$16,000 is not an hourly rate. If it is a yearly salary, type it in "Annual salary ($ per year)".');
    expect(pay.offerPayBoxRefusal("pay_annual", "16")).toBe('$16.00 is not a yearly salary. If it is hourly pay, type it in "Hourly pay ($ per hour)".');
    expect(pay.offerPayBoxRefusal("pay_annual", "forty five thousand")).toBe('"forty five thousand" is not an amount. Type only the number in "Annual salary ($ per year)", for example 45000. The letter adds the $ and "per year".');
    expect(pay.offerPayBoxRefusal("pay_hourly", "16 per hour")).toMatch(/is not an amount/);
    for (const fine of ["16", "$16", "16.50", "$45,000", "45000", ""]) {
      const key = Number(fine.replace(/[$,]/g, "")) >= 1000 ? "pay_annual" : "pay_hourly";
      expect(pay.offerPayBoxRefusal(key, fine), fine).toBeNull();
    }
  });

  beforeEach(async () => {
    for (const rows of Object.values(store)) rows.length = 0;
  });

  async function newLetter() {
    await ensureTemplateLibrary("system");
    const instance = await createInstance({
      templateKey: "offer-letter-general-manager",
      variantKey: null,
      employeeName: "Quinn Adler",
      locationId: "loc-66",
      locationName: "Omaha, NE",
      createdBy: "user-a",
      createdByName: "Avery Quinn",
      createdByRole: "district_manager",
      source: "manual",
      formDate: "2026-12-09",
    });
    return instance.id;
  }

  const issue = async (id: string) => {
    const loaded = await loadInstance(id);
    try {
      finalizePreflight(loaded!);
      return null;
    } catch (error) {
      if (error instanceof RequiredFieldsBlankError) return error.message;
      throw error;
    }
  };

  it("the save refuses a word in a box with the reason, and stores nothing for it", async () => {
    vi.stubEnv(pay.OFFER_PAY_BOXES_FLAG, "true");
    const id = await newLetter();
    const saved = await saveInstanceValues(id, { values: { ...FILLED, pay_annual: "forty five thousand" }, checked: {} }, "user-a");
    expect(saved.rejected).toContainEqual({ key: "pay_annual", reason: expect.stringContaining('"forty five thousand" is not an amount') });
    const stored = (await loadInstance(id))!.values.find((row) => row.fieldKey === "pay_annual");
    expect(stored?.value ?? "").toBe("");
  });

  it("sending is refused with neither box, and with both, and allowed with one", async () => {
    vi.stubEnv(pay.OFFER_PAY_BOXES_FLAG, "true");
    const id = await newLetter();
    await saveInstanceValues(id, { values: FILLED, checked: {} }, "user-a");
    expect(await issue(id)).toBe('Enter the pay before this letter is sent: the amount in "Hourly pay ($ per hour)" or in "Annual salary ($ per year)".');
    await saveInstanceValues(id, { values: { pay_hourly: "18", pay_annual: "45000" }, checked: {} }, "user-a");
    expect(await issue(id)).toBe('Fill in only one pay box, "Hourly pay ($ per hour)" or "Annual salary ($ per year)". Clear the one that does not apply.');
    await saveInstanceValues(id, { values: { pay_hourly: "" }, checked: {} }, "user-a");
    expect(await issue(id)).toBeNull();
  });

  it("a letter started before the boxes (its pay line filled) is still sent with both boxes empty", async () => {
    const id = await newLetter();
    await saveInstanceValues(id, { values: { ...FILLED, pay_line: "Annual Salary of $52,000." }, checked: {} }, "user-a");
    expect(await issue(id)).toBeNull();
    vi.stubEnv(pay.OFFER_PAY_BOXES_FLAG, "true");
    expect(await issue(id)).toBeNull();
  });
});

describe("HR, 9 Dec 2026: the chat writes the box the manager's words name, and asks when they name none", () => {
  it(`"${HR_GM}": no per hour or per year, so the chat asks, never guesses (not by the role, not by the size)`, () => {
    expect(pay.offerPayFromWords(HR_GM)).toEqual({ kind: "unclear", amount: "45,000", ask: "Is $45,000 per hour or per year?" });
    expect(pay.offerPayFromWords("general manager offer letter, the pay is 45000")).toEqual({ kind: "unclear", amount: "45000", ask: "Is $45000 per hour or per year?" });
    expect(pay.offerPayFromWords("assistant manager offer letter, pay is $16")?.kind).toBe("unclear");
  });

  it("the manager's unit decides the box", () => {
    expect(pay.offerPayFromWords("the pay is $45,000 per year")).toMatchObject({ kind: "stated", key: "pay_annual", amount: "45,000" });
    expect(pay.offerPayFromWords("salary of $45,000")).toMatchObject({ kind: "stated", key: "pay_annual" });
    expect(pay.offerPayFromWords("45k annual")).toMatchObject({ kind: "stated", key: "pay_annual", amount: "45000" });
    expect(pay.offerPayFromWords("$16 an hour")).toMatchObject({ kind: "stated", key: "pay_hourly", amount: "16" });
    expect(pay.offerPayFromWords("16.50/hr starting 12/15")).toMatchObject({ kind: "stated", key: "pay_hourly", amount: "16.50" });
    expect(pay.offerPayFromWords(`${HR_GM}\nper year`, "per year")).toMatchObject({ kind: "stated", key: "pay_annual", amount: "45,000" });
  });

  it("a unit said about another amount in an earlier message decides nothing", () => {
    expect(pay.offerPayFromWords("GM offer letter for Quinn Adler, $45,000 per year\nmake it 48000", "make it 48000")).toEqual({ kind: "unclear", amount: "48000", ask: "Is $48000 per hour or per year?" });
  });

  it("hours, dates and counts are not pay", () => {
    expect(pay.offerPayFromWords("GM offer letter for Quinn Adler, 45 hours a week, start date 12/28/2026")).toBeNull();
  });

  it("the chat's write: into the named box, the other cleared; an amount not said, or no unit, writes nothing", () => {
    expect(pay.routeOfferPay({ pay_hourly: "45000" }, "pay is $45,000 a year")).toEqual({ values: { pay_annual: "45,000", pay_hourly: "" }, ask: null, refused: [] });
    const unclear = pay.routeOfferPay({ pay_annual: "45000" }, HR_GM);
    expect(unclear.values).toEqual({});
    expect(unclear.ask).toBe("Is $45,000 per hour or per year?");
    const invented = pay.routeOfferPay({ pay_hourly: "18" }, "make the pay $16 an hour");
    expect(invented.values).toEqual({});
    expect(invented.refused[0]?.reason).toMatch(/is not a pay the manager said/);
  });
});
