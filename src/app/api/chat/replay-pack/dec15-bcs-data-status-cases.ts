import { expect, vi } from "vitest";

import { __setDataToolDepsForTests } from "@/lib/ai/agent-loop/data-tools";
import { parseBcsStatus } from "@/lib/reporting/bcs-status/parse";
import { BCS_DATA_STATUS_EMAILS } from "@/lib/reporting/bcs-status/viewers";
import type { StoredRun } from "@/lib/reporting/bcs-status/view";
import { filtersFromRequest, storeIdsInScope } from "@/lib/reporting/store-performance/load-view";
import { syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

import { WEST_DODGE, type ReplayCase } from "./cases";
import { LOOP_STAFF } from "./loop-roster";
import { lastResult, loopStandIn, type LoopView } from "./loop-stand-in";

/**
 * ============================================================================
 * THE DATA STATUS PANEL REACHES THE MODEL, FOR ADMINISTRATORS ONLY (Pau, 15 Dec 2026; CLAUDE.md §5)
 * ============================================================================
 *
 * Reports > Store Performance has a new Data status panel (administrators): the BCS reporting server's nightly run.
 * read_store_performance returns it as data_status to an administrator, and to nobody else. These cases ask through
 * the real chat route with production's flags; the runs are the server's own status payload (Pau's example).
 */
const REPORT =
  "Pau, 15 Dec 2026: \"Please add an admin-only Data status panel to Reports > Store Performance… The panel shows how the nightly BCS reporting server's latest run went.\"";

const ADMIN = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] } as const;

const RUNS: StoredRun[] = [
  {
    ...parseBcsStatus(
      {
        type: "bcs_status",
        status: "PASS",
        reason: "",
        asof: "2026-12-13",
        run: "2026-12-15_1716",
        finished_at: "2026-12-15 17:19:22 PHT",
        steps: "domo:FAIL(2) woven:OK revel_intake:OK(14) build:OK finished:OK bubbles_parser:OK send:enabled=0",
        warnings: "domo_export_rc_2",
      },
      new Date("2026-12-15T09:19:30Z"),
    ),
    received_at: "2026-12-15T09:19:30Z",
  },
];

function scripted() {
  let runReads = 0;
  __setDataToolDepsForTests({
    loadStorePerformance: async (scope, request) => ({ status: "ok", view: buildStorePerformanceView(syntheticSources(), filtersFromRequest(request), storeIdsInScope(scope)) }),
    loadBcsRuns: async () => {
      runReads += 1;
      return RUNS;
    },
  });
  return { runReads: () => runReads };
}

const NAMED_ONLY = 'Pau, 17 Dec 2026, on Reports > Store Performance > Data status: "can you make sure only [four named people] can see this view"';

/** The replay's sign-in is qa-manager@example.test; BCS_DATA_STATUS_EMAILS is set for this case only. */
async function withViewerList<T>(list: string, run: () => Promise<T>): Promise<T> {
  const before = process.env[BCS_DATA_STATUS_EMAILS];
  process.env[BCS_DATA_STATUS_EMAILS] = list;
  try {
    return await run();
  } finally {
    if (before === undefined) delete process.env[BCS_DATA_STATUS_EMAILS];
    else process.env[BCS_DATA_STATUS_EMAILS] = before;
  }
}

async function adminAsks(t: Parameters<ReplayCase["run"]>[0], question: string) {
  vi.setSystemTime(new Date("2026-12-15T10:00:00Z"));
  t.directory([...LOOP_STAFF]);
  t.as("admin", ADMIN);
  const reads = scripted();
  try {
    const model = loopStandIn((view: LoopView) =>
      lastResult(view, "read_store_performance") ? { text: "Here's the run." } : { tool: "read_store_performance", input: {} },
    );
    t.loopModel!(model);
    await t.thread().say(question);
    return { output: outputOf(model), runReads: reads.runReads() };
  } finally {
    __setDataToolDepsForTests(null);
  }
}

