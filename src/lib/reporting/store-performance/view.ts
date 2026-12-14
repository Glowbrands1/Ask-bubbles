import { addDays, daysBetween, sumAll } from "./sheet-kit";
import { REPORT_STORES, type ReportStore } from "./stores";
import { change, fmtChange, fmtDate, fmtHours, fmtMoney, fmtPct, fmtRange, ratio } from "./format";
import type {
  ConsolidatedDay,
  ConsolidatedPayload,
  DailySummaryPayload,
  ImportKind,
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
 *     never zero hours. Woven actual hours are blank: pending.
 *   - Labor Plan and Actual % of Plan are not in the files yet: pending.
 *
 * Scheduled hours (Pau, 14 Dec 2026): the Labor Review's weekly, PTD and YTD
 * scheduled hours per store; the Woven CSV for daily hours and for last year.
 *
 * THE MONTH WINDOW (Pau, 14 Dec 2026: "add a Month option"): a calendar month
 * of this year, the current one to date. It adds up the files' day-by-day rows
 * only — Revel sales, transactions, labor $ and hours from the Consolidated
 * pack's Daily Data, Woven's scheduled hours, MarketMan's dated waste and
 * production events — and a store-month is No data unless EVERY day of it is
 * in those rows. Last year is the same calendar dates a year earlier (not the
 * fiscal 364 days); the files carry no day-by-day sales for last year, so last
 * year's sales are No data, while Woven's scheduled hours go back years.
 */

export type StorePerformanceTab = "sales" | "labor" | "production";

export const TAB_LABEL: Readonly<Record<StorePerformanceTab, string>> = {
  sales: "Sales",
  labor: "Labor",
  production: "Production & Waste",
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
  /**
   * Revel's day-by-day rows from every Consolidated pack up to the report date
   * (a newer pack's day replaces an older one's), for the Month window. When
   * absent, the latest pack's own days.
   */
  readonly salesDays?: readonly ConsolidatedDay[];
}

export interface StorePerformanceFilters {
  readonly tab: StorePerformanceTab;
  readonly window: WindowKey;
  /** The calendar month ("2026-12") when the window is `month`. */
  readonly month: string | null;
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
  readonly laborPlan: number | null;
  readonly actualPctOfPlan: number | null;
  readonly laborCost: number | null;
  readonly laborCostLy: number | null;
  readonly laborPct: number | null;
}

export interface WeekRow {
  readonly label: string;
  readonly start: string | null;
  readonly end: string | null;
  readonly scheduledHours: number | null;
  readonly scheduledHoursLy: number | null;
  readonly revelHours: number | null;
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
  readonly parValue: number | null;
  readonly parPendingReason: string | null;
}

export interface HeadlineCard {
  readonly id: string;
  readonly label: string;
  readonly value: string | null;
  readonly helper: string;
  readonly changeLabel?: string;
  readonly change?: number | null;
  readonly pendingReason?: string;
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
  readonly windowDates: WindowDates | null;
  readonly windowsAvailable: readonly WindowKey[];
  readonly windowLabel: string;
  /** January of the report year to the report date's month, for the month picker. */
  readonly monthChoices: readonly { readonly key: string; readonly label: string }[];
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
  };
  readonly production: {
    readonly cards: readonly HeadlineCard[];
    readonly rows: readonly ProductionRow[];
    readonly totals: ProductionRow | null;
    readonly parPendingReason: string | null;
    readonly wasteThrough: string | null;
    readonly parWeekStarting: string | null;
  };
}

export const PENDING_REASON = {
  ly: "Last year's figure is not in the imported files yet.",
  labor_plan: "Labor Plan (budget hours) is not in the Labor Review or Woven export yet.",
  woven_actual: "Woven's actual hours are blank in the export.",
  not_published: "The Woven schedule for these days is not published yet.",
  schedule_missing: "No Woven scheduled hours are imported for these days.",
  labor_review_missing: "The Labor Review for this window is not imported.",
  month_sales: "No Revel day-by-day sales are imported for every day of this month.",
  month_ly: "The files carry no day-by-day sales for last year, so a calendar month has no last-year sales.",
  month_waste: "The Production & Waste file does not cover every day of this month.",
  month_sfs: "Ship-from-store and BOPIS are not in the day-by-day rows.",
  par: "The Production file's par values still need their sources (BCS Product Display Counts, MarketMan on-hand).",
} as const;

