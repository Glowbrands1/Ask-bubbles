"use client";

import Link from "next/link";
import { useState } from "react";

import { closingLabel } from "@/lib/google-reviews/close-buffer";
import { monthEndLabel } from "@/lib/google-reviews/closed-month-changes";
import { lastFullMonths } from "@/lib/google-reviews/quick-ranges";
import type { MonthlyProgress, MonthlyStoreRow } from "@/lib/google-reviews/monthly-progress";
import { cn } from "@/lib/utils/cn";

/**
 * ============================================================================
 * MONTH BY MONTH — QUALIFYING REVIEWS PER STORE, WITH L3, L6 AND YTD
 * ============================================================================
 *
 * Ported from the sibling app: "yeah per month pls last 3 mos last 6 mos and YTD".
 * One column per month, then the three totals; each month is the goal table's
 * own figure for that month (see `lib/google-reviews/monthly-progress.ts`).
 * Every total links to the Reviews view over the same dates (the L3 / L6 / YTD
 * presets), so a manager can read the reviews behind it.
 *
 * A month before the store started counting shows the 3–5★ reviews posted that
 * month, with a dotted underline, instead of a 0 (see `monthly-progress.ts`).
 *
 * ONE LOOK (port from the sibling app, 18 Dec 2026: "its confusing, can you pls make it easy in the eyes"). Each month
 * figure is coloured (the figure itself, green or amber, no filled bubble) against the store's own monthly target (`goals.ts`): met at or over it, close from 70% of it,
 * below under that, with a key; every month column is one width. GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED (10 Dec
 * 2026; absent with it off): a closed month whose counted reviews Google removed after it ended carries a small red
 * "N removed" (the full words in its tooltip and for screen readers), not a minus sign: "28 −1" read as 27.
 *
 * NEWEST FIRST, CENTRED (18 Dec 2026: "can we do recent months first and the later just go inside ... im looking at
 * january 2026 and its december"; "the alignment is off"). The newest month or week sits beside the store name; the
 * data stays oldest first, only the columns are reversed. Each figure is centred, its "N removed" under it.
 *
 * BY WEEK (18 Dec 2026: "i need to see totals for the week then the month … maybe a picklist"): the "Show totals"
 * picklist switches to the last weeks, Monday to Sunday, Central, with their total. There is no weekly target, so no
 * colour.
 */

const TH = "px-3 py-2.5 text-[11px] font-bold tracking-wide text-muted-foreground uppercase";

const MONTH = (month: string, withYear: boolean) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));

