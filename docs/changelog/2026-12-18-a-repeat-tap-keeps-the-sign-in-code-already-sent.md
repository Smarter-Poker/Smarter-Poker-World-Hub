# A Repeat Tap Keeps The Sign-In Code Already Sent

Date: 2026-12-18. Branch: claude/mfa-repeat-tap-already-sent.

## What Was Wrong

Asking twice for a sign-in text code answered 429 "Too many codes requested.
Try again in a few minutes", although the first code had just been texted and
still worked. Prelude refuses a second send seconds after the first, and
`sendMfaCode` passed that refusal on. The sign-in page then said no code could
be sent and switched to the backup code box. Each repeat also spent one of the
few sends allowed an hour. It dates from #3767 (2026-12-07), when sign-in codes moved
to Prelude. #4314 fixed the same fault for phone verification codes only.

## What Changed

- `recentCodeSend` (`src/lib/phoneVerification.mjs`) is the one check for a code
  still inside the 60 second resend interval. `/api/sms/send-otp` had its own
  copy and now uses this one; its answers are unchanged.
- `sendMfaCode` answers a repeat with `alreadySent`, the time left and the same
  challenge id. It asks nobody and spends no allowance. Two taps that race get
  the same answer. A code used up on wrong guesses does not count.
- `/api/auth/mfa/send-code` and `/api/auth/mfa/setup` pass that on. The sign-in
  page and the Settings two-factor window say the code was already sent and
  count down the server's time. Their resend timer was 30 seconds, half the
  server's interval, and is now 60.

No limit changed: the hourly caps per number and per account, the platform send
guard, five guesses per code and ten checks in 15 minutes all stand.

Pinned by `__tests__/a-repeat-tap-keeps-the-sign-in-code-already-sent.law.test.mjs`.
