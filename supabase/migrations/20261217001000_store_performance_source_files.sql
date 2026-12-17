-- STORE PERFORMANCE: THE ORIGINAL FILES, KEPT 90 DAYS (Pau, 17 Dec 2026)
--
-- "do u keep reports in supabase? can you add a download each or download all button here" — on the report's
-- "Where these figures come from" list. Until now an import kept only the figures read from a file
-- (`store_performance_imports.payload`, the Woven day tables) and dropped the file. From now on every imported file
-- is also kept, as uploaded, in the private `store-performance-files` bucket, for 90 days after its latest import
-- ("Keep files for a set time, such as 90 days, and delete older ones automatically"). A daily scheduled route
-- (`/api/reports/store-performance/source-files/cron`) deletes the file and its row once `expires_at` has passed.
--
--   kind          the import kind the file was read as (daily_summary, consolidated, ..., woven_schedule).
--   file_name     the name it was uploaded under; the report's source list shows the same name.
--   sha256        the file's content hash. Upsert key: importing the same bytes again keeps one copy and moves
--                 imported_at and expires_at forward.
--   storage_path  the object's key in the bucket: <kind>/<sha256 first 16>/<safe name>.
--   expires_at    imported_at + 90 days.
--
-- Server-only, like the rest of Store Performance: the import writes with the secret key, the download routes
-- check Manage integrations and mint a short-lived signed URL. No policy grants the browser's roles anything, on the
-- table or on the bucket's objects.

create table if not exists public.store_performance_source_files (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (length(kind) between 1 and 40),
  file_name text not null check (length(file_name) between 1 and 300),
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null check (length(storage_path) between 1 and 400),
  size_bytes bigint not null check (size_bytes >= 0),
  imported_by text check (length(imported_by) <= 200),
  imported_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists store_performance_source_files_expires_idx
  on public.store_performance_source_files (expires_at);
create index if not exists store_performance_source_files_kind_idx
  on public.store_performance_source_files (kind, file_name, imported_at desc);

comment on table public.store_performance_source_files is
  'Store Performance: the original imported files, kept 90 days in the private store-performance-files bucket. Server-only.';

alter table public.store_performance_source_files enable row level security;
revoke all on public.store_performance_source_files from anon, authenticated;

-- Private, 20 MB (the import refuses files over 15 MB). No MIME list: the Display form arrives as .xlsb.zip.
insert into storage.buckets (id, name, public, file_size_limit)
values ('store-performance-files', 'store-performance-files', false, 20971520)
on conflict (id) do nothing;
