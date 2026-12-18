import { normalizeHeader, yearTokens } from "../cells";
import { ReportParseError } from "../errors";
import type { SheetView, WorkbookView } from "../workbook";

import {
  addDays,
  daysBetween,
  date,
  findColumn,
  findRow,
  headerOf,
  num,
  requireColumn,
  rowHas,
  slashedDateIn,
  text,
} from "./sheet-kit";
import { resolveReportStore, type ReportStore } from "./stores";
import type {
  DailySummaryPayload,
  DailySummaryStore,
  LaborLyWithheld,
  WindowDates,
  WindowFigures,
  WindowKey,
} from "./types";

/**
 * ============================================================================
 * THE BCS DAILY SUMMARY — Daily, WTD, PTD and YTD tabs, plus LTP
 * ============================================================================
 *
 * Each window tab has the same layout: the window's dates in B1:C3, a group
 * header row (Net Sales, Labor, # of Transactions, # Items Sold, Add-On Sales,
 * Laundry Sales), the sub-header row that starts with "Location", and one row
 * per store under it. The Consolidated pack carries the Daily and PTD tabs as
 * "DailySummary Daily" and "DailySummary PTD", read by the same code.
 */

const WINDOW_SHEETS: Readonly<Record<Exclude<WindowKey, "week">, readonly string[]>> = {
  day: ["daily", "dailysummary daily"],
  wtd: ["wtd", "dailysummary wtd"],
  ptd: ["ptd", "dailysummary ptd"],
  ytd: ["ytd", "dailysummary ytd"],
};

function windowSheet(workbook: WorkbookView, key: Exclude<WindowKey, "week">): SheetView | null {
  const name = workbook.sheetNames.find((candidate) => WINDOW_SHEETS[key].includes(candidate.trim().toLowerCase()));
  return name ? workbook.sheet(name) : null;
}

/** Whether a workbook looks like it carries Daily Summary window tabs. */
export function hasDailySummaryTabs(workbook: WorkbookView): boolean {
  const sheet = windowSheet(workbook, "ptd") ?? windowSheet(workbook, "day");
  if (!sheet) return false;
  return locationHeaderRow(sheet) !== null;
}

function locationHeaderRow(sheet: SheetView): number | null {
  return findRow(sheet, (row) => headerOf(sheet, row, 2) === "location" && rowHas(sheet, row, ["In-Store", "Total"]));
}

const GROUPS = {
  net: "net sales",
  labor: "labor",
  transactions: "# of transactions",
  items: "# items sold",
  addOn: "add-on sales",
  laundry: "laundry sales",
} as const;

type GroupKey = keyof typeof GROUPS;

function groupStarts(sheet: SheetView, row: number): Map<GroupKey, number> {
  const starts = new Map<GroupKey, number>();
  for (let column = 1; column <= sheet.columnCount; column += 1) {
    const header = headerOf(sheet, row, column);
    for (const [key, name] of Object.entries(GROUPS) as [GroupKey, string][]) {
      if (header === name && !starts.has(key)) starts.set(key, column);
    }
  }
  return starts;
}

function nextStart(starts: Map<GroupKey, number>, from: number, sheet: SheetView): number {
  const after = [...starts.values()].filter((column) => column > from).sort((a, b) => a - b);
  return (after[0] ?? sheet.columnCount + 1) - 1;
}

/** The year-headed columns ("2026", "2025") in a group, in order. */
function yearColumns(sheet: SheetView, row: number, from: number, to: number): number[] {
  const columns: number[] = [];
  for (let column = from; column <= to; column += 1) {
    if (/^\d{4}$/.test(headerOf(sheet, row, column))) columns.push(column);
  }
  return columns;
}

interface ColumnMap {
  location: number;
  district: number | null;
  inStore: number;
  sfs: number | null;
  bopis: number | null;
  total: number;
  ly: number | null;
  laborTy: number | null;
  laborLy: number | null;
  laborPct: number | null;
  txInStore: number | null;
  txTotal: number | null;
  txLy: number | null;
  items: number | null;
  addOn: number | null;
  laundry: number | null;
}

