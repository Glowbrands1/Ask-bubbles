// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
import { monthlyProgress, progressMonths, recentWeekStarts } from "@/lib/google-reviews/monthly-progress";
import { REVIEWS_SYNC_SCHEDULE } from "@/lib/google-reviews/sync-schedule";
import type { StoreSummary } from "@/lib/google-reviews/views";

import type { ReviewsData } from "./load";
import { ReviewsDashboard } from "./reviews-dashboard";
import { MonthlyTable } from "./reviews-monthly";

/**
 * PORT FROM THE SIBLING APP (18 Dec 2026). Its manager's words: "when does it sync" / "can we put a red note on top for
 * that"; "its confusing, can you pls make it easy in the eyes"; "i need to see totals for the week then the month …
 * maybe a picklist"; "just need note saying this X removed by google in leaderboard". Invented store names.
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

/** Maple Row: 12 in October (met), 8 in November (close), 3 in December so far; Cedar Point 2 every month. */
function perMonth() {
  return progressMonths(TODAY).map((month) => ({
    month,
    rows: [row("A", "Maple Row", month === "2026-10" ? 12 : month === "2026-11" ? 8 : 3), row("B", "Cedar Point", 2)],
  }));
}

function perWeek() {
  return recentWeekStarts(13, TODAY).map((week, i) => ({
    week,
    rows: [{ ...row("A", "Maple Row", 0), qualifyingThisWeek: i }, { ...row("B", "Cedar Point", 0), qualifyingThisWeek: 1 }],
  }));
}

const removed: RemovedReview[] = [
  { id: "r1", storeCode: "A", googleReviewId: "g1", starRating: 5, createdAt: "2026-11-19T16:00:00.000Z", removedAt: "2026-12-05T12:10:00.000Z" },
];

const cellOf = (store: string, month: string) => {
  const table = screen.getByRole("table", { name: "Qualifying reviews by month" });
  const tr = within(table).getByText(store).closest("tr")!;
  const headers = within(table).getAllByRole("columnheader").map((th) => th.textContent ?? "");
  const position = headers.findIndex((text) => text.startsWith(month));
  return tr.children[position] as HTMLElement;
};

describe("the month table, one look", () => {
  it("colours each month against the store's target: met, close, below, with a key", () => {
    render(<MonthlyTable monthly={monthlyProgress(perMonth(), TODAY)} store={null} today={TODAY} />);
    expect(cellOf("Maple Row", "Oct").querySelector("[data-band]")!.getAttribute("data-band")).toBe("met");
    expect(cellOf("Maple Row", "Nov").querySelector("[data-band]")!.getAttribute("data-band")).toBe("close");
    expect(cellOf("Cedar Point", "Nov").querySelector("[data-band]")!.getAttribute("data-band")).toBe("below");
    // Green and amber figures, no filled bubble (18 Dec 2026: "can just the font number be green").
    const met = cellOf("Maple Row", "Oct").querySelector("[data-band]")!;
    expect(met.className).toContain("text-status-outperforming");
    expect(met.className).not.toMatch(/\bbg-|rounded-full/);
    expect(cellOf("Maple Row", "Nov").querySelector("[data-band]")!.className).toContain("text-status-attention");
    const key = screen.getByRole("list", { name: "Key" });
    expect(key.textContent).toContain("10+Target met");
    expect(key.textContent).toContain("7–9Close");
    expect(key.textContent).toContain("0–6Below");
  });

  it('says "1 removed", not a minus sign, with the full words for screen readers, and a key line', () => {
    render(<MonthlyTable monthly={monthlyProgress(perMonth(), TODAY, undefined, { removed })} store={null} today={TODAY} />);
    const november = cellOf("Maple Row", "Nov");
    expect(november.textContent).toContain("8");
    expect(november.textContent).toContain("1 removed");
    expect(november.textContent).not.toContain("−");
    expect(november.textContent).toContain("1 removed by Google after Nov 30");
    expect(screen.getByRole("list", { name: "Key" }).textContent).toContain("Google took it down after the month closed");
  });
});

