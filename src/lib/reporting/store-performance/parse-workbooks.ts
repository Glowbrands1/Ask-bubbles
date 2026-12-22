import { normalizeHeader } from "../cells";
import { ReportParseError } from "../errors";
import type { SheetView, WorkbookView } from "../workbook";

import { looksLikeInventoryReport } from "./parse-inventory";
import { hasDailySummaryTabs, parseDailySummary } from "./parse-daily-summary";
import {
  date,
  findColumn,
  findRow,
  headerOf,
  num,
  requireColumn,
  rowHas,
  sheetNamed,
  slashedDateIn,
  sumPresent,
  text,
} from "./sheet-kit";
import { resolveReportStore } from "./stores";
import type {
  ConsolidatedDay,
  ConsolidatedPayload,
  ImportKind,
  LaborReviewPayload,
  LaborReviewStore,
  LaborReviewWindow,
  ProductionItem,
  ProductionPayload,
  ProductionStore,
  ProductionWasteDay,
  ProductionWastePayload,
  ProductionWasteStore,
} from "./types";

/**
 * ============================================================================
 * THE OTHER BCS WORKBOOKS: Consolidated, Labor Review, Production, P&W
 * ============================================================================
 *
 * Each parser finds its tab by name and its columns by header text. A store
 * that is not one of the seven is dropped and listed in `excluded`; a cell
 * that says "Needs …" or "No 2025 data" is null — pending — never zero.
 */

/* ------------------------------------------------------------- detection --- */

/** Which of the BCS workbooks this is, or null. Order matters: the most specific first. */
export function detectWorkbookKind(workbook: WorkbookView): Exclude<ImportKind, "woven_schedule"> | null {
  if (sheetNamed(workbook, "Daily Data") && sheetNamed(workbook, "KPI_PTD PTD", "DailySummary PTD")) return "consolidated";
  if (looksLikeInventoryReport(workbook)) return "inventory_report";
  if (laborReviewTabs(workbook).length > 0) return "labor_review";
  if (sheetNamed(workbook, "Waste PTD Summary")) return "production_waste";
  if (sheetNamed(workbook, "Production by Store") && sheetNamed(workbook, "Data")) return "production";
  if (hasDailySummaryTabs(workbook)) return "daily_summary";
  return null;
}

/* ---------------------------------------------------------- consolidated --- */

function parseDailyData(sheet: SheetView, excluded: Set<string>): ConsolidatedDay[] {
  const header = findRow(sheet, (row) => rowHas(sheet, row, ["date", "store", "ss_net_sales"]), 1, 5);
  if (header === null) {
    throw new ReportParseError("template_drift", 'The "Daily Data" tab has no date / store / ss_net_sales header row.');
  }
  const col = (name: string) => findColumn(sheet, header, [name]);
  const dateColumn = col("date");
  const storeColumn = col("store");
  const nameColumn = col("store_name");
  const net = col("ss_net_sales");
  const orders = col("ss_orders");
  const hours = col("lab_hours");
  const wage = col("lab_wage");
  const days: ConsolidatedDay[] = [];
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const day = date(sheet, row, dateColumn);
    const code = text(sheet, row, storeColumn);
    if (!day || !code) continue;
    const store = resolveReportStore(code);
    if (!store) {
      excluded.add(text(sheet, row, nameColumn) ?? code);
      continue;
    }
    days.push({
      date: day,
      storeId: store.id,
      netSales: num(sheet, row, net),
      transactions: num(sheet, row, orders),
      clockedHours: num(sheet, row, hours),
      laborCost: num(sheet, row, wage),
    });
  }
  return days;
}

function parseRevByDay(workbook: WorkbookView, excluded: Set<string>): ConsolidatedPayload["periodSales"] {
  const name = workbook.sheetNames.find((candidate) => candidate.toLowerCase().startsWith("revbyday"));
  const sheet = name ? workbook.sheet(name) : null;
  if (!sheet) return [];
  const header = findRow(sheet, (row) => headerOf(sheet, row, 1) === "store" && headerOf(sheet, row, 2) === "owner");
  if (header === null) return [];
  const periods: { label: string; column: number; end: string | null }[] = [];
  for (let column = 3; column <= sheet.columnCount; column += 1) {
    const label = sheet.cell(header, column).text.trim();
    if (!/^P\d{1,2}$/i.test(label)) continue;
    // The "Ending: m/d/yyyy" line sits above the period headers.
    let end: string | null = null;
    for (let row = 1; row < header; row += 1) {
      const found = slashedDateIn(/^ending/i.test(sheet.cell(row, column).text) ? sheet.cell(row, column).text : null);
      if (found) end = found;
    }
    periods.push({ label: label.toUpperCase(), column, end });
  }
  const result = periods.map((period) => ({ label: period.label, end: period.end, byStore: {} as Record<string, number | null> }));
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const storeName = text(sheet, row, 1);
    if (!storeName) break;
    const store = resolveReportStore(storeName);
    if (!store) {
      excluded.add(storeName);
      continue;
    }
    periods.forEach((period, index) => {
      result[index].byStore[store.id] = num(sheet, row, period.column);
    });
  }
  return result.filter((period) => Object.values(period.byStore).some((value) => value !== null));
}

