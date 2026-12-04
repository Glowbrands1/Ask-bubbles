// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { OFFER_ACCEPTANCE, OFFER_BENEFIT_LINES, assistantManagerOfferDocument } from "@/lib/forms/offer-letter-library";

import { DocumentSurface } from "./document/document-surface";

/**
 * The offer letter, opened the way a manager fills it. The numbers, bullets
 * and dates are inputs. The benefits and the acceptance are the letter's own
 * wording, not fields.
 */

const EDITABLE = ["ai", "manager", "employee", "system"] as const;

afterEach(cleanup);

describe("the Assistant Manager offer letter on the fill surface", () => {
  it("lets the manager change the pay, and keeps the benefits and acceptance as text", async () => {
    const user = userEvent.setup();
    const onValue = vi.fn();
    const document = assistantManagerOfferDocument();
    render(
      <DocumentSurface
        document={document}
        mode="fill"
        variant={null}
        editable={EDITABLE}
        values={{ values: { pay_line: "$18.50 per hour" }, checked: {}, filledBy: {} }}
        onValue={onValue}
      />,
    );

    const pay = screen.getByLabelText("Hourly pay");
    expect(pay).toBeInstanceOf(HTMLInputElement);
    expect(pay).not.toHaveProperty("readOnly", true);
    await user.type(pay, "0");
    const written = onValue.mock.calls.filter((call) => call[0] === "pay_line").map((call) => String(call[1]));
    expect(written.some((value) => value !== "$18.50 per hour")).toBe(true);

    for (const line of OFFER_BENEFIT_LINES) {
      expect(screen.getByText(line)).toBeTruthy();
    }
    expect(screen.getByText(OFFER_ACCEPTANCE)).toBeTruthy();
    expect(screen.queryByLabelText("Signature")).toBeNull();
  });
});
