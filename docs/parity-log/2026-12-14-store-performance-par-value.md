## 14 Dec 2026: Store Performance Par value (BCS display form × MarketMan cost) — not needed in the sibling app

- **Par** (Pau: "fill 'Par value' from it: per store, par quantity per item ×
  that item's cost, summed, and show it next to On hand. Items with no par in
  the form show 'No par', not an estimate"): the Production & Waste tab shows
  each store's par units (the BCS Product Display Quantity Form) next to On
  hand, and par value = par quantity × MarketMan item cost, summed. A store
  with any par item MarketMan has no cost for shows "No cost", never a partial
  sum. With one store chosen, a table lists each item's on hand against par.
- Two new import kinds (`display_par`, `item_cost`) and a read-only `.xlsb`
  reader (`src/lib/reporting/xlsb.ts`), because the form is saved as `.xlsb`.
- The AI reads it through `read_store_performance` (tab production).

Ask Sunny has no Store Performance report and no product par, so nothing is
ported. The Store Performance report and its `.xlsb` reader are this app's
own. They do not touch chat, forms, Corrective Action, policy citation, access,
knowledge sync or Woven.

**Note for Ask Sunny (call with Marissa, Curt and Maddie, 14 Dec 2026):**
Buff City stays on its 4-4-5 fiscal periods (week to date, period to date and
year to date are "the right windows"). Sun Tan City always reports by calendar
month. So if Ask Sunny builds this report, it gets a **Month** window, and Ask
Bubbles does not. Nothing has been built for this yet.
