import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { relativizePartTargets } from "@/lib/reporting/workbook";

import { storePerformanceForModel } from "./for-model";
import { filtersFromRequest, storeIdsInScope } from "./load-view";
import { parseWovenScheduleCsv } from "./parse-woven-csv";
import { REPORT_STORES, resolveReportStore } from "./stores";
import { SYNTHETIC_STORES, syntheticSources } from "./synthetic-fixture";
import { buildStorePerformanceView } from "./view";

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

  it("labor: the Labor Review's hours, Woven's for last year, Labor Plan pending", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor", storeId: SYNTHETIC_STORES.dodge }, null);
    const row = view.labor.rows[0];
    expect(row.scheduledHours).toBe(600);
    expect(row.scheduledHoursLy).toBe(500);
    expect(row.salesPerScheduledHour).toBe(50);
    expect(row.laborPlan).toBeNull();
    expect(row.actualPctOfPlan).toBeNull();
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

describe("what the AI reads", () => {
  it("gives the page's figures and every missing one as pending with why", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor" }, null);
    const out = storePerformanceForModel(view) as { by_store: Record<string, string>[] };
    expect(out.by_store[0].labor_plan).toMatch(/^pending: Labor Plan/);
    expect(JSON.stringify(out)).not.toMatch(/"labor_plan":"0/);
  });

  it("with nothing imported, or no store in scope, gives no figure", () => {
    // The fixture now carries a Production & Waste file (for the Month window), so "nothing imported" clears it too.
    const empty = { ...syntheticSources(), dailySummary: null, consolidated: null, laborReview: null, productionWaste: null, schedule: [] };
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
