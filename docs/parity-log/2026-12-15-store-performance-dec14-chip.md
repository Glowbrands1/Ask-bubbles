## 15 Dec 2026: Store Performance report-date chip opened the day before — not needed in the sibling app

- Report ("why i cant click dec 14"): Dec 14 had a Consolidated pack (with its
  own summary sheet) and a Labor Review, but no BCS Daily Summary workbook. The
  view always preferred the Daily Summary, looked up as the latest on or before
  the report date, so Dec 14 loaded the Dec 13 summary. The page showed Dec 13
  and the Dec 14 chip led back to the same page.
- Fix: `currentSummary` (`src/lib/reporting/store-performance/view.ts`) uses
  the Consolidated pack's summary when it is newer than the Daily Summary; a
  tie keeps the Daily Summary. The view and the Woven ranges in
  `repository.ts` both use it.
- The AI reads the same view through `read_store_performance`, so it now gets
  Dec 14 figures too.

Ask Sunny has no Store Performance report, so nothing is ported. This does
not touch chat, forms, Corrective Action, policy citation, access, knowledge
sync or Woven.
