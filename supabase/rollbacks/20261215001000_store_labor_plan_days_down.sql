-- ============================================================================
-- ROLLBACK for 20261215001000_store_labor_plan_days.sql
-- ============================================================================
--
-- Removes ONLY the table that migration created. DESTRUCTIVE for the imported
-- daily Labor Plan days; they can be re-imported from Woven's daily Labor Plan CSV.
--
--   psql ... -1 -f supabase/rollbacks/20261215001000_store_labor_plan_days_down.sql

drop table if exists public.store_labor_plan_days;
