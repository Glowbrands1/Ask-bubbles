import { NextResponse } from "next/server";

import { assertLiveMode, assertWithinRateLimit, errorResponse } from "@/lib/api/respond";
import { authorizeRequest } from "@/lib/auth/server";
import { keptSourceFilesById, signedSourceFileUrl } from "@/lib/reporting/store-performance/source-files";

/**
 * GET /api/reports/store-performance/source-files/[id] — DOWNLOAD ONE ORIGINAL REPORT FILE (Pau, 17 Dec 2026: "can
 * you add a download each or download all button here").
 *
 * Answers with a redirect to a one-minute signed URL for the file as it was imported, under its own name. 404 once
 * the file's 90 days are up (or it was imported before files were kept).
 *
 * `manage_integrations` (administrators): a raw workbook carries every store's figures, so it is for the people who
 * import them, not for a manager scoped to their own stores. Live mode only.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertLiveMode();
    await authorizeRequest(request, "manage_integrations");
    assertWithinRateLimit(request, "search");
    const { id } = await params;
    const [file] = UUID.test(id) ? await keptSourceFilesById([id]) : [];
    if (!file) {
      return NextResponse.json(
        { error: "This file is no longer kept. Files are kept for 90 days after they are imported; import it again to download it." },
        { status: 404, headers: NO_STORE },
      );
    }
    return NextResponse.redirect(await signedSourceFileUrl(file), { status: 302, headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "reports/store-performance/source-files/[id]");
  }
}