function parseKpiRanks(workbook: WorkbookView): ConsolidatedPayload["kpiRanks"] {
  const sheet = sheetNamed(workbook, "KPI_PTD PTD");
  if (!sheet) return {};
  const header = findRow(sheet, (row) => headerOf(sheet, row, 1) === "store" && rowHas(sheet, row, ["StoreCode", "Total Score"]));
  if (header === null) return {};
  const codeColumn = findColumn(sheet, header, ["StoreCode"])!;
  const rankColumn = findColumn(sheet, header, ["Rank"], codeColumn + 1);
  const scoreColumn = findColumn(sheet, header, ["Total Score"]);
  const ranks: Record<string, { rank: number | null; totalScore: number | null }> = {};
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const store = resolveReportStore(text(sheet, row, codeColumn) ?? text(sheet, row, 1));
    if (!store) continue;
    ranks[store.id] = { rank: num(sheet, row, rankColumn), totalScore: num(sheet, row, scoreColumn) };
  }
  return ranks;
}

export function parseConsolidated(workbook: WorkbookView): ConsolidatedPayload {
  const excluded = new Set<string>();
  const dailySheet = sheetNamed(workbook, "Daily Data");
  if (!dailySheet) throw new ReportParseError("unsupported_workbook", 'The Consolidated pack has no "Daily Data" tab.');
  const days = parseDailyData(dailySheet, excluded);
  const summary = hasDailySummaryTabs(workbook) ? parseDailySummary(workbook) : null;
  for (const name of summary?.excluded ?? []) excluded.add(name);
  const periodSales = parseRevByDay(workbook, excluded);
  const asOf = summary?.asOf ?? days.map((day) => day.date).sort().at(-1) ?? null;
  if (!asOf) throw new ReportParseError("period_unreadable", "The Consolidated pack's report date could not be read.");
  if (days.length === 0 && !summary) {
    throw new ReportParseError("authorized_company_absent", "The Consolidated pack has none of the seven report stores in it.");
  }
  const current = periodSales.filter((period) => period.end !== null && period.end >= asOf).sort((a, b) => (a.end! < b.end! ? -1 : 1))[0];
  return {
    kind: "consolidated",
    asOf,
    periodLabel: summary?.periodLabel ?? null,
    periodStart: summary?.windows.ptd?.start ?? null,
    periodEnd: current?.end ?? null,
    summary,
    days,
    periodSales,
    kpiRanks: parseKpiRanks(workbook),
    excluded: [...excluded].sort(),
  };
}

/* ---------------------------------------------------------- labor review --- */

function laborReviewTabs(workbook: WorkbookView): { sheet: SheetView; scope: LaborReviewWindow["scope"] }[] {
  const tabs: { sheet: SheetView; scope: LaborReviewWindow["scope"] }[] = [];
  for (const name of workbook.sheetNames) {
    const sheet = workbook.sheet(name);
    if (!sheet) continue;
    const title = normalizeHeader(sheet.cell(1, 2).text);
    if (!title.startsWith("bcs labor review")) continue;
    const lower = name.trim().toLowerCase();
    const scope = /^week\s*\d+$/.test(lower) ? "week" : lower === "ptd" ? "ptd" : lower === "ytd" ? "ytd" : null;
    if (scope) tabs.push({ sheet, scope });
  }
  return tabs;
}

