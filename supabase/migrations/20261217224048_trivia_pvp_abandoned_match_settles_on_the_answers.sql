-- ═══════════════════════════════════════════════════════════════════════
-- 20261217224048_trivia_pvp_abandoned_match_settles_on_the_answers.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (money: decides who wins a wagered match)
-- AUTHOR:      Claude (Trivia PvP lane), owner authority 2026-12-17 14:51 CT
-- AFFECTS:     trivia_session_answer_base_v3, trivia_expire_stale_sessions_v1
-- IRREVERSIBLE: no (rollback below; settled matches are never touched)
--
-- WHY:
--   A horse's answers are committed before the match starts but were written
--   only while somebody polled. After the 30-minute deadline the answer
--   function refused them, so a player who answered quickly, left before the
--   horse's plan had played out and came back later was paid a FORFEIT win
--   whatever the score. Proven on production in a rolled-back transaction:
--   3 of 20 correct, horse 0 of 20 recorded, forfeit win, wallet 506 -> 514.
--   Worth up to 80 diamonds a time at the 100 stake. No settled match had used it.
--   The hourly stale-session sweep had the same effect from the other side: it
--   closed the horse's open seat directly, behind the match engine. And a match
--   nobody returned to never settled, so its stakes stayed in escrow.
--
-- HOW:
--   * An answer in a committed plan is recorded as of its committed instant when
--     it is written after the deadline. Plans always finish at least 5 seconds
--     before the deadline. No plan row, no exception: a human seat, a solo
--     session and a tournament seat keep the plain clock.
--   * The existing hourly sweep hands an overdue PvP match to the match engine
--     (drive, settle, rate) and never closes a live match's seat itself. No new
--     schedule; the settlement path, references and idempotency are unchanged.
--
-- INSTALLED: 2026-12-17 22:40 UTC as 20261217224048 (post-check pins the full
--   definitions 68b7546d... and fd1149f7...). Rehearsed on production first in a
--   rolled-back transaction: left early 5-10 loss on the answers, no forfeit.
--
-- ROLLBACK (pasteable): re-create both functions from
--   20260930061357_trivia_p3_roster_session_engine.sql (trivia_session_answer_v3 body
--   under the name trivia_session_answer_base_v3, and trivia_expire_stale_sessions_v1).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_session_answer_base_v3(uuid, uuid, uuid, integer, uuid)'::regprocedure)) IS DISTINCT FROM '2cb8e2d1736795b85d462873876d76d0' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_session_answer_base_v3 definition changed since this migration was written';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_expire_stale_sessions_v1(integer)'::regprocedure)) IS DISTINCT FROM '8f9059621e2a490905cf106bcf230bb8' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_expire_stale_sessions_v1 definition changed since this migration was written';
    END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.trivia_session_answer_base_v3(
    p_session_id uuid, p_user_id uuid, p_question_id uuid, p_display_index integer, p_client_nonce uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE s public.trivia_sessions%ROWTYPE; v_p public.trivia_roster_profiles%ROWTYPE; a public.trivia_session_answers%ROWTYPE;
        r public.trivia_question_revisions%ROWTYPE; v_now timestamptz := clock_timestamp(); v_perm jsonb;
        v_orig integer; v_correct boolean; v_outcome text; v_seq integer; v_reveal boolean; v_res jsonb;
        v_planned timestamptz;
BEGIN
    IF p_session_id IS NULL OR p_user_id IS NULL OR p_question_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
    END IF;
    SELECT * INTO s FROM public.trivia_sessions WHERE id = p_session_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'session_not_found'); END IF;
    IF s.user_id IS DISTINCT FROM p_user_id THEN RETURN jsonb_build_object('success', false, 'error', 'not_your_session'); END IF;
    IF s.engine_version IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_engine_v3'); END IF;
    SELECT * INTO v_p FROM public.trivia_roster_profiles WHERE profile_id = s.roster_profile_id;
    SELECT * INTO a FROM public.trivia_session_answers WHERE session_id = p_session_id AND question_id = p_question_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'question_not_in_session'); END IF;
    SELECT * INTO r FROM public.trivia_question_revisions WHERE id = a.revision_id;
    v_perm := s.permutations -> p_question_id::text;
    v_reveal := public.trivia_p3_revealed(s, v_p.reveal_policy);
    IF a.outcome IS NOT NULL THEN
        v_res := jsonb_build_object('success', a.outcome <> 'late', 'recorded', true, 'duplicate', true,
            'position', a.position, 'sequence', a.sequence, 'storedDisplayIndex', a.display_index,
            'outcome', CASE WHEN v_reveal THEN a.outcome WHEN a.outcome IN ('late','timeout') THEN a.outcome ELSE 'recorded' END);
        IF a.outcome = 'late' THEN v_res := v_res || jsonb_build_object('error', 'answer_late'); END IF;
        IF v_reveal THEN
            v_res := v_res || jsonb_build_object('wasCorrect', coalesce(a.is_correct, false),
                'correctDisplayIndex', (SELECT (e.ord - 1)::int FROM jsonb_array_elements_text(v_perm) WITH ORDINALITY e(v, ord)
                                         WHERE e.v::int = r.correct_index), 'explanation', r.explanation);
        END IF;
        RETURN v_res;
    END IF;
    IF s.status <> 'open' THEN RETURN jsonb_build_object('success', false, 'error', 'session_closed'); END IF;
    -- A committed PvP plan fixes the instant each answer is given before the
    -- match starts. When nobody polled until after the deadline, the answer is
    -- still the one given at that instant, so it is recorded as of then. Only a
    -- plan row for this exact seat qualifies; every other seat keeps the clock.
    IF v_now > s.expires_at AND s.mode = 'pvp' THEN
        SELECT least(v_now, p.starts_at + make_interval(secs => (e.value ->> 't')::bigint / 1000.0))
          INTO v_planned
          FROM public.trivia_pvp_session_links l
          JOIN public.trivia_pvp_horse_plans p ON p.match_id = l.match_id AND p.session_id = l.session_id
         CROSS JOIN LATERAL jsonb_array_elements(p.plan) e(value)
         WHERE l.session_id = s.id AND e.value ->> 'q' = p_question_id::text;
        v_now := coalesce(v_planned, v_now);
    END IF;
    IF v_now > s.expires_at THEN RETURN jsonb_build_object('success', false, 'error', 'session_expired'); END IF;
    IF v_p.per_question_seconds IS NOT NULL THEN
        IF a.opened_at IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'question_not_open'); END IF;
        IF v_now > a.deadline_at + make_interval(secs => v_p.grace_ms / 1000.0) THEN
            UPDATE public.trivia_session_answers
               SET outcome = 'late', is_correct = false, answered_at = v_now, client_nonce = p_client_nonce
             WHERE session_id = p_session_id AND position = a.position;
            RETURN jsonb_build_object('success', false, 'error', 'answer_late', 'recorded', true, 'position', a.position);
        END IF;
    END IF;
    IF p_display_index IS NULL OR p_display_index < -1 OR p_display_index >= a.option_count THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_display_index');
    END IF;
    IF p_display_index >= 0 THEN
        v_orig := (v_perm ->> p_display_index)::int;
        v_correct := v_orig = r.correct_index;
        v_outcome := CASE WHEN v_correct THEN 'correct' ELSE 'wrong' END;
    ELSE
        v_orig := NULL; v_correct := false; v_outcome := 'skip';
    END IF;
    SELECT count(*) + 1 INTO v_seq FROM public.trivia_session_answers
     WHERE session_id = p_session_id AND sequence IS NOT NULL;
    UPDATE public.trivia_session_answers
       SET answered_at = v_now, display_index = p_display_index, original_index = v_orig, is_correct = v_correct,
           outcome = v_outcome, sequence = v_seq, client_nonce = p_client_nonce
     WHERE session_id = p_session_id AND position = a.position;
    v_res := jsonb_build_object('success', true, 'recorded', true, 'duplicate', false, 'position', a.position,
        'sequence', v_seq, 'storedDisplayIndex', p_display_index,
        'outcome', CASE WHEN v_reveal THEN v_outcome ELSE 'recorded' END);
    IF v_reveal THEN
        v_res := v_res || jsonb_build_object('wasCorrect', v_correct,
            'correctDisplayIndex', (SELECT (e.ord - 1)::int FROM jsonb_array_elements_text(v_perm) WITH ORDINALITY e(v, ord)
                                     WHERE e.v::int = r.correct_index), 'explanation', r.explanation);
    END IF;
    RETURN v_res;
