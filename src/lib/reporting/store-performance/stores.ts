import { COMPANY_LOCATION_ENTRIES } from "@/config/company/locations";

/**
 * ============================================================================
 * THE SEVEN STORES THE STORE PERFORMANCE REPORT READS (Pau, 14 Dec 2026)
 * ============================================================================
 *
 * "Only include these 7 stores: 0066 Kearney, 0067 Bellevue, 0219 Lee's Summit,
 * 0225 Sioux Falls, 0236 Grand Island, 0264 Omaha Dodge, 0309 Sioux Falls
 * Dawley Farms."
 *
 * The source files name a store three different ways: by Buff's store number
 * ("0066", "0066 NE Kearney", Woven's "0066 Kearney"), and by the Revel/report
 * name ("NE Kearney", "SD Dawley farms"). Each resolves here to the roster's
 * location id (`loc-<code>`), so scope checks work exactly as on every other
 * page. Dawley Farms is the company's store 0309 and the roster's code 338
 * (`companyNumber`, District Manager 3 Nov 2026).
 *
 * A row for any other store is DROPPED and counted, never guessed onto one of
 * these seven: a figure on the wrong store is worse than a missing one.
 */
export interface ReportStore {
  /** Roster location id, `loc-<code>`. */
  readonly id: string;
  /** Buff's four-digit store number, as the files print it. */
  readonly number: string;
  /** Short display name. */
  readonly name: string;
  /** Lower-case names the report files use for this store. */
  readonly sourceNames: readonly string[];
}

const SOURCE_NAMES: Readonly<Record<string, { name: string; aliases: string[] }>> = {
  "0066": { name: "Kearney", aliases: ["ne kearney", "kearney"] },
  "0067": { name: "Bellevue", aliases: ["ne bellevue", "bellevue"] },
  "0219": { name: "Lee's Summit", aliases: ["mo lees summit", "mo lee's summit", "lees summit", "lee's summit"] },
  "0225": { name: "Sioux Falls", aliases: ["sd sioux falls", "sioux falls"] },
  "0236": { name: "Grand Island", aliases: ["ne grand island", "grand island"] },
  "0264": { name: "Omaha Dodge", aliases: ["ne omaha dodge", "omaha dodge"] },
  "0309": {
    name: "Sioux Falls Dawley Farms",
    aliases: ["sd dawley farms", "dawley farms", "sd sioux falls dawley farms", "sioux falls dawley farms"],
  },
};

function rosterIdFor(number: string): string | null {
  const bare = number.replace(/^0+/, "");
  const entry = COMPANY_LOCATION_ENTRIES.find(
    (location) => location.code === bare || location.companyNumber === bare,
  );
  return entry ? `loc-${entry.code}` : null;
}

export const REPORT_STORES: readonly ReportStore[] = Object.entries(SOURCE_NAMES).flatMap(
  ([number, { name, aliases }]) => {
    const id = rosterIdFor(number);
    return id ? [{ id, number, name, sourceNames: aliases }] : [];
  },
);

export function reportStoreById(id: string): ReportStore | undefined {
  return REPORT_STORES.find((store) => store.id === id);
}

function fold(value: string): string {
  return value
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The store a source cell names, or null when it is not one of the seven.
 *
 * A leading store number decides on its own ("0309 SD Sioux Falls Dawley
 * Farms" is 0309 whatever follows). Without one, the WHOLE name must be one of
 * the store's known names: "SD Sioux Falls" is 0225 and "SD Dawley farms" is
 * 0309, and a partial match would put one store's figures on the other.
 */
export function resolveReportStore(raw: string | null | undefined): ReportStore | null {
  if (!raw) return null;
  const text = fold(raw);
  if (!text) return null;
  const numbered = /^(\d{2,4})\b/.exec(text);
  if (numbered) {
    const number = numbered[1].padStart(4, "0");
    return REPORT_STORES.find((store) => store.number === number) ?? null;
  }
  return REPORT_STORES.find((store) => store.sourceNames.includes(text)) ?? null;
}
