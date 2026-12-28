/**
 * ============================================================================
 * STORE PERFORMANCE — WHAT EACH IMPORTED FILE BECOMES
 * ============================================================================
 *
 * Eight source files feed the Store Performance report, each read by its own
 * parser into one of the payloads below and stored as one import row
 * (`store_performance_imports`), except the Woven CSVs: the schedule
 * becomes one row per store-day (`store_schedule_days`), the weekly Labor
 * Plan one row per store-week (`store_labor_plan_weeks`) and the daily Labor
 * Plan one row per store-day (`store_labor_plan_days`), so a newer export
 * replaces only the days or weeks it covers.
 *
 * EVERY FIGURE IS `number | null`. Null is "the file did not report it" —
 * "No 2025 data", "Needs Woven", an empty cell — and the page shows it as
 * Pending. Nothing here ever turns a missing figure into a zero.
 */

export type ImportKind =
  | "daily_summary"
  | "consolidated"
  | "production"
  | "production_waste"
  | "inventory_report"
  | "labor_review"
  | "woven_schedule"
  | "woven_labor_plan"
  | "woven_labor_plan_daily"
  | "display_par"
  | "item_cost";

export const IMPORT_KIND_LABEL: Readonly<Record<ImportKind, string>> = {
  daily_summary: "BCS Daily Summary",
  consolidated: "BCS Consolidated report pack",
  production: "BCS Production",
  production_waste: "BCS Production & Waste Events",
  inventory_report: "BCS Inventory Report",
  labor_review: "BCS Labor Review",
  woven_schedule: "Woven scheduled hours (CSV)",
  woven_labor_plan: "Woven Labor Plan (CSV)",
  woven_labor_plan_daily: "Woven daily Labor Plan (CSV)",
  display_par: "BCS Production file (par)",
  item_cost: "MarketMan item costs",
};

/**
 * `week` is one complete fiscal week, Monday to Sunday (Pau, 14 Dec 2026: "a
 * Week window plus a dropdown of full fiscal weeks"), built from the files'
 * day-by-day rows: Revel sales from the Consolidated pack's Daily Data, Woven's
 * scheduled hours, MarketMan's dated waste and production events. The other
 * four are the Daily Summary's own fiscal windows.
 */
export type WindowKey = "day" | "wtd" | "ptd" | "ytd" | "week";

export const WINDOW_LABEL: Readonly<Record<WindowKey, string>> = {
  day: "Day",
  wtd: "Week to date",
  ptd: "Period to date",
  ytd: "Year to date",
  week: "Week",
};

/** The dates a window covers this year and the same fiscal days last year. ISO, inclusive. */
export interface WindowDates {
  readonly start: string | null;
  readonly end: string | null;
  readonly lyStart: string | null;
  readonly lyEnd: string | null;
}

/** One store's figures for one window, as the Daily Summary prints them. */
export interface WindowFigures {
  readonly inStoreNet: number | null;
  readonly sfsNet: number | null;
  readonly bopisNet: number | null;
  readonly totalNet: number | null;
  /** Last year's net sales for the same fiscal days (the file's "2025" column). */
  readonly lyNet: number | null;
  readonly laborCost: number | null;
  readonly laborCostLy: number | null;
  /**
   * Why laborCostLy is missing when the file withholds it on purpose: the Labor 2025 cell says "No 2025 data"
   * because of a Revel source data error, explained in the cell's comment (Dec 2026). Absent otherwise, and on
   * payloads imported before it was read.
   */
  readonly laborCostLyReason?: LaborLyWithheld | null;
  /** The file's labor %, a fraction. */
  readonly laborPct: number | null;
  readonly transactionsInStore: number | null;
  readonly transactionsTotal: number | null;
  readonly transactionsLy: number | null;
  readonly itemsSold: number | null;
  readonly addOnSales: number | null;
  readonly laundrySales: number | null;
}

/**
 * LABOR $ LY WITHHELD (Dec 2026). Where Revel's 2025 Labor export has a wage-rate typo (over $100/hr) on a
 * store-day, the BCS Daily Summary writes "No 2025 data" in Labor 2025 and says why in an Excel comment. The
 * figure is not missing: it is held back until Revel fixes those entries.
 */
