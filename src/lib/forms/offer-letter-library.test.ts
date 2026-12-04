import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";

import { FORM_LETTER_ADDRESS_FOOTER } from "@/config/company/forms/letterhead";

import { parseFormDocument } from "./document";
import { currentHistoryWording } from "./history-box-wording";
import { blankBeforeSubmission } from "./required-fields";
import { supportsInlineDraft } from "./inline-draft";
import { detectTemplateIntent, formRequestPhrase } from "./template-intent";
import { readFileSync } from "node:fs";

import { imageAssetBytes, resolveImageAsset } from "./assets";
import { renderFormPdf } from "./pdf-render";
import {
  ASSISTANT_MANAGER_OFFER_KEY,
  GENERAL_MANAGER_OFFER_KEY,
  OFFER_ACCEPTANCE,
  OFFER_BENEFIT_LINES,
  OFFER_ENTITY_DEFAULT,
  OFFER_LETTER_TEMPLATE_SEEDS,
  composeOfferLetter,
  offerAllowanceLine,
  offerLetterBlankFields,
  offerLocationName,
  offerLetterDraftAccess,
  offerLetterTemplateKey,
} from "./offer-letter-library";

/**
 * Buff City Soap offer letters (Pau, 4 Dec 2026). Invented people only. The
 * samples' names, stores, signer and pay figures are not in the templates.
 */

