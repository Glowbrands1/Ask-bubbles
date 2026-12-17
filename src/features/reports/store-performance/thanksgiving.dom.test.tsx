// @vitest-environment jsdom
import * as React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REPORTS } from "@/features/reports/reports-routes";
import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { storeHoliday } from "@/lib/reporting/store-performance/holidays";
import { SYNTHETIC_STORES, syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import type { ScheduleDay } from "@/lib/reporting/store-performance/types";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/reports/store-performance", useSearchParams: () => new URLSearchParams() }));

import { StorePerformanceReport } from "./report";

/**
 * Pau, 17 Dec 2026, on the Labor tab's day-by-day table, where Thu Nov 26 showed 0.0 h scheduled against 0.0 h last
 * year and "vs LY" read PENDING: "instead of saying pending here, say thanksgiving". The stores are closed; the zeros
 * are real.
 */

afterEach(cleanup);

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;
const { dodge, bellevue } = SYNTHETIC_STORES;
const STORES = [dodge, bellevue];

/** The synthetic sources with both stores closed (0 h, published) on Thanksgiving 2026 and the same weekday in 2025. */
function closedOnThanksgiving() {
  const base = syntheticSources();
  const closed = (date: string): ScheduleDay[] => STORES.map((storeId) => ({ storeId, date, scheduledHours: 0, actualHours: null, status: "scheduled" }));
  const keep = base.schedule.filter((day) => day.date !== "2026-11-26" && day.date !== "2025-11-27");
  return { ...base, schedule: [...keep, ...closed("2026-11-26"), ...closed("2025-11-27")] };
}

function dayRow(name: string) {
  const table = screen.getByRole("table", { name: "Day by day" });
  return within(table).getAllByRole("row").find((row) => row.textContent?.includes(name));
}

describe("Thanksgiving on the Labor tab", () => {
  it("Thanksgiving is the fourth Thursday of November, nothing else", () => {
    expect(storeHoliday("2026-11-26")).toBe("Thanksgiving");
    expect(storeHoliday("2025-11-27")).toBe("Thanksgiving");
    expect(storeHoliday("2027-11-25")).toBe("Thanksgiving");
    expect(storeHoliday("2026-11-19")).toBeNull();
    expect(storeHoliday("2026-11-27")).toBeNull();
    expect(storeHoliday("2026-12-25")).toBeNull();
  });

  it("Thu Nov 26's vs LY says Thanksgiving, not Pending; other days keep their change", () => {
    const view = buildStorePerformanceView(closedOnThanksgiving(), { tab: "labor", window: "ptd" }, STORES);
    expect(view.labor.days.find((day) => day.date === "2026-11-26")).toMatchObject({ holiday: "Thanksgiving", holidayLy: "Thanksgiving", scheduledHours: 0, scheduledHoursLy: 0 });
    render(<StorePerformanceReport report={report} view={view} params={{ tab: "labor", window: "ptd" }} basePath={report.path} scopeNotice={null} canImport={false} />);
    const row = dayRow("Nov 26")!;
    expect(row).toBeTruthy();
    expect(within(row).getByText("Thanksgiving").getAttribute("title")).toBe("Stores closed for Thanksgiving.");
    const headers = within(screen.getByRole("table", { name: "Day by day" })).getAllByRole("columnheader").map((th) => th.querySelector("span")?.textContent ?? th.textContent);
    const vsLy = within(row).getAllByRole("cell")[headers.indexOf("vs LY")];
    expect(vsLy.textContent).toBe("Thanksgiving");
    expect(dayRow("Nov 27")!.textContent).not.toMatch(/thanksgiving/i);
  });
});
