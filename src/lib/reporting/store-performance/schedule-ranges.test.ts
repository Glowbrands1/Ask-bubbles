import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ getSupabaseAdmin: () => ({}) }));

import { addDays } from "./sheet-kit";
import { scheduleRanges } from "./repository";

/** True when some range covers the day. */
const loaded = (ranges: readonly [string, string][], day: string) => ranges.some(([from, to]) => from <= day && day <= to);

describe("store_schedule_days ranges read for the Labor / Schedule view", () => {
  // Report date Tue Dec 15, 2026; fiscal year Dec 29, 2025 – period end Sun Jan 3, 2027.
  // Bug: "SCHEDULED LY (Same weekday)" showed PENDING for Dec 16–27, 2026 though Woven had published rows for
  // Dec 17–28, 2025: the last-year range stopped at 364 days before the report date (Dec 16, 2025).
  const ranges = scheduleRanges({ from: "2025-12-29", to: "2027-01-03", week: null });

  it("loads last year's same weekday for every future day of the period", () => {
    for (let day = "2026-12-16"; day <= "2027-01-03"; day = addDays(day, 1)) {
      expect(loaded(ranges, day), day).toBe(true);
      expect(loaded(ranges, addDays(day, -364)), `LY of ${day}`).toBe(true);
    }
    for (let ly = "2025-12-17"; ly <= "2025-12-28"; ly = addDays(ly, 1)) expect(loaded(ranges, ly), ly).toBe(true);
  });

  it("runs last year's range from 364 days before the year start to 364 days before the period end", () => {
    expect(ranges).toEqual([
      ["2025-12-29", "2027-01-03"],
      ["2024-12-30", "2026-01-04"],
    ]);
  });

  it("adds the week asked for and its week last year", () => {
    expect(scheduleRanges({ from: null, to: null, week: "2026-12-14" })).toEqual([
      ["2026-12-14", "2026-12-20"],
      ["2025-12-15", "2025-12-21"],
    ]);
  });
});