END $$;

CREATE OR REPLACE FUNCTION public.trivia_expire_stale_sessions_v1(p_limit integer DEFAULT 500)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE r record; v_expired integer := 0; v_held integer := 0; v_match uuid; v_res jsonb;
        v_pvp_settled integer := 0; v_pvp_failed integer := 0;
BEGIN
    -- A seat in a live PvP match belongs to the match engine. Closing it here
    -- would discard answers the engine has not recorded yet and turn the missed
    -- poll into a forfeit, so an overdue match is advanced through its own
    -- settlement authority, which closes both seats and pays or refunds once.
    FOR v_match IN SELECT m.id FROM public.trivia_pvp_matches m
                    WHERE m.engine_version = 'pvp-v2' AND m.status = 'active' AND m.deadline_at < now()
                    ORDER BY m.deadline_at, m.id LIMIT 25
    LOOP
        v_res := public.trivia_pvp__advance_match(v_match, NULL);
        IF coalesce((v_res ->> 'success')::boolean, false) AND v_res ->> 'state' IN ('decided', 'replay') THEN
            v_pvp_settled := v_pvp_settled + 1;
        ELSE
            v_pvp_failed := v_pvp_failed + 1;
        END IF;
    END LOOP;
    FOR r IN SELECT id, expires_at FROM public.trivia_sessions s
              WHERE status = 'open'
                AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_session_links l
                                  JOIN public.trivia_pvp_matches m ON m.id = l.match_id
                                 WHERE l.session_id = s.id AND m.engine_version = 'pvp-v2'
                                   AND m.status IN ('pending', 'active', 'settling'))
                AND ((expires_at IS NOT NULL AND expires_at < now())
                     OR (expires_at IS NULL AND created_at < now() - interval '6 hours'))
              ORDER BY created_at, id LIMIT least(greatest(coalesce(p_limit, 500), 1), 5000)
              FOR UPDATE SKIP LOCKED
    LOOP
        IF public.trivia_p3_session_is_held_evidence(r.id) THEN
            INSERT INTO public.trivia_session_reconciliations (session_id, action, reason, actor)
            VALUES (r.id, 'held_quarantine', 'linked to a quarantined competitive match (Phase 1 evidence)',
                    'trivia_expire_stale_sessions_v1')
            ON CONFLICT (session_id, action) DO NOTHING;
            v_held := v_held + 1;
        ELSE
            PERFORM public.trivia_p3_expire_session(r.id,
                CASE WHEN r.expires_at IS NULL THEN 'legacy_no_deadline_over_6h' ELSE 'deadline_passed' END);
            v_expired := v_expired + 1;
        END IF;
    END LOOP;
    RETURN jsonb_build_object('success', true, 'expired', v_expired, 'held', v_held,
                              'pvp_settled', v_pvp_settled, 'pvp_failed', v_pvp_failed);
