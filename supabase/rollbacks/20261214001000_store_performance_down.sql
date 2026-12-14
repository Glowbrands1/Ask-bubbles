-- ============================================================================
-- ROLLBACK for 20261214001000_store_performance.sql
-- ============================================================================
--
-- Removes ONLY the two tables that migration created. DESTRUCTIVE for the
-- imported store figures; they can be re-imported from the source files.
--
--   psql ... -1 -f supabase/rollbacks/20261214001000_store_performance_down.sql

drop table if exists public.store_schedule_days;
drop table if exists public.store_performance_imports;
