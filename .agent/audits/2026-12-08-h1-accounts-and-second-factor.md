# Accounts And Second Factor Hardening (fixer H1), 2026-12-08

Branch `security/h1-accounts-and-second-factor-2026-12-08`. Source findings: private review lane 2
(F2.1, F2.3, F2.5, F2.9 hub half, F2.13). Nothing here is deployed or live-verified; every result
below is from local tests that execute the real handlers against a fake service client.

## F2.1 An email on an account is not proof of the mailbox

Cause. `/api/reddit/start-signup` creates accounts with `email_confirm: true` and no mail sent (an
owner product choice: instant sign-in). `/api/employee/link-by-email` then matched
`commander_staff.email` to the JWT's `user.email` and linked any role, owner and manager included.

Fix.
- `pages/api/employee/link-by-email.js`: reads the account's current address from Supabase Auth with
  the service role, requires `profiles.email_verified = true` (a trust column only the mailed signed
  link `/api/email/verify` sets), allows only `dealer, floor, brush, cashier, security, dualrate`
  (owner, manager and any unknown role answer 403 `claim_code_required`; the room's claim code is the
  path for those), fails closed on any unreadable record or missing service key, counts attempts with
  the durable limiter, and links in one conditional update (still unlinked, active, same address).
  The GET listing returns no matches to an unproven address and never lists a privileged position.
- `pages/api/reddit/start-signup.js`: instant sign-in is kept; the account is stamped
  `app_metadata: { signup_route: 'reddit_start', email_ownership: 'unproven' }`.

Left for other owners (email treated as identity or as "verified", file:line at origin/main 5cdf7d67):
- `src/lib/emailVerifiedGate.js:52,83` (uses `email_confirmed_at`), consumers
  `pages/api/store/create-checkout-session.js:1722`, `store/purchase-with-diamonds.js:299`,
  `store/purchase-vip-with-diamonds.js:202`, `store/vip-gifts.js:70`,
  `club-arena/marketplace-purchase.js:96`, `rewards/claim.js:348`,
  `src/lib/store/vipIntroEligibility.js:41-49`. A Reddit-route account passes all of them.
- Commander `pages/api/admin/pin-verify.js:44-53` and `src/lib/commander/adminAuth.js:35-48`
  (platform admin by `user.email` allowlist), `pages/api/waitlist/public-join.js:310`.
- `pages/api/email/verify.js` should clear `app_metadata.email_ownership` when it stamps
  `email_verified`, and `profiles.email_verified` is not reset when the Auth address changes
  (needs a trigger or a stored fingerprint of the verified address). Until then a verified account
  that changes its address keeps the flag; whether that is reachable depends on the project's
  "secure email change" setting, which is not in the repositories.

## F2.3 The text second factor followed a column a session could change

Cause. `resolveFactorPhone` read `profiles.phone` on every send; `/api/sms/verify-otp` wrote `phone`
for any bearer session with no second-factor check.

Fix.
- The factor is bound to its number: `user_mfa_factors.secret = 'sms:+1...'`, written when enrolment
  finishes (`mfa/verify.js`), on the first successful text challenge of an older factor
  (`mfa/challenge.js`), and when an authorized change moves it. `resolveFactorPhone` answers with
  the bound number whatever `profiles.phone` says.
- `verify-otp` decides before it looks at the new number's code. Two-factor on and a different
  number: needs `requireRecentMfa` (fresh `mfa_session` or trusted device) or `currentCode`, a code
  texted to the bound number by `/api/auth/mfa/send-code`. Verified number, no two-factor, different
  number: needs `currentCode` from a code sent to the current number. First verification: unchanged.
  Unreadable profile or factor: 503.

Database work this needs (not done here; no SQL was written):
1. NEW, High: `user_mfa_factors` grants INSERT, UPDATE, DELETE to `anon` and `authenticated` with
   own-row policies (`users_insert_own_mfa`, `users_update_own_mfa`, `users_delete_own_mfa`; snapshot
   lines 673925-674126, 758439-758440). A password-only session can delete its factor row, set
   `enabled = false`, replace `backup_codes` with a known hash, or rewrite `secret`. No browser code
   writes this table. Revoke the three writes and drop the three policies; until then the binding
   above is only as strong as that table.
2. Backfill enabled factors still carrying the bare marker:
   `secret = 'sms:' || profiles.phone` where `enabled`, `secret = 'sms'`, `phone_verified`, and
   phone matches `^\+1\d{10}$`.
3. Revoke `UPDATE(phone)` and `UPDATE(email)` on `profiles` from `authenticated`, or add both to
   `fn_guard_profile_trust_columns`. An unbound (pre-change) factor still follows `profiles.phone`.

## F2.5 Code limits reset when a code was replaced; 4-digit codes

Fix. Sends and checks are counted by `check_rate_limit_strict` (durable, never decremented):
5 codes an hour per number and per account for MFA; 5 per number and 8 per account for phone
verification; 10 checks per 15 minutes per account across codes on both paths. An exhausted row is
left to expire. An unreadable counter or an attempt increment that did not land is a 503. New MFA
codes are 6 digits (`pages/auth/mfa.js` and `TwoFactorAuthModal.js` read `codeLength`).

Not changed: phone verification codes stay 4 digits because `pages/hub/verify-phone.js:635` cuts
input to 4 for text and call, and that page is outside this lane. A send that the carrier refuses
still counts toward the hour (the counter cannot be decremented).

## F2.9 (hub half) Staff claim redeem

Fix in `pages/api/employee/claim.js`: 10 redeem attempts an hour per account through the durable
limiter, refusing when it cannot be read; the code is spent in one conditional update (unclaimed,
unexpired) before the conditional staff link (unlinked, active); code and staff venue must agree.
Code length and lifetime are set by Commander `pages/api/staff/generate-claim.js` (other lane).

## F2.13 Notices and re-authentication

A phone change and turning two-factor off email the account and text the old number
(`sendAccountSecurityNotice`, best effort after the change is saved). Not in this lane:
`pages/api/auth/reset-password.js` and `pages/api/auth/delete-account.js` (no current-password or
mailed-code step, no notice), and any email-change path.

## Verified

`node --experimental-vm-modules --test` on the four new files: all pass on this branch. Against the
origin/main copies of the routes (`API_ROUTE_VM_ROOT`), the restricted cases fail: F2.1 8 of 9,
F2.3 8 of 9, F2.5 7 of 8, F2.9 4 of 6.

## How this is kept from coming back

- `__tests__/staff-link-requires-a-mailbox-proven-email.test.mjs`
- `__tests__/second-factor-phone-change-needs-the-current-factor.test.mjs`
- `__tests__/sms-code-limits-survive-code-replacement.test.mjs`
- `__tests__/staff-claim-codes-lock-and-redeem-once.test.mjs`
All four are imported by `__tests__/_test-guards-exist.test.mjs` (CHECK 8) and need no packages.
Method for the next agent: after a fix, re-read every caller, confirm the fix is in the route that
decides, show the restricted test failing on the old file, then ask why the old code allowed it and
pin that cause, not the symptom.
