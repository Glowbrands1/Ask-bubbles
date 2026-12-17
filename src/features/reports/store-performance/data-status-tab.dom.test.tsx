// @vitest-environment jsdom
import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REPORTS } from "@/features/reports/reports-routes";
import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { REPORT_STORES } from "@/lib/reporting/store-performance/stores";
import { syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/reports/store-performance", useSearchParams: () => new URLSearchParams() }));

import { StorePerformanceReport } from "./report";

/**
 * DATA STATUS IS ITS OWN TAB (Pau, 15 Dec 2026: "should be a separate tab"): after Sales, Labor and Production, for
 * administrators only. The report's own views no longer carry the panel.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;
const view = buildStorePerformanceView(syntheticSources(), {}, REPORT_STORES.map((store) => store.id));

function show(params: Record<string, string | undefined>, canImport: boolean, canSeeDataStatus = canImport) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok", view: { latest: null, running: null, notReported: null, recent: [] }, now: "2026-12-15T06:00:00Z" }))));
  render(<StorePerformanceReport report={report} view={view} params={params} basePath={report.path} scopeNotice={null} canImport={canImport} canSeeDataStatus={canSeeDataStatus} />);
}

describe("the Data status tab", () => {
  it("an administrator has a Data status tab; the Sales view does not show the panel", () => {
    show({}, true);
    const tab = screen.getByRole("link", { name: "Data status" });
    expect(tab.getAttribute("href")).toContain("tab=data-status");
    expect(screen.queryByRole("heading", { name: "Data status" })).toBeNull();
    expect(screen.getByText("Import newer files")).toBeTruthy();
  });

  it("opens to the panel alone, without the report's figures or the import", async () => {
    show({ tab: "data-status" }, true);
    expect(screen.getByRole("link", { name: "Data status" }).getAttribute("aria-current")).toBe("page");
    expect(await screen.findByText("No status received yet.")).toBeTruthy();
    expect(screen.queryByText("Import newer files")).toBeNull();
  });

  it("a non-administrator has no Data status tab, and the link shows them the report instead", () => {
    show({ tab: "data-status" }, false);
    expect(screen.queryByRole("link", { name: "Data status" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Data status" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  // Pau, 17 Dec 2026: "can you make sure only [four named people] can see this view".
  it("an administrator who is not one of the named people has no Data status tab, but keeps the import", () => {
    show({ tab: "data-status" }, true, false);
    expect(screen.queryByRole("link", { name: "Data status" })).toBeNull();
    expect(screen.getByText("Import newer files")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
