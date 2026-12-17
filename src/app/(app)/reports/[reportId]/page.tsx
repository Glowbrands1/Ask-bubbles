import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Notice } from "@/components/ui/feedback";
import { PermissionGate } from "@/components/permission-gate";
import { ReportFrame } from "@/features/reports/report-frame";
import { ReportPlaceholder } from "@/features/reports/report-placeholder";
import { REPORTS } from "@/features/reports/reports-routes";
import { DataStatusPanel } from "@/features/reports/store-performance/data-status-panel";
import { StorePerformanceReport } from "@/features/reports/store-performance/report";
import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { pageCan, pageMayViewBcsDataStatus, requirePagePermission } from "@/lib/auth/page";
import { resolveReportingScope } from "@/lib/reporting/scope/server";
import { scopeNoticeSentence } from "@/lib/reporting/scope/authorized-locations";
import { loadStorePerformanceView } from "@/lib/reporting/store-performance/load-view";
import { keptFileFor, listKeptSourceFiles } from "@/lib/reporting/store-performance/source-files";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ reportId: string }>;
}): Promise<Metadata> {
  const { reportId } = await params;
  return { title: REPORTS.find((report) => report.key === reportId)?.label ?? "Report" };
}

const FILTER_KEYS = ["tab", "window", "week", "district", "store", "date"] as const;

function firstValues(raw: Record<string, string | string[] | undefined>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const key of FILTER_KEYS) {
    const value = raw[key];
    const first = Array.isArray(value) ? value[0] : value;
    if (first) out[key] = first.slice(0, 80);
  }
  return out;
}

/**
 * ONE REPORT, BY REGISTRY ID. An id the registry does not declare is a 404 —
 * never a guess at a neighbouring report. A declared report whose page has not
 * been built yet renders an honest placeholder rather than sample figures.
 */
export default async function ReportPage({ params, searchParams }: { params: Promise<{ reportId: string }>; searchParams: SearchParams }) {
  await requirePagePermission("view_reports");
  const { reportId } = await params;
  const report = REPORTS.find((entry) => entry.key === reportId);
  if (!report) notFound();

  const scope = await resolveReportingScope();
  const scopeNotice = scopeNoticeSentence(scope);

  if (report.key !== STORE_PERFORMANCE_REPORT_ID) {
    return (
      <PermissionGate permission="view_reports">
        <ReportPlaceholder report={report} scopeNotice={scopeNotice} />
      </PermissionGate>
    );
  }

  const query = firstValues(await searchParams);
  const [loaded, canImport, canSeeDataStatus] = await Promise.all([
    loadStorePerformanceView(scope, query),
    pageCan("manage_integrations"),
    pageMayViewBcsDataStatus(),
  ]);
  // The original files behind "Where these figures come from", for administrators to download (Pau, 17 Dec 2026).
  const keptFiles = canImport && loaded.status === "ok" ? await listKeptSourceFiles() : [];
  const sourceDownloads = canImport && loaded.status === "ok"
    ? Object.fromEntries(
        loaded.view.sources.flatMap((source) => {
          const file = keptFileFor(keptFiles, source.kind, source.fileName);
          return file ? [[source.kind, file.id] as const] : [];
        }),
      )
    : null;

  return (
    <PermissionGate permission="view_reports">
      {loaded.status === "ok" ? (
        <StorePerformanceReport
          report={report}
          view={loaded.view}
          params={query}
          basePath={report.path}
          scopeNotice={scopeNotice}
          canImport={canImport}
          canSeeDataStatus={canSeeDataStatus}
          sourceDownloads={sourceDownloads}
        />
      ) : (
        <ReportFrame report={report}>
          <Notice tone="attention" title={loaded.status === "not_set_up" ? "This report is not set up yet" : "This report could not be loaded"}>
            {loaded.status === "not_set_up"
              ? "Its tables have not been created in the database yet. No figures are shown until they are and the report files are imported."
              : loaded.message}
          </Notice>
          {canSeeDataStatus ? <DataStatusPanel /> : null}
        </ReportFrame>
      )}
    </PermissionGate>
  );
}
