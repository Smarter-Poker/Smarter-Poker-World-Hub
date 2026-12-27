# Why Micro Task offer intelligence was missing, and what now holds it

2026-12-27. Player protection stays ahead of inventory. Payment rules
are unchanged.

## The funnel stopped at start and pay

The admin funnel counted Promotions, starts and payments. It never
recorded that a player saw a card, so view-to-click drop-off could not
pull a bad offer, and displayed stats had no view sample. The activity
check constraint had no `view` event, and launch already wrote click
and start.

Held by `__tests__/micro-task-offer-intelligence.law.test.mjs`: distinct
players at view, click, start and credit; a view is stored as `view`;
the feed and sync read those counts.

## Rank followed earnings, routing followed reliability alone

December 27 ranked by earnings per start. A slow, complained-about
offer that still paid a few players could sit high. Cross-network
dedupe preferred reliability and, on a tie, the lower payout. Title
matching could collapse two different games.

Held by the same law and
`__tests__/offer-quality-and-real-value.law.test.mjs`: default rank is
quality; Highest Pay still sorts by advertised Diamonds; routing needs
a store id, campaign id or destination; a rejected listing is dropped.

## Ratings were stars, and a thin dislike sample could not pull

Stars stayed. Completions had no quick thumbs. Auto-hide needed ten
stars averaging under 3.0.

Held by the intelligence law: eight thumbs with half down hide the
offer; fewer votes do not.

## Postback health watched count, not speed

A partner could keep sending postbacks while credits took four times
as long. The morning sync checked the canary and ledger readability,
not feed load or whether credited Diamonds matched the wallet.

Held by the intelligence law: latency needs a baseline; ledger balance
compares credited Diamonds with `offerwall_reward` and
`offerwall_screenout` wallet rows; the daily sync calls
`runDailyMicroTaskHealth`.

## Faults hit while building

| Fault | Why it happened | Guard |
| --- | --- | --- |
| The credit toast test threw `document.querySelectorAll is not a function` | View tracking assumed a browser document. The Earn Feed test renderer has no DOM query | The observer returns unless `document.querySelectorAll` is a function. The existing credit-toast test mounts the page again |
| The quality feed test lost the high-pay offer | Ten starts and one credit is a 90% drop-off, which auto-pull now withholds | The rank test uses three credits so both offers stay listed; a separate test asserts the one-credit offer is withheld |
| The credit toast still looked for 4 stars | Completions now ask thumbs up or down | The truth law presses Thumbs Up and expects that save |
| The feed aggregator kept two copies, then dropped Own Art Game | Routing treated a partner click host as campaign identity, so every offer on that host collapsed, and a failed earlier test left adapters unrestored | Routing matches store ids, same-provider campaign ids, or official store URLs only. The law keeps two offers that share a click host. The aggregator test gives duplicate titles the same Apple id |
| Same-store copies still did not collapse after identity was tightened | `normalizeOffer` dropped `appleAppId`, so the feed never saw the store id the partner sent | `normalizeOffer` keeps Apple id, Android package, store URL and campaign id. The law fails if `appleAppId` is dropped again |
| CI refused the daily health alert source | A new operational alert source shipped without a resolver declaration, and the cron route test doubles did not list the new import | `worldhub.offerwall-daily-health` is declared as a twin-event. The schedule law loads the cron route with that import doubled. The intelligence law fails if the declaration is missing |
