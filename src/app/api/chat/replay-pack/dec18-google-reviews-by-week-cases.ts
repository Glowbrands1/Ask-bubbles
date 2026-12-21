import { expect, vi } from "vitest";

import { APPROVED_GOOGLE_STORES } from "@/config/company/google-reviews";
import { REVIEWS_SYNC_SCHEDULE } from "@/lib/google-reviews/sync-schedule";

import { STAFF, WEST_DODGE, type GoogleReviewsMonthsOnFile, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * THE GOOGLE REVIEWS PAGE'S RED NOTE AND "BY WEEK" VIEW REACH THE CHAT (port from the sibling app, 18 Dec 2026)
 * ============================================================================
 *
 * The sibling app's manager asked "when does it sync", then "can we put a red note on top for that", then "i need to
 * see totals for the week then the month … maybe a picklist". This app's page now shows its own schedule (hourly at
 * :23, `REVIEWS_SYNC_SCHEDULE`) in a red note, and the month table's "Show totals" picklist offers the last 13 weeks,
 * Monday to Sunday, Central. A manager asking in chat gets the page's words and the page's week figures.
 *
 * Then "just need note saying this X removed by google in leaderboard" and, of every chat, "all chat ai in the app":
 * the main chat's block and the tool loop's read_reviews also carry what Google removed from each month
 * (`removed_by_google`, the current month included), the weeks (`by_week`) and the schedule (`sync_schedule`).
 *
 * Fixture: invented weekly counts on the real store codes; 18 Dec 2026 is a Friday, so the last week is Mon 14 Dec.
 */

/** Per store, the 13 weeks (oldest, week of Mon 21 Sep, first): store 264 got 1, 2, … 13; every other store 0 then 4. */
function weeks(code: string): number[] {
  return code === "264" ? Array.from({ length: 13 }, (_, i) => i + 1) : Array.from({ length: 13 }, (_, i) => (i === 12 ? 4 : 0));
}

function onFile(): GoogleReviewsMonthsOnFile {
  return {
    today: "2026-12-18",
    months: Object.fromEntries(APPROVED_GOOGLE_STORES.map((store) => [store.code, { "2026-11": 9, "2026-12": 7 }])),
    weeks: Object.fromEntries(APPROVED_GOOGLE_STORES.map((store) => [store.code, weeks(store.code)])),
    // Store 264: 2 counted in November removed on 5 Dec (after it closed), 1 counted on 3 Dec removed on 8 Dec.
    removed: [
      { id: "264-nov-a", storeCode: "264", googleReviewId: "g-264-nov-a", starRating: 5, createdAt: "2026-11-19T16:00:00.000Z", removedAt: "2026-12-05T12:10:00.000Z" },
      { id: "264-nov-b", storeCode: "264", googleReviewId: "g-264-nov-b", starRating: 4, createdAt: "2026-11-20T16:00:00.000Z", removedAt: "2026-12-05T12:10:00.000Z" },
      { id: "264-dec", storeCode: "264", googleReviewId: "g-264-dec", starRating: 5, createdAt: "2026-12-03T16:00:00.000Z", removedAt: "2026-12-08T12:10:00.000Z" },
    ],
  };
}

function start(t: ReplayContext, staff: Parameters<ReplayContext["directory"]>[0] = STAFF) {
  vi.setSystemTime(new Date("2026-12-18T18:00:00Z"));
  t.directory(staff);
  t.as("location_manager", WEST_DODGE);
  t.googleReviewsMonthsOnFile!(onFile());
  return t.thread();
}

const SYNC_QUESTION = "When do the Google reviews sync? How often do the review numbers update?";
const WEEK_QUESTION = "how many google reviews did my store get each week this month";
const REMOVED_QUESTION = "how many google reviews did my store get by month, and how many were removed by google";

