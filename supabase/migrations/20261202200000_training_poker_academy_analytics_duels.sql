-- ═══════════════════════════════════════════════════════════════════════════
-- 20261202200000_training_poker_academy_analytics_duels.sql
-- ═══════════════════════════════════════════════════════════════════════════
-- TIER:         3  (Academy zero-PII funnel telemetry + signed Friend Duels)
-- AFFECTS:      public.academy_funnel_events (new),
--               public.academy_duel_challenges (new)
-- IRREVERSIBLE: no
--
-- SECURITY CONTRACT:
--   - public.academy_funnel_events stores ZERO PII (no user_id, email, or IP)
--     and is strictly service_role only.
--   - public.academy_duel_challenges stores public, HMAC-signed challenge
--     receipts with zero PII exposed to clients; anon & authenticated roles
--     may SELECT only, and all writes happen server-side via service_role.
--   - Explicit REVOKE ALL + GRANT declarations satisfy check-explicit-table-access.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Zero-PII Academy Funnel Telemetry Events (service_role only)
CREATE TABLE IF NOT EXISTS public.academy_funnel_events (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type      text NOT NULL CHECK (char_length(event_type) BETWEEN 2 AND 64),
    phase_id        text,
    course_id       text,
    lesson_id       text,
    lab_id          text,
    result          text,
    duration_sec    integer DEFAULT 0 CHECK (duration_sec >= 0),
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_funnel_events_type_created_idx
    ON public.academy_funnel_events (event_type, created_at DESC);

ALTER TABLE public.academy_funnel_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.academy_funnel_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.academy_funnel_events TO service_role;

-- 2. Signed Shareable Friend Duel Challenges (public read, server-only write)
CREATE TABLE IF NOT EXISTS public.academy_duel_challenges (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    duel_code             text NOT NULL UNIQUE CHECK (char_length(duel_code) BETWEEN 4 AND 32),
    creator_user_id       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    creator_name          text NOT NULL DEFAULT 'Academy Challenger',
    mode                  text NOT NULL CHECK (mode IN ('showdown', 'floor')),
    seed                  text NOT NULL,
    score                 integer NOT NULL CHECK (score >= 0 AND score <= 10),
    total                 integer NOT NULL DEFAULT 5 CHECK (total BETWEEN 1 AND 10),
    signature             text NOT NULL,
    rematch_count         integer NOT NULL DEFAULT 0 CHECK (rematch_count >= 0),
    best_challenger_score integer CHECK (best_challenger_score IS NULL OR (best_challenger_score >= 0 AND best_challenger_score <= 10)),
    best_challenger_name  text,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS academy_duel_challenges_created_idx
    ON public.academy_duel_challenges (created_at DESC);

ALTER TABLE public.academy_duel_challenges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academy_duel_challenges_public_read ON public.academy_duel_challenges;
CREATE POLICY academy_duel_challenges_public_read ON public.academy_duel_challenges
    FOR SELECT TO anon, authenticated
    USING (true);

REVOKE ALL ON TABLE public.academy_duel_challenges FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_duel_challenges TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_duel_challenges TO service_role;

-- Post-apply RLS & policy verification
DO $$
BEGIN
    IF NOT (
        SELECT relrowsecurity
        FROM pg_class
        WHERE oid = 'public.academy_funnel_events'::regclass
    ) THEN
        RAISE EXCEPTION 'post-apply failed: RLS not enabled on public.academy_funnel_events';
    END IF;

    IF NOT (
        SELECT relrowsecurity
        FROM pg_class
        WHERE oid = 'public.academy_duel_challenges'::regclass
    ) THEN
        RAISE EXCEPTION 'post-apply failed: RLS not enabled on public.academy_duel_challenges';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'academy_duel_challenges'
          AND policyname = 'academy_duel_challenges_public_read'
    ) THEN
        RAISE EXCEPTION 'post-apply failed: public read policy missing on public.academy_duel_challenges';
    END IF;
END $$;

COMMIT;
