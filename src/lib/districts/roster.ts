import { COMPANY_DISTRICTS, COMPANY_LOCATIONS, COMPANY_REGIONS, type CompanyDistrict, type CompanyLocation } from "@/lib/locations";
import { districtIdOf } from "@/lib/reporting/scope/area-ids";

import { replayDistricts, type DistrictChange, type DistrictState, type FormerManager } from "./changes";

/**
 * The saved district changes, applied to this app's roster. `COMPANY_LOCATIONS` and `COMPANY_DISTRICTS` are updated in
 * place, so access, forms, reports and the admin screens, which all read them, follow with no other change. With nothing
 * saved the roster is exactly the configured one, whose stores are in no district. The server loads the changes
 * (`store.ts`); the browser is given the resulting state with the page (`DistrictsProvider`).
 */
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const BASE_LOCATIONS = COMPANY_LOCATIONS.map((location) => ({ ...location }));
const BASE_DISTRICTS = COMPANY_DISTRICTS.map((district) => ({ ...district }));

export const BASE_STATE: DistrictState = {
  locations: Object.fromEntries(BASE_LOCATIONS.map((location) => [location.id, location.districtName])),
  districts: BASE_DISTRICTS.map((district) => ({ name: district.name, manager: district.manager ?? null })),
};
/** This app's word for a location. */
export const DISTRICT_ROSTER = { unit: "store" } as const;

let changes: readonly DistrictChange[] = [];
let former: readonly FormerManager[] = [];
let state: DistrictState | null = null;

/** Every saved change that is not cancelled, started or not. */
export const activeDistrictChanges = (): readonly DistrictChange[] => changes;
/** What the browser needs; null when nothing saved has started. */
export const activeDistrictState = (): DistrictState | null => state;

export function setDistrictState(next: DistrictState | null): void {
  if (!next && !state) return;
  state = next;
  const now = next ?? BASE_STATE;
  const districts: CompanyDistrict[] = now.districts.map(({ name, manager }) => ({
    id: districtIdOf(name),
    name,
    ...(manager ? { manager } : {}),
    regionId: BASE_DISTRICTS.find((district) => district.id === districtIdOf(name))?.regionId ?? null,
  }));
  (COMPANY_DISTRICTS as CompanyDistrict[]).splice(0, COMPANY_DISTRICTS.length, ...districts);
  for (const location of COMPANY_LOCATIONS as Mutable<CompanyLocation>[]) {
    const name = now.locations[location.id] ?? null;
    const district = name === null ? null : (districts.find((entry) => entry.id === districtIdOf(name)) ?? null);
    const region = COMPANY_REGIONS.find((entry) => entry.id === district?.regionId) ?? null;
    Object.assign(location, { districtId: district?.id ?? null, districtName: district?.name ?? null, regionId: region?.id ?? null, regionName: region?.name ?? null });
  }
}

/** Puts the saved changes in force as of `today` (`YYYY-MM-DD`). */
export function setDistrictChanges(next: readonly DistrictChange[], today: string): void {
  changes = next;
  const replayed = replayDistricts(BASE_STATE, next, today);
  former = replayed.former;
  setDistrictState(next.some((change) => change.effective <= today) ? replayed.state : null);
}

/** Who used to run each store's district and does not now. Woven may still list those stores for them. */
export const formerManagers = (): readonly FormerManager[] => former;
