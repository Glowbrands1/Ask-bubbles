import "server-only";

import { googleReviewsClosedMonthChangesEnabled } from "@/lib/config/chat-quality-flags";

import type { ClosedMonthChanges } from "./closed-month-changes";
import { readRemovedReviews } from "./views";

/**
 * The removed reviews a closed month's `removedAfterClose` needs (`closed-month-changes.ts`), for the page, the chat
 * block and read_reviews alike: those created from `fromMonth` (`yyyy-mm`, Central) up to the current month, which is
 * still open and never carries the note. Undefined with GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED off (nothing is
 * read), and when the read fails: the month figures then stand as before, without the note, and the failure is logged.
 */
export async function readClosedMonthChanges(fromMonth: string, currentMonth: string): Promise<ClosedMonthChanges | undefined> {
  if (!googleReviewsClosedMonthChangesEnabled()) return undefined;
  if (fromMonth >= currentMonth) return { removed: [] };
  try {
    return { removed: await readRemovedReviews(fromMonth, currentMonth) };
  } catch (error) {
    console.warn(JSON.stringify({ event: "google_reviews.closed_month_changes_unread", error: error instanceof Error ? error.message : String(error) }));
    return undefined;
  }
}
