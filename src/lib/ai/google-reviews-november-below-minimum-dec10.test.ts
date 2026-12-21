import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { APPROVED_GOOGLE_STORES } from "@/config/company/google-reviews";
import {
  countedMonthOf,
  monthEndLabel,
  removedAfterCloseByStore,
  removedAfterCloseForMonth,
  type RemovedReview,
} from "@/lib/google-reviews/closed-month-changes";
import { goalContext, type GoalRow } from "@/lib/google-reviews/goals";
import { monthlyProgress, progressMonths, type MonthlyProgress } from "@/lib/google-reviews/monthly-progress";

import { appConfig } from "./agent-loop/app-config";
import { dataToolSpecs, readReviews } from "./agent-loop/data-tools";
import { loadGoogleReviewsChatBlock } from "./google-reviews-chat-read";
import type { AccessScope } from "@/types";

/**
 * ============================================================================
 * "THE ASK SUNNY SCREENSHOT SHOWED ALL SALONS AT 10+ NOVEMBER GOOGLE REVIEWS, BUT SEVERAL FINISHED BELOW THE MINIMUM"
 * ============================================================================
 *
 * Two District Managers and a Regional Director of Operations, in the sibling app, 10 Dec 2026 (their words, quoted
 * whole; this app's stores in the fixtures). Both readings were the app's, on different days. A month's figure counts
 * only live reviews (`google_review_goal_counts_v2`, `removed_at is null`), so when a complete read of a listing found
 * a 19 Nov burst of 5★ reviews gone, November dropped with nothing on screen to say why.
 *
 * GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED (ported, default off): each closed month shown carries, per store, the
 * reviews counted in it that Google removed after it ended; the chat block and read_reviews say so, and that the
 * figure is after Google's removals. Off, nothing reads the removed reviews and every reader is as before.
 *
 * Fixture: Omaha Dodge (store 264), invented counts. 6 ordinary November reviews still live, and 6 from the 19 Nov
 * burst that a read on 5 Dec found removed.
 */
const REPORT =
  "the Ask Sunny screenshot showed all salons at 10+ November Google reviews, but several finished below the minimum";
const QUESTION = "how many google reviews did each store get in november?";
const FLAG = "GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED";
const TODAY = "2026-12-10";
const NOW = new Date(`${TODAY}T18:00:00Z`);
const STORE = "264";

const rule = (code: string, over: Partial<GoalRow> = {}): GoalRow => ({
  storeCode: code,
  displayName: APPROVED_GOOGLE_STORES.find((store) => store.code === code)!.displayName,
  monthlyTarget: 10,
  baselineReviewId: `baseline-${code}`,
  baselineReviewTime: "2025-12-01T06:00:00.000Z",
  countFrom: null,
  qualifyingThisWeek: 0,
  qualifyingLastWeek: 0,
  qualifyingMonthToDate: 0,
  historical: 0,
  ...over,
});

const burst: RemovedReview[] = Array.from({ length: 6 }, (_, i) => ({
  id: `burst-${i}`,
  storeCode: STORE,
  googleReviewId: `g-burst-${i}`,
  starRating: 5,
  createdAt: `2026-11-19T16:0${i}:00.000Z`,
  removedAt: "2026-12-05T12:10:00.000Z",
}));

/** November after Google's removals: 6 at Omaha Dodge, 11 at Bellevue (67). 2 in December so far. */
function perMonth(rows: (code: string) => GoalRow = (code) => rule(code)) {
  return progressMonths(TODAY).map((month) => ({
    month,
    rows: APPROVED_GOOGLE_STORES.map((store) => ({
      ...rows(store.code),
      qualifyingMonthToDate: month === "2026-11" ? (store.code === STORE ? 6 : 11) : month === "2026-12" ? 2 : 10,
    })),
  }));
}

const readRemoved = vi.fn<(fromMonth: string, toMonth: string) => Promise<RemovedReview[]>>(async () => burst);
let progressRead: MonthlyProgress | null = null;

vi.mock("@/lib/config/server-env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/config/server-env")>()),
  supabaseReadiness: () => ({ ready: true, missing: [] }),
}));

