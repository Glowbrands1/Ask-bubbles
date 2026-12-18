import { describe, expect, it } from "vitest";

import { readWorkbook, sheetViewFromGrid } from "../workbook";

import {
  ALL_REPORT_STORE_IDS,
  KEARNEY_PTD_COMMENT,
  LTP_PERIODS,
  TOTAL_YTD_COMMENT,
  dec17DailySummary,
  dec17DailySummaryBytes,
  dec17Sources,
  ltpValue,
} from "./dec17-daily-summary-fixture";
import { storePerformanceForModel } from "./for-model";
import { affectedStoreDays, laborLyWithheld } from "./parse-daily-summary";
import { resolveReportStore } from "./stores";
import { SYNTHETIC_STORES, syntheticSources } from "./synthetic-fixture";
import { PENDING_REASON, buildStorePerformanceView } from "./view";

/*
 * LABOR $ LY "PENDING" EXPLAINED, AND THE LTP TAB SHOWN (Dec 2026).
 *
 * Reported 18 Dec 2026: "Ask Bubbles – Store Performance ("Sales and scheduled hours by store" table): explain
 * PENDING Labor $ LY and show LTP. … Where Revel's 2025 Labor export has a wage-rate error, our report writes "No
 * 2025 data" and adds an Excel cell comment, e.g. on Dec 17 PTD/Daily/WTD for NE Kearney and the Bowen Total … Today
 * the UI shows a bare PENDING badge for these cells." Made-up figures (`dec17-daily-summary-fixture.ts`).
 */

const KEARNEY = resolveReportStore("NE Kearney")!.id;
const DODGE = resolveReportStore("NE Omaha Dodge")!.id;
const SIOUX = resolveReportStore("SD Sioux Falls")!.id;

const WITHHELD_KEARNEY =
  "Labor $ LY is withheld because of a Revel 2025 payroll wage-rate error on specific store-days (Revel source data error), not a missing report or an Ask Bubbles issue. Affected: NE Kearney 12/18/2025. It clears automatically once Revel corrects those entries.";

describe("cell comments survive the workbook read", () => {
  it("a comment kept at xl/comments/comment1.xml (the BCS layout ExcelJS cannot load) still reaches the sheet view", async () => {
    const workbook = await readWorkbook(await dec17DailySummaryBytes());
    const ptd = workbook.sheet("DailySummary PTD")!;
    expect(ptd.cell(7, 10).text).toBe("No 2025 data");
    expect(ptd.comment?.(7, 10)).toBe(KEARNEY_PTD_COMMENT);
    expect(ptd.comment?.(8, 10), "a cell with no comment").toBeNull();
    expect(workbook.sheet("DailySummary YTD")!.comment?.(14, 10)).toBe(TOTAL_YTD_COMMENT);
  });

  it("an ordinary Excel package (comments at xl/commentsN.xml) reads the same", async () => {
    const workbook = await readWorkbook(await dec17DailySummaryBytes({ bcsLayout: false }));
    expect(workbook.sheet("DailySummary PTD")!.comment?.(7, 10)).toBe(KEARNEY_PTD_COMMENT);
  });
});

describe("the store-days a Revel source data error comment names", () => {
  it("one store-day (PTD) and every store-day of the year (YTD Total), as written", () => {
    expect(affectedStoreDays(KEARNEY_PTD_COMMENT)).toEqual(["NE Kearney 12/18/2025"]);
    expect(affectedStoreDays(TOTAL_YTD_COMMENT)).toEqual([
      "NE Kearney 12/18/2025",
      "NE Omaha Dodge 11/10/2025-11/12/2025",
      "SD Sioux Falls 06/23/2025, 11/11/2025-11/12/2025",
    ]);
  });

  it("only \"No 2025 data\" (or n/a with the Revel comment) is withheld; any other empty cell keeps the generic reason", () => {
    const sheet = sheetViewFromGrid(
      "PTD",
      [["No 2025 data", "No 2025 data", "n/a", "n/a", null, "No 2025 data"]],
      { A1: KEARNEY_PTD_COMMENT, D1: "Checked by finance.", F1: "Store was closed." },
    );
    expect(laborLyWithheld(sheet, 1, 1)).toMatchObject({ affected: ["NE Kearney 12/18/2025"] });
    expect(laborLyWithheld(sheet, 1, 2), "no comment: the short reason").toEqual({ comment: null, affected: [] });
    expect(laborLyWithheld(sheet, 1, 3), "n/a without the Revel comment").toBeNull();
    expect(laborLyWithheld(sheet, 1, 4)).toBeNull();
    expect(laborLyWithheld(sheet, 1, 5), "an empty cell").toBeNull();
    expect(laborLyWithheld(sheet, 1, 6), "a comment about something else").toBeNull();
    // A store's own cell carrying the whole year's list names that store's days only.
    const ytd = sheetViewFromGrid("YTD", [["No 2025 data"]], { A1: TOTAL_YTD_COMMENT });
    expect(laborLyWithheld(ytd, 1, 1, resolveReportStore("NE Omaha Dodge")!)?.affected).toEqual(["NE Omaha Dodge 11/10/2025-11/12/2025"]);
  });
});

