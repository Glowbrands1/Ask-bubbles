## 22 Dec 2026: Store Performance reads the monthly BCS Inventory Report — Bubbles-only

The combined Bowen BCS Inventory Report (.xlsm: Inv. Summary, COGS Report, and
the Finished Goods, Raw Materials and Packaging Comps) is a new import kind,
`inventory_report`, with its own Inventory tab on Reports > Store Performance.

- The file names a fiscal period and no date, so `fiscal-periods.ts` holds
  Buff's fiscal calendar (through 2028). A year that is not on it is refused.
- A store-period with one amount in all three Comps tabs is withheld and shown
  as pending with the reason; it cannot be three categories' counts.
- Needs `supabase/migrations/20261222001000_store_performance_inventory.sql`
  before a file can be imported. Until then, and until the first file, the tab
  says none is imported.
- The Bonus tab is not built: its structure is not final. The report accepts a
  new tab from `TAB_LABEL` alone (`load-view.ts`).

Store Performance is Bubbles-only (Ask Sunny has no `store_performance_imports`
and no such report), so there is nothing to port.

AI can read it: yes (`read_store_performance`, tab `inventory`).
