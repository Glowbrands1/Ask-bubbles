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
 * PARTIAL PAR VALUE, WITH THE COUNT (Pau, 16 Dec 2026): "when some, but not all, par items have a cost, show the sum
 * over the items that DO have a cost, plus a clear note with the number of par items missing a cost, e.g. "$1,234 ·
 * 11 items missing cost"." Made-up figures (synthetic-fixture.ts): Omaha Dodge's par is fully priced ($42), Bellevue's
 * has one item with no cost ($10), Kearney is not on the display form.
 */

afterEach(cleanup);

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;
const { dodge, bellevue, kearney } = SYNTHETIC_STORES;

function show(storeIds: string[]) {
  const view = buildStorePerformanceView(syntheticSources(), { tab: "production" }, storeIds);
  render(<StorePerformanceReport report={report} view={view} params={{ tab: "production" }} basePath={report.path} scopeNotice={null} canImport={false} />);
}

describe("Par value on Production & Waste", () => {
  it("the card, the store's row and the totals show the partial value with N items missing cost", () => {
    show([dodge, bellevue, kearney]);
    const card = screen.getByText("Par value", { selector: "p" }).parentElement!;
    expect(within(card).getByText("$52")).toBeTruthy();
    expect(within(card).getByText("1 item missing cost · 1 store not included")).toBeTruthy();

    const table = screen.getByRole("table", { name: "Production and waste by store" });
    const bellevueRow = within(table).getAllByRole("row").find((row) => /Bellevue/.test(row.textContent ?? ""))!;
    expect(within(bellevueRow).getByText("$10")).toBeTruthy();
    expect(within(bellevueRow).getByText("1 item missing cost")).toBeTruthy();
    expect(within(table).getAllByText("1 item missing cost · 1 store not included").length, "the totals row").toBe(1);

    const notice = screen.getByText("Par value is not complete").parentElement!;
    expect(notice.textContent).toMatch(/covers only the par items that have a MarketMan cost: 1 par item has no cost/);
  });

  it("a fully priced store shows its total with no note and no notice", () => {
    show([dodge]);
    expect(screen.queryByText(/missing cost/)).toBeNull();
    expect(screen.queryByText("Par value is not complete")).toBeNull();
  });
});
