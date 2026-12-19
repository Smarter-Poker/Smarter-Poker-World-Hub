# Twilio Carries Every Code Again; Prelude Is Removed

Date: 2026-12-19. Branch: agent/agy/fix/twilio-replaces-prelude.

## Why

Prelude was added on 2026-12-07 (#3764, #3767) while the Twilio account was
locked, and made the only code provider on 2026-12-11 (#3908). The owner topped
up the Twilio account on 2026-12-19; it reads `active` again and texts are being
delivered. Owner direction the same day: remove Prelude everywhere and make
Twilio fully active wherever texts are needed.

## What Changed

- Phone verification (`/api/sms/send-otp`, `/api/sms/verify-otp`): Twilio Verify
  (service `TWILIO_VERIFY_SERVICE_SID`, 4-digit codes) sends SMS and voice codes
  in the US and abroad and checks them. The pending row is marked
  `__TWILIO_VERIFY__`; the digits never touch our database. WhatsApp stays off
  unless `TWILIO_VERIFY_WHATSAPP_ENABLED=true` (needs a registered sender).
- Second-factor codes (`src/lib/mfaSmsCode.js`): a 6-digit code is generated
  here and texted from the platform's own Twilio number with the delivery
  callback, as before December 7. A current-number proof during a number change
  still checks a Verify-held code through Twilio Verify.
- `src/lib/phoneVerification.mjs`: `sendTwilioVerification`,
  `checkTwilioVerification`, `sendTwilioCodeText`, `twilioCredentials` (plain
  REST over fetch; no SDK). Prelude's client, marker and anti-fraud signal
  helper are deleted. `/api/admin/health` reports the Verify service instead of
  Prelude. `PRELUDE_API_KEY` leaves the Vercel environment baseline and the
  project once this is live.

Unchanged: the SMS pumping guard (countries, line types, durable per-number,
per-account, per-address and platform-wide caps), the 60-second repeat-tap rule,
five guesses per code, ten checks per 15 minutes, account binding of codes.

## Tests

`international-phone-verification`, both repeat-tap laws,
`sms-send-guard-refuses-pumping`, `sms-carrier-refused-numbers`,
`phone-verification-uptake`, `no-server-code-falls-back-to-the-anon-key` and the
shared SMS stack helper now drive Twilio fakes and assert no code path names the
retired provider.
