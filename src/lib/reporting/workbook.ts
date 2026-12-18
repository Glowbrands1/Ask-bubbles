import ExcelJS from "exceljs";
import JSZip from "jszip";

import { ReportParseError } from "./errors";

/**
 * A NARROW, LIBRARY-INDEPENDENT VIEW OF A WORKBOOK.
 *
 * Parsers are written against `SheetView`, never against ExcelJS. Two reasons,
 * both practical rather than architectural taste:
 *
 *   1. Tests can build a `SheetView` from a literal grid, so the parsing rules
 *      can be exercised without generating a real `.xlsx` for every case.
 *   2. CACHED FORMULA VALUES are normalised here, once. The audited sheet is
 *      reported to have no formulas in its data band, but other sheets in the
 *      same workbook do, and a formula cell read naively yields
 *      `{ formula, result }` rather than a number. Every parser would otherwise
 *      have to remember that.
 *
 * Cells are addressed 1-indexed by (row, column) to match how spreadsheets are
 * discussed, and `columnLetter` converts to the letters the schema stores as
 * `comp_sales_facts.source_column`.
 */

export type CellKind = "empty" | "text" | "number" | "boolean" | "date" | "error";

export interface CellValue {
  kind: CellKind;
  /** Display-ish text, whitespace-normalised. Empty string when the cell is empty. */
  text: string;
  /** Set only when the cell genuinely holds a number. Never coerced from text. */
  number: number | null;
  /** Set only when the cell holds a real date. */
  date: Date | null;
}

export const EMPTY_CELL: CellValue = { kind: "empty", text: "", number: null, date: null };

export interface SheetView {
  readonly name: string;
  /** Highest row index that holds anything. */
  readonly rowCount: number;
  /** Highest column index that holds anything. */
  readonly columnCount: number;
  cell(row: number, column: number): CellValue;
  /**
   * The cell's comment (Excel "note") text, whitespace-normalised, or null. Optional: views built from a grid or
   * an .xlsb carry none. The BCS Daily Summary explains a withheld figure in one (Dec 2026: "No 2025 data" on
   * Labor 2025 because of a Revel source data error).
   */
  comment?(row: number, column: number): string | null;
}

export interface WorkbookView {
  readonly sheetNames: string[];
  sheet(name: string): SheetView | null;
}

/** 1 -> "A", 27 -> "AA". Uppercase only, so it satisfies `^[A-Z]{1,3}$`. */
export function columnLetter(column: number): string {
  if (!Number.isInteger(column) || column < 1) {
    throw new RangeError(`Column index must be a positive integer, got ${column}`);
  }
  let remaining = column;
  let letters = "";
  while (remaining > 0) {
    const rest = (remaining - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    remaining = Math.floor((remaining - 1) / 26);
  }
  return letters;
}

/** "A" -> 1, "AA" -> 27. Case-insensitive. */
export function columnIndex(letters: string): number {
  const upper = letters.trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(upper)) {
    throw new RangeError(`Not a column reference: "${letters}"`);
  }
  let index = 0;
  for (const character of upper) {
    index = index * 26 + (character.charCodeAt(0) - 64);
  }
  return index;
}

/**
 * Collapses every run of whitespace — including the non-breaking spaces Excel
 * exports are full of — to a single space, and trims. Applied to every cell's
 * text on the way in so that no downstream comparison has to think about it.
 */
export function normalizeCellText(value: string): string {
  return value.replace(/[\s   ]+/g, " ").trim();
}

/**
 * Turns one ExcelJS cell into a `CellValue`.
 *
 * The ordering of these branches is the whole point: a formula cell is
 * unwrapped to its cached result FIRST, so a cached number reads as a number
 * rather than as an object.
 */