const outputOf = (model: { views: LoopView[] }) =>
  (model.views.flatMap((view) => view.results.filter((result) => result.tool === "read_store_performance")).at(-1)?.output ?? {}) as Record<string, unknown>;

export const DEC15_BCS_DATA_STATUS_CASES: ReplayCase[] = [
  {
    id: "dec15-bcs-data-status-admin",
    title: "\"did last night's BCS run pass? which step failed?\" (an administrator): the latest run, its steps and the last runs reach the model",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-15T10:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("admin", ADMIN);
      scripted();
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here's the run." } : { tool: "read_store_performance", input: {} },
        );
        t.loopModel!(model);
        await t.thread().say("did last night's BCS run pass? which step failed?");
        expect(model.views[0]?.system).toContain("data_status");
        const status = outputOf(model).data_status as { latest_run?: Record<string, unknown>; last_runs?: unknown[] } | undefined;
        expect(status, JSON.stringify(outputOf(model))).toBeDefined();
        const seen = JSON.stringify(status);
        expect(status!.latest_run!.result).toBe("PASS");
        expect(status!.latest_run!.as_of_business_date).toBe("2026-12-13");
        expect(seen, "the failed step did not reach the model").toContain("Domo: FAIL (2)");
        expect(seen, "the disabled send step did not reach the model").toContain("Send/upload: DISABLED");
        expect(seen).toContain("Dec 15, 5:19 PM PHT");
        expect(status!.last_runs).toHaveLength(1);
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec15-bcs-data-status-not-for-managers",
    title: "\"did last night's BCS run pass?\" (Omaha Dodge's manager): the nightly run status never reaches a manager's chat",
    report: REPORT,
    status: "fixed",
    async run(t) {
      vi.setSystemTime(new Date("2026-12-15T10:00:00Z"));
      t.directory([...LOOP_STAFF]);
      t.as("location_manager", WEST_DODGE);
      const reads = scripted();
      try {
        const model = loopStandIn((view: LoopView) =>
          lastResult(view, "read_store_performance") ? { text: "Here's your report." } : { tool: "read_store_performance", input: {} },
        );
        t.loopModel!(model);
        await t.thread().say("did last night's BCS run pass?");
        const output = outputOf(model);
        expect(output.data_status).toBeUndefined();
        expect(JSON.stringify(output)).not.toContain("2026-12-15_1716");
        expect(reads.runReads()).toBe(0);
      } finally {
        __setDataToolDepsForTests(null);
      }
    },
  },
  {
    id: "dec17-bcs-data-status-named-person",
    title: "\"did last night's BCS run pass?\" (one of the named people on BCS_DATA_STATUS_EMAILS): the run status reaches the model",
    report: NAMED_ONLY,
    status: "fixed",
    async run(t) {
      const { output } = await withViewerList("someone.else@example.test, QA-Manager@example.test", () => adminAsks(t, "did last night's BCS run pass?"));
      const status = output.data_status as { latest_run?: Record<string, unknown> } | undefined;
      expect(status, JSON.stringify(output)).toBeDefined();
      expect(status!.latest_run!.result).toBe("PASS");
      expect(JSON.stringify(status)).toContain("Domo: FAIL (2)");
    },
  },
  {
    id: "dec17-bcs-data-status-admin-not-named",
    title: "\"did last night's BCS run pass?\" (an administrator not on BCS_DATA_STATUS_EMAILS): the run status never reaches the model",
    report: NAMED_ONLY,
    status: "fixed",
    async run(t) {
      const { output, runReads } = await withViewerList("someone.else@example.test", () => adminAsks(t, "did last night's BCS run pass?"));
      expect(output.data_status).toBeUndefined();
      expect(JSON.stringify(output)).not.toContain("2026-12-15_1716");
      expect(runReads).toBe(0);
    },
  },
];
