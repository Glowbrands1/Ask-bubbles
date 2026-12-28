import { NextResponse } from "next/server";

import { assertLiveMode, assertWithinRateLimit, errorResponse } from "@/lib/api/respond";
import { authorizeRequest } from "@/lib/auth/server";
import { isSameOriginRequest } from "@/lib/google-reviews/csrf";
import { importBatchProblem, importFiles } from "@/lib/reporting/store-performance/import-files";

/**
 * /api/reports/store-performance/import — LOAD BCS REPORT FILES INTO THE STORE PERFORMANCE REPORT (Pau, 14 Dec 2026:
 * "Add an upload/import so newer files with the same layout can be loaded later").
 *
 * POST multipart, one or more `file` fields: the BCS Daily Summary, Consolidated, Labor Review, Production or
 * Production & Waste Events workbook (.xlsx), the monthly Inventory Report (.xlsm), the nightly BCS Production file (.xlsx or .xlsb, for par), MarketMan's item cost
 * export (.csv or .xlsx), or the Woven scheduled-hours, Labor Plan or daily Labor Plan CSV. Each file is recognised by its own
 * tabs and headers, read, and saved (`saveImport`); the answer lists, per file, what it was, its report date, how
 * many of the seven stores it matched and which other stores it left out. Never a figure.
 *
 * `manage_integrations` (administrators), same-origin, live mode only.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json({ error: "Cross-site request refused." }, { status: 403, headers: NO_STORE });
    }
    assertLiveMode();
    const context = await authorizeRequest(request, "manage_integrations");
    assertWithinRateLimit(request, "mutate");

    const form = await request.formData().catch(() => null);
    const files = (form?.getAll("file") ?? []).filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const problem = importBatchProblem(files);
    if (problem) return NextResponse.json({ error: problem }, { status: 400, headers: NO_STORE });

    const by = context.identity.displayName || context.identity.email || null;
    const { results, status } = await importFiles(files, by);
    return NextResponse.json({ results }, { status, headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "reports/store-performance/import");
  }
}
