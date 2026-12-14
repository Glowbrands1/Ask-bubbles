import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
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

function scriptedReport() {
  const requests: Record<string, unknown>[] = [];
  __setDataToolDepsForTests({
    loadStorePerformance: async (scope, request) => {
      requests.push({ ...request });
      const storeIds = storeIdsInScope(scope);
      return { status: "ok", view: buildStorePerformanceView(syntheticSources(), filtersFromRequest(request), storeIds) };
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
    title: "\"how many hours did we schedule this period compared to last year?\": scheduled hours and last year's reach the model, Labor Plan as pending",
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
        expect(store.labor_plan, "Labor Plan is not in the files: pending, never a number").toMatch(/^pending: /);
        expect(store.actual_pct_of_plan).toMatch(/^pending: /);
        expect(store.actual_hours_woven, "Woven's actual hours are blank: pending").toMatch(/^pending: /);
        const upcoming = output.upcoming_schedule as { date: string; scheduled_hours: string }[];
        expect(upcoming.find((day) => day.date?.startsWith("Dec 21"))?.scheduled_hours, "an unpublished day is pending, not 0").toMatch(/^pending: /);
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec14-store-performance-month",
    title: "\"how did we do in December so far, and in November?\" (Omaha Dodge's manager): the calendar month's figures reach the model, a month the files do not cover as no data",
    report:
      "Pau, 14 Dec 2026: \"add a \\\"Month\\\" option to the WINDOW filter… For the current month, show month to date… Last-year comparison = the same calendar dates last year… No estimates: if a month or store has no data, show it blank / \\\"No data\\\"\"",
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      const requests = scriptedReport();
      try {
        const model = loopStandIn((view: LoopView) => {
          const asked = view.results.filter((result) => result.tool === "read_store_performance").length;
          if (asked === 0) return { tool: "read_store_performance", input: { window: "month", month: "2026-12" } };
          if (asked === 1) return { tool: "read_store_performance", input: { window: "month", month: "2026-11" } };
          return { text: "Here are December and November." };
        });
        t.loopModel!(model);
        await t.thread().say("how did we do in December so far, and in November?");
        expect(model.views[0]?.system, "the tool description names the Month window").toContain("month YYYY-MM");
        expect(requests.map((request) => request.month)).toEqual(["2026-12", "2026-11"]);
        const results = model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance"));
        const december = results[0]?.output as Record<string, unknown> & { by_store: Record<string, string>[] };
        const november = results.at(-1)?.output as Record<string, unknown> & { by_store: Record<string, string>[] };
        expect(december.month).toBe("2026-12");
        expect(JSON.stringify(december.window), "the current month is month to date").toContain("Dec 1 – Dec 12, 2026");
        expect(december.by_store[0].in_store_net_sales, "Revel's December days, added up").toBe("$12,000");
        expect(december.by_store[0].last_year, "no day-by-day sales for last year: no data, never a number").toMatch(/^no data: /);
        expect(november.by_store[0].in_store_net_sales, "November is not fully in the files: no data").toMatch(/^no data: /);
        expect(JSON.stringify(december), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
];
