## 14 Dec 2026: Reports opens Store Performance; plain figure font — not needed in the sibling app

- `/reports` redirects to Store Performance while it is the only report in
  the registry (Pau: "should be reports asap when clicking"). The Reports
  index is this app's own.
- Store Performance's card figures, panel titles and movers use the app's
  regular font, bold, instead of the wide display face (Pau: "the fonts are
  weird"). Only `src/features/reports/store-performance/report.tsx`; the
  shared chart kit is unchanged.

A calendar Month window was built and then dropped (Pau: Buff's reports all
run on the fiscal calendar — day, week, period and year to date — and the
files hold no day-by-day sales before Nov 23 or for last year).

Neither change touches a shared mechanism (chat, forms, Corrective Action,
policy citation, access, knowledge sync, Woven), so nothing is ported.
