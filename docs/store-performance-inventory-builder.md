# Monthly BCS Inventory Report: rules for the server builder

Status: **not written yet.** Rules confirmed by Pau on 22 Dec 2026, checked by Pau
against the 2026 P11 workbook and its MarketMan summary files. The app side
(import, Inventory tab, AI reader) is done; see
`parity-log/2026-12-22-store-performance-inventory-report.md`.

## When it runs

On the last day (Sunday) of each fiscal period, not the last Sunday of the month.
Take the dates from the server's `tidy/bcs_fiscal_calendar.csv` (the app's copy is
`fiscal-periods.ts`; keep the two the same), never by adding four weeks: P3, P6
and P9 have five weeks, P12 has five or six (2026 P12 has six and ends 2027-01-03).

**Save what MarketMan returns that night.** Orders and credits carry their status
now, not their status on a past date: a delivery received or a credit closed later
drops out, so a late run cannot rebuild open and partial orders exactly.

## Where each figure comes from

The rules are confirmed. The builder runs on the reporting server, which already
pulls MarketMan live through its own session, so it needs no API key. The last
column is only a guide to where MarketMan's public V3 docs put the same figure,
**not tested against the account**.

| Figure | Rule (MarketMan summary file) | Same figure in the public API docs |
|---|---|---|
| COGS B $ | Product Mix Summary, `Total Value`: recipe cost of items sold | `GetMenuProfitability`, sum of `TotalIngredientsCost` (check that `SubRows` are not counted twice) |
| Total Revenue | Revel | not MarketMan |
| Open Date | the store roster, `bowen_store_roster.csv` | not MarketMan |
| COGS B % | COGS B $ / Total Revenue | worked out |
| Shrink $ | COGS A $ - COGS B $ | worked out |
| Open orders | Open Order Summary: sent, `Removed from list = No`, not received or invoiced at period end; sum of `Grand total` | `GetOrdersBySentDate`: sent orders whose `OrderStatusUIName` is not Received and with no matching document (`GetDocsByDocDate`, `OrderNumber`). `OrderStatus` alone is not enough: it can say Sent on a received order |
| Partial orders | Partial Orders Summary: invoice lines with an open `QTY Credit`; sum of `Outstanding Value` | `GetDocsByDocDate` with `FilterOpenQuantityCredit`: item `Credits` with `TypeId` 1 (quantity) and `StatusId` 1 (open), sum of `TotalPrice`. Not the document's `OpenCredits`, which may include price credits |

## Still open

- `Removed from list` is not in the public API docs, so take open orders from the
  Open Order Summary itself. Without that field, an order someone removed by hand
  would be counted as open.
- Prove the builder against P11 before the first live run: COGS B can be asked for
  past dates; open and partial orders may have changed since.
- The raw / finished / packaging category mapping.

## 2025 P11 stays pending

The workbooks carry one amount in all three Comps tabs for 2025 P11, in older
months' files too. The import withholds it. It is filled only from the real
November 2025 count in MarketMan, never estimated.

## Before touching the server

Back up the files first. Live MarketMan data only. Respect
`/opt/bcs/state/nightly.lock` and `bubbles_parser_check`.
