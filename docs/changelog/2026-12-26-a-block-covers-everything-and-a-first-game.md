# One Block Covers Everything, Reports Reach Staff, And A First Game

| What Was Wrong | Why It Broke | What Stops It Now |
| --- | --- | --- |
| A player blocked on a profile could still message and call | Three block lists were built at different times: the profile wrote `blocked_users`, `block_user()` wrote `user_blocks`, and messages and calls read `messenger_blocked`, which held 0 rows | A block or unblock in any list is copied to the other two in the same transaction. A blocked pair cannot start a friend request or a follow |
| Reports on players, posts and pages were kept and nobody was told | Each was saved to its own table with no reader. Two post reports from October and November were never seen | Each writes into the owner conversation and push queue bug reports already use: one notice per reporter and subject a day, five an hour, and the report is kept whatever happens to the notice |
| 42 of 171 verified players never played, 36 of them holding chips | 25 chips cover one cash game, and the lobby did not say which | `/hub/take-a-seat` after verifying, and the Hub strip, name one game the player's own balance covers: an open seat, else the next tournament, else the waiting list |
| A save that fails for everybody leaves no trace | A refused write writes nothing | `quiet_features()` names a feature with two days of nothing where eight or more are usual; the hourly funnel job opens one alert and closes it when the feature is used again |
| Nothing did these things signed in | Checks read code, or opened pages | `player-actions-live.mjs` follows, saves, declines, reports, blocks and unblocks as two test players every four hours |

New Player Screens also carries a daily scorecard: signed up, verified, first hand and
came back, by day and by ad or referral code (`signup_scorecard`).

Migrations 20261226202555, 20261226202642, 20261226202643.

## The Academy page weight

The two Academy home pages went over their page-weight ceiling on main (312.3 and 312.4 KB against 312):
#4852 and #4873 each fitted alone and not together, and the check runs only on pull requests that touch the
Academy, so every such pull request then failed for work that was not its own. The shared Help button carried
all of the Bankroll's help text. That text now lives in `src/components/bankroll/bankrollGuides.mjs`, which only
Bankroll pages load, and the two pages measure 305 KB with their ceilings lowered by 3 KB. Pinned by `__tests__/academy-w3-bundle-split.test.mjs`.
