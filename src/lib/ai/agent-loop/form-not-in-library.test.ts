import { describe, expect, it } from "vitest";

import { formAskedOutsideLibrary, libraryFormsNamed, withLibraryForms } from "./form-not-in-library";
import { quoteNamesForm } from "./tools";

/*
 * The sibling app's QA, live on the agent loop, 24 Nov 2026: "Draft a vacation request form" → "There's no \"Vacation Request Form\" in the
 * forms library — PTO requests … run through … directly …", and never the forms that exist. Their exact words first.
 */
const TEMPLATES = [
  { name: "Corrective Action Form", shortName: "CA" },
  { name: "Coaching Form", shortName: null },
  { name: "Resignation/Exit Form", shortName: null },
];
const NAMES = TEMPLATES.map((row) => row.name);
const outside = (said: string) => formAskedOutsideLibrary(said, TEMPLATES, quoteNamesForm);

describe("formAskedOutsideLibrary", () => {
  it.each([
    ["Draft a vacation request form", "vacation request form"],
    ["draft a PTO request", "PTO request"],
    ["Draft a vacation request", "vacation request"],
    ["can you make me a time off request form", "time off request form"],
  ])("%s → %s", (said, asked) => {
    expect(outside(said)).toBe(asked);
  });

  it.each([
    "Create a coaching form.",
    "create a coaching document for Fenna Prewitt regarding her missed vacation request",
    "make me a CA for Fenna for being late on 11/5",
    "I need an exit form for Fenna Prewitt",
    "Fenna Prewitt quit, do the paperwork",
    "she wants to get a time off request approved",
    "send a request to HR",
  ])("none: %s", (said) => {
    expect(outside(said)).toBeNull();
  });
});

const OFFER_LETTERS = [
  { name: "Assistant Manager Offer Letter", shortName: "AM Offer Letter", key: "offer-letter-assistant-manager" },
  { name: "General Manager Offer Letter", shortName: "GM Offer Letter", key: "offer-letter-general-manager" },
  { name: "Coaching Form", shortName: "Coaching", key: "coaching" },
];

describe("the offer letters, named from the templates themselves", () => {
  const named = (said: string) => libraryFormsNamed(said, OFFER_LETTERS).map((row) => row.key);

  it("picks the assistant manager letter when the role is in the words", () => {
    expect(named("I need an offer letter for the new assistant manager")).toEqual(["offer-letter-assistant-manager"]);
    expect(named("Create an Assistant Manager offer letter.")).toEqual(["offer-letter-assistant-manager"]);
  });

  it("picks the general manager letter from that role, including the short name", () => {
    expect(named("Please draft a general manager offer letter")).toEqual(["offer-letter-general-manager"]);
    expect(named("Can you make a GM offer letter?")).toEqual(["offer-letter-general-manager"]);
  });

  it("asks both letters when the words name an offer letter and no role", () => {
    expect(named("Can you put together an offer letter?")).toEqual([
      "offer-letter-assistant-manager",
      "offer-letter-general-manager",
    ]);
  });

  it("does not read a job title as the letter", () => {
    expect(named("verbal ca for orsolya venkirk, she is a general manager at west dodge")).toEqual([]);
    expect(named("do verbal for team member Corliss Pellwright at bluffview, sd")).toEqual([]);
  });

  it("does not treat an assistant general manager as the general manager letter", () => {
    expect(named("create an assistant general manager offer letter")).toEqual([
      "offer-letter-assistant-manager",
      "offer-letter-general-manager",
    ]);
  });

  it("is in the library, so the loop does not say there is no such form", () => {
    expect(formAskedOutsideLibrary("Create an offer letter", OFFER_LETTERS, quoteNamesForm)).toBeNull();
    expect(formAskedOutsideLibrary("Draft a vacation request form", OFFER_LETTERS, quoteNamesForm)).toBe("vacation request form");
  });
});

