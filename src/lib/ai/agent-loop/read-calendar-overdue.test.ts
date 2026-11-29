import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { DEFAULT_DATA_TOOL_DEPS, readCalendar, type DataToolDeps } from "./data-tools";

/*
 * Silent-failure audit (29 Nov 2026; the morning's item 24): "read_calendar drops overdue items. The window still starts
 * at context.today, so overdue follow-ups and HR approvals before today never reach the model, and the model isn't
 * told." Invented people and stores.
 */
const GLOBAL = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] } as never;
const ctx = { actor: { role: "admin" as never, scope: GLOBAL, subject: "user-1", verified: true, email: "admin@example.test" }, question: "what's on my calendar this week?", scopeId: "s", today: "2026-11-29" };
const OVERDUE = { id: "bubbles:follow-up:f-1", source: "ask-bubbles", kind: "form-follow-up", title: "Ines Corwell · Coaching Form", date: "2026-11-20", status: "overdue", href: "/forms" };
const DONE_EARLIER = { id: "bubbles:google-reviews:1:2026-11-23", source: "ask-bubbles", kind: "google-reviews", title: "Check Google Reviews: every store", date: "2026-11-23", href: "/reports" };
const TODAY = { id: "bubbles:reminder:r-1", source: "ask-bubbles", kind: "reminder", title: "Order bags", date: "2026-11-30", href: "/calendar" };

function deps(earlier: () => Promise<unknown>) {
  const calls: { from: string; to: string }[] = [];
  const loadCalendar = vi.fn(async (input: { from: string; to: string }) => {
    calls.push({ from: input.from, to: input.to });
    if (input.from === "2026-11-29") return { from: input.from, to: input.to, events: [TODAY], notes: [] };
    return earlier();
  });
  return { deps: { ...DEFAULT_DATA_TOOL_DEPS, loadCalendar } as unknown as DataToolDeps, calls };
}

describe("read_calendar: overdue items due before the range", () => {
  it("are read and returned as overdue_before_range, and the note says to say them", async () => {
    const { deps: d, calls } = deps(async () => ({ from: "", to: "", events: [OVERDUE, DONE_EARLIER], notes: [] }));
    const result = (await readCalendar(ctx, {}, d)) as Record<string, unknown>;
    expect(calls).toEqual([{ from: "2026-11-29", to: "2026-12-12" }, { from: "2026-09-28", to: "2026-11-28" }]);
    expect(result.overdue_before_range).toEqual([expect.objectContaining({ date: "2026-11-20", what: "form-follow-up", title: "Ines Corwell · Coaching Form", status: "overdue" })]);
    expect(String(result.note)).toContain("overdue_before_range");
  });

  it("a failed read of them is said in not_loaded, never left out silently", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps: d } = deps(async () => {
      throw new Error("down");
    });
    const result = (await readCalendar(ctx, {}, d)) as Record<string, unknown>;
    expect(result.not_loaded).toEqual(["overdue items due before 2026-11-29"]);
    expect(result.overdue_before_range).toBeUndefined();
    expect((result.events as unknown[]).length).toBe(1);
  });

  it("control: a range that does not hold today reads only that range, exactly as before", async () => {
    const { deps: d, calls } = deps(async () => ({ from: "", to: "", events: [OVERDUE], notes: [] }));
    const result = (await readCalendar(ctx, { from: "2026-12-07", to: "2026-12-13" }, d)) as Record<string, unknown>;
    expect(calls).toEqual([{ from: "2026-12-07", to: "2026-12-13" }]);
    expect(result.overdue_before_range).toBeUndefined();
    expect(result.not_loaded).toBeUndefined();
  });
});
