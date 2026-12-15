import { NextResponse } from "next/server";

import { assertLiveMode, assertWithinRateLimit, errorResponse } from "@/lib/api/respond";
import { authorizeRequest } from "@/lib/auth/server";
import { isSameOriginRequest } from "@/lib/google-reviews/csrf";
import { isReportParseError } from "@/lib/reporting/errors";
import { MAX_IMPORT_BYTES, parseImportFile, summarizeImport } from "@/lib/reporting/store-performance/parse-file";
import { StorePerformanceStoreError, saveImport, sha256Of } from "@/lib/reporting/store-performance/repository";

/**
 * /api/reports/store-performance/import — LOAD BCS REPORT FILES INTO THE STORE PERFORMANCE REPORT (Pau, 14 Dec 2026:
 * "Add an upload/import so newer files with the same layout can be loaded later").
 *
 * POST multipart, one or more `file` fields: the BCS Daily Summary, Consolidated, Labor Review, Production or
 * Production & Waste Events workbook (.xlsx), the BCS Product Display Quantity Form (.xlsb), MarketMan's item cost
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
const MAX_FILES = 10;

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
    if (files.length === 0) return NextResponse.json({ error: "Choose at least one file to import." }, { status: 400, headers: NO_STORE });
    if (files.length > MAX_FILES) return NextResponse.json({ error: `Import at most ${MAX_FILES} files at a time.` }, { status: 400, headers: NO_STORE });

    const by = context.identity.displayName || context.identity.email || null;
    const results = [];
    for (const file of files) {
      if (file.size > MAX_IMPORT_BYTES) {
        results.push({ fileName: file.name, ok: false, error: "The file is larger than 15 MB. Nothing was imported from it." });
        continue;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const payload = await parseImportFile(file.name, bytes);
        const saved = await saveImport(payload, { fileName: file.name, sha256: sha256Of(bytes), by });
        results.push({ fileName: file.name, ok: true, replaced: saved.replaced, summary: summarizeImport(payload) });
      } catch (error) {
        if (isReportParseError(error)) {
          results.push({ fileName: file.name, ok: false, error: `${error.message} Nothing was imported from it.` });
          continue;
        }
        if (error instanceof StorePerformanceStoreError) {
          results.push({ fileName: file.name, ok: false, error: error.message });
          continue;
        }
        throw error;
      }
    }
    const status = results.every((result) => !result.ok) ? 422 : 200;
    return NextResponse.json({ results }, { status, headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "reports/store-performance/import");
  }
}
