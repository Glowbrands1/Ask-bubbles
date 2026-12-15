import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMigratedTestDatabase, type KnowledgeTestDatabase } from "@/test/pglite-knowledge-db";

/**
 * THE BCS NIGHTLY RUN STATUS TABLE ON A REAL POSTGRES (PGlite): the repository's own migration and rollback, verbatim.
 */
const BASE = ["20260829000100_extensions", "20260829000200_knowledge_schema"] as const;
const UP = "20261215003000_bcs_nightly_status";
const read = (path: string) => readFileSync(new URL(`../../../../supabase/${path}`, import.meta.url), "utf8");

let t: KnowledgeTestDatabase;
beforeEach(async () => {
  t = await createMigratedTestDatabase([...BASE, UP]);
});
afterEach(async () => {
  await t.close();
});

const q = async (sql: string, params: unknown[] = []) => (await t.db.query(sql, params)).rows;
const insert = `insert into public.bcs_nightly_status (run_id, status, started_at, raw) values ($1, $2, '2026-12-15T09:16:00Z', '{}'::jsonb)`;

describe("bcs_nightly_status", () => {
  it("one row per run id; an upsert on run_id updates it", async () => {
    await q(insert, ["2026-12-15_1716", "RUNNING"]);
    await expect(q(insert, ["2026-12-15_1716", "PASS"])).rejects.toThrow();
    await q(
      `insert into public.bcs_nightly_status (run_id, status, started_at, raw) values ('2026-12-15_1716', 'PASS', '2026-12-15T09:16:00Z', '{}'::jsonb)
       on conflict (run_id) do update set status = excluded.status`,
    );
    expect(await q(`select run_id, status, jsonb_typeof(steps) as steps from public.bcs_nightly_status`)).toEqual([{ run_id: "2026-12-15_1716", status: "PASS", steps: "array" }]);
  });

  it("only RUNNING, PASS or FAIL, a run id the route accepts, and steps as a list", async () => {
    await expect(q(insert, ["2026-12-15_1716", "WARN"])).rejects.toThrow();
    await expect(q(insert, ["../etc", "PASS"])).rejects.toThrow();
    await expect(
      q(`insert into public.bcs_nightly_status (run_id, status, started_at, raw, steps) values ('r1', 'PASS', now(), '{}'::jsonb, '{}'::jsonb)`),
    ).rejects.toThrow();
  });

  it("is closed to the browser's roles", async () => {
    await q(insert, ["2026-12-15_1716", "PASS"]);
    await expect(t.asAuthenticated("select * from public.bcs_nightly_status")).rejects.toThrow();
  });

  it("rolls back cleanly, twice", async () => {
    await t.db.exec(read("rollbacks/20261215003000_bcs_nightly_status_down.sql"));
    await t.db.exec(read("rollbacks/20261215003000_bcs_nightly_status_down.sql"));
    expect(await q(`select to_regclass('public.bcs_nightly_status') as t`)).toEqual([{ t: null }]);
  });
});
