import { describe, expect, it } from "vitest";

import { storePerformanceForModel } from "./for-model";
import { SYNTHETIC_STORES, syntheticSources } from "./synthetic-fixture";
import { buildStorePerformanceView } from "./view";

/*
 * Weekly production needs and category fullness (Marissa, Dec 2026). Made-up figures. Older imports without the
 * weekly sheets leave the new tables empty and keep the existing production / par views.
 */

const { dodge, bellevue, kearney } = SYNTHETIC_STORES;
const STORES = [dodge, bellevue, kearney];

function withWeekly() {
  const base = syntheticSources();
  const form = base.displayPar!.payload;
  return {
    ...base,
    displayPar: {
      ...base.displayPar!,
      payload: {
        ...form,
        asOf: "2026-12-28",
        items: form.items.map((item) => (item.sku === "SKU-C" ? { ...item, item: "Gift Set [Uncosted gift set - no direct MarketMan cost]", costStatus: "Uncosted gift set - no direct MarketMan cost" } : item)),
        weeklySummary: [
          { storeId: dodge, parItems: 3, displayParUnits: 16, unitsToProduce: 8, batchesToProduce: 2.5, weeklyPlusHolidayUnits: 8, weeklyPlusHolidayBatches: 2.5 },
          { storeId: bellevue, parItems: 2, displayParUnits: 11, unitsToProduce: 5, batchesToProduce: 2, weeklyPlusHolidayUnits: 5, weeklyPlusHolidayBatches: 2 },
        ],
        weeklyNeeds: [
          {
            storeId: dodge,
            sku: "SKU-A",
            item: "Item A",
            category: "Bars",
            onHandInventory: 8,
            displayPar: 10,
            fullDisplayAndBackstock: 14,
            unitsToProduce: 6,
            batchesToProduce: 1.5,
            weeklyPlusHolidayUnits: 6,
            weeklyPlusHolidayBatches: 1.5,
            onHandCeiling: 20,
            itemFullness: 0.668,
            storeBackstock: 4,
            projectedToSell: 3,
            holidayProduction: 0,
          },
        ],
        summaryCategoryFullness: [
          { storeId: dodge, category: "Bars", amountNeeded: 6, currentInventory: 12, currentDisplayInv: 8, displayValue: 14, fullness: 0.571, fullnessStatus: "Below 75%" },
          { storeId: bellevue, category: "Scrubs", amountNeeded: 5, currentInventory: 3, currentDisplayInv: 3, displayValue: 6, fullness: 0.5, fullnessStatus: "Below 75%" },
        ],
        categoryFullness: [
          { storeId: dodge, category: "Bars", onDisplayUnits: 8, displayParUnits: 14, fullness: 0.571, fullnessStatus: "Below 75%" },
          { storeId: bellevue, category: "Bars", onDisplayUnits: 6, displayParUnits: 6, fullness: 1, fullnessStatus: "Full" },
        ],
        reviewFlags: [{ sku: "SKU-C", item: "Gift Set", status: "Waiting on Marissa", productionRows: 2 }],
      },
    },
  };
}

describe("weekly production needs and category fullness", () => {
  it("an older display form leaves the new tables empty and keeps par", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "production" }, STORES);
    expect(view.production.weeklyNeedsByStore).toEqual([]);
    expect(view.production.categoryFullness).toEqual([]);
    expect(view.production.storeFullness).toEqual([]);
    expect(view.production.reviewFlags).toEqual([]);
    expect(view.production.totals?.parValue).toBe(52);
  });

  it("shows weekly units and batches by store, holiday 0 kept, and scopes to the selected stores", () => {
    const view = buildStorePerformanceView(withWeekly(), { tab: "production" }, [dodge, bellevue]);
    expect(view.production.weeklyNeedsByStore.map((row) => [row.store.id, row.unitsToProduce, row.batchesToProduce])).toEqual([
      [dodge, 8, 2.5],
      [bellevue, 5, 2],
    ]);
    expect(view.production.weeklyNeedsTotals).toMatchObject({ unitsToProduce: 13, batchesToProduce: 4.5 });
    expect(view.production.weeklyNeedsByItem, "several stores: no item list").toEqual([]);
    const one = buildStorePerformanceView(withWeekly(), { tab: "production" }, [dodge]);
    expect(one.production.weeklyNeedsByItem).toMatchObject([{ sku: "SKU-A", unitsToProduce: 6, batchesToProduce: 1.5, holidayProduction: 0 }]);
    expect(one.production.parItems.find((item) => item.sku === "SKU-C")?.costStatus).toMatch(/Uncosted gift set/);
  });

  it("combined store fullness divides summed on-display units by summed display par units", () => {
    const view = buildStorePerformanceView(withWeekly(), { tab: "production" }, [dodge, bellevue]);
    expect(view.production.storeFullness).toHaveLength(2);
    // 8 + 6 on display, 14 + 6 par → 14/20 = 0.7, not the average of 0.571 and 1.
    expect(view.production.storeFullnessTotals).toMatchObject([{ category: "Bars", onDisplayUnits: 14, displayParUnits: 20, fullness: 0.7 }]);
  });

  it("the AI reads weekly needs, fullness flags and review flags", () => {
    const all = storePerformanceForModel(buildStorePerformanceView(withWeekly(), { tab: "production" }, [dodge, bellevue])) as Record<string, unknown>;
    expect(JSON.stringify(all.weekly_production_needs_by_store)).toMatch(/"units_to_produce":"8"/);
    expect(JSON.stringify(all.store_fullness_percent)).toMatch(/"flag":"below 75%"/);
    expect(JSON.stringify(all.store_fullness_percent)).toMatch(/"flag":"at 100%"/);
    expect(JSON.stringify(all.store_fullness_percent_combined)).toMatch(/"fullness":"70.0%"/);
    expect(JSON.stringify(all.review_flags)).toMatch(/Waiting on Marissa/);
    const one = storePerformanceForModel(buildStorePerformanceView(withWeekly(), { tab: "production" }, [dodge])) as Record<string, unknown>;
    expect(JSON.stringify(one.weekly_production_needs_by_item)).toMatch(/"holiday_production":"0"/);
    expect(JSON.stringify(one.par_by_item)).toMatch(/Uncosted gift set/);
    expect(String(all.par_source)).toMatch(/nightly BCS Production file of Dec 28, 2026/);
  });
});
