import "server-only";

import { isReportParseError } from "@/lib/reporting/errors";

import { MAX_IMPORT_BYTES, parseImportFile, summarizeImport } from "./parse-file";
import { StorePerformanceStoreError, saveImport, sha256Of } from "./repository";
import { keepSourceFile } from "./source-files";

/**
 * ONE BATCH OF STORE PERFORMANCE FILES: each recognised, read and saved, one result per file (what it was, its
 * report date, how many of the seven stores it matched) or why it was refused. Shared by the administrator's import
 * (`/api/reports/store-performance/import`) and the report intake (`/api/reports/store-performance/intake`), so a
 * file uploaded either way is read the same way.
 */
export const MAX_IMPORT_FILES = 10;

export interface ImportFileResult {
  readonly fileName: string;
  readonly ok: boolean;
  readonly error?: string;
  readonly replaced?: boolean;
  /** The file itself was kept for download (90 days); false when only its figures were saved. */
  readonly kept?: boolean;
  readonly summary?: ReturnType<typeof summarizeImport>;
}

/** A 400 message when the batch is empty or too large, else null. */
export function importBatchProblem(files: readonly File[]): string | null {
  if (files.length === 0) return "Choose at least one file to import.";
  if (files.length > MAX_IMPORT_FILES) return `Import at most ${MAX_IMPORT_FILES} files at a time.`;
  return null;
}

/** Imports each file; 422 when none was imported, else 200. Errors other than a parse or store refusal are thrown. */
export async function importFiles(files: readonly File[], by: string | null): Promise<{ results: ImportFileResult[]; status: 200 | 422 }> {
  const results: ImportFileResult[] = [];
  for (const file of files) {
    if (file.size > MAX_IMPORT_BYTES) {
      results.push({ fileName: file.name, ok: false, error: "The file is larger than 15 MB. Nothing was imported from it." });
      continue;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const payload = await parseImportFile(file.name, bytes);
      const sha256 = sha256Of(bytes);
      const saved = await saveImport(payload, { fileName: file.name, sha256, by });
      // The figures are saved; the file is kept for download too (Pau, 17 Dec 2026). A file that could not be kept
      // does not undo the import.
      const kept = await keepSourceFile({ kind: payload.kind, fileName: file.name, sha256, bytes, by });
      results.push({ fileName: file.name, ok: true, replaced: saved.replaced, kept, summary: summarizeImport(payload) });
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
  return { results, status: results.every((result) => !result.ok) ? 422 : 200 };
}
