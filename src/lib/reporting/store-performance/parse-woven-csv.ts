import { ReportParseError } from "../errors";
import { asDateIso, asNumber } from "../cells";

import { resolveReportStore } from "./stores";
import { addDays } from "./sheet-kit";
import type { LaborPlanDay, LaborPlanWeek, ScheduleDay, WovenDailyLaborPlanPayload, WovenLaborPlanPayload, WovenSchedulePayload } from "./types";

/**
 * ============================================================================
 * THE WOVEN SCHEDULED-HOURS CSV
 * ============================================================================
 *
 * `store,date,scheduled hours,actual hours` — one row per store-day, from the
 * P12 export or the multi-year history export (same layout). Columns are found
 * by header, so their order may change.
 *
 * WHAT A NUMBER MEANS HERE (Pau, 14 Dec 2026):
 *   - actual hours are blank in these exports, so actual is null: pending;
 *   - "zeros after about 12/20 mean the schedule isn't published yet": the
 *     TRAILING run of zero days at the end of each store's schedule is
 *     `not_published` — pending, not zero hours. A zero day inside the
 *     schedule (Thanksgiving, all stores closed) is a real zero and stays one.
 */

export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        current += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      cells.push(current);
      current = "";
    } else {
      current += character;
    }
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

const header = (value: string) => value.toLowerCase().replace(/[_\s]+/g, " ").trim();

export function looksLikeWovenCsv(firstLine: string): boolean {
  const cells = splitCsvLine(firstLine).map(header);
  return cells.includes("store") && cells.includes("date") && cells.includes("scheduled hours");
}

export function parseWovenScheduleCsv(source: string): WovenSchedulePayload {
  const lines = source.replace(/^﻿/, "").split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) throw new ReportParseError("no_data_rows", "The Woven CSV is empty.");
  const cells = splitCsvLine(lines[0]).map(header);
  const storeColumn = cells.indexOf("store");
  const dateColumn = cells.indexOf("date");
  const scheduledColumn = cells.indexOf("scheduled hours");
  const actualColumn = cells.indexOf("actual hours");
  if (storeColumn < 0 || dateColumn < 0 || scheduledColumn < 0) {
    throw new ReportParseError("template_drift", 'The Woven CSV needs "store", "date" and "scheduled hours" columns.');
  }

  const excluded = new Set<string>();
  const byStore = new Map<string, Map<string, { scheduled: number | null; actual: number | null }>>();
  for (const line of lines.slice(1)) {
    const row = splitCsvLine(line);
    const raw = row[storeColumn] ?? "";
    const store = resolveReportStore(raw);
    if (!store) {
      if (raw) excluded.add(raw);
      continue;
    }
    const day = asDateIso({ kind: "text", text: row[dateColumn] ?? "", number: null, date: null });
    if (!day) continue;
    const toNumber = (value: string | undefined) =>
      value === undefined || value.trim() === "" ? null : asNumber({ kind: "text", text: value, number: null, date: null });
    const days = byStore.get(store.id) ?? new Map();
    days.set(day, { scheduled: toNumber(row[scheduledColumn]), actual: actualColumn >= 0 ? toNumber(row[actualColumn]) : null });
    byStore.set(store.id, days);
  }
  if (byStore.size === 0) throw new ReportParseError("authorized_company_absent", "The Woven CSV has none of the seven report stores in it.");

  const days: ScheduleDay[] = [];
  for (const [storeId, entries] of byStore) {
    const ordered = [...entries.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    // The trailing run of zero (or blank) days: not published yet.
    let firstUnpublished = ordered.length;
    while (firstUnpublished > 0) {
      const value = ordered[firstUnpublished - 1][1].scheduled;
      if (value !== null && value !== 0) break;
      firstUnpublished -= 1;
    }
    ordered.forEach(([date, value], index) => {
      const unpublished = index >= firstUnpublished;
      days.push({
        storeId,
        date,
        scheduledHours: unpublished ? null : value.scheduled,
        actualHours: value.actual,
        status: unpublished ? "not_published" : "scheduled",
      });
    });
  }
  const dates = days.map((day) => day.date).sort();
  return { kind: "woven_schedule", firstDate: dates[0], lastDate: dates.at(-1)!, days, excluded: [...excluded].sort() };
}

/**
 * ============================================================================
 * THE WOVEN LABOR PLAN CSV (Pau, 14 Dec 2026)
 * ============================================================================
 *
 * `store,week_start,week_end,planned_hours` — one row per store-week, Monday
 * to Sunday: Woven's Labor Plan (budget hours). Columns are found by header.
 *
 * A blank `planned_hours` is a week with no plan in Woven: null, shown as "No
 * plan in Woven", never zero or an estimate. A week that is not Monday to
 * Sunday is refused, since the page adds plans up by whole fiscal weeks.
 */
export function looksLikeWovenLaborPlanCsv(firstLine: string): boolean {
  const cells = splitCsvLine(firstLine).map(header);
  return cells.includes("store") && cells.includes("week start") && cells.includes("planned hours");
}

const isMonday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay() === 1;

