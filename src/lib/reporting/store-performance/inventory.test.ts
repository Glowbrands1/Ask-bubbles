import type ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { INVENTORY_REASON } from "./build-inventory";
import { fiscalPeriodDates, readFiscalPeriod } from "./fiscal-periods";
import { storePerformanceForModel } from "./for-model";
import { COGS_A, INVENTORY_PERIODS, INVENTORY_STORES, inventoryPayload, inventoryWorkbook, sourcesWithInventory } from "./inventory-fixture";
import { filtersFromRequest } from "./load-view";
import { parseImportFile, summarizeImport } from "./parse-file";
import { REPORT_STORES, resolveReportStore } from "./stores";
import { syntheticSources } from "./synthetic-fixture";
import { buildStorePerformanceView } from "./view";

/** The monthly BCS Inventory Report (Dec 2026), on a made-up workbook in the P11 file's shape (`inventory-fixture.ts`). */

const ALL = REPORT_STORES.map((store) => store.id);
const idOf = (name: string) => resolveReportStore(name)!.id;
const LEES = idOf("MO Lees Summit"); // n = 1
const BELLEVUE = idOf("NE Bellevue"); // n = 2

describe("reading the Inventory Report", () => {
  it("is recognised by its tabs, dated by its fiscal period, and matches all seven stores", async () => {
    // A .zip name on purpose: the file's content decides, never its name.
    const payload = await parseImportFile("BCS_Inventory_Report_2026_P11_Bowen.zip", await inventoryWorkbook());
    expect(summarizeImport(payload)).toEqual({
      kind: "inventory_report", label: "BCS Inventory Report", asOf: "2026-11-22", periodLabel: "P11-26", storesMatched: 7, rows: 7, excluded: [],
    });
    const read = await inventoryPayload();
    expect(read.period).toBe("2026 P11");
    expect(read.periodStart).toBe("2026-10-26");
    expect(read.stores.map((store) => store.storeId).sort()).toEqual([...ALL].sort());
    expect(read.cogs).toHaveLength(7);
    expect(read.comps.map((tab) => [tab.category, tab.periods.length, Object.keys(tab.byStore).length])).toEqual([
      ["finished_goods", 25, 7], ["raw_materials", 25, 7], ["packaging", 25, 7],
    ]);
  });

  it("puts each figure under its own category and group, though the headers repeat", async () => {
    const read = await inventoryPayload();
    expect(read.stores.find((store) => store.storeId === BELLEVUE)).toEqual({
      storeId: BELLEVUE,
      total: { start: 7000, end: 6950, change: -50 },
      raw_materials: { start: 2000, end: 2100, change: 100 },
      finished_goods: { start: 4000, end: 3800, change: -200 },
      packaging: { start: 1000, end: 1050, change: 50 },
    });
    expect(read.cogs.find((store) => store.storeId === BELLEVUE)).toEqual({
      storeId: BELLEVUE,
      rawBeginning: 2000, lastOpenOrders: 40, lastPartialOrders: 0, purchases: 6000, openOrders: 60, partialOrders: 0,
      rawTransfersOut: 10, rawTransfersIn: 30, rawEnding: 2100, packagingStart: 1000, packagingEnd: 1050, cogProduced: 5850,
      finishedBeginning: 4000, finishedTransfersOut: 25, finishedTransfersIn: 5, finishedEnding: 3800,
      cogsA: COGS_A(2), revenue: 20000, cogsAPct: COGS_A(2) / 20000, cogsB: 5000, cogsBPct: 0.25, shrink: COGS_A(2) - 5000,
    });
  });

  it("withholds a period whose three categories print one amount", async () => {
    const read = await inventoryPayload();
    expect(read.withheldComps).toHaveLength(7);
    expect(new Set(read.withheldComps.map((entry) => entry.period))).toEqual(new Set(["2025 P11"]));
    const at = INVENTORY_PERIODS.indexOf("2025 P11");
    for (const tab of read.comps) {
      expect(tab.byStore[LEES][at]).toBeNull();
      expect(tab.byStore[LEES][at + 1]).not.toBeNull();
    }
  });

  it("a cell that is not a number is pending, never zero; another store is left out; a total row is not a store", async () => {
    const read = await inventoryPayload((workbook) => {
      const cogs = workbook.getWorksheet("COGS Report")!;
      cogs.getCell("F5").value = "Needs MarketMan purchases";
      cogs.getCell("A12").value = "AL Florence";
      cogs.getCell("A13").value = "Bowen Total";
    });
    expect(read.cogs.find((store) => store.storeId === LEES)?.purchases).toBeNull();
    expect(read.cogs.find((store) => store.storeId === LEES)?.lastPartialOrders).toBe(0);
    expect(read.excluded).toEqual(["AL Florence"]);
    expect(read.cogs).toHaveLength(7);
  });

  const refused: [string, (workbook: ExcelJS.Workbook) => void, RegExp][] = [
    ["a missing Comps tab", (workbook) => workbook.removeWorksheet("Packaging Comps"), /no "Packaging Comps" tab/],
    ["a tab left from another month", (workbook) => { workbook.getWorksheet("COGS Report")!.getCell("A2").value = "2026 P10 Inventory"; }, /is for 2026 P10, but "Inv\. Summary" is for 2026 P11/],
    ["Comps that stop at the month before", (workbook) => { workbook.getWorksheet("Raw Materials Comps")!.getCell("D4").value = null; }, /first period is 2026 P10/],
    ["a renamed COGS column", (workbook) => { workbook.getWorksheet("COGS Report")!.getCell("X3").value = "Loss"; }, /no "Shrink \$" column/],
    ["a store listed twice", (workbook) => { workbook.getWorksheet("Inv. Summary")!.getCell("A12").value = "NE Kearney"; }, /two rows for Kearney/],
    ["no period", (workbook) => { workbook.getWorksheet("Inv. Summary")!.getCell("A2").value = "Inventory"; }, /does not name its period/],
    ["a year with no calendar", (workbook) => { for (const sheet of workbook.worksheets) { sheet.getCell("A2").value = "2031 P11 Inventory"; } }, /not on the fiscal calendar/],
  ];
  it.each(refused)("refuses %s, saying why", async (_, edit, message) => {
    await expect(inventoryPayload(edit)).rejects.toThrow(message);
  });
});

