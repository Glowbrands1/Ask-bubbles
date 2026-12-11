# 12 Dec 2026 — No cell phone allowance on the Assistant Manager offer letter (not ported: already so in the sibling app)

HR, by email: "Assistant Salon Directors for STC and Assistant Store Managers for BCS are NOT entitled to cell phone
reimbursements so please update the offer letters accordingly."

This app: the Assistant Manager letter asked for "Cell phone allowance" (required, "or N/A"), the chat listed it among
the card's missing fields, and the letter printed whatever was typed. It now has no such field (template revision 3,
installed over revision 2 on a visit to Form Templates), and `offerLetterRuns` never prints an allowance on it, so a
draft saved on revision 2 with one typed in prints without it. The General Manager letter keeps the field.

The sibling app: its Assistant Salon Director letter has never had a cell phone line (only the Salon Director In
Training letter carries one, since the templates were added in its #1468). Nothing to port; a lock-in test was added
there (`src/lib/forms/offer-letter-no-cell-phone-hr-dec12.test.ts`).

Tests: `src/lib/forms/offer-letter-no-cell-phone-hr-dec12.test.ts` and the replay cases
`src/app/api/chat/replay-pack/dec12-hr-assistant-no-cell-phone-cases.ts`.
