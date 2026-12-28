import { INVENTORY_REASON, type InventoryCompsRow, type InventoryRow } from "./build-inventory";
import { fmtBatches, fmtChange, fmtCount, fmtDate, fmtHours, fmtMoney, fmtPct, fmtRange } from "./format";
import { WINDOW_LABEL, type InventoryChange } from "./types";
import { PENDING_REASON, type PlanGap, type StorePerformanceView, type ViewStore } from "./view";

/**
 * ============================================================================
 * STORE PERFORMANCE, AS THE AI READS IT (CLAUDE.md §5, Pau 14 Dec 2026)
 * ============================================================================
 *
 * The page's own view (`buildStorePerformanceView`) turned into what the chat's
 * `read_store_performance` tool hands the model: the same figures, already
 * formatted as the page shows them, and every missing figure as
 * `"pending: <why>"`, so the model can say a figure is pending and why rather
 * than invent one. Pure: no reads, so the tests and the replay pack can feed
 * it synthetic views.
 */

type Figure = string;

const pending = (reason: string): Figure => `pending: ${reason}`;
/** The Week window's "No data": the files do not hold that week's days (Pau, 14 Dec 2026). Never a figure. */
const noData = (reason: string): Figure => `no data: ${reason}`;
/** A Labor Plan gap as the page labels it: "Pending: No daily Labor Plan from Woven yet for Dec 14. …". */
const gap = (value: PlanGap | null): Figure => (value ? `${value.label}: ${value.reason}` : `no data: ${PENDING_REASON.plan_worked_missing}`);
const storeName = (store: ViewStore) => (store.id === "total" ? `All ${store.name}` : `${store.name} (${store.number})`);