export function parseWovenLaborPlanCsv(source: string): WovenLaborPlanPayload {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) throw new ReportParseError("no_data_rows", "The Woven Labor Plan CSV is empty.");
  const cells = splitCsvLine(lines[0]).map(header);
  const storeColumn = cells.indexOf("store");
  const startColumn = cells.indexOf("week start");
  const endColumn = cells.indexOf("week end");
  const plannedColumn = cells.indexOf("planned hours");
  if (storeColumn < 0 || startColumn < 0 || plannedColumn < 0) {
    throw new ReportParseError("template_drift", 'The Woven Labor Plan CSV needs "store", "week_start" and "planned_hours" columns.');
  }
  const text = (value: string | undefined) => ({ kind: "text" as const, text: value ?? "", number: null, date: null });

  const excluded = new Set<string>();
  const byKey = new Map<string, LaborPlanWeek>();
  for (const line of lines.slice(1)) {
    const row = splitCsvLine(line);
    const raw = row[storeColumn] ?? "";
    const store = resolveReportStore(raw);
    if (!store) {
      if (raw) excluded.add(raw);
      continue;
    }
    const weekStart = asDateIso(text(row[startColumn]));
    if (!weekStart) continue;
    const weekEnd = endColumn >= 0 ? asDateIso(text(row[endColumn])) : null;
    if (!isMonday(weekStart) || (weekEnd !== null && weekEnd !== addDays(weekStart, 6))) {
      throw new ReportParseError("template_drift", `The Woven Labor Plan CSV has a week that is not Monday to Sunday (${weekStart}).`);
    }
    const planned = row[plannedColumn];
    const plannedHours = planned === undefined || planned.trim() === "" ? null : asNumber(text(planned));
    byKey.set(`${store.id}|${weekStart}`, { storeId: store.id, weekStart, plannedHours });
  }
  if (byKey.size === 0) throw new ReportParseError("authorized_company_absent", "The Woven Labor Plan CSV has none of the seven report stores in it.");
  const weeks = [...byKey.values()].sort((a, b) => (a.weekStart === b.weekStart ? (a.storeId < b.storeId ? -1 : 1) : a.weekStart < b.weekStart ? -1 : 1));
  return { kind: "woven_labor_plan", firstWeek: weeks[0].weekStart, lastWeek: weeks.at(-1)!.weekStart, weeks, excluded: [...excluded].sort() };
}

/**
 * ============================================================================
 * THE WOVEN DAILY LABOR PLAN CSV (Pau, 15 Dec 2026)
 * ============================================================================
 *
 * `store,date,planned_hours` — one row per store-day: Woven's Labor Plan
 * (budget hours) for that day. Columns are found by header. Told apart from
 * the scheduled-hours CSV (which has "scheduled hours") and the weekly Labor
 * Plan CSV (which has "week start") by its headers.
 *
 * A blank `planned_hours` is a day with no plan in Woven: null, shown as
 * pending, never zero or an estimate. A zero is a real zero (store closed).
 */
export function looksLikeWovenDailyLaborPlanCsv(firstLine: string): boolean {
  const cells = splitCsvLine(firstLine).map(header);
  return cells.includes("store") && cells.includes("date") && cells.includes("planned hours") && !cells.includes("week start");
}

export function parseWovenDailyLaborPlanCsv(source: string): WovenDailyLaborPlanPayload {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) throw new ReportParseError("no_data_rows", "The Woven daily Labor Plan CSV is empty.");
  const cells = splitCsvLine(lines[0]).map(header);
  const storeColumn = cells.indexOf("store");
  const dateColumn = cells.indexOf("date");
  const plannedColumn = cells.indexOf("planned hours");
  if (storeColumn < 0 || dateColumn < 0 || plannedColumn < 0) {
    throw new ReportParseError("template_drift", 'The Woven daily Labor Plan CSV needs "store", "date" and "planned_hours" columns.');
  }
  const text = (value: string | undefined) => ({ kind: "text" as const, text: value ?? "", number: null, date: null });

  const excluded = new Set<string>();
  const byKey = new Map<string, LaborPlanDay>();
  for (const line of lines.slice(1)) {
    const row = splitCsvLine(line);
    const raw = row[storeColumn] ?? "";
    const store = resolveReportStore(raw);
    if (!store) {
      if (raw) excluded.add(raw);
      continue;
    }
    const date = asDateIso(text(row[dateColumn]));
    if (!date) continue;
    const planned = row[plannedColumn];
    const plannedHours = planned === undefined || planned.trim() === "" ? null : asNumber(text(planned));
    if (plannedHours !== null && plannedHours < 0) {
      throw new ReportParseError("template_drift", `The Woven daily Labor Plan CSV has negative planned hours (${date}).`);
    }
    byKey.set(`${store.id}|${date}`, { storeId: store.id, date, plannedHours });
  }
  if (byKey.size === 0) throw new ReportParseError("authorized_company_absent", "The Woven daily Labor Plan CSV has none of the seven report stores in it.");
  const days = [...byKey.values()].sort((a, b) => (a.date === b.date ? (a.storeId < b.storeId ? -1 : 1) : a.date < b.date ? -1 : 1));
  return { kind: "woven_labor_plan_daily", firstDate: days[0].date, lastDate: days.at(-1)!.date, days, excluded: [...excluded].sort() };
}
