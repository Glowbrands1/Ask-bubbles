import { normalizeHeader } from "../cells";
import { ReportParseError } from "../errors";
import type { SheetView, WorkbookView } from "../workbook";

import { fiscalPeriodDates, readFiscalPeriod } from "./fiscal-periods";
import { findRow, headerOf, num, sheetNamed, text } from "./sheet-kit";
import { resolveReportStore } from "./stores";
import type {
  InventoryCategory,
  InventoryChange,
  InventoryCogsStore,
  InventoryComps,
  InventoryReportPayload,
  InventoryStore,
} from "./types";

/**
 * ============================================================================
 * THE MONTHLY BCS INVENTORY REPORT (.xlsm, combined Bowen workbook, Dec 2026)
 * ============================================================================
 *
 * Five tabs, one row per store on each:
 *
 *   Inv. Summary                        start, end and $ change of the period's inventory: total, raw materials,
 *                                       finished goods, packaging. The category is written above its first column.
 *   COGS Report                         the cost of goods sold, from the counts, purchases, orders and transfers.
 *                                       A column's name is split over two rows ("Beginning" / "Inventory") under a
 *                                       group ("Raw Materials/ Packaging", "Finished Goods", "Cost of Goods Sold").
 *   Finished Goods / Raw Materials /    each period's ending inventory, newest first (25 periods in the P11 file).
 *   Packaging Comps
 *
 * All five must be there and name the same period ("2026 P11 Inventory"): a tab left over from another month would put
 * two months on one page. A cell that is not a number ("Needs …", empty) is null: pending, never zero.
 */

const SUMMARY = "Inv. Summary";
const COGS = "COGS Report";
const COMPS: readonly { category: InventoryCategory; tab: string }[] = [
  { category: "finished_goods", tab: "Finished Goods Comps" },
  { category: "raw_materials", tab: "Raw Materials Comps" },
  { category: "packaging", tab: "Packaging Comps" },
];

export function looksLikeInventoryReport(workbook: WorkbookView): boolean {
  return sheetNamed(workbook, SUMMARY) !== null && sheetNamed(workbook, COGS) !== null;
}

const drift = (message: string) => new ReportParseError("template_drift", message);

function requireSheet(workbook: WorkbookView, name: string): SheetView {
  const sheet = sheetNamed(workbook, name);
  if (!sheet) throw drift(`The Inventory Report has no "${name}" tab.`);
  return sheet;
}

/** The row whose first cell is "Location". */
function locationRow(sheet: SheetView): number {
  const row = findRow(sheet, (candidate) => headerOf(sheet, candidate, 1) === "location", 1, 12);
  if (row === null) throw drift(`The "${sheet.name}" tab has no Location header row.`);
  return row;
}

/** The period the tab names above its header ("2026 P11 Inventory"). */
function periodOf(sheet: SheetView, header: number) {
  for (let row = 1; row < header; row += 1) {
    const found = readFiscalPeriod(text(sheet, row, 1));
    if (found) return found;
  }
  throw new ReportParseError("period_unreadable", `The "${sheet.name}" tab does not name its period (such as "2026 P11 Inventory").`);
}

/** The nearest text at or left of `column` in `row`: the group a column sits under. */
function groupAt(sheet: SheetView, row: number, column: number): string {
  for (let at = column; at >= 2; at -= 1) {
    const found = headerOf(sheet, row, at);
    if (found) return found;
  }
  return "";
}

/** The tab's store rows, by store id. Other stores go to `excluded`; a total row is neither. */
function storeRows(sheet: SheetView, header: number, excluded: Set<string>): Map<string, number> {
  const rows = new Map<string, number>();
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const name = text(sheet, row, 1);
    if (!name || /\btotals?\b/i.test(name)) continue;
    const store = resolveReportStore(name);
    if (!store) excluded.add(name);
    else if (rows.has(store.id)) throw drift(`The "${sheet.name}" tab has two rows for ${store.name}.`);
    else rows.set(store.id, row);
  }
  return rows;
}