export interface LaborLyWithheld {
  /** The cell's comment, as written; null when the cell has none. */
  readonly comment: string | null;
  /** The store-days the comment names, as written: "NE Kearney 12/18/2025", "NE Omaha Dodge 11/10/2025-11/12/2025". */
  readonly affected: readonly string[];
}

export interface DailySummaryStore {
  readonly storeId: string;
  readonly sourceName: string;
  readonly district: string | null;
  readonly windows: Partial<Record<WindowKey, WindowFigures>>;
}

export interface DailySummaryPayload {
  readonly kind: "daily_summary";
  /** "P12-26", as the PTD tab prints it, when it does. */
  readonly periodLabel: string | null;
  readonly asOf: string;
  readonly windows: Partial<Record<WindowKey, WindowDates>>;
  readonly stores: readonly DailySummaryStore[];
  /** Earlier periods' net sales by store (the LTP tab), newest first. */
  readonly priorPeriods: readonly { readonly label: string; readonly byStore: Readonly<Record<string, number | null>> }[];
  /** The Total row's own Labor 2025 reason, by window, when the file withholds the total (its own comment). */
  readonly totalLaborCostLyReason?: Partial<Record<WindowKey, LaborLyWithheld>>;
  /** Store names in the file that are not one of the seven, dropped. */
  readonly excluded: readonly string[];
}

/** One store-day from the Consolidated pack's Daily Data tab. */
export interface ConsolidatedDay {
  readonly date: string;
  readonly storeId: string;
  readonly netSales: number | null;
  readonly transactions: number | null;
  /** Hours clocked in Revel that day (`lab_hours`). Not Woven's actual hours. */
  readonly clockedHours: number | null;
  readonly laborCost: number | null;
}

export interface ConsolidatedPayload {
  readonly kind: "consolidated";
  readonly asOf: string;
  readonly periodLabel: string | null;
  readonly periodStart: string | null;
  /** The current period's last day, from the Rev By Day tab's "Ending:" header. */
  readonly periodEnd: string | null;
  /** The pack's own Daily Summary tabs (Daily and PTD), when present. */
  readonly summary: DailySummaryPayload | null;
  readonly days: readonly ConsolidatedDay[];
  /** In-store net sales by fiscal period this year (Rev By Day), by store. */
  readonly periodSales: readonly { readonly label: string; readonly end: string | null; readonly byStore: Readonly<Record<string, number | null>> }[];
  /** The KPI PTD tab's overall rank (1 = best) and total score, by store. */
  readonly kpiRanks: Readonly<Record<string, { readonly rank: number | null; readonly totalScore: number | null }>>;
  readonly excluded: readonly string[];
}

export interface ProductionStore {
  readonly storeId: string;
  readonly skuCount: number;
  readonly onHandUnits: number | null;
  /** The 4-week sales average, summed over the store's items. */
  readonly avgWeeklySalesUnits: number | null;
  /** Items whose par value the file reports as a number. */
  readonly parReported: number;
  /** Items whose par value the file says it still needs a source for. */
  readonly parPending: number;
  readonly parValue: number | null;
  readonly amountToProduce: number | null;
  /** The file's own "Needs …" text for a pending par, once. */
  readonly parPendingReason: string | null;
}

/** One item of a store on the Production file's Data tab: what is on hand. */
export interface ProductionItem {
  readonly storeId: string;
  readonly sku: string;
  readonly item: string;
  readonly category: string | null;
  readonly onHandUnits: number | null;
}

export interface ProductionPayload {
  readonly kind: "production";
  readonly asOf: string;
  readonly stores: readonly ProductionStore[];
  /** Per item, for the par table (Pau, 14 Dec 2026). Absent in imports made before it. */
  readonly items?: readonly ProductionItem[];
  readonly excluded: readonly string[];
}

/**
 * One store's par for one item, from the nightly BCS Production file's
 * "Display Count Library - Final" tab (and the older May 12 display form).
 */
export interface DisplayParItem {
  readonly storeId: string;
  readonly sku: string;
  readonly item: string;
  readonly category: string | null;
  /** The form's Display Value: the par quantity, in units. */
  readonly parQty: number;
  /** The file's Cost Status, when it has one (uncosted gift sets are labeled, never estimated). */
  readonly costStatus?: string | null;
}

