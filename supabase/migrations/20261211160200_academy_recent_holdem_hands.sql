-- ═══════════════════════════════════════════════════════════════════════
-- 20261211160200_academy_recent_holdem_hands.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (new read-only function, no table change, no lock on any table)
-- AUTHOR:      Claude (Poker Academy learning features, lane 3, 2026-12-11)
-- AFFECTS:     public.academy_recent_holdem_hands (new, read-only)
-- IRREVERSIBLE: no (rollback section below)
--
-- WHY:
--   Owner order (2026-12-11): session coaching that points a Course 1
--   graduate at the lesson behind their most costly common mistake in their
--   recent Club Arena Hold'em hands (src/lib/academy/sessionCoaching.mjs).
--
-- HOW:
--   - academy_recent_holdem_hands(user, since, limit): the learner's recent
--     No-Limit Hold'em hands with a slim action list (who, street, action,
--     amount, forced or not, dead post or not) and the winners (who, amount),
--     read through the players GIN index of public.hand_history. It returns
--     no cards at all: not the hole cards, not the board, and no names.
--   - Read-only and SECURITY INVOKER with an empty search_path; executable
--     by service_role only, called with the user id taken from the caller's
--     JWT by /api/training/academy/first-week. Horses are not filtered: a
--     hand is a hand and every seat is a player.
--   - This file holds no table, index, trigger or policy statement: it
--     creates one function and sets its grants, so it takes no lock on
--     public.hand_history or any other table.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
    IF to_regprocedure('public.academy_recent_holdem_hands(uuid,timestamptz,integer)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: academy_recent_holdem_hands already exists';
    END IF;
    IF to_regclass('public.hand_history') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.hand_history is missing';
    END IF;
    IF (SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'hand_history'
          AND column_name IN ('id', 'created_at', 'big_blind', 'actions', 'winners', 'players', 'game_variant')) <> 7 THEN
        RAISE EXCEPTION 'pre-flight failed: public.hand_history lost a column the coaching read needs';
    END IF;
END $$;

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
                          'origin', a.item ->> 'origin',
                          'dead', COALESCE(a.item -> 'dead', 'false'::jsonb)) ORDER BY a.ord)
               FROM jsonb_array_elements(CASE WHEN jsonb_typeof(h.actions) = 'array' THEN h.actions ELSE '[]'::jsonb END)
                    WITH ORDINALITY AS a(item, ord)
           ), '[]'::jsonb),
           COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                          'userId', w.item ->> 'userId',
                          'amount', w.item -> 'amount') ORDER BY w.ord)
               FROM jsonb_array_elements(CASE WHEN jsonb_typeof(h.winners) = 'array' THEN h.winners ELSE '[]'::jsonb END)
                    WITH ORDINALITY AS w(item, ord)
           ), '[]'::jsonb)
    FROM public.hand_history AS h
    WHERE h.players @> jsonb_build_array(jsonb_build_object('userId', p_user_id::text))
      AND h.game_variant = 'nlh'
      AND h.created_at >= p_since
    ORDER BY h.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 1), 1), 200);
$$;

REVOKE ALL ON FUNCTION public.academy_recent_holdem_hands(uuid, timestamptz, integer)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.academy_recent_holdem_hands(uuid, timestamptz, integer)
    TO service_role;

DO $$
BEGIN
    IF has_function_privilege('authenticated',
        'public.academy_recent_holdem_hands(uuid,timestamptz,integer)', 'EXECUTE')
       OR has_function_privilege('anon',
        'public.academy_recent_holdem_hands(uuid,timestamptz,integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: a player can read another player''s hands';
    END IF;
    IF NOT has_function_privilege('service_role',
        'public.academy_recent_holdem_hands(uuid,timestamptz,integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: service_role cannot read hands for coaching';
    END IF;
    IF (SELECT p.prosecdef OR p.proconfig IS NULL OR NOT ('search_path=""' = ANY (p.proconfig))
        FROM pg_catalog.pg_proc AS p
        WHERE p.oid = 'public.academy_recent_holdem_hands(uuid,timestamptz,integer)'::regprocedure) THEN
        RAISE EXCEPTION 'post-apply failed: academy_recent_holdem_hands is not SECURITY INVOKER with an empty search_path';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste):
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.academy_recent_holdem_hands(uuid, timestamptz, integer);
-- COMMIT;
-- (Coaching then reports that hands are unreadable; the plan keeps working.)