export function parseLaborReview(workbook: WorkbookView): LaborReviewPayload {
  const excluded = new Set<string>();
  const windows: LaborReviewWindow[] = [];
  for (const { sheet, scope } of laborReviewTabs(workbook)) {
    // The per-store block is the LAST "Location Name" header: the ones above are company / RM / DM roll-ups.
    let header: number | null = null;
    for (let row = 1; row <= Math.min(sheet.rowCount, 80); row += 1) {
      if (headerOf(sheet, row, 2) === "location name") header = row;
    }
    if (header === null) continue;
    const scheduled = requireColumn(sheet, header, ["Scheduled Hours"], "Scheduled Hours");
    const revel = findColumn(sheet, header, ["Actual Revel Hours Used"]);
    const plan = findColumn(sheet, header, ["Labor Plan"]);
    const pct = findColumn(sheet, header, ["Actual % of Labor Plan"]);
    const district = findColumn(sheet, header, ["District Manager"]);
    const stores: LaborReviewStore[] = [];
    for (let row = header + 1; row <= sheet.rowCount; row += 1) {
      const name = text(sheet, row, 2);
      if (!name) break;
      const store = resolveReportStore(name);
      if (!store) {
        excluded.add(name);
        continue;
      }
      stores.push({
        storeId: store.id,
        district: text(sheet, row, district),
        scheduledHours: num(sheet, row, scheduled),
        revelHours: num(sheet, row, revel),
        laborPlan: num(sheet, row, plan),
        actualPctOfPlan: num(sheet, row, pct),
      });
    }
    // Row 1: the title, then the tab's first and last day, wherever they sit on the row.
    const dates: string[] = [];
    for (let column = 3; column <= Math.min(sheet.columnCount, 30) && dates.length < 2; column += 1) {
      const found = date(sheet, 1, column);
      if (found) dates.push(found);
    }
    windows.push({ scope, label: sheet.name.trim(), start: dates[0] ?? null, end: dates[1] ?? null, stores });
  }
  if (windows.length === 0) throw new ReportParseError("unsupported_workbook", "No Labor Review tab (Week, PTD or YTD) could be read.");
  const asOf = windows.map((window) => window.end).filter((end): end is string => !!end).sort().at(-1);
  if (!asOf) throw new ReportParseError("period_unreadable", "The Labor Review's dates could not be read from its tabs.");
  if (windows.every((window) => window.stores.length === 0)) {
    throw new ReportParseError("authorized_company_absent", "The Labor Review has none of the seven report stores in it.");
  }
  return { kind: "labor_review", asOf, windows, excluded: [...excluded].sort() };
}

/* ------------------------------------------------------------ production --- */

export function parseProduction(workbook: WorkbookView): ProductionPayload {
  const sheet = sheetNamed(workbook, "Data");
  if (!sheet) throw new ReportParseError("unsupported_workbook", 'The Production workbook has no "Data" tab.');
  const header = findRow(sheet, (row) => rowHas(sheet, row, ["Store Name", "StoreCode", "Par Value"]), 1, 10);
  if (header === null) throw new ReportParseError("template_drift", 'The Production "Data" tab has no Store Name / StoreCode / Par Value header row.');
  const col = (name: string) => findColumn(sheet, header, [name]);
  const code = col("StoreCode");
  const storeName = col("Store Name");
  const onHand = col("On Hand Inventory");
  const avg = col("4 Week Sales Average");
  const par = col("Par Value");
  const produce = col("Amount to Produce");
  const skuColumn = col("SKU");
  const itemColumn = col("Item Description");
  const categoryColumn = col("SKU Category Name");
  const items: ProductionItem[] = [];
  const excluded = new Set<string>();
  const byStore = new Map<string, { sku: number; onHand: (number | null)[]; avg: (number | null)[]; par: (number | null)[]; produce: (number | null)[]; pending: number; reason: string | null }>();
  for (let row = header + 1; row <= sheet.rowCount; row += 1) {
    const raw = text(sheet, row, code) ?? text(sheet, row, storeName);
    if (!raw) continue;
    const store = resolveReportStore(raw) ?? resolveReportStore(text(sheet, row, storeName));
    if (!store) {
      excluded.add(text(sheet, row, storeName) ?? raw);
      continue;
    }
    const entry = byStore.get(store.id) ?? { sku: 0, onHand: [], avg: [], par: [], produce: [], pending: 0, reason: null };
    entry.sku += 1;
    entry.onHand.push(num(sheet, row, onHand));
    const sku = text(sheet, row, skuColumn);
    if (sku) {
      items.push({ storeId: store.id, sku, item: text(sheet, row, itemColumn) ?? sku, category: text(sheet, row, categoryColumn), onHandUnits: num(sheet, row, onHand) });
    }
    entry.avg.push(num(sheet, row, avg));
    const parValue = num(sheet, row, par);
    entry.par.push(parValue);
    entry.produce.push(num(sheet, row, produce));
    if (parValue === null) {
      entry.pending += 1;
      entry.reason ??= text(sheet, row, par);
    }
    byStore.set(store.id, entry);
  }
  if (byStore.size === 0) throw new ReportParseError("authorized_company_absent", "The Production workbook has none of the seven report stores in it.");
  const summary = sheetNamed(workbook, "Summary");
  const asOf = (summary && date(summary, 3, 2)) ?? (sheetNamed(workbook, "Production by Store") && date(sheetNamed(workbook, "Production by Store")!, 3, 2));
  if (!asOf) throw new ReportParseError("period_unreadable", 'The Production workbook\'s "Par Value Week Starting" date could not be read.');
  const stores: ProductionStore[] = [...byStore.entries()].map(([storeId, entry]) => ({
    storeId,
    skuCount: entry.sku,
    onHandUnits: sumPresent(entry.onHand),
    avgWeeklySalesUnits: sumPresent(entry.avg),
    parReported: entry.sku - entry.pending,
    parPending: entry.pending,
    // A total over SOME items would read as the store's par: only a complete column is summed.
    parValue: entry.pending === 0 ? sumPresent(entry.par) : null,
    amountToProduce: entry.produce.every((value) => value !== null) ? sumPresent(entry.produce) : null,
    parPendingReason: entry.reason,
  }));
  return { kind: "production", asOf, stores, items, excluded: [...excluded].sort() };
}

