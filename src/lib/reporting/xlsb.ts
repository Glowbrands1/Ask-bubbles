import JSZip from "jszip";

import { ReportParseError } from "./errors";
import { EMPTY_CELL, normalizeCellText, type CellValue, type SheetView, type WorkbookView } from "./workbook";

/**
 * ============================================================================
 * EXCEL BINARY WORKBOOKS (.xlsb), READ-ONLY
 * ============================================================================
 *
 * BCS's Product Display Quantity Form is saved as .xlsb (Pau, 14 Dec 2026), a
 * format ExcelJS does not read. This reads just enough of it — sheet names,
 * shared strings and cell values (MS-XLSB, "BIFF12" records) — to give the
 * parsers the same `WorkbookView` an .xlsx gives them. Formulas are read as
 * their cached values; styles, so dates, are not decoded (a date reads as its
 * serial number). Nothing is ever written, and nothing outside the zip is read.
 *
 * A record is: its type (1–2 bytes) and its size (1–4 bytes), each 7 bits per
 * byte with the high bit meaning "more", then `size` bytes of data.
 */

const BRT = {
  rowHdr: 0,
  cellBlank: 1,
  cellRk: 2,
  cellError: 3,
  cellBool: 4,
  cellReal: 5,
  cellSt: 6,
  cellIsst: 7,
  fmlaString: 8,
  fmlaNum: 9,
  fmlaBool: 10,
  fmlaError: 11,
  sstItem: 19,
  bundleSh: 156,
} as const;

interface BinaryRecord {
  readonly type: number;
  readonly data: DataView;
}

function* records(bytes: Uint8Array): Generator<BinaryRecord> {
  let at = 0;
  const varint = (maxBytes: number): number | null => {
    let value = 0;
    for (let index = 0; index < maxBytes; index += 1) {
      if (at >= bytes.length) return null;
      const byte = bytes[at];
      at += 1;
      value += (byte & 0x7f) * 2 ** (7 * index);
      if ((byte & 0x80) === 0) return value;
    }
    return value;
  };
  while (at < bytes.length) {
    const type = varint(2);
    const size = varint(4);
    if (type === null || size === null || at + size > bytes.length) {
      throw new ReportParseError("workbook_unreadable", "The .xlsb file is damaged: a record runs past its part.");
    }
    yield { type, data: new DataView(bytes.buffer, bytes.byteOffset + at, size) };
    at += size;
  }
}

/** An XLWideString at `offset`: a 32-bit character count, then UTF-16LE. Returns the text and the offset after it. */
function wideString(data: DataView, offset: number): { text: string; next: number } {
  if (offset + 4 > data.byteLength) return { text: "", next: data.byteLength };
  const count = data.getUint32(offset, true);
  if (count === 0xffffffff) return { text: "", next: offset + 4 }; // a null string
  const end = offset + 4 + count * 2;
  if (end > data.byteLength) throw new ReportParseError("workbook_unreadable", "The .xlsb file is damaged: a string runs past its record.");
  const units: number[] = [];
  for (let at = offset + 4; at < end; at += 2) units.push(data.getUint16(at, true));
  let text = "";
  for (let start = 0; start < units.length; start += 4096) text += String.fromCharCode(...units.slice(start, start + 4096));
  return { text, next: end };
}

/** An RK number: a 30-bit integer or the high bits of a double, optionally ×100. */
function rkNumber(raw: number): number {
  const divided = (raw & 0x01) !== 0;
  let value: number;
  if ((raw & 0x02) !== 0) {
    value = raw >> 2;
  } else {
    const view = new DataView(new ArrayBuffer(8));
    view.setUint32(0, 0, true);
    view.setUint32(4, raw & 0xfffffffc, true);
    value = view.getFloat64(0, true);
  }
  return divided ? value / 100 : value;
}

const number = (value: number): CellValue =>
  Number.isFinite(value) ? { kind: "number", text: String(value), number: value, date: null } : { kind: "error", text: String(value), number: null, date: null };
const text = (value: string): CellValue => {
  const normalized = normalizeCellText(value);
  return normalized ? { kind: "text", text: normalized, number: null, date: null } : EMPTY_CELL;
};
const bool = (value: number): CellValue => ({ kind: "boolean", text: value ? "TRUE" : "FALSE", number: null, date: null });
const error = (): CellValue => ({ kind: "error", text: "#ERROR", number: null, date: null });

