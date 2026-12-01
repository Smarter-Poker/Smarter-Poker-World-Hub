# Trivia integrity sweep, 2026-11-30

Owner direction (Dan, 2026-11-29 21:34 CT): check Trivia for every bug, gap, stub, error,
regression and wiring issue; fix each at the root; then work out why each broke and harden it
so it cannot regress. Scope taken: the whole Trivia system built or changed on 2026-11-29
(Nightly tournament, 1v1, solo modes, the question pipeline, diamonds, pushes), including the
workers-service jobs that feed it.

Four read-only audits ran in parallel (API routes, pages and components, the live database, the
question pipeline and tests). This note records the database fixes installed in this PR; the
client, server, pipeline and workers fixes are recorded in their own PRs and summarised at the
end.

## Database fixes (installed 2026-11-30, 04:07-04:14 UTC)

### 1. Model self-checks were admitting questions into play
- **What broke:** the automatic writer (`pages/api/cron/generate-trivia.js`, grok-3-mini)
  reviewed its own questions with two cold answers from the same model
  (`trivia_record_question_review_v1`, prompt `cold-answer/1`). Two agreeing answers set
  `audit_verified = true`, and the question was servable at once.
- **Evidence:** of the 278 questions that check ever passed, the 2026-11-29 full audit had to
  quarantine 179: 35 wrong answers, 37 unverifiable, 56 duplicates, 21 ambiguous, 18
  nonsensical and others. It was still admitting about 6 questions a day.
- **Why:** the Phase 3 review design treated the cold-answer agreement as verification. Nothing
  separated a model agreeing with itself from an independent review.
- **Fix** (`20261130040706_trivia_eligibility_requires_full_review`): a question is servable
  only when the revision being served has a verified full review (`human/1`: the rubric review
  used by the audit, the verified-math solver and the sourced bank). Every one of the 7,425
  questions then in play already had one, so nothing that passed the audit left play. The cold
  answer still runs as a screen: a failure still demotes the question.
- **Hardened:**
  - The migration aborts if anything servable lacks a full review.
  - `__tests__/trivia-integrity-guards-2026-11-30.test.mjs` fails if any later redefinition of
    the eligibility view drops the rule, or counts a cold-answer review as a full review.

### 2. Questions that print their own answer
- **What broke:** "What is the ranking order from highest to lowest for: straight flush, four
  of a kind, full house?" had the correct option in exactly that order. A second question did
  the same, lowest to highest.
- **Why:** no automatic check compared the answer with the question text.
- **Fix:**
  - Both questions are quarantined.
  - Eligibility now rejects `answer_in_question`: the correct option's text (12 or more
    characters) appears in the question and no other option does.
  - The 12-character floor stops it rejecting a fair side-pot question that names "Player A" in
    its story. The rehearsal caught that case before the migration was installed.
- **Hardened:** the same guard test.

### 3. Daily could repeat a question inside 60 days
- **What broke:** Daily serves one shared roster per Chicago day. `trivia_start_solo_session_v3`
  built it with an empty player list, so the 60-day no-repeat rule (made hard on 2026-11-29 in
  `20261129232817`) never applied to it. A player could meet in Daily a question they had seen
  that week in another mode. A solo game could also serve a question that later landed in the
  same day's Daily roster.
- **Why:** the hard rule was added to per-player selection only; the shared-roster path
  predates it.
- **Fix** (`20261130040904_trivia_daily_no_repeat_and_horse_parity`):
  - Daily draws only from questions no player has seen inside the window.
  - A question on any Daily roster inside the window is reserved from every other mode.
- **Hardened:**
  - The guard test fails if either clause leaves `trivia_p3_candidates_v1`, or if Daily goes
    back to an empty player list.
  - The health check now raises a critical alarm on ANY repeated item. Before, it alarmed only
    above 20%.

### 4. Horses earned nothing from their sessions, and could not place in the championship
- **What broke:**
  - `trivia_p3_finalize_session` and `trivia_p3_finalize_session_v4` wrote question history,
    category mastery, daily plays, question statistics and achievement events only when
    `actor_type = 'human'`. 2,216 horse sessions in 30 days earned none of them.
  - `trivia_monthly_championship_standings_v1` excluded horses by default, and the month-end
    awards and the status view passed `false` explicitly, so a horse could never qualify or
    receive a badge.
- **Why:** the same pattern as the 2026-08-27 rake filter: an `is_horse`-style branch written to
  leave horses out of something a human gets (CLAUDE.md 10.5).
- **Fix:**
  - Finalization runs for every player.
  - The standings include horses by default, and so do both callers.
  - No championship month had been finalized (`trivia_championship_awards` was empty), so
    nothing awarded was rewritten.
  - The achievement events are a log that nothing pays diamonds from, so no new diamonds are
    created.
  - Recording horse history also means horses obey the same 60-day no-repeat rule.
- **Hardened:** the guard test fails if a later redefinition gates finalization on
  `actor_type = 'human'` again, or excludes horses from the standings or the awards.

### 5. The health check could not see the failures that now matter
- **What broke:**
  - The thin-profile check counted total supply only. `solo.icm` needs 4 easy, 10 medium and
    6 hard questions per game against 3 easy, 3 medium and 450 hard: zero games at the intended
    mix, while the check reported about 22.
  - The stalled-review alarm reset on a single review while the queue grew to 3,225.
  - Nothing measured how long the shared rosters can run before they exhaust the pool.
