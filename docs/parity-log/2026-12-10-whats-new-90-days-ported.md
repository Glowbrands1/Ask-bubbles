# 10 Dec 2026 — What's New keeps 90 days (ported)

Supersedes the "not ported" half of `2026-12-02-ai-training-review-bell-and-whats-new-90-days.md`. Pau, 10 Dec 2026,
on that decision: "should be done in bubble too".

Ported from the sibling app (`9982ca0`, its #1463), mechanism only: `WHATS_NEW_VISIBLE_DAYS = 90`, `centralToday` and
`withinWhatsNewWindow` in `src/config/whats-new.ts`, applied in `whatsNewFor`, so the page, the sidebar's dot and
read_whats_new all drop a release dated more than 90 days before today (Central). read_whats_new also tells the model
the page keeps 90 days (`kept_for`). Entries stay in the file; no company content was copied.

Today every release on this app's page is from 18–28 Nov 2026, so nothing disappears until 17 Feb 2027.

Tests: `src/config/whats-new.test.ts`, `src/lib/ai/agent-loop/read-whats-new.test.ts` (both clocks fixed so the
every-entry checks do not lose entries as time passes) and the replay case
`src/app/api/chat/replay-pack/dec10-whats-new-90-days-cases.ts`.
