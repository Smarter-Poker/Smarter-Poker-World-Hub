# A Signup With No Email Keeps Its Invite (2026-12-25)

Some Facebook accounts share no email address (accounts made with a phone number,
or a player who unticks it). `/auth/callback` stops those players to ask for one.

## What A Player Met

- They typed an address, opened the link, and landed on the front page.
- Their club invite and the page they were headed for were gone.
- They were never asked Step 2: age, location, alias, avatar.
- A second press inside a minute printed the provider's raw rate limit text. One
  player pressed three times on December 25 and was refused each time.

Eight players finished through this door from December 20 to 25. None has an
invite on record or finished Step 2.

## Why

| Cause | Fix | Guard |
| --- | --- | --- |
| The callback returned to ask for the email before Step 2 was begun, and `begin` is what puts the referral, the destination and the owed step on the account | `holdSocialSignup` runs first; no link is sent until it is saved | law test, browser case |
| `updateUser({ email })` named no return address, so the link used the site root | `emailRedirectTo` is `/auth/callback?signup_profile=1` | law test, browser case |
| The server lets Step 2 begin only in an account's first ten minutes | An account with no email has never finished signing up, so it may always begin | law test |
| The World Hub sent a player who had left Step 2 to the phone offer: 4 of 18 verified a phone with no age on record | `hubFirstScreen` answers Step 2 first | law test, browser case |
| The browser kept saying Step 2 was owed for up to an hour after it was finished, so the Hub went on asking for an alias | `renewFinishedSignup` when it ends | law test |
| The provider's error text was shown as it came | `attachEmailError`, and a 60 second wait shown on the button | law test, browser case |

A test did cover this door. It read the source for `updateUser({ email })` and so
pinned the broken call. The new browser case opens the page, refuses the first
save, sends the address, then opens the link, and fails on the old code.

## Not Changed

Players who already came through keep their accounts as they are. The Poker Arena
asks for a date of birth on its own before anyone plays.
