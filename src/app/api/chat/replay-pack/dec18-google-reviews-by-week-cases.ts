import { expect, vi } from "vitest";

import { APPROVED_GOOGLE_STORES } from "@/config/company/google-reviews";
import { REVIEWS_SYNC_SCHEDULE } from "@/lib/google-reviews/sync-schedule";

import { STAFF, WEST_DODGE, type GoogleReviewsMonthsOnFile, type ReplayCase, type ReplayContext } from "./cases";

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
  };
}

function start(t: ReplayContext) {
  vi.setSystemTime(new Date("2026-12-18T18:00:00Z"));
  t.directory(STAFF);
  t.as("location_manager", WEST_DODGE);
  t.googleReviewsMonthsOnFile!(onFile());
  return t.thread();
}

const SYNC_QUESTION = "When do the Google reviews sync? How often do the review numbers update?";
const WEEK_QUESTION = "how many google reviews did my store get each week this month";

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
];
