import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { sanitizeFileName } from "@/lib/ingestion/paths";
import { getSupabaseAdmin } from "@/lib/supabase/server";

/**
 * ============================================================================
 * THE ORIGINAL STORE PERFORMANCE FILES, KEPT 90 DAYS (Pau, 17 Dec 2026)
 * ============================================================================
 *
 * "do u keep reports in supabase? can you add a download each or download all button here" — then "Keep files for
 * a set time, such as 90 days, and delete older ones automatically".
 *
 * Every file an import reads (`importFiles`) is also kept, as uploaded, in the private `store-performance-files`
 * bucket, with one row in `store_performance_source_files`
 * (`supabase/migrations/20261217001000_store_performance_source_files.sql`). Importing the same bytes again keeps one
 * copy and restarts its 90 days. The daily cleanup (`purgeExpiredSourceFiles`) deletes a file once its 90 days are up.
 *
 * Files imported before this was added were never kept: their line on the report says so, and a re-import keeps them.
 *
 * Raw workbooks carry every store's figures, so a download is for administrators only (the routes check Manage
 * integrations) and is a signed URL that lives one minute. Nothing here logs a byte of content.
 */

export const SOURCE_FILES_BUCKET = "store-performance-files";
const TABLE = "store_performance_source_files";
export const KEEP_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Signed URLs live a minute: long enough to start the download, too short to be worth sharing. */
const SIGNED_URL_SECONDS = 60;

export interface KeptSourceFile {
  readonly id: string;
  readonly kind: string;
  readonly fileName: string;
  readonly storagePath: string;
  readonly sizeBytes: number;
  readonly importedAt: string;
  readonly expiresAt: string;
}

interface Row {
  id: string;
  kind: string;
  file_name: string;
  storage_path: string;
  size_bytes: number;
  imported_at: string;
  expires_at: string;
}

const COLUMNS = "id, kind, file_name, storage_path, size_bytes, imported_at, expires_at";

const fromRow = (row: Row): KeptSourceFile => ({
  id: row.id,
  kind: row.kind,
  fileName: row.file_name,
  storagePath: row.storage_path,
  sizeBytes: Number(row.size_bytes),
  importedAt: row.imported_at,
  expiresAt: row.expires_at,
});

/** `<kind>/<sha first 16>/<safe name>`: the same bytes always land on the same key, so a re-import overwrites itself. */
export function sourceFilePath(kind: string, sha256: string, fileName: string): string {
  const safeKind = kind.replace(/[^a-z0-9_]/gi, "") || "file";
  return [safeKind, sha256.slice(0, 16), sanitizeFileName(fileName, "report.xlsx")].join("/");
}

export function expiresAtFor(importedAt: Date): string {
  return new Date(importedAt.getTime() + KEEP_DAYS * DAY_MS).toISOString();
}

