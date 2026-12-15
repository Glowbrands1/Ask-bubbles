"use client";

import * as React from "react";
import { ChevronRight, Copy } from "lucide-react";

import type { StepResult } from "@/lib/reporting/bcs-status/parse";
import { fmtElapsed, type DataStatusStep, type DataStatusView } from "@/lib/reporting/bcs-status/view";
import { cn } from "@/lib/utils/cn";

/**
 * ============================================================================
 * DATA STATUS — THE BCS NIGHTLY RUN (Reports > Store Performance, administrators; Pau, 15 Dec 2026)
 * ============================================================================
 *
 * How the BCS reporting server's latest run went: its result, as-of date, start and finish (in the viewer's own time
 * zone and in Manila time), when its status was last received, one row per step, and the last 7 runs. While a run is
 * RUNNING it is shown on top ("Running now", the current step, how long it has been going) and the panel refreshes
 * every 15 seconds until the run is PASS or FAIL; 45 minutes with no update reads "Stalled?". A failed or warned
 * step opens to its log lines, with Copy.
 *
 * The page renders this for `manage_integrations` only, and `/api/reports/store-performance/data-status` checks it
 * again: a non-administrator never receives the status.
 *
 * Only the result words are coloured: green for OK, red for FAIL; WARN, DISABLED, WAITING and RUNNING stay neutral.
 */

export const POLL_MS = 15_000;

type Load =
  | { readonly state: "loading" }
  | { readonly state: "error"; readonly message: string }
  | { readonly state: "not_set_up" }
  | { readonly state: "ok"; readonly view: DataStatusView; readonly now: string };

const RESULT_CLASS: Partial<Record<StepResult | "PASS", string>> = {
  OK: "font-semibold text-green-700",
  PASS: "font-semibold text-green-700",
  FAIL: "font-semibold text-measure-flagged-foreground",
};

function ResultWord({ result }: { result: string }) {
  const label = result === "WAITING" ? "waiting" : result;
  return <span className={cn("text-[12.5px]", RESULT_CLASS[result as StepResult] ?? "font-medium text-foreground")}>{label}</span>;
}

const PHT = "Asia/Manila";

function fmtIn(iso: string | null, timeZone: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone }).format(date);
}

/** "Dec 15, 5:19 PM your time / 5:19 PM PHT" (the Manila part drops the date when it is the same day). */
export function fmtBoth(iso: string | null): string {
  const local = fmtIn(iso, undefined);
  const manila = fmtIn(iso, PHT);
  if (!local || !manila) return "—";
  const sameDay = local.split(",")[0] === manila.split(",")[0];
  return `${local} your time / ${sameDay ? manila.split(", ").slice(1).join(", ") : manila} PHT`;
}

const fmtAsOf = (date: string | null) =>
  date ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)) : "not reported";

async function fetchStatus(endpoint: string): Promise<Load> {
  try {
    const response = await fetch(endpoint, { cache: "no-store" });
    const json = (await response.json().catch(() => null)) as { status?: string; view?: DataStatusView; now?: string; error?: string } | null;
    if (!response.ok) return { state: "error", message: json?.error ?? "The data status could not be loaded." };
    if (json?.status === "not_set_up") return { state: "not_set_up" };
    if (json?.view) return { state: "ok", view: json.view, now: json.now ?? new Date().toISOString() };
    return { state: "error", message: "The data status could not be loaded." };
  } catch {
    return { state: "error", message: "The data status could not reach the server." };
  }
}

