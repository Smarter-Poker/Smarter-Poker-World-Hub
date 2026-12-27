# Why Micro Task quality, ranking and Torox drifted, and what now holds them

2026-12-27. Player protection stays ahead of inventory. Payment rules are unchanged.

## Torox was live and still missing from the provider table

Torox postbacks already settled on `/api/offerwall/torox`, and the adapter could stock `micro_task_offers` once `TOROX_ENABLED` and the placement keys were set. The provider table is written only by the daily sync. The light refresh, which is what first stocked Torox after the flag went on, never wrote `micro_task_providers`. Operators reading that table could not see a partner whose offers were already in the catalog. Unreviewed Torox rows also stayed `probation` with an empty `hidden_reason`, which is the same review hold every other partner uses: the player feed publishes only `publishableTask`.

Held by `__tests__/torox-uses-the-same-publication-path.law.test.mjs`: Torox is in the bundled adapters and the engine registry, the light refresh records the provider, an unreviewed Torox row does not publish, and a gift-card equivalent is rejected by the same screen.

## Quality hid some offers, and still trusted thin samples for time

The daily sync already hid a task after ten judged starts when measured success sat under 80 percent, and it hid a task whose median time beat the claim. Time had no minimum sample, success used credits plus screen-outs rather than a confidence bound against the partner's own promise, and a partner figure on the card was not labeled as the partner's. A player could read a claimed 12 minutes as if we had measured it.

Held by `__tests__/offer-quality-and-real-value.law.test.mjs`: fewer than ten judged starts never withhold for success, five timed completions are required before a time withhold, the 95% Wilson upper bound must sit below the promise, and a partner figure is labeled `Partner:`.

## The default order followed advertised payout

`compareByEffort` broke ties by Diamonds. A task that paid a large advertised amount and almost never credited still sat above a smaller task that actually paid. Highest Pay is supposed to sort by advertised Diamonds; the default list was not.

Held by the same law: default rank uses earnings per start once five starts exist, otherwise payout times likelihood, and `listTasks(..., { key: 'top' })` still sorts by advertised Diamonds. The December 25 easy-first default is replaced by that order; Easy remains a filter, and starters are still the easy tasks. `__tests__/a-task-says-what-it-takes.law.test.mjs` now expects the real-value order.