describe("fiscal periods", () => {
  it("match the BCS Calendar tab: 4-4-5 weeks, and six weeks in 2026's P12", () => {
    expect(fiscalPeriodDates(2026, 1)).toEqual({ start: "2025-12-29", end: "2026-01-25" });
    expect(fiscalPeriodDates(2026, 9)).toEqual({ start: "2026-08-24", end: "2026-09-27" });
    expect(fiscalPeriodDates(2026, 11)).toEqual({ start: "2026-10-26", end: "2026-11-22" });
    expect(fiscalPeriodDates(2026, 12)).toEqual({ start: "2026-11-23", end: "2027-01-03" });
    expect(fiscalPeriodDates(2025, 12)).toEqual({ start: "2025-11-24", end: "2025-12-28" });
    expect(fiscalPeriodDates(2028, 12)).toEqual({ start: "2028-11-27", end: "2028-12-31" });
    expect(fiscalPeriodDates(2029, 1)).toBeNull();
    expect(readFiscalPeriod("2026 P13 Inventory")).toBeNull();
  });
});

describe("the Inventory tab", () => {
  it("is asked for by name, and adds up the stores in scope", async () => {
    expect(filtersFromRequest({ tab: "inventory" })).toEqual({ tab: "inventory" });
    const { inventory, sources, summary } = buildStorePerformanceView(sourcesWithInventory(await inventoryPayload()), { tab: "inventory" }, ALL);
    expect(inventory.rows).toHaveLength(7);
    expect(inventory.totals?.total).toEqual({ start: 98000, end: 97650, change: -350 });
    const a = INVENTORY_STORES.reduce((sum, _, index) => sum + COGS_A(index + 1), 0);
    expect(inventory.cogsTotals?.cogsA).toBe(a);
    expect(inventory.cogsTotals?.cogsAPct).toBeCloseTo(a / 280000, 10);
    expect(summary.headline).toContain("2026 P11 (Oct 26 – Nov 22, 2026) was $97,650");
    expect(sources.find((source) => source.kind === "inventory_report")).toMatchObject({ asOf: "2026-11-22" });
  });

  it("compares with the period before, and says why last year is pending", async () => {
    const { inventory } = buildStorePerformanceView(sourcesWithInventory(await inventoryPayload()), { tab: "inventory" }, [BELLEVUE]);
    const finished = inventory.comps.find((table) => table.category === "finished_goods")!;
    expect(finished.rows).toHaveLength(1);
    expect(finished.rows[0]).toMatchObject({ change: -200, changePct: expect.closeTo(-0.05, 10), lastYear: null, vsLastYear: null, lastYearReason: INVENTORY_REASON.repeated });
    expect(inventory.withheldNote).toContain("2025 P11 (Bellevue)");
  });

  it("a total is pending when one of its stores is", async () => {
    const payload = await inventoryPayload((workbook) => { workbook.getWorksheet("COGS Report")!.getCell("S5").value = "Needs MarketMan"; });
    const { inventory } = buildStorePerformanceView(sourcesWithInventory(payload), { tab: "inventory" }, ALL);
    expect(inventory.cogsTotals?.cogsA).toBeNull();
    expect(inventory.cogsTotals?.cogsAPct).toBeNull();
    expect(inventory.cards.find((card) => card.id === "cogs-a")?.value).toBeNull();
  });

  it("leaves the other tabs as they were", async () => {
    const payload = await inventoryPayload();
    for (const tab of ["sales", "labor", "production"] as const) {
      const without = buildStorePerformanceView(syntheticSources(), { tab }, ALL);
      const withIt = buildStorePerformanceView(sourcesWithInventory(payload), { tab }, ALL);
      expect({ ...withIt, sources: null, inventory: null }).toEqual({ ...without, sources: null, inventory: null });
    }
  });
});

describe("the AI reads it", () => {
  it("gives the figures under the report's own fiscal period, not the daily window", async () => {
    const out = storePerformanceForModel(buildStorePerformanceView(sourcesWithInventory(await inventoryPayload()), { tab: "inventory", window: "day" }, ALL));
    expect(out).toMatchObject({ view: "Inventory", period: "2026 P11", through: "Nov 22, 2026", window: { name: "The whole fiscal period 2026 P11" } });
    expect(out.inventory_total).toMatchObject({ total: { start: "$98,000", end: "$97,650", change: "-$350" } });
    expect((out.cogs_by_store as { store: string; cogs_b_pct_of_revenue: string }[]).find((row) => row.store.startsWith("Bellevue"))?.cogs_b_pct_of_revenue).toBe("25.0%");
    expect(JSON.stringify(out)).not.toContain("P12-26");
    expect(out.periods_withheld).toContain("2025 P11");
  });

  it("says pending, with no figure, until the monthly file is imported", () => {
    const out = storePerformanceForModel(buildStorePerformanceView(syntheticSources(), { tab: "inventory" }, ALL));
    expect(out.inventory).toBe(`pending: ${INVENTORY_REASON.missing}`);
    expect(JSON.stringify({ ...out, sources: null })).not.toContain("$");
  });
});
