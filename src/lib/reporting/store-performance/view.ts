import { districtKey, savedDistrictOn } from "@/lib/districts/changes";
import { activeDistrictChanges } from "@/lib/districts/roster";
import { buildInventory, interpretInventory, type InventoryView } from "./build-inventory";
import { storeHoliday } from "./holidays";
import { addDays, daysBetween, sumAll } from "./sheet-kit";
import { REPORT_STORES, type ReportStore } from "./stores";
import { change, fmtChange, fmtDate, fmtHours, fmtMoney, fmtPct, fmtRange, ratio } from "./format";
import type {
  ConsolidatedDay,
  ConsolidatedPayload,
  DailySummaryPayload,
  CategoryFullness,
  DisplayParPayload,
  ProductionReviewFlag,
  SummaryCategoryFullness,
  WeeklyProductionNeed,
  WeeklyProductionSummary,
  ImportKind,
  InventoryReportPayload,
  LaborPlanDay,
  ItemCostPayload,
  LaborLyWithheld,
  LaborReviewPayload,
  LaborReviewWindow,
  ProductionPayload,
  ProductionWastePayload,
  ScheduleDay,
  WindowDates,
  WindowFigures,
  WindowKey,
} from "./types";
import { IMPORT_KIND_LABEL, WINDOW_LABEL } from "./types";

/**
 * ============================================================================
 * STORE PERFORMANCE — FROM IMPORTED FILES TO WHAT THE PAGE AND THE AI SHOW
 * ============================================================================
 *
 * One pure function, `buildStorePerformanceView`, read by the page AND by the
 * AI's reader (`read_store_performance`), so the two cannot disagree.
 *
 * THE RULES IT KEEPS (Pau, 14 Dec 2026: "never make up a number"):
 *   - A figure the files do not carry is null, and the page shows Pending.
 *   - A total is null when any store in it is missing (`sumAll`): a total over
 *     some stores would read as the total over all of them.
 *   - A comparison is null unless both sides are present.
 *   - Woven days in the trailing run of zeros are "not published": pending,
 *     never zero hours. Woven actual hours are not shown: timesheets are off
 *     for Buff, so Revel's hours worked are the actual hours (Pau, 15 Dec 2026).
 *   - Labor Plan is Woven's DAILY Labor Plan, added up over exactly the
 *     window's days, per store (Pau, 15 Dec 2026): Day, Week to date, Period
 *     to date, Year to date, the Week window and each week of the weekly
 *     table alike, whatever weekday the window starts on (Buff's fiscal weeks
 *     run Sunday to Saturday). Actual % of plan is Revel's hours worked on
 *     those same days ÷ the plan. A day with no daily plan for a store makes
 *     that store's Labor Plan and Actual % of plan "Pending", with the missing
 *     dates named, never an estimate: no weekly plan is ever split across days
 *     or used instead (the weekly Labor Plan CSV is still accepted on import,
 *     but no figure reads it).
 *
 * Scheduled hours (Pau, 14 Dec 2026): the Labor Review's weekly, PTD and YTD
 * scheduled hours per store; the Woven CSV for daily hours and for last year.
 *
 * THE WEEK WINDOW (Pau, 14 Dec 2026: "a Week window plus a dropdown of full
 * fiscal weeks, Monday to Sunday … defaulting to the latest complete week"):
 * one complete fiscal week of this fiscal year. It adds up the files'
 * day-by-day rows only — Revel sales, transactions, labor $ and hours from the
 * Consolidated pack's Daily Data, Woven's scheduled hours (the Labor Review's
 * own week tab when it has that week), MarketMan's dated waste and production
 * events — and a store-week is No data unless EVERY day of it is in those
 * rows. Last year is the same fiscal week, 364 days earlier; the files carry
 * no day-by-day sales for last year, so last year's sales are No data, while
 * Woven's scheduled hours go back years.
 */

export type StorePerformanceTab = "sales" | "labor" | "production" | "inventory";

export const TAB_LABEL: Readonly<Record<StorePerformanceTab, string>> = {
  sales: "Sales",
  labor: "Labor",
  production: "Production & Waste",
  inventory: "Inventory",
};

export interface Sourced<T> {
  readonly payload: T;
  readonly fileName: string;
  readonly importedAt: string;
}

export interface StorePerformanceSources {
  readonly dailySummary: Sourced<DailySummaryPayload> | null;
  readonly consolidated: Sourced<ConsolidatedPayload> | null;
  readonly laborReview: Sourced<LaborReviewPayload> | null;
  readonly production: Sourced<ProductionPayload> | null;
  readonly productionWaste: Sourced<ProductionWastePayload> | null;
  /** Woven store-days covering this year's and last year's dates the view needs. */
  readonly schedule: readonly ScheduleDay[];
  /** The latest Woven import, for the source list. */
  readonly scheduleSource: { readonly fileName: string; readonly importedAt: string; readonly lastDate: string } | null;
  /** Report dates with a sales import, newest first, for the date chip. */
  readonly reportDates: readonly string[];
  /** The report date the sources were loaded for (the one asked for, or the newest); the chip that shows as chosen. */
  readonly reportDate?: string | null;
  /**
   * Revel's day-by-day rows from every Consolidated pack up to the report date
   * (a newer pack's day replaces an older one's), for the Week window. When
   * absent, the latest pack's own days.
   */
  readonly salesDays?: readonly ConsolidatedDay[];
  /** Woven's daily Labor Plan, one row per store-day: the only source of every Labor Plan figure. */
  readonly laborPlanDays?: readonly LaborPlanDay[];
  /** The latest daily Labor Plan import, for the source list. */
  readonly laborPlanDaysSource?: { readonly fileName: string; readonly importedAt: string; readonly lastDate: string } | null;
  /** The latest nightly BCS Production file (or older display form): par quantity per store and item. */
  readonly displayPar?: Sourced<DisplayParPayload> | null;
  /** The latest MarketMan item cost export. */
  readonly itemCosts?: Sourced<ItemCostPayload> | null;
  /** The latest monthly BCS Inventory Report. */
  readonly inventory?: Sourced<InventoryReportPayload> | null;
}

export interface StorePerformanceFilters {
  readonly tab: StorePerformanceTab;
  readonly window: WindowKey;
  /** The fiscal week's Monday ("2026-11-30") when the window is `week`. */
  readonly week: string | null;
  readonly district: string | null;
  readonly storeId: string | null;
}

export interface ViewStore {
  readonly id: string;
  readonly number: string;
  readonly name: string;
  readonly district: string | null;
}

export interface SalesRow {
  readonly store: ViewStore;
  readonly inStoreNet: number | null;
  readonly sfsNet: number | null;
  readonly bopisNet: number | null;
  readonly totalNet: number | null;
  readonly lyNet: number | null;
  readonly vsLy: number | null;
  readonly transactions: number | null;
  readonly transactionsLy: number | null;
  readonly transactionsVsLy: number | null;
  readonly avgTicket: number | null;
  readonly avgTicketLy: number | null;
  readonly avgTicketVsLy: number | null;
  readonly laborCost: number | null;
  readonly laborPct: number | null;
  readonly kpiRank: number | null;
}

export interface LaborRow {
  readonly store: ViewStore;
  readonly inStoreNet: number | null;
  readonly lyNet: number | null;
  readonly scheduledHours: number | null;
  readonly scheduledHoursLy: number | null;
  readonly scheduledVsLy: number | null;
  readonly salesPerScheduledHour: number | null;
  readonly salesPerScheduledHourLy: number | null;
  readonly salesPerHourVsLy: number | null;
  readonly revelHours: number | null;
  readonly wovenActualHours: number | null;
  /** Woven's daily Labor Plan added up over exactly the window's days (`labor.planDays`). */
  readonly laborPlan: number | null;
  /** Days of the window with no daily plan in Woven: the plan is pending, never estimated. */
  readonly planPendingDays: readonly string[];
  /** Revel hours worked over those same days. */
  readonly planWorkedHours: number | null;
  /** planWorkedHours ÷ laborPlan. */
  readonly actualPctOfPlan: number | null;
  /** Why laborPlan is missing, when it is. */
  readonly laborPlanGap: PlanGap | null;
  /** Why actualPctOfPlan is missing, when it is. */
  readonly actualPctGap: PlanGap | null;
  readonly laborCost: number | null;
  readonly laborCostLy: number | null;
  /**
   * Why Labor $ LY is pending when the Daily Summary withholds it on purpose (a Revel 2025 wage-rate error,
   * `laborLyWithheldReason`); null when it is present or missing for any other reason (the generic reason).
   */
  readonly laborCostLyReason: string | null;
  readonly laborPct: number | null;
}

export interface WeekRow {
  readonly label: string;
  readonly start: string | null;
  readonly end: string | null;
  readonly scheduledHours: number | null;
  readonly scheduledHoursLy: number | null;
  readonly revelHours: number | null;
  /** Woven's daily Labor Plan for exactly the week's days, all stores in scope; null when any store has a day with no plan. */
  readonly laborPlan: number | null;
  /** The week's days that at least one store in scope has no daily plan for. */
  readonly planPendingDays: readonly string[];
  readonly actualPctOfPlan: number | null;
  readonly laborPlanGap: PlanGap | null;
}

/**
 * Why a Labor Plan figure is missing: a short label for the pill ("No plan in
 * Woven", Pau, 14 Dec 2026) and the reason behind it.
 */
export interface PlanGap {
  readonly label: string;
  readonly reason: string;
}

export interface DayRow {
  readonly date: string;
  readonly lyDate: string;
  readonly netSales: number | null;
  readonly scheduledHours: number | null;
  /** Stores whose Woven schedule for the day is not published (or not imported). */
  readonly unpublishedStores: number;
  readonly scheduledHoursLy: number | null;
  readonly revelHours: number | null;
  readonly wovenActualHours: number | null;
  /** Woven's daily Labor Plan for the day, all stores in scope; null when a store has no plan for it. */
  readonly laborPlan: number | null;
  /** The holiday the stores are closed for on this day ("Thanksgiving"), else null (`holidays.ts`). */
  readonly holiday: string | null;
  /** The holiday on the same weekday last year, else null. */
  readonly holidayLy: string | null;
}

export interface ProductionRow {
  readonly store: ViewStore;
  readonly wasteTotal: number | null;
  readonly finishedGoodQty: number | null;
  readonly finishedGoodValue: number | null;
  readonly rawMaterial: number | null;
  readonly packaging: number | null;
  readonly samples: number | null;
  readonly donation: number | null;
  readonly productionEvents: number | null;
  readonly productionDays: number | null;
  readonly unitsProduced: number | null;
  readonly productionValue: number | null;
  readonly skuCount: number | null;
  readonly onHandUnits: number | null;
  readonly avgWeeklySalesUnits: number | null;
  /** The nightly production file's par quantities, summed: units. */
  readonly parUnits: number | null;
  /**
   * Σ par quantity × item cost over the store's par items that have a cost (Pau, 16 Dec 2026): a partial sum
   * when some have none (`parMissingCost` > 0, said in `parNote`); null when none has a cost.
   */
  readonly parValue: number | null;
  /** Par items with no MarketMan cost; they add nothing to parValue. Null without par data. */
  readonly parMissingCost: number | null;
  /** Totals only: stores in scope with no par value (No par, No cost, Not imported), left out of the total's par value. */
  readonly parStoresLeftOut: readonly ViewStore[];
  /** Beside a partial par value: "11 items missing cost" (and, on the totals, "1 store not included"). Null when complete or missing. */
  readonly parNote: string | null;
  /** Why parValue (or parUnits) is missing or partial, when it is. */
  readonly parGap: PlanGap | null;
  readonly parPendingReason: string | null;
}