function toCellValue(raw: ExcelJS.CellValue): CellValue {
  if (raw === null || raw === undefined || raw === "") return EMPTY_CELL;

  // Formula: use the cached result Excel wrote at save time. A formula with no
  // cached result is treated as empty rather than as a zero — an uncalculated
  // cell is an absent figure, and inventing 0 would be a fabricated fact.
  if (typeof raw === "object" && "formula" in raw) {
    const result = (raw as ExcelJS.CellFormulaValue).result;
    if (result === null || result === undefined) return EMPTY_CELL;
    return toCellValue(result as ExcelJS.CellValue);
  }

  // Shared formula cells carry the same shape via `sharedFormula`.
  if (typeof raw === "object" && "sharedFormula" in raw) {
    const result = (raw as { result?: unknown }).result;
    if (result === null || result === undefined) return EMPTY_CELL;
    return toCellValue(result as ExcelJS.CellValue);
  }

  if (typeof raw === "number") {
    // NaN/Infinity cannot come from a well-formed sheet; refuse rather than
    // let a non-finite value reach a numeric column.
    if (!Number.isFinite(raw)) return { kind: "error", text: String(raw), number: null, date: null };
    return { kind: "number", text: String(raw), number: raw, date: null };
  }

  if (typeof raw === "boolean") {
    return { kind: "boolean", text: raw ? "TRUE" : "FALSE", number: null, date: null };
  }

  if (raw instanceof Date) {
    return { kind: "date", text: isoDate(raw), number: null, date: raw };
  }

  if (typeof raw === "object" && "richText" in raw) {
    const text = normalizeCellText(
      (raw as ExcelJS.CellRichTextValue).richText.map((run: { text: string }) => run.text).join(""),
    );
    return text ? { kind: "text", text, number: null, date: null } : EMPTY_CELL;
  }

  if (typeof raw === "object" && "error" in raw) {
    // #REF!, #N/A and friends. Explicitly an error, never a value.
    return {
      kind: "error",
      text: String((raw as ExcelJS.CellErrorValue).error),
      number: null,
      date: null,
    };
  }

  if (typeof raw === "object" && "text" in raw) {
    // Hyperlink cell: the visible text is what a reader sees.
    const text = normalizeCellText(String((raw as ExcelJS.CellHyperlinkValue).text ?? ""));
    return text ? { kind: "text", text, number: null, date: null } : EMPTY_CELL;
  }

  const text = normalizeCellText(String(raw));
  return text ? { kind: "text", text, number: null, date: null } : EMPTY_CELL;
}

/** UTC `yyyy-mm-dd`. Always UTC, so no local zone can shift the day. */
export function isoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

class ExcelSheetView implements SheetView {
  readonly name: string;
  readonly rowCount: number;
  readonly columnCount: number;
  private readonly sheet: ExcelJS.Worksheet;
  private readonly cache = new Map<string, CellValue>();
  private readonly comments: ReadonlyMap<string, string>;

  constructor(sheet: ExcelJS.Worksheet, comments: ReadonlyMap<string, string> = new Map()) {
    this.sheet = sheet;
    this.comments = comments;
    this.name = sheet.name;
    // `rowCount`/`columnCount` include trailing formatted-but-empty cells,
    // which is what we want for scanning: the parser decides what is padding.
    this.rowCount = Math.max(sheet.rowCount, sheet.actualRowCount);
    this.columnCount = Math.max(sheet.columnCount, sheet.actualColumnCount);
  }

