import "server-only";

import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import type { ReportingScope } from "@/lib/reporting/scope/authorized-locations";
import type { ChatReportContext } from "@/lib/reporting/report-context";

/**
 * Server-side data adapters for the company's reports, keyed by report id.
 *
 * A loader receives the asker's RESOLVED scope — never a scope from the
 * request — and returns the text block chat is grounded on, or null when it
 * has no delivery for the period.
 */
export interface ReportBriefingLoaderInput {
  readonly question: string;
  readonly today: string;
  readonly scope: ReportingScope;
  readonly context: ChatReportContext | null;
}

export type ReportBriefingLoader = (input: ReportBriefingLoaderInput) => Promise<string | null>;

/**
 * Store Performance (Pau, 14 Dec 2026): the page's own view (`loadStorePerformanceView`) under the asker's scope, as
 * the loop's read_store_performance returns it. The view (labor, production or inventory) and the window come from the question's
 * words; the default is sales, period to date.
 */
const storePerformanceBriefing: ReportBriefingLoader = async ({ question, scope }) => {
  const [{ loadStorePerformanceView }, { storePerformanceForModel }] = await Promise.all([
    import("@/lib/reporting/store-performance/load-view"),
    import("@/lib/reporting/store-performance/for-model"),
  ]);
  const q = question.toLowerCase();
  const tab = /\b(cogs|cost of goods|shrink(age)?|inventory report)\b/.test(q) ? "inventory" : /\b(waste|production|produced|par|on hand)\b/.test(q) ? "production" : /\b(inventory|raw materials?|packaging)\b/.test(q) ? "inventory" : /\b(hours?|labor|labour|schedul\w*|staffing|per hour)\b/.test(q) ? "labor" : "sales";
  const window = /\b(ytd|year to date|this year)\b/.test(q) ? "ytd" : /\b(wtd|week to date|this week)\b/.test(q) ? "wtd" : /\b(yesterday|today|daily)\b/.test(q) ? "day" : "ptd";
  const loaded = await loadStorePerformanceView(scope, { tab, window });
  if (loaded.status !== "ok" || !loaded.view.hasData) return null;
  return `${STORE_PERFORMANCE_LABEL}\n${JSON.stringify(storePerformanceForModel(loaded.view), null, 1)}`;
};

const STORE_PERFORMANCE_LABEL = "Store Performance (Reports > Store Performance)";

export const COMPANY_REPORT_LOADERS: Readonly<Record<string, ReportBriefingLoader>> = {
  [STORE_PERFORMANCE_REPORT_ID]: storePerformanceBriefing,
};
