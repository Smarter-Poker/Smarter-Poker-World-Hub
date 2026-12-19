-- ═══════════════════════════════════════════════════════════════════════
-- 20261218142100_trivia_pvp_runback_horse_answers_like_a_person.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (money: a rematch binds a wagered match)
-- AUTHOR:      Claude (Trivia PvP lane), owner authority 2026-12-18
-- AFFECTS:     trivia_pvp_runback_v1, new function trivia_pvp__runback_horse_delay_seconds
-- IRREVERSIBLE: no (rollback below)
--
-- WHY (ledger 193):
--   A rematch against a person is pending until that person confirms. A rematch
--   against a horse paired the instant the person confirmed, every time, and a
--   rematch the horse would not play (horses paused, a finished series, the
--   repeat window) was refused at once with opponent_unavailable. Both are a
--   rhythm no person has, so the rematch screen told the player who was a horse.
--   CLAUDE.md 10.5: horses are players, treated identically.
--
-- HOW:
--   * Confirming a rematch against a horse now creates the same pending
--     invitation a rematch against a person does (same row, same expiry, same
--     Cancel). The horse's answer is drawn once, then, and kept only in
--     trivia_pvp_runback_horse_answers (20261218142000, installed first):
--     it answers 97 % of the time inside a series that is still running and
--     80 % of the time for a new series, after a person-like delay
--     (3 s plus log-normal, median about 11 s, 95th percentile about 28 s).
--     A rematch the horse would not play is drawn as one it never answers, so
--     the invitation stays pending and expires like any unanswered one.
--   * Nothing runs at the drawn instant. The person's own read of the rematch
--     (the screen polls while pending, and every confirm or cancel reads it)
--     pairs a due answer through the same trivia_pvp__pair_runback the
--     immediate path used, under the same two user locks a confirm takes.
--   * The pairing runs in its own subtransaction. A busy horse, the concurrency
--     ceiling, a person already searching or seated, or a lock wait: tried again
--     a few seconds later, at most three tries in all, then it never answers.
--     An expired invitation, a cancelled one, or a person who cannot cover the
--     stake: it never answers. The read itself always succeeds.
--   * A rematch between two people is unchanged.
--
-- ROLLBACK (pasteable): re-create trivia_pvp_runback_v1 from
--   20261217031200_trivia_runback_transaction_budget.sql (md5 033fa6842d1bcbb3ccd6cc4769eec84a),
--   then DROP FUNCTION public.trivia_pvp__runback_horse_delay_seconds();
-- ═══════════════════════════════════════════════════════════════════════

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)'::regprocedure))
       <> '033fa6842d1bcbb3ccd6cc4769eec84a' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_runback_v1 is not the body this migration edits';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp__pair_runback(public.trivia_pvp_runbacks,boolean)'::regprocedure))
       <> '6745e701cb979135313de60bf12b7348' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__pair_runback is not the body this migration relies on';
    END IF;
    IF to_regclass('public.trivia_pvp_runback_horse_answers') IS NULL
       OR to_regprocedure('public.trivia_friend_challenge__horse_u01()') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: install 20261218142000 and the friend challenge helpers first';
    END IF;
END
$pre$;

CREATE FUNCTION public.trivia_pvp__runback_horse_delay_seconds()
 RETURNS double precision
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
    z double precision := sqrt(-2 * ln(public.trivia_friend_challenge__horse_u01()))
                          * cos(2 * pi() * public.trivia_friend_challenge__horse_u01());
BEGIN
    RETURN 3 + exp(ln(8) + 0.7 * z);
