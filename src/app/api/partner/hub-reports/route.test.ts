import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HUB_REVIEWS_HEADERS, signHubReviewsRequest } from "@/lib/partner/hub-reviews-signature";

/**
 * The owner, 16 Dec 2026: "bubble ai meeting etc all bubble ai and leadership hub ai to be able to read bubble reporting
 * all of it". The Hub's server reads Reports > Store Performance through a signed, read-only route; nobody else can.
 */
const calls = vi.hoisted(() => ({ reads: [] as unknown[][] }));
vi.mock("@/lib/ai/agent-loop/data-tools", () => ({
  readStorePerformance: async (context: unknown, input: unknown) => {
    calls.reads.push([context, input]);
    return { source: "Reports > Store Performance", window: "Period to date", stores: [{ store: "Bellevue", net_sales: "$12,345" }] };
  },
}));

import { POST } from "./route";

const SECRET = "hub-reviews-secret-0123456789abcdef0123";

function request(body: string, headers: Partial<Record<keyof typeof HUB_REVIEWS_HEADERS, string>> = {}, at = Date.now()): Request {
  const timestamp = headers.timestamp ?? String(at);
  return new Request("https://askbubbles.test/api/partner/hub-reports", {
    method: "POST",
    body,
    headers: {
      [HUB_REVIEWS_HEADERS.caller]: headers.caller ?? "leadership-hub",
      [HUB_REVIEWS_HEADERS.timestamp]: timestamp,
      [HUB_REVIEWS_HEADERS.signature]: headers.signature ?? signHubReviewsRequest(SECRET, headers.caller ?? "leadership-hub", timestamp, body),
    },
  });
}

beforeEach(() => {
  process.env.HUB_REVIEWS_SECRET = SECRET;
});
afterEach(() => {
  delete process.env.HUB_REVIEWS_SECRET;
  calls.reads.length = 0;
});

describe("the Leadership Hub reads this app's Store Performance report", () => {
  it("a signed request gets the chat's read_store_performance, as an owner over every store, with the tab and window asked", async () => {
    const res = await POST(request(JSON.stringify({ report: "store-performance", tab: "labor", window: "wtd", store: "Bellevue", nonce: "a" })));
    expect(res.status).toBe(200);
    const json = (await res.json()) as { app: string; result: Record<string, unknown> };
    expect(json.app).toBe("Ask Bubbles");
    expect(JSON.stringify(json.result)).toContain("$12,345");
    const [context, input] = calls.reads[0] as [{ actor: { role: string; scope: { level: string } } }, Record<string, unknown>];
    expect(context.actor.role).toBe("owner");
    expect(context.actor.scope.level).toBe("global");
    expect(input).toEqual({ tab: "labor", window: "wtd", store: "Bellevue" });
  });

  it("does not exist without the secret", async () => {
    delete process.env.HUB_REVIEWS_SECRET;
    expect((await POST(request(JSON.stringify({ report: "store-performance" })))).status).toBe(404);
    expect(calls.reads).toHaveLength(0);
  });

  it("refuses a signed Google reviews body (no report named), so a reviews request cannot be replayed here", async () => {
    expect((await POST(request(JSON.stringify({ question: "L3, L6 and YTD", nonce: "n" })))).status).toBe(400);
    expect(calls.reads).toHaveLength(0);
  });

  it("refuses a wrong signature, another caller or an old request, and reads nothing", async () => {
    const body = JSON.stringify({ report: "store-performance", nonce: "b" });
    expect((await POST(request(body, { signature: "0".repeat(64) }))).status).toBe(401);
    expect((await POST(request(body, { caller: "someone-else" }))).status).toBe(401);
    expect((await POST(request(body, {}, Date.now() - 10 * 60_000))).status).toBe(401);
    expect(calls.reads).toHaveLength(0);
  });
});
