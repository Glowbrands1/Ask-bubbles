import "server-only";

import { APPROVED_GOOGLE_STORES } from "@/config/company/google-reviews";
import { googleReviewsCloseBufferEnabled } from "@/lib/config/chat-quality-flags";
import { supabaseReadiness } from "@/lib/config/server-env";
import { EMPTY_QUERY, readGoalData, readMonthlyProgress, readPeriodTrend, readReviewPage, readStoreSummaries, type StoreSummary } from "@/lib/google-reviews/views";
import { readClosedMonthChanges } from "@/lib/google-reviews/closed-month-changes-read";
import { readCloseBuffer } from "@/lib/google-reviews/close-buffer-read";
import type { ClosingMonth } from "@/lib/google-reviews/close-buffer";
import { centralToday, monthOf, type GoalContext } from "@/lib/google-reviews/goals";
import { progressMonths } from "@/lib/google-reviews/monthly-progress";
import { codeOfLocationId } from "@/lib/locations";
import { hasPermission, activePermissionMatrix } from "@/lib/permissions";
import { reportingScopeOf } from "@/lib/reporting/scope/authorized-locations";
import type { AccessScope, Role } from "@/types";

import {
  asksForMonthlyFigures,
  byWeekFor,
  formatGoogleReviewsBlock,
  formatReviewMonthsSection,
  formatReviewWeeksSection,
  isGoogleReviewQuestion,
  RECENT_REVIEWS_SHOWN,
  removedAfterCloseFor,
  removedByGoogleFor,
  type RecentReview,
  type StoreWeekTrend,
  reviewsNotPermittedBlock,
  reviewsUnavailableBlock,
  storeCodesNamedIn,
} from "./google-reviews-chat";

export interface GoogleReviewsChatBlock {
  readonly text: string;
  /** True when the block carries review figures, not only a decline. */
  readonly figures: boolean;
  /**
   * GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED only (10 Dec 2026; absent with it off): per store shown, each closed
   * month's reviews counted in it that Google removed after it ended, for read_reviews' `removed_after_close`.
   */
  readonly removedAfterClose?: Record<string, Record<string, number>>;
  /** GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only (absent with it off, and once final): the month before is closing. */
  readonly closing?: ClosingMonth;
  /**
   * The page's "By week" view (port from the sibling app, 18 Dec 2026), for read_reviews' `by_week`: per store shown,
   * each of the last 13 Monday–Sunday weeks by its Monday. Only on a turn that reads the months section.
   */
  readonly byWeek?: Record<string, Record<string, number>>;
  /**
   * GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED only (18 Dec 2026): per store shown, each month's reviews counted in it
   * that Google has since removed, for read_reviews' `removed_by_google`.
   */
  readonly removedByGoogle?: Record<string, Record<string, number>>;
}

/** When reviews were last saved: the newest store sync that completed, in full or in part. */
function lastSavedAt(stores: readonly StoreSummary[] | null): string | null {
  const saved = (stores ?? [])
    .filter((store) => store.lastSyncAt && (store.lastSyncStatus === "complete" || store.lastSyncStatus === "incomplete"))
    .map((store) => store.lastSyncAt!)
    .sort();
  return saved.at(-1) ?? null;
}

/** A read that may fail (or throw before it starts) without failing the block: null instead. */
async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

/** Each store's Monday–Sunday weekly trend (the page's own read), or null when any could not be read. */
async function readWeekTrends(storeCodes: readonly string[]): Promise<StoreWeekTrend[] | null> {
  const trends = await Promise.all(
    storeCodes.map((storeCode) => orNull(async (): Promise<StoreWeekTrend> => ({ storeCode, points: await readPeriodTrend("week", storeCode) }))),
  );
  const read = trends.filter((trend): trend is StoreWeekTrend => trend !== null);
  return read.length === trends.length ? read : null;
}

/** The newest reviews of these stores since last week's Monday (the page's Reviews list, newest first). */
async function readRecentReviews(storeCodes: readonly string[], context: GoalContext): Promise<RecentReview[] | null> {
  // One read per store (the page's own query), so a busy store never pushes another store's reviews out of the page
  // (audit, 18 Nov 2026: two named stores read 20 rows across every store, then said "No review was posted").
  const allStores = APPROVED_GOOGLE_STORES.every((store) => storeCodes.includes(store.code));
  const reads: (string | null)[] = allStores ? [null] : storeCodes.length === 1 ? [storeCodes[0]!] : [...storeCodes];
  const pages = await Promise.all(
    reads.map((store) => orNull(() => readReviewPage({ ...EMPTY_QUERY, store, from: context.prevWeekStart, to: context.today }))),
  );
  if (pages.some((page) => page === null)) return null;
  return pages
    .flatMap((page) => page!.rows)
    .filter((row) => storeCodes.includes(row.storeCode) && row.removedAt === null)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, RECENT_REVIEWS_SHOWN)
    .map((row) => ({ storeCode: row.storeCode, createdAt: row.createdAt, starRating: row.starRating, comment: row.comment, hasReply: row.hasReply }));
}

