# Trivia integrity sweep, part 2 (2026-11-30, 04:45-05:20 UTC)

Follow-up to `2026-11-30-trivia-integrity-sweep.md`. Each item says what was
wrong, why it broke, what fixed it and what stops it coming back.

## 1. Solo ICM games could not be built at their own difficulty mix

**What was wrong.** `solo.icm/roster@1` asks for 4 easy, 10 medium and 6 hard
questions a game. After the 2026-11-29 audit pulled the unverified bank, the
servable ICM pool was 3 easy, 3 medium and 450 hard. Games still built, about
85% hard, and the same six easy and medium questions came back for every player.

**Why.** The verified-math generator had one ICM kind, and it was hard. Nothing
measured supply per difficulty, so the shortfall was invisible until the audit.

**Fix.** `20261130050334_trivia_icm_easy_medium_verified_backfill` (installed
05:03 UTC, once, after a rolled-back rehearsal that returned the same numbers):
300 computed questions, 120 easy (equal stacks, winner-take-all) and 180 medium
(heads-up, flat lower prizes), each re-solved by the independent exact solver
and given a verified full review. Read back: 300 rows, 0 skipped; ICM servable
pool now easy 123, medium 183, hard 446. The data file is committed at
`supabase/data/trivia-question-bank-2026-11-30/icm-backfill.json` (SHA-256
4b6bb602...4c9174, the hash the migration checked) and was served to the
install from the pinned commit 7b0ca3e2 on `wip/trivia-icm-backfill-data-2026-11-30`.

**Still thin after it.** By the games each difficulty could fill before a
player meets a repeat, the health check still reported ICM medium at 18, cash
medium at 25 and MTT hard at 8, against its target of 30. MTT hard had no
verified question kind at all, so no refill could ever have stocked it.

**Second fix.** Two MTT hard kinds (PR #3454): `shove_expected_stack` (the
expected stack after a small-blind shove, in whole chips) and
`shove_break_even_call_rate` (the highest call rate at which the shove still
matches folding, to the nearest percent, refusing an exact half). The
independent solver values the spot outcome by outcome in exact integers and
finds the break-even by bisection, not by the writer's closed form.
`20261130051253_trivia_thin_cells_verified_backfill` (installed 05:12 UTC, once,
after a rolled-back rehearsal with identical numbers) added 433 questions:
170 MTT hard, 168 ICM medium, 71 cash medium and 24 cash hard. Read back: 433
rows, 0 skipped; ICM medium 351, MTT hard 221, cash medium 329. The health
check's thin-profile list is now empty. Data: `thin-cells-backfill.json`
(SHA-256 5b651010...a382), served from pinned commit 87ae3332.

