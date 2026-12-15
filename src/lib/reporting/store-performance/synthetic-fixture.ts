import type {
  ConsolidatedDay,
  ConsolidatedPayload,
  DailySummaryPayload,
  LaborPlanDay,
  DisplayParPayload,
  ItemCostPayload,
  LaborReviewPayload,
  ProductionPayload,
  ProductionWastePayload,
  ScheduleDay,
  WindowFigures,
} from "./types";
import type { StorePerformanceSources } from "./view";

/**
 * MADE-UP FIGURES FOR TESTS. This repository is public, so no real store's
 * sales, hours or labor cost is ever written here: these round numbers are
 * invented, only shaped like the real files. Used by the unit tests and the
 * replay pack's Store Performance case.
 *
 * Three stores report: loc-264 (0264 Omaha Dodge), loc-67 (0067 Bellevue),
 * loc-66 (0066 Kearney). Period to date is 2026-11-23 → 2026-12-12 against
 * 2025-11-24 → 2025-12-13; the year to date has no last-year sales ("No 2025
 * data"), so it must come back pending. Woven's schedule is published through
 * 2026-12-20 and blank after.
 *
 * For the Week window: Revel day-by-day rows from 2026-11-23 to 2026-12-12
 * for Omaha Dodge and Bellevue ($1,000, 20 transactions, 6 hours and $100
 * labor a day); Kearney has them only through 2026-11-30, so its week of
 * Nov 30 – Dec 6 is No data, and every week before Nov 23 is No data for every
 * store. The Labor Review's Week 2 (Nov 30 – Dec 6) has Omaha Dodge at 222 h
 * scheduled, 215 h worked, against Woven's 210 h; its Week 1 tab is empty.
 * Waste events: Omaha Dodge $5 on 2026-11-25 and $10 on 2026-12-02, 2
 * production entries (40 units, $80) on 2026-12-03.
 *
 * Par (display form of 2026-05-12 × MarketMan cost): Omaha Dodge has SKU-A
 * par 10 at $2, SKU-B par 4 at $3 and SKU-C par 2 at its own $5 (the export's
 * $9 for SKU-C is every other store's): 16 units, $42. Bellevue has SKU-A par 5
 * and SKU-D par 6, and SKU-D has no cost, so its par value is "No cost".
 * Kearney is not on the form: "No par". The Production file has Omaha Dodge
 * on hand SKU-A 8, SKU-B 4 and SKU-E 3 (SKU-E is not on the form: "No par").
 */

const figures = (inStore: number, ly: number | null, tx: number, labor: number): WindowFigures => ({
  inStoreNet: inStore,
  sfsNet: 100,
  bopisNet: 50,
  totalNet: inStore + 150,
  lyNet: ly,
  laborCost: labor,
  laborCostLy: ly === null ? null : labor - 100,
  laborPct: labor / (inStore + 150),
  transactionsInStore: tx,
  transactionsTotal: tx + 5,
  transactionsLy: ly === null ? null : tx - 10,
  itemsSold: tx * 3,
  addOnSales: 200,
  laundrySales: 300,
});

export const SYNTHETIC_STORES = {
  dodge: "loc-264",
  bellevue: "loc-67",
  kearney: "loc-66",
} as const;

const dailySummary: DailySummaryPayload = {
  kind: "daily_summary",
  periodLabel: "P12-26",
  asOf: "2026-12-12",
  windows: {
    day: { start: "2026-12-12", end: "2026-12-12", lyStart: "2025-12-13", lyEnd: "2025-12-13" },
    wtd: { start: "2026-12-07", end: "2026-12-12", lyStart: "2025-12-08", lyEnd: "2025-12-13" },
    ptd: { start: "2026-11-23", end: "2026-12-12", lyStart: "2025-11-24", lyEnd: "2025-12-13" },
    ytd: { start: "2025-12-29", end: "2026-12-12", lyStart: null, lyEnd: null },
  },
  stores: [
    {
      storeId: SYNTHETIC_STORES.dodge,
      sourceName: "NE Omaha Dodge",
      district: "District A",
      windows: {
        day: figures(1_000, 900, 40, 200),
        wtd: figures(6_000, 5_000, 240, 1_200),
        ptd: figures(30_000, 25_000, 1_200, 6_000),
        ytd: figures(400_000, null, 16_000, 80_000),
      },
    },
    {
      storeId: SYNTHETIC_STORES.bellevue,
      sourceName: "NE Bellevue",
      district: "District A",
      windows: {
        day: figures(800, 1_000, 30, 180),
        wtd: figures(5_000, 6_000, 200, 1_100),
        ptd: figures(20_000, 25_000, 900, 5_000),
        ytd: figures(300_000, null, 12_000, 70_000),
      },
    },
    {
      storeId: SYNTHETIC_STORES.kearney,
      sourceName: "NE Kearney",
      district: "District B",
      windows: {
        day: figures(500, 500, 20, 120),
        wtd: figures(3_000, 3_000, 120, 700),
        ptd: figures(15_000, 15_000, 600, 3_500),
        ytd: figures(200_000, null, 8_000, 50_000),
      },
    },
  ],
  priorPeriods: [],
  excluded: [],
};

