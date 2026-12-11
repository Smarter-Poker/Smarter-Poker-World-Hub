# Route Audit W2-D: The Route Files Earlier Lanes Left Unread (2026-12-10)

Branch `claude/security-wh-final-routes-2026-12-10`. Swarm lane W2-D, coordinator
session `session_013U37bXeGozRDe2kWtXGsJU`. Nothing here is deployed or live-verified.

## How The List Was Built

Every coverage table in WH-D1 to WH-D7, WH-E1 and WH-E2 was parsed. A file counts as
covered when any lane read it at L, F, R, D or I (WH-D5's prose list of its L files
included). WH-D3 re-read the `admin/` W files at L, WH-D5 read `horses/`,
`assistant/`, the remaining admin routes and the static `ai/` answers, WH-D6 read
WH-D4's NOT READ and partial files, WH-D7 the large training and aggregator files.
`pages/api/club-arena/` and the model routes of PR #3887 were excluded by the task.

What is left is the 134 files WH-D2 read at H (decision lines) and nobody read
afterwards: `og/*`, `poker/*` (engine, checkins, follow, alerts, pages),
`public/*` (home games, venues, live games), `rewards/*`, `sandbox/_routes/*`,
`seo/*`, `store/*`, `trivia/*`, `sms/verify-otp`, `venues/[...slug]`,
`video-library/study-list`, `video-rights/portal`, `stream/cmd` and
`app/api/assistant/leaks/audit-worker/route.js`.

## Coverage, Stated Plainly

| Depth | Files | Meaning |
|---|---|---|
| F | 13 | Read line by line (comment, blank and log lines dropped from the view). |
| P | 11 | The named part read line by line, the rest at D. |
| D | 110 | Every auth line, every `req.body`/`req.query`/`req.headers` use, every `.from(`/`.eq(`/`.in(`/`.rpc(`/`select(`/write, every `fetch(`, redirect and `<img src>` listed and checked for the five classes below; bodies not read. |

These 110 are still not read line by line. They were checked for: missing auth on a
write, an id from the query or body used as the identity or as the owner filter
(IDOR), a service-role read returning another account's rows, a write with no
limiter, an outbound fetch of a caller-chosen address (SSRF) and an open redirect.
No `fetch(` of a caller-chosen address and no redirect built from input exists in
the set (the three `og/*` logo fetches were fixed by WH-D2).

## Fixed

### 1. High: any signed-in player could write a hand into the live hand history (`pages/api/poker/engine/hand-history.js`)

Cause. The POST branch inserted a row built from the request body into
`public.hand_history`, the Club Arena table, with the service role: any
`table_id`, any `players`, `winners`, `pot_size`, `rake_amount` and `board`, the
only check being that the caller listed themselves among the players. It then
called `settleArenaReferrals` for every UUID in `players`. Insert triggers on
`hand_history` fold the row into club member stats, position stats, live stats,
daily missions and achievements, and `fn_sp_player_has_played` (the referral
"played a hand" test) reads the stats it feeds, which releases 1,000 play-chip
referral grants. Nothing in the tree posts to this route (the table client only
reads history; the engine writes its own hands); production holds no row with
`source = 'engine-api'`, read 2026-12-10.

Fix. The route answers GET only; any other method is 405 with `Allow: GET`
before sign-in or any database work. GET is unchanged: it returns the caller's
own hands through `maskHandRowsForViewer`. Referral settlement stays on the
signed-in `pages/api/growth/arena-referral.js` path, for the caller's own account.

Test. `__tests__/a-player-cannot-write-a-hand-into-hand-history.test.mjs` runs
the real route against stand-ins: a forged POST is 405 with no insert and no
settlement (fails on origin/main: 200), every write method is refused before
sign-in, GET stays scoped to the caller. `hand-history-raw-readers-are-accounted-for.law.test.mjs`
now records 0 writes for the file; `growth-reddit-referral.test.mjs` pins the
settlement on the arena-referral route.

## Confirmed, Not Fixed

- `poker/engine/session-stats.js`: raw `@supabase/supabase-js` import in an API
  route, no write limiter; it upserts self-reported stats for the caller's own
  `(user_id, table_id)` row, which the table client also writes directly. Low.
- `video-rights/portal.js`: returns the RPC `error.message` to the caller. Low.

## Per-File Coverage

