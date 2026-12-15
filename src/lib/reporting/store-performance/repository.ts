import "server-only";

import { createHash } from "node:crypto";

import { getSupabaseAdmin } from "@/lib/supabase/server";

import { addDays } from "./sheet-kit";
import type {
  ConsolidatedDay,
  ConsolidatedPayload,
  DailySummaryPayload,
  DisplayParPayload,
  ImportKind,
  ItemCostPayload,
  ImportPayload,
  LaborPlanDay,
  LaborPlanWeek,
  LaborReviewPayload,
  ProductionPayload,
  ProductionWastePayload,
  ScheduleDay,
} from "./types";
import { currentSummary, type Sourced, type StorePerformanceSources } from "./view";

/**
 * ============================================================================
 * WHERE IMPORTED STORE PERFORMANCE FILES ARE KEPT
 * ============================================================================
 *
 * `store_performance_imports` (one row per workbook, its figures in `payload`),
 * `store_schedule_days` (one row per Woven store-day),
 * `store_labor_plan_weeks` (one row per Woven Labor Plan store-week) and
 * `store_labor_plan_days` (one row per Woven daily Labor Plan store-day). All
 * server-only; see `supabase/migrations/20261214001000_store_performance.sql`,
 * `20261214002000_store_labor_plan.sql` and `20261215001000_store_labor_plan_days.sql`.
 *
 * READING: the latest import of each kind on or before the report date asked
 * for (newest when none is asked), and the Woven days the view needs: this
 * year's from the start of the year to date to the end of the period, and the
 * same fiscal days a year (364 days) earlier. The display form (par) and the
 * MarketMan cost export are read at their latest whatever the report date:
 * par stays current until the next form (Pau, 14 Dec 2026: it changes two or
 * three times a year); for the Week window, also the
 * week asked for and the same fiscal week last year. Revel's day-by-day rows
 * come from every Consolidated pack up to the report date, the newest pack's
 * day winning, so weeks before the current pack's period stay readable once
 * their packs were imported. Woven's Labor Plan: every week of the stores
 * asked for (a few hundred rows at most), and every day of the daily plan
 * (a few thousand at most), so the page knows whether daily rows exist at all.
 */

export class StorePerformanceStoreError extends Error {
  constructor(
    message: string,
    readonly code: "not_set_up" | "failed",
  ) {
    super(message);
    this.name = "StorePerformanceStoreError";
  }
}

const IMPORTS = "store_performance_imports";
const DAYS = "store_schedule_days";
const PLAN = "store_labor_plan_weeks";
const PLAN_DAYS = "store_labor_plan_days";
const PAGE = 1000;

function failure(error: { message?: string; code?: string } | null, what: string): StorePerformanceStoreError {
  // 42P01: relation does not exist — the migration has not been applied yet.
  if (error?.code === "42P01" || /does not exist|schema cache/i.test(error?.message ?? "")) {
    return new StorePerformanceStoreError("The Store Performance tables are not set up in this database yet.", "not_set_up");
  }
  return new StorePerformanceStoreError(`${what}: ${error?.message ?? "unknown error"}`, "failed");
}

