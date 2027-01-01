# A club member claims the daily check-in from World Hub

**What broke.** Reward terms version 4 (December 30, 2026) made a club member's daily
check-in something they claim. The claim was built in Club Arena only. World Hub kept
stamping the visit, paid nothing, and showed "Passport Stamped Today" with no mention of a
waiting reward. On December 30, 71 of the club members who visited World Hub went unclaimed.

**Why nothing caught it.** Every test asked whether a claim pays correctly. None asked what
a club member who only opens World Hub is told, and a visit that pays 0 is a valid answer to
the database, so no error was raised.

**The fix.** World Hub offers the claim itself, on every Hub page and on the Passport page.
It is Club Arena's own claim (`sp_daily_rewards_v1`, lane `arena`), called as the member with
the date and item on screen, so there is one receipt a day wherever it is pressed. A missed
day can be protected first. If the waiting reward cannot be read the visit is asked again; it
is never treated as done. The reward list no longer calls a club check-in automatic.

**What holds it.** `__tests__/a-club-member-claims-from-world-hub.law.test.mjs` runs the real
route, client and card. `scripts/ci/player-actions-live.mjs` calls the published route every
four hours, and `e2e/hub-live.spec.ts` taps Claim on the published page with the answers
given in the browser. The daily visitors-against-claims check is Club Arena's.