function columnMap(sheet: SheetView, headerRow: number): ColumnMap {
  const starts = groupStarts(sheet, headerRow - 1);
  const net = starts.get("net");
  if (net === undefined) {
    throw new ReportParseError("template_drift", `The "${sheet.name}" tab has no "Net Sales" heading above its store rows.`, {
      details: ["missing group: Net Sales", `sheet: ${sheet.name}`],
    });
  }
  const netEnd = nextStart(starts, net, sheet);
  const range = (key: GroupKey): [number, number] | null => {
    const start = starts.get(key);
    return start === undefined ? null : [start, nextStart(starts, start, sheet)];
  };
  const labor = range("labor");
  const tx = range("transactions");
  const laborYears = labor ? yearColumns(sheet, headerRow, labor[0], labor[1]) : [];
  const txYears = tx ? yearColumns(sheet, headerRow, tx[0], tx[1]) : [];
  const firstOf = (key: GroupKey) => range(key)?.[0] ?? null;
  return {
    location: 2,
    district: findColumn(sheet, headerRow, ["District"], 3, net - 1),
    inStore: requireColumn(sheet, headerRow, ["In-Store"], "Net Sales: In-Store", net, netEnd),
    sfs: findColumn(sheet, headerRow, ["SFS"], net, netEnd),
    bopis: findColumn(sheet, headerRow, ["BOPIS"], net, netEnd),
    total: requireColumn(sheet, headerRow, ["Total"], "Net Sales: Total", net, netEnd),
    ly: yearColumns(sheet, headerRow, net, netEnd)[0] ?? null,
    laborTy: laborYears[0] ?? null,
    laborLy: laborYears[1] ?? null,
    laborPct: labor ? findColumn(sheet, headerRow, ["Labor %"], labor[0], labor[1]) : null,
    txInStore: tx ? findColumn(sheet, headerRow, ["In-Store"], tx[0], tx[1]) : null,
    txTotal: tx ? findColumn(sheet, headerRow, ["Total"], tx[0], tx[1]) : null,
    txLy: txYears[0] ?? null,
    items: firstOf("items"),
    addOn: firstOf("addOn"),
    laundry: firstOf("laundry"),
  };
}

/*
 * LABOR $ LY WITHHELD (Dec 2026). Where Revel's 2025 Labor export has a wage-rate typo on a store-day, the BCS
 * Daily Summary writes "No 2025 data" in Labor 2025 and explains it in the cell's comment: 'LY Labor shows "No
 * 2025 data" here because of a Revel source data error: … on NE Kearney 12/18/2025. …'. The page then says why
 * the figure is pending instead of a bare Pending.
 */
const WITHHELD_TEXT = /^no \d{4} data$/i;
const NOT_AVAILABLE_TEXT = /^#?n\/a$/i;
const REVEL_SOURCE_ERROR = /revel source data error/i;

const DATE = String.raw`\d{1,2}/\d{1,2}/\d{4}`;
const DATE_RANGE = String.raw`${DATE}(?:\s*[-–]\s*${DATE})?`;
const DATE_LIST = String.raw`${DATE_RANGE}(?:(?:,\s*(?:and\s+)?|\s+and\s+)${DATE_RANGE})*`;
/** "NE Kearney", "SD Sioux Falls", "SD Dawley farms": a state code and the words up to the dates. */
const STORE_NAME = String.raw`[A-Z]{2}(?: (?!(?:on|and|at|for|of|the|in|from|to)\b)[A-Za-z][A-Za-z'’.]*)+`;
const STORE_DAYS = new RegExp(String.raw`\b(${STORE_NAME})\s+(${DATE_LIST})`, "g");

/** The store-days a Revel source data error comment names, as written: "NE Kearney 12/18/2025". */
export function affectedStoreDays(comment: string): string[] {
  const found: string[] = [];
  for (const match of comment.matchAll(STORE_DAYS)) {
    const days = match[2].replace(/\s*[-–]\s*/g, "-").replace(/\s+/g, " ");
    const entry = `${match[1]} ${days}`;
    if (!found.includes(entry)) found.push(entry);
  }
  return found;
}

/**
 * Why the Labor 2025 cell is empty, when the file withholds it: "No 2025 data" (with no comment, or a comment
 * naming a Revel source data error), or "n/a" with such a comment. Null for any other cell, so every other
 * missing last-year figure keeps the generic pending reason. With `store`, a comment listing several stores'
 * days is narrowed to that store's, when it names that store at all.
 */
export function laborLyWithheld(sheet: SheetView, row: number, column: number | null, store?: ReportStore): LaborLyWithheld | null {
  if (column === null) return null;
  const shown = sheet.cell(row, column).text.trim();
  const marker = WITHHELD_TEXT.test(shown);
  if (!marker && !NOT_AVAILABLE_TEXT.test(shown)) return null;
  const comment = sheet.comment?.(row, column) ?? null;
  const revel = comment !== null && REVEL_SOURCE_ERROR.test(comment);
  if (!revel && (!marker || comment !== null)) return null;
  if (!revel) return { comment: null, affected: [] };
  const affected = affectedStoreDays(comment);
  const own = store ? affected.filter((entry) => resolveReportStore(entry.replace(/\s+\d.*$/, ""))?.id === store.id) : [];
  return { comment, affected: own.length > 0 ? own : affected };
}

