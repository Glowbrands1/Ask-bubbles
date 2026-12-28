import Link from "next/link";

import { Notice } from "@/components/ui/feedback";
import { ScrollTable } from "@/components/ui/layout";
import { ReportFrame } from "@/features/reports/report-frame";
import type { ReportRoute } from "@/features/reports/reports-routes";
import {
  change,
  fmtChange,
  fmtBatches,
  fmtCount,
  fmtDate,
  fmtDay,
  fmtHours,
  fmtMoney,
  fmtPct,
  fmtRange,
} from "@/lib/reporting/store-performance/format";
import {
  INVENTORY_REASON,
  signedMoney,
  type CogsRow,
  type InventoryCompsRow,
  type InventoryRow,
} from "@/lib/reporting/store-performance/build-inventory";
import { WINDOW_LABEL, type WindowKey } from "@/lib/reporting/store-performance/types";
import {
  PENDING_REASON,
  TAB_LABEL,
  fmtDayRuns,
  type CategoryFullnessRow,
  type DayRow,
  type HeadlineCard,
  type LaborRow,
  type ParItemRow,
  type PlanGap,
  type ProductionRow,
  type ReviewFlagRow,
  type SalesRow,
  type StorePerformanceTab,
  type StorePerformanceView,
  type ViewStore,
  type WeeklyNeedItemRow,
  type WeeklyNeedStoreRow,
} from "@/lib/reporting/store-performance/view";
import { cn } from "@/lib/utils/cn";

import { DataStatusPanel } from "./data-status-panel";
import { StorePerformanceImportPanel } from "./import-panel";
import { LinkPicker, WeekPicker } from "./week-picker";
import { OrPending, Pending } from "./pending";
import { SalesByStoreChart } from "./sales-chart";

/**
 * ============================================================================
 * STORE PERFORMANCE — THE PAGE (Pau, 14 Dec 2026)
 * ============================================================================
 *
 * Laid out like the sibling app's performance report, in Bubbles
 * teal: the band, view tabs, one row of filter chips, "What this period
 * shows", the headline cards, the chart, the strongest and weakest stores, and
 * the detail tables. Everything is rendered from `StorePerformanceView`
 * (`src/lib/reporting/store-performance/view.ts`), the same object the AI's
 * reader returns, so the page and the chat say the same thing.
 *
 * FILTERS ARE LINKS. Tab, window, district, store and report date live in the
 * URL: a pasted link reproduces the view, and Back undoes one change.
 *
 * A missing figure is a Pending pill with its reason, never a zero; in the
 * Week window the pill reads "No data" (Pau, 14 Dec 2026: "No estimates:
 * anything missing shows No data").
 */

type Params = Record<string, string | undefined>;

export function StorePerformanceReport({
  report,
  view,
  params,
  basePath,
  scopeNotice,
  canImport,
  canSeeDataStatus = false,
  sourceDownloads = null,
}: {
  report: ReportRoute;
  view: StorePerformanceView;
  params: Params;
  basePath: string;
  scopeNotice: string | null;
  canImport: boolean;
  /** The Data status tab: only the people on BCS_DATA_STATUS_EMAILS (Pau, 17 Dec 2026), `mayViewBcsDataStatus`. */
  canSeeDataStatus?: boolean;
  /** Administrators only: the kept original file's id per source kind (`source-files.ts`); null hides the downloads. */
  sourceDownloads?: Readonly<Record<string, string>> | null;
}) {
  const href = (change: Params) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...params, ...change })) if (value) next.set(key, value);
    const query = next.toString();
    return query ? `${basePath}?${query}` : basePath;
  };
  const { tab } = view.filters;
  // Data status is its own tab (Pau, 15 Dec 2026: "should be a separate tab"), for the named people only (Pau, 17 Dec
  // 2026: "make sure only [four people] can see this view"). Anyone else asking for it gets the report's default view.
  const dataStatusTab = canSeeDataStatus && params.tab === DATA_STATUS_TAB;

  return (
    <ReportFrame
      report={report}
      note="Daily reports are added every day at 6:50 AM CT and refreshed at 6:00 PM CT to catch any timecard edits managers made that day."
      provenance={<Provenance view={view} />}
      filters={
        <div className="flex w-full min-w-0 flex-col gap-3">
          <ViewTabs active={dataStatusTab ? DATA_STATUS_TAB : tab} href={href} withDataStatus={canSeeDataStatus} />
          {!dataStatusTab && view.hasData && view.storeChoices.length > 0 ? <Filters view={view} href={href} /> : null}
        </div>
      }
    >
      {dataStatusTab ? <DataStatusPanel /> : null}

      {!dataStatusTab && scopeNotice ? <Notice>{scopeNotice}</Notice> : null}

      {dataStatusTab ? null : view.hasData && view.storeChoices.length === 0 ? (
        <Notice tone="attention" title="None of this report's stores are on your assignment">
          Store Performance covers seven stores (0066 Kearney, 0067 Bellevue, 0219 Lee&apos;s Summit, 0225 Sioux Falls, 0236 Grand
          Island, 0264 Omaha Dodge, 0309 Sioux Falls Dawley Farms). Figures are shown only for the stores you are assigned to.
        </Notice>
      ) : !view.hasData ? (
        <Notice tone="attention" title="No report files are imported yet">
          This report reads Buff City Soap&apos;s own files: the BCS Daily Summary, Consolidated, Labor Review, Production and
          Production &amp; Waste Events workbooks, the monthly Inventory Report, and the Woven scheduled-hours, Labor Plan and daily Labor Plan CSVs.{" "}
          {canImport ? "Import them below." : "An administrator imports them on this page."} Nothing on this page is sample data.
        </Notice>
      ) : (
        <>
          <Summary view={view} />
          {tab === "sales" ? <SalesTab view={view} /> : null}
          {tab === "labor" ? <LaborTab view={view} /> : null}
          {tab === "production" ? <ProductionTab view={view} /> : null}
          {tab === "inventory" ? <InventoryTab view={view} /> : null}
          <Sources view={view} downloads={sourceDownloads} />
        </>
      )}

      {canImport && !dataStatusTab ? <StorePerformanceImportPanel /> : null}
    </ReportFrame>
  );
}

/* ------------------------------------------------------------- chrome --- */

function Provenance({ view }: { view: StorePerformanceView }) {
  // The Inventory tab has its own month: the band never puts the daily files' period or date over it.
  const inventoryTab = view.filters.tab === "inventory";
  const period = inventoryTab ? view.inventory.period : view.periodLabel;
  const through = inventoryTab ? (view.inventory.periodDates?.end ?? null) : view.asOf;
  if (!through) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:self-end">
      {period ? <BandChip>{period}</BandChip> : null}
      <BandChip>Through {fmtDate(through)}</BandChip>
      <BandChip>
        {view.stores.length} of {view.storeChoices.length} stores
      </BandChip>
    </div>
  );
}

function BandChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-surface/85 px-2.5 py-1 text-[11px] font-bold text-foreground tabular-nums">{children}</span>
  );
}

