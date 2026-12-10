import { describe, expect, it } from "vitest";

import { namesNonStoreLocation, scopeRoster } from "@/lib/forms/employee-roster";

import { saysNoLocation } from "./no-location";

/**
 * NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED (port from Ask Sunny; Pau, 7 Dec 2026): "A policy review for a non-store employee (corporate office)
 * must not ask for a store." The manager's statement and the staff list's marker; the card itself is held by the replay
 * case `dec7-agent-loop-non-store-policy-review-cases.ts`. Every person is invented.
 */
describe("the manager says the person works at no store", () => {
  it.each([
    "policy review for Morgan Vale, she works at the corporate office",
    "policy review for Morgan Vale, he's based at the home office",
    "Morgan Vale is a corporate employee, policy review please",
    "she doesn't work at a store",
    "policy review for Morgan Vale, not at a store",
  ])("%s", (words) => {
    expect(saysNoLocation(words, "store")).toBe(true);
  });

  it.each([
    "policy review for Morgan Vale, corporate called me about her",
    "coaching form for Morgan Vale on the corporate dress code",
    "policy review for Morgan Vale at West Dodge",
  ])("not a statement about where they work: %s", (words) => {
    expect(saysNoLocation(words, "store")).toBe(false);
  });
});

describe("the staff list carries Woven's non-store marker", () => {
  it("a global login's roster keeps a person with no store and the marker", () => {
    const roster = scopeRoster(
      [{ id: "e-morgan-vale", firstName: "Morgan", lastName: "Vale", preferredFirstName: null, employmentStatus: "active", locationIds: [], nonLocation: true }],
      { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] } as never,
    );
    expect(roster).toMatchObject([{ id: "e-morgan-vale", firstName: "Morgan", lastName: "Vale", locationIds: [], nonLocation: true }]);
  });

  it("a primary location named like a non-store one", () => {
    expect(namesNonStoreLocation("Corporate")).toBe(true);
    expect(namesNonStoreLocation("Home Office")).toBe(true);
    expect(namesNonStoreLocation("West Dodge")).toBe(false);
    expect(namesNonStoreLocation(null)).toBe(false);
  });
});
