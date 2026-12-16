-- Tier 2, reversible. Restore the public profile name already selected by live matches.
-- Reads only. Keep the existing empty search path, viewer scope, receipts and grants.
-- Rollback by restoring the previous display_name CASE in a new pinned migration.
BEGIN;
DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp_history_v1(uuid,integer,integer)'::regprocedure))
        IS DISTINCT FROM 'ac2e5b8470e6ede9b6ac897ed9d032da' THEN
        RAISE EXCEPTION 'PvP history changed since review';
    END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.trivia_pvp_history_v1(p_user_id uuid, p_limit integer DEFAULT 10, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_total bigint := 0;
    v_items jsonb := '[]'::jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_request');
    END IF;
    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 20
       OR p_offset IS NULL OR p_offset < 0 OR p_offset > 500 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_pagination');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles AS p WHERE p.id = p_user_id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
    END IF;

    SELECT count(*)
      INTO v_total
      FROM public.trivia_pvp_matches AS m
      JOIN public.trivia_pvp_settlement_decisions AS d ON d.match_id = m.id
     WHERE m.engine_version = 'pvp-v2'
       AND m.status IN ('complete', 'completed')
       AND m.completed_at IS NOT NULL
       AND p_user_id IN (m.player1_id, m.player2_id);

    SELECT COALESCE(jsonb_agg(page.item ORDER BY page.completed_at DESC, page.match_id DESC), '[]'::jsonb)
      INTO v_items
      FROM (
          SELECT m.id AS match_id,
                 m.completed_at,
                 jsonb_build_object(
                     'settled_at', m.completed_at,
                     'rules_version_id', m.rules_version_id,
                     'opponent', jsonb_build_object(
                         'kind', CASE WHEN COALESCE(opponent.is_horse, false) THEN 'horse' ELSE 'human' END,
                         'is_horse', COALESCE(opponent.is_horse, false),
                         'label', CASE WHEN COALESCE(opponent.is_horse, false) THEN 'Smarter Horse' ELSE 'Player' END,
                         'display_name', COALESCE(NULLIF(btrim(opponent.display_name), ''),
                                           NULLIF(btrim(opponent.username), ''), 'Player')),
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
            FROM public.trivia_pvp_matches AS m
            JOIN public.trivia_pvp_settlement_decisions AS d ON d.match_id = m.id
            JOIN public.profiles AS opponent
              ON opponent.id = CASE WHEN m.player1_id = p_user_id THEN m.player2_id ELSE m.player1_id END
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
           WHERE m.engine_version = 'pvp-v2'
             AND m.status IN ('complete', 'completed')
             AND m.completed_at IS NOT NULL
             AND p_user_id IN (m.player1_id, m.player2_id)
           ORDER BY m.completed_at DESC, m.id DESC
           LIMIT p_limit OFFSET p_offset
      ) AS page;

    RETURN jsonb_build_object(
        'success', true,
        'engine', 'pvp-v2',
        'server_now', clock_timestamp(),
        'total', v_total,
        'offset', p_offset,
        'limit', p_limit,
        'items', v_items
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_pvp_history_v1(uuid,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_pvp_history_v1(uuid,integer,integer) TO service_role;
COMMENT ON FUNCTION public.trivia_pvp_history_v1(uuid,integer,integer) IS
    'Viewer-scoped settled PvP history using current public screen names and immutable receipts.';

DO $post$
DECLARE
    fn regprocedure := 'public.trivia_pvp_history_v1(uuid,integer,integer)'::regprocedure;
BEGIN
    IF has_function_privilege('anon', fn, 'EXECUTE')
       OR has_function_privilege('authenticated', fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', fn, 'EXECUTE')
       OR position('''display_name'', COALESCE(NULLIF(btrim(opponent.display_name)' in pg_get_functiondef(fn)) = 0 THEN
        RAISE EXCEPTION 'PvP history screen name or grant check failed';
    END IF;
END $post$;
COMMIT;
