-- STORE PERFORMANCE REPORT: PAR VALUE FROM THE BCS DISPLAY FORM AND MARKETMAN COSTS (Pau, 14 Dec 2026)
--
-- "Here is Marissa's BCS Product Display Quantity Form (5.12.26). She confirmed it is the current par for all 7 stores.
-- On the Production & Waste tab, fill 'Par value' from it: per store, par quantity per item × that item's cost, summed
-- … Items with no par in the form show 'No par', not an estimate." The form carries no item cost; the cost comes from
-- MarketMan's cost export (Pau's choice, 14 Dec 2026).
--
-- Two more kinds of import row in store_performance_imports, each uploaded on the Reports page like the others:
--   display_par  the BCS Product Display Quantity Form: par quantity per store and item (`payload.items`).
--   item_cost    MarketMan's cost export: cost per item, per store when the export names the store (`payload.costs`).
-- The page reads the latest of each: par changes two or three times a year, so a form stays current until the next.
--
-- Store figures are loaded in production from the files, never written here (this repository is public).
--
-- Not applied by the pull request: applied after merge.

alter table public.store_performance_imports drop constraint if exists store_performance_imports_kind_check;
alter table public.store_performance_imports add constraint store_performance_imports_kind_check
  check (kind in ('daily_summary', 'consolidated', 'labor_review', 'production', 'production_waste', 'display_par', 'item_cost'));
