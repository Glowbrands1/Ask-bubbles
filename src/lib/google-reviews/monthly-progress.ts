import { shiftDays } from "@/lib/business-date";

import { removedAfterCloseByStore, removedByGoogleByStore, type ClosedMonthChanges } from "./closed-month-changes";
import type { CloseBuffer, ClosingMonth } from "./close-buffer";
import { baselineDay, centralMidnight, centralToday, isCounting, nextMonth, previousMonth, weekStartOf, type GoalRow } from "./goals";

/**
 * ============================================================================
 * MONTH BY MONTH: QUALIFYING REVIEWS PER STORE, WITH L3, L6 AND YTD
 * ============================================================================
 *
 * Ported from the sibling app, where a manager asked to "pull the last three full
 * months so we can get a broader overall understanding and see progress", then
 * for it per month: L3, L6 and YTD.
 *
 * THE SAME RULE AS THE GOAL TABLE, MONTH BY MONTH. Each month's figure is that
 * month's `qualifyingMonthToDate` from `google_review_goal_counts_v2` — the
 * function the goal table and the leaderboard's month picker already use — so
 * the current month here is the goal table's month to date, and a past month is
 * what the leaderboard shows when that month is picked.
 *
 *   L3  = the last three FULL months (on Nov 19: Aug, Sep, Oct)
 *   L6  = the last six FULL months (on Nov 19: May – Oct)
 *   YTD = Jan 1 through today, the current partial month included
 *
 * Months shown: from whichever is earlier, January or six full months back,
 * through the current month. Pure: the read layer hands it each month's rows.
 *
 * BEFORE A STORE STARTED COUNTING (Nov 19 2026: "cant we fix this? its 0").
 * The goal rule counts nothing before a store's "Counting since" day, so every
 * month before it read 0 although the reviews are held. For those months, and
 * for the month counting started in when it started after the 1st, the figure
 * is the 3–5★ reviews Google says were POSTED that month — the same count the
 * "Google Reviews over time" chart draws (`google_reviews_periods`). Those
 * months are flagged `beforeCounting` so the table can say so; from the first
 * full counted month on, the figure is the goal table's own.
 *
 * BY WEEK (port from the sibling app, 18 Dec 2026: "i need to see totals for the week then the month … maybe a
 * picklist"). The table's "Show totals" picklist also offers the last `WEEKS_SHOWN` weeks, each that week's goal count
 * (`qualifyingThisWeek` of `google_review_goal_counts_v2` read over the week, `readWeekGoalRows`). Weeks run Monday to
 * Sunday, Central, as this app's goal table, weekly chart and chat already count them (the sibling app's are Sunday to
 * Saturday; its mechanism is ported, not its week), so the current week here is the goal table's "This week".
 */

export interface MonthlyStoreRow {
  storeCode: string;
  displayName: string;
  /** Qualifying reviews the store is asked for each month. */
  monthlyTarget: number;
  /** Counting toward the goal in the current month (has a baseline or a counting-since day). */
  counting: boolean;
  /** Qualifying reviews per month, in the order of `MonthlyProgress.months`. */
  months: number[];
  /**
   * Per month: true when the figure is reviews posted that month rather than the
   * goal count, because the store had not started counting for the whole month.
   */
  beforeCounting: boolean[];
  l3: number;
  l6: number;
  ytd: number;
  /**
   * GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED only (absent with it off): per month, the reviews counted in that CLOSED
   * month that Google removed after it ended (`closed-month-changes.ts`). The month's figure is already after them. The
   * current month and a month before the store counted carry 0.
   */
  removedAfterClose?: number[];
  /**
   * The "By week" view: qualifying reviews counted in each week of `MonthlyProgress.weekStarts` (absent when the weeks
   * were not read).
   */
  weeks?: number[];
  /**
   * GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED only (absent with it off): per month, the reviews counted in it that
   * Google has since removed, whenever (the current month included). The table's "N removed" and the leaderboard's
   * "N removed by Google" (port from the sibling app, 18 Dec 2026). Already left out of `months`.
   */
  removedByGoogle?: number[];
}

export interface MonthlyProgress {
  /** `yyyy-mm`, oldest first, ending with the current month. */
  months: string[];
  currentMonth: string;
  l3Months: string[];
  l6Months: string[];
  ytdMonths: string[];
  /**
   * GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only (absent with it off, and once the month before is final): the month before
   * the current one is closing, "Closing — final on Dec 3" (`close-buffer.ts`).
   */
  closing?: ClosingMonth;
  /** The Mondays of the last `WEEKS_SHOWN` weeks, oldest first, ending with the current, partial week (absent: not read). */
  weekStarts?: string[];
  rows: MonthlyStoreRow[];
}

/** Weeks the "By week" view shows: about a quarter, the current week included. */
export const WEEKS_SHOWN = 13;

/** The Mondays (`yyyy-mm-dd`, Central) of the last `count` Monday–Sunday weeks, oldest first, ending with `today`'s. */
export function recentWeekStarts(count: number, today: string): string[] {
  const current = weekStartOf(today);
  return Array.from({ length: count }, (_, i) => shiftDays(current, -7 * (count - 1 - i)));
}