vi.mock("@/lib/google-reviews/views", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/google-reviews/views")>()),
  readGoalData: async () => ({ context: goalContext(TODAY), rows: APPROVED_GOOGLE_STORES.map((store) => rule(store.code)) }),
  readStoreSummaries: async () => [],
  readPeriodTrend: async () => [],
  readReviewPage: async () => ({ total: 0, page: 1, pageSize: 20, rows: [] }),
  // Only the database reads are replaced: the flag check, the counting rule and the wiring are the app's.
  readRemovedReviews: (fromMonth: string, toMonth: string) => readRemoved(fromMonth, toMonth),
  readMonthlyProgress: async (_now: Date, _client: unknown, changes?: { removed: readonly RemovedReview[] }) => {
    progressRead = monthlyProgress(perMonth(), TODAY, undefined, changes);
    return progressRead;
  },
}));

beforeEach(() => {
  readRemoved.mockClear();
  readRemoved.mockImplementation(async () => burst);
  progressRead = null;
});
afterEach(() => {
  delete process.env[FLAG];
});

/* ------------------------------------------------------------------ the rule: what a closed month counted -- */

describe(`the month figure's own rule: "${REPORT}"`, () => {
  it("is the goal function's rule, as the migration writes it (live 3–5★ after the cutoff, or after the baseline review)", () => {
    const sql = readFileSync("supabase/migrations/20261016001000_google_review_reporting_cutoff.sql", "utf8");
    // If the function's rule changes, `countedMonthOf` must change with it.
    expect(sql).toContain("left join public.google_reviews r on r.location_id = l.id and r.removed_at is null");
    expect(sql).toContain("when g.count_from is not null then r.review_create_time >= g.count_from");
    expect(sql).toContain(
      "when g.baseline_review_time is not null then r.review_create_time > g.baseline_review_time and r.google_review_id <> g.baseline_review_id",
    );
    expect(sql).toContain("(r.star_rating >= 3) as rated");

    const review = burst[0]!;
    expect(countedMonthOf(review, rule(STORE))).toBe("2026-11");
    expect(countedMonthOf({ ...review, starRating: 2 }, rule(STORE)), "1–2★ never count").toBeNull();
    expect(countedMonthOf(review, rule(STORE, { baselineReviewTime: "2026-11-20T00:00:00.000Z" })), "before the baseline").toBeNull();
    expect(countedMonthOf({ ...review, googleReviewId: `baseline-${STORE}` }, rule(STORE)), "the baseline review itself").toBeNull();
    expect(countedMonthOf(review, rule(STORE, { countFrom: "2026-11-19T16:00:00.000Z" })), "at the cutoff counts").toBe("2026-11");
    expect(countedMonthOf(review, rule(STORE, { baselineReviewId: null, baselineReviewTime: null })), "not counting").toBeNull();
    // Central time: 00:30 on 1 Dec UTC is still 30 Nov in Central.
    expect(countedMonthOf({ ...review, createdAt: "2026-12-01T00:30:00.000Z" }, rule(STORE))).toBe("2026-11");
  });

  it("counts only reviews removed AFTER the month ended (Central), never the open month, de-duplicated", () => {
    const months = ["2026-10", "2026-11", "2026-12"];
    const rows: RemovedReview[] = [
      ...burst,
      { ...burst[0]! }, // the same review twice
      { ...burst[0]!, id: "same-month", removedAt: "2026-11-25T15:00:00.000Z" }, // removed while November was open
      { ...burst[0]!, id: "dec-1-central", removedAt: "2026-12-01T03:00:00.000Z" }, // 30 Nov, 21:00 Central: still November
      { ...burst[0]!, id: "open-month", createdAt: "2026-12-02T15:00:00.000Z", removedAt: "2026-12-05T12:10:00.000Z" },
      { ...burst[0]!, id: "other-store", storeCode: "999" },
    ];
    const byStore = removedAfterCloseByStore(rows, [rule(STORE), rule("67")], months, "2026-12");
    expect(byStore.get(STORE)).toEqual([0, 6, 0]);
    expect(byStore.get("67")).toEqual([0, 0, 0]);
    // A month shown before the store counted carries none.
    expect(removedAfterCloseByStore(rows, [rule(STORE)], months, "2026-12", new Map([[STORE, [false, true, false]]])).get(STORE)).toEqual([0, 0, 0]);
    expect(removedAfterCloseForMonth(rows, [rule(STORE), rule("67")], "2026-11", "2026-12")).toEqual({ [STORE]: 6, "67": 0 });
    expect(monthEndLabel("2026-11")).toBe("Nov 30");
    expect(monthEndLabel("2028-02")).toBe("Feb 29");
  });

  it("the month figure itself is unchanged (after Google's removals); only the note is added", () => {
    const before = monthlyProgress(perMonth(), TODAY);
    const after = monthlyProgress(perMonth(), TODAY, undefined, { removed: burst });
    const omaha = after.rows.find((row) => row.storeCode === STORE)!;
    expect(omaha.months).toEqual(before.rows.find((row) => row.storeCode === STORE)!.months);
    expect(omaha.months[after.months.indexOf("2026-11")]).toBe(6);
    expect(omaha.removedAfterClose![after.months.indexOf("2026-11")]).toBe(6);
    expect(omaha.removedAfterClose![after.months.indexOf("2026-12")]).toBe(0);
    expect(before.rows.every((row) => !("removedAfterClose" in row)), "off: no row carries it").toBe(true);
  });
});

