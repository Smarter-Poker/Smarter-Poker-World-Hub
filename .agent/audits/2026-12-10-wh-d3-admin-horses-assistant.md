# Route Audit WH-D3: Admin, Horses Console, Assistant (2026-12-10)

Branch `wip/security-wh-d3-admin-horses-assistant-2026-12-10`, based on lane WH-D1's branch
(82fac9b6, PR #3830). Continuation of WH-D1, which could confirm only the wrapper on
`pages/api/admin` and `pages/api/horses`.

Nothing here is deployed or live-verified. Results are from local tests that run the real
route files and the real wrapper against stand-in clients.

## Coverage, Stated Plainly

The assignment was to read every line of 44 admin files, 25 horses files and 18 assistant
files (about 28,000 lines) plus the remaining handler-level files. That was not achieved in one
session. What was read:

| How it was read | Files | What that means |
|---|---|---|
| L: every code line, log lines included | 43 | Read in a view that dropped blank lines and comment-only lines and cut each line at 160 to 260 characters, so about a dozen very long lines (select lists, one-line handlers) were seen only up to the cut. |
| P: part of the file | 10 | The part named in the table below was read line by line; the rest was not. |
| S: spec and inner permission lines only | 17 | Horses console routes: the `spec` (methods, permission per method, limits) and every `hasPermission` / per-action permission line were read. Bodies not read. |
| H: handler level (unchanged from WH-D1) | 18 + others | `assistant/*`: identity source, inputs, data access and returned errors were re-traced for `leaks/detect.js` and `leaks/review.js`; no file in `assistant/` was read line by line. |

Still unread line by line: `admin/academy-analytics.js` (694 lines, only its access rule),
`admin/scraper-health.js`, most of `admin/trivia-pool-curate.js`, the prompt builders of the two
trivia bootstrap routes, 17 horses files, all of `assistant/`, `gto/generate-scenario.js`,
`messenger/bug-reports.js`, the static `ai/*` answers. Libraries the horses routes delegate to
(`src/lib/horses/emergencyStops.js`, `tournamentOperations.js`, `engineOperatorControl.js`,
`approvals.js`, `operatorAudit.js`) were read only at their permission lines.

Database: two catalog reads (source of `fn_push_health_snapshot`, to see which roles it admits).
No user rows, no writes.

## Findings Fixed

### 1. Medium (structural): the admin wrapper did not require the admin role (`src/lib/adminSecondFactor.js`)

Cause. `withAdminSecondFactor(handler)` defaulted `adminSession` to `'handler'` (old line 287):
a GET went straight to the handler, and a write needed only a signed-in account with a
second-factor proof, which any player can enrol. All 34 routes exported that way carry their own
check (confirmed by reading them: none was open), so this was not exploitable today. It was one
forgotten line away from being so on the next route.

Fix. The default is now `'always'`: the wrapper requires a verified platform admin (`is_admin`,
or role admin / superadmin / god) or a listed machine credential on every method, then the proof
on writes. Only the exact value `'handler'` opts out. Thirteen routes whose legitimate callers
are not platform admins say so on their export line and are pinned, with the check they rely on,
in the law test:

- `academy-analytics` (owner role and operator secrets), `execute-sql` (operators holding
  `sql.execute`), `scraper-health` (operators holding `console.read`), `promo-campaign`
  (delegates to `pages/api/news/promo-campaign.js`: cron secret, operator key, admin),
  `trivia-question-reports` (machine secret only);
- `trivia-integrity`, `trivia-nightly-showup`, `trivia-operations`, `trivia-ops-watchdog`,
  `trivia-pool-curate`, `trivia-pool-status`, `trivia-preflight`, `trivia-reports-workbench`
  (trivia operators, `trivia_operator_context_v1`).

`venue-contributions` did NOT need the opt-out: its staff roles are admin, superadmin and god
(`CONTRIBUTION_STAFF_ROLES`). `push-health-data` did not either: `fn_push_health_snapshot`
admits role admin or god (read from the catalog). `sms-diagnostics` now lists the cron secret as
a machine credential, because its handler admits exactly the cron secret or the admin secret.

Callers traced. Every `withAdminSecondFactor(` call in the repository (47 route files, all under
`pages/api/admin` and `pages/api/clawbot`). `withOperatorRoute` (horses) does not use this
option and already refuses a route whose permission is unknown. `middleware.ts` is unchanged.

Tests. `__tests__/admin-wrapper-requires-the-admin-role.law.test.mjs` (5 cases). It loads all 47
real route files with every import replaced by a recording stand-in and shows: a platform admin
read, an admin write with a proof and the admin route secret reach every handler; the cron
secret reaches the routes that list it; a non-admin reaches the 13 listed routes' own checks;
and on the other 34 a non-admin read, a non-admin write with a valid proof and an anonymous read
are refused by the wrapper with zero handler activity. Before (`ROUTE_SOURCE_ROOT` at 82fac9b6):
cases 1 and 3 fail. After: 5 pass. Existing pins updated because they named the old line:
`admin-second-factor.test.mjs` (the "reads pass untouched by default" case),
`academy-owner-insight-and-graduation-share.test.mjs`.

What an operator notices. Nothing for an admin. A signed-in non-admin calling an admin GET now
gets the wrapper's 403 instead of the handler's 403. Each admin request makes two more reads
(session, profile) before the handler.

### 2. Low: crash rows named whoever the body said (`pages/api/client-crash.js`, `src/lib/reportClientCrash.js`)

Cause. `user_id` on `client_crash_log` came from `body.userId` (old line 127), on an anonymous
route. Fix. The account is the one the bearer token proves, else none; the browser reporter now
sends the session token and no id (it never sent one before, so crash rows gain attribution).
Callers: `HubErrorBoundary.jsx`, `PageErrorBoundary.jsx`, `bankroll/reportReaderFailure.js`.

### 3. Low: lookups that failed open

- `messenger/start-conversation.js`: an unreadable block list counted as "not blocked" and an
  unreadable friendship as "friends" (old lines 139 and 173). Both now answer 503 and create
  nothing. Pin updated in `messenger-add-chips-suggestion.test.mjs`.
- `auth/mfa/check-trusted.js`: an unreadable factor row answered `mfaEnabled: false` (old line
  86). It now answers 503. `pages/auth/login.js` and `pages/hub/settings.js` both treat a
  non-200 as "do nothing", so login still proceeds on a database blip.

### 4. Low: contained input and comparison fixes

- `live/moderate.js`: the co-host invite code is compared with `constantTimeSecretEquals`
  (was `===`); a non-string code is never a match.
- `kyc/start.js`: `provider` must be persona, veriff, jumio, onfido or stub, else 400;
  `jurisdiction_country` is a trimmed string of at most 64 characters.
- `geeves/conversations.js`: `limit` is 1 to 50, default 10.

### 5. Low: database and provider error text returned to callers

`live/` (13 files), `memory/dashboard.js`, `hendonmob/auto-sync.js`, `hendonmob/auto-sync-receive.js`,
`health/header.js`, `avatar/edit-avatar.js`, `live-help/send-message.js`,
`gto/generate-scenario.js`, `kyc/start.js`: every 500 now carries a fixed sentence; the detail
stays in the server log (a `console.warn` was added where there was none). `live/moderate.js`
no longer returns LiveKit's error text as `kick_error`.

Test for 2 to 5. `__tests__/unknown-is-refused-and-identity-comes-from-the-token.test.mjs`
(9 cases). Before (`H2_SOURCE_ROOT` at 82fac9b6): 7 fail. After: 9 pass.

## Checked And Found Sound

- `admin/execute-sql.js`: one way in (session, `sql.execute`, proof re-verified for that user),
  mutations dry-run unless confirmed verbatim, every commit audited.
- `admin/users/delete-gdpr.js`: admin role, fresh step-up, reason and `confirm: true` before the
  first RPC.
- Trivia writes (`trivia-operations`, `trivia-reports-workbench`, `trivia-question-reports`):
  operator context from the database, second factor on writes, the database function decides
  and takes an idempotency key.
- `horses/mint.js`: `money.write`, operator second-factor rule, durable 20 per minute limit,
  single-operation caps, destination rule, caller idempotency key claimed by `fn_ca_mint`,
  maker-checker before the RPC.
- `horses/economy-admin.js`: reads plus three receipts; `sign_daily_close` needs `money.write`.
- `horses/floor-admin.js` writes: `fund_club` needs `money.write`, a UUID operation id and the
  approval gate; `decide_chip_request` takes amount and key from the stored request, not the body.
- `horses/player-admin.js` and `club-arena-admin.js` writes: per-action permission, audited.
- Every horses route that accepts POST with only a read permission in its `spec` checks the
  write permission per action inside (`emergency-stops`, `engine-control`, `tournament-admin`,
  `floor-admin`, `operator-admin`, `stable-admin`, `export-artifacts`, `economy-admin`).
- No `is_horse` exclusion was added or found in the parts read.

## Confirmed, Not Fixed

- `pages/api/news/promo-campaign.js:47,51`: the cron secret and operator key are compared with
  `===`. The file is in lane WH-A's directory. Low.
- `admin/load-test.js`: an authorised caller can aim 500 requests at any URL (`url` from the
  body). Reachable only with the admin route secret plus `ADMIN_API_TOKEN`. Low.
- `admin/video-*.js`, `admin/daily-content.js`, `admin/users/delete-gdpr.js`,
  `admin/purge-restricted-videos.js`, dev-only `admin/check-*.js`: database error text is
  returned, to verified admins only. Low.
- `admin/emergency-cleanup.js`: deletes every photo post of every content author when called
  with the admin route secret and `CLEANUP_SECRET`. One-time tool left in place. Low.
- `horses/floor-admin.js` `fund_club`: no single-operation cap in the route (the mint has one).
  Money rule, not changed.
- From WH-D1's list, unchanged: GIPHY fallback key, anonymous LiveKit viewer tokens,
  `messenger/send-message.js` system type, `auth/ensure-profile.js` body email, model-cost
  limits, `mcp/index.js` SSE, `meta/complete-registration.js`, `health/signup.js`.

## Verified

Node 22. Dependencies installed once with the shared lock.

- New: `admin-wrapper-requires-the-admin-role.law` 5 pass (before: 2 of 5 fail);
  `unknown-is-refused-and-identity-comes-from-the-token` 9 pass (before: 7 of 9 fail).
- 84 existing test files that mention a changed file were run one by one. 82 pass. Two fail and
  neither reads a file changed here: `promo-campaigns.test.mjs` case 13 (an email preview
  without `pt=`; not run on the base commit, so "already failing" is not proven) and
  `tests/load/test-leave-stream.js` (a load script that needs `.env.local`).

Not run or not verified: the full suite, `_test-guards-exist.test.mjs` as a whole, a production
build, lint, any browser or live check.

## Deploy Prerequisites

None. No migration and no new environment variable.

## Per-File Coverage (pages/api/)

| File | Read | Verdict |
|---|---|---|
| admin/execute-sql.js, users/delete-gdpr.js, emergency-cleanup.js, venue-contributions.js, newsletter.js, push-health-data.js, trivia-question-reports.js, diamond-liability.js, pnm-search-gaps.js, load-test.js, trivia-nightly-showup.js, directory-hygiene.js, video-editorial.js, sms-diagnostics.js, trivia-integrity.js, auth-health-data.js, video-operations.js, trivia-reports-workbench.js, trivia-preflight.js, video-sources.js, health.js, purge-restricted-videos.js, venue-reports.js, video-native-studio.js, daily-content.js, security-audit.js, trivia-ops-watchdog.js, trivia-pool-status.js, trivia-operations.js | L | ok (wrapper option changed where listed above) |
| admin/check-profiles-avatars.js, recent-posts.js, list-profiles.js, inspect-pio-data.js, check-posts-schema.js, check-article-posts.js, check-auth-uuid.js, check-notification-actors.js, verify-profile-schema.js | L | ok (404 in production, admin-only) |
| admin/venue-integrity.js | P (lines 1 to 289 of 296) | ok |
| admin/cron-health.js | P (handler, lines 100 to 242) | ok |
| admin/trivia-bootstrap.js | P (handler, lines 260 to 441) | ok |
| admin/trivia-bootstrap-strategy.js | P (handler, lines 180 to 325) | ok |
| admin/trivia-pool-curate.js | P (lines 1 to 152) | ok so far |
| admin/academy-analytics.js | P (access rule only) | unread |
| admin/scraper-health.js | P (access rule only) | unread |
| admin/promo-campaign.js, admin/exec-sql.js | L (WH-D1) | ok |
| horses/mint.js, economy-admin.js, emergency-stops.js, tournament-admin.js, engine-control.js | L | ok |
| horses/floor-admin.js | P (writes and dispatch, lines 570 to 797) | ok |
| horses/player-admin.js | P (writes and dispatch, lines 100 to 316 and 851 to 1190) | ok |
| horses/club-arena-admin.js | P (write, dispatch, user search) | ok |
| horses/admin-reviews.js, analytics.js, anti-abuse.js, economy-stats.js, export-artifacts.js, fleet-admin.js, generate-avatars.js, grinder-stats.js, integrity-admin.js, merch-catalog-admin.js, operator-admin.js, platform-admin.js, printful-status.js, printful-webhook-setup.js, roster.js, stable-admin.js, trigger-pipeline.js | S | unread |
| assistant/* (18) | H | unchanged from WH-D1 |
| client-crash.js, geeves/conversations.js, kyc/start.js, live/moderate.js, messenger/start-conversation.js, auth/mfa/check-trusted.js, live/*.js, memory/dashboard.js, hendonmob/auto-sync*.js, health/header.js, avatar/edit-avatar.js, live-help/send-message.js, gto/generate-scenario.js | changed lines and their context | fixed |