/** One item of one store on the par table: on hand (Production file) against par (nightly production file) and its cost (MarketMan). */
export interface ParItemRow {
  readonly sku: string;
  readonly item: string;
  readonly category: string | null;
  readonly onHandUnits: number | null;
  readonly parQty: number | null;
  readonly unitCost: number | null;
  readonly parValue: number | null;
  /** "No par" / "No cost", when the row is missing one. */
  readonly gap: PlanGap | null;
  /** The file's Cost Status, when it has one. Uncosted gift sets are labeled, never estimated. */
  readonly costStatus?: string | null;
}

export interface WeeklyNeedStoreRow {
  readonly store: ViewStore;
  readonly parItems: number | null;
  readonly displayParUnits: number | null;
  readonly unitsToProduce: number | null;
  readonly batchesToProduce: number | null;
  readonly weeklyPlusHolidayUnits: number | null;
  readonly weeklyPlusHolidayBatches: number | null;
}

export interface WeeklyNeedItemRow {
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
  readonly holidayProduction: number | null;
  readonly itemFullness: number | null;
  readonly storeBackstock: number | null;
}

export interface CategoryFullnessRow {
  readonly store: ViewStore | null;
  readonly category: string;
  readonly amountNeeded: number | null;
  readonly currentInventory: number | null;
  readonly currentDisplayInv: number | null;
  readonly displayValue: number | null;
  readonly onDisplayUnits: number | null;
  readonly displayParUnits: number | null;
  readonly fullness: number | null;
  readonly fullnessStatus: string | null;
}

export interface ReviewFlagRow {
  readonly sku: string;
  readonly item: string;
  readonly status: string | null;
  readonly productionRows: number | null;
}

export interface HeadlineCard {
  readonly id: string;
  readonly label: string;
  readonly value: string | null;
  readonly helper: string;
  readonly changeLabel?: string;
  readonly change?: number | null;
  readonly pendingReason?: string;
  /** The pill's text when the figure is missing and "Pending"/"No data" would not say why ("No par", "No cost"). */
  readonly pendingLabel?: string;
  /** Beside a value that covers only part of what it names ("11 items missing cost"). */
  readonly note?: string;
}

export interface Mover {
  readonly store: ViewStore;
  readonly vsLy: number;
  readonly inStoreNet: number;
  readonly lyNet: number;
}

export interface SourceLine {
  readonly kind: ImportKind;
  readonly label: string;
  readonly fileName: string;
  readonly asOf: string | null;
  readonly importedAt: string;
}

export interface StorePerformanceView {
  readonly hasData: boolean;
  readonly filters: StorePerformanceFilters;
  readonly periodLabel: string | null;
  readonly asOf: string | null;
  readonly reportDates: readonly string[];
  /**
   * The report date chosen (the highlighted chip). Usually equal to `asOf`; when the files for it hold
   * nothing newer than an earlier day, `asOf` is that earlier day and `reportDateNote` says so.
   */
  readonly reportDate: string | null;
  readonly reportDateNote: string | null;
  readonly windowDates: WindowDates | null;
  readonly windowsAvailable: readonly WindowKey[];
  readonly windowLabel: string;
  /** This fiscal year's complete weeks, newest first, for the week picker: key the Monday, label "Nov 30 – Dec 6, 2026". */
  readonly weekChoices: readonly { readonly key: string; readonly label: string }[];
  readonly districts: readonly string[];
  /** Every store the viewer may see (for the store chips). */
  readonly storeChoices: readonly ViewStore[];
  /** The stores the current filters select. */
  readonly stores: readonly ViewStore[];
  readonly sources: readonly SourceLine[];
  readonly summary: { readonly headline: string | null; readonly points: readonly string[] };
  readonly sales: {
    readonly cards: readonly HeadlineCard[];
    readonly rows: readonly SalesRow[];
    readonly totals: SalesRow | null;
    readonly strongest: readonly Mover[];
    readonly weakest: readonly Mover[];
    readonly periods: readonly { readonly label: string; readonly end: string | null; readonly byStore: Readonly<Record<string, number | null>> }[];
    /** The Daily Summary's LTP tab: earlier periods' net sales by store in scope, newest first (`PriorPeriod`). */
    readonly priorPeriods: readonly PriorPeriod[];
  };
  readonly labor: {
    readonly cards: readonly HeadlineCard[];
    readonly rows: readonly LaborRow[];
    readonly totals: LaborRow | null;
    readonly scheduledSource: string;
    readonly weeks: readonly WeekRow[];
    readonly days: readonly DayRow[];
    readonly upcoming: readonly DayRow[];
    readonly periodEnd: string | null;
    /** Under the labor table when Labor $ LY is withheld for a Revel source data error, naming every store-day shown. */
    readonly laborCostLyNote: string | null;
    /** The window's first and last day that Woven's daily Labor Plan is added up over; null when the window has no dates. */
    readonly planDays: { readonly start: string; readonly end: string; readonly count: number } | null;
  };
  readonly production: {
    readonly cards: readonly HeadlineCard[];
    readonly rows: readonly ProductionRow[];
    readonly totals: ProductionRow | null;
    readonly parPendingReason: string | null;
    /** One store chosen: its items, on hand against par. Empty for several stores. */
    readonly parItems: readonly ParItemRow[];
    /** The nightly production file's date, when one is imported. */
    readonly parFormDate: string | null;
    readonly wasteThrough: string | null;
    readonly parWeekStarting: string | null;
    /** Weekly production needs by store, when the nightly file has that sheet. Empty on older display forms. */
    readonly weeklyNeedsByStore: readonly WeeklyNeedStoreRow[];
    readonly weeklyNeedsTotals: WeeklyNeedStoreRow | null;
    /** One store chosen: its items to produce this week. Empty for several stores. */
    readonly weeklyNeedsByItem: readonly WeeklyNeedItemRow[];
    /** Category fullness for the selected store(s), from Summary Category Fullness. */
    readonly categoryFullness: readonly CategoryFullnessRow[];
    /** All-store Store Fullness % rows, from Category Fullness. */
    readonly storeFullness: readonly CategoryFullnessRow[];
    /** Combined store fullness by category: summed on-display ÷ summed display par. */
    readonly storeFullnessTotals: readonly CategoryFullnessRow[];
    readonly reviewFlags: readonly ReviewFlagRow[];
  };
  /** The monthly Inventory Report; `period` null until one is imported. */
  readonly inventory: InventoryView;
}

/** One earlier fiscal period of the LTP tab. */
export interface PriorPeriod {
  /** "P11-26". */
  readonly label: string;
  /** What the figure covers: from P7-26 in-store + SFS + BOPIS, before that in-store only. */
  readonly basis: string;
  /** Net sales by store in scope; null where the tab's cell is empty (shown blank, never 0). */
  readonly byStore: Readonly<Record<string, number | null>>;
  /** The stores in scope added up; null when any of them is empty. */
  readonly total: number | null;
}

export const PENDING_REASON = {
  ly: "Last year's figure is not in the imported files yet.",
  labor_ly_revel:
    "Labor $ LY is withheld because of a Revel 2025 payroll wage-rate error on specific store-days, not a missing report or an Ask Bubbles issue.",
  plan_worked_missing: "Revel's hours worked are not in the files for every day of the plan.",
  day_plan_pending: "Woven's daily Labor Plan has no plan for at least one day of this window yet; a missing day is never estimated.",
  day_plan_worked_missing: "Revel's hours worked are not in the files for every day of the plan.",
  not_published: "The Woven schedule for these days is not published yet.",
  schedule_missing: "No Woven scheduled hours are imported for these days.",
  labor_review_missing: "The Labor Review for this window is not imported.",
  week_sales: "No Revel day-by-day sales are imported for every day of this week.",
  week_ly: "The files carry no day-by-day sales for last year, so a past week has no last-year sales.",
  week_waste: "The Production & Waste file does not cover every day of this week.",
  week_sfs: "Ship-from-store and BOPIS are not in the day-by-day rows.",
  par: "The Production file's par values still need their sources (BCS Product Display Counts, MarketMan on-hand).",
  par_form_missing: "The nightly BCS Production file is not imported.",
  par_cost_missing: "MarketMan's item cost export is not imported yet, and the nightly production file carries no cost.",
  par_item_cost_missing: "At least one of the store's par items has no cost in MarketMan's export.",
  no_par: "The nightly production file has no par for this item.",
  store_no_par: "The nightly production file has no par for this store.",
  item_no_cost: "MarketMan's cost export has no cost for this item.",
} as const;

/**
 * Why Labor $ LY is pending when the Daily Summary withholds it (Dec 2026): a Revel 2025 wage-rate error on the
 * store-days its comment names. Without a comment (or with none named), the shorter reason.
 */
export function laborLyWithheldReason(withheld: LaborLyWithheld): string {
  if (!withheld.comment || withheld.affected.length === 0) return PENDING_REASON.labor_ly_revel;
  return `Labor $ LY is withheld because of a Revel 2025 payroll wage-rate error on specific store-days (Revel source data error), not a missing report or an Ask Bubbles issue. Affected: ${withheld.affected.join("; ")}. It clears automatically once Revel corrects those entries.`;
}

/** Several withheld cells as one: every store-day named, once; a cell without a comment adds none. */
function mergeWithheld(list: readonly LaborLyWithheld[]): LaborLyWithheld | null {
  if (list.length === 0) return null;
  const affected = [...new Set(list.flatMap((entry) => entry.affected))];
  const comment = list.find((entry) => entry.comment)?.comment ?? null;
  return { comment: affected.length > 0 ? comment : null, affected };
}

/** "P7-26" and later are in-store + SFS + BOPIS; earlier periods in-store only. */
function priorPeriodBasis(label: string): string {
  const match = /^P(\d{1,2})-(\d{2})$/i.exec(label);
  const order = match ? Number(match[2]) * 100 + Number(match[1]) : null;
  if (order === null) return "Net sales";
  return order >= 2607 ? "In-store + SFS + BOPIS" : "In-store only";
}

const ALL_WINDOWS: readonly WindowKey[] = ["day", "wtd", "ptd", "ytd"];

/**
 * This fiscal year's complete weeks, newest first, as their Mondays. Buff's
 * fiscal weeks run Monday to Sunday from the fiscal year's first day (the YTD
 * window's start); a week is complete once its Sunday is on or before the
 * report date.
 */
