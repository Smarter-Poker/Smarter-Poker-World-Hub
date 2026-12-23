# A Failed Diamond Purchase Says Why

Date: 2026-12-22. Branch: agent/cw-vip/checkout-failures.

## Why

Production held 26 Diamond purchases with status `failed` (17 people, first
2026-10-21, the newest closed 2026-12-23 04:11 UTC) and none of them said why.
They read as 26 broken card checkouts. They are not:

- All 26 carry a Stripe Checkout Session id and no PaymentIntent id.
- The only code that marks a session-linked purchase failed is the session
  expiry path (`handleCheckoutExpired` in the Stripe webhook, and the same
  close when `create-checkout-session` finds a stored session expired).
- `stripe_webhook_events` has recorded events since 2026-11-20. Of the 15 failed
  rows created since then, 13 have a `checkout.session.expired` event exactly
  24.000 hours after the row was created. The other two (2026-12-01) line up
  with the two expiry events Stripe delivered late on 2026-12-02 and 12-03.
- No row was closed by the "Stripe refused to open the session" path: that path
  only touches rows with no session id.

So all 26 are buyers who opened the Stripe page and did not pay within 24
hours. The status word was wrong for them, and the code never asked Stripe
whether a card had been tried, so a declined card and an untouched page were
indistinguishable. For the 26 old rows that question can no longer be answered
from our data (the webhook ignored `payment_intent.payment_failed` and kept no
payload); four of the recent rows have such an event inside their 24 hours
(one of them 36 seconds after the page was opened), which may or may not
belong to them, since VIP invoices raise the same event.

## What Changed

- `src/lib/store/purchaseFailure.mjs` (new) owns the reason. Categories:
  `abandoned` (no payment attempted, or the bank verification step left
  unfinished), `declined` (Stripe or the bank refused a payment; the code is
  Stripe's decline or error code), `our_error` (Stripe refused to open the
  session, or the stored session no longer exists). `failedPurchasePatch`
  throws without a category, a code and a message.
- `pages/api/store/webhooks/stripe.js`: before closing an expired Diamond
  checkout the webhook reads the session's PaymentIntent from Stripe and writes
  `metadata.failure` with the status. A database error or a transient Stripe
  error throws, so the event is retried instead of closing the row blind; a
  permanent Stripe refusal closes the row as an expiry and says the attempt
  could not be looked up.
  `checkout.session.async_payment_failed` is recorded as `declined`.
- `pages/api/store/create-checkout-session.js`: the two places that close a
  Diamond purchase record the reason (expired or missing stored session; Stripe
  refusing to create the session, with Stripe's error code). A purchase that is
  resumed moves its old reason to `metadata.failure_history`.
- Migration `20261223044611_a_failed_diamond_purchase_says_why.sql`, held in
  `__tests__/fixtures/` until it is installed (the shared-schema lineage check
  admits a file under `supabase/migrations/` only once production records it;
  after the install the same bytes move there with their entry in
  `supabase/history/installed-after-baseline.json`): backfills
  the 26 rows (`abandoned / checkout_session_expired`, `attempt_lookup:
  not_recorded`), adds CHECK `diamond_purchases_failed_has_reason`, and a
  trigger that gives a reasonless write a derived reason with source
  `db_guard`. It is safe to install before or after the deployment. No status,
  balance or ledger row changes.

The status stays `failed`. `create-checkout-session` resumes `pending` and
`failed` rows by that word, and the VIP reconciliation, order ledger and
economy stats read it; renaming it would have been a second change with its own
risks. Read `metadata.failure.category` to tell the three apart:

```sql
SELECT metadata -> 'failure' ->> 'category' AS category,
       metadata -> 'failure' ->> 'code'     AS code, count(*)
  FROM public.diamond_purchases WHERE status = 'failed' GROUP BY 1, 2;
```

## Guard

`__tests__/a-failed-purchase-says-why.law.test.mjs`: the patch builder refuses a
missing reason; every `.from('diamond_purchases')` insert, update or upsert
under `pages/api` and `src/lib` is scanned for a hand-written `'failed'`; both
routes are pinned to the helper; the migration's constraint is pinned and no
later migration may drop it.

## Not Done Here

- Lifetime VIP purchases (`vip_lifetime_purchases`) close expired sessions the
  same reasonless way. That table belongs to the VIP lanes.
- Apple Pay, Google Pay and Link on these sessions: reported to the owner, not
  built.