const ALL_WINDOWS: readonly WindowKey[] = ["day", "wtd", "ptd", "ytd"];

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12" → "December 2026". */
export function fmtMonth(month: string): string {
  const [year, index] = month.split("-").map(Number);
  return `${MONTH_NAMES[index - 1]} ${year}`;
}

function lastDayOf(month: string): string {
  const [year, index] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, index, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** The same calendar date a year earlier; Feb 29 becomes Feb 28. */
export function sameDateLastYear(iso: string): string {
  const year = Number(iso.slice(0, 4)) - 1;
  const monthDay = iso.slice(5) === "02-29" ? "02-28" : iso.slice(5);
  return `${year}-${monthDay}`;
}

/** January of the report year through the report date's month. */
function monthsTo(asOf: string): string[] {
  const year = asOf.slice(0, 4);
  const last = Number(asOf.slice(5, 7));
  return Array.from({ length: last }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
}

/** A calendar month's dates: the whole month, or to the report date for the current one. Last year: the same dates. */
export function monthDates(month: string, asOf: string): WindowDates {
  const end = lastDayOf(month) < asOf ? lastDayOf(month) : asOf;
  const start = `${month}-01`;
  return { start, end, lyStart: sameDateLastYear(start), lyEnd: sameDateLastYear(end) };
}

/** "December 2026, month to date" for the current month; "November 2026" for a whole one. */
function monthLabel(month: string, asOf: string): string {
  return lastDayOf(month) > asOf ? `${fmtMonth(month)}, month to date` : fmtMonth(month);
}

/** Revel's day-by-day rows added up for a store; undefined unless every date is there. */
function monthFigures(days: ReadonlyMap<string, ConsolidatedDay>, storeId: string, dates: readonly string[]): WindowFigures | undefined {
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
  /** "week to date", "December 2026, month to date" … for sentences. */
  readonly name: string;
  /** A store's figures for the window, or undefined when the files do not have them. */
  readonly figures: (storeId: string) => WindowFigures | undefined;
  readonly salesDays: ReadonlyMap<string, ConsolidatedDay>;
  /** The day a day-by-day row compares with: the same weekday (364 days) for fiscal windows, the same date for a month. */
  readonly lastYearOf: (date: string) => string;
}

function viewStore(store: ReportStore, district: string | null): ViewStore {
  return { id: store.id, number: store.number, name: store.name, district };
}

/* ------------------------------------------------------------------ build --- */

export function buildStorePerformanceView(
  sources: StorePerformanceSources,
  requested: Partial<StorePerformanceFilters>,
  allowedStoreIds: readonly string[] | null,
): StorePerformanceView {
  const summarySheet = sources.dailySummary?.payload ?? sources.consolidated?.payload.summary ?? null;
  const asOf = summarySheet?.asOf ?? sources.consolidated?.payload.asOf ?? sources.laborReview?.payload.asOf ?? null;
  const monthChoices = asOf ? monthsTo(asOf).map((key) => ({ key, label: fmtMonth(key) })) : [];
  const windowsAvailable: WindowKey[] = [...ALL_WINDOWS.filter((key) => summarySheet?.windows[key]), ...(asOf ? (["month"] as const) : [])];
  const window: WindowKey =
    requested.window && windowsAvailable.includes(requested.window) ? requested.window : windowsAvailable.includes("ptd") ? "ptd" : (windowsAvailable[0] ?? "ptd");
  const month = window === "month" && asOf ? (monthChoices.find((choice) => choice.key === requested.month)?.key ?? asOf.slice(0, 7)) : null;
  const tab: StorePerformanceTab = requested.tab ?? "sales";

  // District of each store: the sales file's, else the Labor Review's.
  const districtOf = new Map<string, string | null>();
  for (const store of summarySheet?.stores ?? []) districtOf.set(store.storeId, store.district);
  for (const laborWindow of sources.laborReview?.payload.windows ?? []) {
    for (const row of laborWindow.stores) if (!districtOf.get(row.storeId)) districtOf.set(row.storeId, row.district);
  }

  const allowed = REPORT_STORES.filter((store) => allowedStoreIds === null || allowedStoreIds.includes(store.id));
  const storeChoices = allowed.map((store) => viewStore(store, districtOf.get(store.id) ?? null));
  const districts = [...new Set(storeChoices.map((store) => store.district).filter((d): d is string => !!d))].sort();
  const district = requested.district && districts.includes(requested.district) ? requested.district : null;
  const inDistrict = storeChoices.filter((store) => !district || store.district === district);
  const storeId = requested.storeId && inDistrict.some((store) => store.id === requested.storeId) ? requested.storeId : null;
  const stores = storeId ? inDistrict.filter((store) => store.id === storeId) : inDistrict;
  const filters: StorePerformanceFilters = { tab, window, month, district, storeId };

  const windowDates = month && asOf ? monthDates(month, asOf) : window === "month" ? null : (summarySheet?.windows[window] ?? null);
  const windowLabel = month && asOf ? monthLabel(month, asOf) : WINDOW_LABEL[window];
  const hasData = !!(summarySheet || sources.laborReview || sources.production || sources.productionWaste || sources.schedule.length > 0);

  const salesDays = new Map<string, ConsolidatedDay>((sources.salesDays ?? sources.consolidated?.payload.days ?? []).map((day) => [`${day.storeId}|${day.date}`, day]));
  const monthDays = windowDates?.start && windowDates.end && month ? datesFrom(windowDates.start, windowDates.end) : [];
  const context: WindowContext = {
    key: window,
    dates: windowDates,
    name: month ? windowLabel : WINDOW_LABEL[window].toLowerCase(),
    figures: month
      ? (id) => monthFigures(salesDays, id, monthDays)
      : (id) => summarySheet?.stores.find((entry) => entry.storeId === id)?.windows[window],
    salesDays,
    lastYearOf: month ? sameDateLastYear : (date) => addDays(date, -364),
  };

  const sales = buildSales(sources, summarySheet, context, stores);
  const labor = buildLabor(sources, summarySheet, context, stores, asOf);
  const production = buildProduction(sources, context, stores);

  return {
    hasData,
    filters,
    periodLabel: summarySheet?.periodLabel ?? sources.consolidated?.payload.periodLabel ?? null,
    asOf,
    reportDates: sources.reportDates,
    windowDates,
    windowsAvailable,
    windowLabel,
    monthChoices,
    districts,
    storeChoices,
    stores,
    sources: sourceLines(sources),
    summary: interpret({ tab, window: context, stores, sales, labor, production }),
    sales,
    labor,
    production,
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
  if (sources.scheduleSource) {
    lines.push({
      kind: "woven_schedule",
      label: IMPORT_KIND_LABEL.woven_schedule,
      fileName: sources.scheduleSource.fileName,
      asOf: sources.scheduleSource.lastDate,
      importedAt: sources.scheduleSource.importedAt,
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
  const isMonth = window === "month";
  const ranks = sources.consolidated?.payload.kpiRanks ?? {};
  const rows = stores.map((store) => salesRow(store, context.figures(store.id), window === "ptd" ? (ranks[store.id]?.rank ?? null) : null));
  const totals = sheet || isMonth ? totalSales(rows) : null;

  const movers = rows
    .filter((row): row is SalesRow & { vsLy: number; inStoreNet: number; lyNet: number } => row.vsLy !== null && row.inStoreNet !== null && row.lyNet !== null)
    .map((row) => ({ store: row.store, vsLy: row.vsLy, inStoreNet: row.inStoreNet, lyNet: row.lyNet }))
    .sort((a, b) => b.vsLy - a.vsLy);
  const take = movers.length >= 6 ? 3 : movers.length >= 4 ? 2 : movers.length >= 2 ? 1 : 0;
  const strongest = movers.slice(0, take);
  const weakest = movers.slice(movers.length - take).reverse();

  const windowName = context.name;
  const lyReason = isMonth ? PENDING_REASON.month_ly : PENDING_REASON.ly;
  const cards: HeadlineCard[] = totals
    ? [
        {
          id: "in-store",
          label: "In-store net sales",
          value: fmtMoney(totals.inStoreNet),
          change: totals.vsLy,
          changeLabel: totals.vsLy !== null ? `${fmtChange(totals.vsLy)} vs last year (${fmtMoney(totals.lyNet)})` : undefined,
          helper: `Revel in-store net, ${windowName}.`,
          pendingReason: totals.inStoreNet === null && isMonth ? PENDING_REASON.month_sales : totals.lyNet === null ? lyReason : undefined,
        },
        {
          id: "total",
          label: "Total net sales",
          value: fmtMoney(totals.totalNet),
          helper: "In-store plus ship-from-store and BOPIS, where the file has them.",
          ...(isMonth ? { pendingReason: PENDING_REASON.month_sfs } : {}),
        },
        {
          id: "transactions",
          label: "Transactions",
          value: totals.transactions === null ? null : totals.transactions.toLocaleString("en-US"),
          change: totals.transactionsVsLy,
          changeLabel: totals.transactionsVsLy !== null ? `${fmtChange(totals.transactionsVsLy)} vs last year` : undefined,
          helper: "In-store transactions.",
          pendingReason: totals.transactions === null && isMonth ? PENDING_REASON.month_sales : totals.transactionsLy === null ? lyReason : undefined,
        },
        {
          id: "aov",
          label: "Average ticket",
          value: fmtMoney(totals.avgTicket, true),
          change: totals.avgTicketVsLy,
          changeLabel: totals.avgTicketVsLy !== null ? `${fmtChange(totals.avgTicketVsLy)} vs last year (${fmtMoney(totals.avgTicketLy, true)})` : undefined,
          helper: "In-store net ÷ in-store transactions.",
          pendingReason: totals.avgTicket === null && isMonth ? PENDING_REASON.month_sales : totals.avgTicketLy === null ? lyReason : undefined,
        },
        {
          id: "labor-pct",
          label: "Labor % of sales",
          value: fmtPct(totals.laborPct),
          helper: `Labor cost ${fmtMoney(totals.laborCost) ?? (isMonth ? "no data" : "pending")} ÷ total net sales.`,
          ...(isMonth ? { pendingReason: PENDING_REASON.month_sfs } : {}),
        },
      ]
    : [];

  const periods = (sources.consolidated?.payload.periodSales ?? []).map((period) => ({
    label: period.label,
    end: period.end,
    byStore: Object.fromEntries(stores.map((store) => [store.id, period.byStore[store.id] ?? null])),
  }));

  return { cards, rows, totals, strongest, weakest, periods };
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
  if (!payload || window === "day" || window === "month") return null;
  if (window === "ptd" || window === "ytd") {
    return payload.windows.find((entry) => entry.scope === window && (!dates?.end || entry.end === dates.end)) ?? null;
  }
  // WTD: the Labor Review week that ends on the report date (and starts where the week does).
  return payload.windows.find((entry) => entry.scope === "week" && entry.end === dates?.end && (!dates?.start || entry.start === dates.start)) ?? null;
}

function buildLabor(
  sources: StorePerformanceSources,
  sheet: DailySummaryPayload | null,
  context: WindowContext,
  stores: readonly ViewStore[],
  asOf: string | null,
): StorePerformanceView["labor"] {
  const { key: window, dates } = context;
  // Day and Month add up Woven's and Revel's days; the fiscal windows read the Labor Review's tabs.
  const byDay = window === "day" || window === "month";
  const schedule = new Map<string, ScheduleDay>(sources.schedule.map((day) => [`${day.storeId}|${day.date}`, day]));
  const tyDates = dates?.start && dates.end ? datesFrom(dates.start, dates.end) : [];
  const lyDates = dates?.lyStart && dates.lyEnd ? datesFrom(dates.lyStart, dates.lyEnd) : [];
  const reviewWindow = laborWindowFor(sources.laborReview?.payload, window, dates);
  const scheduledSource =
    byDay
      ? "Woven CSV (daily)"
      : reviewWindow
        ? `Labor Review — ${reviewWindow.label}`
        : "Labor Review (not imported for this window)";

  const rows: LaborRow[] = stores.map((store) => {
    const figures = context.figures(store.id);
    const review = reviewWindow?.stores.find((entry) => entry.storeId === store.id);
    const scheduledHours = byDay ? scheduledOver(schedule, store.id, tyDates) : (review?.scheduledHours ?? null);
    const scheduledHoursLy = scheduledOver(schedule, store.id, lyDates);
    const inStoreNet = figures?.inStoreNet ?? null;
    const lyNet = figures?.lyNet ?? null;
    const perHour = ratio(inStoreNet, scheduledHours);
    const perHourLy = ratio(lyNet, scheduledHoursLy);
    const revelDays = tyDates.map((date) => context.salesDays.get(`${store.id}|${date}`));
    const revelHours =
      review?.revelHours ?? (byDay && tyDates.length > 0 && revelDays.every(Boolean) ? sumAll(revelDays.map((day) => day?.clockedHours ?? null)) : null);
    const wovenActual = tyDates.length > 0 ? sumAll(tyDates.map((date) => schedule.get(`${store.id}|${date}`)?.actualHours ?? null)) : null;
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
      laborPlan: review?.laborPlan ?? null,
      actualPctOfPlan: review?.actualPctOfPlan ?? null,
      laborCost: figures?.laborCost ?? null,
      laborCostLy: figures?.laborCostLy ?? null,
      laborPct: figures?.laborPct ?? ratio(figures?.laborCost, figures?.totalNet),
    };
  });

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
          const revelHours = sum((row) => row.revelHours);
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
            actualPctOfPlan: ratio(revelHours, laborPlan),
            laborCost: sum((row) => row.laborCost),
            laborCostLy: sum((row) => row.laborCostLy),
            laborPct: null,
          };
        })();

  // Weeks of the period, from the Labor Review, with last year's Woven hours for the same fiscal days.
  const ids = stores.map((store) => store.id);
  // A calendar month does not line up with the Labor Review's fiscal weeks: no weeks table for it.
  const weeks: WeekRow[] = (window === "month" ? [] : (sources.laborReview?.payload.windows ?? []))
    .filter((entry) => entry.scope === "week")
    .map((entry) => {
      const inScope = entry.stores.filter((row) => ids.includes(row.storeId));
      const complete = inScope.length === ids.length;
      const lyWeek = entry.start && entry.end ? datesFrom(addDays(entry.start, -364), addDays(entry.end, -364)) : [];
      return {
        label: entry.label,
        start: entry.start,
        end: entry.end,
        scheduledHours: complete ? sumAll(inScope.map((row) => row.scheduledHours)) : null,
        scheduledHoursLy: lyWeek.length ? sumAll(ids.map((id) => scheduledOver(schedule, id, lyWeek))) : null,
        revelHours: complete ? sumAll(inScope.map((row) => row.revelHours)) : null,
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
    };
  };

  // Daily rows: the window's days, capped to the period so YTD does not list a year.
  const ptdStart = sheet?.windows.ptd?.start ?? null;
  const dayStart = window === "ytd" && ptdStart ? ptdStart : (dates?.start ?? null);
  const days = dayStart && dates?.end && daysBetween(dayStart, dates.end) <= 62 ? datesFrom(dayStart, dates.end).map(dayRow) : [];

  // What is still ahead: the rest of the fiscal period, or of the calendar month for the Month window.
  const periodEnd = window === "month" ? (context.dates?.start ? lastDayOf(context.dates.start.slice(0, 7)) : null) : (sources.consolidated?.payload.periodEnd ?? null);
  const upcoming = asOf && periodEnd && periodEnd > asOf && daysBetween(asOf, periodEnd) <= 62 ? datesFrom(addDays(asOf, 1), periodEnd).map(dayRow) : [];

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
          pendingReason: totals.scheduledHours === null ? (byDay ? PENDING_REASON.schedule_missing : PENDING_REASON.labor_review_missing) : totals.scheduledHoursLy === null ? PENDING_REASON.schedule_missing : undefined,
        },
        {
          id: "sales-per-hour",
          label: "Sales per scheduled hour",
          value: fmtMoney(totals.salesPerScheduledHour, true),
          change: totals.salesPerHourVsLy,
          changeLabel: totals.salesPerHourVsLy !== null ? `${fmtChange(totals.salesPerHourVsLy)} vs last year (${fmtMoney(totals.salesPerScheduledHourLy, true)})` : undefined,
          helper: "In-store net sales ÷ scheduled hours.",
          pendingReason: totals.salesPerScheduledHour === null && window === "month" ? PENDING_REASON.month_sales : totals.salesPerScheduledHourLy === null ? (window === "month" ? PENDING_REASON.month_ly : PENDING_REASON.ly) : undefined,
        },
        {
          id: "revel-hours",
          label: "Hours worked (Revel)",
          value: fmtHours(totals.revelHours),
          helper: "Hours clocked in Revel. Woven's actual hours are blank, so pending.",
        },
        {
          id: "labor-plan",
          label: "Labor Plan",
          value: fmtHours(totals.laborPlan),
          helper: "Budget hours and Actual % of Plan.",
          pendingReason: totals.laborPlan === null ? PENDING_REASON.labor_plan : undefined,
        },
      ]
    : [];

  return { cards, rows, totals, scheduledSource, weeks, days, upcoming, periodEnd };
}

/* ------------------------------------------------------------- production --- */

/**
 * The month's waste and production for a store, from the file's dated events;
 * null when the file's period does not cover every day of the month. Inside
 * the period a store with no event that day had none: a real zero, as the
 * Waste PTD Summary itself shows.
 */
function monthWaste(waste: ProductionWastePayload | undefined, storeId: string, dates: WindowDates | null): ProductionWastePayload["stores"][number] | null {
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

function buildProduction(sources: StorePerformanceSources, context: WindowContext, stores: readonly ViewStore[]): StorePerformanceView["production"] {
  const waste = sources.productionWaste?.payload;
  const plan = sources.production?.payload;
  const isMonth = context.key === "month";
  const rows: ProductionRow[] = stores.map((store) => {
    const w = isMonth ? monthWaste(waste, store.id, context.dates) : waste?.stores.find((entry) => entry.storeId === store.id);
    const p = plan?.stores.find((entry) => entry.storeId === store.id);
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
      parValue: p?.parValue ?? null,
      parPendingReason: p?.parPendingReason ?? null,
    };
  });
  const sum = (pick: (row: ProductionRow) => number | null) => sumAll(rows.map(pick));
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
        parValue: sum((row) => row.parValue),
        parPendingReason: null,
      }
    : null;
  const parPendingReason = rows.find((row) => row.parPendingReason)?.parPendingReason ?? null;
  const through = isMonth ? fmtRange(context.dates?.start, context.dates?.end) : waste ? fmtRange(waste.periodStart, waste.asOf) : null;
  // Only a missing figure carries the reason: a month's waste has no last year to compare with.
  const monthReason = (value: number | null) => (isMonth && value === null ? { pendingReason: PENDING_REASON.month_waste } : {});
  const cards: HeadlineCard[] = totals
    ? [
        { id: "waste", label: "Waste", value: fmtMoney(totals.wasteTotal, true), helper: `Total waste $, ${through ?? "period to date"}.`, ...monthReason(totals.wasteTotal) },
        { id: "units", label: "Units produced", value: totals.unitsProduced === null ? null : totals.unitsProduced.toLocaleString("en-US"), helper: "From production events entered in MarketMan.", ...monthReason(totals.unitsProduced) },
        { id: "value", label: "Production value", value: fmtMoney(totals.productionValue), helper: "Inventory value of what was produced.", ...monthReason(totals.productionValue) },
        {
          id: "par",
          label: "Par value",
          value: fmtMoney(totals.parValue),
          helper: plan ? `Par week starting ${fmtDate(plan.asOf)}.` : "From the BCS Production file.",
          pendingReason: totals.parValue === null ? PENDING_REASON.par : undefined,
        },
      ]
    : [];
  return { cards, rows, totals, parPendingReason, wasteThrough: isMonth ? (context.dates?.end ?? null) : (waste?.asOf ?? null), parWeekStarting: plan?.asOf ?? null };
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
  const isMonth = input.window.key === "month";
  const span = windowDates ? fmtRange(windowDates.start, windowDates.end) : null;
  const what = `${input.window.name}${span ? ` (${span})` : ""}`;
  // "for the week to date", but "for December 2026, month to date".
  const forWhat = isMonth ? what : `the ${what}`;
  const scope = stores.length === 1 ? stores[0].name : `the ${stores.length} stores`;
  const points: string[] = [];
  let headline: string | null = null;
  const t = sales.totals;

  if (input.tab === "sales" || input.tab === "labor") {
    if (t?.inStoreNet !== null && t?.inStoreNet !== undefined) {
      headline =
        t.vsLy !== null
          ? `In-store net sales for ${forWhat} were ${fmtMoney(t.inStoreNet)} across ${scope}, ${fmtChange(t.vsLy)} against ${fmtMoney(t.lyNet)} for the same days last year.`
          : `In-store net sales for ${forWhat} were ${fmtMoney(t.inStoreNet)} across ${scope}. ${isMonth ? "Last year's sales for these dates are not in the files." : "Last year's figure is pending."}`;
    } else if (isMonth) {
      points.push(`No sales data for ${what}: the imported files do not have Revel's day-by-day sales for every day of it${sales.rows.some((row) => row.inStoreNet !== null) ? " for some of the stores" : ""}. The figures show as No data, never filled in.`);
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
      points.push(isMonth ? `Last year's day-by-day sales are not in the imported files, so last year shows as No data. ${PENDING_REASON.month_sfs}` : "Last year's figures for this window are not in the imported files, so they show as pending.");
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
      points.push(`Scheduled hours for this window are ${isMonth ? "No data" : "pending"}: ${input.window.key === "day" || isMonth ? PENDING_REASON.schedule_missing : PENDING_REASON.labor_review_missing}`);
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
      points.push(`The Woven schedule is not published yet from ${fmtDate(unpublished[0].date, false)} through ${fmtDate(unpublished.at(-1)!.date, false)} for at least one store; those days show as ${isMonth ? "No data" : "pending"}.`);
    }
    points.push(`Labor Plan and Actual % of Plan are not available yet, and Woven's actual hours are blank: all ${isMonth ? "No data" : "pending"}.`);
  }

  if (input.tab === "production") {
    const p = production.totals;
    if (p?.wasteTotal !== null && p?.wasteTotal !== undefined) {
      headline = `Waste for ${isMonth ? what : "the period to date"} was ${fmtMoney(p.wasteTotal, true)} across ${scope}${p.finishedGoodQty !== null ? `, ${p.finishedGoodQty.toLocaleString("en-US")} finished goods` : ""}.`;
    }
    const top = [...production.rows].filter((row) => row.wasteTotal !== null).sort((a, b) => (b.wasteTotal ?? 0) - (a.wasteTotal ?? 0))[0];
    if (top && stores.length > 1 && (top.wasteTotal ?? 0) > 0) points.push(`${top.store.name} had the most waste (${fmtMoney(top.wasteTotal, true)}).`);
    if (p?.unitsProduced !== null && p?.unitsProduced !== undefined) {
      points.push(`${p.unitsProduced.toLocaleString("en-US")} units were produced, worth ${fmtMoney(p.productionValue)} at inventory value.`);
    }
    if (isMonth && (p?.wasteTotal === null || p?.wasteTotal === undefined)) points.push(`No waste or production data for ${what}: ${PENDING_REASON.month_waste}`);
    if (isMonth) points.push("On hand and par are the BCS Production file's current week, whichever month is chosen.");
    if (p?.parValue === null) points.push(`Par values are pending: ${PENDING_REASON.par}`);
  }

  return { headline, points };
}
