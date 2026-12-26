# Micro Tasks: The List Stays True (2026-12-25)

Laws: `__tests__/micro-task-list-stays-true.law.test.mjs`, `__tests__/offerwall-money-is-exact.law.test.mjs`.

| Fault | Why it broke | Changed at the source |
|---|---|---|
| A task that ended at noon stayed listed until 4 AM | One sync a day | A light refresh about every 4 hours (`engine/refresh.mjs`), and the partner is asked at Start (`taskStanding.mjs`). Not knowing never stops a player |
| A task that came back never returned | The sync turned `probation` and `hidden` into `live`, and had no line for `expired` | It has one |
| One bad answer could expire a partner's whole list | The Offery and AdMantum adapters answered a failure with an empty list, OGAds and Offerwall.GG with a shorter one | Adapters report a missing part (`onIncomplete`). A missing, empty or suddenly tiny answer keeps the last good list, for two days at most |
| An unread catalog looked like an empty one | The read error was ignored | It stops the sync |
| Goals fetched while players read were wiped by the next sync | An offer the partner did not mark as multi-step was written back with none | Kept while the price is the same |
| Every task had an empty country list | Adapters built their row without the partner's `countries`, `country`, `geo_targeting` or title code, and the sync then read `row.geo` | `statedCountries` in every adapter. A half-readable list counts as unknown |
| A player in France could see a German task | Countries were compared by region | `offerOpenIn` compares the country, before duplicates are settled |
| RapidoReach listed nothing even when switched on | It needs the player's city, which nobody passed; and its links, made for one player, would have been stored for everybody | City and country are passed; it is `perPlayer`, and a stored row of such a partner is never read |
| The partner list named a BitLabs adapter that did not exist | A second set of partner readers in `fetchCatalog.mjs` stood in for a missing adapter | The copies are gone, BitLabs has an adapter, and a law ties the list to the files |
| A paid survey would have stayed "Not Reported Yet" | RapidoReach and CPX do not name the survey in their message | `surveyMatch.mjs` finds the player's own start |
| $0.29 paid 28 Diamonds, $1.15 paid 114 | A plain floor of a floating point product. 573 of the first 10,000 cent amounts were one short | `wholeDiamonds` in `money.mjs`, the only place that converts |
| One reversal counted as two | It is stored as two rows with the status `reversed`; the 15% partner warning, the P&L and the three-reversal launch limit each counted both | Each counts the payment once. The launch limit really is three now, not two |

## RapidoReach is still off, and why

`RAPIDOREACH_ENABLED` was made the switch in #4571 on 2026-12-22, with the words "RapidoReach surveys, offers, and games are not delivering". That is a commit note, not a recorded order of Dan's. The faults above are fixed, but one is outside them: a survey starts on `www.rapidoreach.com` and moves to the survey company's own site, and our enforced `frame-src` in `next.config.js` lists only the first. The browser will refuse the second page inside our frame. Prove one real survey to its end before switching it on.

## BitLabs

The adapter follows the published API. Their account manager has to allow server calls, `client_ip` and `client_useragent` for us. The same frame question applies.
