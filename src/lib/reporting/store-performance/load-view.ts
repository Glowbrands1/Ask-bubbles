import "server-only";

import type { ReportingScope } from "@/lib/reporting/scope/authorized-locations";

import { loadStorePerformanceSources, StorePerformanceStoreError } from "./repository";
import { REPORT_STORES, resolveReportStore } from "./stores";
import type { WindowKey } from "./types";
import {
  buildStorePerformanceView,
  type StorePerformanceFilters,
  type StorePerformanceTab,
  type StorePerformanceView,
} from "./view";

/**
 * ONE WAY IN, FOR THE PAGE AND THE AI. The Store Performance page and the
 * chat's `read_store_performance` tool both call `loadStorePerformanceView`, so
 * a manager and the model are scoped to the same stores and see the same
 * figures. Scope: an unrestricted (global) viewer sees the seven report
 * stores; anyone else only the report stores in their own locations. Nobody
 * in scope → no figures at all.
 *
 * A read that fails for any other reason (no database, as on the demo build)
 * is "failed": the page says the report could not be loaded and shows no
 * figure. There is no demo branch and no sample data.
 */

export interface StorePerformanceRequest {
  readonly tab?: string | null;
  readonly window?: string | null;
  /** A calendar month, "2026-12", for the month window; the report date's month when absent. */
  readonly month?: string | null;
  readonly district?: string | null;
  /** A store number ("0264", "264") or name; resolved against the seven stores. */
  readonly store?: string | null;
  /** ISO report date; the newest import when absent or unknown. */
  readonly date?: string | null;
}

export type StorePerformanceLoad =
  | { readonly status: "ok"; readonly view: StorePerformanceView }
  | { readonly status: "not_set_up" | "failed"; readonly message: string };

const TABS: readonly StorePerformanceTab[] = ["sales", "labor", "production"];
const WINDOWS: readonly WindowKey[] = ["day", "wtd", "ptd", "ytd", "month"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Store ids the viewer may see, or `[]` for none. */
export function storeIdsInScope(scope: ReportingScope): string[] {
  const all = REPORT_STORES.map((store) => store.id);
  if (scope.unrestricted) return all;
  const allowed = new Set(scope.locationIds);
  return all.filter((id) => allowed.has(id));
}

export function filtersFromRequest(request: StorePerformanceRequest): Partial<StorePerformanceFilters> {
  const tab = TABS.find((key) => key === request.tab?.trim().toLowerCase());
  const window = WINDOWS.find((key) => key === request.window?.trim().toLowerCase());
  const store = request.store ? resolveReportStore(request.store) : null;
  const month = request.month?.trim();
  return {
    ...(tab ? { tab } : {}),
    ...(window ? { window } : {}),
    ...(month && MONTH.test(month) ? { month } : {}),
    ...(request.district?.trim() ? { district: request.district.trim() } : {}),
    ...(store ? { storeId: store.id } : {}),
  };
}

export async function loadStorePerformanceView(scope: ReportingScope, request: StorePerformanceRequest): Promise<StorePerformanceLoad> {
  const storeIds = storeIdsInScope(scope);
  const date = request.date && ISO.test(request.date) ? request.date : null;
  try {
    const month = request.month && MONTH.test(request.month.trim()) ? request.month.trim() : null;
    const sources = await loadStorePerformanceSources({ reportDate: date, storeIds, month });
    return { status: "ok", view: buildStorePerformanceView(sources, filtersFromRequest(request), storeIds) };
  } catch (error) {
    if (error instanceof StorePerformanceStoreError) return { status: error.code, message: error.message };
    console.error(JSON.stringify({ event: "store_performance.load_failed", reason: error instanceof Error ? error.message : String(error) }));
    return { status: "failed", message: "The report's figures could not be read right now. Try again in a minute; if it keeps happening, tell an administrator." };
  }
}
