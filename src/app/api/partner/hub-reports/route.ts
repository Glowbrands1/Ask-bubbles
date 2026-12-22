import { NextResponse } from "next/server";

import { readStorePerformance } from "@/lib/ai/agent-loop/data-tools";
import { businessToday } from "@/lib/business-date";
import { HUB_REVIEWS_HEADERS, verifyHubReviewsRequest } from "@/lib/partner/hub-reviews-signature";
import type { AccessScope } from "@/types";

/**
 * POST /api/partner/hub-reports — the Leadership Hub's assistant reads this app's Reports > Store Performance (16 Dec 2026).
 *
 * The owner: "bubble ai meeting etc all bubble ai and leadership hub ai to be able to read bubble reporting all of it".
 * The Hub's SERVER signs each request with the same secret and signature as `/api/partner/hub-reviews`
 * (HUB_REVIEWS_SECRET, `lib/partner/hub-reviews-signature.ts`), so no new setting is needed. The Hub decides which of its
 * people may ask (Hub admins only: the owner, "admin only for financials") before it signs anything.
 *
 * The body must name `report: "store-performance"`: a signed Google reviews body (which has no `report`) is refused here,
 * so a request signed for one route cannot be replayed to read the other.
 *
 * The answer is exactly what the chat's read_store_performance returns (`readStorePerformance`) for an owner across
 * every store: sales, labor or production for the window asked, or the monthly inventory, plus the BCS nightly run's data status. Read only.
 * Fails closed: without HUB_REVIEWS_SECRET every request is 404; a bad signature is 401, with no detail.
 */
export const dynamic = "force-dynamic";

const MAX_BODY = 4_000;
const FIELD_MAX = 80;
const FIELDS = ["tab", "window", "week", "store", "district", "date"] as const;
const ALL_STORES: AccessScope = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] };

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.HUB_REVIEWS_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const body = await request.text();
  if (body.length > MAX_BODY) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const signed = verifyHubReviewsRequest({
    secret,
    caller: request.headers.get(HUB_REVIEWS_HEADERS.caller),
    timestamp: request.headers.get(HUB_REVIEWS_HEADERS.timestamp),
    signature: request.headers.get(HUB_REVIEWS_HEADERS.signature),
    body,
    now: Date.now(),
  });
  if (!signed) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let parsed: Record<string, unknown>;
  try {
    const value = JSON.parse(body) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    parsed = value as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (parsed.report !== "store-performance") return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const input: Record<string, string> = {};
  for (const field of FIELDS) {
    const v = parsed[field];
    if (typeof v === "string" && v.trim()) input[field] = v.trim().slice(0, FIELD_MAX);
  }
  const question = typeof parsed.question === "string" ? parsed.question.slice(0, 500) : "";

  try {
    const result = await readStorePerformance(
      { actor: { role: "owner", scope: ALL_STORES, verified: true }, question, scopeId: "", today: businessToday() },
      input,
    );
    return NextResponse.json({ app: "Ask Bubbles", result }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