  cell(row: number, column: number): CellValue {
    if (row < 1 || column < 1) return EMPTY_CELL;
    const key = `${row}:${column}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const value = toCellValue(this.sheet.getRow(row).getCell(column).value);
    this.cache.set(key, value);
    return value;
  }

  comment(row: number, column: number): string | null {
    if (row < 1 || column < 1) return null;
    return this.comments.get(`${columnLetter(column)}${row}`) ?? null;
  }
}

class ExcelWorkbookView implements WorkbookView {
  readonly sheetNames: string[];
  private readonly views = new Map<string, SheetView>();

  constructor(workbook: ExcelJS.Workbook, comments: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map()) {
    this.sheetNames = workbook.worksheets.map((sheet) => sheet.name);
    for (const sheet of workbook.worksheets) {
      this.views.set(sheet.name, new ExcelSheetView(sheet, comments.get(sheet.name)));
    }
  }

  sheet(name: string): SheetView | null {
    return this.views.get(name) ?? null;
  }
}

/** Reads `.xlsx`/`.xlsm` bytes. Never touches the network or the filesystem. */
export async function readWorkbook(buffer: Uint8Array): Promise<WorkbookView> {
  if (buffer.byteLength === 0) {
    throw new ReportParseError("workbook_unreadable", "The file is empty.");
  }
  // ExcelJS wants a Node Buffer-ish ArrayBuffer; a copy keeps the caller's
  // view intact and avoids a detached-buffer surprise.
  const bytes = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  let workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes);
  } catch (cause) {
    /*
     * ABSOLUTE PART PATHS (the BCS Labor Review, Daily Summary, Production and
     * P&W workbooks, Dec 2026). Their sheet relationships point at
     * "/xl/comments/comment1.xml" rather than "../comments/comment1.xml". Both
     * are valid OOXML; ExcelJS 4.4 resolves only the relative form and fails
     * the whole load on the cell comments. The retry rewrites those targets to
     * the relative form and changes nothing else — no cell, no value.
     */
    const repaired = await relativizePartTargets(bytes).catch(() => null);
    workbook = new ExcelJS.Workbook();
    try {
      if (!repaired) throw cause;
      await workbook.xlsx.load(repaired);
    } catch {
      throw new ReportParseError(
        "workbook_unreadable",
        "The file could not be read as an Excel workbook.",
        { cause },
      );
    }
  }
  if (workbook.worksheets.length === 0) {
    throw new ReportParseError("workbook_unreadable", "The workbook contains no sheets.");
  }
  // Comments are read from the package itself, wherever its relationships put them, so they survive the retry
  // below (which must hide them from ExcelJS). A package whose comments cannot be read still loads, without them.
  const comments = await readCellComments(bytes).catch(() => new Map<string, Map<string, string>>());
  return new ExcelWorkbookView(workbook, comments);
}

const XML_ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1] === "x" || entity[1] === "X" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return XML_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function xmlAttribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return match ? decodeXml(match[1] ?? match[2] ?? "") : null;
}

/** A relationship target as a package path: absolute ("/xl/comments/comment1.xml") or relative to `baseDir`. */
function resolvePartPath(baseDir: string, target: string): string {
  const parts = target.startsWith("/") ? [] : baseDir.split("/").filter(Boolean);
  for (const segment of target.replace(/^\//, "").split("/")) {
    if (segment === "..") parts.pop();
    else if (segment && segment !== ".") parts.push(segment);
  }
  return parts.join("/");
}

/** Id -> { type, target } of a `.rels` part, or an empty map when it is absent. */
async function readRelationships(zip: JSZip, path: string): Promise<Map<string, { type: string; target: string }>> {
  const relationships = new Map<string, { type: string; target: string }>();
  const xml = await zip.file(path)?.async("string");
  if (!xml) return relationships;
  for (const tag of xml.match(/<(?:\w+:)?Relationship\b[^>]*>/g) ?? []) {
    const id = xmlAttribute(tag, "Id");
    const target = xmlAttribute(tag, "Target");
    if (id && target) relationships.set(id, { type: xmlAttribute(tag, "Type") ?? "", target });
  }
  return relationships;
}

/**
 * Every cell comment in an .xlsx package: sheet name -> cell reference ("T12") -> text. Follows the workbook's and
 * each sheet's relationships, so comments are found at `xl/comments1.xml` (Excel) and at
 * `xl/comments/comment1.xml` (the BCS reports) alike. The text is every run of the comment joined, whitespace
 * normalised; an author prefix Excel adds stays in it.
 */
export async function readCellComments(bytes: ArrayBuffer): Promise<Map<string, Map<string, string>>> {
  const zip = await JSZip.loadAsync(bytes);
  const result = new Map<string, Map<string, string>>();
  const workbookXml = await zip.file("xl/workbook.xml")?.async("string");
  if (!workbookXml) return result;
  const workbookRels = await readRelationships(zip, "xl/_rels/workbook.xml.rels");
  for (const tag of workbookXml.match(/<(?:\w+:)?sheet\b[^>]*>/g) ?? []) {
    const name = xmlAttribute(tag, "name");
    const relId = xmlAttribute(tag, "r:id") ?? (/\s(?:\w+:)?id\s*=\s*"([^"]*)"/.exec(tag)?.[1] ?? null);
    const target = relId ? workbookRels.get(relId)?.target : undefined;
    if (!name || !target) continue;
    const sheetPath = resolvePartPath("xl", target);
    const sheetDir = sheetPath.split("/").slice(0, -1).join("/");
    const sheetFile = sheetPath.split("/").at(-1)!;
    const sheetRels = await readRelationships(zip, `${sheetDir}/_rels/${sheetFile}.rels`);
    const comments = new Map<string, string>();
    for (const relationship of sheetRels.values()) {
      if (!/\/comments$/.test(relationship.type)) continue;
      const xml = await zip.file(resolvePartPath(sheetDir, relationship.target))?.async("string");
      if (!xml) continue;
      for (const match of xml.matchAll(/<(?:\w+:)?comment\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?comment>/g)) {
        const ref = xmlAttribute(match[1], "ref");
        if (!ref) continue;
        const runs = [...match[2].matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((run) => decodeXml(run[1]));
        const text = normalizeCellText(runs.join(""));
        if (text) comments.set(ref.replace(/\$/g, "").toUpperCase(), text);
      }
    }
    if (comments.size > 0) result.set(name, comments);
  }
  return result;
}

/**
 * The retry for a workbook ExcelJS cannot load as written (the BCS Daily
 * Summary, Labor Review and Production & Waste workbooks, Dec 2026). It keeps
 * every cell and value and removes only what no parser reads:
 *
 *   - CELL COMMENTS and their VML shapes: ExcelJS finds comments only at
 *     `xl/commentsN.xml`; these files keep them at `xl/comments/comment1.xml`,
 *     and a comments relationship ExcelJS cannot resolve fails the whole load.
 *     The comments are NOT lost: `readWorkbook` reads them from the original
 *     package (`readCellComments`) and every sheet view exposes them
 *     (`SheetView.comment`). The Daily Summary explains a withheld Labor 2025
 *     figure in one (Dec 2026);
 *   - PICTURES (the logo on the Overview tab): written with an unprefixed
 *     drawing namespace ExcelJS cannot parse;
 *
 * and rewrites absolute part targets ("/xl/tables/table1.xml") to the
 * relative form ExcelJS resolves ("../tables/table1.xml"). Null when there was
 * nothing to change.
 */
export async function relativizePartTargets(bytes: ArrayBuffer): Promise<ArrayBuffer | null> {
  const zip = await JSZip.loadAsync(bytes);
  let changed = false;
  const rewrite = async (name: string, edit: (xml: string) => string) => {
    const xml = await zip.file(name)!.async("string");
    const next = edit(xml);
    if (next !== xml) {
      zip.file(name, next);
      changed = true;
    }
  };
  for (const name of Object.keys(zip.files)) {
    if (/^xl\/worksheets\/_rels\/[^/]+\.rels$/.test(name)) {
      await rewrite(name, (xml) =>
        xml
          .replace(/<Relationship\b[^>]*relationships\/(?:comments|vmlDrawing|drawing)"[^>]*\/>/g, "")
          .replace(/Target="\/xl\/([^"]+)"/g, (_match, rest: string) => `Target="../${rest}"`),
      );
    } else if (/^xl\/worksheets\/[^/]+\.xml$/.test(name)) {
      await rewrite(name, (xml) => xml.replace(/<(?:\w+:)?(?:drawing|legacyDrawing)\b[^>]*\/>/g, ""));
    }
  }
  for (const name of Object.keys(zip.files)) {
    if (/^xl\/(?:comments|drawings)\//.test(name)) {
      zip.remove(name);
      changed = true;
    }
  }
  return changed ? zip.generateAsync({ type: "arraybuffer" }) : null;
}

/**
 * Builds a `SheetView` from a literal grid, for tests and for any future
 * non-Excel source. `grid[0]` is row 1.
 */
export function sheetViewFromGrid(
  name: string,
  grid: (string | number | boolean | Date | null)[][],
  comments: Readonly<Record<string, string>> = {},
): SheetView {
  const rowCount = grid.length;
  const columnCount = grid.reduce((widest, row) => Math.max(widest, row.length), 0);
  return {
    name,
    rowCount,
    columnCount,
    cell(row: number, column: number): CellValue {
      const value = grid[row - 1]?.[column - 1];
      if (value === undefined) return EMPTY_CELL;
      return toCellValue(value as ExcelJS.CellValue);
    },
    comment(row: number, column: number): string | null {
      if (row < 1 || column < 1) return null;
      return comments[`${columnLetter(column)}${row}`] ?? null;
    },
  };
}
