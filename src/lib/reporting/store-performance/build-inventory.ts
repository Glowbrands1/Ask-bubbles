import { change, fmtDate, fmtMoney, fmtPct, fmtRange, ratio } from "./format";
import { sumAll } from "./sheet-kit";
import type { InventoryCategory, InventoryChange, InventoryCogsStore, InventoryReportPayload } from "./types";
import type { HeadlineCard, ViewStore } from "./view";

/**
 * THE INVENTORY TAB (Dec 2026): the latest monthly BCS Inventory Report, for the stores in scope. The file's own
 * figures; only the totals (over the stores shown, null when any is missing), last year's change and the total's
 * percents (Σ COGS ÷ Σ revenue, as the file's own total does) are worked out here. The tab is for the file's whole
 * fiscal period, whatever window is chosen on the other tabs.
 */

export const INVENTORY_CATEGORY_LABEL: Readonly<Record<InventoryCategory, string>> = {
  finished_goods: "Finished goods",
  raw_materials: "Raw materials",
  packaging: "Packaging",
};

export const INVENTORY_REASON = {
  missing: "The BCS Inventory Report is not imported yet. It is monthly.",
  cell: "The Inventory Report has no figure here.",
  repeated: "The Inventory Report prints the same amount for finished goods, raw materials and packaging in this period, so none of them can be this category's own count.",
} as const;

export interface InventoryRow extends Readonly<Record<InventoryCategory, InventoryChange>> {
  readonly store: ViewStore;
  readonly total: InventoryChange;
}

export interface CogsRow extends Omit<InventoryCogsStore, "storeId"> {
  readonly store: ViewStore;
}

export interface InventoryCompsRow {
  readonly store: ViewStore;
  /** Against the period before. */
  readonly change: number | null;
  readonly changePct: number | null;
  /** The same fiscal period last year, and the change against it. */
  readonly lastYear: number | null;
  readonly vsLastYear: number | null;
  /** One value per period of the table, newest first. */
  readonly values: readonly (number | null)[];
  /** Why each missing value is missing; null where there is a figure. */
  readonly reasons: readonly (string | null)[];
  readonly lastYearReason: string | null;
}

export interface InventoryCompsTable {
  readonly category: InventoryCategory;
  readonly label: string;
  readonly periods: readonly string[];
  readonly lastYearPeriod: string | null;
  readonly rows: readonly InventoryCompsRow[];
  readonly totals: InventoryCompsRow | null;
}

export interface InventoryView {
  /** "2026 P11"; null until the monthly file is imported. */
  readonly period: string | null;
  readonly periodDates: { readonly start: string; readonly end: string } | null;
  readonly cards: readonly HeadlineCard[];
  readonly rows: readonly InventoryRow[];
  readonly totals: InventoryRow | null;
  readonly cogsRows: readonly CogsRow[];
  readonly cogsTotals: CogsRow | null;
  readonly comps: readonly InventoryCompsTable[];
  /** Names the periods whose three categories print one amount, when a store shown has any. */
  readonly withheldNote: string | null;
}

const NO_CHANGE: InventoryChange = { start: null, end: null, change: null };

const COGS_AMOUNTS = [
  "rawBeginning", "lastOpenOrders", "lastPartialOrders", "purchases", "openOrders", "partialOrders", "rawTransfersOut", "rawTransfersIn",
  "rawEnding", "packagingStart", "packagingEnd", "cogProduced", "finishedBeginning", "finishedTransfersOut", "finishedTransfersIn",
  "finishedEnding", "cogsA", "revenue", "cogsB", "shrink",
] as const satisfies readonly (keyof InventoryCogsStore)[];

const totalStore = (stores: readonly ViewStore[]): ViewStore => ({
  id: "total",
  number: "",
  name: stores.length === 1 ? stores[0].name : `${stores.length} stores`,
  district: null,
});

/** "2026 P11" → "2025 P11". */
const yearBefore = (period: string) => `${Number(period.slice(0, 4)) - 1}${period.slice(4)}`;