/** One store-SKU row of Weekly Production Needs. Blank numeric cells stay null. */
export interface WeeklyProductionNeed {
  readonly storeId: string;
  readonly sku: string;
  readonly item: string;
  readonly category: string | null;
  readonly onHandInventory: number | null;
  readonly displayPar: number | null;
  readonly fullDisplayAndBackstock: number | null;
  readonly unitsToProduce: number | null;
  readonly batchesToProduce: number | null;
  readonly weeklyPlusHolidayUnits: number | null;
  readonly weeklyPlusHolidayBatches: number | null;
  readonly onHandCeiling: number | null;
  /** A fraction (0.668 = 66.8%). */
  readonly itemFullness: number | null;
  readonly storeBackstock: number | null;
  readonly projectedToSell: number | null;
  readonly holidayProduction: number | null;
}

/** One store's row of Weekly Production Summary. */
export interface WeeklyProductionSummary {
  readonly storeId: string;
  readonly parItems: number | null;
  readonly displayParUnits: number | null;
  readonly unitsToProduce: number | null;
  readonly batchesToProduce: number | null;
  readonly weeklyPlusHolidayUnits: number | null;
  readonly weeklyPlusHolidayBatches: number | null;
}

/** One store-category row of Summary Category Fullness. */
export interface SummaryCategoryFullness {
  readonly storeId: string;
  readonly category: string;
  readonly amountNeeded: number | null;
  readonly currentInventory: number | null;
  readonly currentDisplayInv: number | null;
  readonly displayValue: number | null;
  /** A fraction (0.668 = 66.8%). */
  readonly fullness: number | null;
  readonly fullnessStatus: string | null;
}

/** One store-category row of Category Fullness (the Store Fullness % tab). */
export interface CategoryFullness {
  readonly storeId: string;
  readonly category: string;
  readonly onDisplayUnits: number | null;
  readonly displayParUnits: number | null;
  /** A fraction (0.668 = 66.8%). */
  readonly fullness: number | null;
  readonly fullnessStatus: string | null;
}

/** One Review Flags row (items waiting on Marissa, and similar). */
export interface ProductionReviewFlag {
  readonly sku: string;
  readonly item: string;
  readonly status: string | null;
  readonly productionRows: number | null;
}

export interface DisplayParPayload {
  readonly kind: "display_par";
  /** The form's own date ("Date:" on its Display Form tab), or the nightly file's date. */
  readonly asOf: string;
  readonly items: readonly DisplayParItem[];
  /** How many other stores' rows the form carried (left out). */
  readonly otherStores: number;
  readonly excluded: readonly string[];
  /** Present when the nightly production file carries the weekly sheets. Absent on older display forms. */
  readonly weeklyNeeds?: readonly WeeklyProductionNeed[];
  readonly weeklySummary?: readonly WeeklyProductionSummary[];
  readonly summaryCategoryFullness?: readonly SummaryCategoryFullness[];
  readonly categoryFullness?: readonly CategoryFullness[];
  readonly reviewFlags?: readonly ProductionReviewFlag[];
}

/**
 * One item's cost from MarketMan's cost export (Pau, 14 Dec 2026). `storeId`
 * null: the export names no store, so the cost is every store's.
 */
export interface ItemCost {
  readonly storeId: string | null;
  readonly sku: string;
  readonly item: string | null;
  readonly unitCost: number;
}

export interface ItemCostPayload {
  readonly kind: "item_cost";
  /** The day it was imported: the export carries no date of its own. */
  readonly asOf: string;
  readonly costs: readonly ItemCost[];
  readonly excluded: readonly string[];
}

export interface ProductionWasteStore {
  readonly storeId: string;
  readonly wasteTotal: number | null;
  readonly samples: number | null;
  readonly donation: number | null;
  readonly finishedGoodQty: number | null;
  readonly finishedGoodValue: number | null;
  readonly rawMaterial: number | null;
  readonly packaging: number | null;
  readonly productionEvents: number;
  readonly productionDays: number;
  readonly unitsProduced: number | null;
  readonly productionValue: number | null;
}

/**
 * One store-day of the Waste Events and Production Events tabs, for the
 * Week window. Only days in the file's period (period start to
 * "PTD Through"); a day with no row there had no waste and no production.
 */
