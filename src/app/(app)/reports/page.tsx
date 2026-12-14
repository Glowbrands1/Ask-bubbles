import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PermissionGate } from "@/components/permission-gate";
import { ReportsIndex } from "@/features/reports/reports-index";
import { REPORTS } from "@/features/reports/reports-routes";
import { requirePagePermission } from "@/lib/auth/page";
import { resolveReportingScope } from "@/lib/reporting/scope/server";
import { scopeNoticeSentence } from "@/lib/reporting/scope/authorized-locations";

export const metadata: Metadata = {
  title: "Reports",
};

export const dynamic = "force-dynamic";

/**
 * THE REPORTS INDEX. Lists the reports the company registry declares and,
 * with none declared, says so plainly. No figure on this page is invented:
 * it renders metadata from the registry and the viewer's own scope notice.
 *
 * ONE REPORT, NO LIST (Pau, 14 Dec 2026: "should be reports asap when
 * clicking"): with a single report registered, Reports opens it directly. The
 * list comes back on its own once a second report is registered.
 */
export default async function ReportsPage() {
  await requirePagePermission("view_reports");
  if (REPORTS.length === 1) redirect(REPORTS[0].path);
  const scope = await resolveReportingScope();

  return (
    <PermissionGate permission="view_reports">
      <ReportsIndex scopeNotice={scopeNoticeSentence(scope)} />
    </PermissionGate>
  );
}
