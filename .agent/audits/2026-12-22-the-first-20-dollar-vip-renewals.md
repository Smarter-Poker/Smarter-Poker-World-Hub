# The First $20 VIP Renewals (2026-12-22)

Read-only audit of production (`kuklfnapbkmacvwxktbh`) and of the renewal code
path, ahead of the first renewals. Fixes are in the same pull request.

## Renewal dates (UTC), 21 active monthly subscriptions at $20

| Date | Renewals | Times |
| --- | --- | --- |
| 2027-01-11 | 1 | 21:30 |
| 2027-01-15 | 1 | 01:24 |
| 2027-01-18 | 3 | 01:51, 20:43, 22:42 |
| 2027-01-20 | 6 | 00:22, 01:59, 05:08, 08:03, 19:03, 21:31 |
| 2027-01-21 | 2 | 13:56 (set to cancel, will not renew), 16:17 |
| 2027-01-22 | 7 | 00:23, 01:07, 07:07, 08:35, 14:28, 15:56, 19:25 |
| 2027-01-23 | 1 | 04:30 |

Stripe charges about an hour after each time. Every row is `monthly`,
`price_usd` 20, `status` active, and its profile is VIP until the same instant.

## The path

- Events handled: `checkout.session.*`, `customer.subscription.created`,
  `.updated`, `.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`,
  `invoice.upcoming`, `charge.refunded`, `charge.dispute.*`. Production has
  received all of these since 2026-11-25 except `invoice.upcoming` and
  disputes.
- A renewal is told from the $1 invoice by `billing_reason`
  (`subscription_cycle` against `subscription_create`), the full price on the
  one non-prorated line (2000 or 1999 cents, equal to the Price), and the
  captured, unrefunded, undisputed charge (`vipPromoAwardFor`).
- `apply_vip_subscription_projection` writes the ledger row and the profile.
  `fn_sp_settle_vip_paid_invoice` checks owner, customer and period, calls
  `fn_sp_vip_renewal_promo_award`, and binds charge and payment intent to
  `vip_paid_invoice_terms` (one term per subscription period).
- `fn_sp_vip_renewal_promo_award` inserts one row per invoice, pays 500
  Diamonds under `vip_renewal_<invoice>`, and pays 20 chips with
  `fn_promo_disburse('union', Midway Union, 'player', ...)` under a fixed op id
  per invoice.
- `invoice.payment_failed` and a `past_due` or `unpaid` update project that
  status: the row stays, the profile loses the time this subscription wrote.
- Recovery is the ordinary paid path.

## Checked and correct

- The $1 coupon is `duration: once` and is verified before every checkout; a
  changed coupon stops the sale.
- The daily stipend cron does not pay a second 500 Diamonds to a monthly
  member: a subscription with a renewal row, or sold on the $1 month, is left
  to the invoice.
- Midway Union promo fund: 98,563.72 chips. 21 renewals need 420.
- All 21 members are in a Midway Union club the award can pay into, all 21
  have a distinct verified phone, and all 21 signup awards are granted.
- `vip_intro_card_fingerprints` holds one row per $1 signup (21): 12 card
  fingerprints, 7 hashed Link emails, 2 Cash App buyer ids. A second account
  paying with a recorded instrument is refunded and ended (three such refunds
  are in the 2026-12-20 audit).
- No platform freeze is recorded and no VIP financial alert is open.

## Wrong, and fixed

1. **The hour before the charge.** See the changelog entry. Why it broke: the
   projection function (migration `20261127171926`) was written for a webhook
   that projected the unpaid month and took it back on failure; #4386
   (`be69e175`, 2026-12-20) stopped projecting a month that is not paid and
   left nothing covering the wait. Its test asserted the expiry stayed at the boundary and
   never asked whether the member was still VIP.
2. **Owed renewal chips had no retry of their own.** Why: the renewal award
   copied the signup award's alerting but not its claim door
   (`fn_sp_vip_signup_promo_claim_chips`), and the webhook accepts
   `no_union_club` as settled.

## Could not be verified from here

- The live Stripe account (only the sandbox is connected): each
  subscription's Price and upcoming invoice, the retry schedule, and the
  setting for a subscription whose retries are exhausted. For Dan's ruling it
  must be "leave the subscription past due" (or "mark unpaid"), not "cancel".
- Whether the live webhook endpoint has `invoice.upcoming` enabled.
  `/api/store/webhooks/stripe-ensure` adds it.

## Open

- Three of the 21 members have no `vip_intro_confirmation` notification.
- The Link limit described in the changelog entry.
