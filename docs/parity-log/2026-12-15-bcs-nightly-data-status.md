## 15 Dec 2026: Store Performance "Data status" panel (BCS nightly run) — Bubbles-only

Pau asked for an administrator-only Data status panel on Reports > Store
Performance showing how the BCS reporting server's nightly run went (Domo,
Woven, Revel intake, Build, Finished report, Bubbles parser check,
Send/upload), live while it runs, with each step's log tail. The server is
Buff City Soap's own (the seven Bowen stores' reports), so the panel, its
table (`bcs_nightly_status`), its intake (`/api/reports/store-performance/intake`)
and its reader (`data_status` in `read_store_performance`) stay in this app.

Not a fix, and no shared mechanism changed: the intake reuses this app's
existing report-ingestion credential (`src/lib/reporting/ingest-credential.ts`,
`REPORTING_INGEST_SECRET`) unchanged. The Store Performance import's per-file
loop moved into `src/lib/reporting/store-performance/import-files.ts` so the
administrator's import and the intake read files the same way; Store
Performance is Bubbles-only, so there is nothing to port. If the sibling ever
gets a nightly server of its own, port the mechanism (`src/lib/reporting/bcs-status/`),
not the step names.
