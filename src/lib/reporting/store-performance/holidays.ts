/**
 * DAYS THE STORES ARE CLOSED (Pau, 17 Dec 2026: on the Labor tab's day-by-day table, Thu Nov 26 showed 0.0 h
 * scheduled against 0.0 h last year and "vs LY" read PENDING — "instead of saying pending here, say thanksgiving").
 *
 * Thanksgiving is the fourth Thursday of November. A closed day's zeros are real zeros (see `parse-woven-csv.ts`),
 * so a comparison that cannot be made on it is named for the holiday, not left Pending.
 */
export function storeHoliday(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [, year, month, day] = match;
  if (month !== "11") return null;
  // The first Thursday of November falls on day 1..7; the fourth is three weeks later.
  const firstWeekday = new Date(Date.UTC(Number(year), 10, 1)).getUTCDay();
  const firstThursday = 1 + ((4 - firstWeekday + 7) % 7);
  return Number(day) === firstThursday + 21 ? "Thanksgiving" : null;
}
