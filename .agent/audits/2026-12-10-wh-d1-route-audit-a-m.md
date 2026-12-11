# Route Audit WH-D1: pages/api Entries A Through M (2026-12-10)

Branch `wip/security-wh-d1-route-audit-a-m-2026-12-10`, from origin/main 7a16bb00.
Continuation of the 2026-12-08 security review, which read about 110 of roughly 900 route
files. Scope: every file under `pages/api/` whose top-level entry starts with a through m,
except `club-arena`, `commander` and `cron` (other lanes). 326 files.

Nothing here is deployed or live-verified. Every result below is from local tests that
execute the real handlers against stand-in clients.

## Coverage, Stated Plainly

The brief asked for every file to be read line by line. That was not achieved. The scope is
about 59,000 lines and it did not fit in one session.

| How it was read | Files | What that means |
|---|---|---|
| L: line by line | 201 | Every code line of the file was read. For most files the reading view had blank lines, comment-only lines, lone closing brackets, `console.*` lines, `reportApiError` lines and bare `try {` / `} catch` / `} else {` lines filtered out. So anything written only to a log line was not checked. |
| H: handler and data access | 56 | The handler entry, the sign-in check, every use of `req.body` / `req.query` / `req.headers`, and every `.from()` / `.rpc()` / `fetch()` line were read. Static content builders and helper bodies were not. Applies to most of `assistant/` (18), the static `ai/` answers (30), `datasets/`, `feeds/`, the five markdown routes, `gto/generate-scenario.js` and `messenger/bug-reports.js`. |
| W: wrapper and own check only | 69 | `admin/` (44) and the operator console `horses/` (25). Confirmed: the export goes through `withAdminSecondFactor` or `withOperatorRoute`, which options it passes, and, for admin routes exported with the default options, that the handler makes its own platform-admin or machine-secret check. The handler bodies were NOT read. |

Why W matters: `withAdminSecondFactor(handler)` with default options does not check the admin
role. On a GET it calls the handler directly; on a write it asks for a signed-in user with a
second-factor proof, and any player can enrol a second factor. The role check is therefore each
handler's own. All 34 default-wrapped admin files were checked for one (found in each; three
delegate it: `promo-campaign` to `pages/api/news/promo-campaign.js`, `venue-contributions` to
`contributionSession({ staff: true, mfa: true })`, `push-health-data` to the `42501` answer of
`fn_push_health_snapshot`). What those handlers do after the check was not read.

The 125 files marked H or W are the remaining unread surface of this scope. The highest-value
ones to read next: `admin/execute-sql.js`, `admin/trivia-*.js` (writes), `admin/users/delete-gdpr.js`,
`horses/mint.js`, `horses/economy-admin.js`, `horses/player-admin.js`, `horses/club-arena-admin.js`,
`assistant/leaks/detect.js`, `assistant/leaks/review.js`.

Not read at all, and relied on by routes in scope: `src/lib/growth/growthServer.mjs`,
`src/lib/bugReportInbox.mjs`, `src/lib/messengerWorkspace.mjs` (only `readMessengerMessages`
and `searchMessengerWorkspace` were read), `src/lib/home-games/rpcBridge.js` (read),
`src/lib/horses/hgOperator.js`, `src/lib/poker-near-me/opsReadAuth`.

Database: catalog reads only (function source and EXECUTE grants for
`fn_send_message_once`, `fn_messenger_message_page`, `fn_delete_user_gdpr`,
`get_tournament_reminder_delivery`). No user rows, no writes.

## Findings Fixed

### 1. High: a bearer token alone erased the account (`pages/api/account/delete-gdpr.js`)

Cause. `/api/auth/delete-account` has asked for fresh proof since 2026-12-08 (review finding
F2.13). This second route erases the same account (`fn_delete_user_gdpr`, then
`auth.admin.deleteUser`) and checked only the token and `confirm: true` (old lines 67-92). A
borrowed device or a copied token could anonymise the profile and remove the login.

Fix. `src/lib/accountClosureProof.mjs` (new) holds the rule `delete-account` applies: with an
enabled factor, `requireRecentMfa`; without one, a sign-in inside 15 minutes
(`recentSignIn`); an unreadable factor record is 503. The route calls it after `confirm` and
before the first RPC.

