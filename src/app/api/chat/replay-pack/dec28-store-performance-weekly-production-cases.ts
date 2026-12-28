import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { SYNTHETIC_STORES, syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

import { WEST_DODGE, type ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * WEEKLY PRODUCTION NEEDS AND CATEGORY FULLNESS REACH THE MODEL (Marissa, Dec 2026; CLAUDE.md §5).
 * Asked in her words through the real chat route with production's flags; made-up figures.
 */
const REPORT =
  "Marissa: weekly view that \"tells them like what they need to produce for the week\" (units and batches) and \"by category their percent of fullness\" for each location, plus the all-store store fullness percent view.";

function sourcesWithWeekly() {
  const base = syntheticSources();
  const form = base.displayPar!.payload;
  const dodge = SYNTHETIC_STORES.dodge;
  return {
    ...base,
    displayPar: {
      ...base.displayPar!,
      payload: {
        ...form,
        asOf: "2026-12-28",
        weeklySummary: [{ storeId: dodge, parItems: 3, displayParUnits: 16, unitsToProduce: 8, batchesToProduce: 2.5, weeklyPlusHolidayUnits: 8, weeklyPlusHolidayBatches: 2.5 }],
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
        summaryCategoryFullness: [{ storeId: dodge, category: "Bars", amountNeeded: 6, currentInventory: 12, currentDisplayInv: 8, displayValue: 14, fullness: 0.571, fullnessStatus: "Below 75%" }],
        categoryFullness: [{ storeId: dodge, category: "Bars", onDisplayUnits: 8, displayParUnits: 14, fullness: 0.571, fullnessStatus: "Below 75%" }],
        reviewFlags: [{ sku: "SKU-C", item: "Gift Set", status: "Waiting on Marissa", productionRows: 2 }],
      },
    },
  };
}

export const DEC28_STORE_PERFORMANCE_WEEKLY_PRODUCTION_CASES: ReplayCase[] = [
  {
    id: "dec28-store-performance-weekly-production-needs",
    title: "\"what do we need to produce for the week?\" (Omaha Dodge's manager): weekly units and batches, holiday 0, and category fullness reach the model",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-28T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      __setDataToolDepsForTests({
        loadStorePerformance: async (scope, request) => ({
          status: "ok",
          view: buildStorePerformanceView(sourcesWithWeekly(), filtersFromRequest(request), storeIdsInScope(scope)),
        }),
      });
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here is this week's production." } : { tool: "read_store_performance", input: { tab: "production" } },
        );
        t.loopModel!(model);
        await t.thread().say("what do we need to produce for the week?");
        expect(model.views[0]?.system, "the prompt names weekly production needs").toMatch(/weekly production needs/i);
        const output = (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance")).at(-1)?.output ?? {}) as Record<string, unknown>;
        expect(output.view).toBe("Production & Waste");
        expect(JSON.stringify(output.weekly_production_needs_by_store)).toMatch(/"units_to_produce":"8"/);
        expect(JSON.stringify(output.weekly_production_needs_by_item)).toMatch(/"holiday_production":"0"/);
        expect(JSON.stringify(output.category_fullness)).toMatch(/"fullness":"57.1%"/);
        expect(JSON.stringify(output.store_fullness_percent)).toMatch(/"flag":"below 75%"/);
        expect(JSON.stringify(output.review_flags)).toMatch(/Waiting on Marissa/);
        expect(JSON.stringify(output), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
];
