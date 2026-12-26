# VIP Money Events Reach An End (2026-12-25)

An audit of the paid VIP, Diamond and Commander payment path found nine ways a
payment event or an owed reward could stop half way with nobody told. No member
was unpaid when it was made: 41 of 41 paid subscriptions had their reward.

| # | What could happen | Why it broke | What holds it now |
| --- | --- | --- | --- |
| 1 | A refund, dispute or cancellation that failed for three days left no trace | The webhook deleted its own row on failure, and the critical page looked for a `failed` status nothing ever wrote | `fail_stripe_webhook_event` keeps the row: `retrying`, then `failed`, `deferred` in a break. The page and its end already read those |
| 2 | A Commander subscription refund failed on every delivery | Stripe does not copy subscription metadata to a charge, and only the event's own metadata was read | `commanderReversalEvent` asks the charge's invoice and hands the event to Commander |
| 3 | The daily retry of owed chips would be refused every day from March to November | It ran at a UTC hour, and 09:00 UTC is 4 AM in Chicago in summer, inside the break | 5:20 AM Chicago time, checked for winter and summer |
| 4 | Chips refused for chip dumping were never tried again, and the alert never ended | The retry left the refusal out, and only a payment closed the alert | The rule is asked again daily; a confirmed dump closes the alert; the alert names what is owed |
| 5 | A paid Diamond pack refused over a price mismatch paged nobody | The refusal was acknowledged as handled and filed as a warning | The critical paid-checkout alert; if it cannot be written the event fails |
| 6 | A returning member's $20 first month earned no chips, no cosmetic, and its Diamonds depended on the date | Only `subscription_cycle` counted as a $20 charge, and a cron paid the first month by calendar month | Every $20 charge settles through its invoice, once |
| 7 | After a partial refund or a dispute, the member's cancellation was refused | Every update re-proved the payment | A term already admitted is still updated; nothing is granted on it |
| 8 | A refunded Diamond pack left its alert open | The key was written by hand twice, `diamond:` and `diamonds:`, and a test pinned the wrong one | `paidCheckoutAlertKey` |
| 9 | Dispute alerts never closed, and a won chargeback kept its hold | Closing wrote a second open alert; a hold ended only if no money was ever withdrawn | The end of a dispute closes its alerts; `charge.dispute.funds_reinstated` ends the hold, a refund never does |

Not changed: prices, amounts, the chip dumping rule, and any stored row.

- `charge.dispute.funds_reinstated` is in `REQUIRED_EVENTS`. The daily VIP job
  now makes Stripe send every event on that list, after it has paid every
  reward. It used to need somebody to call `/api/store/webhooks/stripe-ensure`.
  A run that cannot confirm it fails, and the job's own failure alert says so.
- A first yearly payment is still not a renewal and earns no chips.
- Freezing a pack's base price in its quote needs `diamond_pack_decide`, which
  Club Arena owns.

Tests: `money-back-and-owed-rewards-finish.law.test.mjs`,
`marketplace-phase-7-webhook-claim-guard.test.mjs`, and on PostgreSQL 17
`vip-paid-settlement.test.mjs` (`vip-returning-member.mjs`,
`vip-renewal-rulings.mjs`).

Installed and read back byte for byte on 2026-12-25, before 11 PM Chicago:
20261226044502, 20261226044712 and 20261226044713. The first install of the
webhook change was refused whole and applied nothing: one message altered
`stripe_webhook_events` and also held a function naming `profiles`. The table
change is now its own file, and the live-table law covers VIP and Stripe files.
