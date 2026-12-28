// @vitest-environment jsdom
import * as React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REPORTS } from "@/features/reports/reports-routes";
import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { SYNTHETIC_STORES, syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView, type StorePerformanceSources } from "@/lib/reporting/store-performance/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/reports/store-performance", useSearchParams: () => new URLSearchParams() }));

import { StorePerformanceReport } from "./report";

afterEach(cleanup);

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;
const { dodge, bellevue } = SYNTHETIC_STORES;

function sourcesWithWeekly() {
  const base = syntheticSources();
  const form = base.displayPar!.payload;
  return {
    ...base,
    displayPar: {
      ...base.displayPar!,
      payload: {
        ...form,
        asOf: "2026-12-28",
        weeklySummary: [
          { storeId: dodge, parItems: 3, displayParUnits: 16, unitsToProduce: 8, batchesToProduce: 2.5, weeklyPlusHolidayUnits: 8, weeklyPlusHolidayBatches: 2.5 },
          { storeId: bellevue, parItems: 2, displayParUnits: 11, unitsToProduce: 5, batchesToProduce: 2, weeklyPlusHolidayUnits: 5, weeklyPlusHolidayBatches: 2 },
        ],
        weeklyNeeds: [
          {
            storeId: dodge,
            sku: "SKU-A",
            item: "Item A",
            category: "Bars",
            onHandInventory: 8,
            displayPar: 10,
            fullDisplayAndBackstock: 14,
            unitsToProduce: 6,
            batchesToProduce: 1.5,
            weeklyPlusHolidayUnits: 6,
            weeklyPlusHolidayBatches: 1.5,
            onHandCeiling: 20,
            itemFullness: 0.668,
            storeBackstock: 4,
            projectedToSell: 3,
            holidayProduction: 0,
          },
        ],
        summaryCategoryFullness: [{ storeId: dodge, category: "Bars", amountNeeded: 6, currentInventory: 12, currentDisplayInv: 8, displayValue: 14, fullness: 0.571, fullnessStatus: "Below 75%" }],
        categoryFullness: [
          { storeId: dodge, category: "Bars", onDisplayUnits: 8, displayParUnits: 14, fullness: 0.571, fullnessStatus: "Below 75%" },
          { storeId: bellevue, category: "Bars", onDisplayUnits: 6, displayParUnits: 6, fullness: 1, fullnessStatus: "Full" },
        ],
        reviewFlags: [{ sku: "SKU-C", item: "Gift Set", status: "Waiting on Marissa", productionRows: 2 }],
      },
    },
  };
}

function show(storeIds: string[], sources: StorePerformanceSources = sourcesWithWeekly()) {
  const view = buildStorePerformanceView(sources, { tab: "production" }, storeIds);
  render(<StorePerformanceReport report={report} view={view} params={{ tab: "production" }} basePath={report.path} scopeNotice={null} canImport={false} />);
}

describe("Production tab weekly needs and fullness", () => {
  it("shows what to produce this week, holiday 0, fullness flags, review flags, and the nightly file caption", () => {
    show([dodge]);
    expect(screen.getByRole("table", { name: "What to produce this week" })).toBeTruthy();
    const items = screen.getByRole("table", { name: "What to produce this week, by item" });
    expect(within(items).getByText("Holiday production")).toBeTruthy();
    expect(within(items).getByText("0")).toBeTruthy();
    const fullness = screen.getByRole("table", { name: "Category fullness" });
    expect(within(fullness).getByText("57.1%").className).toMatch(/text-red-700/);
    const storeFullness = screen.getByRole("table", { name: "Store fullness %" });
    expect(within(storeFullness).getByText("57.1%").className).toMatch(/text-red-700/);
    expect(screen.getByRole("table", { name: "Review flags" }).textContent).toMatch(/Waiting on Marissa/);
    expect(screen.getByText(/par from the nightly BCS Production file of Dec 28, 2026/)).toBeTruthy();
    expect(screen.queryByText(/Product Display Quantity Form/)).toBeNull();
    expect(screen.getByRole("table", { name: "Production and waste by store" })).toBeTruthy();
    expect(screen.getByRole("table", { name: "On hand against par, by item" })).toBeTruthy();
  });

  it("all stores: store fullness % flags 100% in green, and older files keep the existing tables only", () => {
    show([dodge, bellevue]);
    const storeFullness = screen.getByRole("table", { name: "Store fullness %" });
    expect(within(storeFullness).getByText("100.0%").className).toMatch(/text-green-700/);
    cleanup();
    show([dodge], syntheticSources());
    expect(screen.queryByRole("table", { name: "What to produce this week" })).toBeNull();
    expect(screen.getByRole("table", { name: "Production and waste by store" })).toBeTruthy();
    expect(screen.getByText(/nightly BCS Production file of May 12, 2026/)).toBeTruthy();
  });
});
