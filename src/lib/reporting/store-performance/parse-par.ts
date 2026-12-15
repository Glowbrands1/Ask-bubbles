import { ReportParseError } from "../errors";
import type { SheetView, WorkbookView } from "../workbook";

import { addDays, findColumn, findRow, headerOf, num, rowHas, sheetNamed, text } from "./sheet-kit";
import { resolveReportStore } from "./stores";
import type { DisplayParItem, DisplayParPayload, ItemCost, ItemCostPayload } from "./types";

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
 *   - THE FORM (.xlsb): its "Display Count Library - Final" tab, one row per
 *     store and item for every BCS store — Store Name, Item Description,
 *     Display Value (the par quantity) and SKU. Only the seven report stores
 *     are kept. Its date is the "Date:" on its Display Form tab.
 *   - THE COST: the form carries none, and neither do the BCS files; the
 *     Production file names its cost source as MarketMan's Preparations export
 *     (Name, Buyer, Cost, SKU …). Pau chose that export. It is read by its
 *     headers — a SKU and a Cost column, and a store column when it has one —
 *     from an .xlsx or a CSV. A blank or non-number cost is no cost: "No cost",
 *     never a guess.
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

export function looksLikeDisplayParForm(workbook: WorkbookView): boolean {
  return sheetNamed(workbook, DISPLAY_PAR_SHEET) !== null;
}

export function parseDisplayParForm(workbook: WorkbookView): DisplayParPayload {
  const sheet = sheetNamed(workbook, DISPLAY_PAR_SHEET);
  if (!sheet) throw new ReportParseError("unsupported_workbook", `The display form has no "${DISPLAY_PAR_SHEET}" tab.`);
  const header = findRow(sheet, (row) => rowHas(sheet, row, ["Store Name", "Item Description", "Display Value", "SKU"]), 1, 10);
  if (header === null) {
    throw new ReportParseError("template_drift", `The "${DISPLAY_PAR_SHEET}" tab has no Store Name / Item Description / Display Value / SKU header row.`);
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const storeColumn = col("Store Name");
  const itemColumn = col("Item Description");
  const parColumn = col("Display Value");
  const skuColumn = col("SKU");
  const categoryColumn = col("Product Category");

  const others = new Set<string>();
  const byKey = new Map<string, DisplayParItem>();
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const storeName = text(sheet, row, storeColumn);
    if (!storeName) continue;
    const store = resolveReportStore(storeName);
    if (!store) {
      others.add(storeName);
      continue;
    }
    const sku = text(sheet, row, skuColumn);
    const parQty = num(sheet, row, parColumn);
    // An item without a SKU cannot be matched to its cost; one without a number has no par in the form.
    if (!sku || parQty === null) continue;
    // Several display items can share one SKU (the form lists them on their own rows, each with its own par): keep each,
    // so the store's par counts them all. Only a repeated row of the same item is kept once.
    const item = text(sheet, row, itemColumn) ?? sku;
    byKey.set(`${store.id}|${sku}|${item}`, {
      storeId: store.id,
      sku,
      item,
      category: text(sheet, row, categoryColumn),
      parQty,
    });
  }
  if (byKey.size === 0) throw new ReportParseError("authorized_company_absent", "The display form has none of the seven report stores in it.");
  const asOf = formDate(workbook);
  if (!asOf) throw new ReportParseError("period_unreadable", 'The display form\'s "Date:" (on its Display Form tab) could not be read.');
  const items = [...byKey.values()].sort((a, b) => (a.storeId === b.storeId ? (a.sku === b.sku ? a.item.localeCompare(b.item) : a.sku < b.sku ? -1 : 1) : a.storeId < b.storeId ? -1 : 1));
  return { kind: "display_par", asOf, items, otherStores: others.size, excluded: [] };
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
