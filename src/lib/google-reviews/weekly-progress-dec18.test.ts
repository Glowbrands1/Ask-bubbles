import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseAdmin: () => ({}) }));

import { removedByGoogleByStore, removedByGoogleForMonth, type RemovedReview } from "./closed-month-changes";
import type { GoalRow } from "./goals";
import { windowGoalData } from "./leaderboard-window";
import { goalContext } from "./goals";
import { monthlyProgress, progressMonths, recentWeekStarts, weekOfInstant, weekWindow, WEEKS_SHOWN } from "./monthly-progress";
import { REVIEWS_SYNC_MINUTE, REVIEWS_SYNC_SCHEDULE } from "./sync-schedule";
import { readWeekGoalRows } from "./views";

/**
 * PORT FROM THE SIBLING APP (18 Dec 2026). Its manager asked for weekly totals beside the monthly ones ("i need to see
 * totals for the week then the month … maybe a picklist"), and for "just need note saying this X removed by google in
 * leaderboard". This app's weeks are its own: Monday to Sunday, Central, as the goal table's "This week" counts them.
 * Invented store names.
 */

const row = (storeCode: string, overrides: Partial<GoalRow> = {}): GoalRow => ({
  storeCode,
  displayName: `Invented ${storeCode}`,
  monthlyTarget: 10,
  baselineReviewId: `baseline-${storeCode}`,
  baselineReviewTime: "2025-12-01T06:00:00.000Z",
  countFrom: null,
  qualifyingThisWeek: 0,
  qualifyingLastWeek: 0,
  qualifyingMonthToDate: 0,
  historical: 0,
  ...overrides,
});

describe("the By week view's weeks: Monday to Sunday, Central", () => {
  it("are the last 13 Mondays, oldest first, ending with today's week", () => {
    const weeks = recentWeekStarts(WEEKS_SHOWN, "2026-12-18"); // a Friday
    expect(weeks).toHaveLength(13);
    expect(weeks.at(-1)).toBe("2026-12-14");
    expect(weeks[0]).toBe("2026-09-21");
    // On the Monday itself, that Monday's week is the current one; on the Sunday, it still is.
    expect(recentWeekStarts(1, "2026-12-14")).toEqual(["2026-12-14"]);
    expect(recentWeekStarts(1, "2026-12-20")).toEqual(["2026-12-14"]);
  });

  it("cross the year boundary: on Sat 2 Jan 2027 the current week opened Mon 28 Dec 2026", () => {
    expect(recentWeekStarts(3, "2027-01-02")).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(recentWeekStarts(1, "2027-01-04")).toEqual(["2027-01-04"]);
  });

  it("bucket an instant by its Central day: Sunday 11:30 PM Central is still the week before", () => {
    // Sun 20 Dec 2026, 23:30 Central = Mon 21 Dec, 05:30 UTC.
    expect(weekOfInstant("2026-12-21T05:30:00Z")).toBe("2026-12-14");
    // Mon 21 Dec, 00:30 Central = 06:30 UTC.
    expect(weekOfInstant("2026-12-21T06:30:00Z")).toBe("2026-12-21");
    // New Year's Eve at 11 PM Central (Thu) is in the week of Mon 28 Dec 2026, not a 2027 week.
    expect(weekOfInstant("2027-01-01T05:00:00Z")).toBe("2026-12-28");
  });

  it("read each week from its Monday's Central midnight, across daylight saving", () => {
    const later = new Date("2027-06-01T00:00:00Z");
    // DST ends Sun 1 Nov 2026: the week of Mon 26 Oct opens at 05:00 UTC (CDT) and runs to Mon 2 Nov 06:00 UTC (CST).
    expect(weekWindow("2026-10-26", later)).toEqual({ start: "2026-10-26T05:00:00.000Z", last: "2026-11-02T05:59:59.999Z" });
    expect(weekWindow("2026-11-02", later).start).toBe("2026-11-02T06:00:00.000Z");
    // DST starts Sun 14 Mar 2027: the week of Mon 8 Mar opens at 06:00 UTC and ends Mon 15 Mar 05:00 UTC.
    expect(weekWindow("2027-03-08", later)).toEqual({ start: "2027-03-08T06:00:00.000Z", last: "2027-03-15T04:59:59.999Z" });
    // The current week stops at now.
    expect(weekWindow("2026-12-14", new Date("2026-12-18T18:00:00Z")).last).toBe("2026-12-18T18:00:00.000Z");
    // Sunday 23:30 Central falls inside the week of Monday 14 Dec, Monday 00:30 Central does not.
    const dec14 = weekWindow("2026-12-14", later);
    expect("2026-12-21T05:30:00.000Z" <= dec14.last).toBe(true);
    expect("2026-12-21T06:30:00.000Z" <= dec14.last).toBe(false);
  });

  it("readWeekGoalRows asks the goal function for each week alone, and the week's count is its qualifyingThisWeek", async () => {
    const calls: Record<string, string>[] = [];
    const client = {
      rpc: async (name: string, args: Record<string, string>) => {
        expect(name).toBe("google_review_goal_counts_v2");
        calls.push(args);
        return { data: [{ store_code: "A", display_name: "Invented A", monthly_target: 10, week_count: calls.length, last_week_count: 0, month_count: 0, historical_count: 0 }], error: null };
      },
    };
    const now = new Date("2026-12-18T18:00:00Z");
    const weeks = await readWeekGoalRows(now, client as never);
    expect(weeks.map((w) => w.week)).toEqual(recentWeekStarts(13, "2026-12-18"));
    expect(calls).toHaveLength(13);
    const current = calls.find((args) => args.p_week_start === "2026-12-14T06:00:00.000Z")!;
    expect(current).toEqual({ p_prev_week_start: "2026-12-14T06:00:00.000Z", p_week_start: "2026-12-14T06:00:00.000Z", p_month_start: "2026-12-14T06:00:00.000Z", p_now: "2026-12-18T18:00:00.000Z" });
    expect(calls.find((args) => args.p_week_start === "2026-10-26T05:00:00.000Z")!.p_now).toBe("2026-11-02T05:59:59.999Z");
  });
});

