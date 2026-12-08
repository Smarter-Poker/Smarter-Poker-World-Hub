-- ═══════════════════════════════════════════════════════════════════════════
-- 20261202030000_training_poker_academy_phase4_telemetry.sql
-- ═══════════════════════════════════════════════════════════════════════════
-- TIER:         3  (Academy Phase 4 lab mastery runs + course_testout type)
-- AFFECTS:      public.academy_lab_runs (new),
--               public.academy_assessment_attempts (check constraint expansion)
-- IRREVERSIBLE: no
--
-- SECURITY CONTRACT:
--   - All writes happen server-side via authenticated Next.js API routes using
--     service_role after JWT verification. Clients may ONLY read their own rows.
--   - Explicit REVOKE ALL + GRANT declarations satisfy check-explicit-table-access.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Interactive Lab & Felt Lab Tier 1-5 Practice Runs
CREATE TABLE IF NOT EXISTS public.academy_lab_runs (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    lab_id          text NOT NULL CHECK (char_length(lab_id) BETWEEN 2 AND 64),
    mode            text NOT NULL DEFAULT 'default' CHECK (char_length(mode) BETWEEN 1 AND 64),
    tier            smallint CHECK (tier IS NULL OR tier BETWEEN 1 AND 5),
    correct_count   integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    total_count     integer NOT NULL DEFAULT 0 CHECK (total_count >= 0),
    accuracy_pct    integer NOT NULL DEFAULT 0 CHECK (accuracy_pct BETWEEN 0 AND 100),
    best_streak     integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
    duration_sec    integer NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
    metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_lab_runs_user_lab_idx
    ON public.academy_lab_runs (user_id, lab_id, created_at DESC);

ALTER TABLE public.academy_lab_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academy_lab_runs_read_own ON public.academy_lab_runs;
CREATE POLICY academy_lab_runs_read_own ON public.academy_lab_runs
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_lab_runs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_lab_runs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_lab_runs TO service_role;

-- 2. Allow 'course_testout' (5-question rapid course test-out) in assessment attempts
ALTER TABLE public.academy_assessment_attempts
    DROP CONSTRAINT IF EXISTS academy_assessment_attempts_assessment_type_check;

ALTER TABLE public.academy_assessment_attempts
    ADD CONSTRAINT academy_assessment_attempts_assessment_type_check
    CHECK (
        assessment_type IN (
            'placement',
            'course_quiz',
            'course_testout',
            'phase_exam',
            'capstone',
            'warmup'
        )
    );

-- Post-apply RLS & constraint verification
DO $$
BEGIN
    IF NOT (
        SELECT relrowsecurity
        FROM pg_class
        WHERE oid = 'public.academy_lab_runs'::regclass
    ) THEN
        RAISE EXCEPTION 'post-apply failed: RLS not enabled on public.academy_lab_runs';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.academy_assessment_attempts'::regclass
          AND conname = 'academy_assessment_attempts_assessment_type_check'
    ) THEN
        RAISE EXCEPTION 'post-apply failed: assessment_type check constraint missing';
    END IF;
END $$;

COMMIT;
