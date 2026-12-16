import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KnowledgeTestDatabase } from "@/test/pglite-knowledge-db";

/**
 * THE NIGHTLY SERVER SENDS WOVEN'S DAILY LABOR PLAN (Pau, 15 Dec 2026).
 *
 * "Intake: the nightly server needs to send the daily plan automatically. Make the existing reporting intake
 * (/api/reports/store-performance/intake, auth REPORTING_INGEST_SECRET) accept a daily Labor Plan CSV. Re-sending the
 * same store+date must replace the old value, not duplicate it."
 *
 * Everything real except the platform: the route, the credential check, the file import, the CSV parser and the
 * repository's upsert, writing to `store_labor_plan_days` created by the repository's own migration on PGlite.
 * Figures are made up (this repository is public).
 */

const SECRET = "test-ingest-secret-0123456789-abcdefghij";
const ENV = ["REPORTING_INGEST_SECRET", "REPORTING_MANUAL_INGEST_SECRET"] as const;
const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));
const MIGRATIONS = [
  "20260829000100_extensions",
  "20260829000200_knowledge_schema",
  "20261214001000_store_performance",
  "20261214002000_store_labor_plan",
  "20261214003000_store_performance_par",
  "20261215001000_store_labor_plan_days",
];

let t: KnowledgeTestDatabase;
let ip = 0;

beforeEach(async () => {
  process.env.REPORTING_INGEST_SECRET = SECRET;
  delete process.env.REPORTING_MANUAL_INGEST_SECRET;
  const { createMigratedTestDatabase } = await import("@/test/pglite-knowledge-db");
  t = await createMigratedTestDatabase(MIGRATIONS);
});
afterEach(async () => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  for (const mod of ["@/lib/api/respond", "@/lib/supabase/server"]) vi.doUnmock(mod);
  vi.restoreAllMocks();
  await t.close();
});

async function loadRoute() {
  vi.resetModules();
  vi.doMock("@/lib/api/respond", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api/respond")>()), assertLiveMode: () => {} }));
  vi.doMock("@/lib/supabase/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/supabase/server")>()), getSupabaseAdmin: () => t.client }));
  return import("./route");
}

/** The request the nightly server sends: multipart, one `file` field holding the CSV, Bearer secret. */
function send(csv: string, fileName = "woven_daily_labor_plan.csv") {
  ip += 1;
  const form = new FormData();
  form.append("file", new File([csv], fileName, { type: "text/csv" }));
  return new Request("https://askbubbles.example/api/reports/store-performance/intake", {
    method: "POST",
    headers: { authorization: `Bearer ${SECRET}`, "x-forwarded-for": `203.0.113.${ip}` },
    body: form,
  });
}

const rows = async () =>
  (await t.db.query<{ location_id: string; day: string; planned_hours: string | null; file_name: string }>(
    `select location_id, to_char(day, 'YYYY-MM-DD') as day, planned_hours::text, file_name from public.store_labor_plan_days order by location_id, day`,
  )).rows;

describe("POST /api/reports/store-performance/intake: Woven's daily Labor Plan CSV", () => {
  it("is read and saved, one row per store-day", async () => {
    const { POST } = await loadRoute();
    const response = await POST(send("store,date,planned_hours\n0264 NE Omaha Dodge,2026-12-13,30\n0264 NE Omaha Dodge,2026-12-14,32.5\n0067 NE Bellevue,2026-12-13,"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { results: { ok: boolean; summary?: { kind: string; rows: number } }[] };
    expect(body.results[0]).toMatchObject({ ok: true, summary: { kind: "woven_labor_plan_daily", rows: 3 } });
    expect(await rows()).toEqual([
      { location_id: "loc-264", day: "2026-12-13", planned_hours: "30.00", file_name: "woven_daily_labor_plan.csv" },
      { location_id: "loc-264", day: "2026-12-14", planned_hours: "32.50", file_name: "woven_daily_labor_plan.csv" },
      { location_id: "loc-67", day: "2026-12-13", planned_hours: null, file_name: "woven_daily_labor_plan.csv" },
    ]);
  });

  it("re-sending the same store and date replaces the old value, never a second row", async () => {
    const { POST } = await loadRoute();
    expect((await POST(send("store,date,planned_hours\n0264 NE Omaha Dodge,2026-12-14,30\n0067 NE Bellevue,2026-12-14,", "night-1.csv"))).status).toBe(200);
    // The next night: Dodge's Dec 14 is revised, Bellevue's plan arrives, and a new day is added.
    expect((await POST(send("store,date,planned_hours\n0264 NE Omaha Dodge,2026-12-14,28\n0067 NE Bellevue,2026-12-14,8\n0264 NE Omaha Dodge,2026-12-15,31", "night-2.csv"))).status).toBe(200);
    expect(await rows()).toEqual([
      { location_id: "loc-264", day: "2026-12-14", planned_hours: "28.00", file_name: "night-2.csv" },
      { location_id: "loc-264", day: "2026-12-15", planned_hours: "31.00", file_name: "night-2.csv" },
      { location_id: "loc-67", day: "2026-12-14", planned_hours: "8.00", file_name: "night-2.csv" },
    ]);
    // Sending the exact same file again changes nothing.
    expect((await POST(send("store,date,planned_hours\n0264 NE Omaha Dodge,2026-12-14,28", "night-2.csv"))).status).toBe(200);
    expect(await t.db.query(`select count(*)::int as n from public.store_labor_plan_days`)).toMatchObject({ rows: [{ n: 3 }] });
  });

  it("a file that is not one the page reads is refused (422) and saves nothing", async () => {
    const { POST } = await loadRoute();
    const response = await POST(send("site,when,hours\nX,2026-12-14,3"));
    expect(response.status).toBe(422);
    expect(await rows()).toEqual([]);
  });
});