describe('the current month and week are highlighted (18 Dec 2026: "can we highlight the current to date?")', () => {
  it("tints the current month's column, heading to total, and the current week's", () => {
    render(<MonthlyTable monthly={monthlyProgress(perMonth(), TODAY, undefined, undefined, undefined, perWeek())} store={null} today={TODAY} />);
    const table = screen.getByRole("table", { name: "Qualifying reviews by month" });
    const current = table.querySelectorAll("[data-current]");
    // The heading, two stores and the total row.
    expect(current).toHaveLength(4);
    expect(current[0]!.textContent).toBe("Dec 2026to date");
    fireEvent.change(screen.getByLabelText("Show totals"), { target: { value: "week" } });
    const weeks = screen.getByRole("table", { name: "Qualifying reviews by week" });
    expect(weeks.querySelectorAll("[data-current]")).toHaveLength(4);
    expect(weeks.querySelector("th[data-current]")!.textContent).toBe("Dec 7to date");
  });
});

describe('"Show totals": By month or By week', () => {
  it("switches to the last 13 weeks, Monday to Sunday, with a 13-week total", () => {
    render(<MonthlyTable monthly={monthlyProgress(perMonth(), TODAY, undefined, undefined, undefined, perWeek())} store={null} today={TODAY} />);
    fireEvent.change(screen.getByLabelText("Show totals"), { target: { value: "week" } });
    const table = screen.getByRole("table", { name: "Qualifying reviews by week" });
    const headers = within(table).getAllByRole("columnheader").map((th) => th.textContent ?? "");
    // 10 Dec 2026 is a Thursday: this week opened Monday 7 Dec; 13 weeks back is Monday 14 Sep.
    expect(headers).toContain("Dec 7to date");
    expect(headers).toContain("Sep 14");
    expect(headers.at(-1)).toBe("Total13 weeks");
    const maple = within(table).getByRole("row", { name: /Maple Row/ });
    // 0 + 1 + … + 12 = 78.
    expect(maple.lastElementChild!.textContent).toBe("78");
    const all = within(table).getByRole("row", { name: /All stores shown/ });
    expect(all.lastElementChild!.textContent).toBe(String(78 + 13));
  });

  it("offers no picklist when the weeks could not be read", () => {
    render(<MonthlyTable monthly={monthlyProgress(perMonth(), TODAY)} store={null} today={TODAY} />);
    expect(screen.queryByLabelText("Show totals")).toBeNull();
  });
});

