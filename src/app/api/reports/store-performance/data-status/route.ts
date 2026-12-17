import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/respond";
import { authenticateRequest } from "@/lib/auth/server";
import { AuthError } from "@/lib/auth/types";
import { BcsStatusStoreError, listBcsRuns } from "@/lib/reporting/bcs-status/repository";
import { buildDataStatusView } from "@/lib/reporting/bcs-status/view";
import { mayViewBcsDataStatus } from "@/lib/reporting/bcs-status/viewers";

/**
 * /api/reports/store-performance/data-status — THE DATA STATUS PANEL'S READ (Pau, 15 Dec 2026).
 *
 * GET: the BCS reporting server's latest run, its steps (with their log tails) and the last 7 runs
 * (`buildDataStatusView`). Only the people on BCS_DATA_STATUS_EMAILS (Pau, 17 Dec 2026; unset: administrators,
 * `manage_integrations`), `mayViewBcsDataStatus`. Anyone else is refused (403) and gets no status data. The panel polls this every 15 seconds while a run
 * is RUNNING.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const { identity } = await authenticateRequest(request);
    if (!mayViewBcsDataStatus(identity)) throw new AuthError("forbidden", "The Data status tab is limited to named people.");
    const now = new Date();
    try {
      const runs = await listBcsRuns();
      return NextResponse.json({ status: "ok", view: buildDataStatusView(runs, now), now: now.toISOString() }, { headers: NO_STORE });
    } catch (error) {
      if (error instanceof BcsStatusStoreError && error.code === "not_set_up") {
        return NextResponse.json({ status: "not_set_up", now: now.toISOString() }, { headers: NO_STORE });
      }
      throw error;
    }
  } catch (error) {
    return errorResponse(error, "reports/store-performance/data-status");
  }
}
