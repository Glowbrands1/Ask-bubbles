## 14 Dec 2026: Store Performance Labor Plan from Woven's Labor Plan CSV — not needed in the sibling app

- Reports > Store Performance, Labor tab (Pau: "fill 'Labor Plan' from it for
  the selected window (sum complete Mon–Sun weeks), and set 'Actual % of plan'
  = Revel worked hours ÷ Labor Plan. Weeks with no plan in the file show 'No
  plan in Woven', not an estimate"). A new import, Woven's Labor Plan CSV
  (`store, week_start, week_end, planned_hours`), is kept one row per
  store-week in `store_labor_plan_weeks` (migration
  `20261214002000_store_labor_plan.sql`).

This is a CSV uploaded on the report page, not the Woven sync, and the Store
Performance report, its parsers and its tables are this app's own. Ask Sunny has
no Store Performance report, so nothing is ported.
