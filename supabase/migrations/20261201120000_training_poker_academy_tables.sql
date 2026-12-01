-- ═══════════════════════════════════════════════════════════════════════════
-- 20261201120000_training_poker_academy_tables.sql
-- ═══════════════════════════════════════════════════════════════════════════
-- TIER:         3  (new Academy progression, assessment, review & milestone tables)
-- AFFECTS:      public.academy_enrollments (new),
--               public.academy_lesson_progress (new),
--               public.academy_assessment_attempts (new),
--               public.academy_review_queue (new),
--               public.academy_milestones (new)
-- IRREVERSIBLE: no
--
-- TWO FILES, ON PURPOSE:
--   Table DDL, indexes, RLS policies and explicit grants live in this file.
--   Diamond reward catalog inserts live in 20261201120100 so DDL guards never
--   see mixed DML/catalog statements alongside CREATE TABLE.
--
-- SECURITY CONTRACT:
--   - All writes happen server-side via authenticated Next.js API routes using
--     service_role after JWT verification. Clients may ONLY read their own rows.
--   - Explicit REVOKE ALL + GRANT declarations satisfy check-explicit-table-access.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Enrollments & 30-day roadmap state
CREATE TABLE IF NOT EXISTS public.academy_enrollments (
    user_id                 uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    current_phase           smallint NOT NULL DEFAULT 1 CHECK (current_phase BETWEEN 1 AND 5),
    current_day             smallint NOT NULL DEFAULT 1 CHECK (current_day BETWEEN 1 AND 30),
    highest_unlocked_phase  smallint NOT NULL DEFAULT 1 CHECK (highest_unlocked_phase BETWEEN 1 AND 5),
    goal_track              text NOT NULL DEFAULT 'live_cash'
                            CHECK (goal_track IN ('live_cash', 'home_game', 'online_cash', 'mtt')),
    placement_completed     boolean NOT NULL DEFAULT false,
    placement_score_pct     integer CHECK (placement_score_pct IS NULL OR placement_score_pct BETWEEN 0 AND 100),
    streak_days             integer NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
    best_streak_days        integer NOT NULL DEFAULT 0 CHECK (best_streak_days >= 0),
    streak_shields          integer NOT NULL DEFAULT 1 CHECK (streak_shields BETWEEN 0 AND 5),
    last_activity_date      date,
    started_at              timestamptz NOT NULL DEFAULT now(),
    graduated_at            timestamptz,
    certificate_code        text UNIQUE,
    updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_enrollments_cert_idx
    ON public.academy_enrollments (certificate_code)
    WHERE certificate_code IS NOT NULL;

ALTER TABLE public.academy_enrollments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academy_enrollments_read_own ON public.academy_enrollments;
CREATE POLICY academy_enrollments_read_own ON public.academy_enrollments
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_enrollments FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_enrollments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_enrollments TO service_role;

-- 2. Per-lesson completion & interactive lab tracking
CREATE TABLE IF NOT EXISTS public.academy_lesson_progress (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    phase_id        text NOT NULL,
    course_id       text NOT NULL,
    lesson_id       text NOT NULL,
    status          text NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed')),
    lab_completed   boolean NOT NULL DEFAULT false,
    completed_at    timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT academy_lesson_progress_user_lesson_uidx UNIQUE (user_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS academy_lesson_progress_user_phase_idx
    ON public.academy_lesson_progress (user_id, phase_id, course_id);

ALTER TABLE public.academy_lesson_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academy_lesson_progress_read_own ON public.academy_lesson_progress;
CREATE POLICY academy_lesson_progress_read_own ON public.academy_lesson_progress
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_lesson_progress FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_lesson_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_lesson_progress TO service_role;

-- 3. Server-graded assessment attempts (placement, course quiz, phase exam, capstone)
CREATE TABLE IF NOT EXISTS public.academy_assessment_attempts (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    assessment_type     text NOT NULL CHECK (assessment_type IN ('placement', 'course_quiz', 'phase_exam', 'capstone', 'warmup')),
    target_id           text NOT NULL,
    question_ids        jsonb NOT NULL DEFAULT '[]'::jsonb,
    submitted_answers   jsonb NOT NULL DEFAULT '[]'::jsonb,
    correct_count       integer NOT NULL CHECK (correct_count >= 0),
    total_count         integer NOT NULL CHECK (total_count > 0),
    score_pct           integer NOT NULL CHECK (score_pct BETWEEN 0 AND 100),
    passed              boolean NOT NULL DEFAULT false,
    graded_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_assessment_attempts_user_target_idx
    ON public.academy_assessment_attempts (user_id, assessment_type, target_id, graded_at DESC);

ALTER TABLE public.academy_assessment_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academy_assessment_attempts_read_own ON public.academy_assessment_attempts;
CREATE POLICY academy_assessment_attempts_read_own ON public.academy_assessment_attempts
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_assessment_attempts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_assessment_attempts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_assessment_attempts TO service_role;

-- 4. Adaptive Spaced-Repetition Mistake Vault (Leitner boxes 1..4)
CREATE TABLE IF NOT EXISTS public.academy_review_queue (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    question_id         text NOT NULL,
    target_id           text NOT NULL,
    concept_tag         text NOT NULL,
    review_lesson_id    text,
    leitner_box         smallint NOT NULL DEFAULT 1 CHECK (leitner_box BETWEEN 1 AND 4),
    miss_count          integer NOT NULL DEFAULT 1 CHECK (miss_count >= 1),
    next_review_at      timestamptz NOT NULL DEFAULT (now() + interval '1 day'),
    mastered_at         timestamptz,
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT academy_review_queue_user_question_uidx UNIQUE (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS academy_review_queue_user_due_idx
    ON public.academy_review_queue (user_id, next_review_at)
    WHERE mastered_at IS NULL;

ALTER TABLE public.academy_review_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academy_review_queue_read_own ON public.academy_review_queue;
CREATE POLICY academy_review_queue_read_own ON public.academy_review_queue
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_review_queue FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_review_queue TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_review_queue TO service_role;

-- 5. Milestones, badges & idempotent Diamond award receipts
CREATE TABLE IF NOT EXISTS public.academy_milestones (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    milestone_key       text NOT NULL,
    badge_slug          text NOT NULL,
    diamonds_awarded    integer NOT NULL DEFAULT 0 CHECK (diamonds_awarded >= 0),
    award_reason        text,
    awarded_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT academy_milestones_user_key_uidx UNIQUE (user_id, milestone_key)
);

CREATE INDEX IF NOT EXISTS academy_milestones_user_idx
    ON public.academy_milestones (user_id, awarded_at DESC);

ALTER TABLE public.academy_milestones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academy_milestones_read_own ON public.academy_milestones;
CREATE POLICY academy_milestones_read_own ON public.academy_milestones
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_milestones FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_milestones TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_milestones TO service_role;

-- Post-apply RLS verification
DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'public.academy_enrollments',
        'public.academy_lesson_progress',
        'public.academy_assessment_attempts',
        'public.academy_review_queue',
        'public.academy_milestones'
    ] LOOP
        IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = tbl::regclass) THEN
            RAISE EXCEPTION 'post-apply failed: RLS not enabled on %', tbl;
        END IF;
    END LOOP;
END $$;

COMMIT;
