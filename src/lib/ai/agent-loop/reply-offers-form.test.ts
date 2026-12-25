import { describe, expect, it } from "vitest";

import { replyOffersFormFor } from "./reply-offers-form";

/** Port from the sibling app (its production chat, 24 Dec 2026): whose form the app's own offer says it is. */
describe("replyOffersFormFor", () => {
  const names = ["Remy Calder", "Remy"];
  const offers = (reply: string, form = "General Manager Performance EPP") => replyOffersFormFor(reply, form, names);

  it("reads the offer the manager was answering", () => {
    expect(offers("If you want something on file, I can start the **General Manager Performance EPP** for Remy now, using what we've worked out (training with Juno). Want me to put that draft together?")).toBe(true);
    expect(offers("Want me to start the General Manager Performance EPP form for **Remy Calder**?")).toBe(true);
    expect(offers("Want me to start the General Manager Performance EPP for Remy, or change the plan first?")).toBe(true);
    expect(offers("Want me to draft Remy's General Manager Performance EPP?")).toBe(true);
  });

  it("is not an offer for this person alone, of this form, or at all", () => {
    expect(offers("Want me to start the General Manager Performance EPP for Remy or Juno?")).toBe(false);
    expect(offers("Want me to start the General Manager Performance EPP for Remy, Juno and Rowan?")).toBe(false);
    expect(offers("Want me to start the General Manager Performance EPP for Juno, with Remy as the trainer?")).toBe(false);
    expect(offers("Want me to start the General Manager Performance EPP for Remy's trainer?")).toBe(false);
    expect(offers("Want me to start the New General Manager Performance EPP Review for Remy?")).toBe(false);
    expect(offers("Want me to start the Team Member Performance EPP for Remy?")).toBe(false);
    expect(offers("Remy finished the General Manager Performance EPP for Remy last week.")).toBe(false);
    expect(offers("The General Manager Performance EPP for Remy is already on file. Want me to start a Coaching Form?")).toBe(false);
    expect(offers("I can't start the General Manager Performance EPP for Remy. Want me to ask HR?")).toBe(false);
    expect(offers("I can start the General Manager Performance EPP for Remy.")).toBe(false);
    // Full names: the first name inside "Remy Calder" is not a shorter offer that skips the second person, nor another Remy.
    expect(offers("Want me to start the General Manager Performance EPP for Remy Calder or Juno Marsh?")).toBe(false);
    expect(offers("Want me to start the General Manager Performance EPP for Remy Calder and Juno Marsh?")).toBe(false);
    expect(offers("Want me to start the General Manager Performance EPP for Remy Marsh?")).toBe(false);
  });
});
