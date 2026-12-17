import { describe, expect, it, vi } from "vitest";

import {
  expiresAtFor,
  keepSourceFile,
  keptFileFor,
  KEEP_DAYS,
  listKeptSourceFiles,
  purgeExpiredSourceFiles,
  sourceFilePath,
  SOURCE_FILES_BUCKET,
  type KeptSourceFile,
} from "./source-files";

/**
 * Pau, 17 Dec 2026, on Store Performance's "Where these figures come from": "do u keep reports in supabase? can you
 * add a download each or download all button here", then "Keep files for a set time, such as 90 days, and delete
 * older ones automatically". Before this, an import kept the figures and dropped the file, so there was nothing to
 * download. These tests hold the file store to that: kept on import, 90 days, then deleted.
 */

const SHA = "a".repeat(64);

/** A small stand-in for the Supabase client: one table, one bucket. */
function fakeClient(options: { uploadError?: string; removeError?: string } = {}) {
  const objects = new Map<string, Uint8Array>();
  let rows: Record<string, unknown>[] = [];
  const calls: string[] = [];
  const query = () => {
    const filters: ((row: Record<string, unknown>) => boolean)[] = [];
    let mode: "select" | "delete" = "select";
    const run = () => {
      const hit = rows.filter((row) => filters.every((f) => f(row)));
      if (mode === "delete") rows = rows.filter((row) => !hit.includes(row));
      return { data: hit, error: null };
    };
    const chain = {
      select: () => chain,
      delete: () => ((mode = "delete"), chain),
      gt: (col: string, v: string) => (filters.push((row) => String(row[col]) > v), chain),
      lte: (col: string, v: string) => (filters.push((row) => String(row[col]) <= v), chain),
      in: (col: string, vs: string[]) => (filters.push((row) => vs.includes(String(row[col]))), chain),
      order: () => chain,
      limit: () => chain,
      then: (resolve: (value: unknown) => unknown) => resolve(run()),
    };
    return chain;
  };
  const client = {
    from: () => ({
      ...query(),
      upsert: async (row: Record<string, unknown>) => {
        calls.push("upsert");
        const existing = rows.find((r) => r.sha256 === row.sha256);
        if (existing) Object.assign(existing, row);
        else rows.push({ id: `id-${rows.length + 1}`, ...row });
        return { error: null };
      },
    }),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Uint8Array) => {
          calls.push(`upload:${bucket}:${path}`);
          if (options.uploadError) return { error: { message: options.uploadError } };
          objects.set(path, bytes);
          return { error: null };
        },
        remove: async (paths: string[]) => {
          calls.push(`remove:${paths.join(",")}`);
          if (options.removeError) return { error: { message: options.removeError } };
          for (const path of paths) objects.delete(path);
          return { error: null };
        },
      }),
    },
  };
  return { client: client as never, objects, rows: () => rows, calls };
}