export function sha256Of(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export interface SaveResult {
  readonly stored: "imports" | "schedule_days" | "labor_plan_weeks" | "labor_plan_days";
  readonly replaced: boolean;
}

/** Saves one parsed file. Re-uploading the same bytes replaces its earlier read, never duplicates it. */
export async function saveImport(
  payload: ImportPayload,
  source: { fileName: string; sha256: string; by: string | null },
): Promise<SaveResult> {
  const supabase = getSupabaseAdmin();
  const fileName = source.fileName.slice(0, 300) || "upload";
  const now = new Date().toISOString();

  if (payload.kind === "woven_schedule") {
    for (let start = 0; start < payload.days.length; start += 500) {
      const { error } = await supabase.from(DAYS).upsert(
        payload.days.slice(start, start + 500).map((day) => ({
          location_id: day.storeId,
          day: day.date,
          scheduled_hours: day.status === "scheduled" ? day.scheduledHours : null,
          actual_hours: day.actualHours,
          published: day.status === "scheduled",
          file_name: fileName,
          imported_at: now,
        })),
        { onConflict: "location_id,day" },
      );
      if (error) throw failure(error, "The Woven days could not be saved");
    }
    return { stored: "schedule_days", replaced: false };
  }

  if (payload.kind === "woven_labor_plan") {
    for (let start = 0; start < payload.weeks.length; start += 500) {
      const { error } = await supabase.from(PLAN).upsert(
        payload.weeks.slice(start, start + 500).map((week) => ({
          location_id: week.storeId,
          week_start: week.weekStart,
          planned_hours: week.plannedHours,
          file_name: fileName,
          imported_at: now,
        })),
        { onConflict: "location_id,week_start" },
      );
      if (error) throw failure(error, "The Woven Labor Plan weeks could not be saved");
    }
    return { stored: "labor_plan_weeks", replaced: false };
  }

  if (payload.kind === "woven_labor_plan_daily") {
    for (let start = 0; start < payload.days.length; start += 500) {
      const { error } = await supabase.from(PLAN_DAYS).upsert(
        payload.days.slice(start, start + 500).map((day) => ({
          location_id: day.storeId,
          day: day.date,
          planned_hours: day.plannedHours,
          file_name: fileName,
          imported_at: now,
        })),
        { onConflict: "location_id,day" },
      );
      if (error) throw failure(error, "The Woven daily Labor Plan days could not be saved");
    }
    return { stored: "labor_plan_days", replaced: false };
  }

  const existing = await supabase.from(IMPORTS).select("id").eq("kind", payload.kind).eq("sha256", source.sha256).limit(1);
  if (existing.error) throw failure(existing.error, "The import could not be checked");
  const { error } = await supabase.from(IMPORTS).upsert(
    {
      kind: payload.kind,
      as_of: payload.asOf,
      period_label: "periodLabel" in payload ? payload.periodLabel : null,
      file_name: fileName,
      sha256: source.sha256,
      payload,
      imported_by: source.by?.slice(0, 200) ?? null,
      imported_at: now,
    },
    { onConflict: "kind,sha256" },
  );
  if (error) throw failure(error, "The import could not be saved");
  return { stored: "imports", replaced: (existing.data ?? []).length > 0 };
}

interface ImportRow {
  kind: ImportKind;
  as_of: string;
  file_name: string;
  imported_at: string;
  payload: unknown;
}

/** The latest import of a kind; `reportDate` null reads the newest whatever its date. */
async function latest<T>(kind: ImportKind, reportDate: string | null): Promise<Sourced<T> | null> {
  const supabase = getSupabaseAdmin();
  let query = supabase.from(IMPORTS).select("kind, as_of, file_name, imported_at, payload").eq("kind", kind);
  if (reportDate) query = query.lte("as_of", reportDate);
  const { data, error } = await query.order("as_of", { ascending: false }).order("imported_at", { ascending: false }).limit(1);
  if (error) throw failure(error, "The imports could not be read");
  const row = (data as ImportRow[] | null)?.[0];
  return row ? { payload: row.payload as T, fileName: row.file_name, importedAt: row.imported_at } : null;
}

async function reportDates(): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from(IMPORTS)
    .select("as_of")
    .in("kind", ["daily_summary", "consolidated"])
    .order("as_of", { ascending: false })
    .limit(200);
  if (error) throw failure(error, "The report dates could not be read");
  return [...new Set((data as { as_of: string }[] | null ?? []).map((row) => row.as_of))];
}

/** Revel's day-by-day rows from every Consolidated pack on or before the report date; a newer pack's day replaces an older one's. */
async function salesDaysTo(reportDate: string | null): Promise<ConsolidatedDay[]> {
  const supabase = getSupabaseAdmin();
  let query = supabase.from(IMPORTS).select("as_of, imported_at, days:payload->days").eq("kind", "consolidated");
  if (reportDate) query = query.lte("as_of", reportDate);
  const { data, error } = await query.order("as_of", { ascending: true }).order("imported_at", { ascending: true }).limit(200);
  if (error) throw failure(error, "The Consolidated days could not be read");
  const byKey = new Map<string, ConsolidatedDay>();
  for (const row of (data ?? []) as { days: ConsolidatedDay[] | null }[]) {
    for (const day of row.days ?? []) byKey.set(`${day.storeId}|${day.date}`, day);
  }
  return [...byKey.values()];
}

