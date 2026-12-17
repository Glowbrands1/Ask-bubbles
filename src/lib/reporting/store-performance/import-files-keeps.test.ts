import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Pau, 17 Dec 2026: "do u keep reports in supabase? can you add a download each or download all button here". An
 * import used to keep only the figures. Now every imported file is kept too, whether it came through the
 * administrator's import or the BCS server's intake (both call `importFiles`), and a file that could not be kept
 * never undoes the import. Parsing and saving are replaced; `importFiles` is real.
 */
const state = vi.hoisted(() => ({ kept: [] as { kind: string; fileName: string; sha256: string; size: number }[], keepOk: true }));
vi.mock("./parse-file", () => ({
  MAX_IMPORT_BYTES: 15 * 1024 * 1024,
  parseImportFile: async () => ({ kind: "production", asOf: "2026-12-15" }),
  summarizeImport: () => ({ kind: "production" }),
}));
vi.mock("./repository", async () => {
  const { createHash } = await import("node:crypto");
  return {
    StorePerformanceStoreError: class extends Error {},
    saveImport: async () => ({ stored: "imports", replaced: false }),
    sha256Of: (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex"),
  };
});
vi.mock("./source-files", () => ({
  keepSourceFile: async (input: { kind: string; fileName: string; sha256: string; bytes: Uint8Array }) => {
    state.kept.push({ kind: input.kind, fileName: input.fileName, sha256: input.sha256, size: input.bytes.byteLength });
    return state.keepOk;
  },
}));

const { importFiles } = await import("./import-files");

beforeEach(() => {
  state.kept = [];
  state.keepOk = true;
});

describe("an import keeps the file it read", () => {
  it("keeps each imported file under the kind it was read as", async () => {
    const { results, status } = await importFiles([new File([new Uint8Array([1, 2, 3])], "BCS Production (2026 12 15).xlsx")], "Pau");
    expect(status).toBe(200);
    expect(results[0]).toMatchObject({ ok: true, kept: true });
    expect(state.kept).toEqual([{ kind: "production", fileName: "BCS Production (2026 12 15).xlsx", sha256: expect.stringMatching(/^[0-9a-f]{64}$/), size: 3 }]);
  });

  it("a file that could not be kept is still imported", async () => {
    state.keepOk = false;
    const { results, status } = await importFiles([new File([new Uint8Array([1])], "BCS Production (2026 12 15).xlsx")], null);
    expect(status).toBe(200);
    expect(results[0]).toMatchObject({ ok: true, kept: false });
  });
});
