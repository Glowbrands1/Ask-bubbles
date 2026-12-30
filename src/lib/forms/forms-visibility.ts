import "server-only";

import { businessToday } from "@/lib/business-date";
import { isManager } from "@/lib/districts/changes";
import { formerManagers } from "@/lib/districts/roster";
import { ensureDistrictsLoaded } from "@/lib/districts/store";
import { COMPANY_DISTRICTS, locationIdsInArea } from "@/lib/locations";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { canAccessAdminConsole } from "@/lib/permissions";
import { authorizedLocationIds } from "./location-scope";
import type { AccessScope, Role } from "@/types";

/**
 * ============================================================================
 * WHICH STORES' FORMS A PERSON MAY READ — DECIDED HERE, ONCE
 * ============================================================================
 *
 * THE DEFECT. Form Monitoring, the Overview queue and the rail's badge read
 * `form_instance_overview` with no store filter, so anybody holding
 * `view_form_monitoring` saw every store's HR forms. The API route narrowed by
 * the actor's stored scope, but that scope cannot be trusted for this: every
 * `app_users` row can carry `scope_level = 'global'` (all seven do), and a
 * manager with that value read the whole company.
 *
 * THE RULE, by role and role alone — the stored scope level is not consulted:
 *
 *   all stores   an administrator role, or an account with an unrevoked
 *                `forms_all_store_access` row of mode `all` (admin-managed, keyed
 *                to the account id; one District Manager and one Regional Manager). Independent of Woven
 *                verification.
 *   their stores everyone else, whatever their role: the stores on a `location`
 *                scope, PLUS every store Woven assigns them — the primary, and
 *                each active additional or unexpired temporary location that
 *                Woven's location map has resolved to a store (`mapped`). A
 *                manager covering several stores reads all of them (21 Oct
 *                2026); one covering one reads one.
 *   nothing      no resolvable store. Fails closed, never to "all".
 *
 * A row of mode `woven_affiliations` (#58, Amber: her home store plus her other
 * Woven stores) is what everybody now gets, so it grants nothing further; it is
 * still read, and it is still not all-store access.
 *
 * Every lookup failure resolves to LESS access: an unmapped or `ignored` Woven
 * location (Corporate) names no store, and a failed lookup adds nothing. This is
 * the VISIBILITY scope only: creating a form is still authorized against the
 * stored scope.
 */

const ALL_STORES: AccessScope = { level: "global", primaryAreaId: null, alsoCoversAreaIds: [] };
const NO_STORES: AccessScope = { level: "location", primaryAreaId: null, alsoCoversAreaIds: [] };

export interface VisibilityIdentity {
  subject: string;
  role: Role;
  scope: AccessScope;
}

/**
 * What an unrevoked designation row grants. `all` reads every store;
 * `woven_affiliations` reads the stores Woven lists for this person, which the
 * ordinary rule now reads for everyone. No row, a revoked row or a failed
 * lookup is `null` — which grants nothing.
 */
type Designation = "all" | "woven_affiliations" | null;

/**
 * A LOOKUP THAT FAILED, SAID (silent-failure audit, 29 Nov 2026). Each failure still resolves to less access, as above,
 * but is logged (`forms_visibility.read_failed`) and reported, so a page can say it couldn't load every store just now
 * rather than look like a store with no forms (`resolveFormsVisibilityChecked`).
 */
type Failed = (step: string, error: unknown) => void;
const ignoreFailure: Failed = () => {};

function visibilityReadFailed(step: string, error: unknown): void {
  const reason = error instanceof Error ? error.message : typeof (error as { message?: unknown } | null)?.message === "string" ? (error as { message: string }).message : String(error);
  console.error(JSON.stringify({ event: "forms_visibility.read_failed", level: "error", step, reason }));
}

async function designationOf(subject: string, failed: Failed = ignoreFailure): Promise<Designation> {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("forms_all_store_access")
      .select("visibility_mode")
      .eq("app_user_id", subject)
      .is("revoked_at", null)
      .maybeSingle();
    if (error) failed("designation", error);
    if (error || !data) return null;
    const mode = (data as { visibility_mode: unknown }).visibility_mode;
    return mode === "all" || mode === "woven_affiliations" ? mode : null;
  } catch (error) {
    failed("designation", error);
    return null;
  }
}

interface WovenPerson {
  employeeId: string | null;
  /** The primary store Woven maps to this account, as a location id. */
  homeStore: string | null;
}

/** The Woven employee behind this account, and the primary store it maps to. */
async function wovenPerson(subject: string, failed: Failed = ignoreFailure): Promise<WovenPerson | null> {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("employee_access_preview")
      .select("employee_id, mapped_primary_location_id")
      .eq("app_user_id", subject)
      .limit(2);
    if (error) failed("woven_person", error);
    if (error || !data || data.length !== 1) return null;
    const row = data[0] as { employee_id: unknown; mapped_primary_location_id: unknown };
    return {
      employeeId: typeof row.employee_id === "string" && row.employee_id.length > 0 ? row.employee_id : null,
      homeStore:
        typeof row.mapped_primary_location_id === "string" && row.mapped_primary_location_id.length > 0
          ? row.mapped_primary_location_id
          : null,
    };
  } catch (error) {
    failed("woven_person", error);
    return null;
  }
}

