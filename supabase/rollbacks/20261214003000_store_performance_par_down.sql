-- ============================================================================
-- ROLLBACK for 20261214003000_store_performance_par.sql
-- ============================================================================
--
-- Removes the imported display forms and cost exports, then restores the
-- earlier list of import kinds. DESTRUCTIVE for those two imports; they can be
-- re-imported from the files.
--
--   psql ... -1 -f supabase/rollbacks/20261214003000_store_performance_par_down.sql

delete from public.store_performance_imports where kind in ('display_par', 'item_cost');
alter table public.store_performance_imports drop constraint if exists store_performance_imports_kind_check;
alter table public.store_performance_imports add constraint store_performance_imports_kind_check
  check (kind in ('daily_summary', 'consolidated', 'labor_review', 'production', 'production_waste'));
