import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { inventoryPayload, sourcesWithInventory } from "@/lib/reporting/store-performance/inventory-fixture";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

import type { ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * THE MONTHLY INVENTORY REPORT REACHES THE MODEL (22 Dec 2026; CLAUDE.md §5). Reports > Store Performance > Inventory is
 * new; read_store_performance (tab inventory) is its reader. Asked through the real chat route with production's flags;
 * made-up figures (`inventory-fixture.ts`).
 */
const REPORT = "22 Dec 2026: \"Wire the parsed data into … for-model.ts (so Ask Bubbles can answer inventory & COGS questions), and add a new Inventory tab in the reporting UI\"";

const KEARNEY = { level: "location", primaryAreaId: "loc-66", alsoCoversAreaIds: [] };

async function scripted(imported: boolean) {
  const sources = imported ? sourcesWithInventory(await inventoryPayload()) : syntheticSources();
  __setDataToolDepsForTests({
    loadStorePerformance: async (scope, request) => ({
      status: "ok",
      view: buildStorePerformanceView(sources, filtersFromRequest(request), storeIdsInScope(scope)),
    }),
  });
}

async function ask(t: Parameters<ReplayCase["run"]>[0], question: string, imported: boolean): Promise<Record<string, unknown>> {
  vi.setSystemTime(new Date("2026-12-22T16:00:00Z"));
  t.directory([...LOOP_STAFF]);
  t.as("location_manager", KEARNEY);
  await scripted(imported);
  try {
    const model = loopStandIn((view: LoopView) =>
      lastResult(view, "read_store_performance") ? { text: "Here's your inventory." } : { tool: "read_store_performance", input: { tab: "inventory" } },
    );
    t.loopModel!(model);
    await t.thread().say(question);
    expect(model.views[0]?.system).toContain("monthly Inventory Report");
    return (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance")).at(-1)?.output ?? {}) as Record<string, unknown>;
  } finally {
    __setDataToolDepsForTests(null);
  }
}

export const DEC22_STORE_PERFORMANCE_INVENTORY_CASES: ReplayCase[] = [
  {
    id: "dec22-store-performance-inventory-cogs-reaches-the-model",
    title: "\"what was our COGS and shrink last period?\" (Kearney's manager): Kearney's figures for 2026 P11 reach the model, no other store's",
    report: REPORT,
    status: "fixed",
    async run(t) {
      const output = await ask(t, "what was our COGS and shrink last period?", true);
      expect(output.refused, JSON.stringify(output)).toBeUndefined();
      expect(output.period).toBe("2026 P11");
      // Kearney is store 4 of the fixture.
      expect(output.cogs_by_store).toMatchObject([{ store: "Kearney (0066)", revenue: "$40,000", cogs_a: "$12,030", cogs_b: "$10,000", shrink: "$2,030" }]);
      // What COGS B is, confirmed by Pau (22 Dec 2026): "theoretical/recipe COGS = scent + oil + packaging + other cost of items sold".
      expect(output.how_cogs_works).toContain("COGS B is the recipe (theoretical) cost of the items sold");
      expect(output.inventory_by_store).toMatchObject([{ total: { start: "$14,000", end: "$13,950" } }]);
      expect(JSON.stringify(output), "another store's figures reached a manager who cannot see it").not.toContain("Bellevue");
    },
  },
  {
    id: "dec22-store-performance-inventory-not-imported-yet",
    title: "\"how much inventory do we have?\" before the monthly file is imported: pending with why, never a figure",
    report: REPORT,
    status: "fixed",
    async run(t) {
      const output = await ask(t, "how much inventory do we have?", false);
      expect(String(output.inventory)).toContain("pending: The BCS Inventory Report is not imported yet");
      expect(output.cogs_by_store).toBeUndefined();
    },
  },
];
