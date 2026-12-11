# Remaining World Hub Review Findings (fixer W5H), 2026-12-09

Branch `security/w5h-remaining-hub-findings-2026-12-09`, from origin/main 4907c0e9.
Sources: private review F6.6 (messenger half), F6.9 (admin compares, cron query
stragglers), F2.11, the H3 audit's "new finding" (social pages owner view), the
SMS code ownership follow-up to Club Arena migration 20261208170409, and the W3H
audit's "Left" (pre-#3794 reddit-start accounts). Nothing here is deployed or
live-verified; every result is from local tests that execute the real handlers.

## 1. GET /api/social/pages gave anyone the owner view

Cause. GET is anonymous and returned whole rows (`select('*')`): `owner_id`, the
owner profile's `id`, and an `owner_id` some pages keep in `metadata`. And
`?owner_id=<any account id>` with no sign-in dropped the `is_public` and
home-game filters and, with `include_memberships=true`, read that account's
club memberships and its per-identity unread counts
(`fn_get_all_identity_unread_counts`). The owner view was granted from a query
parameter.

Fix (`pages/api/social/pages/index.js`). The viewer comes from the bearer token
(`optionalAuth`); a token that cannot be checked is no viewer. The owner view
(private and home-game pages, memberships, unread counts) needs `owner_id` to be
the verified caller. Every row returned to a non-owner drops `owner_id`,
`owner.id` and `metadata.owner_id`; every row carries `viewer_is_owner`.
Callers updated to send their token: `src/contexts/ActiveIdentityContext.jsx`
(three calls), `pages/hub/commander/profile/index.js`,
`pages/hub/social-media/index.js`, `pages/hub/user/[username].js`,
`pages/hub/social-pages/index.js` (Managed tab), `pages/hub/social-pages/[pageId].js`
and `[pageId]/manage.js` (which also read `viewer_is_owner`). Other readers
(`pages/club/[id].js`, `display`, `embed`, `venues/[id].js`, the social
components) never read a page's `owner_id` (traced by grep).
Test: `__tests__/social-pages-get-hides-the-owner-from-strangers.test.mjs`.

## 2. Messenger link preview checked host text only (F6.6)

