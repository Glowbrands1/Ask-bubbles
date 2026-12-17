import { NextResponse } from "next/server";

import { authorizeCronRequest, CRON_SECRET_ENV } from "@/lib/api/cron-auth";
import { SUPABASE_URL_ENV, supabaseSecretKeyConfigured } from "@/lib/config/server-env";
import { notifyOps } from "@/lib/ops/alerts";
import { cronThrewAlert } from "@/lib/ops/cron-alerts";
import { purgeExpiredSourceFiles } from "@/lib/reporting/store-performance/source-files";

/**
 * GET /api/reports/store-performance/source-files/cron — DELETES THE ORIGINAL REPORT FILES OLDER THAN 90 DAYS
 * (Pau, 17 Dec 2026: "Keep files for a set time, such as 90 days, and delete older ones automatically"). Runs once a
 * day (`vercel.json`). The figures read from a file stay; only the file goes.
 *
 * CRON_SECRET guards it like every scheduled route. The response carries counts only.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeCronRequest(request);
  if (auth === "unconfigured") {
    return NextResponse.json(
      { status: "not_configured", code: "cron_secret_missing", reason: `${CRON_SECRET_ENV} is not set, so the file cleanup is closed.` },
      { status: 503 },
    );
  }
  if (auth === "unauthorized") {
    return NextResponse.json({ status: "unauthorized", code: "invalid_token", reason: "Not authorized." }, { status: 401 });
  }
  if (!process.env[SUPABASE_URL_ENV] || !supabaseSecretKeyConfigured()) {
    return NextResponse.json(
      { status: "not_configured", code: "supabase_missing", reason: "Supabase is not configured in this runtime." },
      { status: 503 },
    );
  }
  let outcome;
  try {
    outcome = await purgeExpiredSourceFiles();
  } catch (error) {
    await notifyOps(cronThrewAlert("store_performance_source_files_cleanup", error));
    throw error;
  }
  if (outcome.failed > 0) return NextResponse.json({ status: "partial", ...outcome }, { status: 503 });
  return NextResponse.json({ status: "done", ...outcome });
}