END $$;

DO $post$
DECLARE v_answer text; v_sweep text;
BEGIN
    SELECT prosrc INTO v_answer FROM pg_proc
     WHERE oid = 'public.trivia_session_answer_base_v3(uuid,uuid,uuid,integer,uuid)'::regprocedure;
    SELECT prosrc INTO v_sweep FROM pg_proc
     WHERE oid = 'public.trivia_expire_stale_sessions_v1(integer)'::regprocedure;
    IF v_answer !~ 'p\.session_id = l\.session_id' OR v_answer !~ 'v_now > s\.expires_at AND s\.mode = ''pvp'''
       OR strpos(v_answer, 'v_planned, v_now') > strpos(v_answer, '''session_expired''') THEN
        RAISE EXCEPTION 'post-check failed: a committed answer is still refused after the deadline';
    END IF;
    IF v_sweep !~ 'trivia_pvp__advance_match' OR v_sweep !~ 'NOT EXISTS \(SELECT 1 FROM public\.trivia_pvp_session_links' THEN
        RAISE EXCEPTION 'post-check failed: the stale sweep still closes a live match seat';
    END IF;
    IF EXISTS (SELECT 1 FROM (VALUES ('anon'), ('authenticated')) AS g(role)
                WHERE has_function_privilege(g.role, 'public.trivia_session_answer_base_v3(uuid,uuid,uuid,integer,uuid)', 'EXECUTE')
                   OR has_function_privilege(g.role, 'public.trivia_expire_stale_sessions_v1(integer)', 'EXECUTE')) THEN
        RAISE EXCEPTION 'post-check failed: a browser role can call a service function';
    END IF;
END
$post$;

COMMIT;
