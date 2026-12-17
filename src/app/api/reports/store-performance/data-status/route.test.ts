import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * THE DATA STATUS PANEL'S READ (Pau, 15 Dec 2026; named people only, 17 Dec 2026): the people on BCS_DATA_STATUS_EMAILS,
 * or administrators when it is unset. Anyone else is refused and receives no status data. Auth and the table are replaced.
 */

afterEach(() => {
  for (const mod of ["@/lib/auth/server", "@/lib/reporting/bcs-status/repository"]) vi.doUnmock(mod);
});

type Caller = { email: string; role: string; verified?: boolean } | null;

async function load(caller: Caller) {
  vi.resetModules();
  let reads = 0;
  vi.doMock("@/lib/auth/server", () => ({
    authenticateRequest: async () => {
      if (!caller) {
        const { AuthError } = await import("@/lib/auth/types");
        throw new AuthError("unauthenticated", "Sign in first.");
      }
      return { identity: { subject: caller.email, verified: true, ...caller } };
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
  return { route, reads: () => reads };
}

const get = () => new Request("https://askbubbles.example/api/reports/store-performance/data-status");

const ADMIN = { email: "admin@example.test", role: "admin" };
const NAMED = { email: "Named.Person@Example.test", role: "admin" };

function withList(list: string | undefined) {
  if (list === undefined) vi.stubEnv("BCS_DATA_STATUS_EMAILS", "");
  else vi.stubEnv("BCS_DATA_STATUS_EMAILS", list);
}

afterEach(() => vi.unstubAllEnvs());

async function refused(caller: Caller, status = 403) {
  const { route, reads } = await load(caller);
  const response = await route.GET(get());
  expect(response.status).toBe(status);
  const text = await response.text();
  expect(text).not.toContain("2026-12-15_1716");
  expect(text).not.toContain("rc=2");
  expect(reads()).toBe(0);
}

describe("GET /api/reports/store-performance/data-status", () => {
  it("no list set: gives an administrator the latest run, its steps and log tails", async () => {
    withList(undefined);
    const { route } = await load(ADMIN);
    const response = await route.GET(get());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.view.latest).toMatchObject({ runId: "2026-12-15_1716", status: "FAIL", asOf: "2026-12-13" });
    expect(body.view.latest.steps[0]).toMatchObject({ label: "Domo", result: "FAIL", log_tail: "rc=2" });
  });

  it("no list set: refuses a non-administrator and never reads or returns the status", async () => {
    withList(undefined);
    await refused({ email: "manager@example.test", role: "location_manager" });
  });

  it("refuses a caller who is not signed in", async () => {
    withList("named.person@example.test");
    await refused(null, 401);
  });

  // Pau, 17 Dec 2026: "can you make sure only [four named people] can see this view".
  it("list set: a named person reads it (any case), whatever their role", async () => {
    withList("other@example.test; named.person@example.test");
    for (const caller of [NAMED, { ...NAMED, role: "district_manager" }]) {
      const { route } = await load(caller);
      const response = await route.GET(get());
      expect(response.status).toBe(200);
      expect((await response.json()).view.latest.runId).toBe("2026-12-15_1716");
    }
  });

  it("list set: an administrator who is not on it is refused", async () => {
    withList("named.person@example.test");
    await refused(ADMIN);
  });

  it("list set: an unverified sign-in with a listed email is refused", async () => {
    withList("named.person@example.test");
    await refused({ ...NAMED, verified: false });
  });
});
