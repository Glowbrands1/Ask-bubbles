import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { dec17DailySummary, dec17Sources } from "@/lib/reporting/store-performance/dec17-daily-summary-fixture";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

import type { ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * LABOR $ LY WITHHELD FOR A REVEL SOURCE DATA ERROR, AND THE LTP TAB (18 Dec 2026; CLAUDE.md §2 and §5)
 * ============================================================================
 *
 * The Dec 17 BCS Daily Summary writes "No 2025 data" in Labor 2025 for NE Kearney, with an Excel comment naming the
 * Revel 2025 wage-rate error on NE Kearney 12/18/2025. The page showed a bare Pending; now the reason and the store-day
 * reach the page and the model. The LTP tab's prior periods reach the model too. Asked through the real chat route
 * with production's flags; made-up figures (`dec17-daily-summary-fixture.ts`).
 */
const REPORT =
  "18 Dec 2026: \"Ask Bubbles – Store Performance (\\\"Sales and scheduled hours by store\\\" table): explain PENDING Labor $ LY and show LTP. … Where Revel's 2025 Labor export has a wage-rate error, our report writes \\\"No 2025 data\\\" and adds an Excel cell comment … Today the UI shows a bare PENDING badge for these cells.\"";

const KEARNEY = { level: "location", primaryAreaId: "loc-66", alsoCoversAreaIds: [] };

async function scripted() {
  const payload = await dec17DailySummary();
  __setDataToolDepsForTests({
    loadStorePerformance: async (scope, request) => ({
      status: "ok",
      view: buildStorePerformanceView(dec17Sources(payload), filtersFromRequest(request), storeIdsInScope(scope)),
    }),
  });
}

const outputOf = (model: { views: LoopView[] }) =>
  (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance")).at(-1)?.output ?? {}) as Record<string, unknown>;

export const DEC18_STORE_PERFORMANCE_LABOR_LY_WITHHELD_CASES: ReplayCase[] = [
  {
    id: "dec18-store-performance-labor-ly-withheld-revel",
    title: "\"why is Labor $ LY pending?\" (Kearney's manager): the Revel 2025 wage-rate error and NE Kearney 12/18/2025 reach the model, not a bare pending",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", KEARNEY);
      await scripted();
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here's why." } : { tool: "read_store_performance", input: { tab: "labor" } },
        );
        t.loopModel!(model);
        await t.thread().say("why is Labor $ LY pending?");
        expect(model.views[0]?.system).toContain("read_store_performance");
        const output = outputOf(model);
        expect(output.refused, JSON.stringify(output)).toBeUndefined();
        const store = (output.by_store as Record<string, string>[])[0];
        expect(store.labor_cost_last_year).toContain("Revel 2025 payroll wage-rate error");
        expect(store.labor_cost_last_year).toContain("Affected: NE Kearney 12/18/2025");
        expect(store.labor_cost_last_year).not.toContain("not in the imported files");
        expect(String(output.labor_cost_last_year_note)).toContain("not a missing report or an Ask Bubbles issue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec18-store-performance-ltp-prior-periods",
    title: "\"what were our net sales in prior periods?\" (Kearney's manager): the LTP tab's 23 periods reach the model, blank never as $0",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", KEARNEY);
      await scripted();
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here are your prior periods." } : { tool: "read_store_performance", input: { tab: "sales" } },
        );
        t.loopModel!(model);
        await t.thread().say("what were our net sales in prior periods?");
        const output = outputOf(model);
        const ltp = output.ltp_prior_periods_net_sales as { source: string; periods: { period: string; covers: string; by_store: Record<string, string> }[] };
        expect(ltp.periods).toHaveLength(23);
        expect(ltp.periods[0]).toMatchObject({ period: "P11-26", covers: "In-store + SFS + BOPIS", by_store: { "Kearney (0066)": "$1,000" } });
        expect(ltp.periods.at(-1)).toMatchObject({ period: "P1-25", covers: "In-store only", by_store: { "Kearney (0066)": "blank" } });
        expect(JSON.stringify(ltp), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
];
