-- ═══════════════════════════════════════════════════════════════════════
-- 20261211160100_academy_first_week_at_the_tables.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (new table, new Diamond reward catalog row, new read-only
--              service-role function)
-- AUTHOR:      Claude (Poker Academy learning features, lane 3, 2026-12-11)
-- AFFECTS:     public.academy_first_week_days (new),
--              public.diamond_reward_catalog (1 row: academy_first_week_day),
--              public.academy_recent_holdem_hands (new, read-only)
-- IRREVERSIBLE: no (rollback section below)
--
-- WHY:
--   Owner order (2026-12-11): after Course 1 graduation, a 7-day "First Week
--   At The Tables" plan on the Academy home: one goal per day, one hand to
--   review, a small Diamond reward per completed day paid through the
--   platform's existing idempotent path, capped so it cannot be farmed; plus
--   session coaching that points a graduate at the lesson behind their most
--   costly common mistake in recent Club Arena Hold'em hands.
--
-- HOW:
--   - academy_first_week_days: one row per completed day. PRIMARY KEY
--     (user_id, day_number) means a day completes once; UNIQUE (user_id,
--     completed_on) means at most one day per America/Chicago calendar day,
--     so the week takes at least seven days. Written only by the service
--     role through POST /api/training/academy/first-week, which also
--     requires a graduate with saved limits and the days in order.
--   - Catalog row academy_first_week_day: 5 Diamonds, off the daily cap,
--     max 1 per day, not lifetime (seven targets). award_diamonds_v2 pays
--     reference 'academy_first_week_day:day-<n>:<user>' once, ever, so the
--     whole plan pays at most 35 Diamonds per account. The receipt is the
--     academy_milestones row 'academy_first_week_day:day-<n>'.
--   - academy_recent_holdem_hands(user, since, limit): the learner's recent
--     No-Limit Hold'em hands with a slim action list (who, street, action,
--     amount) and the winners, read through the players GIN index. Read-only
--     and SECURITY INVOKER; executable by service_role only. Horses are not
--     filtered: a hand is a hand.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
    IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.award_diamonds_v2 is missing';
    END IF;
    IF to_regclass('public.academy_first_week_days') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.academy_first_week_days already exists';
    END IF;
    IF to_regprocedure('public.academy_recent_holdem_hands(uuid,timestamptz,integer)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: academy_recent_holdem_hands already exists';
    END IF;
    IF to_regclass('public.hand_history') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.hand_history is missing';
    END IF;
END $$;

CREATE TABLE public.academy_first_week_days (
    user_id            uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    day_number         smallint NOT NULL CHECK (day_number BETWEEN 1 AND 7),
    completed_on       date NOT NULL,
    hand_id            text NOT NULL,
    selected_option_id text NOT NULL,
    hand_correct       boolean NOT NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day_number),
    CONSTRAINT academy_first_week_days_one_per_date UNIQUE (user_id, completed_on)
);

ALTER TABLE public.academy_first_week_days ENABLE ROW LEVEL SECURITY;

CREATE POLICY academy_first_week_days_read_own ON public.academy_first_week_days
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_first_week_days FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_first_week_days TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_first_week_days TO service_role;

INSERT INTO public.diamond_reward_catalog
    (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
    ('academy_first_week_day', 5, 1, false, false, 'training', true)
ON CONFLICT (action_key) DO UPDATE SET
    diamonds                = EXCLUDED.diamonds,
    max_per_day             = EXCLUDED.max_per_day,
    counts_toward_daily_cap = EXCLUDED.counts_toward_daily_cap,
    lifetime                = EXCLUDED.lifetime,
    category                = EXCLUDED.category,
    active                  = EXCLUDED.active,
    updated_at              = NOW();

CREATE FUNCTION public.academy_recent_holdem_hands(
    p_user_id uuid,
    p_since timestamptz,
    p_limit integer
) RETURNS TABLE (hand_id uuid, played_at timestamptz, big_blind numeric, actions jsonb, winners jsonb)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT h.id,
           h.created_at,
           h.big_blind,
           COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                          'userId', a.item ->> 'userId',
                          'stage', a.item ->> 'stage',
                          'action', a.item ->> 'action',
                          'amount', a.item -> 'amount',
                          'origin', a.item ->> 'origin') ORDER BY a.ord)
               FROM jsonb_array_elements(CASE WHEN jsonb_typeof(h.actions) = 'array' THEN h.actions ELSE '[]'::jsonb END)
                    WITH ORDINALITY AS a(item, ord)
           ), '[]'::jsonb),
           CASE WHEN jsonb_typeof(h.winners) = 'array' THEN h.winners ELSE '[]'::jsonb END
    FROM public.hand_history AS h
    WHERE h.players @> jsonb_build_array(jsonb_build_object('userId', p_user_id::text))
      AND h.game_variant = 'nlh'
      AND h.created_at >= p_since
    ORDER BY h.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 1), 1), 200);
$$;

REVOKE ALL ON FUNCTION public.academy_recent_holdem_hands(uuid, timestamptz, integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.academy_recent_holdem_hands(uuid, timestamptz, integer)
    TO service_role;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.diamond_reward_catalog
                   WHERE action_key = 'academy_first_week_day' AND diamonds = 5 AND max_per_day = 1
                     AND NOT lifetime AND NOT counts_toward_daily_cap AND active) THEN
        RAISE EXCEPTION 'post-apply failed: academy_first_week_day catalog row is not 5, one a day, off-cap, active';
    END IF;
    IF has_function_privilege('authenticated',
        'public.academy_recent_holdem_hands(uuid,timestamptz,integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: authenticated can read another player''s hands';
    END IF;
    IF has_table_privilege('authenticated', 'public.academy_first_week_days', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: a learner can write their own first-week day';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste):
-- BEGIN;
-- UPDATE public.diamond_reward_catalog SET active = false WHERE action_key = 'academy_first_week_day';
-- DROP FUNCTION IF EXISTS public.academy_recent_holdem_hands(uuid, timestamptz, integer);
-- DROP TABLE IF EXISTS public.academy_first_week_days;
-- COMMIT;
-- (Completed days then stop paying; coaching reports that hands are unreadable.)