END $function$;
REVOKE ALL ON FUNCTION public.trivia_pvp__runback_horse_delay_seconds() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trivia_pvp_runback_v1(p_user_id uuid, p_source_match_id uuid, p_action text, p_format text, p_stake integer, p_rules_version text, p_horses_allowed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '18s'
 SET lock_timeout TO '3s'
AS $function$
DECLARE
    m public.trivia_pvp_matches%ROWTYPE;
    r public.trivia_pvp_runbacks%ROWTYPE;
    prev public.trivia_pvp_runbacks%ROWTYPE;
    cfg public.trivia_pvp_engine_config%ROWTYPE;
    h public.trivia_pvp_runback_horse_answers%ROWTYPE;
    src uuid := p_source_match_id;
    rival uuid;
    rival_name text;
    automatic boolean;
    current_rules text;
    continuation boolean := false;
    mine integer := 0;
    theirs integer := 0;
    pos integer;
    answered boolean := false;
    state text;
    notify_change boolean := false;
    due boolean := false;
    willing boolean := true;
    wait_s double precision;
    paired uuid;
    t timestamptz;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE='42501';
    END IF;
    IF p_user_id IS NULL OR p_action IS NULL OR p_action NOT IN ('status','confirm','cancel')
       OR (p_action<>'status' AND src IS NULL)
    THEN RETURN jsonb_build_object('success',false,'error','invalid_request'); END IF;
    IF src IS NULL THEN
        SELECT x.source_match_id INTO src FROM public.trivia_pvp_runbacks x
         WHERE p_user_id IN (x.player1_id,x.player2_id) AND x.cancelled_at IS NULL
           AND ((x.match_id IS NULL AND x.expires_at>clock_timestamp()) OR
                (x.match_id IS NOT NULL AND x.offered_at>clock_timestamp()-interval '24 hours'))
         ORDER BY EXISTS (SELECT 1 FROM public.trivia_pvp_matches a WHERE a.id=x.match_id
                           AND a.status IN ('pending','active','settling')) DESC,
                  (x.match_id IS NULL) DESC,x.offered_at DESC LIMIT 1;
        IF src IS NULL THEN RETURN jsonb_build_object('success',true,'runback',NULL); END IF;
    END IF;
    SELECT * INTO m FROM public.trivia_pvp_matches
     WHERE id=src AND engine_version='pvp-v2' AND p_user_id IN (player1_id,player2_id);
    IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','match_not_found'); END IF;
    rival := CASE WHEN m.player1_id=p_user_id THEN m.player2_id ELSE m.player1_id END;
    automatic := m.match_kind='human_horse';
    SELECT coalesce(nullif(btrim(display_name),''),nullif(btrim(username),'')) INTO rival_name
      FROM public.profiles WHERE id=rival;
    IF rival_name IS NULL OR (automatic AND m.player1_id<>p_user_id) THEN
        RETURN jsonb_build_object('success',false,'error','opponent_unavailable');
    END IF;
    -- Ledger 193: a horse answers a rematch the way a person does. Its answer
    -- is due when the drawn instant has passed; the person's own read pairs it.
    IF automatic THEN
        SELECT EXISTS (SELECT 1 FROM public.trivia_pvp_runback_horse_answers a
            WHERE a.source_match_id=src AND a.outcome IS NULL AND a.answers
              AND a.answer_at<=clock_timestamp()) INTO due;
    END IF;

    IF p_action<>'status' OR due THEN
        PERFORM public.trivia_pvp__user_lock(least(m.player1_id,m.player2_id));
        PERFORM public.trivia_pvp__user_lock(greatest(m.player1_id,m.player2_id));
    END IF;
    t := clock_timestamp();
    SELECT * INTO r FROM public.trivia_pvp_runbacks WHERE source_match_id=src;
    SELECT * INTO prev FROM public.trivia_pvp_runbacks WHERE match_id=src;
    IF prev.series_id IS NOT NULL THEN
        SELECT s.mine,s.theirs INTO mine,theirs FROM public.trivia_pvp__runback_score(prev.series_id,prev.game_number,p_user_id,rival) s;
        continuation := prev.game_number < prev.best_of AND greatest(mine,theirs) <= prev.best_of/2;
    END IF;
    IF due THEN
        SELECT * INTO h FROM public.trivia_pvp_runback_horse_answers
         WHERE source_match_id=src AND outcome IS NULL FOR UPDATE;
        IF FOUND AND h.answers AND h.answer_at<=t THEN
            IF r.source_match_id IS NULL OR r.cancelled_at IS NOT NULL OR r.match_id IS NOT NULL OR t>=r.expires_at THEN
                UPDATE public.trivia_pvp_runback_horse_answers SET outcome='lapsed',resolved_at=t,
                    outcome_reason=CASE WHEN r.cancelled_at IS NOT NULL THEN 'cancelled'
                        WHEN r.match_id IS NOT NULL THEN 'already_paired' ELSE 'expired' END
                 WHERE source_match_id=src;
            ELSE
                BEGIN
                    paired := public.trivia_pvp__pair_runback(r,true);
                    UPDATE public.trivia_pvp_runback_horse_answers SET outcome='accepted',match_id=paired,
                        attempts=attempts+1,resolved_at=t WHERE source_match_id=src;
                    notify_change := true;
                EXCEPTION
                    WHEN SQLSTATE 'P5010' OR SQLSTATE 'P5002' OR unique_violation OR lock_not_available THEN
                        -- Busy right now: a person would try again in a moment.
                        UPDATE public.trivia_pvp_runback_horse_answers SET attempts=attempts+1,
                            answer_at=t+make_interval(secs=>4+6*public.trivia_friend_challenge__horse_u01()),
                            outcome=CASE WHEN attempts+1>=3 OR SQLERRM='invitation_expired' THEN 'lapsed' END,
                            outcome_reason=CASE WHEN attempts+1>=3 OR SQLERRM='invitation_expired' THEN SQLERRM END,
                            resolved_at=CASE WHEN attempts+1>=3 OR SQLERRM='invitation_expired' THEN t END
                         WHERE source_match_id=src;
                    WHEN OTHERS THEN
                        RAISE WARNING 'PvP rematch horse answer lapsed (%: %)',SQLSTATE,SQLERRM;
                        UPDATE public.trivia_pvp_runback_horse_answers SET attempts=attempts+1,outcome='lapsed',
                            outcome_reason='error:'||SQLSTATE,resolved_at=t WHERE source_match_id=src;
                END;
                SELECT * INTO STRICT r FROM public.trivia_pvp_runbacks WHERE source_match_id=src;
            END IF;
        END IF;
    END IF;
    IF p_action='cancel' THEN
        IF r.source_match_id IS NULL OR r.match_id IS NOT NULL OR t>=r.expires_at THEN
            RETURN jsonb_build_object('success',false,'error','invitation_closed');
        END IF;
        notify_change := r.cancelled_at IS NULL;
        UPDATE public.trivia_pvp_runbacks SET cancelled_at=coalesce(cancelled_at,t)
          WHERE source_match_id=src RETURNING * INTO r;
        UPDATE public.trivia_pvp_runback_horse_answers SET outcome='lapsed',outcome_reason='cancelled',resolved_at=t
         WHERE source_match_id=src AND outcome IS NULL;
    ELSIF p_action='confirm' THEN
        IF p_format IS NULL OR p_format NOT IN ('rematch','best_of_three','best_of_five','sudden_death')
           OR p_stake IS DISTINCT FROM m.stake_amount OR p_rules_version IS DISTINCT FROM m.rules_version_id
           OR (r.source_match_id IS NOT NULL AND r.format<>p_format)
           OR (continuation AND prev.format<>p_format)
        THEN RETURN jsonb_build_object('success',false,'error','terms_mismatch'); END IF;
        IF r.match_id IS NULL THEN
            IF m.status NOT IN ('complete','completed') OR m.completed_at IS NULL
               OR NOT EXISTS (SELECT 1 FROM public.trivia_pvp_settlement_decisions WHERE match_id=src)
               OR EXISTS (SELECT 1 FROM public.competitive_quarantine WHERE entity_type='trivia_pvp_match' AND entity_id=src)
            THEN RETURN jsonb_build_object('success',false,'error','match_not_settled'); END IF;
            IF r.cancelled_at IS NOT NULL OR t>=r.expires_at OR m.completed_at<=t-interval '24 hours' THEN
                RETURN jsonb_build_object('success',false,'error','invitation_closed');
            END IF;
            SELECT rules_version_id INTO current_rules FROM public.trivia_rules_current
             WHERE rules_key='pvp.standard' FOR SHARE;
            IF current_rules IS DISTINCT FROM p_rules_version
               OR (public.trivia_rules_get(current_rules)->'rules'->'stakes' @> to_jsonb(p_stake)) IS NOT TRUE
            THEN RETURN jsonb_build_object('success',false,'error','rules_quote_stale'); END IF;
            SELECT * INTO cfg FROM public.trivia_pvp_engine_config WHERE id=1 FOR SHARE;
            IF cfg.joins_enabled IS NOT TRUE THEN RETURN jsonb_build_object('success',false,'error','pvp_joins_paused'); END IF;
            -- A rematch the horse will not play is one it never answers, as a
            -- person who walks away; it is never refused at once (ledger 193).
            IF automatic AND (p_horses_allowed IS NOT TRUE OR cfg.horses_enabled IS NOT TRUE
                OR (prev.series_id IS NOT NULL AND NOT continuation)
                OR (NOT continuation AND EXISTS (
                    SELECT 1 FROM public.trivia_pvp_runbacks x WHERE x.player1_id=m.player1_id
                      AND EXISTS (SELECT 1 FROM public.trivia_pvp_matches prior WHERE prior.id=x.match_id
                        AND prior.match_kind='human_horse')
                      AND x.paired_at > t-make_interval(secs=>cfg.horse_repeat_window_seconds))))
            THEN willing := false; END IF;
            IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=m.player1_id AND NOT coalesce(is_horse,false))
                OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=m.player2_id AND coalesce(is_horse,false)=automatic)
            THEN RETURN jsonb_build_object('success',false,'error','opponent_unavailable'); END IF;
            IF EXISTS (SELECT 1 FROM public.profiles WHERE id IN (m.player1_id,m.player2_id)
                AND NOT coalesce(is_horse,false) AND coalesce(diamonds,0)<p_stake)
            THEN RETURN jsonb_build_object('success',false,'error','insufficient_funds'); END IF;
            IF r.source_match_id IS NULL THEN
                IF EXISTS (SELECT 1 FROM public.trivia_pvp_runbacks x WHERE x.offered_by=p_user_id
                    AND x.match_id IS NULL AND x.cancelled_at IS NULL AND x.expires_at>t) THEN
                    RETURN jsonb_build_object('success',false,'error','invitation_pending');
                END IF;
                notify_change := true;
                INSERT INTO public.trivia_pvp_runbacks(source_match_id,series_id,game_number,format,
                    player1_id,player2_id,stake,rules_version,offered_by,offered_at,expires_at)
                VALUES(src,CASE WHEN continuation THEN prev.series_id ELSE gen_random_uuid() END,
                    CASE WHEN continuation THEN prev.game_number+1 ELSE 1 END,p_format,
                    m.player1_id,m.player2_id,p_stake,current_rules,p_user_id,t,
                    least(t+make_interval(secs=>cfg.max_search_seconds),m.completed_at+interval '24 hours'))
                RETURNING * INTO r;
                IF automatic THEN
                    wait_s := public.trivia_pvp__runback_horse_delay_seconds();
                    willing := willing
                        AND public.trivia_friend_challenge__horse_u01() < CASE WHEN continuation THEN 0.97 ELSE 0.80 END
                        AND t+make_interval(secs=>wait_s) < r.expires_at-interval '3 seconds';
                    INSERT INTO public.trivia_pvp_runback_horse_answers(source_match_id,horse_id,answers,answer_at)
                    VALUES(src,m.player2_id,willing,CASE WHEN willing THEN t+make_interval(secs=>wait_s) END);
                END IF;
            END IF;
            IF NOT automatic AND r.offered_by<>p_user_id THEN
                notify_change := true;
                PERFORM public.trivia_pvp__pair_runback(r,false);
                SELECT * INTO STRICT r FROM public.trivia_pvp_runbacks WHERE source_match_id=src;
            END IF;
        END IF;
    ELSIF r.source_match_id IS NULL AND prev.source_match_id IS NOT NULL THEN
        r := prev;
    END IF;

    IF r.source_match_id IS NULL THEN
        IF m.completed_at IS NULL OR NOT EXISTS (SELECT 1 FROM public.trivia_pvp_settlement_decisions WHERE match_id=src) THEN
            RETURN jsonb_build_object('success',true,'runback',NULL);
        END IF;
        r.source_match_id := src;
        r.stake := m.stake_amount;
        r.rules_version := m.rules_version_id;
        r.game_number := 1;
        r.expires_at := m.completed_at+interval '24 hours';
        state := CASE WHEN r.expires_at<=t THEN 'expired' ELSE 'available' END;
    ELSE
        SELECT s.mine,s.theirs INTO mine,theirs FROM public.trivia_pvp__runback_score(r.series_id,r.game_number,p_user_id,rival) s;
        state := CASE WHEN r.cancelled_at IS NOT NULL THEN 'cancelled'
            WHEN r.match_id IS NULL AND r.expires_at<=t THEN 'expired'
            WHEN r.match_id IS NULL THEN 'pending'
            WHEN EXISTS (SELECT 1 FROM public.trivia_pvp_settlement_decisions WHERE match_id=r.match_id) THEN 'complete'
            ELSE 'paired' END;
        IF r.format='sudden_death' AND state='paired' THEN
            SELECT g.open_at INTO pos FROM public.trivia_pvp__paired_progress(r.match_id) g WHERE NOT g.finished;
            SELECT EXISTS (SELECT 1 FROM public.trivia_pvp_session_links l JOIN public.trivia_session_answers a ON a.session_id=l.session_id
               WHERE l.match_id=r.match_id AND l.user_id=p_user_id AND a.position=pos AND a.outcome IS NOT NULL) INTO answered;
        END IF;
    END IF;
    IF notify_change THEN
        -- Public user channels carry invalidations only, never terms or identities.
        -- Status is authoritative even during a realtime service outage.
        BEGIN
            PERFORM realtime.send('{"type":"state_change","action":"runback"}'::jsonb,'state_update',
                'trivia:pvp:user:'||u.id::text,false) FROM (VALUES (m.player1_id),(m.player2_id)) u(id);
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'PvP runback invalidation unavailable (%)',SQLSTATE;
        END;
    END IF;
    RETURN jsonb_build_object('success',true,'runback',jsonb_build_object(
        'sourceMatchId',r.source_match_id,'matchId',r.match_id,'seriesId',r.series_id,
        'status',state,'format',r.format,'stake',r.stake,'rulesVersion',r.rules_version,
        'opponentName',rival_name,'gameNumber',r.game_number,'bestOf',r.best_of,
        'myWins',mine,'opponentWins',theirs,'openPosition',pos,'answeredCurrent',answered,
        'expiresAt',r.expires_at,'myConfirmed',r.match_id IS NOT NULL OR coalesce(r.offered_by=p_user_id,false),
        'opponentConfirmed',r.match_id IS NOT NULL OR coalesce(r.offered_by=rival,false),
        'canConfirm',state='available' OR (state='pending' AND r.offered_by<>p_user_id)
            OR (state='complete' AND EXISTS (
                SELECT 1 FROM public.trivia_pvp_matches game
                 WHERE game.id=r.match_id AND game.completed_at>t-interval '24 hours'
                   AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_runbacks x WHERE x.source_match_id=game.id)
                   AND (NOT automatic OR (r.game_number<r.best_of AND greatest(mine,theirs)<=r.best_of/2)))),
        'canCancel',state='pending','nextFormat',CASE WHEN state='complete' AND r.game_number<r.best_of
            AND greatest(mine,theirs)<=r.best_of/2 THEN r.format END));
