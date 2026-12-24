# The Week Pass Is On Sale

Date: 2026-12-24. Branch: agent/cw-vip/week-pass-hub. Database half: Club Arena
#14287, migration `20261224143114`.

## What Was Wrong

The approved plan sells All-Access for 24 hours and for 7 days. Only the first
could be bought.

## Why

"A pass is 24 hours" was written into the screens, not only into the catalog: the
popup's labels and success text, one `PASS_HOURS` for every printed pass, and a
drift check that compared every pass with that one number.

## What Changed

- The gate's answer carries `passes.allAccessWeek`, read from
  `fn_premium_pass_catalog`. The popup offers it under the day passes; VIP stays the
  main button. When the catalog has no week row, there is no button.
- It is bought through the same `POST /api/gates/purchase-pass` and the same
  request-id rule, so trying again after a lost reply is the same purchase. The
  database writes the row as `daily_unlock_all`, so no gate changed.
- The success text uses the length in the server's receipt. The countdown reads in
  days and hours until the last day.
- The VIP wall lists both All-Access lengths for a player without the card, only at
  prices the server sent. `/features` and Geeves name both lengths from
  `src/content/product/passes.mjs`.
- `scripts/check-reward-catalog-drift.mjs` compares each printed pass with its own
  length (`PRINTED_PASSES`).

## Release Order

The Club Arena migration first. Until it is installed the drift check, a required
check, is red here, because the week would be printed before it is sold.

## What Guards It

`__tests__/the-week-pass-is-sold-like-the-day-pass.law.test.mjs` runs the real popup,
the real purchase client and the real drift check.

`vendor/commander-shared` is a copy: upstream needs `purchaseWeeklyUnlockAll` and
`durationHours` before the next sync.
