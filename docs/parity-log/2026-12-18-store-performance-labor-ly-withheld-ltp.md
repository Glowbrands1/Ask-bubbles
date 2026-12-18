## 18 Dec 2026: Store Performance explains a withheld Labor $ LY and shows the LTP tab — Bubbles-only

"Ask Bubbles – Store Performance (\"Sales and scheduled hours by store\"
table): explain PENDING Labor $ LY and show LTP." Where Revel's 2025 Labor
export has a wage-rate typo on a store-day, the BCS Daily Summary writes "No
2025 data" in Labor 2025 and explains it in an Excel cell comment; the page
showed a bare Pending.

- `src/lib/reporting/workbook.ts`: cell comments are read from the package
  itself (`readCellComments`, following the relationships, so
  `xl/comments/comment1.xml` works) and exposed as `SheetView.comment`. The
  ExcelJS retry still hides them from ExcelJS, which cannot load them there.
- `parse-daily-summary.ts`: `laborCostLyReason` (the comment and the
  store-days it names) per store and window, and the Total row's own
  (`totalLaborCostLyReason`). LTP keeps every period, newest first.
- `view.ts` / `report.tsx`: the Pending badge's tooltip and a footnote under the
  table say why; a new "LTP – prior periods net sales by store" table.
- `for-model.ts`: the reason, the LTP periods and SFS/BOPIS reach the AI.

Store Performance and the BCS Daily Summary are Bubbles-only (Ask Sunny has no
such report), so there is nothing to port. The comment reader in `workbook.ts`
is generic, but Ask Sunny's report parsers do not read comments today.