export function storePerformanceForModel(view: StorePerformanceView): Record<string, unknown> {
  if (!view.hasData) {
    return {
      figures: "none",
      note: "No Store Performance files are imported yet (BCS Daily Summary, Consolidated, Labor Review, Production, Production & Waste Events, Inventory Report, Woven scheduled hours, Woven Labor Plan). Say so plainly and that an administrator imports them on Reports > Store Performance. Never give a figure.",
    };
  }
  if (view.storeChoices.length === 0) {
    return {
      figures: "none",
      note: "None of the report's seven stores are in this person's assignment, so nothing is shown to them. Say so in one line; never give a figure.",
    };
  }

  const { filters } = view;
  const isWeek = filters.window === "week";
  // In the Week window a missing figure is "no data" (the page's No data pill), not something still to come.
  const missing = isWeek ? noData : pending;
  const or = (value: string | null, reason: string = "not in the imported files"): Figure => value ?? missing(reason);
  const delta = (value: number | null, reason = "a figure it needs is missing"): Figure => (value === null ? missing(reason) : (fmtChange(value) ?? missing(reason)));
  const lyReason = isWeek ? PENDING_REASON.week_ly : PENDING_REASON.ly;
  const window = view.windowDates
    ? {
        name: view.windowLabel,
        dates: fmtRange(view.windowDates.start, view.windowDates.end),
        last_year_dates: fmtRange(view.windowDates.lyStart, view.windowDates.lyEnd),
      }
    : { name: view.windowLabel, dates: pending("the window's dates are not in the imported files") };

  const base = {
    report: "Reports > Store Performance",
    period: view.periodLabel ?? pending("not in the imported files"),
    through: fmtDate(view.asOf),
    window,
    windows_available: view.windowsAvailable.map((key) => `${key} (${WINDOW_LABEL[key]})`),
    ...(isWeek ? { week: filters.week, weeks_available: view.weekChoices.map((choice) => `${choice.key} (${choice.label})`) } : {}),
    stores: view.stores.map(storeName),
    ...(filters.district ? { district: filters.district } : {}),
    what_this_period_shows: [view.summary.headline, ...view.summary.points].filter(Boolean),
    sources: view.sources.map((source) => `${source.label}: ${source.fileName}${source.asOf ? `, through ${fmtDate(source.asOf)}` : ""}`),
  };

  const cards = (list: StorePerformanceView["sales"]["cards"]) =>
    list.map((card) => ({
      [card.label]: card.value ?? (card.pendingLabel ? gap({ label: card.pendingLabel, reason: card.pendingReason ?? "" }) : missing(card.pendingReason ?? "not in the imported files")),
      ...(card.changeLabel ? { change: card.changeLabel } : {}),
      ...(card.note ? { note: card.note } : {}),
    }));

  if (filters.tab === "labor") {
    const { labor } = view;
    const scheduledReason = filters.window === "day" || isWeek ? PENDING_REASON.schedule_missing : PENDING_REASON.labor_review_missing;
    const row = (r: NonNullable<typeof labor.totals>) => ({
      store: storeName(r.store),
      in_store_net_sales: or(fmtMoney(r.inStoreNet)),
      scheduled_hours: or(fmtHours(r.scheduledHours), scheduledReason),
      scheduled_hours_last_year: or(fmtHours(r.scheduledHoursLy), PENDING_REASON.schedule_missing),
      scheduled_hours_vs_last_year: delta(r.scheduledVsLy),
      sales_per_scheduled_hour: or(fmtMoney(r.salesPerScheduledHour, true)),
      sales_per_scheduled_hour_last_year: or(fmtMoney(r.salesPerScheduledHourLy, true), lyReason),
      sales_per_hour_vs_last_year: delta(r.salesPerHourVsLy),
      hours_worked_revel: or(fmtHours(r.revelHours)),
      labor_plan: fmtHours(r.laborPlan) ?? gap(r.laborPlanGap),
      ...(r.planPendingDays.length > 0 ? { labor_plan_days_with_no_plan_yet: r.planPendingDays.map((date) => fmtDate(date, false)) } : {}),
      hours_worked_revel_same_days_as_plan: or(fmtHours(r.planWorkedHours), PENDING_REASON.day_plan_worked_missing),
      actual_pct_of_plan: fmtPct(r.actualPctOfPlan) ?? gap(r.actualPctGap),
      labor_cost: or(fmtMoney(r.laborCost)),
      labor_cost_last_year: or(fmtMoney(r.laborCostLy), r.laborCostLyReason ?? lyReason),
      labor_pct_of_sales: or(fmtPct(r.laborPct)),
    });
    return {
      ...base,
      view: "Labor",
      scheduled_hours_from: labor.scheduledSource,
      labor_plan_days: labor.planDays
        ? `Woven's daily Labor Plan added up over exactly the ${labor.planDays.count} day(s) of this window, ${fmtRange(labor.planDays.start, labor.planDays.end)}; Actual % of plan = Revel hours worked on those same days ÷ the plan. A day with no plan in Woven makes the store's plan Pending, never estimated`
        : missing(PENDING_REASON.day_plan_pending),
      headline: cards(labor.cards),
      by_store: labor.rows.map(row),
      ...(labor.totals && labor.rows.length > 1 ? { total: row(labor.totals) } : {}),
      ...(labor.laborCostLyNote ? { labor_cost_last_year_note: labor.laborCostLyNote } : {}),
      weeks: labor.weeks.map((week) => ({
        week: week.label,
        dates: fmtRange(week.start, week.end),
        scheduled_hours: or(fmtHours(week.scheduledHours), PENDING_REASON.labor_review_missing),
        scheduled_hours_last_year: or(fmtHours(week.scheduledHoursLy), PENDING_REASON.schedule_missing),
        hours_worked_revel: or(fmtHours(week.revelHours)),
        labor_plan: fmtHours(week.laborPlan) ?? gap(week.laborPlanGap),
        actual_pct_of_plan: fmtPct(week.actualPctOfPlan) ?? gap(week.laborPlanGap ?? { label: "no data", reason: PENDING_REASON.plan_worked_missing }),
        ...(week.planPendingDays.length > 0 ? { labor_plan_days_with_no_plan_yet: week.planPendingDays.map((date) => fmtDate(date, false)) } : {}),
      })),
      upcoming_schedule: labor.upcoming.map((day) => ({
        date: fmtDate(day.date),
        ...(day.holiday ? { stores_closed_for: day.holiday } : {}),
        scheduled_hours: day.scheduledHours === null ? missing(PENDING_REASON.not_published) : fmtHours(day.scheduledHours),
        ...(day.unpublishedStores > 0 && day.scheduledHours !== null ? { stores_not_published: day.unpublishedStores } : {}),
        scheduled_hours_last_year: or(fmtHours(day.scheduledHoursLy), PENDING_REASON.schedule_missing),
        labor_plan: fmtHours(day.laborPlan) ?? `Pending: No daily Labor Plan from Woven yet for ${fmtDate(day.date, false)} for at least one store. A missing day is never estimated.`,
      })),
      note: NOTE,
    };
  }

  if (filters.tab === "production") {
    const { production } = view;
    const row = (r: NonNullable<typeof production.totals>) => ({
      store: storeName(r.store),
      waste_total: or(fmtMoney(r.wasteTotal, true)),
      finished_goods_wasted_qty: or(fmtCount(r.finishedGoodQty)),
      finished_goods_wasted_value: or(fmtMoney(r.finishedGoodValue, true)),
      raw_material_waste: or(fmtMoney(r.rawMaterial, true)),
      packaging_waste: or(fmtMoney(r.packaging, true)),
      production_entries: or(fmtCount(r.productionEvents)),
      units_produced: or(fmtCount(r.unitsProduced)),
      production_value: or(fmtMoney(r.productionValue)),
      on_hand_units: or(fmtCount(r.onHandUnits)),
      par_units: fmtCount(r.parUnits) ?? gap(r.parGap),
      par_value: fmtMoney(r.parValue) ?? gap(r.parGap),
      // A partial par value (Pau, 16 Dec 2026): the sum over the priced par items, with how many have no cost.
      ...(r.parValue !== null && r.parNote
        ? {
            par_value_note: `${r.parNote}: covers only the par items that have a MarketMan cost; a missing cost adds nothing and is never estimated`,
            par_items_missing_cost: r.parMissingCost ?? 0,
            ...(r.parStoresLeftOut.length ? { par_stores_not_included: r.parStoresLeftOut.map(storeName) } : {}),
          }
        : {}),
    });
    const items = production.parItems;
    return {
      ...base,
      view: "Production & Waste",
      window: isWeek ? base.window : { name: "Period to date", through: fmtDate(production.wasteThrough) },
      headline: cards(production.cards),
      par_source: production.parFormDate ? `nightly BCS Production file of ${fmtDate(production.parFormDate)} (par quantity) × MarketMan item cost` : missing(PENDING_REASON.par_form_missing),
      by_store: production.rows.map(row),
      ...(production.totals && production.rows.length > 1 ? { total: row(production.totals) } : {}),
      ...(items.length > 0
        ? {
            par_by_item: items.map((item) => ({
              item: item.item,
              sku: item.sku,
              ...(item.category ? { category: item.category } : {}),
              on_hand_units: fmtCount(item.onHandUnits) ?? "no count",
              par_units: fmtCount(item.parQty) ?? `No par: ${PENDING_REASON.no_par}`,
              unit_cost: fmtMoney(item.unitCost, true) ?? (item.parQty === null ? "no par" : gap(item.gap)),
              par_value: fmtMoney(item.parValue, true) ?? gap(item.gap),
              ...(item.costStatus ? { cost_status: item.costStatus } : {}),
            })),
            items_without_par: items.filter((item) => item.parQty === null).length,
            items_without_cost: items.filter((item) => item.parQty !== null && item.unitCost === null).length,
          }
        : {}),
      ...(production.weeklyNeedsByStore.length > 0
        ? {
            weekly_production_needs_by_store: production.weeklyNeedsByStore.map((entry) => ({
              store: storeName(entry.store),
              units_to_produce: or(fmtCount(entry.unitsToProduce)),
              batches_to_produce: or(fmtBatches(entry.batchesToProduce)),
              weekly_plus_holiday_units: or(fmtCount(entry.weeklyPlusHolidayUnits)),
              weekly_plus_holiday_batches: or(fmtBatches(entry.weeklyPlusHolidayBatches)),
            })),
            ...(production.weeklyNeedsTotals
              ? {
                  weekly_production_needs_total: {
                    units_to_produce: or(fmtCount(production.weeklyNeedsTotals.unitsToProduce)),
                    batches_to_produce: or(fmtBatches(production.weeklyNeedsTotals.batchesToProduce)),
                    weekly_plus_holiday_units: or(fmtCount(production.weeklyNeedsTotals.weeklyPlusHolidayUnits)),
                    weekly_plus_holiday_batches: or(fmtBatches(production.weeklyNeedsTotals.weeklyPlusHolidayBatches)),
                  },
                }
              : {}),
          }
        : {}),
      ...(production.weeklyNeedsByItem.length > 0
        ? {
            weekly_production_needs_by_item: production.weeklyNeedsByItem.map((item) => ({
              item: item.item,
              sku: item.sku,
              ...(item.category ? { category: item.category } : {}),
              units_to_produce: or(fmtCount(item.unitsToProduce)),
              batches_to_produce: or(fmtBatches(item.batchesToProduce)),
              holiday_production: or(fmtCount(item.holidayProduction)),
              weekly_plus_holiday_units: or(fmtCount(item.weeklyPlusHolidayUnits)),
              weekly_plus_holiday_batches: or(fmtBatches(item.weeklyPlusHolidayBatches)),
              full_display_and_backstock: or(fmtCount(item.fullDisplayAndBackstock)),
            })),
          }
        : {}),
      ...(production.categoryFullness.length > 0
        ? {
            category_fullness: production.categoryFullness.map((entry) => ({
              store: entry.store ? storeName(entry.store) : "All stores",
              category: entry.category,
              fullness: or(fmtPct(entry.fullness)),
              ...(entry.fullnessStatus ? { fullness_status: entry.fullnessStatus } : {}),
            })),
          }
        : {}),
      ...(production.storeFullness.length > 0
        ? {
            store_fullness_percent: production.storeFullness.map((entry) => ({
              store: entry.store ? storeName(entry.store) : "All stores",
              category: entry.category,
              on_display_units: or(fmtCount(entry.onDisplayUnits)),
              display_par_units: or(fmtCount(entry.displayParUnits)),
              fullness: or(fmtPct(entry.fullness)),
              flag: entry.fullness === null ? "pending" : entry.fullness < 0.75 ? "below 75%" : entry.fullness >= 1 ? "at 100%" : "ok",
            })),
            ...(production.storeFullnessTotals.length > 0
              ? {
                  store_fullness_percent_combined: production.storeFullnessTotals.map((entry) => ({
                    category: entry.category,
                    on_display_units: or(fmtCount(entry.onDisplayUnits)),
                    display_par_units: or(fmtCount(entry.displayParUnits)),
                    fullness: or(fmtPct(entry.fullness)),
                    note: "combined stores: summed on-display units ÷ summed display par units",
                  })),
                }
              : {}),
          }
        : {}),
      ...(production.reviewFlags.length > 0
        ? {
            review_flags: production.reviewFlags.map((flag) => ({
              sku: flag.sku,
              item: flag.item,
              status: flag.status ?? "pending",
              production_rows: or(fmtCount(flag.productionRows)),
            })),
          }
        : {}),
      note: NOTE,
    };
  }

  if (filters.tab === "inventory") return { ...base, ...inventoryForModel(view), note: NOTE };

  const { sales } = view;
  const row = (r: NonNullable<typeof sales.totals>) => ({
    store: storeName(r.store),
    in_store_net_sales: or(fmtMoney(r.inStoreNet)),
    last_year: or(fmtMoney(r.lyNet), lyReason),
    vs_last_year: delta(r.vsLy, lyReason),
    ship_from_store_net_sales: or(fmtMoney(r.sfsNet), isWeek ? PENDING_REASON.week_sfs : "no ship-from-store figure for this window"),
    bopis_net_sales: or(fmtMoney(r.bopisNet), isWeek ? PENDING_REASON.week_sfs : "no BOPIS figure for this window"),
    total_net_sales: or(fmtMoney(r.totalNet)),
    transactions: or(fmtCount(r.transactions)),
    transactions_vs_last_year: delta(r.transactionsVsLy, lyReason),
    average_ticket: or(fmtMoney(r.avgTicket, true)),
    average_ticket_vs_last_year: delta(r.avgTicketVsLy, lyReason),
    labor_pct_of_sales: or(fmtPct(r.laborPct)),
    ...(r.kpiRank !== null ? { kpi_rank: r.kpiRank } : {}),
  });
  const mover = (m: (typeof sales.strongest)[number]) => `${storeName(m.store)}: ${fmtMoney(m.inStoreNet)} vs ${fmtMoney(m.lyNet)} last year (${fmtChange(m.vsLy)})`;
  return {
    ...base,
    view: "Sales",
    headline: cards(sales.cards),
    strongest_stores: sales.strongest.length > 0 ? sales.strongest.map(mover) : missing("last year's figures are not in the files, so stores are not ranked"),
    weakest_stores: sales.weakest.length > 0 ? sales.weakest.map(mover) : missing("last year's figures are not in the files, so stores are not ranked"),
    by_store: sales.rows.map(row),
    ...(sales.totals && sales.rows.length > 1 ? { total: row(sales.totals) } : {}),
    ...(sales.periods.length > 0
      ? {
          in_store_net_sales_by_period: sales.periods.map((period) => ({
            period: period.label,
            by_store: Object.fromEntries(view.stores.map((store) => [storeName(store), or(fmtMoney(period.byStore[store.id] ?? null))])),
          })),
        }
      : {}),
    ...(sales.priorPeriods.length > 0
      ? {
          ltp_prior_periods_net_sales: {
            source: "The BCS Daily Summary's LTP tab, newest period first. P7-26 onward is in-store + SFS + BOPIS; P6-26 and older is in-store only. \"blank\" means the file has no figure for that store and period: never read it as $0.",
            periods: sales.priorPeriods.map((period) => ({
              period: period.label,
              covers: period.basis,
              by_store: Object.fromEntries(view.stores.map((store) => [storeName(store), fmtMoney(period.byStore[store.id] ?? null) ?? "blank"])),
              ...(view.stores.length > 1 ? { total: fmtMoney(period.total) ?? "blank" } : {}),
            })),
          },
        }
      : {}),
    note: NOTE,
  };
}

