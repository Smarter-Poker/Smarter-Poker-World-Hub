# Earn Diamonds: what broke, why, and what stops it (2026-12-24)

Follow-up to #4690 (v5). Laws: `__tests__/earn-diamonds-root-causes.law.test.mjs`
and `__tests__/an-offer-credit-needs-a-proven-sender.law.test.mjs`.

| Fault | Why it broke | Fix | What stops it returning |
| --- | --- | --- | --- |
| An unsigned partner call could credit | The player's signed subid was read as proof of the conversion. It only says who the player is | Sender proven by address or shared secret, otherwise held and never paid (#4699) | Law runs the real route with a stranger's call; every partner must name its sender proof |
| Nine "adapter file failed to load" warnings on each cold start | Adapters were looked up on disk. The bundled server cannot import the source folder, so the lookup worked only in tests | Static imports only | Law: no runtime import or file lookup under `src/lib/offerwall`, and every adapter file is bundled |
| GemiAd would never have stocked the catalog when switched on | It joined the sync list through the same disk lookup, which returned nothing in production. The sync log lists nine partners and no GemiAd | GemiAd is in `MICRO_TASK_PROVIDERS` | Law: every adapter is in the sync list |
| RewardTym flagged `zero_offer_streak` for ever | It has a hosted wall and no per-offer API, and the sync drops wall tiles, so it can only ever count zero | `wallOnly` partner, health `wall_only`, no zero-offer warning | Law: wall-only is quiet, any other empty partner still warns |
| MyLead postback answered 503 | Not a fault. `MYLEAD_POSTBACK_SECRET` has never been set, and the route refuses to run without it | None in code. Set the two MyLead values | The canary covers MyLead from the day it is set |
| The canary could not fail for a partner that refused everything | `dryRunStatus` was the constant 200, and it only ran when a person pressed the button | Real signed, tampered and unsigned calls per partner, plus one request to the live route, inside the daily sync, stored and alerted | Law proves the canary fails on a forgery, a refused good call, a firewall page and an outage |
| The header promised a streak bonus nobody paid | Two copies of the amounts (150/500/1,200/3,000 shown, 50/150 in a helper with no caller) and no catalog row | One module holds the rule and the amounts. The postback pays 50 at 3 days and 150 at 7 | Law ties the header, the reward config, the migration and the payer to the same numbers |
| Streak days changed at 6 PM Chicago | Days were cut in UTC | Chicago days, partner-paid credits only | Law, including the daylight saving change |
| Players abroad saw United States offers | The sync asks partners from one US address, and all 484 rows have an empty country list, so the country filter passed everything. `MICRO_TASK_SYNC_GEOS` was only a label | Outside the US the feed asks partners for the player's own country | Law |
| Payout Boosted never showed | It compared with the player's own earlier click only | The sync stores the payout a rise came from for 72 hours | Law |
| Claims never hid a bad offer | The threshold constant had no caller, and the next sync would have shown the offer again | Five different players claiming, and nobody ever paid, hides it until the partner pays someone | Law |
| Feed took about 460 ms | A network token check ran before anything else, and shared rows were read again on each request | Token checked locally, session checked beside the player's rows, shared rows kept 60 seconds | Law on the order; `Server-Timing` on every answer |
| The credit toast never appeared | It waited for a Realtime event on `diamond_transactions` and `offerwall_ledger`. Neither table is published, so none was ever sent. The old law only checked that the code named the tables | The page reads the player's own new payments on opening, on return and every 30 seconds | Law on the reader; the signed-in live check shows a payment and waits for the toast |
| The Resume banner never appeared, and one milestone payment closed a multi-step offer | The sync dropped milestones when it stored an offer, and any credit marked the offer completed | Milestones are stored. An offer stays open until its last paying milestone is paid | Law; the live check opens the banner |
| A streak past 45 days would have paid every day (caught before release) | The first visible day named the streak, and that day moves once the streak is longer than the history read | A streak at the edge of the history is never paid | Law |
| CPX surveys would have been stored from one player's list and shown to everyone (caught before its keys were set) | The daily sync treated CPX like a catalog. CPX makes every link for one player | CPX is asked per player with the feed, and never synced | Law |
| Every real Prime payment would have been refused (caught before its keys were set) | The parser used guessed field names and a shared secret. Prime sends `user`, `tx_id`, `type` and a SHA1 of the URL, from three addresses | Parser written from their published postback page. It pays the reward, because the page does not say if a survey payout is dollars or cents | Law and the canary |

The signed-in checks run in `hub-live-check.yml` every four hours
(`e2e/earn-diamonds-live.spec.ts`) as the isolated player, on a phone and a desktop.

Known limits: no partner sends an expiry date, so Ending Soon has nothing true
to show and stays hidden. A quiet server still starts cold, and memory caches
start empty with it.
