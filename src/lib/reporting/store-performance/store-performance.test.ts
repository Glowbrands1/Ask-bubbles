import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { relativizePartTargets } from "@/lib/reporting/workbook";

import { storePerformanceForModel } from "./for-model";
import { filtersFromRequest, storeIdsInScope } from "./load-view";
import { parseImportFile } from "./parse-file";
import { parseWovenDailyLaborPlanCsv, parseWovenLaborPlanCsv, parseWovenScheduleCsv } from "./parse-woven-csv";
import { REPORT_STORES, resolveReportStore } from "./stores";
import { SYNTHETIC_STORES, syntheticSources, syntheticSourcesSundayWeek, syntheticSourcesWithDailyPlan } from "./synthetic-fixture";
import { PLAN_GAP, buildStorePerformanceView, currentSummary, fmtDayRuns, isPlanPending, planPendingGap } from "./view";

/*
 * Store Performance (Pau, 14 Dec 2026). Every figure here is made up (`synthetic-fixture.ts`): this repository is
 * public, so no real store's sales or hours are ever written into a test.
 */

const GLOBAL = { unrestricted: true, locationIds: [], areaLabel: null, level: "global" as const };
const DODGE_ONLY = { unrestricted: false, locationIds: ["loc-264"], areaLabel: null, level: "location" as const };

describe("the seven stores", () => {
  it("are the seven Pau listed, and only those", () => {
    expect(REPORT_STORES.map((store) => store.number)).toEqual(["0066", "0067", "0219", "0225", "0236", "0264", "0309"]);
  });

  it("resolve by the files' numbers and names; 0309 is the roster's Dawley Farms store", () => {
    expect(resolveReportStore("0264 - NE Omaha Dodge")?.id).toBe("loc-264");
    expect(resolveReportStore("264")?.id).toBe("loc-264");
    expect(resolveReportStore("MO Lees Summit")?.number).toBe("0219");
    expect(resolveReportStore("SD Dawley Farms")?.number).toBe("0309");
    expect(resolveReportStore("0309")?.id).toBe("loc-338");
    expect(resolveReportStore("0101 - Somewhere Else")).toBeNull();
  });

  it("a manager sees only their own report stores; a global admin all seven", () => {
    expect(storeIdsInScope(GLOBAL)).toHaveLength(7);
    expect(storeIdsInScope(DODGE_ONLY)).toEqual(["loc-264"]);
    expect(storeIdsInScope({ ...DODGE_ONLY, locationIds: ["loc-999"] })).toEqual([]);
  });

  it("filters from the URL or the AI accept only known values", () => {
    expect(filtersFromRequest({ tab: "labor", window: "WTD", store: "Omaha Dodge" })).toEqual({ tab: "labor", window: "wtd", storeId: "loc-264" });
    expect(filtersFromRequest({ tab: "drop table", window: "forever", store: "nowhere" })).toEqual({});
  });
});

describe("the Woven CSV", () => {
  const csv = (rows: string[]) => ["store,date,scheduled hours,actual hours", ...rows].join("\n");

  it("a trailing run of zeros is not published (pending); a zero inside the schedule stays a real zero", () => {
    const payload = parseWovenScheduleCsv(
      csv(["0066 Kearney,2026-11-25,12,", "0066 Kearney,2026-11-26,0,", "0066 Kearney,2026-11-27,14,", "0066 Kearney,2026-11-28,0,", "0066 Kearney,2026-11-29,0,"]),
    );
    const byDate = Object.fromEntries(payload.days.map((day) => [day.date, day]));
    expect(byDate["2026-11-26"]).toMatchObject({ scheduledHours: 0, status: "scheduled" });
    expect(byDate["2026-11-28"]).toMatchObject({ scheduledHours: null, status: "not_published" });
    expect(byDate["2026-11-29"]).toMatchObject({ scheduledHours: null, status: "not_published" });
    expect(byDate["2026-11-25"].actualHours, "blank actual hours are pending, never 0").toBeNull();
  });

  it("drops a store that is not one of the seven and says so", () => {
    const payload = parseWovenScheduleCsv(csv(["0066 Kearney,2026-11-25,12,", "0999 Elsewhere,2026-11-25,10,"]));
    expect(payload.days.map((day) => day.storeId)).toEqual(["loc-66"]);
    expect(payload.excluded.join(" ")).toContain("Elsewhere");
  });
});