const laborReview: LaborReviewPayload = {
  kind: "labor_review",
  asOf: "2026-12-12",
  windows: [
    { scope: "week", label: "Week 1", start: "2026-11-23", end: "2026-11-29", stores: [] },
    {
      scope: "week",
      label: "Week 2",
      start: "2026-11-30",
      end: "2026-12-06",
      stores: [{ storeId: SYNTHETIC_STORES.dodge, district: "District A", scheduledHours: 222, revelHours: 215, laborPlan: null, actualPctOfPlan: null }],
    },
    {
      scope: "week",
      label: "Week 3",
      start: "2026-12-07",
      end: "2026-12-12",
      stores: [
        { storeId: SYNTHETIC_STORES.dodge, district: "District A", scheduledHours: 120, revelHours: 118, laborPlan: null, actualPctOfPlan: null },
        { storeId: SYNTHETIC_STORES.bellevue, district: "District A", scheduledHours: 100, revelHours: 97, laborPlan: null, actualPctOfPlan: null },
        { storeId: SYNTHETIC_STORES.kearney, district: "District B", scheduledHours: 80, revelHours: 80, laborPlan: null, actualPctOfPlan: null },
      ],
    },
    {
      scope: "ptd",
      label: "PTD",
      start: "2026-11-23",
      end: "2026-12-12",
      stores: [
        { storeId: SYNTHETIC_STORES.dodge, district: "District A", scheduledHours: 600, revelHours: 590, laborPlan: null, actualPctOfPlan: null },
        { storeId: SYNTHETIC_STORES.bellevue, district: "District A", scheduledHours: 500, revelHours: 480, laborPlan: null, actualPctOfPlan: null },
        { storeId: SYNTHETIC_STORES.kearney, district: "District B", scheduledHours: 300, revelHours: 300, laborPlan: null, actualPctOfPlan: null },
      ],
    },
  ],
  excluded: [],
};

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 30 h a day this period (published through 12/20, then not published), 25 h a day last year. */
function schedule(): ScheduleDay[] {
  const days: ScheduleDay[] = [];
  for (const storeId of Object.values(SYNTHETIC_STORES)) {
    for (let date = "2026-11-23"; date <= "2027-01-03"; date = addDays(date, 1)) {
      const published = date <= "2026-12-20";
      days.push({ storeId, date, scheduledHours: published ? 30 : null, actualHours: null, status: published ? "scheduled" : "not_published" });
    }
    for (let date = "2025-11-24"; date <= "2025-12-13"; date = addDays(date, 1)) {
      days.push({ storeId, date, scheduledHours: 25, actualHours: null, status: "scheduled" });
    }
  }
  return days;
}

const IMPORTED = "2026-12-14T15:00:00Z";

function salesDays(): ConsolidatedDay[] {
  const days: ConsolidatedDay[] = [];
  for (const storeId of Object.values(SYNTHETIC_STORES)) {
    const last = storeId === SYNTHETIC_STORES.kearney ? "2026-11-30" : "2026-12-12";
    for (let date = "2026-11-23"; date <= last; date = addDays(date, 1)) {
      days.push({ date, storeId, netSales: 1_000, transactions: 20, clockedHours: 6, laborCost: 100 });
    }
  }
  return days;
}