describe("monthlyProgress carries each store's weeks", () => {
  const today = "2026-12-18";
  const perMonth = progressMonths(today).map((month) => ({ month, rows: [row("A"), row("B")] }));
  const perWeek = recentWeekStarts(13, today).map((week, i) => ({ week, rows: [row("A", { qualifyingThisWeek: i }), row("B", { qualifyingThisWeek: 1 })] }));

  it("oldest first, as read; absent when the weeks were not read", () => {
    const progress = monthlyProgress(perMonth, today, undefined, undefined, undefined, perWeek);
    expect(progress.weekStarts).toEqual(recentWeekStarts(13, today));
    expect(progress.rows[0]!.weeks).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(progress.rows[1]!.weeks).toEqual(Array(13).fill(1));
    const without = monthlyProgress(perMonth, today);
    expect(without).not.toHaveProperty("weekStarts");
    expect(without.rows[0]).not.toHaveProperty("weeks");
  });
});

describe('"N removed by Google": any month, the current one included', () => {
  const removed = (id: string, storeCode: string, createdAt: string, removedAt: string, starRating = 5): RemovedReview => ({
    id,
    storeCode,
    googleReviewId: `g-${id}`,
    starRating,
    createdAt,
    removedAt,
  });
  const reviews = [
    removed("nov-after", "A", "2026-11-19T16:00:00Z", "2026-12-05T12:10:00Z"), // removed after November closed
    removed("nov-during", "A", "2026-11-02T16:00:00Z", "2026-11-20T12:10:00Z"), // removed during November
    removed("dec", "B", "2026-12-03T16:00:00Z", "2026-12-08T12:10:00Z"), // this month
    removed("dec", "B", "2026-12-03T16:00:00Z", "2026-12-08T12:10:00Z"), // the same review twice
    removed("two-star", "B", "2026-12-04T16:00:00Z", "2026-12-08T12:10:00Z", 2), // never counted
    removed("before-baseline", "A", "2025-11-20T16:00:00Z", "2026-12-08T12:10:00Z"), // before counting
  ];
  const rules = [row("A"), row("B")];

  it("counts each counted review in the month it counted in, whenever Google removed it", () => {
    const months = ["2026-10", "2026-11", "2026-12"];
    const byStore = removedByGoogleByStore(reviews, rules, months);
    expect(byStore.get("A")).toEqual([0, 2, 0]);
    expect(byStore.get("B")).toEqual([0, 0, 1]);
    expect(removedByGoogleForMonth(reviews, rules, "2026-12")).toEqual({ A: 0, B: 1 });
    expect(removedByGoogleForMonth(reviews, rules, "2026-11")).toEqual({ A: 2, B: 0 });
    // A month shown before the store counted carries none.
    expect(removedByGoogleByStore(reviews, rules, months, new Map([["A", [false, true, false]]])).get("A")).toEqual([0, 0, 0]);
  });

  it("rides on monthlyProgress with the closed-month changes, and adds up over the leaderboard's L3", () => {
    const today = "2026-12-10";
    const perMonth = progressMonths(today).map((month) => ({ month, rows: rules }));
    const progress = monthlyProgress(perMonth, today, undefined, { removed: reviews });
    const nov = progress.months.indexOf("2026-11");
    const dec = progress.months.indexOf("2026-12");
    expect(progress.rows[0]!.removedByGoogle![nov]).toBe(2);
    // removedAfterClose keeps only what Google removed after November ended.
    expect(progress.rows[0]!.removedAfterClose![nov]).toBe(1);
    expect(progress.rows[1]!.removedByGoogle![dec]).toBe(1);
    expect(progress.rows[1]!.removedAfterClose![dec]).toBe(0);
    // L3 on 10 Dec is Sep – Nov.
    expect(windowGoalData({ context: goalContext(today), rows: rules }, progress, "l3").removedByGoogle).toEqual({ A: 2, B: 0 });
    // With the changes off, nothing carries it.
    expect(windowGoalData({ context: goalContext(today), rows: rules }, monthlyProgress(perMonth, today), "l3")).not.toHaveProperty("removedByGoogle");
  });
});

