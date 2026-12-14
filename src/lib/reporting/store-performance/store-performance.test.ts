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

describe("what the AI reads", () => {
  it("gives the page's figures and every missing one as pending with why", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "labor" }, null);
    const out = storePerformanceForModel(view) as { by_store: Record<string, string>[] };
    expect(out.by_store[0].labor_plan).toMatch(/^pending: Labor Plan/);
    expect(JSON.stringify(out)).not.toMatch(/"labor_plan":"0/);
  });

  it("with nothing imported, or no store in scope, gives no figure", () => {
    const empty = { ...syntheticSources(), dailySummary: null, consolidated: null, laborReview: null, schedule: [] };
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