describe("the view", () => {
  const FIXTURE_STORES = Object.values(SYNTHETIC_STORES);

  // Reported 15 Dec 2026: "why i cant click dec 14". Dec 14 had a Consolidated pack but no Daily Summary
  // workbook; the view took the Dec 13 Daily Summary, so Dec 14 showed Dec 13 and its chip led nowhere.
  it("why i cant click dec 14: a newer Consolidated pack's summary beats an older Daily Summary", () => {
    const base = syntheticSources();
    const daily = base.dailySummary!;
    const newer = { ...daily.payload, asOf: "2026-12-13" };
    const sources = {
      ...base,
      consolidated: { ...base.consolidated!, payload: { ...base.consolidated!.payload, asOf: "2026-12-13", summary: newer } },
      reportDates: ["2026-12-13", "2026-12-12"],
    };
    expect(currentSummary(sources.dailySummary, sources.consolidated)?.asOf).toBe("2026-12-13");
    const view = buildStorePerformanceView(sources, {}, FIXTURE_STORES);
    expect(view.asOf).toBe(view.reportDates[0]);
    // A tie keeps the Daily Summary workbook.
    const tie = { ...base.consolidated!, payload: { ...base.consolidated!.payload, summary: { ...daily.payload } } };
    expect(currentSummary(daily, tie)).toBe(daily.payload);
  });

  // "pls make sure this doesnt happen again in any other dates moving forward": whatever files a date has,
  // its chip is the one highlighted, and a page that can only show an earlier day says so (the AI reads it too).
  it("every report date's chip opens that date, or says which earlier day it shows", () => {
    const base = syntheticSources();
    const dates = ["2026-12-15", "2026-12-14", "2026-12-13", "2026-12-12"];
    for (const reportDate of dates) {
      const view = buildStorePerformanceView({ ...base, reportDates: dates, reportDate }, {}, FIXTURE_STORES);
      expect(view.reportDate).toBe(reportDate);
      const chosen = dates.filter((date) => date === view.reportDate);
      expect(chosen).toHaveLength(1);
      if (view.asOf === reportDate) {
        expect(view.reportDateNote).toBeNull();
      } else {
        expect(view.asOf! < reportDate).toBe(true);
        expect(view.reportDateNote).toContain("these figures are through Dec 12, 2026");
        expect(view.summary.points[0]).toBe(view.reportDateNote);
        expect(JSON.stringify(storePerformanceForModel(view))).toContain(view.reportDateNote!);
      }
    }
  });

  it("totals the stores and compares with the same days last year", () => {
    const view = buildStorePerformanceView(syntheticSources(), {}, FIXTURE_STORES);
    expect(view.filters).toMatchObject({ tab: "sales", window: "ptd" });
    expect(view.sales.totals?.inStoreNet).toBe(65_000);
    expect(view.sales.totals?.lyNet).toBe(65_000);
    expect(view.sales.strongest[0]?.store.id).toBe(SYNTHETIC_STORES.dodge);
    expect(view.sales.weakest[0]?.store.id).toBe(SYNTHETIC_STORES.bellevue);
  });

  it("a store the files do not report leaves the total pending, never a partial sum", () => {
    const view = buildStorePerformanceView(syntheticSources(), {}, null);
    expect(view.sales.rows).toHaveLength(7);
    expect(view.sales.totals?.inStoreNet).toBeNull();
  });

  it("year to date without last year's sales: last year is pending, never zero, and no store is ranked", () => {
    const view = buildStorePerformanceView(syntheticSources(), { window: "ytd" }, null);
    expect(view.sales.rows.every((row) => row.lyNet === null && row.vsLy === null)).toBe(true);
    expect(view.sales.strongest).toEqual([]);
  });

  it("labor: the Labor Review's hours, Woven's for last year, and Woven's daily Labor Plan for the period's days", () => {
    const view = buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", storeId: SYNTHETIC_STORES.dodge }, null);
    const row = view.labor.rows[0];
    expect(row.scheduledHours).toBe(600);
    expect(row.scheduledHoursLy).toBe(500);
    expect(row.salesPerScheduledHour).toBe(50);
    // Was 400 h (the period's two complete Monday-to-Sunday weeks of the weekly plan, 14 Dec 2026). Since 15 Dec 2026
    // the plan is the daily plan for every day of the period: Nov 23 – Dec 12, 20 days × 30 h, against 20 × 6 h worked.
    expect(row.laborPlan).toBe(600);
    expect(row.actualPctOfPlan).toBeCloseTo(120 / 600, 6);
    const unpublished = view.labor.upcoming.filter((day) => day.date >= "2026-12-21");
    expect(unpublished.length).toBeGreaterThan(0);
    expect(unpublished.every((day) => day.scheduledHours === null)).toBe(true);
  });

  it("a manager's view holds only their stores", () => {
    const view = buildStorePerformanceView(syntheticSources(), {}, ["loc-264"]);
    expect(view.sales.rows.map((row) => row.store.id)).toEqual(["loc-264"]);
    expect(buildStorePerformanceView(syntheticSources(), {}, []).storeChoices).toEqual([]);
  });
});

