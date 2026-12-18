# A Paid VIP Reward Is Never Silently Unpaid

Date: 2026-12-18. Branch: vip-paid-chips-retry-after-a-break.

## What Was Wrong

- An award that landed in an engine break (every three hours) answered `frozen`.
  The webhook logged it and told Stripe 200, so Stripe never sent the event
  again and the player's chips were never paid.
- The daily digest counted only the status `failed`. The signup award never
  writes that word, so Capalot's `existing_player` refusal was invisible.

## What Changed

- `src/lib/store/vipPromoAwards.mjs`: an award that could not finish yet
  (`frozen`, an error, a refused payout, a refused Diamond mint) throws. The
  webhook releases its claim and answers 500, and Stripe sends the event again.
  Every award is idempotent on the Stripe ids, so a resend pays nothing twice.
- `src/lib/store/vipPromoReconciliation.mjs`: the digest counts every paid
  reward that was not delivered, except a player who still has to verify a
  phone or join a club (the site already asks them to).

The database half (chips refused for beating a horse, and alerts for an unpaid
renewal) is Club Arena migration 20261218143127.

Pinned by `__tests__/a-paid-vip-reward-is-never-silently-unpaid.law.test.mjs`.
