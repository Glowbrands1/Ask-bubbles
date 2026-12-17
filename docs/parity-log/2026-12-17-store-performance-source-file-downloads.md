## 17 Dec 2026: Store Performance original files kept 90 days, with downloads — Bubbles-only

Pau asked, on the report's "Where these figures come from" list: "do u keep
reports in supabase? can you add a download each or download all button
here", then "Keep files for a set time, such as 90 days, and delete older ones
automatically". Until now an import kept only the figures it read.

Every file `importFiles` reads (the administrator's import and the BCS
server's intake) is now also kept in the private `store-performance-files`
bucket, one row per file in `store_performance_source_files`
(`supabase/migrations/20261217001000_store_performance_source_files.sql`), for
90 days after its latest import. Administrators (Manage integrations) get a
Download link per source line and a "Download all" zip
(`/api/reports/store-performance/source-files/[id]` and `/all`); a daily
scheduled route (`/source-files/cron`) deletes expired files. Files imported
before this change were never kept; their line says to re-import them.

Store Performance is Bubbles-only (Ask Sunny has no such report:
`Glowbrands1/ask-sunny` has no `store_performance_imports` and no "Where these
figures come from" list, by code search on 17 Dec 2026), so there is nothing
to port. If the sibling gets an imported-file report, port the mechanism
(`src/lib/reporting/store-performance/source-files.ts`), not the bucket name.

AI can read it: not needed. The downloads are the same files whose figures
`read_store_performance` already returns; the chat gains no new figure.
