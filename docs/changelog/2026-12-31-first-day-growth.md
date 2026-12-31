# First day: where players come from, chips links, and asking for reviews (2026-12-31)

Law: `__tests__/first-day-growth.law.test.mjs`.

## 1. A signup's source could be lost or wrong

- **What broke.** Some signups had no source and no landing page; others named our own menu or a sign-in screen as the source.
- **Why.** `recordFirstTouch` wrote to `localStorage` first and to its backup cookie second, in one `try`. An in-app browser that refuses storage threw on the first write, so the backup was never written. Our footer and tool links carry `utm_source=world_hub_...`/`hub_...` tags for page counts, and the recorder kept them like an ad's. Coming back from a Google, Apple or Facebook sign-in, the referrer is the sign-in screen.
- **Fix.** Each copy is kept on its own. Our own tags are dropped before anything reads them, and accounts that already carry one are read as direct. Sign-in screens are never a referrer.
- **Not done on purpose.** A signup with nothing recorded stays unknown. Falling back to the sign-up page's own address would have made ordinary logins look like campaign signups.

## 2. The scorecard called our own links "invites" and counted bonus farms as players

- **Why.** It grouped by referral code only, and it did not know about accounts refused the signup bonus as duplicates.
- **Fix.** `signup_scorecard` adds `channels` (ads, our own links, invited by a player, search, AI, social, email, other, not known) and `heldBack`. An inviter who is not a real player is our own link. `/admin` shows both.

## 3. Verification codes could not be matched to a player

- **Why.** `sms_otp_send_log.user_id` existed and was never filled in, so nobody could say who asked for a code and never got through.
- **Fix.** Every outcome is logged with the signed-in account. Still no phone number and no code.

## 4. Chips links opened a lobby where most games cost more than the chips

- **Why.** `/hub/take-a-seat` was built on 2026-12-26 for one door (phone verification). Every other door, including four database functions, the welcome-back text, email and push, and messages already sent, links to `/hub/club-arena/?welcome=chips`.
- **Fix.** One redirect on that address, in `next.config.js`. The page's own way out is the same address with `lobby=1`, which the rule leaves alone, so it cannot loop. Links that join a club or confirm an email are untouched.

## 5. Nobody was asked for a review, and nobody was told one was waiting

- **Why.** The form shipped with no invitation, and a review the language filter held sat in a queue with no notice.
- **Fix.** `fn_product_review_invite` chooses one product a player has really used; the Hub strip asks on at most three days, only when no seat, tournament, first game or cash out needs the player, and never again after a review. Results are never looked at and nothing is offered. A held review sends the owner one message and one push a day, linking to the queue, and the Reviews tab opens on that queue.
