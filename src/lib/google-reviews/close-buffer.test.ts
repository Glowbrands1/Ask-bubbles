import { describe, expect, it, vi } from "vitest";

import {
  closeBufferDays,
  closeFinalOnDay,
  closingLabel,
  closingMonthOf,
  closingNote,
  closingSyncCovered,
  monthClosesAt,
  type ClosingMonth,
} from "./close-buffer";
import { removedAfterCloseByStore, removedAfterCloseForMonth, type CountingRule, type RemovedReview } from "./closed-month-changes";
import { monthlyProgress, progressMonths } from "./monthly-progress";
import type { GoalRow } from "./goals";

/*
 * Port from the sibling app (managers, 11 and 18 Dec 2026: "a 1–2 day buffer / month-end close sync" for Google
 * Reviews). GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED: the month before is closing for the first N days of a month, and final
 * once a successful complete sync of every store has run after the closing instant.
 */

describe("closeBufferDays (GOOGLE_REVIEWS_CLOSE_BUFFER_DAYS)", () => {
  it("defaults to 2 and takes a whole number 1–3; anything else is the default", () => {
    expect(closeBufferDays(undefined)).toBe(2);
    expect(closeBufferDays("1")).toBe(1);
    expect(closeBufferDays(" 3 ")).toBe(3);
    for (const raw of ["", "0", "4", "-1", "2.5", "two"]) expect(closeBufferDays(raw)).toBe(2);
  });
});

describe("the closing instant: 00:00 Central on the 1st plus the buffer", () => {
  it("November, buffer 1 to 3 (CST)", () => {
    expect(closeFinalOnDay("2026-11", 2)).toBe("2026-12-03");
    expect(monthClosesAt("2026-11", 1)).toBe("2026-12-02T06:00:00.000Z");
    expect(monthClosesAt("2026-11", 2)).toBe("2026-12-03T06:00:00.000Z");
    expect(monthClosesAt("2026-11", 3)).toBe("2026-12-04T06:00:00.000Z");
  });

  it("December closes in the January after", () => {
    expect(closeFinalOnDay("2026-12", 2)).toBe("2027-01-03");
    expect(monthClosesAt("2026-12", 2)).toBe("2027-01-03T06:00:00.000Z");
  });

  it("across daylight saving: October ends in CDT and closes in CST; March 2027 closes in CDT", () => {
    expect(monthClosesAt("2026-10", 2)).toBe("2026-11-03T06:00:00.000Z");
    expect(monthClosesAt("2027-02", 3)).toBe("2027-03-04T06:00:00.000Z");
    expect(monthClosesAt("2027-03", 1)).toBe("2027-04-02T05:00:00.000Z");
  });
});

describe("closingMonthOf and the closing sync", () => {
  const closesAt = "2026-12-03T06:00:00.000Z";
  const run = (startedAt: string, status = "succeeded", mode = "save") => ({ startedAt, status, mode });

  it("1–2 Dec: November is closing, final on Dec 3, and the runs are not asked about", () => {
    const covered = vi.fn(() => true);
    for (const now of ["2026-12-01T06:00:00Z", "2026-12-03T05:59:59.999Z"]) {
      expect(closingMonthOf({ today: "2026-12-02", now: Date.parse(now), days: 2, covered })).toEqual({ month: "2026-11", finalOn: "2026-12-03", closesAt, state: "closing" });
    }
    expect(covered).not.toHaveBeenCalled();
  });

  it("from the closing instant: final once a succeeded save run started at or after it", () => {
    const now = Date.parse("2026-12-03T08:00:00Z");
    const at = (runs: ReturnType<typeof run>[]) => closingMonthOf({ today: "2026-12-03", now, days: 2, covered: (instant) => closingSyncCovered(instant, runs) });
    expect(at([run("2026-12-03T05:30:00Z")])).toMatchObject({ state: "awaiting_sync" });
    expect(at([run("2026-12-03T06:30:00Z", "partial")])).toMatchObject({ state: "awaiting_sync" });
    expect(at([run("2026-12-03T06:30:00Z", "succeeded", "dry_run")])).toMatchObject({ state: "awaiting_sync" });
    expect(at([run("2026-12-03T06:00:00Z")])).toBeNull();
  });

  it("1 Jan 2027: December 2026 is closing, final on Jan 3", () => {
    expect(closingMonthOf({ today: "2027-01-01", now: Date.parse("2027-01-01T12:00:00Z"), days: 2, covered: () => false })).toMatchObject({ month: "2026-12", finalOn: "2027-01-03", state: "closing" });
  });

  it("labels and the model's note", () => {
    const closing: ClosingMonth = { month: "2026-11", finalOn: "2026-12-03", closesAt, state: "closing" };
    expect(closingLabel(closing)).toBe("Closing — final on Dec 3");
    expect(closingLabel({ ...closing, state: "awaiting_sync" })).toBe("Closing — final once the closing sync runs");
    expect(closingNote(closing, "Nov")).toContain("can still change");
  });
});

