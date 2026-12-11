# 2026-12-11 Security lane X1: SMS pumping, Twilio retirement, per-app Supabase keys

## SMS pumping (toll fraud)
Every paid code (phone verification `/api/sms/send-otp`, second factor `sendMfaCode`)
now passes `src/lib/smsSendGuard.mjs` before any row is stored or money spent:
- destination: libphonenumber-js (max metadata) must call it valid, its region must be on
  `SMS_ALLOWED_COUNTRIES`, and its line type must be mobile / fixed / fixed-or-mobile / VoIP
  (premium rate, shared cost, toll free, UAN, pager, voicemail, personal redirect refused).
  +1 is read by region, so Caribbean NANP numbers are refused.
- durable counters (`check_rate_limit_strict`, never decremented): number 3/h and 8/day
  per purpose, account 5/h and 10/day, caller address (HMAC'd) 10/h and 20/day,
  platform-wide 60/h and 300/day (shared with Club Commander's verify-sms).
- an unreadable counter refuses (503).
- Prelude receives `signals.ip` (x-real-ip, never the client-supplied leftmost
  x-forwarded-for) and `signals.user_agent`.

Allowlist evidence (read-only aggregate, 2026-12-11): verified numbers 97 US/CA, 1 GR, 1 IT,
1 KR. Busiest send hour ever 13, busiest day 20.

## Twilio retired from code sends
send-otp, verify-otp and mfaSmsCode no longer reach Twilio (direct SMS, voice TwiML,
Twilio Verify, WhatsApp). `twilio` npm dependency removed (nothing imports it after
`/api/admin/health` stopped importing the vendored commander twilio module; the two unused
`src/lib/commander/{twilio,notifications}.js` shims are deleted). Twilio REST (fetch) alert
and notice texts remain live and are listed in the PR body.

## Per-app Supabase keys
`src/lib/supabaseSecretKey.js` prefers `SUPABASE_SECRET_KEY` (sb_secret_ only) and installs it
under `SUPABASE_SERVICE_ROLE_KEY` once per process (next.config.js for the build,
src/instrumentation.js at runtime), falling back to the legacy key.

Tests: `__tests__/sms-send-guard-refuses-pumping.test.mjs`,
`__tests__/supabase-secret-key-is-per-app.test.mjs`, plus updated SMS/MFA suites.
