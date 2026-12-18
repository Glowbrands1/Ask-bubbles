// @vitest-environment jsdom
import * as React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REPORTS } from "@/features/reports/reports-routes";
import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { ALL_REPORT_STORE_IDS, LTP_PERIODS, dec17DailySummary, dec17Sources } from "@/lib/reporting/store-performance/dec17-daily-summary-fixture";
import { SYNTHETIC_STORES, syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { PENDING_REASON, buildStorePerformanceView, type StorePerformanceView } from "@/lib/reporting/store-performance/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/reports/store-performance", useSearchParams: () => new URLSearchParams() }));

import { StorePerformanceReport } from "./report";

/**
 * Reported 18 Dec 2026: "Ask Bubbles – Store Performance ("Sales and scheduled hours by store" table): explain PENDING
 * Labor $ LY and show LTP. … Today the UI shows a bare PENDING badge for these cells." The badge stays, with the
 * reason on hover and a footnote under the table; the LTP tab gets its own table. Made-up figures.
 */

const WITHHELD =
  "Labor $ LY is withheld because of a Revel 2025 payroll wage-rate error on specific store-days (Revel source data error), not a missing report or an Ask Bubbles issue. Affected: NE Kearney 12/18/2025. It clears automatically once Revel corrects those entries.";

afterEach(cleanup);

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;

function show(view: StorePerformanceView) {
  render(<StorePerformanceReport report={report} view={view} params={{ tab: view.filters.tab }} basePath={report.path} scopeNotice={null} canImport={false} />);
}

/** The Labor $ LY cell of the row whose first cell contains `store`. */
function laborLyCell(store: string) {
  const table = screen.getByRole("table", { name: "Labor by store" });
  const headers = within(table).getAllByRole("columnheader").map((th) => th.querySelector("span")?.textContent);
  const column = headers.indexOf("Labor $ LY");
  const row = within(table)
    .getAllByRole("row")
    .find((tr) => tr.querySelector("th, td")?.textContent?.includes(store))!;
  return row.querySelectorAll("th, td")[column] as HTMLElement;
}

describe("Dec 17: Labor $ LY withheld for a Revel source data error", () => {
  it("Kearney's and the total's PENDING badge carry the reason naming NE Kearney 12/18/2025, and the footnote says it", async () => {
    show(buildStorePerformanceView(dec17Sources(await dec17DailySummary()), { tab: "labor", window: "ptd" }, ALL_REPORT_STORE_IDS));
    for (const store of ["Kearney", "Total"]) {
      const badge = within(laborLyCell(store)).getByText("Pending");
      expect(badge.getAttribute("title"), store).toBe(WITHHELD);
    }
    expect(within(laborLyCell("Omaha Dodge")).queryByText("Pending"), "a store with its figure").toBeNull();
    expect(screen.getByTestId("labor-ly-withheld-note").textContent).toBe(WITHHELD);
  });

  it("another missing Labor $ LY keeps the generic reason and no footnote", () => {
    const { dodge, bellevue } = SYNTHETIC_STORES;
    show(buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "ytd" }, [dodge, bellevue]));
    expect(within(laborLyCell("Omaha Dodge")).getByText("Pending").getAttribute("title")).toBe(PENDING_REASON.ly);
    expect(screen.queryByTestId("labor-ly-withheld-note")).toBeNull();
  });
});

describe("LTP – prior periods net sales by store", () => {
  it("renders 23 periods newest first, one row per store and a total, blank (not $0) where the tab is empty", async () => {
    show(buildStorePerformanceView(dec17Sources(await dec17DailySummary()), { tab: "sales" }, ALL_REPORT_STORE_IDS));
    const table = screen.getByRole("table", { name: "LTP – prior periods net sales by store" });
    const headers = within(table).getAllByRole("columnheader").map((th) => th.querySelector("span")?.textContent);
    expect(headers.slice(1)).toEqual(LTP_PERIODS);
    expect(headers.slice(1)).toHaveLength(23);
    expect(within(table).getAllByRole("columnheader")[1].textContent).toContain("In-store + SFS + BOPIS");
    expect(within(table).getAllByRole("columnheader")[23].textContent).toContain("In-store only");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(8);
    const kearney = rows.find((tr) => tr.textContent?.includes("Kearney"))!;
    const oldest = kearney.querySelectorAll("th, td")[23];
    expect(oldest.textContent).toBe("");
    expect(kearney.querySelectorAll("th, td")[1].textContent).toBe("$1,000");
  });
});
