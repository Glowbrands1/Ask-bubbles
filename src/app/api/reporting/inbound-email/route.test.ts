import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SUPABASE_URL_ENV } from "@/lib/config/server-env";
import { RESEND_API_KEY_ENV } from "@/lib/reporting/inbound/resend-client";
import { APPROVED_SENDERS_ENV } from "@/lib/reporting/inbound/sender-gate";
import { SIGNATURE_HEADERS, signWebhook, WEBHOOK_SECRET_ENV } from "@/lib/reporting/inbound/webhook-signature";
import { StorePerformanceStoreError } from "@/lib/reporting/store-performance/repository";

/*
 * `saveImport` is the one thing replaced: it writes to Supabase. Everything
 * before it is real, including `parseImportFile`, so what is asserted is that
 * an emailed file reaches the import's save exactly as an uploaded one does.
 */
const saveImport = vi.fn();
vi.mock("@/lib/reporting/store-performance/repository", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/reporting/store-performance/repository")>();
  return { ...actual, saveImport: (...args: unknown[]) => saveImport(...args) };
});

const { GET, POST } = await import("./route");

/**
 * THE RESEND INBOUND ROUTE (ported from the sibling app's route of the same path).
 *
 * Every secret, address and id below is invented. The route is exercised as a
 * real, genuinely signed request, because what is being tested is ORDERING.
 *
 * THE TEST THAT MATTERS MOST: an unverified or unapproved delivery reaches no
 * network and no database. Watched on `fetch` and on `saveImport`.
 */

const SECRET = "whsec_aW52ZW50ZWQtYnViYmxlcy13ZWJob29rLXNpZ25pbmcta2V5";
const SENDER = "store.reports@example.com";
const API_KEY = "re_invented_test_key";
const EMAIL_ID = "invented-resend-email-id-4b1d";

const WOVEN_CSV = ["store,date,scheduled hours,actual hours", "0066 Kearney,2026-12-08,12,11.5", "0066 Kearney,2026-12-09,14,"].join("\n");
const LABOR_PLAN_CSV = ["store,week_start,week_end,planned_hours", "0066 Kearney,2026-12-07,2026-12-13,90"].join("\n");

const ATTACHMENTS = [
  { id: "att-logo", filename: "image001.png", content_type: "image/png", content_disposition: "inline", size: 4100 },
  { id: "att-cover", filename: "Cover.pdf", content_type: "application/pdf", content_disposition: "attachment", size: 30_000 },
  { id: "att-woven", filename: "Woven hours.csv", content_type: "text/csv", content_disposition: "attachment", size: WOVEN_CSV.length },
  { id: "att-plan", filename: "labor plan.csv", content_type: "application/octet-stream", content_disposition: "attachment", size: LABOR_PLAN_CSV.length },
];

function payload(overrides: { type?: string; from?: string; attachments?: unknown[] } = {}) {
  return {
    type: overrides.type ?? "email.received",
    created_at: "2026-12-15T07:00:00.000Z",
    data: {
      email_id: EMAIL_ID,
      from: overrides.from ?? `Store Reports <${SENDER}>`,
      to: ["bubbles-reports@invented.resend.app"],
      subject: "Woven hours",
      attachments: overrides.attachments ?? ATTACHMENTS,
    },
  };
}

async function signedRequest(body: unknown, options: { secret?: string; timestamp?: number } = {}) {
  const rawBody = JSON.stringify(body);
  const id = "msg_invented_1";
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
  const signature = await signWebhook({ secret: options.secret ?? SECRET, id, timestamp, rawBody });
  return new Request("https://bubbles.example/api/reporting/inbound-email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [SIGNATURE_HEADERS.id]: id,
      [SIGNATURE_HEADERS.timestamp]: timestamp,
      [SIGNATURE_HEADERS.signature]: `v1,${signature}`,
    },
    body: rawBody,
  });
}

