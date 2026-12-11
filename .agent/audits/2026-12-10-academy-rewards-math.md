# Poker Academy Rewards Math (2026-12-10)

Economy (owner): 1 Diamond = 1 cent, 1 chip = 1 dollar. Academy rewards pay
Diamonds only; nothing in the Academy pays chips.

## Sources read

- `src/content/academy/curriculum.js` (`ACADEMY_PHASES[].rewardDiamonds`, `CAPSTONE_EXAM`, `ACADEMY_BONUS_REWARDS`, `academyDiamondRewardTotal()`)
- `src/content/academy/course2/course2Curriculum.mjs` (`COURSE2_REWARDS`, `course2DiamondRewardTotal()`)
- `src/lib/academy/academyRewardCatalog.mjs` (milestone key -> action key, amount, ledger reference)
- `src/lib/academy/academyRewardLedger.server.mjs` (receipt/ledger reconciliation, collector)
- `src/config/diamondRewards.js` (display catalog)
- `pages/api/training/academy/grade.js`, `course2.js`, `felt-champion-run.js`, `lab-run.js`, `practice-session.js`, `duel.js`, `lesson-complete.js`, `rewards.js`
- Production, read-only: `diamond_reward_catalog`, `award_diamonds_v2`, `fn_ca_diamond_earn_ledger` (DR7), `diamond_engine_daily_caps`, `ca_diamond_rule_modes`, `academy_milestones`, `diamond_transactions`, `academy_assessment_attempts`, `profiles.diamond_multiplier`

Every paying Academy source is a server-graded assessment. Lessons, reader
pages, streaks, practice sessions, client-scored Felt Lab runs (badge only, 0),
Friend Duels and the first-table path pay nothing.

## Amounts agree in all four places

| Action key | curriculum / course2 | diamondRewards.js | production catalog | Paid per |
|---|---|---|---|---|
| academy_phase_1_complete | 25 | 25 | 25 | lifetime, once |
| academy_phase_2_complete | 30 | 30 | 30 | lifetime, once |
| academy_phase_3_complete | 40 | 40 | 40 | lifetime, once |
| academy_phase_4_complete | 50 | 50 | 50 | lifetime, once |
| academy_phase_5_complete | 55 | 55 | 55 | lifetime, once |
| academy_zero_to_hero_graduate (capstone) | 100 | 100 | 100 | lifetime, once |
| academy_course_complete (20 course quizzes, quiz or test-out) | 5 each | 5 | 5 | once per course |
| academy_perfect_score (5 chapter quizzes + capstone at 100%) | 10 each | 10 | 10 | once per exam |
| academy_felt_lab_champion (server-graded Champion Run, 12/15) | 25 | 25 | 25 | lifetime, once |
| academy_course2_unit_complete (4 unit quizzes) | 5 each | 5 | 5 | once per unit |
| academy_course2_final_complete | 50 | 50 | 50 | lifetime, once |

All eleven catalog rows are `active`, category `training`,
`counts_toward_daily_cap = false`.

## Totals per learner

### Signup to finishing Course 1

| Source | Count | Maximum | Typical first-attempt path |
|---|---|---|---|
| Chapter quizzes (phase 1-5 exams) | 5 | 200 | 200 |
| Day 30 capstone (graduation) | 1 | 100 | 100 |
| Course quizzes (or test-outs) | 20 x 5 | 100 | 100 |
| Perfect exam bonus | 6 x 10 | 60 | 0 |
| Felt Lab Champion | 1 | 25 | 0 (optional) |
| **Course 1 total** | | **485 Diamonds = $4.85** | **400 Diamonds = $4.00** |

`academyDiamondRewardTotal()` returns `{ milestones: 300, courses: 100, perfect: 60, labs: 25, total: 485 }` (run locally).

### Course 1 to finishing Course 2

| Source | Count | Maximum | Typical |
|---|---|---|---|
| Unit quizzes | 4 x 5 | 20 | 20 |
| Course 2 final exam | 1 | 50 | 50 |
| **Course 2 total** | | **70 Diamonds = $0.70** | **70 Diamonds = $0.70** |

`course2DiamondRewardTotal()` returns `{ units: 20, final: 50, total: 70 }`.

**Signup to Course 2 graduate: maximum 555 Diamonds ($5.55), typical 470 ($4.70).**

"Typical first-attempt path" means each assessment passed once at or above its
threshold without a perfect score and without the optional Felt Lab Champion
Run. Failed attempts pay nothing and do not reduce the total; the reward is
paid on the first pass.

Outside the Academy (context only, not counted above): the signup welcome
package grants 500 Diamonds after phone verification (copy on
`/hub/verify-phone`; production shows `mint` rows of 500 for new accounts).

## Caps

- `award_diamonds_v2` wallet cap (110/day, 150 VIP; 3,300/4,500 a month) does
  **not** apply: every Academy row has `counts_toward_daily_cap = false`.
- Per-action `max_per_day`: course quiz 20, perfect 6, Course 2 unit 4, the
  others 1 per key. A refusal returns `action_limit`.
- The DR7 per-engine daily cap does apply. Academy credits classify to engine
  `catalog_v2` (`fn_ca_diamond_engine_of`), capped at 500/day (VIP 500), rule
  `DR7:user_over_daily_cap` in mode `refuse` since 2026-09-26. The cap is shared
  with every other `catalog_v2` reward that day and refuses the whole credit
  that would cross it (P0407), not a partial amount.