export function DataStatusPanel({ endpoint = "/api/reports/store-performance/data-status" }: { endpoint?: string }) {
  const [load, setLoad] = React.useState<Load>({ state: "loading" });
  const running = load.state === "ok" && load.view.running !== null;

  // Load once; while a run is RUNNING, again every 15 seconds. Stops once the run is PASS or FAIL.
  React.useEffect(() => {
    let cancelled = false;
    const apply = (next: Load) => {
      if (!cancelled) setLoad(next);
    };
    if (!running) {
      void fetchStatus(endpoint).then(apply);
      return () => {
        cancelled = true;
      };
    }
    const timer = window.setInterval(() => void fetchStatus(endpoint).then(apply), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [endpoint, running]);

  return (
    <section aria-labelledby="data-status-heading" className="rounded-[var(--radius-lg)] border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="data-status-heading" className="text-sm font-semibold text-foreground">
          Data status
        </h2>
        <p className="text-[12px] text-muted-foreground">BCS reporting server, nightly at 8:30 PM PHT · administrators only</p>
      </div>
      <div className="mt-3">
        {load.state === "loading" ? <p className="text-[12.5px] text-muted-foreground">Loading…</p> : null}
        {load.state === "error" ? (
          <p role="alert" className="text-[12.5px] text-measure-flagged-foreground">
            {load.message}
          </p>
        ) : null}
        {load.state === "not_set_up" ? (
          <p className="text-[12.5px] text-muted-foreground">The nightly run status table is not set up in this database yet.</p>
        ) : null}
        {load.state === "ok" ? <DataStatusBody view={load.view} /> : null}
      </div>
    </section>
  );
}

export function DataStatusBody({ view }: { view: DataStatusView }) {
  const { latest, running, notReported } = view;
  return (
    <div className="space-y-4">
      {notReported ? (
        <p role="status" className="text-[12.5px] font-semibold text-foreground">
          {notReported.night === "tonight" ? "Tonight's" : "Last night's"} run hasn&apos;t reported yet.
        </p>
      ) : null}
      {!latest ? (
        <p className="text-[12.5px] text-muted-foreground">No status received yet.</p>
      ) : (
        <>
          {running ? (
            <div role="status" aria-live="polite" className="rounded-[var(--radius-md)] border border-border bg-surface-muted px-3 py-2 text-[12.5px]">
              {running.stalled ? (
                <span className="font-semibold text-foreground">Stalled? No update since {fmtBoth(running.lastUpdateAt)}</span>
              ) : (
                <span className="font-semibold text-foreground">Running now</span>
              )}
              <span className="text-muted-foreground">
                {" "}
                · current step: {latest.steps.find((step) => step.result === "RUNNING")?.label ?? latest.currentStep ?? "not reported"} · going for{" "}
                {fmtElapsed(running.elapsedMs)}
              </span>
            </div>
          ) : null}

          <p className="text-[13px] leading-relaxed text-foreground">{latest.summary}</p>

          <dl className="grid gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">Result</dt>
            <dd>
              <ResultWord result={latest.status} />
              {latest.reason ? <span className="text-muted-foreground"> — {latest.reason}</span> : null}
            </dd>
            <dt className="text-muted-foreground">As-of (business) date</dt>
            <dd className="text-foreground">{fmtAsOf(latest.asOf)}</dd>
            <dt className="text-muted-foreground">Started</dt>
            <dd className="text-foreground">{fmtBoth(latest.startedAt)}</dd>
            <dt className="text-muted-foreground">Finished</dt>
            <dd className="text-foreground">{latest.finishedAt ? fmtBoth(latest.finishedAt) : latest.status === "RUNNING" ? "still running" : "not reported"}</dd>
            <dt className="text-muted-foreground">Status last received</dt>
            <dd className="text-foreground">{fmtBoth(latest.receivedAt)}</dd>
            {latest.warningList.length > 0 ? (
              <>
                <dt className="text-muted-foreground">Warnings</dt>
                <dd className="break-words text-foreground">
                  <ul className="space-y-0.5">
                    {latest.warningList.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </dd>
              </>
            ) : null}
          </dl>

          <div>
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Steps</h3>
            <ul className="mt-1.5 divide-y divide-border rounded-[var(--radius-md)] border border-border">
              {latest.steps.map((step) => (
                <StepRow key={step.name} step={step} />
              ))}
            </ul>
          </div>

          <RecentRuns view={view} />
        </>
      )}
    </div>
  );
}

/**
 * One step. Every step opens to its detail (Pau, 15 Dec 2026: "cant we have a detailed view so they know whats
 * happening"): what the step does, what its result means, when it ran, and its log lines with Copy. A failed or
 * warned step starts open.
 */
function StepRow({ step }: { step: DataStatusStep }) {
  // A failed or warned step starts open, also when it turns FAIL during a live run; a click then decides.
  const [toggled, setToggled] = React.useState<boolean | null>(null);
  const open = toggled ?? (step.result === "FAIL" || step.result === "WARN");
  const [copied, setCopied] = React.useState(false);
  const id = `data-status-step-${step.name}`;
  const ran = step.started_at || step.finished_at;
  return (
    <li className="px-3 py-2 text-[12.5px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setToggled(!open)}
          className="inline-flex items-center gap-1 font-medium text-foreground"
        >
          <ChevronRight aria-hidden className={cn("size-3.5 transition-transform", open && "rotate-90")} />
          {step.label}
        </button>
        <ResultWord result={step.result} />
        {step.detail ? <span className="min-w-0 break-words text-muted-foreground">{step.detail}</span> : null}
      </div>
      {open ? (
        <div id={id} className="mt-2 space-y-1.5 pl-[18px]">
          {step.does ? (
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">What it does: </span>
              {step.does}
            </p>
          ) : null}
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">What happened: </span>
            {step.meaning}
          </p>
          {ran ? (
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">When: </span>
              {step.started_at ? `started ${fmtBoth(step.started_at)}` : null}
              {step.started_at && step.finished_at ? "; " : null}
              {step.finished_at ? `finished ${fmtBoth(step.finished_at)}` : null}
            </p>
          ) : null}
          {step.log_tail ? (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-medium text-foreground">Log lines</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(step.log_tail ?? "");
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    } catch {
                      setCopied(false);
                    }
                  }}
                >
                  <Copy aria-hidden className="size-3.5" />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-border bg-surface-muted p-2 font-mono text-[11.5px] leading-snug text-foreground">
                {step.log_tail}
              </pre>
            </div>
          ) : step.result !== "WAITING" && step.result !== "RUNNING" ? (
            <p className="text-muted-foreground">No log lines were sent for this step.</p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function RecentRuns({ view }: { view: DataStatusView }) {
  if (view.recent.length === 0) return null;
  return (
    <div>
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{view.recent.length === 1 ? "Last run" : `Last ${view.recent.length} runs`}</h3>
      <div className="mt-1.5 overflow-x-auto">
        <table className="w-full text-left text-[12.5px]">
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 pr-4 font-medium">Run time</th>
              <th scope="col" className="py-1 pr-4 font-medium">As-of date</th>
              <th scope="col" className="py-1 pr-4 font-medium">Result</th>
              <th scope="col" className="py-1 font-medium">Failed or warning steps</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {view.recent.map((run) => (
              <tr key={run.runId}>
                <td className="py-1 pr-4 text-foreground">{fmtBoth(run.startedAt)}</td>
                <td className="py-1 pr-4 text-foreground">{fmtAsOf(run.asOf)}</td>
                <td className="py-1 pr-4">
                  <ResultWord result={run.status} />
                </td>
                <td className="py-1 text-muted-foreground">
                  {run.problems.length === 0
                    ? "none"
                    : run.problems.map((problem) => `${problem.label} ${problem.result}${problem.detail ? ` (${problem.detail})` : ""}`).join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
