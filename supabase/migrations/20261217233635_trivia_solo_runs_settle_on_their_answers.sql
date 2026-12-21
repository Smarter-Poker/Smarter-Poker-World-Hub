-- ═══════════════════════════════════════════════════════════════════════
-- 20261217233635_trivia_solo_runs_settle_on_their_answers.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (money: pays solo Trivia runs, backfills unpaid ones)
-- AUTHOR:      Claude (Trivia solo settlement lane), owner authority 2026-12-17
-- AFFECTS:     award_trivia_run, trivia_expire_stale_sessions_v1 (replaced);
--              trivia_solo_runs_due_at_deadline_v1,
--              trivia_session_settle_solo_at_deadline_v1 (new); 15 expired
--              solo sessions (backfill)
-- IRREVERSIBLE: the backfill credits are not taken back (CLAUDE.md 10.6);
--              the functions have a rollback below.
--
-- WHY (ledger row 182):
--   A solo run on engine 'trivia-engine/3' (every mode but pvp and
--   tournaments) was paid only when the browser called
--   /api/trivia/session-submit before expires_at. award_trivia_run refused a
--   settlement after the deadline ('session_expired', HTTP 410) and the hourly
--   sweep trivia_expire_stale_sessions_v1 expired every overdue run, so a
--   player who closed the page, lost the connection or submitted late was never
--   paid: no diamonds, and for Daily no streak, no completion bonus, no seat
--   ticket. Measured on production 2026-12-17: 45 engine-3 solo runs ever
--   expired (27 in the last 30 days, against 28 submitted), 15 of them with
--   recorded answers. The answers were never at risk: the answer function
--   already refuses anything after expires_at, so a run's grade is fixed at
--   its deadline. Only the payment depended on the browser coming back.
--
-- HOW:
--   * award_trivia_run lets a solo engine-3 run settle after its deadline and
--     stamps submitted_at = least(now, expires_at). Legacy, PvP and tournament
--     sessions keep the plain deadline.
--   * trivia_solo_runs_due_at_deadline_v1 lists overdue solo runs with
--     recorded answers; trivia_session_settle_solo_at_deadline_v1 settles one
--     through the SAME chain as the player's submit
--     (trivia_session_settle_solo_v5: grade re-check 'grade_changed', daily cap
--     of the play day, one credit per 'trivia_session_<id>'). The amount comes
--     from the one shared formula module src/lib/trivia/soloRunSettlement.js,
--     called by the existing hourly trivia-pool-guard cron BEFORE the sweep.
--     A refusal the player would also get (miss limit, unverified entry)
--     expires the run with reason 'deadline_settlement_refused: <error>'.
--   * The sweep no longer expires a solo run with recorded answers for seven
--     days after its deadline (retried hourly, counted as sessions_stale_open),
--     then expires it as 'solo_run_unsettled_7d_after_deadline'.
--   * Backfill of the 15 expired runs (they cannot reopen: binding guard;
--     results rows are append-only), settled where they stand with the same
--     effects and keys as award_trivia_run_before_phase9_v4. Amounts are the
--     shared formula's output for each current grade, asserted below.
--
-- BACKFILL (proved first in a rolled-back production transaction):
--   Player 2e8073d8-ada2-4576-a879-02b9532a858e, Survival f9c43e54 (2026-12-02),
--   6 of 20 correct: 7 diamonds (1+1+1+1+1+2, inside the 80 cap). Player
--   a26be2bd-4a10-4b19-94e4-7e9024659439, Daily fb9c4fbd (2026-11-26), all 10
--   questions answered or voided, 1 of 5 graded correct: 0 reward, the 10
--   diamond Daily completion bonus, the streak for that day and its score row.
--   Player 47965354-0e56-43ef-931c-ddaab82af765, Daily e37162ec (2026-11-28),
--   1 of 6 correct, 5 of 10 completed: 0 reward, no bonus, the streak and score
--   row. Every other run scored under the paying threshold and is recorded at
--   0 with its score row and games-played count: player
--   a379dc08-375e-4bcd-96f7-10e96a8a5c65 (Arcade 66a5478a, Survival 57dc00a7
--   and b97f8f1d, History 6926db04, Pro 3a3f0a53, Rules 2a3e864b), player
--   47965354-0e56-43ef-931c-ddaab82af765 (History 0d54eb5a and 277cc577, MTT
--   534a9b3a, af0c9435 and 7b82b9c0), player
--   2e8073d8-ada2-4576-a879-02b9532a858e (ICM 1fe2dde3). Total 7 reward + 10
--   bonus diamonds, 15 runs, 2 Daily streaks. No Daily reached 8 correct, so
--   no seat ticket was owed. No horse had an unpaid solo run; none was
--   filtered. Nothing was taken back from anyone.
--
-- INSTALLED: 2026-12-17 23:36 UTC as 20261217233635 through apply_migration.
--   Rehearsed in a rolled-back production transaction first, which also ran
--   the forward path on a real new History run (20 of 20, abandoned, settled at
--   its deadline for 8 diamonds, one credit, replay paid nothing more, the
--   sweep held a second abandoned run open for the settlement).
--
-- ROLLBACK (pasteable; the backfill credits stay):
--   DROP FUNCTION public.trivia_session_settle_solo_at_deadline_v1(uuid, integer, jsonb, uuid);
--   DROP FUNCTION public.trivia_solo_runs_due_at_deadline_v1(integer);
--   then re-create award_trivia_run (md5 f7094f49...) and
--   trivia_expire_stale_sessions_v1 (md5 fd1149f7..., from
--   20261217224048_trivia_pvp_abandoned_match_settles_on_the_answers.sql).
-- ═══════════════════════════════════════════════════════════════════════

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.award_trivia_run(uuid, integer, integer, integer, integer)'::regprocedure))
       IS DISTINCT FROM 'f7094f491be0f36d335c303f994c0e40' THEN
        RAISE EXCEPTION 'pre-flight failed: award_trivia_run changed since it was read';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_expire_stale_sessions_v1(integer)'::regprocedure))
       IS DISTINCT FROM 'fd1149f7376dc8c9991ba0cc9526a61a' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_expire_stale_sessions_v1 changed since it was read';
    END IF;
    -- Called, not replaced: pinned so the backfill below mirrors what it read.
    IF md5(pg_get_functiondef('public.trivia_session_settle_solo_v5(uuid, uuid, integer, jsonb, uuid)'::regprocedure))
       IS DISTINCT FROM 'ccc7638984362db55ed8ddc1b978937f'
       OR md5(pg_get_functiondef('public.award_trivia_run_before_phase9_v4(uuid, integer, integer, integer, integer, integer, integer, integer, uuid, jsonb)'::regprocedure))
       IS DISTINCT FROM '50ff80108b86eabe813437d5a2b1f680' THEN
        RAISE EXCEPTION 'pre-flight failed: the solo settlement chain changed since it was read';
    END IF;
    IF to_regprocedure('public.trivia_session_settle_solo_at_deadline_v1(uuid, integer, jsonb, uuid)') IS NOT NULL
       OR to_regprocedure('public.trivia_solo_runs_due_at_deadline_v1(integer)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: a deadline settlement function already exists';
    END IF;
END
$pre$;

-- 1. A solo engine-3 run may settle after its deadline. Its answers are fenced
--    at write time (the answer function refuses anything after expires_at), so
--    a late settlement pays exactly what a settlement at the deadline pays. It
--    is recorded as submitted at the deadline. Legacy, PvP and tournament
--    sessions keep the plain deadline.
CREATE OR REPLACE FUNCTION public.award_trivia_run(p_session_id uuid, p_score integer, p_correct integer, p_total integer, p_diamonds integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_session public.trivia_sessions%ROWTYPE;
    v_score integer := GREATEST(0, COALESCE(p_score, 0));
    v_correct integer := GREATEST(0, COALESCE(p_correct, 0));
    v_total integer := GREATEST(0, COALESCE(p_total, 0));
    v_award integer := GREATEST(0, COALESCE(p_diamonds, 0));
    v_result jsonb;
    v_now timestamptz;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required';
    END IF;
    IF p_session_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'missing_session_id');
    END IF;
    IF v_correct > v_total THEN
        RETURN jsonb_build_object('success', false, 'error', 'correct_exceeds_total');
    END IF;

    -- One sampled wall-clock instant is used by both assignment and predicate;
    -- separate VOLATILE calls could straddle the exact deadline.
    v_now := clock_timestamp();
    -- A solo engine-3 run (ledger row 182) settles on the answers recorded
    -- before its deadline whenever it is settled: on time, late, or by the
    -- hourly deadline settlement. It is recorded as submitted at the deadline.
    UPDATE public.trivia_sessions
       SET status = 'submitted', submitted_at = LEAST(v_now, expires_at), score = v_score,
           correct_count = v_correct, diamonds_awarded = v_award
     WHERE id = p_session_id
       AND status = 'open'
       AND expires_at IS NOT NULL
       AND (expires_at >= v_now
            OR (engine_version IS NOT NULL AND mode NOT IN ('pvp', 'tournaments')))
     RETURNING * INTO v_session;

    IF NOT FOUND THEN
        SELECT * INTO v_session
          FROM public.trivia_sessions
         WHERE id = p_session_id
         FOR UPDATE;
        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', false, 'error', 'session_not_found');
        END IF;
        v_now := clock_timestamp();
        IF v_session.status = 'open'
           AND (v_session.expires_at IS NULL OR v_session.expires_at < v_now) THEN
            UPDATE public.trivia_sessions
               SET status = 'expired'
             WHERE id = p_session_id
               AND status = 'open'
               AND (expires_at IS NULL OR expires_at < v_now);
            RETURN jsonb_build_object(
                'success', false,
                'error', 'session_expired',
                'expires_at', v_session.expires_at,
                'deadline_missing', v_session.expires_at IS NULL
            );
        END IF;
        RETURN jsonb_build_object('success', false, 'error',
            CASE WHEN v_session.status = 'submitted' THEN 'already_submitted' ELSE 'session_closed' END);
    END IF;

    IF v_award > 0 THEN
        -- Phase 2: switch-aware reward credit (identical platform call while solo_journal is off)
        SELECT public.trivia_solo_credit(
            v_session.user_id, v_award, 'trivia_run',
            'Trivia run reward (' || COALESCE(v_session.mode, 'unknown') || ')',
            'trivia_session_' || p_session_id::text, 'trivia_session', p_session_id::text, v_session.mode
        ) INTO v_result;
        IF COALESCE((v_result ->> 'success')::boolean, false) IS NOT TRUE
           AND COALESCE((v_result ->> 'duplicate')::boolean, false) IS NOT TRUE THEN
            RAISE EXCEPTION 'trivia payout rejected: %', COALESCE(v_result ->> 'error', 'unknown');
        END IF;
    END IF;
    RETURN jsonb_build_object(
        'success', true, 'session_id', p_session_id, 'score', v_score,
        'correct_count', v_correct, 'diamonds_awarded', v_award,
        'deduped', COALESCE((v_result ->> 'duplicate')::boolean, false),
        'new_balance', v_result -> 'new_balance'
    );
END;
$function$;

-- 2. The overdue solo runs with recorded answers, for the hourly settlement.
CREATE FUNCTION public.trivia_solo_runs_due_at_deadline_v1(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'id', d.id, 'user_id', d.user_id, 'mode', d.mode, 'status', d.status,
               'created_at', d.created_at, 'expires_at', d.expires_at,
               'engine_version', d.engine_version, 'survival_level', d.survival_level)
             ORDER BY d.expires_at, d.id), '[]'::jsonb)
      FROM (SELECT s.id, s.user_id, s.mode, s.status, s.created_at, s.expires_at, s.engine_version, s.survival_level
              FROM public.trivia_sessions s
             WHERE s.status = 'open'
               AND s.engine_version IS NOT NULL
               AND s.mode NOT IN ('pvp', 'tournaments')
               AND s.expires_at < now()
               AND EXISTS (SELECT 1 FROM public.trivia_session_answers a
                            WHERE a.session_id = s.id AND a.outcome IS NOT NULL)
               AND NOT public.trivia_p3_session_is_held_evidence(s.id)
             ORDER BY s.expires_at, s.id
             LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) d