EXCEPTION
    WHEN SQLSTATE 'P5010' THEN RETURN jsonb_build_object('success',false,'error',SQLERRM);
    WHEN SQLSTATE 'P5001' THEN RETURN jsonb_build_object('success',false,'error','insufficient_funds');
    WHEN SQLSTATE 'P5003' THEN RETURN jsonb_build_object('success',false,'error','no_questions_available');
    WHEN SQLSTATE 'P5002' OR unique_violation THEN RETURN jsonb_build_object('success',false,'error','opponent_unavailable');
END $function$;

DO $post$
BEGIN
    IF (SELECT prosecdef FROM pg_proc WHERE oid='public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)'::regprocedure) IS NOT TRUE
       OR position('trivia_pvp_runback_horse_answers' IN pg_get_functiondef('public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)'::regprocedure)) = 0
       OR position('IF automatic OR r.offered_by' IN pg_get_functiondef('public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)'::regprocedure)) > 0
       OR has_function_privilege('anon','public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)','EXECUTE')
       OR has_function_privilege('authenticated','public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)','EXECUTE')
       OR NOT has_function_privilege('service_role','public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)','EXECUTE')
       OR has_function_privilege('anon','public.trivia_pvp__runback_horse_delay_seconds()','EXECUTE') THEN
        RAISE EXCEPTION 'post-check failed: trivia_pvp_runback_v1 is not the ledger 193 body or its grants changed';
    END IF;
END
$post$;
