# Route Audit WH-D2: pages/api n To z (2026-12-10)

Branch `wip/security-wh-d2-route-audit-n-z-2026-12-10`, from main 7a16bb00.
Continuation of the 2026-12-08 security review, which read about 110 of roughly
900 API route files. This lane covers every file under `pages/api/` whose
top-level entry starts with n through z, plus `app/api` (386 files, 95,599
lines at the base commit), except the paths lane WH-A owns. Nothing here is deployed or
live-verified; every result is from local tests that execute the real handlers.

## Coverage, Stated Plainly

| Depth | Files | Lines | What it means |
|---|---|---|---|
| F | 147 | 12803 | Read line by line. The view dropped blank lines, comment-only lines and lines holding only closing brackets, and clipped lines past about 150 characters. |
| H | 134 | 45221 | The handler's decision lines were read (authentication, every `req.` input, every table read or write, every outbound fetch, every refusal), not every line. Helpers, static data and markup were not read. |
| S | 105 | 37575 | NOT read. Search triage only: does the file authenticate, write, call a paid service, or take an identity from the request. |

So 147 of 386 files were read line by line, 134 were read at their
decision lines, and 105 were not read. The unread files are 34 under
`pages/api/poker` (public schedule, venue and tour aggregators) and 71 under
`pages/api/training`. The triage of those found no route that writes, calls a
model or takes a user id from the request without an authentication call, but
a search is not a reading and they should not be counted as audited.

One query was run against production, catalog only: the body of
`public.award_diamonds_v2` (pg_proc) and the column names of four tables
(information_schema). No user rows were read and nothing was written.

## Fixed

### 1. High: the central reward door paid actions nobody checked

`pages/api/rewards/claim.js` (the handler, after the `serverOnly` check).

Cause. `POST /api/rewards/claim` paid any catalog action that was not
`serverOnly`. Only an easter egg had a proof step. `award_diamonds_v2` (read
from the database) enforces the amount, the per-day count, lifetime-once, the
reference id and the daily and monthly caps; it cannot know whether the action
happened. So `{ actionKey: 'birthday', targetId: '<anything>' }` paid 100 every
day (the once-a-year rule existed only in the reference id the dedicated route
builds; the "today is the birthday" and 60-day account age checks are in that
route too), and the follow, comment, post, reaction, video, venue review, daily
trivia and one-time profile rewards were all collectable without doing them.
Diamonds can be sent to a friend (`/api/store/diamond-transfer`) and
`/api/reddit/start-signup` creates signed-in accounts with no mail step.

Fix. The door pays only what it verifies itself: `ACTIONS_THIS_ROUTE_VERIFIES`
(today `easter_egg`). Anything else answers `not_eligible` with nothing sent to
the award function.

Callers traced. `src/services/DiamondEngine.js` is the only client of this
route, and none of its callers passes an `actionKey` (so they were already
unpaid). Every reward a live client claims goes to its own route
(`src/lib/claimReward.js` callers, `pages/hub/index.js`). No caller changed.

Test. `__tests__/rewards-claim-pays-only-what-it-verifies.test.mjs`, 6 cases
against the real catalog. Before: 3 fail. After: 6 pass.
`__tests__/store-gates-need-a-mailbox-proven-email.test.mjs` pinned a social
reward being paid through this door; its two cases are now one that asserts
the refusal (10 pass).

What a player notices: nothing. No screen claims these actions here.

### 2. High: any signed-in account could create a table in any club

`pages/api/poker/engine/tables.js` (POST and DELETE) and
`pages/api/poker/create-live-table.js` (`clubId: clubId || null`).

Cause. Both routes handed the request body to
`GameController.createTable`, which inserts into `public.tables` as the
service role with the caller's `clubId`, blinds and (on the first route) rake,
after checking only that the caller was signed in. DELETE on the first route
checked a club role only when the table had a club; a table with none could be
closed by any signed-in account.

Fix. `engine/tables.js`: POST and DELETE are retired and answer 410 before the
engine or the database is touched; GET is unchanged. `create-live-table.js`:
the club is never taken from the body, so a table made there belongs to no
club.

Callers traced. World Hub, Club Arena, Commander and the workers were
searched. `engine/tables` is called once, GET, by
`src/components/poker/PokerLobby.jsx`. `create-live-table` is called once, by
the same lobby's Create Table dialog, which never sends a club. That lobby page
(`pages/hub/poker/lobby.js`) was itself retired on 2026-08-24.

Decision made. Retiring the two write methods was chosen over adding a club
role check because no client calls them, and because this second engine
enforces none of the Club Arena table rules (union membership, rake cap,
closing a cash game). A role check would still have let club staff bypass
those rules.

Test. `__tests__/engine-table-writes-are-retired.test.mjs`, 7 cases. Before: 4
fail. After: 7 pass. `__tests__/accept-tos-async-client.test.mjs` listed
`engine/tables.js` among files that open a database client; it no longer does
and was removed from that list (15 pass).

### 3. High: the article proxy served script-capable content from our origin

`pages/api/proxy.js` (the non-HTML branch).

Cause. An HTML page was served with a `sandbox` policy and no
`allow-same-origin`. Every other content type was passed through with the
publisher's own `Content-Type` and no sandbox. `image/svg+xml`,
`application/xhtml+xml` or `text/xml` opened from
`smarter.poker/api/proxy?url=...` ran the publisher's script in the
smarter.poker origin, where the session is readable. A request with no Referer
counts as internal, so a link was enough. The outbound fetch itself was already
guarded (`assertFetchableUrl`, `fetchGuarded`).

