# Route Audit WH-D4: The Findings WH-D2 Left Open, Then pages/api/training And pages/api/poker (2026-12-10)

Branch `wip/security-wh-d4-poker-training-promo-2026-12-10`, on top of lane WH-D2
(`wip/security-wh-d2-route-audit-n-z-2026-12-10`, PR #3832). Continuation of the
2026-12-08 security review. Nothing here is deployed or live-verified. Every
result is from local tests that execute the real handlers against stand-in
clients.

## Coverage, Stated Plainly

Part 1 (the confirmed findings WH-D2 could not fix) is complete: every item
was traced to its callers, fixed, and has a test that fails on the previous
source.

Part 2 (the 105 files WH-D2 never read) is NOT complete. 36 files were read
line by line. 52 were not read at all.

| Depth | Files | Lines | What it means |
|---|---|---|---|
| F | 36 | 9094 | Read line by line. The reading view dropped blank lines, comment-only lines, lone brackets, import lines, the lazy service-client block, bare `try` and `else` lines, one-line `console.*` and `reportApiError` calls and bare `success:` lines, and clipped lines past about 125 to 150 characters. Anything written only in a dropped or clipped part was not checked. |
| H | 7 | 4141 | Decision lines only: the sign-in check, the limiter, every `req.` input, the identity passed to a write, and model-call lines. Helpers and bodies were not read. |
| O | 4 | 5834 | Only the PostgREST filter strings that interpolate a value were read, with the lines that build the value. The rest of the file was not read. |
| G | 6 | 2723 | Only a listing of request-input and write lines was looked at. Not a reading. |
| N | 52 | 15795 | NOT read. Search triage only (WH-D2's, plus this lane's listing of filter strings, which touched some of them). |

The 52 unread files, the 4 at O and the 6 at G are the remaining unread
surface of this scope. Highest value to read next, in order:
`training/next-street.js`, `training/spot-drill.js`, `training/resume-attempt.js`,
`training/reissue-questions.js`, `training/grade-range.js`,
`training/bookmark-solution.js`, `training/solver-api.js`,
`training/custom-train.js`, `training/smart-practice.js`,
`training/batch-preload.js` (all sign in and write); then
`poker/live-tables.js`, `poker/tours.js`, `poker/tour-schedule.js`,
`poker/promotions.js`, `poker/scraper-health.js` and the eight
`poker/checkins/*` readers (public, no sign-in, never read); then the full
bodies of `poker/venues.js`, `poker/events-calendar.js`, `poker/series.js` and
`poker/daily-tournaments.js`.

Database: catalog reads only. Function names and signatures in `public`
matching promo or redeem (to learn whether an atomic redeem function exists:
it does not), the column list and constraints of `promo_codes`,
`promo_code_redemptions` and `live_games`, the result columns of
`find_live_games_nearby`, the relations named in the source of
`award_diamonds_v2`, and two rows of `supabase_migrations.schema_migrations`.
No user rows, no writes.

## Fixed

### 1. Medium: two operator writes needed a bearer token only

`pages/api/promo/admin-promo-codes.js` (POST, PATCH, DELETE) and
`pages/api/store/fulfillment-operations.js` (PATCH: refund and status moves).

Cause. Both resolve the operator themselves and then write. They sit outside
`/api/admin` (edge second-factor gate) and are not built on
`withOperatorRoute` (step 3b), so nothing asked for a second factor. A copied
session token could mint, re-price or activate a code worth up to 10,000
diamonds, or refund an order, even for an operator who had turned a second
factor on.

Fix. `requireOperatorWriteSecondFactor` (new, additive export in
`src/lib/horses/operatorRoute.js`): step 3b's rule for a route that has
already verified its operator. Both routes call it after the role check and
before the first write. Reads are unchanged. The rule is the operator
console's, chosen over the strict `/api/admin` rule because the callers are
the console's Promo panel and the store operator's fulfillment page, and the
console rule is the one that does not lock out an operator who has not
enrolled a factor yet (it marks the answer `X-Second-Factor: not-enrolled`
and logs; `HORSES_OPERATOR_REQUIRE_SECOND_FACTOR=true` refuses them).

Callers traced. `src/components/horses/PromoPanel.jsx` (uses
`useOperatorFetch`, which already sends an operator to the code challenge on
`requiresMfa`; the proof is a same-origin cookie, so nothing new is sent).
`pages/hub/merch-store/fulfillment.js` (updated: on a 403 with `requiresMfa`
it calls `redirectToMfaChallenge`, as the console does). Commander
`pages/commander/promotions.js` also calls the promo route through a
server-side rewrite; see Left.

Test. `__tests__/operator-writes-outside-the-console-need-the-second-factor.test.mjs`,
16 cases with the real proof verifier and a real signed cookie. Before: 10
fail. After: 16 pass. `__tests__/diamond-store-phase-25.test.mjs` loads the
fulfillment route with a fixed import list and gained the new import.

What an operator notices. An operator with a second factor enabled is asked
for the code the first time they create, edit or toggle a promo code, or
move or refund an order. An operator without one sees no change.

### 2. Medium: the five routes that pay a social reward checked account age only

`pages/api/rewards/share.js`, `social-post.js`, `comment.js`, `reaction.js`,
`follow.js`.

Cause. The catalog's rule for a social action is 24 hours of account age and
a proven mailbox. The mailbox half lived only in `rewards/claim.js`, which no
longer pays social actions. These routes read `profiles.created_at` and paid.
They also skipped the age check when the profile had no creation date.

Fix. `src/lib/rewards/socialRewardEligibility.js` (new), called by all five
before `award_diamonds_v2`. It reads the proof with `readMailboxProof` from
`src/lib/emailVerifiedGate.js`, the function the store and gift gates use, so
the local-JWT user object is checked against its auth record. Unreadable
proof is 503, never paid.

Callers traced. `src/lib/claimReward.js` callers in
`src/services/SocialService.js` and
`src/components/sandbox/SandboxComponents.jsx`: fire-and-forget, they treat
`not_eligible` as no reward. No caller changed.

Test. `__tests__/social-rewards-need-a-mailbox-proven-email.test.mjs`, 35
cases (7 per route). Before: 20 fail. After: 35 pass.

What a player notices. An account whose address was never proven (a Reddit
route signup that never used the mailed link, or an unconfirmed address)
earns no social reward until it verifies. Everyone else: nothing.

### 3. Medium: a promo code's use cap could be exceeded; a VIP grant could shorten a membership

`pages/api/promo/redeem.js`, `pages/api/promo/redeem-promo-code.js`.

Cause. Both compared `times_used` with `max_uses` from a row read at the
start, paid, and wrote `times_used: <value read> + 1` at the end. Accounts
arriving together all passed. `redeem-promo-code.js` (vip_days) and
`redeem.js` (free_trial) wrote "now plus N days" over the stored expiry; a
lifetime membership (VIP with no expiry) became N days in three paths.

Fix. `src/lib/promo/promoRedemption.js` (new). `claimPromoCodeUse` takes a
use before anything is granted with one conditional UPDATE (`times_used = N +
1 where id = ? and times_used = N and is_active`), re-reading and retrying
when another redemption moved the counter; `releasePromoCodeUse` gives the use
back when the reward cannot be applied. `grantVipUntil` only moves an expiry
later, carries that condition in the UPDATE, and leaves a lifetime membership
alone. No atomic redeem function exists in the database (checked), and this
lane may not write schema.

Honest limit. PostgREST cannot express `times_used = times_used + 1` or
compare two columns, so the condition is the observed value. The cap cannot be
exceeded. What remains: the redemption row and the counter are two statements,
so a crash between them leaves one account with a redemption row, no reward
and no way to retry (the cap is still not exceeded); and more than six
redemptions of one code
in the same instant can leave a caller with a 503 "busy, retry". One database
function that counts and inserts in a transaction closes both. See Left.

Callers traced. `pages/hub/settings.js` (redeem), `src/lib/pendingSignupCodes.mjs`
and Commander `pages/commander/register.js` (redeem-promo-code). Answers keep
their shape; a new 503 "Promo code is busy" is possible.

Test. `__tests__/promo-code-cap-and-vip-date-hold-under-concurrency.test.mjs`,
16 cases, concurrent requests against a stand-in whose calls yield. Before: 9
fail (5 accounts paid on a 2-use code; counter at 1 after 5 uses; three VIP
paths shortened). After: 16 pass.

### 4. Medium: deleting a post removed any storage object it named

`pages/api/posts/delete.js`. Confirmed (WH-D2 had it as unconfirmed).

Cause. The route removes, as the service role, every `social-media` object in
the post's `media_urls`. `pages/api/social/create-post.js` stores `media_urls`
from the request body with no check of whose object a URL names. Create a post
naming another player's photo, delete the post, and their object is gone.

Fix. Only a path inside the post author's own folder is removed
(`<folder>/<author id>/<file>`, which is how `upload.js` and `upload-url.js`
store every upload). Encoded, climbing and empty-segment paths are never owned.

Callers traced. Post delete buttons call this route with a post id; no caller
changed. Sandbox hand captures (`sandbox/hand-<time>.png`, no account folder)
are no longer cleaned up on delete: a small orphan instead of a deletion of
someone else's file.

Test. `__tests__/deleting-a-post-removes-only-the-authors-own-media.test.mjs`,
5 cases. Before: 4 fail. After: 5 pass.

Same flaw, other lane: `pages/api/social/pages/posts.js` lines 364 to 376
(lane WH-A's directory, not edited here).

### 5. Medium: a live game answer published a withheld address

`pages/api/public/live-games/[id].js`, `index.js`. Found while fixing the Low
below.

Cause. Both read `poker_venues` as the service role and returned the row:
street address, phone and coordinates on `[id]`, coordinates on the list.
`publicVenuePrivacy.mjs` withholds those for an unverified self-registered
listing on every other public venue surface.

Fix. Both pass the venue through `redactPublicVenue` (selecting `source` and
`data_quality` only to decide, never returning them).

Test. In `__tests__/public-answers-do-not-carry-account-ids-wh-d4.test.mjs`.

### 6. Medium: the venue review reward was paid outside every cap

`pages/api/venues/[...slug].js` (POST `/api/venues/reviews`).

Cause. A fixed 50 through the legacy `add_diamonds_to_balance` with a null
reference id: no per-action limit, no once-per-venue rule, no daily or monthly
cap, twice the catalog amount, up to three a day, paid for a flagged review
too, and on top of what `/api/rewards/venue-review` pays for the same review.
The check-in that unlocks it takes coordinates from the request.

Fix. The route asks `award_diamonds_v2` for the catalog's `venue_review`
action (seeded by applied migration 20260726120000: 25, once per venue) with
the reference id `/api/rewards/venue-review` uses, so a venue pays one account
once through whichever door asks first. A flagged review is saved and earns
nothing. The review is always saved.

Decision made. This changes what this one door pays from 50 to the catalog's
25. The catalog is the published rule; the 50 was the legacy number the v2
migration replaced everywhere else. No screen calls this route (searched all
four repositories), so no player sees a different number today.

Test. `__tests__/venue-review-reward-goes-through-the-capped-award-function.test.mjs`,
5 cases. Before: 4 fail. After: 5 pass.

### 7. Low, fixed: account ids in answers to signed-out callers

- `pages/api/public/live-games/index.js`, `[id].js`, `pages/api/poker/live-games.js`:
  every `live_games` column was returned, so `user_id` (who reported the game,
  at which room, when). Now a fixed public column list. `[id]` also returned
  the confirming accounts' ids; now username and avatar only. Callers
  (`NearMeNowFeed.jsx`, `pages/hub/venues/[id].js`, `ReportGameModal.jsx`)
  read id, venue, game, stakes, tables, wait, notes and time.
- `pages/api/promo/validate-referral-code.js`: returned the referrer's account
  id for any player number or crew code. Removed. No page calls this route
  today, and the referral is settled from the referee's own record
  (`fn_settle_signup_referral`), not from an id the browser holds.

Test. `__tests__/public-answers-do-not-carry-account-ids-wh-d4.test.mjs`, 14
cases. Before: 10 fail. After: 14 pass.

### 8. Low, fixed (review F6.9 continued): four more secrets compared with `===`

`pages/api/video/tag.js`, `pages/api/store/webhooks/stripe-ensure.js`, the
cron branch of `pages/api/video/analyze.js`, and `pages/api/poker/results.js`
(found in part 2). All use `authorizedAlert` now; an unset secret refuses
everyone. `poker/results.js` POST also let a signed-in admin publish a
tournament result with a bearer token only; that branch now applies
`requireOperatorWriteSecondFactor`. No caller of that POST exists in the four
repositories.

Test. `__tests__/machine-secrets-are-compared-in-constant-time-wh-d4.test.mjs`,
29 cases. A string comparison cannot be told from a constant-time one by its
answer, so the "before" proof replaces the helper with one that refuses the
correct secret: a route that still compares by itself accepts it. Before: 10
fail. After: 29 pass.

## Confirmed And Not Fixed

- Medium. Promo redemption still needs one database function (count, insert
  and grant in a transaction) to close the crash window described in finding
  3 (an account left with a redemption row and no reward). Schema for this database is written in the Club Arena repository.
- Medium, other lane. `pages/api/social/pages/posts.js` removes storage
  objects named by a page post with no owner-path check (same flaw as finding
  4). `pages/api/social/create-post.js` accepts any `media_urls`. Both are
  lane WH-A's.
- Low. Commander `pages/commander/promotions.js` calls
  `/api/promo/admin-promo-codes` through a server-side rewrite. The route has
  refused everyone but platform operators since the venue-manager branch was
  removed, so for venue staff nothing changes. A platform operator with a
  second factor enabled who edits codes from that Commander tab gets the 403
  `requiresMfa` answer and no redirect; the `/horses` Promo panel is the
  working surface. Not edited: another repository.
- Low. `promo/redeem.js` pays a `diamonds` code of any size with no phone
  check; `redeem-promo-code.js` asks for a verified phone at 500 and above.
  Which rule is intended is a product decision.
- Low. `poker/live-games.js` POST takes a report for any venue with no
  presence check (the `public/live-games` POST has one) and stores
  `game_type`, `stakes`, `notes` and `wait_time` as sent.
- Low. `poker/reviews.js`: helpful votes are not one per account; no limit on
  reviews per venue per account; `reviewer_name` and `review_text` unbounded.
- Low. `training/academy/duel.js`: create and rematch need no sign-in, and a
  creator score (or a challenger score sent without answers) is taken as sent
  and signed. A share-link scoreboard, no diamonds.
- Low. `training/pvp-match.js` and `training/leaderboard.js` return account
  ids to signed-out callers (`training/tournaments.js` strips them). The PvP
  lobby page keys rows on those ids, so removing them needs a page change.
- Low. `training/academy/lab-run.js` stores client-reported practice scores
  and grants the Felt Lab Champion badge row from them (0 diamonds; the 25
  diamond reward needs the server-graded run). By design per the catalog note.
- Low. `poker/search-gaps.js`, `poker/search-telemetry.js`,
  `training/log-request.js`: signed-out writes behind the in-memory limiter.
- Low. `promo/seed-premade.js` (WH-D2's note stands).
- Not an issue found, recorded for the next reader: every interpolated
  PostgREST filter string in `poker/events-calendar.js`, `venues.js`,
  `series.js`, `daily-tournaments.js`, `notifications.js`,
  `training/hand-of-the-day.js` and `training/audit-hand-history.js` strips or
  never contains the characters PostgREST parses. The training completion,
  streak, daily bonus, challenge, achievement, tournament and leaderboard
  write paths are retired (410) or take only an attempt id and let a database
  function decide; no route read here writes a client-supplied score, XP or
  diamond amount to a paid or ranked record, except the two Lows above.

## Method Notes For The Next Agent

The causes here: a second-factor rule keyed on a URL prefix that two operator
routes sat outside; an eligibility rule written in one route and assumed in
five; a cap compared against a stale read; a cleanup that trusted a URL the
author supplied; `select('*')` as the service role on a public answer; a
legacy payment left beside the function that replaced it.

To show a case failing on the old code: write the old file with
`git show <base>:<path>` into a scratch tree and run the test with
`API_ROUTE_VM_ROOT=<scratch>`.

## Coverage Table (the 105 files WH-D2 marked TRIAGED)

Depth: F line by line, H decision lines, O filter strings only, G input and
write lines listed only, N not read.

| File | Lines | Depth | Verdict | Note |
|---|---|---|---|---|
| pages/api/poker/calendar-feed.js | 520 | G | OK | only the request-input and write lines were listed (the writes are hash updates and a server-computed snapshot) |
| pages/api/poker/checkins/activity.js | 104 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/checkins/batch-counts.js | 107 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/checkins/global-leaderboard.js | 128 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/checkins/leaderboard.js | 145 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/checkins/popular-hours.js | 144 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/checkins/streak-leaderboard.js | 133 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/checkins/trending.js | 140 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/checkins/whos-here.js | 176 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/daily-tournaments.js | 1166 | O | OK | every interpolated filter string inspected (caller text is stripped of the characters PostgREST parses); the rest not read |
| pages/api/poker/events-calendar.js | 1146 | O | OK | every interpolated filter string inspected (caller text is stripped of the characters PostgREST parses); the rest not read |
| pages/api/poker/game-predictions.js | 360 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/game-trends.js | 215 | G | OK | only the request-input and write lines were listed (the writes are hash updates and a server-computed snapshot) |
| pages/api/poker/leaderboards.js | 263 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/live-games.js | 278 | F | FIXED | Low: every column, including the reporting account id, went to signed-out callers. POST takes any venue with no presence check (left, Low) |
| pages/api/poker/live-tables.js | 1036 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/notifications.js | 413 | F | OK |  |
| pages/api/poker/peak-activity.js | 382 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/platform-counts.js | 164 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/player-notes.js | 168 | F | OK |  |
| pages/api/poker/promotions.js | 234 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/results.js | 346 | H | FIXED | Low: secrets compared with ===; the signed-in admin write needed a bearer token only. POST read in full, GET in part |
| pages/api/poker/reviews.js | 594 | F | LOW | helpful votes are not one per account; no limit on reviews per venue; reviewer_name and review_text unbounded |
| pages/api/poker/scraper-health.js | 499 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/search-gaps.js | 55 | F | LOW | signed-out demand rows behind the in-memory limiter only |
| pages/api/poker/search-telemetry.js | 132 | F | LOW | signed-out demand rows behind the in-memory limiter only |
| pages/api/poker/series.js | 1085 | O | OK | every interpolated filter string inspected (caller text is stripped of the characters PostgREST parses); the rest not read |
| pages/api/poker/tour-schedule.js | 561 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/tours.js | 659 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/venue-activity.js | 210 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/venue-predictions-batch.js | 438 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/venue-schedules.js | 142 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/venue-tournament-calendar.js | 342 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/poker/venues.js | 2437 | O | OK | every interpolated filter string inspected (caller text is stripped of the characters PostgREST parses); the rest not read |
| pages/api/training/academy/assessment.js | 261 | F | OK |  |
| pages/api/training/academy/certificate.js | 109 | F | OK | public certificate lookup by code, by design |
| pages/api/training/academy/course2.js | 255 | F | OK |  |
| pages/api/training/academy/duel.js | 535 | F | LOW | create and rematch need no sign-in; the creator score and a challenger score without answers are taken as sent (public share-link scoreboard, no diamonds) |
| pages/api/training/academy/felt-champion-run.js | 335 | F | OK |  |
| pages/api/training/academy/grade.js | 686 | F | OK |  |
| pages/api/training/academy/lab-run.js | 257 | F | LOW | scores are the client's own word (practice stats, badge row with 0 diamonds); pays nothing |
| pages/api/training/academy/lesson-complete.js | 189 | F | OK |  |
| pages/api/training/academy/practice-session.js | 39 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/academy/progress.js | 334 | H | OK | lines 52 to 283 read (the snapshot loader); the PATCH handler after line 283 was not read |
| pages/api/training/achievements.js | 128 | F | OK |  |
| pages/api/training/analytics.js | 512 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/ask-matrix.js | 125 | F | OK |  |
| pages/api/training/audit-hand-history.js | 931 | H | OK | decision lines and the one filter string (built from the token id); body not read |
| pages/api/training/batch-preload.js | 1808 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/bookmark-solution.js | 240 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/browse-solutions.js | 325 | G | OK | only the request-input and write lines were listed |
| pages/api/training/challenges.js | 158 | F | OK |  |
| pages/api/training/coaching-summary.js | 445 | H | OK | decision lines only: sign-in, limiter, identity from the token, no live model call |
| pages/api/training/custom-solve-queue.js | 152 | F | LOW | the five-pending cap is count-then-insert |
| pages/api/training/custom-train.js | 425 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/daily-bonus.js | 120 | F | OK |  |
| pages/api/training/diagnostic.js | 97 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/drill-pack.js | 88 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/equity.js | 272 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/game-favorites.js | 166 | F | OK |  |
| pages/api/training/get-progress.js | 137 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/get-question.js | 1033 | H | OK | decision lines only: sign-in, limiter, identity from the token, no live model call |
| pages/api/training/get-sessions.js | 220 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/grade-range.js | 293 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/gto-reports.js | 276 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/hand-of-the-day.js | 1106 | G | OK | only the recovery cursor filter (server-built) was read |
| pages/api/training/health.js | 150 | G | OK | only the request-input and write lines were listed |
| pages/api/training/icm-calc.js | 70 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/journey.js | 79 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/leaderboard.js | 365 | F | LOW | signed-out leaderboard rows carry account ids |
| pages/api/training/leak-review-queue.js | 131 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/log-request.js | 119 | F | LOW | signed-out event rows behind the in-memory limiter only |
| pages/api/training/next-street.js | 627 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/node-chain.js | 407 | G | OK | only the request-input and write lines were listed |
| pages/api/training/node-range-matrix.js | 195 | F | OK |  |
| pages/api/training/nodelock-diff.js | 236 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/preflop-multistack.js | 157 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/preflop-ranges.js | 245 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/progress.js | 185 | F | OK |  |
| pages/api/training/pushfold-chart-library.js | 94 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/pvp-match.js | 699 | F | LOW | signed-out lobby and leaderboard answers carry account ids (the lobby page keys on them) |
| pages/api/training/rake-comparison.js | 215 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/recommendations.js | 289 | H | OK | decision lines only: sign-in, limiter, identity from the token, no live model call |
| pages/api/training/record-question.js | 763 | H | OK | decision lines only: sign-in, limiter, identity from the token, no live model call |
| pages/api/training/reissue-questions.js | 384 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/report-question.js | 104 | F | OK |  |
| pages/api/training/resume-attempt.js | 313 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/roi-correlation.js | 222 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/save-progress.js | 184 | F | OK |  |
| pages/api/training/save-session.js | 166 | F | OK |  |
| pages/api/training/share.js | 99 | F | OK | custom share text posts to the caller's own feed |
| pages/api/training/smart-practice.js | 450 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/solver-api.js | 279 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/solver-policy-contract.js | 60 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/solver-worker.js | 533 | F | OK |  |
| pages/api/training/spot-drill.js | 963 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/spot-of-the-day.js | 224 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/streak.js | 351 | F | OK |  |
| pages/api/training/study-groups.js | 147 | F | LOW | signed-in list returns owner ids; any signed-in account can list a group's members |
| pages/api/training/study-groups/[groupId].js | 80 | F | OK |  |
| pages/api/training/study-groups/[groupId]/messages.js | 81 | F | OK |  |
| pages/api/training/texture-aggregate.js | 189 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |
| pages/api/training/tool-records.js | 458 | F | LOW | per-account key-value store with no cap on the number of records (64 KB each) |
| pages/api/training/tournaments.js | 212 | F | OK |  |
| pages/api/training/weekly-stats.js | 83 | N | NOT READ | search triage only (WH-D2) and the filter-string listing in this lane |

Also read line by line in part 1 (WH-D2 had read them): `promo/admin-promo-codes.js`,
`promo/redeem.js`, `promo/redeem-promo-code.js`, `promo/validate-referral-code.js`,
`store/fulfillment-operations.js`, `store/webhooks/stripe-ensure.js`,
`rewards/share.js`, `posts/delete.js`, `poker/results.js` POST,
`src/lib/horses/operatorRoute.js`, `src/lib/emailVerifiedGate.js`. Read at the
handler: `rewards/social-post.js`, `comment.js`, `reaction.js`, `follow.js`,
`rewards/venue-review.js`, `venues/[...slug].js` (check-in and reviews),
`public/live-games/index.js`, `[id].js`, `nearby.js`, `video/tag.js`
(authorization and both methods), `video/analyze.js` (authorization).
