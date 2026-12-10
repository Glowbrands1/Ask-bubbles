import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { AccessScope } from "@/types";

import { nonStoreEmployeeNoLocationEnabled, rosterStoreScopedEnabled } from "@/lib/config/chat-quality-flags";

import { noteAccountNames } from "./account-names";
import { isServiceAccountName, type RosterEmployee } from "./employee-match";
import { authorizedLocationIds } from "./location-scope";
import { locationById } from "@/lib/locations";
import { isNonPersonWovenId } from "./roster-non-person";

/**
 * Directory ids the grounded path already chose. Unset, the scoped roster
 * is the one `loadScopedRoster` already returned. An empty set does not filter.
 */
const rosterLimit = new AsyncLocalStorage<ReadonlySet<string>>();

/**
 * The roster cut to the turn's `withRosterLimit`, when one is set. Exported so the replay pack's roster stand-in applies
 * the same limit production's `loadScopedRoster` does (a choice between two same-named people is carried this way).
 */
export function withinRosterLimit<T extends { readonly id: string }>(roster: readonly T[]): T[] {
  // ACCOUNT_TYPOS_FIXED_ENABLED (QA's #772 bar): every roster name is kept from the account's spelling (`account-names.ts`).
  noteAccountNames(roster as readonly { readonly firstName?: string | null; readonly lastName?: string | null }[]);
  const limit = rosterLimit.getStore();
  if (!limit || limit.size === 0) return [...roster];
  return roster.filter((person) => limit.has(person.id));
}

export function withRosterLimit<T>(ids: readonly string[] | null, run: () => T): T {
  if (!ids || ids.length === 0) return rosterLimit.run(new Set(), run);
  return rosterLimit.run(new Set(ids), run);
}

/**
 * ============================================================================
 * THE EMPLOYEES A FORM-FILER MAY NAME — FROM THE WOVEN DIRECTORY, IN SCOPE
 * ============================================================================
 *
 * READ-ONLY USE OF THE PHASE-ONE DIRECTORY. `employee_access_directory` is the
 * observe-only Woven sync (docs/woven-employee-sync.md). Nothing here writes to
 * it, and nothing here grants access: it is read to check a SPELLING and to
 * learn which location an employee works at, after the actor's own scope has
 * already decided which locations they may file against.
 *
 * SCOPE IS APPLIED HERE, BEFORE ANY NAME LEAVES THE SERVER:
 *
 *   location     employees with an active, person-mapped affiliation at one of the
 *             actor's own locations. Nobody else is ever a candidate.
 *   global    every active employee — a global scope excludes no location.
 *   district  employees at the locations the area contains, resolved through
 *   region    the location roster (`authorizedLocationIds`). An area the roster
 *             does not know resolves to no location, so to NOBODY — and an
 *             empty roster means the typed name is used as typed.
 *   demo      NOBODY. A demo actor has no verified scope.
 *
 * FAILS TO "UNCHECKED", NEVER TO "EVERYONE". Any read error returns an empty
 * roster, and an empty roster changes nothing about the form: the name the
 * manager typed is used, as it always was.
 *
 * TERMINATED EMPLOYEES ARE LEFT OUT. A coaching form is about somebody on the
 * team today. `unknown` statuses stay in — the sync never reads `unknown` as
 * terminated, and neither does this.
 *
 * SHARED AND SERVICE ACCOUNTS ARE LEFT OUT. "Risk Management", "No Manager"
 * and "GlowBrands IT Support" are directory rows, not people; a row is left
 * out only when every word of its name is a department, role or system word.
 * See `isServiceAccountName`. The directory itself is never changed.
 */

export interface DirectoryRosterRow {
  readonly id: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly preferredFirstName: string | null;
  readonly employmentStatus: string | null;
  readonly locationIds: readonly string[];
  readonly positionName?: string | null;
  readonly lastSyncedAt?: string | null;
  /** NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED: Woven's primary location for this person is no store (a corporate office). */
  readonly nonLocation?: boolean;
}