export interface ProductionWasteDay {
  readonly storeId: string;
  readonly date: string;
  readonly wasteTotal: number;
  readonly finishedGoodQty: number;
  readonly finishedGoodValue: number;
  readonly rawMaterial: number;
  readonly packaging: number;
  readonly productionEvents: number;
  readonly unitsProduced: number | null;
  readonly productionValue: number | null;
}

export interface ProductionWastePayload {
  readonly kind: "production_waste";
  readonly asOf: string;
  readonly periodStart: string | null;
  readonly stores: readonly ProductionWasteStore[];
  /** By store and day. Absent from imports made before the Week window: their weeks show No data. */
  readonly daily?: readonly ProductionWasteDay[];
  readonly excluded: readonly string[];
}

/* ------------------------------------------------- monthly inventory (Dec 2026) --- */

export type InventoryCategory = "finished_goods" | "raw_materials" | "packaging";

/** A category's count value at the start and the end of the period, in dollars, as Inv. Summary prints them. */
export interface InventoryChange {
  readonly start: number | null;
  readonly end: number | null;
  readonly change: number | null;
}

export interface InventoryStore extends Readonly<Record<InventoryCategory, InventoryChange>> {
  readonly storeId: string;
  readonly total: InventoryChange;
}

/**
 * One store's row on the COGS Report tab, in dollars (percents are fractions), as the file prints it.
 *
 *   cogProduced = rawBeginning + open and partial orders of the last period + purchases − open and partial orders of
 *                 this period − transfers out + transfers in − rawEnding + packagingStart − packagingEnd
 *   cogsA       = cogProduced + finishedBeginning − finished transfers out + in − finishedEnding
 *   shrink      = cogsA − cogsB
 *
 * cogsB is the recipe cost of the items sold (MarketMan Product Mix Summary, Total Value). Open orders are sent and not
 * received or invoiced at period end; partial orders are invoice lines with an open quantity credit (Pau, 22 Dec 2026;
 * docs/store-performance-inventory-builder.md).
 *
 * Read from the file, never recomputed.
 */
export interface InventoryCogsStore {
  readonly storeId: string;
  readonly rawBeginning: number | null;
  readonly lastOpenOrders: number | null;
  readonly lastPartialOrders: number | null;
  readonly purchases: number | null;
  readonly openOrders: number | null;
  readonly partialOrders: number | null;
  readonly rawTransfersOut: number | null;
  readonly rawTransfersIn: number | null;
  readonly rawEnding: number | null;
  readonly packagingStart: number | null;
  readonly packagingEnd: number | null;
  readonly cogProduced: number | null;
  readonly finishedBeginning: number | null;
  readonly finishedTransfersOut: number | null;
  readonly finishedTransfersIn: number | null;
  readonly finishedEnding: number | null;
  readonly cogsA: number | null;
  readonly revenue: number | null;
  readonly cogsAPct: number | null;
  readonly cogsB: number | null;
  readonly cogsBPct: number | null;
  readonly shrink: number | null;
}

/** One Comps tab: a category's ending inventory by period, newest first. */
export interface InventoryComps {
  readonly category: InventoryCategory;
  /** "2026 P11", "2026 P10" … as the tab's headers print them. */
  readonly periods: readonly string[];
  /** By store id, one value per period, in the order of `periods`. */
  readonly byStore: Readonly<Record<string, readonly (number | null)[]>>;
}

export interface InventoryReportPayload {
  readonly kind: "inventory_report";
  /** "2026 P11", as every tab prints it. */
  readonly period: string;
  /** The same period in the other files' form: "P11-26". */
  readonly periodLabel: string;
  readonly periodStart: string;
  /** The fiscal period's last day (`fiscal-periods.ts`): the file prints no date of its own. */
  readonly asOf: string;
  readonly stores: readonly InventoryStore[];
  readonly cogs: readonly InventoryCogsStore[];
  readonly comps: readonly InventoryComps[];
  /**
   * Store-periods whose three Comps tabs all print the SAME amount: one figure pasted into every category, so none of
   * them is the category's own. Their values are null in `comps`, and the page and the AI say why.
   */
  readonly withheldComps: readonly { readonly storeId: string; readonly period: string }[];
  readonly excluded: readonly string[];
}