/**
 * L3, L6, YTD and each month (manager request in the sibling app, 19 Nov 2026), from the page's own month-by-month
 * read. Only for a turn that asks for those periods; a failed read says so and never fails the figures above.
 * With GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED on (10 Dec 2026), each closed month also says what Google removed
 * after it ended (`readClosedMonthChanges`; off, nothing more is read and the section is as before).
 */
async function readMonthsSection(
  question: string,
  rows: Parameters<typeof formatReviewMonthsSection>[0]["rows"],
  own: ReadonlySet<string>,
  now: Date,
): Promise<Pick<GoogleReviewsChatBlock, "text" | "removedAfterClose" | "closing" | "byWeek" | "removedByGoogle"> | null> {
  if (!asksForMonthlyFigures(question, googleReviewsCloseBufferEnabled()) || rows.length === 0) return null;
  try {
    const today = centralToday(now);
    const [changes, closeBuffer] = await Promise.all([readClosedMonthChanges(progressMonths(today)[0]!, monthOf(today)), readCloseBuffer(today, now)]);
    const progress = await readMonthlyProgress(now, undefined, changes, closeBuffer);
    const removedAfterClose = removedAfterCloseFor(progress, rows);
    const byWeek = byWeekFor(progress, rows);
    const removedByGoogle = removedByGoogleFor(progress, rows);
    return {
      text: formatReviewMonthsSection({ progress, rows, ownStoreCodes: own }),
      ...(removedAfterClose ? { removedAfterClose } : {}),
      ...(progress.closing ? { closing: progress.closing } : {}),
      ...(byWeek ? { byWeek } : {}),
      ...(removedByGoogle ? { removedByGoogle } : {}),
    };
  } catch {
    return { text: "GOOGLE REVIEWS — L3, L6, YTD AND MONTH BY MONTH\n\nThe month-by-month figures could not be read just now. Give no L3, L6, YTD or monthly figure; point the manager to Google Reviews in the sidebar, Overview, Month by month." };
  }
}

/**
 * The Google review block for one chat turn, or null when the question is not
 * about Google reviews.
 *
 * View reports (the Google Reviews page's permission) is checked first:
 * without it nothing is read. The rows are the ones /reviews shows this
 * caller (every store; the page does not narrow by assignment), narrowed to
 * any store the question names, with the caller's own stores marked. The
 * figures come from `readGoalData`, the read the page renders, and the last
 * sync from the stores' own sync times. Below them, this week and last week
 * (Monday–Sunday, Central) from the page's weekly trend, each store's average
 * rating, and the newest reviews from the page's Reviews list; a failed weekly
 * read says so in the block and never fails the month-to-date figures.
 */
export async function loadGoogleReviewsChatBlock(input: {
  readonly question: string;
  readonly role: Role | null;
  readonly scope: AccessScope | null;
  readonly now?: Date;
}): Promise<GoogleReviewsChatBlock | null> {
  if (!isGoogleReviewQuestion(input.question)) return null;

  if (input.role === null || !hasPermission(activePermissionMatrix(), input.role, "view_reports")) {
    return { text: reviewsNotPermittedBlock(), figures: false };
  }

  if (!supabaseReadiness().ready) {
    return { text: reviewsUnavailableBlock("This deployment cannot read the Google review records."), figures: false };
  }

  const scope = reportingScopeOf(input.scope);
  const own = new Set(scope.unrestricted ? [] : scope.locationIds.map((id) => codeOfLocationId(id)).filter((code): code is string => code !== null));
  const named = storeCodesNamedIn(input.question);

  try {
    const [goals, stores] = await Promise.all([readGoalData(), readStoreSummaries().catch(() => null)]);
    const rows = goals.rows.filter((row) => named.length === 0 || named.includes(row.storeCode));
    const codes = rows.map((row) => row.storeCode);
    /* This week and last week, and the newest reviews (QA, 18 Nov 2026): the same stores, the page's own reads. */
    const [trends, recent] = await Promise.all([readWeekTrends(codes), readRecentReviews(codes, goals.context)]);
    const month = formatGoogleReviewsBlock({
      context: goals.context,
      rows,
      ownStoreCodes: own,
      lastSyncAt: lastSavedAt(stores),
      now: input.now ?? new Date(),
    });
    const weeks =
      rows.length > 0
        ? formatReviewWeeksSection({
            context: goals.context,
            rows,
            ownStoreCodes: own,
            trends,
            averages: new Map((stores ?? []).map((store) => [store.storeCode, { averageRating: store.averageRating, reviewCount: store.reviewCount }])),
            recent,
          })
        : null;
    const months = await readMonthsSection(input.question, rows, own, input.now ?? new Date());
    return {
      text: [month, weeks, months?.text].filter(Boolean).join("\n\n"),
      figures: rows.length > 0,
      ...(months?.removedAfterClose ? { removedAfterClose: months.removedAfterClose } : {}),
      ...(months?.closing ? { closing: months.closing } : {}),
      ...(months?.byWeek ? { byWeek: months.byWeek } : {}),
      ...(months?.removedByGoogle ? { removedByGoogle: months.removedByGoogle } : {}),
    };
  } catch {
    return { text: reviewsUnavailableBlock("The Google review figures could not be read just now."), figures: false };
  }
}