function decodeSheet(name: string, bytes: Uint8Array, strings: readonly string[]): SheetView {
  const cells = new Map<number, Map<number, CellValue>>();
  let row = -1;
  let rowCount = 0;
  let columnCount = 0;
  for (const { type, data } of records(bytes)) {
    if (type === BRT.rowHdr) {
      if (data.byteLength >= 4) row = data.getUint32(0, true);
      continue;
    }
    if (type < BRT.cellBlank || type > BRT.fmlaError || row < 0 || data.byteLength < 8) continue;
    const column = data.getUint32(0, true);
    let value: CellValue;
    switch (type) {
      case BRT.cellRk:
        value = number(rkNumber(data.getUint32(8, true)));
        break;
      case BRT.cellReal:
      case BRT.fmlaNum:
        value = number(data.getFloat64(8, true));
        break;
      case BRT.cellSt:
      case BRT.fmlaString:
        value = text(wideString(data, 8).text);
        break;
      case BRT.cellIsst:
        value = text(strings[data.getUint32(8, true)] ?? "");
        break;
      case BRT.cellBool:
      case BRT.fmlaBool:
        value = bool(data.getUint8(8));
        break;
      case BRT.cellError:
      case BRT.fmlaError:
        value = error();
        break;
      default:
        continue; // a blank cell
    }
    if (value.kind === "empty") continue;
    const line = cells.get(row + 1) ?? new Map<number, CellValue>();
    line.set(column + 1, value);
    cells.set(row + 1, line);
    rowCount = Math.max(rowCount, row + 1);
    columnCount = Math.max(columnCount, column + 1);
  }
  return {
    name,
    rowCount,
    columnCount,
    cell: (r, c) => cells.get(r)?.get(c) ?? EMPTY_CELL,
  };
}

/** True for an .xlsb zip: its workbook part is binary. */
export async function looksLikeXlsb(bytes: Uint8Array): Promise<boolean> {
  try {
    const zip = await JSZip.loadAsync(bytes);
    return zip.file("xl/workbook.bin") !== null;
  } catch {
    return false;
  }
}

/** Reads an .xlsb workbook. Sheets are decoded when first asked for. */
export async function readXlsbWorkbook(bytes: Uint8Array): Promise<WorkbookView> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (cause) {
    throw new ReportParseError("workbook_unreadable", "The file could not be read as an Excel workbook.", { cause });
  }
  const part = async (path: string) => zip.file(path)?.async("uint8array") ?? null;
  const workbookPart = await part("xl/workbook.bin");
  const relsXml = await zip.file("xl/_rels/workbook.bin.rels")?.async("string");
  if (!workbookPart || !relsXml) throw new ReportParseError("workbook_unreadable", "The .xlsb file has no workbook part.");

  const targets = new Map<string, string>();
  for (const element of relsXml.match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = /\bId="([^"]+)"/.exec(element)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(element)?.[1];
    if (id && target) targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }

  const sheets: { name: string; path: string }[] = [];
  for (const { type, data } of records(workbookPart)) {
    if (type !== BRT.bundleSh || data.byteLength < 8) continue;
    const relation = wideString(data, 8);
    const name = wideString(data, relation.next).text;
    const path = targets.get(relation.text);
    if (name && path) sheets.push({ name, path });
  }
  if (sheets.length === 0) throw new ReportParseError("workbook_unreadable", "The workbook contains no sheets.");

  const strings: string[] = [];
  const sharedPart = await part("xl/sharedStrings.bin");
  if (sharedPart) {
    for (const { type, data } of records(sharedPart)) {
      if (type === BRT.sstItem && data.byteLength >= 5) strings.push(wideString(data, 1).text);
    }
  }

  const decoded = new Map<string, SheetView>();
  const bytesOf = new Map<string, Uint8Array>();
  for (const sheet of sheets) {
    const content = await part(sheet.path);
    if (content) bytesOf.set(sheet.name, content);
  }
  return {
    sheetNames: sheets.map((sheet) => sheet.name),
    sheet(name: string): SheetView | null {
      const cached = decoded.get(name);
      if (cached) return cached;
      const content = bytesOf.get(name);
      if (!content) return null;
      const view = decodeSheet(name, content, strings);
      decoded.set(name, view);
      return view;
    },
  };
}