const productionWaste: ProductionWastePayload = {
  kind: "production_waste",
  asOf: "2026-12-12",
  periodStart: "2026-11-23",
  stores: Object.values(SYNTHETIC_STORES).map((storeId) => ({
    storeId,
    wasteTotal: storeId === SYNTHETIC_STORES.dodge ? 15 : 0,
    samples: 0,
    donation: 0,
    finishedGoodQty: storeId === SYNTHETIC_STORES.dodge ? 3 : 0,
    finishedGoodValue: storeId === SYNTHETIC_STORES.dodge ? 15 : 0,
    rawMaterial: 0,
    packaging: 0,
    productionEvents: storeId === SYNTHETIC_STORES.dodge ? 2 : 0,
    productionDays: storeId === SYNTHETIC_STORES.dodge ? 1 : 0,
    unitsProduced: storeId === SYNTHETIC_STORES.dodge ? 40 : null,
    productionValue: storeId === SYNTHETIC_STORES.dodge ? 80 : null,
  })),
  daily: [
    { storeId: SYNTHETIC_STORES.dodge, date: "2026-11-25", wasteTotal: 5, finishedGoodQty: 1, finishedGoodValue: 5, rawMaterial: 0, packaging: 0, productionEvents: 0, unitsProduced: null, productionValue: null },
    { storeId: SYNTHETIC_STORES.dodge, date: "2026-12-02", wasteTotal: 10, finishedGoodQty: 2, finishedGoodValue: 10, rawMaterial: 0, packaging: 0, productionEvents: 0, unitsProduced: null, productionValue: null },
    { storeId: SYNTHETIC_STORES.dodge, date: "2026-12-03", wasteTotal: 0, finishedGoodQty: 0, finishedGoodValue: 0, rawMaterial: 0, packaging: 0, productionEvents: 2, unitsProduced: 40, productionValue: 80 },
  ],
  excluded: [],
};

/** Only the period's end (the rest of the period's schedule runs to it) and one earlier period's sales. */
const consolidated: ConsolidatedPayload = {
  kind: "consolidated",
  asOf: "2026-12-12",
  periodLabel: "P12-26",
  periodStart: "2026-11-23",
  periodEnd: "2027-01-03",
  summary: null,
  days: salesDays(),
  periodSales: [{ label: "P11", end: "2026-11-22", byStore: { [SYNTHETIC_STORES.dodge]: 40_000, [SYNTHETIC_STORES.bellevue]: 35_000, [SYNTHETIC_STORES.kearney]: 20_000 } }],
  kpiRanks: {},
  excluded: [],
};


const production: ProductionPayload = {
  kind: "production",
  asOf: "2026-12-07",
  stores: [
    { storeId: SYNTHETIC_STORES.dodge, skuCount: 3, onHandUnits: 15, avgWeeklySalesUnits: 12, parReported: 0, parPending: 3, parValue: null, amountToProduce: null, parPendingReason: "Needs display counts" },
  ],
  items: [
    { storeId: SYNTHETIC_STORES.dodge, sku: "SKU-A", item: "Item A", category: "Bars", onHandUnits: 8 },
    { storeId: SYNTHETIC_STORES.dodge, sku: "SKU-B", item: "Item B", category: "Bars", onHandUnits: 4 },
    { storeId: SYNTHETIC_STORES.dodge, sku: "SKU-E", item: "Item E", category: "Scrubs", onHandUnits: 3 },
  ],
  excluded: [],
};

const displayPar: DisplayParPayload = {
  kind: "display_par",
  asOf: "2026-05-12",
  items: [
    { storeId: SYNTHETIC_STORES.dodge, sku: "SKU-A", item: "Item A", category: "Bars", parQty: 10 },
    { storeId: SYNTHETIC_STORES.dodge, sku: "SKU-B", item: "Item B", category: "Bars", parQty: 4 },
    { storeId: SYNTHETIC_STORES.dodge, sku: "SKU-C", item: "Item C", category: "Bars", parQty: 2 },
    { storeId: SYNTHETIC_STORES.bellevue, sku: "SKU-A", item: "Item A", category: "Bars", parQty: 5 },
    { storeId: SYNTHETIC_STORES.bellevue, sku: "SKU-D", item: "Item D", category: "Scrubs", parQty: 6 },
  ],
  otherStores: 0,
  excluded: [],
};