`pages/api/messenger/link-preview.js` now uses `assertPreviewUrl` and
`fetchPreviewPage` from `src/lib/security/linkPreviewFetch.mjs` (#3797): shape,
DNS-resolved address check on the first URL and every redirect hop, three hops,
one 5 s deadline, HTML only, 1 MB cap. A refused URL or hop answers 400. Behaviour
change: a page over 1 MB gets no preview (it used to be cut at 500 KB and parsed).
Caller: `src/components/messenger/MessageBubble.js` (shows a preview only on success).
Test: `__tests__/messenger-link-preview-refuses-internal-addresses.test.mjs`.

## 3. Admin secret compares (F6.9)

`admin/load-test.js`, `admin/security-audit.js`, `admin/emergency-cleanup.js`
compared `Authorization` with `!==`. They now use `authorizedAlert`
(`src/lib/operationalAlerts.mjs`, timingSafeEqual), the helper W3H moved the cron
routes onto. Unset secret still refuses. Test:
`__tests__/admin-route-secrets-are-constant-time.test.mjs`.

## 4. Cron secret in the query string (F1.10)

Verified, no change needed: `src/utils/cron-auth.js` is header only and constant
time (H2), pinned by `__tests__/internal-routes-need-a-real-credential.test.mjs`.
A search of every file that reads CRON_SECRET, ADMIN_API_TOKEN, INTERNAL_API_KEY
or another `_SECRET` found no route taking a secret from `req.query` or
`searchParams`; the Open Claw dispatcher, `vercel.json` and workflows send no
`secret=`.

## 5. MFA signing secret fallback (F2.11)

`resolveMfaSigningSecret` (`src/lib/adminMfaProof.js`) now returns
MFA_SESSION_SECRET (16+ characters) or null; no SUPABASE_JWT_SECRET or
service-role fallback. The mints (`auth/mfa/challenge.js`, `check-trusted.js`)
and the verifiers (`src/lib/mfaGate.js`, `middleware.ts`,
`src/lib/adminSecondFactor.js`) all call it, so mint and verifier cannot
disagree. Unset: the mint answers 503 `mfa_not_configured` and sets no cookie,
mfaGate refuses with 503 (was 500). `__tests__/admin-second-factor.test.mjs`
pinned the fallback order; that case is updated in the same commit.
Test: `__tests__/mfa-signing-secret-has-no-fallback.test.mjs`.

DEPLOY PREREQUISITE. MFA_SESSION_SECRET must be set (16+ characters) in every
Vercel environment of hub-vanguard before this merges. If production runs on a
fallback today, every second-factor cookie becomes invalid at deploy (players
with a factor enter a code once more) and, if the variable is missing, every
second-factor step answers 503 until it is set. Not checked here (no provider
calls were authorized).

## 6. SMS codes belong to the account that asked

Club Arena 20261208170409 (installed, read from schema_migrations) added
`sms_otp_codes.user_id`. `/api/sms/send-otp` and `sendMfaCode` write it;
`/api/sms/verify-otp` and `checkSmsCode` match on phone AND user_id;
`checkSmsCode` with no account refuses (every caller passes one; traced
`auth/mfa/{verify,challenge,disable}.js`, `sms/verify-otp.js`). A row written
before deploy (user_id NULL) never matches: a code in flight at deploy (10 minute
life) must be requested again. Test fixtures in
`second-factor-phone-change-needs-the-current-factor.test.mjs` now carry the
user_id that send-otp writes. Test: `__tests__/sms-codes-belong-to-the-account-that-asked.test.mjs`.

## 7. Pre-#3794 reddit-start accounts (reviewed backfill, NOT run)

`scripts/security/reddit-start-unproven-email-backfill.mjs` prints SQL and never
connects. Selection (all must hold): `signup_exact_alias = true`,
`age_confirmed_18_plus = true` and `terms_accepted_at` present (both set only by
`emailSignupMetadata`), email confirmed, no `app_metadata.email_ownership`,
`profiles.email_verified` not true, not deleted. The apply statement refuses
unless the selection equals the reviewed dry-run count, before and after the
update. Dry run: `node scripts/security/reddit-start-unproven-email-backfill.mjs`.
Not executed: only catalog reads were authorized. Test:
`__tests__/reddit-start-unproven-email-backfill-selection.test.mjs`.

## Left

- Twenty-odd non-cron routes still compare CRON_SECRET with `===`
  (`pages/api/news/*` x13, `notifications/late-reg-cron.js`,
  `notifications/game-threshold-cron.js`, `internal/cron-auth-probe.js`,
  `internal/login-bridge-probe.js`, `kyc/webhook.js`, `admin/sms-diagnostics.js`,
  `src/lib/clawbot.js:196`, `src/lib/auth-middleware.js:93`). Header only, so not
  the query-string issue; same fix as item 3.
- `GET /api/social/pages` still takes the follower identity from `?user_id=`
  for `is_following`, which tells anyone whether an account follows a page.
- The single-page GET by id or slug returns a page with `is_public = false`.

## Method for the next agent

After each fix: trace every caller, run the real handler with
`__tests__/helpers/route-harness.mjs` or `api-route-vm.mjs`, show the restricted
case failing on origin/main (`ROUTE_SOURCE_REF=HEAD` before committing, or
`API_ROUTE_VM_ROOT` on a `git archive` copy), then ask why the old code allowed
it (here: a privilege granted from a query parameter, a check on host text, a
second key that quietly stood in for the first, a scratch row keyed on less than
its owner) and pin that cause.


## Held: F2.11 (MFA_SESSION_SECRET fallback)

Commit 01b9f384d6 is reverted on this branch and kept on `security/w5h-mfa-secret-no-fallback-HOLD-2026-12-09`. On 2026-12-09 the hub-vanguard Vercel project had no MFA_SESSION_SECRET in any environment (98 keys listed, names only), so shipping it would turn every second-factor step into 503. It ships once MFA_SESSION_SECRET (16+ characters) is set in production, preview and development.
