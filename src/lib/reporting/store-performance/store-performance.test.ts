import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { relativizePartTargets } from "@/lib/reporting/workbook";

import { storePerformanceForModel } from "./for-model";
import { filtersFromRequest, storeIdsInScope } from "./load-view";
import { parseImportFile } from "./parse-file";
import { parseWovenLaborPlanCsv, parseWovenScheduleCsv } from "./parse-woven-csv";
import { REPORT_STORES, resolveReportStore } from "./stores";
import { SYNTHETIC_STORES, syntheticSources } from "./synthetic-fixture";
import { PLAN_GAP, buildStorePerformanceView } from "./view";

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

  it("labor: the Labor Review's hours, Woven's for last year, and Woven's Labor Plan for the period's complete weeks", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor", storeId: SYNTHETIC_STORES.dodge }, null);
    const row = view.labor.rows[0];
    expect(row.scheduledHours).toBe(600);
    expect(row.scheduledHoursLy).toBe(500);
    expect(row.salesPerScheduledHour).toBe(50);
    // Was null ("pending") until Woven's Labor Plan CSV (Pau, 14 Dec 2026): now the plan of the period's two complete weeks.
    expect(row.laborPlan).toBe(400);
    expect(row.actualPctOfPlan).toBeCloseTo(257 / 400, 6);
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

  it("the Week window: the week's plan, and Revel's hours worked that week ÷ the plan", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "week" }, [dodge, bellevue]);
    const row = (id: string) => view.labor.rows.find((entry) => entry.store.id === id)!;
    expect(view.labor.planWeeks).toEqual(["2026-11-30"]);
    expect(row(dodge)).toMatchObject({ laborPlan: 200, planWorkedHours: 215, actualPctOfPlan: 1.075, laborPlanGap: null });
    expect(row(bellevue)).toMatchObject({ laborPlan: 50, planWorkedHours: 42, actualPctOfPlan: 0.84 });
    expect(view.labor.totals).toMatchObject({ laborPlan: 250, planWorkedHours: 257 });
    expect(view.labor.totals?.actualPctOfPlan).toBeCloseTo(1.028, 6);
    const card = (id: string) => view.labor.cards.find((entry) => entry.id === id)!;
    expect(card("labor-plan").value).toBe("250.0 h");
    expect(card("pct-of-plan").value).toBe("102.8%");
  });

  it("a week with no plan in the file is \"No plan in Woven\" for the store and for any total over it, never an estimate", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "week" }, [dodge, kearney]);
    const k = view.labor.rows.find((entry) => entry.store.id === kearney)!;
    expect(k).toMatchObject({ laborPlan: null, actualPctOfPlan: null, laborPlanGap: PLAN_GAP.no_plan, actualPctGap: PLAN_GAP.no_plan });
    expect(PLAN_GAP.no_plan.label).toBe("No plan in Woven");
    expect(view.labor.totals).toMatchObject({ laborPlan: null, actualPctOfPlan: null, laborPlanGap: PLAN_GAP.no_plan });
    expect(view.labor.cards.find((entry) => entry.id === "labor-plan")).toMatchObject({ value: null, pendingLabel: "No plan in Woven" });
    expect(view.summary.points.join(" ")).toMatch(/No plan in Woven for Kearney/);
  });

  it("period to date adds up only its complete weeks, and compares Revel's hours for those same weeks", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "ptd" }, [dodge, bellevue]);
    expect(view.labor.planWeeks, "Dec 7–12 is not a complete week").toEqual(["2026-11-23", "2026-11-30"]);
    const d = view.labor.rows.find((entry) => entry.store.id === dodge)!;
    expect(d, "Week 1 from Revel's days (7 × 6 h), Week 2 from the Labor Review (215 h)").toMatchObject({ laborPlan: 400, planWorkedHours: 257 });
    const week = (label: string) => view.labor.weeks.find((entry) => entry.label === label)!;
    expect(week("Week 2").laborPlan).toBe(250);
    expect(week("Week 3")).toMatchObject({ laborPlan: null, laborPlanGap: PLAN_GAP.week_incomplete });
    expect(view.summary.points.join(" ")).toMatch(/Labor Plan for the 2 complete weeks Nov 23 – Dec 6, 2026 was 490\.0 h/);
  });

  it("a window with no complete week, a year before the plan starts, and no plan imported: each says why", () => {
    const day = buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "day" }, [dodge]);
    expect(day.labor.totals).toMatchObject({ laborPlan: null, laborPlanGap: PLAN_GAP.no_complete_week });
    const ytd = buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "ytd" }, [dodge]);
    expect(ytd.labor.totals, "no plan before Nov 23").toMatchObject({ laborPlan: null, laborPlanGap: PLAN_GAP.no_plan });
    const none = buildStorePerformanceView({ ...syntheticSources(), laborPlan: [], laborPlanSource: null }, { tab: "labor", window: "week" }, [dodge]);
    expect(none.labor.totals).toMatchObject({ laborPlan: null, laborPlanGap: PLAN_GAP.not_imported });
  });

  it("the AI reads the plan, the weeks it covers, and \"No plan in Woven\" with why", () => {
    const out = storePerformanceForModel(buildStorePerformanceView(syntheticSources(), { tab: "labor", window: "week" }, [dodge, kearney])) as Record<string, unknown> & {
      by_store: Record<string, string>[];
    };
    const row = (name: RegExp) => out.by_store.find((entry) => name.test(entry.store))!;
    expect(row(/Omaha Dodge/)).toMatchObject({ labor_plan: "200.0 h", actual_pct_of_plan: "107.5%" });
    expect(row(/Kearney/).labor_plan).toMatch(/^No plan in Woven: /);
    expect(out.labor_plan_weeks).toMatch(/Nov 30 – Dec 6, 2026/);
  });
});

describe("what the AI reads", () => {
  it("gives the page's figures and every missing one as pending with why", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor" }, null);
    const out = storePerformanceForModel(view) as { by_store: Record<string, string>[] };
    // Was "pending: Labor Plan…" until Woven's Labor Plan CSV (Pau, 14 Dec 2026). The first store, Kearney, has no plan
    // for the week of Nov 30, so the AI reads why, in the page's words, never a number.
    expect(out.by_store[0].store).toMatch(/Kearney/);
    expect(out.by_store[0].labor_plan).toMatch(/^No plan in Woven: /);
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
