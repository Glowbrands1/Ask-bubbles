-- ============================================================================
-- ROLLBACK for 20261222001000_store_performance_inventory.sql
-- ============================================================================
--
-- Removes the imported Inventory Reports, then restores the earlier list of
-- import kinds. DESTRUCTIVE for those imports; they can be re-imported from
-- the files.
--
--   psql ... -1 -f supabase/rollbacks/20261222001000_store_performance_inventory_down.sql

delete from public.store_performance_imports where kind = 'inventory_report';
alter table public.store_performance_imports drop constraint if exists store_performance_imports_kind_check;
alter table public.store_performance_imports add constraint store_performance_imports_kind_check
  check (kind in ('daily_summary', 'consolidated', 'labor_review', 'production', 'production_waste', 'display_par', 'item_cost'));
