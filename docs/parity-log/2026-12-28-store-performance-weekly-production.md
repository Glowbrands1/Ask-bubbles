## 28 Dec 2026: Store Performance weekly production needs and category fullness — not needed in the sibling app

- **Weekly production** (Marissa: what each store needs to produce for the week, in units and batches, and category / store fullness %): the Production tab reads the nightly BCS Production file's `Weekly Production Needs`, `Weekly Production Summary`, `Summary Category Fullness`, `Category Fullness` and `Review Flags` sheets. Older display forms without those sheets still parse. The AI reads the same figures through `read_store_performance` (tab production).

Ask Sunny has no Store Performance report and no Buff City Soap production workbook, so nothing is ported. This change stays in Ask Bubbles. It does not touch chat intake, forms, Corrective Action, policy citation, access, knowledge sync or Woven beyond naming the new Store Performance figures in `read_store_performance`.