/** Restricts the directory to what this actor may see. Pure. */
export function scopeRoster(
  rows: readonly DirectoryRosterRow[],
  scope: AccessScope | null,
): RosterEmployee[] {
  if (!scope) return [];
  // Area scopes resolve through the location roster; an unknown area resolves to none.
  const allowed = scope.level === "global" ? null : new Set(authorizedLocationIds(scope));
  if (allowed && allowed.size === 0) return [];

  const roster: RosterEmployee[] = [];
  for (const row of rows) {
    if (row.employmentStatus === "terminated") continue;
    const first = row.firstName?.trim() ?? "";
    const last = row.lastName?.trim() ?? "";
    if (!first || !last) continue;
    // "Risk Management", "No Manager": a shared or service account, never a suggestion.
    if (isServiceAccountName(first, last)) continue;
    const locationIds = allowed ? row.locationIds.filter((id) => allowed.has(id)) : [...row.locationIds];
    if (allowed && locationIds.length === 0) continue;
    roster.push({
      id: row.id,
      firstName: first,
      lastName: last,
      preferredFirstName: row.preferredFirstName?.trim() || null,
      locationIds,
      positionName: row.positionName?.trim() || null,
      employmentStatus: row.employmentStatus,
      lastSyncedAt: row.lastSyncedAt ?? null,
      ...(row.nonLocation ? { nonLocation: true as const } : {}),
    });
  }
  return roster;
}

/**
 * The whole directory, joined to configured locations through the
 * person-reviewed location map, which stores the `loc-<code>` id directly.
 * Three small reads joined in memory.
 */
export async function readDirectoryRoster(): Promise<DirectoryRosterRow[]> {
  /*
   * Port from the sibling app's #1142 (QA's code audit, item 18): every read is paged (`readAllPages`, ordered). The
   * service answers at most 1,000 rows per request whatever `.limit()` says, so a directory past that (terminated people
   * included) was cut short with no error. Throws on a read error, as before.
   */
  const [people, affiliations, map] = await wholeDirectory(
    "id, first_name, last_name, preferred_first_name, employment_status, position_name, last_synced_at",
  );

  const locationByWoven = new Map<string, string>();
  for (const row of map.data ?? []) {
    if (typeof row.location_id === "string" && row.location_id.startsWith("loc-")) {
      locationByWoven.set(String(row.woven_location_id), row.location_id);
    }
  }
  const locationsByEmployee = new Map<string, Set<string>>();
  for (const row of affiliations.data ?? []) {
    const location = locationByWoven.get(String(row.woven_location_id));
    if (!location) continue;
    const key = String(row.employee_id);
    if (!locationsByEmployee.has(key)) locationsByEmployee.set(key, new Set());
    locationsByEmployee.get(key)!.add(location);
  }

  return (people.data ?? []).map((row) => ({
    id: String(row.id),
    firstName: (row.first_name as string | null) ?? null,
    lastName: (row.last_name as string | null) ?? null,
    preferredFirstName: (row.preferred_first_name as string | null) ?? null,
    employmentStatus: (row.employment_status as string | null) ?? null,
    positionName: (row.position_name as string | null) ?? null,
    lastSyncedAt: (row.last_synced_at as string | null) ?? null,
    locationIds: [...(locationsByEmployee.get(String(row.id)) ?? [])].sort(),
  }));
}

/**
 * What a roster read could and could not establish. `unavailable` is a failed
 * read; `not_checked` is a scope that has no roster to read (preview mode, or an
 * area scope the location roster does not yet resolve). Neither is "nobody".
 */
export type ScopedRosterResult =
  | { status: "ok"; roster: RosterEmployee[] }
  | { status: "unavailable" }
  | { status: "not_checked"; reason: "no_scope" | "area_scope" };

