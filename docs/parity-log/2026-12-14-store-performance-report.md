## 14 Dec 2026: Reports > Store Performance — not needed in the sibling app

Pau asked for this app's empty Reports page to be built out "like Ask Sunny's
Reports & Analytics > Salon Performance page, but in Bubbles teal", from Buff
City Soap's own files (BCS Daily Summary, Consolidated, Labor Review,
Production, Production & Waste Events, Woven scheduled hours). It is new here,
not a fix: the sibling already has its own Salon Performance report, read from
its own company's files, so the page, its parsers, its tables
(`store_performance_imports`, `store_schedule_days`) and its reader
(`read_store_performance`) stay in this app.

One shared file changed: `src/lib/reporting/workbook.ts`. When ExcelJS cannot
open a workbook as saved (absolute part targets, comments in
`xl/comments/`, pictures — four of Buff's files), `readWorkbook` now retries
once on a copy with those relationships relativized and the comment and
drawing parts removed; cell values are untouched. The sibling's
`workbook.ts` is the same code (checked against its `main` at 036503f), but
its report workbooks open on the first try, so the retry never runs there.
Not ported in this session (the sibling is attached read-only); port it the
next time a sibling report file fails to open with "Cannot read properties
of undefined (reading 'comments' | 'anchors' | 'Target')".