/**
 * The Inventory tab: the latest monthly BCS Inventory Report. Its own period replaces the window: nothing on it is a
 * day, a week or a period to date.
 */
function inventoryForModel(view: StorePerformanceView): Record<string, unknown> {
  const { inventory } = view;
  const monthly = { view: "Inventory", windows_available: ["none: the Inventory Report is monthly, for one whole fiscal period"] };
  if (!inventory.period) {
    return {
      ...monthly,
      period: pending(INVENTORY_REASON.missing),
      through: pending(INVENTORY_REASON.missing),
      window: pending(INVENTORY_REASON.missing),
      inventory: pending(INVENTORY_REASON.missing),
    };
  }
  const dates = fmtRange(inventory.periodDates?.start, inventory.periodDates?.end);
  const money = (value: number | null, reason: string = INVENTORY_REASON.cell): Figure => fmtMoney(value) ?? pending(reason);
  const pct = (value: number | null): Figure => fmtPct(value) ?? pending(INVENTORY_REASON.cell);
  const counted = (value: InventoryChange) => ({ start: money(value.start), end: money(value.end), change: money(value.change) });
  const row = (r: InventoryRow) => ({
    store: storeName(r.store),
    total: counted(r.total),
    raw_materials: counted(r.raw_materials),
    finished_goods: counted(r.finished_goods),
    packaging: counted(r.packaging),
  });
  const cogs = (r: NonNullable<typeof inventory.cogsTotals>) => ({
    store: storeName(r.store),
    revenue: money(r.revenue),
    cogs_a: money(r.cogsA),
    cogs_a_pct_of_revenue: pct(r.cogsAPct),
    cogs_b: money(r.cogsB),
    cogs_b_pct_of_revenue: pct(r.cogsBPct),
    shrink: money(r.shrink),
    cost_of_goods_produced: money(r.cogProduced),
    raw_materials_and_packaging: {
      beginning_inventory: money(r.rawBeginning),
      last_period_open_orders: money(r.lastOpenOrders),
      last_period_partial_orders: money(r.lastPartialOrders),
      marketman_purchases: money(r.purchases),
      this_period_open_orders: money(r.openOrders),
      this_period_partial_orders: money(r.partialOrders),
      transfers_out: money(r.rawTransfersOut),
      transfers_in: money(r.rawTransfersIn),
      ending_inventory: money(r.rawEnding),
      starting_packaging: money(r.packagingStart),
      ending_packaging: money(r.packagingEnd),
    },
    finished_goods: {
      beginning_inventory: money(r.finishedBeginning),
      transfers_out: money(r.finishedTransfersOut),
      transfers_in: money(r.finishedTransfersIn),
      ending_inventory: money(r.finishedEnding),
    },
  });
  return {
    ...monthly,
    period: inventory.period,
    through: fmtDate(inventory.periodDates?.end),
    window: { name: `The whole fiscal period ${inventory.period}`, dates },
    headline: inventory.cards.map((card) => ({ [card.label]: card.value ?? pending(card.pendingReason ?? INVENTORY_REASON.cell), ...(card.note ? { note: card.note } : {}), detail: card.helper })),
    inventory_by_store: inventory.rows.map(row),
    ...(inventory.totals && inventory.rows.length > 1 ? { inventory_total: row(inventory.totals) } : {}),
    cogs_by_store: inventory.cogsRows.map(cogs),
    ...(inventory.cogsTotals && inventory.cogsRows.length > 1 ? { cogs_total: cogs(inventory.cogsTotals) } : {}),
    how_cogs_works:
      "COGS A is what was used, worked out from counts, purchases, orders and transfers. COGS B is the recipe (theoretical) cost of the items sold, from MarketMan's Product Mix Summary: scent, oil, packaging and other cost. Each percent is of total revenue. Shrink = COGS A less COGS B: above zero, more was used than the recipes call for. Open orders are purchase orders sent but not received or invoiced at period end; partial orders are the value of invoiced items still not delivered. The file does not say why a store has shrink: do not give a cause.",
    ending_inventory_by_period: inventory.comps.map((table) => {
      const comps = (r: InventoryCompsRow) => ({
        store: storeName(r.store),
        vs_period_before: r.change === null ? pending(INVENTORY_REASON.cell) : `${fmtMoney(r.change)} (${fmtChange(r.changePct) ?? "no percent"})`,
        same_period_last_year: money(r.lastYear, r.lastYearReason ?? undefined),
        vs_last_year: fmtChange(r.vsLastYear) ?? pending(r.lastYearReason ?? INVENTORY_REASON.cell),
        by_period: Object.fromEntries(table.periods.map((period, index) => [period, money(r.values[index], r.reasons[index] ?? undefined)])),
      });
      return { category: table.label, by_store: table.rows.map(comps), ...(table.totals && table.rows.length > 1 ? { total: comps(table.totals) } : {}) };
    }),
    ...(inventory.withheldNote ? { periods_withheld: inventory.withheldNote } : {}),
  };
}

const NOTE =
  "These are the figures on Reports > Store Performance for this person's stores, as the page shows them. Quote them as written. A value starting \"pending:\" is not available yet, one starting \"no data:\" is not in the files for that week, and a Labor Plan or Actual % of plan starting \"Pending:\" means Woven's daily Labor Plan has no plan yet for the dates it names: say so and why, never estimate it or fill it in. Other views: tab sales, labor, production or inventory (the monthly Inventory Report: inventory value, COGS and shrink); windows day, wtd, ptd, ytd, or week with week YYYY-MM-DD (the Monday of a complete fiscal week, Monday to Sunday; last year is the same fiscal week).";
