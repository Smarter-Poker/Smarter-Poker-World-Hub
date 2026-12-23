# vip-refund-cancel-race (alert 463068, 2026-12-23)

`StripeVipPaymentUnconfirmed`, critical, for a $1 first-month payment. The card had already been used for a first month on
another account, so the site refused the purchase (`vip_intro_card_reused`), refunded it and cancelled the subscription.

- 06:10:44Z: four Stripe events for the purchase were each refused at the same moment (Vercel runtime logs).
- 06:10:45Z: `invoice.payment_succeeded` completed. Three others failed on the cancel with Stripe's
  `resource_missing`, "No such subscription", and opened the alert.
- 06:10:46Z and 06:10:47Z: `customer.subscription.deleted` and `charge.refunded` were received and completed
  (`stripe_webhook_events`). No membership, reward or paid term was written for the invoice.

The refund is sent before the cancel, so every event that reached the cancel had already confirmed the refund.

## Two more failures on the same purchase and account (Vercel runtime logs)

- 07:10:21Z: a retry of the refunded purchase failed with "conflicts with its claimed Checkout Session". The member had
  started a second checkout at 06:11:46Z (paid 07:05:40Z), so the claim named the new purchase. An ended purchase that
  never entered the ledger is now finished when Stripe shows its payment unpaid or refunded in full. If the money was kept,
  it still fails.
- 06:12:07Z (twice) and 06:12:48Z: an unpaid first month answered 500 ("initial invoice is not paid yet"). An incomplete
  subscription with an open first invoice now waits; Stripe sends new events when it is paid or expires.

## Tests

`__tests__/vip-one-first-month-per-card.test.mjs`, run by `npm run test:marketplace`. Of the six new tests, two of the first
three fail on `origin/main`, and two of the last three fail on the first version of this branch. The others pin
what must still fail.

## After #4644 (merged 2026-12-23 08:45Z)

#4644 stops and closes the alert once a refused purchase is refunded and cancelled. The webhook failures underneath were
still on `main`, so this branch was merged with it and now keeps only those fixes. It uses #4644's alert closing.
