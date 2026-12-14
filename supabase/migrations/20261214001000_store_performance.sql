-- STORE PERFORMANCE REPORT: IMPORTED BCS FILES (Pau, 14 Dec 2026)
--
-- The Reports page (Insights > Reports > Store Performance) reads Buff City Soap's own report files for the seven
-- stores: the BCS Daily Summary, Consolidated pack, Labor Review, Production and Production & Waste Events workbooks,
-- and Woven's scheduled-hours CSV. An administrator uploads them on the page (`/api/reports/store-performance/import`);
-- a newer file with the same layout is uploaded the same way.
--
--   store_performance_imports  one row per workbook: what it is, its report date, and the figures read from it
--                              (`payload`, the parser's output, `src/lib/reporting/store-performance/types.ts`).
--                              The page reads the latest import of each kind on or before the report date chosen.
--   store_schedule_days        one row per store-day from the Woven CSV. A newer export replaces the days it covers.
--                              `published = false` is a day in the trailing run of zeros (the schedule is not
--                              published yet): pending, never zero hours. `actual_hours` is null while Woven's actual
--                              hours are blank.
--
-- Store figures are loaded in production from the files, never written here (this repository is public). Server-only:
-- the routes read and write with the secret key and check permissions and store scope.
--
-- Not applied by the pull request: applied after merge.

create table if not exists public.store_performance_imports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('daily_summary', 'consolidated', 'labor_review', 'production', 'production_waste')),
  as_of date not null,
  period_label text check (length(period_label) <= 20),
  file_name text not null check (length(file_name) between 1 and 300),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  payload jsonb not null,
  imported_by text check (length(imported_by) <= 200),
  imported_at timestamptz not null default now(),
  unique (kind, sha256)
);

create index if not exists store_performance_imports_latest_idx
  on public.store_performance_imports (kind, as_of desc, imported_at desc);

comment on table public.store_performance_imports is
  'BCS report workbooks imported for the Store Performance report: one row per file, the figures read from it in payload. Uploaded by an administrator on the Reports page.';

create table if not exists public.store_schedule_days (
  location_id text not null check (location_id ~ '^loc-[A-Za-z0-9-]{1,16}$'),
  day date not null,
  scheduled_hours numeric(8, 2),
  actual_hours numeric(8, 2),
  published boolean not null,
  file_name text not null check (length(file_name) between 1 and 300),
  imported_at timestamptz not null default now(),
  primary key (location_id, day),
  check (published or scheduled_hours is null)
);

comment on table public.store_schedule_days is
  'Woven scheduled hours per store-day for the Store Performance report. published = false: the schedule is not published yet (pending, not zero). actual_hours null: blank in the export (pending).';

alter table public.store_performance_imports enable row level security;
alter table public.store_performance_imports force row level security;
alter table public.store_schedule_days enable row level security;
alter table public.store_schedule_days force row level security;
revoke all on public.store_performance_imports from anon, authenticated;
revoke all on public.store_schedule_days from anon, authenticated;
