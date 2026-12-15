import { NextResponse } from "next/server";

import { assertLiveMode, errorResponse } from "@/lib/api/respond";
import { BcsStatusError, parseBcsStatus } from "@/lib/reporting/bcs-status/parse";
import { BcsStatusStoreError, saveBcsStatus } from "@/lib/reporting/bcs-status/repository";
import { authorizeIngestRequest } from "@/lib/reporting/ingest-credential";
import { importBatchProblem, importFiles } from "@/lib/reporting/store-performance/import-files";

/**
 * /api/reports/store-performance/intake — THE BCS REPORTING SERVER'S INTAKE (Pau, 15 Dec 2026).
 *
 * The machine route the nightly BCS server calls, with the report-ingestion secret (`REPORTING_INGEST_SECRET`, or
 * the manual one) as `Authorization: Bearer <secret>` — `authorizeIngestRequest`, the app's one machine credential
 * for reports. No session, no cookie, no second secret.
 *
 *   A STATUS POST: `Content-Type: application/json` (or a body whose `type` is "bcs_status"). Saved in
 *   `bcs_nightly_status`, one row per `run` id, updated in place by every POST of that run (RUNNING as steps
 *   start and finish, then PASS or FAIL). Shown to administrators on Reports > Store Performance (Data status).
 *   400 for bad JSON, another `type`, a missing `run` id or an unknown `status`.
 *
 *   A FILE UPLOAD: multipart with one or more `file` fields, read exactly as the administrator's import reads them
 *   (`importFiles`, shared with `/api/reports/store-performance/import`).
 *
 * 401 for a missing or wrong secret (the same answer for both); 429 after repeated failures; 503 while no secret is
 * configured. The secret is never logged or returned; a log line names the credential's id only.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "no-store" };
/** A status (with seven log tails of 8 KB at most) is far below this. */
const MAX_STATUS_BYTES = 512 * 1024;

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });

const isJson = (contentType: string) => /^application\/(?:[\w.+-]*\+)?json\b/i.test(contentType.trim());

async function readStatusBody(request: Request): Promise<{ ok: true; body: unknown } | { ok: false; error: string; status: number }> {
  const text = await request.text().catch(() => null);
  if (text === null) return { ok: false, error: "The body could not be read.", status: 400 };
  if (new TextEncoder().encode(text).length > MAX_STATUS_BYTES) return { ok: false, error: "The status is larger than 512 KB.", status: 413 };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, error: "The body is not valid JSON.", status: 400 };
  }
}

export async function POST(request: Request) {
  try {
    assertLiveMode();
    const auth = await authorizeIngestRequest(request.headers);
    if (auth.status === "unconfigured") {
      console.warn("[reports/store-performance/intake] refused: no ingest credential is configured");
      return json({ error: "Report intake is not configured." }, 503);
    }
    if (auth.status === "rate_limited") {
      return json({ error: "Too many failed attempts. Try again later." }, 429, { "Retry-After": String(auth.retryAfterSeconds) });
    }
    if (auth.status !== "authorized") return json({ error: "Unauthorized." }, 401, { "WWW-Authenticate": "Bearer" });

    const contentType = request.headers.get("content-type") ?? "";

    if (/^multipart\/form-data/i.test(contentType)) {
      const form = await request.formData().catch(() => null);
      const fields = form?.getAll("file") ?? [];
      const files = fields.filter((entry): entry is File => entry instanceof File && entry.size > 0);
      const problem = importBatchProblem(files);
      if (problem) return json({ error: problem }, 400);
      const { results, status } = await importFiles(files, `report intake (${auth.credentialId})`);
      console.info(`[reports/store-performance/intake] files via credential ${auth.credentialId}: ${results.filter((r) => r.ok).length}/${results.length} imported`);
      return json({ results }, status);
    }

    // A status: JSON by content type, or any body that parses to {"type":"bcs_status", ...}.
    const read = await readStatusBody(request);
    if (!read.ok) {
      return json({ error: isJson(contentType) ? read.error : "Send a JSON status (type bcs_status) or a multipart file upload." }, read.status);
    }
    const looksLikeStatus = isJson(contentType) || (read.body && typeof read.body === "object" && (read.body as { type?: unknown }).type === "bcs_status");
    if (!looksLikeStatus) return json({ error: "Send a JSON status (type bcs_status) or a multipart file upload." }, 415);

    const receivedAt = new Date();
    let record;
    try {
      record = parseBcsStatus(read.body, receivedAt);
    } catch (error) {
      if (error instanceof BcsStatusError) return json({ error: error.message }, 400);
      throw error;
    }
    try {
      const saved = await saveBcsStatus(record, receivedAt);
      console.info(`[reports/store-performance/intake] status ${saved.record.status} for run ${saved.record.run_id} via credential ${auth.credentialId}`);
      return json({ ok: true, run: saved.record.run_id, status: saved.record.status, created: saved.created }, saved.created ? 201 : 200);
    } catch (error) {
      if (error instanceof BcsStatusStoreError) return json({ error: error.message }, error.code === "not_set_up" ? 503 : 500);
      throw error;
    }
  } catch (error) {
    return errorResponse(error, "reports/store-performance/intake");
  }
}