async function scheduleBetween(storeIds: readonly string[], ranges: readonly [string, string][]): Promise<ScheduleDay[]> {
  const supabase = getSupabaseAdmin();
  const days: ScheduleDay[] = [];
  for (const [from, to] of ranges) {
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await supabase
        .from(DAYS)
        .select("location_id, day, scheduled_hours, actual_hours, published")
        .in("location_id", [...storeIds])
        .gte("day", from)
        .lte("day", to)
        .order("location_id")
        .order("day")
        .range(offset, offset + PAGE - 1);
      if (error) throw failure(error, "The Woven days could not be read");
      const rows = (data ?? []) as { location_id: string; day: string; scheduled_hours: number | string | null; actual_hours: number | string | null; published: boolean }[];
      for (const row of rows) {
        days.push({
          storeId: row.location_id,
          date: row.day,
          scheduledHours: row.scheduled_hours === null ? null : Number(row.scheduled_hours),
          actualHours: row.actual_hours === null ? null : Number(row.actual_hours),
          status: row.published ? "scheduled" : "not_published",
        });
      }
      if (rows.length < PAGE) break;
    }
  }
  return days;
}

async function latestScheduleSource(): Promise<StorePerformanceSources["scheduleSource"]> {
  const supabase = getSupabaseAdmin();
  const latestImport = await supabase.from(DAYS).select("file_name, imported_at").order("imported_at", { ascending: false }).limit(1);
  if (latestImport.error) throw failure(latestImport.error, "The Woven import could not be read");
  const row = (latestImport.data as { file_name: string; imported_at: string }[] | null)?.[0];
  if (!row) return null;
  const last = await supabase.from(DAYS).select("day").order("day", { ascending: false }).limit(1);
  if (last.error) throw failure(last.error, "The Woven import could not be read");
  return { fileName: row.file_name, importedAt: row.imported_at, lastDate: (last.data as { day: string }[] | null)?.[0]?.day ?? "" };
}

/** Woven's Labor Plan weeks for the stores; none (not an error) while the table is not set up, so the rest of the report still loads. */
async function laborPlanWeeks(storeIds: readonly string[]): Promise<{ weeks: LaborPlanWeek[]; source: StorePerformanceSources["laborPlanSource"] }> {
  if (storeIds.length === 0) return { weeks: [], source: null };
  const supabase = getSupabaseAdmin();
  const weeks: LaborPlanWeek[] = [];
  const latest = { fileName: "", importedAt: "", lastWeek: "" };
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from(PLAN)
      .select("location_id, week_start, planned_hours, file_name, imported_at")
      .in("location_id", [...storeIds])
      .order("location_id")
      .order("week_start")
      .range(offset, offset + PAGE - 1);
    if (error) {
      if (failure(error, "").code === "not_set_up") return { weeks: [], source: null };
      throw failure(error, "The Woven Labor Plan could not be read");
    }
    const rows = (data ?? []) as { location_id: string; week_start: string; planned_hours: number | string | null; file_name: string; imported_at: string }[];
    for (const row of rows) {
      weeks.push({ storeId: row.location_id, weekStart: row.week_start, plannedHours: row.planned_hours === null ? null : Number(row.planned_hours) });
      if (row.imported_at > latest.importedAt) Object.assign(latest, { fileName: row.file_name, importedAt: row.imported_at });
      if (row.week_start > latest.lastWeek) latest.lastWeek = row.week_start;
    }
    if (rows.length < PAGE) break;
  }
  return { weeks, source: weeks.length ? latest : null };
}