$function$;

-- 3. Settle one overdue solo run at its deadline. The amount comes from the
--    shared formula module (src/lib/trivia/soloRunSettlement.js); the grade, the
--    cap and the one-time credit are decided by the same settlement chain the
--    player's own submit uses. A refusal the player's submit would also get
--    (miss limit, unverified entry) closes the run as expired with its reason.
CREATE FUNCTION public.trivia_session_settle_solo_at_deadline_v1(
    p_session_id uuid, p_diamonds integer, p_grade_basis jsonb, p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
    s public.trivia_sessions%ROWTYPE;
    v_res jsonb;
    v_err text;
BEGIN
    IF p_session_id IS NULL OR p_request_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
    END IF;
    SELECT * INTO s FROM public.trivia_sessions WHERE id = p_session_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'session_not_found'); END IF;
    IF s.engine_version IS NULL OR s.mode IN ('pvp', 'tournaments') THEN
        RETURN jsonb_build_object('success', false, 'error', 'not_solo_engine_v3');
    END IF;
    IF s.status = 'submitted' THEN
        -- The player (or an earlier sweep) settled it first: replay that receipt.
        RETURN public.trivia_session_settle_solo_v5(s.id, s.user_id, 0, p_grade_basis, p_request_id);
    END IF;
    IF s.status <> 'open' THEN RETURN jsonb_build_object('success', false, 'error', 'session_closed'); END IF;
    IF s.expires_at >= clock_timestamp() THEN
        RETURN jsonb_build_object('success', false, 'error', 'deadline_not_reached');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_session_answers a
                    WHERE a.session_id = s.id AND a.outcome IS NOT NULL) THEN
        RETURN jsonb_build_object('success', false, 'error', 'no_recorded_answers');
    END IF;
    IF public.trivia_p3_session_is_held_evidence(s.id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'held_evidence');
    END IF;
    v_res := public.trivia_session_settle_solo_v5(s.id, s.user_id, p_diamonds, p_grade_basis, p_request_id);
    IF coalesce((v_res ->> 'success')::boolean, false) IS TRUE THEN
        -- award_trivia_run stamps submitted_at = expires_at for a run settled after
        -- its deadline, which is the durable record that it was settled there.
        RETURN v_res || jsonb_build_object('settledAtDeadline', true);
    END IF;
    v_err := v_res ->> 'error';
    IF v_err IN ('run_miss_limit_reached', 'entry_not_verified', 'invalid_settlement_facts', 'session_owner_missing') THEN
        PERFORM public.trivia_p3_expire_session(s.id, 'deadline_settlement_refused: ' || v_err);
        RETURN v_res || jsonb_build_object('expired', true);
    END IF;
    RETURN v_res;
