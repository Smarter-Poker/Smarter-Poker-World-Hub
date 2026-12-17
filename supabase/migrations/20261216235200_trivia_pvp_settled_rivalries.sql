-- Tier 2, reversible. Codex. Read-only projections for every settled PvP opponent.
-- v1 clients keep their existing RPCs. No change to play, stake or settlement.
-- Rollback by returning callers to v1 and restoring the pinned DTO in a new migration.
BEGIN;
DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp__dto(uuid,timestamptz,boolean)'::regprocedure))
        IS DISTINCT FROM 'bef19f9ab797ab6919995ae1164af641' THEN
        RAISE EXCEPTION 'PvP DTO changed since review';
    END IF;
END $pre$;

-- Names can change or collide. A viewer-specific key is never an invitation or a profile ID.
CREATE FUNCTION public.trivia_pvp__opponent_key(p_user_id uuid, p_opponent_id uuid)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
    SELECT encode(sha256(convert_to('pvp-rivalry-v1:' || p_user_id::text || ':' || p_opponent_id::text, 'UTF8')), 'hex')
$$;

-- All questions open together. Summing their elapsed times would count earlier answers repeatedly.
CREATE FUNCTION public.trivia_pvp__settled_stats(p_match_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path = '' AS $$
    WITH seats AS (
        SELECT l.user_id = p_user_id AS mine, l.session_id,
               count(a.answered_at) AS selections,
               round(extract(epoch FROM max(a.answered_at) - min(a.opened_at)) * 1000)::bigint AS elapsed_ms
          FROM public.trivia_pvp_matches m
          JOIN public.trivia_pvp_settlement_decisions d ON d.match_id = m.id
          JOIN public.trivia_pvp_session_links l ON l.match_id = m.id
           AND l.user_id = CASE l.side WHEN 1 THEN m.player1_id WHEN 2 THEN m.player2_id END
          JOIN public.trivia_sessions s ON s.id = l.session_id AND s.user_id = l.user_id
          LEFT JOIN public.trivia_session_answers a ON a.session_id = s.id
           AND a.original_index IS NOT NULL AND a.server_voided_at IS NULL AND a.answered_at >= a.opened_at
         WHERE m.id = p_match_id AND m.status IN ('complete','completed') AND m.completed_at IS NOT NULL
           AND p_user_id IN (m.player1_id, m.player2_id)
         GROUP BY l.user_id, l.session_id
    )
    SELECT jsonb_build_object(
        'my_session_id', max(session_id::text) FILTER (WHERE mine),
        'my_answer_ms', max(elapsed_ms) FILTER (WHERE mine),
        'opponent_answer_ms', max(elapsed_ms) FILTER (WHERE NOT mine),
        'my_answer_count', max(selections) FILTER (WHERE mine),
        'opponent_answer_count', max(selections) FILTER (WHERE NOT mine))
    FROM seats
$$;

CREATE OR REPLACE FUNCTION public.trivia_pvp__dto(p_user_id uuid, p_now timestamp with time zone, p_horses_allowed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_now timestamptz := COALESCE(p_now, clock_timestamp());
    v_cfg public.trivia_pvp_engine_config%ROWTYPE;
    v_t public.trivia_pvp_queue%ROWTYPE;
    v_has_ticket boolean := false;
    v_m public.trivia_pvp_matches%ROWTYPE;
    v_has_match boolean := false;
    v_side smallint;
    v_opp_side smallint;
    v_opp_id uuid;
    v_opp record;
    v_me record;
    v_my_session public.trivia_sessions%ROWTYPE;
    v_opp_session public.trivia_sessions%ROWTYPE;
    v_my_answered integer := 0;
    v_my_total integer := 0;
    v_my_done boolean := false;
    v_opp_answered integer := 0;
    v_opp_done boolean := false;
    v_decision public.trivia_pvp_settlement_decisions%ROWTYPE;
    v_state text := 'idle';
    v_ticket_json jsonb;
    v_match_json jsonb;
    v_result_json jsonb;
    v_poll integer;
    v_my_credit integer := 0;
    v_receipts jsonb := '[]'::jsonb;
    v_outcome text;
BEGIN
    SELECT * INTO v_cfg FROM public.trivia_pvp_engine_config WHERE id = 1;

    SELECT * INTO v_t FROM public.trivia_pvp_queue
     WHERE user_id = p_user_id AND engine_version = 'pvp-v2'
     ORDER BY joined_at DESC, id DESC LIMIT 1;
    v_has_ticket := FOUND;

    SELECT m.* INTO v_m
      FROM public.trivia_pvp_active_seats AS s
      JOIN public.trivia_pvp_matches AS m ON m.id = s.match_id
     WHERE s.user_id = p_user_id AND m.engine_version = 'pvp-v2';
    v_has_match := FOUND;
    IF NOT v_has_match AND v_has_ticket AND v_t.match_id IS NOT NULL THEN
        SELECT * INTO v_m FROM public.trivia_pvp_matches WHERE id = v_t.match_id;
        v_has_match := FOUND;
    END IF;

    IF v_has_ticket THEN
        v_ticket_json := jsonb_build_object(
            'id', v_t.id,
            'status', v_t.status,
            'stake', v_t.stake_amount,
            'rules_version_id', v_t.rules_version_id,
            'joined_at', v_t.joined_at,
            'horse_wait_seconds', v_t.horse_wait_seconds,
            'horse_eligible_at', v_t.horse_eligible_at,
            'seconds_until_horse_eligible',
                GREATEST(0, ceil(extract(epoch FROM (v_t.horse_eligible_at - v_now))))::integer,
            'horse_fallback_enabled', COALESCE(p_horses_allowed, false) AND v_cfg.horses_enabled,
            'lease_expires_at', v_t.lease_expires_at,
            'presence', CASE WHEN v_t.status <> 'waiting' THEN 'ended'
                             WHEN v_t.lease_expires_at > v_now THEN 'live' ELSE 'lapsed' END,
            'search_expires_at', v_t.expires_at,
            'ended_at', v_t.ended_at,
            'end_reason', v_t.end_reason,
            'match_kind', v_t.match_kind);
    END IF;

    IF v_has_match THEN
        v_side := CASE WHEN v_m.player1_id = p_user_id THEN 1
                       WHEN v_m.player2_id = p_user_id THEN 2 END;
        IF v_side IS NULL THEN
            RAISE EXCEPTION 'pvp dto: caller is not a participant';
        END IF;
        v_opp_side := 3 - v_side;
        v_opp_id := CASE WHEN v_side = 1 THEN v_m.player2_id ELSE v_m.player1_id END;
        SELECT p.is_horse IS TRUE AS is_horse,
               COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.username), ''), 'Player') AS display_name,
               p.avatar_url
          INTO v_opp
          FROM public.profiles AS p WHERE p.id = v_opp_id;

        SELECT COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.username), ''), 'Player') AS display_name,
               p.avatar_url
          INTO v_me FROM public.profiles p WHERE p.id = p_user_id;

        SELECT s.* INTO v_my_session
          FROM public.trivia_pvp_session_links AS l
          JOIN public.trivia_sessions AS s ON s.id = l.session_id
         WHERE l.match_id = v_m.id AND l.side = v_side;
        IF FOUND THEN
            v_my_answered := (SELECT count(*) FROM public.trivia_session_answers AS a
                               WHERE a.session_id = v_my_session.id AND a.outcome IS NOT NULL);
            v_my_total := COALESCE(cardinality(v_my_session.question_ids), 0);
            v_my_done := v_my_session.status IN ('submitted', 'expired');
        END IF;

        -- Humans and horses report progress from the same place: their own
        -- engine v3 seat session. A horse's answers exist there only once its
        -- input device has actually recorded them.
        SELECT s.* INTO v_opp_session
          FROM public.trivia_pvp_session_links AS l
          JOIN public.trivia_sessions AS s ON s.id = l.session_id
         WHERE l.match_id = v_m.id AND l.side = v_opp_side;
        IF FOUND THEN
            v_opp_answered := (SELECT count(*) FROM public.trivia_session_answers AS a
                                WHERE a.session_id = v_opp_session.id AND a.outcome IS NOT NULL);
            v_opp_done := v_opp_session.status IN ('submitted', 'expired');
        END IF;

        v_match_json := jsonb_build_object(
            'id', v_m.id,
            'kind', v_m.match_kind,
            'status', v_m.status,
            'stake', v_m.stake_amount,
            'rules_version_id', v_m.rules_version_id,
            'question_count', COALESCE(NULLIF(v_my_total, 0), jsonb_array_length(COALESCE(v_m.questions, '[]'::jsonb))),
            'created_at', v_m.created_at,
            'activated_at', v_m.activated_at,
            'deadline_at', v_m.deadline_at,
            'my_side', v_side,
            'my_session_id', v_my_session.id,
            'me', jsonb_build_object('answered', v_my_answered, 'finished', v_my_done,
                'display_name', v_me.display_name, 'avatar_url', v_me.avatar_url),
            'opponent', jsonb_build_object(
                'kind', CASE WHEN COALESCE(v_opp.is_horse, false) THEN 'horse' ELSE 'human' END,
                'is_horse', COALESCE(v_opp.is_horse, false),
                'label', COALESCE(v_opp.display_name, 'Player'),
                'opponent_key', public.trivia_pvp__opponent_key(p_user_id, v_opp_id),
                'display_name', COALESCE(v_opp.display_name, 'Player'),
                'avatar_url', v_opp.avatar_url,
                'answered', v_opp_answered,
                'finished', v_opp_done));

        IF v_m.status IN ('complete', 'completed') THEN
            SELECT * INTO v_decision FROM public.trivia_pvp_settlement_decisions WHERE match_id = v_m.id;
            SELECT COALESCE(sum((c.value ->> 'amount')::integer), 0)::integer,
                   COALESCE(jsonb_agg(jsonb_build_object(
                       'reference', c.value ->> 'reference_id',
                       'kind', c.value ->> 'transaction_type',
                       'amount', (c.value ->> 'amount')::integer)), '[]'::jsonb)
              INTO v_my_credit, v_receipts
              FROM jsonb_array_elements(COALESCE(v_decision.credit_plan, '[]'::jsonb)) AS c(value)
             WHERE (c.value ->> 'user_id')::uuid = p_user_id
               AND COALESCE(c.value ->> 'leg', 'player_credit') = 'player_credit';
            v_outcome := CASE
                WHEN v_decision.decision_kind = 'win' AND v_decision.winner_id = p_user_id THEN 'win'
                WHEN v_decision.decision_kind = 'win' THEN 'loss'
                WHEN v_decision.decision_kind = 'tie' THEN 'tie'
                WHEN v_decision.decision_kind = 'refund' AND v_my_credit > 0 THEN 'refund'
                ELSE 'void' END;
            v_result_json := jsonb_build_object(
                'outcome', v_outcome,
                'decision', v_decision.decision_kind,
                'forfeit', v_decision.forfeit,
                'my_correct', CASE WHEN v_side = 1 THEN v_decision.player1_score ELSE v_decision.player2_score END,
                'opponent_correct', CASE WHEN v_side = 1 THEN v_decision.player2_score ELSE v_decision.player1_score END,
                'stake', v_m.stake_amount,
                'pot', v_m.stake_amount * 2,
                'rake', COALESCE((SELECT sum((c.value ->> 'amount')::integer)
                                    FROM jsonb_array_elements(COALESCE(v_decision.credit_plan, '[]'::jsonb)) AS c(value)
                                   WHERE c.value ->> 'leg' = 'rake'), 0),
                'rake_on_win', (public.trivia_rules_pvp_money(v_m.rules_version_id, v_m.stake_amount) ->> 'rake')::integer,
                'payout', v_my_credit,
                'net', v_my_credit - v_m.stake_amount,
                'receipts', v_receipts,
                'stake_reference', 'pvp_stake_' || v_m.id::text || '_' || p_user_id::text,
                'settlement_reference', v_decision.reference_family,
                'settled_at', v_m.completed_at)
                || public.trivia_pvp__settled_stats(v_m.id, p_user_id);
        END IF;

        v_state := CASE
            WHEN v_m.status IN ('complete', 'completed') THEN 'result'
            WHEN v_m.status = 'settling' THEN 'settling'
            WHEN v_m.status = 'pending' THEN 'dealing'
            WHEN v_my_done AND v_opp_done THEN 'settling'
            WHEN v_my_done THEN 'waiting'
            WHEN v_my_answered = 0 AND v_now < COALESCE(v_m.activated_at, v_m.created_at)
                                                  + make_interval(secs => v_cfg.dealing_seconds) THEN 'dealing'
            ELSE 'playing' END;
        IF v_state = 'result' AND v_m.completed_at < v_now - make_interval(secs => v_cfg.result_visible_seconds)
           AND (NOT v_has_ticket OR v_t.match_id IS DISTINCT FROM v_m.id) THEN
            v_state := 'idle';
        END IF;
    ELSIF v_has_ticket THEN
        v_state := CASE
            WHEN v_t.status = 'waiting' THEN 'searching'
            WHEN v_t.ended_at > v_now - make_interval(secs => v_cfg.result_visible_seconds) THEN 'search_ended'
            ELSE 'idle' END;
    END IF;

    v_poll := CASE v_state
        WHEN 'searching' THEN GREATEST(250, LEAST(v_cfg.heartbeat_seconds * 1000,
                 CASE WHEN v_t.horse_eligible_at > v_now
                      THEN ceil(extract(epoch FROM (v_t.horse_eligible_at - v_now)) * 1000)::integer + 50
                      ELSE v_cfg.heartbeat_seconds * 1000 END))
        WHEN 'dealing' THEN 1000
        WHEN 'playing' THEN 2000
        WHEN 'waiting' THEN 1500
        WHEN 'settling' THEN 1500
        ELSE NULL END;

    RETURN jsonb_build_object(
        'success', true,
        'engine', 'pvp-v2',
        'server_now', v_now,
        'state', v_state,
        'poll_after_ms', v_poll,
        'heartbeat_seconds', v_cfg.heartbeat_seconds,
        'ticket', v_ticket_json,
        'match', v_match_json,
        'result', v_result_json);
