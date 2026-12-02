# 28 Nov 2026 — link guard lets the termination record be written; the link step ignores create-count guards

**Ask Bubbles only.** Found checking the 23:17 UTC sync.

1. Production's guard trigger on `employee_account_links` refused every update but the three
   `managed_*` flags, so the access sync's DISABLE_TERMINATED could not record the revocation
   (and, for a person already linked, would roll the whole disable back).
   `20261128005000_woven_link_guard_termination_record.sql` lets the four termination-record
   columns change. **Not needed in the sibling app:** its lifecycle migration
   (`20261006002000_woven_account_lifecycle.sql`) already allows them, and its terminations
   record cleanly.
2. The account-link step stopped on every guard, including the count of proposed creates
   (48 > 25), which this app never applies. It now stops on the same guards as the access
   sync's apply step (`blockingGuardCodes`). **Not needed in the sibling app:** its links are
   LINK_EXISTING actions inside its own apply step, which already judges guards per action;
   it linked its exact matches in the same sync.