/**
 * The stores Woven lists for this employee: each ACTIVE affiliation, not past
 * its ExpiresOn (business day), that Woven's location map has resolved to a
 * company store. A location the map leaves `unmapped` or marks `ignored` (an
 * office, Corporate) contributes nothing, and any failure returns nothing, so
 * the reader keeps their home store. Reads Woven data already synced; writes
 * nothing.
 */
async function wovenAffiliatedStores(employeeId: string, failed: Failed = ignoreFailure): Promise<string[]> {
  try {
    const db = getSupabaseAdmin();
    const { data: affiliations, error: affiliationError } = await db
      .from("employee_location_affiliations")
      .select("woven_location_id, expires_on")
      .eq("employee_id", employeeId)
      .eq("active", true);
    if (affiliationError) failed("woven_affiliations", affiliationError);
    if (affiliationError || !affiliations) return [];
    const today = businessToday();
    const wovenIds = affiliations
      .filter((row) => {
        const expires = (row as { expires_on: string | null }).expires_on;
        return !expires || expires >= today;
      })
      .map((row) => (row as { woven_location_id: string }).woven_location_id);
    if (wovenIds.length === 0) return [];

    const { data: mapped, error: mapError } = await db
      .from("woven_location_map")
      .select("location_id")
      .eq("status", "mapped")
      .in("woven_location_id", wovenIds);
    if (mapError) failed("woven_location_map", mapError);
    if (mapError || !mapped) return [];
    return [
      ...new Set(
        mapped
          .map((row) => (row as { location_id: unknown }).location_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    ];
  } catch (error) {
    failed("woven_affiliations", error);
    return [];
  }
}

/** The scope this verified identity may READ forms under. */
export async function resolveFormsVisibility(identity: VisibilityIdentity): Promise<AccessScope> {
  return (await resolveFormsVisibilityChecked(identity)).scope;
}

/**
 * The same scope, and whether a lookup failed (`incomplete`): the scope is then narrower than it should be, and the
 * reader is told the list may be missing forms. Successful lookups give exactly the scope they always did.
 */
export async function resolveFormsVisibilityChecked(identity: VisibilityIdentity): Promise<{ scope: AccessScope; incomplete: boolean }> {
  let incomplete = false;
  const failed: Failed = (step, error) => {
    incomplete = true;
    visibilityReadFailed(step, error);
  };
  const scope = await resolveScope(identity, failed);
  return { scope, incomplete };
}

/**
 * The stores of the districts this District Manager runs, and the ones they ran and no longer do, as set on the
 * Leadership Hub's People page. Until a district has a manager nothing is read. When the account cannot be read, every
 * handed-over store is left out.
 */
async function districtStores(identity: VisibilityIdentity, failed: Failed): Promise<{ runs: string[]; handedOver: Set<string> }> {
  const former = formerManagers();
  if (identity.role !== "district_manager" || (former.length === 0 && !COMPANY_DISTRICTS.some((district) => district.manager))) return { runs: [], handedOver: new Set() };
  let email: string | null = null;
  let displayName: string | null = null;
  let read = false;
  try {
    const { data, error } = await getSupabaseAdmin().from("app_users").select("email, display_name").eq("id", identity.subject).maybeSingle();
    if (error) failed("app_users", error);
    else if (data) {
      ({ email, display_name: displayName } = data as { email: string | null; display_name: string | null });
      read = true;
    }
  } catch (error) {
    failed("app_users", error);
  }
  const mine = (manager: string | undefined) => isManager(manager, email, displayName);
  return {
    runs: COMPANY_DISTRICTS.filter((district) => mine(district.manager)).flatMap((district) => locationIdsInArea(district.id)),
    handedOver: new Set(former.filter((entry) => !read || mine(entry.manager)).map((entry) => entry.locationId)),
  };
}

async function resolveScope(identity: VisibilityIdentity, failed: Failed): Promise<AccessScope> {
  if (canAccessAdminConsole(identity.role)) return ALL_STORES;
  if ((await designationOf(identity.subject, failed)) === "all") return ALL_STORES;

  /*
   * A `location` scope IS a store assignment, so its stores are honoured as
   * assigned, and they lead. So is a district's, once stores are put in
   * districts on the Leadership Hub's People page; a District Manager named
   * there as running a district reads its stores (`districtStores`), and a
   * store they no longer run is not theirs because Woven still lists it. In
   * every case Woven's stores for the person are added: the
   * primary, then each further store they are assigned to.
   */
  const { scope } = identity;
  await ensureDistrictsLoaded();
  const named = scope?.level === "location" || scope?.level === "district" ? authorizedLocationIds(scope) : [];
  const { runs, handedOver } = await districtStores(identity, failed);
  const assigned = [...named, ...runs];
  const woven = await wovenPerson(identity.subject, failed);
  const affiliated = woven?.employeeId ? await wovenAffiliatedStores(woven.employeeId, failed) : [];
  const stores = [...new Set([...assigned, ...[...(woven?.homeStore ? [woven.homeStore] : []), ...affiliated].filter((id) => !handedOver.has(id))])];
  if (stores.length === 0) return NO_STORES;
  return { level: "location", primaryAreaId: stores[0]!, alsoCoversAreaIds: stores.slice(1) };
}
