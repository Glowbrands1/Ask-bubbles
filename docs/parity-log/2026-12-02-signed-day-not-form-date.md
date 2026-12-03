# 2 Dec 2026 — a signed day is not the form's date (port from Ask Sunny)

Ask Sunny's silent-failure scan (2 Dec 2026): a Corrective Action request that said a policy manual and a coaching were
"signed" on earlier days was saved dated the manual's signing day. Bubbles has the same bug: its replay case
`dec2-signed-day-is-not-the-form-date` reproduced it before the fix.

- Fix: `SIGNED_DAY_NOT_FORM_DATE_ENABLED` (default off). A day written after "signed", "received", "given", "issued",
  "coached", "previously" or "prior" joins the prior steps' days (`priorStepDates`), so the card is never dated with it.
- Adapted, not copied: Bubbles' `propose_form` already keeps the year of a step's day (U21); the port feeds it the same
  way. The words and the person in the case are Bubbles' own (invented).