const itemCosts: ItemCostPayload = {
  kind: "item_cost",
  asOf: "2026-12-14",
  costs: [
    { storeId: null, sku: "SKU-A", item: "Item A", unitCost: 2 },
    { storeId: null, sku: "SKU-B", item: "Item B", unitCost: 3 },
    { storeId: null, sku: "SKU-C", item: "Item C", unitCost: 9 },
    { storeId: SYNTHETIC_STORES.dodge, sku: "SKU-C", item: "Item C", unitCost: 5 },
  ],
  excluded: [],
};

export function syntheticSources(): StorePerformanceSources {
  return {
    dailySummary: { payload: dailySummary, fileName: "synthetic-daily-summary.xlsx", importedAt: IMPORTED },
    consolidated: { payload: consolidated, fileName: "synthetic-consolidated.xlsx", importedAt: IMPORTED },
    laborReview: { payload: laborReview, fileName: "synthetic-labor-review.xlsx", importedAt: IMPORTED },
    production: { payload: production, fileName: "synthetic-production.xlsx", importedAt: IMPORTED },
    productionWaste: { payload: productionWaste, fileName: "synthetic-production-waste.xlsx", importedAt: IMPORTED },
    schedule: schedule(),
    scheduleSource: { fileName: "synthetic-woven.csv", importedAt: IMPORTED, lastDate: "2027-01-03" },
    reportDates: ["2026-12-12"],
    displayPar: { payload: displayPar, fileName: "synthetic-display-form.xlsb", importedAt: IMPORTED },
    itemCosts: { payload: itemCosts, fileName: "synthetic-marketman-costs.csv", importedAt: IMPORTED },
  };
}

/**
 * Woven's daily Labor Plan (Pau, 15 Dec 2026), made up: Omaha Dodge 30 h every
 * day Nov 23 – Dec 20; Bellevue 8 h a day Nov 23 – Dec 11 and blank (no plan
 * yet) on Dec 12; Kearney none at all. Not in `syntheticSources()`: tests add it.
 */
export function syntheticDailyLaborPlan(): LaborPlanDay[] {
  const days: LaborPlanDay[] = [];
  for (let date = "2026-11-23"; date <= "2026-12-20"; date = addDays(date, 1)) {
    days.push({ storeId: SYNTHETIC_STORES.dodge, date, plannedHours: 30 });
  }
  for (let date = "2026-11-23"; date <= "2026-12-12"; date = addDays(date, 1)) {
    days.push({ storeId: SYNTHETIC_STORES.bellevue, date, plannedHours: date === "2026-12-12" ? null : 8 });
  }
  return days;
}

/** `syntheticSources()` with Woven's daily Labor Plan imported. */
export function syntheticSourcesWithDailyPlan(): StorePerformanceSources {
  return {
    ...syntheticSources(),
    laborPlanDays: syntheticDailyLaborPlan(),
    laborPlanDaysSource: { fileName: "synthetic-daily-labor-plan.csv", importedAt: IMPORTED, lastDate: "2026-12-20" },
  };
}

/**
 * A Sunday-to-Saturday week to date (Buff's fiscal weeks, Marissa via Pau, 15 Dec 2026): `syntheticSources()` with
 * the week to date Sun Dec 6 – Sat Dec 12, 2026, and a made-up daily plan for Omaha Dodge only: 99 h on Sat Dec 5
 * and Sun Dec 13 (outside the week), and 10 h, 11 h … 16 h Sun Dec 6 – Sat Dec 12 (91 h for the week). `skip`
 * leaves one day out of the plan, as an export that has not reached that day yet.
 */
export function syntheticSourcesSundayWeek(skip: string | null = null): StorePerformanceSources {
  const sources = syntheticSourcesWithDailyPlan();
  const summary = sources.dailySummary!;
  const days = ["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
  return {
    ...sources,
    dailySummary: {
      ...summary,
      payload: { ...summary.payload, windows: { ...summary.payload.windows, wtd: { start: "2026-12-06", end: "2026-12-12", lyStart: "2025-12-07", lyEnd: "2025-12-13" } } },
    },
    laborPlanDays: days
      .map((date, index) => ({ storeId: SYNTHETIC_STORES.dodge, date, plannedHours: index === 0 || index === days.length - 1 ? 99 : 9 + index }))
      .filter((day) => day.date !== skip),
  };
}