END;
$function$;

-- A single membership and profile projection drives both history and rivalries.
CREATE FUNCTION public.trivia_pvp__settled_rows(p_user_id uuid)
RETURNS TABLE(match_id uuid, completed_at timestamptz, opponent_key text, display_name text,
              avatar_url text, is_horse boolean, won boolean, lost boolean, tied boolean, net bigint)
LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT m.id, m.completed_at, public.trivia_pvp__opponent_key(p_user_id, p.id),
           COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.username), ''), 'Player'),
           p.avatar_url::text, p.is_horse IS TRUE,
           d.decision_kind = 'win' AND d.winner_id = p_user_id,
           d.decision_kind = 'win' AND d.winner_id <> p_user_id,
           d.decision_kind = 'tie', credits.amount - m.stake_amount
      FROM public.trivia_pvp_matches m
      JOIN public.trivia_pvp_settlement_decisions d ON d.match_id = m.id
      JOIN public.profiles p ON p.id = CASE WHEN m.player1_id = p_user_id THEN m.player2_id ELSE m.player1_id END
          CROSS JOIN LATERAL (
              SELECT COALESCE(sum((leg.value ->> 'amount')::integer), 0) AS amount
                FROM jsonb_array_elements(d.credit_plan) AS leg(value)
               WHERE leg.value ->> 'user_id' = p_user_id::text
                 AND COALESCE(leg.value ->> 'leg', 'player_credit') = 'player_credit'
          ) credits
     WHERE m.engine_version = 'pvp-v2' AND m.status IN ('complete','completed')
       AND m.completed_at IS NOT NULL AND p_user_id IN (m.player1_id, m.player2_id)
