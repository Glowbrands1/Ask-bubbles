# 11 Dec 2026 — offer letters: a bonus location of "none" is no store (Bubbles-only); the early store check is on

Before turning OFFER_STORE_CHECK_EARLY_ENABLED on in production, the store text on production's offer letters was run
through the check. Every listed store passes under its own name, and so did every location typed, except two bonus
locations: "dodge, ne" (rightly asked for a valid store; "West Dodge" passes) and "none" on a finalized General Manager
letter of 8 Dec 2026, which the check would have refused as "not a Buff City Soap store".

Now, on the bonus location line only, "none", "N/A", "NA", "not applicable" or "no bonus location" mean no store:
not refused, and (with the flag on) the bonus line prints "<program>, effective <date>." without a store. On the
Location line they are still refused.

**Sibling app: not needed.** Ask Sunny's offer letters have no bonus-location line and no early store check (see
`2026-12-07-offer-letter-store-and-hr.md`), so there is nothing for "none" to be refused by.

Tests: `offer-letter-library.test.ts` (the manager's "none"); replay case `dec11-offer-letter-bonus-location-none-is-saved`.
