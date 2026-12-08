# "gm" picks the General Manager offer letter on the loop (8 Dec 2026, HR's own chats audited)

**Sibling app: not needed.** Ask Sunny's loop reads the offer letter's role in its own offer-letter card
(`agent-loop/offer-letter-card.ts`, `offerLetterDecision`). HR's Sunny chat of 7 Dec, "create offer letter for <P> for
asd / kearney at 16/hr", got the Assistant Salon Director letter with no question. Only the salon was missed, which is
ROLE_SLASH_SALON there (ROLE_SLASH_STORE here).

Here, "create offer letter for <P> for gm / dodge at 20/hr" asked "Which one: Assistant Manager Offer Letter or General
Manager Offer Letter?". The loop's letter check (`libraryFormsNamed`) reads the letters' titles only, and "offer letter"
names both. With OFFER_ROLE_SHORT_FORM_ENABLED (default off), when the titles leave more than one letter, the old path's
role reader (`offerLetterTemplateKey`: "gm", "agm", never "assistant general manager") picks one. No role, or both,
still asks. Replay cases: `dec8-hr-offer-letter-gm-short-form-picks-the-letter` and the control
`dec8-hr-offer-letter-no-role-still-asks`.
