-- STORE PERFORMANCE REPORT: WOVEN DAILY LABOR PLAN (Pau, 15 Dec 2026)
--
-- "Add support for a daily labor plan file (columns: store, date, planned_hours) from the Woven import, store it per
-- store per day … Never estimate a missing day; show it as pending."
--
--   store_labor_plan_days  one row per store-day from Woven's daily Labor Plan CSV, uploaded on the Reports page like
--                          the other files. A newer export replaces the days it covers. When a store's daily rows
--                          exist, the Labor tab adds up the plan for exactly the days of the chosen window; the weekly
--                          plan (store_labor_plan_weeks) is used only when there are none.
--                          `planned_hours` null: the export has the day with no plan in it — pending, never zero.
--
-- Store figures are loaded in production from the file, never written here (this repository is public). Server-only:
-- the routes read and write with the secret key and check permissions and store scope.
--
-- Not applied by the pull request: applied after merge.

create table if not exists public.store_labor_plan_days (
  location_id text not null check (location_id ~ '^loc-[A-Za-z0-9-]{1,16}$'),
  day date not null,
  planned_hours numeric(8, 2) check (planned_hours >= 0),
  file_name text not null check (length(file_name) between 1 and 300),
  imported_at timestamptz not null default now(),
  primary key (location_id, day)
);

comment on table public.store_labor_plan_days is
  'Woven daily Labor Plan (budget hours) per store and day, for the Store Performance report. planned_hours null: no plan in Woven for that day (pending).';

alter table public.store_labor_plan_days enable row level security;
alter table public.store_labor_plan_days force row level security;
revoke all on public.store_labor_plan_days from anon, authenticated;
