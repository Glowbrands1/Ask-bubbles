# Labor report: "Actual (Woven)" column and summary line removed — Bubbles only (15 Dec 2026)

Reports > Store Performance > Labor showed an "Actual (Woven)" column (store
table and Day by day) and a summary line "Woven's actual hours are blank in the
export: pending". Buff City Soap has Woven timesheets off, so Woven never has
actual hours and both always read Pending. Both are removed for every window
(Day, WTD, PTD, YTD, Week), all stores and per store, and the AI reader
(`read_store_performance`) no longer returns `actual_hours_woven`. "Worked
(Revel)" stays the actual hours source; "Actual % of Plan" stays Revel worked ÷
Woven Labor Plan. No calculation or import changed.

**Sibling app: not needed.** Ask Sunny has no Store Performance report and no
Woven labor figures (`src/lib/reporting/` has no store-performance view), so
there is nothing to port.
