import ExcelJS from "exceljs";
import JSZip from "jszip";

import { readWorkbook } from "../workbook";

import { parseDailySummary } from "./parse-daily-summary";
import { REPORT_STORES } from "./stores";
import type { DailySummaryPayload } from "./types";
import type { StorePerformanceSources } from "./view";

/**
 * ============================================================================
 * A DEC 17 BCS DAILY SUMMARY, AS A REAL .XLSX (Dec 2026)
 * ============================================================================
 *
 * Built for the Labor $ LY / LTP tests and the replay pack. Every figure is made up (this repository is public);
 * the layout and the comment text are the BCS server's:
 *
 *   - "DailySummary PTD" (P12-26, Nov 23 – Dec 17) and "DailySummary YTD", one row per store and a "Bowen Total"
 *     row. Labor 2025 for NE Kearney and the Bowen Total is "No 2025 data", each with the BCS server's Excel
 *     comment naming the Revel source data error on NE Kearney 12/18/2025 (the YTD Total's comment names every
 *     store-day of the year). Every other store's Labor 2025 is a number.
 *   - "LTP": 23 periods, P11-26 back to P1-25; NE Kearney has no figure for P1-25 … P3-25 (blank, never $0).
 *
 * The comments are moved to where the BCS workbooks keep them (`xl/comments/comment1.xml`, absolute targets), so
 * ExcelJS fails the first load and the retry is exercised: the comments must still reach the parser.
 */

export const KEARNEY_PTD_COMMENT =
  'LY Labor shows "No 2025 data" here because of a Revel source data error: the Revel 2025 Labor export has a wage-rate typo (over $100/hr, e.g. $204K-$363K wages on one normal day) on NE Kearney 12/18/2025. Left as "No 2025 data" until it is fixed in Revel; this year\'s labor and LY sales are not affected.';

export const TOTAL_YTD_COMMENT =
  'LY Labor shows "No 2025 data" here because of a Revel source data error: the Revel 2025 Labor export has wage-rate typos (over $100/hr) on NE Kearney 12/18/2025; NE Omaha Dodge 11/10/2025-11/12/2025; SD Sioux Falls 06/23/2025, 11/11/2025-11/12/2025. Left as "No 2025 data" until it is fixed in Revel; this year\'s labor and LY sales are not affected.';

/** The seven stores as the Daily Summary names them, with made-up PTD in-store net. */
const ROWS: readonly { name: string; district: string; net: number }[] = [
  { name: "NE Kearney", district: "D1", net: 21_000 },
  { name: "NE Bellevue", district: "D1", net: 22_000 },
  { name: "MO Lees Summit", district: "D2", net: 23_000 },
  { name: "SD Sioux Falls", district: "D2", net: 24_000 },
  { name: "NE Grand Island", district: "D1", net: 25_000 },
  { name: "NE Omaha Dodge", district: "D1", net: 26_000 },
  { name: "SD Dawley farms", district: "D2", net: 27_000 },
];

/** P11-26 … P1-26, P12-25 … P1-25: 23 periods, newest first. */
export const LTP_PERIODS: readonly string[] = [
  ...Array.from({ length: 11 }, (_, index) => `P${11 - index}-26`),
  ...Array.from({ length: 12 }, (_, index) => `P${12 - index}-25`),
];

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

function windowSheet(workbook: ExcelJS.Workbook, name: string, kind: "ptd" | "ytd", comments: { kearney?: string; total?: string }) {
  const sheet = workbook.addWorksheet(name);
  if (kind === "ptd") {
    sheet.getCell("B1").value = "Starting TY";
    sheet.getCell("C1").value = utc("2026-11-23");
    sheet.getCell("E1").value = "P12-26";
    sheet.getCell("B2").value = "Through";
    sheet.getCell("C2").value = utc("2026-12-17");
    sheet.getCell("B3").value = "Starting LY";
    sheet.getCell("C3").value = utc("2025-11-24");
  } else {
    sheet.getCell("B1").value = "YTD TY";
    sheet.getCell("C1").value = utc("2026-12-17");
    sheet.getCell("B2").value = "YTD LY";
    sheet.getCell("C2").value = utc("2025-12-18");
    sheet.getCell("B3").value = "Starting 12/29/2025";
  }
  const scale = kind === "ytd" ? 12 : 1;
  sheet.getCell("D5").value = "Net Sales";
  sheet.getCell("I5").value = "Labor";
  ["Location", "District", "In-Store", "SFS", "BOPIS", "Total", "2025", "2026", "2025", "Labor %"].forEach((header, index) => {
    sheet.getCell(6, index + 2).value = header;
  });
  ROWS.forEach((store, index) => {
    const row = 7 + index;
    const net = store.net * scale;
    const sfs = 100 * (index + 1) * scale;
    const bopis = 10 * (index + 1) * scale;
    sheet.getCell(row, 2).value = store.name;
    sheet.getCell(row, 3).value = store.district;
    sheet.getCell(row, 4).value = net;
    sheet.getCell(row, 5).value = sfs;
    sheet.getCell(row, 6).value = bopis;
    sheet.getCell(row, 7).value = net + sfs + bopis;
    sheet.getCell(row, 8).value = net - 1_000;
    sheet.getCell(row, 9).value = net / 5;
    if (store.name === "NE Kearney") {
      sheet.getCell(row, 10).value = "No 2025 data";
      if (comments.kearney) sheet.getCell(row, 10).note = comments.kearney;
    } else {
      sheet.getCell(row, 10).value = net / 5 - 100;
    }
    sheet.getCell(row, 11).value = 0.2;
  });
  const total = 7 + ROWS.length;
  sheet.getCell(total, 2).value = "Bowen Total";
  sheet.getCell(total, 4).value = ROWS.reduce((sum, store) => sum + store.net * scale, 0);
  sheet.getCell(total, 10).value = "No 2025 data";
  if (comments.total) sheet.getCell(total, 10).note = comments.total;
}