Callers traced. No page, component, Club Arena, Commander or worker code calls this route
(grep of all four repositories). Only `__tests__/gdpr-financial-refusal.test.mjs`, whose loader
gained a stub for the new import. `delete-account.js` itself is unchanged.

Test. `__tests__/account-erasure-needs-fresh-proof.test.mjs` (7 cases). Before: 4 fail
(old sign-in erases, unreadable token erases, factor without confirmation erases, unreadable
factor record erases). After: 7 pass.

What a user notices. Anyone using this route directly must have signed in within 15 minutes,
or confirmed their second factor, as on the settings page.

### 2. Medium: the AI venue routes published withheld home-listing details (`pages/api/ai/venues/index.js`, `pages/api/ai/venues/[id].js`)

Cause. Both read `poker_venues` with the service role and returned `address` and `phone` for
every row (old `index.js:35,76-77`, `[id].js:37,72-73`). `publicVenuePrivacy.mjs` withholds
those for an unverified self-registered listing on every other public venue surface (AGENTS.md:
"Any new public venue output must pass through it"). These two were missed.

Fix. Both select `source, data_quality` and pass each row through `redactPublicVenue` before
shaping the answer. Neither column is returned. Error answers no longer echo the database
message.

### 3. Medium: search text extended the PostgREST filter (`pages/api/ai/venues/index.js`, `pages/api/ai/series/index.js`, `pages/api/friends/index.js`, `pages/api/messenger/start-conversation.js`)

Cause. Caller text was placed inside `.or('...')`, which PostgREST parses. In the two anonymous
AI routes `?query=x,email.ilike.%25a%25` added a condition on a column the route never selects:
a yes/no oracle on private `poker_venues` columns (`email`, `claimed_by`). In
`/api/friends?action=status` the "account id" went into a service-role read of every account's
friendships (old lines 55-68); in `start-conversation` into the block lookup, whose errors are
treated as "not blocked" (old line 134, 151).

Fix. `src/lib/security/postgrestInput.mjs` (new): `searchTerm` keeps letters, digits, spaces,
apostrophes, hyphens and ampersands; `isUuid`. The AI routes build their filter from
`searchTerm`; the venue search no longer matches on `address` (it would say whether a withheld
address contains the text). `friends` and `start-conversation` answer 400 to anything that is
not an account id, before the filter is built. `POST /api/friends` also refuses a non-id and
a request to oneself.

Callers traced. `/api/ai/*`: `public/api/openapi.json`, `public/llms-full.txt`,
`src/lib/mcp/mcpServer.mjs` (links only). Friends status: `pages/hub/home-games/[slug].js`,
`pages/hub/venues/[id].js` (both send a profile id). Friend request: the same two pages.
`start-conversation`: messenger components, which send profile ids. No caller changed.

Tests. `__tests__/ai-venue-routes-withhold-unverified-listing-details.test.mjs` (7 cases;
before: 5 fail, after: 7 pass; one of the five is the "ordinary search" case, which fails
before only because the old filter also searched `address`).
`__tests__/support-mail-and-account-id-inputs-are-plain-values.test.mjs` cases 6 to 9.

What a user notices. An agent searching venues by a street name no longer gets a match on the
address column. Punctuation in a search is treated as a space.

### 4. Medium: caller markup reached the support inbox (`pages/api/live-help/report-bug.js`, `src/lib/emailService.js`, `pages/api/live-help/create-ticket.js`)

Cause. `report-bug` answers signed-out callers and mails support. `priority` went into the
email HTML and subject as sent (old lines 118, 142), and a non-string value threw after the
report was stored. `sendTicketNotification` placed subject, description, display name and
priority in its HTML unescaped.

Fix. `report-bug`: subject (200), description (5000), page (300) and user agent (300) are typed
and bounded; priority is `low`, `medium` or `high`, else `medium`. `emailService`: every
interpolated value is escaped (`escapeHtml`), priority goes through `ticketPriority`.
`create-ticket` bounds the same fields.

Callers traced. `src/components/ui/ReportBugWidget.jsx` and
`src/components/training/academy/AcademySpotReport.jsx` send one of the three priorities.
`create-ticket` has no caller in the tree; `sendTicketStatusUpdate` has none either (escaped
for consistency).

