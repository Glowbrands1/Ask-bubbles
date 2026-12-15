-- ============================================================================
-- ROLLBACK for 20261215003000_bcs_nightly_status.sql
-- ============================================================================
--
-- Drops the nightly run status table. DESTRUCTIVE for the run history it holds;
-- the server sends a new status every night.
--
--   psql ... -1 -f supabase/rollbacks/20261215003000_bcs_nightly_status_down.sql

drop table if exists public.bcs_nightly_status;
