import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const read = vi.hoisted(() => ({ next: null as null | (() => Promise<unknown>) }));

vi.mock("@/lib/forms/employee-roster", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/forms/employee-roster")>();
  return { ...actual, loadScopedRosterResult: () => read.next!() };
});

import { readStaffList, STAFF_LIST_READ_BUDGET_MS, staffListUnavailable } from "./staff-list-read";

/*
 * The audit of 29 Nov 2026, item 5: the staff picker and "create this coaching form for everyone on my team" read the
 * roster outside the agent loop, so E1 (#1238) did not reach them. This is their read: an outage is a failed read, never
 * an empty roster. Invented people only.
 */
const SCOPE = { level: "location", primaryAreaId: "loc-264", alsoCoversAreaIds: [] } as never;
const PERSON = { id: "e-1", firstName: "Marnie", lastName: "Holloway", preferredFirstName: null, employmentStatus: "active", locationIds: ["loc-264"], positionName: null };

afterEach(() => {
  read.next = null;
  vi.useRealTimers();
});

describe("readStaffList", () => {
  it("a roster that loads is read, as loaded", async () => {
    read.next = async () => ({ status: "ok", roster: [PERSON] });
    expect(await readStaffList(SCOPE)).toEqual({ kind: "read", roster: [PERSON] });
  });

  it('"unavailable" (the reader caught an outage) is a failed read, not an empty roster', async () => {
    read.next = async () => ({ status: "unavailable" });
    expect(await readStaffList(SCOPE)).toEqual({ kind: "failed" });
  });

  it("a throw is a failed read", async () => {
    read.next = async () => {
      throw new Error("connection reset");
    };
    expect(await readStaffList(SCOPE)).toEqual({ kind: "failed" });
  });

  it("no answer within the budget is a failed read", async () => {
    vi.useFakeTimers();
    read.next = () => new Promise(() => undefined);
    const pending = readStaffList(SCOPE);
    await vi.advanceTimersByTimeAsync(STAFF_LIST_READ_BUDGET_MS + 10);
    expect(await pending).toEqual({ kind: "failed" });
  });

  it("a scope with no roster to read is read as empty, as before (never called an outage)", async () => {
    read.next = async () => ({ status: "not_checked", reason: "no_scope" });
    expect(await readStaffList(null)).toEqual({ kind: "read", roster: [] });
  });

  it("the words: couldn't be checked, right now, try again in a moment", () => {
    expect(staffListUnavailable("Omaha, NE (West Dodge Rd)")).toBe(
      "The staff list couldn't be checked right now, so I can't tell who is at **Omaha, NE (West Dodge Rd)**. Please try again in a moment.",
    );
  });
});