function completeWeeks(yearStart: string | null, asOf: string): string[] {
  let first = yearStart;
  if (!first) {
    // No YTD window in the files: the Monday on or before the report date, a year back.
    const weekday = (new Date(`${asOf}T12:00:00Z`).getUTCDay() + 6) % 7;
    first = addDays(asOf, -weekday - 51 * 7);
  }
  const weeks: string[] = [];
  for (let monday = first; addDays(monday, 6) <= asOf; monday = addDays(monday, 7)) weeks.push(monday);
  return weeks.reverse();
}

/** A fiscal week's dates, Monday to Sunday; last year the same fiscal week, 364 days earlier. */
export function weekDates(monday: string): WindowDates {
  const end = addDays(monday, 6);
  return { start: monday, end, lyStart: addDays(monday, -364), lyEnd: addDays(end, -364) };
}

/** Revel's day-by-day rows added up for a store; undefined unless every date is there. */
function daysFigures(days: ReadonlyMap<string, ConsolidatedDay>, storeId: string, dates: readonly string[]): WindowFigures | undefined {
  const rows = dates.map((date) => days.get(`${storeId}|${date}`));
  if (dates.length === 0 || rows.some((row) => !row)) return undefined;
  const present = rows as ConsolidatedDay[];
  return {
    inStoreNet: sumAll(present.map((row) => row.netSales)),
    sfsNet: null,
    bopisNet: null,
    totalNet: null,
    lyNet: null,
    laborCost: sumAll(present.map((row) => row.laborCost)),
    laborCostLy: null,
    laborPct: null,
    transactionsInStore: sumAll(present.map((row) => row.transactions)),
    transactionsTotal: null,
    transactionsLy: null,
    itemsSold: null,
    addOnSales: null,
    laundrySales: null,
  };
}

/** What the view's builders need to know about the window, whichever kind it is. */
interface WindowContext {
  readonly key: WindowKey;
  readonly dates: WindowDates | null;
  /** "week to date", "week" … for sentences. */
  readonly name: string;
  /** A store's figures for the window, or undefined when the files do not have them. */
  readonly figures: (storeId: string) => WindowFigures | undefined;
  readonly salesDays: ReadonlyMap<string, ConsolidatedDay>;
  /** The day a day-by-day row compares with: the same fiscal day, 364 days earlier. */
  readonly lastYearOf: (date: string) => string;
}

function viewStore(store: ReportStore, district: string | null): ViewStore {
  return { id: store.id, number: store.number, name: store.name, district };
}

/* ------------------------------------------------------------------ build --- */

/**
 * The summary sheet for the report date: the Daily Summary workbook, unless the Consolidated pack's own
 * summary is newer. The Daily Summary is looked up as the latest on or before the report date, so on a day
 * with only a Consolidated pack (Dec 14, 2026) it was the day before's, and the Dec 14 chip opened Dec 13.
 */
export function currentSummary(
  dailySummary: Sourced<DailySummaryPayload> | null,
  consolidated: Sourced<ConsolidatedPayload> | null,
): DailySummaryPayload | null {
  const daily = dailySummary?.payload ?? null;
  const packed = consolidated?.payload.summary ?? null;
  if (daily && packed) return packed.asOf && (!daily.asOf || packed.asOf > daily.asOf) ? packed : daily;
  return daily ?? packed;
}

/** Said when the report date chosen has no figures newer than an earlier day, so the page never silently shows another day. */
export function reportDateGap(reportDate: string | null, asOf: string | null): string | null {
  if (!reportDate || !asOf || asOf >= reportDate) return null;
  return `The files imported for ${fmtDate(reportDate)} have no sales summary newer than ${fmtDate(asOf)}, so these figures are through ${fmtDate(asOf)}.`;
}

export function buildStorePerformanceView(
  sources: StorePerformanceSources,
  requested: Partial<StorePerformanceFilters>,
  allowedStoreIds: readonly string[] | null,
): StorePerformanceView {
  const summarySheet = currentSummary(sources.dailySummary, sources.consolidated);
  const asOf = summarySheet?.asOf ?? sources.consolidated?.payload.asOf ?? sources.laborReview?.payload.asOf ?? null;
  const yearStart = summarySheet?.windows.ytd?.start ?? sources.laborReview?.payload.windows.find((entry) => entry.scope === "ytd")?.start ?? null;
  const weekChoices = asOf ? completeWeeks(yearStart, asOf).map((key) => ({ key, label: fmtRange(key, addDays(key, 6)) ?? key })) : [];
  const windowsAvailable: WindowKey[] = [...ALL_WINDOWS.filter((key) => summarySheet?.windows[key]), ...(weekChoices.length > 0 ? (["week"] as const) : [])];
  const window: WindowKey =
    requested.window && windowsAvailable.includes(requested.window) ? requested.window : windowsAvailable.includes("ptd") ? "ptd" : (windowsAvailable[0] ?? "ptd");
  // The week asked for, else the latest complete one.
  const week = window === "week" ? (weekChoices.find((choice) => choice.key === requested.week)?.key ?? weekChoices[0]?.key ?? null) : null;
  const tab: StorePerformanceTab = requested.tab ?? "sales";

  // District of each store: the sales file's, else the Labor Review's.
  const districtOf = new Map<string, string | null>();
  for (const store of summarySheet?.stores ?? []) districtOf.set(store.storeId, store.district);
  for (const laborWindow of sources.laborReview?.payload.windows ?? []) {
    for (const row of laborWindow.stores) if (!districtOf.get(row.storeId)) districtOf.set(row.storeId, row.district);
  }

  // A district set on the Leadership Hub's People page wins from its first day, by the last day this report covers.
  const lastDay = week ? addDays(week, 6) : asOf;
  const reported = [...new Set([...districtOf.values()].filter((name): name is string => !!name))];
  for (const store of REPORT_STORES) {
    const saved = lastDay ? savedDistrictOn(activeDistrictChanges(), store.id, lastDay) : null;
    // The file's own spelling when it already has this district, so one district never shows as two.
    if (saved) districtOf.set(store.id, reported.find((name) => districtKey(name) === districtKey(saved)) ?? saved);
  }

  const allowed = REPORT_STORES.filter((store) => allowedStoreIds === null || allowedStoreIds.includes(store.id));
  const storeChoices = allowed.map((store) => viewStore(store, districtOf.get(store.id) ?? null));
  const districts = [...new Set(storeChoices.map((store) => store.district).filter((d): d is string => !!d))].sort();
  const district = requested.district && districts.includes(requested.district) ? requested.district : null;
  const inDistrict = storeChoices.filter((store) => !district || store.district === district);
  const storeId = requested.storeId && inDistrict.some((store) => store.id === requested.storeId) ? requested.storeId : null;
  const stores = storeId ? inDistrict.filter((store) => store.id === storeId) : inDistrict;
  const filters: StorePerformanceFilters = { tab, window, week, district, storeId };

  const windowDates = week ? weekDates(week) : window === "week" ? null : (summarySheet?.windows[window] ?? null);
  const windowLabel = WINDOW_LABEL[window];
  const hasData = !!(summarySheet || sources.laborReview || sources.production || sources.productionWaste || sources.inventory || sources.schedule.length > 0);

  const salesDays = new Map<string, ConsolidatedDay>((sources.salesDays ?? sources.consolidated?.payload.days ?? []).map((day) => [`${day.storeId}|${day.date}`, day]));
  const weekDays = windowDates?.start && windowDates.end && week ? datesFrom(windowDates.start, windowDates.end) : [];
  const context: WindowContext = {
    key: window,
    dates: windowDates,
    name: WINDOW_LABEL[window].toLowerCase(),
    figures: week
      ? (id) => daysFigures(salesDays, id, weekDays)
      : (id) => summarySheet?.stores.find((entry) => entry.storeId === id)?.windows[window],
    salesDays,
    lastYearOf: (date) => addDays(date, -364),
  };

  const sales = buildSales(sources, summarySheet, context, stores);
  const labor = buildLabor(sources, summarySheet, context, stores, asOf);
  const production = buildProduction(sources, context, stores);
  const inventory = buildInventory(sources.inventory?.payload ?? null, stores);

  const reportDate = sources.reportDate ?? asOf;
  const reportDateNote = reportDateGap(reportDate, asOf);
  const summary =
    tab === "inventory"
      ? interpretInventory(inventory, stores.length === 1 ? stores[0].name : `the ${stores.length} stores`)
      : interpret({ tab, window: context, stores, sales, labor, production });

  return {
    hasData,
    filters,
    periodLabel: summarySheet?.periodLabel ?? sources.consolidated?.payload.periodLabel ?? null,
    asOf,
    reportDates: sources.reportDates,
    reportDate,
    reportDateNote,
    windowDates,
    windowsAvailable,
    windowLabel,
    weekChoices,
    districts,
    storeChoices,
    stores,
    sources: sourceLines(sources),
    summary: reportDateNote && tab !== "inventory" ? { ...summary, points: [reportDateNote, ...summary.points] } : summary,
    sales,
    labor,
    production,
    inventory,
  };
}

function sourceLines(sources: StorePerformanceSources): SourceLine[] {
  const lines: SourceLine[] = [];
  const add = (kind: ImportKind, sourced: Sourced<{ asOf: string }> | null) => {
    if (sourced) lines.push({ kind, label: IMPORT_KIND_LABEL[kind], fileName: sourced.fileName, asOf: sourced.payload.asOf, importedAt: sourced.importedAt });
  };
  add("daily_summary", sources.dailySummary);
  add("consolidated", sources.consolidated);
  add("labor_review", sources.laborReview);
  add("production", sources.production);
  add("production_waste", sources.productionWaste);
  add("inventory_report", sources.inventory ?? null);
  add("display_par", sources.displayPar ?? null);
  add("item_cost", sources.itemCosts ?? null);
  if (sources.scheduleSource) {
    lines.push({
      kind: "woven_schedule",
      label: IMPORT_KIND_LABEL.woven_schedule,
      fileName: sources.scheduleSource.fileName,
      asOf: sources.scheduleSource.lastDate,
      importedAt: sources.scheduleSource.importedAt,
    });
  }
  if (sources.laborPlanDaysSource) {
    lines.push({
      kind: "woven_labor_plan_daily",
      label: IMPORT_KIND_LABEL.woven_labor_plan_daily,
      fileName: sources.laborPlanDaysSource.fileName,
      asOf: sources.laborPlanDaysSource.lastDate,
      importedAt: sources.laborPlanDaysSource.importedAt,
    });
  }
  return lines;
}

/* ------------------------------------------------------------------ sales --- */

function salesRow(store: ViewStore, figures: WindowFigures | undefined, kpiRank: number | null): SalesRow {
  const f = figures;
  const transactions = f?.transactionsInStore ?? null;
  const avgTicket = ratio(f?.inStoreNet, transactions);
  const avgTicketLy = ratio(f?.lyNet, f?.transactionsLy);
  return {
    store,
    inStoreNet: f?.inStoreNet ?? null,
    sfsNet: f?.sfsNet ?? null,
    bopisNet: f?.bopisNet ?? null,
    totalNet: f?.totalNet ?? null,
    lyNet: f?.lyNet ?? null,
    vsLy: change(f?.inStoreNet, f?.lyNet),
    transactions,
    transactionsLy: f?.transactionsLy ?? null,
    transactionsVsLy: change(transactions, f?.transactionsLy),
    avgTicket,
    avgTicketLy,
    avgTicketVsLy: change(avgTicket, avgTicketLy),
    laborCost: f?.laborCost ?? null,
    laborPct: f?.laborPct ?? ratio(f?.laborCost, f?.totalNet),
    kpiRank,
  };
}