describe("the Week window (Pau, 14 Dec 2026: \"a Week window plus a dropdown of full fiscal weeks, Monday to Sunday … No estimates: anything missing shows No data\")", () => {
  const { dodge, bellevue, kearney } = SYNTHETIC_STORES;
  const FIXTURE_STORES = Object.values(SYNTHETIC_STORES);

  it("the URL or the AI may ask for a week by its Monday, YYYY-MM-DD, nothing else", () => {
    expect(filtersFromRequest({ window: "week", week: "2026-11-30" })).toEqual({ window: "week", week: "2026-11-30" });
    expect(filtersFromRequest({ window: "week", week: "last week" })).toEqual({ window: "week" });
    expect(filtersFromRequest({ window: "month" })).toEqual({});
  });

  it("offers this fiscal year's complete Monday–Sunday weeks, newest first, and defaults to the latest complete one", () => {
    const view = buildStorePerformanceView(syntheticSources(), { window: "week" }, FIXTURE_STORES);
    expect(view.windowsAvailable).toEqual(["day", "wtd", "ptd", "ytd", "week"]);
    expect(view.weekChoices[0]).toEqual({ key: "2026-11-30", label: "Nov 30 – Dec 6, 2026" });
    expect(view.weekChoices.at(-1)?.key, "the fiscal year's first week").toBe("2025-12-29");
    expect(view.weekChoices).toHaveLength(49);
    expect(view.weekChoices.map((choice) => choice.key), "the week of Dec 7 is not complete on Dec 12").not.toContain("2026-12-07");
    expect(view.filters.week).toBe("2026-11-30");
    expect(view.windowDates, "last year: the same fiscal week, 364 days earlier").toEqual({ start: "2026-11-30", end: "2026-12-06", lyStart: "2025-12-01", lyEnd: "2025-12-07" });
    expect(buildStorePerformanceView(syntheticSources(), { window: "week", week: "2026-12-07" }, FIXTURE_STORES).filters.week, "an incomplete week falls back to the latest complete one").toBe("2026-11-30");
    expect(buildStorePerformanceView(syntheticSources(), { window: "week", week: "2026-12-01" }, FIXTURE_STORES).filters.week, "not a fiscal Monday").toBe("2026-11-30");
  });

  it("sales add up Revel's days; a store missing any day of the week is No data, and so is the total over it", () => {
    const view = buildStorePerformanceView(syntheticSources(), { window: "week" }, FIXTURE_STORES);
    const row = (id: string) => view.sales.rows.find((entry) => entry.store.id === id)!;
    expect(row(dodge)).toMatchObject({ inStoreNet: 7_000, transactions: 140, avgTicket: 50, laborCost: 700 });
    expect(row(kearney).inStoreNet, "Kearney's days after Nov 30 are not in the files").toBeNull();
    expect(view.sales.totals?.inStoreNet, "a total over a store with no data is no total").toBeNull();
    expect(row(dodge).lyNet, "no day-by-day sales for last year: No data, never estimated").toBeNull();
    expect(row(dodge).sfsNet).toBeNull();
    expect(row(dodge).kpiRank).toBeNull();
    expect(view.sales.strongest).toEqual([]);
    expect(buildStorePerformanceView(syntheticSources(), { window: "week" }, [dodge, bellevue]).sales.totals?.inStoreNet).toBe(14_000);
    const first = buildStorePerformanceView(syntheticSources(), { window: "week", week: "2026-11-23" }, FIXTURE_STORES);
    expect(first.sales.totals?.inStoreNet, "every store has Nov 23–29").toBe(21_000);
  });

  it("a week before the day-by-day rows start is No data for every store", () => {
    const view = buildStorePerformanceView(syntheticSources(), { window: "week", week: "2026-11-16" }, FIXTURE_STORES);
    expect(view.windowDates).toMatchObject({ start: "2026-11-16", end: "2026-11-22" });
    expect(view.sales.rows.every((row) => row.inStoreNet === null && row.transactions === null)).toBe(true);
    expect(view.summary.points.join(" ")).toContain("No sales data for the week of Nov 16 – Nov 22, 2026");
    expect(view.production.rows.every((row) => row.wasteTotal === null), "the waste file starts Nov 23").toBe(true);
  });

  it("labor: the Labor Review's tab for the week when it has the store, else Woven's days; last year from Woven", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "week" }, [dodge, bellevue]);
    const row = (id: string) => view.labor.rows.find((entry) => entry.store.id === id)!;
    expect(view.labor.scheduledSource).toBe("Labor Review — Week 2");
    expect(row(dodge)).toMatchObject({ scheduledHours: 222, revelHours: 215 });
    expect(row(bellevue).scheduledHours, "not on the tab: 7 Woven days × 30 h").toBe(210);
    expect(row(bellevue).revelHours, "7 Revel days × 6 h").toBe(42);
    expect(row(dodge).scheduledHoursLy, "Dec 1–7, 2025: 7 days × 25 h").toBe(175);
    expect(row(dodge).salesPerScheduledHourLy).toBeNull();
    expect(view.labor.weeks).toEqual([]);
    expect(view.labor.upcoming, "a complete week has nothing still ahead").toEqual([]);
    expect(view.labor.days.map((day) => day.date)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(view.labor.days[0].lyDate).toBe("2025-12-01");
  });

  it("production and waste add up the dated events inside the file's period; a store without one had none", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "production", window: "week" }, FIXTURE_STORES);
    const row = (id: string) => view.production.rows.find((entry) => entry.store.id === id)!;
    expect(row(dodge)).toMatchObject({ wasteTotal: 10, finishedGoodQty: 2, productionEvents: 2, productionDays: 1, unitsProduced: 40, productionValue: 80 });
    expect(row(bellevue)).toMatchObject({ wasteTotal: 0, productionEvents: 0 });
    expect(view.production.totals?.wasteTotal).toBe(10);
    const older = { ...syntheticSources().productionWaste!, payload: { ...syntheticSources().productionWaste!.payload, daily: undefined } };
    const before = buildStorePerformanceView({ ...syntheticSources(), productionWaste: older }, { tab: "production", window: "week" }, FIXTURE_STORES);
    expect(before.production.totals?.wasteTotal, "an import from before the Week window has no days: No data").toBeNull();
  });

  it("the district and store filters still apply", () => {
    const view = buildStorePerformanceView(syntheticSources(), { window: "week", district: "District A" }, FIXTURE_STORES);
    expect(view.sales.rows.map((row) => row.store.id).sort()).toEqual([bellevue, dodge].sort());
    expect(view.sales.totals?.inStoreNet).toBe(14_000);
  });

  it("the AI reads the week's figures and every missing one as no data", () => {
    const out = storePerformanceForModel(buildStorePerformanceView(syntheticSources(), { window: "week" }, [dodge])) as Record<string, unknown> & { by_store: Record<string, string>[] };
    expect(out.week).toBe("2026-11-30");
    expect(out.by_store[0].in_store_net_sales).toBe("$7,000");
    expect(out.by_store[0].last_year).toMatch(/^no data: /);
    expect(JSON.stringify(out)).not.toMatch(/"last_year":"\$/);
  });
});

