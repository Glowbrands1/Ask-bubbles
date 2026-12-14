-- STORE PERFORMANCE REPORT: WOVEN LABOR PLAN (Pau, 14 Dec 2026)
--
-- "Here is woven_labor_plan.csv (columns: store, week_start, week_end, planned_hours; weekly Mon–Sun Woven Labor Plan
-- for the 7 stores) … fill Labor Plan from it … Weeks with no plan in the file show 'No plan in Woven', not an
-- estimate."
--
--   store_labor_plan_weeks  one row per store-week (Monday to Sunday) from Woven's Labor Plan CSV, uploaded on the
--                           Reports page like the other files. A newer export replaces the weeks it covers.
--                           `planned_hours` null: the export has the week with no plan in it — "No plan in Woven",
--                           never zero.
--
-- Store figures are loaded in production from the file, never written here (this repository is public). Server-only:
-- the routes read and write with the secret key and check permissions and store scope.
--
-- Not applied by the pull request: applied after merge.

create table if not exists public.store_labor_plan_weeks (
  location_id text not null check (location_id ~ '^loc-[A-Za-z0-9-]{1,16}$'),
  week_start date not null check (extract(isodow from week_start) = 1),
  planned_hours numeric(8, 2) check (planned_hours >= 0),
  file_name text not null check (length(file_name) between 1 and 300),
  imported_at timestamptz not null default now(),
  primary key (location_id, week_start)
);

comment on table public.store_labor_plan_weeks is
  'Woven Labor Plan (budget hours) per store and Monday-to-Sunday week, for the Store Performance report. planned_hours null: no plan in Woven for that week.';

alter table public.store_labor_plan_weeks enable row level security;
alter table public.store_labor_plan_weeks force row level security;
revoke all on public.store_labor_plan_weeks from anon, authenticated;
