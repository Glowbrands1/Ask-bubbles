import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { syntheticSourcesWithDailyPlan } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

import { WEST_DODGE, type ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * WOVEN'S DAILY LABOR PLAN REACHES THE MODEL (Pau, 15 Dec 2026; CLAUDE.md §5)
 * ============================================================================
 *
 * Labor Plan used to add up only complete Monday-to-Sunday weeks, so Day and Week to date read "No full week". With
 * Woven's daily Labor Plan imported, the plan is the daily plan for exactly the window's days. This case asks in a
 * manager's words through the real chat route with production's flags and asserts today's and this week's plan and
 * Actual % of plan reach the model as figures, scoped to the manager's own store. Made-up figures
 * (`synthetic-fixture.ts`; this repository is public).
 */
const REPORT =
  "Pau, 15 Dec 2026: \"In Ask Bubbles Store Performance > Labor, Labor Plan currently only sums complete Mon–Sun weeks, so Day and Week-to-date show 'NO FULL WEEK'. … when daily plan rows exist, compute Labor Plan and Actual % of Plan (Revel worked ÷ plan) by summing the daily plan for exactly the days in the selected window. … Never estimate a missing day; show it as pending.\"";

export const DEC15_STORE_PERFORMANCE_DAILY_PLAN_CASES: ReplayCase[] = [
  {
    id: "dec15-store-performance-daily-labor-plan",
    title: "\"what's our labor plan today and this week, and how are we doing against it?\" (Omaha Dodge's manager): the daily plan for the day and week to date reaches the model, not \"No full week\"",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      const requests: Record<string, unknown>[] = [];
      __setDataToolDepsForTests({
        loadStorePerformance: async (scope, request) => {
          requests.push({ ...request });
          return { status: "ok", view: buildStorePerformanceView(syntheticSourcesWithDailyPlan(), filtersFromRequest(request), storeIdsInScope(scope)) };
        },
      });
      try {
        const model = loopStandIn((view: LoopView) => {
          const asked = view.results.filter((result) => result.tool === "read_store_performance").length;
          if (asked === 0) return { tool: "read_store_performance", input: { tab: "labor", window: "day" } };
          if (asked === 1) return { tool: "read_store_performance", input: { tab: "labor", window: "wtd" } };
          return { text: "Here is your plan for today and this week." };
        });
        t.loopModel!(model);
        await t.thread().say("what's our labor plan today and this week, and how are we doing against it?");
        expect(model.views[0]?.system, "the prompt names the daily plan").toContain("daily plan");
        expect(requests.map((request) => request.window)).toEqual(["day", "wtd"]);
        const results = model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance"));
        const day = results[0]?.output as Record<string, unknown> & { by_store: Record<string, string>[] };
        const wtd = results.at(-1)?.output as Record<string, unknown> & { by_store: Record<string, string>[] };
        expect(day.view).toBe("Labor");
        expect(String(day.labor_plan_days)).toContain("Dec 12, 2026");
        expect(day.by_store[0].labor_plan, "the day's daily plan, not \"No full week\"").toBe("30.0 h");
        expect(day.by_store[0].actual_pct_of_plan, "6 h worked in Revel ÷ 30 h").toBe("20.0%");
        expect(wtd.by_store[0].labor_plan, "Dec 7–12: 6 days × 30 h").toBe("180.0 h");
        expect(wtd.by_store[0].hours_worked_revel_same_days_as_plan).toBe("36.0 h");
        expect(wtd.by_store[0].actual_pct_of_plan).toBe("20.0%");
        const seen = JSON.stringify(results.map((result) => result.output));
        expect(seen).not.toContain("No full week");
        expect(seen, "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
];