END
$function$;

REVOKE ALL ON FUNCTION public.trivia_solo_runs_due_at_deadline_v1(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_session_settle_solo_at_deadline_v1(uuid, integer, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_solo_runs_due_at_deadline_v1(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_session_settle_solo_at_deadline_v1(uuid, integer, jsonb, uuid) TO service_role;

-- 4. The sweep never expires a solo run that still has recorded answers to be
--    paid on. The hourly settlement (run just before it) settles those; one it
--    could not settle stays open, is counted as sessions_stale_open, and is
--    retried next hour. Seven days past the deadline it is expired with its own
--    reason so nothing sits open forever.
CREATE OR REPLACE FUNCTION public.trivia_expire_stale_sessions_v1(p_limit integer DEFAULT 500)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE r record; v_expired integer := 0; v_held integer := 0; v_match uuid; v_res jsonb;
        v_pvp_settled integer := 0; v_pvp_failed integer := 0; v_solo_awaiting integer := 0;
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
    SELECT count(*) INTO v_solo_awaiting FROM public.trivia_sessions s
     WHERE s.status = 'open' AND s.engine_version IS NOT NULL AND s.mode NOT IN ('pvp', 'tournaments')
       AND s.expires_at < now() AND s.expires_at >= now() - interval '7 days'
       AND EXISTS (SELECT 1 FROM public.trivia_session_answers a WHERE a.session_id = s.id AND a.outcome IS NOT NULL);
    FOR r IN SELECT id, expires_at,
                    (engine_version IS NOT NULL AND mode NOT IN ('pvp', 'tournaments')
                     AND EXISTS (SELECT 1 FROM public.trivia_session_answers a
                                  WHERE a.session_id = s.id AND a.outcome IS NOT NULL)) AS solo_with_answers
               FROM public.trivia_sessions s
              WHERE status = 'open'
                AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_session_links l
                                  JOIN public.trivia_pvp_matches m ON m.id = l.match_id
                                 WHERE l.session_id = s.id AND m.engine_version = 'pvp-v2'
                                   AND m.status IN ('pending', 'active', 'settling'))
                -- Ledger row 182: a solo run with recorded answers is settled on
                -- them by the hourly deadline settlement, never expired unpaid.
                AND NOT (engine_version IS NOT NULL AND mode NOT IN ('pvp', 'tournaments')
                         AND expires_at >= now() - interval '7 days'
                         AND EXISTS (SELECT 1 FROM public.trivia_session_answers a
                                      WHERE a.session_id = s.id AND a.outcome IS NOT NULL))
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
                CASE WHEN r.expires_at IS NULL THEN 'legacy_no_deadline_over_6h'
                     WHEN r.solo_with_answers THEN 'solo_run_unsettled_7d_after_deadline'
                     ELSE 'deadline_passed' END);
            v_expired := v_expired + 1;
        END IF;
    END LOOP;
    RETURN jsonb_build_object('success', true, 'expired', v_expired, 'held', v_held,
                              'pvp_settled', v_pvp_settled, 'pvp_failed', v_pvp_failed,
                              'solo_awaiting_settlement', v_solo_awaiting);
END $function$;

-- 5. BACKFILL. Every engine-3 solo run that expired with recorded answers and
--    was never paid. They cannot reopen (trivia_session_binding_guard_v1) and
--    their 'expired' result row is append-only, so each is settled where it
--    stands, with the same effects and the same idempotency keys as
--    award_trivia_run_before_phase9_v4: the reward credit
--    'trivia_session_<id>', the daily cap of the run's own Chicago play day,
--    the score row, the streak and the Daily completion bonus key
--    'trivia_daily_bonus_<user>_<day>'. The amounts are the shared JS formula's
--    output for each run's current database grade (soloRunRawDiamonds, time
--    remaining 0, no cash-out), and each grade is asserted unchanged here.
DO $backfill$
DECLARE
    r record;
    s public.trivia_sessions%ROWTYPE;
    g jsonb;
    v_ms jsonb;
    v_play_date date;
    v_cap integer;
    v_earned integer;
    v_clamped integer;
    v_credit jsonb;
    v_bonus jsonb;
    v_bonus_amount integer;
    v_completion integer;
    v_total_for_stats integer;
    v_existing public.trivia_scores%ROWTYPE;
    v_score_id uuid;
    v_streak jsonb;
    v_rows integer := 0;
    v_paid integer := 0;
    v_bonus_paid integer := 0;
    v_streaks integer := 0;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            ('66a5478a-4393-4877-86f1-b19fb146be62'::uuid, 'arcade',   0,  8, 1, 20, 0),
            ('57dc00a7-bea0-4c43-8313-5431f83a92e3'::uuid, 'survival', 0, 11, 1, 20, 0),
            ('b97f8f1d-7a30-4b9f-85e1-32df44497af5'::uuid, 'survival', 0,  7, 1, 20, 0),
            ('6926db04-7e52-40ce-a844-033d5b56e895'::uuid, 'history',  1,  4, 2, 20, 0),
            ('3a3f0a53-d356-4f80-9768-1acdfa178747'::uuid, 'pro',      1,  7, 2, 20, 0),
            ('fb9c4fbd-be40-4ec2-a22c-a32c3963fa16'::uuid, 'daily',    1,  5, 5, 10, 0),
            ('2a3e864b-8ad4-4f3d-bac0-39e9961de7a5'::uuid, 'rules',    0,  1, 0, 20, 0),
            ('e37162ec-d9eb-4304-ae14-1d649098a975'::uuid, 'daily',    1,  6, 1, 10, 0),
            ('0d54eb5a-e487-451d-aa73-0de3e7b00545'::uuid, 'history',  0,  0, 0, 20, 0),
            ('534a9b3a-724e-4774-b172-efbbec899cee'::uuid, 'mtt',      0,  0, 0, 20, 0),
            ('277cc577-bf3f-48f1-84b1-0c734b3d72fe'::uuid, 'history',  0,  2, 1, 20, 0),
            ('f9c43e54-4acf-48ec-b58d-96b0134dd5ef'::uuid, 'survival', 6, 20, 6, 20, 7),
            ('1fe2dde3-c287-4f66-8ea7-20f9cf83e956'::uuid, 'icm',      2, 20, 5, 20, 0),
            ('af0c9435-d055-4a19-88b8-da1c389e9fb5'::uuid, 'mtt',      1, 20, 1, 20, 0),
            ('7b82b9c0-7a75-4563-b2b6-3ca9dc3679c7'::uuid, 'mtt',      1, 20, 1, 20, 0)
        ) AS v(id, mode, correct, graded_total, answered, total, diamonds)
    LOOP
        SELECT * INTO s FROM public.trivia_sessions WHERE id = r.id FOR UPDATE;
        IF NOT FOUND OR s.status <> 'expired' OR s.engine_version IS NULL OR s.mode <> r.mode
           OR s.settlement_result IS NOT NULL OR coalesce(s.diamonds_awarded, 0) <> 0 THEN
            RAISE EXCEPTION 'backfill: session % is no longer an unpaid expired % run', r.id, r.mode;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.trivia_session_answers a WHERE a.session_id = s.id AND a.outcome IS NOT NULL) THEN
            RAISE EXCEPTION 'backfill: session % has no recorded answers', r.id;
        END IF;
        g := public.trivia_p3_grade(s.id);
        IF (g ->> 'correct')::int <> r.correct OR (g ->> 'graded_total')::int <> r.graded_total
           OR (g ->> 'answered')::int <> r.answered OR (g ->> 'total')::int <> r.total THEN
            RAISE EXCEPTION 'backfill: grade of % moved: %', r.id, g - 'per_question' - 'sequence';
        END IF;
        IF s.mode IN ('endless', 'survival') THEN
            v_ms := public.trivia_solo_miss_status_v1(s.id, s.user_id);
            IF coalesce((v_ms ->> 'success')::boolean, false) IS NOT TRUE
               OR coalesce((v_ms ->> 'overrun')::boolean, false) THEN
                RAISE EXCEPTION 'backfill: % fails the miss boundary: %', r.id, v_ms;
            END IF;
        END IF;
        IF s.mode IN ('arcade','mtt','cash','icm','gto','mixed','endless','survival','time-attack')
           AND s.entry_state NOT IN ('charged','vip','continuation','ticket') THEN
            RAISE EXCEPTION 'backfill: % entry not verified (%)', r.id, s.entry_state;
        END IF;
        v_play_date := (s.created_at AT TIME ZONE 'America/Chicago')::date;
        PERFORM pg_advisory_xact_lock(hashtextextended(s.user_id::text || ':' || s.mode || ':' || v_play_date::text, 0));
        v_cap := CASE s.mode
            WHEN 'daily' THEN 10 WHEN 'history' THEN 10 WHEN 'rules' THEN 10 WHEN 'pro' THEN 10
            WHEN 'arcade' THEN 40 WHEN 'survival' THEN 80 WHEN 'mtt' THEN 40
            WHEN 'cash' THEN 40 WHEN 'icm' THEN 40 WHEN 'gto' THEN 60
            WHEN 'mixed' THEN 40 WHEN 'endless' THEN 40 WHEN 'time-attack' THEN 40 ELSE 0 END;
        SELECT coalesce(sum(diamonds_awarded), 0)::integer INTO v_earned
          FROM public.trivia_sessions x
         WHERE x.user_id = s.user_id AND x.mode = s.mode AND x.id <> s.id
           AND (x.status = 'submitted' OR (x.status = 'expired' AND x.settlement_result ? 'settled_at_deadline'))
           AND (x.created_at AT TIME ZONE 'America/Chicago')::date = v_play_date;
        v_clamped := least(r.diamonds, greatest(v_cap - v_earned, 0));
        IF v_clamped > 0 THEN
            v_credit := public.trivia_solo_credit(s.user_id, v_clamped, 'trivia_run',
                'Trivia run reward (' || s.mode || ')',
                'trivia_session_' || s.id::text, 'trivia_session', s.id::text, s.mode);
            IF coalesce((v_credit ->> 'success')::boolean, false) IS NOT TRUE
               AND coalesce((v_credit ->> 'duplicate')::boolean, false) IS NOT TRUE THEN
                RAISE EXCEPTION 'backfill: credit for % rejected: %', r.id, v_credit;
            END IF;
            v_paid := v_paid + v_clamped;
        END IF;

        v_total_for_stats := CASE WHEN s.mode IN ('endless','time-attack')
            THEN greatest(r.answered, r.correct) ELSE greatest(r.graded_total, r.correct) END;
        v_score_id := NULL;
        IF s.mode = 'daily' THEN
            SELECT * INTO v_existing FROM public.trivia_scores
             WHERE user_id = s.user_id AND mode = 'daily' AND play_date = v_play_date
             ORDER BY created_at LIMIT 1 FOR UPDATE;
            IF FOUND THEN
                IF v_existing.server_verified IS NOT TRUE OR (g ->> 'score')::int > coalesce(v_existing.score, 0) THEN
                    UPDATE public.trivia_scores
                       SET score = (g ->> 'score')::int, correct_count = r.correct,
                           total_questions = v_total_for_stats, diamonds_earned = v_clamped,
                           session_id = s.id, server_verified = true
                     WHERE id = v_existing.id RETURNING id INTO v_score_id;
                ELSE
                    v_score_id := v_existing.id;
                END IF;
            END IF;
        END IF;
        IF v_score_id IS NULL THEN
            INSERT INTO public.trivia_scores(user_id, username, mode, score, correct_count, total_questions,
                diamonds_earned, play_date, session_id, server_verified)
            SELECT s.user_id, p.username, s.mode, (g ->> 'score')::int, r.correct, v_total_for_stats,
                   v_clamped, v_play_date, s.id, true
              FROM public.profiles p WHERE p.id = s.user_id RETURNING id INTO v_score_id;
        END IF;
        IF v_score_id IS NULL THEN RAISE EXCEPTION 'backfill: no profile for %', r.id; END IF;

        v_bonus_amount := 0;
        IF s.mode = 'daily' THEN
            v_streak := public.trivia_streak_apply_daily_v1(s.user_id, v_play_date);
            IF coalesce((v_streak ->> 'success')::boolean, false) IS NOT TRUE THEN
                RAISE EXCEPTION 'backfill: streak for % failed: %', r.id, v_streak;
            END IF;
            UPDATE public.trivia_streaks
               SET total_games_played = coalesce(total_games_played, 0)
                       + CASE WHEN coalesce(v_streak ->> 'action', '') = 'initialized' THEN 0 ELSE 1 END,
                   total_correct = coalesce(total_correct, 0) + r.correct, updated_at = now()
             WHERE user_id = s.user_id;
            v_streaks := v_streaks + 1;
            INSERT INTO public.daily_trivia_plays AS d (user_id, played_date, was_correct, streak_at_time, created_at)
            VALUES (s.user_id, v_play_date, r.correct > 0,
                    coalesce((SELECT current_streak FROM public.trivia_streaks WHERE user_id = s.user_id), 0), now())
            ON CONFLICT (user_id, played_date) DO UPDATE SET was_correct = d.was_correct OR EXCLUDED.was_correct,
                streak_at_time = greatest(coalesce(d.streak_at_time, 0), EXCLUDED.streak_at_time);
            SELECT count(*) FILTER (WHERE a.outcome IS NOT NULL OR a.server_voided_at IS NOT NULL
                    OR NOT q.structurally_valid OR t.audit_verified IS FALSE
                    OR EXISTS (SELECT 1 FROM public.trivia_question_quarantine z
                                WHERE z.question_id = a.question_id AND z.released_at IS NULL))
              INTO v_completion
              FROM public.trivia_session_answers a
              JOIN public.trivia_question_revisions q ON q.id = a.revision_id
              JOIN public.trivia_questions t ON t.id = a.question_id
             WHERE a.session_id = s.id;
            IF r.total >= 10 AND v_completion >= r.total THEN
                v_bonus := public.trivia_solo_credit(s.user_id, 10, 'trivia_daily_bonus',
                    'Daily trivia completion bonus',
                    'trivia_daily_bonus_' || s.user_id::text || '_' || v_play_date::text,
                    'trivia_daily_bonus',
                    'trivia_daily_bonus_' || s.user_id::text || '_' || v_play_date::text,
                    'daily');
                IF coalesce((v_bonus ->> 'success')::boolean, false) IS TRUE THEN
                    v_bonus_amount := 10;
                ELSIF coalesce((v_bonus ->> 'duplicate')::boolean, false) IS NOT TRUE THEN
                    RAISE EXCEPTION 'backfill: daily bonus for % rejected: %', r.id, v_bonus;
                END IF;
            END IF;
            -- A Daily of 8 or more correct earns a Nightly seat ticket; none here does.
            IF r.correct >= 8 THEN RAISE EXCEPTION 'backfill: % would owe a seat ticket', r.id; END IF;
        ELSE
            INSERT INTO public.trivia_streaks AS t (user_id, current_streak, best_streak, last_play_date,
                total_games_played, total_correct, updated_at)
            VALUES (s.user_id, 0, 0, NULL, 1, r.correct, now())
            ON CONFLICT (user_id) DO UPDATE SET total_games_played = coalesce(t.total_games_played, 0) + 1,
                total_correct = coalesce(t.total_correct, 0) + EXCLUDED.total_correct, updated_at = now();
        END IF;
        v_bonus_paid := v_bonus_paid + v_bonus_amount;

        UPDATE public.trivia_sessions
           SET score = (g ->> 'score')::int, correct_count = r.correct, diamonds_awarded = v_clamped,
               settlement_result = jsonb_build_object('success', true, 'session_id', s.id,
                   'settled_at_deadline', true, 'backfill', '20261217_trivia_solo_runs_settle_on_their_answers',
                   'score', (g ->> 'score')::int, 'correct_count', r.correct, 'correct', r.correct,
                   'graded_total', r.graded_total, 'total', r.total, 'voided', (g ->> 'voided')::int,
                   'diamonds_awarded', v_clamped, 'daily_bonus_awarded', v_bonus_amount,
                   'score_id', v_score_id, 'settled_at', clock_timestamp())
         WHERE id = s.id AND status = 'expired';
        v_rows := v_rows + 1;
    END LOOP;
    IF v_rows <> 15 OR v_paid <> 7 OR v_bonus_paid <> 10 OR v_streaks <> 2 THEN
        RAISE EXCEPTION 'backfill totals moved: runs %, reward diamonds %, daily bonus %, daily streaks %',
            v_rows, v_paid, v_bonus_paid, v_streaks;
    END IF;
    -- Every expired solo run with recorded answers is now settled.
    IF EXISTS (SELECT 1 FROM public.trivia_sessions x
                WHERE x.status = 'expired' AND x.engine_version IS NOT NULL AND x.mode NOT IN ('pvp','tournaments')
                  AND x.settlement_result IS NULL
                  AND EXISTS (SELECT 1 FROM public.trivia_session_answers a WHERE a.session_id = x.id AND a.outcome IS NOT NULL)) THEN
        RAISE EXCEPTION 'backfill: an expired solo run with recorded answers is still unpaid';
    END IF;
