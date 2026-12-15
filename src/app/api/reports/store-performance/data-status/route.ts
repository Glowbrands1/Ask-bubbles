import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api/respond";
import { authorizeRequest } from "@/lib/auth/server";
import { BcsStatusStoreError, listBcsRuns } from "@/lib/reporting/bcs-status/repository";
import { buildDataStatusView } from "@/lib/reporting/bcs-status/view";

/**
 * /api/reports/store-performance/data-status — THE DATA STATUS PANEL'S READ (Pau, 15 Dec 2026).
 *
 * GET: the BCS reporting server's latest run, its steps (with their log tails) and the last 7 runs
 * (`buildDataStatusView`). Administrators only: `manage_integrations`, the same check as the Store Performance
 * import. Anyone else is refused (403) and gets no status data. The panel polls this every 15 seconds while a run
 * is RUNNING.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    await authorizeRequest(request, "manage_integrations");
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
