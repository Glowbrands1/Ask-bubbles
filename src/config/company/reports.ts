import type { ReportDefinition } from "@/lib/reporting/registry";

/**
 * ============================================================================
 * BUFF CITY SOAP — REPORT CATALOG (COMPANY CONFIGURATION)
 * ============================================================================
 *
 * STORE PERFORMANCE (Pau, 14 Dec 2026): the seven stores' sales, labor and
 * production, read from Buff City Soap's own report files (BCS Daily Summary,
 * Consolidated, Labor Review, Production, Production & Waste Events) and
 * Woven's scheduled-hours CSV, uploaded on the page. Every figure is one the
 * files carry; what they do not carry shows as Pending.
 *
 * TO ADD A REPORT:
 *   1. Add its definition here (id, label, summary, cadence, questionTerms).
 *   2. Register its server-side loader in `reports.server.ts`.
 *   3. Add its page under `src/app/(app)/reports/[reportId]/` content, built
 *      from the report kit in `src/features/reports/kit/`.
 *   4. If it is ingested from a file, add its parser and the migration for
 *      its table.
 */
export const STORE_PERFORMANCE_REPORT_ID = "store-performance";

export const COMPANY_REPORTS: readonly ReportDefinition[] = [
  {
    id: STORE_PERFORMANCE_REPORT_ID,
    label: "Store Performance",
    summary: "Sales, labor and production for the seven stores, against the same days last year.",
    cadence: "on_delivery",
    questionTerms: [
      /\b(net sales|in-?store sales|store sales|store performance|sales by store|sales (?:vs|versus|compared to) last year|same (?:days|period) last year)\b/i,
      /\b(scheduled hours|labor hours|hours scheduled|sales per (?:scheduled |labor )?hour|labor ?%|labor percent(?:age)?|labor plan)\b/i,
      /\b(average ticket|aov|transactions|period to date|week to date|year to date|ptd|wtd|ytd)\b/i,
      /\b(waste|production (?:events|value|units)|units produced|par value)\b/i,
      /\b(strongest|weakest|best|worst|top|bottom)\b.*\bstores?\b/i,
    ],
    status: "live",
  },
];
