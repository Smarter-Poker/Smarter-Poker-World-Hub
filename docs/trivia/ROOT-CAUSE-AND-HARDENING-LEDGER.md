# Trivia: Root Cause and Hardening Ledger

Every Trivia defect fixed from 2026-11-29 to 2026-12-01, why and how it broke, and the
gate that now stops it coming back. Read this before changing the Nightly tournament,
1v1, the question pool, the treasury or the reminders. Details and evidence live in
`.agent/audits/2026-11-30-trivia-integrity-sweep.md` and `...-part-2.md`.

## The method (every agent, every fix set)

Owner standing rule. After finishing a set of fixes:

1. **Sweep.** Check the changed area and its callers for bugs, gaps, stubs, errors,
   regressions and wiring issues (trigger, wiring, authorization, persistence, consumer,
   observable result).
2. **Prove each fix is a source fix.** It lives in the owning code, schema, constraint
   or configuration. No cron, watcher, reconciler, repair loop or one-time data edit
   presented as the fix.
3. **Root-cause each one.** Write down why it broke and how (the design assumption that
   failed, not only the symptom).
4. **Harden each one.** Add the gate that fails if it regresses: a constraint, a migration
   assertion, or a test that runs in a required check. A test file that no required check
   runs is not a gate (`__tests__/_test-guards-exist.test.mjs` imports every test).
5. **Record it here** (one row per fix) and include this method in every handoff prompt.

## Ledger

