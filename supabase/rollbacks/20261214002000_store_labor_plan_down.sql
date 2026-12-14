-- ============================================================================
-- ROLLBACK for 20261214002000_store_labor_plan.sql
-- ============================================================================
--
-- Removes ONLY the table that migration created. DESTRUCTIVE for the imported
-- Labor Plan weeks; they can be re-imported from Woven's Labor Plan CSV.
--
--   psql ... -1 -f supabase/rollbacks/20261214002000_store_labor_plan_down.sql

drop table if exists public.store_labor_plan_weeks;
