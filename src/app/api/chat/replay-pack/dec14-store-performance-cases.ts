import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { syntheticSources, syntheticSourcesWithDailyPlan } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

import { WEST_DODGE, type ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * STORE PERFORMANCE REACHES THE MODEL (Pau, 14 Dec 2026; CLAUDE.md §5)
 * ============================================================================
 *
 * Reports > Store Performance is new; read_store_performance is its reader. These cases ask in a manager's words
 * through the real chat route with production's flags and assert the page's figures reach the model, scoped to the
 * manager's own store, and that a figure the files do not hold (Labor Plan, last year's YTD sales) reaches it as
 * pending, never as a number. The imports are tables the harness does not hold, so the page's own view is built from
 * made-up figures (`synthetic-fixture.ts`; this repository is public).
 */
const REPORT =
  "Pau, 14 Dec 2026: \"Add a Labor tab that compares sales to scheduled hours and to the same period last year… show those, plus any missing last-year or par numbers, as pending. Never make up a number.\"";

function scriptedReport(sources = syntheticSources()) {
  const requests: Record<string, unknown>[] = [];
  __setDataToolDepsForTests({
    loadStorePerformance: async (scope, request) => {
      requests.push({ ...request });
      const storeIds = storeIdsInScope(scope);
      return { status: "ok", view: buildStorePerformanceView(sources, filtersFromRequest(request), storeIds) };
    },
  });
  return requests;
}

