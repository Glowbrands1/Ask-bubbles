import "server-only";

import {
  centralToday,
  monthOf,
  previousMonth,
  type GoalTone,
  type RankMetric,
} from "@/lib/google-reviews/goals";
import { removedAfterCloseForMonth, removedByGoogleForMonth } from "@/lib/google-reviews/closed-month-changes";
import { readClosedMonthChanges } from "@/lib/google-reviews/closed-month-changes-read";
import { readCloseBuffer } from "@/lib/google-reviews/close-buffer-read";
import { progressMonths, type MonthlyProgress } from "@/lib/google-reviews/monthly-progress";
import {
  isLeaderboardWindow,
  windowGoalData,
  type LeaderboardWindow,
} from "@/lib/google-reviews/leaderboard-window";
import {
  PAGE_SIZE,
  parseReviewQuery,
  readGoalData,
  readGoalDataForMonth,
  readMonthlyProgress,
  readPeriodTrend,
  readReviewPage,
  readStoreSummaries,
  type GoalData,
  type PeriodPoint,
  type PeriodUnit,
  type ReviewPage,
  type ReviewQuery,
  type StoreSummary,
} from "@/lib/google-reviews/views";

export interface ReviewsData {
  query: ReviewQuery;
  stores: StoreSummary[];
  /** Reviews per week or month (see `period`), by original review date. */
  trend: PeriodPoint[];
  period: PeriodUnit;
  /** Only loaded for the Reviews view. */
  page: ReviewPage | null;
  /** Goal counts; null when they cannot be read (the goal areas then say "not configured"). */
  goals: GoalData | null;
  rank: RankMetric;
  /** Search text and status chip for the goal table and leaderboard. Optional: absent means no filter. */
  goalFilter?: GoalFilter;
  /**
   * Qualifying reviews per store per month, with L3, L6 and YTD (Overview
   * only). Null when it could not be read; absent when not loaded.
   */
  monthly?: MonthlyProgress | null;
  /**
   * The period the leaderboard shows: a month (`yyyy-mm`, Central), or `l3`,
   * `l6` or `ytd`. Absent or the current month: the live month.
   */
  month?: string;
  /** Set when `month` is L3, L6 or YTD: the months that window covers, oldest first. */
  windowMonths?: string[];
}

/** How many months back the leaderboard's month picker reaches. */
export const MONTHS_BACK = 12;

/** The months the picker offers, newest first, ending with the current one. */
export function monthOptions(now: Date = new Date()): string[] {
  const out = [monthOf(centralToday(now))];
  while (out.length <= MONTHS_BACK)
    out.push(previousMonth(out[out.length - 1]!));
  return out;
}

/**
 * Never trusts a query string: anything not offered by the picker is the
 * current month. The picker offers the months and L3, L6 and YTD.
 */
export function parseMonth(
  params: Record<string, string | string[] | undefined>,
  now: Date = new Date(),
): string {
  const raw = Array.isArray(params.month) ? params.month[0] : params.month;
  const options = monthOptions(now);
  if (isLeaderboardWindow(raw)) return raw;
  return raw && options.includes(raw) ? raw : options[0]!;
}

export interface GoalFilter {
  q: string;
  status: GoalTone | null;
}

const TONES: readonly GoalTone[] = ["met", "pace", "behind", "idle"];

/** Never trusts a query string: an unknown status is "no filter" and the search text is trimmed and capped. */
export function parseGoalFilter(
  params: Record<string, string | string[] | undefined>,
): GoalFilter {
  const one = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v) ?? "";
  const status = one(params.status);
  return {
    q: one(params.q).trim().slice(0, 80),
    status: TONES.find((t) => t === status) ?? null,
  };
}

/**
 * The imported Google reviews for the dashboard, or null when there is nothing
 * to show (no reviews imported yet, or the data cannot be read) — the dashboard
 * then keeps saying "Not connected yet" rather than printing zeros.
 */
