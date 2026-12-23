# The $20 VIP Renewal Is Proven Before It Runs

Date: 2026-12-22. Branch: agent/cw-vip/renewal-proof.

## Why

Production holds 21 monthly VIP subscriptions, all sold on the $1 first month
between 2026-12-11 and 2026-12-22, and `vip_renewal_promo_awards` holds no
rows: the $20 renewal has never run. The first one is due 2027-01-11 21:30 UTC.
The whole path was traced and then driven end to end before a member's card is.

## What Was Wrong

1. **A member in good standing lost VIP for about an hour on every renewal.**
   Stripe moves a renewing subscription to its next month, keeps the invoice as
   a draft for about an hour, then charges. The webhook (correctly) does not
   project a month that is not paid, so `profiles.vip_expires_at` stayed at the
   boundary that had just passed and every gate that reads
   `is_vip AND vip_expires_at > now()` (time banks, rabbit hunts, throwables,
   the feature gate, the header) dropped the member. The hourly `vip-lapse`
   cron then cleared `is_vip` too. VIP came back when the charge succeeded.
2. **A paid renewal's 20 promo chips could stay owed for good.** When the
   Midway Union promo fund is short the award row is `failed`; during a break
   it is `frozen`; with no Midway Union club it is `no_union_club`. Only
   Stripe's webhook retries (three days) tried again, and `no_union_club` is
   accepted as settled, so nothing retried it at all.

## What Changed

- `src/lib/store/vipRenewalCollectionHold.mjs` and the webhook
  (`pages/api/store/webhooks/stripe.js`): while a renewal invoice exists that
  Stripe has not yet tried to charge (`attempt_count` 0), the paid term is held
  open until two hours after the period boundary, written through the same
  projection function as every other Card VIP write. A failed attempt revokes
  it at once, a paid charge projects the real month over it, and a hold that
  is followed by nothing lapses by itself. A hold pays no chips and no
  Diamonds. No database object changed.
- `src/lib/store/vipRenewalChipRedrive.mjs` and the daily
  `pages/api/cron/vip-stipend.js`: every renewal row still owed its chips is
  retried through `fn_sp_vip_renewal_promo_award`, which pays an invoice once.
  The run reports it as `stats.renewalChips`.

## What Was Proven (And Stays Proven)

`__tests__/helpers/vip-renewal-rulings.mjs`, run by
`__tests__/vip-paid-settlement.test.mjs` in the required PostgreSQL 17 step,
drives the real webhook with signed bodies against the function bodies
production runs (pinned by md5 of `prosrc`, read 2026-12-22):

- $1 signup: 25 chips, 500 Diamonds.
- Rollover before the charge: VIP stays on, nothing is paid, the lapse cron
  leaves the member alone.
- Failed charge (twice), `past_due` then `unpaid`: the subscription is not
  cancelled, VIP is off, nothing is paid, the member is told once.
- Recovery: VIP returns through the new month; 20 promo chips leave the Midway
  Union promo fund and 500 Diamonds are paid; five replays pay nothing more.
- Fund short: Diamonds paid, chips owed, one critical alert, the fund is never
  overdrawn; after a top-up the daily retry pays the 20 chips once and the
  alert closes.
- No Midway Union club: chips owed, then paid once the member has a club.

`__tests__/vip-renewal-keeps-its-promises.law.test.mjs` pins the pure hold
rule, the retry, and the wiring of all three.

## Not Changed Here

- Stripe itself was not read: only a sandbox account is connected. The retry
  schedule, and what Stripe does when retries run out, are dashboard settings.
- `invoice.upcoming` (the reminder before the first $20 charge) is handled but
  has never been received in production.
- A Link payment is keyed by the Link account's email, not the card. Stripe
  does not expose the card behind Link, so one card can pay a $1 month once
  directly and once through each Link account.