function totalSales(rows: readonly SalesRow[]): SalesRow | null {
  if (rows.length === 0) return null;
  const sum = (pick: (row: SalesRow) => number | null) => sumAll(rows.map(pick));
  const inStoreNet = sum((row) => row.inStoreNet);
  const lyNet = sum((row) => row.lyNet);
  const transactions = sum((row) => row.transactions);
  const transactionsLy = sum((row) => row.transactionsLy);
  const totalNet = sum((row) => row.totalNet);
  const laborCost = sum((row) => row.laborCost);
  const avgTicket = ratio(inStoreNet, transactions);
  const avgTicketLy = ratio(lyNet, transactionsLy);
  return {
    store: { id: "total", number: "", name: rows.length === 1 ? rows[0].store.name : `${rows.length} stores`, district: null },
    inStoreNet,
    sfsNet: sum((row) => row.sfsNet),
    bopisNet: sum((row) => row.bopisNet),
    totalNet,
    lyNet,
    vsLy: change(inStoreNet, lyNet),
    transactions,
    transactionsLy,
    transactionsVsLy: change(transactions, transactionsLy),
    avgTicket,
    avgTicketLy,
    avgTicketVsLy: change(avgTicket, avgTicketLy),
    laborCost,
    laborPct: ratio(laborCost, totalNet),
    kpiRank: null,
  };
}

function buildSales(
  sources: StorePerformanceSources,
  sheet: DailySummaryPayload | null,
  context: WindowContext,
  stores: readonly ViewStore[],
): StorePerformanceView["sales"] {
  const window = context.key;
  const isWeek = window === "week";
  const ranks = sources.consolidated?.payload.kpiRanks ?? {};
  const rows = stores.map((store) => salesRow(store, context.figures(store.id), window === "ptd" ? (ranks[store.id]?.rank ?? null) : null));
  const totals = sheet || isWeek ? totalSales(rows) : null;

  const movers = rows
    .filter((row): row is SalesRow & { vsLy: number; inStoreNet: number; lyNet: number } => row.vsLy !== null && row.inStoreNet !== null && row.lyNet !== null)
    .map((row) => ({ store: row.store, vsLy: row.vsLy, inStoreNet: row.inStoreNet, lyNet: row.lyNet }))
    .sort((a, b) => b.vsLy - a.vsLy);
  const take = movers.length >= 6 ? 3 : movers.length >= 4 ? 2 : movers.length >= 2 ? 1 : 0;
  const strongest = movers.slice(0, take);
  const weakest = movers.slice(movers.length - take).reverse();

  const windowName = context.name;
  const lyReason = isWeek ? PENDING_REASON.week_ly : PENDING_REASON.ly;
  const cards: HeadlineCard[] = totals
    ? [
        {
          id: "in-store",
          label: "In-store net sales",
          value: fmtMoney(totals.inStoreNet),
          change: totals.vsLy,
          changeLabel: totals.vsLy !== null ? `${fmtChange(totals.vsLy)} vs last year (${fmtMoney(totals.lyNet)})` : undefined,
          helper: `Revel in-store net, ${windowName}.`,
          pendingReason: totals.inStoreNet === null && isWeek ? PENDING_REASON.week_sales : totals.lyNet === null ? lyReason : undefined,
        },
        {
          id: "total",
          label: "Total net sales",
          value: fmtMoney(totals.totalNet),
          helper: "In-store plus ship-from-store and BOPIS, where the file has them.",
          ...(isWeek ? { pendingReason: PENDING_REASON.week_sfs } : {}),
        },
        {
          id: "transactions",
          label: "Transactions",
          value: totals.transactions === null ? null : totals.transactions.toLocaleString("en-US"),
          change: totals.transactionsVsLy,
          changeLabel: totals.transactionsVsLy !== null ? `${fmtChange(totals.transactionsVsLy)} vs last year` : undefined,
          helper: "In-store transactions.",
          pendingReason: totals.transactions === null && isWeek ? PENDING_REASON.week_sales : totals.transactionsLy === null ? lyReason : undefined,
        },
        {
          id: "aov",
          label: "Average ticket",
          value: fmtMoney(totals.avgTicket, true),
          change: totals.avgTicketVsLy,
          changeLabel: totals.avgTicketVsLy !== null ? `${fmtChange(totals.avgTicketVsLy)} vs last year (${fmtMoney(totals.avgTicketLy, true)})` : undefined,
          helper: "In-store net ÷ in-store transactions.",
          pendingReason: totals.avgTicket === null && isWeek ? PENDING_REASON.week_sales : totals.avgTicketLy === null ? lyReason : undefined,
        },
        {
          id: "labor-pct",
          label: "Labor % of sales",
          value: fmtPct(totals.laborPct),
          helper: totals.laborCost !== null
            ? `Labor cost ${fmtMoney(totals.laborCost)} ÷ total net sales.`
            : `Labor cost ÷ total net sales; labor cost is ${isWeek ? "not in the files for this week" : "pending"}.`,
          ...(isWeek ? { pendingReason: PENDING_REASON.week_sfs } : {}),
        },
      ]
    : [];

  const periods = (sources.consolidated?.payload.periodSales ?? []).map((period) => ({
    label: period.label,
    end: period.end,
    byStore: Object.fromEntries(stores.map((store) => [store.id, period.byStore[store.id] ?? null])),
  }));

  // The LTP tab: the summary sheet's, else the Daily Summary workbook's (a Consolidated pack's summary has none).
  const ltp = sheet?.priorPeriods.length ? sheet.priorPeriods : (sources.dailySummary?.payload.priorPeriods ?? []);
  const priorPeriods: PriorPeriod[] = ltp.map((period) => {
    const byStore = Object.fromEntries(stores.map((store) => [store.id, period.byStore[store.id] ?? null]));
    return {
      label: period.label,
      basis: priorPeriodBasis(period.label),
      byStore,
      total: stores.length ? sumAll(stores.map((store) => byStore[store.id])) : null,
    };
  });

  return { cards, rows, totals, strongest, weakest, periods, priorPeriods };
}

/* ------------------------------------------------------------------ labor --- */

/** Every ISO date from start to end inclusive. */
function datesFrom(start: string, end: string): string[] {
  const out: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) out.push(day);
  return out;
}

/** Woven hours for a store over dates; null unless every day is imported and published. */
function scheduledOver(schedule: ReadonlyMap<string, ScheduleDay>, storeId: string, dates: readonly string[]): number | null {
  if (dates.length === 0) return null;
  return sumAll(dates.map((date) => {
    const day = schedule.get(`${storeId}|${date}`);
    return day && day.status === "scheduled" ? day.scheduledHours : null;
  }));
}

function laborWindowFor(payload: LaborReviewPayload | undefined, window: WindowKey, dates: WindowDates | null): LaborReviewWindow | null {
  if (!payload || window === "day") return null;
  if (window === "ptd" || window === "ytd") {
    return payload.windows.find((entry) => entry.scope === window && (!dates?.end || entry.end === dates.end)) ?? null;
  }
  // WTD and Week: the Labor Review week tab with exactly these dates, if the file has it.
  return payload.windows.find((entry) => entry.scope === "week" && entry.end === dates?.end && (!dates?.start || entry.start === dates.start)) ?? null;
}

export const PLAN_GAP = {
  /** Some day of the window has no daily plan for the store. `planPendingGap` names the dates. */
  pending: { label: "Pending", reason: PENDING_REASON.day_plan_pending },
  worked_missing: { label: "No data", reason: PENDING_REASON.day_plan_worked_missing },
} as const satisfies Record<string, PlanGap>;

/** True for a "Pending" Labor Plan gap (a day with no daily plan), whatever dates its note names. */
export function isPlanPending(gap: PlanGap | null | undefined): boolean {
  return gap?.label === PLAN_GAP.pending.label;
}

/**
 * The days as a short list of runs: "Dec 14", "Dec 14, Dec 16", "Nov 2 – Dec 15, 2026". At most four runs, then
 * "and N more days", so a Year to date with months of missing days still reads in one line.
 */
export function fmtDayRuns(days: readonly string[]): string {
  const sorted = [...new Set(days)].sort();
  const runs: [string, string][] = [];
  for (const day of sorted) {
    const last = runs.at(-1);
    if (last && addDays(last[1], 1) === day) last[1] = day;
    else runs.push([day, day]);
  }
  const shown = runs.slice(0, 4).map(([start, end]) => (start === end ? fmtDate(start, false)! : fmtRange(start, end)!));
  const rest = runs.slice(4).reduce((total, [start, end]) => total + daysBetween(start, end) + 1, 0);
  return rest > 0 ? `${shown.join(", ")} and ${rest} more day${rest === 1 ? "" : "s"}` : shown.join(", ");
}

/** "Pending", with a short note naming the days that have no daily plan. */
export function planPendingGap(days: readonly string[]): PlanGap {
  if (days.length === 0) return PLAN_GAP.pending;
  return { label: PLAN_GAP.pending.label, reason: `No daily Labor Plan from Woven yet for ${fmtDayRuns(days)}. A missing day is never estimated.` };
}

export const PAR_GAP = {
  no_form: { label: "Not imported", reason: PENDING_REASON.par_form_missing },
  no_cost_file: { label: "No cost", reason: PENDING_REASON.par_cost_missing },
  missing_cost: { label: "No cost", reason: PENDING_REASON.par_item_cost_missing },
  no_par: { label: "No par", reason: PENDING_REASON.no_par },
  store_no_par: { label: "No par", reason: PENDING_REASON.store_no_par },
  item_no_cost: { label: "No cost", reason: PENDING_REASON.item_no_cost },
} as const satisfies Record<string, PlanGap>;


