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
vi.mock("@/components/brand-mark", () => ({ BuffCitySoapLogo: () => null }));

import type { RemovedReview } from "@/lib/google-reviews/closed-month-changes";
import { closedMonthContext, goalContext, type GoalRow } from "@/lib/google-reviews/goals";
import { monthlyProgress, progressMonths } from "@/lib/google-reviews/monthly-progress";
import type { StoreSummary } from "@/lib/google-reviews/views";

import type { ReviewsData } from "./load";
import { ReviewsDashboard } from "./reviews-dashboard";
import { MonthlyTable } from "./reviews-monthly";

/**
 * GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED (port from the sibling app, 10 Dec 2026). The report there: a screenshot
 * showed every location at 10+ November Google reviews, but several finished below the minimum; a removal found after
 * November closed had lowered its figure with nothing on screen to say so. With the flag on, the Month by month table
 * and the leaderboard's closed month say how many counted reviews Google removed after the month ended. Off (no
 * `removedAfterClose`), both render as before. Invented store names.
 */
afterEach(cleanup);

const TODAY = "2026-12-10";

const row = (storeCode: string, displayName: string, monthToDate: number): GoalRow => ({
  storeCode,
  displayName,
  monthlyTarget: 10,
  baselineReviewId: `baseline-${storeCode}`,
  baselineReviewTime: "2025-12-01T06:00:00.000Z",
  countFrom: null,
  qualifyingThisWeek: 0,
  qualifyingLastWeek: 0,
  qualifyingMonthToDate: monthToDate,
  historical: 0,
});

const removed: RemovedReview[] = Array.from({ length: 5 }, (_, i) => ({
  id: `burst-${i}`,
  storeCode: "A",
  googleReviewId: `g-${i}`,
  starRating: 5,
  createdAt: `2026-11-19T16:0${i}:00.000Z`,
  removedAt: "2026-12-05T12:10:00.000Z",
}));

function sample() {
  return progressMonths(TODAY).map((month) => ({
    month,
    rows: [row("A", "Maple Row", month === "2026-11" ? 6 : 2), row("B", "Cedar Point", 3)],
  }));
}

describe("the Month by month table", () => {
  it("off: no removal note and no legend line", () => {
    render(<MonthlyTable monthly={monthlyProgress(sample(), TODAY)} store={null} today={TODAY} />);
    expect(screen.queryByText(/removed by Google/i)).toBeNull();
  });

  it('on: November reads "6 · 5 removed by Google after Nov 30", with a legend line; the figure is unchanged', () => {
    render(<MonthlyTable monthly={monthlyProgress(sample(), TODAY, undefined, { removed })} store={null} today={TODAY} />);
    const table = screen.getByRole("table", { name: "Qualifying reviews by month" });
    const maple = within(table).getByText("Maple Row").closest("tr")!;
    // Newest month first since 18 Dec 2026 (port from the sibling app): December, then November.
    const november = maple.querySelectorAll("td")[[...progressMonths(TODAY)].reverse().indexOf("2026-11")]!;
    // Changed on purpose (port from the sibling app, 18 Dec 2026: "28 −1" read as 27): a small "5 removed" shows beside
    // the figure, the full words stay in its tooltip and for screen readers.
    expect(november.textContent).toBe("65 removed5 removed by Google after Nov 30");
    // The total row adds them up; Cedar Point has none, so it shows none.
    const cedar = within(table).getByText("Cedar Point").closest("tr")!;
    expect(cedar.textContent).not.toContain("removed by Google");
    // The legend line is now the table's key (18 Dec 2026).
    expect(screen.getByRole("list", { name: "Key" }).textContent).toContain("Google took it down after the month closed");
  });
});

describe("the leaderboard, one closed month", () => {
  const store = (code: string): StoreSummary =>
    ({ storeCode: code, displayName: `Store ${code}`, reviewCount: 100, averageRating: 4.5, ratings: [1, 2, 3, 4, 90] }) as StoreSummary;
  const rows = [row("219", "Store 219", 6), row("225", "Store 225", 11)];
  /*
   * Changed on purpose (port from the sibling app, 18 Dec 2026: "just need note saying this X removed by google in
   * leaderboard"): the leaderboard reads `removedByGoogle`, any period, and says "N removed by Google".
   */
  const data = (removedByGoogle?: Record<string, number>): ReviewsData => ({
    query: { store: null, rating: null, reply: null, from: null, to: null, removed: false, page: 1 },
    stores: rows.map((r) => store(r.storeCode)),
    trend: [],
    period: "month",
    page: null,
    goals: { context: closedMonthContext("2026-11"), rows, ...(removedByGoogle ? { removedByGoogle } : {}) },
    rank: "month",
    month: "2026-11",
  });

  it("off: as before", () => {
    render(<ReviewsDashboard tab="leaderboard" status="not_connected" data={data()} />);
    expect(screen.queryAllByText(/removed by Google/i)).toEqual([]);
  });

  it("on: the store's November says how many Google removed after Nov 30, and the footnote explains it", () => {
    render(<ReviewsDashboard tab="leaderboard" status="not_connected" data={data({ "219": 5, "225": 0 })} />);
    const item = screen.getAllByRole("listitem").find((li) => li.textContent?.includes("Store 219"))!;
    expect(item.textContent).toContain("5 removed by Google");
    const other = screen.getAllByRole("listitem").find((li) => li.textContent?.includes("Store 225"))!;
    expect(other.textContent).not.toContain("removed by Google");
    expect(screen.getByText(/“Removed by Google” counts reviews counted in this period/)).toBeTruthy();
  });

  it("the live month never carries the closed month's after-close count", () => {
    // Changed on purpose (18 Dec 2026): the live month now says what Google removed from it (removedByGoogle,
    // `reviews-week-totals-dec18.dom.test.tsx`), but a removedAfterClose handed to it still shows nothing.
    const live = { ...data(), goals: { context: goalContext(TODAY), rows, removedAfterClose: { "219": 5 } }, month: "2026-12" };
    render(<ReviewsDashboard tab="leaderboard" status="not_connected" data={live} />);
    expect(screen.queryAllByText(/removed by Google/i)).toEqual([]);
  });
});