/**
 * The instants a week's goal count is read over: from its Monday's Central midnight (DST-aware) up to, not including,
 * the next Monday's; the current week stops at `now`. The goal function counts `create_time <= p_now`, so `last` is
 * the final millisecond read.
 */
export function weekWindow(week: string, now: Date): { start: string; last: string } {
  const end = new Date(centralMidnight(shiftDays(week, 7))).getTime() - 1;
  return { start: centralMidnight(week), last: new Date(Math.min(end, now.getTime())).toISOString() };
}

/** The Monday (`yyyy-mm-dd`) of the Central Monday–Sunday week an instant falls in. */
export function weekOfInstant(instant: string): string {
  return weekStartOf(centralToday(new Date(instant)));
}

/** `yyyy-mm` of every month the table shows, oldest first, ending with `today`'s. */
export function progressMonths(today: string): string[] {
  const current = today.slice(0, 7);
  const out = [current];
  const january = `${today.slice(0, 4)}-01`;
  // Six full months back, or January, whichever is earlier.
  while (out.length < 7 || out[out.length - 1]! > january) {
    out.push(previousMonth(out[out.length - 1]!));
  }
  return out.reverse();
}

/** Combines each month's goal rows (in `progressMonths` order) into one row per store. */
export function monthlyProgress(
  perMonth: readonly { month: string; rows: readonly GoalRow[] }[],
  today: string,
  /** Per store code, `yyyy-mm` → 3–5★ reviews posted that month (Central). */
  posted: ReadonlyMap<string, ReadonlyMap<string, number>> = new Map(),
  /** GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED only: the removed reviews. Absent, no row carries `removedAfterClose`. */
  closedMonthChanges?: ClosedMonthChanges,
  /** GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only: the buffer's days and the closing month. Absent, all is as before. */
  closeBuffer?: CloseBuffer,
  /** Each week's goal rows (`readWeekGoalRows`), oldest first. Absent, the progress has no `weekStarts` or `weeks`. */
  perWeek?: readonly { week: string; rows: readonly GoalRow[] }[],
): MonthlyProgress {
  const months = perMonth.map((entry) => entry.month);
  const currentMonth = today.slice(0, 7);
  const full = months.filter((month) => month < currentMonth);
  const l3Months = full.slice(-3);
  const l6Months = full.slice(-6);
  const ytdMonths = months.filter((month) => month.startsWith(today.slice(0, 4)));

  const current = perMonth.find((entry) => entry.month === currentMonth)?.rows ?? perMonth.at(-1)?.rows ?? [];
  const rows = current.map((row): MonthlyStoreRow => {
    // The first month counted in full: the month after the start day, or that month when it starts on the 1st.
    // A store that is not counting is "before counting" every month; one counting with no known start day never is.
    const since = baselineDay(row);
    const firstFull = since === null ? null : since.endsWith("-01") ? since.slice(0, 7) : nextMonth(since.slice(0, 7));
    const beforeCounting = months.map((month) =>
      !isCounting(row) ? true : firstFull === null ? false : month < firstFull,
    );
    const storePosted = posted.get(row.storeCode);
    const counts = perMonth.map((entry, i) =>
      beforeCounting[i]
        ? (storePosted?.get(entry.month) ?? 0)
        : (entry.rows.find((r) => r.storeCode === row.storeCode)?.qualifyingMonthToDate ?? 0),
    );
    const sum = (subset: string[]) =>
      subset.reduce((total, month) => total + counts[months.indexOf(month)]!, 0);
    return {
      storeCode: row.storeCode,
      displayName: row.displayName,
      monthlyTarget: row.monthlyTarget,
      counting: isCounting(row),
      months: counts,
      beforeCounting,
      l3: sum(l3Months),
      l6: sum(l6Months),
      ytd: sum(ytdMonths),
      ...(perWeek
        ? { weeks: perWeek.map((entry) => entry.rows.find((r) => r.storeCode === row.storeCode)?.qualifyingThisWeek ?? 0) }
        : {}),
    };
  });

  if (closedMonthChanges) {
    const removed = removedAfterCloseByStore(
      closedMonthChanges.removed,
      current,
      months,
      currentMonth,
      new Map(rows.map((row) => [row.storeCode, row.beforeCounting])),
      closeBuffer?.days,
    );
    for (const row of rows) row.removedAfterClose = removed.get(row.storeCode) ?? months.map(() => 0);
    const since = removedByGoogleByStore(
      closedMonthChanges.removed,
      current,
      months,
      new Map(rows.map((row) => [row.storeCode, row.beforeCounting])),
    );
    for (const row of rows) row.removedByGoogle = since.get(row.storeCode) ?? months.map(() => 0);
  }

  /* Only a month on screen: the one before the current month. */
  const closing = closeBuffer?.closing && months.includes(closeBuffer.closing.month) && closeBuffer.closing.month !== currentMonth ? closeBuffer.closing : null;
  return {
    months,
    currentMonth,
    l3Months,
    l6Months,
    ytdMonths,
    ...(closing ? { closing } : {}),
    ...(perWeek ? { weekStarts: perWeek.map((entry) => entry.week) } : {}),
    rows,
  };
}
