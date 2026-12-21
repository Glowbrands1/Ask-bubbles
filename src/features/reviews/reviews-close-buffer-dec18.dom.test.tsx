// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import type { ClosingMonth } from "@/lib/google-reviews/close-buffer";
import type { GoalRow } from "@/lib/google-reviews/goals";
import { monthlyProgress, progressMonths } from "@/lib/google-reviews/monthly-progress";

import { MonthlyTable } from "./reviews-monthly";

/**
 * GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED (port from the sibling app; managers, 11 and 18 Dec 2026: "a 1–2 day buffer /
 * month-end close sync"). On 2 Dec November is not final yet: its column says "Closing — final on Dec 3". Off (no
 * `closing`), the header is as before. Invented store name.
 */
afterEach(cleanup);

const TODAY = "2026-12-02";
const row = (month: string): GoalRow => ({
  storeCode: "A", displayName: "Maple Row", monthlyTarget: 10, baselineReviewId: "baseline-A", baselineReviewTime: "2025-12-01T06:00:00.000Z",
  countFrom: null, qualifyingThisWeek: 0, qualifyingLastWeek: 0, qualifyingMonthToDate: month === "2026-11" ? 7 : 2, historical: 0,
});
const perMonth = progressMonths(TODAY).map((month) => ({ month, rows: [row(month)] }));
const closing: ClosingMonth = { month: "2026-11", finalOn: "2026-12-03", closesAt: "2026-12-03T06:00:00.000Z", state: "closing" };

function novHeader(): string | null {
  const table = screen.getByRole("table", { name: "Qualifying reviews by month" });
  return within(table).getAllByRole("columnheader").find((th) => th.textContent?.startsWith("Nov"))?.textContent ?? null;
}

describe("the Month by month table inside the close buffer", () => {
  it("off: November's header is as before", () => {
    render(<MonthlyTable monthly={monthlyProgress(perMonth, TODAY)} store={null} today={TODAY} />);
    expect(novHeader()).toBe("Nov");
  });

  it("on: November says it is closing and when it becomes final; past the buffer, once the closing sync runs", () => {
    render(<MonthlyTable monthly={monthlyProgress(perMonth, TODAY, new Map(), undefined, { days: 2, closing })} store={null} today={TODAY} />);
    expect(novHeader()).toBe("NovClosing — final on Dec 3");
    cleanup();
    render(<MonthlyTable monthly={monthlyProgress(perMonth, "2026-12-04", new Map(), undefined, { days: 2, closing: { ...closing, state: "awaiting_sync" } })} store={null} today="2026-12-04" />);
    expect(novHeader()).toBe("NovClosing — final once the closing sync runs");
  });
});