const BANNED =
  /tricia|walters|andrea|\broe\b|crystal|robinson|531-721-5088|47,000|\$16(?:\.00)?|lee['’]?s summit|raymore/i;

const FILLED = {
  form_date: "2026-03-02",
  employee_name: "Jordan Hale",
  entity_line: OFFER_ENTITY_DEFAULT,
  position: "full-time Assistant Manager",
  location: "Omaha, NE",
  supervisor_title: "General Manager",
  start_date: "2026-03-16",
  pay_line: "$18.50 per hour",
  bonus_program: "Participation in the Assistant Manager Store Bonus Program",
  bonus_effective_date: "2026-04-01",
  cell_phone_allowance: "N/A",
  discount_line: "Exclusive employee discounts within JB & Associates Locations",
  min_weekly_hours: "30",
  peak_weekly_hours: "35-40",
  peak_season: "November 1- December 31",
  signer_name: "Alex Quinn",
  signer_title: "District Manager",
  signer_phone: "402-555-0148",
};

describe("the offer letter templates", () => {
  it("is one template per role, and neither one carries a sample person", () => {
    expect(OFFER_LETTER_TEMPLATE_SEEDS.map((seed) => seed.key)).toEqual([
      ASSISTANT_MANAGER_OFFER_KEY,
      GENERAL_MANAGER_OFFER_KEY,
    ]);
    for (const seed of OFFER_LETTER_TEMPLATE_SEEDS) {
      expect(JSON.stringify(seed), seed.key).not.toMatch(BANNED);
      expect(seed.requiredPermission).toBe("create_hiring_form");
      expect(seed.category).toBe("offers");
      expect(seed.document.style?.requireAllFields).toBe(true);
      expect(seed.document.style?.addressFooter).toBe(FORM_LETTER_ADDRESS_FOOTER);
      expect(seed.revision).toBe(2);
      expect(seed.document.style?.logo).toBeUndefined();
      expect(seed.document.style?.compose).toBe("offer-letter");
      expect(supportsInlineDraft(seed.key, seed.variants)).toBe(true);
    }
  });

  it("keeps the benefits, the acceptance and the signature exactly as written", () => {
    for (const seed of OFFER_LETTER_TEMPLATE_SEEDS) {
      const text = seed.document.blocks.flatMap((block) =>
        block.kind === "paragraph" || block.kind === "acknowledgement" ? [block.text] : [],
      );
      for (const line of OFFER_BENEFIT_LINES) expect(text).toContain(line);
      expect(text).toContain(OFFER_ACCEPTANCE);
      const signature = seed.document.blocks.find((block) => block.kind === "signature_row");
      expect(signature).toMatchObject({ label: "Signature", dateLabel: "Date" });
    }
  });

  it("starts each role from that role's wording, and leaves pay, names and dates blank", () => {
    const assistant = OFFER_LETTER_TEMPLATE_SEEDS[0]!.document;
    const general = OFFER_LETTER_TEMPLATE_SEEDS[1]!.document;
    const value = (document: typeof assistant, key: string) => {
      for (const block of document.blocks) {
        const fields = block.kind === "field" ? [block.field] : block.kind === "field_row" ? block.fields : [];
        const found = fields.find((field) => field.key === key);
        if (found) return found.defaultValue ?? "";
      }
      return undefined;
    };
    expect(value(assistant, "position")).toBe("full-time Assistant Manager");
    expect(value(general, "position")).toBe("full-time General Manager");
    expect(value(assistant, "min_weekly_hours")).toBe("30");
    expect(value(general, "min_weekly_hours")).toBe("45");
    expect(value(assistant, "peak_weekly_hours")).toBe("35-40");
    expect(value(general, "peak_weekly_hours")).toBe("45+");
    expect(value(assistant, "bonus_program")).toContain("Assistant Manager Store Bonus Program");
    expect(value(general, "bonus_program")).toContain("General Manager Store Bonus Program");
    expect(value(general, "bonus_location")).toBe("");
    expect(value(assistant, "bonus_location")).toBeUndefined();
    expect(value(assistant, "supervisor_name")).toBeUndefined();
    expect(value(general, "supervisor_name")).toBeUndefined();
    for (const key of ["pay_line", "signer_name", "signer_title", "signer_phone", "supervisor_title", "start_date"]) {
      expect(value(assistant, key), key).toBe("");
      expect(value(general, key), key).toBe("");
    }
  });

  it("refuses approval while any field is blank, and accepts the letter once they are filled", () => {
    for (const seed of OFFER_LETTER_TEMPLATE_SEEDS) {
      const blank = blankBeforeSubmission(seed.document, null, []);
      expect(blank.length).toBeGreaterThan(0);
      expect(blank.map((part) => part.key)).not.toContain("signature");
      const rows = blank.map((part) => ({
        fieldKey: part.key,
        value: part.key.includes("date") ? "2026-03-16" : "Filled in",
      }));
      expect(blankBeforeSubmission(seed.document, null, rows)).toEqual([]);
    }
  });
});

describe("the printed letter", () => {
  it("prints the assistant manager letter from the fields, and drops an allowance answered N/A", () => {
    const letter = composeOfferLetter("assistant-manager", FILLED).join("\n");
    expect(letter).toContain("March 2, 2026");
    expect(letter).toContain("Jordan Hale,");
    expect(letter).toContain(
      "position of full-time Assistant Manager in the Omaha, NE location, reports to the General Manager.",
    );
    expect(letter).toContain("March 16, 2026");
    expect(letter).toContain("- $18.50 per hour");
    expect(letter).toContain("Assistant Manager Store Bonus Program effective April 1, 2026.");
    expect(letter).not.toContain("cell phone");
    expect(letter).not.toContain("N/A");
    expect(letter).toContain("a minimum of 30 hours");
    expect(letter).toContain("a maximum of 35-40 hours");
    expect(letter).toContain("This includes");
    expect(letter).not.toContain("This Includes");
    expect(letter).toContain("please call me at 402-555-0148.");
    expect(letter).toContain("Alex Quinn");
    expect(letter).toContain(OFFER_ACCEPTANCE);
    expect(letter).not.toMatch(BANNED);
  });

  it("prints the general manager letter with a salary, a bonus location and the sample's hours sentence", () => {
    const letter = composeOfferLetter("general-manager", {
      ...FILLED,
      position: "full-time General Manager",
      pay_line: "Annual Salary of $ 52,000",
      bonus_program: "Participation in the General Manager Store Bonus Program",
      bonus_location: "Omaha, NE",
      cell_phone_allowance: "$40 monthly cell phone allowance.",
      min_weekly_hours: "45",
      peak_weekly_hours: "45+",
    }).join("\n");
    expect(letter).toContain(
      "position of full-time General Manager at our Omaha, NE location, reports to the General Manager.",
    );
    expect(letter).toContain("- Annual Salary of $ 52,000");
    expect(letter).toContain("for the Omaha, NE location, effective April 1, 2026.");
    expect(letter).toContain("- $40 monthly cell phone allowance.");
    expect(letter).toContain(
      "This Includes a minimum of 45 hours of work per week and 45+ hours per week during peak season (November 1- December 31) and when handling additional tasks assigned.",
    );
    expect(letter).not.toContain("45-50+");
    expect(letter).not.toContain("Morgan Blake");
    expect(letter).not.toContain("a maximum of");
    expect(letter).not.toMatch(BANNED);
  });

  it("asks only for the fields the letter did not already fill", () => {
    const document = OFFER_LETTER_TEMPLATE_SEEDS[1]!.document;
    const blank = offerLetterBlankFields(document, { candidate: "Riley Navarro", hasLocation: true, hasFormDate: true });
    const keys = blank.map((field) => field.key);
    expect(keys).not.toContain("employee_name");
    expect(keys).not.toContain("location");
    expect(keys).not.toContain("form_date");
    expect(keys).not.toContain("position");
    expect(keys).not.toContain("bonus_program");
    expect(keys).not.toContain("entity_line");
    expect(keys).not.toContain("discount_line");
    expect(keys).not.toContain("min_weekly_hours");
    expect(keys).toContain("pay_line");
    expect(keys).toContain("supervisor_title");
    expect(keys).not.toContain("supervisor_name");
    expect(keys).toContain("bonus_location");
    expect(keys).toContain("cell_phone_allowance");
    expect(keys).toContain("signer_name");
    expect(offerLetterBlankFields(OFFER_LETTER_TEMPLATE_SEEDS[0]!.document, {}).map((field) => field.key)).not.toContain("bonus_location");
  });

  it("prints the word location after the store, and does not print it twice", () => {
    expect(offerLocationName("Omaha, NE")).toBe("Omaha, NE location");
    expect(offerLocationName("West Dodge location")).toBe("West Dodge location");
    expect(offerLocationName("Midtown Location")).toBe("Midtown Location");
    const assistant = composeOfferLetter("assistant-manager", {
      ...FILLED,
      location: "West Dodge location",
    }).join("\n");
    expect(assistant).toContain("in the West Dodge location, reports to the General Manager");
    expect(assistant).not.toContain("location location");
    const general = composeOfferLetter("general-manager", {
      ...FILLED,
      position: "full-time General Manager",
      bonus_location: "Midtown location",
      min_weekly_hours: "45",
      peak_weekly_hours: "45+",
    }).join("\n");
    expect(general).toContain("at our Omaha, NE location, reports to the General Manager");
    expect(general).toContain("for the Midtown location, effective");
    expect(general).not.toContain("location location");
  });

  it("does not print an allowance the letter does not use", () => {
    expect(offerAllowanceLine("N/A")).toBeNull();
    expect(offerAllowanceLine("none")).toBeNull();
    expect(offerAllowanceLine("$40 monthly cell phone allowance.")).toBe("$40 monthly cell phone allowance.");
  });

  it("prints the brand footer on the PDF and none of the sample people", async () => {
    const seed = OFFER_LETTER_TEMPLATE_SEEDS[0]!;
    const bytes = renderFormPdf(parseFormDocument(seed.document), null, { values: FILLED, checked: {} }, {
      templateName: seed.name,
      templateVersion: 1,
      employeeName: "Jordan Hale",
      formDate: "2026-03-02",
      locationName: "Omaha, NE",
      reference: "offer-1",
      status: "draft",
    });
    // The PDF reader takes the buffer it is given. Keep a copy for the byte checks.
    const raw = Buffer.from(bytes);
    const text = (await extractText(await getDocumentProxy(Uint8Array.from(raw)), { mergePages: true })).text.replace(/\s+/g, " ");
    expect(text).toContain("121 Cherry Hill Blvd., Lincoln NE, 68510");
    expect(text).not.toContain("buffcitysoap.com");
    expect(text).toContain("Jordan Hale");
    expect(text).toContain("$18.50 per hour");
    expect(text).toContain("Compensation");
    expect(text).toContain("Benefits:");
    expect(text).toContain("Life Insurance provided by company.");
    expect(text).toContain("I hereby accept Midwest Soap Makers LLC employment offer");
    expect(text).toContain("Signature");
    expect(text).not.toMatch(BANNED);
    const source = raw.toString("latin1");
    expect(source).not.toContain("0.392 0.773 0.694");
    expect(source).toContain("/Subtype /Image");
    expect(source).not.toContain("Template v");
    expect(source).not.toContain("Page 1 of");
    expect(source.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(text).toContain("DRAFT");
  });

  it("prints a finalized letter with the bands and without a DRAFT mark", async () => {
    const seed = OFFER_LETTER_TEMPLATE_SEEDS[1]!;
    const bytes = renderFormPdf(
      parseFormDocument(seed.document),
      null,
      {
        values: {
          ...FILLED,
          position: "full-time General Manager",
          pay_line: "Annual Salary of $ 52,000",
          bonus_program: "Participation in the General Manager Store Bonus Program",
          bonus_location: "Omaha, NE",
          cell_phone_allowance: "$40 monthly cell phone allowance.",
          min_weekly_hours: "45",
          peak_weekly_hours: "45+",
        },
        checked: {},
      },
      {
        templateName: seed.name,
        templateVersion: 1,
        employeeName: "Jordan Hale",
        formDate: "2026-03-02",
        locationName: "Omaha, NE",
        reference: "offer-2",
        status: "finalized",
      },
    );
    const raw = Buffer.from(bytes);
    const text = (await extractText(await getDocumentProxy(Uint8Array.from(raw)), { mergePages: true })).text.replace(/\s+/g, " ");
    expect(text).not.toContain("DRAFT");
    expect(text).toContain("Annual Salary of $ 52,000");
    expect(text).toContain("Sincerely,");
    const source = raw.toString("latin1");
    expect(source).not.toContain("Template v");
    expect(source.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(source).toContain("/Subtype /Image");
  });

  it("is the PDF the download and the print button fetch, after the document has been stored", async () => {
    const route = readFileSync("src/app/api/forms/instances/[id]/pdf/route.ts", "utf8");
    const preview = readFileSync("src/app/api/forms/templates/[key]/preview/route.ts", "utf8");
    const client = readFileSync("src/features/forms/forms-fetch.ts", "utf8");
    expect(route).toContain("renderFormPdf(loaded.version.document");
    expect(preview).toContain("renderFormPdf(");
    expect(client).toContain("`/api/forms/instances/${instanceId}/pdf`");
    expect(client).toContain("export async function printFormPdf");

    const seed = OFFER_LETTER_TEMPLATE_SEEDS[1]!;
    const stored = currentHistoryWording(parseFormDocument(JSON.parse(JSON.stringify(seed.document))));
    expect(stored.style?.compose).toBe("offer-letter");
    const bytes = renderFormPdf(
      stored,
      null,
      {
        values: {
          ...FILLED,
          position: "full-time General Manager",
          location: "Midtown",
          pay_line: "Annual Salary of $ 52,000",
          bonus_program: "Participation in the General Manager Store Bonus Program",
          bonus_location: "Midtown",
          min_weekly_hours: "45",
          peak_weekly_hours: "45+",
        },
        checked: {},
      },
      {
        templateName: seed.name,
        templateVersion: 1,
        employeeName: "Riley Navarro",
        formDate: "2026-07-10",
        status: "finalized",
      },
    );
    const kept = Buffer.from(bytes);
    const text = (await extractText(await getDocumentProxy(Uint8Array.from(kept)), { mergePages: true })).text.replace(/\s+/g, " ");
    expect(text).toContain("at our Midtown location, reports to the General Manager");
    expect(text).toContain("for the Midtown location, effective");
    expect(text).not.toContain("location location");
    const source = kept.toString("latin1");
    expect(source).not.toContain("0.392 0.773 0.694");
    expect(source).not.toContain("buffcitysoap.com");
    expect(source).not.toContain("Template v");
    expect(source).not.toContain("Page 1 of");
  });

  it("ships the JB & Associates letterhead the pages are drawn from", () => {
    const header = resolveImageAsset("jba-offer-header");
    const footer = resolveImageAsset("jba-offer-footer");
    expect(header?.width).toBe(2760);
    expect(footer?.width).toBe(2760);
    const headerFile = readFileSync(new URL("./assets/jba-offer-header.png", import.meta.url));
    const footerFile = readFileSync(new URL("./assets/jba-offer-footer.png", import.meta.url));
    expect(Buffer.from(imageAssetBytes(header!)).equals(headerFile)).toBe(true);
    expect(Buffer.from(imageAssetBytes(footer!)).equals(footerFile)).toBe(true);
  });
});

describe("who can see a draft, and which letter a sentence names", () => {
  const draft = { templateKey: ASSISTANT_MANAGER_OFFER_KEY, status: "draft", createdBy: "creator" };

  it("keeps an unsent draft to its creator, and lets HR and an administrator open it", () => {
    expect(offerLetterDraftAccess({ id: "creator" }, draft)).toBe("ordinary");
    expect(offerLetterDraftAccess({ id: "hr", hrApprover: true }, draft)).toBe("allow");
    expect(offerLetterDraftAccess({ id: "admin", admin: true }, draft)).toBe("allow");
    expect(offerLetterDraftAccess({ id: "other-manager" }, draft)).toBe("deny");
    expect(offerLetterDraftAccess({ id: "other-manager" }, { ...draft, status: "finalized" })).toBe("ordinary");
    expect(offerLetterDraftAccess({ id: "other-manager" }, { ...draft, templateKey: "coaching" })).toBe("ordinary");
  });

  it("lets the role choose the template, and asks when the role is not named", () => {
    expect(detectTemplateIntent(formRequestPhrase("Assistant Manager Offer Letter"))).toEqual({
      kind: "explicit",
      templateKey: ASSISTANT_MANAGER_OFFER_KEY,
    });
    expect(detectTemplateIntent(formRequestPhrase("General Manager Offer Letter"))).toEqual({
      kind: "explicit",
      templateKey: GENERAL_MANAGER_OFFER_KEY,
    });
    expect(detectTemplateIntent("Create an offer letter for the general manager")).toEqual({
      kind: "explicit",
      templateKey: GENERAL_MANAGER_OFFER_KEY,
    });
    expect(detectTemplateIntent("I need an AGM offer letter")).toEqual({
      kind: "explicit",
      templateKey: ASSISTANT_MANAGER_OFFER_KEY,
    });
    expect(detectTemplateIntent("Create an offer letter")).toEqual({ kind: "ambiguous" });
    expect(offerLetterTemplateKey("assistant general manager offer letter")).toBeNull();
    expect(detectTemplateIntent("create an assistant general manager offer letter").kind).not.toBe("explicit");
    expect(detectTemplateIntent("create a General Manager Performance EPP")).toEqual({
      kind: "explicit",
      templateKey: "tsd-epp",
    });
  });
});
