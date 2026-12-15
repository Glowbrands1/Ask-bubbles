import { ReportParseError } from "../errors";
import { readWorkbook } from "../workbook";

import { parseDailySummary } from "./parse-daily-summary";
import {
  looksLikeWovenCsv,
  looksLikeWovenDailyLaborPlanCsv,
  looksLikeWovenLaborPlanCsv,
  parseWovenDailyLaborPlanCsv,
  parseWovenLaborPlanCsv,
  parseWovenScheduleCsv,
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
export async function parseImportFile(fileName: string, bytes: Uint8Array): Promise<ImportPayload> {
  if (bytes.byteLength === 0) throw new ReportParseError("workbook_unreadable", "The file is empty.");
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new ReportParseError("workbook_unreadable", "The file is larger than 15 MB.", { status: 413 });

  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK": an .xlsx
  if (!isZip) {
    const source = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    const firstLine = source.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
    if (looksLikeWovenCsv(firstLine)) return parseWovenScheduleCsv(source);
    if (looksLikeWovenLaborPlanCsv(firstLine)) return parseWovenLaborPlanCsv(source);
    if (looksLikeWovenDailyLaborPlanCsv(firstLine)) return parseWovenDailyLaborPlanCsv(source);
    throw new ReportParseError(
      "unsupported_workbook",
      `"${safeName(fileName)}" is not an Excel workbook, a Woven scheduled-hours CSV (store, date, scheduled hours, actual hours), a Woven Labor Plan CSV (store, week_start, week_end, planned_hours) or a Woven daily Labor Plan CSV (store, date, planned_hours).`,
    );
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
    default:
      throw new ReportParseError(
        "unsupported_workbook",
        `"${safeName(fileName)}" is not one of the BCS reports this page reads (Daily Summary, Consolidated, Labor Review, Production, Production & Waste Events).`,
      );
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
  }
}
