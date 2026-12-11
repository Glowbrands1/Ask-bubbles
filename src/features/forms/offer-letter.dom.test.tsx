// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { OFFER_ACCEPTANCE, OFFER_BENEFIT_LINES, assistantManagerOfferDocument, generalManagerOfferDocument } from "@/lib/forms/offer-letter-library";

import { DocumentSurface } from "./document/document-surface";
import { ResponsiveForm } from "./document/responsive-form";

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

describe("the General Manager bonus location, as it is typed", () => {
  function BonusLocation({ storeCheck }: { storeCheck?: boolean }) {
    const [bonusLocation, setBonusLocation] = useState("");
    return (
      <ResponsiveForm
        document={generalManagerOfferDocument()}
        variant={null}
        values={{ values: { bonus_location: bonusLocation }, checked: {} }}
        storeCheck={storeCheck}
        onValue={(key, value) => {
          if (key === "bonus_location") setBonusLocation(value);
        }}
      />
    );
  }

  it("asks for a valid store when the bonus location is not one (OFFER_STORE_CHECK_EARLY_ENABLED on: the server sends offerStoreCheck)", async () => {
    const user = userEvent.setup();
    render(<BonusLocation storeCheck />);
    expect(screen.queryByText(/Enter a valid store/)).toBeNull();
    await user.type(screen.getByLabelText("Bonus location"), "Atlantis");
    expect(screen.getByText(/Atlantis/)).toBeTruthy();
    expect(screen.getByText(/Enter a valid store/)).toBeTruthy();
    expect(screen.getByLabelText("Bonus location").getAttribute("aria-invalid")).toBe("true");
  });

  it("says nothing under the field with the flag off, as before", async () => {
    const user = userEvent.setup();
    render(<BonusLocation />);
    await user.type(screen.getByLabelText("Bonus location"), "Atlantis");
    expect(screen.queryByText(/Enter a valid store/)).toBeNull();
    expect(screen.getByLabelText("Bonus location").getAttribute("aria-invalid")).toBeNull();
  });
});