/** Resend's receiving API and the signed download host, faked. */
function fakeResend(files: Record<string, string> = { "att-woven": WOVEN_CSV, "att-plan": LABOR_PLAN_CSV }, listStatus = 200) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === `https://api.resend.com/emails/receiving/${EMAIL_ID}/attachments`) {
      if (listStatus !== 200) return new Response("upstream says no", { status: listStatus });
      return Response.json({
        data: ATTACHMENTS.map((entry) => ({ ...entry, download_url: `https://downloads.invented.example/${entry.id}?sig=abc` })),
      });
    }
    const match = /^https:\/\/downloads\.invented\.example\/([^?]+)/.exec(url);
    if (match && files[match[1]] !== undefined) return new Response(files[match[1]]);
    return new Response("not found", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.stubEnv(WEBHOOK_SECRET_ENV, SECRET);
  vi.stubEnv(RESEND_API_KEY_ENV, API_KEY);
  vi.stubEnv(APPROVED_SENDERS_ENV, `someone.else@example.com, ${SENDER.toUpperCase()}`);
  vi.stubEnv(SUPABASE_URL_ENV, "https://invented.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_invented");
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false");
  saveImport.mockReset();
  saveImport.mockImplementation(async (parsed: { kind: string }) => ({
    stored: parsed.kind === "woven_labor_plan" ? "labor_plan_weeks" : "schedule_days",
    replaced: false,
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/reporting/inbound-email: the signature comes first", () => {
  it("a forged signature is refused with 401 and reaches no network and no database", async () => {
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload(), { secret: "whsec_d3JvbmctaW52ZW50ZWQta2V5" }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ status: "unauthorized", code: "invalid_signature", reason: "Invalid signature." });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(saveImport).not.toHaveBeenCalled();
  });

  it("an unsigned request is refused the same way", async () => {
    const fetchMock = fakeResend();
    const response = await POST(new Request("https://bubbles.example/api/reporting/inbound-email", { method: "POST", body: JSON.stringify(payload()) }));
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a replayed delivery (timestamp older than five minutes) is refused", async () => {
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload(), { timestamp: Math.floor(Date.now() / 1000) - 600 }));
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("with no webhook secret configured the endpoint is closed (503), naming the variable and no value", async () => {
    vi.stubEnv(WEBHOOK_SECRET_ENV, "");
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload()));
    expect(response.status).toBe(503);
    expect((await response.json()).reason).toContain(WEBHOOK_SECRET_ENV);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/reporting/inbound-email: only an approved sender's email is imported", () => {
  it("a sender not on the list is acknowledged (200, ignored), nothing fetched or saved, and the list is not named", async () => {
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload({ from: "Colleague <colleague@example.com>" })));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ status: "ignored", code: "sender_not_approved" });
    expect(JSON.stringify(body)).not.toContain("someone.else");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(saveImport).not.toHaveBeenCalled();
  });

  it("an approved address hidden in the display name does not pass: the angle-bracket address decides", async () => {
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload({ from: `${SENDER} <intruder@example.com>` })));
    expect(await response.json()).toMatchObject({ status: "ignored", code: "sender_not_approved" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("with no approved sender list, nobody is admitted", async () => {
    vi.stubEnv(APPROVED_SENDERS_ENV, "");
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload()));
    expect(await response.json()).toMatchObject({ status: "ignored", code: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("other Resend events are acknowledged and dropped", async () => {
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload({ type: "email.delivered" })));
    expect(await response.json()).toMatchObject({ status: "ignored", code: "event_not_handled", receivedEvent: "email.delivered" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("an email whose attachments are only a logo and a PDF is acknowledged without calling Resend", async () => {
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload({ attachments: ATTACHMENTS.slice(0, 2) })));
    expect(await response.json()).toMatchObject({ status: "ignored", code: "no_report_attachment" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/reporting/inbound-email: each attachment goes through the Store Performance import", () => {
  it("parses each .csv with parseImportFile and saves it with saveImport; the logo and PDF are never downloaded", async () => {
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload()));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("processed");
    expect(body.results).toEqual([
      expect.objectContaining({ fileName: "Woven hours.csv", ok: true, replaced: false, summary: expect.objectContaining({ kind: "woven_schedule" }) }),
      expect.objectContaining({ fileName: "labor plan.csv", ok: true, summary: expect.objectContaining({ kind: "woven_labor_plan" }) }),
    ]);

    expect(saveImport).toHaveBeenCalledTimes(2);
    const [wovenPayload, wovenSource] = saveImport.mock.calls[0];
    expect(wovenPayload).toMatchObject({ kind: "woven_schedule" });
    expect(wovenPayload.days.map((day: { storeId: string; date: string }) => [day.storeId, day.date])).toEqual([
      ["loc-66", "2026-12-08"],
      ["loc-66", "2026-12-09"],
    ]);
    expect(wovenSource).toEqual({ fileName: "Woven hours.csv", sha256: expect.stringMatching(/^[0-9a-f]{64}$/), by: `Email from ${SENDER}` });
    expect(saveImport.mock.calls[1][0]).toMatchObject({ kind: "woven_labor_plan" });

    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.some((url) => url.includes("att-logo") || url.includes("att-cover"))).toBe(false);
    // The API key goes to api.resend.com and never to the signed download host.
    for (const [url, init] of fetchMock.mock.calls as unknown as [string, RequestInit | undefined][]) {
      const auth = new Headers(init?.headers).get("authorization");
      if (String(url).startsWith("https://api.resend.com/")) expect(auth).toBe(`Bearer ${API_KEY}`);
      else expect(auth).toBeNull();
    }
  });

  it("a file the import does not recognise is reported with the import's own reason; the other file still imports", async () => {
    fakeResend({ "att-woven": "name,colour\nsoap,blue", "att-plan": LABOR_PLAN_CSV });
    const response = await POST(await signedRequest(payload()));
    expect(response.status).toBe(200);
    const { results } = await response.json();
    expect(results[0]).toMatchObject({ fileName: "Woven hours.csv", ok: false });
    expect(results[0].error).toMatch(/is not an Excel workbook.*Nothing was imported from it\.$/);
    expect(results[1]).toMatchObject({ fileName: "labor plan.csv", ok: true });
    expect(saveImport).toHaveBeenCalledTimes(1);
  });

  it("a Resend failure listing the attachments answers 500, so Resend retries, without echoing the upstream body", async () => {
    fakeResend(undefined, 502);
    const response = await POST(await signedRequest(payload()));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toMatchObject({ status: "error", code: "intake_failed" });
    expect(JSON.stringify(body)).not.toContain("upstream says no");
    expect(saveImport).not.toHaveBeenCalled();
  });

  it("a database failure saving a file answers 500 so the delivery is retried", async () => {
    fakeResend();
    saveImport.mockRejectedValueOnce(new StorePerformanceStoreError("The Woven days could not be saved: duplicate key xyz", "failed"));
    const response = await POST(await signedRequest(payload()));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("duplicate key");
  });

  it("is closed (503) before any Resend call when the Resend API key is missing", async () => {
    vi.stubEnv(RESEND_API_KEY_ENV, "");
    const fetchMock = fakeResend();
    const response = await POST(await signedRequest(payload()));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "api_key_missing" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/reporting/inbound-email: readiness", () => {
  it("says whether each variable is set and never a value or a sender", async () => {
    const body = await (await GET()).json();
    expect(body.configured).toMatchObject({ [WEBHOOK_SECRET_ENV]: true, [RESEND_API_KEY_ENV]: true, [APPROVED_SENDERS_ENV]: true });
    const text = JSON.stringify(body);
    for (const secret of [SECRET, API_KEY, SENDER, "sb_secret_invented"]) expect(text).not.toContain(secret);
  });
});
