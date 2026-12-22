// @vitest-environment jsdom
import * as React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { REPORTS } from "@/features/reports/reports-routes";
import { INVENTORY_REASON } from "@/lib/reporting/store-performance/build-inventory";
import { inventoryPayload, sourcesWithInventory } from "@/lib/reporting/store-performance/inventory-fixture";
import { REPORT_STORES } from "@/lib/reporting/store-performance/stores";
import { syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView, type StorePerformanceView } from "@/lib/reporting/store-performance/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/reports/store-performance", useSearchParams: () => new URLSearchParams() }));

import { StorePerformanceReport } from "./report";

afterEach(cleanup);

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;
const ALL = REPORT_STORES.map((store) => store.id);
const show = (view: StorePerformanceView) =>
  render(<StorePerformanceReport report={report} view={view} params={{ tab: view.filters.tab }} basePath={report.path} scopeNotice={null} canImport={false} />);

describe("the Inventory tab", () => {
  it("shows the five tabs of the workbook, dated by its own period and with no window to choose", async () => {
    show(buildStorePerformanceView(sourcesWithInventory(await inventoryPayload()), { tab: "inventory" }, ALL));
    expect(screen.getByRole("link", { name: "Inventory" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("Through Nov 22, 2026")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Window" })).toBeNull();
    expect(screen.getAllByRole("table").map((table) => table.querySelector("caption")?.textContent)).toEqual([
      "Inventory by store",
      "Cost of goods sold by store",
      "What COGS A is made of",
      "Finished goods: ending inventory by period",
      "Raw materials: ending inventory by period",
      "Packaging: ending inventory by period",
    ]);
    const summary = screen.getByRole("table", { name: "Inventory by store" });
    expect(within(summary).getAllByRole("row")).toHaveLength(9); // header, seven stores, total
    expect(within(summary).getByText("$97,650")).toBeTruthy();
    const packaging = screen.getByRole("table", { name: "Packaging: ending inventory by period" });
    expect(within(packaging).getAllByText("Pending")[0].getAttribute("title")).toBe(INVENTORY_REASON.repeated);
  });

  it("says no monthly file is imported yet, with no table and no figure", () => {
    show(buildStorePerformanceView(syntheticSources(), { tab: "inventory" }, ALL));
    expect(screen.getByText("No Inventory Report yet")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/^Through /)).toBeNull();
  });
});