describe("Woven's Labor Plan (Pau, 14 Dec 2026: \"fill 'Labor Plan' from it for the selected window (sum complete Mon–Sun weeks) … Weeks with no plan in the file show 'No plan in Woven', not an estimate\")", () => {
  const { dodge, bellevue, kearney } = SYNTHETIC_STORES;
  const CSV = [
    "store,week_start,week_end,planned_hours",
    "0264 NE Omaha Dodge,2026-11-23,2026-11-29,100.00",
    "0264 NE Omaha Dodge,2026-11-30,2026-12-06,",
    "0067 NE Bellevue,2026-11-30,2026-12-06,90.50",
    "9999 XX Elsewhere,2026-11-30,2026-12-06,50.00",
  ].join("\n");

  it("reads the CSV by its headers: a blank week has no plan (null, never zero); other stores are left out and named", async () => {
    const payload = parseWovenLaborPlanCsv(CSV);
    expect(payload.weeks).toEqual([
      { storeId: dodge, weekStart: "2026-11-23", plannedHours: 100 },
      { storeId: dodge, weekStart: "2026-11-30", plannedHours: null },
      { storeId: bellevue, weekStart: "2026-11-30", plannedHours: 90.5 },
    ]);
    expect(payload.excluded).toEqual(["9999 XX Elsewhere"]);
    expect(await parseImportFile("woven_labor_plan.csv", new TextEncoder().encode(CSV)), "recognised by its headers").toMatchObject({ kind: "woven_labor_plan" });
    expect(() => parseWovenLaborPlanCsv("store,week_start,week_end,planned_hours\n0264 NE Omaha Dodge,2026-12-01,2026-12-07,10"), "a week from Tuesday").toThrow(/Monday to Sunday/);
  });

  // Until 15 Dec 2026 the weekly plan was summed over a window's complete Monday-to-Sunday weeks (Day and Week to date
  // read "No full week"). Since then every Labor Plan figure is Woven's daily plan for exactly the window's days, and
  // the weekly CSV, still accepted on import, is never used for a figure: these tests assert that instead.
  it("the weekly plan is never used for a figure: with no daily plan, every window is Pending, naming the days", () => {
    const sources = syntheticSources(); // no daily plan imported
    for (const window of ["day", "wtd", "ptd", "ytd", "week"] as const) {
      const view = buildStorePerformanceView(sources, { tab: "labor", window }, [dodge, bellevue, kearney]);
      expect(view.labor.totals, window).toMatchObject({ laborPlan: null, actualPctOfPlan: null });
      expect(isPlanPending(view.labor.totals?.laborPlanGap), window).toBe(true);
      expect(view.labor.rows.every((row) => row.laborPlan === null && isPlanPending(row.laborPlanGap)), window).toBe(true);
      expect(JSON.stringify(view.labor), window).not.toMatch(/No full week|No plan in Woven|Week not over/);
    }
    const week = buildStorePerformanceView(sources, { tab: "labor", window: "week" }, [dodge]);
    expect(week.labor.totals?.laborPlanGap?.reason).toBe("No daily Labor Plan from Woven yet for Nov 30 – Dec 6, 2026. A missing day is never estimated.");
    expect(week.labor.cards.find((entry) => entry.id === "labor-plan")).toMatchObject({ value: null, pendingLabel: "Pending" });
  });
});

