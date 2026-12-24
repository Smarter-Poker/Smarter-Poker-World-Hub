# A refused and refunded VIP payment is not missing revenue

2026-12-24. The morning summary for December 23 said "Stripe gross charges ($24.00) differ from database revenue ($23.00) by $1.00".

## What happened

At 12:10 AM Central on December 23 a member who already held VIP paid the 1.00 first month again (invoice `in_1Upil0QMAlYoh8I4ZqJAqOBC`). The Stripe webhook refused the purchase, refunded the whole amount and cancelled the subscription, as it is built to. Stripe counts that charge in the day's gross. The database records no sale for it, which is right: nothing was sold.

The summary's Stripe check (added with the VIP and revenue report in #4619) compared Stripe's gross with the database's revenue and did not know a refused payment exists. The eleven VIP signups (11.00) and four diamond packs (12.00) the database recorded were all there. Nothing was lost and no webhook was missed.

## The fix

`stripeDailySummary` now reads each balance row with its charge or refund and names the charges that were refused: a charge given back in full by its own succeeded refund, stamped with one of the refusal reasons the webhook writes. Only those are left out of the comparison, and the summary line says how many and how much. A refund made after midnight is read from the charge. A charge whose refund cannot be read, an ordinary refund of a real sale, a partial or pending refund: all still counted, so a real difference is still reported.

The refusal reasons now live in one list, `src/lib/store/vipCompensatedRefundReasons.mjs`, read by the receipt check and by the summary.

## Proof

`__tests__/daily-digest.test.mjs`, "a VIP payment the webhook refused and refunded is not reported as missing revenue": December 23 as it happened raises nothing; a missed sale on the same day is still reported; six unproven cases are still reported. It fails on the old code.

Not proven yet: the December 24 summary on production. The Stripe account's live rows were not read for this change (the connected Stripe tool reaches the sandbox only); the cause is established from the alert store (rows 463068 and 463150) and the database's eleven VIP subscriptions for the day.
