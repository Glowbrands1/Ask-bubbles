import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/*
 * 23:17 UTC sync, 28 Nov 2026: a Terminated assistant manager was disabled, banned and signed out, but the access
 * sync's DISABLE_TERMINATED ended "failed: revocation_not_recorded". Production's guard trigger on
 * employee_account_links refused every update but the three managed_* flags, so access_revoked_at could not be
 * stamped, and for a person already linked the disable function's own update of terminated_at would roll the whole
 * disable back. The guard lives in the database, so this reads the migration that defines it last. (Checked against a
 * scratch Postgres 16 with production's trigger: the old one refuses the termination record, the new one takes it and
 * still refuses a change of who the link is.)
 */

const MIGRATIONS = join(__dirname, "..", "..", "..", "..", "..", "supabase", "migrations");

function lastDefinition(fn: string): { file: string; body: string } {
  let found: { file: string; body: string } | null = null;
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8").replace(/--.*$/gm, "");
    const at = sql.lastIndexOf(`create or replace function public.${fn}(`);
    if (at === -1) continue;
    const body = sql.slice(at);
    found = { file, body: body.slice(0, body.indexOf("$$;")) };
  }
  if (!found) throw new Error(`no migration defines ${fn}`);
  return found;
}

function mutableColumns(body: string): string[] {
  const list = /v_mutable constant text\[\] := array\[([\s\S]*?)\];/.exec(body)?.[1] ?? "";
  return [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!).sort();
}

describe("a link's termination record can be written; its identity cannot", () => {
  const { file, body } = lastDefinition("employee_account_links_guard_update");

  it("the guard production ends with is this one", () => {
    expect(file).toBe("20261128005000_woven_link_guard_termination_record.sql");
  });

  it("exactly the managed flags and the four termination-record columns may change", () => {
    expect(mutableColumns(body)).toEqual(
      ["access_revoked_at", "last_synced_at", "managed_location", "managed_role", "managed_status", "revoked_woven_status", "terminated_at", "updated_at"],
    );
  });

  it("every column DISABLE_TERMINATED writes on an existing link is allowed", () => {
    const disable = readFileSync(join(MIGRATIONS, "20261128003000_woven_disable_terminated.sql"), "utf8");
    const written = [...disable.matchAll(/update public\.employee_account_links\s+set ([\s\S]*?)\s+where/g)]
      .flatMap((m) => [...m[1]!.matchAll(/(^|,)\s*([a-z_]+)\s*=/g)].map((c) => c[2]!));
    expect(written.length).toBeGreaterThan(0);
    for (const column of written) expect(mutableColumns(body)).toContain(column);
  });
});
