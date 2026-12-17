import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import vercel from "../../../../../../vercel.json";

/**
 * Pau, 17 Dec 2026, on Store Performance's "Where these figures come from": "do u keep reports in supabase? can you
 * add a download each or download all button here" — then "Keep files for a set time, such as 90 days, and delete
 * older ones automatically". The download routes are for administrators (Manage integrations) only: a raw workbook
 * carries every store's figures. The kept-file store is replaced; the routes and their gates are real.
 */

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";
const file = (id: string, fileName: string) => ({ id, kind: "production", fileName, storagePath: `production/x/${fileName}`, sizeBytes: 3, importedAt: "2026-12-17T00:00:00Z", expiresAt: "2027-03-17T00:00:00Z" });

const state = vi.hoisted(() => ({ permitted: true, kept: [] as ReturnType<typeof file>[], purge: { deleted: 0, failed: 0 } as unknown }));
vi.mock("@/lib/api/respond", async (original) => ({ ...(await original<typeof import("@/lib/api/respond")>()), assertLiveMode: () => {} }));
vi.mock("@/lib/auth/server", () => ({
  authorizeRequest: async (_request: Request, permission: string) => {
    if (permission !== "manage_integrations" || !state.permitted) {
      const { AuthError } = await import("@/lib/auth/types");
      throw new AuthError("forbidden", "You do not have permission to manage integrations.");
    }
    return { identity: { subject: "admin-1", email: "admin@example.test", role: "admin" } };
  },
}));
vi.mock("@/lib/reporting/store-performance/source-files", () => ({
  keptSourceFilesById: async (ids: string[]) => state.kept.filter((entry) => ids.includes(entry.id)),
  signedSourceFileUrl: async (entry: { fileName: string }) => `https://project.supabase.co/storage/v1/object/sign/x?download=${encodeURIComponent(entry.fileName)}`,
  sourceFileBytes: async (entry: { fileName: string }) => new TextEncoder().encode(`bytes of ${entry.fileName}`),
  purgeExpiredSourceFiles: async () => {
    if (state.purge instanceof Error) throw state.purge;
    return state.purge;
  },
}));

const one = await import("./[id]/route");
const all = await import("./all/route");
const cron = await import("./cron/route");

let ip = 0;
const get = (path: string, headers: Record<string, string> = {}) => {
  ip += 1;
  return new Request(`https://askbubbles.example/api/reports/store-performance/source-files${path}`, { headers: { "x-forwarded-for": `198.51.100.${ip}`, ...headers } });
};

const CRON_ENV = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "CRON_SECRET"] as const;
const saved = Object.fromEntries(CRON_ENV.map((key) => [key, process.env[key]]));
const SECRET = "cron-secret-for-tests-0123456789abcdef";

beforeEach(() => {
  state.permitted = true;
  state.kept = [file(ID_A, "BCS Production (2026 12 15).xlsx"), file(ID_B, "Bowen . BCS Product Display Quantity Form . 5.12.26.xlsb.zip")];
  state.purge = { deleted: 0, failed: 0 };
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_test", CRON_SECRET: SECRET });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const key of CRON_ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("download each: /source-files/[id]", () => {
  it("redirects an administrator to a signed URL for the file under its own name", async () => {
    const response = await one.GET(get(`/${ID_A}`), { params: Promise.resolve({ id: ID_A }) });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain(encodeURIComponent("BCS Production (2026 12 15).xlsx"));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("refuses anyone without Manage integrations", async () => {
    state.permitted = false;
    const response = await one.GET(get(`/${ID_A}`), { params: Promise.resolve({ id: ID_A }) });
    expect(response.status).toBe(403);
    expect(response.headers.get("location")).toBeNull();
  });

  it("says the file is no longer kept once its 90 days are up, and refuses an id that is not one", async () => {
    state.kept = [];
    const gone = await one.GET(get(`/${ID_A}`), { params: Promise.resolve({ id: ID_A }) });
    expect(gone.status).toBe(404);
    expect((await gone.json()).error).toMatch(/90 days/);
    const bad = await one.GET(get("/not-an-id"), { params: Promise.resolve({ id: "../etc" }) });
    expect(bad.status).toBe(404);
  });
});

describe("download all: /source-files/all", () => {
  it("zips every kept file asked for", async () => {
    const response = await all.GET(get(`/all?id=${ID_A}&id=${ID_B}&id=${ID_A}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="store-performance-files-\d{4}-\d{2}-\d{2}\.zip"$/);
    const zip = await JSZip.loadAsync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(zip.files).sort()).toEqual(["BCS Production (2026 12 15).xlsx", "Bowen . BCS Product Display Quantity Form . 5.12.26.xlsb.zip"]);
    expect(await zip.file("BCS Production (2026 12 15).xlsx")!.async("string")).toBe("bytes of BCS Production (2026 12 15).xlsx");
  });

  it("refuses anyone without Manage integrations, and answers 404 when nothing asked for is kept", async () => {
    state.permitted = false;
    expect((await all.GET(get(`/all?id=${ID_A}`))).status).toBe(403);
    state.permitted = true;
    state.kept = [];
    expect((await all.GET(get(`/all?id=${ID_A}`))).status).toBe(404);
  });

  it("two files with one name both reach the zip", () => {
    expect(all.uniqueZipNames(["a.xlsx", "a.xlsx", "b.csv", "a.xlsx"])).toEqual(["a.xlsx", "a (2).xlsx", "b.csv", "a (3).xlsx"]);
  });
});

describe("the 90-day cleanup: /source-files/cron", () => {
  const call = (auth?: string) => cron.GET(new Request("https://askbubbles.example/api/reports/store-performance/source-files/cron", { headers: auth ? { authorization: auth } : {} }));

  it("is scheduled once a day", () => {
    expect(vercel.crons).toContainEqual({ path: "/api/reports/store-performance/source-files/cron", schedule: "47 9 * * *" });
  });

  it("deletes with the cron secret and answers counts only", async () => {
    state.purge = { deleted: 4, failed: 0 };
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "done", deleted: 4, failed: 0 });
  });

  it("refuses a request without the cron secret, and reports a delete the bucket refused", async () => {
    expect((await call()).status).toBe(401);
    state.purge = { deleted: 0, failed: 2 };
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
  });
});
