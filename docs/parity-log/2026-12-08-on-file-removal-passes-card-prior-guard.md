# 8 Dec 2026 — "Remove everything listed as on file" passes the card-keeps-its-prior-actions guard

Ask Bubbles' `main` has a guard (#1277) that sends a re-proposed card back when it would drop the prior actions on
screen (`card_prior_actions_missing`). With `ON_FILE_REMOVE_CLEARS_ENABLED` on (default off), "Remove everything
listed as on file" drops the forms on file on purpose, and the guard refused that card. The removed forms' dates are
no longer counted as lost steps; a step the manager typed herself still is.

Ask Sunny stays as it is: its `main` has no such guard (Sunny's #1476 saves a card field before the reply says it is
set, without this check), and ask-sunny#1480's CI passed on the branch merged with that `main`. If the guard is ported
to Ask Sunny, port this exception with it.