export async function loadScopedRosterResult(scope: AccessScope | null): Promise<ScopedRosterResult> {
  if (!scope) return { status: "not_checked", reason: "no_scope" };
  /*
   * A DISTRICT OR REGION IS VERIFIED THROUGH THE STORES IT CONTAINS. The area
   * resolves through the registered roster (`authorizedLocationIds`), and
   * `scopeRoster` keeps only employees with an active, mapped assignment at one
   * of them — so a district manager is checked against their whole district,
   * not one store. An area the roster cannot resolve to any store stays
   * unchecked: failing closed, never open to every employee.
   */
  if (scope.level !== "global" && authorizedLocationIds(scope).length === 0) {
    return { status: "not_checked", reason: "area_scope" };
  }
  if (rosterStoreScopedEnabled()) {
    try {
      return { status: "ok", roster: (await readStoreRoster(scope)).map(rosterEmployeeOf) };
    } catch {
      return { status: "unavailable" };
    }
  }
  try {
    return { status: "ok", roster: scopeRoster(await readDirectoryRoster(), scope) };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * The scoped roster for one actor, or empty when it cannot be established.
 * Never throws: a directory outage must not stop a manager filing a form.
 */
export async function loadScopedRoster(scope: AccessScope | null): Promise<RosterEmployee[]> {
  const result = await loadScopedRosterResult(scope);
  const roster = result.status === "ok" ? result.roster : [];
  return withinRosterLimit(roster);
}

/** Roster row plus the Woven title and primary location the name check does not read. */
export interface DirectoryFact extends RosterEmployee {
  readonly title: string | null;
  readonly primaryLocationName: string | null;
  /**
   * The person's primary store as an id, when it is one of their stores in this read's scope (the agent loop's
   * "filed at the store Woven lists"); null otherwise. Matched by the primary location's name.
   */
  readonly primaryLocationId: string | null;
  /** NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED only: Woven's primary location id, to tell a non-store one (`withNonStorePeople`). */
  readonly primaryWovenLocationId?: string;
}

/** The location id, among `locationIds`, whose roster name is `primaryName` (case and spacing aside); else null. */
export function primaryLocationIdOf(locationIds: readonly string[], primaryName: string | null): string | null {
  const wanted = (primaryName ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!wanted) return null;
  return locationIds.find((id) => (locationById(id)?.name ?? "").trim().toLowerCase().replace(/\s+/g, " ") === wanted) ?? null;
}

/**
 * The same scoped roster, plus job title and primary location.
 *
 * Called only when grounded entities are on. A failed read returns an empty
 * list; the caller then uses `loadScopedRoster`.
 */
export async function readDirectoryFacts(scope: AccessScope | null): Promise<DirectoryFact[]> {
  if (!scope) return [];
  if (scope.level !== "global" && authorizedLocationIds(scope).length === 0) return [];
  if (rosterStoreScopedEnabled()) {
    try {
      return await readStoreRoster(scope);
    } catch {
      return [];
    }
  }
  try {
    // Port from the sibling app's #1142: paged past the 1,000-row cap, as `readDirectoryRoster`. A read error is [].
    const [people, affiliations, map] = await wholeDirectory(
      "id, first_name, last_name, preferred_first_name, employment_status, position_name, primary_woven_location_id, primary_location_name",
    );

    const locationByWoven = new Map<string, string>();
    for (const row of map.data ?? []) {
      if (typeof row.location_id === "string" && row.location_id.startsWith("loc-")) {
        locationByWoven.set(String(row.woven_location_id), row.location_id);
      }
    }
    const locationsByEmployee = new Map<string, Set<string>>();
    for (const row of affiliations.data ?? []) {
      const location = locationByWoven.get(String(row.woven_location_id));
      if (!location) continue;
      const key = String(row.employee_id);
      if (!locationsByEmployee.has(key)) locationsByEmployee.set(key, new Set());
      locationsByEmployee.get(key)!.add(location);
    }

    const allowed = scope.level === "global" ? null : new Set(authorizedLocationIds(scope));
    const facts: DirectoryFact[] = [];
    for (const row of people.data ?? []) {
      const first = String(row.first_name ?? "").trim();
      const last = String(row.last_name ?? "").trim();
      if (!first || !last) continue;
      if (row.employment_status === "terminated") continue;
      if (isServiceAccountName(first, last)) continue;
      const primaryWoven = row.primary_woven_location_id ? String(row.primary_woven_location_id) : "";
      const primaryId = primaryWoven ? locationByWoven.get(primaryWoven) : undefined;
      const affiliated = [...(locationsByEmployee.get(String(row.id)) ?? [])];
      const locationIds = affiliated.length > 0 ? affiliated : primaryId ? [primaryId] : [];
      const inScope = allowed ? locationIds.filter((id) => allowed.has(id)) : locationIds;
      if (allowed && inScope.length === 0) continue;
      facts.push({
        id: String(row.id),
        firstName: first,
        lastName: last,
        preferredFirstName: String(row.preferred_first_name ?? "").trim() || null,
        locationIds: [...inScope].sort(),
        positionName: String(row.position_name ?? "").trim() || null,
        title: String(row.position_name ?? "").trim() || null,
        primaryLocationName: String(row.primary_location_name ?? "").trim() || null,
        primaryLocationId: primaryId && inScope.includes(primaryId) ? primaryId : primaryLocationIdOf(inScope, String(row.primary_location_name ?? "")),
      });
    }
    return facts;
  } catch {
    return [];
  }
}

/**
 * ============================================================================
 * ROSTER_STORE_SCOPED_ENABLED — ONLY THE MANAGER'S OWN STORES, NEVER THE WHOLE
 * DIRECTORY (master plan step 1, 3 Nov 2026; same mechanism in both apps)
 * ============================================================================
 *
 * The flag-off reads above load the whole directory (`.limit(5000)`,
 * `.limit(20000)`) and scope it in memory. The database answers at most 1,000
 * rows per request whatever the limit says, so a directory past that would be
 * cut short without an error — and every store's shared login ("Dodge
 * Account", an active "Team Member Full Time" to Woven) was a candidate name.
 *
 * READ FROM THE WOVEN-SYNCED TABLES, NEVER FROM WOVEN. The daily sync
 * (vercel.json, 11:17 UTC) keeps `employee_access_directory` and
 * `employee_location_affiliations` current; nothing here calls the Woven API.
 *
 *   1. the actor's stores (`authorizedLocationIds`; a global scope is every
 *      configured store) → their mapped Woven locations
 *   2. → the ACTIVE affiliations at those locations
 *   3. → those people, `employment_status = 'active'` only
 *   4. minus shared or service accounts by name (`isServiceAccountName`, as
 *      before) and the reviewed store logins by Woven id
 *      (`roster-non-person.ts`)
 *
 * Every read is paged with `.range()` and ordered, so no response can be cut
 * at the 1,000-row cap; one store is tens of rows. Throws on a read error: the
 * callers turn that into "unavailable" (never "nobody", never "everyone").
 */
export const ROSTER_PAGE_ROWS = 1000;
/** Ids per `.in()` filter, so a request URL stays short. */
const IN_CHUNK = 200;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Every row of one read, a page of `ROSTER_PAGE_ROWS` at a time. */
async function readAllPages<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += ROSTER_PAGE_ROWS) {
    const { data, error } = await page(from, from + ROSTER_PAGE_ROWS - 1);
    if (error) throw new Error("The employee directory could not be read.");
    rows.push(...(data ?? []));
    if ((data ?? []).length < ROSTER_PAGE_ROWS) return rows;
  }
}