describe("the red note's schedule is this app's cron", () => {
  it("names the minute vercel.json runs /api/google-reviews/cron at", () => {
    const vercel = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8")) as { crons: { path: string; schedule: string }[] };
    const cron = vercel.crons.find((entry) => entry.path === "/api/google-reviews/cron")!;
    expect(cron.schedule).toBe(`${REVIEWS_SYNC_MINUTE} * * * *`);
    expect(REVIEWS_SYNC_SCHEDULE).toContain(`:${REVIEWS_SYNC_MINUTE}`);
  });
});

describe("every chat reads the same weeks and removals (read_reviews' by_week and removed_by_google)", () => {
  it("keys each store by name and number; weeks by Monday, oldest first; only months with a removal", async () => {
    const { byWeekFor, removedByGoogleFor, formatReviewMonthsSection } = await import("@/lib/ai/google-reviews-chat");
    const today = "2026-12-10";
    const rules = [row("219"), row("225")];
    const perMonth = progressMonths(today).map((month) => ({ month, rows: rules }));
    const perWeek = recentWeekStarts(13, today).map((week, i) => ({ week, rows: [row("219", { qualifyingThisWeek: i }), row("225")] }));
    const removed: RemovedReview[] = [
      { id: "x", storeCode: "219", googleReviewId: "g-x", starRating: 5, createdAt: "2026-12-02T16:00:00Z", removedAt: "2026-12-04T16:00:00Z" },
    ];
    const progress = monthlyProgress(perMonth, today, undefined, { removed }, undefined, perWeek);
    const weeks = byWeekFor(progress, [{ storeCode: "219" }])!;
    const [key] = Object.keys(weeks);
    expect(key).toMatch(/^Invented 219 \(store .+\)$/);
    expect(Object.keys(weeks[key!]!)).toEqual(recentWeekStarts(13, today));
    expect(weeks[key!]!["2026-12-07"]).toBe(12);
    expect(Object.values(removedByGoogleFor(progress, rules)!)).toEqual([{ "2026-12": 1 }, {}]);
    // Off: no weeks read, no removals read.
    expect(byWeekFor(monthlyProgress(perMonth, today), rules)).toBeUndefined();
    expect(removedByGoogleFor(monthlyProgress(perMonth, today), rules)).toBeUndefined();
    const text = formatReviewMonthsSection({ progress, rows: rules, ownStoreCodes: new Set() });
    expect(text).toMatch(/Invented 219 \(store [^)]+\): Dec: 1 removed by Google\./);
    expect(text).toMatch(/Invented 225 \(store [^)]+\): none\./);
  });
});

describe("the main chat's block names each store's older reviews and when the figures update", () => {
  it("as the page's All imported reviews holds them, never as a goal figure", async () => {
    const { formatGoogleReviewsBlock } = await import("@/lib/ai/google-reviews-chat");
    const block = formatGoogleReviewsBlock({
      context: goalContext("2026-12-18"),
      rows: [row("219", { historical: 412, qualifyingMonthToDate: 4 }), row("225", { historical: 0 })],
      ownStoreCodes: new Set(["219"]),
      lastSyncAt: "2026-12-18T17:23:00Z",
      now: new Date("2026-12-18T18:00:00Z"),
    });
    expect(block).toContain("412 older reviews held (from before it started counting toward the goal");
    expect(block.match(/older reviews held/g)).toHaveLength(1);
    expect(block).toContain("Checks Google for new reviews every hour (1:23, 2:23, 3:23…). A new review shows up on Google Reviews in the sidebar within about an hour.");
  });
});
