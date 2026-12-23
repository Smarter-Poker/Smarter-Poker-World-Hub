# The signup error alert counted Facebook's missing email as an error

Alert 462842, 2026-12-23 02:17 UTC: "5 client-side signup/auth errors logged in the last 24h."
Read from production on 2026-12-23, about 04:25 UTC.

- All 5 rows were `oauth_no_email` ("facebook returned a session with no email address"): 4 new accounts, one of them counted twice.
- `pages/auth/callback.js` handles that case. It asks for an email and sends a confirmation link.
- 3 of the 4 accounts finished within 50 minutes. The fourth typed an address and never opened the link.
- Over 7 days, 9 accounts were asked and 6 finished.
- `profiles.email` is `''` for all 9, also for the 6 who finished, so the check reads the account and not the profile.

## Test

`__tests__/signup-funnel-alerts-go-to-the-store.law.test.mjs`: 4 of 11 fail on `f0c1408d`, 11 of 11 pass with the fix.
