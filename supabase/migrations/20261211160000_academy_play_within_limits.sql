-- ═══════════════════════════════════════════════════════════════════════
-- 20261211160000_academy_play_within_limits.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (new table, additive)
-- AUTHOR:      Claude (Poker Academy learning features, lane 3, 2026-12-11)
-- AFFECTS:     public.academy_play_limits (new)
-- IRREVERSIBLE: no (rollback section below)
--
-- WHY:
--   Owner order (2026-12-11): a short responsible-play lesson (bankroll
--   limits, a time limit and a loss limit, recognising tilt, when to stop)
--   shown before the Academy home offers a Course 1 graduate "Take Your
--   First Seat". The page is /hub/poker-academy/play-within-your-limits
--   (content: src/content/academy/playWithinLimits.mjs). The graduate saves
--   a session time limit and a stop-loss in buy-ins after answering the tilt
--   check; the First Seat card and the First Week At The Tables plan are
--   offered only once this row exists.
--
-- HOW:
--   - One row per learner, written only by the service role through
--     POST /api/training/academy/play-limits (choices checked there and by
--     the CHECK constraints here). The learner may read their own row.
--   - No foreign key onto a hot table: user_id references auth.users only.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
    IF to_regclass('public.academy_play_limits') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.academy_play_limits already exists';
    END IF;
END $$;

CREATE TABLE public.academy_play_limits (
    user_id           uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    session_minutes   smallint NOT NULL CHECK (session_minutes IN (30, 45, 60, 90, 120)),
    stop_loss_buyins  smallint NOT NULL CHECK (stop_loss_buyins BETWEEN 1 AND 3),
    tilt_check_passed boolean NOT NULL DEFAULT true CHECK (tilt_check_passed),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.academy_play_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY academy_play_limits_read_own ON public.academy_play_limits
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_play_limits FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_play_limits TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.academy_play_limits TO service_role;

DO $$
BEGIN
    IF to_regclass('public.academy_play_limits') IS NULL THEN
        RAISE EXCEPTION 'post-apply failed: public.academy_play_limits is missing';
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.academy_play_limits'::regclass) THEN
        RAISE EXCEPTION 'post-apply failed: academy_play_limits has no row level security';
    END IF;
    IF has_table_privilege('anon', 'public.academy_play_limits', 'SELECT')
       OR has_table_privilege('anon', 'public.academy_play_limits', 'INSERT')
       OR has_table_privilege('authenticated', 'public.academy_play_limits', 'INSERT')
       OR has_table_privilege('authenticated', 'public.academy_play_limits', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.academy_play_limits', 'DELETE') THEN
        RAISE EXCEPTION 'post-apply failed: academy_play_limits grants are wider than read-own';
    END IF;
    IF NOT has_table_privilege('service_role', 'public.academy_play_limits', 'INSERT')
       OR NOT has_table_privilege('service_role', 'public.academy_play_limits', 'UPDATE')
       OR has_table_privilege('service_role', 'public.academy_play_limits', 'DELETE')
       OR has_table_privilege('service_role', 'public.academy_play_limits', 'TRUNCATE') THEN
        RAISE EXCEPTION 'post-apply failed: service_role is not read, insert and update only on academy_play_limits';
    END IF;
    IF (SELECT count(*) FROM pg_catalog.pg_policy WHERE polrelid = 'public.academy_play_limits'::regclass) <> 1 THEN
        RAISE EXCEPTION 'post-apply failed: academy_play_limits does not have exactly its read-own policy';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste):
-- BEGIN;
-- DROP TABLE IF EXISTS public.academy_play_limits;
-- COMMIT;
-- (The Academy home then treats every graduate as not having saved limits.)
