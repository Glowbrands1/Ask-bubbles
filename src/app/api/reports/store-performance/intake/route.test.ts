import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * THE REPORT INTAKE (Pau, 15 Dec 2026): the BCS server POSTs its nightly status here with the report-ingestion
 * secret as a Bearer token. The real credential check (`authorizeIngestRequest`) and the real payload parser run;
 * the table and the file import are replaced.
 */

const SECRET = "test-ingest-secret-0123456789-abcdefghij";
const ENV = ["REPORTING_INGEST_SECRET", "REPORTING_MANUAL_INGEST_SECRET"] as const;
const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));

const PAYLOAD = {
  type: "bcs_status",
  status: "PASS",
  reason: "",
  asof: "2026-12-13",
  run: "2026-12-15_1716",
  finished_at: "2026-12-15 17:19:22 PHT",
  steps: "domo:FAIL(2) woven:OK revel_intake:OK(14) build:OK finished:OK bubbles_parser:OK send:enabled=0",
  warnings: "domo_export_rc_2",
};

let ip = 0;
beforeEach(() => {
  process.env.REPORTING_INGEST_SECRET = SECRET;
  delete process.env.REPORTING_MANUAL_INGEST_SECRET;
});
afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  for (const mod of ["@/lib/api/respond", "@/lib/reporting/bcs-status/repository", "@/lib/reporting/store-performance/import-files"]) vi.doUnmock(mod);
  vi.restoreAllMocks();
});

async function load() {
  vi.resetModules();
  const rows = new Map<string, Record<string, unknown>>();
  const imported: { names: string[]; by: string | null }[] = [];
  vi.doMock("@/lib/api/respond", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api/respond")>()), assertLiveMode: () => {} }));
  vi.doMock("@/lib/reporting/bcs-status/repository", async () => {
    const { mergeRun } = await import("@/lib/reporting/bcs-status/parse");
    class BcsStatusStoreError extends Error {
      constructor(message: string, readonly code: "not_set_up" | "failed") {
        super(message);
      }
    }
    return {
      BcsStatusStoreError,
      saveBcsStatus: async (incoming: { run_id: string }) => {
        const existing = rows.get(incoming.run_id) ?? null;
        const record = mergeRun(existing as never, incoming as never);
        rows.set(incoming.run_id, record as never);
        return { created: !existing, record };
      },
    };
  });
  vi.doMock("@/lib/reporting/store-performance/import-files", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/reporting/store-performance/import-files")>()),
    importFiles: async (files: File[], by: string | null) => {
      imported.push({ names: files.map((file) => file.name), by });
      return { results: files.map((file) => ({ fileName: file.name, ok: true })), status: 200 };
    },
  }));
  const route = await import("./route");
  return { route, rows, imported };
}

function post(body: BodyInit | null, headers: Record<string, string> = {}) {
  ip += 1;
  return new Request("https://askbubbles.example/api/reports/store-performance/intake", {
    method: "POST",
    headers: { "x-forwarded-for": `203.0.113.${ip}`, ...headers },
    body,
  });
}
const bearer = (secret = SECRET) => ({ authorization: `Bearer ${secret}` });
const jsonHeaders = { "content-type": "application/json" };

describe("POST /api/reports/store-performance/intake: a status", () => {
  it("with the Bearer secret stores the run (Pau's example payload)", async () => {
    const { route, rows } = await load();
    const response = await route.POST(post(JSON.stringify(PAYLOAD), { ...jsonHeaders, ...bearer() }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true, run: "2026-12-15_1716", status: "PASS", created: true });
    const row = rows.get("2026-12-15_1716") as { steps: { name: string; result: string }[]; asof_date: string };
    expect(row.asof_date).toBe("2026-12-13");
    expect(row.steps).toHaveLength(7);
  });

  it("a repeated POST for the same run updates that row, never a second one", async () => {
    const { route, rows } = await load();
    await route.POST(post(JSON.stringify({ ...PAYLOAD, status: "RUNNING", current_step: "domo", steps: "" }), { ...jsonHeaders, ...bearer() }));
    const second = await route.POST(post(JSON.stringify(PAYLOAD), { ...jsonHeaders, ...bearer() }));
    expect(second.status).toBe(200);
    expect((await second.json()).created).toBe(false);
    expect(rows.size).toBe(1);
    expect((rows.get(PAYLOAD.run) as { status: string }).status).toBe("PASS");
  });

  it("without the secret, or with a wrong one, is 401 and stores nothing", async () => {
    const { route, rows } = await load();
    expect((await route.POST(post(JSON.stringify(PAYLOAD), jsonHeaders))).status).toBe(401);
    const wrong = await route.POST(post(JSON.stringify(PAYLOAD), { ...jsonHeaders, ...bearer("not-the-secret-not-the-secret-123") }));
    expect(wrong.status).toBe(401);
    expect(rows.size).toBe(0);
  });

  it("bad JSON or a missing run id is 400", async () => {
    const { route, rows } = await load();
    const bad = await route.POST(post("{not json", { ...jsonHeaders, ...bearer() }));
    expect(bad.status).toBe(400);
    const noRun = await route.POST(post(JSON.stringify({ ...PAYLOAD, run: undefined }), { ...jsonHeaders, ...bearer() }));
    expect(noRun.status).toBe(400);
    expect((await noRun.json()).error).toMatch(/run/);
    expect(rows.size).toBe(0);
  });

  it("is told apart by its type field too, whatever the content type", async () => {
    const { route, rows } = await load();
    const response = await route.POST(post(JSON.stringify(PAYLOAD), { "content-type": "text/plain", ...bearer() }));
    expect(response.status).toBe(201);
    expect(rows.size).toBe(1);
  });

  it("never logs or returns the secret", async () => {
    const logged: string[] = [];
    for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")));
    const { route } = await load();
    const responses = [
      await route.POST(post(JSON.stringify(PAYLOAD), { ...jsonHeaders, ...bearer() })),
      await route.POST(post("{", { ...jsonHeaders, ...bearer() })),
      await route.POST(post(JSON.stringify(PAYLOAD), { ...jsonHeaders, ...bearer(`${SECRET}x`) })),
    ];
    for (const response of responses) expect(await response.text()).not.toContain(SECRET);
    expect(logged.join("\n")).not.toContain(SECRET);
  });

  it("is closed (503) while no secret is configured", async () => {
    delete process.env.REPORTING_INGEST_SECRET;
    const { route } = await load();
    expect((await route.POST(post(JSON.stringify(PAYLOAD), { ...jsonHeaders, ...bearer() }))).status).toBe(503);
  });
});

describe("POST /api/reports/store-performance/intake: a file upload", () => {
  it("goes to the same import as the administrator's upload, and is never read as a status", async () => {
    const { route, rows, imported } = await load();
    const form = new FormData();
    form.append("file", new File([new Uint8Array([1, 2, 3])], "BCS Daily Summary.xlsx"));
    const response = await route.POST(post(form, bearer()));
    expect(response.status).toBe(200);
    expect(imported).toEqual([{ names: ["BCS Daily Summary.xlsx"], by: "report intake (default)" }]);
    expect(rows.size).toBe(0);
  });

  it("without the secret is 401 and imports nothing", async () => {
    const { route, imported } = await load();
    const form = new FormData();
    form.append("file", new File([new Uint8Array([1])], "x.xlsx"));
    expect((await route.POST(post(form))).status).toBe(401);
    expect(imported).toEqual([]);
  });
});