/** Woven's daily Labor Plan for the stores; none (not an error) while the table is not set up, so the rest of the report still loads. */
async function laborPlanDays(storeIds: readonly string[]): Promise<{ days: LaborPlanDay[]; source: StorePerformanceSources["laborPlanDaysSource"] }> {
  if (storeIds.length === 0) return { days: [], source: null };
  const supabase = getSupabaseAdmin();
  const days: LaborPlanDay[] = [];
  const latest = { fileName: "", importedAt: "", lastDate: "" };
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from(PLAN_DAYS)
      .select("location_id, day, planned_hours, file_name, imported_at")
      .in("location_id", [...storeIds])
      .order("location_id")
      .order("day")
      .range(offset, offset + PAGE - 1);
    if (error) {
      if (failure(error, "").code === "not_set_up") return { days: [], source: null };
      throw failure(error, "The Woven daily Labor Plan could not be read");
    }
    const rows = (data ?? []) as { location_id: string; day: string; planned_hours: number | string | null; file_name: string; imported_at: string }[];
    for (const row of rows) {
      days.push({ storeId: row.location_id, date: row.day, plannedHours: row.planned_hours === null ? null : Number(row.planned_hours) });
      if (row.imported_at > latest.importedAt) Object.assign(latest, { fileName: row.file_name, importedAt: row.imported_at });
      if (row.day > latest.lastDate) latest.lastDate = row.day;
    }
    if (rows.length < PAGE) break;
  }
  return { days, source: days.length ? latest : null };
}

/** Everything the view needs for one report date, for the stores the viewer may see. */
export async function loadStorePerformanceSources(input: {
  reportDate: string | null;
  storeIds: readonly string[];
  /** The fiscal week asked for, by its Monday ("2026-11-30"), if any. */
  week?: string | null;
}): Promise<StorePerformanceSources> {
  const dates = await reportDates();
  const reportDate = input.reportDate && dates.includes(input.reportDate) ? input.reportDate : (dates[0] ?? null);
  const [dailySummary, consolidated, laborReview, production, productionWaste, scheduleSource, salesDays, laborPlan, planDays, displayPar, itemCosts] = await Promise.all([
    latest<DailySummaryPayload>("daily_summary", reportDate),
    latest<ConsolidatedPayload>("consolidated", reportDate),
    latest<LaborReviewPayload>("labor_review", reportDate),
    latest<ProductionPayload>("production", reportDate),
    latest<ProductionWastePayload>("production_waste", reportDate),
    latestScheduleSource(),
    salesDaysTo(reportDate),
    laborPlanWeeks(input.storeIds),
    laborPlanDays(input.storeIds),
    latest<DisplayParPayload>("display_par", null),
    latest<ItemCostPayload>("item_cost", null),
  ]);

  // The Woven days the view reads: the year to date through the end of the period, and the same days last year.
  const summary = currentSummary(dailySummary, consolidated);
  const asOf = summary?.asOf ?? consolidated?.payload.asOf ?? laborReview?.payload.asOf ?? reportDate;
  const from = summary?.windows.ytd?.start ?? summary?.windows.ptd?.start ?? (asOf ? addDays(asOf, -62) : null);
  const to = consolidated?.payload.periodEnd ?? (asOf ? addDays(asOf, 42) : null);
  const ranges: [string, string][] = from && to ? [[from, to], [addDays(from, -364), addDays(asOf ?? to, -364)]] : [];
  // The Week window: the week asked for and the same fiscal week last year (weeks of this fiscal year are in the ranges above).
  if (input.week) ranges.push([input.week, addDays(input.week, 6)], [addDays(input.week, -364), addDays(input.week, -358)]);
  const schedule = input.storeIds.length > 0 && ranges.length > 0 ? await scheduleBetween(input.storeIds, ranges) : [];

  // Ranges can overlap: keep one row per store-day.
  const unique = [...new Map(schedule.map((day) => [`${day.storeId}|${day.date}`, day])).values()];
  return { dailySummary, consolidated, laborReview, production, productionWaste, schedule: unique, scheduleSource, reportDates: dates, reportDate, salesDays, laborPlan: laborPlan.weeks, laborPlanSource: laborPlan.source, displayPar, itemCosts, laborPlanDays: planDays.days, laborPlanDaysSource: planDays.source };
}
