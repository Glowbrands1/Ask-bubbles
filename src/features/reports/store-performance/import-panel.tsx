"use client";

import * as React from "react";
import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils/cn";

/**
 * IMPORT NEWER FILES (Pau, 14 Dec 2026: "Add an upload/import so newer files
 * with the same layout can be loaded later"). Administrators only — the page
 * renders this for `manage_integrations` and the route checks it again.
 *
 * Several files at once. Each comes back with what it was recognised as, its
 * report date, how many of the seven stores it matched and which stores it left
 * out — or why it was refused. The page reloads its figures afterwards.
 */
interface ImportResult {
  readonly fileName: string;
  readonly ok: boolean;
  readonly error?: string;
  readonly replaced?: boolean;
  readonly summary?: {
    readonly label: string;
    readonly asOf: string | null;
    readonly periodLabel: string | null;
    readonly storesMatched: number;
    readonly excluded: readonly string[];
    readonly rows: number;
  };
}

export function StorePerformanceImportPanel() {
  const router = useRouter();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [results, setResults] = React.useState<readonly ImportResult[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    setResults([]);
    try {
      const body = new FormData();
      for (const file of Array.from(files)) body.append("file", file);
      const response = await fetch("/api/reports/store-performance/import", { method: "POST", body });
      const json = (await response.json().catch(() => null)) as { results?: ImportResult[]; error?: string } | null;
      if (json?.results) setResults(json.results);
      else setError(json?.error ?? "The import did not complete. Nothing was changed.");
      if (json?.results?.some((result) => result.ok)) router.refresh();
    } catch {
      setError("The import could not reach the server. Nothing was changed.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <section className="rounded-[var(--radius-lg)] border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">Import newer files</h2>
          <p className="mt-1 max-w-[70ch] text-[12.5px] leading-relaxed text-muted-foreground">
            BCS Daily Summary, Consolidated, Labor Review, Production and Production &amp; Waste Events workbooks (.xlsx), the monthly Inventory Report (.xlsm), the
            the nightly BCS Production file (.xlsx or .xlsb, for par, weekly production needs and category fullness), MarketMan&apos;s item cost export (.csv or .xlsx, for par value), and
            the Woven scheduled-hours, Labor Plan and daily Labor Plan CSVs. Each file is recognised by its own tabs and headers; only the seven report stores are read.
          </p>
        </div>
        <label
          className={cn(
            "pill-action cursor-pointer bg-primary text-primary-foreground transition-colors hover:bg-primary-hover",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <Upload aria-hidden className="size-3.5" />
          {busy ? "Importing…" : "Choose files"}
          <input
            ref={input}
            type="file"
            multiple
            accept=".xlsx,.xlsm,.xlsb,.zip,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.binary.macroEnabled.12,application/vnd.ms-excel.sheet.macroEnabled.12,application/zip,text/csv"
            className="sr-only"
            disabled={busy}
            onChange={(event) => void upload(event.target.files)}
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-measure-flagged-foreground">
          {error}
        </p>
      ) : null}
      {results.length > 0 ? (
        <ul className="mt-3 space-y-1.5" aria-live="polite">
          {results.map((result) => (
            <li key={result.fileName} className="text-[12.5px] leading-snug">
              <span className="font-semibold text-foreground">{result.fileName}</span>{" "}
              {result.ok && result.summary ? (
                <span className="text-muted-foreground">
                  — {result.replaced ? "re-imported" : "imported"} as {result.summary.label}
                  {result.summary.asOf ? `, through ${result.summary.asOf}` : ""}
                  {result.summary.periodLabel ? ` (${result.summary.periodLabel})` : ""}, {result.summary.storesMatched} of 7 stores
                  {result.summary.excluded.length > 0 ? `; left out: ${result.summary.excluded.join(", ")}` : ""}.
                </span>
              ) : (
                <span className="text-measure-flagged-foreground">— {result.error}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
