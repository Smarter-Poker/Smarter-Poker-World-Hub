# Every Promotion Passes One Gate

**Found (last 36 hours):** 29 of 58 welcome-back texts and 24 of 59 Day 0 emails went out at night; four senders never read the unsubscribe list; 111 of 113 welcome-back texts in a week went to players with no recorded yes to promotional texts; the Day 3, 7, 21 and 25 emails had never gone to anyone.

**Why:** each sender carried its own idea of the rules, or none. The one-a-day limit was shared from December 25, but the hour, the player's own choices and the footer were not.

**Now:** `src/lib/promoCampaigns/sendRules.mjs` holds the rules and `promoLimit.mjs` applies them to every promotional message:

- 9 AM to 8 PM Central for email, text and push. Outside it the answer is `held`: no receipt, the next hourly run asks again.
- Mute all, marketing off, email off, the unsubscribe link, Weekly Wire only, a snooze and a STOP reply are `blocked`: final, and not counted as a failure.
- A promotional text needs a recorded yes: the settings choice or the player survey. The terms ask for a separate opt-in, so signing up is not one. At most two a month.
- The mailing address, the player's own unsubscribe link and STOP are added when a sender forgot them.
- A choice that cannot be read holds the message and opens the store alert.

Receipts, verification codes, security mail and things a player asked for never pass through it.

**The new player emails** read only the newest 100 accounts, about six hours of sign-ups, and took "phone verified" from `user_metadata`, where nothing writes it. They now page back 31 days, ask the profile, send only the step due now, and stop at 50 a run.

**Also:** an admin broadcast keeps the same hours and takes each known player's day; the reload push looks at every unstamped offer and stamps only who was told; the bell and the phone alert are two results; the help assistant and the store FAQ state the promo chip rule; START no longer clears "mute all"; `distribute-promo` had no caller and is gone.

**Pinned by** `__tests__/every-promo-sender-passes-the-gate.law.test.mjs`, which names every file that can send a text or an email. A new one fails the build until it is given a reason.