| File | Depth | Verdict |
|---|---|---|
| app/api/assistant/leaks/audit-worker/route.js | D | ok |
| pages/api/og/academy-certificate.js | D | ok |
| pages/api/og/chart/[type].js | D | ok |
| pages/api/og/club-game.js | D | ok |
| pages/api/og/club-hand.js | D | ok |
| pages/api/og/club-invite.js | D | ok |
| pages/api/og/club-tournament.js | D | ok |
| pages/api/og/compare-card.js | D | ok |
| pages/api/og/corridor-card.js | D | ok |
| pages/api/og/formula-card.js | D | ok |
| pages/api/og/hand-card.js | D | ok |
| pages/api/og/magazine-card.js | D | ok |
| pages/api/og/passport-card.js | D | ok |
| pages/api/og/series-card.js | D | ok |
| pages/api/og/tool-card.js | D | ok |
| pages/api/og/tool.js | D | ok |
| pages/api/og/tournament-card.js | D | ok |
| pages/api/og/venue-card.js | D | ok |
| pages/api/poker-brain/decide.js | D | ok |
| pages/api/poker/activity.js | P (POST handler and GET feed branch) | ok |
| pages/api/poker/ai-hand-reader.js | D | ok |
| pages/api/poker/checkins.js | P (GET branch lines 262 to 420) | ok: venue batch redacts user_id; user_name and message are the public check-in post |
| pages/api/poker/checkins/badges.js | D | ok |
| pages/api/poker/checkins/heatmap.js | D | ok |
| pages/api/poker/checkins/stats.js | D | ok |
| pages/api/poker/checkins/streak.js | D | ok |
| pages/api/poker/claim-page.js | D | ok |
| pages/api/poker/engine/action.js | F | ok |
| pages/api/poker/engine/club-connect.js | F | ok |
| pages/api/poker/engine/connect.js | F | ok |
| pages/api/poker/engine/emoji-reaction.js | D | ok |
| pages/api/poker/engine/hand-history.js | F | FIXED (High): POST wrote forged rows into the live hand_history table and settled referrals for named accounts; route is GET only now |
| pages/api/poker/engine/mini-state.js | F | ok: legacy in-process engine, public summary by design |
| pages/api/poker/engine/seat.js | D | ok |
| pages/api/poker/engine/session-stats.js | F | LOW, left: imports raw @supabase/supabase-js and upserts self-reported stats for the caller's own row with no limiter; own data only, the table client writes the same row directly |
| pages/api/poker/engine/show-cards.js | F | ok |
| pages/api/poker/engine/table-chat.js | D | ok |
| pages/api/poker/engine/tournament.js | D | ok |
| pages/api/poker/follow-alerts.js | D | ok |
| pages/api/poker/follow.js | P (lines 65 to 191) | ok |
| pages/api/poker/pages.js | D | ok |
| pages/api/poker/profile-aggregate.js | D | ok |
| pages/api/poker/scraper-metrics.js | D | ok |
| pages/api/poker/tournament-alerts.js | D | ok |
| pages/api/poker/venue-alerts.js | D | ok |
| pages/api/poker/venue-contributions.js | F | ok |
| pages/api/poker/venue-dedup.js | D | ok |
| pages/api/poker/venue-notes.js | D | ok |
| pages/api/public/home-game/[code].js | P (handler lines 40 to 215) | ok |
| pages/api/public/home-game/[code]/posts.js | D | ok |
| pages/api/public/home-games/[slug].js | P (lines 40 to 175 and the public payload) | ok: contact_phone and website are host-published fields; settings withheld |
| pages/api/public/home-games/[slug]/events/[eventId]/request-seat.js | D | ok |
| pages/api/public/home-games/[slug]/follow.js | D | ok |
| pages/api/public/home-games/[slug]/vouch.js | D | ok |
| pages/api/public/home-games/discover.js | P (filter building lines 260 to 330) | ok |
| pages/api/public/live-games/[id].js | D | ok |
| pages/api/public/live-games/index.js | D | ok |
| pages/api/public/live-games/nearby.js | D | ok |
| pages/api/public/venue/[id].js | D | ok |
| pages/api/public/venue/[id]/manage.js | F | ok |
| pages/api/public/venue/[id]/photos.js | D | ok |
| pages/api/public/venue/[id]/posts.js | D | ok |
| pages/api/public/venue/[id]/reviews.js | D | ok |
| pages/api/rewards/birthday-reward.js | D | ok |
| pages/api/rewards/claim.js | D | ok |
| pages/api/rewards/comment.js | D | ok |
| pages/api/rewards/daily-login.js | D | ok |
| pages/api/rewards/daily-trivia.js | D | ok |
| pages/api/rewards/eggs/evaluate.js | D | ok |
| pages/api/rewards/follow.js | D | ok |
| pages/api/rewards/hendonmob-link.js | D | ok |
| pages/api/rewards/profile-complete.js | D | ok |
| pages/api/rewards/profile-pic.js | D | ok |
| pages/api/rewards/progress.js | D | ok |
| pages/api/rewards/reaction.js | D | ok |
| pages/api/rewards/social-post.js | D | ok |
| pages/api/rewards/venue-review.js | D | ok |
| pages/api/rewards/video-favorite.js | D | ok |
| pages/api/rewards/video-watch.js | D | ok |
| pages/api/sandbox/_routes/coach-accuracy.js | D | ok |
| pages/api/sandbox/_routes/coach-result.js | D | ok |
| pages/api/sandbox/_routes/create-share.js | P (PATCH view beacon and owner filters) | ok |
| pages/api/sandbox/_routes/custom-drill.js | D | ok |
| pages/api/sandbox/_routes/leaderboard.js | P (reader and output mapping) | ok |
| pages/api/sandbox/_routes/macro-analysis.js | D | ok |
| pages/api/sandbox/_routes/quiz-leaderboard.js | D | ok |
| pages/api/sandbox/_routes/save-hand.js | D | ok |
| pages/api/sandbox/_routes/saved-hands.js | D | ok |
| pages/api/sandbox/_routes/session-stats.js | D | ok |
| pages/api/sandbox/_routes/sessions.js | D | ok |
| pages/api/sandbox/_routes/social-export.js | D | ok |
| pages/api/seo/badge.js | D | ok |
| pages/api/seo/oembed.js | D | ok |
| pages/api/seo/outreach-generator.js | D | ok |
| pages/api/seo/referral-stats.js | D | ok |
| pages/api/seo/research-chart.js | D | ok |
| pages/api/seo/series-calendar.js | D | ok |
| pages/api/sms/verify-otp.js | D | ok |
| pages/api/store/cancel-vip.js | D | ok |
| pages/api/store/create-checkout-session.js | D | ok |
| pages/api/store/diamond-transactions.js | D | ok |
| pages/api/store/fulfillment-operations.js | D | ok |
| pages/api/store/merch-catalog.js | D | ok |
| pages/api/store/merch-order.js | D | ok |
| pages/api/store/order-ledger.js | D | ok |
| pages/api/store/purchase-vip-with-diamonds.js | D | ok |
| pages/api/store/purchase-with-diamonds.js | D | ok |
| pages/api/store/switch-vip-plan.js | D | ok |
| pages/api/store/vip-membership-status.js | D | ok |
| pages/api/store/webhooks/stripe.js | D | ok |
| pages/api/stream/cmd.js | D | ok |
| pages/api/training/academy/telemetry.js | D | ok |
| pages/api/training/chart-study.js | D | ok |
| pages/api/trivia/achievements.js | D | ok |
| pages/api/trivia/challenges.js | D | ok |
| pages/api/trivia/championship.js | D | ok |
| pages/api/trivia/club-nights.js | D | ok |
| pages/api/trivia/nightly-calendar.ics.js | D | ok |
| pages/api/trivia/og-result-card.js | P (lines 39 to 120) | ok |
| pages/api/trivia/pvp-settle-match.js | F | ok |
| pages/api/trivia/pvp/ratings.js | D | ok |
| pages/api/trivia/pvp/rivalries.js | D | ok |
| pages/api/trivia/render-gto-panel.js | P (session lookup lines 95 to 150) | ok |
| pages/api/trivia/report-question.js | D | ok |
| pages/api/trivia/session-answer.js | D | ok |
| pages/api/trivia/session-review.js | P (lines 39 to 110) | ok |
| pages/api/trivia/session-start.js | D | ok |
| pages/api/trivia/session-submit.js | D | ok |
| pages/api/trivia/streak-freeze.js | F | ok |
| pages/api/trivia/study-misses.js | D | ok |
| pages/api/trivia/tournament-lifecycle.js | D | ok |
| pages/api/venues/[...slug].js | D | ok |
| pages/api/video-library/study-list.js | F | ok |
| pages/api/video-rights/portal.js | F | LOW, left: returns RPC error.message to the caller |