/* ------------------------------------------------------ production+waste --- */

export function parseProductionWaste(workbook: WorkbookView): ProductionWastePayload {
  const summary = sheetNamed(workbook, "Waste PTD Summary");
  if (!summary) throw new ReportParseError("unsupported_workbook", 'The Production & Waste workbook has no "Waste PTD Summary" tab.');
  const labelled = (label: string): string | null => {
    const row = findRow(summary, (r) => headerOf(summary, r, 1) === normalizeHeader(label), 1, 10);
    if (row === null) return null;
    for (let column = 2; column <= 8; column += 1) {
      const found = date(summary, row, column);
      if (found) return found;
    }
    return null;
  };
  const periodStart = labelled("Period Start Date");
  const asOf = labelled("PTD Through");
  if (!asOf) throw new ReportParseError("period_unreadable", 'The Waste PTD Summary\'s "PTD Through" date could not be read.');
  const header = findRow(summary, (row) => headerOf(summary, row, 1) === "location" && rowHas(summary, row, ["Total Waste $"]));
  if (header === null) throw new ReportParseError("template_drift", 'The "Waste PTD Summary" tab has no Location / Total Waste $ header row.');
  const col = (name: string) => findColumn(summary, header, [name]);
  const columns = {
    total: col("Total Waste $"),
    samples: col("Samples $"),
    donation: col("Donation $"),
    fgQty: col("Finished Good QTY"),
    fgValue: col("Finished Good Total $"),
    raw: col("Raw Material Total $"),
    packaging: col("Packaging Total $"),
  };
  const excluded = new Set<string>();
  const stores = new Map<string, ProductionWasteStore>();
  for (let row = header + 1; row <= summary.rowCount; row += 1) {
    const name = text(summary, row, 1);
    if (!name) break;
    const store = resolveReportStore(name);
    if (!store) {
      excluded.add(name);
      continue;
    }
    stores.set(store.id, {
      storeId: store.id,
      wasteTotal: num(summary, row, columns.total),
      samples: num(summary, row, columns.samples),
      donation: num(summary, row, columns.donation),
      finishedGoodQty: num(summary, row, columns.fgQty),
      finishedGoodValue: num(summary, row, columns.fgValue),
      rawMaterial: num(summary, row, columns.raw),
      packaging: num(summary, row, columns.packaging),
      productionEvents: 0,
      productionDays: 0,
      unitsProduced: null,
      productionValue: null,
    });
  }

  // Production events: one line per item produced, within the same period.
  const events = sheetNamed(workbook, "Production Events");
  if (events) {
    const eventsHeader = findRow(events, (row) => rowHas(events, row, ["Buyer", "Date"]), 1, 5);
    if (eventsHeader !== null) {
      const buyer = findColumn(events, eventsHeader, ["Buyer"]);
      const day = findColumn(events, eventsHeader, ["Date"]);
      const qty = findColumn(events, eventsHeader, ["Qty Produced"]);
      const value = findColumn(events, eventsHeader, ["Total inventory value"]);
      const tally = new Map<string, { events: number; days: Set<string>; qty: (number | null)[]; value: (number | null)[] }>();
      for (let row = eventsHeader + 1; row <= events.rowCount; row += 1) {
        const store = resolveReportStore(text(events, row, buyer));
        const when = date(events, row, day);
        if (!store || !when) continue;
        if ((periodStart && when < periodStart) || when > asOf) continue;
        const entry = tally.get(store.id) ?? { events: 0, days: new Set<string>(), qty: [], value: [] };
        entry.events += 1;
        entry.days.add(when);
        entry.qty.push(num(events, row, qty));
        entry.value.push(num(events, row, value));
        tally.set(store.id, entry);
      }
      for (const [storeId, entry] of tally) {
        const base = stores.get(storeId);
        const merged: ProductionWasteStore = {
          ...(base ?? {
            storeId,
            wasteTotal: null,
            samples: null,
            donation: null,
            finishedGoodQty: null,
            finishedGoodValue: null,
            rawMaterial: null,
            packaging: null,
          }),
          productionEvents: entry.events,
          productionDays: entry.days.size,
          unitsProduced: sumPresent(entry.qty),
          productionValue: sumPresent(entry.value),
        };
        stores.set(storeId, merged);
      }
    }
  }
  if (stores.size === 0) throw new ReportParseError("authorized_company_absent", "The Production & Waste workbook has none of the seven report stores in it.");
  return { kind: "production_waste", asOf, periodStart, stores: [...stores.values()], daily: dailyWasteAndProduction(workbook, periodStart, asOf), excluded: [...excluded].sort() };
}

