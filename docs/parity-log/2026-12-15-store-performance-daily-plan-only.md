## 15 Dec 2026: Store Performance Labor Plan is the daily plan only — not needed in the sibling app

- Reports > Store Performance, Labor tab (Pau: "Day and Week to date must show
  a real Labor Plan and Actual % of plan instead of 'No full week' … weeks run
  Sunday to Saturday … The Labor Plan for any window = the sum of Woven's DAILY
  plan hours for exactly the days in that window, per store … Never estimate …
  Don't fall back to splitting a weekly plan across days"). The weekly-plan
  fallback is removed: every window (Day, Week to date, Period to date, Year to
  date, Week, the weekly table) adds up `store_labor_plan_days` for exactly its
  days, and a store with any day missing shows "Pending" naming the dates. The
  report intake (`/api/reports/store-performance/intake`) already takes the
  daily CSV and upserts on (store, day); a test now proves a re-sent day
  replaces the old value.

Checked Ask Sunny's `main` (0d5bdfa): it has no Store Performance report, no
Labor Plan and no reporting intake, so nothing is ported.