function buildLabor(
  sources: StorePerformanceSources,
  sheet: DailySummaryPayload | null,
  context: WindowContext,
  stores: readonly ViewStore[],
  asOf: string | null,
): StorePerformanceView["labor"] {
  const { key: window, dates } = context;
  const reviewWindow = laborWindowFor(sources.laborReview?.payload, window, dates);
  // Day, and a Week the Labor Review has no tab for, add up Woven's and Revel's days; the other windows read the Labor Review's tabs.
  const byDay = window === "day" || (window === "week" && !reviewWindow);
  const schedule = new Map<string, ScheduleDay>(sources.schedule.map((day) => [`${day.storeId}|${day.date}`, day]));
  const tyDates = dates?.start && dates.end ? datesFrom(dates.start, dates.end) : [];
  const lyDates = dates?.lyStart && dates.lyEnd ? datesFrom(dates.lyStart, dates.lyEnd) : [];
  const scheduledSource =
    byDay
      ? "Woven CSV (daily)"
      : reviewWindow
        ? `Labor Review — ${reviewWindow.label}`
        : "Labor Review (not imported for this window)";

  // WOVEN'S DAILY LABOR PLAN (Pau, 15 Dec 2026): the plan for any window is the daily plan added up over exactly the
  // window's days, per store. No weekly plan, no split of one across days: a day with no plan is pending.
  const ids = stores.map((store) => store.id);
  const inScope = new Set(ids);
  const dayPlanByKey = new Map((sources.laborPlanDays ?? []).filter((day) => inScope.has(day.storeId)).map((day) => [`${day.storeId}|${day.date}`, day]));
  /** A store's daily plan over the dates, or "Pending" naming the days that have no plan. */
  const dayPlanFor = (storeId: string, dates: readonly string[]): { value: number | null; gap: PlanGap | null; pendingDays: string[] } => {
    if (dates.length === 0) return { value: null, gap: PLAN_GAP.pending, pendingDays: [] };
    const pendingDays = dates.filter((date) => (dayPlanByKey.get(`${storeId}|${date}`)?.plannedHours ?? null) === null);
    if (pendingDays.length > 0) return { value: null, gap: planPendingGap(pendingDays), pendingDays };
    return { value: sumAll(dates.map((date) => dayPlanByKey.get(`${storeId}|${date}`)!.plannedHours)), gap: null, pendingDays };
  };
  /** A store's Revel hours worked over the dates: Revel's days, every one present; else a Labor Review tab with exactly those dates. */
  const workedOnDays = (storeId: string, dates: readonly string[]): number | null => {
    if (dates.length === 0) return null;
    const days = dates.map((date) => context.salesDays.get(`${storeId}|${date}`));
    if (days.every(Boolean)) return sumAll(days.map((day) => day?.clockedHours ?? null));
    const tab = (sources.laborReview?.payload.windows ?? []).find((entry) => entry.start === dates[0] && entry.end === dates.at(-1));
    return tab?.stores.find((entry) => entry.storeId === storeId)?.revelHours ?? null;
  };

  /** The store's Labor 2025 cell, when the file withholds it (and only while the figure is missing). */
  const withheldOf = (storeId: string): LaborLyWithheld | null => {
    const figures = context.figures(storeId);
    return figures && figures.laborCostLy === null ? (figures.laborCostLyReason ?? null) : null;
  };

  const rows: LaborRow[] = stores.map((store) => {
    const figures = context.figures(store.id);
    const review = reviewWindow?.stores.find((entry) => entry.storeId === store.id);
    // A week the Labor Review's tab leaves a store out of falls back to that store's Woven days.
    const wovenDays = byDay || (window === "week" && !review);
    const scheduledHours = wovenDays ? scheduledOver(schedule, store.id, tyDates) : (review?.scheduledHours ?? null);
    const scheduledHoursLy = scheduledOver(schedule, store.id, lyDates);
    const inStoreNet = figures?.inStoreNet ?? null;
    const lyNet = figures?.lyNet ?? null;
    const perHour = ratio(inStoreNet, scheduledHours);
    const perHourLy = ratio(lyNet, scheduledHoursLy);
    const revelDays = tyDates.map((date) => context.salesDays.get(`${store.id}|${date}`));
    const revelHours =
      review?.revelHours ?? (wovenDays && tyDates.length > 0 && revelDays.every(Boolean) ? sumAll(revelDays.map((day) => day?.clockedHours ?? null)) : null);
    const wovenActual = tyDates.length > 0 ? sumAll(tyDates.map((date) => schedule.get(`${store.id}|${date}`)?.actualHours ?? null)) : null;
    const plan = dayPlanFor(store.id, tyDates);
    const planWorkedHours = workedOnDays(store.id, tyDates);
    return {
      store,
      inStoreNet,
      lyNet,
      scheduledHours,
      scheduledHoursLy,
      scheduledVsLy: change(scheduledHours, scheduledHoursLy),
      salesPerScheduledHour: perHour,
      salesPerScheduledHourLy: perHourLy,
      salesPerHourVsLy: change(perHour, perHourLy),
      revelHours,
      wovenActualHours: wovenActual,
      laborPlan: plan.value,
      planPendingDays: plan.pendingDays,
      planWorkedHours,
      actualPctOfPlan: ratio(planWorkedHours, plan.value),
      laborPlanGap: plan.gap,
      actualPctGap: plan.gap ?? (planWorkedHours === null ? PLAN_GAP.worked_missing : null),
      laborCost: figures?.laborCost ?? null,
      laborCostLy: figures?.laborCostLy ?? null,
      laborCostLyReason: withheldOf(store.id) ? laborLyWithheldReason(withheldOf(store.id)!) : null,
      laborPct: figures?.laborPct ?? ratio(figures?.laborCost, figures?.totalNet),
    };
  });

  // Labor $ LY withheld for a Revel source data error (Dec 2026). The total over every store of the file takes
  // the Total row's own comment; a total over fewer stores names the store-days of the stores in it.
  const rowsWithheld = stores.map((store) => withheldOf(store.id)).filter((entry): entry is LaborLyWithheld => !!entry);
  const missingLy = stores.filter((store) => (context.figures(store.id)?.laborCostLy ?? null) === null);
  const coversFile = !!sheet && sheet.stores.length > 0 && sheet.stores.every((entry) => inScope.has(entry.storeId));
  const fileTotal = coversFile && window !== "week" ? (sheet?.totalLaborCostLyReason?.[window] ?? null) : null;
  const totalWithheld: LaborLyWithheld | null =
    missingLy.length === 0
      ? null
      : fileTotal ?? (missingLy.every((store) => withheldOf(store.id)) ? mergeWithheld(missingLy.map((store) => withheldOf(store.id)!)) : null);
  const noteWithheld = mergeWithheld([...(totalWithheld ? [totalWithheld] : []), ...rowsWithheld]);
  const laborCostLyNote = noteWithheld ? laborLyWithheldReason(noteWithheld) : null;

  const totals: LaborRow | null =
    rows.length === 0
      ? null
      : (() => {
          const sum = (pick: (row: LaborRow) => number | null) => sumAll(rows.map(pick));
          const inStoreNet = sum((row) => row.inStoreNet);
          const lyNet = sum((row) => row.lyNet);
          const scheduledHours = sum((row) => row.scheduledHours);
          const scheduledHoursLy = sum((row) => row.scheduledHoursLy);
          const perHour = ratio(inStoreNet, scheduledHours);
          const perHourLy = ratio(lyNet, scheduledHoursLy);
          const laborPlan = sum((row) => row.laborPlan);
          const planWorkedHours = sum((row) => row.planWorkedHours);
          const revelHours = sum((row) => row.revelHours);
          const planPendingDays = [...new Set(rows.flatMap((row) => row.planPendingDays))].sort();
          const laborPlanGap =
            laborPlan === null ? (rows.some((row) => isPlanPending(row.laborPlanGap)) ? planPendingGap(planPendingDays) : (rows.find((row) => row.laborPlanGap)?.laborPlanGap ?? null)) : null;
          return {
            store: { id: "total", number: "", name: rows.length === 1 ? rows[0].store.name : `${rows.length} stores`, district: null },
            inStoreNet,
            lyNet,
            scheduledHours,
            scheduledHoursLy,
            scheduledVsLy: change(scheduledHours, scheduledHoursLy),
            salesPerScheduledHour: perHour,
            salesPerScheduledHourLy: perHourLy,
            salesPerHourVsLy: change(perHour, perHourLy),
            revelHours,
            wovenActualHours: sum((row) => row.wovenActualHours),
            laborPlan,
            planPendingDays,
            planWorkedHours,
            actualPctOfPlan: ratio(planWorkedHours, laborPlan),
            laborPlanGap,
            actualPctGap: laborPlanGap ?? (planWorkedHours === null ? PLAN_GAP.worked_missing : null),
            laborCost: sum((row) => row.laborCost),
            laborCostLy: sum((row) => row.laborCostLy),
            laborCostLyReason: totalWithheld ? laborLyWithheldReason(totalWithheld) : null,
            laborPct: null,
          };
        })();

  // Weeks of the period, from the Labor Review, with last year's Woven hours for the same fiscal days.
  // One chosen week needs no table of the period's weeks.
  const weeks: WeekRow[] = (window === "week" ? [] : (sources.laborReview?.payload.windows ?? []))
    .filter((entry) => entry.scope === "week")
    .map((entry) => {
      const inScope = entry.stores.filter((row) => ids.includes(row.storeId));
      const complete = inScope.length === ids.length;
      const lyWeek = entry.start && entry.end ? datesFrom(addDays(entry.start, -364), addDays(entry.end, -364)) : [];
      const revelHours = complete ? sumAll(inScope.map((row) => row.revelHours)) : null;
      // The daily plan for exactly the tab's days, complete week or not.
      const weekDays = entry.start && entry.end ? datesFrom(entry.start, entry.end) : [];
      const plans = ids.map((id) => dayPlanFor(id, weekDays));
      const laborPlan = ids.length ? sumAll(plans.map((plan) => plan.value)) : null;
      const planPendingDays = [...new Set(plans.flatMap((plan) => plan.pendingDays))].sort();
      return {
        label: entry.label,
        start: entry.start,
        end: entry.end,
        scheduledHours: complete ? sumAll(inScope.map((row) => row.scheduledHours)) : null,
        scheduledHoursLy: lyWeek.length ? sumAll(ids.map((id) => scheduledOver(schedule, id, lyWeek))) : null,
        revelHours,
        laborPlan,
        planPendingDays,
        actualPctOfPlan: ratio(revelHours, laborPlan),
        laborPlanGap: laborPlan === null ? planPendingGap(planPendingDays) : null,
      };
    });

  const dayRow = (date: string): DayRow => {
    const lyDate = context.lastYearOf(date);
    const salesDays = ids.map((id) => context.salesDays.get(`${id}|${date}`)).filter((day): day is ConsolidatedDay => !!day);
    const unpublishedStores = ids.filter((id) => schedule.get(`${id}|${date}`)?.status !== "scheduled").length;
    return {
      date,
      lyDate,
      netSales: salesDays.length === ids.length ? sumAll(salesDays.map((day) => day.netSales)) : null,
      scheduledHours: ids.length ? sumAll(ids.map((id) => scheduledOver(schedule, id, [date]))) : null,
      unpublishedStores,
      scheduledHoursLy: ids.length ? sumAll(ids.map((id) => scheduledOver(schedule, id, [lyDate]))) : null,
      revelHours: salesDays.length === ids.length ? sumAll(salesDays.map((day) => day.clockedHours)) : null,
      wovenActualHours: ids.length ? sumAll(ids.map((id) => schedule.get(`${id}|${date}`)?.actualHours ?? null)) : null,
      laborPlan: ids.length ? sumAll(ids.map((id) => dayPlanByKey.get(`${id}|${date}`)?.plannedHours ?? null)) : null,
      holiday: storeHoliday(date),
      holidayLy: storeHoliday(lyDate),
    };
  };

  // Daily rows: the window's days, capped to the period so YTD does not list a year.
  const ptdStart = sheet?.windows.ptd?.start ?? null;
  const dayStart = window === "ytd" && ptdStart ? ptdStart : (dates?.start ?? null);
  const days = dayStart && dates?.end && daysBetween(dayStart, dates.end) <= 62 ? datesFrom(dayStart, dates.end).map(dayRow) : [];

  const periodEnd = sources.consolidated?.payload.periodEnd ?? null;
  // A chosen week is complete: nothing of it is still ahead.
  const upcoming = window !== "week" && asOf && periodEnd && periodEnd > asOf && daysBetween(asOf, periodEnd) <= 62 ? datesFrom(addDays(asOf, 1), periodEnd).map(dayRow) : [];

  const windowName = context.name;
  const cards: HeadlineCard[] = totals
    ? [
        {
          id: "scheduled",
          label: "Scheduled hours",
          value: fmtHours(totals.scheduledHours),
          change: totals.scheduledVsLy,
          changeLabel: totals.scheduledVsLy !== null ? `${fmtChange(totals.scheduledVsLy)} vs last year (${fmtHours(totals.scheduledHoursLy)})` : undefined,
          helper: `${scheduledSource}, ${windowName}. Last year from the Woven CSV.`,
          pendingReason: totals.scheduledHours === null ? (byDay || window === "week" ? PENDING_REASON.schedule_missing : PENDING_REASON.labor_review_missing) : totals.scheduledHoursLy === null ? PENDING_REASON.schedule_missing : undefined,
        },
        {
          id: "sales-per-hour",
          label: "Sales per scheduled hour",
          value: fmtMoney(totals.salesPerScheduledHour, true),
          change: totals.salesPerHourVsLy,
          changeLabel: totals.salesPerHourVsLy !== null ? `${fmtChange(totals.salesPerHourVsLy)} vs last year (${fmtMoney(totals.salesPerScheduledHourLy, true)})` : undefined,
          helper: "In-store net sales ÷ scheduled hours.",
          pendingReason: totals.salesPerScheduledHour === null && window === "week" ? PENDING_REASON.week_sales : totals.salesPerScheduledHourLy === null ? (window === "week" ? PENDING_REASON.week_ly : PENDING_REASON.ly) : undefined,
        },
        {
          id: "revel-hours",
          label: "Hours worked (Revel)",
          value: fmtHours(totals.revelHours),
          helper: "Hours clocked in Revel.",
        },
        {
          id: "labor-plan",
          label: "Labor Plan",
          value: fmtHours(totals.laborPlan),
          helper: tyDates.length
            ? `Woven daily Labor Plan, ${tyDates.length === 1 ? fmtRange(tyDates[0], tyDates[0]) : `${tyDates.length} days ${fmtRange(tyDates[0], tyDates.at(-1))}`}${totals.planPendingDays.length ? `; no plan yet for ${fmtDayRuns(totals.planPendingDays)}` : ""}.`
            : "Woven daily Labor Plan, added up over the window's days.",
          ...(totals.laborPlanGap ? { pendingReason: totals.laborPlanGap.reason, pendingLabel: totals.laborPlanGap.label } : {}),
        },
        {
          id: "pct-of-plan",
          label: "Actual % of plan",
          value: fmtPct(totals.actualPctOfPlan),
          helper:
            totals.planWorkedHours !== null && totals.laborPlan !== null
              ? `Revel hours worked (${fmtHours(totals.planWorkedHours)}) ÷ Labor Plan, same days.`
              : "Revel hours worked ÷ Labor Plan, same days.",
          ...(totals.actualPctGap ? { pendingReason: totals.actualPctGap.reason, pendingLabel: totals.actualPctGap.label } : {}),
        },
      ]
    : [];

  const planDays = tyDates.length ? { start: tyDates[0], end: tyDates.at(-1)!, count: tyDates.length } : null;
  return { cards, rows, totals, scheduledSource, weeks, days, upcoming, periodEnd, laborCostLyNote, planDays };
}

