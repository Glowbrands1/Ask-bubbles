import { ReportParseError } from "../errors";
import type { SheetView, WorkbookView } from "../workbook";

import { addDays, findColumn, findRow, headerOf, num, rowHas, sheetNamed, text } from "./sheet-kit";
import { resolveReportStore, type ReportStore } from "./stores";
import type {
  CategoryFullness,
  DisplayParItem,
  DisplayParPayload,
  ItemCost,
  ItemCostPayload,
  ProductionReviewFlag,
  SummaryCategoryFullness,
  WeeklyProductionNeed,
  WeeklyProductionSummary,
} from "./types";

/**
 * ============================================================================
 * PAR VALUE'S TWO SOURCES (Pau, 14 Dec 2026)
 * ============================================================================
 *
 * "Here is Marissa's BCS Product Display Quantity Form (5.12.26). She confirmed
 * it is the current par for all 7 stores. On the Production & Waste tab, fill
 * 'Par value' from it: per store, par quantity per item × that item's cost,
 * summed … Items with no par in the form show 'No par', not an estimate."
 *
 *   - THE FORM (.xlsb) and, from Dec 2026, the nightly BCS Production file
 *     (.xlsx): its "Display Count Library - Final" tab, one row per store and
 *     item for every BCS store — Store Name, Item Description, Display Value
 *     (the par quantity) and SKU. Only the seven report stores are kept. The
 *     older form's date is the "Date:" on its Display Form tab; the nightly
 *     file's date is in its file name when that tab is missing.
 *   - THE COST: the form carries none, and neither do the BCS files; the
 *     Production file names its cost source as MarketMan's Preparations export
 *     (Name, Buyer, Cost, SKU …). Pau chose that export. It is read by its
 *     headers — a SKU and a Cost column, and a store column when it has one —
 *     from an .xlsx or a CSV. A blank or non-number cost is no cost: "No cost",
 *     never a guess.
 *
 * The nightly file also carries weekly production needs, category fullness and
 * review flags (Marissa, Dec 2026). Those sheets are optional: an older display
 * form without them still parses.
 */

export const DISPLAY_PAR_SHEET = "Display Count Library - Final";

/** An Excel date serial (days since 1899-12-30), for a date cell whose style the .xlsb reader does not decode. */
function serialDate(value: number | null): string | null {
  if (value === null || !Number.isInteger(value) || value < 36_526 || value > 73_051) return null; // 2000 … 2099
  return addDays("1899-12-30", value);
}

function formDate(workbook: WorkbookView): string | null {
  const form = sheetNamed(workbook, "Display Form");
  if (!form) return null;
  const row = findRow(form, (r) => [1, 2, 3].some((c) => headerOf(form, r, c) === "date"), 1, 10);
  if (row === null) return null;
  for (let column = 2; column <= 5; column += 1) {
    const found = serialDate(num(form, row, column));
    if (found) return found;
  }
  return null;
}

