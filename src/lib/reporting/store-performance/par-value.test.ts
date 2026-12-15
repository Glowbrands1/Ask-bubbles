import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import { readXlsbWorkbook } from "@/lib/reporting/xlsb";

import { storePerformanceForModel } from "./for-model";
import { parseImportFile, summarizeImport } from "./parse-file";
import { SYNTHETIC_STORES, syntheticSources } from "./synthetic-fixture";
import { PAR_GAP, buildStorePerformanceView } from "./view";

/*
 * Par value (Pau, 14 Dec 2026): "On the Production & Waste tab, fill "Par value" from it: per store, par quantity
 * per item × that item's cost, summed, and show it next to On hand. Items with no par in the form show "No par",
 * not an estimate." The cost comes from MarketMan's cost export. Every figure and file here is made up: the
 * repository is public.
 */

const { dodge, bellevue, kearney } = SYNTHETIC_STORES;
const STORES = [dodge, bellevue, kearney];

/* ---- a tiny .xlsb writer (BIFF12 records), just enough to test the reader ---- */

function varint(value: number): number[] {
  const out: number[] = [];
  do {
    let byte = value & 0x7f;
    value = Math.floor(value / 128);
    if (value > 0) byte |= 0x80;
    out.push(byte);
  } while (value > 0);
  return out;
}
const u32 = (value: number) => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
const wide = (text: string) => [...u32(text.length), ...[...text].flatMap((ch) => [ch.charCodeAt(0) & 0xff, ch.charCodeAt(0) >> 8])];
const f64 = (value: number) => [...new Uint8Array(new Float64Array([value]).buffer)];
const record = (type: number, data: number[]) => [...varint(type), ...varint(data.length), ...data];

type Cell = string | number | null;

function sheetBin(rows: Cell[][], strings: string[]): Uint8Array {
  const bytes: number[] = [];
  rows.forEach((row, r) => {
    bytes.push(...record(0, [...u32(r), ...u32(0), 0, 0, 0, 0, 0]));
    row.forEach((cell, c) => {
      const header = [...u32(c), ...u32(0)];
      if (cell === null) return;
      if (typeof cell === "number") {
        // Whole numbers as RK integers, the rest as doubles: the two ways Excel writes them.
        if (Number.isInteger(cell)) bytes.push(...record(2, [...header, ...u32(((cell << 2) | 0x02) >>> 0)]));
        else bytes.push(...record(5, [...header, ...f64(cell)]));
      } else if (c % 2 === 0) {
        let index = strings.indexOf(cell);
        if (index < 0) index = strings.push(cell) - 1;
        bytes.push(...record(7, [...header, ...u32(index)]));
      } else {
        bytes.push(...record(6, [...header, ...wide(cell)]));
      }
    });
  });
  return new Uint8Array(bytes);
}

async function xlsb(sheets: Record<string, Cell[][]>): Promise<Uint8Array> {
  const zip = new JSZip();
  const strings: string[] = [];
  const workbook: number[] = [];
  const rels: string[] = [];
  Object.entries(sheets).forEach(([name, rows], index) => {
    zip.file(`xl/worksheets/sheet${index + 1}.bin`, sheetBin(rows, strings));
    rels.push(`<Relationship Id="rId${index + 1}" Type="worksheet" Target="worksheets/sheet${index + 1}.bin"/>`);
    workbook.push(...record(156, [...u32(0), ...u32(index + 1), ...wide(`rId${index + 1}`), ...wide(name)]));
  });
  zip.file("xl/workbook.bin", new Uint8Array(workbook));
  zip.file("xl/_rels/workbook.bin.rels", `<?xml version="1.0"?><Relationships>${rels.join("")}</Relationships>`);
  zip.file("xl/sharedStrings.bin", new Uint8Array(strings.flatMap((text) => record(19, [0, ...wide(text)]))));
  return zip.generateAsync({ type: "uint8array" });
}

const FORM_DATE = 46154; // 2026-05-12, as Excel stores a date

const formRows: Cell[][] = [
  ["Store Name", "Product Category", "Item Description", "Display Value", "Owner", "SKU"],
  ["NE Omaha Dodge", "Bars", "Item A", 10, "Made-up", "SKU-A"],
  ["NE Omaha Dodge", "Bars", "Item B", 2.5, "Made-up", "SKU-B"],
  ["NE Omaha Dodge", "Bars", "Item B", 2.5, "Made-up", "SKU-B"],
  ["NE Omaha Dodge", "Bars", "Item B, other scent", 3, "Made-up", "SKU-B"],
  ["NE Omaha Dodge", "Bars", "Item without a par", null, "Made-up", "SKU-X"],
  ["NE Bellevue", "Scrubs", "Item D", 6, "Made-up", "SKU-D"],
  ["Some Other Store", "Bars", "Item A", 99, "Made-up", "SKU-A"],
];

