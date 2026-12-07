// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ASSISTANT_MANAGER_OFFER_KEY, GENERAL_MANAGER_OFFER_KEY } from "@/lib/forms/offer-letter-library";
import { detectTemplateIntent } from "@/lib/forms/template-intent";

import { OfferLetterButton } from "./offer-letter-button";

afterEach(cleanup);

describe("the Offer Letter shortcut", () => {
  it("asks for the role, then sends the sentence that opens that letter", async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    render(<OfferLetterButton variant="chip" onChoose={onChoose} />);

    expect(screen.queryByRole("button", { name: "Assistant Manager" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Offer Letter" }));
    expect(screen.getByRole("group", { name: "Which role is this offer letter for?" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Assistant Manager" }));
    const phrase = onChoose.mock.calls[0]?.[0] as string;
    expect(phrase).toMatch(/assistant manager offer letter/i);
    expect(detectTemplateIntent(phrase)).toEqual({ kind: "explicit", templateKey: ASSISTANT_MANAGER_OFFER_KEY });

    cleanup();
    onChoose.mockClear();
    render(<OfferLetterButton variant="shortcut" onChoose={onChoose} />);
    await user.click(screen.getByRole("button", { name: "Offer Letter" }));
    await user.click(screen.getByRole("button", { name: "General Manager" }));
    const general = onChoose.mock.calls[0]?.[0] as string;
    expect(detectTemplateIntent(general)).toEqual({ kind: "explicit", templateKey: GENERAL_MANAGER_OFFER_KEY });
  });
});