/* ------------------------------------------------------------- production --- */

/**
 * A week's waste and production for a store, from the file's dated events;
 * null when the file's period does not cover every day of the week. Inside
 * the period a store with no event that day had none: a real zero, as the
 * Waste PTD Summary itself shows.
 */
function rangeWaste(waste: ProductionWastePayload | undefined, storeId: string, dates: WindowDates | null): ProductionWastePayload["stores"][number] | null {
  if (!waste?.daily || !waste.periodStart || !dates?.start || !dates.end) return null;
  if (waste.periodStart > dates.start || waste.asOf < dates.end) return null;
  const days = waste.daily.filter((day) => day.storeId === storeId && day.date >= dates.start! && day.date <= dates.end!);
  const total = (pick: (day: (typeof days)[number]) => number) => days.reduce((sum, day) => sum + pick(day), 0);
  const produced = days.filter((day) => day.productionEvents > 0);
  return {
    storeId,
    wasteTotal: total((day) => day.wasteTotal),
    samples: null,
    donation: null,
    finishedGoodQty: total((day) => day.finishedGoodQty),
    finishedGoodValue: total((day) => day.finishedGoodValue),
    rawMaterial: total((day) => day.rawMaterial),
    packaging: total((day) => day.packaging),
    productionEvents: total((day) => day.productionEvents),
    productionDays: produced.length,
    unitsProduced: produced.length ? sumPresentOrNull(produced.map((day) => day.unitsProduced)) : 0,
    productionValue: produced.length ? sumPresentOrNull(produced.map((day) => day.productionValue)) : 0,
  };
}

function sumPresentOrNull(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length ? present.reduce((sum, value) => sum + value, 0) : null;
}

/**
 * PAR (Pau, 14 Dec 2026): per store, the display form's par quantity per item
 * × that item's MarketMan cost, summed. Costs are the store's own when the
 * export names stores, else the export's one cost for the item.
 *
 * PARTIAL, WITH THE COUNT (Pau, 16 Dec 2026, replacing 14 Dec's "never a part
 * sum"): when some par items have no cost, the par value is the sum over the
 * items that have one, and `parMissingCost` counts the rest; the page says
 * "N items missing cost" beside it. A missing cost adds nothing: never
 * estimated, averaged or borrowed. A $0 cost is a cost. With no item priced the
 * value stays "No cost".
 */
function parFor(sources: StorePerformanceSources, storeId: string) {
  const form = sources.displayPar?.payload;
  const costs = sources.itemCosts?.payload;
  const items = form ? form.items.filter((item) => item.storeId === storeId) : [];
  const costOf = (sku: string): number | null => {
    if (!costs) return null;
    const own = costs.costs.find((cost) => cost.sku === sku && cost.storeId === storeId);
    return (own ?? costs.costs.find((cost) => cost.sku === sku && cost.storeId === null))?.unitCost ?? null;
  };
  const priced = items.map((item) => ({ ...item, unitCost: costOf(item.sku) }));
  const parUnits = form ? (items.length ? items.reduce((sum, item) => sum + item.parQty, 0) : null) : null;
  const withCost = priced.filter((item) => item.unitCost !== null);
  const parValue = withCost.length ? withCost.reduce((sum, item) => sum + item.parQty * item.unitCost!, 0) : null;
  const missingCost = items.length ? items.length - withCost.length : null;
  const gap: PlanGap | null = !form ? PAR_GAP.no_form : items.length === 0 ? PAR_GAP.store_no_par : !costs ? PAR_GAP.no_cost_file : missingCost ? PAR_GAP.missing_cost : null;
  return { priced, parUnits, parValue, missingCost, gap };
}

/** "1 item missing cost", "11 items missing cost". */
export function parMissingCostText(count: number): string {
  return `${count.toLocaleString("en-US")} item${count === 1 ? "" : "s"} missing cost`;
}

