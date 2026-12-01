-- ============================================================================
-- trivia_nightly_projected_pool_and_first_entry_free
--
-- WHAT (owner-authorized Nightly acquisition build, 2026-12-01):
--   1. Projected Prize Pool. trivia_tournament_instance_dto publishes
--      projectedEntrants, projectedPrizePool and prizePoolBasis next to the real
--      estimatedPrizePool, so the Nightly page no longer reads "0 Diamonds" all day.
--      The projection is the engine's own fill rule: at registration close
--      trivia_tournament_population_finalize seats Smarter Horses in every open seat
--      up to bracket_capacity (full_bracket_fill), so while horses are enabled the
--      field that plays is bracket_capacity. Each seat contributes the entry less its
--      rake (the rules version's entry_fee, rake_rate_bp and rake_minimum), and the
--      prize table of the rules version splits exactly that pool
--      (trivia_tournament_settle asserts payouts = pool). Nov 29 and Nov 30 each
--      settled at 256 x 90 = 23,040, which is what the projection shows.
--   2. Your First Nightly Is Free. A human who has never entered a public Nightly,
--      whose account is at least 24 hours old (the established-reporter rule:
--      profiles.created_at < now() - 24h, not a horse), enters free once. The
--      100-Diamond entry is funded by the Mint-backed treasury:trivia through the
--      same treasury guard horse seats use (trivia_ledger_treasury_guard, which mints
--      before any shortfall), posted as a balanced 'subsidy' journal with the reason,
--      and recorded in trivia_nightly_first_entry_grants whose PRIMARY KEY (user_id)
--      makes it once per account in the database, not in app logic.
--      * prizes won on a free entry pay the player's wallet like any human prize
--        (trivia_settlement_settle now returns only HORSE prizes to the treasury);
--      * a refund of a free entry (cancelled Nightly) still returns to the treasury,
--        unchanged, because the participant row says funding_source = 'treasury'.
--
-- HOW: md5 preflight of every live definition this rewrites, exact text
--   replacements, new objects with explicit grants, postflight assertions.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION pg_temp.replace_once(p_src text, p_old text, p_new text)
RETURNS text LANGUAGE plpgsql AS $$
BEGIN
    IF (length(p_src) - length(replace(p_src, p_old, ''))) / length(p_old) <> 1 THEN
        RAISE EXCEPTION 'replace_once: expected exactly one occurrence of %', left(p_old, 120);
    END IF;
    RETURN replace(p_src, p_old, p_new);
END $$;

DO $preflight$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_tournament_instance_dto(uuid,uuid)'::regprocedure)) <> 'cf1dab53b976c3c4ec8e2b361b57e63f'
       OR md5(pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure)) <> 'e78cc80082d07803ce0758e093ae3a7f'
       OR md5(pg_get_functiondef('public.trivia_settlement_settle(text,uuid,jsonb)'::regprocedure)) <> '70684bfe224455ac45f9196e204fd35b'
       OR md5(pg_get_functiondef('public.trivia_ledger_subsidy(text,text,uuid,uuid,integer,text,jsonb)'::regprocedure)) <> 'a4006ad3fafa24bf9cbdc10b22e224f4' THEN
        RAISE EXCEPTION 'preflight: a live definition changed since this migration was written';
    END IF;
END
$preflight$;

-- ---------------------------------------------------------------------------
-- 1. Projected prize pool: one pure function, read by the instance DTO.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trivia_nightly_projected_pool_v1(
    p_format jsonb, p_bracket_capacity integer, p_entered bigint, p_horses_enabled boolean)
