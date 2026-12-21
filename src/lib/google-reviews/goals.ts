/**
 * GOOGLE REVIEW GOALS — the sister brand's goal rules, applied to Buff City Soap's salons.
 *
 * TEN QUALIFYING REVIEWS PER SALON PER CALENDAR MONTH. A qualifying review is a live 3-, 4- or 5-star
 * review created AFTER the salon's baseline review (counted in the database, `google_review_goal_counts`).
 * Reviews at or before the baseline are historical and never count; a salon with no baseline is
 * "not counting": it stays on screen, is never ranked and is left out of every goal total.
 *
 * Weeks run Monday–Sunday and months are calendar months, both in America/Chicago, dated by Google's
 * original review time. Client-safe: no database client, no secret.
 */

import { shiftDays, weekdayOf } from "@/lib/business-date";

export const DEFAULT_MONTHLY_REVIEW_GOAL = 10;
export const REVIEWS_TIMEZONE = "America/Chicago";

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: REVIEWS_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** `yyyy-mm-dd` in Central. */
export function centralToday(now: Date = new Date()): string {
  return DAY.format(now);
}

/** `yyyy-mm-dd` of the MONDAY that opens the Monday–Sunday week containing `day` (`weekdayOf`: Sunday = 0). */
export const weekStartOf = (day: string): string => shiftDays(day, -((weekdayOf(day) + 6) % 7));

/** The instant a Central calendar day starts (DST-aware), as an ISO string. */
export function centralMidnight(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: REVIEWS_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  for (const offsetHours of [5, 6]) {
    const candidate = new Date(Date.UTC(y, m - 1, d, offsetHours));
    const parts = Object.fromEntries(fmt.formatToParts(candidate).map((p) => [p.type, p.value]));
    if (Number(parts.year) === y && Number(parts.month) === m && Number(parts.day) === d && Number(parts.hour) === 0) return candidate.toISOString();
  }
  return new Date(Date.UTC(y, m - 1, d, 6)).toISOString();
}
export const monthStartOf = (day: string): string => `${day.slice(0, 7)}-01`;