Test. `__tests__/support-mail-and-account-id-inputs-are-plain-values.test.mjs` cases 1 to 5.
Before: cases 1 to 3 fail through `ROUTE_SOURCE_REF`. Case 5 (the ticket email) loads the
working tree; it was not run against the old `emailService.js`.

### 5. Low, fixed as a class (review F6.9): twelve more secrets compared with `===` / `!==`

`email/send-welcome.js:30`, `internal/cron-auth-probe.js:49`, `internal/login-bridge-probe.js:55`,
`kyc/webhook.js:54`, `messenger/dispatch-scheduled.js:44`, `admin/sms-diagnostics.js:43-44`,
`admin/auth-health-data.js:47`, `admin/daily-content.js:46`, `admin/pnm-search-gaps.js:18`,
`admin/video-editorial.js:14`, `admin/video-operations.js:24`, `admin/video-sources.js:29`
(old line numbers). All now use `authorizedAlert` (`src/lib/operationalAlerts.mjs`, imported,
not edited) or, for the two cron probes, `validateCronAuth` (`src/utils/cron-auth.js`), the
check the cron routes themselves make. An unset secret refuses everyone.

Behaviour notes. `authorizedAlert` trims both sides and accepts the bearer with or without the
`Bearer ` prefix. The two probes now also accept `x-cron-secret`, as every cron route does.

Callers traced. `scripts/openclaw-cron-dispatcher.py` sends `Authorization: Bearer` (unchanged).
Existing tests updated because they pinned the old line or stubbed imports by name:
`login-bridge-probe-relay.test.mjs`, `video-reel-candidate-phase5.test.mjs`,
`messenger-club-welcome.test.mjs`, `business-hub-guide-activity.test.mjs`.

Test. `__tests__/route-secrets-are-judged-in-constant-time.test.mjs` (25 cases; six routes are
executed, six admin routes are pinned at the source because their handlers need a provider
graph). Before: 12 fail. After: 25 pass.

## Confirmed, Not Fixed

- Hardcoded third-party key: `pages/api/messenger/gif-search.js:30` falls back to a GIPHY key
  written in the source when `GIPHY_API_KEY` is unset (the comment calls it a public beta SDK
  key). Not removed here: if the variable is not set in Vercel, removing the fallback turns GIF
  search off for every player, and this lane may not look at Vercel. To close it: confirm
  `GIPHY_API_KEY` is set in hub-vanguard (all environments), then make line 30
  `process.env.GIPHY_API_KEY || ''` (the handler already answers "not configured" on a 401) and
  rotate the old key at GIPHY.
- Anonymous LiveKit tokens: `live/token.js` and `live/preview-token.js` mint a subscribe-only
  token for any live stream to a signed-out caller (8 hours and 5 minutes). This is written as
  the product's guest-viewer rule, so it was not changed; the consequence is that a stream ban
  does not stop a banned person watching signed out. Product decision.
- `messenger/send-message.js:69`: a player may send `message_type: 'system'`, and
  `media_metadata` is stored as sent (8 KB). The database reader forces
  `accounting_verified: false` and strips the cashier and correction keys unless an invoice
  delivery row exists (read from `fn_messenger_message_page`), so a receipt cannot be forged.
  No messenger component styles `system` today. Low.
- `auth/ensure-profile.js:60,233-283,464`: the email used for the duplicate check and stored
  on a new profile comes from the request body, not the verified account, and a match updates
  the other profile's `last_login` (and `full_name` / `avatar_url` when empty). Reachable only
  for an account with no profile row (the signup trigger creates one). Low.
- Lookup errors that fail open: `messenger/start-conversation.js` treats an unreadable
  friendship as "friends" and an unreadable block list as "not blocked";
  `auth/mfa/check-trusted.js:86` answers `mfaEnabled: false` when the factor read fails (the
  server-side gates do not rely on it). Low.
- Error text returned to callers (`error.message` of a database or provider error):
  `live/*.js` (most 500 answers), `memory/dashboard.js`, `hendonmob/auto-sync*.js`,
  `health/header.js`, `avatar/edit-avatar.js` (also `error.response.data`),
  `live-help/send-message.js`. Low.