describe("the .xlsb reader", () => {
  it("reads sheet names, shared and inline strings, RK integers and doubles", async () => {
    const workbook = await readXlsbWorkbook(await xlsb({ First: [["a", "b"], [1, 2.25]], Second: [[null, "x"]] }));
    expect(workbook.sheetNames).toEqual(["First", "Second"]);
    const first = workbook.sheet("First")!;
    expect([first.cell(1, 1).text, first.cell(1, 2).text, first.cell(2, 1).number, first.cell(2, 2).number]).toEqual(["a", "b", 1, 2.25]);
    expect(workbook.sheet("Second")!.cell(1, 2).text).toBe("x");
    expect(workbook.sheet("Second")!.cell(1, 1).kind).toBe("empty");
  });

  it("refuses a damaged part instead of reading garbage", async () => {
    const zip = new JSZip();
    zip.file("xl/workbook.bin", new Uint8Array([156, 0x80 | 50, 1]));
    zip.file("xl/_rels/workbook.bin.rels", "<Relationships/>");
    await expect(readXlsbWorkbook(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow(/damaged/);
  });
});

describe("the BCS Product Display Quantity Form", () => {
  it("keeps the report's stores, each display item (two can share a SKU), skips rows with no par, and reads the form's date", async () => {
    const bytes = await xlsb({ "Display Form": [["Date:", FORM_DATE]], "Display Count Library - Final": formRows });
    const parsed = await parseImportFile("BCS Product Display Quantity Form.xlsb.zip", bytes);
    expect(parsed.kind).toBe("display_par");
    if (parsed.kind !== "display_par") return;
    expect(parsed.asOf).toBe("2026-05-12");
    expect(parsed.otherStores).toBe(1);
    // A repeated row of the same item counts once; another item on the same SKU is its own par.
    expect(parsed.items.map((item) => [item.sku, item.item, item.parQty])).toEqual([
      ["SKU-A", "Item A", 10],
      ["SKU-B", "Item B", 2.5],
      ["SKU-B", "Item B, other scent", 3],
      ["SKU-D", "Item D", 6],
    ]);
    expect(parsed.items.find((item) => item.sku === "SKU-X"), "no par in the form: no row, never a guess").toBeUndefined();
    expect(summarizeImport(parsed).excluded.join(" ")).toMatch(/1 other store/);
  });
});

describe("MarketMan's cost export", () => {
  it("reads a CSV with a SKU and a Cost column; a blank cost is left out", async () => {
    const csv = "Name,SKU,Cost\nItem A,SKU-A,$2.50\nItem B,SKU-B,\nItem C,SKU-C,\"1,000.00\"\n";
    const parsed = await parseImportFile("marketman-costs.csv", new TextEncoder().encode(csv), new Date("2026-12-14T12:00:00Z"));
    expect(parsed.kind).toBe("item_cost");
    if (parsed.kind !== "item_cost") return;
    expect(parsed.asOf).toBe("2026-12-14");
    expect(parsed.costs.map((cost) => [cost.storeId, cost.sku, cost.unitCost])).toEqual([
      [null, "SKU-A", 2.5],
      [null, "SKU-C", 1000],
    ]);
  });

  it("with a store column, keeps each report store's own cost", async () => {
    const csv = "Buyer,Name,SKU,Cost\nNE Omaha Dodge,Item A,SKU-A,2\nSome Other Store,Item A,SKU-A,3\n";
    const parsed = await parseImportFile("marketman-costs.csv", new TextEncoder().encode(csv));
    if (parsed.kind !== "item_cost") throw new Error(parsed.kind);
    expect(parsed.costs).toEqual([{ storeId: dodge, sku: "SKU-A", item: "Item A", unitCost: 2 }]);
    expect(parsed.excluded).toEqual(["Some Other Store"]);
  });
});

describe("Par value on Production & Waste", () => {
  const row = (view: ReturnType<typeof buildStorePerformanceView>, id: string) => view.production.rows.find((entry) => entry.store.id === id)!;

  it("is par quantity × cost, summed per store, next to on hand; a store's own cost wins over the export's", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "production" }, STORES);
    // 10 × $2 + 4 × $3 + 2 × $5 (Omaha Dodge's own SKU-C cost, not the export's $9).
    expect(row(view, dodge)).toMatchObject({ onHandUnits: 15, parUnits: 16, parValue: 42, parGap: null });
  });

  it("a store with a par item MarketMan has no cost for shows No cost, never a part sum", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "production" }, STORES);
    expect(row(view, bellevue)).toMatchObject({ parUnits: 11, parValue: null, parGap: PAR_GAP.missing_cost });
    expect(view.production.totals).toMatchObject({ parValue: null, parGap: PAR_GAP.missing_cost });
  });

  it("a store the form has no rows for shows No par", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "production" }, STORES);
    expect(row(view, kearney)).toMatchObject({ parUnits: null, parValue: null, parGap: PAR_GAP.store_no_par });
    expect(PAR_GAP.store_no_par.label).toBe("No par");
  });

  it("before the cost export is imported, par units show and par value says No cost", () => {
    const view = buildStorePerformanceView({ ...syntheticSources(), itemCosts: null }, { tab: "production" }, [dodge]);
    expect(row(view, dodge)).toMatchObject({ parUnits: 16, parValue: null, parGap: PAR_GAP.no_cost_file });
    const card = view.production.cards.find((entry) => entry.id === "par")!;
    expect(card).toMatchObject({ value: null, pendingLabel: "No cost" });
    expect(card.helper).toMatch(/Par 16 units, on hand 15/);
    expect(card.helper).toMatch(/May 12, 2026/);
    expect(view.summary.points.join(" "), "the summary says why, not the Production file's old par note").toMatch(/Par is 16 units against 15 on hand; par value: No cost\./);
    expect(view.summary.points.join(" ")).not.toMatch(/Par values are pending/);
  });

  it("without the form, par is Not imported", () => {
    const view = buildStorePerformanceView({ ...syntheticSources(), displayPar: null }, { tab: "production" }, [dodge]);
    expect(row(view, dodge)).toMatchObject({ parUnits: null, parValue: null, parGap: PAR_GAP.no_form });
  });

  it("one store lists its items: on hand against par; an item not on the form shows No par", () => {
    const view = buildStorePerformanceView(syntheticSources(), { tab: "production" }, [dodge]);
    const items = Object.fromEntries(view.production.parItems.map((item) => [item.sku, item]));
    expect(items["SKU-A"]).toMatchObject({ onHandUnits: 8, parQty: 10, unitCost: 2, parValue: 20, gap: null });
    expect(items["SKU-C"]).toMatchObject({ onHandUnits: null, parQty: 2, unitCost: 5, parValue: 10 });
    expect(items["SKU-E"]).toMatchObject({ onHandUnits: 3, parQty: null, parValue: null, gap: PAR_GAP.no_par });
    expect(buildStorePerformanceView(syntheticSources(), { tab: "production" }, STORES).production.parItems, "several stores: no item list").toEqual([]);
    const shared = syntheticSources();
    const form = shared.displayPar!.payload;
    const withTwin = { ...shared, displayPar: { ...shared.displayPar!, payload: { ...form, items: [...form.items, { storeId: dodge, sku: "SKU-A", item: "Item A2", category: "Bars", parQty: 5 }] } } };
    const twin = buildStorePerformanceView(withTwin, { tab: "production" }, [dodge]);
    expect(twin.production.parItems.find((item) => item.sku === "SKU-A"), "two display items on one SKU: one row, par summed").toMatchObject({ item: "Item A / Item A2", parQty: 15, parValue: 30 });
    expect(twin.production.totals?.parValue).toBe(52);
  });

  it("the AI reads par units, par value and each gap in the page's words", () => {
    const all = storePerformanceForModel(buildStorePerformanceView(syntheticSources(), { tab: "production" }, STORES)) as Record<string, unknown>;
    const byStore = all.by_store as Record<string, string>[];
    const of = (name: RegExp) => byStore.find((entry) => name.test(entry.store))!;
    expect(of(/Omaha Dodge/)).toMatchObject({ par_units: "16", par_value: "$42" });
    expect(of(/Bellevue/).par_value).toMatch(/^No cost: /);
    expect(of(/Kearney/).par_value).toMatch(/^No par: /);
    expect(all.par_source).toMatch(/May 12, 2026/);

    const one = storePerformanceForModel(buildStorePerformanceView(syntheticSources(), { tab: "production" }, [dodge])) as Record<string, unknown>;
    expect(one).toMatchObject({ items_without_par: 1, items_without_cost: 0 });
    expect(JSON.stringify(one.par_by_item)).toMatch(/"sku":"SKU-E"[^}]*"par_units":"No par: /);
  });
});
