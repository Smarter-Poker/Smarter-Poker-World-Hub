# VIP Has No $10 Price (2026-12-25)

Ruling (Dan, 2026-12-25): "THERE IS NO $10 VIP PRICE." VIP by card is the $1
first month, once, for an account that never used it, then $20 a month.
Nothing else.

Follow-up ruling (Dan, 2026-12-25, 1:30 PM Chicago): "THEY PAY $20 OR DON'T
GET IT, THEY CAN QUIT ANYTIME THEY WANT, BUT WE AREN'T REDUCING THE PRICE
EVER." A returning or lapsed member is offered the regular $20 month and
nothing cheaper. Cancel anytime stays as it is.

On 2026-11-27, PR #3135 added a "comeback price": a card member who had
cancelled and stayed away 30 days was offered one $10 first month through a
second Stripe coupon (`sp-vip-comeback-month-10usd`). The owner did not order
it.

Nobody was ever charged $10. On 2026-12-25 the production ledger
`vip_comeback_redemptions` had 0 rows and there were 0 cancelled card
subscriptions, so no subscription carried the coupon or its metadata.

## Removed

- `src/lib/store/vipComebackOffer.mjs` and
  `src/lib/store/vipComebackEligibility.js`, with their test.
- Checkout: the $10 coupon, its eligibility decision, the `comebackCents`
  confirmation key, its refusals and its own checkout limit counters.
- Status route: the `comebackOffer` field and the decision behind it.
- Menu offer: the `comeback` state and its words. A member whose $1 month is
  used is answered `regular` ($20/Month). An ending paid term is followed by
  `intro`, `regular` or `unknown`. The contract is still version 1.
- Store, VIP wall, Manage page and preflop upsell: the "Welcome Back" card,
  the $10 plate, "Review Comeback Offer" and their labels.
- Webhook: the second ledger write, the "one comeback month" denial, the
  "offers combined" denial and the metadata key.
- Monthly stipend: the comeback skip and its ledger read.
- Plan switch and member billing: the comeback branch of the first-month lock.
- Daily digest: the "$10 comeback" note.
- `scripts/verify-vip-billing.mjs`: the comeback switch and coupon check.

The $1 first month, its limits and protections, the $20 price, yearly,
Lifetime and the stipend rules for the $1 month are unchanged.

## Not Changed Here

- The table `vip_comeback_redemptions` stays in the database. No code reads or
  writes it. Dropping it is a database migration of its own.
- The installed migration `20261127081342` and the schema manifest are history
  and stay as written.
- The Stripe coupon object and the `VIP_COMEBACK_OFFER_DISABLED` variable, if
  either exists, are outside this repository. Nothing reads them.

## Why It Broke

The $10 price was built as a sibling of the $1 first month: its own module,
decision, coupon, menu state and ledger. Every rule written for "the
discounted first month" became a rule about two prices, and no law said how
many first-month prices exist, so a second one passed every check.

## Guard

`__tests__/vip-has-no-ten-dollar-price.law.test.mjs` fails if the removed files
return, if `pages/`, `src/` or `scripts/` names the removed price or words a
$10 first month, if the menu resolver answers anything but `regular` for a
used $1 month, or if checkout creates or applies any coupon but the $1 one.