function parseSummary(sheet: SheetView, header: number, excluded: Set<string>): InventoryStore[] {
  const columns = (group: string) => {
    const at = (name: string) => {
      for (let column = 2; column <= sheet.columnCount; column += 1) {
        if (headerOf(sheet, header, column) === normalizeHeader(name) && groupAt(sheet, header - 1, column) === normalizeHeader(group)) return column;
      }
      throw drift(`The "${sheet.name}" tab has no "${name}" column under "${group}".`);
    };
    return { start: at("Start Inv"), end: at("End Inv"), change: at("$ Change") };
  };
  const groups = {
    total: columns("Total Inventory"),
    raw_materials: columns("Raw Materials Inventory"),
    finished_goods: columns("Finished Goods Inventory"),
    packaging: columns("Packaging Inventory"),
  };
  return [...storeRows(sheet, header, excluded)].map(([storeId, row]) => {
    const read = (at: { start: number; end: number; change: number }): InventoryChange => ({
      start: num(sheet, row, at.start),
      end: num(sheet, row, at.end),
      change: num(sheet, row, at.change),
    });
    return {
      storeId,
      total: read(groups.total),
      raw_materials: read(groups.raw_materials),
      finished_goods: read(groups.finished_goods),
      packaging: read(groups.packaging),
    };
  });
}

const RAW = "Raw Materials/ Packaging";
const FINISHED = "Finished Goods";
const SOLD = "Cost of Goods Sold";

/** Field → its group and its two-row name. */
const COGS_COLUMNS: Readonly<Record<Exclude<keyof InventoryCogsStore, "storeId">, readonly [group: string, name: string]>> = {
  rawBeginning: [RAW, "Beginning Inventory"],
  lastOpenOrders: [RAW, "Last Period Open Orders"],
  lastPartialOrders: [RAW, "Last Period Partial Orders"],
  purchases: [RAW, "Marketman Purchases"],
  openOrders: [RAW, "This Period Open Orders"],
  partialOrders: [RAW, "This Period Partial Orders"],
  rawTransfersOut: [RAW, "Transfers Out"],
  rawTransfersIn: [RAW, "Transfers In"],
  rawEnding: [RAW, "Ending Inventory"],
  packagingStart: [RAW, "Starting Packaging"],
  packagingEnd: [RAW, "Ending Packaging"],
  cogProduced: [RAW, "COG Produced"],
  finishedBeginning: [FINISHED, "Beginning Inventory"],
  finishedTransfersOut: [FINISHED, "Transfers Out"],
  finishedTransfersIn: [FINISHED, "Transfers In"],
  finishedEnding: [FINISHED, "Ending Inventory"],
  cogsA: [SOLD, "COGS A $"],
  revenue: [SOLD, "Total Revenue"],
  cogsAPct: [SOLD, "COGS A %"],
  cogsB: [SOLD, "COGS B $"],
  cogsBPct: [SOLD, "COGS B %"],
  shrink: [SOLD, "Shrink $"],
};

function parseCogs(sheet: SheetView, header: number, excluded: Set<string>): InventoryCogsStore[] {
  const groupRow = findRow(sheet, (row) => {
    for (let column = 2; column <= sheet.columnCount; column += 1) if (headerOf(sheet, row, column) === normalizeHeader(SOLD)) return true;
    return false;
  }, 1, header);
  if (groupRow === null) throw drift(`The "${sheet.name}" tab has no "${SOLD}" group above its columns.`);
  const byName = new Map<string, number>();
  for (let column = 2; column <= sheet.columnCount; column += 1) {
    const name = `${headerOf(sheet, header - 1, column)} ${headerOf(sheet, header, column)}`.trim();
    if (name) byName.set(`${groupAt(sheet, groupRow, column)}|${name}`, column);
  }
  const columns = Object.entries(COGS_COLUMNS).map(([field, [group, name]]) => {
    const column = byName.get(`${normalizeHeader(group)}|${normalizeHeader(name)}`);
    if (column === undefined) throw drift(`The "${sheet.name}" tab has no "${name}" column under "${group}".`);
    return [field, column] as const;
  });
  return [...storeRows(sheet, header, excluded)].map(
    ([storeId, row]) => ({ storeId, ...Object.fromEntries(columns.map(([field, column]) => [field, num(sheet, row, column)])) }) as InventoryCogsStore,
  );
}

