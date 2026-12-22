import { addDays } from "./sheet-kit";

/**
 * BUFF'S FISCAL PERIODS, BY DATE (the BCS workbooks' own Calendar tab, Dec 2026).
 *
 * Twelve periods of 4, 4 and 5 weeks a quarter, Monday to Sunday. The last period runs to the day before the next
 * fiscal year starts, so a 53-week year's P12 has six weeks (2026: Nov 23 – Jan 3). The monthly Inventory Report names
 * only its period ("2026 P11 Inventory"), so its dates come from here. A year that is not listed has no dates: null,
 * never a guess; add the next year's first Monday when Buff publishes it.
 */
const YEAR_STARTS: Readonly<Record<number, string>> = {
  2024: "2024-01-01",
  2025: "2024-12-30",
  2026: "2025-12-29",
  2027: "2027-01-04",
  2028: "2028-01-03",
  2029: "2029-01-01",
};

/** Weeks of the year before each period starts, P1 to P12. */
const WEEKS_BEFORE = [0, 4, 8, 13, 17, 21, 26, 30, 34, 39, 43, 47] as const;

export function fiscalPeriodDates(year: number, period: number): { start: string; end: string } | null {
  const first = YEAR_STARTS[year];
  const next = YEAR_STARTS[year + 1];
  const before = WEEKS_BEFORE[period - 1];
  if (!first || !next || before === undefined) return null;
  const following = WEEKS_BEFORE[period];
  return { start: addDays(first, before * 7), end: addDays(following === undefined ? next : addDays(first, following * 7), -1) };
}

/** "2026 P11", "2026 P11 Inventory" → year and period. */
export function readFiscalPeriod(value: string | null): { year: number; period: number; label: string } | null {
  const match = /\b(20\d{2})\s*P(\d{1,2})\b/i.exec(value ?? "");
  if (!match) return null;
  const period = Number(match[2]);
  if (period < 1 || period > 12) return null;
  return { year: Number(match[1]), period, label: `${match[1]} P${String(period).padStart(2, "0")}` };
}
