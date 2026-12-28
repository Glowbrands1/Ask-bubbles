import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { parseImportFile } from "./parse-file";
import { SYNTHETIC_STORES } from "./synthetic-fixture";

/*
 * Nightly BCS Production file (Marissa, Dec 2026): weekly production needs, category fullness and review flags.
 * Every figure here is made up. Older display forms without these sheets still parse.
 */

const { dodge, bellevue } = SYNTHETIC_STORES;

type Cell = string | number | null;

async function workbookBytes(sheets: Record<string, Cell[][]>): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = workbook.addWorksheet(name);
    rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (cell !== null) sheet.getCell(r + 1, c + 1).value = cell;
      });
    });
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

const library: Cell[][] = [
  ["Store Name", "Item Description", "Display Value", "SKU", "Product Category", "StoreCode", "Original Item Description", "Cost Status"],
  ["NE Omaha Dodge", "Item A", 10, "SKU-A", "Bars", "0264", "Item A", "Costed"],
  ["NE Omaha Dodge", "Gift Set [Uncosted gift set - no direct MarketMan cost]", 2, "SKU-G", "Gifts", "0264", "Gift Set", "Uncosted gift set - no direct MarketMan cost"],
  ["NE Bellevue", "Item D", 6, "SKU-D", "Scrubs", "0067", "Item D", "Costed"],
  ["Some Other Store", "Item A", 99, "SKU-A", "Bars", "0999", "Item A", "Costed"],
];

