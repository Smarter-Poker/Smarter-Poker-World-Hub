# Account Actions, Mailbox Proof And Shared Secrets (fixer W3H), 2026-12-08

Branch `security/w3h-account-actions-and-secret-compares-2026-12-08`, from origin/main fe2b516e.
Sources: private review F2.1 (consumers), F2.13, F2.5 (phone digits), F6.9. Nothing here is
deployed or live-verified; every result is from local tests that execute the real handlers.

## 1. Confirmed is not proven (F2.1 consumers)

Cause. `src/lib/emailVerifiedGate.js` treated Supabase Auth's `email_confirmed_at` as proof of
the mailbox. `/api/reddit/start-signup` confirms accounts with no mail sent, so those accounts
passed every gate that exists to prove the address.

Fix. `requireEmailVerifiedFor(supabase, user)` / `readMailboxProof`: confirmed AND (not marked
`app_metadata.email_ownership = 'unproven'` OR `profiles.email_verified = true`, which only the
mailed link `/api/email/verify` sets). The fast local-JWT user is checked against its Auth record.
Unreadable Auth record or profile: 503 `email_verification_unavailable`. Callers moved to it:
`store/create-checkout-session.js`, `store/purchase-with-diamonds.js`,
`store/purchase-vip-with-diamonds.js`, `store/vip-gifts.js`, `club-arena/marketplace-purchase.js`.
Same rule inlined in `src/lib/store/vipIntroEligibility.js` (the $1 first month and the comeback
price) and `rewards/claim.js` (age-gated social rewards).

Affected accounts: only accounts carrying `email_ownership: 'unproven'`, which since #3794 means
every account created by `/api/reddit/start-signup`. They keep instant sign-in and their bonus,
but card checkout, diamond purchases, VIP gifts, Club Arena marketplace buys, the intro price and
social rewards answer `email_not_verified` until they click the mailed link
(`/api/email/send-verification`). Ordinary signups, OAuth and invite flows are unchanged.
Left: Reddit-route accounts created BEFORE #3794 carry no marker and still pass; a one-off
backfill of `app_metadata.email_ownership = 'unproven'` for them (identify by
`user_metadata.signup_exact_alias` + `phone_prompt_dismissed_at` at creation, or the signup
source the route logs) is database work not done here.

## 2. Closing an account and changing a password (F2.13)

Delete (`pages/api/auth/delete-account.js`; callers: World Hub settings, Club Arena app, both
show `error` as is): with a second factor, the 5-minute step-up as before; without one, a
sign-in within 15 minutes (newest `amr` timestamp of the verified token,
`src/lib/recentSignIn.mjs`), else 403 `requiresReauth`. An unreadable factor record is 503, not
"no factor". After closing, the Auth address (read before the soft delete obfuscates it) is
mailed; a failed notice never blocks the closure.

Password: there is no `pages/api/auth/reset-password.js`; the only in-app change is the emailed
recovery flow (`/auth/reset-password`, reached from forgot-password and the settings button),
whose link is the proof, so no extra step was added. After `updateUser` succeeds the page calls
the new `POST /api/auth/password-changed-notice`, which mails the account's own Auth address
(never a request value), durably capped at 3 an hour. Left (project configuration, not in the
repos): Supabase Auth "Secure password change" and the "Password changed" email notification; a
session that calls Auth directly never reaches the notice route.

## 3. Phone verification code length (F2.5): NOT CHANGED, needs the SMS route

`pages/api/sms/send-otp.js:304` generates `crypto.randomInt(1000, 10000)` with no length setting,
and `src/components/gates/VerificationConsole.jsx:52,106-107` plus `pages/hub/verify-phone.js:635`
require exactly 4 for text and call. Needed, in this order: send-otp `randomInt(100000, 1000000)`
(verify-otp already accepts `^\d{4,6}$`), and the Prelude and Twilio Verify code length set to 6;
then the console accepts `^\d{6}$` (or `{4,6}` during the switch), `maxLength` 6 and copy
"6-Digit Code", and verify-phone slices to 6.

## 4. CORS (F6.9)

`src/lib/cors.js` allowed `https://<anything>-smarter-poker.vercel.app` (registrable by any Vercel
customer) and any localhost port in production, with credentials. Now: fixed smarter.poker origins,
`CORS_ALLOWED_ORIGINS`, exactly `VERCEL_URL` / `VERCEL_BRANCH_URL`, the two Club Arena native
webview origins (`capacitor://localhost`, `https://localhost`, as middleware.ts admits; the
Android app calls `/api/poker/notifications`), and localhost only outside production.

## 5. Shared secrets (F6.9)

Header only, constant time, unset secret refuses everyone: `venue-scraper/trigger.js` (dropped
`?key=`; its caller `.github/workflows/venue-scraper.yml` already sent the header),
`poker/gen-lobby-img.js` and `gen-lobby-bg.js` (`x-lobby-image-key`; no caller found), and seven
cron routes (`live-cleanup`, `live-reminders`, `transcode-videos`, `cleanup-orphan-uploads`,
`render-hand-clips`, `social-page-completion-nudge`, `signup-welcome-back`) through the existing
`authorizedAlert` in `src/lib/operationalAlerts.mjs`. Open Claw and Vercel cron send
`Authorization: Bearer`, unchanged.
Left (owned by open PR #3796): `src/utils/cron-auth.js` still accepts `?secret=` and compares with
`===`; it serves 24 cron routes.

## Verified

`node --experimental-vm-modules --test` on each new file passes here; the restricted cases fail
against origin/main copies (`API_ROUTE_VM_ROOT`): mailbox gates 5 of 11, delete-account 6 of 50
(the 6 new cases), CORS 8 of 15, shared secrets 6 of 12. The password notice route is new.

## How this is kept from coming back

`__tests__/store-gates-need-a-mailbox-proven-email.test.mjs`,
`__tests__/delete-account-closes-the-account.test.mjs` (new F2.13 cases),
`__tests__/password-change-tells-the-account-address.test.mjs`,
`__tests__/cors-allows-only-origins-we-own.test.mjs`,
`__tests__/shared-secrets-are-header-only-and-constant-time.test.mjs`, all imported by
`__tests__/_test-guards-exist.test.mjs` (CHECK 8).
Method for the next agent: after a fix, re-read every caller, confirm the fix is in the route that
decides, show the restricted test failing on the old file, then ask why the old code allowed it
(here: a flag that means "Auth confirmed" read as "mailbox proven"; a secret accepted where logs
record it) and pin that cause, not the symptom.