const WEEK_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const weekName = (week: string) => WEEK_DAY.format(new Date(`${week}T00:00:00Z`));
const weekRange = (week: string) => {
  const end = new Date(`${week}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  return `${weekName(week)} – ${WEEK_DAY.format(end)}`;
};

function span(months: readonly string[]): string {
  if (months.length === 0) return "none yet";
  const first = months[0]!;
  const last = months[months.length - 1]!;
  if (first === last) return MONTH(first, true);
  return `${MONTH(first, first.slice(0, 4) !== last.slice(0, 4))} – ${MONTH(last, true)}`;
}

function reviewsHref(store: string | null, from: string, to: string): string {
  const p = new URLSearchParams({ tab: "reviews" });
  if (store) p.set("store", store);
  p.set("from", from);
  p.set("to", to);
  return `/reviews?${p.toString()}`;
}

/**
 * The current, partial month or week, highlighted down its whole column (18 Dec 2026: "can we highlight the current to
 * date?"): a soft tint on every cell and a top bar on its heading.
 */
const CURRENT_CELL = "bg-[color-mix(in_srgb,var(--selected)_9%,transparent)]";
const CURRENT_HEAD = "bg-[color-mix(in_srgb,var(--selected)_12%,transparent)] shadow-[inset_0_3px_0_var(--selected)]";

/** Column positions, newest first. */
function newestFirst(length: number): number[] {
  return Array.from({ length }, (_, index) => length - 1 - index);
}

/** The first figure counted as close to a target: 7 of 10. */
export function closeFrom(target: number): number {
  return Math.max(1, Math.ceil(target * 0.7));
}

/** The colour a month figure takes against a store's monthly target. */
export function band(count: number, target: number): "met" | "close" | "below" {
  if (target > 0 && count >= target) return "met";
  return target > 0 && count >= closeFrom(target) ? "close" : "below";
}

/* Coloured figures, no bubbles (18 Dec 2026: "green bubble looks weird can just the font number be green"). */
const BAND_STYLE = {
  met: "font-black text-status-outperforming",
  close: "font-bold text-status-attention",
  below: "text-foreground",
} as const;

export function MonthlyTable({
  monthly,
  store,
  today,
}: {
  monthly: MonthlyProgress;
  /** The location filter in force, if any. */
  store: string | null;
  /** Central `yyyy-mm-dd`. */
  today: string;
}) {
  const [view, setView] = useState<"month" | "week">("month");
  const weekStarts = monthly.weekStarts ?? [];
  const rows = store ? monthly.rows.filter((r) => r.storeCode === store) : monthly.rows;
  /* GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED only: the key's line, when a figure on screen carries a removal. */
  const removedShown = rows.some((r) => r.removedAfterClose?.some((count) => count > 0));
  /* The key gives figures when every store shown has the same target, words otherwise. */
  const targets = [...new Set(rows.filter((r) => r.counting && r.monthlyTarget > 0).map((r) => r.monthlyTarget))];
  const target = targets.length === 1 ? targets[0]! : null;
  const l3 = lastFullMonths(3, today);
  const l6 = lastFullMonths(6, today);
  const totals = [
    { key: "l3" as const, label: "L3", detail: span(monthly.l3Months), ...l3 },
    { key: "l6" as const, label: "L6", detail: span(monthly.l6Months), ...l6 },
    {
      key: "ytd" as const,
      label: "YTD",
      detail: `${span(monthly.ytdMonths)}, to date`,
      from: `${today.slice(0, 4)}-01-01`,
      to: today,
    },
  ];

  const cells = (row: MonthlyStoreRow, code: string | null) => (
    <>
      {newestFirst(row.months.length).map((i) => {
        const count = row.months[i]!;
        const removed = row.removedAfterClose?.[i] ?? 0;
        const removedWords = removed ? `${removed} removed by Google after ${monthEndLabel(monthly.months[i]!)}` : "";
        const tone = code === null ? null : band(count, row.monthlyTarget);
        return (
          <td
            key={monthly.months[i]}
            data-current={monthly.months[i] === monthly.currentMonth || undefined}
            className={cn("w-16 px-2 py-3 text-center tabular-nums", monthly.months[i] === monthly.currentMonth && CURRENT_CELL)}
          >
            <span className="inline-flex flex-col items-center gap-0.5">
            <span
              title={row.beforeCounting[i] ? "Reviews posted this month, before the store started counting toward its goal" : undefined}
              data-band={tone ?? "total"}
              className={cn(
                "inline-flex h-7 min-w-8 items-center justify-center px-1.5 text-[13px]",
                tone === null ? "font-black text-foreground" : BAND_STYLE[tone],
                tone === "below" && count === 0 && "text-muted-foreground",
                row.beforeCounting[i] && "underline decoration-dotted decoration-muted-foreground/60 underline-offset-4",
              )}
            >
              {count}
            </span>
            {/* GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED only: absent with it off. Under the figure, so it stays centred. */}
            {removed ? (
              <span title={removedWords} className="whitespace-nowrap text-[10px] leading-none font-bold text-status-failed">
                <span aria-hidden="true">{removed} removed</span>
                <span className="sr-only">{removedWords}</span>
              </span>
            ) : null}
            </span>
          </td>
        );
      })}
      {totals.map((t) => (
        <td key={t.key} className="px-3 py-3 text-right tabular-nums">
          <Link href={reviewsHref(code, t.from, t.to)} className="text-[13px] font-black text-foreground hover:underline">
            {row[t.key]}
          </Link>
        </td>
      ))}
    </>
  );

  const weekCells = (row: MonthlyStoreRow) => (
    <>
      {newestFirst(weekStarts.length).map((i) => {
        const week = weekStarts[i]!;
        const count = row.weeks?.[i] ?? 0;
        return (
          <td
            key={week}
            data-current={i === weekStarts.length - 1 || undefined}
            className={cn("w-16 px-2 py-3 text-center tabular-nums", i === weekStarts.length - 1 && CURRENT_CELL)}
          >
            <span
              className={cn(
                "text-[13px]",
                row.storeCode === "all" ? "font-black text-foreground" : count === 0 ? "text-muted-foreground" : "font-bold text-foreground",
              )}
            >
              {count}
            </span>
          </td>
        );
      })}
      <td className="px-3 py-3 text-right text-[13px] font-black text-foreground tabular-nums">
        {(row.weeks ?? []).reduce((sum, count) => sum + count, 0)}
      </td>
    </>
  );

  // Every figure is a real count of reviews now, so every store shown is added up.
  const sum = (pick: (r: MonthlyStoreRow) => number) => rows.reduce((n, r) => n + pick(r), 0);
  const total: MonthlyStoreRow = {
    storeCode: "all",
    displayName: "All stores shown",
    monthlyTarget: 0,
    counting: true,
    months: monthly.months.map((_, i) => sum((r) => r.months[i]!)),
    beforeCounting: monthly.months.map((_, i) => rows.some((r) => r.beforeCounting[i])),
    l3: sum((r) => r.l3),
    l6: sum((r) => r.l6),
    ytd: sum((r) => r.ytd),
    weeks: weekStarts.map((_, i) => sum((r) => r.weeks?.[i] ?? 0)),
    ...(rows.some((r) => r.removedAfterClose)
      ? { removedAfterClose: monthly.months.map((_, i) => sum((r) => r.removedAfterClose?.[i] ?? 0)) }
      : {}),
  };

  const byWeek = view === "week" && weekStarts.length > 0;

  return (
    <div className="w-full min-w-0">
      <div className="px-4 pt-3 pb-2">
        {weekStarts.length > 0 ? (
          <label className="inline-flex items-center gap-2 text-[11.5px] text-muted-foreground">
            Show totals
            <select
              value={view}
              onChange={(event) => setView(event.target.value === "week" ? "week" : "month")}
              className="h-8 rounded-[var(--radius-md)] border border-border bg-surface px-2 text-[12.5px] font-semibold text-foreground"
            >
              <option value="week">By week</option>
              <option value="month">By month</option>
            </select>
          </label>
        ) : null}
        {byWeek ? (
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            Qualifying reviews (3–5★) each store got each week, Monday to Sunday, Central time, counted the same way as
            the goal table. The first week is this week so far.
          </p>
        ) : (
          <ul aria-label="Key" className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-muted-foreground">
            <li className="inline-flex items-center gap-1.5">
              <span className={cn("inline-flex h-5 min-w-6 items-center justify-center px-1 text-[12px]", BAND_STYLE.met)}>
                {target !== null ? `${target}+` : "✓"}
              </span>
              Target met
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className={cn("inline-flex h-5 min-w-6 items-center justify-center px-1 text-[12px]", BAND_STYLE.close)}>
                {target !== null ? `${closeFrom(target)}–${target - 1}` : "70%+"}
              </span>
              Close
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-5 min-w-6 items-center justify-center px-1 text-[11px] text-foreground">
                {target !== null ? `0–${closeFrom(target) - 1}` : "<70%"}
              </span>
              Below
            </li>
            {removedShown ? (
              <li className="inline-flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-status-failed">1 removed</span>
                Google took it down after the month closed. The number already leaves it out.
              </li>
            ) : null}
          </ul>
        )}
      </div>
      <div className="scroll-slim w-full min-w-0 overflow-x-auto">
        <table
          aria-label={byWeek ? "Qualifying reviews by week" : "Qualifying reviews by month"}
          className="w-full min-w-[60rem] table-fixed border-collapse text-left text-[12px]"
        >
          <thead>
            <tr className="border-b border-border bg-surface-muted">
              <th scope="col" className={cn(TH, "w-52")}>
                Store
              </th>
              {byWeek ? (
                <>
                  {newestFirst(weekStarts.length).map((i) => weekStarts[i]!).map((week, shown) => (
                    <th
                      key={week}
                      scope="col"
                      data-current={shown === 0 || undefined}
                      className={cn(TH, "w-16 px-2 text-center", shown === 0 && CURRENT_HEAD)}
                      title={weekRange(week)}
                    >
                      {weekName(week)}
                      {shown === 0 ? (
                        <span className="block text-[10px] font-normal normal-case">to date</span>
                      ) : null}
                    </th>
                  ))}
                  <th scope="col" className={cn(TH, "w-24 text-right text-foreground")}>
                    Total
                    <span className="block text-[10px] font-normal text-muted-foreground normal-case">{weekStarts.length} weeks</span>
                  </th>
                </>
              ) : (
                <>
                  {[...monthly.months].reverse().map((month, shown, list) => (
                    <th
                      key={month}
                      scope="col"
                      data-current={month === monthly.currentMonth || undefined}
                      className={cn(TH, "w-16 px-2 text-center", month === monthly.currentMonth && CURRENT_HEAD)}
                    >
                      {MONTH(month, shown === 0 || month.slice(0, 4) !== list[shown - 1]!.slice(0, 4))}
                      {month === monthly.currentMonth ? (
                        <span className="block text-[10px] font-normal normal-case">to date</span>
                      ) : null}
                      {/* GOOGLE_REVIEWS_CLOSE_BUFFER_ENABLED only: absent with it off, and once the month is final. */}
                      {month === monthly.closing?.month ? (
                        <span data-closing={monthly.closing.state} className="block text-[10px] font-normal normal-case">
                          {closingLabel(monthly.closing)}
                        </span>
                      ) : null}
                    </th>
                  ))}
                  {totals.map((t) => (
                    <th key={t.key} scope="col" className={cn(TH, "w-28 text-right text-foreground")}>
                      {t.label}
                      <span className="block text-[10px] font-normal text-muted-foreground normal-case">{t.detail}</span>
                    </th>
                  ))}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.storeCode} className="border-b border-border-hairline even:bg-surface-muted/40">
                <th scope="row" className="px-4 py-3 text-left font-bold">
                  {r.displayName}
                  <span className="block text-[10.5px] font-normal text-muted-foreground">
                    {r.storeCode}
                    {r.counting ? "" : " · not counting"}
                  </span>
                </th>
                {byWeek ? weekCells(r) : cells(r, r.storeCode)}
              </tr>
            ))}
          </tbody>
          {rows.length > 1 ? (
            <tfoot>
              <tr className="border-t border-border bg-surface-muted">
                <th scope="row" className="px-4 py-3 text-left font-black">
                  All stores shown
                </th>
                {byWeek ? weekCells(total) : cells(total, null)}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