export function buildInventory(payload: InventoryReportPayload | null, stores: readonly ViewStore[]): InventoryView {
  if (!payload) {
    return { period: null, periodDates: null, cards: [], rows: [], totals: null, cogsRows: [], cogsTotals: null, comps: [], withheldNote: null };
  }

  const rows: InventoryRow[] = stores.map((store) => {
    const found = payload.stores.find((entry) => entry.storeId === store.id);
    return {
      store,
      total: found?.total ?? NO_CHANGE,
      raw_materials: found?.raw_materials ?? NO_CHANGE,
      finished_goods: found?.finished_goods ?? NO_CHANGE,
      packaging: found?.packaging ?? NO_CHANGE,
    };
  });
  const sumChange = (pick: (row: InventoryRow) => InventoryChange): InventoryChange => ({
    start: sumAll(rows.map((row) => pick(row).start)),
    end: sumAll(rows.map((row) => pick(row).end)),
    change: sumAll(rows.map((row) => pick(row).change)),
  });
  const totals: InventoryRow | null = rows.length
    ? {
        store: totalStore(stores),
        total: sumChange((row) => row.total),
        raw_materials: sumChange((row) => row.raw_materials),
        finished_goods: sumChange((row) => row.finished_goods),
        packaging: sumChange((row) => row.packaging),
      }
    : null;

  const cogsRows: CogsRow[] = stores.map((store) => {
    const found = payload.cogs.find((entry) => entry.storeId === store.id);
    const amounts = Object.fromEntries(COGS_AMOUNTS.map((field) => [field, found?.[field] ?? null])) as Record<(typeof COGS_AMOUNTS)[number], number | null>;
    return { store, ...amounts, cogsAPct: found?.cogsAPct ?? null, cogsBPct: found?.cogsBPct ?? null };
  });
  const summed = Object.fromEntries(COGS_AMOUNTS.map((field) => [field, sumAll(cogsRows.map((row) => row[field]))])) as Record<(typeof COGS_AMOUNTS)[number], number | null>;
  const cogsTotals: CogsRow | null = cogsRows.length
    ? { store: totalStore(stores), ...summed, cogsAPct: ratio(summed.cogsA, summed.revenue), cogsBPct: ratio(summed.cogsB, summed.revenue) }
    : null;

  const withheld = payload.withheldComps.filter((entry) => stores.some((store) => store.id === entry.storeId));
  const isWithheld = new Set(withheld.map((entry) => `${entry.storeId}|${entry.period}`));
  const comps: InventoryCompsTable[] = payload.comps.map((tab) => {
    const lastYearPeriod = yearBefore(payload.period);
    const lastYearAt = tab.periods.indexOf(lastYearPeriod);
    const row = (store: ViewStore, values: readonly (number | null)[], reasonAt: (period: string) => string): InventoryCompsRow => {
      const [now = null, before = null] = values;
      const lastYear = lastYearAt < 0 ? null : (values[lastYearAt] ?? null);
      return {
        store,
        change: now === null || before === null ? null : now - before,
        changePct: change(now, before),
        lastYear,
        vsLastYear: change(now, lastYear),
        values,
        reasons: values.map((value, index) => (value === null ? reasonAt(tab.periods[index]) : null)),
        lastYearReason: lastYear === null ? (lastYearAt < 0 ? INVENTORY_REASON.cell : reasonAt(lastYearPeriod)) : null,
      };
    };
    const compsRows = stores.map((store) =>
      row(store, tab.periods.map((_, index) => tab.byStore[store.id]?.[index] ?? null), (period) =>
        isWithheld.has(`${store.id}|${period}`) ? INVENTORY_REASON.repeated : INVENTORY_REASON.cell,
      ),
    );
    return {
      category: tab.category,
      label: INVENTORY_CATEGORY_LABEL[tab.category],
      periods: tab.periods,
      lastYearPeriod: lastYearAt < 0 ? null : lastYearPeriod,
      rows: compsRows,
      totals: compsRows.length
        ? row(totalStore(stores), tab.periods.map((_, index) => sumAll(compsRows.map((entry) => entry.values[index]))), (period) =>
            withheld.some((entry) => entry.period === period) ? INVENTORY_REASON.repeated : INVENTORY_REASON.cell,
          )
        : null,
    };
  });

  const withheldPeriods = [...new Set(withheld.map((entry) => entry.period))];
  const withheldNote = withheldPeriods.length
    ? withheldPeriods
        .map((period) => {
          const names = stores.filter((store) => isWithheld.has(`${store.id}|${period}`)).map((store) => store.name);
          return `${period} (${names.length === stores.length && stores.length > 1 ? "every store shown" : names.join(", ")})`;
        })
        .join("; ") + ": the file prints the same amount for finished goods, raw materials and packaging, so these show as pending. They need correcting in the Inventory Report."
    : null;

  const cards: HeadlineCard[] =
    totals && cogsTotals
      ? [
          {
            id: "ending",
            label: "Ending inventory",
            value: fmtMoney(totals.total.end),
            helper: `Raw materials, finished goods and packaging. Started at ${fmtMoney(totals.total.start) ?? "pending"}.`,
            ...(totals.total.end === null ? { pendingReason: INVENTORY_REASON.cell } : {}),
            ...(totals.total.change !== null ? { note: `${signedMoney(totals.total.change)} in the period` } : {}),
          },
          {
            id: "cogs-a",
            label: "COGS A %",
            value: fmtPct(cogsTotals.cogsAPct),
            helper: `${fmtMoney(cogsTotals.cogsA) ?? "Pending"} of cost on ${fmtMoney(cogsTotals.revenue) ?? "pending"} revenue.`,
            ...(cogsTotals.cogsAPct === null ? { pendingReason: INVENTORY_REASON.cell } : {}),
          },
          {
            id: "cogs-b",
            label: "COGS B %",
            value: fmtPct(cogsTotals.cogsBPct),
            helper: `${fmtMoney(cogsTotals.cogsB) ?? "Pending"} of recipe cost for the items sold, on the same revenue.`,
            ...(cogsTotals.cogsBPct === null ? { pendingReason: INVENTORY_REASON.cell } : {}),
          },
          {
            id: "shrink",
            label: "Shrink",
            value: fmtMoney(cogsTotals.shrink),
            helper: "COGS A less COGS B: what was used beyond the recipe cost of the items sold.",
            ...(cogsTotals.shrink === null ? { pendingReason: INVENTORY_REASON.cell } : {}),
          },
        ]
      : [];

  return {
    period: payload.period,
    periodDates: { start: payload.periodStart, end: payload.asOf },
    cards,
    rows,
    totals,
    cogsRows,
    cogsTotals,
    comps,
    withheldNote,
  };
}