/** The window tab's Total row ("Bowen Total"), whichever row it is under the stores. */
function totalRow(sheet: SheetView, headerRow: number, locationColumn: number): number | null {
  let found: number | null = null;
  for (let row = headerRow + 1; row <= Math.min(sheet.rowCount, headerRow + 60); row += 1) {
    const name = sheet.cell(row, locationColumn).text;
    if (!/\btotal\b/i.test(name)) continue;
    if (/bowen/i.test(name)) return row;
    found = row;
  }
  return found;
}

function figures(sheet: SheetView, row: number, columns: ColumnMap, store?: ReportStore): WindowFigures {
  const laborCostLy = num(sheet, row, columns.laborLy);
  const withheld = laborCostLy === null ? laborLyWithheld(sheet, row, columns.laborLy, store) : null;
  return {
    inStoreNet: num(sheet, row, columns.inStore),
    sfsNet: num(sheet, row, columns.sfs),
    bopisNet: num(sheet, row, columns.bopis),
    totalNet: num(sheet, row, columns.total),
    lyNet: num(sheet, row, columns.ly),
    laborCost: num(sheet, row, columns.laborTy),
    laborCostLy,
    ...(withheld ? { laborCostLyReason: withheld } : {}),
    laborPct: num(sheet, row, columns.laborPct),
    transactionsInStore: num(sheet, row, columns.txInStore),
    transactionsTotal: num(sheet, row, columns.txTotal),
    transactionsLy: num(sheet, row, columns.txLy),
    itemsSold: num(sheet, row, columns.items),
    addOnSales: num(sheet, row, columns.addOn),
    laundrySales: num(sheet, row, columns.laundry),
  };
}

/** The window's dates, from its B1:C3 block. */
function windowDates(sheet: SheetView, key: WindowKey): { dates: WindowDates; periodLabel: string | null } {
  const label = (row: number) => normalizeHeader(sheet.cell(row, 2).text);
  const at = (row: number) => date(sheet, row, 3);
  if (key === "day") {
    const ty = label(1).startsWith("date ty") ? at(1) : null;
    const ly = label(2).startsWith("date ly") ? at(2) : null;
    return { dates: { start: ty, end: ty, lyStart: ly, lyEnd: ly }, periodLabel: null };
  }
  if (key === "ytd") {
    const end = label(1).startsWith("ytd ty") ? at(1) : null;
    const lyEnd = label(2).startsWith("ytd ly") ? at(2) : null;
    const start = slashedDateIn(sheet.cell(3, 2).text);
    const lyStart = start && end && lyEnd ? addDays(lyEnd, -daysBetween(start, end)) : null;
    return { dates: { start, end, lyStart, lyEnd }, periodLabel: null };
  }
  const start = label(1).includes("starting ty") ? at(1) : null;
  const end = label(2).startsWith("through") ? at(2) : null;
  const lyStart = label(3).includes("starting ly") ? at(3) : null;
  const lyEnd = start && end && lyStart ? addDays(lyStart, daysBetween(start, end)) : null;
  const periodText = key === "ptd" ? text(sheet, 1, findPeriodLabelColumn(sheet)) : null;
  return { dates: { start, end, lyStart, lyEnd }, periodLabel: periodText };
}

function findPeriodLabelColumn(sheet: SheetView): number | null {
  for (let column = 4; column <= Math.min(sheet.columnCount, 40); column += 1) {
    if (/^p\d{1,2}-\d{2}$/i.test(sheet.cell(1, column).text.trim())) return column;
  }
  return null;
}

/**
 * LTP: earlier periods' net sales by store, newest first (P11-26 … P1-25). From P7-26 the figures are in-store +
 * SFS + BOPIS; P6-26 and older are in-store only. An empty cell is null, never 0.
 */
