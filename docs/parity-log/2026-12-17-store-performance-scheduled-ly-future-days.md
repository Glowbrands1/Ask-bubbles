## 17 Dec 2026: Store Performance "Scheduled LY (same weekday)" Pending for future days of the period — not needed in the sibling app

- **Report**: on the Labor / Schedule view, `SCHEDULED LY (Same weekday)`
  showed `PENDING` for Dec 16–27, 2026 (report date Dec 15, 2026) although
  `store_schedule_days` had published rows for Dec 17–28, 2025 for all 7
  stores. Dec 28–29, 2026 did show LY hours only because Dec 29–30, 2025 fall
  inside this fiscal year's range.
- **Cause**: `loadStorePerformanceSources` read this year's Woven days through
  the end of the period, but last year's only through 364 days before the
  report date.
- **Fix**: `scheduleRanges` (repository.ts) runs last year's range through 364
  days before the end of the period. Read only: no import, migration or stored
  data changes. The AI's `read_store_performance` reads the same view, so it
  gets the LY hours too.

Ask Sunny's `main` (2349787) has no Store Performance report and no Woven
schedule loader, so nothing is ported.