/**
 * The whole directory, its active affiliations and the location map, each read in full, a page at a time (port from the
 * sibling app's #1142). Ordered by key so pages never overlap or skip. Throws on a read error.
 */
async function wholeDirectory(peopleColumns: string): Promise<[{ data: Row[] }, { data: Row[] }, { data: Row[] }]> {
  const supabase = getSupabaseAdmin();
  const [people, affiliations, map] = await Promise.all([
    readAllPages<Row>((from, to) =>
      // A select from a variable column list is typed as an error row; the rows are plain records.
      supabase.from("employee_access_directory").select(peopleColumns).order("id", { ascending: true }).range(from, to) as unknown as Page<Row>),
    readAllPages<Row>((from, to) =>
      supabase
        .from("employee_location_affiliations")
        .select("employee_id, woven_location_id")
        .eq("active", true)
        .order("employee_id", { ascending: true })
        .order("woven_location_id", { ascending: true })
        .range(from, to)),
    readAllPages<Row>((from, to) =>
      supabase.from("woven_location_map").select("woven_location_id, location_id").eq("status", "mapped").order("woven_location_id", { ascending: true }).range(from, to)),
  ]);
  return [{ data: people }, { data: affiliations }, { data: map }];
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}

type Row = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());

/** The active people at the actor's own stores, with title and primary store. */
export async function readStoreRoster(scope: AccessScope | null): Promise<DirectoryFact[]> {
  const facts = await readLocationRoster(scope);
  return nonStoreEmployeeNoLocationEnabled() && scope ? withNonStorePeople(scope, facts) : facts;
}

