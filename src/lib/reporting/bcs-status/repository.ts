import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase/server";

import { mergeRun, type BcsRunRecord } from "./parse";
import type { StoredRun } from "./view";

/**
 * WHERE THE BCS NIGHTLY RUN STATUS IS KEPT: `bcs_nightly_status`, one row per run (`run_id`), server-only
 * (`supabase/migrations/20261215003000_bcs_nightly_status.sql`). Written by the intake route with the secret key;
 * read by the admin-only data-status route and the chat's reader for administrators. Rows are never deleted here.
 */

const TABLE = "bcs_nightly_status";
/** At least the last 30 runs are kept and read. */
export const RUNS_READ = 30;
const COLUMNS = "run_id, status, reason, asof_date, current_step, started_at, finished_at, steps, warnings, raw, received_at";

export class BcsStatusStoreError extends Error {
  constructor(
    message: string,
    readonly code: "not_set_up" | "failed",
  ) {
    super(message);
    this.name = "BcsStatusStoreError";
  }
}

function failure(error: { message?: string; code?: string } | null, what: string): BcsStatusStoreError {
  if (error?.code === "42P01" || /does not exist|schema cache/i.test(error?.message ?? "")) {
    return new BcsStatusStoreError("The nightly run status table is not set up in this database yet.", "not_set_up");
  }
  return new BcsStatusStoreError(`${what}: ${error?.message ?? "unknown error"}`, "failed");
}

/**
 * Saves one status POST. A repeated POST for the same run updates its row (merged with what was stored, `mergeRun`),
 * never adds a second one.
 */
export async function saveBcsStatus(incoming: BcsRunRecord, receivedAt: Date): Promise<{ created: boolean; record: BcsRunRecord }> {
  const supabase = getSupabaseAdmin();
  const existing = await supabase.from(TABLE).select(COLUMNS).eq("run_id", incoming.run_id).maybeSingle();
  if (existing.error) throw failure(existing.error, "The run's status could not be read");
  const record = mergeRun((existing.data as BcsRunRecord | null) ?? null, incoming);
  const { error } = await supabase.from(TABLE).upsert({ ...record, received_at: receivedAt.toISOString() }, { onConflict: "run_id" });
  if (error) throw failure(error, "The run's status could not be saved");
  return { created: !existing.data, record };
}

/** The newest runs, newest first. */
export async function listBcsRuns(limit = RUNS_READ): Promise<StoredRun[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from(TABLE).select(COLUMNS).order("started_at", { ascending: false }).limit(limit);
  if (error) throw failure(error, "The nightly run status could not be read");
  return (data ?? []) as unknown as StoredRun[];
}
