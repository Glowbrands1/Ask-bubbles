import { monthClosesAt } from "./close-buffer";
import { centralToday, reviewEligibility, type GoalRow } from "./goals";

/**
 * ============================================================================
 * A CLOSED MONTH'S FIGURE SAYS WHAT GOOGLE REMOVED AFTER IT ENDED (port from the sibling app, 10 Dec 2026)
 * ============================================================================
 *
 * The report, in the sibling app: a screenshot showed every location at 10+ November Google reviews, but several
 * finished below the minimum. Both readings were the app's, on different days. A month's figure here is
 * `google_review_goal_counts_v2` over that month, which counts only LIVE reviews (`removed_at is null`), so a review the
 * sync later finds Google removed (`removed_at` is set after a complete read of the listing) drops out of the month it
 * counted in, and a closed month's figure goes down with nothing on screen to say so.
 *
 * With GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED on, each CLOSED month shown also carries, per store,
 * `removedAfterClose`: the reviews that month's figure counted by its own rule (a 3–5★ review created in that Central
 * month after the store's reporting cutoff or baseline review, as `reviewEligibility` mirrors the function) that were
 * marked `removed_at` AFTER the month ended (Central). The month figure itself is unchanged: it is after Google's
 * removals, as Google shows it.
 *
 * WITHOUT A MIGRATION: the removed reviews are read from `google_reviews_feed` (`readRemovedReviews`), and the rule is
 * applied here, held to the function's SQL by `closed-month-changes.test.ts`.
 *
 * A month shown before the store counted (its figure is the reviews Google dates to it, `beforeCounting`) and the
 * current, open month carry 0: neither is a closed month counted by this rule.
 *
 * Pure: no database, no secret.
 */

/** A removed 3–5★ review, as `readRemovedReviews` reads it from `google_reviews_feed`. */
export interface RemovedReview {
  id: string;
  storeCode: string;
  googleReviewId: string;
  starRating: number;
  /** Google's original creation time: the instant the goal rule dates it by. */
  createdAt: string;
  /** When a complete read of the listing found it gone. */
  removedAt: string;
}

/** What `monthlyProgress` and the leaderboard need: the removed reviews of the months shown. */
export interface ClosedMonthChanges {
  removed: readonly RemovedReview[];
}

/** A store's counting rule, as its goal row holds it. */
export type CountingRule = Pick<GoalRow, "storeCode" | "baselineReviewId" | "baselineReviewTime" | "countFrom">;

/** The Central `yyyy-mm` an instant falls in. */
const centralMonthOf = (instant: string): string => centralToday(new Date(instant)).slice(0, 7);

/**
 * The Central month a removed review was counted in by the month figure's rule, or null when it never counted:
 *   after = count_from is not null ? created >= count_from
 *         : baseline_review_time is not null ? created > baseline_review_time and google_review_id <> baseline_review_id
 *         : false;   rated = star_rating >= 3
 */
export function countedMonthOf(review: RemovedReview, rule: CountingRule | undefined): string | null {
  if (reviewEligibility(rule, { starRating: review.starRating, createdAt: review.createdAt }) !== "counts") return null;
  if (!rule!.countFrom && review.googleReviewId === rule!.baselineReviewId) return null;
  return centralMonthOf(review.createdAt);
}

/**
 * Per store code, per month of `months` (`yyyy-mm`, oldest first): the reviews counted in that month that Google
 * removed after it ended. The current month, and any month a store's `beforeCounting` marks, stay 0. Reviews are
 * de-duplicated on their id; one outside the months, or of a store not asked for, is ignored.
 */
