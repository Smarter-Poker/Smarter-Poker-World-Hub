# vip-refund-cancel-race (alert 463068, 2026-12-23)

`StripeVipPaymentUnconfirmed`, critical, for a $1 first month that had already been refused (card used on another account),
refunded and cancelled. Main fixes that alert: #4644 closes it, and #4688 (`fe47f37208`) stops the cancel race and the
retries that met a newer checkout. This branch once held the same two fixes; they were dropped on 2026-12-24 in favour
of main's.

## What this branch still fixes

The same member's next checkout, 06:12:07Z (twice) and 06:12:48Z (Vercel runtime logs): their card was declined, and the
webhook answered 500, "initial invoice is not paid yet". An incomplete subscription with an open first invoice is an
ordinary wait for payment. Stripe sends new events when it is paid or expires, so the event now finishes quietly. Nothing
is admitted, refunded, cancelled or recorded. Any other unpaid state still fails and is retried.

Test: "a first month whose card was declined waits for payment instead of failing" in
`__tests__/vip-one-first-month-per-card.test.mjs` (run by `npm run test:marketplace`). It fails on main's handler.
