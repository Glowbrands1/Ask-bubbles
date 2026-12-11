# 7 Dec 2026 — offer letters: the store checked early (A, Bubbles-only) and an approver's own letter (B, already in Ask Sunny)

From Cursor PR #1279, finished on `claude/nifty-mayer-7nhkn9`.

## A. OFFER_STORE_CHECK_EARLY_ENABLED — Bubbles-only, default off

A General Manager letter's Bonus location (or its Location) that is not exactly one Buff City Soap store is refused
when the letter is started, when the line is saved or written by the chat, and at Finalize, with "Enter a valid store"
under the field. Off, as before: the line is saved, and only the PDF refuses it (`offerLocationName`).

**Sibling app: not needed.** Ask Sunny's offer letters have no separate bonus-location line, and they never refuse a
place at PDF time: `letterLocation` (`offer-letter-locations.ts`) prints a salon's short name with its state ("NE
Kearney") and leaves a place that names no one salon as written. There is no late failure to bring forward.

## B. An HR approver's own offer letter still waits for HR — already in Ask Sunny, unflagged

`finalizeGoesToHr`: an approver's own forms still skip HR, except the two offer letters. Ask Sunny shipped the same rule
in #1477 (`264bf81`, `approverOwnLetter`, merged 10 Dec 2026), unflagged behind FORMS_HR_APPROVAL_ENABLED only, so
it is unflagged here too.

Replay cases: `dec7-offer-letter-bonus-location-not-a-store-refused-early` and the control
`dec7-offer-letter-bonus-location-a-store-is-saved`.