function parseComps(sheet: SheetView, header: number, category: InventoryCategory, reportPeriod: string, excluded: Set<string>): InventoryComps {
  const columns: { label: string; column: number }[] = [];
  for (let column = 2; column <= sheet.columnCount; column += 1) {
    const period = readFiscalPeriod(text(sheet, header, column));
    if (period) columns.push({ label: period.label, column });
  }
  if (columns[0]?.label !== reportPeriod) throw drift(`The "${sheet.name}" tab's first period is ${columns[0]?.label ?? "missing"}, not the report's ${reportPeriod}.`);
  if (new Set(columns.map((entry) => entry.label)).size !== columns.length) throw drift(`The "${sheet.name}" tab names a period twice.`);
  return {
    category,
    periods: columns.map((entry) => entry.label),
    byStore: Object.fromEntries([...storeRows(sheet, header, excluded)].map(([storeId, row]) => [storeId, columns.map(({ column }) => num(sheet, row, column))])),
  };
}

/**
 * One amount in all three categories of a store-period is a paste, not three counts (the P11 file's 2025 P11 column
 * is that for every store). None of the three can be told to be the category's own, so all are withheld.
 */
function withholdRepeated(comps: readonly InventoryComps[]): Pick<InventoryReportPayload, "comps" | "withheldComps"> {
  const at = (tab: InventoryComps, storeId: string, period: string) => {
    const index = tab.periods.indexOf(period);
    return index < 0 ? null : (tab.byStore[storeId]?.[index] ?? null);
  };
  const withheld: { storeId: string; period: string }[] = [];
  const [first] = comps;
  for (const storeId of Object.keys(first.byStore)) {
    for (const period of first.periods) {
      const value = at(first, storeId, period);
      if (value !== null && value !== 0 && comps.every((tab) => at(tab, storeId, period) === value)) withheld.push({ storeId, period });
    }
  }
  const isWithheld = new Set(withheld.map((entry) => `${entry.storeId}|${entry.period}`));
  return {
    withheldComps: withheld,
    comps: comps.map((tab) => ({
      ...tab,
      byStore: Object.fromEntries(
        Object.entries(tab.byStore).map(([storeId, values]) => [storeId, values.map((value, index) => (isWithheld.has(`${storeId}|${tab.periods[index]}`) ? null : value))]),
      ),
    })),
  };
}

export function parseInventoryReport(workbook: WorkbookView): InventoryReportPayload {
  const summary = requireSheet(workbook, SUMMARY);
  const cogs = requireSheet(workbook, COGS);
  const comps = COMPS.map(({ category, tab }) => ({ category, sheet: requireSheet(workbook, tab) }));

  const summaryHeader = locationRow(summary);
  const period = periodOf(summary, summaryHeader);
  for (const sheet of [cogs, ...comps.map((entry) => entry.sheet)]) {
    const other = periodOf(sheet, locationRow(sheet));
    if (other.label !== period.label) throw drift(`The "${sheet.name}" tab is for ${other.label}, but "${summary.name}" is for ${period.label}.`);
  }
  const dates = fiscalPeriodDates(period.year, period.period);
  if (!dates) throw new ReportParseError("period_unreadable", `The dates of ${period.label} are not on the fiscal calendar this app has.`);

  const excluded = new Set<string>();
  const stores = parseSummary(summary, summaryHeader, excluded);
  if (stores.length === 0) throw new ReportParseError("authorized_company_absent", "The Inventory Report has none of the seven report stores in it.");
  return {
    kind: "inventory_report",
    period: period.label,
    periodLabel: `P${period.period}-${String(period.year).slice(2)}`,
    periodStart: dates.start,
    asOf: dates.end,
    stores,
    cogs: parseCogs(cogs, locationRow(cogs), excluded),
    ...withholdRepeated(comps.map(({ category, sheet }) => parseComps(sheet, locationRow(sheet), category, period.label, excluded))),
    excluded: [...excluded].sort(),
  };
}
