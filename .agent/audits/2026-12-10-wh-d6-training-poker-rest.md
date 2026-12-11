# Route Audit WH-D6: The Training And Poker Files WH-D4 Left Unread, Its Contained Items, And Table Chat (2026-12-10)

Branch `wip/security-wh-d6-training-poker-rest-2026-12-10`. Continuation of the
2026-12-08 security review and of lane WH-D4
(`.agent/audits/2026-12-10-wh-d4-poker-training-promo.md`). Nothing here is
deployed or live-verified. Every result is from local tests that execute the
real handlers against stand-in clients, plus read-only catalog reads of
production (function definitions, grants, row policies, column names; no user
rows).

The lane ran in two sessions. The first committed `b5cea5eb` (the WH-D4
contained items) and stopped before pushing or writing this note. The second
merged `origin/main` (`32aa28cd`, which carries PR #3848), fixed table chat,
read the remaining files, fixed what it confirmed, and wrote this note.

## Fixes

### Session 1 (commit b5cea5eb)

| Severity | Route | Cause | Fix |
|---|---|---|---|
| Medium | `pages/api/poker/search-gaps.js`, `search-telemetry.js`, `pages/api/training/log-request.js` | Signed-out writes behind the in-memory limiter only, one bucket per serverless instance | New `durableCallerKey` / `durableRateLimitAllows` in `src/lib/apiRateLimit.js` (HMAC of the address under `INTERNAL_SSR_TOKEN` or `CRON_SECRET`, counted by `check_rate_limit_strict`); over the cap or unreadable, nothing is recorded and the page gets no error. `log-request` also bounds the stored strings and lists |
| Medium | `pages/api/poker/live-games.js` POST | game type, stakes, notes, table count and wait time stored as sent, for any venue number | Typed and bounded fields, venue must exist |
| Medium | `pages/api/poker/reviews.js` | review text and reviewer name unbounded (text sent whole to the moderation model); one account could PATCH one review's helpful count without limit | Bounds; one counted vote per account per review per day through the durable counter; review id must be a UUID; database error text no longer returned |
| Medium | `pages/api/training/pvp-match.js`, `training/leaderboard.js` | account ids in the signed-out, CDN-cached answer | Ids only for a signed-in caller (pages updated: `pages/hub/training/community-leaderboard.js`, `pages/hub/training/pvp-lobby.js`, `src/components/training/TrainingLeaderboard.tsx`) |
| Low | `pages/api/ai/solve-question.js`, `ai/batch-solve.js` | a text body that is not JSON threw outside any try (500) | 400 |
| Low | `pages/api/ai/odds.js` | engine error text published and cached | fixed sentence, `private, no-store` |

Test: `__tests__/signed-out-writes-reports-votes-and-ids-are-bounded-wh-d6.test.mjs`,
41 cases, 41 pass. On the files before `b5cea5eb` (API_ROUTE_VM_ROOT): 33 fail,
8 pass (the 8 are legitimate-flow cases).

### Session 2

| Severity | Route | Cause | Fix |
|---|---|---|---|
| High | `pages/api/club-arena/table-chat.js` `dealer_msg`, `mute` | Staff check read `club_members` for the `clubId` the caller sent; the write went to whatever `tableId` the caller sent. The owner or admin of any club could post a Dealer line at, or mute any player at, any other club's table | The route reads `tables.club_id` with the existing table read and refuses both actions (403 `table_not_in_club`) unless it equals the `clubId` the staff check used. The database's own `mutes_admin_manage` policy joins the same way |
| High | same route, `history` | Read with the service role, so any signed-in account could read the last 50 lines (author id, display name, avatar, text) at any table, private clubs included | Asks `fn_ca_can_read_table_chat(table_id)` (the rule behind `table_chat_read_follows_its_table`) as the caller, with the caller's token; anything but `true` is 403, an error is 503 |
| Medium | same route, `send`, not-seated staff check | `club_members` lookup had no club filter: staff anywhere passed, and several memberships made `maybeSingle()` fail | Filtered to the table's club |
| Medium | `pages/api/poker/checkins/global-leaderboard.js`, `checkins/streak-leaderboard.js` | Signed-out, publicly cached answers carried user_id, username, display name, avatar and the stored check-in name of the top ten check-in accounts. Check-ins are presence data; `src/lib/poker-near-me/checkinLeaderboard.mjs` already says no entry carries a user_id and only the caller and friends are named | Both go through `publicLeaderboardEntries` with no viewer (the answer is shared-cached, so it names nobody); counts and streak lengths stay. No page in this repo calls either route |
| Medium | `pages/api/poker/venue-schedules.js` GET | `select('*')` published `updated_by`, the account id of the member who last edited an entry, to signed-out callers and the shared cache | Named columns without `updated_by`; every field the venue page and edit form use is kept |

Tests:
- `__tests__/table-chat-staff-actions-are-bound-to-the-tables-club-wh-d6.test.mjs`: 7 pass; on the previous `table-chat.js` (H2_SOURCE_ROOT) 5 restricted fail, 2 legitimate pass.
- `__tests__/public-checkin-leaderboards-and-schedules-carry-no-account-ids-wh-d6.test.mjs`: 6 pass; on the previous files (API_ROUTE_VM_ROOT) 5 fail, 1 pass. Two of the five are legitimate-flow cases that assert the new entry shape (rank, `Player` label), so they cannot pass on the old shape.
- `__tests__/operator-console-bounds-and-anonymous-table-chat.test.mjs` (PR #3848's) updated in the same commit: its table fixture now carries `club_id`, its stand-in answers the read rule, and its pinned select is `id, is_anonymous, club_id`. 19 pass.

All three new test files are imported mid-file in `__tests__/_test-guards-exist.test.mjs`
(lines 1463, 1465, 1467 of 1499); checked with a script, the guard file itself
was not executed.

## Coverage, Stated Plainly

Scope: the 52 files WH-D4 marked NOT READ and the 17 it read in part.

Depths: **F** read through, with blank, comment-only, import and one-line
console lines removed from the view. **R** the handler and the helpers it
calls for input, identity and writes read; long pure helpers (math, formatting,
solver matrix shaping) not read. **D** decision lines only: sign-in, limiter,
every `req.` input, every write, every `.or(`/`ilike`/`select('*')`, model or
external calls; plus a catalog read of the columns a `select('*')` returns.

| File | Lines | Depth | Verdict |
|---|---|---|---|
| poker/checkins/activity.js | 104 | F | OK |
| poker/checkins/batch-counts.js | 107 | F | OK (no limiter; counts only) |
| poker/checkins/global-leaderboard.js | 128 | F | FIXED (account ids and names) |
| poker/checkins/leaderboard.js | 145 | F | OK (already follows the rule) |
| poker/checkins/popular-hours.js | 144 | R | OK |
| poker/checkins/streak-leaderboard.js | 133 | F | FIXED (account ids and names) |
| poker/checkins/trending.js | 140 | F | OK (counts only) |
| poker/checkins/whos-here.js | 176 | F | OK (friends only, token id in filter) |
| poker/game-predictions.js | 360 | R | OK (caller name used in `.ilike()` method, not a filter string: Low, wildcard only) |
| poker/leaderboards.js | 263 | F | Low, not fixed (see Left) |
| poker/live-tables.js | 1036 | D | OK (search escaped; venue_live_tables has no account columns) |
| poker/peak-activity.js | 382 | R | OK (same `.ilike()` Low as game-predictions) |
| poker/platform-counts.js | 164 | D | OK |
| poker/promotions.js | 234 | F (handler) | OK (projects rows; page_activity.user_id not returned) |
| poker/scraper-health.js | 499 | D | OK (public answer sanitized, detail only when authorized) |
| poker/tour-schedule.js | 561 | D | OK (stop name escaped; tables have no account columns) |
| poker/tours.js | 659 | D | OK (search filtered in memory) |
| poker/venue-activity.js | 210 | D | OK (signed in, VIP-gated) |
| poker/venue-predictions-batch.js | 438 | D | OK (ids mapped through a static table) |
| poker/venue-schedules.js | 142 | F | FIXED (updated_by) |
| poker/venue-tournament-calendar.js | 342 | D | OK (days bounded) |
| training/academy/practice-session.js | 39 | F | OK (delegates to phasePracticeVault, not read) |
| training/analytics.js | 512 | D | OK (token id on every query) |
| training/batch-preload.js | 1808 | D | OK (token id on every write) |
| training/bookmark-solution.js | 240 | D | OK (token id on every write) |
| training/custom-train.js | 425 | D | OK |
| training/diagnostic.js | 97 | F | OK |
| training/drill-pack.js | 88 | F | Low, not fixed (see Left) |
| training/equity.js | 272 | F | OK (signed in, bounded) |
| training/get-progress.js | 137 | F | OK |
| training/get-sessions.js | 220 | F | OK |
| training/grade-range.js | 293 | F (handler) | OK (no write) |
| training/gto-reports.js | 276 | F | OK |
| training/icm-calc.js | 70 | F | OK |
| training/journey.js | 79 | F | OK |
| training/leak-review-queue.js | 131 | F | OK |
| training/next-street.js | 627 | F | Low, not fixed (see Left) |
| training/nodelock-diff.js | 236 | F | OK |
| training/preflop-multistack.js | 157 | F | OK |
| training/preflop-ranges.js | 245 | D | OK |
| training/pushfold-chart-library.js | 94 | F | OK |
| training/rake-comparison.js | 215 | D | OK |
| training/reissue-questions.js | 384 | R | OK (attempt and parent bound to the token id) |
| training/resume-attempt.js | 313 | D | OK |
| training/roi-correlation.js | 222 | R | OK |
| training/smart-practice.js | 450 | D | OK |
| training/solver-api.js | 279 | R | OK (signed in, catalog lookup only) |
| training/solver-policy-contract.js | 60 | F | OK |
| training/spot-drill.js | 963 | D | OK (durable limiter on the signed-out path) |
| training/spot-of-the-day.js | 224 | D | OK |
| training/texture-aggregate.js | 189 | R | OK |
| training/weekly-stats.js | 83 | F | OK |
| poker/results.js (WH-D4 H) | 346 | not re-read | WH-D4 fixed it |
| training/academy/progress.js (WH-D4 H) | 334 | PATCH read in full | OK (writes goal_track for the token id only) |
| training/audit-hand-history.js (WH-D4 H) | 931 | D | OK (filter built from the token id) |
| training/coaching-summary.js (WH-D4 H) | 445 | D | OK |
| training/get-question.js (WH-D4 H) | 1033 | D | OK |
| training/recommendations.js (WH-D4 H) | 289 | D | OK |
| training/record-question.js (WH-D4 H) | 763 | D | OK (identity overwritten from the token) |
| poker/daily-tournaments.js (WH-D4 O) | 1166 | D | OK |
| poker/events-calendar.js (WH-D4 O) | 1146 | D | OK |
| poker/series.js (WH-D4 O) | 1085 | D + catalog | OK (`select('*')` tables have no account columns) |
| poker/venues.js (WH-D4 O) | 2437 | D | OK |
| poker/calendar-feed.js (WH-D4 G) | 520 | D | OK |
| poker/game-trends.js (WH-D4 G) | 215 | D | OK (server-computed snapshot write) |
| training/browse-solutions.js (WH-D4 G) | 325 | D | OK |
| training/hand-of-the-day.js (WH-D4 G) | 1106 | R (handler, cursor, writes) | OK |
| training/health.js (WH-D4 G) | 150 | D | OK |
| training/node-chain.js (WH-D4 G) | 407 | D | OK |

Totals: 69 files. F 27, R 9, D 31, PATCH-only 1, not re-read 1. Nothing in
this scope is at N any more, but 31 files are at decision-line depth and the
large training files (batch-preload, spot-drill, get-question, record-question)
were not read line by line.

## Left (confirmed, not fixed)

- **Low, `pages/api/poker/leaderboards.js`**: public, cached leaderboard returns `user.id` with username, display name and avatar. Names and profile links are the product here, and `pages/hub/leaderboards.js` uses `user.id` as the React key and to find the signed-in player's own row (`leaders.find(l => l.user?.id === currentUser.id)`). Removing the id needs the page changed to match by username; not done.
- **Low, `pages/api/training/next-street.js`** V31 path: the caller's `card` picks the next board card among validated children. Practice-only continuation (`countsTowardCompletion: false`); no progress or reward.
- **Low, `pages/api/training/drill-pack.js`** POST: signs a share token for any caller with a caller-chosen title and `creatorName`, no sign-in. Content spoofing only.
- **Low, `pages/api/poker/reviews.js`** PATCH: one counted vote per account per review per day, not one ever; a true rule needs a `review_votes(user_id, review_id)` table with a unique key (schema change, not made).
- **Low, `pages/api/poker/checkins.js`** POST (WH-D2 read it; outside this lane's file list): no server-side presence proof; one check-in per venue per four hours, any number of venues, each posting a public social line unless `skip_post`. It pays nothing; it feeds the check-in counts and the overall score in `poker/leaderboards.js`.
- **Not repaired, reported: `table-chat.js` `send` is broken.** It selects `status` from `active_tables` and then reads `tableData.table_state.seats`, which is undefined, so every send throws and answers 500. The fix of the club filter in its staff check is in place but unreachable until the send path is repaired.
- `table-chat.js` `dealer_msg` stores the display name with an emoji, against the no-emoji rule; left because it is shown text.

## Deploy Prerequisites

- `INTERNAL_SSR_TOKEN` or `CRON_SECRET` (16 or more characters) must be set on the Vercel project, or the durable caller key is null and signed-out search-gap, search-telemetry and Train This Spot rows are never recorded (fails closed, answers without error).
- `check_rate_limit_strict(text, integer, integer)` exists and the service role may execute it (catalog read 2026-12-10).
- `fn_ca_can_read_table_chat(uuid)` exists, is SECURITY DEFINER, and `authenticated` may execute it (catalog read 2026-12-10). No migration in this lane.