export function daysInMonthOf(day: string): number {
  const [year, month] = day.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** What a salon needs by the close of yesterday to finish the month on target (a pace, not an achievement). */
export function paceTargetFor(target: number, daysElapsed: number, daysInMonth: number): number {
  if (daysInMonth <= 0) return 0;
  const elapsed = Math.min(Math.max(daysElapsed, 0), daysInMonth);
  return Math.ceil((target * elapsed) / daysInMonth);
}

export interface GoalContext {
  /** `yyyy-mm-dd` (Central) of the Monday opening this week / the week before, and the 1st of the month. */
  today: string;
  weekStart: string;
  /** The Sunday that closes this week and the Sunday that closes last week. */
  weekEnd: string;
  prevWeekEnd: string;
  prevWeekStart: string;
  monthStart: string;
  /** The last day of the month. */
  monthEnd: string;
  /** The instant the month opens in Central. */
  monthStartInstant: string;
  daysInMonth: number;
  daysElapsed: number;
  /** Set only when viewing a month that has already ended: the month is a final result, not a pace. */
  closed?: boolean;
  /** The instant the NEXT month opens in Central (the exclusive end of a closed month). */
  monthEndInstant?: string;
  /**
   * Set only on the leaderboard's L3 / L6 / YTD view (`leaderboard-window.ts`):
   * the figures are that window's totals, so a store short of them is "Below goal".
   */
  window?: "l3" | "l6" | "ytd";
}

export function goalContext(today: string): GoalContext {
  const weekStart = weekStartOf(today);
  return {
    today,
    weekStart,
    weekEnd: shiftDays(weekStart, 6),
    prevWeekStart: shiftDays(weekStart, -7),
    prevWeekEnd: shiftDays(weekStart, -1),
    monthStart: monthStartOf(today),
    monthEnd: `${today.slice(0, 7)}-${String(daysInMonthOf(today)).padStart(2, "0")}`,
    monthStartInstant: centralMidnight(monthStartOf(today)),
    daysInMonth: daysInMonthOf(today),
    daysElapsed: Number(today.slice(8, 10)) - 1,
  };
}

/** `yyyy-mm` of a Central date. */
export const monthOf = (day: string): string => day.slice(0, 7);

/** The month before `month` (`yyyy-mm`). */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** The month after `month` (`yyyy-mm`). */
export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** The context for a month that has ENDED: every day elapsed, flagged closed, with its exclusive end instant. */
export function closedMonthContext(month: string): GoalContext {
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonthOf(first)).padStart(2, "0")}`;
  return { ...goalContext(last), daysElapsed: daysInMonthOf(first), closed: true, monthEndInstant: centralMidnight(shiftDays(last, 1)) };
}

/** One salon's goal row, as `google_review_goal_counts` returns it. */
export interface GoalRow {
  storeCode: string;
  displayName: string;
  monthlyTarget: number;
  baselineReviewId: string | null;
  baselineReviewTime: string | null;
  /** The reporting cutoff, when one was set: reviews created at or after it count. */
  countFrom: string | null;
  qualifyingThisWeek: number;
  qualifyingLastWeek: number;
  qualifyingMonthToDate: number;
  historical: number;
}

export type GoalStatus = "met" | "on_pace" | "behind_pace" | "partial_month" | "not_counting" | "missed" | "before_counting";

export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  met: "Goal met",
  on_pace: "On pace",
  behind_pace: "Behind pace",
  partial_month: "Partial month",
  not_counting: "Not counting",
  missed: "Goal missed",
  before_counting: "Before counting",
};

/** The colour family a goal status is drawn in: green met, amber on pace, red behind, gray when no verdict can be reached. */
export type GoalTone = "met" | "pace" | "behind" | "idle";

export const GOAL_TONE: Record<GoalStatus, GoalTone> = {
  met: "met",
  on_pace: "pace",
  behind_pace: "behind",
  partial_month: "idle",
  not_counting: "idle",
  missed: "behind",
  before_counting: "idle",
};

export const isCounting = (row: Pick<GoalRow, "baselineReviewId" | "countFrom">): boolean => row.baselineReviewId !== null || row.countFrom !== null;

/** When counting starts for a salon: its reporting cutoff, else its baseline review's time. */
export const countingSince = (row: Pick<GoalRow, "baselineReviewTime" | "countFrom">): string | null => row.countFrom ?? row.baselineReviewTime;

/** Central calendar date (`yyyy-mm-dd`) counting starts for a salon, or null when it has not started. */
export function baselineDay(row: Pick<GoalRow, "baselineReviewTime" | "countFrom">): string | null {
  const since = countingSince(row);
  return since ? centralToday(new Date(since)) : null;
}

/**
 * Counting that starts AFTER the month opened means only part of the month could be counted: the figure is real but
 * it is NOT a full-month result, so it gets no pace or "behind" verdict (reaching the target still reads "Goal met").
 * A cutoff at the very start of the month (or earlier) is a full month.
 */
export function isPartialMonth(row: Pick<GoalRow, "baselineReviewId" | "baselineReviewTime" | "countFrom">, context: Pick<GoalContext, "monthStartInstant">): boolean {
  const since = countingSince(row);
  return isCounting(row) && since !== null && new Date(since).getTime() > new Date(context.monthStartInstant).getTime();
}

export function goalStatus(row: GoalRow, context: GoalContext): GoalStatus {
  if (!isCounting(row)) return "not_counting";
  // An L3 / L6 / YTD window has no pace and no partial month: its total already covers the months before counting.
  if (context.window) return row.qualifyingMonthToDate >= row.monthlyTarget ? "met" : "missed";
  // A month that has ended before counting began is no verdict at all, never "missed".
  if (context.closed && context.monthEndInstant && new Date(countingSince(row)!).getTime() >= new Date(context.monthEndInstant).getTime()) return "before_counting";
  if (row.qualifyingMonthToDate >= row.monthlyTarget) return "met";
  if (context.closed && !isPartialMonth(row, context)) return "missed";
  if (isPartialMonth(row, context)) return "partial_month";
  const pace = paceTargetFor(row.monthlyTarget, context.daysElapsed, context.daysInMonth);
  return row.qualifyingMonthToDate >= pace ? "on_pace" : "behind_pace";
}

export type ReviewEligibility = "counts" | "low_rating" | "historical" | "not_counting";

/**
 * Whether one stored review counts toward its salon's goal. Mirrors `google_review_goal_counts_v2`: a cutoff counts reviews
 * created at or after it, otherwise only those created after the baseline review; 1–2★ never count.
 */
export function reviewEligibility(
  row: Pick<GoalRow, "baselineReviewId" | "baselineReviewTime" | "countFrom"> | undefined,
  review: { starRating: number; createdAt: string },
): ReviewEligibility {
  if (!row || !isCounting(row)) return "not_counting";
  const created = Date.parse(review.createdAt);
  const after = row.countFrom ? created >= Date.parse(row.countFrom) : row.baselineReviewTime ? created > Date.parse(row.baselineReviewTime) : false;
  if (!after) return "historical";
  return review.starRating >= 3 ? "counts" : "low_rating";
}

/** Where a pace mark sits on a bar: the share of the target a salon should have by now, 0–100. */
export function paceMarkPercent(target: number, context: Pick<GoalContext, "daysElapsed" | "daysInMonth">): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.round((paceTargetFor(target, context.daysElapsed, context.daysInMonth) / target) * 100));
}

export interface GoalProgress {
  /** Unrounded above 100: 12 of 10 is 120. */
  percent: number;
  /** Capped at 100, for the width of a bar. */
  barPercent: number;
  remaining: number;
  over: number;
}

export function goalProgress(monthToDate: number, target: number): GoalProgress {
  const percent = target > 0 ? Math.round((monthToDate / target) * 100) : 0;
  return { percent, barPercent: Math.min(100, Math.max(0, percent)), remaining: Math.max(0, target - monthToDate), over: Math.max(0, monthToDate - target) };
}

export type RankMetric = "month" | "week";

export interface RankedRow {
  row: GoalRow;
  /** Competition rank (1, 2, 2, 4). Null for a salon that is not counting. */
  rank: number | null;
  tied: boolean;
}

/** Counting salons by the chosen figure, highest first, standard competition ranking; the rest follow unranked. */
export function rankRows(rows: readonly GoalRow[], metric: RankMetric): RankedRow[] {
  const primary = (r: GoalRow) => (metric === "month" ? r.qualifyingMonthToDate : r.qualifyingThisWeek);
  const secondary = (r: GoalRow) => (metric === "month" ? r.qualifyingThisWeek : r.qualifyingMonthToDate);
  const counting = rows
    .filter(isCounting)
    .sort((a, b) => primary(b) - primary(a) || secondary(b) - secondary(a) || a.displayName.localeCompare(b.displayName));
  const ranked = counting.map((row) => ({
    row,
    rank: 1 + counting.filter((o) => primary(o) > primary(row)).length,
    tied: counting.some((o) => o !== row && primary(o) === primary(row)),
  }));
  const rest = rows
    .filter((r) => !isCounting(r))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((row) => ({ row, rank: null, tied: false }));
  return [...ranked, ...rest];
}

export interface GoalSummary {
  counting: number;
  notCounting: number;
  qualifyingThisWeek: number;
  qualifyingLastWeek: number;
  qualifyingMonthToDate: number;
  combinedTarget: number;
  atGoal: number;
  /** Sum of each counting salon's own remainder: one salon's overage never covers another's shortfall. */
  stillNeeded: number;
  historical: number;
}

export interface PartialMonthNote {
  /** Counting salons whose baseline falls in the current month. */
  salons: number;
  /** The earliest and latest of those baseline dates, Central `yyyy-mm-dd`. */
  from: string;
  to: string;
}

/** Null when every counting salon has a full month to report. */
export function partialMonthNote(rows: readonly GoalRow[], context: Pick<GoalContext, "monthStartInstant">): PartialMonthNote | null {
  const days = rows.filter((r) => isPartialMonth(r, context)).map((r) => baselineDay(r)!).sort();
  return days.length === 0 ? null : { salons: days.length, from: days[0]!, to: days[days.length - 1]! };
}

export function goalSummary(rows: readonly GoalRow[]): GoalSummary {
  const counting = rows.filter(isCounting);
  const total = (pick: (r: GoalRow) => number) => counting.reduce((a, r) => a + pick(r), 0);
  return {
    counting: counting.length,
    notCounting: rows.length - counting.length,
    qualifyingThisWeek: total((r) => r.qualifyingThisWeek),
    qualifyingLastWeek: total((r) => r.qualifyingLastWeek),
    qualifyingMonthToDate: total((r) => r.qualifyingMonthToDate),
    combinedTarget: total((r) => r.monthlyTarget),
    atGoal: counting.filter((r) => r.qualifyingMonthToDate >= r.monthlyTarget).length,
    stillNeeded: total((r) => goalProgress(r.qualifyingMonthToDate, r.monthlyTarget).remaining),
    historical: rows.reduce((a, r) => a + r.historical, 0),
  };
}
