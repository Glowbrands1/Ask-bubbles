## 17 Dec 2026: Store Performance "Data status" tab limited to named people — Bubbles-only

Pau, on Reports > Store Performance > Data status: "can you make sure only
[four named people] can see this view". The tab, its API
(`/api/reports/store-performance/data-status`) and the AI's copy
(`data_status` in `read_store_performance`) now share one check,
`mayViewBcsDataStatus` (`src/lib/reporting/bcs-status/viewers.ts`): when the
server variable `BCS_DATA_STATUS_EMAILS` lists anyone, only a verified sign-in
on it sees the status; unset, administrators (Manage integrations) do, as
before. The addresses are set in Vercel, never in this public repository.

Not needed in Ask Sunny: the Data status panel and the BCS nightly server are
Buff City Soap's own and were never ported (see
`2026-12-15-bcs-nightly-data-status.md`). The mechanism is the same as
`HR_TRACKING_SHEET_EMAILS`, which both apps already have.