/** "+$1,200", "−$300". */
export function signedMoney(value: number | null): string | null {
  const text = fmtMoney(value === null ? null : Math.abs(value));
  if (text === null || value === null) return null;
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${text}`;
}

/** "What this period shows", for the Inventory tab. */
export function interpretInventory(inventory: InventoryView, scope: string): { headline: string | null; points: string[] } {
  if (!inventory.period) return { headline: null, points: [] };
  const points: string[] = [];
  const { totals, cogsTotals } = inventory;
  const span = inventory.periodDates ? fmtRange(inventory.periodDates.start, inventory.periodDates.end) : null;
  const headline =
    totals && totals.total.end !== null
      ? `Inventory at the end of ${inventory.period}${span ? ` (${span})` : ""} was ${fmtMoney(totals.total.end)} across ${scope}${
          totals.total.start !== null ? `, from ${fmtMoney(totals.total.start)} at the start` : ""
        }.`
      : null;
  if (cogsTotals && cogsTotals.cogsAPct !== null) {
    points.push(
      `COGS A was ${fmtPct(cogsTotals.cogsAPct)} of revenue${cogsTotals.cogsBPct !== null ? ` and COGS B ${fmtPct(cogsTotals.cogsBPct)}` : ""}${
        cogsTotals.shrink !== null ? `; shrink, the difference, was ${fmtMoney(cogsTotals.shrink)}` : ""
      }.`,
    );
  }
  const ranked = inventory.cogsRows.filter((row) => row.shrink !== null).sort((a, b) => (b.shrink ?? 0) - (a.shrink ?? 0));
  if (ranked.length > 1 && (ranked[0].shrink ?? 0) > 0) points.push(`${ranked[0].store.name} had the most shrink (${fmtMoney(ranked[0].shrink)}).`);
  const below = ranked.filter((row) => (row.shrink ?? 0) < 0);
  if (below.length > 0) {
    points.push(`Shrink is below zero at ${below.map((row) => `${row.store.name} (${fmtMoney(row.shrink)})`).join(", ")}: COGS A came out under COGS B there, so check that period's counts, orders and transfers.`);
  }
  if (inventory.withheldNote) points.push(inventory.withheldNote);
  if (inventory.periodDates) points.push(`The Inventory Report is monthly: this is the whole of ${inventory.period}, through ${fmtDate(inventory.periodDates.end)}, whatever window the other tabs show.`);
  return { headline, points };
}
