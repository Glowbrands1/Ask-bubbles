// @vitest-environment jsdom
import * as React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REPORTS } from "@/features/reports/reports-routes";
import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { SYNTHETIC_STORES, syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/reports/store-performance", useSearchParams: () => new URLSearchParams() }));

import { StorePerformanceReport } from "./report";

/**
 * LABOR $ SOURCE NOTE (Pau, 15 Dec 2026): a small note under the Labor table, and the same text as a tooltip on the
 * Labor $ / Labor % column headers. Text only: no figures change.
 */

const NOTE =
  "Labor $ comes from Revel wages and is refreshed nightly for the last 14 days, so recent days may change as managers edit timecards.";

afterEach(cleanup);

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;
const { dodge, bellevue } = SYNTHETIC_STORES;

function show(tab: "labor" | "sales") {
  const view = buildStorePerformanceView(syntheticSources(), { tab }, [dodge, bellevue]);
  render(<StorePerformanceReport report={report} view={view} params={{ tab }} basePath={report.path} scopeNotice={null} canImport={false} />);
}

function header(table: HTMLElement, label: string) {
  return within(table).getAllByRole("columnheader").find((th) => th.querySelector("span")?.textContent === label);
}

describe("Labor $ source note", () => {
  it("the Labor tab shows the note under the labor table and on the Labor $ headers", () => {
    show("labor");
    expect(screen.getByText(NOTE, { selector: "p" })).toBeTruthy();
    const table = screen.getByRole("table", { name: "Labor by store" });
    expect(header(table, "Labor $")?.getAttribute("title")).toBe(NOTE);
    expect(header(table, "Labor $ LY")?.getAttribute("title")).toBe(NOTE);
    expect(header(table, "Scheduled")?.getAttribute("title"), "other headers have no tooltip").toBeNull();
  });

  it("the Sales tab's Labor % header carries the same tooltip", () => {
    show("sales");
    const table = screen.getByRole("table", { name: "Sales by store" });
    expect(header(table, "Labor %")?.getAttribute("title")).toBe(NOTE);
  });
});
