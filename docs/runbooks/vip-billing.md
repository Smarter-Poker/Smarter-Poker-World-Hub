# VIP billing and recovery

## What to verify

A Stripe redirect proves the browser returned. A paid invoice proves payment only after the server checks the owner, customer, mode, recurring line, currency, charge, amount and term. A membership row alone cannot prove delivery. Use the private receipt and the award and wallet records.

| Symptom | Cause to check | Safe response and durable protection |
| --- | --- | --- |
| The member paid but still sees an offer | Earlier access and the first Card subscription are distinct. A reused card can also be denied after Checkout. | Compare the exact session and invoice. The server decides eligibility again and checks reviewed pricing. A saved-card warning allows choosing another payment method. Report a refund only when its amount, reason and cancellation match. |
| The member left Checkout | The return URL or the browser's request key was lost. | Use Find My VIP Checkout within 48 hours. Only the member's matching open, unexpired reservation can resume. For a completed session, open its receipt. An uncertain result warrants review before another purchase. |
| A paid member has only part of the bundle | The subscription projection can arrive before the invoice award. Phone or club eligibility can defer the chips. | Follow the receipt's phone or club action. Verify Again submits a single explicit recovery request for that invoice. Verify one month of coverage, 500 Diamonds and 25 promotional chips for the $1 signup. Keep a longer existing end date. Never stack the two terms. |
| An invoice appears twice, late or after a switch | Payment and subscription events can arrive in either order, with different event IDs. | Compare the paid recurring line to the current term. Check the invoice, charge, payment intent and subscription period in the service-only settlement record. Historical grants can predate that record. A $20 monthly renewal earns 20 promotional chips and 500 Diamonds once. A switch or an unpaid invoice cannot earn that reward. |
| Renewal failed or the displayed date changed | The provider may have another payment attempt or a scheduled cancellation. | Have the member check Manage VIP and the billing portal. Check the current subscription again before a change. Only an explicit same-plan resume restores scheduled billing. A preview is an estimate. |
| Counts disagree | The query window may be partial, a historical chip credit may lack usage data, or an award may lack a ledger posting. | Check the MFA-protected VIP Operations report, its coverage flags and the original records. A missing usage link cannot justify a second credit. Export aggregate data only. |

## Release and incident checks

1. Run `npm run test:marketplace` and the PostgreSQL 17 settlement and running-term tests in an isolated environment. Rehearse duplicate delivery, reordered events, denied access, interrupted transactions, refunds and plan changes there. Never point test payments at live wallets.
2. In the configured provider runtime run `node scripts/verify-vip-billing.mjs`. It reads configuration, webhook coverage, configured prices and coupons. Test mode requires an isolated database, test keys and `VIP_TEST_WEBHOOK_URL`. An inline price uses the server's catalog. An unprovisioned comeback coupon is verified at its first eligible checkout. This check creates nothing and cannot prove signature delivery.
3. Check the installed migration history and service privileges, the deployed revision at `/api/health`, the Stripe and Supabase dependencies at `/api/store/readiness`, and the private route authorization boundaries. Verify an observed payment against its receipt and the two independent ledgers. Record any missing live event separately.
4. If delivery failed, inspect the original event outcome and any reversal or pending provider operation first. Recover through the original signed delivery or the member's verified invoice action only when the missing result is established. Keep the original identity. Verify the committed state again before any further action. Never issue an independent wallet grant, repeat a charge, replay an installed migration or assume a code rollback reverses money.
5. If a release must be reversed, preserve the term journal and previously committed awards. Qualify a compatible source revision and use the protected publication route. Any database reversal needs its own reviewed migration and readback. Redact payment identifiers, card data, credentials and private receipt links from evidence.

Regression coverage lives in `vip-verified-signup-receipt`, `vip-paid-settlement`, `vip-one-first-month-per-card`, `vip-comeback-price`, `vip-member-history`, `vip-operations` and the marketplace webhook and membership execution suites.