Fix. Every non-HTML answer carries `X-Content-Type-Options: nosniff`, and
every type not on a short passive list (raster images, audio, video, fonts,
PDF, JSON, plain text, CSS) carries a `sandbox` policy with no
`allow-same-origin`.

Callers traced. `ArticleReaderModal.jsx`, `ExternalLinkModal.jsx` (iframes,
HTML branch), `ArticleCard.jsx` (fetch), `imageHosts.newsImageUrl` (pictures in
`<img>`, unaffected by a sandbox on the response). No caller changed.

Test. `__tests__/proxy-sandboxes-active-content.test.mjs`, 18 cases. Before:
17 fail (8 restricted types unsandboxed; 9 passive types lacked nosniff).
After: 18 pass.

### 4. Medium: the indexing webhook skipped its secret on preview deployments

`pages/api/seo/submit-indexing.js`.

Cause. `VERCEL_ENV === 'preview'` skipped authorization entirely, so anyone
who could reach a preview URL could submit URLs to IndexNow and the Google
Indexing API, including `URL_DELETED`. The service-role key was accepted as a
bearer password, secrets were compared with `Array.includes`, and any absolute
URL was submitted.

Fix. The secret (`INDEXING_WEBHOOK_SECRET` or `CRON_SECRET`, constant time) is
required on every deployment. Without it only a dry run on a machine that is
not a deployment is answered. The service-role key is not a password. Only
`https://smarter.poker` URLs are submitted.

Callers traced. No workflow, script or route in the four repositories calls
this route; only tests do.

Test. `__tests__/indexing-webhook-needs-its-secret-on-every-deployment.test.mjs`,
8 cases. Before: 4 fail. After: 8 pass. The two existing tests
(`indexing-webhook`, `gsc-series3-phase5`) still pass.

### 5. Medium: Open Graph cards fetched any address the caller named

