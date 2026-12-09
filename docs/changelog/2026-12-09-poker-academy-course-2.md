# Poker Academy Course 2: From First Session To Winning Player (Days 31-60)

December 9, 2026. The 30-day course ends at a first real session. Course 2 carries a graduate toward steady play as real lessons, not a checklist.

## What it is

Four units of five lessons, in exactly the Course 1 lesson shape (sections, worked example, myth, trap, tip, practice example and quick check), a 10-question graded quiz per unit and a 20-question final exam.

| Unit | Lessons |
| --- | --- |
| A Bankroll and Moving Up | bankroll from risk of ruin, shots and moving down, honest results tracking with ranges, rake per 100 hands and tournament fees, game and seat selection |
| B Hand Reading and Opponents | narrowing ranges in combos, combos and blockers, live and online reads, VPIP/PFR/3-bet with sample-size margins, regulars versus recreational players |
| C Tournaments in Depth and Your First Omaha | stack depth by stage, ICM at final tables, satellites and bounties, PLO hand selection and nut draws, pot-limit raise math and Omaha outs (45 unseen cards) |
| D Mental Game and Study | tilt types and a reset plan, sleep and session length, a weekly study routine, hand review with Smarter.Poker tools, process goals and responsible play |

Every figure is computed: `src/lib/learn/course2Math.mjs` (bankroll for a target risk of ruin, win-rate and statistic margins, rake per 100 hands, fee share, no-cash streaks, pot-limit raise-to, Omaha counts and outs) beside `pokerMath.js` (ICM, combos, bounty price). No lesson promises profit.

## How it is kept apart from Course 1

- Content: `src/content/academy/course2/` (curriculum, unit lesson files, slot placement) and `src/content/academy/course2QuestionBank.server.mjs` (60 questions, release `academy-course2-2026-12-09-v1`). Course 1's registry, 100 lessons, 316 questions, release version and digest are untouched.
- Ids: lessons `lesson-c2-<unit>-<n>` (phase_id `course-2`, course_id `c2-unit-<unit>`), quizzes `c2-unit-a`..`c2-unit-d` (assessment_type `course_quiz`) and the final `c2-final` (`phase_exam`). No Course 1 filter (`course-P-C`, `phase-P`, `capstone`, `lesson-P-C-N`) matches them; `progress.js` reports Course 2 as `progress.course2` and leaves its rows out of Course 1 counts, scores and the 485-Diamond Course 1 ladder.
- Routes: `/hub/training/academy/course-2` (overview), `/course-2/unit-a?lesson=...` (the same `LessonCanvas` reader, saving pages through `/api/training/academy/course2`), `/course-2/exam/c2-unit-a` and `/course-2/exam/c2-final`.
- Gate: graduates only (`graduated_at` and `certificate_code`), enforced by the API on every read of lesson text or questions and every write.

## Diamonds

5 for the first pass of each unit quiz and 50 for the final exam, 70 in total. Resolved only by `award_diamonds_v2` from catalog rows, after `record_academy_course2_milestone` accepts the caller's own passing attempt; reference `<action>:<target>:<user>` pays once. Until `supabase/migrations/20261209234217_academy_course2_rewards.sql` is installed the result shows the reward as pending, nothing is paid, and the next pass pays it.

## Regression protection

`__tests__/academy-course2.test.mjs`: math recomputed, quoted lesson figures, shape parity with Course 1, question integrity and pinned digest, the graduation gate, the reader checkpoint, reward once per target and pending without the RPC, wiring, Course 1 pins and Course 1 counts excluding Course 2.

## Method for the next agent

After a set of fixes: check everywhere the change reaches for bugs, gaps, stubs, regressions and wiring (here: every reader of `academy_lesson_progress`, `academy_assessment_attempts` and `academy_milestones`), confirm each fix is made in the source, then go back through each one, write down why it broke, and add the check that fails if it breaks again. A change to any Course 2 question needs a new `COURSE2_QUESTION_BANK_VERSION` and its digest in the test.
