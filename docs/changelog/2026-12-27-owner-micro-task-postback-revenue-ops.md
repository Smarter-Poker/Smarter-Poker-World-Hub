# Owner Micro Task postback health, reconciliation and revenue

Date: 2026-12-27

## What was missing

`/admin/micro-task-health` already showed catalog sync, the postback canary, and lifetime partner profit. It did not:

1. Notice when a partner's postbacks stopped relative to that partner's own recent rate, or when a start or missing-reward claim sat past the credit window with no payment.
2. Produce a monthly report the owner can match against a partner statement, or store the partner's reported total.
3. Break revenue, Diamonds, holds, reversals, margin and profit per active player down by offer.

Those gaps existed because the health page was built for catalog and lifetime P&L. Payment settlement, the canary and partner profit each landed as their own repair. Nobody owned the owner's daily money view.

## What now exists

- `/admin/micro-task-postback-health` reads `offerwall_ledger`, `offerwall_postback_inbox` and `offerwall_user_activity`.
- `/admin/micro-task-reconciliation` totals the Chicago month from the ledger and stores the partner's reported total in `offerwall_partner_statements`. The ledger is never rewritten.
- `/admin/micro-task-revenue` joins ledger rows to activity for the offer id.

The existing `micro-task-sync` job, on the daily sync and each light refresh, records operational alerts on `worldhub.offerwall-postback-health`. That is the same owner alert path as settlement refusals.

## Payment rules

Unchanged: $1 = 100 Diamonds, a single reward of 5,000 Diamonds or more is held 7 days, screen-out consolation stays capped at 500 a day. No postback is faked, replayed or deduped off.

## Hardening

`__tests__/owner-micro-task-ops-are-from-the-ledger.law.test.mjs` fails if the pages leave admin auth, if reconciliation writes the ledger, if a partner with no history is called silent, if a reversal is counted twice, or if the payment constants move.
