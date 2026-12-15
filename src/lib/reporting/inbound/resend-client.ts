import "server-only";

/**
 * THE RESEND RECEIVING API, AND CHOOSING THE REPORT FILES OUT OF AN EMAIL.
 *
 * Ported from the sibling app (`src/lib/reporting/inbound/resend-client.ts`). The
 * `email.received` webhook carries attachment METADATA only; the bytes come
 * from listing the attachments and fetching the signed `download_url` each one
 * carries.
 *
 *   THE API KEY GOES TO `api.resend.com` AND NOWHERE ELSE. The download URL is
 *   a signed, expiring capability on another host; an Authorization header
 *   there would hand the key to whatever is on the other end.
 *
 *   CANDIDATES ARE CHOSEN ON METADATA, THE FILE ON ITS BYTES. A signature
 *   image, a logo and a PDF cover sheet are the normal contents of a forwarded
 *   email and are never downloaded. What is downloaded is then recognised by
 *   `parseImportFile` from its own tabs and headers, exactly as an upload is,
 *   so a mislabelled attachment is refused with the reason rather than read as
 *   something it is not.
 *
 * Bubbles differs from the sibling app in what a candidate is: the Store Performance
 * import reads BCS `.xlsx` workbooks AND Woven `.csv` exports, so both are
 * candidates here.
 */

/** Server-side, and never NEXT_PUBLIC_. */
export const RESEND_API_KEY_ENV = "RESEND_API_KEY";

const RESEND_API_BASE = "https://api.resend.com";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const CSV_MIMES = new Set(["text/csv", "application/csv", "text/comma-separated-values"]);

/** Attachment metadata, from the webhook or the receiving API. */
export interface ResendAttachment {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number | null;
  /** Signed and expiring. Fetched WITHOUT the API key. Null in the webhook. */
  downloadUrl: string | null;
  /** `inline` for a signature image or embedded logo. */
  contentDisposition: string | null;
}

export function resendApiKeyConfigured(): boolean {
  return (process.env[RESEND_API_KEY_ENV] ?? "").trim().length > 0;
}

/** Never a report, whatever it is named: inline parts, images, PDFs. */
export function isDefinitelyNotAReport(attachment: ResendAttachment): boolean {
  if ((attachment.contentDisposition ?? "").toLowerCase() === "inline") return true;
  const filename = (attachment.filename ?? "").trim().toLowerCase();
  const contentType = (attachment.contentType ?? "").trim().toLowerCase();
  if (contentType.startsWith("image/")) return true;
  if (contentType === "application/pdf" || filename.endsWith(".pdf")) return true;
  return false;
}

/** Worth downloading: an `.xlsx` workbook or a `.csv` export, by name or type. */
export function isImportCandidate(attachment: ResendAttachment): boolean {
  if (isDefinitelyNotAReport(attachment)) return false;
  const filename = (attachment.filename ?? "").trim().toLowerCase();
  const contentType = (attachment.contentType ?? "").trim().toLowerCase();
  return filename.endsWith(".xlsx") || filename.endsWith(".csv") || contentType === XLSX_MIME || CSV_MIMES.has(contentType);
}

/** Lists one received email's attachments, each with its signed download URL. */
export async function listReceivedAttachments(
  emailId: string,
  options: { apiKey?: string; fetchImpl?: typeof fetch } = {},
): Promise<ResendAttachment[]> {
  const apiKey = (options.apiKey ?? process.env[RESEND_API_KEY_ENV] ?? "").trim();
  if (apiKey.length === 0) throw new ResendApiError(`${RESEND_API_KEY_ENV} is not configured.`);

  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(`${RESEND_API_BASE}/emails/receiving/${encodeURIComponent(emailId)}/attachments`, {
    headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" },
  });
  // The status, never the body: an upstream error body can echo the request.
  if (!response.ok) throw new ResendApiError(`Resend returned ${response.status} when listing the email's attachments.`);

  const payload = (await response.json()) as {
    data?: { id?: string; filename?: string; content_type?: string; size?: number; download_url?: string; content_disposition?: string }[];
  };
  return (payload.data ?? []).map((entry) => ({
    id: String(entry.id ?? ""),
    filename: String(entry.filename ?? ""),
    contentType: String(entry.content_type ?? ""),
    sizeBytes: typeof entry.size === "number" ? entry.size : null,
    downloadUrl: entry.download_url ? String(entry.download_url) : null,
    contentDisposition: entry.content_disposition ? String(entry.content_disposition) : null,
  }));
}

/**
 * Downloads one attachment's bytes from its signed URL. NO AUTHORIZATION
 * HEADER. The caller refuses an oversized attachment on its declared size
 * before calling; this refuses one again on what actually arrived.
 */
export async function downloadAttachment(
  attachment: ResendAttachment,
  options: { maxBytes: number; fetchImpl?: typeof fetch },
): Promise<Uint8Array> {
  if (!attachment.downloadUrl) throw new ResendApiError("The attachment has no download URL.");
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(attachment.downloadUrl);
  if (!response.ok) throw new ResendApiError(`The attachment download returned ${response.status}.`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > options.maxBytes) throw new AttachmentTooLargeError();
  return bytes;
}

/** An upstream failure, with a message that is safe to return. Transient: a retry may succeed. */
export class ResendApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResendApiError";
  }
}

/** Permanent: the same attachment will be just as large on a retry. */
export class AttachmentTooLargeError extends Error {
  constructor() {
    super("The attachment is larger than 15 MB.");
    this.name = "AttachmentTooLargeError";
  }
}
