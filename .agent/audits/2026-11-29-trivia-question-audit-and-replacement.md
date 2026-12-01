# Trivia question audit, replacement bank and 60-day no-repeat rule (2026-11-29)

## Owner direction

Dan, 2026-11-29: verify that every trivia question and answer is true, accurate and sensible,
and that no question hints at its answer. Then, at 17:06 CT: "YOU NEED TO REPLACE THE 4,520
FROM PLAY AND CREATE NEW ONES. QUESTIONS SHOULD NEVER REPEAT FOR AT LEAST 60 DAYS."

## What was audited

Every question that was servable on 2026-11-29 (6,673 rows) was read by a reviewer that
answered it cold, then compared its answer with the stored one and checked the options, the
explanation and the wording. Doubtful verdicts went to a second, independent pass.

| Outcome | Questions | File |
|---|---|---|
| Retired from play | 4,637 | `supabase/data/trivia-question-audit-2026-11-29/retire.json` |
| Corrected and kept | 1,155 | `.../fix.json` |
| Kept as written | 881 | `.../keep.json` |

Retirement reasons, as recorded in `trivia_question_quarantine.reason_code`
(`audit_20261129_<reason>`; 4,654 distinct questions in total, which includes 17 corrections
that collided with an existing question and were retired as duplicates instead):

| Reason | Questions |
|---|---|
| unverifiable (no source could confirm it) | 1,274 |
| wrong_answer | 1,213 |
| duplicate | 883 |
| nonsensical | 375 |
| ambiguous | 348 |
| multiple_correct | 155 |
| poker_logic | 152 |
| second_pass_failed | 117 |
| answer_in_question | 55 |
| giveaway_options | 34 |
| outdated | 27 |
| explanation_wrong | 21 |

Retired rows are quarantined with source `review` and demoted to quality 4, with the prior
score kept in `engine_metadata.demoted_prior_quality_score`. Nothing was deleted, and every
row's revision history is intact. Corrections went through the ordinary update path, so the
revision trigger recorded each before/after, and each kept or corrected question carries a
`human/1` review with verdict `verified`.

## What replaced them

5,233 new questions are live, all at quality 8 with a recorded review:

- **2,674 calculated questions** (`supabase/data/trivia-question-bank-2026-11-29/math.json`),
  built by `src/lib/trivia/verifiedMathQuestions.mjs`: best hand, showdown winner, river outs,
  exact turn equity, combos with blockers, pot odds / MDF / bluff theory, pot and SPR
  arithmetic, Malmuth-Harville ICM, M-ratio, stack and average-stack arithmetic. The answer is
  computed, never written. `__tests__/trivia-verified-math-questions.test.mjs` re-solves every
  question with a separate brute-force implementation, checks option balance, uniqueness and
  that no option label leaks the answer, and proves the shipped file equals a fresh build.
- **2,559 sourced questions** (`.../sourced.json`, 2,627 written; 55 matched an existing
  question's fingerprint and were not inserted, 13 more are held as duplicate aliases). Each
  was written from a page fetched on 2026-11-29 (Wikipedia, the 2026 Poker TDA rules,
  PokerNews; `engine_metadata.source_url` keeps it) and passed by a second reviewer that
  answered cold and checked the source.

Live pool after the work: 7,425 questions (before: 6,673 servable, most of them unverified). That
figure also includes the 184 chart-keyed push/fold questions shipped in parallel by #3431.
By category: rule knowledge 1,669, tournament facts 1,400, player profiles 1,031, poker
history 814, cash 735, MTT 683, ICM 456, famous hands 364, GTO theory 273.

## 60-day no-repeat is now a hard rule

Before: the selector preferred unseen questions but fell back to questions seen inside the
60-day exposure window when the unseen supply ran short. That fallback is removed
(`20261129232817_trivia_questions_never_repeat_within_60_days.sql`): both candidate queries in
`trivia_p3_candidates_v1` now exclude any question the player saw in the last 60 days. If a
player has genuinely seen every question in a mode, the roster builder reports
`insufficient_eligible_pool` and the game pages say so in plain words
(`src/lib/trivia/noRepeatPolicy.mjs`) instead of serving a repeat. Horses do not record
question history, so they never shrink a human's supply.

## Migrations

| Version | Name |
|---|---|
| 20261129231638 | trivia_question_audit_apply |
| 20261129232817 | trivia_questions_never_repeat_within_60_days |
| 20261129232951 | trivia_question_bank_verified_math |
| 20261130003701 | trivia_question_bank_sourced_verified |

The data migrations fetch their JSON from raw.githubusercontent.com at pinned commits on
`wip/trivia-question-audit-2026-11-29` and refuse to run unless the SHA-256 matches. The same
bytes are committed under `supabase/data/`. Keep that branch: it is what the pinned URLs read.
