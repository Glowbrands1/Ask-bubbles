import "server-only";

import { googleReviewsCloseBufferEnabled } from "@/lib/config/chat-quality-flags";
import { getSupabaseAdmin } from "@/lib/supabase/server";

import { CLOSE_BUFFER_DAYS_ENV, closeBufferDays, closingMonthOf, closingSyncCovered, monthClosesAt, previousMonthKey, type CloseBuffer } from "./close-buffer";

/**
 * GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only (`close-buffer.ts`): the buffer's days and the closing month, for the page,
 * the chat block and read_reviews. Undefined with the flag off (nothing is read).
 *
 * No migration: once the closing instant has passed, reads whether a `save` run that `succeeded` (every store read
 * completely) started at or after it, from `google_review_sync_runs`. Inside the buffer nothing is read. A failed read
 * leaves the month closing (never final on a guess) and is logged.
 */
export async function readCloseBuffer(today: string, now: Date = new Date()): Promise<CloseBuffer | undefined> {
  if (!googleReviewsCloseBufferEnabled()) return undefined;
  const days = closeBufferDays(process.env[CLOSE_BUFFER_DAYS_ENV]);
  const closesAt = monthClosesAt(previousMonthKey(today.slice(0, 7)), days);
  let covered = false;
  if (now.getTime() >= Date.parse(closesAt)) {
    try {
      const { data, error } = await getSupabaseAdmin()
        .from("google_review_sync_runs")
        .select("started_at,mode,status")
        .eq("mode", "save")
        .eq("status", "succeeded")
        .gte("started_at", closesAt)
        .order("started_at", { ascending: true })
        .limit(1);
      if (error) throw new Error(`close buffer runs: ${(error as { code?: string }).code ?? "error"}`);
      covered = closingSyncCovered(
        closesAt,
        ((data ?? []) as { started_at: string; mode: string; status: string }[]).map((row) => ({ startedAt: row.started_at, mode: row.mode, status: row.status })),
      );
    } catch (error) {
      console.warn(JSON.stringify({ event: "google_reviews.close_buffer_unread", error: error instanceof Error ? error.message : String(error) }));
    }
  }
  return { days, closing: closingMonthOf({ today, now: now.getTime(), days, covered: () => covered }) };
}