function priorPeriods(workbook: WorkbookView, excluded: Set<string>): DailySummaryPayload["priorPeriods"] {
  const sheet = workbook.sheetNames.find((name) => name.trim().toLowerCase() === "ltp");
  const ltp = sheet ? workbook.sheet(sheet) : null;
  if (!ltp) return [];
  const header = findRow(ltp, (row) => findColumn(ltp, row, ["Location"]) !== null && /^p\d{1,2}-\d{2}$/i.test(ltp.cell(row, 7).text.trim()));
  if (header === null) return [];
  const locationColumn = findColumn(ltp, header, ["Location"])!;
  const periodColumns: { label: string; column: number }[] = [];
  for (let column = locationColumn + 1; column <= ltp.columnCount; column += 1) {
    const label = ltp.cell(header, column).text.trim();
    if (/^P\d{1,2}-\d{2}$/i.test(label)) periodColumns.push({ label: label.toUpperCase(), column });
  }
  const byPeriod = periodColumns.map(({ label }) => ({ label, byStore: {} as Record<string, number | null> }));
  for (let row = header + 1; row <= ltp.rowCount; row += 1) {
    const name = text(ltp, row, locationColumn);
    if (!name) continue;
    const store = resolveReportStore(name);
    if (!store) {
      excluded.add(name);
      continue;
    }
    periodColumns.forEach(({ column }, index) => {
      byPeriod[index].byStore[store.id] = num(ltp, row, column);
    });
  }
  // Every period the tab heads stays, newest first, even one with no figures yet: the page shows its cells blank.
  return byPeriod.sort((a, b) => periodOrder(b.label) - periodOrder(a.label));
}

/** "P11-26" -> 2611, for newest-first ordering. */
function periodOrder(label: string): number {
  const match = /^P(\d{1,2})-(\d{2})$/i.exec(label);
  return match ? Number(match[2]) * 100 + Number(match[1]) : 0;
}

/** Reads every Daily Summary window tab the workbook has. Throws when none is readable. */
export function parseDailySummary(workbook: WorkbookView): DailySummaryPayload {
  const windows: Partial<Record<WindowKey, WindowDates>> = {};
  const stores = new Map<string, { sourceName: string; district: string | null; windows: Partial<Record<WindowKey, WindowFigures>> }>();
  const excluded = new Set<string>();
  const totalLaborCostLyReason: Partial<Record<WindowKey, LaborLyWithheld>> = {};
  let periodLabel: string | null = null;

  for (const key of ["day", "wtd", "ptd", "ytd"] as const) {
    const sheet = windowSheet(workbook, key);
    if (!sheet) continue;
    const headerRow = locationHeaderRow(sheet);
    if (headerRow === null) continue;
    const columns = columnMap(sheet, headerRow);
    const { dates, periodLabel: label } = windowDates(sheet, key);
    windows[key] = dates;
    if (label) periodLabel = label.toUpperCase();
    for (let row = headerRow + 1; row <= sheet.rowCount; row += 1) {
      const name = text(sheet, row, columns.location);
      if (!name) break;
      const store = resolveReportStore(name);
      if (!store) {
        excluded.add(name);
        continue;
      }
      const entry = stores.get(store.id) ?? { sourceName: name, district: text(sheet, row, columns.district), windows: {} };
      entry.windows[key] = figures(sheet, row, columns, store);
      stores.set(store.id, entry);
    }
    const total = totalRow(sheet, headerRow, columns.location);
    const totalWithheld = total !== null && num(sheet, total, columns.laborLy) === null ? laborLyWithheld(sheet, total, columns.laborLy) : null;
    if (totalWithheld) totalLaborCostLyReason[key] = totalWithheld;
  }

  const asOf = windows.day?.end ?? windows.ptd?.end ?? windows.wtd?.end ?? windows.ytd?.end ?? null;
  if (!asOf || stores.size === 0) {
    throw new ReportParseError(
      stores.size === 0 && asOf ? "authorized_company_absent" : "period_unreadable",
      stores.size === 0 && asOf
        ? "The Daily Summary has none of the seven report stores in it."
        : "The Daily Summary's report date could not be read from its Daily or PTD tab.",
    );
  }

  return {
    kind: "daily_summary",
    periodLabel,
    asOf,
    windows,
    stores: [...stores.entries()].map(([storeId, entry]): DailySummaryStore => ({ storeId, ...entry })),
    priorPeriods: priorPeriods(workbook, excluded),
    ...(Object.keys(totalLaborCostLyReason).length > 0 ? { totalLaborCostLyReason } : {}),
    excluded: [...excluded].sort(),
  };
}

/** Exposed for tests: the fiscal year a "P12-26" label names. */
export function periodLabelYear(label: string | null): number | null {
  if (!label) return null;
  const match = /-(\d{2})$/.exec(label);
  if (match) return 2000 + Number(match[1]);
  return yearTokens(label)[0] ?? null;
}