function contentTypeFor(fileName: string): string {
  const name = fileName.toLowerCase();
  if (name.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (name.endsWith(".xlsm")) return "application/vnd.ms-excel.sheet.macroEnabled.12";
  if (name.endsWith(".xlsb")) return "application/vnd.ms-excel.sheet.binary.macroEnabled.12";
  if (name.endsWith(".xls")) return "application/vnd.ms-excel";
  if (name.endsWith(".csv")) return "text/csv";
  if (name.endsWith(".zip")) return "application/zip";
  return "application/octet-stream";
}

/**
 * Keeps one imported file. Never throws: the figures are already saved, so a file that could not be kept is
 * reported (`false`) and the import still succeeds.
 */
export async function keepSourceFile(
  input: { kind: string; fileName: string; sha256: string; bytes: Uint8Array; by: string | null; now?: Date },
  client?: SupabaseClient,
): Promise<boolean> {
  const now = input.now ?? new Date();
  const fileName = input.fileName.slice(0, 300) || "upload";
  const storagePath = sourceFilePath(input.kind, input.sha256, fileName);
  try {
    const db = client ?? getSupabaseAdmin();
    const upload = await db.storage.from(SOURCE_FILES_BUCKET).upload(storagePath, input.bytes, {
      contentType: contentTypeFor(fileName),
      upsert: true,
    });
    if (upload.error) throw new Error(upload.error.message);
    const { error } = await db.from(TABLE).upsert(
      {
        kind: input.kind,
        file_name: fileName,
        sha256: input.sha256,
        storage_path: storagePath,
        size_bytes: input.bytes.byteLength,
        imported_by: input.by?.slice(0, 200) ?? null,
        imported_at: now.toISOString(),
        expires_at: expiresAtFor(now),
      },
      { onConflict: "sha256" },
    );
    if (error) throw new Error(error.message);
    return true;
  } catch (error) {
    console.error(
      JSON.stringify({ event: "store_performance.source_file_not_kept", kind: input.kind, reason: error instanceof Error ? error.message : String(error) }),
    );
    return false;
  }
}

/** Every file still kept, newest import first. `[]` when it cannot be read (no database, or the table is not set up yet). */
export async function listKeptSourceFiles(client?: SupabaseClient, now = new Date()): Promise<KeptSourceFile[]> {
  try {
    const db = client ?? getSupabaseAdmin();
    const { data, error } = await db
      .from(TABLE)
      .select(COLUMNS)
      .gt("expires_at", now.toISOString())
      .order("imported_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return ((data as Row[] | null) ?? []).map(fromRow);
  } catch (error) {
    console.error(JSON.stringify({ event: "store_performance.source_files_unread", reason: error instanceof Error ? error.message : String(error) }));
    return [];
  }
}

/** The kept files with these ids that have not expired. */
export async function keptSourceFilesById(ids: readonly string[], client: SupabaseClient = getSupabaseAdmin(), now = new Date()): Promise<KeptSourceFile[]> {
  if (ids.length === 0) return [];
  const { data, error } = await client.from(TABLE).select(COLUMNS).in("id", [...ids]).gt("expires_at", now.toISOString());
  if (error) throw new Error(`The kept files could not be read: ${error.message}`);
  return ((data as Row[] | null) ?? []).map(fromRow);
}

/** A one-minute signed URL that downloads the file under its uploaded name. */
export async function signedSourceFileUrl(file: KeptSourceFile, client: SupabaseClient = getSupabaseAdmin()): Promise<string> {
  const { data, error } = await client.storage
    .from(SOURCE_FILES_BUCKET)
    .createSignedUrl(file.storagePath, SIGNED_URL_SECONDS, { download: file.fileName });
  if (error || !data?.signedUrl) throw new Error(`The file could not be prepared for download: ${error?.message ?? "no URL"}`);
  return data.signedUrl;
}

export async function sourceFileBytes(file: KeptSourceFile, client: SupabaseClient = getSupabaseAdmin()): Promise<Uint8Array> {
  const { data, error } = await client.storage.from(SOURCE_FILES_BUCKET).download(file.storagePath);
  if (error || !data) throw new Error(`The file could not be read: ${error?.message ?? "empty"}`);
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * Deletes every file whose 90 days are up: the object first, then its row, so a failed object delete leaves the row
 * for the next run to retry.
 */
export async function purgeExpiredSourceFiles(
  client: SupabaseClient = getSupabaseAdmin(),
  now = new Date(),
): Promise<{ deleted: number; failed: number }> {
  const { data, error } = await client.from(TABLE).select("id, storage_path").lte("expires_at", now.toISOString()).limit(500);
  if (error) throw new Error(`The expired files could not be read: ${error.message}`);
  const rows = (data as { id: string; storage_path: string }[] | null) ?? [];
  if (rows.length === 0) return { deleted: 0, failed: 0 };

  const removed = await client.storage.from(SOURCE_FILES_BUCKET).remove(rows.map((row) => row.storage_path));
  if (removed.error) {
    console.error(JSON.stringify({ event: "store_performance.source_files_purge_failed", reason: removed.error.message }));
    return { deleted: 0, failed: rows.length };
  }
  const { error: deleteError } = await client.from(TABLE).delete().in("id", rows.map((row) => row.id));
  if (deleteError) throw new Error(`The expired file rows could not be deleted: ${deleteError.message}`);
  return { deleted: rows.length, failed: 0 };
}

/** The kept file behind a source line: the newest of that kind and name. */
export function keptFileFor(files: readonly KeptSourceFile[], kind: string, fileName: string): KeptSourceFile | null {
  let best: KeptSourceFile | null = null;
  for (const file of files) {
    if (file.kind !== kind || file.fileName !== fileName) continue;
    if (!best || file.importedAt > best.importedAt) best = file;
  }
  return best;
}