- A learner who tests out of all of Course 1 and Course 2 in one day could earn
  555, more than 500, so the crossing award is refused. `academyAwardVerdict`
  maps that refusal to `daily_cap`; the receipt stays at 0 with that reason,
  the reward stays earned (`isUnpaidAcademyReward`), and
  `POST /api/training/academy/rewards` retries the same ledger reference later
  ("Your N Diamonds Stay Earned; Collect Them Tomorrow"). `action_limit`,
  `catalog_pending` and `unavailable` behave the same. Verified in code; no
  production row has hit it yet.

## Production reality (read-only, 2026-12-10)

- Learners who have collected Academy Diamonds: **1**.
- Total Academy Diamonds paid: **300** (phase 1-5 = 200, graduate = 100), six
  `diamond_transactions` rows, all on 2026-12-03 between 18:31 and 18:35 UTC,
  multiplier 1.00, no duplicate references.
- `academy_milestones`: six rows for that account, all `award_reason = 'ok'`,
  receipt amounts equal ledger amounts. No unpaid (zero-Diamond) receipts.
- No course-quiz, perfect-score, Felt Lab Champion or Course 2 receipts exist
  yet. That account's passes (55 perfect chapter quizzes, 11 perfect
  capstones, 0 passed course quizzes, 2 test-outs) all predate the
  2026-12-08 catalog install of those rewards; rewards are not retroactive.
- Context: 2,107 accounts created in the last 30 days; 10 Academy enrollments
  ever; 1 of the 30-day signups has started Lesson 1.

## Inconsistencies

1. **None in amounts.** Code, display catalog and production catalog agree
   for all eleven keys (also pinned by `__tests__/academy-reward-ledger.test.mjs`).
2. **No double-pay path found.** Every award uses a deterministic per-learner
   reference (`<key>_<user>` for phases/capstone, `<key>:<user>` otherwise);
   `award_diamonds_v2` returns `duplicate` on a repeated reference and
   `already_claimed` on a repeated lifetime key, and the collector copies the
   ledger amount onto the receipt instead of paying again. A course quiz and
   its test-out share one milestone key and reference.
3. **No UI promise the server does not pay.** "+100 Diamonds Milestone"
   (capstone), "Up To 70 Diamonds" (Course 2) and the rewards card (485) match
   the server. Client-scored Felt Lab runs are documented and recorded as
   badge-only (0).
4. **Latent: the profile multiplier.** `award_diamonds_v2` multiplies every
   catalog amount by `profiles.diamond_multiplier` (1x to 10x). All Academy
   copy shows 1x amounts. Today no profile has a multiplier other than 1, so
   nothing differs in production. Reported, not changed: whether the Academy
   should ignore multipliers is a product decision, not an unambiguous fix.
5. **Flag: the only paid learner looks like an automated QA learner** (one
   account, every assessment type repeated across 2026-12-03 and 2026-12-04,
   11 capstone passes), and `fn_ca_is_fixture_account` does not mark it as a
   fixture. Its 300 Diamonds count as promotional issuance. Not changed; the
   account was not identified or probed further.

No code was changed for this audit: no inconsistency had an unambiguous,
test-covered fix.

## Addendum, 2026-12-11: First Week At The Tables

A twelfth Academy catalog row, `academy_first_week_day`, was installed with
the 7-day graduate plan (migration
`20261211160100_academy_first_week_at_the_tables.sql`).

| Action key | firstWeekPlan.mjs | diamondRewards.js | production catalog | Paid per |
|---|---|---|---|---|
| academy_first_week_day (7 days) | 5 each | 5 | 5 | once per day of the plan |

| Source | Count | Maximum | Typical |
|---|---|---|---|
| First Week At The Tables days | 7 x 5 | **35 Diamonds = $0.35** | 35 |

`firstWeekDiamondRewardTotal()` returns `{ days: 7, perDay: 5, total: 35 }`.

**Signup to Course 2 graduate with the first week completed: maximum 590
Diamonds ($5.90), typical 505 ($5.05).** The 555 above is unchanged; the
first week is earned after Course 1 graduation and sits outside both course
ladders.

How it is paid and bounded:

- Same path as every Academy reward: the `academy_milestones` receipt
  `academy_first_week_day:day-<n>` first, then `award_diamonds_v2` under the
  reference `academy_first_week_day:day-<n>:<user>` (`payFirstWeekDay` in
  `src/lib/academy/firstWeekPlan.server.mjs`). A repeated reference returns
  `duplicate`; a refusal leaves the receipt at 0 and the reward collectible
  through `POST /api/training/academy/rewards`. Diamonds only, never chips.
- Only seven targets exist (`day-1` to `day-7`), so no eighth payment can be
  keyed. The evidence row is `academy_first_week_days`, written by the service
  role only: `PRIMARY KEY (user_id, day_number)` completes a day once and
  `UNIQUE (user_id, completed_on)` allows one day per America/Chicago date.
  The catalog row's `max_per_day = 1` uses the same Chicago day.
- The server requires a Course 1 graduate with saved Play Within Your Limits,
  the days in order, the goal ticked and the day's hand answered. The reward
  is for doing the day, not for answering the hand correctly.
- Caps: `counts_toward_daily_cap = false` like the other eleven rows, so the
  110/day wallet cap does not apply; the DR7 `catalog_v2` engine cap (500/day)
  does, with the same `daily_cap` receipt and later collection.
- The latent multiplier in item 4 above applies here too: at a 10x
  `profiles.diamond_multiplier` a day would pay 50. No profile had a
  multiplier other than 1 when this was written.

`__tests__/academy-first-week-and-limits.test.mjs` pins 35 and 590.
