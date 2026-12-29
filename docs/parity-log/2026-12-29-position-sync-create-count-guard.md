# Position sync no longer stops on the count of accounts to create (29 Dec 2026)

**Stays Bubbles-only.**

Every scheduled run ended "position_sync guards": Woven listed 47 people with no account, over the 25 accounts one run
may create (`creates_exceed_batch_limit`), so position and store changes never reached anyone's access. This app's sync
does not create those accounts, and the disable, link and invitation steps already ignore that count. The position sync
now does too; every other guard still stops it.

Ask Sunny has the same line, but there the lifecycle does create the accounts, so the count is a real warning, and its
runs record no guard codes. Nothing to port.
