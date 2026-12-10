# 10 Dec 2026 — Google reviews: what Google removed after a month closed (B ported, A not needed)

The sibling app's `f9e156e` (on its branch `claude/nifty-mayer-7nhkn9`, not yet on its `main`) answers a report from
two District Managers and a Regional Director of Operations: a screenshot showed every location at 10+ November Google
reviews, but several finished below the minimum. It has two default-off parts.

## B. GOOGLE_REVIEWS_CLOSED_MONTH_CHANGES_ENABLED — ported, default off

The same gap is here. A month's figure is `google_review_goal_counts_v2` over that month, which counts only live
reviews (`removed_at is null`); a review the sync later marks removed drops out of the month it counted in, and a closed
month goes down with nothing on screen to say why.

Ported as a mechanism, behind the same flag name (in `production-flags.json`'s `off` list and
`CHAT_QUALITY_FLAG_NAMES`). With it on, each closed month shown carries, per store, `removedAfterClose`: the reviews
that month's figure counted by its own rule (3–5★, created in that Central month after the store's reporting cutoff or
baseline review) that were marked `removed_at` after the month ended (Central). The figure itself does not change.

- `src/lib/google-reviews/closed-month-changes.ts` (pure rule, held to the function's SQL by the regression test),
  `closed-month-changes-read.ts` (the flag check), `views.ts` `readRemovedReviews` (reads `google_reviews_feed`).
  No migration.
- The Month by month table: "6 · 5 removed by Google after Nov 30", with a legend line.
- The leaderboard's single closed month: the same line under each store's figure, and a footnote.
- The AI: the chat block's month-by-month section lists the removals per store with a rule to say the figure is after
  Google's removals; the agent loop's `read_reviews` returns `removed_after_close` with a note, and its description
  names it only with the flag on. This app's `read_reviews` reads the chat block, so both readers share one read.
- Off: nothing reads removed reviews and every output is as before.

Tests: `src/lib/ai/google-reviews-november-below-minimum-dec10.test.ts` (the report's words),
`src/features/reviews/reviews-removed-after-close-dec10.dom.test.tsx`, and the replay case
`src/app/api/chat/replay-pack/dec10-google-reviews-november-removed-after-close-cases.ts` (chat block and agent loop,
flag off and on).

## A. GOOGLE_REVIEWS_RECHECK_RECENT_MONTHS_ENABLED — not needed here

The sibling reads reviews through a daily scrape whose cutoff followed the newest live review forward, so a review in
an older part of the month was never re-read and a removal went unseen until a run happened to cover it again. Its fix
holds the cutoff back to the 1st of the previous month.

This app syncs through the Business Profile API and has no moving cutoff: `removed_at` is set only after a COMPLETE
read of the whole listing, for every held review that read did not return
(`supabase/migrations/20261013001000_google_reviews.sql`, about lines 480–515; the same in
`20261014001000_google_reviews_history.sql`). Every complete sync judges every review of every month, so there is
nothing to recheck.
