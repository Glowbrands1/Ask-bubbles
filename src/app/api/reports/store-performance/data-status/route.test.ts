import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * THE DATA STATUS PANEL'S READ (Pau, 15 Dec 2026): administrators only (Manage integrations, the Store Performance
 * import's own check). A non-administrator is refused and receives no status data. Auth and the table are replaced.
 */

afterEach(() => {
  for (const mod of ["@/lib/auth/server", "@/lib/reporting/bcs-status/repository"]) vi.doUnmock(mod);
});

async function load(permitted: boolean) {
  vi.resetModules();
  const asked: string[] = [];
  let reads = 0;
  vi.doMock("@/lib/auth/server", () => ({
    authorizeRequest: async (_request: Request, permission: string) => {
      asked.push(permission);
      if (!permitted) {
        const { AuthError } = await import("@/lib/auth/types");
        throw new AuthError("forbidden", "Your role does not have permission to do that.");
      }
      return { identity: { subject: "admin-1", email: "admin@example.test", role: "admin" } };
    },
  }));
  vi.doMock("@/lib/reporting/bcs-status/repository", () => ({
    BcsStatusStoreError: class extends Error {},
    listBcsRuns: async () => {
      reads += 1;
      return [
        {
          run_id: "2026-12-15_1716",
          status: "FAIL",
          reason: "domo export failed",
          asof_date: "2026-12-13",
          current_step: null,
          started_at: "2026-12-15T09:16:00.000Z",
          finished_at: "2026-12-15T09:19:22.000Z",
          steps: [{ name: "domo", result: "FAIL", detail: "2", started_at: null, finished_at: null, log_tail: "rc=2" }],
          warnings: null,
          raw: {},
          received_at: "2026-12-15T09:19:30.000Z",
        },
      ];
    },
  }));
  const route = await import("./route");
  return { route, asked, reads: () => reads };
}

const get = () => new Request("https://askbubbles.example/api/reports/store-performance/data-status");

describe("GET /api/reports/store-performance/data-status", () => {
  it("gives an administrator the latest run, its steps and log tails", async () => {
    const { route, asked } = await load(true);
    const response = await route.GET(get());
    expect(response.status).toBe(200);
    expect(asked).toEqual(["manage_integrations"]);
    const body = await response.json();
    expect(body.view.latest).toMatchObject({ runId: "2026-12-15_1716", status: "FAIL", asOf: "2026-12-13" });
    expect(body.view.latest.steps[0]).toMatchObject({ label: "Domo", result: "FAIL", log_tail: "rc=2" });
  });

  it("refuses anyone else and never reads or returns the status", async () => {
    const { route, reads } = await load(false);
    const response = await route.GET(get());
    expect(response.status).toBe(403);
    const text = await response.text();
    expect(text).not.toContain("2026-12-15_1716");
    expect(text).not.toContain("rc=2");
    expect(reads()).toBe(0);
  });
});
