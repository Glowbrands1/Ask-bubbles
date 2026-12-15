## 15 Dec 2026: Store Performance daily Labor Plan from Woven — not needed in the sibling app

- Reports > Store Performance, Labor tab (Pau: "Labor Plan currently only sums
  complete Mon–Sun weeks, so Day and Week-to-date show 'NO FULL WEEK'. Add
  support for a daily labor plan file (columns: store, date, planned_hours) …
  Never estimate a missing day; show it as pending"). A new import, Woven's
  daily Labor Plan CSV, is kept one row per store-day in
  `store_labor_plan_days` (migration `20261215001000_store_labor_plan_days.sql`).
  When daily rows exist for the stores in scope, Labor Plan and Actual % of Plan
  add up exactly the window's days; the weekly plan is the fallback.

This is a CSV uploaded on the report page, not the Woven sync, and the Store
Performance report, its parsers and its tables are this app's own. Ask Sunny has
no Store Performance report, so nothing is ported.
