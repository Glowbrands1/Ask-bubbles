import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccessScope } from "@/types";

/**
 * Madeline, 25 Dec 2026: "Marissa and I need to be able to manage users and districts ourselves ... Assign and change their
 * district, stores and teams"; 28 Dec: only data moving forward, and nothing changes in Woven. People are invented.
 */
type Row = Record<string, string | null>;
const db = vi.hoisted(() => ({ today: "2026-12-10", rows: [] as Record<string, string | null>[], fail: false, missing: false, accountReads: 0, accountFails: false, account: null as { email: string; display_name: string } | null }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/config/server-env", async (original) => ({ ...(await original<object>()), supabaseSecretKeyConfigured: () => true }));
vi.mock("@/lib/business-date", async (original) => ({ ...(await original<object>()), businessToday: () => db.today }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      const lists: Record<string, unknown[]> = {
        employee_access_preview: [{ employee_id: "e1", mapped_primary_location_id: "loc-66" }],
        employee_location_affiliations: [{ woven_location_id: "w1", expires_on: null }],
        woven_location_map: [{ location_id: "loc-67" }],
      };
      const answer = () => {
        if (table !== "district_changes") return { data: lists[table] ?? [], error: null };
        if (db.missing) return { data: null, error: { code: "PGRST205" } };
        return db.fail ? { data: null, error: { code: "08006" } } : { data: db.rows.filter((r) => !r.cancelled_at), error: null };
      };
      const builder = {
        select: () => builder, eq: () => builder, in: () => builder, is: () => builder, order: () => builder,
        limit: async () => answer(),
        maybeSingle: async () => {
          if (table !== "app_users") return { data: null, error: null };
          db.accountReads += 1;
          return db.accountFails ? { data: null, error: { message: "down" } } : { data: db.account, error: null };
        },
        then: (done: (value: unknown) => void) => done(answer()),
      };
      return builder;
    },
    rpc: async (name: string, args: { p_changes: Row[]; p_id: string; p_today: string; p_by: string }) => {
      if (name === "save_district_changes") {
        for (const c of args.p_changes) db.rows.push({ ...c, id: `c${db.rows.length + 1}`, created_at: `2026-12-01T00:00:${String(db.rows.length).padStart(2, "0")}Z`, created_by: args.p_by, cancelled_at: null });
        return { data: null, error: null };
      }
      const row = db.rows.find((r) => r.id === args.p_id && !r.cancelled_at && r.effective! > args.p_today);
      if (row) row.cancelled_at = "x";
      return { data: !!row, error: null };
    },
  }),
}));

const { COMPANY_DISTRICTS, COMPANY_LOCATIONS, locationById, locationIdsInArea } = await import("@/lib/locations");
const { changeDistricts, districtBoard } = await import("./hub.server");
const { isManager } = await import("./changes");
const { ensureDistrictsLoaded, __resetDistrictStore } = await import("./store");
const { resolveFormsVisibility } = await import("@/lib/forms/forms-visibility");
const { decidePositionChanges } = await import("@/lib/admin/position-sync");
const { buildStorePerformanceView } = await import("@/lib/reporting/store-performance/view");
const { syntheticSources } = await import("@/lib/reporting/store-performance/synthetic-fixture");

const CONFIGURED = JSON.stringify([COMPANY_LOCATIONS, COMPANY_DISTRICTS]);
const GLOBAL: AccessScope = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] };
const user = (id: string, displayName: string, role = "district_manager") => ({ id, email: `${displayName.replace(" ", ".")}@example.com`.toLowerCase(), displayName, role, status: "active", scope: GLOBAL }) as never;
const USERS = [user("quill", "Quill Marlowe"), user("tess", "Tess Orwell"), user("gm", "Dale Rivers", "location_manager")];
const ACTOR = { id: "a", email: "admin@example.com", role: "admin", scope: GLOBAL } as never;
const move = (locationIds: string[], district: string, effective: string, managerId: string | null = null) => changeDistricts({ action: "district_move", locationIds, district, effective, managerId }, ACTOR, USERS);
const on = async (day: string) => {
  db.today = day;
  __resetDistrictStore();
  await ensureDistrictsLoaded();
};
const formsOf = async (name: string, scope = GLOBAL) => {
  db.account = { email: "x@example.com", display_name: name };
  const seen = await resolveFormsVisibility({ subject: "u1", role: "district_manager", scope });
  return [seen.primaryAreaId, ...seen.alsoCoversAreaIds].sort();
};
/** The report's stores and districts: its files are of 12 December 2026, and list 264 and 67 in District A, 66 in District B. */
const report = (requested: object = {}) => Object.fromEntries(buildStorePerformanceView(syntheticSources(), requested, null).storeChoices.map((s) => [s.id, s.district]));

beforeEach(() => {
  Object.assign(db, { today: "2026-12-10", rows: [], fail: false, missing: false, accountReads: 0, accountFails: false });
  __resetDistrictStore();
});
afterEach(() => __resetDistrictStore());