/** LTP values: store index i, period index p -> (i + 1) × 1,000 + p; Kearney blank for the three oldest periods. */
export function ltpValue(storeIndex: number, periodIndex: number): number | null {
  if (storeIndex === 0 && periodIndex >= LTP_PERIODS.length - 3) return null;
  return (storeIndex + 1) * 1_000 + periodIndex;
}

function ltpSheet(workbook: ExcelJS.Workbook) {
  const sheet = workbook.addWorksheet("LTP");
  sheet.getCell("B2").value = "Location";
  LTP_PERIODS.forEach((label, index) => {
    sheet.getCell(2, 3 + index).value = label;
  });
  ROWS.forEach((store, storeIndex) => {
    sheet.getCell(3 + storeIndex, 2).value = store.name;
    LTP_PERIODS.forEach((_, periodIndex) => {
      const value = ltpValue(storeIndex, periodIndex);
      if (value !== null) sheet.getCell(3 + storeIndex, 3 + periodIndex).value = value;
    });
  });
}

/**
 * Moves ExcelJS's comment parts (`xl/commentsN.xml`, relative targets) to the BCS layout
 * (`xl/comments/commentN.xml`, absolute targets), which ExcelJS cannot load as saved.
 */
async function asBcsLayout(bytes: ArrayBuffer): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  for (const name of Object.keys(zip.files)) {
    const match = /^xl\/comments(\d+)\.xml$/.exec(name);
    if (match) {
      zip.file(`xl/comments/comment${match[1]}.xml`, await zip.file(name)!.async("string"));
      zip.remove(name);
    }
  }
  for (const name of Object.keys(zip.files)) {
    if (/^xl\/worksheets\/_rels\/[^/]+\.rels$/.test(name)) {
      const xml = await zip.file(name)!.async("string");
      zip.file(
        name,
        xml
          .replace(/Target="\.\.\/comments(\d+)\.xml"/g, 'Target="/xl/comments/comment$1.xml"')
          .replace(/Target="\.\.\/drawings\/([^"]+)"/g, 'Target="/xl/drawings/$1"'),
      );
    }
  }
  const types = await zip.file("[Content_Types].xml")!.async("string");
  zip.file("[Content_Types].xml", types.replace(/\/xl\/comments(\d+)\.xml/g, "/xl/comments/comment$1.xml"));
  return new Uint8Array(await zip.generateAsync({ type: "arraybuffer" }));
}

/** The Dec 17 workbook's bytes. `bcsLayout` (default) keeps comments where the BCS server does. */
export async function dec17DailySummaryBytes({ bcsLayout = true, comments = true } = {}): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  windowSheet(workbook, "DailySummary PTD", "ptd", comments ? { kearney: KEARNEY_PTD_COMMENT, total: KEARNEY_PTD_COMMENT } : {});
  windowSheet(workbook, "DailySummary YTD", "ytd", comments ? { kearney: KEARNEY_PTD_COMMENT, total: TOTAL_YTD_COMMENT } : {});
  ltpSheet(workbook);
  const bytes = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
  return bcsLayout ? asBcsLayout(bytes) : new Uint8Array(bytes);
}

export async function dec17DailySummary(options?: { bcsLayout?: boolean; comments?: boolean }): Promise<DailySummaryPayload> {
  return parseDailySummary(await readWorkbook(await dec17DailySummaryBytes(options)));
}

/** Sources holding only the Dec 17 Daily Summary. */
export function dec17Sources(payload: DailySummaryPayload): StorePerformanceSources {
  return {
    dailySummary: { payload, fileName: "BCS_Finished_Report_2026-12-17.xlsx", importedAt: "2026-12-18T02:00:00Z" },
    consolidated: null,
    laborReview: null,
    production: null,
    productionWaste: null,
    schedule: [],
    scheduleSource: null,
    reportDates: ["2026-12-17"],
    reportDate: "2026-12-17",
  };
}

export const ALL_REPORT_STORE_IDS: readonly string[] = REPORT_STORES.map((store) => store.id);