const outputOf = (model: { views: LoopView[] }) =>
  (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance")).at(-1)?.output ?? {}) as Record<string, unknown>;

export const DEC14_STORE_PERFORMANCE_CASES: ReplayCase[] = [
  {
    id: "dec14-store-performance-reaches-the-model",
    title: "\"how are my sales this period vs last year?\" (Omaha Dodge's manager): the period's sales and last year's reach the model for their store only",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      scriptedReport();
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here's your period." } : { tool: "read_store_performance", input: {} },
        );
        t.loopModel!(model);
        await t.thread().say("how are my sales this period vs last year?");
        expect(model.views[0]?.system).toContain("read_store_performance");
        const output = outputOf(model);
        expect(output.refused, JSON.stringify(output)).toBeUndefined();
        const seen = JSON.stringify(output);
        expect(output.view).toBe("Sales");
        expect(seen, "the store's period-to-date sales did not reach the model").toContain("$30,000");
        expect(seen, "last year's sales did not reach the model").toContain("$25,000");
        expect(seen, "the change against last year did not reach the model").toContain("+20.0%");
        expect(seen, "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
        expect(seen).not.toContain("$20,000");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec14-store-performance-labor-pending",
    title: "\"how many hours did we schedule this period compared to last year?\": scheduled hours, last year's and the Labor Plan reach the model",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      scriptedReport();
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here are your hours." } : { tool: "read_store_performance", input: { tab: "labor" } },
        );
        t.loopModel!(model);
        await t.thread().say("how many hours did we schedule this period compared to last year?");
        const output = outputOf(model);
        expect(output.view).toBe("Labor");
        const store = (output.by_store as Record<string, string>[])[0];
        expect(store.scheduled_hours, "the Labor Review's PTD hours").toBe("600.0 h");
        expect(store.scheduled_hours_last_year, "Woven's hours for the same days last year (20 days × 25 h)").toBe("500.0 h");
        // Was the weekly plan of the period's two complete weeks (400 h, 64.3%) from 14 Dec 2026. Since 15 Dec 2026 only
        // Woven's daily plan is used, and this fixture has none: Pending, naming the days, never the weekly plan.
        const pendingNote = "Pending: No daily Labor Plan from Woven yet for Nov 23 – Dec 12, 2026. A missing day is never estimated.";
        expect(store.labor_plan, "no daily plan imported: Pending, not the weekly plan").toBe(pendingNote);
        expect(store.actual_pct_of_plan).toBe(pendingNote);
        // Was "pending" until Pau, 15 Dec 2026: Buff City Soap has Woven timesheets off, so Woven never has actual hours.
        // The column is gone; Revel's hours worked are the actual hours.
        expect(store, "no Woven actual hours column").not.toHaveProperty("actual_hours_woven");
        expect(store.hours_worked_revel, "Revel is the actual hours source").not.toMatch(/^pending: /);
        const upcoming = output.upcoming_schedule as { date: string; scheduled_hours: string }[];
        expect(upcoming.find((day) => day.date?.startsWith("Dec 21"))?.scheduled_hours, "an unpublished day is pending, not 0").toMatch(/^pending: /);
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec14-store-performance-week",
    title: "\"how did we do last week, and the week before?\" (Omaha Dodge's manager): a complete fiscal week's figures reach the model, last year's sales as no data",
    report:
      "Pau, 14 Dec 2026: \"Replace it with a \\\"Week\\\" window plus a dropdown of full fiscal weeks, Monday to Sunday… Last-year comparison = the same fiscal week last year, or \\\"No data\\\" if we don't have it. No estimates: anything missing shows \\\"No data\\\".\"",
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      const requests = scriptedReport();
      try {
        const model = loopStandIn((view: LoopView) => {
          const asked = view.results.filter((result) => result.tool === "read_store_performance").length;
          if (asked === 0) return { tool: "read_store_performance", input: { window: "week" } };
          if (asked === 1) return { tool: "read_store_performance", input: { window: "week", week: "2026-11-23" } };
          return { text: "Here are your last two weeks." };
        });
        t.loopModel!(model);
        await t.thread().say("how did we do last week, and the week before?");
        expect(model.views[0]?.system, "the prompt names the Week window").toContain("window week");
        expect(requests.map((request) => request.week ?? null)).toEqual([null, "2026-11-23"]);
        const results = model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance"));
        const last = results[0]?.output as Record<string, unknown> & { by_store: Record<string, string>[] };
        const before = results.at(-1)?.output as Record<string, unknown> & { by_store: Record<string, string>[] };
        expect(last.week, "the latest complete week").toBe("2026-11-30");
        expect(JSON.stringify(last.window)).toContain("Nov 30 – Dec 6, 2026");
        expect(JSON.stringify(last.window), "last year: the same fiscal week").toContain("Dec 1 – Dec 7, 2025");
        expect(last.by_store[0].in_store_net_sales, "Revel's days of the week, added up").toBe("$7,000");
        expect(last.by_store[0].last_year, "no day-by-day sales for last year: no data, never a number").toMatch(/^no data: /);
        expect(before.by_store[0].in_store_net_sales).toBe("$7,000");
        expect(JSON.stringify(last), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec14-store-performance-labor-plan",
    title: "\"what was our labor plan last week and how did we do against it?\" (Omaha Dodge's manager): Woven's plan for the week and Actual % of plan reach the model",
    report:
      "Pau, 14 Dec 2026: \"On the Labor tab, fill \\\"Labor Plan\\\" from it for the selected window (sum complete Mon–Sun weeks), and set \\\"Actual % of plan\\\" = Revel worked hours ÷ Labor Plan. Weeks with no plan in the file show \\\"No plan in Woven\\\", not an estimate.\"",
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      // Since 15 Dec 2026 the Labor Plan is Woven's daily plan only (the weekly plan is never used), so this case reads
      // the fixture with the daily plan imported.
      scriptedReport(syntheticSourcesWithDailyPlan());
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance")
            ? { text: "Here is last week against plan." }
            : { tool: "read_store_performance", input: { tab: "labor", window: "week" } },
        );
        t.loopModel!(model);
        await t.thread().say("what was our labor plan last week and how did we do against it?");
        expect(model.views[0]?.system, "the prompt names the Labor Plan").toContain("Labor Plan");
        const output = outputOf(model);
        expect(output.view).toBe("Labor");
        // Was the weekly plan (200 h, 215 h worked from the Labor Review, 107.5%) until 15 Dec 2026: now the daily plan for
        // the week's seven days (7 × 30 h) and Revel's hours worked on those same days (7 × 6 h).
        expect(String(output.labor_plan_days)).toContain("Nov 30 – Dec 6, 2026");
        const store = (output.by_store as Record<string, string>[])[0];
        expect(store.labor_plan, "Woven's daily plan for Nov 30 – Dec 6").toBe("210.0 h");
        expect(store.hours_worked_revel_same_days_as_plan, "Revel's days of the week").toBe("42.0 h");
        expect(store.actual_pct_of_plan, "42 ÷ 210").toBe("20.0%");
        expect(JSON.stringify(output), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec14-store-performance-par-value",
    title: "\"what's our par value?\" (Omaha Dodge's manager): par units and par value (display form × MarketMan cost) reach the model next to on hand, an item with no par as \"No par\"",
    report:
      "Pau, 14 Dec 2026: \"On the Production & Waste tab, fill \\\"Par value\\\" from it: per store, par quantity per item × that item's cost, summed, and show it next to On hand. Items with no par in the form show \\\"No par\\\", not an estimate.\"",
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      scriptedReport();
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here is your par." } : { tool: "read_store_performance", input: { tab: "production" } },
        );
        t.loopModel!(model);
        await t.thread().say("what's our par value?");
        expect(model.views[0]?.system, "the prompt names par").toMatch(/par/i);
        const output = outputOf(model);
        expect(output.view).toBe("Production & Waste");
        expect(String(output.par_source)).toContain("May 12, 2026");
        const store = (output.by_store as Record<string, string>[])[0];
        expect(store, "10 × $2 + 4 × $3 + 2 × $5").toMatchObject({ on_hand_units: "15", par_units: "16", par_value: "$42" });
        expect(JSON.stringify(output.par_by_item), "an item the form has no par for").toMatch(/"sku":"SKU-E"[^}]*"par_units":"No par: /);
        expect(JSON.stringify(output), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec16-store-performance-partial-par-value",
    title: "\"what's our par value?\" when one of Omaha Dodge's par items has no MarketMan cost: the priced items' sum and \"1 item missing cost\" reach the model, never \"No cost\" or an estimate",
    report:
      "Pau, 16 Dec 2026: \"when some, but not all, par items have a cost, show the sum over the items that DO have a cost, plus a clear note with the number of par items missing a cost, e.g. \\\"$1,234 · 11 items missing cost\\\".\"",
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-16T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      const base = syntheticSources();
      const costs = base.itemCosts!.payload;
      // SKU-B has no cost: Omaha Dodge's par value is 10 × $2 + 2 × $5 = $30, with 1 item missing cost.
      scriptedReport({ ...base, itemCosts: { ...base.itemCosts!, payload: { ...costs, costs: costs.costs.filter((cost) => cost.sku !== "SKU-B") } } });
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here is your par." } : { tool: "read_store_performance", input: { tab: "production" } },
        );
        t.loopModel!(model);
        await t.thread().say("what's our par value?");
        expect(model.views[0]?.system, "the rules say how to give a partial par value").toMatch(/par_value_note/);
        const output = outputOf(model);
        const store = (output.by_store as Record<string, unknown>[])[0];
        expect(store, "the priced items' sum, with the count").toMatchObject({ par_units: "16", par_value: "$30", par_items_missing_cost: 1 });
        expect(String(store.par_value_note)).toMatch(/^1 item missing cost: covers only the par items that have a MarketMan cost/);
        expect(JSON.stringify(output.headline)).toMatch(/"Par value":"\$30","note":"1 item missing cost"/);
        expect(JSON.stringify(output.what_this_period_shows)).toMatch(/par value \$30, over the priced par items only \(1 item missing cost\)/);
        expect(JSON.stringify(output), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
];