async function readLocationRoster(scope: AccessScope | null): Promise<DirectoryFact[]> {
  if (!scope) return [];
  const stores = authorizedLocationIds(scope);
  if (stores.length === 0) return [];
  const supabase = getSupabaseAdmin();

  const map = await readAllPages<Row>((from, to) =>
    supabase
      .from("woven_location_map")
      .select("woven_location_id, location_id")
      .eq("status", "mapped")
      .in("location_id", stores)
      .order("woven_location_id", { ascending: true })
      .range(from, to),
  );
  const storeByWoven = new Map<string, string>();
  for (const row of map) {
    const location = text(row.location_id);
    if (location.startsWith("loc-") && stores.includes(location)) storeByWoven.set(text(row.woven_location_id), location);
  }
  if (storeByWoven.size === 0) return [];

  const affiliations: Row[] = [];
  for (const wovenIds of chunks([...storeByWoven.keys()], IN_CHUNK)) {
    affiliations.push(
      ...(await readAllPages<Row>((from, to) =>
        supabase
          .from("employee_location_affiliations")
          .select("employee_id, woven_location_id")
          .eq("active", true)
          .in("woven_location_id", wovenIds)
          // A unique order (employee, location), so no row is skipped or repeated between pages.
          .order("employee_id", { ascending: true })
          .order("woven_location_id", { ascending: true })
          .range(from, to),
      )),
    );
  }
  const storesByEmployee = new Map<string, Set<string>>();
  for (const row of affiliations) {
    const store = storeByWoven.get(text(row.woven_location_id));
    if (!store) continue;
    const key = text(row.employee_id);
    if (!storesByEmployee.has(key)) storesByEmployee.set(key, new Set());
    storesByEmployee.get(key)!.add(store);
  }
  if (storesByEmployee.size === 0) return [];

  const people: Row[] = [];
  /* NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED reads the primary location's id too (`withNonStorePeople`); off, the select is as before. */
  const columns: string = nonStoreEmployeeNoLocationEnabled()
    ? "id, external_employee_id, first_name, last_name, preferred_first_name, employment_status, position_name, last_synced_at, primary_location_name, primary_woven_location_id"
    : "id, external_employee_id, first_name, last_name, preferred_first_name, employment_status, position_name, last_synced_at, primary_location_name";
  for (const ids of chunks([...storesByEmployee.keys()], IN_CHUNK)) {
    people.push(
      ...(await readAllPages<Row>((from, to) =>
        // A select from a variable column list is typed as an error row; the rows are plain records.
        (supabase
          .from("employee_access_directory")
          .select(columns)
          .in("id", ids)
          .eq("employment_status", "active")
          .order("id", { ascending: true })
          .range(from, to) as unknown as Page<Row>),
      )),
    );
  }

  const facts: DirectoryFact[] = [];
  for (const row of people) {
    const first = text(row.first_name);
    const last = text(row.last_name);
    if (!first || !last) continue;
    if (row.employment_status !== "active") continue;
    if (isServiceAccountName(first, last)) continue;
    if (isNonPersonWovenId(text(row.external_employee_id))) continue;
    const position = text(row.position_name) || null;
    facts.push({
      id: text(row.id),
      firstName: first,
      lastName: last,
      preferredFirstName: text(row.preferred_first_name) || null,
      locationIds: [...(storesByEmployee.get(text(row.id)) ?? [])].sort(),
      positionName: position,
      employmentStatus: "active",
      lastSyncedAt: text(row.last_synced_at) || null,
      title: position,
      primaryLocationName: text(row.primary_location_name) || null,
      primaryLocationId: primaryLocationIdOf([...(storesByEmployee.get(text(row.id)) ?? [])], text(row.primary_location_name) || null),
      ...(nonStoreEmployeeNoLocationEnabled() && text(row.primary_woven_location_id) ? { primaryWovenLocationId: text(row.primary_woven_location_id) } : {}),
    });
  }
  return facts.sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName) || a.id.localeCompare(b.id));
}