/** The note beside a partial par value; null when the value is complete or missing. */
function parNoteFor(parValue: number | null, missingCost: number | null, leftOut: number): string | null {
  if (parValue === null) return null;
  const parts = [missingCost ? parMissingCostText(missingCost) : null, leftOut ? `${leftOut} store${leftOut === 1 ? "" : "s"} not included` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function parItemRows(sources: StorePerformanceSources, storeId: string): ParItemRow[] {
  const { priced } = parFor(sources, storeId);
  const onHand = (sources.production?.payload.items ?? []).filter((item) => item.storeId === storeId);
  const rows = new Map<string, ParItemRow>();
  // One row per SKU: on hand and cost are per SKU, so display items that share one are listed together, their par summed.
  for (const item of priced) {
    const row = rows.get(item.sku);
    const parQty = (row?.parQty ?? 0) + item.parQty;
    rows.set(item.sku, {
      sku: item.sku,
      item: row ? `${row.item} / ${item.item}` : item.item,
      category: row?.category ?? item.category,
      onHandUnits: null,
      parQty,
      unitCost: item.unitCost,
      parValue: item.unitCost === null ? null : parQty * item.unitCost,
      gap: item.unitCost === null ? (sources.itemCosts ? PAR_GAP.item_no_cost : PAR_GAP.no_cost_file) : null,
      costStatus: row?.costStatus ?? item.costStatus ?? null,
    });
  }
  for (const item of onHand) {
    const row = rows.get(item.sku);
    rows.set(
      item.sku,
      row
        ? { ...row, onHandUnits: item.onHandUnits }
        : { sku: item.sku, item: item.item, category: item.category, onHandUnits: item.onHandUnits, parQty: null, unitCost: null, parValue: null, gap: PAR_GAP.no_par, costStatus: null },
    );
  }
  return [...rows.values()].sort((a, b) => ((a.category ?? "") === (b.category ?? "") ? a.item.localeCompare(b.item) : (a.category ?? "").localeCompare(b.category ?? "")));
}

/** The "Par value is not complete" notice: why it is missing, or what a partial value leaves out. Null when complete. */
function parNotice(totals: ProductionRow, leftOut: readonly ProductionRow[]): string | null {
  if (totals.parValue === null) return totals.parGap?.reason ?? null;
  const sentences: string[] = [];
  const missing = totals.parMissingCost ?? 0;
  if (missing > 0) {
    sentences.push(
      `The par value shown (${fmtMoney(totals.parValue)}) covers only the par items that have a MarketMan cost: ${missing.toLocaleString("en-US")} par item${missing === 1 ? " has" : "s have"} no cost in MarketMan's export and add${missing === 1 ? "s" : ""} nothing to it. No cost is estimated.`,
    );
  }
  if (leftOut.length > 0) {
    const named = leftOut.map((row) => `${row.store.name} (${row.parGap?.label ?? "No par value"})`).join(", ");
    sentences.push(`${named} ${leftOut.length === 1 ? "has" : "have"} no par value and ${leftOut.length === 1 ? "is" : "are"} not in the total.`);
  }
  return sentences.length ? sentences.join(" ") : null;
}

function buildProduction(sources: StorePerformanceSources, context: WindowContext, stores: readonly ViewStore[]): StorePerformanceView["production"] {
  const waste = sources.productionWaste?.payload;
  const plan = sources.production?.payload;
  const form = sources.displayPar?.payload ?? null;
  const isWeek = context.key === "week";
  const rows: ProductionRow[] = stores.map((store) => {
    const w = isWeek ? rangeWaste(waste, store.id, context.dates) : waste?.stores.find((entry) => entry.storeId === store.id);
    const p = plan?.stores.find((entry) => entry.storeId === store.id);
    const par = parFor(sources, store.id);
    return {
      store,
      wasteTotal: w?.wasteTotal ?? null,
      finishedGoodQty: w?.finishedGoodQty ?? null,
      finishedGoodValue: w?.finishedGoodValue ?? null,
      rawMaterial: w?.rawMaterial ?? null,
      packaging: w?.packaging ?? null,
      samples: w?.samples ?? null,
      donation: w?.donation ?? null,
      productionEvents: w ? w.productionEvents : null,
      productionDays: w ? w.productionDays : null,
      unitsProduced: w?.unitsProduced ?? null,
      productionValue: w?.productionValue ?? null,
      skuCount: p?.skuCount ?? null,
      onHandUnits: p?.onHandUnits ?? null,
      avgWeeklySalesUnits: p?.avgWeeklySalesUnits ?? null,
      parUnits: par.parUnits,
      parValue: par.parValue,
      parMissingCost: par.missingCost,
      parStoresLeftOut: [],
      parNote: parNoteFor(par.parValue, par.missingCost, 0),
      parGap: par.gap,
      parPendingReason: par.gap?.reason ?? null,
    };
  });
  const sum = (pick: (row: ProductionRow) => number | null) => sumAll(rows.map(pick));
  // Par value alone sums the stores that have one (Pau, 16 Dec 2026): a store with no par value (No par, No cost,
  // Not imported) adds nothing and is named as left out. Every other total stays null when any store is missing.
  const valued = rows.filter((row) => row.parValue !== null);
  const totalParValue = valued.length ? valued.reduce((total, row) => total + row.parValue!, 0) : null;
  const totalMissingCost = valued.length ? valued.reduce((total, row) => total + (row.parMissingCost ?? 0), 0) : null;
  const parLeftOut = valued.length ? rows.filter((row) => row.parValue === null) : [];
  const totalParGap =
    totalParValue === null
      ? (rows.find((row) => row.parGap === PAR_GAP.missing_cost)?.parGap ?? rows.find((row) => row.parGap)?.parGap ?? null)
      : totalMissingCost
        ? PAR_GAP.missing_cost
        : (parLeftOut[0]?.parGap ?? null);
  const totals: ProductionRow | null = rows.length
    ? {
        store: { id: "total", number: "", name: rows.length === 1 ? rows[0].store.name : `${rows.length} stores`, district: null },
        wasteTotal: sum((row) => row.wasteTotal),
        finishedGoodQty: sum((row) => row.finishedGoodQty),
        finishedGoodValue: sum((row) => row.finishedGoodValue),
        rawMaterial: sum((row) => row.rawMaterial),
        packaging: sum((row) => row.packaging),
        samples: sum((row) => row.samples),
        donation: sum((row) => row.donation),
        productionEvents: sum((row) => row.productionEvents),
        productionDays: null,
        unitsProduced: sum((row) => row.unitsProduced),
        productionValue: sum((row) => row.productionValue),
        skuCount: null,
        onHandUnits: sum((row) => row.onHandUnits),
        avgWeeklySalesUnits: sum((row) => row.avgWeeklySalesUnits),
        parUnits: sum((row) => row.parUnits),
        parValue: totalParValue,
        parMissingCost: totalMissingCost,
        parStoresLeftOut: parLeftOut.map((row) => row.store),
        parNote: parNoteFor(totalParValue, totalMissingCost, parLeftOut.length),
        parGap: totalParGap,
        parPendingReason: totalParGap?.reason ?? null,
      }
    : null;
  const parPendingReason = totals ? parNotice(totals, parLeftOut) : null;
  const through = isWeek ? fmtRange(context.dates?.start, context.dates?.end) : waste ? fmtRange(waste.periodStart, waste.asOf) : null;
  // Only a missing figure carries the reason: a week's waste has no last year to compare with.
  const weekReason = (value: number | null) => (isWeek && value === null ? { pendingReason: PENDING_REASON.week_waste } : {});
  const parUnitsText = totals?.parUnits !== null && totals?.parUnits !== undefined ? `Par ${totals.parUnits.toLocaleString("en-US")} units` : null;
  const onHandText = totals?.onHandUnits !== null && totals?.onHandUnits !== undefined ? `on hand ${totals.onHandUnits.toLocaleString("en-US")}` : null;
  const cards: HeadlineCard[] = totals
    ? [
        { id: "waste", label: "Waste", value: fmtMoney(totals.wasteTotal, true), helper: `Total waste $, ${through ?? "period to date"}.`, ...weekReason(totals.wasteTotal) },
        { id: "units", label: "Units produced", value: totals.unitsProduced === null ? null : totals.unitsProduced.toLocaleString("en-US"), helper: "From production events entered in MarketMan.", ...weekReason(totals.unitsProduced) },
        { id: "value", label: "Production value", value: fmtMoney(totals.productionValue), helper: "Inventory value of what was produced.", ...weekReason(totals.productionValue) },
        {
          id: "par",
          label: "Par value",
          value: fmtMoney(totals.parValue),
          helper: [
            [parUnitsText, onHandText].filter(Boolean).join(", "),
            form ? `Nightly production file of ${fmtDate(form.asOf)} × MarketMan cost.` : "Nightly production file × MarketMan cost.",
          ]
            .filter(Boolean)
            .join(". "),
          ...(totals.parGap ? { pendingReason: totals.parGap.reason, pendingLabel: totals.parGap.label } : {}),
          ...(totals.parNote ? { note: totals.parNote } : {}),
        },
      ]
    : [];
  const parItems = stores.length === 1 ? parItemRows(sources, stores[0].id) : [];
  const weekly = weeklyProductionView(form, stores);
  return {
    cards,
    rows,
    totals,
    parPendingReason,
    wasteThrough: isWeek ? (context.dates?.end ?? null) : (waste?.asOf ?? null),
    parWeekStarting: plan?.asOf ?? null,
    parItems,
    parFormDate: form?.asOf ?? null,
    ...weekly,
  };
}

function storeById(stores: readonly ViewStore[], storeId: string): ViewStore | undefined {
  return stores.find((store) => store.id === storeId);
}

function sumField<T>(rows: readonly T[], pick: (row: T) => number | null): number | null {
  return sumAll(rows.map(pick));
}

function combinedFullness(onDisplay: number | null, displayPar: number | null): number | null {
  if (onDisplay === null || displayPar === null || displayPar <= 0) return null;
  return onDisplay / displayPar;
}

function weeklyNeedStoreRow(store: ViewStore, summary: WeeklyProductionSummary | undefined): WeeklyNeedStoreRow {
  return {
    store,
    parItems: summary?.parItems ?? null,
    displayParUnits: summary?.displayParUnits ?? null,
    unitsToProduce: summary?.unitsToProduce ?? null,
    batchesToProduce: summary?.batchesToProduce ?? null,
    weeklyPlusHolidayUnits: summary?.weeklyPlusHolidayUnits ?? null,
    weeklyPlusHolidayBatches: summary?.weeklyPlusHolidayBatches ?? null,
  };
}

function weeklyNeedItemRow(item: WeeklyProductionNeed): WeeklyNeedItemRow {
  return {
    sku: item.sku,
    item: item.item,
    category: item.category,
    onHandInventory: item.onHandInventory,
    displayPar: item.displayPar,
    fullDisplayAndBackstock: item.fullDisplayAndBackstock,
    unitsToProduce: item.unitsToProduce,
    batchesToProduce: item.batchesToProduce,
    weeklyPlusHolidayUnits: item.weeklyPlusHolidayUnits,
    weeklyPlusHolidayBatches: item.weeklyPlusHolidayBatches,
    holidayProduction: item.holidayProduction,
    itemFullness: item.itemFullness,
    storeBackstock: item.storeBackstock,
  };
}

function summaryFullnessRow(store: ViewStore, row: SummaryCategoryFullness): CategoryFullnessRow {
  return {
    store,
    category: row.category,
    amountNeeded: row.amountNeeded,
    currentInventory: row.currentInventory,
    currentDisplayInv: row.currentDisplayInv,
    displayValue: row.displayValue,
    onDisplayUnits: row.currentDisplayInv,
    displayParUnits: row.displayValue,
    fullness: row.fullness,
    fullnessStatus: row.fullnessStatus,
  };
}

function storeFullnessRow(store: ViewStore, row: CategoryFullness): CategoryFullnessRow {
  return {
    store,
    category: row.category,
    amountNeeded: null,
    currentInventory: null,
    currentDisplayInv: row.onDisplayUnits,
    displayValue: row.displayParUnits,
    onDisplayUnits: row.onDisplayUnits,
    displayParUnits: row.displayParUnits,
    fullness: row.fullness,
    fullnessStatus: row.fullnessStatus,
  };
}

function weeklyProductionView(
  form: DisplayParPayload | null,
  stores: readonly ViewStore[],
): Pick<
  StorePerformanceView["production"],
  "weeklyNeedsByStore" | "weeklyNeedsTotals" | "weeklyNeedsByItem" | "categoryFullness" | "storeFullness" | "storeFullnessTotals" | "reviewFlags"
> {
  const empty = {
    weeklyNeedsByStore: [] as WeeklyNeedStoreRow[],
    weeklyNeedsTotals: null as WeeklyNeedStoreRow | null,
    weeklyNeedsByItem: [] as WeeklyNeedItemRow[],
    categoryFullness: [] as CategoryFullnessRow[],
    storeFullness: [] as CategoryFullnessRow[],
    storeFullnessTotals: [] as CategoryFullnessRow[],
    reviewFlags: [] as ReviewFlagRow[],
  };
  if (!form) return empty;
  const ids = new Set(stores.map((store) => store.id));
  const weeklyNeedsByStore = (form.weeklySummary ?? [])
    .filter((row) => ids.has(row.storeId))
    .flatMap((row) => {
      const store = storeById(stores, row.storeId);
      return store ? [weeklyNeedStoreRow(store, row)] : [];
    });
  const weeklyNeedsTotals =
    weeklyNeedsByStore.length > 1
      ? {
          store: { id: "total", number: "", name: `${weeklyNeedsByStore.length} stores`, district: null },
          parItems: sumField(weeklyNeedsByStore, (row) => row.parItems),
          displayParUnits: sumField(weeklyNeedsByStore, (row) => row.displayParUnits),
          unitsToProduce: sumField(weeklyNeedsByStore, (row) => row.unitsToProduce),
          batchesToProduce: sumField(weeklyNeedsByStore, (row) => row.batchesToProduce),
          weeklyPlusHolidayUnits: sumField(weeklyNeedsByStore, (row) => row.weeklyPlusHolidayUnits),
          weeklyPlusHolidayBatches: sumField(weeklyNeedsByStore, (row) => row.weeklyPlusHolidayBatches),
        }
      : null;
  const weeklyNeedsByItem =
    stores.length === 1
      ? (form.weeklyNeeds ?? [])
          .filter((row) => row.storeId === stores[0].id)
          .map(weeklyNeedItemRow)
          .sort((a, b) => ((a.category ?? "") === (b.category ?? "") ? a.item.localeCompare(b.item) : (a.category ?? "").localeCompare(b.category ?? "")))
      : [];
  const categoryFullness = (form.summaryCategoryFullness ?? [])
    .filter((row) => ids.has(row.storeId))
    .flatMap((row) => {
      const store = storeById(stores, row.storeId);
      return store ? [summaryFullnessRow(store, row)] : [];
    })
    .sort((a, b) => (a.store?.name === b.store?.name ? a.category.localeCompare(b.category) : (a.store?.name ?? "").localeCompare(b.store?.name ?? "")));
  const storeFullness = (form.categoryFullness ?? [])
    .filter((row) => ids.has(row.storeId))
    .flatMap((row) => {
      const store = storeById(stores, row.storeId);
      return store ? [storeFullnessRow(store, row)] : [];
    })
    .sort((a, b) => (a.store?.name === b.store?.name ? a.category.localeCompare(b.category) : (a.store?.name ?? "").localeCompare(b.store?.name ?? "")));
  const categories = [...new Set(storeFullness.map((row) => row.category))].sort((a, b) => a.localeCompare(b));
  const storeFullnessTotals =
    stores.length > 1
      ? categories.map((category) => {
          const rows = storeFullness.filter((row) => row.category === category);
          const onDisplayUnits = sumField(rows, (row) => row.onDisplayUnits);
          const displayParUnits = sumField(rows, (row) => row.displayParUnits);
          return {
            store: null,
            category,
            amountNeeded: null,
            currentInventory: null,
            currentDisplayInv: onDisplayUnits,
            displayValue: displayParUnits,
            onDisplayUnits,
            displayParUnits,
            fullness: combinedFullness(onDisplayUnits, displayParUnits),
            fullnessStatus: null,
          };
        })
      : [];
  const reviewFlags = (form.reviewFlags ?? []).map((flag: ProductionReviewFlag) => ({
    sku: flag.sku,
    item: flag.item,
    status: flag.status,
    productionRows: flag.productionRows,
  }));
  return { weeklyNeedsByStore, weeklyNeedsTotals, weeklyNeedsByItem, categoryFullness, storeFullness, storeFullnessTotals, reviewFlags };
}

/* --------------------------------------------------------- interpretation --- */

function interpret(input: {
  tab: StorePerformanceTab;
  window: WindowContext;
  stores: readonly ViewStore[];
  sales: StorePerformanceView["sales"];
  labor: StorePerformanceView["labor"];
  production: StorePerformanceView["production"];
}): { headline: string | null; points: string[] } {
  const { sales, labor, production, stores } = input;
  const windowDates = input.window.dates;
  const isWeek = input.window.key === "week";
  const span = windowDates ? fmtRange(windowDates.start, windowDates.end) : null;
  // "the week to date (Dec 7 – Dec 12, 2026)", but "the week of Nov 30 – Dec 6, 2026".
  const what = isWeek && span ? `week of ${span}` : `${input.window.name}${span ? ` (${span})` : ""}`;
  const forWhat = `the ${what}`;
  const scope = stores.length === 1 ? stores[0].name : `the ${stores.length} stores`;
  const points: string[] = [];
  let headline: string | null = null;
  const t = sales.totals;

  if (input.tab === "sales" || input.tab === "labor") {
    if (t?.inStoreNet !== null && t?.inStoreNet !== undefined) {
      headline =
        t.vsLy !== null
          ? `In-store net sales for ${forWhat} were ${fmtMoney(t.inStoreNet)} across ${scope}, ${fmtChange(t.vsLy)} against ${fmtMoney(t.lyNet)} for the same days last year.`
          : `In-store net sales for ${forWhat} were ${fmtMoney(t.inStoreNet)} across ${scope}. ${isWeek ? "Last year's sales for these dates are not in the files." : "Last year's figure is pending."}`;
    } else if (isWeek) {
      points.push(`No sales data for ${forWhat}: the imported files do not have Revel's day-by-day sales for every day of it${sales.rows.some((row) => row.inStoreNet !== null) ? " for some of the stores" : ""}. The figures show as No data, never filled in.`);
    }
  }

  if (input.tab === "sales" && t) {
    if (sales.strongest.length > 0) {
      const name = (mover: Mover) => `${mover.store.name} (${fmtChange(mover.vsLy)})`;
      points.push(`Strongest against last year: ${sales.strongest.map(name).join(", ")}. Weakest: ${sales.weakest.map(name).join(", ")}.`);
    }
    if (t.transactionsVsLy !== null && t.avgTicketVsLy !== null) {
      points.push(
        `Transactions were ${fmtChange(t.transactionsVsLy)} against last year and the average ticket ${fmtChange(t.avgTicketVsLy)} (${fmtMoney(t.avgTicket, true)} vs ${fmtMoney(t.avgTicketLy, true)}).`,
      );
    }
    if (t.totalNet !== null && t.inStoreNet !== null && t.totalNet > t.inStoreNet) {
      points.push(`Ship-from-store and BOPIS add ${fmtMoney(t.totalNet - t.inStoreNet)}, for ${fmtMoney(t.totalNet)} total net sales.`);
    }
    if (t.laborPct !== null) points.push(`Labor cost was ${fmtPct(t.laborPct)} of total net sales.`);
    if (t.lyNet === null && t.inStoreNet !== null) {
      points.push(isWeek ? `Last year's day-by-day sales are not in the imported files, so last year shows as No data. ${PENDING_REASON.week_sfs}` : "Last year's figures for this window are not in the imported files, so they show as pending.");
    }
  }

  if (input.tab === "labor") {
    const l = labor.totals;
    if (l?.scheduledHours !== null && l?.scheduledHours !== undefined) {
      points.push(
        l.scheduledHoursLy !== null
          ? `${fmtHours(l.scheduledHours)} were scheduled (${labor.scheduledSource}), ${fmtChange(l.scheduledVsLy)} against ${fmtHours(l.scheduledHoursLy)} for the same days last year.`
          : `${fmtHours(l.scheduledHours)} were scheduled (${labor.scheduledSource}); last year's scheduled hours are pending.`,
      );
    } else {
      points.push(`Scheduled hours for this window are ${isWeek ? "No data" : "pending"}: ${input.window.key === "day" || isWeek ? PENDING_REASON.schedule_missing : PENDING_REASON.labor_review_missing}`);
    }
    if (l?.salesPerScheduledHour !== null && l?.salesPerScheduledHour !== undefined) {
      points.push(
        l.salesPerScheduledHourLy !== null
          ? `Each scheduled hour brought in ${fmtMoney(l.salesPerScheduledHour, true)} of in-store sales, against ${fmtMoney(l.salesPerScheduledHourLy, true)} last year (${fmtChange(l.salesPerHourVsLy)}).`
          : `Each scheduled hour brought in ${fmtMoney(l.salesPerScheduledHour, true)} of in-store sales.`,
      );
    }
    if (l?.revelHours !== null && l?.revelHours !== undefined && l.scheduledHours !== null) {
      points.push(`Revel shows ${fmtHours(l.revelHours)} worked against ${fmtHours(l.scheduledHours)} scheduled.`);
    }
    const unpublished = labor.upcoming.filter((day) => day.unpublishedStores > 0);
    if (unpublished.length > 0) {
      points.push(`The Woven schedule is not published yet from ${fmtDate(unpublished[0].date, false)} through ${fmtDate(unpublished.at(-1)!.date, false)} for at least one store; those days show as ${isWeek ? "No data" : "pending"}.`);
    }
    const planSpan = labor.planDays ? fmtRange(labor.planDays.start, labor.planDays.end) : null;
    const planWhat = labor.planDays && labor.planDays.count > 1 ? `the ${labor.planDays.count} days ${planSpan}` : planSpan;
    if (l?.laborPlan !== null && l?.laborPlan !== undefined) {
      points.push(
        l.actualPctOfPlan !== null
          ? `Woven's Labor Plan for ${planWhat} was ${fmtHours(l.laborPlan)}; Revel shows ${fmtHours(l.planWorkedHours)} worked, ${fmtPct(l.actualPctOfPlan)} of plan.`
          : `Woven's Labor Plan for ${planWhat} was ${fmtHours(l.laborPlan)}; Actual % of plan is No data: ${(l.actualPctGap ?? PLAN_GAP.worked_missing).reason}`,
      );
    } else if (isPlanPending(l?.laborPlanGap) && l) {
      const missing = labor.rows.filter((row) => isPlanPending(row.laborPlanGap)).map((row) => row.store.name);
      points.push(
        `Woven's daily Labor Plan has no plan yet for ${missing.length === labor.rows.length ? "these stores" : missing.join(", ")} on ${l.planPendingDays.length ? fmtDayRuns(l.planPendingDays) : "the window's days"}, so the Labor Plan and Actual % of plan are pending; a missing day is never estimated.`,
      );
    } else if (l?.laborPlanGap) {
      points.push(`Labor Plan: ${l.laborPlanGap.reason}`);
    }
  }

  if (input.tab === "production") {
    const p = production.totals;
    if (p?.wasteTotal !== null && p?.wasteTotal !== undefined) {
      headline = `Waste for ${isWeek ? forWhat : "the period to date"} was ${fmtMoney(p.wasteTotal, true)} across ${scope}${p.finishedGoodQty !== null ? `, ${p.finishedGoodQty.toLocaleString("en-US")} finished goods` : ""}.`;
    }
    const top = [...production.rows].filter((row) => row.wasteTotal !== null).sort((a, b) => (b.wasteTotal ?? 0) - (a.wasteTotal ?? 0))[0];
    if (top && stores.length > 1 && (top.wasteTotal ?? 0) > 0) points.push(`${top.store.name} had the most waste (${fmtMoney(top.wasteTotal, true)}).`);
    if (p?.unitsProduced !== null && p?.unitsProduced !== undefined) {
      points.push(`${p.unitsProduced.toLocaleString("en-US")} units were produced, worth ${fmtMoney(p.productionValue)} at inventory value.`);
    }
    if (isWeek && (p?.wasteTotal === null || p?.wasteTotal === undefined)) points.push(`No waste or production data for ${forWhat}: ${PENDING_REASON.week_waste}`);
    if (isWeek) points.push("On hand is the BCS Production file's current week, and par is the nightly production file's, whichever week is chosen.");
    if (p) {
      const units = p.parUnits !== null ? `Par is ${p.parUnits.toLocaleString("en-US")} units${p.onHandUnits !== null ? ` against ${p.onHandUnits.toLocaleString("en-US")} on hand` : ""}` : null;
      if (p.parValue !== null && p.parNote) points.push(`${units ?? "Par"}; par value ${fmtMoney(p.parValue)}, over the priced par items only (${p.parNote}). ${production.parPendingReason ?? ""}`.trim());
      else if (p.parValue !== null) points.push(`${units ?? "Par"}; par value ${fmtMoney(p.parValue)}.`);
      else if (p.parGap) points.push(`${units ? `${units}; par value` : "Par"}: ${p.parGap.label}. ${p.parGap.reason}`);
    }
  }

  return { headline, points };
}