RETURNS TABLE (entrants integer, net_per_entry integer, pool bigint)
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    WITH fee AS (
        SELECT COALESCE((p_format ->> 'entry_fee')::integer, 0) AS entry_fee,
               COALESCE((p_format ->> 'rake_minimum')::integer, 0) AS rake_minimum,
               COALESCE((p_format ->> 'rake_rate_bp')::integer, 0) AS rake_rate_bp
    ), seat AS (
        SELECT entry_fee - CASE WHEN entry_fee > 0
                                THEN GREATEST(rake_minimum, round(entry_fee * rake_rate_bp / 10000.0)::integer)
                                ELSE 0 END AS net
          FROM fee
    ), field AS (
        -- With horses on, registration close fills every seat up to capacity.
        SELECT CASE WHEN COALESCE(p_horses_enabled, false)
                    THEN GREATEST(COALESCE(p_bracket_capacity, 0), COALESCE(p_entered, 0)::integer)
                    ELSE COALESCE(p_entered, 0)::integer END AS n
    )
    SELECT field.n, GREATEST(seat.net, 0), field.n::bigint * GREATEST(seat.net, 0)
      FROM field, seat
$$;
REVOKE ALL ON FUNCTION public.trivia_nightly_projected_pool_v1(jsonb, integer, bigint, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_projected_pool_v1(jsonb, integer, bigint, boolean) TO service_role;

-- ---------------------------------------------------------------------------
-- 2. First Nightly free (the grants table and the entrant funding value are
--    installed by 20261201155900_trivia_nightly_first_entry_grants_table).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trivia_nightly_first_entry_free_eligible_v1(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p_user_id IS NOT NULL
       -- Established account: the same rule as an established question reporter.
       AND EXISTS (SELECT 1 FROM public.profiles pr
                    WHERE pr.id = p_user_id
                      AND COALESCE(pr.is_horse, false) IS FALSE
                      AND pr.created_at < now() - interval '24 hours')
       AND NOT EXISTS (SELECT 1 FROM public.trivia_nightly_first_entry_grants g WHERE g.user_id = p_user_id)
       AND NOT EXISTS (SELECT 1 FROM public.trivia_tournament_entrants e
                         JOIN public.trivia_tournaments t ON t.id = e.tournament_id
                        WHERE e.participant_id = p_user_id AND t.schedule_kind = 'public_nightly')
$$;
REVOKE ALL ON FUNCTION public.trivia_nightly_first_entry_free_eligible_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_first_entry_free_eligible_v1(uuid) TO service_role;

-- The treasury-funded hold for a free first entry. Same journal shape, treasury
-- guard (Mint top-up) and settlement bookkeeping as trivia_ledger_subsidy; the
-- beneficiary is a human and the purpose is recorded on the journal request.
CREATE OR REPLACE FUNCTION public.trivia_ledger_first_nightly_free_entry(
    p_idempotency_key text, p_tournament_id uuid, p_beneficiary_id uuid, p_amount integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_req jsonb; v_pre jsonb; s public.trivia_settlements%ROWTYPE; v_res jsonb; v_detail text;
  c_reason constant text := 'First Nightly Trivia entry is free: funded by the Mint-backed Trivia treasury';
BEGIN
  v_req := jsonb_build_object('op', 'subsidy', 'subject_type', 'tournament', 'subject_id', p_tournament_id,
                              'beneficiary_id', p_beneficiary_id, 'amount', p_amount,
                              'purpose', 'first_nightly_free', 'reason', c_reason);
  BEGIN
    v_pre := public.trivia_ledger_begin(p_idempotency_key, 'subsidy', v_req);
    IF v_pre IS NOT NULL THEN RETURN v_pre; END IF;
    IF p_amount IS NULL OR p_amount <= 0 THEN
      PERFORM public.trivia_ledger_raise('invalid_request', jsonb_build_object('amount', p_amount));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_tournaments WHERE id = p_tournament_id AND schedule_kind = 'public_nightly') THEN
      PERFORM public.trivia_ledger_raise('invalid_subject', jsonb_build_object('tournament_id', p_tournament_id));
    END IF;
    IF NOT public.trivia_nightly_first_entry_free_eligible_v1(p_beneficiary_id) THEN
      PERFORM public.trivia_ledger_raise('first_nightly_free_not_eligible', jsonb_build_object('beneficiary_id', p_beneficiary_id));
    END IF;
    s := public.trivia_ledger_entry_settlement('tournament', p_tournament_id, p_beneficiary_id, p_amount);
    PERFORM public.trivia_ledger_treasury_guard(p_amount);
    v_res := public.trivia_ledger_post(
      jsonb_build_object('idempotency_key', p_idempotency_key, 'operation', 'subsidy', 'request', v_req,
        'source_event', 'tournament.first_nightly_free_funded', 'source_type', 'tournament', 'source_id', p_tournament_id::text,
        'subject_type', 'tournament', 'subject_id', p_tournament_id, 'settlement_id', s.id, 'rules_version_id', s.rules_version_id,
        'actor_kind', 'human', 'actor_id', p_beneficiary_id, 'funding_source', 'treasury'),
      jsonb_build_array(
        jsonb_build_object('account', 'treasury:trivia', 'amount', -p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'first Nightly free entry (Mint-backed treasury)'),
        jsonb_build_object('account', s.escrow_account_code, 'amount', p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'first Nightly free entry held')));
    INSERT INTO public.trivia_settlement_participants (settlement_id, user_id, participant_kind, funding_source,
        entry_amount, hold_journal_id, hold_reference)
    VALUES (s.id, p_beneficiary_id, 'human', 'treasury', p_amount, (v_res ->> 'journal_id')::uuid, p_idempotency_key);
    UPDATE public.trivia_settlements SET held_total = held_total + p_amount, subsidy_total = subsidy_total + p_amount WHERE id = s.id;
    INSERT INTO public.trivia_settlement_events (settlement_id, event, from_state, to_state, detail)
    VALUES (s.id, 'subsidy', s.state, s.state, jsonb_build_object('user_id', p_beneficiary_id, 'amount', p_amount,
            'journal_id', v_res ->> 'journal_id', 'purpose', 'first_nightly_free', 'reason', c_reason));
    RETURN v_res;
  EXCEPTION
    WHEN SQLSTATE 'TL001' THEN
      GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
      RETURN public.trivia_ledger_error(SQLERRM, v_detail, p_idempotency_key, 'subsidy');
    WHEN OTHERS THEN
      RETURN public.trivia_ledger_unexpected(SQLSTATE, SQLERRM, p_idempotency_key, 'subsidy');
  END;
END $function$;
REVOKE ALL ON FUNCTION public.trivia_ledger_first_nightly_free_entry(text, uuid, uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Rewrites of live functions (exact text replacements).
-- ---------------------------------------------------------------------------
DO $migration$
DECLARE
    v_dto text := pg_get_functiondef('public.trivia_tournament_instance_dto(uuid,uuid)'::regprocedure);
    v_admit text := pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure);
    v_settle text := pg_get_functiondef('public.trivia_settlement_settle(text,uuid,jsonb)'::regprocedure);
BEGIN
    -- 3a. DTO: projected pool next to the real estimate, and the viewer's free entry.
    v_dto := pg_temp.replace_once(v_dto,
        E'    ''estimatedPrizePool'', c.net_pool,\n',
        E'    ''estimatedPrizePool'', c.net_pool,\n'
        || E'    ''projectedEntrants'', pp.entrants,\n'
        || E'    ''projectedPrizePool'', pp.pool,\n'
        || E'    ''prizePoolBasis'', CASE WHEN t.lifecycle_state IN (''scheduled'', ''registration'', ''held'') THEN ''projected'' ELSE ''actual'' END,\n');
    v_dto := pg_temp.replace_once(v_dto,
        E'''entryState'', e.entry_state)',
        E'''entryState'', e.entry_state,\n'
        || E'                                  ''freeEntry'', COALESCE(e.funding_source = ''promo_treasury'', false),\n'
        || E'                                  ''firstNightlyFree'', (e.id IS NULL AND t.schedule_kind = ''public_nightly''\n'
        || E'                                      AND t.lifecycle_state IN (''scheduled'', ''registration'')\n'
        || E'                                      AND public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)))');
    v_dto := pg_temp.replace_once(v_dto,
        E'        FROM public.trivia_tournament_entrants e WHERE e.tournament_id = t.id) c\n',
        E'        FROM public.trivia_tournament_entrants e WHERE e.tournament_id = t.id) c\n'
        || E'  CROSS JOIN LATERAL public.trivia_nightly_projected_pool_v1(t.format_snapshot, t.bracket_capacity,\n'
        || E'      c.humans + c.horses, t.horse_population_mode IS DISTINCT FROM ''disabled'') pp\n');
    EXECUTE v_dto;

    -- 3b. Admission: a first public Nightly is funded by the treasury, once per account.
    v_admit := pg_temp.replace_once(v_admit,
        E'    v_id uuid;\nBEGIN\n',
        E'    v_id uuid;\n    v_free boolean := false;\nBEGIN\n');
    v_admit := pg_temp.replace_once(v_admit,
        E'        IF p_kind = ''human'' THEN\n'
        || E'            v_res := public.trivia_ledger_hold(v_ref, ''tournament'', t.id, p_participant_id, v_fee,\n'
        || E'                ''tournament_entry'', ''Trivia Nightly entry - '' || t.name, ''human'',\n'
        || E'                jsonb_build_object(''tournament_id'', t.id, ''engine'', t.engine_version));\n'
        || E'        ELSE\n',
        E'        IF p_kind = ''human'' THEN\n'
        || E'            -- Your First Nightly Is Free: the Mint-backed treasury funds the entry once\n'
        || E'            -- per account. The grant row (PRIMARY KEY user_id) and the ledger journal\n'
        || E'            -- commit together or not at all; a concurrent second use falls back to a\n'
        || E'            -- normal paid hold.\n'
        || E'            IF t.schedule_kind = ''public_nightly''\n'
        || E'               AND public.trivia_nightly_first_entry_free_eligible_v1(p_participant_id) THEN\n'
        || E'                BEGIN\n'
        || E'                    v_res := public.trivia_ledger_first_nightly_free_entry(v_ref, t.id, p_participant_id, v_fee);\n'
        || E'                    IF COALESCE((v_res->>''success'')::boolean, false) IS NOT TRUE THEN\n'
        || E'                        RAISE EXCEPTION USING ERRCODE = ''P0001'', MESSAGE = ''first_nightly_free_refused'';\n'
        || E'                    END IF;\n'
        || E'                    INSERT INTO public.trivia_nightly_first_entry_grants\n'
        || E'                        (user_id, tournament_id, entry_reference, amount, ledger_journal_id, reason)\n'
        || E'                    VALUES (p_participant_id, t.id, v_ref, v_fee, (v_res->>''journal_id'')::uuid,\n'
        || E'                            ''First Nightly Trivia entry is free: funded by the Mint-backed Trivia treasury'');\n'
        || E'                    v_free := true;\n'
        || E'                EXCEPTION\n'
        || E'                    WHEN unique_violation THEN\n'
        || E'                        v_free := false;\n'
        || E'                    WHEN raise_exception THEN\n'
        || E'                        IF SQLERRM = ''first_nightly_free_refused'' THEN\n'
        || E'                            RETURN jsonb_build_object(''success'', false, ''error'', COALESCE(v_res->>''error'', ''ledger_refused''),\n'
        || E'                                                      ''ledger_detail'', v_res->''detail'');\n'
        || E'                        END IF;\n'
        || E'                        RAISE;\n'
        || E'                END;\n'
        || E'            END IF;\n'
        || E'            IF NOT v_free THEN\n'
        || E'                v_res := public.trivia_ledger_hold(v_ref, ''tournament'', t.id, p_participant_id, v_fee,\n'
        || E'                    ''tournament_entry'', ''Trivia Nightly entry - '' || t.name, ''human'',\n'
        || E'                    jsonb_build_object(''tournament_id'', t.id, ''engine'', t.engine_version));\n'
        || E'            END IF;\n'
        || E'        ELSE\n');
    v_admit := pg_temp.replace_once(v_admit,
        E'CASE WHEN v_fee = 0 THEN ''none'' WHEN p_kind = ''human'' THEN ''player_wallet'' ELSE ''house_treasury'' END',
        E'CASE WHEN v_fee = 0 THEN ''none'' WHEN v_free THEN ''promo_treasury'' WHEN p_kind = ''human'' THEN ''player_wallet'' ELSE ''house_treasury'' END');
    v_admit := pg_temp.replace_once(v_admit,
        E'''entry_fee'', v_fee, ''journal_id'', v_journal);',
        E'''entry_fee'', v_fee, ''journal_id'', v_journal, ''free_entry'', v_free);');
    EXECUTE v_admit;

    -- 3c. Settlement: only a HORSE's prize returns to the treasury. A human whose
    --     entry the treasury funded is paid to their wallet like any player.
    v_settle := pg_temp.replace_once(v_settle,
        E'    IF p.funding_source = ''treasury'' THEN\n'
        || E'      v_lines := v_lines || jsonb_build_array(jsonb_build_object(''account'', ''treasury:trivia'', ''amount'', v_amount, ''user_id'', v_user,\n',
        E'    -- Horse prizes return to the treasury; a human on a treasury-funded first\n'
        || E'    -- Nightly entry is paid to their wallet like any player.\n'
        || E'    IF p.funding_source = ''treasury'' AND p.participant_kind = ''horse'' THEN\n'
        || E'      v_lines := v_lines || jsonb_build_array(jsonb_build_object(''account'', ''treasury:trivia'', ''amount'', v_amount, ''user_id'', v_user,\n');
    EXECUTE v_settle;
END
$migration$;

-- ---------------------------------------------------------------------------
-- 4. Postflight.
-- ---------------------------------------------------------------------------
DO $postflight$
DECLARE
    v_dto text := pg_get_functiondef('public.trivia_tournament_instance_dto(uuid,uuid)'::regprocedure);
    v_admit text := pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure);
    v_settle text := pg_get_functiondef('public.trivia_settlement_settle(text,uuid,jsonb)'::regprocedure);
    r record;
BEGIN
    IF strpos(v_dto, 'projectedPrizePool') = 0 OR strpos(v_dto, 'firstNightlyFree') = 0 THEN
        RAISE EXCEPTION 'postflight: the instance DTO does not publish the projection and free entry';
    END IF;
    IF strpos(v_admit, 'trivia_ledger_first_nightly_free_entry') = 0 OR strpos(v_admit, 'promo_treasury') = 0 THEN
        RAISE EXCEPTION 'postflight: admission does not fund the first Nightly from the treasury';
    END IF;
    IF strpos(v_settle, 'p.funding_source = ''treasury'' AND p.participant_kind = ''horse''') = 0 THEN
        RAISE EXCEPTION 'postflight: settlement still returns human prizes to the treasury';
    END IF;
    -- The pure projection: 256 seats at a 100-Diamond entry with a 10% rake (min 1).
    SELECT * INTO r FROM public.trivia_nightly_projected_pool_v1(
        '{"entry_fee":100,"rake_rate_bp":1000,"rake_minimum":1}'::jsonb, 256, 0, true);
    IF r.entrants <> 256 OR r.net_per_entry <> 90 OR r.pool <> 23040 THEN
        RAISE EXCEPTION 'postflight: projection % % % is not 256 x 90 = 23040', r.entrants, r.net_per_entry, r.pool;
    END IF;
    SELECT * INTO r FROM public.trivia_nightly_projected_pool_v1(
        '{"entry_fee":100,"rake_rate_bp":1000,"rake_minimum":1}'::jsonb, 256, 3, false);
    IF r.entrants <> 3 OR r.pool <> 270 THEN
        RAISE EXCEPTION 'postflight: projection without horses must be the entered field';
    END IF;
    -- Every upcoming Nightly publishes a positive projection.
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments t
                WHERE t.schedule_kind = 'public_nightly' AND t.lifecycle_state IN ('scheduled', 'registration')
                  AND COALESCE((public.trivia_tournament_instance_dto(t.id, NULL) ->> 'projectedPrizePool')::bigint, 0) <= 0) THEN
        RAISE EXCEPTION 'postflight: an upcoming Nightly has no projected prize pool';
    END IF;
    -- Horses are never eligible for the free entry.
    IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.is_horse IS TRUE
                AND public.trivia_nightly_first_entry_free_eligible_v1(p.id) LIMIT 1) THEN
        RAISE EXCEPTION 'postflight: a horse is eligible for the first Nightly free entry';
    END IF;
END
$postflight$;

COMMIT;
