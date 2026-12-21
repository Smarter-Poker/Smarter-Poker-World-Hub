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

## Rules that follow

1. A route that a page calls on a timer or per keystroke gets its cap from a budget file the page also reads. A literal
   cap beside such a route is a defect.
2. A retry after a refusal waits for the time the server named. A retry inside the refused window is a defect.
3. A flow that sends one request per recipient reports the true count and keys each request so a retry cannot duplicate.
4. A guess at a secret is counted in the database, never only in server memory.
5. A test that depends on the date passes the date in.
