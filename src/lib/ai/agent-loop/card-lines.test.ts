import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ACCOUNT_LINE_LABELS, CARD_LINE_LABELS, cardLines, historyReply, withoutAppNotes, withoutCardLines } from "./card-lines";

/* QA's Bubbles live re-run 2 (22 Nov 2026, "saved ≠ card"). */
describe("card lines", () => {
  const faked =
    "Here's the updated Corrective Action Form for **Briony**.\n\n**Observation of Offense:** Briony did not put trash liners in.\n\n**Is payroll deduct applicable?** No, as you said.\n\nWarning level isn't set; tell me if it applies.\n\n[app note: this reply showed a card built with propose_form]";

  it("finds the card's own labelled lines, anywhere in the line, and not a bold word in a sentence", () => {
    expect(cardLines(faked).map((line) => line.label)).toEqual(["Observation of Offense", "Is payroll deduct applicable?"]);
    expect(cardLines("Noted the reason — **Reason for Resignation:** Second job.").map((line) => line.label)).toEqual(["Reason for Resignation"]);
    expect(cardLines("The card already cites the **Policy** that fits: **Standards of Conduct Policy, JBA Policy Manual p.12**.")).toEqual([]);
  });

  it("leaves out the card lines and never shows an app note", () => {
    expect(withoutAppNotes(withoutCardLines(faked))).toBe("Here's the updated Corrective Action Form for **Briony**.\n\nWarning level isn't set; tell me if it applies.");
  });

  it("shows an earlier card reply to the model as one stand-in line, with no note to copy", () => {
    const shown = historyReply(faked, "Corrective Action Form");
    /*
     * Changed on purpose (QA's live round 3, U21 T10–T12): the stand-in line now says what the card held, as data
     * ('Observation of Offense = "…"'), because without it the model rebuilt the card from one field and lost the rest. It is
     * still never a card line to imitate: no bold label, no "as you said", no app note.
     */
    expect(shown).not.toMatch(/app note|\*\*Observation of Offense|as you said/);
    expect(cardLines(shown)).toEqual([]);
    expect(shown).toMatch(/\[card shown under this reply: Corrective Action Form, made by propose_form[^\]]*; it held: [^\]]*Observation of Offense = "/);
  });

  it("every card label is one the rules book tells the model to write, or the exit form's own", () => {
    const book = readFileSync(new URL("./rules-book.ts", import.meta.url), "utf8");
    for (const label of CARD_LINE_LABELS.slice(0, 9)) expect(book, label).toContain(`**${label}`);
  });

  /* Port of Ask Sunny (its HR, 4 Dec 2026): a reply that says a card field is set, with the label in plain text, is a card line too. */
  it("a card label however it is written: plain, any case, or after \"set … to\"", () => {
    expect(cardLines("Noted. Type of Warning: Verbal Warning, as you said.").map((line) => line.label)).toEqual(["Type of Warning"]);
    expect(cardLines("I've set the type of warning to Verbal Warning.").map((line) => [line.label, line.value])).toEqual([["Type of Warning", "Verbal Warning."]]);
    expect(cardLines("Is payroll deduct applicable? No").map((line) => line.label)).toEqual(["Is payroll deduct applicable?"]);
    expect(withoutCardLines("Got it.\nObservation of Offense — Marisol left early twice.\nPress Create when ready.")).toBe("Got it.\nPress Create when ready.");
    /* Naming a field, or asking for it, sets nothing. */
    expect(cardLines("Is payroll deduct applicable? If so, how much?\nWhat Type of Warning should this be?\nThe policy is the one on the card.")).toEqual([]);
  });

  /* Daily scan, 31 Dec 2026: this reply is one line holding a card label; left out whole, it became the empty message the API refuses. */
  it("an earlier reply that is only card lines is kept, never shown to the model as an empty message", () => {
    const reply = "Brisa's last day worked is now saved as 12/27/2026. Just confirming: Brisa gave a two-week notice but the company is accepting it effective immediately.";
    expect(cardLines(reply).map((line) => line.label)).toEqual(["Last Day Worked"]);
    expect(historyReply(reply, null)).toBe(reply);
  });

  it("the coaching form's account is a card line, and can be left out on its own", () => {
    const reply = "Here's the Coaching Form.\n\n**Details of Coaching:** Going over weekly reviews.\n\n**Policy:** Attendance";
    expect(cardLines(reply).map((line) => line.label)).toEqual(["Details of Coaching", "Policy"]);
    expect(withoutCardLines(reply, ACCOUNT_LINE_LABELS)).toBe("Here's the Coaching Form.\n\n**Policy:** Attendance");
  });
});