describe("Assign and change their district", () => {
  it("nothing saved, or no table yet: exactly the configured stores, and the report's own districts", async () => {
    db.missing = true;
    await on("2026-12-10");
    expect(JSON.stringify([COMPANY_LOCATIONS, COMPANY_DISTRICTS])).toBe(CONFIGURED);
    expect(await districtBoard()).toBeNull();
    expect(report()).toMatchObject({ "loc-264": "District A", "loc-66": "District B" });
    expect(await formsOf("Quill Marlowe")).toEqual(["loc-66", "loc-67"]);
    expect(db.accountReads).toBe(0);
  });

  it("stores go into a district from its first day, with who runs it", async () => {
    await move(["loc-219", "loc-225"], "Eastern", "2026-12-15", "quill");
    expect(locationById("loc-219")!.districtName).toBeNull();
    await on("2026-12-15");
    expect(locationById("loc-219")).toMatchObject({ districtId: "dist-eastern", districtName: "Eastern" });
    expect(locationIdsInArea("dist-eastern")).toEqual(["loc-219", "loc-225"]);
    const board = (await districtBoard())!;
    expect(board.districts).toEqual([{ name: "Eastern", manager: "Quill Marlowe", locationIds: ["loc-219", "loc-225"] }]);
    expect(board.unassigned).toHaveLength(COMPANY_LOCATIONS.length - 2);
  });

  it("only data moving forward: the report follows from the first day, and an earlier one keeps its own district", async () => {
    await move(["loc-264"], "district b", "2026-12-08");
    await move(["loc-67"], "New Area", "2026-12-13");
    await on("2026-12-20");
    // The file's own spelling, so District B is one district; 67 moves the day after this report ends.
    expect(report()).toMatchObject({ "loc-264": "District B", "loc-67": "District A" });
    expect(report({ window: "week", week: "2026-11-30" })["loc-264"]).toBe("District A");
  });

  it("a change that has not started can be cancelled; one that has cannot; a failed read keeps what was in force", async () => {
    await move(["loc-66"], "Eastern", "2026-12-01");
    await move(["loc-67"], "Eastern", "2026-12-20");
    await changeDistricts({ action: "district_cancel", id: "c2" }, ACTOR, USERS);
    await expect(changeDistricts({ action: "district_cancel", id: "c1" }, ACTOR, USERS)).rejects.toThrow("already started");
    db.fail = true;
    await ensureDistrictsLoaded(Date.now() + 60_000);
    expect(locationById("loc-66")!.districtName).toBe("Eastern");
    await expect(move(["loc-67"], "Eastern", "2026-12-20")).rejects.toThrow();
  });
});

describe("override what is not right in Woven", () => {
  it("who runs a district sees its stores' forms, and not the ones they handed over though Woven lists them", async () => {
    await move(["loc-67", "loc-236"], "Eastern", "2026-12-01", "quill");
    expect(await formsOf("Quill Marlowe")).toEqual(["loc-236", "loc-66", "loc-67"]);
    await changeDistricts({ action: "district_manager", district: "Eastern", managerId: "tess", effective: "2026-12-10" }, ACTOR, USERS);
    // Woven lists 66 and 67 for whoever this is.
    expect(await formsOf("Quill Marlowe")).toEqual(["loc-66"]);
    expect(await formsOf("Tess Orwell")).toEqual(["loc-236", "loc-66", "loc-67"]);
    db.accountFails = true;
    expect(await formsOf("Tess Orwell")).toEqual(["loc-66"]);
  });

  it("an account set to a district reads that district's stores", async () => {
    await move(["loc-338"], "Eastern", "2026-12-01");
    expect(await formsOf("Nobody Known", { level: "district", primaryAreaId: "dist-eastern", alsoCoversAreaIds: [] })).toContain("loc-338");
  });

  it("the nightly Woven sync leaves an account set by hand alone, and still changes the others", () => {
    const row = (appUserId: string) => ({ externalEmployeeId: appUserId, employeeName: "N", wovenStatus: "active", proposedRole: "location_manager", proposedPrimaryAreaId: "loc-66", account: { appUserId, via: "link", management: "woven_linked", isProtected: false, status: "active", role: "district_manager", scopeLevel: "global", primaryAreaId: null } }) as never;
    const { changes, skipped } = decidePositionChanges([row("hand"), row("other")], new Map(), new Set(["hand"]));
    expect(changes.map((c) => c.appUserId)).toEqual(["other"]);
    expect(skipped).toEqual([{ appUserId: "hand", reason: "set_by_hand" }]);
  });
});

describe("who a district's manager is", () => {
  it("whole names only: a name inside another name is someone else", () => {
    expect(isManager("Smith, Ann", "joann.smithson@example.com", "Joann Smithson")).toBe(false);
    expect(isManager("Smith, Ann", "x@example.com", "Annette Smith")).toBe(false);
    for (const [email, name] of [["Ann.Smith@example.com", "Ann"], ["annsmith@example.com", null], ["x@example.com", "Ann Lee Smith"], ["ann.smith2@example.com", null]] as const) expect(isManager("Smith, Ann", email, name)).toBe(true);
    expect(isManager("O'Neil-Ray, Ann", "x@example.com", "Ann ONeil Ray")).toBe(true);
  });

  it("two accounts with one name: neither is given the district", async () => {
    const twice = [...USERS, user("quill2", "Quill Marlowe")];
    const district = "District";
    await expect(changeDistricts({ action: "district_manager", district, managerId: "quill", effective: db.today }, ACTOR, twice)).rejects.toThrow("also named Quill Marlowe");
    expect(db.rows).toEqual([]);
  });
});
