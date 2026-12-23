# vip-refund-cancel-race (alert 463068, 2026-12-23)

`StripeVipPaymentUnconfirmed`, critical, for a $1 first-month payment. The card had already been used for a first month on
another account, so the site refused the purchase (`vip_intro_card_reused`), refunded it and cancelled the subscription.

- 06:10:44Z: four Stripe events for the purchase were each refused at the same moment (Vercel runtime logs).
- 06:10:45Z: `invoice.payment_succeeded` completed. Three others failed on the cancel with Stripe's
  `resource_missing`, "No such subscription", and opened the alert.
- 06:10:46Z and 06:10:47Z: `customer.subscription.deleted` and `charge.refunded` were received and completed
  (`stripe_webhook_events`). No membership, reward or paid term was written for the invoice.

The refund is sent before the cancel, so every event that reached the cancel had already confirmed the refund.

Tests: `__tests__/vip-one-first-month-per-card.test.mjs`. The first two of the three new tests fail on the old handler.
