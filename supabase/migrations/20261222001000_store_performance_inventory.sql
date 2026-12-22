-- STORE PERFORMANCE REPORT: THE MONTHLY BCS INVENTORY REPORT (22 Dec 2026)
--
-- One more kind of import row in store_performance_imports, uploaded on the Reports page or sent to the intake like the
-- others:
--   inventory_report  the combined Bowen BCS Inventory Report (.xlsm): start and end inventory, COGS and each period's
--                     ending inventory by store. as_of is the fiscal period's last day, period_label "P11-26".
-- The page's Inventory tab reads the latest one.
--
-- Store figures are loaded in production from the files, never written here (this repository is public).
--
-- Not applied by the pull request: applied after merge. Until it is, importing an Inventory Report is refused by the old
-- check and the Inventory tab says none is imported; every other file and tab is unaffected.

alter table public.store_performance_imports drop constraint if exists store_performance_imports_kind_check;
alter table public.store_performance_imports add constraint store_performance_imports_kind_check
  check (kind in ('daily_summary', 'consolidated', 'labor_review', 'production', 'production_waste', 'display_par', 'item_cost', 'inventory_report'));
