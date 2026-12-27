# A Save The Player Is Told About Was Saved (2026-12-26)

Found by comparing every database read and write in the app with the live schema.
"0 rows" is the live table on 2026-12-26: the feature had never worked for anybody.

| What The Player Did | What Happened | Cause |
| --- | --- | --- |
| Reported a player | "Report submitted", 0 rows | Wrote `reported_id`; the column is `reported_user_id`. The refusal was logged, then success was shown |
| Saved an article, or Read Later | "Could not save", 0 rows in both | Wrote `article_url`, `source`, `thumbnail_url`; the tables have none of them |
| Followed from the Friends page | "Could not follow" every time | Wrote a `source` column that does not exist |
| Used the Tilt Journal or Opponent Profiler | Never kept on the account, 0 rows | Fields the tables do not have, and clock ids where a UUID is needed |
| Changed a reaction on a post | Old reaction came back | An UPDATE no row rule allows: 0 rows changed, no error |
| Mentioned a player in a comment | They were never told | The browser inserted a notification, which only the server may do |
| Ran a club as co-owner and opened Create Page | Told they run no club | Read `club_members.id` and a role named `admin`; neither exists |
| Opened Replay Hand drills | Error | Read `solved_spots_gold.board_cards`; the board is in the strategy document |
| Saved a club table template, or sent a union announcement | Error | Columns the tables do not have |

Removed, because nothing could use them: the old `article_bookmarks` fallback
(0 rows, wrong column) and `SocialService.getProfile` (its table does not exist).

**Why nothing caught it.** The schema check read `pages/api` only, skipped tables it
did not list, and took columns from migration files that had never been installed as
written. It now reads all app folders against a copy of the live schema, refuses an
unknown table, and follows column lists and rows held in constants. On the code
before this change it reports every fault in the table that names a column.

**The database half, installed the same day** (20261226174122, 20261226174314,
20261226174340): a player is told when their friend request is accepted or their
comment answered; declining leaves the requester following you; a report can be read
only by the player who filed it; a training leak alert is saved; a saved article keeps
its link and picture; and game predictions read one index entry instead of 1.1 million
rows. The friend notice had a working function all along: the trigger that ran it was
gone, and nothing noticed, because no check looked for it.
