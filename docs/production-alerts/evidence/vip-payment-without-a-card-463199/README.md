# Alert 463199: a VIP payment made without a card (2026-12-23)

Read between 14:13 and 14:25 UTC. Nothing in production was changed.

| Time (UTC) | What happened | Source |
| --- | --- | --- |
| 14:11:00 | The first payment attempt on the invoice failed | `stripe_webhook_events` `payment_intent.payment_failed` |
| 14:11:39 | The subscription became active; VIP runs to 2027-01-23 | `vip_subscriptions`, `profiles` |
| 14:11:40 to 14:11:55 | Five settlement calls refused: `Invalid VIP invoice identity or paid period` | Postgres log, code P0001 |
| 14:14 | No `vip_paid_invoice_terms` and no `vip_signup_promo_awards` row for the invoice | both tables |

**How the cause was found.** The refusal covers six checks. The webhook code (`hasCapturedVipPayment`) had already
required US dollars, a customer, a payment intent and a captured charge. The kind is `signup`, and the payment falls
inside the period. That leaves the charge ID, which had to start with `ch_`. Stripe gives payments made without a card
a `py_` ID, and subscription checkout does not limit the payment methods.

**Not read directly:** the charge ID itself. This session has no Stripe access.

**Proof.** `__tests__/vip-payments-made-without-a-card-settle.test.mjs` installs both functions from this repository's
migrations. The migration's version check accepts them, so they match production's bodies as read at 14:14. The test
reproduces the error, then settles and reverses a `py_` payment. Run here on PostgreSQL 16; CI uses 17.
