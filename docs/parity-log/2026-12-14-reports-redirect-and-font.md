## 14 Dec 2026: Store Performance Week window; Reports opens Store Performance; plain figure font — not needed in the sibling app

- `/reports` redirects to Store Performance while it is the only report in
  the registry (Pau: "should be reports asap when clicking"). The Reports
  index is this app's own.
- Store Performance's card figures, panel titles and movers use the app's
  regular font, bold, instead of the wide display face (Pau: "the fonts are
  weird"). Only `src/features/reports/store-performance/report.tsx`; the
  shared chart kit is unchanged.

- **Window: Week** (Pau: "a Week window plus a dropdown of full fiscal
  weeks, Monday to Sunday … defaulting to the latest complete week"): one
  complete fiscal week of this fiscal year, added up from the files'
  day-by-day rows (Revel, Woven, MarketMan's dated events; the Labor
  Review's week tab when it has the week). Last year is the same fiscal week,
  364 days earlier. Anything missing is "No data". The Production & Waste
  parser now also keeps its events by store and day (`daily`).

A calendar Month window was built first and dropped (Pau: Buff's reports run
on the fiscal calendar, and the files hold no day-by-day sales before Nov 23
or for last year).

None of these touches a shared mechanism (chat, forms, Corrective Action,
policy citation, access, knowledge sync, Woven), so nothing is ported.
