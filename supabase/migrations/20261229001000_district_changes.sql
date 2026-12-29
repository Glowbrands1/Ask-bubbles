-- ---------------------------------------------------------------------------
-- DISTRICTS THAT ADMINISTRATORS CHANGE THEMSELVES (Madeline, 25 Dec 2026: "Marissa and I need to be able to manage users
-- and districts ourselves ... without having to prompt or request a change every time something changes in our team").
--
-- `district_changes`: one row per saved change, each with a first day. The app replays them, in date order, on its
-- checked-in roster (src/lib/districts). Nothing before the first day changes. An empty table changes nothing.
--
-- `woven_position_holds`: accounts whose role and area an administrator set by hand on the Leadership Hub's People page.
-- The nightly Woven position sync leaves those two alone; a termination in Woven still turns the account off.
--
-- Store Performance puts the saved district on each report as it is read, by the report's own dates, so no stored report
-- is changed. Woven is not written to.
--
-- ADDITIVE ONLY: two new tables and two functions. Applying it changes no existing row.
-- RLS is on with no policies: only the server's secret key reads or writes.
-- ---------------------------------------------------------------------------

create table public.district_changes (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('move', 'manager')),
  -- The app's id for the store, `loc-` and its number. Null when the change is who runs the district.
  location_id text check (location_id ~ '^loc-[A-Za-z0-9-]{1,16}$'),
  district text not null check (length(btrim(district)) between 2 and 60),
  from_district text,
  -- "Last, First"; null: nobody runs it.
  manager text check (manager is null or length(btrim(manager)) between 3 and 120),
  effective date not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by text not null,
  cancelled_at timestamptz,
  cancelled_by text,
  check ((kind = 'move') = (location_id is not null)),
  check ((cancelled_at is null) = (cancelled_by is null))
);
create index district_changes_in_force_idx on public.district_changes (effective, created_at) where cancelled_at is null;

create table public.woven_position_holds (
  app_user_id uuid primary key references public.app_users (id) on delete cascade,
  held_by text not null,
  held_at timestamptz not null default now()
);

alter table public.district_changes enable row level security;
alter table public.district_changes force row level security;
alter table public.woven_position_holds enable row level security;
alter table public.woven_position_holds force row level security;
revoke all on public.district_changes, public.woven_position_holds from public, anon, authenticated;
grant all on public.district_changes, public.woven_position_holds to service_role;

-- All of the changes are saved, or none are.
create function public.save_district_changes(p_changes jsonb, p_by text)
returns void language plpgsql set search_path = '' as $$
declare
  c jsonb;
begin
  for c in select value from jsonb_array_elements(p_changes) loop
    insert into public.district_changes (kind, location_id, district, from_district, manager, effective, created_by)
    values (c ->> 'kind', c ->> 'location_id', c ->> 'district', c ->> 'from_district', c ->> 'manager', (c ->> 'effective')::date, p_by);
  end loop;
end $$;

-- Takes back a change that has not started by p_today. False when there is no such change.
create function public.cancel_district_change(p_id uuid, p_today date, p_by text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.district_changes set cancelled_at = now(), cancelled_by = p_by
  where id = p_id and cancelled_at is null and effective > p_today;
  return found;
end $$;

revoke all on function public.save_district_changes(jsonb, text), public.cancel_district_change(uuid, date, text) from public, anon, authenticated;
grant execute on function public.save_district_changes(jsonb, text), public.cancel_district_change(uuid, date, text) to service_role;