/** "BCS Dashboard Par (2026 12 28).xlsx" → "2026-12-28". */
function dateFromFileName(fileName: string | undefined): string | null {
  if (!fileName) return null;
  const match = /\b(20\d{2})[ ._-](\d{1,2})[ ._-](\d{1,2})\b/.exec(fileName);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${match[1]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function looksLikeDisplayParForm(workbook: WorkbookView): boolean {
  return sheetNamed(workbook, DISPLAY_PAR_SHEET) !== null;
}

function storeOf(storeName: string | null, storeCode: string | null): ReportStore | null {
  return resolveReportStore(storeCode) ?? resolveReportStore(storeName);
}

function headerRow(sheet: SheetView, names: readonly string[]): number | null {
  return findRow(sheet, (row) => rowHas(sheet, row, names), 1, 10);
}

export function parseDisplayParForm(workbook: WorkbookView, fileName?: string): DisplayParPayload {
  const sheet = sheetNamed(workbook, DISPLAY_PAR_SHEET);
  if (!sheet) throw new ReportParseError("unsupported_workbook", `The display form has no "${DISPLAY_PAR_SHEET}" tab.`);
  const header = findRow(sheet, (row) => rowHas(sheet, row, ["Store Name", "Item Description", "Display Value", "SKU"]), 1, 10);
  if (header === null) {
    throw new ReportParseError("template_drift", `The "${DISPLAY_PAR_SHEET}" tab has no Store Name / Item Description / Display Value / SKU header row.`);
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const storeColumn = col("Store Name");
  const storeCodeColumn = col("StoreCode");
  const itemColumn = col("Item Description");
  const parColumn = col("Display Value");
  const skuColumn = col("SKU");
  const categoryColumn = col("Product Category");
  const costStatusColumn = col("Cost Status");

  const others = new Set<string>();
  const byKey = new Map<string, DisplayParItem>();
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const storeName = text(sheet, row, storeColumn);
    const storeCode = text(sheet, row, storeCodeColumn);
    if (!storeName && !storeCode) continue;
    const store = storeOf(storeName, storeCode);
    if (!store) {
      others.add(storeName ?? storeCode ?? "");
      continue;
    }
    const sku = text(sheet, row, skuColumn);
    const parQty = num(sheet, row, parColumn);
    // An item without a SKU cannot be matched to its cost; one without a number has no par in the form.
    if (!sku || parQty === null) continue;
    // Several display items can share one SKU (the form lists them on their own rows, each with its own par): keep each,
    // so the store's par counts them all. Only a repeated row of the same item is kept once.
    const item = text(sheet, row, itemColumn) ?? sku;
    const costStatus = text(sheet, row, costStatusColumn);
    byKey.set(`${store.id}|${sku}|${item}`, {
      storeId: store.id,
      sku,
      item,
      category: text(sheet, row, categoryColumn),
      parQty,
      ...(costStatus ? { costStatus } : {}),
    });
  }
  if (byKey.size === 0) throw new ReportParseError("authorized_company_absent", "The display form has none of the seven report stores in it.");
  const asOf = formDate(workbook) ?? dateFromFileName(fileName);
  if (!asOf) throw new ReportParseError("period_unreadable", 'The display form\'s "Date:" (on its Display Form tab) could not be read.');
  const items = [...byKey.values()].sort((a, b) => (a.storeId === b.storeId ? (a.sku === b.sku ? a.item.localeCompare(b.item) : a.sku < b.sku ? -1 : 1) : a.storeId < b.storeId ? -1 : 1));
  return {
    kind: "display_par",
    asOf,
    items,
    otherStores: others.size,
    excluded: [],
    ...optionalProductionSheets(workbook),
  };
}

function optionalProductionSheets(workbook: WorkbookView): Pick<DisplayParPayload, "weeklyNeeds" | "weeklySummary" | "summaryCategoryFullness" | "categoryFullness" | "reviewFlags"> {
  const weeklyNeeds = parseWeeklyNeeds(sheetNamed(workbook, "Weekly Production Needs"));
  const weeklySummary = parseWeeklySummary(sheetNamed(workbook, "Weekly Production Summary"));
  const summaryCategoryFullness = parseSummaryCategoryFullness(sheetNamed(workbook, "Summary Category Fullness"));
  const categoryFullness = parseCategoryFullness(sheetNamed(workbook, "Category Fullness"));
  const reviewFlags = parseReviewFlags(sheetNamed(workbook, "Review Flags"));
  return {
    ...(weeklyNeeds ? { weeklyNeeds } : {}),
    ...(weeklySummary ? { weeklySummary } : {}),
    ...(summaryCategoryFullness ? { summaryCategoryFullness } : {}),
    ...(categoryFullness ? { categoryFullness } : {}),
    ...(reviewFlags ? { reviewFlags } : {}),
  };
}

function parseWeeklyNeeds(sheet: SheetView | null): WeeklyProductionNeed[] | null {
  if (!sheet) return null;
  const header = headerRow(sheet, ["Store Name", "SKU", "Item Description", "Units to Produce", "Batches to Produce"]);
  if (header === null) {
    throw new ReportParseError("template_drift", `The "${sheet.name}" tab has no Store Name / SKU / Item Description / Units to Produce / Batches to Produce header row.`);
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const storeColumn = col("Store Name");
  const storeCodeColumn = col("StoreCode");
  const skuColumn = col("SKU");
  const itemColumn = col("Item Description");
  const categoryColumn = col("Product Category");
  const rows: WeeklyProductionNeed[] = [];
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const storeName = text(sheet, row, storeColumn);
    const storeCode = text(sheet, row, storeCodeColumn);
    if (!storeName && !storeCode) continue;
    const store = storeOf(storeName, storeCode);
    if (!store) continue;
    const sku = text(sheet, row, skuColumn);
    if (!sku) continue;
    rows.push({
      storeId: store.id,
      sku,
      item: text(sheet, row, itemColumn) ?? sku,
      category: text(sheet, row, categoryColumn),
      onHandInventory: num(sheet, row, col("On Hand Inventory")),
      displayPar: num(sheet, row, col("Display Par")),
      fullDisplayAndBackstock: num(sheet, row, col("Full Display & Backstock")),
      unitsToProduce: num(sheet, row, col("Units to Produce")),
      batchesToProduce: num(sheet, row, col("Batches to Produce")),
      weeklyPlusHolidayUnits: num(sheet, row, col("Weekly + Holiday Units")),
      weeklyPlusHolidayBatches: num(sheet, row, col("Weekly + Holiday Batches")),
      onHandCeiling: num(sheet, row, col("On Hand Ceiling")),
      itemFullness: num(sheet, row, col("Item Fullness %")),
      storeBackstock: num(sheet, row, col("Store Backstock")),
      projectedToSell: num(sheet, row, col("Projected to Sell")),
      holidayProduction: num(sheet, row, col("Holiday Production")),
    });
  }
  return rows;
}

function parseWeeklySummary(sheet: SheetView | null): WeeklyProductionSummary[] | null {
  if (!sheet) return null;
  const header = headerRow(sheet, ["Store Name", "Units to Produce", "Batches to Produce"]);
  if (header === null) {
    throw new ReportParseError("template_drift", `The "${sheet.name}" tab has no Store Name / Units to Produce / Batches to Produce header row.`);
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const storeColumn = col("Store Name");
  const storeCodeColumn = col("StoreCode");
  const rows: WeeklyProductionSummary[] = [];
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const storeName = text(sheet, row, storeColumn);
    const storeCode = text(sheet, row, storeCodeColumn);
    if (!storeName && !storeCode) continue;
    const store = storeOf(storeName, storeCode);
    if (!store) continue;
    rows.push({
      storeId: store.id,
      parItems: num(sheet, row, col("Par Items")),
      displayParUnits: num(sheet, row, col("Display Par Units")),
      unitsToProduce: num(sheet, row, col("Units to Produce")),
      batchesToProduce: num(sheet, row, col("Batches to Produce")),
      weeklyPlusHolidayUnits: num(sheet, row, col("Weekly + Holiday Units")),
      weeklyPlusHolidayBatches: num(sheet, row, col("Weekly + Holiday Batches")),
    });
  }
  return rows;
}

function parseSummaryCategoryFullness(sheet: SheetView | null): SummaryCategoryFullness[] | null {
  if (!sheet) return null;
  const header = headerRow(sheet, ["Store Name", "Category", "Fullness %"]);
  if (header === null) {
    throw new ReportParseError("template_drift", `The "${sheet.name}" tab has no Store Name / Category / Fullness % header row.`);
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const storeColumn = col("Store Name");
  const storeCodeColumn = col("StoreCode");
  const rows: SummaryCategoryFullness[] = [];
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const storeName = text(sheet, row, storeColumn);
    const storeCode = text(sheet, row, storeCodeColumn);
    const category = text(sheet, row, col("Category"));
    if ((!storeName && !storeCode) || !category) continue;
    const store = storeOf(storeName, storeCode);
    if (!store) continue;
    rows.push({
      storeId: store.id,
      category,
      amountNeeded: num(sheet, row, col("Amount Needed")),
      currentInventory: num(sheet, row, col("Current Inventory")),
      currentDisplayInv: num(sheet, row, col("Current Display Inv.")),
      displayValue: num(sheet, row, col("Display Value")),
      fullness: num(sheet, row, col("Fullness %")),
      fullnessStatus: text(sheet, row, col("Fullness Status")),
    });
  }
  return rows;
}

function parseCategoryFullness(sheet: SheetView | null): CategoryFullness[] | null {
  if (!sheet) return null;
  const header = headerRow(sheet, ["Store Name", "Category", "Fullness %"]);
  if (header === null) {
    throw new ReportParseError("template_drift", `The "${sheet.name}" tab has no Store Name / Category / Fullness % header row.`);
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const storeColumn = col("Store Name");
  const storeCodeColumn = col("StoreCode");
  const rows: CategoryFullness[] = [];
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const storeName = text(sheet, row, storeColumn);
    const storeCode = text(sheet, row, storeCodeColumn);
    const category = text(sheet, row, col("Category"));
    if ((!storeName && !storeCode) || !category) continue;
    const store = storeOf(storeName, storeCode);
    if (!store) continue;
    rows.push({
      storeId: store.id,
      category,
      onDisplayUnits: num(sheet, row, col("On-Display Units")),
      displayParUnits: num(sheet, row, col("Display Par Units")),
      fullness: num(sheet, row, col("Fullness %")),
      fullnessStatus: text(sheet, row, col("Fullness Status")),
    });
  }
  return rows;
}

function parseReviewFlags(sheet: SheetView | null): ProductionReviewFlag[] | null {
  if (!sheet) return null;
  const header = headerRow(sheet, ["SKU", "Item Description", "Status"]);
  if (header === null) {
    throw new ReportParseError("template_drift", `The "${sheet.name}" tab has no SKU / Item Description / Status header row.`);
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const rows: ProductionReviewFlag[] = [];
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const sku = text(sheet, row, col("SKU"));
    if (!sku) continue;
    rows.push({
      sku,
      item: text(sheet, row, col("Item Description")) ?? sku,
      status: text(sheet, row, col("Status")),
      productionRows: num(sheet, row, col("Production Rows")),
    });
  }
  return rows;
}

/* --------------------------------------------------------------- costs --- */

const COST_HEADERS = ["Cost", "Unit Cost", "Cost Per Unit", "Item Cost"];
const STORE_HEADERS = ["Buyer", "Location", "Store", "Store Name", "StoreCode"];

function costHeaderRow(sheet: SheetView): number | null {
  return findRow(sheet, (row) => findColumn(sheet, row, ["SKU"]) !== null && findColumn(sheet, row, COST_HEADERS) !== null, 1, 10);
}

/** A sheet with a SKU and a Cost column: MarketMan's cost export ("Preparations" first, when it is there). */
export function costSheetOf(workbook: WorkbookView): SheetView | null {
  const named = sheetNamed(workbook, "Preparations");
  if (named && costHeaderRow(named) !== null) return named;
  for (const name of workbook.sheetNames) {
    const sheet = workbook.sheet(name);
    if (sheet && costHeaderRow(sheet) !== null) return sheet;
  }
  return null;
}

export function parseItemCosts(sheet: SheetView, importedOn: string): ItemCostPayload {
  const header = costHeaderRow(sheet);
  if (header === null) throw new ReportParseError("template_drift", "The cost export needs a SKU and a Cost column.");
  const skuColumn = findColumn(sheet, header, ["SKU"]);
  const costColumn = findColumn(sheet, header, COST_HEADERS);
  const storeColumn = findColumn(sheet, header, STORE_HEADERS);
  const nameColumn = findColumn(sheet, header, ["Name", "Item", "Item Name", "Item Description"]);

  const excluded = new Set<string>();
  const byKey = new Map<string, ItemCost>();
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const sku = text(sheet, row, skuColumn);
    if (!sku) continue;
    let storeId: string | null = null;
    if (storeColumn !== null) {
      const raw = text(sheet, row, storeColumn);
      const store = resolveReportStore(raw);
      if (!store) {
        if (raw) excluded.add(raw);
        continue;
      }
      storeId = store.id;
    }
    const unitCost = num(sheet, row, costColumn);
    if (unitCost === null || unitCost < 0) continue; // no cost: "No cost", never a guess
    byKey.set(`${storeId ?? "*"}|${sku}`, { storeId, sku, item: text(sheet, row, nameColumn), unitCost });
  }
  if (byKey.size === 0) {
    throw new ReportParseError(
      storeColumn !== null ? "authorized_company_absent" : "no_data_rows",
      storeColumn !== null ? "The cost export has no cost for any of the seven report stores." : "The cost export has no SKU with a cost.",
    );
  }
  return { kind: "item_cost", asOf: importedOn, costs: [...byKey.values()], excluded: [...excluded].sort() };
}
