import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMigratedTestDatabase, type KnowledgeTestDatabase } from "@/test/pglite-knowledge-db";

/**
 * THE STORE PERFORMANCE TABLES ON A REAL POSTGRES (PGlite): the repository's own migration and rollback, verbatim.
 * Figures are made up (this repository is public).
 */
const BASE = ["20260829000100_extensions", "20260829000200_knowledge_schema"] as const;
const UP = "20261214001000_store_performance";
const PLAN_UP = "20261214002000_store_labor_plan";
const PLAN_DAYS_UP = "20261215001000_store_labor_plan_days";
const PAR_UP = "20261214003000_store_performance_par";
const INVENTORY_UP = "20261222001000_store_performance_inventory";
const read = (path: string) => readFileSync(new URL(`../../../../supabase/${path}`, import.meta.url), "utf8");
const SHA = "a".repeat(64);

let t: KnowledgeTestDatabase;
beforeEach(async () => {
  t = await createMigratedTestDatabase([...BASE, UP, PLAN_UP, PAR_UP, PLAN_DAYS_UP, INVENTORY_UP]);
});
afterEach(async () => {
  await t.close();
});

const q = async (sql: string, params: unknown[] = []) => (await t.db.query(sql, params)).rows;

describe("store performance tables", () => {
  it("keep one import per file (kind, sha256) and only the five workbook kinds", async () => {
    const insert = `insert into public.store_performance_imports (kind, as_of, file_name, sha256, payload) values ($1, '2026-12-12', 'f.xlsx', $2, '{}'::jsonb)`;
    await q(insert, ["daily_summary", SHA]);
    await expect(q(insert, ["daily_summary", SHA])).rejects.toThrow();
    await expect(q(insert, ["woven_schedule", "b".repeat(64)])).rejects.toThrow();
    await expect(q(insert, ["consolidated", "not-a-hash"])).rejects.toThrow();
  });

  it("take the display form and MarketMan's cost export as two more kinds (Par value, Pau, 14 Dec 2026)", async () => {
    const insert = `insert into public.store_performance_imports (kind, as_of, file_name, sha256, payload) values ($1, '2026-05-12', 'f.xlsb', $2, '{}'::jsonb)`;
    await q(insert, ["display_par", SHA]);
    await q(insert, ["item_cost", "c".repeat(64)]);
    await expect(q(insert, ["par", "d".repeat(64)])).rejects.toThrow();
  });

  it("take the monthly Inventory Report as one more kind, and its rollback removes only that", async () => {
    const insert = `insert into public.store_performance_imports (kind, as_of, period_label, file_name, sha256, payload) values ($1, '2026-11-22', 'P11-26', 'f.xlsm', $2, '{}'::jsonb)`;
    await q(insert, ["inventory_report", SHA]);
    await q(insert, ["item_cost", "c".repeat(64)]);
    await t.db.exec(read("rollbacks/20261222001000_store_performance_inventory_down.sql"));
    await t.db.exec(read("rollbacks/20261222001000_store_performance_inventory_down.sql"));
    expect(await q(`select kind from public.store_performance_imports`)).toEqual([{ kind: "item_cost" }]);
    await expect(q(insert, ["inventory_report", SHA])).rejects.toThrow();
  });

  it("a Woven day not published holds no hours: pending, never zero", async () => {
    const insert = `insert into public.store_schedule_days (location_id, day, scheduled_hours, published, file_name) values ($1, '2026-12-21', $2, $3, 'w.csv')`;
    await q(insert, ["loc-264", null, false]);
    await expect(q(insert, ["loc-67", 0, false])).rejects.toThrow();
    await expect(q(insert, ["264", 10, true])).rejects.toThrow();
  });

  it("a Woven Labor Plan week runs Monday to Sunday, and a week with no plan holds null, never zero", async () => {
    const insert = `insert into public.store_labor_plan_weeks (location_id, week_start, planned_hours, file_name) values ($1, $2, $3, 'p.csv')`;
    await q(insert, ["loc-264", "2026-11-30", 100]);
    await q(insert, ["loc-264", "2026-12-21", null]);
    await expect(q(insert, ["loc-264", "2026-11-30", 90])).rejects.toThrow(); // one row per store-week
    await expect(q(insert, ["loc-67", "2026-12-01", 90])).rejects.toThrow(); // a Tuesday
    await expect(q(insert, ["loc-67", "2026-12-07", -1])).rejects.toThrow();
  });

  it("a Woven daily Labor Plan day: one row per store-day, a day with no plan holds null (pending), never a negative", async () => {
    const insert = `insert into public.store_labor_plan_days (location_id, day, planned_hours, file_name) values ($1, $2, $3, 'd.csv')`;
    await q(insert, ["loc-264", "2026-12-15", 30]);
    await q(insert, ["loc-264", "2026-12-16", null]);
    await q(insert, ["loc-264", "2026-12-25", 0]); // closed: a real zero
    await expect(q(insert, ["loc-264", "2026-12-15", 28])).rejects.toThrow(); // one row per store-day
    await expect(q(insert, ["loc-67", "2026-12-15", -1])).rejects.toThrow();
    await expect(q(insert, ["264", "2026-12-15", 10])).rejects.toThrow();
  });

  it("are closed to the browser's roles", async () => {
    await expect(t.asAuthenticated("select * from public.store_performance_imports")).rejects.toThrow();
    await expect(t.asAuthenticated("select * from public.store_schedule_days")).rejects.toThrow();
    await expect(t.asAuthenticated("select * from public.store_labor_plan_weeks")).rejects.toThrow();
    await expect(t.asAuthenticated("select * from public.store_labor_plan_days")).rejects.toThrow();
  });

  it("roll back cleanly, twice", async () => {
    await t.db.exec(read("rollbacks/20261215001000_store_labor_plan_days_down.sql"));
    await t.db.exec(read("rollbacks/20261215001000_store_labor_plan_days_down.sql"));
    expect(await q(`select to_regclass('public.store_labor_plan_days') as t`)).toEqual([{ t: null }]);
    await q(`insert into public.store_performance_imports (kind, as_of, file_name, sha256, payload) values ('display_par', '2026-05-12', 'f.xlsb', $1, '{}'::jsonb)`, [SHA]);
    await t.db.exec(read("rollbacks/20261214003000_store_performance_par_down.sql"));
    await t.db.exec(read("rollbacks/20261214003000_store_performance_par_down.sql"));
    expect(await q(`select count(*)::int as n from public.store_performance_imports`)).toEqual([{ n: 0 }]);
    await expect(
      q(`insert into public.store_performance_imports (kind, as_of, file_name, sha256, payload) values ('item_cost', '2026-12-14', 'c.csv', $1, '{}'::jsonb)`, [SHA]),
    ).rejects.toThrow();
    await t.db.exec(read("rollbacks/20261214002000_store_labor_plan_down.sql"));
    await t.db.exec(read("rollbacks/20261214002000_store_labor_plan_down.sql"));
    expect(await q(`select to_regclass('public.store_labor_plan_weeks') as t`)).toEqual([{ t: null }]);
    await t.db.exec(read("rollbacks/20261214001000_store_performance_down.sql"));
    await t.db.exec(read("rollbacks/20261214001000_store_performance_down.sql"));
    expect(await q(`select to_regclass('public.store_performance_imports') as t`)).toEqual([{ t: null }]);
  });
});
