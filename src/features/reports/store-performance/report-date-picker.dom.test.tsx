// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { REPORTS } from "@/features/reports/reports-routes";
import { STORE_PERFORMANCE_REPORT_ID } from "@/config/company/reports";
import { REPORT_STORES } from "@/lib/reporting/store-performance/stores";
import { syntheticSources } from "@/lib/reporting/store-performance/synthetic-fixture";
import { buildStorePerformanceView } from "@/lib/reporting/store-performance/view";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push, replace: () => {} }), usePathname: () => "/reports/store-performance", useSearchParams: () => new URLSearchParams() }));

import { StorePerformanceReport } from "./report";

/**
 * REPORT DATE IS A PICKLIST (Pau, 15 Dec 2026: "can we do a picklist for this, the one we see is the recent one").
 * The report dates were a row of chips; they are one dropdown, newest first, showing the most recent date by default.
 */

afterEach(() => {
  cleanup();
  push.mockReset();
});

const report = REPORTS.find((entry) => entry.key === STORE_PERFORMANCE_REPORT_ID)!;
const ids = REPORT_STORES.map((store) => store.id);
const dates = ["2026-12-14", "2026-12-13", "2026-12-12", "2026-12-11"];

function show(params: Record<string, string | undefined>) {
  const sources = { ...syntheticSources(), reportDates: dates, reportDate: params.date ?? dates[0] };
  const view = buildStorePerformanceView(sources, params, ids);
  render(<StorePerformanceReport report={report} view={view} params={params} basePath={report.path} scopeNotice={null} canImport={false} />);
}

describe("the report date picklist", () => {
  it("is one dropdown, not chips, and shows the most recent date by default", () => {
    show({});
    const group = screen.getByRole("group", { name: "Report date" });
    expect(within(group).queryAllByRole("link")).toHaveLength(0);
    const select = within(group).getByRole("combobox", { name: "Report date" }) as HTMLSelectElement;
    expect(select.value).toBe("2026-12-14");
    const labels = Array.from(select.options).map((option) => option.textContent);
    expect(labels).toHaveLength(dates.length);
    expect(labels[0]).toContain("(latest)");
  });

  it("picking an older date goes to its link; picking the latest drops the date from the URL", () => {
    show({ date: "2026-12-12" });
    const select = screen.getByRole("combobox", { name: "Report date" }) as HTMLSelectElement;
    expect(select.value).toBe("2026-12-12");
    fireEvent.change(select, { target: { value: "2026-12-13" } });
    expect(push).toHaveBeenLastCalledWith(expect.stringContaining("date=2026-12-13"), { scroll: false });
    fireEvent.change(select, { target: { value: "2026-12-14" } });
    expect(push.mock.lastCall?.[0]).not.toContain("date=");
  });
});