describe("Store Performance original files (kept 90 days)", () => {
  it("keeps the imported file in the private bucket, under a path built from its kind and content hash", async () => {
    const fake = fakeClient();
    const now = new Date("2026-12-17T10:00:00Z");
    const kept = await keepSourceFile(
      { kind: "daily_summary", fileName: "BCS Daily Summary (2026 Period 12) 12 13 2026 (Nov 23-Jan 3).xlsx", sha256: SHA, bytes: new Uint8Array([1, 2, 3]), by: "Pau", now },
      fake.client,
    );
    expect(kept).toBe(true);
    const path = sourceFilePath("daily_summary", SHA, "BCS Daily Summary (2026 Period 12) 12 13 2026 (Nov 23-Jan 3).xlsx");
    expect(path.startsWith(`daily_summary/${SHA.slice(0, 16)}/`)).toBe(true);
    expect(fake.calls[0]).toBe(`upload:${SOURCE_FILES_BUCKET}:${path}`);
    expect(fake.rows()[0]).toMatchObject({ kind: "daily_summary", sha256: SHA, size_bytes: 3, storage_path: path });
    expect(fake.rows()[0].expires_at).toBe("2027-03-17T10:00:00.000Z");
  });

  it("expires a file 90 days after its import", () => {
    expect(KEEP_DAYS).toBe(90);
    expect(expiresAtFor(new Date("2026-12-15T00:00:00Z"))).toBe("2027-03-15T00:00:00.000Z");
  });

  it("re-importing the same bytes keeps one copy and restarts its 90 days", async () => {
    const fake = fakeClient();
    const input = { kind: "production", fileName: "BCS Production (2026 12 15).xlsx", sha256: SHA, bytes: new Uint8Array([9]), by: null };
    await keepSourceFile({ ...input, now: new Date("2026-12-01T00:00:00Z") }, fake.client);
    await keepSourceFile({ ...input, now: new Date("2026-12-17T00:00:00Z") }, fake.client);
    expect(fake.rows()).toHaveLength(1);
    expect(fake.rows()[0].expires_at).toBe("2027-03-17T00:00:00.000Z");
  });

  it("a file that cannot be stored does not fail the import", async () => {
    const fake = fakeClient({ uploadError: "bucket not found" });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const kept = await keepSourceFile({ kind: "item_cost", fileName: "marketman_item_costs_2026-12-17.xlsx", sha256: SHA, bytes: new Uint8Array([1]), by: null }, fake.client);
    expect(kept).toBe(false);
    expect(fake.rows()).toHaveLength(0);
    expect(errors.mock.calls.join(" ")).not.toContain("marketman_item_costs");
    errors.mockRestore();
  });

  it("the daily cleanup deletes files older than 90 days, object and row, and leaves newer ones", async () => {
    const fake = fakeClient();
    await keepSourceFile({ kind: "labor_review", fileName: "old.xlsx", sha256: "b".repeat(64), bytes: new Uint8Array([1]), by: null, now: new Date("2026-09-01T00:00:00Z") }, fake.client);
    await keepSourceFile({ kind: "labor_review", fileName: "new.xlsx", sha256: "c".repeat(64), bytes: new Uint8Array([1]), by: null, now: new Date("2026-12-15T00:00:00Z") }, fake.client);
    const outcome = await purgeExpiredSourceFiles(fake.client, new Date("2026-12-17T00:00:00Z"));
    expect(outcome).toEqual({ deleted: 1, failed: 0 });
    expect(fake.rows().map((row) => row.file_name)).toEqual(["new.xlsx"]);
    expect([...fake.objects.keys()]).toEqual([sourceFilePath("labor_review", "c".repeat(64), "new.xlsx")]);
  });

  it("when the bucket refuses the delete, the rows stay for the next run", async () => {
    const fake = fakeClient({ removeError: "timeout" });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await keepSourceFile({ kind: "labor_review", fileName: "old.xlsx", sha256: "b".repeat(64), bytes: new Uint8Array([1]), by: null, now: new Date("2026-09-01T00:00:00Z") }, fake.client);
    const outcome = await purgeExpiredSourceFiles(fake.client, new Date("2026-12-17T00:00:00Z"));
    expect(outcome).toEqual({ deleted: 0, failed: 1 });
    expect(fake.rows()).toHaveLength(1);
    errors.mockRestore();
  });

  it("lists only files still inside their 90 days, and a source line finds its newest file by kind and name", async () => {
    const fake = fakeClient();
    await keepSourceFile({ kind: "consolidated", fileName: "BCS_Finished_Report_2026-12-15.xlsx", sha256: "d".repeat(64), bytes: new Uint8Array([1]), by: null, now: new Date("2026-08-01T00:00:00Z") }, fake.client);
    await keepSourceFile({ kind: "consolidated", fileName: "BCS_Finished_Report_2026-12-15.xlsx", sha256: "e".repeat(64), bytes: new Uint8Array([2]), by: null, now: new Date("2026-12-17T00:00:00Z") }, fake.client);
    const files = await listKeptSourceFiles(fake.client, new Date("2026-12-17T12:00:00Z"));
    expect(files).toHaveLength(1);
    expect(keptFileFor(files, "consolidated", "BCS_Finished_Report_2026-12-15.xlsx")?.id).toBe("id-2");
    expect(keptFileFor(files, "production", "BCS_Finished_Report_2026-12-15.xlsx")).toBeNull();
  });

  it("picks the newest of two kept files with one kind and name", () => {
    const file = (id: string, importedAt: string): KeptSourceFile => ({ id, kind: "production", fileName: "p.xlsx", storagePath: id, sizeBytes: 1, importedAt, expiresAt: "2099-01-01" });
    expect(keptFileFor([file("a", "2026-12-01"), file("b", "2026-12-16"), file("c", "2026-12-10")], "production", "p.xlsx")?.id).toBe("b");
  });
});
