# Route Audit WH-E2: Every Finding The 2026-12-10 World Hub Lanes Left Open (2026-12-10)

Branch `wip/security-wh-e2-remaining-lows-2026-12-10`, based on `main` at
`3b3a2cf1` (WH-A, WH-C, WH-D1 to WH-D7 and WH-RPC merged). Sources: the "Left",
"Confirmed, Not Fixed" and coverage-table Low rows of every
`.agent/audits/2026-12-10-wh-*.md`. Each item below was re-read on `3b3a2cf1`
before it was classified. Nothing here is deployed or live-verified; every
result comes from local tests that run the real handlers against stand-ins.

## The List (re-checked on main 3b3a2cf1)

States: **FIXED-HERE** (this branch), **FIXED-ON-MAIN** (a later lane closed it;
re-read and confirmed), **LEFT** (confirmed and not fixed, reason given),
**OTHER-LANE** (owned by WH-E1 or excluded from this lane).

| # | Sev | Source | Item | State |
|---|---|---|---|---|
| 1 | Low | D7 | `training/health.js` public, 8 count queries per hit, per-instance limiter only | FIXED-HERE |
| 2 | Low | D7 | `training/spot-drill.js` public provenance carries `machineId`, `pipelineCommit` | FIXED-HERE |
| 3 | Low | D7 | `training/get-question.js` caller picks `artifactId` / `holding` inside a scored attempt | FIXED-HERE for competitive deliveries; campaign case OTHER-LANE (WH-E1), see Left |
| 4 | Med | D7 | Training levels not gated on the server | OTHER-LANE (WH-E1) |
| 5 | Low | D7 | `poker/venues.js` UUID detail returns host `owner_id` | LEFT (product: Add Friend / Message Host) |
| 6 | Med | D5/D6/D7 | `club-arena/table-chat.js` `send` 500s on `table_state` | OTHER-LANE (WH-E1) |
| 7 | Low | A | `src/lib/clawbot.js` `verifyCronAuth` true when `NODE_ENV=development` | FIXED-HERE |
| 8 | Low | A | `PUT /api/social/pages/posts` and page post create store `media_urls` as sent | FIXED-HERE |
| 9 | Low | A | `seo/submit-indexing.js` accepts the service-role key as a bearer | FIXED-ON-MAIN (D2 merge) |
| 10 | Low | A | Vendored Commander layout reads the linked-venue lookup without a token | LEFT (vendor file: Commander CLAUDE.md 3.5 needs the upstream `commander-shared` PR first) |
| 11 | - | A | Rotation of the four disclosed credentials | LEFT (provider access; not code) |
| 12 | Low | A/D1/D3 | `messenger/gif-search.js` GIPHY fallback key | LEFT (removing it turns GIF search off unless `GIPHY_API_KEY` is set in Vercel; this lane may not look at Vercel) |
| 13 | Low | A | Google Maps key in a client static map URL | LEFT (browser key, public by construction) |
| 14 | Crit/Mod | C | `vitest`/`tinypool` (dev), 14 production Moderate advisories | LEFT (major upgrades or no fix published) |
| 15 | Low | D1 | Anonymous LiveKit viewer tokens (`live/token.js`, `live/preview-token.js`) | LEFT (written as the guest-viewer product rule) |
| 16 | Low | D1 | `messenger/send-message.js` accepts `message_type: 'system'` from a player | FIXED-HERE |
| 17 | Low | D1 | `messenger/send-message.js` stores `media_metadata` as sent (8 KB) | LEFT (the reader strips cashier/correction keys without a delivery row; club identity is rewritten from the database; nothing renders the rest as authority) |
| 18 | Low | D1 | `auth/ensure-profile.js` duplicate check and stored email come from the body | FIXED-HERE (also the inner 500 no longer returns `error.message`) |
| 19 | Low | D1 | `messenger/start-conversation.js` friendship / block lookups fail open | FIXED-ON-MAIN |
| 20 | Low | D1 | `auth/mfa/check-trusted.js` answers `mfaEnabled: false` on a read failure | OTHER-LANE (second-factor files excluded) |
| 21 | Low | D1 | Database/provider error text in `live/*`, `memory/dashboard`, `hendonmob/*`, `health/header`, `avatar/edit-avatar`, `live-help/send-message` | FIXED-ON-MAIN (pinned by `unknown-is-refused-and-identity-comes-from-the-token.test.mjs`) |
| 22 | Low | D1/D2 | No durable cost limit on signed-in model calls: `live-help/send-message`, `jarvis/dealer-reference`, `avatar/*` (3), `translate` | FIXED-HERE |
| 23 | Low | D1 | `mcp/index.js` SSE holds an anonymous connection until the function times out | FIXED-HERE |
| 24 | Low | D1 | `meta/complete-registration.js` (and `reddit/sign-up.js`, D2) anonymous, forward body `email` to the ad platforms | LEFT (see Left) |
| 25 | Low | D1 | `client-crash.js` `userId` from the body | FIXED-ON-MAIN (D3) |
| 26 | Low | D1 | `geeves/conversations.js` unbounded `limit` | FIXED-ON-MAIN |
| 27 | - | D1 | `health/signup.js` anonymous funnel figures | LEFT (the file states it is an intended public probe) |
| 28 | Low | D1 | `kyc/start.js` `provider` from the body | FIXED-ON-MAIN |
| 29 | Low | D1 | `live/moderate.js` co-host code compared with `===` | FIXED-ON-MAIN |
| 30 | Med | D2 | promo `max_uses` race, VIP shortening | FIXED-ON-MAIN (D4, WH-RPC) |
| 31 | Med | D2 | `promo/admin-promo-codes.js`, `store/fulfillment-operations.js` operator writes without second factor | FIXED-ON-MAIN (D4; `requireOperatorWriteSecondFactor`) |
| 32 | Med | D2 | social reward routes check account age, not mailbox proof | FIXED-ON-MAIN (D4) |
| 33 | Low | D2 | `venues/[...slug].js` legacy review reward | FIXED-ON-MAIN (D4) |
| 34 | Low | D2 | `public/live-games` whole rows | FIXED-ON-MAIN (D4) |
| 35 | Low | D2 | `video/tag.js`, `stripe-ensure.js`, `video/analyze.js` `===` secrets | FIXED-ON-MAIN (D4) |
| 36 | Low | D2/D4 | `promo/seed-premade.js`, `validate-promo-code.js` oracle, `validate-referral-code.js` referrer id, `redeem.js` diamonds phone rule, Commander promotions tab | OTHER-LANE (promo files excluded) |
| 37 | Low | D2 | `posts/delete.js` storage removal | FIXED-ON-MAIN (D4) |
| 38 | Low | D2 | `rewards/share.js` pays on the caller's word | LEFT (a share cannot be proved server-side; bounded by the award function's caps; product rule) |
| 39 | Low | D2 | `seo/referral-stats.js` anonymous in-memory counter; `store/readiness.js` public booleans | LEFT (no first-party row written; readiness booleans are public by design) |
| 40 | Low | D3 | `news/promo-campaign.js` `===` | FIXED-ON-MAIN (`authorizedAlert`) |
| 41 | Low | D3 | `admin/load-test.js` any URL; `admin/emergency-cleanup.js` | FIXED-ON-MAIN (D5) |
| 42 | Low | D3/D5 | Database error text returned to verified admins (`admin/video-*`, `daily-content`, `users/delete-gdpr`, `purge-restricted-videos`, `cron-health` outer 500, dev-only `check-*`) | LEFT (admin-only diagnostics behind the admin wrapper and second factor) |
| 43 | Low | D5 | `admin/cron-health.js` admits only `role === 'admin'` | LEFT (fails closed: refuses superadmin/god, grants nothing extra) |
| 44 | Low | D5 | `admin/scraper-health.js` falls back to the anon key | FIXED-HERE |
| 45 | Med | D5 | `fn_ca_fund_club` ignores `ca_mint_policy` | LEFT (database function; Club Arena repository writes this schema) |
| 46 | Low/Med | D5 | `club-arena-admin`, `floor-admin` serve treasuries with `clubs.read` | LEFT (role matrix decision) |
| 47 | Low | D5 | `fleet-admin.js` `set_policy`: database calls a change material that the preview did not, change applied and logged | LEFT (needs `fn_ca_fleet_set_policy` to refuse in its own transaction; database lane) |
| 48 | Low | D5 | `assistant/leaks/review.js` `training_arena` score without a drill token | LEFT (changes only the caller's own review schedule; never marked verified) |
| 49 | Low | D4 | `poker/live-games.js` POST no presence check | LEFT (fields typed and venue checked by D6; presence needs a location proof the product does not collect) |
| 50 | Low | D4/D6 | `poker/reviews.js` one counted vote per day, not one ever | LEFT (needs a `review_votes` unique key: schema) |
| 51 | Low | D4 | `training/academy/duel.js` create and rematch need no sign-in | LEFT (signed-out share-link game, pays nothing; product) |
| 52 | Low | D4 | `training/academy/lab-run.js` client practice scores | LEFT (by design per the catalog note; 0 diamonds) |
| 53 | Low | D4 | `training/custom-solve-queue.js` five-pending cap is count-then-insert | LEFT (needs a database constraint) |
| 54 | Low | D4 | `training/study-groups.js` signed-in list returns owner ids | FIXED-HERE (list and `study-groups/[groupId].js` detail) |
| 55 | Low | D4 | any signed-in account can list a study group's members | LEFT (the room page previews members before joining; usernames are the product) |
| 56 | Low | D4 | `training/tool-records.js` no cap on the number of records | LEFT (a count-then-insert cap is racy; needs a database constraint) |
| 57 | Low | D6 | `training/next-street.js` caller's `card` picks the next board card | LEFT (practice-only continuation, `countsTowardCompletion: false`) |
| 58 | Low | D6 | `poker/checkins.js` no presence proof | LEFT (pays nothing; product) |
| 59 | - | brief | Remaining GET routes without any rate limit | FIXED-HERE for 15 public reads; see Left for the rest |
| 60 | - | brief | Remaining caller text in PostgREST filter strings | Swept: none found unsanitized (see below) |

## Fixes

| Item | File | Cause | Fix |
|---|---|---|---|
| 1 | `pages/api/training/health.js` | Every hit ran eight reads (three over `solved_spots_gold`); the only bound was an in-memory per-instance limiter, so the database cost grew with callers and instances | The probe runs at most once per instance per 30 s (`PROBE_TTL_MS`); concurrent callers await the same in-flight probe. The answer keeps `timestamp` and adds `ageMs`. `Cache-Control: no-store` kept (the file says health answers stay live) |
| 2 | `pages/api/training/spot-drill.js`, `pages/hub/training/spot-trainer.js` | The public (signed-out) study answer copied the artifact's provenance whole | The public `spot.provenance` drops `machineId` and `pipelineCommit`. The canonical cached question keeps both (delivery checks read them). The page no longer shows the Machine tile or the Pipeline text |
| 3 | `pages/api/training/get-question.js` (one 12-line hunk, after the artifact/holding parse) | A rated, PvP blitz, daily-challenge, duel or match-code delivery accepted a caller-chosen solver spot and holding, both answer-revealed in Spot Lab and Solutions | Those deliveries answer 400 `TRAINING_SPOT_CHOICE_NOT_ALLOWED` when `artifactId` or `holding` is sent. No client sends either with those flags; the Solutions / Spot Lab "play this spot" link and the Flip Seat / multi-street inline loads send neither flag and are unchanged |
| 7 | `src/lib/clawbot.js` | `NODE_ENV === 'development'` returned true | Removed; the secret is required in every environment. Nothing imports the function today |
| 8 | `pages/api/social/pages/posts.js` | POST and PUT stored `media_urls` as sent | `mediaUrlsError`: absent/null, or a list of at most 10 non-empty strings of at most 2048 characters (the `create-post` rule); otherwise 400 before any write |
| 16 | `pages/api/messenger/send-message.js` | `'system'` was in the player allow-list | Removed; a player's `system` falls back to `text` like any other type a player may not choose. No client sends it |
| 18 | `pages/api/auth/ensure-profile.js` | The duplicate-email check, the update of the matched profile and the stored email used `req.body.email` | The email is the verified account's (`authUser.email`); a body `email` is ignored. The disposable-domain check reads the same. Inner 500 says "Profile could not be prepared" |
| 22 | `translate.js`, `live-help/send-message.js`, `jarvis/dealer-reference.js`, `avatar/edit-avatar.js`, `avatar/generate-from-photo.js`, `avatar/generate-from-text.js` | Only the in-memory per-instance limiter bounded billed model calls | `applyDurableRateLimit` (`check_rate_limit_strict`, the `geeves/*` pattern) after sign-in, before any model call: translate 20/min and 1000/day; live help and dealer reference 10/min and 200/day; the three avatar image routes share 3/min and 20/day. Fails closed (503) when the counter cannot be read |
| 23 | `pages/api/mcp/index.js` | The SSE branch sent one event then keepalives until the function timed out | The server ends the stream after `MCP_SSE_MAX_MS` (55 s); an MCP client reconnects. No limiter was added here: the file is imported natively by `the-pages-state-the-live-room-count.law.test.mjs` and `src/lib/apiRateLimit.js` cannot be loaded that way |
| 44 | `pages/api/admin/scraper-health.js` | With no service key the console read through the anon key | No anon fallback; the handler answers 503 "Scraper health is not configured" before building any client |
| 54 | `pages/api/training/study-groups.js`, `study-groups/[groupId].js` | Signed-in answers carried `owner_id` | Dropped from both; `owned` (unchanged) answers the only question the pages ask. No page reads `owner_id` |
| 59 | `public/live-games/nearby.js`, `public/venue/[id].js`, `public/venue/[id]/reviews.js`, `photos.js`, `posts.js`, `social/pages/schedule.js`, `ai/series/index.js`, `ai/venues/index.js`, `ai/venues/[id].js`, `news/source-boxes.js`, `news/leaderboard.js`, `games/[slug].js`, `poker/checkins/batch-counts.js`, `poker/venue-dedup.js`, `proxy.js` | Public reads (one an outbound fetch proxy) with no rate limit at all | `applyRateLimit(req, res, LIMITS.read)` (120/min per caller) as the handler's first statement |

What a user notices: nothing in normal use. A rated or competitive link carrying
a hand-picked spot gets a 400. A player typing message type `system` gets a
text message. Heavy model users meet a 429 after the caps above. A public read
past 120 a minute from one address gets a 429.

## Tests

New: `__tests__/remaining-route-lows-are-closed-wh-e2.test.mjs`, 45 cases, 45
pass. With `ROUTE_SOURCE_REF=HEAD` (the tree before this branch): 40 fail, 5
pass. The 38 restricted cases all fail; the 5 passing are legitimate-flow
cases; 2 legitimate cases fail on the old tree because they assert the new
shape (the account email drives the duplicate check; the minute and day cap
keys exist).

Added to existing files (both run by `npm run test:training:phase6-authority`
in `build-safety-gate.yml`):
- `__tests__/training-single-question-recovery-contract.test.mjs`: 7 cases
  (5 restricted competitive deliveries, 2 legitimate). 16 pass. With the
  previous `get-question.js`: the 5 restricted fail, the rest pass.
- `__tests__/training-spot-study-authority.test.mjs`: 1 case (public answer has
  no host or pipeline commit; the stored question keeps both). Fails on the
  previous `spot-drill.js`. 37 pass. The page source assertions for `Machine`
  and `Pipeline:` were replaced by assertions that the page no longer reads
  either field.

Stubs updated for the new imports or rule (no assertion weakened):
`toke-dealer-reference`, `bankroll-api-routes` (`applyDurableRateLimit`),
`ai-venue-routes-withhold-unverified-listing-details`,
`proxy-sandboxes-active-content`, `the-proxy-checks-every-redirect-hop`
(`applyRateLimit`), `horses-scraper-permission` (a stand-in service key value).

The new file is imported mid-file in `__tests__/_test-guards-exist.test.mjs`;
reachability checked with a script (every import resolves; the two training
files run through the phase6-authority script, `horses-scraper-permission`
through `build-safety-gate.yml`). The Phase 2 training inventory was
regenerated and `__tests__/training-surface-inventory.test.mjs` passes.

## Left

- **For WH-E1, item 3 in ordinary campaign attempts.** Every `get-question`
  delivery is a `campaign` attempt, so refusing `artifactId`/`holding` outright
  would break three live flows: the Solutions and Spot Lab "play this spot in
  the arena" links (`?artifactId=` on hand 1) and the Flip Seat / multi-street
  inline loads (`loadLinkedNodeInline`, which also preserves the holding). The
  correct rule is that a hand whose spot the caller named is practice-only
  (`practiceOnly: true`, no completion, no Diamonds), which changes the attempt
  and receipt contract in `trainingAttemptDelivery`, `gradingReceipt` and
  `record-question`, files WH-E1 owns now. This lane closed the competitive
  case only.
- **Items 24, 39 (ad-platform conversions).** Requiring a session would stop
  server-side conversions for email signups that have no session until the
  address is confirmed; that is a measurement decision. The pollution is
  bounded by the write limiter and changes no first-party data.
- **Public reads not limited here:** `og/*` card renderers (crawler traffic,
  CDN-cached, a per-address cap can refuse a social network's crawler) and
  `health/*` (one cheap read; monitors poll them). `mcp/index.js` see item 23.
- **Class seen, not changed:** 212 route files fall back to the anon key when
  the service key is unset. Under RLS that client can read less, not more, so
  it fails closed; changing the class is outside a contained fix.
- Every other LEFT row above, with its reason in the table.

## PostgREST Filter Sweep

Every `.or(`, `.filter(` and `.not(` in `pages/api` and `src/lib` built from a
template or concatenation (132 lines) was read. Caller text reaches a filter
string only after `searchTerm` (two variants), `escapeIlike`, a UUID test, an
ISO timestamp test, a base64url cursor decoder that re-validates both fields,
an allow-list, or a `[,()%]` strip (`club-arena/shop-purchases.js`, operator
search, no grammar characters survive). `video-library/catalog.js` keeps only
letters, digits, spaces, `_` and `-`. No unsanitized case was found.

## Not Run, Not Verified

- No production build, no full suite, `_test-guards-exist.test.mjs` not
  executed as a whole (shared container). No browser or live check.
- `scripts/test-article-reader.js` (named by the `proxy.js` header) was not run:
  it fetches live articles. The proxy change is one limiter line.
- `scripts/ci/test-reviewed-baseline-caller-access.py` needs a local
  PostgreSQL; not available.

## Deploy Prerequisites

None new. `check_rate_limit_strict(text, integer, integer)` already exists and
the service role executes it (read by WH-D6, used by `geeves/*`). No migration,
no new environment variable.