describe("removedAfterClose with the buffer: only removals at or after the closing instant", () => {
  const rule: CountingRule = { storeCode: "264", baselineReviewId: "base", baselineReviewTime: "2026-01-01T06:00:00.000Z", countFrom: null };
  const removal = (id: string, removedAt: string): RemovedReview => ({ id, storeCode: "264", googleReviewId: `g-${id}`, starRating: 5, createdAt: "2026-11-19T16:02:00.000Z", removedAt });
  const removed = [
    removal("a", "2026-12-01T12:00:00Z"),
    removal("b", "2026-12-03T05:59:59Z"),
    removal("c", "2026-12-03T06:00:00Z"),
    removal("d", "2026-12-05T12:10:00Z"),
  ];
  const months = ["2026-10", "2026-11", "2026-12"];

  it("off: every removal after Nov 30, as before; buffer 1–3 moves the cutoff", () => {
    expect(removedAfterCloseByStore(removed, [rule], months, "2026-12").get("264")).toEqual([0, 4, 0]);
    expect(removedAfterCloseByStore(removed, [rule], months, "2026-12", new Map(), 1).get("264")).toEqual([0, 3, 0]);
    expect(removedAfterCloseByStore(removed, [rule], months, "2026-12", new Map(), 2).get("264")).toEqual([0, 2, 0]);
    expect(removedAfterCloseByStore(removed, [rule], months, "2026-12", new Map(), 3).get("264")).toEqual([0, 1, 0]);
  });

  it("the leaderboard's closed month too", () => {
    expect(removedAfterCloseForMonth(removed, [rule], "2026-11", "2026-12")).toEqual({ "264": 4 });
    expect(removedAfterCloseForMonth(removed, [rule], "2026-11", "2026-12", 2)).toEqual({ "264": 2 });
  });
});

describe("monthlyProgress carries the closing month", () => {
  const today = "2026-12-02";
  const row = (month: string): GoalRow => ({
    storeCode: "264", displayName: "Store", monthlyTarget: 10, baselineReviewId: "base", baselineReviewTime: "2026-01-01T06:00:00.000Z",
    countFrom: null, qualifyingThisWeek: 0, qualifyingLastWeek: 0, qualifyingMonthToDate: month === "2026-11" ? 7 : 2, historical: 0,
  });
  const perMonth = progressMonths(today).map((month) => ({ month, rows: [row(month)] }));
  const closing: ClosingMonth = { month: "2026-11", finalOn: "2026-12-03", closesAt: "2026-12-03T06:00:00.000Z", state: "closing" };

  it("off: byte-identical; on: the closing month; once final: nothing", () => {
    expect(JSON.stringify(monthlyProgress(perMonth, today, new Map(), { removed: [] }, undefined))).toBe(JSON.stringify(monthlyProgress(perMonth, today, new Map(), { removed: [] })));
    expect(monthlyProgress(perMonth, today, new Map(), undefined, { days: 2, closing }).closing).toEqual(closing);
    expect(monthlyProgress(perMonth, today, new Map(), undefined, { days: 2, closing: null })).not.toHaveProperty("closing");
  });
});
