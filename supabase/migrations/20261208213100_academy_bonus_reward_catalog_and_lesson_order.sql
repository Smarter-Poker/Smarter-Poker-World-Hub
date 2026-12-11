-- ═══════════════════════════════════════════════════════════════════════
-- 20261208213100_academy_bonus_reward_catalog_and_lesson_order.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (new Diamond reward rows; lesson
--              progress rows follow lessons that moved to new slots)
-- AUTHOR:      Claude (Poker Academy course audit, 2026-12-08)
-- AFFECTS:     public.diamond_reward_catalog (2 rows),
--              public.academy_lesson_progress (lesson_id, course_id),
--              public.academy_review_queue (review_lesson_id)
-- IRREVERSIBLE: no (rollback section below)
--
-- WHY:
--   1. The Academy paid Diamonds only for the five phase exams and the
--      capstone (300 in total). Learners got nothing for passing a course
--      quiz or for getting an exam completely right. Two server-resolved
--      rewards are added: academy_course_complete (5 per course, first pass
--      of each of the 20 course quizzes, 100 in total) and
--      academy_perfect_score (10 for a 100% phase exam or capstone, once per
--      exam, 60 in total). Each is paid once per target because the ledger
--      reference is '<action>:<target>:<user>' and diamond_transactions
--      reference ids are unique. Lifetime Academy ceiling: 460 Diamonds.
--   2. The course order was rebuilt so a beginner learns the button, the
--      deal and the five actions on Day 1, and chip counting in big blinds
--      after the blinds exist (Phase 1), and so Phase 4 teaches why to bet
--      before the continuation bet and reads the turn before bluffing.
--      Lesson content moved to new slot ids; a learner's completed lesson
--      must follow the content they actually read.
--
-- HOW:
--   - Upsert the two catalog rows (not counted toward the daily cap,
--     like the existing Academy milestones).
--   - The badge receipt RPC is 20261208213000_academy_bonus_reward_milestones.
--   - Remap lesson ids through a temporary prefix so the (user, lesson)
--     unique key never sees two rows mid-update.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.award_diamonds_v2 is missing';
    END IF;
END $$;

INSERT INTO public.diamond_reward_catalog
    (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
    ('academy_course_complete', 5, 20, false, false, 'training', true),
    ('academy_perfect_score',  10,  6, false, false, 'training', true)
ON CONFLICT (action_key) DO UPDATE SET
    diamonds                = EXCLUDED.diamonds,
    max_per_day             = EXCLUDED.max_per_day,
    counts_toward_daily_cap = EXCLUDED.counts_toward_daily_cap,
    lifetime                = EXCLUDED.lifetime,
    category                = EXCLUDED.category,
    active                  = EXCLUDED.active,
    updated_at              = NOW();

-- Old slot -> new slot for every lesson whose content moved.
CREATE TEMP TABLE academy_lesson_slot_move (old_id text PRIMARY KEY, new_id text NOT NULL) ON COMMIT DROP;
INSERT INTO academy_lesson_slot_move VALUES
    ('lesson-1-3-1', 'lesson-1-1-3'), ('lesson-1-3-2', 'lesson-1-1-4'), ('lesson-1-3-3', 'lesson-1-1-5'),
    ('lesson-1-1-3', 'lesson-1-3-1'), ('lesson-1-1-5', 'lesson-1-3-2'), ('lesson-1-3-5', 'lesson-1-3-3'),
    ('lesson-1-1-4', 'lesson-1-3-5'),
    ('lesson-4-2-1', 'lesson-4-3-1'), ('lesson-4-3-1', 'lesson-4-2-1'),
    ('lesson-4-4-4', 'lesson-4-4-1'), ('lesson-4-4-1', 'lesson-4-4-2'), ('lesson-4-4-2', 'lesson-4-4-3'),
    ('lesson-4-4-3', 'lesson-4-4-4');

UPDATE public.academy_lesson_progress p SET lesson_id = 'moving:' || m.new_id
FROM academy_lesson_slot_move m WHERE p.lesson_id = m.old_id;
UPDATE public.academy_lesson_progress SET
    lesson_id = substr(lesson_id, 8),
    course_id = 'course-' || substr(lesson_id, 15, 3)
WHERE lesson_id LIKE 'moving:%';

UPDATE public.academy_review_queue q SET review_lesson_id = m.new_id
FROM academy_lesson_slot_move m WHERE q.review_lesson_id = m.old_id;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.diamond_reward_catalog
        WHERE action_key IN ('academy_course_complete', 'academy_perfect_score') AND active) <> 2 THEN
        RAISE EXCEPTION 'post-apply failed: expected 2 active Academy bonus reward rows';
    END IF;
    IF EXISTS (SELECT 1 FROM public.academy_lesson_progress
               WHERE lesson_id LIKE 'moving:%' OR course_id <> 'course-' || substr(lesson_id, 8, 3)) THEN
        RAISE EXCEPTION 'post-apply failed: a lesson progress row does not match its course';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste):
-- BEGIN;
-- UPDATE public.diamond_reward_catalog SET active = false
--   WHERE action_key IN ('academy_course_complete', 'academy_perfect_score');
-- (Lesson ids: apply the same mapping in reverse, through the 'moving:' prefix.)
-- COMMIT;