| # | Defect | Why and how it broke | Source fix | Regression gate |
|---|--------|----------------------|------------|-----------------|
| 1 | Nightly never played out for a human (2026-11-28) | The page auto-called `view` (resume) for a seat that had never opened, got `no_session`, and its Retry repeated the same call; `open` was never sent, so the seat became a no-show | Page auto-opens a live round with the server `open` action; one working Play Round Now button (PR #3420) | `__tests__/trivia-nightly-autoplay.test.mjs` |
| 2 | 1v1 against horses silently kept searching since Nov 24 | The pvp horse gate needs 25,000 in the treasury; the 10% horse rake left the treasury every night, so it drained to 24,160 | Mint top-up inside `trivia_ledger_treasury_guard` (below 60,000 → 100,000) before any subsidy or payout; rake recycled after settlement (`20261129211629`, `20261129211833`) | `__tests__/trivia-nightly-entry-push-mint.test.mjs`; `trivia_ledger_health_v1` treasury findings |
| 3 | Entry was 10 Diamonds | Rules version still priced at 10 | New rules version at 100 through the audited reprice door (`20261129211629`) | `trivia-nightly-entry-push-mint.test.mjs` |
| 4 | No 3-minute reminder, only for Remind Me tappers | Reminder lead was 20 minutes and only for subscribers; the contract function still said 15 after the dispatcher changed | Every entrant at T-3; round-live push per round (`20261129211629`, `20261130041730`) | `trivia-nightly-entry-push-mint.test.mjs`, `trivia-integrity-guards-2026-11-30.test.mjs` |
| 5 | Nov 28 entrant lost 10 Diamonds | Consequence of #1 | One-time make-whole (`20261129214340`); not a fix, the fix is #1 | n/a |
| 6 | 4,654 wrong, unprovable, duplicate, ambiguous or give-away questions | The model writer checked its own questions; two agreeing model answers made a question servable | Full audit, quarantine with reason, 5,233 verified replacements; servable only with a verified full review of the served revision (`20261130040706`) | `trivia-integrity-guards-2026-11-30.test.mjs`; migration aborts if anything servable lacks a full review |
| 7 | Questions could repeat inside 60 days | Exclusion lived in per-player selection only; Daily's shared roster never checked history | Hard 60-day exclusion in the selector and in Daily, Daily questions reserved (`20261129232817`, `20261130040904`) | `trivia-no-repeat-policy.test.mjs`; health alarms on any repeat (`repeat_rate_7d`) |
| 8 | Questions printed their own answer | No check compared answer text to question text | Eligibility rejects answer-in-question (`20261130040706`) | `trivia-integrity-guards-2026-11-30.test.mjs` |
| 9 | Horses earned nothing and were left out of the monthly championship | An `is_horse` branch written to exclude horses from one thing excluded them from everything | Finalization and championship treat horses as players (`20261130040904`) | `trivia-integrity-guards-2026-11-30.test.mjs` |
| 10 | Four ICM questions marked a wrong answer | Generator and test solver shared the same rounding, so the "independent" check agreed with the bug | Quarantined; independent solver with its own arithmetic (`20261130042451`, `src/lib/trivia/verifiedMathSolver.mjs`) | `trivia-verified-math-questions.test.mjs`, `trivia-verified-math-refill.test.mjs` |
| 11 | Solo ICM games could not be built at their difficulty mix | The only ICM generator labeled everything hard; nothing refilled easy and medium | Verified backfills (`20261130050334`, `20261130051253`) and the daily verified-math refill (PR #3454) | health `thin_profiles` and per-difficulty supply; refill tests |
| 12 | An operator's approval no longer put a question in play | #6 made a full review mandatory; Approve only set `audit_verified` | Approve records the full review (`20261130052617`, PR #3463) | `trivia-followups-20261130.test.mjs` |
| 13 | Paid Skip refused 167 questions; policy modules refused real ids | A UUID shape check stricter than the ids the database issues | One shared `uuidShape.mjs` (PR #3452) | `trivia-client-wiring-20261130.test.mjs` |
| 14 | Fake Resume when a mode ran out of fresh questions | The refused start left a resume pointer behind | Refused starts retire the pointer; the page says the pool is exhausted (PR #3452) | `trivia-client-wiring-20261130.test.mjs` |
| 15 | Server routes reported success shapes on failure; dead write paths | Legacy routes kept after the v3 engine | Honest statuses, retired routes return 410 (PR #3453) | `trivia-server-hardening-20261130.test.mjs` |
| 16 | Pool guard measured raw rows and a retired Daily tag | Written before the eligibility view and the v3 Daily roster | Guard reads the servable view and today's roster (PR #3453) | `trivia-server-hardening-20261130.test.mjs` |
| 17 | Economy break-even showed a tenth of real amounts | Simulation still assumed the 10-Diamond entry | Reads the live rules version (PR #3453) | economy simulation tests pin both prices |
| 18 | Every PR failed Pre-Deploy on the room-count snapshot | The directory shrank as duplicates were retired; the snapshot is a hand-kept lower bound | Snapshot lowered to live (#3464); stale #3456 closed | CHECK 25 in `scripts/ci/check-live-contracts.mjs` |
| 19 | Every PR failed CHECK 24C from 05:00 UTC on 2026-12-01 | The training cap harness aged rows with `now() - N months` in the session zone; on a UTC runner that landed inside the current Chicago month in the first hours of each UTC month | Harness server runs in America/Chicago and pins `PGTZ` (#3469) | The harness refuses to run in any other zone; reproduced failing under `TZ=UTC` before the fix |
| 20 | Every PR failed the tour stop suite from 2026-12-01 | Its fixture stop was dated 2026-12-01 and the handler classified against the real clock | The suite pins `Date` with `mock.timers` (#3470) | Moving the pin past the fixture date reproduces the failure |
| 21 | Every PR failed the training surface inventory after #3447 and #3449 merged together | A generated inventory is checked per PR against the main of that moment; two PRs that each passed left main one test behind | Inventory regenerated (#3463) | `training-surface-inventory.test.mjs`; the repo has no merge queue, so generated artifacts can still skew when two PRs merge close together |
| 22 | 1v1 and Nightly horse gates could refuse for lack of Diamonds | The gates read the treasury reserve but never minted; the Mint top-up lived only in the subsidy and payout guard, so any debit outside it (the Nov 29 make-whole repair) could leave the reserve short. The Nightly reserve still assumed the 10-Diamond entry | Each horse gate mints to reserve before it reads it; reserve restated as 140 x 100 (`20261201114826`) | `__tests__/trivia-horse-gates-mint-first.test.mjs` (fails without the migration); migration postflight asserts order and both gates pass |
| 23 | Review queue grew to 3,302 unservable model questions; health alarm fired permanently | The scheduled writer kept producing model questions after a person's full review became mandatory, and nobody reviews that queue on a schedule | Scheduled runs write no model questions (`?generate=N` only); the backlog parked with reason `model_written_never_fully_reviewed`, nothing deleted (`20261201114838`) | `trivia-verified-math-refill.test.mjs` pins the opt-in and that the cron path never requests generation; migration postflight asserts the servable pool did not move |
| 24 | A report could clear and put a bad question back without review | One valid report already hid a question (the `open_report` reject reason), but the quarantine waited for three reporters, so closing the report re-admitted it | Eligibility policy 2: the first valid report quarantines it until reviewed (`20261201152646`) | `trivia-pool-quality-20261201.test.mjs` |
| 25 | Difficulty labels were never checked against how players did | The label was fixed at writing time and lives in the immutable revision | Human answers counted at write time; at 30 answers the eligibility view serves the measured difficulty; horse answers excluded (`20261201191122`) | `trivia-pool-quality-20261201.test.mjs`; migration postflight keeps the full-review and give-away rules |
| 26 | GTO Scenarios was empty in every roster | All 3,379 old questions were ungraded action decisions and were retired | 863 solved-chart spot questions, answers read from the chart and re-checked by a separate script (`20261201154929`, PR #3492) | `trivia-gto-scenarios-solved-spots.test.mjs`; health `empty_profile_categories` |
| 27 | The same fact was asked many times in one game (up to 28 versions) | The Nov 29 audit checked each question alone; reworded duplicates and model questions with unverified details passed one by one | 1,804 duplicates and 25 wrong or unverifiable questions retired, one sourced keeper per fact (`20261201191340`) | `trivia-pool-quality-20261201.test.mjs`; migration postflight proves every roster still builds |
| 28 | Famous Hands and GTO Theory were thin | Model writing was retired and only math was refilled automatically | 783 sourced questions, each passed by an independent reviewer who answered cold and re-fetched the source (`20261201191336`) | `trivia-pool-quality-20261201.test.mjs` (pins the bank file and the review recording) |
| 29 | Seven test suites could start failing on a calendar date | Fixtures were dated and the code read the wall clock | Clocks pinned; a law test guards them (PR #3497) | `a-dated-fixture-pins-its-clock.law.test.mjs` |
| 30 | Trivia Lobby home page (`/hub/trivia`) still showed `Prize Pool: 0 Diamonds` all day and hid `Your First Nightly Is Free` | PR #3495 added `projectedPrizePool`, `projectedEntrants`, `prizePoolBasis`, and `viewer.firstNightlyFree` to the server DTO and `/hub/trivia/tournaments`, but left the lobby allowlist (`competitiveLobbyModel.mjs`) dropping all five fields and `CompetitiveLobbyBriefing.jsx` rendering raw `estimatedPrizePool` | Allowlisted the display-safe projection/free-entry fields in `competitiveLobbyModel.mjs`, exported `getLobbyPrizePoolDisplay` and `formatLobbyHorseMetric`, and wired them + `Free (First Nightly)` CTA into `CompetitiveLobbyBriefing.jsx` | `trivia-nightly-hardening-20261201.test.mjs`, `trivia-competitive-lobby-phase-7.test.mjs` |
| 31 | Time-bounded Trivia Web Pushes (`trivia_round_open`, `trivia_nightly_invite`) defaulted to 24-hour TTL and `trivia_nightly_reminder` kept the old 20-minute TTL | `push-dispatch.js` only expires events listed in `EVENT_TTL_SECONDS`; the 5-minute round-live push and noon/7:30 PM invites were never added, and the 3-minute reminder kept the legacy 7:45 PM `20 * 60` TTL | Added `resolveEventTtlSeconds(row)` and `EVENT_TTL_SECONDS` entries in `push-dispatch.js` (`trivia_nightly_reminder: 8 * 60`, `trivia_round_open: 5 * 60`, `trivia_nightly_invite: 30 * 60` / `8 * 60 * 60` for noon) plus digest labels | `trivia-nightly-hardening-20261201.test.mjs`, `trivia-push-worker-rt.test.mjs` |
| 32 | Entered Nightly players saw `Remind Me At 7:57 PM CT` (OFF) and never saw `Enable Device Push Alerts` | Auto-enrollment into `trivia_nightly_reminders` runs at 7:57 PM CT, so before then `trivia_nightly_reminder_status_v1` returned `optedIn: false`, leaving `NightlyReminderButton` off and hiding the device-push opt-in CTA | Passed `entered` from `pages/hub/trivia/tournaments.js` to `NightlyReminderButton`; entered players immediately show armed alerts and surface `Enable Device Push Alerts` | `trivia-nightly-hardening-20261201.test.mjs`, `trivia-wave4-lobby-push-laws.test.mjs` |
| 33 | Daily question cron (`generate-trivia.js`) tagged retired `trivia_questions.daily_date` twice and judged `summary.ok` solely on that legacy column | Legacy Phase B and its post-audit reconciliation stayed active after v3 Daily moved to `trivia_roster_snapshots` (`solo.daily/roster@1`), mutating `daily_date` twice and ignoring Phase V refill health | Replaced automatic legacy `daily_date` tagging with `checkV3DailyRoster(supabase, todayCST)` (opt-in `?legacyRoster=1` only), removed the duplicate pass, and computed `summary.ok` from Phase V refill + v3 Daily servability | `trivia-nightly-hardening-20261201.test.mjs`, `trivia-verified-math-refill.test.mjs` |

## How new sourced questions are added (the repeatable lane)

1. A writer fetches a reputable page and writes questions only from what it states, keeping `source_url` and a verbatim quote.
2. A second, independent reviewer answers each cold, re-fetches the source, and fails anything wrong, unprovable, duplicated (against the live pool too), two-answer or give-away.
3. Only passes are committed to `supabase/data/trivia-question-bank-<date>/` and installed by a migration that pins the file by commit and SHA-256 and records a verified `human/1` review for each.
4. Before any install that removes questions, rehearse it in a rolled-back block and confirm `trivia_question_health_v1(false)` still builds every roster.

## Known limits (not defects, recorded so nobody rediscovers them)

- Survival needs 12,000 distinct questions per player per 60 days; the pool held 8,396 on
  2026-12-01. The daily verified refill adds up to 300 a day against the 60-day demand
  model, so the gap closes over about two weeks; a heavy Survival player who exhausts the
  pool first is told so and offered another mode.

## Features (not defects)

- **Nightly acquisition (2026-12-01).** The last two Nightlies had no human entrant.
  * *Projected Prize Pool:* `trivia_tournament_instance_dto` publishes `projectedPrizePool`,
    `projectedEntrants` and `prizePoolBasis` from `trivia_nightly_projected_pool_v1`: the field the
    engine fills at registration close (every seat to `bracket_capacity` while horses are on, see
    `trivia_tournament_population_finalize`) times the entry less rake. Nov 29 and Nov 30 each
    settled at 256 x 90 = 23,040, which is what it shows. The page shows the projection before the
    field locks (with "Prize Pool So Far" beside it once anyone has entered) and only the real
    pool afterwards.
  * *Invites:* `trivia_dispatch_nightly_invites_v1` writes a noon and a 7:30 PM CT push to
    `push_outbox` for recent players (any mode, 30 days) with an active subscription who have not
    entered and have not turned "Nightly Invites" (`nightly_invites`) off. Horses never. The unique
    index `push_outbox_trivia_nightly_invite_once` makes it once per player per night per invite.
    Called by the Open Claw nightly tick inside its windows, exactly like the 3-minute reminder.
  * *Your First Nightly Is Free:* a human whose account is at least 24 hours old and who has never
    entered a public Nightly enters free once. `trivia_ledger_first_nightly_free_entry` funds the
    100 Diamonds from `treasury:trivia` through `trivia_ledger_treasury_guard` (the Mint top-up)
    and `trivia_nightly_first_entry_grants` (PRIMARY KEY user_id, append-only) makes it once per
    account. A prize won on a free entry pays the player (`trivia_settlement_settle` returns only
    horse prizes to the treasury); a refund of a free entry returns to the treasury.
  * Gates: `__tests__/trivia-nightly-acquisition.test.mjs`, the migrations' postflight assertions,
    and a rolled-back production rehearsal (free entry, balanced journal, prize to wallet,
    idempotent invites, opt-out, entrant and horse exclusion, `trivia_ledger_health_v1` healthy).
  * Install note: table and index DDL ship in their own migrations, because the live-table DDL
    guard refuses table DDL in any message that also names the player profile table.
