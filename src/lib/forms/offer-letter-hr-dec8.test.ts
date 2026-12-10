import { describe, expect, it } from "vitest";

import { parseFormDocument } from "./document";
import {
  OFFER_LETTER_TEMPLATE_SEEDS,
  composeOfferLetter,
  offerLetterDateFromWords,
  offerPayLine,
  offerPayQuestion,
  withOfferPayLine,
} from "./offer-letter-library";

/**
 * HR, 8 Dec 2026 (exact wording): "The Buff City Soap offer letters should reflect the compensation as $16.00 per hour
 * or $42,000 per year, if you tell Bubbles 16 it doesnt add the $ or per hour; when you enter the effective date (for
 * compensation) it uses that date as the date of the letter". Invented candidate.
 */

const am = parseFormDocument(OFFER_LETTER_TEMPLATE_SEEDS.find((seed) => seed.key === "offer-letter-assistant-manager")!.document);
const gm = parseFormDocument(OFFER_LETTER_TEMPLATE_SEEDS.find((seed) => seed.key === "offer-letter-general-manager")!.document);

const FILLED = {
  form_date: "2026-12-08",
  employee_name: "Jory Vance",
  entity_line: "Entity",
  position: "full-time Assistant Manager",
  location: "",
  supervisor_title: "General Manager",
  start_date: "2026-12-15",
  bonus_program: "Participation in the Store Bonus Program",
  bonus_effective_date: "2026-12-15",
  cell_phone_allowance: "N/A",
  discount_line: "Discount",
  min_weekly_hours: "30",
  peak_weekly_hours: "35-40",
  peak_season: "November 1- December 31",
  signer_name: "Signer",
  signer_title: "Title",
  signer_phone: "000-000-0000",
};

describe("HR, 8 Dec 2026: the pay prints as $16.00 per hour or $42,000 per year", () => {
  it('"if you tell Bubbles 16 it doesnt add the $ or per hour": the Assistant Manager letter prints $16.00 per hour', () => {
    expect(withOfferPayLine(am, { pay_line: "16" }).pay_line).toBe("$16.00 per hour");
    const letter = composeOfferLetter("assistant-manager", { ...FILLED, pay_line: "16" }).join("\n");
    expect(letter).toContain("- $16.00 per hour");
    expect(letter).not.toMatch(/^- 16$/m);
  });

  it.each([
    ["16", "$16.00 per hour"],
    ["$16", "$16.00 per hour"],
    ["16.5", "$16.50 per hour"],
    ["16/hr", "$16.00 per hour"],
    ["16 an hour", "$16.00 per hour"],
    ["16 per hour", "$16.00 per hour"],
  ])("hourly letter: %s → %s", (typed, printed) => {
    expect(offerPayLine(typed, "hourly")).toBe(printed);
  });

  it.each([
    ["42000", "$42,000 per year"],
    ["42,000", "$42,000 per year"],
    ["$42,000", "$42,000 per year"],
    ["42k", "$42,000 per year"],
    ["42000 per year", "$42,000 per year"],
  ])("General Manager letter: %s → %s", (typed, printed) => {
    expect(offerPayLine(typed, "salary")).toBe(printed);
    expect(withOfferPayLine(gm, { pay_line: typed }).pay_line).toBe(printed);
  });

  it("a unit the manager typed decides over the letter", () => {
    expect(offerPayLine("42000 a year", "hourly")).toBe("$42,000 per year");
    expect(offerPayLine("20/hr", "salary")).toBe("$20.00 per hour");
  });

  it("unclear (an amount that does not fit the letter, no unit): kept as typed, and the chat asks", () => {
    expect(offerPayLine("42000", "hourly")).toBe("42000");
    expect(offerPayQuestion(am, { pay_line: "42000" })).toBe("Is $42000 per hour or per year?");
    expect(offerPayLine("16", "salary")).toBe("16");
    expect(offerPayQuestion(gm, { pay_line: "16" })).toBe("Is $16 per hour or per year?");
    expect(offerPayQuestion(am, { pay_line: "16" })).toBeNull();
  });

  it("a line in the manager's own words is kept as typed", () => {
    expect(offerPayLine("Annual Salary of $45,000.", "salary")).toBe("Annual Salary of $45,000.");
    expect(offerPayLine("$16.00 per hour, reviewed in 90 days", "hourly")).toBe("$16.00 per hour, reviewed in 90 days");
  });
});

describe("HR, 8 Dec 2026: the compensation effective date is not the letter date", () => {
  it('"compensation effective 12/15/2026": the letter is dated today', () => {
    expect(offerLetterDateFromWords("create an assistant manager offer letter for Jory Vance, compensation effective 12/15/2026", "2026-12-08")).toBe("2026-12-08");
    expect(offerLetterDateFromWords("start date 12/15, bonus effective 1/1/2027", "2026-12-08")).toBe("2026-12-08");
  });

  it("a date the manager gives the letter itself is the letter date", () => {
    expect(offerLetterDateFromWords("compensation effective 12/15/2026, letter date 12/1/2026", "2026-12-08")).toBe("2026-12-01");
    expect(offerLetterDateFromWords("date the letter 12/3/2026", "2026-12-08")).toBe("2026-12-03");
  });
});
