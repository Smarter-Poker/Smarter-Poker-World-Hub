# VIP paid receipts, December 20, 2026

## Historical settlement verified at 15:31 UTC

Both players received 500 promotional Diamonds each through the authorized service. The production dry run returned 500 Diamonds and zero new chips per person, and rollback left both balances unchanged. The commit returned the same totals. Readback confirmed exactly one signup mint with a transaction record per account, both original posted credits, unchanged VIP expirations and two resolved financial alerts. A second comparison against Stripe found nine fulfilled bundles and three full refunds, with no missing awards.

The Stripe audit found twelve paid first-month invoices. Three had full refunds after payment-method reuse. Seven had active memberships and both exact grants. The owner extended the bundle to two older purchases, preserving their prior credits.

Slimmons purchased on December 11. A November 5 tournament credit already used the welcome award. BLACKBET purchased on December 15 and received 25 promo chips from the cashier four minutes later. Both signup receipts link to the original chip records. Neither account received a new chip grant or a second month. The settlement uses the existing signup mint key and rejects replay.

## Recurrence prevention

The return page inferred delivery from an active subscription. The revised receipt checks the invoice, owner and quantities. Deferred club grants now update both receipts. The renewal previously relied on a separate calendar stipend subject to multipliers. The invoice now uses the fixed amount with the same monthly journal key. The PostgreSQL tests cover rollback, concurrent requests, permission denial and replay.