describe("what the AI reads", () => {
  it("gives the page's figures and every missing one as pending with why", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor" }, null);
    const out = storePerformanceForModel(view) as { by_store: Record<string, string>[] };
    // Was "No plan in Woven: …" while the weekly plan was used (Pau, 14 Dec 2026). The daily plan drives every window
    // since 15 Dec 2026, and this fixture has none, so the AI reads "Pending" with the days named, never a number.
    expect(out.by_store[0].store).toMatch(/Kearney/);
    expect(out.by_store[0].labor_plan).toMatch(/^Pending: No daily Labor Plan from Woven yet for Nov 23 – Dec 12, 2026\./);
    expect(JSON.stringify(out)).not.toMatch(/"labor_plan":"0/);
  });

  it("with nothing imported, or no store in scope, gives no figure", () => {
    // The fixture now carries a Production & Waste file (for the Week window), so "nothing imported" clears it too;
    // and, for Par value (Pau, 14 Dec 2026), a Production file, a display form and a cost export.
    const empty = {
      ...syntheticSources(),
      dailySummary: null,
      consolidated: null,
      laborReview: null,
      production: null,
      productionWaste: null,
      displayPar: null,
      itemCosts: null,
      schedule: [],
    };
    expect(storePerformanceForModel(buildStorePerformanceView(empty, {}, null))).toMatchObject({ figures: "none" });
    expect(storePerformanceForModel(buildStorePerformanceView(syntheticSources(), {}, []))).toMatchObject({ figures: "none" });
  });
});

describe("workbooks ExcelJS cannot open as saved", () => {
  it("relativizes absolute part targets and drops comment and drawing parts, leaving values alone", async () => {
    const zip = new JSZip();
    zip.file(
      "xl/worksheets/_rels/sheet1.xml.rels",
      '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="/xl/comments/comment1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="/xl/tables/table1.xml"/></Relationships>',
    );
    zip.file("xl/worksheets/sheet1.xml", '<worksheet><sheetData><row r="1"><c r="A1"><v>42</v></c></row></sheetData><legacyDrawing r:id="rId1"/></worksheet>');
    zip.file("xl/comments/comment1.xml", "<comments/>");
    const bytes = await zip.generateAsync({ type: "arraybuffer" });
    const fixed = await JSZip.loadAsync((await relativizePartTargets(bytes))!);
    const rels = await fixed.file("xl/worksheets/_rels/sheet1.xml.rels")!.async("string");
    expect(rels).not.toContain("comments");
    expect(rels).toContain('Target="../tables/table1.xml"');
    const sheet = await fixed.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet).toContain("<v>42</v>");
    expect(sheet).not.toContain("legacyDrawing");
    expect(fixed.file("xl/comments/comment1.xml")).toBeNull();
  });
});

