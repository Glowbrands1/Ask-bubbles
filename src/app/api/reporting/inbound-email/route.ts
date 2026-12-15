import { NextResponse } from "next/server";

import { isDemoMode } from "@/lib/config/runtime";
import { SUPABASE_URL_ENV, supabaseSecretKeyConfigured } from "@/lib/config/server-env";
import { isReportParseError } from "@/lib/reporting/errors";
import {
  AttachmentTooLargeError,
  downloadAttachment,
  isImportCandidate,
  listReceivedAttachments,
  RESEND_API_KEY_ENV,
  resendApiKeyConfigured,
  type ResendAttachment,
} from "@/lib/reporting/inbound/resend-client";
import { admitSender, APPROVED_SENDERS_ENV, approvedSendersConfigured } from "@/lib/reporting/inbound/sender-gate";
import {
  SIGNATURE_HEADERS,
  verifyWebhookSignature,
  WEBHOOK_SECRET_ENV,
  webhookSecretConfigured,
} from "@/lib/reporting/inbound/webhook-signature";
import { MAX_IMPORT_BYTES, parseImportFile, summarizeImport } from "@/lib/reporting/store-performance/parse-file";
import { saveImport, sha256Of } from "@/lib/reporting/store-performance/repository";

/**
 * POST /api/reporting/inbound-email — RESEND INBOUND EMAIL INTO THE STORE PERFORMANCE IMPORT.
 *
 * Ported from the sibling app's route of the same path. The transport is the same;
 * what happens to the file is Bubbles' own:
 *
 *   a BCS report or Woven export is emailed (or forwarded) to the Resend inbound address
 *     -> Resend emits `email.received`
 *     -> this route verifies the signature, gates the sender, lists the
 *        attachments and downloads the .xlsx / .csv ones
 *     -> each goes through the SAME `parseImportFile` and `saveImport` the
 *        Store Performance upload (`/api/reports/store-performance/import`) uses
 *     -> the figures appear in the Store Performance report, and in what the
 *        chat reads from it, exactly as an uploaded file's would
 *
 * No second pipeline: recognition (by tabs and headers, never by file name or
 * subject), storage, and re-delivery of the same bytes replacing rather than
 * duplicating are all the import's.
 *
 * NO SESSION. The delivery proves itself with Resend's webhook signature; a
 * report arriving at 6am has nobody's cookie. `src/middleware.ts` excludes
 * `/api` and its test asserts this path stays excluded.
 *
 * THE ORDER OF CHECKS IS THE SECURITY MODEL:
 *
 *   1. THE SIGNATURE, over the RAW BODY, before the body is parsed and before
 *      any network call or Supabase is touched.
 *   2. THE EVENT TYPE. Only `email.received`.
 *   3. THE SENDER, against `REPORTING_APPROVED_SENDERS`, before a byte is downloaded.
 *   4. THE ATTACHMENTS, chosen on metadata and then recognised from their bytes.
 *
 * WHY A REJECTED DELIVERY STILL ANSWERS 200. Resend retries anything not 2xx.
 * A wrong sender, a mail with no report and a file that is not a BCS report
 * are permanent; retrying buys a loop. Only an unverified signature (401), a
 * configuration gap (503) and an unexpected failure (500: a Resend or database
 * blip, where a retry is the recovery and is safe, because saving the same
 * bytes again replaces their earlier read) are not 2xx.
 *
 * NOTHING IS LOGGED: not the payload, not a figure. The response names each
 * file, its kind, date and store count (`summarizeImport`), never a figure.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const HANDLED_EVENT = "email.received";
/** Same cap as the upload. */
const MAX_FILES = 10;

/** Readiness, for wiring the webhook up without sending mail. Whether each variable is set, never a value. */
export async function GET() {
  return NextResponse.json({
    endpoint: "/api/reporting/inbound-email",
    method: "POST",
    handledEvent: HANDLED_EVENT,
    signatureHeaders: Object.values(SIGNATURE_HEADERS),
    importsInto: "Store Performance",
    maxAttachmentBytes: MAX_IMPORT_BYTES,
    maxAttachments: MAX_FILES,
    configured: {
      [WEBHOOK_SECRET_ENV]: webhookSecretConfigured(),
      [RESEND_API_KEY_ENV]: resendApiKeyConfigured(),
      // WHETHER a list exists, never how many entries or which.
      [APPROVED_SENDERS_ENV]: approvedSendersConfigured(),
      supabaseUrl: Boolean(process.env[SUPABASE_URL_ENV]),
      supabaseSecret: supabaseSecretKeyConfigured(),
      liveMode: !isDemoMode(),
    },
  });
}

/** Acknowledged and dropped. 200, so Resend does not retry a settled outcome. */
function acknowledge(code: string, reason: string, extra: object = {}) {
  return NextResponse.json({ status: "ignored", code, reason, ...extra }, { status: 200 });
}

function notConfigured(code: string, reason: string) {
  return NextResponse.json({ status: "not_configured", code, reason }, { status: 503 });
}

function toAttachment(entry: Record<string, unknown>): ResendAttachment {
  return {
    id: String(entry.id ?? ""),
    filename: String(entry.filename ?? ""),
    contentType: String(entry.content_type ?? ""),
    sizeBytes: typeof entry.size === "number" ? entry.size : null,
    downloadUrl: null,
    contentDisposition: typeof entry.content_disposition === "string" ? entry.content_disposition : null,
  };
}