describe("Dec 17: Labor $ LY withheld for a Revel source data error", () => {
  it("the parser carries the comment's store-days on NE Kearney and on the Bowen Total, PTD and YTD", async () => {
    const payload = await dec17DailySummary();
    const kearney = payload.stores.find((store) => store.storeId === KEARNEY)!;
    expect(kearney.windows.ptd).toMatchObject({ laborCostLy: null, laborCostLyReason: { comment: KEARNEY_PTD_COMMENT, affected: ["NE Kearney 12/18/2025"] } });
    const dodge = payload.stores.find((store) => store.storeId === DODGE)!;
    expect(dodge.windows.ptd?.laborCostLy).toBe(26_000 / 5 - 100);
    expect(dodge.windows.ptd?.laborCostLyReason, "a store with its figure has no reason").toBeUndefined();
    expect(payload.totalLaborCostLyReason?.ptd?.affected).toEqual(["NE Kearney 12/18/2025"]);
    expect(payload.totalLaborCostLyReason?.ytd?.affected).toEqual([
      "NE Kearney 12/18/2025",
      "NE Omaha Dodge 11/10/2025-11/12/2025",
      "SD Sioux Falls 06/23/2025, 11/11/2025-11/12/2025",
    ]);
    // The existing parser checks still hold.
    expect(payload).toMatchObject({ kind: "daily_summary", periodLabel: "P12-26", asOf: "2026-12-17" });
    expect(payload.stores).toHaveLength(7);
    expect(payload.windows.ptd).toEqual({ start: "2026-11-23", end: "2026-12-17", lyStart: "2025-11-24", lyEnd: "2025-12-18" });
  });

  it("the Labor tab names NE Kearney 12/18/2025 on Kearney's Labor $ LY, on the total and in the note under the table", async () => {
    const view = buildStorePerformanceView(dec17Sources(await dec17DailySummary()), { tab: "labor", window: "ptd" }, ALL_REPORT_STORE_IDS);
    const kearney = view.labor.rows.find((row) => row.store.id === KEARNEY)!;
    expect(kearney.laborCostLy).toBeNull();
    expect(kearney.laborCostLyReason).toBe(WITHHELD_KEARNEY);
    expect(view.labor.totals?.laborCostLy).toBeNull();
    expect(view.labor.totals?.laborCostLyReason).toBe(WITHHELD_KEARNEY);
    expect(view.labor.laborCostLyNote).toBe(WITHHELD_KEARNEY);
    expect(view.labor.rows.find((row) => row.store.id === DODGE)?.laborCostLyReason).toBeNull();
    // The AI reads the same reason (CLAUDE.md §5).
    const model = storePerformanceForModel(view) as { by_store: Record<string, string>[]; total: Record<string, string>; labor_cost_last_year_note: string };
    expect(model.by_store.find((row) => row.store.startsWith("Kearney"))?.labor_cost_last_year).toBe(`pending: ${WITHHELD_KEARNEY}`);
    expect(model.total.labor_cost_last_year).toBe(`pending: ${WITHHELD_KEARNEY}`);
    expect(model.labor_cost_last_year_note).toContain("NE Kearney 12/18/2025");
  });

  it("YTD: the total over all seven uses the Total row's own comment; a total over fewer stores names theirs", async () => {
    const payload = await dec17DailySummary();
    const all = buildStorePerformanceView(dec17Sources(payload), { tab: "labor", window: "ytd" }, ALL_REPORT_STORE_IDS);
    expect(all.labor.totals?.laborCostLyReason).toContain(
      "Affected: NE Kearney 12/18/2025; NE Omaha Dodge 11/10/2025-11/12/2025; SD Sioux Falls 06/23/2025, 11/11/2025-11/12/2025.",
    );
    const two = buildStorePerformanceView(dec17Sources(payload), { tab: "labor", window: "ytd" }, [KEARNEY, SIOUX]);
    expect(two.labor.totals?.laborCostLyReason).toBe(WITHHELD_KEARNEY);
  });

  it("without the comment the short reason is used; other missing LY figures keep the generic reason", async () => {
    const view = buildStorePerformanceView(dec17Sources(await dec17DailySummary({ comments: false })), { tab: "labor" }, ALL_REPORT_STORE_IDS);
    expect(view.labor.rows.find((row) => row.store.id === KEARNEY)?.laborCostLyReason).toBe(
      "Labor $ LY is withheld because of a Revel 2025 payroll wage-rate error on specific store-days, not a missing report or an Ask Bubbles issue.",
    );
    const synthetic = buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "ytd" }, Object.values(SYNTHETIC_STORES));
    expect(synthetic.labor.rows.every((row) => row.laborCostLy === null && row.laborCostLyReason === null)).toBe(true);
    expect(synthetic.labor.laborCostLyNote).toBeNull();
    const model = storePerformanceForModel(synthetic) as { by_store: Record<string, string>[] };
    expect(model.by_store[0].labor_cost_last_year).toBe(`pending: ${PENDING_REASON.ly}`);
  });
});