/** The administrators' Data status tab (`?tab=data-status`): the BCS nightly run. Not one of the report's views. */
export const DATA_STATUS_TAB = "data-status" as const;
type ViewTab = StorePerformanceTab | typeof DATA_STATUS_TAB;
const DATA_STATUS_LABEL = "Data status";

function ViewTabs({ active, href, withDataStatus }: { active: ViewTab; href: (change: Params) => string; withDataStatus: boolean }) {
  const tabs: ViewTab[] = [...(Object.keys(TAB_LABEL) as StorePerformanceTab[]), ...(withDataStatus ? [DATA_STATUS_TAB as ViewTab] : [])];
  return (
    <nav aria-label="Report views" className="-mx-5 -mt-3.5 flex items-center gap-1 overflow-x-auto border-b border-border px-4 sm:-mx-6 sm:px-5">
      {tabs.map((tab) => (
        <Link
          key={tab}
          href={href({ tab: tab === "sales" ? undefined : tab })}
          scroll={false}
          aria-current={tab === active ? "page" : undefined}
          className={cn(
            "-mb-px shrink-0 border-b-[3px] px-3.5 py-3 text-[10.5px] font-black tracking-[0.1em] whitespace-nowrap uppercase transition-colors",
            tab === active ? "border-brand-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab === DATA_STATUS_TAB ? DATA_STATUS_LABEL : TAB_LABEL[tab]}
        </Link>
      ))}
    </nav>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap transition-colors",
        active
          ? "border-primary bg-primary-soft text-primary-soft-foreground"
          : "border-border bg-surface text-muted-foreground hover:bg-hover-surface hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}

function ChipGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="eyebrow mr-0.5 shrink-0">{label}</span>
      {children}
    </div>
  );
}

function Filters({ view, href }: { view: StorePerformanceView; href: (change: Params) => string }) {
  const { filters } = view;
  // Production & Waste comes for the period to date or by fiscal week; the other windows are sales and labor only.
  // The Inventory Report is for one whole fiscal period, so it has no window to choose.
  const windows = filters.tab === "inventory" ? [] : filters.tab === "production" ? view.windowsAvailable.filter((key) => key === "ptd" || key === "week") : view.windowsAvailable;
  const activeWindow = filters.tab === "production" && filters.window !== "week" ? "ptd" : filters.window;
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      {view.reportDates.length > 1 ? (
        <ChipGroup label="Report date">
          <LinkPicker
            label="Report date"
            value={view.reportDate ?? view.reportDates[0]!}
            options={view.reportDates.map((date, index) => ({ key: date, label: fmtDate(date) ?? date, href: href({ date: index === 0 ? undefined : date }) }))}
          />
        </ChipGroup>
      ) : null}
      {windows.length > 0 ? (
        <ChipGroup label="Window">
          {windows.map((key: WindowKey) => (
            <Chip key={key} href={href({ window: key === "ptd" ? undefined : key, week: undefined })} active={key === activeWindow}>
              {WINDOW_LABEL[key]}
            </Chip>
          ))}
          {filters.window === "week" && filters.week && view.weekChoices.length > 0 ? (
            <WeekPicker
              value={filters.week}
              options={view.weekChoices.map((choice, index) => ({ ...choice, href: href({ window: "week", week: index === 0 ? undefined : choice.key }) }))}
            />
          ) : null}
        </ChipGroup>
      ) : null}
      {view.districts.length > 1 ? (
        <ChipGroup label="District">
          <Chip href={href({ district: undefined, store: undefined })} active={!filters.district}>
            All districts
          </Chip>
          {view.districts.map((district) => (
            <Chip key={district} href={href({ district, store: undefined })} active={filters.district === district}>
              {district}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}
      {view.storeChoices.length > 1 ? (
        <ChipGroup label="Store">
          <Chip href={href({ store: undefined })} active={!filters.storeId}>
            All stores
          </Chip>
          {view.storeChoices
            .filter((store) => !filters.district || store.district === filters.district)
            .map((store) => (
              <Chip key={store.id} href={href({ store: store.number })} active={filters.storeId === store.id}>
                {store.number} {store.name}
              </Chip>
            ))}
        </ChipGroup>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------ summary --- */

function Summary({ view }: { view: StorePerformanceView }) {
  const { headline, points } = view.summary;
  if (!headline && points.length === 0) return null;
  return (
    <section className="rounded-[var(--radius-lg)] border border-primary/25 bg-primary-soft/60 p-5">
      <h2 className="eyebrow text-primary-soft-foreground">What this period shows</h2>
      {headline ? <p className="mt-2 text-[15px] leading-snug font-semibold text-foreground">{headline}</p> : null}
      {points.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5">
          {points.map((point) => (
            <li key={point} className="flex gap-2 text-[13.5px] leading-snug text-muted-foreground">
              <span aria-hidden className="select-none">
                •
              </span>
              <span>{point}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Cards({ cards, m }: { cards: readonly HeadlineCard[]; m: boolean }) {
  if (cards.length === 0) return null;
  return (
    <div className={cn("stat-grid grid-cols-1 sm:grid-cols-2", cards.length >= 5 ? "xl:grid-cols-5" : "xl:grid-cols-4")}>
      {cards.map((card) => {
        const behind = card.change !== undefined && card.change !== null && card.change < 0;
        return (
          <div key={card.id}>
            <p className="eyebrow">{card.label}</p>
            <p className="mt-2 text-[26px] leading-none font-bold tracking-tight text-foreground tabular-nums">
              {card.value ?? <Pending m={m} reason={card.pendingReason} label={card.pendingLabel} className="align-middle text-[11px]" />}
            </p>
            {card.note ? <p className="mt-1.5 text-[11px] font-semibold text-muted-foreground">{card.note}</p> : null}
            {card.changeLabel ? (
              <p className={cn("mt-1.5 text-[11px] font-bold tabular-nums", behind ? "text-measure-flagged-foreground" : "text-primary")}>
                {card.changeLabel}
              </p>
            ) : card.value !== null && card.pendingReason && !card.pendingLabel ? (
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                vs last year <Pending m={m} reason={card.pendingReason} />
              </p>
            ) : null}
            <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{card.helper}</p>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------- tables --- */

interface Column<T> {
  readonly key: string;
  readonly label: string;
  readonly hint?: string;
  /** Hover text on the column header (the th's `title`). */
  readonly tooltip?: string;
  readonly align?: "left" | "right";
  render(row: T): React.ReactNode;
}

function Table<T>({
  rows,
  columns,
  rowKey,
  footer,
  minWidth = 760,
  caption,
}: {
  rows: readonly T[];
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  footer?: T | null;
  minWidth?: number;
  caption: string;
}) {
  const cell = (column: Column<T>) => cn("px-3 py-2", column.align === "right" ? "text-right tabular-nums" : "text-left");
  return (
    <ScrollTable>
      <table className="w-full border-collapse text-sm" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border">
            {columns.map((column) => (
              <th key={column.key} scope="col" title={column.tooltip} className={cn(cell(column), "align-bottom")}>
                <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{column.label}</span>
                {column.hint ? <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">{column.hint}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-border last:border-0">
              {columns.map((column) => (
                <td key={column.key} className={cell(column)}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer ? (
          <tfoot>
            <tr className="border-t border-border-strong bg-surface-muted font-semibold">
              {columns.map((column) => (
                <td key={column.key} className={cell(column)}>
                  {column.render(footer)}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </ScrollTable>
  );
}

function Panel({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-lg)] border border-border bg-surface px-5 pt-4.5 pb-4 shadow-soft">
      <h3 className="text-[16px] font-bold text-foreground">{title}</h3>
      {description ? <p className="mt-1 mb-3 text-[11.5px] leading-snug text-muted-foreground">{description}</p> : <div className="mb-3" />}
      {children}
    </section>
  );
}

function storeLabel(store: ViewStore) {
  return store.id === "total" ? (
    <span className="whitespace-nowrap">Total · {store.name}</span>
  ) : (
    <span className="whitespace-nowrap">
      <span className="font-semibold text-foreground">{store.name}</span>{" "}
      <span className="text-[11px] text-muted-foreground tabular-nums">{store.number}</span>
    </span>
  );
}

function Delta({ value, reason, m }: { value: number | null; reason?: string; m: boolean }) {
  if (value === null) return <Pending reason={reason} m={m} />;
  return <span className={cn("font-semibold", value < 0 ? "text-measure-flagged-foreground" : "text-primary")}>{fmtChange(value)}</span>;
}

/* --------------------------------------------------------------- sales --- */

function SalesTab({ view }: { view: StorePerformanceView }) {
  const m = view.filters.window === "week";
  const { sales } = view;
  const ly = m ? PENDING_REASON.week_ly : PENDING_REASON.ly;
  const columns: Column<SalesRow>[] = [
    { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
    { key: "in-store", label: "In-store net", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.inStoreNet)} /> },
    { key: "ly", label: "Last year", hint: "Same fiscal days", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.lyNet)} reason={ly} /> },
    { key: "vs-ly", label: "vs LY", align: "right", render: (row) => <Delta m={m} value={row.vsLy} reason={ly} /> },
    { key: "sfs", label: "SFS", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.sfsNet)} reason={m ? PENDING_REASON.week_sfs : "No ship-from-store feed for this window."} /> },
    { key: "bopis", label: "BOPIS", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.bopisNet)} reason={m ? PENDING_REASON.week_sfs : "No BOPIS feed for this window."} /> },
    { key: "total", label: "Total net", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.totalNet)} /> },
    { key: "tx", label: "Transactions", align: "right", render: (row) => <OrPending m={m} value={fmtCount(row.transactions)} /> },
    { key: "tx-ly", label: "Tx vs LY", align: "right", render: (row) => <Delta m={m} value={row.transactionsVsLy} reason={ly} /> },
    { key: "aov", label: "Avg ticket", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.avgTicket, true)} /> },
    { key: "aov-ly", label: "Ticket vs LY", align: "right", render: (row) => <Delta m={m} value={row.avgTicketVsLy} reason={ly} /> },
    { key: "labor", label: "Labor %", tooltip: LABOR_COST_NOTE, align: "right", render: (row) => <OrPending m={m} value={fmtPct(row.laborPct)} /> },
    ...(view.filters.window === "ptd"
      ? [{ key: "rank", label: "KPI rank", align: "right" as const, render: (row: SalesRow) => (row.store.id === "total" ? null : <OrPending m={m} value={fmtCount(row.kpiRank)} />) }]
      : []),
  ];
  const span = view.windowDates ? fmtRange(view.windowDates.start, view.windowDates.end) : null;
  const showLastYear = sales.rows.some((row) => row.lyNet !== null);

  return (
    <>
      <Cards cards={sales.cards} m={m} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="Sales by store"
          description={`In-store net sales, ${view.windowLabel.toLowerCase()}${span ? ` (${span})` : ""}, against the same fiscal days last year.`}
        >
          {sales.rows.every((row) => row.inStoreNet === null) ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No data: the imported files have no in-store sales for {m ? "every day of this week" : "this window"}.
            </p>
          ) : (
            <div style={{ height: Math.max(220, sales.rows.length * 46 + 40) }}>
              <SalesByStoreChart
                showLastYear={showLastYear}
                rows={sales.rows.map((row) => ({ name: `${row.store.name}`, thisYear: row.inStoreNet, lastYear: row.lyNet }))}
              />
            </div>
          )}
        </Panel>
        <Movers view={view} />
      </div>
      <Panel
        title="Store detail"
        description={`${view.windowLabel}${span ? `, ${span}` : ""}. ${m ? "Added up from the Consolidated pack's day-by-day rows (Revel); a store missing any day of the week shows No data." : "From the BCS Daily Summary."}`}
      >
        <Table caption="Sales by store" rows={sales.rows} columns={columns} rowKey={(row) => row.store.id} footer={sales.rows.length > 1 ? sales.totals : null} minWidth={1120} />
      </Panel>
      {sales.periods.length > 0 ? <PeriodTable view={view} /> : null}
      {sales.priorPeriods.length > 0 ? <PriorPeriodTable view={view} /> : null}
    </>
  );
}

function Movers({ view }: { view: StorePerformanceView }) {
  const { strongest, weakest } = view.sales;
  const list = (title: string, movers: typeof strongest, tone: "up" | "down") => (
    <div>
      <p className="eyebrow">{title}</p>
      <ol className="mt-2 space-y-2">
        {movers.map((mover) => (
          <li key={mover.store.id} className="flex items-baseline justify-between gap-3 border-b border-border-hairline pb-2 last:border-0">
            <span className="min-w-0 text-[13.5px]">
              <span className="font-semibold text-foreground">{mover.store.name}</span>{" "}
              <span className="text-[11px] text-muted-foreground">{mover.store.number}</span>
              <span className="block text-[11.5px] text-muted-foreground">
                {fmtMoney(mover.inStoreNet)} vs {fmtMoney(mover.lyNet)}
              </span>
            </span>
            <span className={cn("text-[18px] font-bold tabular-nums", tone === "down" && mover.vsLy < 0 ? "text-measure-flagged-foreground" : "text-primary")}>
              {fmtChange(mover.vsLy)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
  return (
    <section className="rounded-[var(--radius-lg)] border border-border bg-surface px-5 pt-4.5 pb-5 shadow-raised">
      <h3 className="text-[16px] font-bold text-foreground">Strongest and weakest stores</h3>
      <p className="mt-1 mb-4 text-[11.5px] leading-snug text-muted-foreground">In-store net sales against the same days last year.</p>
      {strongest.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {view.stores.length < 2
            ? "Choose more than one store to compare."
            : view.filters.window === "week"
              ? "No data: the files carry no day-by-day sales for last year, so stores are not ranked for a chosen week."
              : "Last year's figures for this window are pending, so stores are not ranked."}
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1">
          {list("Strongest", strongest, "up")}
          {list("Weakest", weakest, "down")}
        </div>
      )}
    </section>
  );
}

function PeriodTable({ view }: { view: StorePerformanceView }) {
  const m = view.filters.window === "week";
  const { periods } = view.sales;
  const rows = view.stores;
  const columns: Column<ViewStore>[] = [
    { key: "store", label: "Store", render: (store) => storeLabel(store) },
    ...periods.map((period, index) => ({
      key: period.label,
      label: period.label,
      hint: periodSpan(periods[index - 1]?.end ?? null, period.end),
      align: "right" as const,
      render: (store: ViewStore) =>
        store.id === "total" ? (
          <OrPending m={m} value={fmtMoney(sumOrNull(rows.map((row) => period.byStore[row.id] ?? null)))} />
        ) : (
          <OrPending m={m} value={fmtMoney(period.byStore[store.id] ?? null)} />
        ),
    })),
  ];
  return (
    <Panel
      title="In-store net sales by fiscal period"
      description="This fiscal year's periods (P1–P12), from the Consolidated pack's Rev By Day tab. The current period is to date."
    >
      <Table
        caption="In-store net sales by fiscal period"
        rows={rows}
        columns={columns}
        rowKey={(store) => store.id}
        footer={rows.length > 1 ? { id: "total", number: "", name: `${rows.length} stores`, district: null } : null}
        minWidth={1100}
      />
    </Panel>
  );
}

/**
 * LTP – PRIOR PERIODS NET SALES BY STORE (Dec 2026): the Daily Summary's LTP tab as it is, newest period first, one
 * row per store in scope and a total. From P7-26 the figures are in-store + SFS + BOPIS; P6-26 and older in-store
 * only. An empty cell stays blank, never $0.
 */
function PriorPeriodTable({ view }: { view: StorePerformanceView }) {
  const { priorPeriods } = view.sales;
  const rows = view.stores;
  const blank = (value: number | null) => (value === null ? null : fmtMoney(value));
  const columns: Column<ViewStore>[] = [
    { key: "store", label: "Store", render: (store) => storeLabel(store) },
    ...priorPeriods.map((period) => ({
      key: period.label,
      label: period.label,
      hint: period.basis,
      align: "right" as const,
      render: (store: ViewStore) => blank(store.id === "total" ? period.total : (period.byStore[store.id] ?? null)),
    })),
  ];
  return (
    <Panel
      title="LTP – prior periods net sales by store"
      description="Net sales by fiscal period from the BCS Daily Summary's LTP tab, newest first. P7-26 onward is in-store + SFS + BOPIS; P6-26 and older is in-store only. A blank cell has no figure in the file."
    >
      <Table
        caption="LTP – prior periods net sales by store"
        rows={rows}
        columns={columns}
        rowKey={(store) => store.id}
        footer={rows.length > 1 ? { id: "total", number: "", name: `${rows.length} stores`, district: null } : null}
        minWidth={Math.max(1100, 160 + priorPeriods.length * 96)}
      />
    </Panel>
  );
}

/** A fiscal period's dates, "Nov 23 – Jan 3", from the period before's last day; the first says only where it ends. */
function periodSpan(previousEnd: string | null, end: string | null): string | undefined {
  if (!end) return undefined;
  if (!previousEnd) return `to ${fmtDate(end, false)}`;
  const start = new Date(`${previousEnd}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 1);
  return `${fmtDate(start.toISOString().slice(0, 10), false)} – ${fmtDate(end, false)}`;
}

function sumOrNull(values: readonly (number | null)[]): number | null {
  if (values.length === 0 || values.some((value) => value === null)) return null;
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

/* --------------------------------------------------------------- labor --- */

/** Where Labor $ comes from, shown under the Labor table and on the Labor $ / Labor % headers. Text only. */
const LABOR_COST_NOTE =
  "Labor $ comes from Revel wages and is refreshed nightly for the last 14 days, so recent days may change as managers edit timecards.";

function LaborTab({ view }: { view: StorePerformanceView }) {
  const m = view.filters.window === "week";
  const { labor } = view;
  const span = view.windowDates ? fmtRange(view.windowDates.start, view.windowDates.end) : null;
  const lySpan = view.windowDates ? fmtRange(view.windowDates.lyStart, view.windowDates.lyEnd) : null;
  const scheduleReason = view.filters.window === "day" || m ? PENDING_REASON.schedule_missing : PENDING_REASON.labor_review_missing;
  const planHint = labor.planDays ? (labor.planDays.count === 1 ? "Woven, the day" : `Woven, ${labor.planDays.count} days`) : "Woven, by day";
  /** "Pending" with the missing dates written under it, so they are seen without hovering. */
  const planCell = (value: string | null, gap: PlanGap | null, pendingDays: readonly string[]) =>
    value !== null || !gap ? (
      <OrPending m={m} value={value} reason={gap?.reason} label={gap?.label} />
    ) : (
      <span className="inline-flex flex-col items-end gap-0.5">
        <Pending reason={gap.reason} label={gap.label} />
        {pendingDays.length > 0 ? <span className="text-[11px] whitespace-nowrap text-muted-foreground">No plan: {fmtDayRuns(pendingDays)}</span> : null}
      </span>
    );
  const columns: Column<LaborRow>[] = [
    { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
    { key: "sales", label: "In-store net", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.inStoreNet)} /> },
    { key: "sched", label: "Scheduled", hint: labor.scheduledSource, align: "right", render: (row) => <OrPending m={m} value={fmtHours(row.scheduledHours)} reason={scheduleReason} /> },
    { key: "sched-ly", label: "Scheduled LY", hint: "Woven CSV", align: "right", render: (row) => <OrPending m={m} value={fmtHours(row.scheduledHoursLy)} reason={PENDING_REASON.schedule_missing} /> },
    { key: "sched-vs", label: "vs LY", align: "right", render: (row) => <Delta m={m} value={row.scheduledVsLy} /> },
    { key: "sph", label: "Sales / sched. hr", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.salesPerScheduledHour, true)} /> },
    { key: "sph-ly", label: "LY", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.salesPerScheduledHourLy, true)} reason={m ? PENDING_REASON.week_ly : PENDING_REASON.ly} /> },
    { key: "sph-vs", label: "vs LY", align: "right", render: (row) => <Delta m={m} value={row.salesPerHourVsLy} /> },
    { key: "revel", label: "Worked (Revel)", align: "right", render: (row) => <OrPending m={m} value={fmtHours(row.revelHours)} /> },
    { key: "plan", label: "Labor Plan", hint: planHint, align: "right", render: (row) => planCell(fmtHours(row.laborPlan), row.laborPlanGap, row.planPendingDays) },
    { key: "pct-plan", label: "Actual % of Plan", hint: "Revel ÷ plan", align: "right", render: (row) => <OrPending m={m} value={fmtPct(row.actualPctOfPlan)} reason={row.actualPctGap?.reason} label={row.actualPctGap?.label} /> },
    { key: "cost", label: "Labor $", tooltip: LABOR_COST_NOTE, align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.laborCost)} /> },
    {
      key: "cost-ly",
      label: "Labor $ LY",
      tooltip: LABOR_COST_NOTE,
      align: "right",
      render: (row) => <OrPending m={m} value={fmtMoney(row.laborCostLy)} reason={row.laborCostLyReason ?? (m ? PENDING_REASON.week_ly : PENDING_REASON.ly)} />,
    },
  ];

  return (
    <>
      <Cards cards={labor.cards} m={m} />
      <Panel
        title="Sales and scheduled hours by store"
        description={`${view.windowLabel}${span ? `, ${span}` : ""}; last year ${lySpan ?? "pending"}. Scheduled hours: ${labor.scheduledSource}; last year's from the Woven CSV. Sales per scheduled hour uses in-store net sales.`}
      >
        <Table caption="Labor by store" rows={labor.rows} columns={columns} rowKey={(row) => row.store.id} footer={labor.rows.length > 1 ? labor.totals : null} minWidth={1400} />
        <p className="mt-3 text-[11.5px] leading-snug text-muted-foreground">{LABOR_COST_NOTE}</p>
        {labor.laborCostLyNote ? (
          <p className="mt-1.5 text-[11.5px] leading-snug text-muted-foreground" data-testid="labor-ly-withheld-note">
            {labor.laborCostLyNote}
          </p>
        ) : null}
      </Panel>
      {labor.weeks.length > 0 ? (
        <Panel title="Scheduled hours by week" description={"This period's weeks from the Labor Review; last year from the Woven CSV for the same fiscal days (364 days earlier). Labor Plan from Woven's daily Labor Plan, for each week's days."}>
          <Table
            caption="Scheduled hours by week"
            rows={labor.weeks}
            rowKey={(week) => week.label}
            minWidth={640}
            columns={[
              { key: "week", label: "Week", render: (week) => <span className="font-semibold text-foreground">{week.label}</span> },
              { key: "dates", label: "Dates", render: (week) => fmtRange(week.start, week.end) ?? <Pending m={m} /> },
              { key: "sched", label: "Scheduled", align: "right", render: (week) => <OrPending m={m} value={fmtHours(week.scheduledHours)} reason={PENDING_REASON.labor_review_missing} /> },
              { key: "ly", label: "Scheduled LY", align: "right", render: (week) => <OrPending m={m} value={fmtHours(week.scheduledHoursLy)} reason={PENDING_REASON.schedule_missing} /> },
              { key: "vs", label: "vs LY", align: "right", render: (week) => <Delta m={m} value={change(week.scheduledHours, week.scheduledHoursLy)} /> },
              { key: "revel", label: "Worked (Revel)", align: "right", render: (week) => <OrPending m={m} value={fmtHours(week.revelHours)} /> },
              { key: "plan", label: "Labor Plan", hint: "Woven, daily", align: "right", render: (week) => planCell(fmtHours(week.laborPlan), week.laborPlanGap, week.planPendingDays) },
              { key: "pct-plan", label: "Actual % of Plan", align: "right", render: (week) => <OrPending m={m} value={fmtPct(week.actualPctOfPlan)} reason={week.laborPlanGap?.reason ?? PENDING_REASON.plan_worked_missing} label={week.laborPlanGap?.label} /> },
            ]}
          />
        </Panel>
      ) : null}
      {labor.days.length > 0 ? (
        <Panel
          title="Day by day"
          description={`Woven scheduled hours for each day and the same weekday last year, with Revel in-store net sales and hours worked, and Woven's daily Labor Plan.`}
        >
          <DayTable days={labor.days} m={m} plan />
        </Panel>
      ) : null}
      {labor.upcoming.length > 0 ? (
        <Panel
          title="Rest of the period"
          description={`Woven's schedule from ${fmtDate(labor.upcoming[0].date, false)} to the end of the period (${fmtDate(labor.periodEnd)}). Days not published yet show as ${m ? "No data" : "pending"}.`}
        >
          <DayTable days={labor.upcoming} upcoming m={m} />
        </Panel>
      ) : null}
    </>
  );
}

/**
 * A day's vs LY. On a holiday the stores are closed and the zeros are real, so a change that cannot be worked out
 * says the holiday instead of Pending (Pau, 17 Dec 2026: "instead of saying pending here, say thanksgiving").
 */
function DayDelta({ day, m }: { day: DayRow; m: boolean }) {
  const value = change(day.scheduledHours, day.scheduledHoursLy);
  const holiday = day.holiday ?? (day.holidayLy ? `${day.holidayLy} LY` : null);
  if (value !== null || !holiday) return <Delta m={m} value={value} />;
  return (
    <span
      title={day.holiday ? `Stores closed for ${day.holiday}.` : `Stores were closed for ${day.holidayLy} on the same weekday last year.`}
      className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase"
    >
      {holiday}
    </span>
  );
}

function DayTable({ days, upcoming = false, m, plan = false }: { days: readonly DayRow[]; upcoming?: boolean; m: boolean; plan?: boolean }) {
  const columns: Column<DayRow>[] = [
    { key: "date", label: "Date", render: (day) => <span className="font-medium text-foreground">{fmtDay(day.date)}</span> },
    ...(upcoming ? [] : [{ key: "sales", label: "In-store net", align: "right" as const, render: (day: DayRow) => <OrPending m={m} value={fmtMoney(day.netSales)} /> }]),
    {
      key: "sched",
      label: "Scheduled",
      align: "right",
      render: (day) =>
        day.scheduledHours !== null ? (
          fmtHours(day.scheduledHours)
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <Pending m={m} reason={PENDING_REASON.not_published} />
            {day.unpublishedStores > 0 ? <span className="text-[11px] text-muted-foreground">{day.unpublishedStores} not published</span> : null}
          </span>
        ),
    },
    { key: "ly", label: "Scheduled LY", hint: "Same weekday", align: "right", render: (day) => <OrPending m={m} value={fmtHours(day.scheduledHoursLy)} reason={PENDING_REASON.schedule_missing} /> },
    { key: "vs", label: "vs LY", align: "right", render: (day) => <DayDelta day={day} m={m} /> },
    ...(upcoming
      ? []
      : [
          { key: "revel", label: "Worked (Revel)", align: "right" as const, render: (day: DayRow) => <OrPending m={m} value={fmtHours(day.revelHours)} /> },
        ]),
    ...(plan
      ? [{ key: "plan", label: "Labor Plan", hint: "Woven, daily", align: "right" as const, render: (day: DayRow) => <OrPending value={fmtHours(day.laborPlan)} reason={`No daily Labor Plan from Woven yet for ${fmtDate(day.date, false)} for at least one store. A missing day is never estimated.`} /> }]
      : []),
  ];
  return <Table caption={upcoming ? "Upcoming schedule" : "Day by day"} rows={days} columns={columns} rowKey={(day) => day.date} minWidth={upcoming ? 560 : 820} />;
}

/* ---------------------------------------------------------- production --- */

function FullnessPct({ value }: { value: number | null }) {
  const text = fmtPct(value);
  if (text === null) return <OrPending value={null} reason="The nightly production file has no fullness for this row." />;
  const tone = value !== null && value < 0.75 ? "font-semibold text-red-700" : value !== null && value >= 1 ? "font-semibold text-green-700" : undefined;
  return <span className={tone}>{text}</span>;
}

function ProductionTab({ view }: { view: StorePerformanceView }) {
  const m = view.filters.window === "week";
  const { production } = view;
  const oneStore = view.stores.length === 1;
  const showCostStatus = production.parItems.some((item) => item.costStatus);
  const columns: Column<ProductionRow>[] = [
    { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
    { key: "waste", label: "Waste $", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.wasteTotal, true)} /> },
    { key: "fg-qty", label: "Finished goods", hint: "Qty wasted", align: "right", render: (row) => <OrPending m={m} value={fmtCount(row.finishedGoodQty)} /> },
    { key: "fg", label: "Finished goods $", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.finishedGoodValue, true)} /> },
    { key: "raw", label: "Raw material $", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.rawMaterial, true)} /> },
    { key: "pack", label: "Packaging $", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.packaging, true)} /> },
    { key: "events", label: "Production entries", align: "right", render: (row) => <OrPending m={m} value={fmtCount(row.productionEvents)} /> },
    { key: "days", label: "Days entered", align: "right", render: (row) => (row.store.id === "total" ? null : <OrPending m={m} value={fmtCount(row.productionDays)} />) },
    { key: "units", label: "Units produced", align: "right", render: (row) => <OrPending m={m} value={fmtCount(row.unitsProduced)} /> },
    { key: "value", label: "Production value", align: "right", render: (row) => <OrPending m={m} value={fmtMoney(row.productionValue)} /> },
    { key: "onhand", label: "On hand", hint: "Units", align: "right", render: (row) => <OrPending m={m} value={fmtCount(row.onHandUnits)} /> },
    { key: "par-units", label: "Par", hint: "Units", align: "right", render: (row) => <OrPending value={fmtCount(row.parUnits)} reason={row.parGap?.reason} label={row.parGap?.label} /> },
    { key: "par", label: "Par value", align: "right", render: (row) => <ParValue row={row} /> },
  ];
  const itemColumns: Column<ParItemRow>[] = [
    { key: "item", label: "Item", render: (item) => <span className="font-medium text-foreground">{item.item}</span> },
    { key: "cat", label: "Category", render: (item) => item.category ?? "" },
    { key: "onhand", label: "On hand", hint: "Units", align: "right", render: (item) => <OrPending value={fmtCount(item.onHandUnits)} reason="The Production file has no on-hand count for this item." label="No count" /> },
    { key: "par", label: "Par", hint: "Units", align: "right", render: (item) => <OrPending value={fmtCount(item.parQty)} reason={PENDING_REASON.no_par} label="No par" /> },
    { key: "cost", label: "Unit cost", align: "right", render: (item) => <OrPending value={fmtMoney(item.unitCost, true)} reason={item.gap?.reason} label={item.parQty === null ? "—" : "No cost"} /> },
    { key: "value", label: "Par value", align: "right", render: (item) => <OrPending value={fmtMoney(item.parValue, true)} reason={item.gap?.reason} label={item.gap?.label} /> },
    ...(showCostStatus ? [{ key: "cost-status", label: "Cost status", render: (item: ParItemRow) => item.costStatus ?? "" }] : []),
  ];
  const weeklyStoreColumns: Column<WeeklyNeedStoreRow>[] = [
    { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
    { key: "par-items", label: "Par items", align: "right", render: (row) => <OrPending value={fmtCount(row.parItems)} /> },
    { key: "par-units", label: "Display par", hint: "Units", align: "right", render: (row) => <OrPending value={fmtCount(row.displayParUnits)} /> },
    { key: "units", label: "Units to produce", align: "right", render: (row) => <OrPending value={fmtCount(row.unitsToProduce)} /> },
    { key: "batches", label: "Batches to produce", align: "right", render: (row) => <OrPending value={fmtBatches(row.batchesToProduce)} /> },
    { key: "hol-units", label: "Weekly + holiday", hint: "Units", align: "right", render: (row) => <OrPending value={fmtCount(row.weeklyPlusHolidayUnits)} /> },
    { key: "hol-batches", label: "Weekly + holiday", hint: "Batches", align: "right", render: (row) => <OrPending value={fmtBatches(row.weeklyPlusHolidayBatches)} /> },
  ];
  const weeklyItemColumns: Column<WeeklyNeedItemRow>[] = [
    { key: "item", label: "Item", render: (item) => <span className="font-medium text-foreground">{item.item}</span> },
    { key: "cat", label: "Category", render: (item) => item.category ?? "" },
    { key: "onhand", label: "On hand", hint: "Units", align: "right", render: (item) => <OrPending value={fmtCount(item.onHandInventory)} /> },
    { key: "par", label: "Display par", hint: "Units", align: "right", render: (item) => <OrPending value={fmtCount(item.displayPar)} /> },
    { key: "full", label: "Full display & backstock", hint: "Units", align: "right", render: (item) => <OrPending value={fmtCount(item.fullDisplayAndBackstock)} /> },
    { key: "units", label: "Units to produce", align: "right", render: (item) => <OrPending value={fmtCount(item.unitsToProduce)} /> },
    { key: "batches", label: "Batches to produce", align: "right", render: (item) => <OrPending value={fmtBatches(item.batchesToProduce)} /> },
    { key: "holiday", label: "Holiday production", hint: "Units", align: "right", render: (item) => <OrPending value={fmtCount(item.holidayProduction)} /> },
    { key: "hol-units", label: "Weekly + holiday", hint: "Units", align: "right", render: (item) => <OrPending value={fmtCount(item.weeklyPlusHolidayUnits)} /> },
    { key: "hol-batches", label: "Weekly + holiday", hint: "Batches", align: "right", render: (item) => <OrPending value={fmtBatches(item.weeklyPlusHolidayBatches)} /> },
    { key: "backstock", label: "Store backstock", align: "right", render: (item) => <OrPending value={fmtCount(item.storeBackstock)} /> },
    { key: "fullness", label: "Item fullness", align: "right", render: (item) => <FullnessPct value={item.itemFullness} /> },
  ];
  const categoryColumns: Column<CategoryFullnessRow>[] = [
    ...(oneStore ? [] : [{ key: "store", label: "Store", render: (row: CategoryFullnessRow) => (row.store ? storeLabel(row.store) : "All stores") }]),
    { key: "cat", label: "Category", render: (row) => row.category },
    { key: "needed", label: "Amount needed", align: "right", render: (row) => <OrPending value={fmtCount(row.amountNeeded)} /> },
    { key: "inv", label: "Current inventory", align: "right", render: (row) => <OrPending value={fmtCount(row.currentInventory)} /> },
    { key: "display", label: "Current display", hint: "Units", align: "right", render: (row) => <OrPending value={fmtCount(row.currentDisplayInv)} /> },
    { key: "par", label: "Display value", hint: "Units", align: "right", render: (row) => <OrPending value={fmtCount(row.displayValue)} /> },
    { key: "fullness", label: "Fullness", align: "right", render: (row) => <FullnessPct value={row.fullness} /> },
    { key: "status", label: "Status", render: (row) => row.fullnessStatus ?? "" },
  ];
  const storeFullnessColumns: Column<CategoryFullnessRow>[] = [
    { key: "store", label: "Store", render: (row) => (row.store ? storeLabel(row.store) : "All stores") },
    { key: "cat", label: "Category", render: (row) => row.category },
    { key: "on-display", label: "On-display", hint: "Units", align: "right", render: (row) => <OrPending value={fmtCount(row.onDisplayUnits)} /> },
    { key: "par", label: "Display par", hint: "Units", align: "right", render: (row) => <OrPending value={fmtCount(row.displayParUnits)} /> },
    { key: "fullness", label: "Fullness", align: "right", render: (row) => <FullnessPct value={row.fullness} /> },
    { key: "status", label: "Status", render: (row) => row.fullnessStatus ?? "" },
  ];
  const flagColumns: Column<ReviewFlagRow>[] = [
    { key: "item", label: "Item", render: (row) => <span className="font-medium text-foreground">{row.item}</span> },
    { key: "sku", label: "SKU", render: (row) => row.sku },
    { key: "status", label: "Status", render: (row) => row.status ?? "" },
    { key: "rows", label: "Production rows", align: "right", render: (row) => <OrPending value={fmtCount(row.productionRows)} /> },
  ];
  const fileDate = production.parFormDate ? ` of ${fmtDate(production.parFormDate)}` : "";
  return (
    <>
      <Cards cards={production.cards} m={m} />
      {production.weeklyNeedsByStore.length > 0 ? (
        <Panel
          title="What to produce this week"
          description={`Units and batches each store needs to produce this week, from display quantity plus backstock (nightly BCS Production file${fileDate}). Holiday columns stay visible even when they are 0.`}
        >
          <Table
            caption="What to produce this week"
            rows={production.weeklyNeedsByStore}
            columns={weeklyStoreColumns}
            rowKey={(row) => row.store.id}
            footer={production.weeklyNeedsTotals}
            minWidth={980}
          />
        </Panel>
      ) : null}
      {production.weeklyNeedsByItem.length > 0 ? (
        <Panel
          title="What to produce this week, by item"
          description="Each item's units and batches to produce, based on display quantity plus backstock. Holiday production is shown even when it is 0. A blank cell is unavailable, never filled in."
        >
          <Table caption="What to produce this week, by item" rows={production.weeklyNeedsByItem} columns={weeklyItemColumns} rowKey={(item) => item.sku} minWidth={1400} />
        </Panel>
      ) : null}
      {production.categoryFullness.length > 0 ? (
        <Panel
          title={oneStore ? "Category fullness" : "Category fullness by store"}
          description={`Percent of fullness by category${oneStore ? "" : " for each location"} (nightly BCS Production file${fileDate}). Below 75% is flagged in red; 100% in green.`}
        >
          <Table
            caption={oneStore ? "Category fullness" : "Category fullness by store"}
            rows={production.categoryFullness}
            columns={categoryColumns}
            rowKey={(row) => `${row.store?.id ?? "all"}|${row.category}`}
            minWidth={oneStore ? 820 : 980}
          />
        </Panel>
      ) : null}
      {production.storeFullness.length > 0 ? (
        <Panel
          title="Store fullness %"
          description={`On-display units against display par, by store and category, for the weekly audit (nightly BCS Production file${fileDate}). Below 75% is flagged in red; 100% in green. Combined stores use summed on-display units divided by summed display par units.`}
        >
          <Table
            caption="Store fullness %"
            rows={[...production.storeFullness, ...production.storeFullnessTotals]}
            columns={storeFullnessColumns}
            rowKey={(row) => `${row.store?.id ?? "all"}|${row.category}`}
            minWidth={820}
          />
        </Panel>
      ) : null}
      {production.reviewFlags.length > 0 ? (
        <Panel title="Review flags" description="Items the nightly production file flagged for review, including items waiting on Marissa. Nothing here is estimated.">
          <Table caption="Review flags" rows={production.reviewFlags} columns={flagColumns} rowKey={(row) => row.sku} minWidth={640} />
        </Panel>
      ) : null}
      <Panel
        title="Production and waste by store"
        description={`Waste and production entries for ${m ? "the week" : "the period to date"}${production.wasteThrough ? ` through ${fmtDate(production.wasteThrough)}` : ""} (BCS Production & Waste Events${m ? ", added up by day" : ""}); on hand for the week starting ${fmtDate(production.parWeekStarting) ?? "pending"} (BCS Production); par from the nightly BCS Production file${fileDate} × MarketMan item cost.`}
      >
        <Table caption="Production and waste by store" rows={production.rows} columns={columns} rowKey={(row) => row.store.id} footer={production.rows.length > 1 ? production.totals : null} minWidth={1300} />
      </Panel>
      {production.parItems.length > 0 ? (
        <Panel
          title="On hand against par, by item"
          description={`Each item's par from the nightly BCS Production file, × its MarketMan cost. Items the file has no par for show "No par"; items MarketMan has no cost for show "No cost". Uncosted gift sets are labeled. None of these is estimated.`}
        >
          <Table caption="On hand against par, by item" rows={production.parItems} columns={itemColumns} rowKey={(item) => item.sku} minWidth={showCostStatus ? 980 : 820} />
        </Panel>
      ) : null}
      {production.parPendingReason ? <Notice title="Par value is not complete">{production.parPendingReason}</Notice> : null}
    </>
  );
}

/** A store's (or the totals') par value; a partial one carries its note under it: "11 items missing cost" (Pau, 16 Dec 2026). */
function ParValue({ row }: { row: ProductionRow }) {
  if (row.parValue === null || !row.parNote) return <OrPending value={fmtMoney(row.parValue)} reason={row.parGap?.reason} label={row.parGap?.label} />;
  return (
    <span className="inline-flex flex-col items-end" title={row.parGap?.reason}>
      <span>{fmtMoney(row.parValue)}</span>
      <span className="text-[10.5px] font-normal whitespace-nowrap text-muted-foreground">{row.parNote}</span>
    </span>
  );
}

/* --------------------------------------------------------- inventory --- */

const money = (value: number | null, reason: string = INVENTORY_REASON.cell) => <OrPending value={fmtMoney(value)} reason={reason} />;
/** Kept on one line: a browser may break after the minus sign. */
const signed = (value: number | null) => (
  <span className="whitespace-nowrap">
    <OrPending value={signedMoney(value)} reason={INVENTORY_REASON.cell} />
  </span>
);
const percent = (value: number | null) => <OrPending value={fmtPct(value)} reason={INVENTORY_REASON.cell} />;

/** The monthly BCS Inventory Report's five tabs: Inv. Summary, COGS Report and the three Comps (Dec 2026). */
function InventoryTab({ view }: { view: StorePerformanceView }) {
  const { inventory } = view;
  if (!inventory.period) {
    return (
      <Notice title="No Inventory Report yet">
        The BCS Inventory Report is monthly. Inventory by store, cost of goods sold, shrink and each period&apos;s ending inventory show here
        once its workbook is imported. Nothing is estimated in the meantime.
      </Notice>
    );
  }
  const span = fmtRange(inventory.periodDates?.start, inventory.periodDates?.end);
  const when = `${inventory.period}${span ? `, ${span}` : ""}`;
  const groups = [
    { key: "total", label: "Total" },
    { key: "raw_materials", label: "Raw materials" },
    { key: "finished_goods", label: "Finished goods" },
    { key: "packaging", label: "Packaging" },
  ] as const;
  const summaryColumns: Column<InventoryRow>[] = [
    { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
    ...groups.flatMap(({ key, label }): Column<InventoryRow>[] => [
      { key: `${key}-start`, label, hint: "Start", align: "right", render: (row) => money(row[key].start) },
      { key: `${key}-end`, label, hint: "End", align: "right", render: (row) => money(row[key].end) },
      { key: `${key}-change`, label, hint: "$ change", align: "right", render: (row) => signed(row[key].change) },
    ]),
  ];
  const amount = (key: Exclude<keyof CogsRow, "store">, label: string, hint?: string): Column<CogsRow> => ({ key, label, hint, align: "right", render: (row) => money(row[key]) });
  const cogsColumns: Column<CogsRow>[] = [
    { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
    amount("revenue", "Revenue"),
    amount("cogsA", "COGS A"),
    { key: "cogsAPct", label: "COGS A %", align: "right", render: (row) => percent(row.cogsAPct) },
    amount("cogsB", "COGS B"),
    { key: "cogsBPct", label: "COGS B %", align: "right", render: (row) => percent(row.cogsBPct) },
    amount("shrink", "Shrink", "A less B"),
  ];
  const RAW = "Raw & packaging";
  const FINISHED = "Finished goods";
  const inputColumns: Column<CogsRow>[] = [
    { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
    amount("rawBeginning", "Beginning", RAW),
    amount("lastOpenOrders", "Last open orders", RAW),
    amount("lastPartialOrders", "Last partial orders", RAW),
    amount("purchases", "Purchases", "MarketMan"),
    amount("openOrders", "Open orders", RAW),
    amount("partialOrders", "Partial orders", RAW),
    amount("rawTransfersOut", "Transfers out", RAW),
    amount("rawTransfersIn", "Transfers in", RAW),
    amount("rawEnding", "Ending", RAW),
    amount("packagingStart", "Packaging start"),
    amount("packagingEnd", "Packaging end"),
    amount("cogProduced", "COG produced"),
    amount("finishedBeginning", "Beginning", FINISHED),
    amount("finishedTransfersOut", "Transfers out", FINISHED),
    amount("finishedTransfersIn", "Transfers in", FINISHED),
    amount("finishedEnding", "Ending", FINISHED),
  ];
  return (
    <>
      <Cards cards={inventory.cards} m={false} />
      <Panel title="Inventory by store" description={`${when}. Counted value at the start and end of the period (BCS Inventory Report, Inv. Summary).`}>
        <Table caption="Inventory by store" rows={inventory.rows} columns={summaryColumns} rowKey={(row) => row.store.id} footer={inventory.rows.length > 1 ? inventory.totals : null} minWidth={1300} />
      </Panel>
      <Panel title="Cost of goods sold by store" description={`${when}. COGS A is what was used, from counts, purchases, orders and transfers. COGS B is the recipe cost of the items sold. Shrink is the difference.`}>
        <Table caption="Cost of goods sold by store" rows={inventory.cogsRows} columns={cogsColumns} rowKey={(row) => row.store.id} footer={inventory.cogsRows.length > 1 ? inventory.cogsTotals : null} minWidth={820} />
      </Panel>
      <Panel title="What COGS A is made of" description={`${when}. The counts, MarketMan purchases, orders and transfers behind COGS A. Open orders are sent but not received; partial orders are invoiced items not delivered yet.`}>
        <Table caption="What COGS A is made of" rows={inventory.cogsRows} columns={inputColumns} rowKey={(row) => row.store.id} footer={inventory.cogsRows.length > 1 ? inventory.cogsTotals : null} minWidth={1900} />
      </Panel>
      {inventory.comps.map((table) => {
        const columns: Column<InventoryCompsRow>[] = [
          { key: "store", label: "Store", render: (row) => storeLabel(row.store) },
          { key: "change", label: "$ var.", hint: "vs period before", align: "right", render: (row) => signed(row.change) },
          { key: "pct", label: "% var.", hint: "vs period before", align: "right", render: (row) => <OrPending value={fmtChange(row.changePct)} reason={INVENTORY_REASON.cell} /> },
          { key: "ly", label: "vs LY", hint: table.lastYearPeriod ?? undefined, align: "right", render: (row) => <OrPending value={fmtChange(row.vsLastYear)} reason={row.lastYearReason} /> },
          ...table.periods.map((period, index): Column<InventoryCompsRow> => ({
            key: period,
            label: period,
            align: "right",
            render: (row) => money(row.values[index], row.reasons[index] ?? undefined),
          })),
        ];
        const title = `${table.label}: ending inventory by period`;
        return (
          <Panel key={table.category} title={title} description={`The last ${table.periods.length} fiscal periods, newest first (BCS Inventory Report, ${table.label} Comps).`}>
            <Table caption={title} rows={table.rows} columns={columns} rowKey={(row) => row.store.id} footer={table.rows.length > 1 ? table.totals : null} minWidth={460 + table.periods.length * 96} />
          </Panel>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------- sources --- */

const SOURCE_FILES_API = "/api/reports/store-performance/source-files";

/**
 * The files the figures were read from. Administrators also get each original file to download, and all of them as
 * one zip (Pau, 17 Dec 2026: "can you add a download each or download all button here"). Files are kept 90 days
 * after their import; an older one, or one imported before files were kept, says so instead.
 */
function Sources({ view, downloads }: { view: StorePerformanceView; downloads: Readonly<Record<string, string>> | null }) {
  if (view.sources.length === 0) return null;
  const ids = downloads ? view.sources.map((source) => downloads[source.kind]).filter((id): id is string => !!id) : [];
  const allHref = ids.length > 0 ? `${SOURCE_FILES_API}/all?${ids.map((id) => `id=${encodeURIComponent(id)}`).join("&")}` : null;
  return (
    <details className="rounded-[var(--radius-lg)] border border-border bg-surface px-5 py-3.5">
      <summary className="cursor-pointer text-[12.5px] font-semibold text-foreground">Where these figures come from</summary>
      {allHref ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <a
            href={allHref}
            download
            className="inline-flex items-center rounded-[var(--radius-md)] border border-border px-2.5 py-1 text-[12px] font-semibold text-foreground hover:bg-surface-muted"
          >
            Download all ({ids.length}, .zip)
          </a>
          <span className="text-[11.5px] text-muted-foreground">Original files are kept for 90 days after they are imported.</span>
        </div>
      ) : null}
      <ul className="mt-2.5 space-y-1">
        {view.sources.map((source) => {
          const id = downloads?.[source.kind];
          return (
            <li key={source.kind} className="text-[12px] leading-snug text-muted-foreground">
              <span className="font-semibold text-foreground">{source.label}</span>: {source.fileName}
              {source.asOf ? `, through ${fmtDate(source.asOf)}` : ""}; imported {fmtDate(source.importedAt.slice(0, 10))}.
              {downloads ? (
                id ? (
                  <>
                    {" "}
                    <a
                      href={`${SOURCE_FILES_API}/${encodeURIComponent(id)}`}
                      className="font-semibold text-foreground underline underline-offset-2"
                      aria-label={`Download ${source.fileName}`}
                    >
                      Download
                    </a>
                  </>
                ) : (
                  <span className="text-[11.5px]"> Original not kept (re-import it to download).</span>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