export function removedAfterCloseByStore(
  removed: readonly RemovedReview[],
  rules: readonly CountingRule[],
  months: readonly string[],
  currentMonth: string,
  beforeCounting: ReadonlyMap<string, readonly boolean[]> = new Map(),
  /**
   * GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only (`close-buffer.ts`): the buffer's days. A removal then counts only at or
   * after the month's closing instant (00:00 Central on the 1st plus the days); one inside the buffer simply lowered
   * the figure before it was final. Absent: after the month ended, as before.
   */
  closeBufferDays?: number,
): Map<string, number[]> {
  const index = new Map(months.map((month, position) => [month, position]));
  const ruleOf = new Map(rules.map((rule) => [rule.storeCode, rule]));
  const out = new Map(rules.map((rule) => [rule.storeCode, months.map(() => 0)]));
  for (const review of new Map(removed.map((entry) => [entry.id, entry])).values()) {
    const perMonth = out.get(review.storeCode);
    const month = countedMonthOf(review, ruleOf.get(review.storeCode));
    const position = month === null ? undefined : index.get(month);
    if (!perMonth || month === null || position === undefined || month >= currentMonth) continue;
    if (beforeCounting.get(review.storeCode)?.[position]) continue;
    const afterClose =
      closeBufferDays === undefined
        ? centralMonthOf(review.removedAt) > month
        : Date.parse(review.removedAt) >= Date.parse(monthClosesAt(month, closeBufferDays));
    if (afterClose) perMonth[position] += 1;
  }
  return out;
}

/** One closed month (the leaderboard's period): per store code, the reviews counted in it Google removed after it ended. */
export function removedAfterCloseForMonth(
  removed: readonly RemovedReview[],
  rules: readonly CountingRule[],
  month: string,
  currentMonth: string,
  /** GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only: the buffer's days (see `removedAfterCloseByStore`). */
  closeBufferDays?: number,
): Record<string, number> {
  const byStore = removedAfterCloseByStore(removed, rules, [month], currentMonth, new Map(), closeBufferDays);
  return Object.fromEntries([...byStore].map(([code, counts]) => [code, counts[0]!]));
}

/**
 * "N REMOVED BY GOOGLE", ANY PERIOD (port from the sibling app, 18 Dec 2026: "just need note saying this X removed by
 * google in leaderboard"). Per store code, per month of `months` (`yyyy-mm`, oldest first): the reviews counted in that
 * month by the month figure's rule that Google has since removed, WHENEVER it removed them, the current, open month
 * included (unlike `removedAfterCloseByStore`, which keeps only removals after a closed month ended). The month figure
 * already leaves them out. A month a store's `beforeCounting` marks stays 0: its figure is reviews Google dates to it, not
 * the goal count. De-duplicated on the review id.
 */
export function removedByGoogleByStore(
  removed: readonly RemovedReview[],
  rules: readonly CountingRule[],
  months: readonly string[],
  beforeCounting: ReadonlyMap<string, readonly boolean[]> = new Map(),
): Map<string, number[]> {
  const index = new Map(months.map((month, position) => [month, position]));
  const ruleOf = new Map(rules.map((rule) => [rule.storeCode, rule]));
  const out = new Map(rules.map((rule) => [rule.storeCode, months.map(() => 0)]));
  for (const review of new Map(removed.map((entry) => [entry.id, entry])).values()) {
    const perMonth = out.get(review.storeCode);
    const month = countedMonthOf(review, ruleOf.get(review.storeCode));
    const position = month === null ? undefined : index.get(month);
    if (!perMonth || position === undefined) continue;
    if (beforeCounting.get(review.storeCode)?.[position]) continue;
    perMonth[position] += 1;
  }
  return out;
}

/** One month (the leaderboard's, open or closed): per store code, the reviews counted in it that Google has since removed. */
export function removedByGoogleForMonth(
  removed: readonly RemovedReview[],
  rules: readonly CountingRule[],
  month: string,
): Record<string, number> {
  const byStore = removedByGoogleByStore(removed, rules, [month]);
  return Object.fromEntries([...byStore].map(([code, counts]) => [code, counts[0]!]));
}

/** "Nov 30": the last day of a `yyyy-mm` month, as the page and the chat name it. */
export function monthEndLabel(month: string): string {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(year, monthIndex, 0));
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(last);
}
