# 2 Dec 2026 — AI Training review bell (ported); What's New 90 days (not ported)

The sibling app, 1 Dec 2026: a manager asked for "a notification when I "approve" their assignment" in AI Training, and
the same manager asked that What's New keep "the historical updates visible for 90 days".

- **AI Training review bell: ported** in the same session (`Port from Ask Sunny (539cf67)`). The person who submits is
  told it was submitted and then approved or sent back for changes; the other reviewers on `AI_TRAINING_NOTIFY_EMAILS`
  are told who reviewed it; changed work sent back rings the reviewers. Same code, no company content.
- **What's New 90 days: not ported.** How long What's New keeps an update is the sibling company's own decision, made
  for its own page; nobody at this company has asked for it. The mechanism is small (`WHATS_NEW_VISIBLE_DAYS` and
  `withinWhatsNewWindow` in the sibling's `src/config/whats-new.ts`, applied in `whatsNewFor`) and can be ported as is
  if this app wants the same rule.