/** A store-roster row as the name checks read it. */
function rosterEmployeeOf(fact: DirectoryFact): RosterEmployee {
  return {
    id: fact.id,
    firstName: fact.firstName,
    lastName: fact.lastName,
    preferredFirstName: fact.preferredFirstName,
    locationIds: fact.locationIds,
    positionName: fact.positionName ?? null,
    employmentStatus: fact.employmentStatus ?? "active",
    lastSyncedAt: fact.lastSyncedAt ?? null,
    ...(fact.nonLocation ? { nonLocation: true as const } : {}),
  };
}

/*
 * ============================================================================
 * PEOPLE WOVEN PLACES AT NO STORE (NON_STORE_EMPLOYEE_NO_LOCATION_ENABLED; port from the sibling app, Pau, 7 Dec 2026)
 * ============================================================================
 *
 * "A policy review for a non-store employee (corporate office) must not ask for a store." A Woven location a reviewer
 * marked `ignored` in `woven_location_map` is a deliberate non-store location (a corporate office). A person whose
 * PRIMARY location is one of those, or is named like one (Corporate, Home Office, Support Center), is marked
 * `nonLocation` on the staff list, so the agent loop's card files them with no store instead of asking which.
 *
 * A GLOBAL LOGIN ALSO SEES THE ONES WITH NO STORE AT ALL. The store roster above only reaches people affiliated with a
 * mapped store; for a global scope (which excludes nobody) the active people whose primary location is a non-store one
 * are added, with no stores. Any other scope is unchanged. Shared and service accounts are left out as above. Reads
 * only; a failed read leaves the roster as it was.
 */
const NON_STORE_LOCATION_NAME = /\b(?:corporate|home office|head office|support cent(?:er|re))\b/i;

/** Woven's primary location name reads as a non-store location (Corporate, Home Office, Support Center). */
export function namesNonStoreLocation(name: string | null | undefined): boolean {
  return typeof name === "string" && NON_STORE_LOCATION_NAME.test(name);
}

async function withNonStorePeople(scope: AccessScope, facts: DirectoryFact[]): Promise<DirectoryFact[]> {
  let ignored: Set<string>;
  try {
    const supabase = getSupabaseAdmin();
    const rows = await readAllPages<Row>((from, to) =>
      supabase.from("woven_location_map").select("woven_location_id").eq("status", "ignored").order("woven_location_id", { ascending: true }).range(from, to));
    ignored = new Set(rows.map((row) => text(row.woven_location_id)).filter(Boolean));
  } catch {
    ignored = new Set();
  }
  const extra: DirectoryFact[] = [];
  if (scope.level === "global" && ignored.size > 0) {
    try {
      const supabase = getSupabaseAdmin();
      const known = new Set(facts.map((fact) => fact.id));
      for (const wovenIds of chunks([...ignored], IN_CHUNK)) {
        const people = await readAllPages<Row>((from, to) =>
          supabase
            .from("employee_access_directory")
            .select("id, external_employee_id, first_name, last_name, preferred_first_name, employment_status, position_name, last_synced_at, primary_location_name, primary_woven_location_id")
            .in("primary_woven_location_id", wovenIds)
            .eq("employment_status", "active")
            .order("id", { ascending: true })
            .range(from, to));
        for (const row of people) {
          const first = text(row.first_name);
          const last = text(row.last_name);
          if (!first || !last || known.has(text(row.id))) continue;
          if (isServiceAccountName(first, last) || isNonPersonWovenId(text(row.external_employee_id))) continue;
          known.add(text(row.id));
          const position = text(row.position_name) || null;
          extra.push({
            id: text(row.id),
            firstName: first,
            lastName: last,
            preferredFirstName: text(row.preferred_first_name) || null,
            locationIds: [],
            positionName: position,
            employmentStatus: "active",
            lastSyncedAt: text(row.last_synced_at) || null,
            nonLocation: true,
            title: position,
            primaryLocationName: text(row.primary_location_name) || null,
            primaryLocationId: null,
          });
        }
      }
    } catch {
      /* The store roster stands as it was. */
    }
  }
  const marked = facts.map((fact) =>
    !fact.primaryLocationId && (namesNonStoreLocation(fact.primaryLocationName) || (fact.primaryWovenLocationId !== undefined && ignored.has(fact.primaryWovenLocationId)))
      ? { ...fact, nonLocation: true as const }
      : fact,
  );
  return [...marked, ...extra].sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName) || a.id.localeCompare(b.id));
}
