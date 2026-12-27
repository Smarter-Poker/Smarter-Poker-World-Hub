# VIP Money That Ends Late Still Ends (2026-12-26)

A second read of the paid VIP path, after `2026-12-25-vip-money-events-reach-an-end`,
asked what happens when the end comes late. No member is affected: no $20
renewal has fallen due yet. The first are due January 11.

| # | What could happen | Why it broke | What holds it now |
| --- | --- | --- | --- |
| 1 | A member who paid $20 while the promo fund was short, then cancelled, never got the 20 chips, and the alert could never close | The daily retry asked whether the subscription is active today, before it looked at the payment it already had on record | A renewal recorded with the charge that paid it is judged by that record. A new invoice still needs an active, matching subscription |
| 2 | A dispute event delivered after the dispute was won took back a Lifetime term or froze a Diamond pack, and opened alerts nothing would close | Stripe sends events in no fixed order, and the event's own copy of the dispute was believed | `currentStripeDispute` reads the dispute as it is now. An event of a dispute we won does what its closing does, for Commander too |
| 3 | The daily retry paid the chips, and the failed event with its critical page stayed open | Nothing on the event's row said which payment it was about | The row keeps the invoice. Paying it completes the row and closes the payment alert |
| 4 | A refund left "20 promo chips owed" open | Only a payment closed that alert | A refund closes it. A dispute does not, because it can be won |

A webhook delivery that dies without answering leaves its row on `processing`,
which no page read. Club Arena owns that scan and pages it after an hour.

Not changed: prices, amounts, who earns what, and any stored row.

A failed event names an invoice only when it was about that payment. A
cancellation that failed never does, so Stripe's next delivery is still acted on.

Tests: `money-back-and-owed-rewards-finish.law.test.mjs`,
`marketplace-phase-7-webhook-claim-guard.test.mjs`, and on PostgreSQL 17
`vip-paid-settlement.test.mjs` (`vip-renewal-rulings.mjs`), which runs the new
bodies through a cancelled member who is still owed, a refund and a dispute.
