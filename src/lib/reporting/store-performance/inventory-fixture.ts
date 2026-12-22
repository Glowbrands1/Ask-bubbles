import ExcelJS from "exceljs";

import { parseImportFile } from "./parse-file";
import { syntheticSources } from "./synthetic-fixture";
import type { InventoryReportPayload } from "./types";
import type { StorePerformanceSources } from "./view";

/**
 * A BCS INVENTORY REPORT IN THE SHAPE OF THE 2026 P11 .XLSM (Dec 2026).
 *
 * The layout is the file's: five tabs, "2026 P11 Inventory" in A2, group names above split two-row headers, the stores
 * in rows 5 to 11, 25 periods on each Comps tab, and one amount in all three categories for 2025 P11. EVERY FIGURE IS
 * MADE UP (this repository is public): store n (1 to 7, in the file's order) has
 *
 *   raw materials    n × 1,000 at the start, + 100 at the end
 *   finished goods   n × 2,000 at the start, − 200 at the end
 *   packaging        n × 500 at the start, + 50 at the end
 *   purchases n × 3,000, last period's open orders 40, this period's open orders 60, transfers in 30 and out 10
 *   COG produced     n × 3,000 − 150; COGS A = that + 200 + 5 − 25 (finished goods: change, transfers in and out); revenue n × 10,000;
 *                    COGS B n × 2,500
 */
export const INVENTORY_STORES = ["MO Lees Summit", "NE Bellevue", "NE Grand Island", "NE Kearney", "NE Omaha Dodge", "SD Dawley farms", "SD Sioux Falls"] as const;

/** 2026 P11 … 2024 P11, newest first. */
export const INVENTORY_PERIODS: readonly string[] = Array.from({ length: 25 }, (_, back) => {
  const month = 2026 * 12 + 10 - back;
  return `${Math.floor(month / 12)} P${String((month % 12) + 1).padStart(2, "0")}`;
});

const PRODUCED = (n: number) => n * 3000 - 150;
export const COGS_A = (n: number) => PRODUCED(n) + 200 + 5 - 25;

export async function inventoryWorkbook(edit?: (workbook: ExcelJS.Workbook) => void): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const put = (sheet: ExcelJS.Worksheet, row: number, values: Record<number, ExcelJS.CellValue>) => {
    for (const [column, value] of Object.entries(values)) sheet.getCell(row, Number(column)).value = value;
  };
  const rowOf = (sheet: ExcelJS.Worksheet, row: number, values: ExcelJS.CellValue[]) => put(sheet, row, Object.fromEntries(values.map((value, index) => [index + 1, value])));

  const summary = workbook.addWorksheet("Inv. Summary");
  put(summary, 1, { 1: "BCS Store Inventory Count Summary" });
  put(summary, 2, { 1: "2026 P11 Inventory", 2: 98000, 3: 97650, 4: -350 });
  put(summary, 3, { 2: "Total Inventory", 5: "Raw Materials Inventory", 8: "Finished Goods Inventory", 11: "Packaging Inventory" });
  rowOf(summary, 4, ["Location", ...Array.from({ length: 4 }, () => ["Start Inv", "End Inv", "$ Change"]).flat()]);

  const cogs = workbook.addWorksheet("COGS Report");
  put(cogs, 1, { 1: "BCS COGS % Report", 19: 1, 20: 1, 21: 1 });
  put(cogs, 2, { 1: "2026 P11 Inventory", 3: "Raw Materials/ Packaging", 15: "Finished Goods", 19: "Cost of Goods Sold" });
  rowOf(cogs, 3, [null, null, "Beginning", "Last Period", "Last Period", "Marketman", "This Period", "This Period", "Transfers", "Transfers", "Ending", "Starting", "Ending", "COG", "Beginning", "Transfers", "Transfers", "Ending", "COGS A", "Total", "COGS A", "COGS B", "COGS B", "Shrink"]);
  rowOf(cogs, 4, ["Location", "Open Date", "Inventory", "Open Orders", "Partial Orders", "Purchases", "Open Orders", "Partial Orders", "Out", "In", "Inventory", "Packaging", "Packaging", "Produced", "Inventory", "Out", "In", "Inventory", "$", "Revenue", "%", "$", "%", "$"]);

  const comps = (["Finished Goods", "Raw Materials", "Packaging"] as const).map((name) => {
    const sheet = workbook.addWorksheet(`${name} Comps`);
    put(sheet, 1, { 1: `${name} Inventory Period Comparison`, 4: name });
    put(sheet, 2, { 1: "2026 P11 Inventory" });
    put(sheet, 3, { 1: "Last 25 Periods" });
    rowOf(sheet, 4, ["Location", "$ var.", "% var.", ...INVENTORY_PERIODS]);
    return { name, sheet };
  });

  INVENTORY_STORES.forEach((store, index) => {
    const n = index + 1;
    const row = 5 + index;
    const raw = { start: n * 1000, end: n * 1000 + 100 };
    const finished = { start: n * 2000, end: n * 2000 - 200 };
    const packaging = { start: n * 500, end: n * 500 + 50 };
    const total = { start: n * 3500, end: n * 3500 - 50 };
    rowOf(summary, row, [store, ...[total, raw, finished, packaging].flatMap((entry) => [entry.start, entry.end, entry.end - entry.start])]);
    const a = COGS_A(n);
    rowOf(cogs, row, [
      store, new Date("2021-01-01T00:00:00Z"), raw.start, 40, 0, n * 3000, 60, 0, 10, 30, raw.end, packaging.start, packaging.end, PRODUCED(n),
      finished.start, 25, 5, finished.end, a, n * 10000, a / (n * 10000), n * 2500, 0.25, a - n * 2500,
    ]);
    for (const { name, sheet } of comps) {
      const now = name === "Finished Goods" ? finished : name === "Raw Materials" ? raw : packaging;
      const values = INVENTORY_PERIODS.map((period, back) => (period === "2025 P11" ? 777 * n : back === 0 ? now.end : back === 1 ? now.start : now.start + back));
      rowOf(sheet, row, [store, now.end - now.start, (now.end - now.start) / now.start, ...values]);
    }
  });
  edit?.(workbook);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

export async function inventoryPayload(edit?: (workbook: ExcelJS.Workbook) => void): Promise<InventoryReportPayload> {
  const payload = await parseImportFile("BCS Inventory Report.xlsm", await inventoryWorkbook(edit));
  if (payload.kind !== "inventory_report") throw new Error(`read as ${payload.kind}`);
  return payload;
}

/** The synthetic daily files plus this Inventory Report. */
export function sourcesWithInventory(payload: InventoryReportPayload): StorePerformanceSources {
  return { ...syntheticSources(), inventory: { payload, fileName: "synthetic-inventory.xlsm", importedAt: "2026-12-13T12:00:00.000Z" } };
}
