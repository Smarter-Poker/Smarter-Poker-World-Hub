# The Poker Academy reads as one course, and pays Diamonds for getting things right

December 8, 2026. Owner request: audit all 100 lessons for players who start with no poker knowledge, make the course flow from what a card is to playing for real, and audit and improve the Diamond rewards.

## Course order

Lesson ids are slots. Content moved between slots; every lesson-keyed file moved with it (phase lessons, question bank `reviewLessonId`, transfer examples, reader intro illustrations, reader pages, beginner practice, Felt Lab spots, mastery intelligence, lesson videos). The production migration `20261208213100_academy_bonus_reward_catalog_and_lesson_order.sql` moves each learner's `academy_lesson_progress` and `academy_review_queue` rows with the content they actually read.

| Problem | Fix |
| --- | --- |
| Day 1 taught counting a stack in big blinds and cash versus tournament before blinds existed (blinds came on Day 3). | Day 1 (course 1.1, Cards, Blinds and Your First Hand) is the cards, how a hand is won, the button and blinds, the deal and the five actions. Course 1.3 (Chips, Raises and All-In) teaches big blinds, stack reading, legal raises, all-in and side pots, and game formats after the blinds and actions. Labs swapped with their lessons. |
| Course 4.2 started with the continuation bet before course 4.3 explained why anyone bets. | 4.2 opens with Give Your Bet a Purpose; 4.3 opens with Decide Whether to Bet Again. |
| Reading the turn sat after three bluffing lessons. | Course 4.4 (The Turn, Bluffs and the River): read the turn, semi-bluff, bluff candidate, who to bluff, the river routine. |
| The whole course ended on Omaha's two-card rule. | Lesson 5.4.5 is the graduation lesson, Play Your First Real Session. The Omaha rule moved to 2.4.1 (Before Your First Visit: make sure the table is playing Hold'em), with its graded question (`c24-q2`), Felt Lab pack and sandbox; its clip is now a Live Cardroom guide. |

Every lesson was also rewritten where it used a term before teaching it, stated something false, or shouted. Examples of factual errors fixed: KK against AA called an "82% underdog", A5o called a 3-to-1 underdog to AQ, a pot-growth example that claimed 100 big blinds from bets totalling 49.5, flush odds from the wrong street, a squeeze size that ignored the posted blind, and a range example whose river card made the straights the text said it missed. Question bank release `academy-official-2026-12-08-v4` carries the matching question fixes.

## Diamond rewards

Before: 300 Diamonds for the five phase exams and the capstone, nothing for anything else. After, all paid by `award_diamonds_v2` from server-resolved catalog rows, once per target:

| Reward | Diamonds | Ledger reference |
| --- | --- | --- |
| First pass of each course quiz (20) | 5 each | `academy_course_complete:<course>:<user>` |
| 100% on a phase exam or the capstone (6) | 10 each | `academy_perfect_score:<exam>:<user>` |
| Phase exams | 25, 30, 40, 50, 55 | unchanged |
| Graduation | 100 | unchanged |

Lifetime ceiling 460 Diamonds. A refused award (issuance freeze, catalog missing) records the badge at zero and is paid on the next pass. The badge receipt RPC `record_academy_reward_milestone` accepts only the caller's own qualifying attempt. The Academy home shows the whole ladder and the learner's earned total; the result screen shows one receipt per reward.

## Regression protection

- `__tests__/academy-backend-and-telemetry-fortress.test.mjs` 1b: course and perfect bonuses pay once per target, a refused award pays on the next pass, a full perfect run pays exactly 32 references.
- 1c: the curriculum ladder, `src/config/diamondRewards.js` and the SQL rows agree, total 460.
- `scripts/ci/test-academy-milestone-postgres.mjs`: the receipt RPC refuses a wrong course, another user's attempt, an imperfect exam, and client roles.
- Course flow, lab and PLO placement pins moved with the content in `training-poker-academy.law`, `academy-felt-lab-practice-packs` and `academy-mobile-practice-progress`.

## Method for the next agent

After a set of fixes: check everywhere the change reaches for bugs, gaps, stubs, regressions and wiring (here: every file keyed by lesson id, every pinned test, the database rows keyed by lesson id), confirm each fix is made in the source and not patched around, then go back through each one, write down why it broke, and add the check that fails if it breaks again. Include this method in every handoff.
