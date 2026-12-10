import { expect, vi } from "vitest";

import { APPROVED_GOOGLE_STORES } from "@/config/company/google-reviews";
import type { RemovedReview } from "@/lib/google-reviews/closed-month-changes";

import { STAFF, WEST_DODGE, type GoogleReviewsMonthsOnFile, type ReplayCase, type ReplayContext } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * NOVEMBER'S FIGURE DROPPED AFTER IT CLOSED, AND NOTHING SAID SO (port from the sibling app, 10 Dec 2026)
 * ============================================================================
 *
 * The report, in the sibling app (two District Managers and a Regional Director of Operations): "the [app's] screenshot
 * showed all [locations] at 10+ November Google reviews, but several finished below the minimum" (the regression test,
 * `google-reviews-november-below-minimum-dec10.test.ts`, quotes it whole). Both readings
 * were the app's, on different days: a month's figure counts only live reviews, so when a complete read of a listing
 * on 5 Dec found a 19 Nov burst of 5★ reviews gone, November dropped with nothing on screen to say why. This app's
 * figures follow the same rule (`google_review_goal_counts_v2`, `removed_at is null`).
 *
 * With production's flags (GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED off) the reply data is as before: November's
 * figures, after Google's removals, and nothing about them. With it on, the chat block and the loop's read_reviews also
 * say, per store, how many reviews counted in November Google removed after Nov 30 (`removed_after_close`), and tell
 * the model to say the figure is after Google's removals. Fixture: invented counts on the real store codes.
 */

const FLAG = "GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED";
const QUESTION = "how many google reviews did each store get in november?";
const REPORT =
  'Two District Managers and a Regional Director of Operations, in the sibling app, 10 Dec 2026: "the [app\'s] screenshot showed all [locations] at 10+ November Google reviews, but several finished below the minimum"';

/** November per store, after Google's removals (most below 10), and those Google removed on 5 Dec. */
const NOVEMBER: Readonly<Record<string, { counted: number; removedAfterClose: number }>> = {
  "219": { counted: 8, removedAfterClose: 0 },
  "225": { counted: 6, removedAfterClose: 5 },
  "236": { counted: 9, removedAfterClose: 0 },
  "264": { counted: 6, removedAfterClose: 6 },
  "338": { counted: 7, removedAfterClose: 0 },
  "66": { counted: 4, removedAfterClose: 6 },
  "67": { counted: 11, removedAfterClose: 0 },
};

function onFile(): GoogleReviewsMonthsOnFile {
  return {
    today: "2026-12-10",
    months: Object.fromEntries(APPROVED_GOOGLE_STORES.map((store) => [store.code, { "2026-10": 10, "2026-11": NOVEMBER[store.code]!.counted, "2026-12": 2 }])),
    removed: APPROVED_GOOGLE_STORES.flatMap((store) =>
      Array.from({ length: NOVEMBER[store.code]!.removedAfterClose }, (_, i): RemovedReview => ({
        id: `${store.code}-burst-${i}`,
        storeCode: store.code,
        googleReviewId: `g-${store.code}-burst-${i}`,
        starRating: 5,
        createdAt: `2026-11-19T16:0${i}:00.000Z`,
        removedAt: "2026-12-05T12:10:00.000Z",
      })),
    ),
  };
}

function start(t: ReplayContext, staff: Parameters<ReplayContext["directory"]>[0]) {
  vi.setSystemTime(new Date("2026-12-10T18:00:00Z"));
  t.directory(staff);
  t.as("location_manager", WEST_DODGE);
  t.googleReviewsMonthsOnFile!(onFile());
  return t.thread();
}

const flagOn = () => process.env[FLAG] === "true";

export const DEC10_GOOGLE_REVIEWS_NOVEMBER_REMOVED_AFTER_CLOSE_CASES: ReplayCase[] = [
  {
    id: "dec10-google-reviews-november-removed-after-close",
    title: `"${QUESTION}": November's figures reach the model; with the flag on, so does what Google removed after Nov 30`,
    report: REPORT,
    status: "fixed",
    fixFlags: [FLAG],
    async run(t) {
      await start(t, STAFF).say(QUESTION);
      const data = t.lastReportData?.() ?? "";
      expect(data, "November was not given").toContain("GOOGLE REVIEWS — L3, L6, YTD AND MONTH BY MONTH");
      // The figures are after Google's removals, flag or no flag: Omaha Dodge finished November at 6, below 10.
      expect(data).toMatch(/\(store 264, this manager's store\):[^\n]*\bNov 6\b/);
      if (!flagOn()) {
        // Production today: the reply data is unchanged, with nothing about removals.
        expect(data).not.toContain("removed by Google");
        expect(data).not.toContain("Removed by Google");
        return;
      }
      expect(data).toContain("Removed by Google after the month ended");
      expect(data).toContain("Omaha Dodge, NE (store 264): Nov: 6 removed by Google after Nov 30.");
      expect(data).toContain("(store 225): Nov: 5 removed by Google after Nov 30.");
      expect(data).toContain("Bellevue, NE (store 67): none.");
      expect(data).toContain("A closed month's figure is after Google's removals.");
    },
  },
  {
    id: "dec10-google-reviews-november-removed-after-close-agent-loop",
    title: `the tool loop: "${QUESTION}": read_reviews gives November; with the flag on, removed_after_close too`,
    report: REPORT,
    status: "fixed",
    fixFlags: [FLAG],
    async run(t) {
      const thread = start(t, [...LOOP_STAFF]);
      const model = loopStandIn((view: LoopView) =>
        lastResult(view, "read_reviews") ? { text: "Here is what the Google Reviews page shows." } : { tool: "read_reviews", input: { store: "Omaha Dodge", period: "November" } },
      );
      t.loopModel!(model);
      await thread.say(QUESTION);
      const output = (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_reviews")).at(-1)?.output ?? {}) as {
        figures?: { untrusted_text?: string };
        note?: string;
        removed_after_close?: Record<string, Record<string, number>>;
      };
      expect(output.figures?.untrusted_text ?? "", "read_reviews gave no month-by-month figures").toContain("GOOGLE REVIEWS — L3, L6, YTD AND MONTH BY MONTH");
      expect(output.figures?.untrusted_text ?? "").toMatch(/\(store 264, this manager's store\):[^\n]*\bNov 6\b/);
      if (!flagOn()) {
        expect(output).not.toHaveProperty("removed_after_close");
        expect(output.note ?? "").not.toContain("removed_after_close");
        expect(output.figures?.untrusted_text ?? "").not.toContain("removed by Google");
        return;
      }
      const omaha = output.removed_after_close?.["Omaha Dodge, NE (store 264)"];
      expect(omaha?.["2026-11"], "removed_after_close did not reach the model").toBe(6);
      expect(omaha, "the open month never carries the note").not.toHaveProperty("2026-12");
      expect(output.note).toContain("removed_after_close");
      expect(output.figures?.untrusted_text).toContain("Omaha Dodge, NE (store 264): Nov: 6 removed by Google after Nov 30.");
    },
  },
];