`pages/api/og/series-card.js`, `venue-card.js` (`?logo=`) and `club-invite.js`
(the club's stored `logo_url`).

Cause. Three copies of one function fetched any `https://` address, followed
redirects, read up to 2 MB and drew the picture into a first-party card. An
anonymous caller chose the address on two of them.

Fix. One helper, `src/lib/og/embeddableLogo.js`: the address must be on the
platform image host list (`src/lib/security/imageHosts.js`, the list the
Content-Security-Policy and the page components already use), https, default
port, no credentials; a redirect is followed once and only to a host on that
list. Anything else is "no logo" and the card draws its monogram, as it did
when a fetch failed.

Callers traced. `seriesSeo.mjs` (`seriesOgImage`), `pages/api/ai/venues`,
`pages/api/ai/series` build the card URLs; none changed.

Test. `__tests__/og-cards-fetch-only-platform-image-hosts.test.mjs`, 8 cases
against the real host list. Before: 8 fail (the helper does not exist; the
cards fetch on their own). After: 8 pass.
`__tests__/club-invite-short-links.test.mjs` pinned the old call text and was
updated (28 pass).

What a player notices: a series or venue whose logo lives on a host outside
the image list shows the monogram on its share card instead of the logo. A
page would not have shown that logo either.

### 6. Medium: any signed-in caller could replace a video's shared analysis

`pages/api/video/analyze.js`.

Cause. `video_analysis` holds one row per video, read by everyone. A signed-in
caller could send `forceRefresh` and a `title` of their own; the model was
prompted with that title, the answer replaced the shared row, and each call
was a paid generation. `videoId` was unvalidated and written into three
outbound URLs.

Fix. `videoId` must be a YouTube id. A signed-in caller gets the stored row,
or one generated for a video that is in the library under the library's
title. Only the scheduled job (cron secret) regenerates or names a title.

Callers traced. None in the four repositories.

Test. `__tests__/video-analysis-shared-cache-is-not-caller-writable.test.mjs`,
7 cases. Before: 4 fail. After: 7 pass.

## Confirmed And Not Fixed

- Medium. `promo/redeem.js` and `promo/redeem-promo-code.js` read
  `times_used`, compare it with `max_uses`, and write `times_used + 1` later.
  Concurrent redemptions by different accounts can exceed `max_uses`, and the
  counter loses updates. One redemption per account holds (unique row, 23505
  handled). The clean fix is one database function that counts and inserts in
  a transaction; this lane may not write schema. `redeem-promo-code.js` also
  sets `vip_expires_at` to now plus N days, which can shorten a longer VIP.
- Medium. `promo/admin-promo-codes.js` (create, edit, activate codes worth up
  to 10,000) and `store/fulfillment-operations.js` (refund) are operator writes
  outside `/api/admin` and `/api/horses`, so neither the edge nor
  `verifyOperatorSecondFactor` runs for them: a bearer token alone is enough.
- Medium. The mailbox-proof rule for social rewards (2026-12-08, W3H) lived
  only in `rewards/claim.js`. The routes that actually pay social rewards
  (`share`, `social-post`, `comment`, `reaction`, `follow`) check account age,
  not the mailbox rule.
- Low. `venues/[...slug].js` pays 50 for a venue review through the legacy
  `add_diamonds_to_balance` with no reference id, outside the v2 caps.
- Low. `public/live-games` returns whole `live_games` rows to anonymous
  callers, including the reporter's account id.
- Low. Secrets compared with `===` or `!==`: `video/tag.js`,
  `store/webhooks/stripe-ensure.js`, the cron branch of `video/analyze.js`.
- Low. `promo/seed-premade.js` lets an owner or manager of any venue insert
  the 25 premade global codes (inactive). `promo/validate-referral-code.js`
  returns the referrer's account id to an anonymous caller.
- Low. `posts/delete.js` removes the storage objects a post names as the
  service role with no check that the path is under the author's folder. Not
  confirmed: it depends on whether post creation lets an author name another
  account's object.
- Low. `rewards/share.js` pays on the caller's word that something was shared
  (bounded by the award function's caps). `translate.js` and the reward routes
  use the in-memory limiter only.
- Not an issue found, recorded for the next reader: `sandbox/*` is the solver
  sandbox product, not a test surface, and every route there is signed-in and
  owner-scoped. `test-e2e-seed.js`, `system/*` and 20 retired poker and
  training routes are 410 tombstones (each read).

No issue was found in the paths lane WH-A owns; they were not read here.

## Method For The Next Agent

Read the route that decides, name the line that grants from the wrong thing,
trace every caller in all four repositories, change that line, then show the
restricted case failing on the old file with `API_ROUTE_VM_ROOT` (write the old
file with `git show <base>:<path>` into a scratch tree). The causes here were:
a door that paid on the caller's word because the function behind it has caps;
a second engine with service-role inserts and no membership check; a sandbox
applied to one content type and not the rest; an environment name read as "not
production"; a fetch whose address came from the query string; a shared cache
row keyed on less than what the caller could change.

## Coverage Table

Depth: F line by line, H decision lines, S search triage only (not read).
Verdict: OK, FIXED, FINDING (confirmed, left), LOW, TRIAGED (not read).

| File | Lines | Depth | Verdict | Note |
|---|---|---|---|---|
| app/api/assistant/leaks/audit-worker/route.js | 350 | H | OK |  |
| pages/api/og/academy-certificate.js | 905 | H | OK |  |
| pages/api/og/chart/[type].js | 115 | H | OK |  |
| pages/api/og/club-game.js | 432 | H | OK |  |
| pages/api/og/club-hand.js | 113 | H | OK |  |
| pages/api/og/club-invite.js | 149 | H | FIXED | Medium: stored logo URL fetched from any host |
| pages/api/og/club-tournament.js | 422 | H | OK |  |
| pages/api/og/compare-card.js | 166 | H | OK |  |
| pages/api/og/corridor-card.js | 233 | H | OK |  |
| pages/api/og/formula-card.js | 206 | H | OK |  |
| pages/api/og/hand-card.js | 378 | H | OK |  |
| pages/api/og/magazine-card.js | 381 | H | OK |  |
| pages/api/og/passport-card.js | 189 | H | OK |  |
| pages/api/og/series-card.js | 359 | H | FIXED | Medium: fetched caller-supplied logo URL |
| pages/api/og/tool-card.js | 684 | H | OK |  |
| pages/api/og/tool.js | 23 | H | OK |  |
| pages/api/og/tournament-card.js | 143 | H | OK |  |
| pages/api/og/venue-card.js | 326 | H | FIXED | Medium: fetched caller-supplied logo URL |
| pages/api/openapi.js | 26 | F | OK |  |
| pages/api/poker-brain/calibration.js | 110 | F | OK |  |
| pages/api/poker-brain/decide.js | 399 | H | OK |  |
| pages/api/poker-brain/hand/[id].js | 65 | F | OK |  |
| pages/api/poker-brain/migrate-equities.js | 31 | F | OK |  |
| pages/api/poker-brain/session/[id].js | 67 | F | OK |  |
| pages/api/poker-brain/sessions.js | 92 | F | OK |  |
| pages/api/poker-brain/stats.js | 164 | F | OK |  |
| pages/api/poker/activity.js | 228 | H | OK |  |
| pages/api/poker/ai-hand-reader.js | 186 | H | OK |  |
| pages/api/poker/calendar-feed.js | 520 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins.js | 554 | H | OK |  |
| pages/api/poker/checkins/activity.js | 104 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins/badges.js | 107 | H | OK |  |
| pages/api/poker/checkins/batch-counts.js | 107 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins/global-leaderboard.js | 128 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins/heatmap.js | 212 | H | OK |  |
| pages/api/poker/checkins/leaderboard.js | 145 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins/popular-hours.js | 144 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins/stats.js | 148 | H | OK |  |
| pages/api/poker/checkins/streak-leaderboard.js | 133 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins/streak.js | 76 | H | OK |  |
| pages/api/poker/checkins/trending.js | 140 | S | TRIAGED | not read; search triage only |
| pages/api/poker/checkins/whos-here.js | 176 | S | TRIAGED | not read; search triage only |
| pages/api/poker/claim-page.js | 227 | H | OK |  |
| pages/api/poker/create-live-table.js | 55 | F | FIXED | High: club id taken from the body |
| pages/api/poker/create-tables.js | 7 | F | OK |  |
| pages/api/poker/daily-tournaments.js | 1166 | S | TRIAGED | not read; search triage only |
| pages/api/poker/engine/action.js | 188 | H | OK |  |
| pages/api/poker/engine/club-connect.js | 161 | H | OK |  |
| pages/api/poker/engine/connect.js | 105 | H | OK |  |
| pages/api/poker/engine/emoji-reaction.js | 97 | H | OK |  |
| pages/api/poker/engine/hand-history.js | 159 | H | OK |  |
| pages/api/poker/engine/mini-state.js | 171 | H | OK |  |
| pages/api/poker/engine/seat.js | 528 | H | OK |  |
| pages/api/poker/engine/session-stats.js | 68 | H | OK |  |
| pages/api/poker/engine/show-cards.js | 96 | H | OK |  |
| pages/api/poker/engine/state.js | 60 | F | OK |  |
| pages/api/poker/engine/table-chat.js | 101 | H | OK |  |
| pages/api/poker/engine/tables.js | 102 | F | FIXED | High: table create and close with no club check; writes retired |
| pages/api/poker/engine/tournament.js | 229 | H | OK |  |
| pages/api/poker/events-calendar.js | 1146 | S | TRIAGED | not read; search triage only |
| pages/api/poker/finalize-series.js | 7 | F | OK |  |
| pages/api/poker/follow-alerts.js | 146 | H | OK |  |
| pages/api/poker/follow.js | 350 | H | OK |  |
| pages/api/poker/full-import.js | 7 | F | OK |  |
| pages/api/poker/game-predictions.js | 360 | S | TRIAGED | not read; search triage only |
| pages/api/poker/game-trends.js | 215 | S | TRIAGED | not read; search triage only |
| pages/api/poker/import-fresh-data.js | 7 | F | OK |  |
| pages/api/poker/leaderboards.js | 263 | S | TRIAGED | not read; search triage only |
| pages/api/poker/live-games.js | 269 | S | TRIAGED | not read; search triage only |
| pages/api/poker/live-tables.js | 1036 | S | TRIAGED | not read; search triage only |
| pages/api/poker/notifications.js | 413 | S | TRIAGED | not read; search triage only |
| pages/api/poker/nuclear-import.js | 7 | F | OK |  |
| pages/api/poker/pages.js | 428 | H | OK |  |
| pages/api/poker/peak-activity.js | 382 | S | TRIAGED | not read; search triage only |
| pages/api/poker/platform-counts.js | 164 | S | TRIAGED | not read; search triage only |
| pages/api/poker/player-notes.js | 168 | S | TRIAGED | not read; search triage only |
| pages/api/poker/player-plans.js | 29 | F | OK |  |
| pages/api/poker/player-preferences.js | 25 | F | OK |  |
| pages/api/poker/profile-aggregate.js | 332 | H | OK |  |
| pages/api/poker/promotions.js | 234 | S | TRIAGED | not read; search triage only |
| pages/api/poker/results.js | 343 | S | TRIAGED | not read; search triage only |
| pages/api/poker/reviews.js | 594 | S | TRIAGED | not read; search triage only |
| pages/api/poker/saved-hands.js | 50 | F | OK |  |
| pages/api/poker/scraper-health.js | 499 | S | TRIAGED | not read; search triage only |
| pages/api/poker/scraper-metrics.js | 99 | H | OK |  |
| pages/api/poker/search-gaps.js | 55 | S | TRIAGED | not read; search triage only |
| pages/api/poker/search-telemetry.js | 132 | S | TRIAGED | not read; search triage only |
| pages/api/poker/seed-database.js | 7 | F | OK |  |
| pages/api/poker/seed.js | 7 | F | OK |  |
| pages/api/poker/series-calendar.js | 72 | F | OK |  |
| pages/api/poker/series.js | 1085 | S | TRIAGED | not read; search triage only |
| pages/api/poker/setup-venue-scraping.js | 7 | F | OK |  |
| pages/api/poker/tour-schedule.js | 561 | S | TRIAGED | not read; search triage only |
| pages/api/poker/tournament-alerts.js | 348 | H | OK |  |
| pages/api/poker/tours.js | 659 | S | TRIAGED | not read; search triage only |
| pages/api/poker/venue-activity.js | 210 | S | TRIAGED | not read; search triage only |
| pages/api/poker/venue-alerts.js | 115 | H | OK |  |
| pages/api/poker/venue-contributions.js | 33 | H | OK |  |
| pages/api/poker/venue-dedup.js | 135 | H | OK |  |
| pages/api/poker/venue-notes.js | 153 | H | OK |  |
| pages/api/poker/venue-predictions-batch.js | 438 | S | TRIAGED | not read; search triage only |
| pages/api/poker/venue-reports.js | 96 | F | OK |  |
| pages/api/poker/venue-schedules.js | 142 | S | TRIAGED | not read; search triage only |
| pages/api/poker/venue-tournament-calendar.js | 342 | S | TRIAGED | not read; search triage only |
| pages/api/poker/venues.js | 2437 | S | TRIAGED | not read; search triage only |
| pages/api/posts/delete.js | 136 | F | LOW | storage objects named by the post are removed with no owner-path check (unconfirmed) |
| pages/api/profile/check-username.js | 77 | F | OK |  |
| pages/api/profile/complete-social.js | 93 | F | OK |  |
| pages/api/profile/hand-stats.js | 123 | F | OK |  |
| pages/api/profile/public.js | 130 | F | OK |  |
| pages/api/profile/signup-alias.js | 25 | F | OK |  |
| pages/api/profile/signup-details.js | 128 | F | OK |  |
| pages/api/promo/accept-welcome-back.js | 86 | F | OK |  |
| pages/api/promo/admin-promo-codes.js | 395 | F | FINDING | Medium, left: operator write with no second factor |
| pages/api/promo/redeem-promo-code.js | 227 | F | FINDING | Medium, left: max_uses check is not atomic; vip_days overwrites expiry |
| pages/api/promo/redeem.js | 265 | F | FINDING | Medium, left: max_uses check is not atomic |
| pages/api/promo/seed-premade.js | 133 | F | LOW | any venue owner or manager can insert the 25 inactive global codes |
| pages/api/promo/validate-promo-code.js | 72 | F | LOW | anonymous code oracle behind an in-memory limiter |
| pages/api/promo/validate-referral-code.js | 74 | F | LOW | returns the referrer account id to an anonymous caller |
| pages/api/proxy.js | 648 | F | FIXED | High: non-HTML answers served with no sandbox |
| pages/api/public/home-game/[code].js | 265 | H | OK |  |
| pages/api/public/home-game/[code]/posts.js | 147 | H | OK |  |
| pages/api/public/home-games/[slug].js | 325 | H | OK |  |
| pages/api/public/home-games/[slug]/events/[eventId]/request-seat.js | 428 | H | OK |  |
| pages/api/public/home-games/[slug]/follow.js | 348 | H | OK |  |
| pages/api/public/home-games/[slug]/vouch.js | 273 | H | OK |  |
| pages/api/public/home-games/discover.js | 570 | H | OK |  |
| pages/api/public/live-games/[id].js | 292 | H | LOW | select('*') returns the reporter account id to anonymous callers |
| pages/api/public/live-games/index.js | 282 | H | LOW | select('*') returns the reporter account id to anonymous callers |
| pages/api/public/live-games/nearby.js | 122 | H | OK |  |
| pages/api/public/venue/[id].js | 608 | H | OK |  |
| pages/api/public/venue/[id]/manage.js | 184 | H | OK |  |
| pages/api/public/venue/[id]/photos.js | 118 | H | OK |  |
| pages/api/public/venue/[id]/posts.js | 171 | H | OK |  |
| pages/api/public/venue/[id]/reviews.js | 256 | H | OK |  |
| pages/api/public/venue/claim.js | 24 | F | OK |  |
| pages/api/public/venue/verify.js | 19 | F | OK |  |
| pages/api/push/delivery-receipt.js | 31 | F | OK |  |
| pages/api/push/receipt.js | 76 | F | OK |  |
| pages/api/push/rotate.js | 26 | F | OK |  |
| pages/api/push/subscribe.js | 158 | F | OK |  |
| pages/api/push/test.js | 123 | F | OK |  |
| pages/api/push/vapid-public-key.js | 31 | F | OK |  |
| pages/api/pwa/prompt-status.js | 199 | F | OK |  |
| pages/api/reddit/claim-welcome-bonus.js | 99 | F | OK |  |
| pages/api/reddit/sign-up.js | 55 | F | LOW | anonymous conversion events |
| pages/api/reddit/start-signup.js | 271 | F | OK |  |
| pages/api/reels/captions.js | 54 | F | OK |  |
| pages/api/reels/delivery-metrics.js | 70 | F | OK |  |
| pages/api/reels/feed.js | 99 | F | OK |  |
| pages/api/reels/mine.js | 79 | F | OK |  |
| pages/api/reels/profile.js | 52 | F | OK |  |
| pages/api/reels/remove.js | 69 | F | OK |  |
| pages/api/reels/report.js | 34 | F | OK |  |
| pages/api/reels/saved-status.js | 64 | F | OK |  |
| pages/api/reels/saved.js | 79 | F | OK |  |
| pages/api/retention/unsubscribe.js | 28 | F | OK |  |
| pages/api/retention/weekly-hand-breakdown.js | 46 | F | OK |  |
| pages/api/rewards/birthday-reward.js | 225 | H | OK |  |
| pages/api/rewards/claim.js | 445 | H | FIXED | High: paid unverified actions |
| pages/api/rewards/comment.js | 235 | H | OK |  |
| pages/api/rewards/daily-login.js | 319 | H | OK |  |
| pages/api/rewards/daily-trivia.js | 268 | H | OK |  |
| pages/api/rewards/eggs/evaluate.js | 246 | H | OK |  |
| pages/api/rewards/follow.js | 224 | H | OK |  |
| pages/api/rewards/hendonmob-link.js | 213 | H | OK |  |
| pages/api/rewards/profile-complete.js | 217 | H | OK |  |
| pages/api/rewards/profile-pic.js | 201 | H | OK |  |
| pages/api/rewards/progress.js | 360 | H | OK |  |
| pages/api/rewards/reaction.js | 248 | H | OK |  |
| pages/api/rewards/referral.js | 93 | F | OK |  |
| pages/api/rewards/share.js | 209 | F | LOW | share is taken on the caller's word (capped by the award function) |
| pages/api/rewards/social-post.js | 237 | H | OK |  |
| pages/api/rewards/venue-review.js | 287 | H | OK |  |
| pages/api/rewards/video-favorite.js | 213 | H | OK |  |
| pages/api/rewards/video-watch.js | 260 | H | OK |  |
| pages/api/rg/limits.js | 171 | F | OK |  |
| pages/api/rg/self-exclude.js | 175 | F | OK |  |
| pages/api/rg/session/end.js | 97 | F | OK |  |
| pages/api/rg/session/reality-check.js | 106 | F | OK |  |
| pages/api/rg/session/start.js | 85 | F | OK |  |
| pages/api/sandbox/[...path].js | 72 | F | OK |  |
| pages/api/sandbox/_routes/coach-accuracy.js | 99 | H | OK |  |
| pages/api/sandbox/_routes/coach-result.js | 247 | H | OK |  |
| pages/api/sandbox/_routes/create-share.js | 361 | H | OK |  |
| pages/api/sandbox/_routes/custom-drill.js | 477 | H | OK |  |
| pages/api/sandbox/_routes/equity-snapshot.js | 22 | F | OK |  |
| pages/api/sandbox/_routes/leaderboard.js | 164 | H | OK |  |
| pages/api/sandbox/_routes/macro-analysis.js | 145 | H | OK |  |
| pages/api/sandbox/_routes/quiz-leaderboard.js | 187 | H | OK |  |
| pages/api/sandbox/_routes/save-hand.js | 157 | H | OK |  |
| pages/api/sandbox/_routes/saved-hands.js | 96 | H | OK |  |
| pages/api/sandbox/_routes/session-stats.js | 181 | H | OK |  |
| pages/api/sandbox/_routes/sessions.js | 333 | H | OK |  |
| pages/api/sandbox/_routes/social-export.js | 109 | H | OK |  |
| pages/api/search/suggest.js | 24 | F | OK |  |
| pages/api/security/csp-report.js | 188 | F | OK |  |
| pages/api/seo/badge.js | 574 | H | OK |  |
| pages/api/seo/indexnow.js | 23 | F | OK |  |
| pages/api/seo/oembed.js | 785 | H | OK |  |
| pages/api/seo/outreach-generator.js | 354 | H | OK |  |
| pages/api/seo/qr.js | 28 | F | OK |  |
| pages/api/seo/referral-stats.js | 400 | H | LOW | anonymous in-memory telemetry counter |
| pages/api/seo/research-chart.js | 262 | H | OK |  |
| pages/api/seo/series-calendar.js | 421 | H | OK |  |
| pages/api/seo/submit-indexing.js | 146 | F | FIXED | Medium: preview skipped the secret; service key as password |
| pages/api/session/start.js | 66 | F | OK |  |
| pages/api/sms/otp-status.js | 34 | F | OK |  |
| pages/api/sms/send-otp.js | 479 | F | OK |  |
| pages/api/sms/verify-otp.js | 770 | H | OK |  |
| pages/api/store/analytics-events.js | 112 | F | OK |  |
| pages/api/store/billing-portal.js | 150 | F | OK |  |
| pages/api/store/cancel-vip.js | 394 | H | OK |  |
| pages/api/store/checkout-status.js | 266 | F | OK |  |
| pages/api/store/create-checkout-session.js | 3519 | H | OK |  |
| pages/api/store/diamond-transactions.js | 537 | H | OK |  |
| pages/api/store/diamond-transfer.js | 76 | F | OK |  |
| pages/api/store/fulfillment-operations.js | 217 | H | FINDING | Medium, left: refund action needs is_admin only, no second factor |
| pages/api/store/merch-catalog.js | 323 | H | OK |  |
| pages/api/store/merch-order.js | 238 | H | OK |  |
| pages/api/store/operations-summary.js | 62 | F | OK |  |
| pages/api/store/order-ledger.js | 500 | H | OK |  |
| pages/api/store/purchase-daily-vip.js | 16 | F | OK |  |
| pages/api/store/purchase-vip-with-diamonds.js | 568 | H | OK |  |
| pages/api/store/purchase-with-diamonds.js | 666 | H | OK |  |
| pages/api/store/readiness.js | 83 | F | LOW | public readiness booleans |
| pages/api/store/switch-vip-plan.js | 551 | H | OK |  |
| pages/api/store/vip-gifts.js | 195 | F | OK |  |
| pages/api/store/vip-membership-status.js | 171 | H | OK |  |
| pages/api/store/webhooks/printful.js | 223 | F | OK |  |
| pages/api/store/webhooks/revenuecat.js | 46 | F | OK |  |
| pages/api/store/webhooks/stripe-ensure.js | 100 | F | LOW | secret compared with === |
| pages/api/store/webhooks/stripe.js | 2164 | H | OK |  |
| pages/api/stream/cmd.js | 1170 | H | OK |  |
| pages/api/stream/discord.js | 147 | F | OK |  |
| pages/api/system/init.js | 5 | F | OK |  |
| pages/api/system/publish-content.js | 5 | F | OK |  |
| pages/api/system/setup-account.js | 5 | F | OK |  |
| pages/api/test-e2e-seed.js | 28 | F | OK |  |
| pages/api/training/academy/assessment.js | 261 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/certificate.js | 109 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/course2.js | 255 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/duel.js | 535 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/felt-champion-run.js | 335 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/grade.js | 686 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/lab-run.js | 257 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/lesson-complete.js | 189 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/practice-session.js | 39 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/progress.js | 334 | S | TRIAGED | not read; search triage only |
| pages/api/training/academy/telemetry.js | 185 | H | OK |  |
| pages/api/training/academy/tutor.js | 55 | F | OK |  |
| pages/api/training/achievements.js | 128 | S | TRIAGED | not read; search triage only |
| pages/api/training/aggregate-report.js | 15 | F | OK |  |
| pages/api/training/analytics.js | 512 | S | TRIAGED | not read; search triage only |
| pages/api/training/ask-matrix.js | 125 | S | TRIAGED | not read; search triage only |
| pages/api/training/audit-hand-history.js | 931 | S | TRIAGED | not read; search triage only |
| pages/api/training/batch-preload.js | 1808 | S | TRIAGED | not read; search triage only |
| pages/api/training/bookmark-solution.js | 240 | S | TRIAGED | not read; search triage only |
| pages/api/training/browse-solutions.js | 325 | S | TRIAGED | not read; search triage only |
| pages/api/training/challenges.js | 158 | S | TRIAGED | not read; search triage only |
| pages/api/training/chart-study.js | 42 | H | OK |  |
| pages/api/training/coaching-summary.js | 445 | S | TRIAGED | not read; search triage only |
| pages/api/training/custom-solve-queue.js | 152 | S | TRIAGED | not read; search triage only |
| pages/api/training/custom-train.js | 425 | S | TRIAGED | not read; search triage only |
| pages/api/training/daily-bonus.js | 120 | S | TRIAGED | not read; search triage only |
| pages/api/training/delete-session.js | 16 | F | OK |  |
| pages/api/training/diagnostic.js | 97 | S | TRIAGED | not read; search triage only |
| pages/api/training/drill-pack.js | 88 | S | TRIAGED | not read; search triage only |
| pages/api/training/equity.js | 272 | S | TRIAGED | not read; search triage only |
| pages/api/training/explain-answer.js | 33 | F | OK |  |
| pages/api/training/game-favorites.js | 166 | S | TRIAGED | not read; search triage only |
| pages/api/training/generate-batch-questions.js | 36 | F | OK |  |
| pages/api/training/generate-infinite.js | 23 | F | OK |  |
| pages/api/training/get-progress.js | 137 | S | TRIAGED | not read; search triage only |
| pages/api/training/get-question.js | 1033 | S | TRIAGED | not read; search triage only |
| pages/api/training/get-sessions.js | 220 | S | TRIAGED | not read; search triage only |
| pages/api/training/grade-range.js | 293 | S | TRIAGED | not read; search triage only |
| pages/api/training/gto-reports.js | 276 | S | TRIAGED | not read; search triage only |
| pages/api/training/hand-of-the-day.js | 1106 | S | TRIAGED | not read; search triage only |
| pages/api/training/health.js | 150 | S | TRIAGED | not read; search triage only |
| pages/api/training/horse-opponent.js | 14 | F | OK |  |
| pages/api/training/icm-calc.js | 70 | S | TRIAGED | not read; search triage only |
| pages/api/training/journey.js | 79 | S | TRIAGED | not read; search triage only |
| pages/api/training/leaderboard.js | 365 | S | TRIAGED | not read; search triage only |
| pages/api/training/leak-review-queue.js | 131 | S | TRIAGED | not read; search triage only |
| pages/api/training/log-request.js | 119 | S | TRIAGED | not read; search triage only |
| pages/api/training/next-street.js | 627 | S | TRIAGED | not read; search triage only |
| pages/api/training/node-chain.js | 407 | S | TRIAGED | not read; search triage only |
| pages/api/training/node-range-matrix.js | 195 | S | TRIAGED | not read; search triage only |
| pages/api/training/nodelock-diff.js | 236 | S | TRIAGED | not read; search triage only |
| pages/api/training/preflop-multistack.js | 157 | S | TRIAGED | not read; search triage only |
| pages/api/training/preflop-ranges.js | 245 | S | TRIAGED | not read; search triage only |
| pages/api/training/progress.js | 185 | S | TRIAGED | not read; search triage only |
| pages/api/training/pushfold-chart-library.js | 94 | S | TRIAGED | not read; search triage only |
| pages/api/training/pvp-match.js | 699 | S | TRIAGED | not read; search triage only |
| pages/api/training/rake-comparison.js | 215 | S | TRIAGED | not read; search triage only |
| pages/api/training/recommendations.js | 289 | S | TRIAGED | not read; search triage only |
| pages/api/training/record-question.js | 763 | S | TRIAGED | not read; search triage only |
| pages/api/training/reissue-questions.js | 384 | S | TRIAGED | not read; search triage only |
| pages/api/training/report-question.js | 104 | S | TRIAGED | not read; search triage only |
| pages/api/training/resume-attempt.js | 313 | S | TRIAGED | not read; search triage only |
| pages/api/training/roi-correlation.js | 222 | S | TRIAGED | not read; search triage only |
| pages/api/training/runout-report.js | 15 | F | OK |  |
| pages/api/training/save-progress.js | 184 | S | TRIAGED | not read; search triage only |
| pages/api/training/save-session.js | 166 | S | TRIAGED | not read; search triage only |
| pages/api/training/share.js | 99 | S | TRIAGED | not read; search triage only |
| pages/api/training/smart-practice.js | 450 | S | TRIAGED | not read; search triage only |
| pages/api/training/solver-api.js | 279 | S | TRIAGED | not read; search triage only |
| pages/api/training/solver-policy-contract.js | 60 | S | TRIAGED | not read; search triage only |
| pages/api/training/solver-worker.js | 533 | S | TRIAGED | not read; search triage only |
| pages/api/training/spaced-repetition.js | 40 | F | OK |  |
| pages/api/training/spot-drill.js | 963 | S | TRIAGED | not read; search triage only |
| pages/api/training/spot-of-the-day.js | 224 | S | TRIAGED | not read; search triage only |
| pages/api/training/streak.js | 351 | S | TRIAGED | not read; search triage only |
| pages/api/training/study-groups.js | 147 | S | TRIAGED | not read; search triage only |
| pages/api/training/study-groups/[groupId].js | 80 | S | TRIAGED | not read; search triage only |
| pages/api/training/study-groups/[groupId]/messages.js | 81 | S | TRIAGED | not read; search triage only |
| pages/api/training/test-generate.js | 26 | F | OK |  |
| pages/api/training/texture-aggregate.js | 189 | S | TRIAGED | not read; search triage only |
| pages/api/training/tool-records.js | 458 | S | TRIAGED | not read; search triage only |
| pages/api/training/tournaments.js | 212 | S | TRIAGED | not read; search triage only |
| pages/api/training/tree-navigate.js | 15 | F | OK |  |
| pages/api/training/update-leaderboard.js | 18 | F | OK |  |
| pages/api/training/weekly-stats.js | 83 | S | TRIAGED | not read; search triage only |
| pages/api/translate.js | 171 | F | LOW | signed-in only; no durable per-account ceiling on model calls |
| pages/api/trivia/achievements.js | 117 | H | OK |  |
| pages/api/trivia/challenges.js | 281 | H | OK |  |
| pages/api/trivia/championship.js | 112 | H | OK |  |
| pages/api/trivia/club-nights.js | 377 | H | OK |  |
| pages/api/trivia/daily-ghost.js | 145 | F | OK |  |
| pages/api/trivia/daily.js | 23 | F | OK |  |
| pages/api/trivia/integrity-signal.js | 105 | F | OK |  |
| pages/api/trivia/nightly-calendar.ics.js | 107 | H | OK |  |
| pages/api/trivia/nightly-reminder.js | 104 | F | OK |  |
| pages/api/trivia/nightly/[action].js | 10 | F | OK |  |
| pages/api/trivia/og-result-card.js | 274 | H | OK |  |
| pages/api/trivia/prize-wheel-spin.js | 69 | F | OK |  |
| pages/api/trivia/pvp-settle-match.js | 296 | H | OK |  |
| pages/api/trivia/pvp/cancel.js | 8 | F | OK |  |
| pages/api/trivia/pvp/heartbeat.js | 8 | F | OK |  |
| pages/api/trivia/pvp/history.js | 9 | F | OK |  |
| pages/api/trivia/pvp/join.js | 8 | F | OK |  |
| pages/api/trivia/pvp/quote.js | 9 | F | OK |  |
| pages/api/trivia/pvp/ratings.js | 240 | H | OK |  |
| pages/api/trivia/pvp/resume.js | 8 | F | OK |  |
| pages/api/trivia/pvp/rivalries.js | 108 | H | OK |  |
| pages/api/trivia/pvp/status.js | 8 | F | OK |  |
| pages/api/trivia/quiz-feed.json.js | 27 | F | OK |  |
| pages/api/trivia/quiz-feed.xml.js | 25 | F | OK |  |
| pages/api/trivia/render-gto-panel.js | 446 | H | OK |  |
| pages/api/trivia/report-question.js | 120 | H | OK |  |
| pages/api/trivia/session-answer.js | 394 | H | OK |  |
| pages/api/trivia/session-paid-skip.js | 112 | F | OK |  |
| pages/api/trivia/session-review.js | 142 | H | OK |  |
| pages/api/trivia/session-start.js | 1206 | H | OK |  |
| pages/api/trivia/session-submit.js | 1028 | H | OK |  |
| pages/api/trivia/streak-freeze.js | 213 | H | OK |  |
| pages/api/trivia/study-misses.js | 135 | H | OK |  |
| pages/api/trivia/submit.js | 21 | F | OK |  |
| pages/api/trivia/tournament-enter.js | 22 | F | OK |  |
| pages/api/trivia/tournament-lifecycle.js | 1139 | H | OK |  |
| pages/api/trivia/tournament-round-questions.js | 20 | F | OK |  |
| pages/api/trivia/tournament-submit-round.js | 21 | F | OK |  |
| pages/api/user/get-header-stats.js | 193 | F | OK |  |
| pages/api/user/profile.js | 107 | F | OK |  |
| pages/api/venues/[...slug].js | 503 | H | LOW | review reward of 50 paid through the legacy balance function, outside the v2 caps, no reference id |
| pages/api/video-library/catalog.js | 160 | F | OK |  |
| pages/api/video-library/channel-follow.js | 42 | F | OK |  |
| pages/api/video-library/channels.js | 17 | F | OK |  |
| pages/api/video-library/client-error.js | 36 | F | OK |  |
| pages/api/video-library/discovery.js | 152 | F | OK |  |
| pages/api/video-library/live.js | 36 | F | OK |  |
| pages/api/video-library/study-list.js | 173 | H | OK |  |
| pages/api/video-library/study-status.js | 25 | F | OK |  |
| pages/api/video-library/watch-progress.js | 95 | F | OK |  |
| pages/api/video-rights/moderation.js | 56 | F | OK |  |
| pages/api/video-rights/portal.js | 103 | H | OK |  |
| pages/api/video/analyze.js | 302 | F | FIXED | Medium: shared analysis row writable by any signed-in caller |
| pages/api/video/tag.js | 246 | F | LOW | cron secret compared with !== |
| pages/api/video/transcode-status.js | 55 | F | OK |  |
| pages/api/video/transcode.js | 79 | F | OK |  |
| pages/api/vip/check-status.js | 199 | F | OK |  |
| pages/api/webhooks/resend.js | 268 | F | OK |  |
| pages/api/webhooks/twilio-inbound.js | 108 | F | OK |  |
| pages/api/webhooks/twilio-status.js | 52 | F | OK |  |
| pages/api/youtube/report-embed-failure.js | 301 | F | OK |  |
