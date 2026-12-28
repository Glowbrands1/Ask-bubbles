import { ReportParseError } from "../errors";
import { readWorkbook, sheetViewFromGrid } from "../workbook";
import { looksLikeXlsb, readXlsbWorkbook } from "../xlsb";

import { parseDailySummary } from "./parse-daily-summary";
import { parseInventoryReport } from "./parse-inventory";
import { costSheetOf, looksLikeDisplayParForm, parseDisplayParForm, parseItemCosts } from "./parse-par";
import {
  looksLikeWovenCsv,
  looksLikeWovenDailyLaborPlanCsv,
  looksLikeWovenLaborPlanCsv,
  parseWovenDailyLaborPlanCsv,
  parseWovenLaborPlanCsv,
  parseWovenScheduleCsv,
  splitCsvLine,
} from "./parse-woven-csv";
import {
  detectWorkbookKind,
  parseConsolidated,
  parseLaborReview,
  parseProduction,
  parseProductionWaste,
} from "./parse-workbooks";
import { addDays } from "./sheet-kit";
import { IMPORT_KIND_LABEL, type ImportPayload, type ImportSummary } from "./types";

/** The upload limit for one file. The largest BCS workbook so far is under 1 MB. */
export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

/**
 * ONE UPLOADED FILE → ONE PAYLOAD. The file's own content decides what it is
 * (tab names, header rows), never its file name: a renamed export still loads,
 * and a wrong file is refused with the reason rather than read as something
 * it is not.
 */
export async function parseImportFile(fileName: string, bytes: Uint8Array, now: Date = new Date()): Promise<ImportPayload> {
  const today = now.toISOString().slice(0, 10);
  if (bytes.byteLength === 0) throw new ReportParseError("workbook_unreadable", "The file is empty.");
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new ReportParseError("workbook_unreadable", "The file is larger than 15 MB.", { status: 413 });

  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK": an .xlsx
  if (!isZip) {
    const source = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    const firstLine = source.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
    if (looksLikeWovenCsv(firstLine)) return parseWovenScheduleCsv(source);
    if (looksLikeWovenLaborPlanCsv(firstLine)) return parseWovenLaborPlanCsv(source);
    if (looksLikeWovenDailyLaborPlanCsv(firstLine)) return parseWovenDailyLaborPlanCsv(source);
    const grid = source
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => splitCsvLine(line).map((cell) => (cell !== "" && Number.isFinite(Number(cell.replace(/[$,]/g, ""))) ? Number(cell.replace(/[$,]/g, "")) : cell)));
    const costs = costSheetOf({ sheetNames: ["CSV"], sheet: () => sheetViewFromGrid("CSV", grid) });
    if (costs) return parseItemCosts(costs, today);
    throw new ReportParseError(
      "unsupported_workbook",
      `"${safeName(fileName)}" is not an Excel workbook, a Woven scheduled-hours CSV (store, date, scheduled hours, actual hours), a Woven Labor Plan CSV (store, week_start, week_end, planned_hours), a Woven daily Labor Plan CSV (store, date, planned_hours) or a MarketMan cost export (SKU, Cost).`,
    );
  }

  // The BCS Product Display Quantity Form is an Excel binary workbook (.xlsb).
  if (await looksLikeXlsb(bytes)) {
    const binary = await readXlsbWorkbook(bytes);
    if (looksLikeDisplayParForm(binary)) return parseDisplayParForm(binary, fileName);
    const costs = costSheetOf(binary);
    if (costs) return parseItemCosts(costs, today);
    throw new ReportParseError("unsupported_workbook", `"${safeName(fileName)}" is an .xlsb workbook, but not the nightly BCS Production file or a MarketMan cost export.`);
  }

  const workbook = await readWorkbook(bytes);
  switch (detectWorkbookKind(workbook)) {
    case "daily_summary":
      return parseDailySummary(workbook);
    case "consolidated":
      return parseConsolidated(workbook);
    case "labor_review":
      return parseLaborReview(workbook);
    case "production":
      return parseProduction(workbook);
    case "production_waste":
      return parseProductionWaste(workbook);
    case "inventory_report":
      return parseInventoryReport(workbook);
    default: {
      if (looksLikeDisplayParForm(workbook)) return parseDisplayParForm(workbook, fileName);
      const costs = costSheetOf(workbook);
      if (costs) return parseItemCosts(costs, today);
      throw new ReportParseError(
        "unsupported_workbook",
        `"${safeName(fileName)}" is not one of the files this page reads (BCS Daily Summary, Consolidated, Labor Review, Production, Production & Waste Events, Inventory Report, the nightly BCS Production file for par, or MarketMan's cost export).`,
      );
    }
  }
}

function safeName(name: string): string {
  return name.replace(/[^\w .()&'-]/g, "").slice(0, 120) || "The file";
}

/** What the uploader is told: the kind, the date, how many stores, which were left out. Never a figure. */
export function summarizeImport(payload: ImportPayload): ImportSummary {
  const base = { kind: payload.kind, label: IMPORT_KIND_LABEL[payload.kind], excluded: payload.excluded };
  switch (payload.kind) {
    case "daily_summary":
      return { ...base, asOf: payload.asOf, periodLabel: payload.periodLabel, storesMatched: payload.stores.length, rows: payload.stores.length };
    case "consolidated":
      return {
        ...base,
        asOf: payload.asOf,
        periodLabel: payload.periodLabel,
        storesMatched: new Set(payload.days.map((day) => day.storeId)).size,
        rows: payload.days.length,
      };
    case "labor_review":
      return {
        ...base,
        asOf: payload.asOf,
        periodLabel: null,
        storesMatched: new Set(payload.windows.flatMap((window) => window.stores.map((store) => store.storeId))).size,
        rows: payload.windows.length,
      };
    case "production":
    case "production_waste":
      return { ...base, asOf: payload.asOf, periodLabel: null, storesMatched: payload.stores.length, rows: payload.stores.length };
    case "inventory_report":
      return { ...base, asOf: payload.asOf, periodLabel: payload.periodLabel, storesMatched: payload.stores.length, rows: payload.stores.length };
    case "woven_schedule":
      return {
        ...base,
        asOf: payload.lastDate,
        periodLabel: null,
        storesMatched: new Set(payload.days.map((day) => day.storeId)).size,
        rows: payload.days.length,
      };
    case "woven_labor_plan":
      return {
        ...base,
        asOf: addDays(payload.lastWeek, 6),
        periodLabel: null,
        storesMatched: new Set(payload.weeks.map((week) => week.storeId)).size,
        rows: payload.weeks.length,
      };
    case "woven_labor_plan_daily":
      return {
        ...base,
        asOf: payload.lastDate,
        periodLabel: null,
        storesMatched: new Set(payload.days.map((day) => day.storeId)).size,
        rows: payload.days.length,
      };
    case "display_par":
      return {
        ...base,
        asOf: payload.asOf,
        periodLabel: null,
        storesMatched: new Set(payload.items.map((item) => item.storeId)).size,
        rows: payload.items.length,
        excluded: payload.otherStores > 0 ? [`${payload.otherStores} other stores (not on this report)`] : [],
      };
    case "item_cost":
      return {
        ...base,
        asOf: payload.asOf,
        periodLabel: null,
        storesMatched: new Set(payload.costs.map((cost) => cost.storeId).filter(Boolean)).size,
        rows: payload.costs.length,
        excluded: payload.excluded.length > 10 ? [`${payload.excluded.length} other stores (not on this report)`] : payload.excluded,
      };
  }
}
