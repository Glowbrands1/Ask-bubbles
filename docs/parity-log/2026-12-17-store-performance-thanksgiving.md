## 17 Dec 2026: Store Performance day-by-day says "Thanksgiving", not Pending — Bubbles-only

Pau, on the Labor tab's day-by-day table, where Thu Nov 26 showed 0.0 h
scheduled against 0.0 h last year and "vs LY" read PENDING: "instead of saying
pending here, say thanksgiving". The stores are closed; the zeros are real.

`src/lib/reporting/store-performance/holidays.ts` names Thanksgiving (the
fourth Thursday of November); a day row carries `holiday` / `holidayLy`, and a
vs LY that cannot be worked out on such a day shows the holiday. The chat's
`read_store_performance` gives upcoming days `stores_closed_for`.

Store Performance is Bubbles-only (Ask Sunny has no such report), so there is
nothing to port.