describe("the red note and the leaderboard's \"removed by Google\"", () => {
  const store = (code: string): StoreSummary =>
    ({ storeCode: code, displayName: `Store ${code}`, reviewCount: 100, averageRating: 4.5, ratings: [1, 2, 3, 4, 90], lastSyncAt: "2026-12-10T15:23:10Z", lastSyncStatus: "complete" }) as StoreSummary;
  const rows = [row("219", "Store 219", 6), row("225", "Store 225", 11)];
  const data = (goals: ReviewsData["goals"], month: string): ReviewsData => ({
    query: { store: null, rating: null, reply: null, from: null, to: null, removed: false, page: 1 },
    stores: rows.map((r) => store(r.storeCode)),
    trend: [],
    period: "month",
    page: null,
    goals,
    rank: "month",
    month,
  });

  it("the Overview opens with a red note giving this app's schedule and the last refresh in CT", () => {
    render(<ReviewsDashboard tab="overview" status="connected" data={data({ context: goalContext(TODAY), rows }, "2026-12")} />);
    expect(screen.getByTestId("reviews-sync-schedule").textContent).toBe(REVIEWS_SYNC_SCHEDULE);
    expect(REVIEWS_SYNC_SCHEDULE).toContain(":23");
    expect(screen.getByTestId("reviews-last-synced").textContent).toBe("Last refreshed Dec 10, 9:23 AM CT.");
  });

  it('the Overview no longer shows the "Historical — not yet counted" tile (18 Dec 2026: "should we remove this or nto" / "yes")', () => {
    render(<ReviewsDashboard tab="overview" status="connected" data={data({ context: goalContext(TODAY), rows }, "2026-12")} />);
    expect(screen.queryByText(/Historical — not yet counted/)).toBeNull();
    expect(screen.getByText("All imported reviews")).toBeTruthy();
  });

  it("the live month: a store's figure says how many counted this month Google removed", () => {
    render(<ReviewsDashboard tab="leaderboard" status="connected" data={data({ context: goalContext(TODAY), rows, removedByGoogle: { "219": 2, "225": 0 } }, "2026-12")} />);
    const item = screen.getAllByRole("listitem").find((li) => li.textContent?.includes("Store 219"))!;
    expect(item.textContent).toContain("2 removed by Google");
    const other = screen.getAllByRole("listitem").find((li) => li.textContent?.includes("Store 225"))!;
    expect(other.textContent).not.toContain("removed by Google");
    expect(screen.getByText(/“Removed by Google” counts reviews counted in this period/)).toBeTruthy();
  });

  it("a closed month too", () => {
    render(<ReviewsDashboard tab="leaderboard" status="connected" data={data({ context: closedMonthContext("2026-11"), rows, removedByGoogle: { "219": 3 } }, "2026-11")} />);
    const item = screen.getAllByRole("listitem").find((li) => li.textContent?.includes("Store 219"))!;
    expect(item.textContent).toContain("3 removed by Google");
  });
});

/*
 * With the month-end close buffer (GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED, `reviews-close-buffer-dec18.dom.test.tsx`) the
 * redesigned table keeps the closing month's label, and its "N removed" counts only removals at or after the closing
 * instant: one inside the buffer lowered the figure before it was final.
 */
describe("the one-look table inside the close buffer", () => {
  const today = "2026-12-04";
  const insideBuffer: RemovedReview = { ...removed[0]!, id: "r-in", googleReviewId: "g-in", removedAt: "2026-12-02T15:00:00.000Z" };
  const afterBuffer: RemovedReview = { ...removed[0]!, id: "r-after", googleReviewId: "g-after", removedAt: "2026-12-03T15:00:00.000Z" };
  const monthsOf = () => progressMonths(today).map((month) => ({ month, rows: [row("A", "Maple Row", month === "2026-11" ? 8 : 3), row("B", "Cedar Point", 2)] }));
  const closing = { month: "2026-11", finalOn: "2026-12-03", closesAt: "2026-12-03T06:00:00.000Z", state: "awaiting_sync" as const };

  it("on: November's header says it is closing, and only the removal after the buffer shows as removed", () => {
    render(<MonthlyTable monthly={monthlyProgress(monthsOf(), today, undefined, { removed: [insideBuffer, afterBuffer] }, { days: 2, closing })} store={null} today={today} />);
    const table = screen.getByRole("table", { name: "Qualifying reviews by month" });
    expect(table.querySelector("th [data-closing]")!.textContent).toBe("Closing — final once the closing sync runs");
    const november = within(table).getByText("Maple Row").closest("tr")!.querySelectorAll("td")[[...progressMonths(today)].reverse().indexOf("2026-11")]!;
    expect(november.textContent).toContain("1 removed by Google after Nov 30");
  });

  it("off: both removals after Nov 30 count, and no closing label", () => {
    render(<MonthlyTable monthly={monthlyProgress(monthsOf(), today, undefined, { removed: [insideBuffer, afterBuffer] })} store={null} today={today} />);
    const table = screen.getByRole("table", { name: "Qualifying reviews by month" });
    expect(table.querySelector("[data-closing]")).toBeNull();
    const november = within(table).getByText("Maple Row").closest("tr")!.querySelectorAll("td")[[...progressMonths(today)].reverse().indexOf("2026-11")]!;
    expect(november.textContent).toContain("2 removed by Google after Nov 30");
  });
});