/** One store's row on one Labor Review tab. */
export interface LaborReviewStore {
  readonly storeId: string;
  readonly district: string | null;
  /** Woven scheduled hours, as the Labor Review prints them. */
  readonly scheduledHours: number | null;
  /** Hours clocked in Revel ("Actual Revel Hours Used"). */
  readonly revelHours: number | null;
  /** The Labor Review's own Labor Plan column: "Needs Woven" in the files so far, so null. The page reads the plan from Woven's Labor Plan CSV instead. */
  readonly laborPlan: number | null;
  /** The Labor Review's Actual % of Labor Plan column, a fraction; null while its plan is missing. */
  readonly actualPctOfPlan: number | null;
}

/** One tab of the Labor Review: a week, the period to date, or the year to date. */
export interface LaborReviewWindow {
  /** "week" tabs are "Week 1", "Week 2"…; the label is the tab's own. */
  readonly scope: "week" | "ptd" | "ytd";
  readonly label: string;
  readonly start: string | null;
  readonly end: string | null;
  readonly stores: readonly LaborReviewStore[];
}

export interface LaborReviewPayload {
  readonly kind: "labor_review";
  readonly asOf: string;
  readonly windows: readonly LaborReviewWindow[];
  readonly excluded: readonly string[];
}

/**
 * One Woven store-day.
 *
 * `not_published`: a zero in the trailing run of zeros at the end of a store's
 * schedule — the schedule for those days is not published yet (Pau, 14 Dec
 * 2026: "zeros after about 12/20 mean the schedule isn't published yet"). A
 * zero inside the schedule (Thanksgiving, stores closed) stays a real zero.
 */
export type ScheduleStatus = "scheduled" | "not_published";

export interface ScheduleDay {
  readonly storeId: string;
  readonly date: string;
  readonly scheduledHours: number | null;
  /** Woven's actual hours. Blank in the exports so far, so null: pending. */
  readonly actualHours: number | null;
  readonly status: ScheduleStatus;
}

export interface WovenSchedulePayload {
  readonly kind: "woven_schedule";
  readonly firstDate: string;
  readonly lastDate: string;
  readonly days: readonly ScheduleDay[];
  readonly excluded: readonly string[];
}

/**
 * One store-week of Woven's Labor Plan (budget hours), Monday to Sunday
 * (Pau, 14 Dec 2026). `plannedHours` null: the export has the week with no
 * plan in it. Still accepted on import and saved, but no figure reads it since
 * 15 Dec 2026: every Labor Plan is Woven's daily plan (`LaborPlanDay`).
 */
export interface LaborPlanWeek {
  readonly storeId: string;
  /** The week's Monday. */
  readonly weekStart: string;
  readonly plannedHours: number | null;
}

export interface WovenLaborPlanPayload {
  readonly kind: "woven_labor_plan";
  readonly firstWeek: string;
  readonly lastWeek: string;
  readonly weeks: readonly LaborPlanWeek[];
  readonly excluded: readonly string[];
}

/**
 * One store-day of Woven's daily Labor Plan (budget hours) (Pau, 15 Dec 2026:
 * "a daily labor plan file (columns: store, date, planned_hours) … store it
 * per store per day"). `plannedHours` null: the export has the day with no
 * plan in it — pending, never zero or an estimate. A zero is a real zero.
 */
export interface LaborPlanDay {
  readonly storeId: string;
  readonly date: string;
  readonly plannedHours: number | null;
}

export interface WovenDailyLaborPlanPayload {
  readonly kind: "woven_labor_plan_daily";
  readonly firstDate: string;
  readonly lastDate: string;
  readonly days: readonly LaborPlanDay[];
  readonly excluded: readonly string[];
}

export type ImportPayload =
  | DailySummaryPayload
  | ConsolidatedPayload
  | ProductionPayload
  | ProductionWastePayload
  | InventoryReportPayload
  | LaborReviewPayload
  | WovenSchedulePayload
  | WovenLaborPlanPayload
  | WovenDailyLaborPlanPayload
  | DisplayParPayload
  | ItemCostPayload;

/** What an import reports back to the person who uploaded it. Counts and names, never figures. */
export interface ImportSummary {
  readonly kind: ImportKind;
  readonly label: string;
  readonly asOf: string | null;
  readonly periodLabel: string | null;
  readonly storesMatched: number;
  readonly excluded: readonly string[];
  readonly rows: number;
}