describe("LTP – prior periods net sales by store", () => {
  it("23 periods, newest first, figures as the tab has them, blank (null) where the tab is empty", async () => {
    const payload = await dec17DailySummary();
    expect(payload.priorPeriods.map((period) => period.label)).toEqual(LTP_PERIODS);
    expect(payload.priorPeriods).toHaveLength(23);
    const view = buildStorePerformanceView(dec17Sources(payload), {}, ALL_REPORT_STORE_IDS);
    const periods = view.sales.priorPeriods;
    expect(periods.map((period) => period.label)).toEqual(LTP_PERIODS);
    expect(periods[0]).toMatchObject({ label: "P11-26", basis: "In-store + SFS + BOPIS" });
    expect(periods.find((period) => period.label === "P7-26")?.basis).toBe("In-store + SFS + BOPIS");
    expect(periods.find((period) => period.label === "P6-26")?.basis).toBe("In-store only");
    expect(periods[0].byStore[DODGE]).toBe(ltpValue(5, 0));
    expect(periods[0].total).toBe([0, 1, 2, 3, 4, 5, 6].reduce((sum, index) => sum + ltpValue(index, 0)!, 0));
    const oldest = periods.at(-1)!;
    expect(oldest.byStore[KEARNEY], "an empty cell is blank, never 0").toBeNull();
    expect(oldest.total, "a total over a blank store is blank").toBeNull();
    const model = storePerformanceForModel(view) as { ltp_prior_periods_net_sales: { periods: { period: string; by_store: Record<string, string> }[] } };
    expect(model.ltp_prior_periods_net_sales.periods).toHaveLength(23);
    expect(model.ltp_prior_periods_net_sales.periods.at(-1)?.by_store["Kearney (0066)"]).toBe("blank");
  });
});

describe("YTD SFS and BOPIS", () => {
  it("each store's and the total's YTD SFS and BOPIS net sales are on the Sales tab and reach the AI", async () => {
    const view = buildStorePerformanceView(dec17Sources(await dec17DailySummary()), { tab: "sales", window: "ytd" }, ALL_REPORT_STORE_IDS);
    expect(view.sales.rows.map((row) => [row.sfsNet, row.bopisNet])).toEqual([0, 1, 2, 3, 4, 5, 6].map((index) => [1_200 * (index + 1), 120 * (index + 1)]));
    expect(view.sales.totals).toMatchObject({ sfsNet: 1_200 * 28, bopisNet: 120 * 28 });
    const model = storePerformanceForModel(view) as { total: Record<string, string> };
    expect(model.total).toMatchObject({ ship_from_store_net_sales: "$33,600", bopis_net_sales: "$3,360" });
  });
});
