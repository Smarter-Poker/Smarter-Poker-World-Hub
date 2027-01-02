# Poker Near Me: why each thing broke, and what stops it breaking again (2027-01-01)

Each line: what a player saw, why, and the test that fails if it comes back.

| What was wrong | Why it happened | Guard |
| --- | --- | --- |
| Live games showed no table counts | Two readers each decided what counts as an estimate, and the shared one dropped everything that came from a listing | `__tests__/pnm-live-games-show-about-how-many-tables.law.test.mjs` |
| A room page said "Approx. 0 Tables" above "About 3 Tables" | A missing number was turned into zero, and the header read a field the shared reader does not return | `__tests__/pnm-best-nearby-tonight.law.test.mjs` |
| Prize guarantees in a tournament's name were not saved | Each collector had its own reader for the name | `__tests__/a-guarantee-in-the-name-is-saved-postgres.test.mjs` |
| Check-ins told strangers who was in a room | The public answer was the whole row, so every new column became public | `__tests__/pnm-watch-learn-and-private-checkins.law.test.mjs` |
| Two bars sat on top of each other on a room page | The offer and the action bar each fixed themselves to the bottom without knowing of the other | `e2e/pnm-smarterdesign-render.spec.ts` |
| The map's full screen control was hard to find, and controls were covered | Nothing measured whether a control could be touched | `e2e/pnm-smarterdesign-render.spec.ts` |
| An icon or tab could change and every check stay green | Rules were measured, looks were not | `e2e/pnm-pictures.spec.ts` |
| A blank feed went unnoticed | The scraper was watched, the answer players get was not | `__tests__/pnm-watch-learn-and-private-checkins.law.test.mjs` |
| The best tournament was hidden in the daily message | It led with the earliest start | `__tests__/pnm-tournament-digests-postgres.test.mjs` |
| A room page downloaded the messenger, wallet and map at once | They were marked lazy but mounted straight away, and mounting is what downloads | `__tests__/pnm-room-page-downloads-what-it-shows.law.test.mjs` |
| Every first visit downloaded 1,261 files (9.5 MB) that were never used, and offline pages and notifications waited for all of them | Code is asked for as `file?dpl=...` and was stored without it, so nothing matched; the only check was a 15 MB ceiling | `__tests__/public-shell-precache.test.mjs`, `scripts/ci/check-sw-precache.mjs` |
| Words broke or were cut off with enlarged text | No test ever used a narrow screen | `e2e/pnm-smarterdesign-render.spec.ts` |
| Pushes failed in CI on rules nobody had run | The rules were only in CI | `scripts/check-poker-near-me.mjs` |
| Two agents built the same thing twice (usual nights, this day) | The search was for the new name, not for what the page already shows | `__tests__/pnm-usual-weekly-tournaments.law.test.mjs` |
| River Cities Royale showed no tournaments | Its calendar is drawn one day to a cell, a shape no reader knew | `scripts/test_pnm_club_calendars.py` |
| Every outside link (a room's website, Uber, the map credit) opened an error page | The viewer's source was limited to news sites on 2026-12-12 and the code that sends it links was not told; no test ever followed a link | `__tests__/an-outside-link-never-opens-a-refusal.law.test.mjs`, `e2e/pnm-smarterdesign-render.spec.ts` |
| The first page a player opened did not reload with no signal | It was loaded before the worker that keeps pages existed | `__tests__/pnm-opens-with-no-signal.law.test.mjs` |
| A room whose poker was paused still showed about 3 tables | The estimate read opening hours saved at the last release | `__tests__/pnm-estimates-learn-from-players.law.test.mjs` |
| The events filter opened as boxes inside boxes, and a button touched the screen edge | The page reused the desktop panel inside a phone drawer that already had its own frame | `e2e/pnm-smarterdesign-render.spec.ts` |
| An area's only tournament was listed twice, and Saturday sat alone on a third row | The "next up" banner never asked whether there was anything to choose from; the week shared a three-to-a-row rule made for game filters | `e2e/pnm-smarterdesign-render.spec.ts` |
| A white pencil icon covered the Refresh button on live games | It floated over the page, where nothing reserves room for it | `e2e/pnm-smarterdesign-render.spec.ts` |
| Long opening hours ran off the edge of a room's card | The line was written for "Daily 10am-4am" and never allowed to wrap | `e2e/pnm-smarterdesign-render.spec.ts` |
| A room with about 1 table was also called "Empty" | The busy meter measured tables against the size of the room, so one table in a big room rounded to nothing | `__tests__/pnm-a-room-with-a-table-is-not-empty.law.test.mjs` |
| A tournament starting tomorrow was listed under "Playing Tonight" | The heading was chosen from the first listing and covered every listing under it | `e2e/pnm-smarterdesign-render.spec.ts` |
| A room's map and the player's other recent rooms came before its games | Sections were added at the top as they were built, and nothing said what a player opens a room for | `e2e/pnm-smarterdesign-render.spec.ts` |
| A cash game schedule from nine months ago was shown as the room's schedule | It printed its date but nothing ever judged it | `__tests__/pnm-an-old-schedule-is-not-shown.law.test.mjs` |
| A room's card on the map closed by itself | New table counts redraw every pin, and the redraw threw away the card a player was reading | `e2e/pnm-smarterdesign-render.spec.ts` |
| The map never said where the player is | The marker was a blue spade like a room's, drawn under every room, and named only after a tap ("Search Center") | `e2e/pnm-smarterdesign-render.spec.ts` |
| "Alert Me For Live Stakes" and saved game alerts never sent anything | The tap was saved and no code ever read it, and the button kept its own on/off that nothing else knew | `__tests__/pnm-a-game-is-on-alert-is-confirmed.law.test.mjs` |
| Nobody had ever reported tables | The button waited for a player who already wanted it; nobody was asked at the moment they were standing in the room | `__tests__/pnm-asks-at-the-right-moment.law.test.mjs`, `e2e/pnm-smarterdesign-render.spec.ts` |
| A room that opens at 7 PM could show tables at noon | Hours without a closing time were read as no hours at all | `__tests__/pnm-a-game-is-on-alert-is-confirmed.law.test.mjs` |
| 117 rooms had not been checked in two months, stakes of "$1/$2" were filled in where nobody knew, and a casino's problem gambling line was listed as its poker phone | Facts were imported once and nothing said when they were due again | `__tests__/pnm-asks-at-the-right-moment.law.test.mjs` (daily alert, staff list, one-tap confirmation by the room) |
| A failing check of room facts could have been counted as a blank Poker Near Me | Two checks shared one error handler in the pager | `__tests__/trivia-vercel-failover-and-backup-page.law.test.mjs` |
| The map key named colors the map no longer used | It was written by hand beside a map that changed | `__tests__/pnm-asks-at-the-right-moment.law.test.mjs` |
| Each step on a phone worked and the trip between them was never tried | Every test opened one page and looked at one thing | `e2e/pnm-smarterdesign-render.spec.ts` (the phone walk-through) |
| Details closed the full screen map and no room opened | The sheet that shows the room was a separate download; when it could not be fetched, or a release had replaced it, the map had already closed and the page reloaded | `e2e/pnm-smarterdesign-render.spec.ts` (Details with downloads refused) |
| Every release was blocked from January 1 | A Bankroll test put three sessions in the last four days and expected them all in this year | `e2e/029-bankroll-toke-smarterdesign.spec.ts` |
| What an estimate is based on was sent and never shown | The step between the feed and the page passes only fields it names | `__tests__/pnm-asks-at-the-right-moment.law.test.mjs` (every field the page reads must arrive) |
| "Show Where I Am" was one letter wide and the map key could not be tapped | Three controls shared a row that could not wrap; the test measured only height | `e2e/pnm-smarterdesign-render.spec.ts` (every full screen control, three phone widths) |
| 275 rooms showed stakes nobody reported ("$1/$2" with no game named) | An import filled the blank with a guess and nothing could tell a guess from a fact | `__tests__/pnm-facts-correct-themselves.law.test.mjs` (the hourly job takes stakes from the room's own listed games, or leaves them blank) |
| Two rooms would have said "temporarily closed" after they reopened | A closing was typed over the opening hours and nothing knew when to put them back | `__tests__/pnm-facts-correct-themselves.law.test.mjs` |
| Programs opening pages were counted as players (1,086 Home Games views in two days, seven from phones) | A visit was counted when a page loaded, which a program also does | `__tests__/pnm-small-things-a-player-sees.law.test.mjs` (a visit counts at the first real touch, scroll or key) |
| A room page had two buttons for one thing: Follow, and Tell Me When A Game Is On | The second was added beside the first instead of replacing it | `__tests__/pnm-asks-at-the-right-moment.law.test.mjs` |
| The live check passed while controls on the live page could not be used | It looked for words on the page and never pressed anything | `scripts/qualification/pokerNearMeLive.mjs` (presses every full screen control every four hours) |
| A city page named its rooms and not one start time; the Hub's "Poker Tonight" knew only bar leagues; the town page listed tournaments in no order | Each page read the schedule its own way | `__tests__/pnm-tonight-comes-first.law.test.mjs` (one function for all of them) |
| A shared room showed a bare logo | The card that draws its name, place, hours and games existed and was used only for rooms with no logo | `__tests__/pnm-tonight-comes-first.law.test.mjs` |
| The lobby never asked about a trip that began on a room's own page | Both questions were drawn only after an area was chosen, and the test always chose one first | `e2e/pnm-smarterdesign-render.spec.ts` (the day after a trip, with no area chosen) |
| A first visit opened on an empty map and "0 Matching Listings" | The map drew the nearby list, which is rightly empty until an area is chosen; every test and the live check chose an area first | `e2e/pnm-smarterdesign-render.spec.ts` and `scripts/qualification/pokerNearMeLive.mjs` (a first visit, every four hours) |
| A room nobody had ever confirmed showed its hours as if it had been | The page said when facts were checked and nothing when they never were | `__tests__/pnm-tonight-comes-first.law.test.mjs` |
| Tests that passed here failed in the release | The release runs them in one shared process, where one test's leftovers reach the next; the check before a push ran each alone | `npm run check:pnm` runs the shared process too |
| The live check failed a good release | It took a browser's own harmless notes for crashes | `scripts/qualification/pokerNearMeLive.mjs` (both notes named, everything else still fails) |
| 2,002 tournament dates were hidden: a room's second and third flight, and whole days, folded into one row | A grouping written for duplicate imports treated same-named events on different days as copies of each other | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| Filtering tournaments by "Card Room" found nothing | The page sends the words it shows, the database stores another spelling, and nothing turned one into the other | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| The nearest room could be missing near a busy area | The list was cut to one page by trust score first and sorted by distance after | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| A calendar for a busy state stopped after three days without saying so | It was cut at a number of events, in the middle of a day | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| Two players who reported the same game in different words never agreed, and two different stakes did | Agreement compared the typed text and the first number only | `__tests__/pnm-sweep-2027-01-02.law.test.mjs`, `__tests__/pnm-a-game-is-on-alert-is-confirmed.law.test.mjs` |
| "Any Cash Game" alerts matched no game | The choice was offered on the page and never read where alerts are sent | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| An alert said two players were in the room when nobody had checked | The wording claimed more than a report knows; it now says two players just reported it | `__tests__/pnm-a-game-is-on-alert-is-confirmed.law.test.mjs` |
| A finished tournament still said how to enter, and one later the same day said it had started | Start times were compared without the day or the room's own clock | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| City and state pages could be limited by our own rate limit and then read as having no poker | Our server called our own schedule as an unnamed visitor, and a refused answer was treated as an empty one | `__tests__/pnm-sweep-2027-01-02.law.test.mjs`, `__tests__/pnm-tonight-comes-first.law.test.mjs`, `__tests__/growth-referral-attribution-city.law.test.mjs` |
| A reminder a player set for a late event was held until morning | Default quiet hours applied to messages the player had asked for by name | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| "Alert saved" counted every edit of a preview | It was counted when settings were sent, not when an alert was on | `__tests__/pnm-automatic-alerts.test.mjs` |
| Reporting one canceled tournament reported the whole room closed | The page's reason was mapped to the nearest field the form accepted | `__tests__/pnm-phase24-forensic-root-cause.law.test.mjs` |
| The table count at the top did not match the list under it | Two feeds both wrote the same number, and the last to arrive won | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| Six more screens said "none found" before an area was chosen | The empty map was fixed as one screen; every list shares the cause | `e2e/pnm-smarterdesign-render.spec.ts` (eleven screens, no area) |
| Losing the signal emptied the list a player was reading | A failed refresh was stored as a successful empty one | `e2e/pnm-smarterdesign-render.spec.ts` (the signal test) |
| The seasonal calendar drew twelve blank months | It had no way to say loading, failed or nothing here | `__tests__/poker-near-me-console-tools.test.mjs` |
| Compare from Saved Rooms opened with no rooms chosen | The link used a name the compare page never read | `__tests__/pnm-round3-runtime-and-tools.law.test.mjs` |
| A guest who checked in was told it worked | The page said so before the server answered, and never asked who was checking in | `e2e/pnm-smarterdesign-render.spec.ts` (the guest check-in) |
| Every room page sold a "Popular Times" chart that had no data at any room | The chart was built before anything collected its numbers, and the lock hid that it was empty; the chart, its route and its offer are gone | `__tests__/poker-near-me-console-deep.test.mjs` |
| A menu switch ("Show Newcomer-Friendly") changed nothing | The page that read it was replaced and the switch stayed | removed from `src/config/hamburgerMenus.js`; `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| Sixteen sign-up panels and the VIP page promised peak hours and live waitlists we do not have | The words were written for a feature that was planned, copied from page to page, and never compared with the data | `__tests__/pnm-sweep-2027-01-02.law.test.mjs` |
| The "back to top" arrow covered the message on a panel nobody had scrolled | It was always drawn, on short panels too | `e2e/pnm-smarterdesign-render.spec.ts` (every screen, no area) |