export const DEC18_GOOGLE_REVIEWS_BY_WEEK_CASES: ReplayCase[] = [
  {
    id: "dec18-google-reviews-sync-schedule",
    title: `"${SYNC_QUESTION}": the Google reviews block carries the page's red-note schedule`,
    report: 'Sibling app, 18 Dec 2026: "when does it sync" / "can we put a red note on top for that"',
    status: "fixed",
    async run(t) {
      await start(t).say(SYNC_QUESTION);
      const data = t.lastReportData?.() ?? "";
      expect(data, "the Google reviews block was not given").toContain("GOOGLE REVIEWS — MONTH TO DATE");
      expect(data).toContain('When the figures update (asked "when does it sync"');
      expect(data).toContain(REVIEWS_SYNC_SCHEDULE.split(".")[0]!);
      expect(data).toContain(":23");
    },
  },
  {
    id: "dec18-google-reviews-by-week",
    title: `"${WEEK_QUESTION}": the page's By week figures for the manager's store reach the model`,
    report: 'Sibling app, 18 Dec 2026: "i need to see totals for the week then the month … maybe a picklist"',
    status: "fixed",
    async run(t) {
      await start(t).say(WEEK_QUESTION);
      const data = t.lastReportData?.() ?? "";
      expect(data, "the By week lines were not given").toContain('By week (the page\'s "By week" view: weeks Monday to Sunday');
      // Store 264 (this manager's): oldest week of Sep 21 at 1, through this week, Dec 14, at 13; 91 over the 13 weeks.
      expect(data).toMatch(/\(store 264\): Sep 21 1, Sep 28 2, [^\n]*Dec 7 12, Dec 14 13\. 13-week total 91\./);
      expect(data).toContain("the last, week of Dec 14, is this week so far");
    },
  },
  {
    id: "dec18-google-reviews-removed-by-google",
    title: `"${REMOVED_QUESTION}": what Google removed from each month, this month included, reaches the model`,
    report: 'Sibling app, 18 Dec 2026: "just need note saying this X removed by google in leaderboard" / "all chat ai in the app"',
    status: "fixed",
    async run(t) {
      await start(t).say(REMOVED_QUESTION);
      const data = t.lastReportData?.() ?? "";
      expect(data, "the removed-by-Google lines were not given").toContain('Removed by Google since (the leaderboard\'s "N removed by Google")');
      expect(data).toMatch(/\(store 264\): Nov: 2 removed by Google; Dec: 1 removed by Google\./);
      // November's closed-month count (removed after Nov 30) stands beside it.
      expect(data).toMatch(/\(store 264\): Nov: 2 removed by Google after Nov 30\./);
    },
  },
  {
    id: "dec18-google-reviews-by-week-agent-loop",
    title: `the tool loop: "${WEEK_QUESTION}": read_reviews returns by_week, removed_by_google and sync_schedule`,
    report: 'Sibling app, 18 Dec 2026: "and the chat picks this google page right" / "all chat ai in the app"',
    status: "fixed",
    async run(t) {
      const thread = start(t, [...LOOP_STAFF]);
      const model = loopStandIn((view: LoopView) =>
        lastResult(view, "read_reviews") ? { text: "Here is what the Google Reviews page shows." } : { tool: "read_reviews", input: { period: "each week" } },
      );
      t.loopModel!(model);
      await thread.say(WEEK_QUESTION);
      const output = (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_reviews")).at(-1)?.output ?? {}) as {
        by_week?: Record<string, Record<string, number>>;
        removed_by_google?: Record<string, Record<string, number>>;
        sync_schedule?: string;
        note?: string;
      };
      const omaha = Object.entries(output.by_week ?? {}).find(([key]) => key.includes("(store 264)"))?.[1];
      expect(omaha, "by_week did not reach the model").toBeDefined();
      expect(omaha!["2026-12-14"]).toBe(13);
      expect(omaha!["2026-09-21"]).toBe(1);
      expect(Object.keys(omaha!)).toHaveLength(13);
      const removed = Object.entries(output.removed_by_google ?? {}).find(([key]) => key.includes("(store 264)"))?.[1];
      expect(removed, "removed_by_google did not reach the model").toEqual({ "2026-11": 2, "2026-12": 1 });
      expect(output.sync_schedule).toBe(REVIEWS_SYNC_SCHEDULE);
      expect(output.note).toContain("by_week");
      expect(output.note).toContain("removed_by_google");
    },
  },
];
