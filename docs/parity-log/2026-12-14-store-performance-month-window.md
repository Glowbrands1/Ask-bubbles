## 14 Dec 2026: Store Performance — calendar Month window, Reports opens it directly, plain figure font — not needed in the sibling app

Three follow-ups to the Store Performance report (see
`2026-12-14-store-performance-report.md`), all in code only this app has:

- **Window: Month** (Pau: "add a Month option to the WINDOW filter… calendar
  months… No estimates"). A calendar month, the current one to date, added
  up from the files' day-by-day rows (Revel from the Consolidated pack's Daily
  Data, Woven, MarketMan's dated waste and production events). Last year is
  the same calendar dates. A store-month without every day in those rows is
  "No data". The Production & Waste parser now also keeps its events by
  store and day (`daily`); imports made before this show No data for a month
  until the file is uploaded again.
- **/reports opens the report** (Pau: "should be reports asap when
  clicking"). With one report in the registry, the Reports index redirects
  to it. The index (`src/app/(app)/reports/page.tsx`) is this app's own.
- **Figures and panel titles in the app's regular font** (Pau: "the fonts are
  weird"), in `src/features/reports/store-performance/report.tsx` only. The
  shared chart kit is unchanged.

The sibling's Salon Performance report reads its own company's files through
its own code, so none of this is ported. No shared mechanism (chat, forms,
Corrective Action, policy citation, access, knowledge sync, Woven sync)
changed.