- No durable cost limit on signed-in model calls: `live-help/send-message.js`,
  `jarvis/dealer-reference.js`, `avatar/*.js` use the in-memory per-IP limiter only
  (`geeves/*` has durable per-account limits). Low.
- `mcp/index.js`: the SSE branch holds an anonymous connection open with a 15 second keepalive
  until the function times out. Low.
- `meta/complete-registration.js`: anonymous; forwards `email` and `eventId` from the body to
  the Meta Conversions API. Marketing data can be polluted. Low.
- `client-crash.js:127`: `userId` in the crash row comes from the body. Low.
- `geeves/conversations.js:53`: `limit` is not bounded. Low.
- `health/signup.js`: anonymous; returns signup counts, attribution and funnel figures. The
  file says this is intended ("read-only public health probe").
- `kyc/start.js:68`: `provider` comes from the body. The stub provider's webhook still needs
  `KYC_WEBHOOK_SECRET`. Low.
- `live/moderate.js:76`: the co-host invite code is compared with `===`. Low.

## Checked And Found Sound

Identity from the verified token, own rows only: `auth/*`, `bankroll/*`, `calls/*`,
`employee/*`, `geeves/*`, `gto/*`, `jarvis/*`, `kyc/status`, `live-help/*`, `messenger/*`,
`assistant/*` (H), `diamonds/spend`, `growth/*`, `home-games/*` (caller-scoped client).
Amount and recipient decided by the database, not the client: `diamonds/spend.js`
(`deduct_diamonds`, fixed amounts per source), `live/gift.js` (`send_stream_gift` run as the
player; receiver must be the stream's broadcaster), `messenger/receivables.js`,
`messenger/agent-statement.js`.
Signed machine callers: `deploy-monitor.js` (HMAC), `internal/commander-billing.js` and
`internal/commander-email.js` (relay ticket over the payload), `internal/horse-solver-v31.js`
(HMAC, nonce claim), `hendonmob/auto-sync-receive.js` (single-run token),
`internal/tournament-reminders.js` (the bearer is used as the database key;
`get_tournament_reminder_delivery` is EXECUTE for `service_role` only, read from the catalog),
`alerts/engine.js`, `internal/operational-alert.js`, `internal/alertmanager-page.js`.
Outbound fetches of caller URLs: `link-preview/index.js`, `link-preview/batch.js`,
`messenger/link-preview.js` all go through `assertPreviewUrl` / `fetchPreviewPage`.
Tombstones (410, no database client): 29 files, including `exec-sql.js`, `admin/exec-sql.js`,
all 13 `debug/*`, `emergency/create-sports-table.js`, both `god-mode/*`.
Redirect: `c/[code].js` sends only an `https://` URL returned by `fn_ad_click_redirect`.

## Verified

Node 22.23.5. Dependencies were installed once (`npm ci`) so the pre-push hook could run.

- `node --experimental-vm-modules --test` on the four new files: 7, 7, 9 and 25 pass.
- The same files with `ROUTE_SOURCE_REF=HEAD` before the commit: 4, 5, 5 and 12 fail.
- Existing tests that load a touched file, re-run and passing: `gdpr-financial-refusal` (33),
  `every-email-uses-the-pro-account` (8), `openclaw-workers-secret` (7),
  `login-bridge-probe-relay` (5), `messenger-club-welcome` (8), `business-hub-guide-activity`
  (13), `daily-content-dashboard` (5), `pnm-discovery-search-alerts-planner` (12),
  `video-enrichment-editorial-phase4` (7), `video-operations-phase10` (14),
  `seo-indexation-archive-cwv-20261205.law` (5), `video-reel-candidate-phase5` (8),
  `operator-console-visual-system` (9), `api-routes-exist` (4),
  `messenger-add-chips-suggestion` (3), `in-batches` (9), `messenger-send-live-safety` (8),
  `a-server-route-hands-a-stranger-no-private-field.law` (6), `aeo-ai-agent-api` (15),
  `tests/video-source-registry-phase3` (7).

- With dependencies installed: `admin-second-factor` (24), `internal-routes-need-a-real-credential`
  (12), `admin-routes-verify-the-second-factor.law` (8), `video-library-owner-panel` (7) pass.
- The repository pre-push hook passed on the pushed commit.

Not run or not verified: the full suite; a production build; `_test-guards-exist.test.mjs`
(it imports every guard, which is the full suite; the four new files are imported in it);
lint; any browser or live check.

## Deploy Prerequisites

None. No migration, no new environment variable. `CRON_SECRET`, `ADMIN_ROUTE_SECRET`,
`KYC_WEBHOOK_SECRET` are read exactly as before.

## How This Is Kept From Coming Back

The four test files above, imported by `__tests__/_test-guards-exist.test.mjs` (CHECK 8).
Method for the next agent: after a fix, re-read every caller, confirm the fix is in the route
that decides, show the restricted test failing on the old file, then ask why the old code
allowed it (here: a second route to the same irreversible action that the first fix did not
know about; a privacy rule applied surface by surface instead of at the read; text handed to a
parser as if it were a value; a secret compared like an ordinary string) and pin that cause.

## Per-File Coverage

Read: L = line by line, H = handler and data access, W = wrapper and own check only.
Verdict: ok, fixed, low (listed above, not changed), public (anonymous by design, no private
data found), wrapped (admin or operator wrapper confirmed, body unread), tombstone (410).

| File (pages/api/) | Read | Verdict |
|---|---|---|
| account/delete-gdpr.js | L | fixed |
| admin/academy-analytics.js | W | wrapped |
| admin/auth-health-data.js | W | fixed |
| admin/check-article-posts.js | W | wrapped |
| admin/check-auth-uuid.js | W | wrapped |
| admin/check-notification-actors.js | W | wrapped |
| admin/check-posts-schema.js | W | wrapped |
| admin/check-profiles-avatars.js | W | wrapped |
| admin/cron-health.js | W | wrapped |
| admin/daily-content.js | W | fixed |
| admin/diamond-liability.js | W | wrapped |
| admin/directory-hygiene.js | W | wrapped |
| admin/emergency-cleanup.js | W | wrapped |
| admin/exec-sql.js | L | ok |
| admin/execute-sql.js | W | wrapped |
| admin/health.js | W | wrapped |
| admin/inspect-pio-data.js | W | wrapped |
| admin/list-profiles.js | W | wrapped |
| admin/load-test.js | W | wrapped |
| admin/newsletter.js | W | wrapped |
| admin/pnm-search-gaps.js | W | fixed |
| admin/promo-campaign.js | L | ok |
| admin/purge-restricted-videos.js | W | wrapped |
| admin/push-health-data.js | L | ok |
| admin/recent-posts.js | W | wrapped |
| admin/scraper-health.js | W | wrapped |
| admin/security-audit.js | W | wrapped |
| admin/sms-diagnostics.js | W | fixed |
| admin/trivia-bootstrap-strategy.js | W | wrapped |
| admin/trivia-bootstrap.js | W | wrapped |
| admin/trivia-integrity.js | W | wrapped |
| admin/trivia-nightly-showup.js | W | wrapped |
| admin/trivia-operations.js | W | wrapped |
| admin/trivia-ops-watchdog.js | W | wrapped |
| admin/trivia-pool-curate.js | W | wrapped |
| admin/trivia-pool-status.js | W | wrapped |
| admin/trivia-preflight.js | W | wrapped |
| admin/trivia-question-reports.js | W | wrapped |
| admin/trivia-reports-workbench.js | W | wrapped |
| admin/users/delete-gdpr.js | W | wrapped |
| admin/venue-contributions.js | W | wrapped |
| admin/venue-integrity.js | W | wrapped |
| admin/venue-reports.js | W | wrapped |
| admin/verify-profile-schema.js | W | wrapped |
| admin/video-editorial.js | W | fixed |
| admin/video-native-studio.js | W | wrapped |
| admin/video-operations.js | W | fixed |
| admin/video-sources.js | W | fixed |
| ai/backlink-opportunities.js | H | public |
| ai/bankroll.js | H | public |
| ai/batch-solve.js | H | public |
| ai/club-arena.js | H | public |
| ai/commander.js | H | public |
| ai/comparisons.js | H | public |
| ai/corpus.js | H | public |
| ai/crawler-status.js | H | public |
| ai/facts.js | H | public |
| ai/freerolls.js | H | public |
| ai/freshness-ledger.js | H | public |
| ai/geo-directory.geojson.js | H | public |
| ai/home-games.js | H | public |
| ai/icm.js | H | public |
| ai/knowledge-graph.js | H | public |
| ai/lessons.js | H | public |
| ai/messenger.js | H | public |
| ai/odds.js | H | public |
| ai/poker-academy.js | H | public |
| ai/poker-brain.js | H | public |
| ai/preflop.js | H | public |
| ai/rag-chunks.js | H | public |
| ai/sandbox.js | H | public |
| ai/series/index.js | L | fixed |
| ai/social-reels.js | H | public |
| ai/solve-question.js | H | public |
| ai/terms.js | H | public |
| ai/toke-tracker.js | H | public |
| ai/training.js | H | public |
| ai/trivia.js | H | public |
| ai/venues/[id].js | L | fixed |
| ai/venues/index.js | L | fixed |
| ai/video-library.js | H | public |
| alerts/engine.js | L | ok |
| app-links/aasa.js | L | public |
| app-links/assetlinks.js | L | public |
| assistant/archetypes.js | L | public |
| assistant/coaching.js | L | ok |
| assistant/data-controls.js | H | ok |
| assistant/leaks/audit-jobs.js | H | ok |
| assistant/leaks/claim-live-fix.js | H | ok |
| assistant/leaks/detect.js | H | ok |
| assistant/leaks/drill-answer.js | H | ok |
| assistant/leaks/examples.js | H | ok |
| assistant/leaks/hand-audit.js | H | ok |
| assistant/leaks/index.js | H | ok |
| assistant/leaks/review.js | H | ok |
| assistant/maintenance-jobs.js | H | ok |
| assistant/retention-maintenance.js | H | ok |
| assistant/sandbox/analyze.js | L | tombstone |
| assistant/sandbox/sandbox-analytics.js | H | ok |
| assistant/sandbox/sandbox-quiz.js | H | ok |
| assistant/sandbox/sandbox-templates.js | H | ok |
| assistant/sandbox/weekly-spot.js | L | public |
| assistant/setup-database.js | L | tombstone |
| assistant/stats.js | H | ok |
| auth/commander-sso.js | L | ok |
| auth/delete-account.js | L | ok |
| auth/ensure-profile.js | L | low |
| auth/log-client-error.js | L | ok |
| auth/mfa/challenge.js | L | ok |
| auth/mfa/check-trusted.js | L | low |
| auth/mfa/disable.js | L | ok |
| auth/mfa/send-code.js | L | ok |
| auth/mfa/setup.js | L | ok |
| auth/mfa/verify.js | L | ok |
| auth/password-changed-notice.js | L | ok |
| auth/quick-signup.js | L | ok |
| auth/sessions/list.js | L | ok |
| auth/sessions/revoke.js | L | ok |
| auth/sessions/track.js | L | ok |
| auth/signup-email.js | L | ok |
| auth/signup-referral.js | L | ok |
| auth/update-metadata.js | L | ok |
| avatar/edit-avatar.js | L | low |
| avatar/generate-from-photo.js | L | ok |
| avatar/generate-from-text.js | L | ok |
| avatars.js | L | public |
| bankroll/export-pdf.js | L | ok |
| bankroll/export.js | L | ok |
| bankroll/fx-rates.js | L | public |
| bankroll/import-commander-session.js | L | ok |
| bankroll/linked-venues.js | L | ok |
| bankroll/projection.js | L | ok |
| bankroll/scan-dealer-document.js | L | ok |
| bankroll/scan-receipt.js | L | ok |
| bankroll/tax-packet.js | L | ok |
| bankroll/tax-report.js | L | ok |
| bankroll/venue-summary.js | L | ok |
| c/[code].js | L | ok |
| calendar/freerolls.ics.js | L | public |
| calls/cancel.js | L | ok |
| calls/create.js | L | ok |
| calls/pending.js | L | ok |
| check-access.js | L | ok |
| clawbot/status.js | L | ok |
| client-crash.js | L | low |
| compare-markdown.js | H | public |
| datasets/catalog.js | H | public |
| datasets/citation.js | H | public |
| datasets/notebook.js | H | public |
| debug/check-auth-uid.js | L | tombstone |
| debug/check-daniel-profile.js | L | tombstone |
| debug/check-friendship.js | L | tombstone |
| debug/check-messages.js | L | tombstone |
| debug/cleanup-synthetic-news.js | L | tombstone |
| debug/find-user.js | L | tombstone |
| debug/fix-conversation-access.js | L | tombstone |
| debug/fix-orphan.js | L | tombstone |
| debug/friend-requests.js | L | tombstone |
| debug/new-users.js | L | tombstone |
| debug/orphaned-users.js | L | tombstone |
| debug/test-grok-scenario.js | L | tombstone |
| debug/test-messaging.js | L | tombstone |
| deploy-autofix.js | L | tombstone |
| deploy-monitor.js | L | ok |
| deploy-status.js | L | tombstone |
| diamonds/spend.js | L | ok |
| digest/view.js | L | ok |
| discovery-markdown.js | H | public |
| email/send-verification.js | L | ok |
| email/send-welcome.js | L | fixed |
| email/verify.js | L | ok |
| emergency/create-sports-table.js | L | tombstone |
| employee/claim.js | L | ok |
| employee/downs.js | L | ok |
| employee/link-by-email.js | L | ok |
| employee/schedule.js | L | ok |
| employee/time-entries.js | L | ok |
| employee/venues.js | L | ok |
| exec-sql.js | L | ok |
| feeds/research.js | H | public |
| friends/index.js | L | fixed |
| games/[slug].js | L | public |
| geeves/analytics.js | L | ok |
| geeves/analyze-screenshot.js | L | ok |
| geeves/ask.js | L | ok |
| geeves/chat.js | L | ok |
| geeves/conversation/[id].js | L | ok |
| geeves/conversations.js | L | low |
| geeves/rate.js | L | ok |
| geeves/start-conversation.js | L | ok |
| glossary-markdown.js | H | public |
| god-mode/fetch-hand.js | L | tombstone |
| god-mode/submit-action.js | L | tombstone |
| growth/arena-referral.js | L | ok |
| growth/reddit-welcome.js | L | ok |
| gto/analyze-game.js | L | tombstone |
| gto/explain-hand.js | L | tombstone |
| gto/generate-adaptive.js | L | ok |
| gto/generate-alternate-lines.js | L | tombstone |
| gto/generate-batch.js | L | tombstone |
| gto/generate-scenario.js | H | ok |
| gto/get-weak-spots.js | L | ok |
| gto/gto-analysis.js | L | tombstone |
| gto/lobby-suggestions.js | L | ok |
| gto/render-analysis-card.js | L | tombstone |
| gto/session-recommendations.js | L | tombstone |
| health/header.js | L | low |
| health/index.js | L | ok |
| health/signup.js | L | low |
| hendonmob/auto-sync-receive.js | L | low |
| hendonmob/auto-sync.js | L | ok |
| hendonmob/sync.js | L | ok |
| home-games/groups/[id]/posts.js | L | ok |
| home-games/message-host.js | L | ok |
| home-games/reports.js | L | ok |
| home-games/roster.js | L | ok |
| home-games/seats/[reservationId]/change.js | L | ok |
| home-games/seats/[reservationId]/release.js | L | ok |
| home-games/seats/claim.js | L | ok |
| home-games/tables/[tableId]/seat-member.js | L | ok |
| home-games/tables/[tableId]/start.js | L | ok |
| home-games/tables/[tableId]/unseated.js | L | ok |
| home-games/tables/index.js | L | ok |
| horses/admin-reviews.js | W | wrapped |
| horses/analytics.js | W | wrapped |
| horses/anti-abuse.js | W | wrapped |
| horses/club-arena-admin.js | W | wrapped |
| horses/economy-admin.js | W | wrapped |
| horses/economy-stats.js | W | wrapped |
| horses/emergency-stops.js | W | wrapped |
| horses/engine-control.js | W | wrapped |
| horses/export-artifacts.js | W | wrapped |
| horses/fleet-admin.js | W | wrapped |
| horses/floor-admin.js | W | wrapped |
| horses/generate-avatars.js | W | wrapped |
| horses/grinder-stats.js | W | wrapped |
| horses/hg-appeals.js | L | ok |
| horses/hg-gdpr-erase.js | L | ok |
| horses/hg-onboarding-status.js | L | ok |
| horses/hg-reports.js | L | ok |
| horses/integrity-admin.js | W | wrapped |
| horses/merch-catalog-admin.js | W | wrapped |
| horses/mint.js | W | wrapped |
| horses/operator-admin.js | W | wrapped |
| horses/platform-admin.js | W | wrapped |
| horses/player-admin.js | W | wrapped |
| horses/printful-status.js | W | wrapped |
| horses/printful-webhook-setup.js | W | wrapped |
| horses/roster.js | W | wrapped |
| horses/stable-admin.js | W | wrapped |
| horses/tournament-admin.js | W | wrapped |
| horses/trigger-pipeline.js | W | wrapped |
| hub-tool-markdown.js | H | public |
| internal/alertmanager-page.js | L | ok |
| internal/commander-billing.js | L | ok |
| internal/commander-email.js | L | ok |
| internal/cron-auth-probe.js | L | fixed |
| internal/horse-solver-v31.js | L | ok |
| internal/login-bridge-probe.js | L | fixed |
| internal/operational-alert.js | L | ok |
| internal/pnm-integrity-refresh.js | L | ok |
| internal/tournament-reminders.js | L | ok |
| jarvis/bankroll-analysis.js | L | ok |
| jarvis/dealer-reference.js | L | ok |
| jarvis/leak-alert.js | L | ok |
| jarvis/training-session.js | L | tombstone |
| jarvis/user-insights.js | L | ok |
| kyc/start.js | L | low |
| kyc/status.js | L | ok |
| kyc/webhook.js | L | fixed |
| learn-markdown.js | H | public |
| link-preview/batch.js | L | ok |
| link-preview/index.js | L | ok |
| live-help/conversations.js | L | ok |
| live-help/create-ticket.js | L | fixed |
| live-help/get-conversation.js | L | ok |
| live-help/react.js | L | ok |
| live-help/report-bug.js | L | fixed |
| live-help/send-message.js | L | low |
| live-help/start-conversation.js | L | ok |
| live-help/track-analytics.js | L | ok |
| live/cleanup-stale.js | L | low |
| live/comment.js | L | ok |
| live/create-live-post.js | L | ok |
| live/end-stream.js | L | ok |
| live/gift.js | L | ok |
| live/gifts.js | L | public |
| live/heartbeat.js | L | ok |
| live/leave-stream.js | L | ok |
| live/moderate.js | L | low |
| live/preview-token.js | L | low |
| live/schedule.js | L | ok |
| live/share-stream-to-feed.js | L | ok |
| live/start-stream.js | L | ok |
| live/token.js | L | low |
| livekit/token.js | L | ok |
| mcp/index.js | L | low |
| memory/dashboard.js | L | low |
| memory/elo.js | L | tombstone |
| messenger/agent-statement.js | L | ok |
| messenger/block-user.js | L | ok |
| messenger/bug-reports.js | H | ok |
| messenger/continuity.js | L | ok |
| messenger/delete-conversation.js | L | ok |
| messenger/delete-message.js | L | ok |
| messenger/dispatch-scheduled.js | L | fixed |
| messenger/edit-message.js | L | ok |
| messenger/get-conversations.js | L | ok |
| messenger/get-messages.js | L | ok |
| messenger/gif-search.js | L | low |
| messenger/global-search.js | L | ok |
| messenger/insert-missed-call-notification.js | L | ok |
| messenger/link-preview.js | L | ok |
| messenger/mark-all-read.js | L | ok |
| messenger/mark-read.js | L | ok |
| messenger/notice-board.js | L | ok |
| messenger/react-message.js | L | ok |
| messenger/receivables.js | L | ok |
| messenger/request-action.js | L | ok |
| messenger/search-messages.js | L | ok |
| messenger/send-message.js | L | low |
| messenger/start-conversation.js | L | fixed |
| messenger/statements.js | L | ok |
| messenger/update-presence.js | L | ok |
| messenger/welcome-message.js | L | ok |
| meta/complete-registration.js | L | low |