/**
 * The Waste Events and Production Events tabs by store and day, for the
 * Week window. Waste is split by the row's Product Category
 * (Finished Good, Raw Material, Packaging), as the Waste PTD Summary is.
 */
function dailyWasteAndProduction(workbook: WorkbookView, periodStart: string | null, asOf: string): ProductionWasteDay[] {
  type Tally = { -readonly [K in keyof ProductionWasteDay]: ProductionWasteDay[K] } & { qty: (number | null)[]; value: (number | null)[] };
  const byDay = new Map<string, Tally>();
  const entry = (storeId: string, day: string): Tally => {
    const key = `${storeId}|${day}`;
    let found = byDay.get(key);
    if (!found) {
      found = { storeId, date: day, wasteTotal: 0, finishedGoodQty: 0, finishedGoodValue: 0, rawMaterial: 0, packaging: 0, productionEvents: 0, unitsProduced: null, productionValue: null, qty: [], value: [] };
      byDay.set(key, found);
    }
    return found;
  };
  const inPeriod = (day: string) => !(periodStart && day < periodStart) && day <= asOf;

  const waste = sheetNamed(workbook, "Waste Events");
  if (waste) {
    const header = findRow(waste, (row) => rowHas(waste, row, ["Date", "Buyer", "Value"]), 1, 5);
    if (header !== null) {
      const col = (name: string) => findColumn(waste, header, [name]);
      const [day, buyer, qty, value, category] = [col("Date"), col("Buyer"), col("Qty"), col("Value"), col("Product Category")];
      for (let row = header + 1; row <= waste.rowCount; row += 1) {
        const store = resolveReportStore(text(waste, row, buyer));
        const when = date(waste, row, day);
        if (!store || !when || !inPeriod(when)) continue;
        const amount = num(waste, row, value) ?? 0;
        const tally = entry(store.id, when);
        tally.wasteTotal += amount;
        const kind = normalizeHeader(text(waste, row, category) ?? "");
        if (kind === normalizeHeader("Finished Good")) {
          tally.finishedGoodValue += amount;
          tally.finishedGoodQty += num(waste, row, qty) ?? 0;
        } else if (kind === normalizeHeader("Raw Material")) tally.rawMaterial += amount;
        else if (kind === normalizeHeader("Packaging")) tally.packaging += amount;
      }
    }
  }

  const events = sheetNamed(workbook, "Production Events");
  if (events) {
    const header = findRow(events, (row) => rowHas(events, row, ["Buyer", "Date"]), 1, 5);
    if (header !== null) {
      const [buyer, day, qty, value] = [findColumn(events, header, ["Buyer"]), findColumn(events, header, ["Date"]), findColumn(events, header, ["Qty Produced"]), findColumn(events, header, ["Total inventory value"])];
      for (let row = header + 1; row <= events.rowCount; row += 1) {
        const store = resolveReportStore(text(events, row, buyer));
        const when = date(events, row, day);
        if (!store || !when || !inPeriod(when)) continue;
        const tally = entry(store.id, when);
        tally.productionEvents += 1;
        tally.qty.push(num(events, row, qty));
        tally.value.push(num(events, row, value));
      }
    }
  }

  return [...byDay.values()]
    .map(({ qty, value, ...day }) => ({ ...day, unitsProduced: sumPresent(qty), productionValue: sumPresent(value) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.storeId.localeCompare(b.storeId));
}