**Hardening.** The health check reports supply per difficulty
(`thin_profiles`, part 1 section 5), and the daily verified refill (PR #3454)
stocks every category and difficulty that has a verified kind toward its
60-day target. MTT hard is now one of those cells, so the refill keeps it
stocked instead of it draining again.

## 2. Every pull request failed Pre-Deploy on the room-count snapshot

**What was wrong.** CI's live contract fails when the checked-in room-count
snapshot (`src/lib/venueCount.mjs`) claims more rooms than the database lists.
Overnight Poker Near Me corrections retired rooms (464 to 455, Florida 31 to 30,
Illinois 13 to 12 and six other states), so every open PR, including ones that
never touch venues, went red.

**Why.** The corrections were installed straight into the shared database
before their pull requests merged, and the snapshot lives in the repository.
The contract compares the repository to the database, so the first change to
the data breaks everyone else's CI until somebody lowers the snapshot.

**Fix.** PR #3456 sets the snapshot to the live read: 455 listed (label 450+),
every state and game figure at or below both live and the checked-in directory
snapshot, the total equal to the per-state sum. The crawler files carry the
label the build writes from live data (rewritten with the build's own
`refreshFileContent`). Two side effects surfaced and were fixed in the same PR:
a scraper comment reading "Target: 450+ venues" became a hard-coded room count
the moment the label landed on 450+, and the Training inventory pins the line
numbers of the venue constants, so it was regenerated.

## 3. The browser race proof pressed a control that no longer exists

**What was wrong.** The Chromium and WebKit footer contract failed on PR #3452
in the one step that runs a real browser: `scripts/trivia/browser-race-proof`
waited for a Difficulty button group.

**Why.** PR #3452 removed the Endless Difficulty settings row because nothing
reads that preference. The race proof used that row to prove an old account's
cloud read cannot overwrite a new account's preferences, and the source-level
tests cannot see what a browser script presses.

**Fix.** The three settings race cases drive Feedback Intensity, which uses the
same ChoiceRow, cloud read and CAS write. The asserted value is Low, not the
default High, so a reset to defaults cannot pass for a preserved preference.

**Hardening.** Guard (6b) in `__tests__/trivia-client-wiring-20261130.test.mjs`:
every group the proof drives must be a ChoiceRow the settings page renders, its
buttons must be that row's options, and every preference it seeds must still be
editable. It fails on the old proof.

## 4. Eight policy modules still refused real question ids

**What was wrong.** 167 live questions carry ids outside RFC-4122
(`00830eac-0670-c443-e16d-...`). PR #3452 moved the client and the paid-skip
route to the shared `isUuidShape`, but award, high-score, integrity/Elo,
operations, paid-skip, PvP settlement, receipt and solver-EV policies still used
the strict pattern and would refuse a record naming one of those questions.

**Fix and hardening.** All eight read `UUID_SHAPE_RE` from
`src/lib/trivia/uuidShape.mjs`. The exemption list in guard (9) is empty, so
the strict pattern cannot return anywhere in the trivia tree. 231 tests across
the 24 files that import these modules pass.

## 5. The economy break-even reported a tenth of the real Diamond amounts

**What was wrong.** `computeAnalyticalBreakEven` fixed the Nightly entry at 10,
the pool at 9 and the PvP payout at 1.8 by hand. The head-count break-evens are
scale-free and stayed right; the treasury draw and platform net it reported
were a tenth of the real figures after nightly@2 raised the entry to 100.

**Fix and hardening.** The closed form reads the fee, the per-entry rake and
the payout multiple from the rules registry and states that basis in its
output. Under nightly@1 it reproduces the old output exactly; under nightly@2
the equal-skill treasury draw is 105 horses x 10 rake = 1,050. A source guard
refuses a hand-fixed fee, pool or payout coming back.

## 6. An operator's approval no longer put a question in play

**What was wrong.** The admin curation queue (`/admin/trivia-pool`, Approve)
calls `trivia_pool_batch_curate_v1`, which set `audit_verified = true` and
nothing else. Since part 1's `20261130040706`, play also requires a verified
`human/1` full review of the served revision, so an approved question stayed
out of play as `no_full_review`.

**Why.** Part 1 closed the hole where a model's self-check admitted questions
by requiring a human review, but the one human review path in the product was
not wired to record one. Written (non-computed) questions therefore had no
route into play at all: the 3,265 in the review queue could be screened, never
served.

**Fix.** `20261130052617_trivia_operator_approval_is_a_full_review` (installed
05:26 UTC; preflight md5 dfe50add..., installed 018befdc...): an approval now
records a verified `human/1` review on each question's current revision, by
`operator:<id>`, and reports `full_reviews_recorded`. Rehearsed first in a
rolled-back block, where a queued question moved from `{audit_unset,
no_full_review}` to eligible. No approval had ever been made
(`trivia_operator_events_v1` holds no approve batch), so nothing needed
backfilling. PR #3463 carries the migration record, forwards the count through
the API, and the approve confirmation says how many questions went into play.

**Hardening.** `__tests__/trivia-followups-20261130.test.mjs` pins the review
the approval records and the count the page shows.