END
$backfill$;

-- 6. POST-CHECK. The installed bodies are the ones rehearsed on production, and
--    the backfill paid exactly what it was proved to pay.
DO $post$
BEGIN
    IF md5(pg_get_functiondef('public.award_trivia_run(uuid, integer, integer, integer, integer)'::regprocedure))
           IS DISTINCT FROM '3d6e613c7893f519dfe8831a71e7eb01'
       OR md5(pg_get_functiondef('public.trivia_expire_stale_sessions_v1(integer)'::regprocedure))
           IS DISTINCT FROM 'e37b33945f9e5047fcbd054569e3422c'
       OR md5(pg_get_functiondef('public.trivia_solo_runs_due_at_deadline_v1(integer)'::regprocedure))
           IS DISTINCT FROM '51f229a596203bc6a40dee4bb3277b43'
       OR md5(pg_get_functiondef('public.trivia_session_settle_solo_at_deadline_v1(uuid, integer, jsonb, uuid)'::regprocedure))
           IS DISTINCT FROM '06a6715cd8f69bb66abdbea15ac95928' THEN
        RAISE EXCEPTION 'post-check failed: an installed body differs from the rehearsed one';
    END IF;
    IF (SELECT count(*) FROM public.trivia_sessions WHERE settlement_result ? 'settled_at_deadline') <> 15
       OR (SELECT coalesce(sum(amount), 0) FROM public.diamond_transactions
            WHERE reference_id = 'trivia_session_f9c43e54-4acf-48ec-b58d-96b0134dd5ef') <> 7
       OR (SELECT coalesce(sum(amount), 0) FROM public.diamond_transactions
            WHERE reference_id = 'trivia_daily_bonus_a26be2bd-4a10-4b19-94e4-7e9024659439_2026-11-26') <> 10 THEN
        RAISE EXCEPTION 'post-check failed: backfill totals differ from the rehearsal';
    END IF;
    IF has_function_privilege('authenticated', 'public.trivia_session_settle_solo_at_deadline_v1(uuid, integer, jsonb, uuid)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.trivia_solo_runs_due_at_deadline_v1(integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-check failed: a deadline settlement function is callable by a client role';
    END IF;
END
$post$;
