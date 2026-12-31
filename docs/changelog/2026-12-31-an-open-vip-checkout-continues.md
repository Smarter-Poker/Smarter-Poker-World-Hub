# An open VIP checkout continues; it is never a refusal

Dan: "Felted84 and other players are having issues with the VIP sign up, if they
'already had' free VIP and now want to sign up for $1 VIP." The player's own words:
"I click to do it, and I get a pop up 'you already have a VIP plan'."

**What happened**

- Free VIP was not the block. `vip_running_term_blocks_card_checkout` answered false
  for all 366 members on a free term or free week who had not taken the $1, and their
  emails were all confirmed. Checkout would have sold every one of them the $1 month.
- Felted84 opened Checkout at 3:05 PM in one browser, did not pay, and at 3:07 PM
  tapped Join VIP For $1 in another. Stripe keeps one Checkout open for about an hour
  and the server refuses a second, so eleven taps in five minutes were each answered
  "A VIP subscription checkout is already open for this account". He read that as
  "you already have VIP". He got in at 4:11 PM, the minute the old Checkout expired.
- On 2026-12-31, 18 of 32 VIP checkout starts ended that way. The same happened to a
  player who pressed back from Stripe and tapped Join again in the same browser.
- The way back existed ("Resume This Checkout"), but in a panel at the bottom of the
  page, under an error toast at the top.
- Separately, a free VIP member whose $1 answer had not loaded, or who still had an
  email to verify, was shown "You Are Already A VIP Member" and a Manage button.

**What changed** (`pages/hub/diamond-store.js`, display and navigation only)

- An already-open Checkout is no longer an error. The tap looks up the one open
  Checkout with the same strict server lookup as "Find My VIP Checkout" and, when it
  sells the plan and the amount just reviewed, goes straight back into it. No second
  Checkout is created, so the $1 card-testing limit is not spent. Any other answer
  scrolls to the recovery panel with a plain message.
- "You Are Already A VIP Member" is shown only on the server's known answer: Lifetime,
  a Card membership, or a $1 month already used.
- A real checkout failure now records its reason code, so the next report can be read
  from the funnel instead of rebuilt from timestamps.

No price, eligibility, checkout or receipt rule changed. Pinned by
`__tests__/an-open-vip-checkout-continues-it-is-never-a-refusal.law.test.mjs`.