const DAILY_PLAN_REPORT =
  'Pau, 15 Dec 2026: "In Ask Bubbles Store Performance > Labor, Labor Plan currently only sums complete Mon–Sun weeks, so Day and Week-to-date show \'NO FULL WEEK\'. Add support for a daily labor plan file (columns: store, date, planned_hours) from the Woven import, store it per store per day, and when daily plan rows exist, compute Labor Plan and Actual % of Plan (Revel worked ÷ plan) by summing the daily plan for exactly the days in the selected window. Fall back to the current full-week logic only when no daily rows exist. Never estimate a missing day; show it as pending."';

describe(DAILY_PLAN_REPORT, () => {
  const { dodge, bellevue, kearney } = SYNTHETIC_STORES;
  const CSV = [
    "store,date,planned_hours",
    "0264 NE Omaha Dodge,2026-12-14,30",
    "0264 NE Omaha Dodge,2026-12-15,",
    "0067 NE Bellevue,12/14/2026,8.5",
    "0101 Somewhere Else,2026-12-14,9",
  ].join("\n");

  it("reads the daily plan CSV by its headers: a blank day has no plan (null, never zero); other stores are left out and named", async () => {
    const payload = parseWovenDailyLaborPlanCsv(CSV);
    expect(payload.days).toEqual([
      { storeId: dodge, date: "2026-12-14", plannedHours: 30 },
      { storeId: bellevue, date: "2026-12-14", plannedHours: 8.5 },
      { storeId: dodge, date: "2026-12-15", plannedHours: null },
    ]);
    expect(payload.excluded).toEqual(["0101 Somewhere Else"]);
    expect(await parseImportFile("woven_daily_labor_plan.csv", new TextEncoder().encode(CSV)), "recognised by its headers").toMatchObject({
      kind: "woven_labor_plan_daily",
      firstDate: "2026-12-14",
      lastDate: "2026-12-15",
    });
    // Neither of the other two Woven CSVs is read as the daily plan.
    expect(await parseImportFile("w.csv", new TextEncoder().encode("store,date,scheduled hours,actual hours\n0264 NE Omaha Dodge,2026-12-14,30,"))).toMatchObject({ kind: "woven_schedule" });
    expect(await parseImportFile("p.csv", new TextEncoder().encode("store,week_start,week_end,planned_hours\n0264 NE Omaha Dodge,2026-12-14,2026-12-20,200"))).toMatchObject({ kind: "woven_labor_plan" });
  });

  it("Day: the day's plan and Revel's hours worked that day ÷ it, not \"No full week\"", () => {
    const view = buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", window: "day" }, [dodge]);
    expect(view.labor.planDays).toEqual({ start: "2026-12-12", end: "2026-12-12", count: 1 });
    expect(view.labor.totals).toMatchObject({ laborPlan: 30, planWorkedHours: 6, actualPctOfPlan: 0.2, laborPlanGap: null, actualPctGap: null });
    const card = (id: string) => view.labor.cards.find((entry) => entry.id === id)!;
    expect(card("labor-plan")).toMatchObject({ value: "30.0 h" });
    expect(card("labor-plan").pendingLabel, "was \"No full week\"").toBeUndefined();
    expect(card("pct-of-plan").value).toBe("20.0%");
  });

  it("Week to date: the plan for exactly Dec 7–12 (6 days), and Revel's hours worked on those same days ÷ it", () => {
    const view = buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", window: "wtd" }, [dodge]);
    expect(view.labor.planDays).toEqual({ start: "2026-12-07", end: "2026-12-12", count: 6 });
    expect(view.labor.totals).toMatchObject({ laborPlan: 180, planWorkedHours: 36, actualPctOfPlan: 0.2, laborPlanGap: null });
    expect(view.labor.cards.find((entry) => entry.id === "labor-plan")?.helper).toMatch(/daily Labor Plan, 6 days Dec 7 – Dec 12, 2026/);
    expect(view.summary.points.join(" ")).toMatch(/Labor Plan for the 6 days Dec 7 – Dec 12, 2026 was 180\.0 h; Revel shows 36\.0 h worked, 20\.0% of plan/);
    // The Labor Review's Week 3 is Dec 7–12: its plan is those six days' too.
    const ptd = buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", window: "ptd" }, [dodge]);
    expect(ptd.labor.weeks.find((week) => week.label === "Week 3")).toMatchObject({ laborPlan: 180, revelHours: 118, laborPlanGap: null });
    expect(ptd.labor.totals, "Nov 23 – Dec 12: 20 days × 30 h, against 20 × 6 h from Revel").toMatchObject({ laborPlan: 600, planWorkedHours: 120 });
  });

  it("a day with no plan is pending for the store and for any total over it, with the day named — never estimated", () => {
    const view = buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", window: "wtd" }, [dodge, bellevue, kearney]);
    const row = (id: string) => view.labor.rows.find((entry) => entry.store.id === id)!;
    expect(row(dodge)).toMatchObject({ laborPlan: 180, planPendingDays: [] });
    expect(row(bellevue), "Dec 12 is blank in the file").toMatchObject({ laborPlan: null, actualPctOfPlan: null, laborPlanGap: planPendingGap(["2026-12-12"]), planPendingDays: ["2026-12-12"] });
    expect(row(kearney).planPendingDays, "no daily rows for Kearney: every day pending, not the weekly plan").toHaveLength(6);
    // Was "Plan pending" (15 Dec 2026, PR 1308); the label is now "Pending" with the dates in the note.
    expect(PLAN_GAP.pending.label).toBe("Pending");
    expect(view.labor.totals).toMatchObject({ laborPlan: null, actualPctOfPlan: null, laborPlanGap: planPendingGap(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]) });
    expect(view.labor.cards.find((entry) => entry.id === "labor-plan")).toMatchObject({ value: null, pendingLabel: "Pending" });
    expect(view.labor.days.find((day) => day.date === "2026-12-11")?.laborPlan, "Kearney has no plan that day either").toBeNull();
    expect(view.summary.points.join(" ")).toMatch(/daily Labor Plan has no plan yet for Kearney, Bellevue on Dec 7 – Dec 12, 2026, so the Labor Plan and Actual % of plan are pending/);
    expect(JSON.stringify(view.labor.totals)).not.toMatch(/"laborPlan":\d/);
  });

  // Was "falls back to the full-week logic only when no daily rows exist" (PR 1308). There is no fallback since
  // 15 Dec 2026: a store with no daily rows is Pending, whatever weekly plan exists.
  it("never falls back to a weekly plan: a store with no daily rows is Pending for every day", () => {
    const kearneyOnly = buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", window: "wtd" }, [kearney]);
    expect(kearneyOnly.labor.totals).toMatchObject({ laborPlan: null, actualPctOfPlan: null, planPendingDays: ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"] });
    expect(kearneyOnly.labor.totals?.laborPlanGap?.label).toBe("Pending");
  });

  it("the AI reads the daily plan, the days it covers, and \"Pending\" with the days", () => {
    const one = storePerformanceForModel(buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", window: "day" }, [dodge]));
    const dodgeRow = (one.by_store as Record<string, string>[])[0];
    expect(dodgeRow).toMatchObject({ labor_plan: "30.0 h", hours_worked_revel_same_days_as_plan: "6.0 h", actual_pct_of_plan: "20.0%" });
    expect(String(one.labor_plan_days)).toMatch(/exactly the 1 day\(s\) of this window, Dec 12, 2026/);
    expect(one.labor_plan_weeks).toBeUndefined();
    const all = storePerformanceForModel(buildStorePerformanceView(syntheticSourcesWithDailyPlan(), { tab: "labor", window: "wtd" }, [dodge, bellevue]));
    const bellevueRow = (all.by_store as Record<string, unknown>[]).find((entry) => /Bellevue/.test(String(entry.store)))!;
    expect(bellevueRow.labor_plan).toBe("Pending: No daily Labor Plan from Woven yet for Dec 12. A missing day is never estimated.");
    expect(bellevueRow.labor_plan_days_with_no_plan_yet).toEqual(["Dec 12"]);
    expect(String(all.note)).toMatch(/starting "Pending:" means Woven's daily Labor Plan has no plan yet/);
  });
});

const DAILY_ONLY_REPORT =
  'Pau, 15 Dec 2026: "Day and Week to date must show a real Labor Plan and Actual % of plan instead of \\"No full week\\". Marissa confirmed the windows stay as they are: Week to date, Period to date and Year to date, on Buff\'s 4-4-5 fiscal calendar (weeks run Sunday to Saturday). … The Labor Plan for any window = the sum of Woven\'s DAILY plan hours for exactly the days in that window, per store. … Never estimate. If any day in the window has no daily plan for a store, show that store\'s Labor Plan and Actual % of plan as \\"Pending\\", with a short note naming the missing dates. Don\'t fall back to splitting a weekly plan across days."';

describe(DAILY_ONLY_REPORT, () => {
  const { dodge } = SYNTHETIC_STORES;
  /** Sun Dec 6 – Sat Dec 12, 2026; Dodge's plan 10 h … 16 h those days, 99 h the day either side (`synthetic-fixture.ts`). */
  const sundayWeek = syntheticSourcesSundayWeek;

  it("a week to date that starts on a Sunday: the plan for exactly Sun Dec 6 – Sat Dec 12, not \"No full week\"", () => {
    expect(new Date("2026-12-06T12:00:00Z").getUTCDay(), "Dec 6, 2026 is a Sunday").toBe(0);
    const view = buildStorePerformanceView(sundayWeek(), { tab: "labor", window: "wtd" }, [dodge]);
    expect(view.labor.planDays).toEqual({ start: "2026-12-06", end: "2026-12-12", count: 7 });
    // 10 + 11 + … + 16 = 91 h; the 99 h days either side of the week are not in it. Revel: 7 days × 6 h = 42 h.
    expect(view.labor.totals).toMatchObject({ laborPlan: 91, planWorkedHours: 42, planPendingDays: [], laborPlanGap: null, actualPctGap: null });
    expect(view.labor.totals?.actualPctOfPlan).toBeCloseTo(42 / 91, 10);
    const card = (id: string) => view.labor.cards.find((entry) => entry.id === id)!;
    expect(card("labor-plan")).toMatchObject({ value: "91.0 h" });
    expect(card("labor-plan").pendingLabel).toBeUndefined();
    expect(card("pct-of-plan").value).toBe("46.2%");
    expect(JSON.stringify(view)).not.toContain("No full week");
    const out = storePerformanceForModel(view) as { by_store: Record<string, string>[]; labor_plan_days: string };
    expect(out.by_store[0]).toMatchObject({ labor_plan: "91.0 h", hours_worked_revel_same_days_as_plan: "42.0 h", actual_pct_of_plan: "46.2%" });
    expect(out.labor_plan_days).toMatch(/exactly the 7 day\(s\) of this window, Dec 6 – Dec 12, 2026/);
  });

  it("the Day window: the day's own plan", () => {
    const view = buildStorePerformanceView(sundayWeek(), { tab: "labor", window: "day" }, [dodge]);
    expect(view.labor.totals).toMatchObject({ laborPlan: 16, planWorkedHours: 6, actualPctOfPlan: 6 / 16, laborPlanGap: null });
  });

  it("a window missing one day is Pending for the plan and Actual % of plan, naming the date — never estimated", () => {
    const view = buildStorePerformanceView(sundayWeek("2026-12-09"), { tab: "labor", window: "wtd" }, [dodge]);
    const note = "No daily Labor Plan from Woven yet for Dec 9. A missing day is never estimated.";
    expect(view.labor.rows[0]).toMatchObject({ laborPlan: null, actualPctOfPlan: null, planPendingDays: ["2026-12-09"], laborPlanGap: { label: "Pending", reason: note }, actualPctGap: { label: "Pending", reason: note } });
    expect(view.labor.totals).toMatchObject({ laborPlan: null, actualPctOfPlan: null, laborPlanGap: { label: "Pending", reason: note } });
    const card = (id: string) => view.labor.cards.find((entry) => entry.id === id)!;
    expect(card("labor-plan")).toMatchObject({ value: null, pendingLabel: "Pending", pendingReason: note });
    expect(card("pct-of-plan")).toMatchObject({ value: null, pendingLabel: "Pending", pendingReason: note });
    expect(view.labor.days.find((day) => day.date === "2026-12-09")?.laborPlan).toBeNull();
    expect(view.labor.days.find((day) => day.date === "2026-12-08")?.laborPlan, "the other days keep their own plan").toBe(12);
    // Never 6 known days scaled up, nor a weekly plan split across days.
    expect(JSON.stringify(view.labor.totals)).not.toMatch(/"laborPlan":\d/);
    const out = storePerformanceForModel(view) as { by_store: Record<string, unknown>[] };
    expect(out.by_store[0]).toMatchObject({ labor_plan: `Pending: ${note}`, actual_pct_of_plan: `Pending: ${note}`, labor_plan_days_with_no_plan_yet: ["Dec 9"] });
  });

  it("the note stays short: consecutive missing days read as a range, and more than four runs are counted", () => {
    expect(fmtDayRuns(["2026-12-09"])).toBe("Dec 9");
    expect(fmtDayRuns(["2026-12-09", "2026-12-11"])).toBe("Dec 9, Dec 11");
    expect(fmtDayRuns(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-12"])).toBe("Dec 8 – Dec 10, 2026, Dec 12");
    expect(fmtDayRuns(["2026-01-01", "2026-01-03", "2026-01-05", "2026-01-07", "2026-01-09", "2026-01-10", "2026-01-11"])).toBe("Jan 1, Jan 3, Jan 5, Jan 7 and 3 more days");
  });
});