describe("withLibraryForms", () => {
  it("QA's reply gains the list, and says there's no such form once", () => {
    const reply = "There's no \"Vacation Request Form\" in the forms library — PTO requests run through the staff app directly.";
    const out = withLibraryForms(reply, "vacation request form", NAMES);
    expect(out).toBe(`${reply}\n\nThe forms you can create are Corrective Action Form, Coaching Form and Resignation/Exit Form.`);
  });

  it("a reply that does not say it gets one short line", () => {
    expect(withLibraryForms("PTO requests go through the staff app.", "PTO request", NAMES)).toMatch(/\n\nThere's no PTO request form in the forms library\. The forms you can create are .+\.$/);
  });

  it("a reply that already names the forms is kept", () => {
    const reply = "That form isn't in the forms library. The forms you can create are Corrective Action Form, Coaching Form and Resignation/Exit Form. Which one do you want?";
    expect(withLibraryForms(reply, "vacation request form", NAMES)).toBe(reply);
  });
});

/*
 * Port from the sibling app (a54dac9; HR's own chats there, 25 Nov 2026, audited 8 Dec 2026): "create a transfer form" and
 * "create a transfer form for <P>" were answered "There's no transfer form in the forms library" — the Position Transfer
 * Form is in it. Her exact words (the person invented), against this app's own form names. FORM_NAME_LAST_WORD_ENABLED.
 */
describe("a form's own last word (FORM_NAME_LAST_WORD_ENABLED)", () => {
  const LIBRARY = [
    ...TEMPLATES,
    { name: "Position Transfer Form", shortName: "Position Transfer" },
    { name: "Demotion Form", shortName: "Demotion" },
    { name: "Team Member Interview Form", shortName: null },
    { name: "Second Round Management Interview Form", shortName: null },
    { name: "Team Member Performance EPP", shortName: null },
    { name: "General Manager Performance EPP", shortName: null },
    { name: "Follow-Up Coaching Form", shortName: null },
  ];
  const byName = (name: string) => LIBRARY.find((row) => row.name === name)!;
  const outsideOf = (said: string) => formAskedOutsideLibrary(said, LIBRARY, quoteNamesForm);
  const withFlag = (on: boolean, run: () => void) => {
    const before = process.env.FORM_NAME_LAST_WORD_ENABLED;
    process.env.FORM_NAME_LAST_WORD_ENABLED = on ? "1" : "0";
    try { run(); } finally { if (before === undefined) delete process.env.FORM_NAME_LAST_WORD_ENABLED; else process.env.FORM_NAME_LAST_WORD_ENABLED = before; }
  };

  it.each(["create a transfer form", "create a transfer form for Briar Lindqvist"])("her words, flag on: %s names the Position Transfer Form", (said) => {
    withFlag(true, () => {
      expect(outsideOf(said)).toBeNull();
      expect(quoteNamesForm(said, byName("Position Transfer Form"), LIBRARY)).toBe(true);
    });
  });

  it("her words, flag off: refused as before", () => {
    withFlag(false, () => expect(outsideOf("create a transfer form")).toBe("transfer form"));
  });

  it("a last word another form shares names neither form", () => {
    withFlag(true, () => {
      expect(quoteNamesForm("create an interview form", byName("Team Member Interview Form"), LIBRARY)).toBe(false);
      expect(quoteNamesForm("create an epp form", byName("Team Member Performance EPP"), LIBRARY)).toBe(false);
      expect(quoteNamesForm("create a coaching form", byName("Follow-Up Coaching Form"), LIBRARY)).toBe(false);
    });
  });

  it("without the library, only the full names count", () => {
    withFlag(true, () => expect(quoteNamesForm("create a transfer form", byName("Position Transfer Form"))).toBe(false));
  });

  it("a document the library does not have is still outside it", () => {
    withFlag(true, () => expect(outsideOf("Draft a vacation request form")).toBe("vacation request form"));
  });
});
