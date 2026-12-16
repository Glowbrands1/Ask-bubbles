import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { syntheticSourcesSundayWeek } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

import { WEST_DODGE, type ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * THE DAILY PLAN DRIVES EVERY WINDOW, SUNDAY-TO-SATURDAY WEEKS INCLUDED (Pau, 15 Dec 2026; CLAUDE.md §2 and §5)
 * ============================================================================
 *
 * Buff's fiscal weeks run Sunday to Saturday, so the week to date never held a complete Monday-to-Sunday week and its
 * Labor Plan read "No full week". Now the plan is Woven's daily plan for exactly the window's days, and a day with no
 * plan makes the store's plan and Actual % of plan "Pending" with the date named. Both cases ask in a manager's words
 * through the real chat route with production's flags. Made-up figures (`synthetic-fixture.ts`).
 */
const REPORT =
  "Pau, 15 Dec 2026: \"Day and Week to date must show a real Labor Plan and Actual % of plan instead of \\\"No full week\\\". … (weeks run Sunday to Saturday). … The Labor Plan for any window = the sum of Woven's DAILY plan hours for exactly the days in that window, per store. … If any day in the window has no daily plan for a store, show that store's Labor Plan and Actual % of plan as \\\"Pending\\\", with a short note naming the missing dates.\"";

function scripted(skip: string | null) {
  __setDataToolDepsForTests({
    loadStorePerformance: async (scope, request) => ({
      status: "ok",
      view: buildStorePerformanceView(syntheticSourcesSundayWeek(skip), filtersFromRequest(request), storeIdsInScope(scope)),
    }),
  });
}

function wtdOutput(model: { views: LoopView[] }) {
  const result = model.views.flatMap((view) => view.results.filter((entry) => entry.tool === "read_store_performance")).at(-1);
  return result?.output as Record<string, unknown> & { by_store: Record<string, unknown>[] };
}

const askWeekToDate = () =>
  loopStandIn((view: LoopView) =>
    view.results.some((result) => result.tool === "read_store_performance")
      ? { text: "Here is this week against plan." }
      : { tool: "read_store_performance", input: { tab: "labor", window: "wtd" } },
  );

export const DEC15_STORE_PERFORMANCE_DAILY_PLAN_ONLY_CASES: ReplayCase[] = [
  {
    id: "dec15-store-performance-wtd-sunday-start",
    title: "\"how are we doing against our labor plan this week?\" (Omaha Dodge's manager): a Sunday-to-Saturday week to date reaches the model as the daily plan for exactly those seven days",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      scripted(null);
      try {
        const model = askWeekToDate();
        t.loopModel!(model);
        await t.thread().say("how are we doing against our labor plan this week?");
        const output = wtdOutput(model);
        expect(String(output.labor_plan_days)).toContain("7 day(s) of this window, Dec 6 – Dec 12, 2026");
        expect(output.by_store[0], "10 h + 11 h + … + 16 h; 7 days × 6 h worked").toMatchObject({
          labor_plan: "91.0 h",
          hours_worked_revel_same_days_as_plan: "42.0 h",
          actual_pct_of_plan: "46.2%",
        });
        expect(JSON.stringify(output)).not.toContain("No full week");
        expect(JSON.stringify([output.headline, output.by_store]), "the days either side of the week are not in it").not.toContain("99.0 h");
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec15-store-performance-wtd-missing-day-pending",
    title: "\"how are we doing against our labor plan this week?\" (Omaha Dodge's manager): a day with no daily plan comes back as Pending naming the date, never an estimate",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      scripted("2026-12-09");
      try {
        const model = askWeekToDate();
        t.loopModel!(model);
        await t.thread().say("how are we doing against our labor plan this week?");
        const output = wtdOutput(model);
        const note = "Pending: No daily Labor Plan from Woven yet for Dec 9. A missing day is never estimated.";
        expect(output.by_store[0]).toMatchObject({ labor_plan: note, actual_pct_of_plan: note, labor_plan_days_with_no_plan_yet: ["Dec 9"] });
        expect(JSON.stringify(output.by_store), "no plan figure for the week, not six days scaled up").not.toMatch(/"labor_plan":"\d/);
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
];
