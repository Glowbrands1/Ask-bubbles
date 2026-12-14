import { asDateIso, asNumber, asText, normalizeHeader } from "../cells";
import { ReportParseError } from "../errors";
import type { CellValue, SheetView, WorkbookView } from "../workbook";

/**
 * Small helpers the store performance parsers share. Every lookup is by a
 * HEADER'S TEXT, never by a fixed column letter, so a newer file with the same
 * layout and a column added or moved still reads; a header that is gone is a
 * `template_drift` refusal that names it.
 */

export const MAX_SCAN_ROWS = 80;

export function headerOf(sheet: SheetView, row: number, column: number): string {
  return normalizeHeader(sheet.cell(row, column).text);
}

/** The first row (1-indexed) within `limit` whose cells satisfy `test`, or null. */
export function findRow(
  sheet: SheetView,
  test: (row: number) => boolean,
  from = 1,
  limit = MAX_SCAN_ROWS,
): number | null {
  const last = Math.min(sheet.rowCount, from + limit - 1);
  for (let row = from; row <= last; row += 1) {
    if (test(row)) return row;
  }
  return null;
}

/** The first column in `row` whose normalised header equals one of `names`, scanning `from..to`. */
export function findColumn(
  sheet: SheetView,
  row: number,
  names: readonly string[],
  from = 1,
  to = sheet.columnCount,
): number | null {
  const wanted = new Set(names.map(normalizeHeader));
  for (let column = from; column <= Math.min(to, sheet.columnCount); column += 1) {
    if (wanted.has(headerOf(sheet, row, column))) return column;
  }
  return null;
}

export function requireColumn(
  sheet: SheetView,
  row: number,
  names: readonly string[],
  what: string,
  from = 1,
  to = sheet.columnCount,
): number {
  const column = findColumn(sheet, row, names, from, to);
  if (column === null) {
    throw new ReportParseError("template_drift", `The "${sheet.name}" tab has no "${what}" column where it is expected.`, {
      details: [`missing column: ${what}`, `sheet: ${sheet.name}`],
    });
  }
  return column;
}

export function rowHas(sheet: SheetView, row: number, names: readonly string[]): boolean {
  const wanted = names.map(normalizeHeader);
  const seen = new Set<string>();
  for (let column = 1; column <= Math.min(sheet.columnCount, 120); column += 1) {
    seen.add(headerOf(sheet, row, column));
  }
  return wanted.every((name) => seen.has(name));
}

export function num(sheet: SheetView, row: number, column: number | null): number | null {
  if (column === null) return null;
  return asNumber(sheet.cell(row, column));
}

export function text(sheet: SheetView, row: number, column: number | null): string | null {
  if (column === null) return null;
  return asText(sheet.cell(row, column));
}

export function date(sheet: SheetView, row: number, column: number | null): string | null {
  if (column === null) return null;
  const cell: CellValue = sheet.cell(row, column);
  return asDateIso(cell);
}

/** A sheet by exact name, case-insensitively. */
export function sheetNamed(workbook: WorkbookView, ...names: string[]): SheetView | null {
  const wanted = names.map((name) => name.toLowerCase());
  const match = workbook.sheetNames.find((name) => wanted.includes(name.trim().toLowerCase()));
  return match ? workbook.sheet(match) : null;
}

/** ISO date plus whole days. */
export function addDays(iso: string, days: number): string {
  const stamp = Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000;
  return new Date(stamp).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** `m/d/yyyy` anywhere in a text, as ISO. */
export function slashedDateIn(value: string | null): string | null {
  if (!value) return null;
  const match = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(value);
  if (!match) return null;
  return asDateIso({ kind: "text", text: `${match[1]}/${match[2]}/${match[3]}`, number: null, date: null });
}

/** Sum of the present values, or null when none is present. A missing value is never added as zero. */
export function sumPresent(values: readonly (number | null | undefined)[]): number | null {
  let total = 0;
  let any = false;
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) continue;
    total += value;
    any = true;
  }
  return any ? total : null;
}

/** Sum that is null when ANY value is missing: for totals that would understate. */
export function sumAll(values: readonly (number | null | undefined)[]): number | null {
  if (values.length === 0) return null;
  let total = 0;
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) return null;
    total += value;
  }
  return total;
}