/* -------------------------------------------------------------------------------- the chat block -- */

describe(`the chat block: "${QUESTION}"`, () => {
  it("off (production): nothing reads the removed reviews, and the block says nothing about them (before the port, as it still is)", async () => {
    const block = await loadGoogleReviewsChatBlock({ question: QUESTION, role: "owner", scope: null, now: NOW });
    expect(readRemoved).not.toHaveBeenCalled();
    expect(block?.text).toMatch(/Omaha Dodge, NE \(store 264\): [^\n]*\bNov 6\b/);
    expect(block?.text).not.toMatch(/removed by Google/i);
    expect(block).not.toHaveProperty("removedAfterClose");
  });

  it("on: November's figure stands, and the block says 6 counted in November were removed by Google after Nov 30", async () => {
    process.env[FLAG] = "true";
    const block = await loadGoogleReviewsChatBlock({ question: QUESTION, role: "owner", scope: null, now: NOW });
    // Read once, for the months shown up to the open month.
    expect(readRemoved).toHaveBeenCalledTimes(1);
    // Changed on purpose (18 Dec 2026): the read runs through the end of the current month, whose "N removed by Google"
    // the page and the chat now give too; the open month still never carries removedAfterClose.
    expect(readRemoved.mock.calls[0]).toEqual([progressMonths(TODAY)[0], "2027-01"]);
    expect(block?.text).toMatch(/Omaha Dodge, NE \(store 264\): [^\n]*\bNov 6\b/);
    expect(block?.text).toContain("Removed by Google after the month ended");
    expect(block?.text).toContain("- Omaha Dodge, NE (store 264): Nov: 6 removed by Google after Nov 30.");
    expect(block?.text).toContain("- Bellevue, NE (store 67): none.");
    expect(block?.text).toContain("A closed month's figure is after Google's removals.");
    expect(block?.removedAfterClose?.["Omaha Dodge, NE (store 264)"]?.["2026-11"]).toBe(6);
    expect(block?.removedAfterClose?.["Omaha Dodge, NE (store 264)"]).not.toHaveProperty("2026-12");
  });

  it("on, and the read fails: the figures stand as before, without the note", async () => {
    process.env[FLAG] = "true";
    readRemoved.mockImplementation(async () => {
      throw new Error("database unavailable");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const block = await loadGoogleReviewsChatBlock({ question: QUESTION, role: "owner", scope: null, now: NOW });
    warn.mockRestore();
    expect(block?.text).toMatch(/Omaha Dodge, NE \(store 264\): [^\n]*\bNov 6\b/);
    expect(block?.text).not.toMatch(/removed by Google/i);
  });
});

/* ------------------------------------------------------------------------------- the loop's read_reviews -- */

describe(`the loop's read_reviews: "${QUESTION}"`, () => {
  const scope: AccessScope = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] };
  const context = { actor: { role: "owner" as const, scope }, question: QUESTION, scopeId: "s", today: TODAY, now: NOW };
  const description = () => dataToolSpecs(appConfig()).find((spec) => spec.name === "read_reviews")!.description;

  it("off: no removed_after_close, and the tool description does not name it", async () => {
    const output = (await readReviews(context, { period: "November" })) as Record<string, unknown>;
    expect(output).not.toHaveProperty("removed_after_close");
    expect(String(output.note)).not.toContain("removed_after_close");
    expect(description()).not.toContain("removed_after_close");
  });

  it("on: removed_after_close reaches the model with a note, and the tool description names it", async () => {
    process.env[FLAG] = "true";
    const output = (await readReviews(context, { period: "November" })) as Record<string, unknown>;
    const removed = output.removed_after_close as Record<string, Record<string, number>>;
    expect(removed["Omaha Dodge, NE (store 264)"]!["2026-11"]).toBe(6);
    expect(removed["Bellevue, NE (store 67)"]!["2026-11"]).toBe(0);
    expect(String(output.note)).toContain("say it is after Google's removals");
    expect(description()).toContain("removed_after_close");
  });
});