export async function loadReviewsData(
  params: Record<string, string | string[] | undefined>,
  withList: boolean,
): Promise<ReviewsData | null> {
  try {
    const query = parseReviewQuery(params);
    const stores = await readStoreSummaries();
    if (!stores.some((s) => s.reviewCount > 0)) return null;
    const rankParam = params.rank;
    const rank: RankMetric =
      (Array.isArray(rankParam) ? rankParam[0] : rankParam) === "week"
        ? "week"
        : "month";
    // The month picker belongs to the leaderboard; every other view always shows the live month.
    const month =
      params.tab === "leaderboard" ? parseMonth(params) : monthOptions()[0]!;
    const periodParam = params.period;
    const period: PeriodUnit =
      (Array.isArray(periodParam) ? periodParam[0] : periodParam) === "week"
        ? "week"
        : "month";
    const overview = !params.tab || params.tab === "overview";
    // L3 / L6 / YTD on the leaderboard: the current goal rows, re-read as the Month by month table's totals.
    const window: LeaderboardWindow | null = isLeaderboardWindow(month) ? month : null;
    const currentMonth = monthOptions()[0]!;
    const [trend, page, liveGoals, monthly] = await Promise.all([
      readPeriodTrend(period, query.store),
      withList ? readReviewPage(query) : Promise.resolve(null),
      (window
        ? readGoalData()
        : month === currentMonth
          ? readLiveMonthGoals(currentMonth, params.tab === "leaderboard")
          : readClosedMonthGoals(month, currentMonth)
      ).catch(() => null),
      // Its own failure is its own: the rest of the page still renders.
      // The removed reviews are read for a window too (18 Dec 2026): its "N removed by Google" adds up its months.
      overview || window
        ? Promise.all([
            readClosedMonthChanges(progressMonths(centralToday())[0]!, currentMonth),
            /* GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only: undefined, and nothing read, with it off. */
            overview ? readCloseBuffer(centralToday()) : Promise.resolve(undefined),
          ])
            .then(([changes, closeBuffer]) => readMonthlyProgress(undefined, undefined, changes, closeBuffer))
            .catch(() => null)
        : Promise.resolve(undefined),
    ]);
    // A window whose month-by-month figures could not be read shows nothing rather than every store on 0.
    const windowed = window && liveGoals && monthly ? windowGoalData(liveGoals, monthly, window) : null;
    const goals = window
      ? windowed
        ? { context: windowed.context, rows: windowed.rows, ...(windowed.removedByGoogle ? { removedByGoogle: windowed.removedByGoogle } : {}) }
        : null
      : liveGoals;
    // Weekly is the latest year of weeks; monthly is every month held.
    return {
      query,
      stores,
      trend: period === "week" ? trend.slice(-52) : trend,
      period,
      page,
      goals,
      rank,
      goalFilter: parseGoalFilter(params),
      month,
      monthly: overview ? monthly : undefined,
      ...(windowed ? { windowMonths: windowed.months } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * A closed month's goal rows for the leaderboard. With GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED on (10 Dec 2026), also
 * each store's reviews counted in that month that Google removed after it ended; off, nothing more is read and the rows
 * are `readGoalDataForMonth`'s own.
 */
async function readClosedMonthGoals(month: string, currentMonth: string): Promise<GoalData> {
  const [goals, changes, closeBuffer] = await Promise.all([
    readGoalDataForMonth(month),
    readClosedMonthChanges(month, currentMonth),
    /* GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only: undefined, and nothing read, with it off. */
    readCloseBuffer(centralToday()),
  ]);
  const closing = closeBuffer?.closing?.month === month ? { closing: closeBuffer.closing } : {};
  if (!changes) return { ...goals, ...closing };
  return {
    ...goals,
    removedAfterClose: removedAfterCloseForMonth(changes.removed, goals.rows, month, currentMonth, closeBuffer?.days),
    removedByGoogle: removedByGoogleForMonth(changes.removed, goals.rows, month),
    ...closing,
  };
}

/**
 * The live month's goal rows. On the leaderboard, with GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED on, also each
 * store's reviews counted this month that Google has since removed ("N removed by Google", 18 Dec 2026); elsewhere, or
 * with it off, `readGoalData`'s own rows and nothing more is read.
 */
async function readLiveMonthGoals(currentMonth: string, leaderboard: boolean): Promise<GoalData> {
  if (!leaderboard) return readGoalData();
  const [goals, changes] = await Promise.all([readGoalData(), readClosedMonthChanges(currentMonth, currentMonth)]);
  if (!changes) return goals;
  return { ...goals, removedByGoogle: removedByGoogleForMonth(changes.removed, goals.rows, currentMonth) };
}

export { PAGE_SIZE };
