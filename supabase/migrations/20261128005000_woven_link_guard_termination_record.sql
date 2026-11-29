-- ---------------------------------------------------------------------------
-- A LINK'S TERMINATION RECORD CAN BE WRITTEN; ITS IDENTITY STILL CANNOT.
--
-- Production has a guard trigger on employee_account_links (applied outside
-- this repository's migrations) that refuses every update except
-- managed_status, managed_location, managed_role and updated_at. The access
-- sync's DISABLE_TERMINATED (20261128003000_woven_disable_terminated.sql)
-- writes the termination record on the link: terminated_at,
-- revoked_woven_status, last_synced_at, then access_revoked_at once the Auth
-- ban and session revocation are done. The trigger refused those writes:
--
--   * 23:17 UTC sync, 28 Nov 2026: a Terminated assistant manager matched by
--     email was disabled, banned and signed out, but the revocation could not
--     be recorded (revocation_not_recorded). Every run would propose the
--     disable again.
--   * Worse, for a person whose link already exists, the disable function's
--     own update of terminated_at would be refused and the whole disable
--     rolled back: the account would stay active.
--
-- This replaces the trigger function so those four termination-record columns
-- may change as well. Everything else on a link (who it is, how it was made,
-- why, by whom) still never changes. The sibling app's lifecycle migration
-- allows the same columns.
--
-- Idempotent. Same trigger name, same table.
-- ---------------------------------------------------------------------------

create or replace function public.employee_account_links_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mutable constant text[] := array[
    'managed_status', 'managed_location', 'managed_role', 'updated_at',
    'terminated_at', 'access_revoked_at', 'revoked_woven_status', 'last_synced_at'
  ];
begin
  if (to_jsonb(new) - v_mutable) is distinct from (to_jsonb(old) - v_mutable) then
    raise exception 'employee_account_links: only managed_status, managed_location and managed_role can change (and, through the termination functions, the termination record); a link''s identity never does'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.employee_account_links_guard_update() from public, anon, authenticated, service_role;

drop trigger if exists employee_account_links_guard_update on public.employee_account_links;
create trigger employee_account_links_guard_update
  before update on public.employee_account_links
  for each row execute function public.employee_account_links_guard_update();
