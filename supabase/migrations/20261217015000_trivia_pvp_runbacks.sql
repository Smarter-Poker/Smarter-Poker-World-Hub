-- TIER: 3. Reversible. PvP runbacks, finite series, and paired sudden death.
-- A generic requeue can assign another rival and local series scores are not
-- durable. Bind the players from one settled source, once per source. Every
-- new game uses the existing stake, roster, grading and ledger transaction.
-- No payment for an invitation, no series pot, no modification of existing games.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid)'::regprocedure)) IS DISTINCT FROM 'ca8dc8e976a8f338cc98390a4bca1359'
       OR md5(pg_get_functiondef('public.trivia_session_submit_v3(uuid,uuid,uuid)'::regprocedure)) IS DISTINCT FROM '8273efb5f22b1c91c8ab035d868f07fd'
       OR md5(pg_get_functiondef('public.trivia_session_view_v3(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'd5546964a02d6203d25cda184f0d86d8'
       OR md5(pg_get_functiondef('public.trivia_post_settlement_review_v1(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'fc38f353d621be317c9f1543e289ea13'
       OR md5(pg_get_functiondef('public.trivia_pvp__dto(uuid,timestamptz,boolean)'::regprocedure)) IS DISTINCT FROM '6c466a0f8db583d0fbb802af2adb13e7'
    THEN RAISE EXCEPTION 'Unexpected grading or review version. Requalify before install.'; END IF;
    IF to_regprocedure('public.trivia_pvp__bind_match(uuid,text,uuid,uuid,uuid,uuid,integer,text,timestamptz,jsonb)') IS NULL
       OR to_regprocedure('public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)') IS NOT NULL
    THEN RAISE EXCEPTION 'PvP runback prerequisites failed'; END IF;
END $pre$;

CREATE TABLE public.trivia_pvp_runbacks (
    source_match_id uuid PRIMARY KEY REFERENCES public.trivia_pvp_matches(id),
    match_id uuid UNIQUE REFERENCES public.trivia_pvp_matches(id),
    series_id uuid NOT NULL,
    game_number integer NOT NULL,
    format text NOT NULL CHECK (format IN ('rematch','best_of_three','best_of_five','sudden_death')),
    best_of integer GENERATED ALWAYS AS
        (CASE format WHEN 'best_of_three' THEN 3 WHEN 'best_of_five' THEN 5 ELSE 1 END) STORED,
    player1_id uuid NOT NULL,
    player2_id uuid NOT NULL,
    stake integer NOT NULL CHECK (stake > 0),
    rules_version text NOT NULL,
    offered_by uuid NOT NULL,
    offered_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    paired_at timestamptz,
    cancelled_at timestamptz,
    UNIQUE (series_id,game_number),
    CHECK (game_number BETWEEN 1 AND best_of),
    CHECK (player1_id <> player2_id AND offered_by IN (player1_id,player2_id)),
    CHECK (offered_at < expires_at),
    CHECK ((paired_at IS NULL) = (match_id IS NULL)),
    CHECK (paired_at IS NULL OR (cancelled_at IS NULL AND paired_at < expires_at AND match_id <> source_match_id))
);
CREATE INDEX trivia_pvp_runbacks_first ON public.trivia_pvp_runbacks(player1_id,offered_at DESC);
CREATE INDEX trivia_pvp_runbacks_second ON public.trivia_pvp_runbacks(player2_id,offered_at DESC);
CREATE INDEX trivia_pvp_runbacks_pending ON public.trivia_pvp_runbacks(offered_by,expires_at)
    WHERE cancelled_at IS NULL AND match_id IS NULL;
ALTER TABLE public.trivia_pvp_runbacks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_pvp_runbacks FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY trivia_runbacks_owner_only ON public.trivia_pvp_runbacks FOR ALL TO postgres
    USING (true) WITH CHECK (true);

-- Only paired grades advance the cursor. The first difference is terminal.
-- A void position cannot decide a match. There is never a second stake.
CREATE FUNCTION public.trivia_pvp__paired_progress(p_match uuid)
RETURNS TABLE(open_at integer, finished boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    WITH grades AS (
        SELECT a.position, count(a.outcome)=2 AS paired,
               bool_or(a.server_voided_at IS NOT NULL OR NOT rev.structurally_valid OR q.audit_verified IS FALSE
                       OR EXISTS (SELECT 1 FROM public.trivia_question_quarantine z WHERE z.question_id=a.question_id
                                   AND z.released_at IS NULL)) AS voided,
               bool_or(coalesce(a.is_correct,false)) <> bool_and(coalesce(a.is_correct,false)) AS differs
          FROM public.trivia_pvp_session_links l
          JOIN public.trivia_session_answers a ON a.session_id=l.session_id
          JOIN public.trivia_question_revisions rev ON rev.id=a.revision_id
          JOIN public.trivia_questions q ON q.id=a.question_id
         WHERE l.match_id=p_match GROUP BY a.position
    )
    SELECT min(position) FILTER (WHERE NOT paired OR (differs AND NOT voided)),
           coalesce(bool_or(paired AND differs AND NOT voided) OR bool_and(paired),false)
      FROM grades;
$$;
REVOKE ALL ON FUNCTION public.trivia_pvp__paired_progress(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Retain each exact reviewed implementation privately. No overloads, duplicate
-- grading code or replacement of the base economy. Dependency preflight found
-- no stored OID references to the client RPCs.
ALTER FUNCTION public.trivia_pvp__dto(uuid,timestamptz,boolean) RENAME TO trivia_pvp__base_dto;
CREATE FUNCTION public.trivia_pvp__dto(p_user_id uuid,p_now timestamptz,p_horses_allowed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    dto jsonb := public.trivia_pvp__base_dto(p_user_id,p_now,p_horses_allowed);
BEGIN
    IF dto->>'state'='result' AND EXISTS (
        SELECT 1 FROM public.trivia_pvp_runbacks WHERE match_id=(dto#>>'{match,id}')::uuid AND format='sudden_death'
    ) THEN
        -- The unplayed suffix is not part of the result denominator.
        dto := jsonb_set(dto,'{match,question_count}',to_jsonb(greatest(
            (dto#>>'{match,me,answered}')::integer,(dto#>>'{match,opponent,answered}')::integer)));
    END IF;
    RETURN dto;
END $$;
REVOKE ALL ON FUNCTION public.trivia_pvp__dto(uuid,timestamptz,boolean),
    public.trivia_pvp__base_dto(uuid,timestamptz,boolean) FROM PUBLIC,anon,authenticated,service_role;

ALTER FUNCTION public.trivia_session_view_v3(uuid,uuid) RENAME TO trivia_session_view_base_v3;
ALTER FUNCTION public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid) RENAME TO trivia_session_answer_base_v3;
ALTER FUNCTION public.trivia_session_submit_v3(uuid,uuid,uuid) RENAME TO trivia_session_submit_base_v3;
ALTER FUNCTION public.trivia_post_settlement_review_v1(uuid,uuid) RENAME TO trivia_post_settlement_review_base_v1;
REVOKE ALL ON FUNCTION public.trivia_session_view_base_v3(uuid,uuid),
    public.trivia_session_answer_base_v3(uuid,uuid,uuid,integer,uuid),
    public.trivia_session_submit_base_v3(uuid,uuid,uuid),
    public.trivia_post_settlement_review_base_v1(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.trivia_session_view_v3(p_session_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v jsonb := public.trivia_session_view_base_v3(p_session_id,p_user_id);
    cursor_pos integer;
BEGIN
    IF v->>'mode'='pvp' THEN
        SELECT g.open_at INTO cursor_pos
          FROM public.trivia_pvp_session_links l JOIN public.trivia_pvp_runbacks r USING(match_id)
          CROSS JOIN LATERAL public.trivia_pvp__paired_progress(l.match_id) g
         WHERE l.session_id=p_session_id AND r.format='sudden_death';
        IF FOUND THEN
            SELECT jsonb_set(v,'{questions}',jsonb_agg(
                CASE WHEN (q->>'position')::integer > cursor_pos OR (v->>'status'<>'open' AND q->>'state'='unanswered')
                     THEN jsonb_build_object('position',q->'position','state','locked')
                     ELSE q END ORDER BY (q->>'position')::integer))
              INTO v FROM jsonb_array_elements(v->'questions') q;
            v := v || jsonb_build_object('suddenDeath',true);
        END IF;
    END IF;
    RETURN v;
END $$;

CREATE FUNCTION public.trivia_post_settlement_review_v1(p_user_id uuid,p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v jsonb := public.trivia_post_settlement_review_base_v1(p_user_id,p_session_id);
    items jsonb;
BEGIN
    IF v->>'mode'='pvp' AND EXISTS (
        SELECT 1 FROM public.trivia_pvp_session_links l JOIN public.trivia_pvp_runbacks r USING(match_id)
         WHERE l.session_id=p_session_id AND r.format='sudden_death'
    ) THEN
        SELECT coalesce(jsonb_agg(q ORDER BY a.position),'[]'::jsonb) INTO items
          FROM jsonb_array_elements(v->'items') q JOIN public.trivia_session_answers a
            ON a.session_id=p_session_id AND a.position=(q->>'position')::integer
         WHERE a.outcome IS NOT NULL;
        v := v || jsonb_build_object('items',items,'totalQuestions',jsonb_array_length(items));
    END IF;
    RETURN v;
END $$;

CREATE FUNCTION public.trivia_session_submit_v3(p_session_id uuid,p_user_id uuid,p_request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.trivia_pvp_session_links l JOIN public.trivia_pvp_runbacks r USING(match_id)
        JOIN public.trivia_sessions s ON s.id=l.session_id
        CROSS JOIN LATERAL public.trivia_pvp__paired_progress(l.match_id) g
        WHERE l.session_id=p_session_id AND l.user_id=p_user_id AND r.format='sudden_death'
          AND s.status='open' AND s.expires_at >= clock_timestamp() AND NOT g.finished
    ) THEN RETURN jsonb_build_object('success',false,'error','question_not_open'); END IF;
    RETURN public.trivia_session_submit_base_v3(p_session_id,p_user_id,p_request_id);
END $$;

CREATE FUNCTION public.trivia_session_answer_v3(p_session_id uuid,p_user_id uuid,p_question_id uuid,
    p_display_index integer,p_client_nonce uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    mid uuid;
    pos integer;
    done boolean;
    seat record;
    receipt jsonb;
    closed jsonb;
BEGIN
    -- Lock the paired invitation rather than the match. The engine can
    -- drive the plan both before and after acquiring the settlement lock.
    SELECT l.match_id INTO mid FROM public.trivia_pvp_session_links l
      JOIN public.trivia_pvp_runbacks r USING(match_id)
     WHERE l.session_id=p_session_id AND l.user_id=p_user_id AND r.format='sudden_death'
     FOR UPDATE OF r;
    IF mid IS NOT NULL THEN
        SELECT open_at,finished INTO pos,done FROM public.trivia_pvp__paired_progress(mid);
        IF NOT EXISTS (SELECT 1 FROM public.trivia_session_answers a
            WHERE a.session_id=p_session_id AND a.question_id=p_question_id
              AND (a.outcome IS NOT NULL OR (NOT done AND a.position=pos))) THEN
            RETURN jsonb_build_object('success',false,'recorded',false,'error','question_not_open');
        END IF;
    END IF;
    receipt := public.trivia_session_answer_base_v3(p_session_id,p_user_id,p_question_id,p_display_index,p_client_nonce);
    IF mid IS NOT NULL AND receipt->>'recorded'='true' AND NOT done
       AND (SELECT finished FROM public.trivia_pvp__paired_progress(mid)) THEN
        FOR seat IN SELECT session_id,user_id FROM public.trivia_pvp_session_links WHERE match_id=mid ORDER BY side LOOP
            closed := public.trivia_session_submit_v3(seat.session_id,seat.user_id,seat.session_id);
            IF closed->>'success' IS DISTINCT FROM 'true' AND closed->>'error' IS DISTINCT FROM 'session_expired' THEN
                RAISE EXCEPTION 'Paired session could not close';
            END IF;
        END LOOP;
    END IF;
    RETURN receipt;
END $$;

-- The invitation itself never creates an escrow or queues either player.
-- The two private tickets are born and matched in the same transaction.
CREATE FUNCTION public.trivia_pvp__pair_runback(r public.trivia_pvp_runbacks, automatic boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    cfg public.trivia_pvp_engine_config%ROWTYPE;
    plan jsonb;
    ticket uuid;
    tickets uuid[] := '{}';
    uid uuid;
    wait_s integer;
    mid uuid := gen_random_uuid();
    t timestamptz;
    binding jsonb;
    prior text := current_setting('trivia_pvp.v2_authority',true);
BEGIN
    SELECT * INTO STRICT cfg FROM public.trivia_pvp_engine_config WHERE id=1;
    PERFORM public.trivia_pvp__bucket_lock(r.stake,r.rules_version);
    t := clock_timestamp();
    IF t >= r.expires_at THEN RAISE EXCEPTION USING ERRCODE='P5010',MESSAGE='invitation_expired'; END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_pvp_active_seats WHERE user_id IN (r.player1_id,r.player2_id))
       OR EXISTS (SELECT 1 FROM public.trivia_pvp_queue WHERE user_id IN (r.player1_id,r.player2_id) AND status='waiting')
    THEN RAISE EXCEPTION USING ERRCODE='P5010',MESSAGE='opponent_unavailable'; END IF;
    IF automatic THEN
        -- Direct invitations cannot select an arbitrary account or raise the
        -- stake. Only one finite series can follow the original public draw.
        SELECT jsonb_build_object('tier',coalesce(p.skill_tier,'Newcomer'),
                                  'secret_key_id',(SELECT key_id FROM public.trivia_pvp__active_secret()))
          INTO plan FROM public.trivia_pvp_horse_personas h JOIN public.profiles p ON p.id=h.horse_id
         WHERE h.horse_id=r.player2_id AND h.active AND p.is_horse
           AND coalesce(p.horse_status,'available')='available'
           AND h.last_pvp_match_id=r.source_match_id FOR UPDATE OF h;
        IF plan IS NULL OR (SELECT count(*) FROM public.trivia_pvp_matches WHERE engine_version='pvp-v2'
            AND match_kind='human_horse' AND status IN ('pending','active','settling')) >= cfg.horse_concurrency_ceiling
        THEN RAISE EXCEPTION USING ERRCODE='P5010',MESSAGE='opponent_unavailable'; END IF;
    END IF;
    FOREACH uid IN ARRAY ARRAY[r.player1_id,r.player2_id] LOOP
        EXIT WHEN automatic AND uid=r.player2_id;
        wait_s := public.trivia_pvp__draw_wait_seconds();
        PERFORM set_config('trivia_pvp.v2_authority','ticket:'||uid::text,true);
        INSERT INTO public.trivia_pvp_queue(user_id,stake_amount,status,expires_at,created_at,engine_version,
            client_nonce,rules_version_id,joined_at,heartbeat_at,lease_expires_at,horse_wait_seconds,horse_eligible_at,updated_at)
        VALUES(uid,r.stake,'waiting',t+make_interval(secs=>greatest(cfg.max_search_seconds,wait_s+30)),t,
            'pvp-v2',gen_random_uuid(),r.rules_version,t,t,t+make_interval(secs=>cfg.lease_seconds),
            wait_s,t+make_interval(secs=>wait_s),t) RETURNING id INTO ticket;
        tickets := array_append(tickets,ticket);
    END LOOP;
    PERFORM set_config('trivia_pvp.v2_authority',mid::text,true);
    binding := public.trivia_pvp__bind_match(mid,CASE WHEN automatic THEN 'human_horse' ELSE 'human_human' END,
        r.player1_id,r.player2_id,tickets[1],tickets[2],r.stake,r.rules_version,t,plan);
    UPDATE public.trivia_pvp_queue SET status='matched',match_id=mid,matched_at=t,
        match_kind=CASE WHEN automatic THEN 'horse' ELSE 'human' END,ended_at=t,end_reason='matched',updated_at=t
        WHERE id=ANY(tickets);
    PERFORM public.trivia_pvp__log(mid,q.id,q.user_id,'system','match_created',
        jsonb_build_object('source','runback','source_match_id',r.source_match_id,'series_id',r.series_id,
            'format',r.format,'game',r.game_number,'stake',r.stake,'roster_hash',binding->>'roster_hash'),t)
      FROM public.trivia_pvp_queue q WHERE q.id=ANY(tickets);
    PERFORM public.trivia_pvp__log(mid,NULL,NULL,'system','match_active',
        jsonb_build_object('sessions',binding->'sessions','deadline_at',binding->'deadline_at'),t);
    PERFORM set_config('trivia_pvp.v2_authority',coalesce(prior,''),true);
    UPDATE public.trivia_pvp_runbacks SET paired_at=t,match_id=mid
      WHERE source_match_id=r.source_match_id AND cancelled_at IS NULL AND match_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Runback could not be committed'; END IF;
    RETURN mid;
END $$;
REVOKE ALL ON FUNCTION public.trivia_pvp__pair_runback(public.trivia_pvp_runbacks,boolean) FROM PUBLIC,anon,authenticated,service_role;

-- Scores are derived from the immutable decisions. Reconnect, history and
-- replay use the same prefix, even if later games have already settled.
CREATE FUNCTION public.trivia_pvp__runback_score(sid uuid, leg integer, viewer uuid, rival uuid)
RETURNS TABLE(mine integer,theirs integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT (count(*) FILTER (WHERE d.winner_id=viewer))::integer,
           (count(*) FILTER (WHERE d.winner_id=rival))::integer
      FROM public.trivia_pvp_runbacks r JOIN public.trivia_pvp_settlement_decisions d USING(match_id)
     WHERE r.series_id=sid AND r.game_number<=leg AND d.decision_kind='win';
$$;
REVOKE ALL ON FUNCTION public.trivia_pvp__runback_score(uuid,integer,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.trivia_pvp_runback_v1(
    p_user_id uuid, p_source_match_id uuid, p_action text, p_format text, p_stake integer,
    p_rules_version text, p_horses_allowed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    m public.trivia_pvp_matches%ROWTYPE;
    r public.trivia_pvp_runbacks%ROWTYPE;
    prev public.trivia_pvp_runbacks%ROWTYPE;
    cfg public.trivia_pvp_engine_config%ROWTYPE;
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

    IF p_action<>'status' THEN
        PERFORM public.trivia_pvp__user_lock(least(m.player1_id,m.player2_id));
        PERFORM public.trivia_pvp__user_lock(greatest(m.player1_id,m.player2_id));
    END IF;
    t := clock_timestamp();
    SELECT * INTO r FROM public.trivia_pvp_runbacks WHERE source_match_id=src;
    SELECT * INTO prev FROM public.trivia_pvp_runbacks WHERE match_id=src;
    IF prev.series_id IS NOT NULL THEN
        SELECT * INTO mine,theirs FROM public.trivia_pvp__runback_score(prev.series_id,prev.game_number,p_user_id,rival);
        continuation := prev.game_number < prev.best_of AND greatest(mine,theirs) <= prev.best_of/2;
    END IF;
    IF p_action='cancel' THEN
        IF r.source_match_id IS NULL OR r.match_id IS NOT NULL OR t>=r.expires_at THEN
            RETURN jsonb_build_object('success',false,'error','invitation_closed');
        END IF;
        notify_change := r.cancelled_at IS NULL;
        UPDATE public.trivia_pvp_runbacks SET cancelled_at=coalesce(cancelled_at,t)
          WHERE source_match_id=src RETURNING * INTO r;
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
            IF automatic AND (p_horses_allowed IS NOT TRUE OR cfg.horses_enabled IS NOT TRUE
                OR (prev.series_id IS NOT NULL AND NOT continuation)
                OR (NOT continuation AND EXISTS (
                    SELECT 1 FROM public.trivia_pvp_runbacks x WHERE x.player1_id=m.player1_id
                      AND EXISTS (SELECT 1 FROM public.trivia_pvp_matches prior WHERE prior.id=x.match_id
                        AND prior.match_kind='human_horse')
                      AND x.paired_at > t-make_interval(secs=>cfg.horse_repeat_window_seconds))))
            THEN RETURN jsonb_build_object('success',false,'error','opponent_unavailable'); END IF;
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
            END IF;
            IF automatic OR r.offered_by<>p_user_id THEN
                notify_change := true;
                PERFORM public.trivia_pvp__pair_runback(r,automatic);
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
        SELECT * INTO mine,theirs FROM public.trivia_pvp__runback_score(r.series_id,r.game_number,p_user_id,rival);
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
END $$;

REVOKE ALL ON FUNCTION public.trivia_session_view_v3(uuid,uuid),
    public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid),
    public.trivia_session_submit_v3(uuid,uuid,uuid),
    public.trivia_post_settlement_review_v1(uuid,uuid),
    public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_session_view_v3(uuid,uuid),
    public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid),
    public.trivia_session_submit_v3(uuid,uuid,uuid),
    public.trivia_post_settlement_review_v1(uuid,uuid),
    public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean) TO service_role;

DO $verify$
DECLARE f regprocedure;
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.trivia_pvp_runbacks'::regclass)
       OR has_table_privilege('authenticated','public.trivia_pvp_runbacks','SELECT')
       OR has_table_privilege('service_role','public.trivia_pvp_runbacks','INSERT,UPDATE,DELETE')
       OR has_function_privilege('service_role','public.trivia_session_answer_base_v3(uuid,uuid,uuid,integer,uuid)','EXECUTE')
       OR has_function_privilege('service_role','public.trivia_session_submit_base_v3(uuid,uuid,uuid)','EXECUTE')
    THEN RAISE EXCEPTION 'Runback storage or delegation grants invalid'; END IF;
    FOREACH f IN ARRAY ARRAY[
        'public.trivia_session_view_v3(uuid,uuid)'::regprocedure,
        'public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid)'::regprocedure,
        'public.trivia_session_submit_v3(uuid,uuid,uuid)'::regprocedure,
        'public.trivia_post_settlement_review_v1(uuid,uuid)'::regprocedure,
        'public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)'::regprocedure
    ] LOOP
        IF has_function_privilege('anon',f,'EXECUTE') OR has_function_privilege('authenticated',f,'EXECUTE')
           OR NOT has_function_privilege('service_role',f,'EXECUTE') THEN
            RAISE EXCEPTION 'Invalid grants on %',f;
        END IF;
    END LOOP;
END $verify$;
COMMIT;

-- ROLLBACK in a new migration after disabling the dependent client. Keep
-- settled series records, and refuse to abandon an in-progress format.
-- BEGIN;
-- LOCK TABLE public.trivia_pvp_runbacks IN ACCESS EXCLUSIVE MODE;
-- DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.trivia_pvp_runbacks r WHERE r.match_id IS NOT NULL
-- AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_settlement_decisions d WHERE d.match_id=r.match_id))
-- THEN RAISE EXCEPTION 'Runbacks still active'; END IF; END $$;
-- DROP FUNCTION public.trivia_pvp__dto(uuid,timestamptz,boolean);
-- ALTER FUNCTION public.trivia_pvp__base_dto(uuid,timestamptz,boolean) RENAME TO trivia_pvp__dto;
-- DROP FUNCTION public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean);
-- DROP FUNCTION public.trivia_session_view_v3(uuid,uuid),public.trivia_post_settlement_review_v1(uuid,uuid),
--     public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid),public.trivia_session_submit_v3(uuid,uuid,uuid);
-- ALTER FUNCTION public.trivia_session_view_base_v3(uuid,uuid) RENAME TO trivia_session_view_v3;
-- ALTER FUNCTION public.trivia_post_settlement_review_base_v1(uuid,uuid) RENAME TO trivia_post_settlement_review_v1;
-- ALTER FUNCTION public.trivia_session_answer_base_v3(uuid,uuid,uuid,integer,uuid) RENAME TO trivia_session_answer_v3;
-- ALTER FUNCTION public.trivia_session_submit_base_v3(uuid,uuid,uuid) RENAME TO trivia_session_submit_v3;
-- GRANT EXECUTE ON FUNCTION public.trivia_session_view_v3(uuid,uuid),public.trivia_post_settlement_review_v1(uuid,uuid),
--     public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid),public.trivia_session_submit_v3(uuid,uuid,uuid) TO service_role;
-- DROP FUNCTION public.trivia_pvp__pair_runback(public.trivia_pvp_runbacks,boolean),
--     public.trivia_pvp__paired_progress(uuid),public.trivia_pvp__runback_score(uuid,integer,uuid,uuid);
-- ALTER TABLE public.trivia_pvp_runbacks RENAME TO trivia_pvp_runbacks_retained;
-- COMMIT;
