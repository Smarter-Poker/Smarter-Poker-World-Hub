-- ═══════════════════════════════════════════════════════════════════════
-- 20261218000421_trivia_friend_challenge_horse_acceptance_is_announced.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (new column on the private answer table, new service function)
-- AUTHOR:      Claude (Trivia PvP lane), owner authority 2026-12-17
-- AFFECTS:     trivia_friend_challenge_horse_answers.announced_at,
--              new function trivia_friend_challenge_horse_acceptances_announce_v1
-- IRREVERSIBLE: no (rollback below)
--
-- WHY (ledger 187): when a person accepts a challenge, the challenger gets the
--   accepted notification (bell and push) from the accepting request. A horse's
--   acceptance has no request of its own: it is performed by whatever reads the
--   challenge next, and the hourly sweep reads from the database, where the
--   notification helper cannot run. Without a record of which acceptances were
--   announced, a horse's acceptance would be announced never (sweep) or on
--   every poll (API): either is a tell.
--
-- HOW: each horse acceptance is announced exactly once. This function claims
--   the not-yet-announced acceptances in a scope (one challenger, one code, or
--   all of them for the hourly cron right after its sweep) by stamping
--   announced_at, and returns them; the caller sends the same notification and
--   realtime signals a person's acceptance sends, through the same helpers.
--   A claim is final even if the send then fails, exactly as a person's
--   acceptance never re-sends a failed notification.
--
-- INSTALLED: 2026-12-18 00:04 UTC as 20261218000421 (post-check pins 79e5f75f...).
--   Proven first on the PostgreSQL replica (friend-horse.sql: one announcement
--   per acceptance, by a read or by the cron).
--
-- ROLLBACK (pasteable):
-- BEGIN;
-- DROP FUNCTION public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer);
-- COMMIT;
-- ═══════════════════════════════════════════════════════════════════════

DO $pre$
BEGIN
    IF to_regclass('public.trivia_friend_challenge_horse_answers') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: the horse answer table is not installed';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                 AND table_name = 'trivia_friend_challenge_horse_answers' AND column_name = 'announced_at')
       OR to_regprocedure('public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: the announcement objects already exist';
    END IF;
END
$pre$;

ALTER TABLE public.trivia_friend_challenge_horse_answers ADD COLUMN announced_at timestamptz;

CREATE FUNCTION public.trivia_friend_challenge_horse_acceptances_announce_v1(
    p_challenger_id uuid DEFAULT NULL, p_challenge_code text DEFAULT NULL, p_limit integer DEFAULT 25)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
DECLARE
    v_code text := NULLIF(upper(btrim(COALESCE(p_challenge_code, ''))), '');
    v_items jsonb;
BEGIN
    WITH due AS (
        SELECT a.challenge_id
          FROM public.trivia_friend_challenge_horse_answers a
          JOIN public.trivia_friend_challenges c ON c.id = a.challenge_id
         WHERE a.outcome = 'accepted' AND a.announced_at IS NULL
           AND (p_challenger_id IS NULL OR c.challenger_id = p_challenger_id)
           AND (v_code IS NULL OR c.challenge_code = v_code)
         ORDER BY a.resolved_at, a.challenge_id
         LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)
           FOR UPDATE OF a SKIP LOCKED
    ), claimed AS (
        UPDATE public.trivia_friend_challenge_horse_answers a
           SET announced_at = clock_timestamp()
          FROM due
         WHERE a.challenge_id = due.challenge_id
     RETURNING a.challenge_id, a.match_id
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'challengeId', c.id, 'challengeCode', c.challenge_code, 'challengerId', c.challenger_id,
               'stakeAmount', c.stake_amount, 'matchId', claimed.match_id)
             ORDER BY c.challenge_code), '[]'::jsonb)
      INTO v_items
      FROM claimed JOIN public.trivia_friend_challenges c ON c.id = claimed.challenge_id;
    RETURN jsonb_build_object('success', true, 'items', v_items);
END $$;

REVOKE ALL ON FUNCTION public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer) TO service_role;

DO $post$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer)'::regprocedure))
       IS DISTINCT FROM '79e5f75f369bb0133241daf44589c0ca' THEN
        RAISE EXCEPTION 'post-check failed: the announce function is not the rehearsed body';
    END IF;
    IF has_function_privilege('anon', 'public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-check failed: a browser role can claim an announcement';
    END IF;
END
$post$;