$$;

CREATE FUNCTION public.trivia_pvp_history_v2(p_user_id uuid, p_limit integer DEFAULT 10, p_offset integer DEFAULT 0,
                                           p_search text DEFAULT NULL, p_opponent_key text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_summary jsonb;
    v_items jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_user_id IS NULL OR length(p_search) > 64 OR p_opponent_key !~ '^[0-9a-f]{64}$' THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_request');
    END IF;
    IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 OR p_offset IS NULL OR p_offset < 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_pagination');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
    END IF;
    WITH filtered AS MATERIALIZED (
        SELECT * FROM public.trivia_pvp__settled_rows(p_user_id)
         WHERE (p_search IS NULL OR strpos(lower(display_name), lower(btrim(p_search))) > 0)
           AND (p_opponent_key IS NULL OR opponent_key = p_opponent_key)
    ), selected AS (
        SELECT * FROM filtered ORDER BY completed_at DESC, match_id DESC LIMIT p_limit OFFSET p_offset
    ), page AS (
          SELECT m.id AS match_id, m.completed_at,
                 public.trivia_pvp__settled_stats(m.id, p_user_id) || jsonb_build_object(
                     'match_id', m.id,
                     'settled_at', m.completed_at,
                     'rules_version_id', m.rules_version_id,
                     'opponent', jsonb_build_object(
                         'opponent_key', opponent.opponent_key,
                         'is_horse', opponent.is_horse,
                         'avatar_url', opponent.avatar_url,
                         'display_name', opponent.display_name),
                     'outcome', CASE
                         WHEN d.decision_kind = 'win' AND d.winner_id = p_user_id THEN 'win'
                         WHEN d.decision_kind = 'win' THEN 'loss'
                         WHEN d.decision_kind = 'tie' THEN 'tie'
                         WHEN d.decision_kind = 'refund' AND credits.amount > 0 THEN 'refund'
                         ELSE 'void' END,
                     'decision', d.decision_kind,
                     'forfeit', COALESCE(d.forfeit, false),
                     'my_correct', CASE WHEN m.player1_id = p_user_id THEN d.player1_score ELSE d.player2_score END,
                     'opponent_correct', CASE WHEN m.player1_id = p_user_id THEN d.player2_score ELSE d.player1_score END,
                     'stake', m.stake_amount,
                     'pot', m.stake_amount * 2,
                     'rake', rake.amount,
                     'payout', credits.amount,
                     'net', credits.amount - m.stake_amount,
                     'receipts', credits.receipts,
                     'stake_reference', 'pvp_stake_' || m.id::text || '_' || p_user_id::text,
                     'settlement_reference', d.reference_family
                 ) AS item
            FROM selected AS opponent
            JOIN public.trivia_pvp_matches AS m ON m.id = opponent.match_id
            JOIN public.trivia_pvp_settlement_decisions AS d ON d.match_id = m.id
            LEFT JOIN LATERAL (
                SELECT COALESCE(sum((leg.value ->> 'amount')::integer), 0)::integer AS amount,
                       COALESCE(jsonb_agg(jsonb_build_object(
                           'reference', leg.value ->> 'reference_id',
                           'kind', leg.value ->> 'transaction_type',
                           'amount', (leg.value ->> 'amount')::integer)
                           ORDER BY leg.value ->> 'reference_id'), '[]'::jsonb) AS receipts
                  FROM jsonb_array_elements(COALESCE(d.credit_plan, '[]'::jsonb)) AS leg(value)
                 WHERE leg.value ->> 'user_id' = p_user_id::text
                   AND COALESCE(leg.value ->> 'leg', 'player_credit') = 'player_credit'
            ) AS credits ON true
            LEFT JOIN LATERAL (
                SELECT COALESCE(sum((leg.value ->> 'amount')::integer), 0)::integer AS amount
                  FROM jsonb_array_elements(COALESCE(d.credit_plan, '[]'::jsonb)) AS leg(value)
                 WHERE leg.value ->> 'leg' = 'rake'
            ) AS rake ON true
    )
    SELECT (SELECT jsonb_build_object('played', count(*), 'wins', count(*) FILTER (WHERE won),
                'losses', count(*) FILTER (WHERE lost), 'ties', count(*) FILTER (WHERE tied),
                'netDiamonds', COALESCE(sum(net), 0)) FROM filtered),
           COALESCE(jsonb_agg(item ORDER BY completed_at DESC, match_id DESC), '[]'::jsonb)
      INTO v_summary, v_items FROM page;
    RETURN jsonb_build_object('success', true, 'engine', 'pvp-v2', 'server_now', clock_timestamp(),
        'summary', v_summary, 'total', v_summary -> 'played', 'offset', p_offset, 'limit', p_limit, 'items', v_items);
END;
$$;

CREATE FUNCTION public.trivia_pvp_rivalries_v2(p_user_id uuid, p_limit integer DEFAULT 8)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_user_id IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 12 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'invalid_request');
    END IF;
    WITH stats AS (
        SELECT r.opponent_key, r.display_name, r.avatar_url, r.is_horse,
               count(*) AS played,
               count(*) FILTER (WHERE r.won) AS wins,
               count(*) FILTER (WHERE r.lost) AS losses,
               count(*) FILTER (WHERE r.tied) AS ties,
               sum(r.net) AS net,
               max(m.completed_at) AS last_played_at,
               (array_agg(m.stake_amount ORDER BY m.completed_at DESC, m.id DESC))[1] AS last_stake,
               (array_agg(m.id ORDER BY m.completed_at DESC, m.id DESC))[1] AS last_match
          FROM public.trivia_pvp__settled_rows(p_user_id) r
          JOIN public.trivia_pvp_matches m ON m.id = r.match_id
         GROUP BY r.opponent_key, r.display_name, r.avatar_url, r.is_horse
    ), ranked AS (
        SELECT *, sum(played) OVER () AS total FROM stats
        ORDER BY played DESC, last_played_at DESC, opponent_key LIMIT p_limit
    )
    SELECT jsonb_build_object('ok', true, 'sampleSize', COALESCE(max(total), 0),
        'rivalries', COALESCE(jsonb_agg(jsonb_build_object(
            'opponentKey', opponent_key, 'displayName', display_name, 'isHorse', is_horse,
            'avatarUrl', avatar_url, 'matchesPlayed', played, 'wins', wins, 'losses', losses, 'ties', ties,
            'netDiamonds', net, 'lastStakeAmount', last_stake, 'lastMatchId', last_match, 'lastPlayedAt', last_played_at
        ) ORDER BY played DESC, last_played_at DESC, opponent_key), '[]'::jsonb))
    INTO v_result FROM ranked;
    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_pvp__opponent_key(uuid,uuid),
    public.trivia_pvp__settled_stats(uuid,uuid), public.trivia_pvp__settled_rows(uuid)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.trivia_pvp_history_v2(uuid,integer,integer,text,text),
    public.trivia_pvp_rivalries_v2(uuid,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.trivia_pvp_history_v2(uuid,integer,integer,text,text),
    public.trivia_pvp_rivalries_v2(uuid,integer) TO service_role;

DO $post$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace
        AND proname IN ('trivia_pvp__dto', 'trivia_pvp__opponent_key', 'trivia_pvp__settled_stats',
                        'trivia_pvp__settled_rows', 'trivia_pvp_history_v2', 'trivia_pvp_rivalries_v2')
        AND (has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')
             OR has_function_privilege('service_role',oid,'EXECUTE') <> (proname IN ('trivia_pvp_history_v2','trivia_pvp_rivalries_v2'))))
       OR position('trivia_pvp__opponent_key' IN pg_get_functiondef('public.trivia_pvp__dto(uuid,timestamptz,boolean)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'Invalid PvP projection access or identity';
    END IF;
END $post$;
COMMIT;