- **Fix** (`20261130041232_trivia_health_sees_supply_and_repeats`):
  - Per-difficulty thin-profile check.
  - `TriviaRosterRepeatRateHigh` is critical on any repeat, in solo, 1v1, Daily and the
    Nightly plan.
  - New alarms: `TriviaReviewQueueBacklog` (over 300 waiting), `TriviaNightlyRunwayLow` (under
    14 nights of fresh questions per difficulty) and `TriviaDailyRunwayLow` (under 30 days).
  - New metric: `empty_profile_categories`.
- **First readings:**
  - Nightly runway: 82 nights. Daily runway: 669 days.
  - Thin profiles: ICM (easy and medium), MTT (hard) and Cash (medium).
  - Review queue: 3,225.
- **Hardened:** the guard test pins each alarm.

### 6. Missing foreign-key indexes
- **Fix:** four covering indexes, flagged by the performance advisor, on
  `trivia_session_answers`, `trivia_question_reviews` and `trivia_roster_snapshot_items`.
- **How:** built `CONCURRENTLY` one at a time, so no writer waited, then recorded by
  `20261130041358_trivia_fk_indexes` (a no-op where they exist). The live-table DDL guard
  refused the first attempt inside the health migration's transaction, which is why they
  are separate.

### 7. The reminder contract still said 15 minutes
- **What broke:** `trivia_nightly_reminder_status_v1` and `trivia_nightly_reminder_toggle_v1`
  returned `reminderLeadMinutes: 15`. The dispatcher has pushed 3 minutes before the start
  since 2026-11-29.
- **Why:** the lead change edited the dispatcher only.
- **Fix:** both functions now report 3
  (`20261130041730_trivia_nightly_reminder_lead_is_three_minutes`). The migration first asserts
  the dispatcher's own lead is 3.
- **Hardened:** the guard test.

### 8. Four computed ICM questions marked a wrong answer
- **What broke:** four questions from the 2026-11-29 verified-math bank have an exact ICM equity
  of a half dollar. Example: Player C, 2,500 of 15,000 chips, $50/$30/$20 payout:
  1/6 x 50 + 1/4 x 30 + 7/12 x 20 = $27.50.
  - No whole-dollar option is the single right answer.
  - The stored key ($27) came from floating-point rounding of 27.4999...
- **Why the test missed it:** the generator and the test's "independent" solver both computed in
  floating point and rounded the same way, so they agreed on the wrong key. Two implementations
  are only independent if they can disagree.
- **Fix:**
  - The new exact solver (`src/lib/trivia/verifiedMathSolver.mjs`, BigInt over every finishing
    order, PR #3454) re-checked all 2,674 bank questions. These four were the only
    disagreements. They are quarantined
    (`20261130042451_trivia_quarantine_icm_half_dollar_answers`).
  - The generator now refuses half-dollar equities.
- **Hardened:**
  - The refill lane re-solves every question exactly at run time, and drops any disagreement
    before insert.
  - The refill test runs the exact solver over six seeds and every kind.

## How each migration was installed

Every migration pins the md5 of the definition it rewrites, makes exact single-match text
replacements, and asserts its result in a postflight. Each was first run inside a transaction
ending in ROLLBACK against production, then installed once.

The first attempt was refused twice: once by the engine-maintenance hold (released at
04:05:00 UTC) and once by my own over-broad give-away rule. Each time the change was fixed
and run once more; nothing was retried blindly.

| Version | Name |
|---|---|
| 20261130040706 | trivia_eligibility_requires_full_review |
| 20261130040904 | trivia_daily_no_repeat_and_horse_parity |
| 20261130041232 | trivia_health_sees_supply_and_repeats |
| 20261130041358 | trivia_fk_indexes |
| 20261130041730 | trivia_nightly_reminder_lead_is_three_minutes |
| 20261130042056 | trivia_eligibility_view_explicit_access |
| 20261130042451 | trivia_quarantine_icm_half_dollar_answers |


## Source-record recovery

This authorized follow-up reconciles the migration source records previously
proposed in PRs #3449, #3451, #3462 and #3463 through the existing #3451 branch.
The earlier public audit above is preserved byte-for-byte. The owned working
branch is `fix/trivia-integrity-db-2026-11-30`; the recovery operator is the
current `header-shine` agent.

The source files match the installed-reader bodies, including terminal
newlines, and the baseline is the union with current main. No migration is
executed or replayed. The question-bank files reuse the original public blobs
from #3462. The chart payload matches the already-public proposal data; its
record now uses the installed SQL form. The other proposals and their runtime
or generator follow-ups remain open.

The publication delta was checked against the existing public branches. It
adds source-record provenance and verification status; the detailed recovery
analysis remains in the private handoff. No production evidence export is
included as a new audit appendix.

Local verification completed for the source tree: exact body and baseline
checks passed, the lineage admission checker passed against pinned schema
history, all existing Trivia integrity guards passed, and the full registered
guard suite passed its non-native cases. The PostgreSQL cases supported by
this host passed. The unchanged native checks that require Unix-domain
sockets cannot start on this host and remain required in hosted CI. The
Training inventory was regenerated and reproduces current main exactly.
Ordinary commit and complete pre-push hooks passed before submission; the
final reduced audit requires its own fresh complete hook result.

Acceptance remains protected checks, squash integration and canonical
publication with live revision verification. The PR records the tested tree,
submitted revision and remaining provider results as each stage completes.
No engine or schema activation is required by this source-only recovery.

Full current root, publishing, path and checkpoint references were read on
resumption at 2026-11-30T23:05:49.884Z. Policy version 2.9; manifest SHA-256
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.
