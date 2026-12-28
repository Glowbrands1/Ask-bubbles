/**
 * Formatting for the Store Performance page and its AI reader, in one place so
 * the page and the chat say a figure the same way. Every formatter returns
 * null for a missing figure; the caller shows that as Pending.
 */

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const ok = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value);

export function fmtMoney(value: number | null | undefined, cents = false): string | null {
  return ok(value) ? (cents ? usd2 : usd0).format(value) : null;
}

export function fmtCount(value: number | null | undefined): string | null {
  return ok(value) ? int.format(value) : null;
}

/** Batches may be fractional: 2 → "2", 1.5 → "1.5". */
export function fmtBatches(value: number | null | undefined): string | null {
  if (!ok(value)) return null;
  return Number.isInteger(value) ? int.format(value) : value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

export function fmtHours(value: number | null | undefined): string | null {
  return ok(value) ? `${one.format(value)} h` : null;
}

/** A fraction as a percent: 0.131 → "13.1%". */
export function fmtPct(value: number | null | undefined): string | null {
  return ok(value) ? `${one.format(value * 100)}%` : null;
}

/** A signed change, as a fraction: -0.02 → "−2.0%". */
export function fmtChange(value: number | null | undefined): string | null {
  if (!ok(value)) return null;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${one.format(Math.abs(value) * 100)}%`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "2026-12-12" → "Dec 12, 2026" (or "Dec 12" without the year). */
export function fmtDate(iso: string | null | undefined, withYear = true): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  return withYear ? `${MONTHS[month - 1]} ${day}, ${year}` : `${MONTHS[month - 1]} ${day}`;
}

/** "Sat Dec 12". */
export function fmtDay(iso: string): string {
  const weekday = WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
  return `${weekday} ${fmtDate(iso, false)}`;
}

export function fmtRange(start: string | null | undefined, end: string | null | undefined): string | null {
  if (!start || !end) return fmtDate(end ?? start ?? null);
  if (start === end) return fmtDate(start);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmtDate(start, !sameYear)} – ${fmtDate(end)}`;
}

/** A ratio of two figures, or null when either is missing or the base is not positive. */
export function ratio(numerator: number | null | undefined, denominator: number | null | undefined): number | null {
  if (!ok(numerator) || !ok(denominator) || denominator <= 0) return null;
  return numerator / denominator;
}

/** The change from `base` to `value`, as a fraction, or null. */
export function change(value: number | null | undefined, base: number | null | undefined): number | null {
  if (!ok(value) || !ok(base) || base <= 0) return null;
  return value / base - 1;
}