const weeklyNeeds: Cell[][] = [
  [
    "Store Name",
    "StoreCode",
    "SKU",
    "Item Description",
    "Product Category",
    "On Hand Inventory",
    "Display Par",
    "Full Display & Backstock",
    "Units to Produce",
    "Batches to Produce",
    "Weekly + Holiday Units",
    "Weekly + Holiday Batches",
    "On Hand Ceiling",
    "Item Fullness %",
    "Store Backstock",
    "Projected to Sell",
    "Holiday Production",
  ],
  ["NE Omaha Dodge", "0264", "SKU-A", "Item A", "Bars", 8, 10, 14, 6, 1.5, 6, 1.5, 20, 0.668, 4, 3, 0],
  ["NE Omaha Dodge", "0264", "SKU-B", "Item B", "Bars", 4, 4, 6, 2, 1, 2, 1, 8, 1, 2, 1, null],
  ["NE Bellevue", "0067", "SKU-D", "Item D", "Scrubs", 3, 6, 8, 5, 2, 5, 2, 10, 0.5, 2, 2, 0],
  ["Some Other Store", "0999", "SKU-A", "Item A", "Bars", 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
];

const weeklySummary: Cell[][] = [
  ["Store Name", "StoreCode", "Par Items", "Display Par Units", "Units to Produce", "Batches to Produce", "Weekly + Holiday Units", "Weekly + Holiday Batches"],
  ["NE Omaha Dodge", "0264", 2, 14, 8, 2.5, 8, 2.5],
  ["NE Bellevue", "0067", 1, 6, 5, 2, 5, 2],
];

const summaryFullness: Cell[][] = [
  ["Store Name", "StoreCode", "Category", "Amount Needed", "Current Inventory", "Current Display Inv.", "Display Value", "Fullness %", "Fullness Status"],
  ["NE Omaha Dodge", "0264", "Bars", 6, 12, 8, 14, 0.571, "Below 75%"],
  ["NE Bellevue", "0067", "Scrubs", 5, 3, 3, 6, 0.5, "Below 75%"],
];

const categoryFullness: Cell[][] = [
  ["Store Name", "StoreCode", "Category", "On-Display Units", "Display Par Units", "Fullness %", "Fullness Status"],
  ["NE Omaha Dodge", "0264", "Bars", 8, 14, 0.571, "Below 75%"],
  ["NE Bellevue", "0067", "Scrubs", 6, 6, 1, "Full"],
];

const reviewFlags: Cell[][] = [
  ["SKU", "Item Description", "Status", "Production Rows"],
  ["SKU-G", "Gift Set", "Waiting on Marissa", 2],
];

function nightlySheets(extra: Record<string, Cell[][]> = {}): Record<string, Cell[][]> {
  return {
    "Display Count Library - Final": library,
    "Weekly Production Needs": weeklyNeeds,
    "Weekly Production Summary": weeklySummary,
    "Summary Category Fullness": summaryFullness,
    "Category Fullness": categoryFullness,
    "Review Flags": reviewFlags,
    ...extra,
  };
}

describe("the nightly BCS Production file", () => {
  it("reads par, weekly needs, category fullness and review flags; a blank number stays unavailable and a 0 stays 0", async () => {
    const parsed = await parseImportFile("BCS Dashboard Par (2026 12 28).xlsx", await workbookBytes(nightlySheets()));
    expect(parsed.kind).toBe("display_par");
    if (parsed.kind !== "display_par") return;
    expect(parsed.asOf).toBe("2026-12-28");
    expect(parsed.otherStores).toBe(1);
    expect(parsed.items.map((item) => [item.storeId, item.sku, item.parQty, item.costStatus ?? null])).toEqual([
      [dodge, "SKU-A", 10, "Costed"],
      [dodge, "SKU-G", 2, "Uncosted gift set - no direct MarketMan cost"],
      [bellevue, "SKU-D", 6, "Costed"],
    ]);
    expect(parsed.weeklyNeeds).toHaveLength(3);
    const itemA = parsed.weeklyNeeds!.find((row) => row.sku === "SKU-A" && row.storeId === dodge)!;
    expect(itemA).toMatchObject({ unitsToProduce: 6, batchesToProduce: 1.5, holidayProduction: 0, itemFullness: 0.668, fullDisplayAndBackstock: 14 });
    const itemB = parsed.weeklyNeeds!.find((row) => row.sku === "SKU-B")!;
    expect(itemB.holidayProduction, "a blank holiday cell is unavailable, never 0").toBeNull();
    expect(parsed.weeklySummary).toEqual([
      { storeId: dodge, parItems: 2, displayParUnits: 14, unitsToProduce: 8, batchesToProduce: 2.5, weeklyPlusHolidayUnits: 8, weeklyPlusHolidayBatches: 2.5 },
      { storeId: bellevue, parItems: 1, displayParUnits: 6, unitsToProduce: 5, batchesToProduce: 2, weeklyPlusHolidayUnits: 5, weeklyPlusHolidayBatches: 2 },
    ]);
    expect(parsed.summaryCategoryFullness).toHaveLength(2);
    expect(parsed.categoryFullness?.find((row) => row.storeId === bellevue)).toMatchObject({ onDisplayUnits: 6, displayParUnits: 6, fullness: 1 });
    expect(parsed.reviewFlags).toEqual([{ sku: "SKU-G", item: "Gift Set", status: "Waiting on Marissa", productionRows: 2 }]);
  });

  it("resolves a store from StoreCode when the name is missing", async () => {
    const sheets = nightlySheets({
      "Display Count Library - Final": [
        ["Store Name", "Item Description", "Display Value", "SKU", "StoreCode"],
        [null, "Item A", 10, "SKU-A", "0264"],
      ],
    });
    const parsed = await parseImportFile("BCS Dashboard Par (2026 12 28).xlsx", await workbookBytes(sheets));
    if (parsed.kind !== "display_par") throw new Error(parsed.kind);
    expect(parsed.items).toEqual([{ storeId: dodge, sku: "SKU-A", item: "Item A", category: null, parQty: 10 }]);
  });

  it("an older display form without the weekly sheets still parses, and those fields stay absent", async () => {
    const parsed = await parseImportFile(
      "BCS Product Display Quantity Form.xlsx",
      await workbookBytes({
        "Display Form": [["Date:", 46154]],
        "Display Count Library - Final": [
          ["Store Name", "Item Description", "Display Value", "SKU"],
          ["NE Omaha Dodge", "Item A", 10, "SKU-A"],
        ],
      }),
    );
    if (parsed.kind !== "display_par") throw new Error(parsed.kind);
    expect(parsed.asOf).toBe("2026-05-12");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.weeklyNeeds).toBeUndefined();
    expect(parsed.weeklySummary).toBeUndefined();
    expect(parsed.categoryFullness).toBeUndefined();
    expect(parsed.reviewFlags).toBeUndefined();
  });
});
