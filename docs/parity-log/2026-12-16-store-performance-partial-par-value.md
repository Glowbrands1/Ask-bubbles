## 16 Dec 2026: Store Performance Par value shows a partial sum plus the missing-cost count — not needed in the sibling app

- **Pau's decision (16 Dec 2026)**: "when some, but not all, par items have a
  cost, show the sum over the items that DO have a cost, plus a clear note with
  the number of par items missing a cost, e.g. '$1,234 · 11 items missing
  cost'." This replaces the 14 Dec rule
  (`2026-12-14-store-performance-par-value.md`) that a store's par value is
  "No cost", never a partial sum, unless every par item has a cost.
- A missing cost adds nothing and is never estimated; a $0 cost is a cost.
  With no par item priced the value stays "No cost"; "No par" and "Not
  imported" are unchanged. The totals row and the Par value card sum the
  stores that have a par value and name the stores left out ("1 store not
  included"); every other total still needs every store.
- The AI reads the same through `read_store_performance` (tab production):
  `par_value`, `par_value_note`, `par_items_missing_cost` and, on the total,
  `par_stores_not_included`.

Ask Sunny has no Store Performance report and no product par, so nothing is
ported. The change is read/view only: no intake, import, migration or stored
data changes.