type FileResult =
  | { fileName: string; ok: true; replaced: boolean; summary: ReturnType<typeof summarizeImport> }
  | { fileName: string; ok: false; error: string };

export async function POST(request: Request) {
  // The signature covers these exact bytes: read once, verified, then parsed from the same string.
  const rawBody = await request.text();

  if (!webhookSecretConfigured()) {
    return notConfigured(
      "webhook_secret_missing",
      `Inbound email intake is closed: ${WEBHOOK_SECRET_ENV} is not configured in this runtime.`,
    );
  }

  const verdict = await verifyWebhookSignature({ headers: request.headers, rawBody });
  if (!verdict.valid) {
    // One answer for every signature failure; `verdict.reason` is for an operator, not a prober.
    return NextResponse.json({ status: "unauthorized", code: "invalid_signature", reason: "Invalid signature." }, { status: 401 });
  }

  let event: { type?: unknown; data?: { email_id?: unknown; from?: unknown; attachments?: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return acknowledge("unparseable_payload", "The webhook payload was not valid JSON.");
  }

  if (event.type !== HANDLED_EVENT) {
    return acknowledge("event_not_handled", `Only ${HANDLED_EVENT} is processed by this endpoint.`, {
      receivedEvent: typeof event.type === "string" ? event.type : null,
    });
  }

  const data = event.data ?? {};
  const emailId = typeof data.email_id === "string" ? data.email_id : "";
  if (emailId.length === 0) return acknowledge("missing_email_id", "The payload carries no email id.");

  const gate = admitSender(typeof data.from === "string" ? data.from : null);
  if (!gate.admit) {
    // Never says which addresses are approved, or whether any are.
    return acknowledge(gate.code, "This delivery is not from an approved sender, so nothing was imported.");
  }

  /*
   * The webhook's own attachment metadata, when it lists any, spares a Resend
   * call for a mail with nothing to import (a reply, a thread with only a logo).
   */
  const announced = Array.isArray(data.attachments)
    ? (data.attachments as Record<string, unknown>[]).filter((entry) => entry && typeof entry === "object").map(toAttachment)
    : [];
  if (announced.length > 0 && !announced.some(isImportCandidate)) {
    return acknowledge("no_report_attachment", "The email carries no .xlsx or .csv attachment.");
  }

  if (isDemoMode()) {
    return notConfigured("demo_mode", "Ask Bubbles is running in demo mode, so no report can be imported.");
  }
  if (!resendApiKeyConfigured()) {
    return notConfigured(
      "api_key_missing",
      `The attachments cannot be retrieved: ${RESEND_API_KEY_ENV} is not configured in this runtime.`,
    );
  }
  if (!process.env[SUPABASE_URL_ENV] || !supabaseSecretKeyConfigured()) {
    return notConfigured("supabase_missing", "Supabase is not configured in this runtime, so no report can be imported.");
  }

  try {
    const candidates = (await listReceivedAttachments(emailId)).filter(isImportCandidate);
    if (candidates.length === 0) {
      return acknowledge("no_report_attachment", "The email carries no .xlsx or .csv attachment.");
    }

    const by = `Email from ${gate.address}`;
    const results: FileResult[] = [];
    for (const [index, attachment] of candidates.entries()) {
      const fileName = attachment.filename || "attachment";
      if (index >= MAX_FILES) {
        results.push({ fileName, ok: false, error: `Only the first ${MAX_FILES} files of an email are imported. Nothing was imported from it.` });
        continue;
      }
      if (attachment.sizeBytes !== null && attachment.sizeBytes > MAX_IMPORT_BYTES) {
        results.push({ fileName, ok: false, error: "The file is larger than 15 MB. Nothing was imported from it." });
        continue;
      }
      try {
        const bytes = await downloadAttachment(attachment, { maxBytes: MAX_IMPORT_BYTES });
        const payload = await parseImportFile(fileName, bytes);
        const saved = await saveImport(payload, { fileName, sha256: sha256Of(bytes), by });
        results.push({ fileName, ok: true, replaced: saved.replaced, summary: summarizeImport(payload) });
      } catch (error) {
        // Permanent facts about this file: recorded, and the rest of the email still imports.
        if (isReportParseError(error)) {
          results.push({ fileName, ok: false, error: `${error.message} Nothing was imported from it.` });
          continue;
        }
        if (error instanceof AttachmentTooLargeError) {
          results.push({ fileName, ok: false, error: "The file is larger than 15 MB. Nothing was imported from it." });
          continue;
        }
        // Anything else (a Resend or database failure) fails the delivery so Resend retries it.
        throw error;
      }
    }

    return NextResponse.json({ status: "processed", results }, { status: 200 });
  } catch {
    /*
     * 500, deliberately: the one place a retry is wanted. Safe, because files
     * saved before the failure are replaced, not duplicated, when the same
     * bytes arrive again. Generic message: an upstream error string can carry
     * constraint names or a value from a row.
     */
    return NextResponse.json(
      {
        status: "error",
        code: "intake_failed",
        reason: "The delivery could not be processed and can be retried; re-importing a file already saved replaces it.",
      },
      { status: 500 },
    );
  }
}
