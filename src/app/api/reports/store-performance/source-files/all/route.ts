import JSZip from "jszip";
import { NextResponse } from "next/server";

import { assertLiveMode, assertWithinRateLimit, errorResponse } from "@/lib/api/respond";
import { authorizeRequest } from "@/lib/auth/server";
import { keptSourceFilesById, sourceFileBytes } from "@/lib/reporting/store-performance/source-files";

/**
 * GET /api/reports/store-performance/source-files/all?id=…&id=… — DOWNLOAD THE REPORT'S ORIGINAL FILES AS ONE ZIP
 * (Pau, 17 Dec 2026: "download all").
 *
 * The page passes the ids of the kept files behind its "Where these figures come from" list; files whose 90 days are
 * up are left out. 404 when none of them is kept. Same gate as one file: `manage_integrations`, live mode only.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILES = 20;

/** Two files with one name keep both: the later one is "name (2).ext". */
export function uniqueZipNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    if (count === 1) return name;
    const dot = name.lastIndexOf(".");
    return dot > 0 ? `${name.slice(0, dot)} (${count})${name.slice(dot)}` : `${name} (${count})`;
  });
}

export async function GET(request: Request) {
  try {
    assertLiveMode();
    await authorizeRequest(request, "manage_integrations");
    assertWithinRateLimit(request, "upload");
    const ids = [...new Set(new URL(request.url).searchParams.getAll("id").filter((id) => UUID.test(id)))].slice(0, MAX_FILES);
    const files = await keptSourceFilesById(ids);
    if (files.length === 0) {
      return NextResponse.json(
        { error: "None of these files is kept any more. Files are kept for 90 days after they are imported." },
        { status: 404, headers: NO_STORE },
      );
    }
    const zip = new JSZip();
    const names = uniqueZipNames(files.map((file) => file.fileName));
    for (const [index, file] of files.entries()) zip.file(names[index], await sourceFileBytes(file));
    const body = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(body as BodyInit, {
      status: 200,
      headers: {
        ...NO_STORE,
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="store-performance-files-${stamp}.zip"`,
      },
    });
  } catch (error) {
    return errorResponse(error, "reports/store-performance/source-files/all");
  }
}
