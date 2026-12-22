# "Too many requests": root causes and what now stops each one

Started 2026-12-20 from one report: the messenger showed "Too many requests / Retry" while messages were being sent.
The messenger's own record is `docs/messenger/ROOT-CAUSE-AND-HARDENING-LEDGER.md`. This file covers everything else the
same sweep found. Each row names the line that produced the wrong outcome, the change to that line, and the test that
fails if it comes back.

## The one cause behind most rows

A page was built to call a route more often than the route was set to accept. Nothing connected the two numbers: the
page's timer lived in a component, the cap lived in the route, and the generic caps (30 writes, 120 reads, 10 uploads a
minute) were applied without asking how often the page calls.

The fix has the same shape everywhere: the page's pacing and the route's cap are read from one budget file, the cap is
computed from the pacing, and a test drives the real page code against the real limiter at the real cap.

## Rows

| Area | What people saw | Line that caused it | Change | Guard |
| --- | --- | --- | --- | --- |
| Limiter (World Hub) | Reads used up the save allowance on the same address | `src/lib/apiRateLimit.js` named a counter by path only | Counter name carries the cap | `messenger-autosave-is-never-throttled.law.test.mjs`, marker `RATELIMIT-ONE-COUNTER-PER-CAP-1` |
| Limiter (Commander, commander-shared) | Same flaw on 165 Commander routes; caller id trusted the leftmost forwarded address | `src/lib/apiRateLimit.js` in both repositories | Cap in the counter name, address always counted, rightmost forwarded address | `tests/apiRateLimit.test.mjs` (shared), `tests/unit/rateLimitOneCounterPerCap.law.test.js` and CHECK E of `scripts/check-vendor-drift.mjs` (Commander) |
| Sharing and invitations | "Sent to N friends" while everyone past the 30th got nothing; a live invite answered with the raw refusal | `SharePostModal.jsx`, `GoLiveModal.jsx`, `LiveViewerList.jsx`, `FriendInvitation.jsx`, `CallProvider.jsx` looped with no pace and no account of refusals | One paced sender (`src/lib/messenger/pacedSend.mjs`, 25 a minute of the 30 cap), each message keyed so a retry cannot duplicate, and the true count is shown | `share-and-invite-sends-are-paced.law.test.mjs`, marker `MSGR-PACED-SEND-1` |
| Reels | Quick swiping lost its delivery measurements | Two reports per reel against the generic 30 write cap | `REELS_TELEMETRY_LIMIT` computed from reports per reel | `social-reels-table-request-caps.law.test.mjs`, marker `REELS-TELEMETRY-BUDGET-1` |
| Post composer | A post with several videos could not get its upload addresses | Up to three addresses per video against the generic 10 upload cap, shared with other uploads | `src/lib/social/uploadUrlBudget.mjs` | same test, marker `SOCIAL-UPLOAD-URL-BUDGET-1` |
| Poker table | A chat line refused without the author being told; heartbeats of several tables refused | Chat and the heartbeat shared one 20 counter | Separate counters computed in `src/lib/poker-engine/tableRequestBudget.mjs`; the author sees a refused line | same test, marker `TABLE-REQUEST-BUDGET-1` |
| Video cards | Every card polled its status every 5 seconds without end | A 404 was never counted and the route's `completed`/`failed` never matched the hook's `complete`/`error` | `src/lib/video/transcodePolling.mjs` ends the poll on either spelling and on repeated misses | same test, marker `VIDEO-STATUS-POLL-1` |
| Trivia | Time Attack, Nightly rounds and wrong answers could be refused in ordinary play | One call per wrong answer; about 99 answers a minute against 60; about 33 plays a round against 30; reloads on a timer and on every push | `src/lib/trivia/requestBudget.mjs`, wrong answers leave in batches, one reload gate | `trivia-play-is-never-throttled.law.test.mjs`, marker `TRIVIA-REQUEST-BUDGET-1` |
| Training and Assistant | Leak Finder stopped showing progress; answers re-sent inside the refused minute; flashcard state fell behind silently | 2-second poll on a 30 route; retries at 250 ms and 500 ms; whole queue re-sent per answer; one save per graded card | Budgets in `src/lib/personal-assistant/leakAuditBudget.mjs` and `src/lib/training/answerRecordingBudget.mjs`; retries wait for the time the server names (`src/lib/retryAfter.mjs`); saves are coalesced | `training-assistant-request-caps.law.test.mjs`, marker `TRAINING-REQUEST-CAPS-1` |
| Sensitive guesses | Lead phone lookup, backup codes and promo codes could be guessed past the cap by reaching a new server or changing the token | Seven routes had only the in-memory limiter | Counted in Postgres (`check_rate_limit_strict`), by address for signed-out routes and by account for signed-in ones; a counter that cannot be read refuses | `sensitive-guessing-is-durably-counted.law.test.mjs` |
| Visibility | The messenger refusals ran for days and nothing recorded them | A refusal left no trace | Every refusal is counted (`src/lib/rateLimitRefusals.mjs`), stored in `api_rate_limit_refusals`, and shown in the Daily Operations Digest | `limiter-refusals-are-recorded-and-reported.law.test.mjs`, marker `RATELIMIT-REFUSALS-ARE-RECORDED-1` |
| Type-ahead and live re-reads (gif search, venue search, username, sign-up alias, club page address, venue integrity queue, notice board, club floor, header stats) | Searching or a busy club floor could be refused; the page showed stale or empty results | A 280 to 450 ms timer restarted by each keystroke or live update can fire 133 to 215 times a minute against the generic 120 read cap | `src/lib/requestPace/pacedRouteBudget.mjs`: the page never calls one route twice within its `minGapMs` (`pacedTimeout`), and the route's cap is computed from that gap. No cap went up | `timed-callers-use-a-budgeted-route.law.test.mjs`, marker `TIMED-CALLERS-USE-A-BUDGETED-ROUTE-1` |
| Saves and checks after typing (tournament alerts, training table preferences, tournament planner and study notes, promo code at sign-up) | A save or a promo check made while still typing could be refused without a word | A 400 to 600 ms timer can fire 100 to 150 times a minute against the generic 30 write cap | Same file: saves and checks are at least 2.5 s apart, and the 30 is computed from that | same test |
| Tournament tables | The level clock of a tournament table could go stale with several tables open | Each open table polls every 5 s (48 a minute with four tables) against a typed-in 30 | `TOURNAMENT_STATE_POLL_MS` and the cap in `src/lib/poker-engine/tableRequestBudget.mjs` | same test |
| Every route (the check) | Each row above was found one report at a time | Nothing compared a page's timer with its route's cap | `scripts/ci/timed-callers-scan.mjs` reads every page for calls on a timer, per keystroke or per item and fails when the route has a generic or literal cap; calls clearly under the cap are recorded with their numbers | same test |
| Every page (the backstop) | A loop in a page ran for days before anyone saw it | Nothing in the browser noticed one route being called without end | `src/lib/requestRunawayGuard.mjs`, one line in the fetch patch in `pages/_app.js`: past 600 calls a minute to one method and path it answers the refusal itself for 30 s and reports once to the crash log. Sign-in, payments, sending a message and table actions are never stopped | `request-runaway-guard.law.test.mjs`, marker `REQUEST-RUNAWAY-GUARD-1` |
| Players on one network | The 14th player in one room was refused on Nightly Trivia, the 7th on Time Attack, each inside their own cap | `src/lib/apiRateLimit.js` counted every token-bearing request against one address allowance (5x one cap) | A sign-in token whose signature verifies (ES256 against the project's published keys, or HS256) is counted by account alone; anything unproven is counted as before | `verified-accounts-are-counted-by-account.law.test.mjs`, marker `RATELIMIT-VERIFIED-ACCOUNT-1` |
| Refused requests on screen | The raw "Too many requests", and a retry by hand inside the refused minute | `authedFetch` passed a 429 straight through | `src/lib/refusedRequest.mjs`: a refused read waits the named time and is sent again (at most twice); a refused write is never re-sent and carries a plain sentence | `refused-requests-explain-and-retry.law.test.mjs`, marker `REFUSED-REQUESTS-EXPLAIN-AND-RETRY-1` |
| Messenger saves on leaving | Two save requests for one action; a save started while the tab closed could be dropped | One request per field, sent without `keepalive` | Draft and position leave as one request (`src/lib/messenger/continuitySaveBatch.mjs`), with `keepalive`, each field keeping its own revision | `messenger-one-save-per-conversation.law.test.mjs`, marker `MSGR-ONE-SAVE-PER-CONVERSATION-1` |
| GTO trainer question requests | A refused question pack was refused twice more within a second | `useGTOTrainer.js` retried a 429 like a server error at 250 and 500 ms | `src/lib/training/questionDeliveryTransport.mjs` waits the named time, then sends once more | `gto-trainer-retries-and-study-saves.law.test.mjs`, marker `TRAINING-REQUEST-CAPS-2` |
| Trivia Study reviews | The account's review list fell behind the device with no message | One POST per graded card against the generic 30 cap, refusals ignored | `src/lib/trivia/studyReviewSender.mjs` paces reviews; `STUDY_SRS_POST_LIMIT` is computed (79) | same test, marker `TRIVIA-REQUEST-BUDGET-2` |
| Trivia speed beacon | Speed samples silently refused for people sharing an address | Generic 30 cap per address, and one beacon per collector (about three a visit), not per page | Sender stops at 12 per tab per minute; route cap computed from it (240) | `trivia-beacon-cap-and-load-shift.law.test.mjs`, marker `TRIVIA-RUM-BEACON-BUDGET-1` |
| Mail and billed lookups | A stranger could be mailed, or Google lookups billed, past the cap by reaching a new server | `email/verify-code`, `news/subscribe` and `social/geocode-locations` had only the in-memory limiter | Counted in Postgres, by account or by address (`src/lib/security/crossServerCaps.mjs`) | `money-and-mail-caps-are-counted-across-servers.law.test.mjs` |
| Same-hour visibility | A day could pass before the digest showed a refusal spike; an unreadable guess counter was only a console line | Refusals reached the owner once a day | `src/lib/rateLimitRefusalAlert.mjs` emails within the hour (one per route per hour, claimed in the database); an unreadable counter is recorded as `unavailable:...` | `limiter-refusals-are-recorded-and-reported.law.test.mjs`, marker `RATELIMIT-REFUSAL-ALERT-1` |
| Commander staff PIN (Commander repository) | The per-address burst cap on PIN guesses could be dodged with a made-up header | `verify-pin.js` and 15 other routes read the leftmost `X-Forwarded-For` | One shared `src/lib/trustedClientAddress.js` | `tests/unit/staffPinGuessesAreCountedByRealAddress.law.test.js` |
| Ceilings one call short (messenger saves and re-reads, Trivia review list and solo answers, Training answers and next street, Leak Finder progress, table presence, state reads and tournament poll) | A page running every timer and allowance at full pace was refused 1 to 8 calls in a minute | Seven budget files computed "calls per window" as `Math.ceil(window / gap)`. A limiter window starts on a request and is closed at both ends, so calls exactly one gap apart fit `window / gap + 1` times; every delay in use divides 60 s exactly, so each ceiling was one short per timer | `src/lib/requestPace/windowCeiling.mjs` (`mostCallsInWindow`) is the one formula; caps moved 280 to 282, 400 to 402, 79 to 80, 119 to 120, 154 to 158, 120 to 121, 80 to 82, 64 to 68, 600 to 608, 60 to 64 | `many-players-at-full-pace-are-never-refused.law.test.mjs`, marker `LOAD-MODEL-MANY-PLAYERS-1` |
| Every cap (the proof) | Each cap was proven with one simulated player; the shared-address flaw was found by hand | No test drove a room of players | The law drives the real limiter with 200 signed-in players on one address and on their own addresses for five simulated minutes at each route's designed worst case, the stated number of signed-out people on one address, and 3x pace; a budget file, paced route or budgeted route without a row fails it | same test |
| Chip-offer banner (every page) | 474 refusals of `/api/club-arena/my-pending-chip-offer` in one morning, all from one signed-in person on two pages | `KingsClubOfferBanner.jsx` re-read the offer on every `storage` event from any tab, with no key filter and no memory of a refusal | `src/lib/seo/pendingChipOfferRead.mjs`: only a sign-in change counts, one request per account per 30 s, waits out Retry-After | `chip-offer-read-and-cashout-bulk-cancel-are-paced.law.test.mjs`; marker `CHIP-OFFER-READ-IS-PACED-1` |
| Cashier bulk cancel | Cancelling more than 20 cashouts at once was refused part-way with no account of what was done | `CashierPanel.jsx` sent one POST per row with no pace against a cap of 20 | `pacedCashoutCancel.mjs`: 12 per window, live progress, stops at the first unconfirmed, never re-sends an unknown outcome | same law; marker `CASHOUT-BULK-CANCEL-IS-PACED-1` |
| Raw refusal text (pages that read `data.error`) | "Too many requests" shown as-is on dozens of pages | Each page printed the server's text | The site-wide fetch patch rewrites the limiter's generic 429 body to one plain sentence with `refused: true` | `refused-requests-read-plainly-everywhere.law.test.mjs`; marker `REFUSED-REQUESTS-READ-PLAINLY-EVERYWHERE-1` |
| Hourly and daily caps | "Try Again In 61 Seconds" for an hour-long wait; a read re-sent after a minute and refused again | `describeRefusal` cut every wait to 61 s for wording as well as for scheduling | The stated wait is worded in minutes or hours; a wait over 61 s is never retried automatically | `refused-requests-explain-and-retry.law.test.mjs` |
| Test runs writing telemetry | Store funnel, invite funnel, search and Academy figures diluted by CI and preview runs | Each route treated "a key is configured" as "this is the live site" | `src/lib/isProductionRuntime.mjs`, used by eight routes and the three older inline copies | `test-runs-do-not-write-telemetry.law.test.mjs`; marker `TEST-HYGIENE-PROD-WRITES-2` |
| Quick Spot Drill | After about 30 spots in a minute results stopped saving | One POST per spot to two routes on the generic write cap; a refused answer was never re-sent | `quickDrillBudget.mjs` and `quickDrillTransport.mjs`: sends 500 ms apart, cap computed, one re-send after the named wait | `quick-spot-drill-is-never-throttled.law.test.mjs`; marker `QUICK-DRILL-REQUEST-BUDGET-1` |
| Bug reports | A ticket and a support email on every call, counted per server only | `report-bug.js` had only the in-memory cap | Database-backed cap: 10 an hour per account, 20 an hour per address | `bug-reports-are-counted-across-servers.law.test.mjs` |
| Where refusals come from | The digest named a refused route but not the page or whether callers were signed in; `/api/club-arena/my-pending-chip-offer` was recorded as `/api/club-arena/:id` | The record kept totals only, and its id filter erased any 20-letter route name | `api_rate_limit_refusal_sources` and the digest line "Mostly from"; the id filter now needs a digit; a quarterly cap review in the digest | `limiter-refusals-are-recorded-and-reported.law.test.mjs` |
| Study page heading | The page jumped as the heading font arrived (0.0245) | The automatic stand-in matched only the regular weight and only `local("Arial")` | Four stand-in faces for Rajdhani in `styles/smarterdesign.css`: regular Arial keeps 91.07%; bold Arial 84.5% and Roboto 90% / 89.5% are Rajdhani width over local width across the 107 Trivia console titles; ascent and descent are Rajdhani's 93% and 34.6% of the em over the scale | `rajdhani-fallback-keeps-heading-lines.law.test.mjs`; marker `RAJDHANI-FALLBACK-METRICS-1` |
| Commander (its repository) | A venue's staff shared one allowance; Home Games join codes could be guessed past the cap on new servers | The limiter never consulted the signed staff session or verified the token; wrong codes were counted in memory only | Verified staff session and account counted alone; wrong codes counted in the database (30 per 10 min, 200 a day) | `verifiedCallersAreCountedByWho.law.test.js`, `homeGamesJoinCodeGuesses.law.test.js` |
| Club Arena engine and client (its repository) | One missed update could close a socket carrying four tables; reconnecting with many clubs closed the channel socket; three fast polls hammered on errors | A RESYNC per out-of-order update and an unpaced subscription replay against a 30-a-second close; one scheduling line for success and error | Paced RESYNC and replay, excess frames dropped not closed (floods still closed), computed HUD cap, shared public metrics answer, failed-token guard, error backoff | `aBurstNeverDarkensEveryTable.law.test.ts`, `engine-socket-frame-pace.law.test.ts`, `a-fast-poll-backs-off-on-error.law.test.ts` |
| Speed beacon at a crowded event | Every beacon past 240 a minute on one network answered "too many requests"; each counted as a refusal a person met and would email a false alarm every hour of a live event | `sendBeacon` cannot carry a sign-in token, so the route counts by address; a refused sample was treated like a refused person | `applyRateLimit(..., { sampled: true })`: past the cap the beacon is answered 202 not recorded, stored nowhere, labelled `:sampled`, and ignored by the hourly alert | `telemetry-is-sampled-not-refused.law.test.mjs`; marker `RATELIMIT-SAMPLED-1` |
| Public pages on one Wi-Fi | A second signed-out person on the same network was refused on venue search, the public club floor and reels stats | Each cap was one person's designed pace and nothing stated how many people share an address | One room size, 10 signed-out people (`sharedAddressRoom.mjs`); signed-in players counted by account; a token that proves nothing cannot open extra counters. The promo-code check stays at one person: its counter cannot tell a guess from a check without a schema change | `public-routes-fit-a-shared-room.law.test.mjs` and the load-model law (c), (d) |
| Load-model law in CI | The 200-player law refused one player only when run with every other test | Limiter counts live in memory for the whole process; another law used the same test account on the same routes | `resetRateLimitCountsForTest()`; both laws clear counts before and after | both laws, proven together in one process |
| Messenger browser harness | The "new message arrives while reading" case could never deliver its message | The page joins `conversation:<id>:<suffix>`; the harness compared the unsuffixed name | One shared rule (`scripts/lib/messengerChannelTopic.cjs`) for both harnesses | `messenger-harness-matches-the-page-channel.law.test.mjs` |
| World-menu browser check | Poker News timed out on three unrelated pull requests | It clicked the menu button on every poll; a click toggles, so a second click closed the drawer still loading | One click, then a full 5 s wait, three tries at most | the check itself, green on the same runners |
| Club Arena private-record socket (its repository) | A player in more than about 30 clubs could see every live record go "unavailable" at once, most likely at each engine cutover | The gateway closed a socket on the 31st frame in a second while one socket may hold 64 topics | The shared allowance from `inboundFrameRate.ts` (94, refilling at 30 a second); floods still closed | `aBurstNeverClosesThePrivateRecordGateway.law.test.ts` |
| Home Games join codes (both sites) | 30 wrong codes from anyone on smarter.poker would have locked the lookup for everyone using it | Every relayed lookup reached Commander from smarter.poker's own address | Signed-in lookups counted by account; the relay signs the caller's address; a bad signature falls back to today's counting | `homeGamesRelayedGuesses.law.test.js`, `home-games-relay-signs-the-caller.law.test.mjs` (one shared vector) |
| Training page download | 66.7 KB of Leak Finder code downloaded on every phone opening Training | Two links prefetched by default | `prefetch={false}` on both | `training-does-not-prefetch-the-leak-finder.law.test.mjs` |

## Found on the way, not part of the report

- `__tests__/smarter-poker-magazine.law.test.mjs` read the wall clock; a fixture series ending 2026-12-20 turned every
  branch red at midnight UTC on 2026-12-21. The test now passes its draft date.
- `__tests__/home-game-alerts-postgres.test.mjs` searched an email for the gate code `4321` without removing random
  ids; a v4 UUID containing `-4321-` failed it with nothing leaked. Ids are removed before the search.
- `__tests__/share-and-invite-sends-are-paced.law.test.mjs` switched a fake clock on for the whole process at import
  time. It is now on only while its own tests run.

- The refusal record itself counted test traffic: CI builds and preview deployments hold the database key, so their
  browser tests appeared as 110 refusals on `/api/trivia/rum-beacon`. `src/lib/rateLimitRefusals.mjs` now records only
  when `VERCEL_ENV` is `production`, pinned in the same law test.

- `/hub/trivia/endless` failed the mobile layout-shift budget (0.101 against 0.1) on five unrelated pull requests. The
  page drew its two buttons under a one-line loading message and then swapped in the full intro, which moved the
  buttons about 400px. The buttons now arrive with the intro (measured 0.1019 before, 0.0008 after).

- `/hub/trivia/settings` moved its button off screen when the settings arrived (0.0348 to 0.0008), the same shape as
  Endless. `/hub/trivia/study` was at 0.0245 because its heading re-wraps when the web font arrives (fixed
  the same day, see the Rajdhani note below).
- The first version of the account-counting rule checked HS256 only. Production signs sign-in tokens with ES256, so
  the rule did nothing live until the ES256 check followed an hour later. A rule about production tokens is checked
  against what production publishes before it is called done.
- `pages/_app.js` has a ceiling of 75 statically imported modules. The runaway guard is loaded after the page starts
  for that reason.
- Test suite: 38 places in 21 test files changed process-wide state at import time (fake timers, `fetch`, environment
  values, root hooks). Eight are fixed; 29 environment writes and one root hook are allowlisted by name with a count
  that may only shrink (`tests-do-not-leak-process-state.law.test.mjs`). 1,231 dated test files were run 30, 90 and
  400 days ahead; none fails except `phase31-security-txt.test.mjs`, which is meant to fail after 2027-12-09 unless
  `security.txt` is renewed.
- Test runs wrote Trivia speed samples to production; the route now stores only when `VERCEL_ENV` is `production`.
  Still open: store funnel events, invite funnel events and search telemetry are written by test browsers too.
- Signed-out people behind one address share ONE person's allowance on four routes, and no budget file says how
  many people it supports: venue search (`VENUE_SEARCH`, 120), the public club floor (`CLUB_FLOOR_REFRESH`, 120), the
  promo code check at sign-up (`PROMO_CODE_CHECK`, 30) and reels telemetry (`REELS_TELEMETRY_LIMIT`, 120). Two
  signed-out people in one room at the designed worst case pass each cap. The load-model law records the number (1)
  so it cannot change unnoticed. NOT fixed: the right size for a room is a product decision, and for the promo check a
  larger number is more guesses. The speed beacon is the one signed-out route that states its number (20 tabs).
- `/hub/trivia/study` (0.0245) and `/hub/trivia/mixed` (0.0146) are fixed: the stand-in faces for the Rajdhani heading
  font are declared per weight and per installed font in `styles/smarterdesign.css`
  (`rajdhani-fallback-keeps-heading-lines.law.test.mjs`, marker `RAJDHANI-FALLBACK-METRICS-1`). The automatic stand-in
  matched the regular weight only, and only where Arial is installed. The font is still not preloaded.

## Rules that follow

1. A route that a page calls on a timer or per keystroke gets its cap from a budget file the page also reads. A literal
   cap beside such a route is a defect.
2. A retry after a refusal waits for the time the server named. A retry inside the refused window is a defect.
3. A flow that sends one request per recipient reports the true count and keys each request so a retry cannot duplicate.
4. A guess at a secret is counted in the database, never only in server memory.
5. A test that depends on the date passes the date in.
6. A timer restarted by typing or by a live update is counted as 60000 / its delay calls a minute. If that is over the
   route's cap, the page is paced and the cap is computed (`pacedRouteBudget.mjs`); it is never allowlisted.
7. A signed-in person is counted by account. Do not add a per-address cap in front of a route that signed-in people in
   one room use together.
8. A refused write is never re-sent by shared code. Only the caller can say a write is safe to repeat.
9. "Calls per window" for a gap is `mostCallsInWindow(gap, window)`, never `Math.ceil(window / gap)`.
10. A cap is proven with a room of players at the designed worst case, on one address and on separate addresses. A new
   budget file gets a row in `many-players-at-full-pace-are-never-refused.law.test.mjs`.
11. A listener for a browser-wide event (`storage`, `focus`, `visibilitychange`) names the keys or states it cares
    about and remembers a refusal. A listener that re-reads on every event is a defect.
12. A write that only measures is stored on the live site only (`isProductionRuntime`). A route never decides that from
    whether a key is configured.
13. A wait longer than a minute is worded with its real length and is never retried automatically.
14. A request the page never waits on (telemetry, beacons) is sampled past its cap, never refused: a refusal nobody sees is not a refusal a person met.
15. A signed-out cap states how many people share an address (`SIGNED_OUT_ROOM_PEOPLE`); a cap that is one person's pace refuses the second person in the room.
16. A test that counts calls through the in-memory limiter starts and ends with empty counts (`resetRateLimitCountsForTest`): CI runs every test file in one process.
