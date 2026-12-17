-- Trivia PvP: First Match Free (owner-approved 2026-12-17), part 2 of 2.
-- Requires part 1, 20261217160901_trivia_pvp_first_match_grants.sql.
--
-- WHY. In the 30 days before this change real players played one PvP match
-- against a house opponent and two against each other. PvP was reachable only
-- from deep in the trivia lobby and every match demanded a diamond stake up
-- front, so almost nobody tried it. This migration gives every real account
-- exactly one free first match, following the First Nightly Free precedent
-- (trivia_ledger_first_nightly_free_entry / trivia_nightly_first_entry_grants).
--
-- RULE. A real account (not a horse, not admin/god, not one of the three
-- admin/test identities named below, profile older than 24 hours) that has
-- never been seated in any PvP match may enter its first match at the lowest
-- rules stake (10 today) with no diamonds. When that match binds, the
-- Mint-backed Trivia treasury funds the seat through the same escrow as any
-- seat. Everything else is identical: same matchmaking bucket, opponent
-- selection, questions, timer, rake and settlement.
--   win   -> the player is paid the normal winner payout to their wallet
--            (pot minus rake, 18 at stake 10), exactly as a paid winner.
--   loss  -> the player loses nothing; the covered stake goes to the winner
--            exactly as a paid stake would.
--   tie / not completed -> the covered stake returns to the treasury.
-- One grant per account (PRIMARY KEY user_id), never re-grantable, written in
-- the same transaction as the ledger journal. Fails closed: if the treasury
-- refuses, no match is created and nothing is charged.
--
-- LEDGER. treasury:trivia -stake, settlement escrow +stake, participant
-- funding_source 'treasury', participant_kind 'human'. trivia_settlement_settle
-- already pays a treasury-funded human's winnings to the wallet and returns a
-- treasury-funded refund to the treasury, so conservation holds unchanged
-- (proven in a rolled-back probe before this was applied).
--
-- The seat-link validator (trivia_pvp_validate_session_link_v2) accepts a
-- treasury-funded human seat only when its First Match Free grant exists.
--
-- ALSO. trivia_pvp__settle_core records a treasury-funded seat's tie/refund as
-- 'treasury_return' (not a player credit) and its funding as 'treasury';
-- the DTO, history and rivalries report net against the diamonds actually
-- paid (zero for the free match) and flag first_match_free.
--
-- ROLLBACK. Restore the previous bodies of trivia_pvp__bind_match,
-- trivia_pvp__join_core_v3, trivia_pvp_quote_v3, trivia_pvp__dto,
-- trivia_pvp__settle_core, trivia_pvp__settled_rows, trivia_pvp_history_v2 and
-- trivia_pvp_validate_session_link_v2
-- from the prior migration history (pg_get_functiondef before this migration);
-- drop the three new functions; leave the grants table as evidence.

BEGIN;

DO $pre$
BEGIN
    IF public.fn_ca_break_window_refuses_migrations(now()) IS NOT NULL THEN
        RAISE EXCEPTION 'inside the maintenance break window';
    END IF;
    IF to_regclass('public.trivia_pvp_first_match_grants') IS NULL THEN
        RAISE EXCEPTION 'part 1 (trivia_pvp_first_match_grants) is not installed';
    END IF;
    -- The three functions below are new: abort rather than replace an unknown body.
    IF to_regprocedure('public.trivia_pvp_first_match_free_stake_v1(text)') IS NOT NULL
       OR to_regprocedure('public.trivia_pvp_first_match_free_eligible_v1(uuid,uuid)') IS NOT NULL
       OR to_regprocedure('public.trivia_ledger_first_pvp_free_entry(text,uuid,uuid,integer)') IS NOT NULL THEN
        RAISE EXCEPTION 'a First Match Free function already exists; read it with pg_get_functiondef first';
    END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.trivia_pvp_first_match_free_stake_v1(p_rules_version_id text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT min(x.value::integer)
      FROM jsonb_array_elements_text(
               COALESCE(public.trivia_rules_get(p_rules_version_id) -> 'rules' -> 'stakes', '[]'::jsonb)) AS x(value)
$function$;

CREATE OR REPLACE FUNCTION public.trivia_pvp_first_match_free_eligible_v1(p_user_id uuid, p_exclude_match uuid DEFAULT NULL)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT p_user_id IS NOT NULL
       -- Admin and test identities never receive the grant.
       AND p_user_id <> ALL (ARRAY['2d1cd6c3-5700-4af9-a271-d4863fdab20d',
                                   '47965354-0e56-43ef-931c-ddaab82af765',
                                   '3bb71bfe-f723-427c-aac7-a853ba04a014']::uuid[])
       -- A real, established account: the same 24-hour rule as First Nightly Free.
       -- A horse's seat is always treasury funded already, so it has nothing to grant.
       AND EXISTS (SELECT 1 FROM public.profiles pr
                    WHERE pr.id = p_user_id
                      AND COALESCE(pr.is_horse, false) IS FALSE
                      AND COALESCE(pr.role, 'user') NOT IN ('god', 'admin')
                      AND pr.created_at < now() - interval '24 hours')
       AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_first_match_grants g WHERE g.user_id = p_user_id)
       -- First-ever match: never seated in any PvP match, of any engine or status.
       AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_matches m
                        WHERE m.player1_id = p_user_id AND m.id IS DISTINCT FROM p_exclude_match)
       AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_matches m
                        WHERE m.player2_id = p_user_id AND m.id IS DISTINCT FROM p_exclude_match)
$function$;

CREATE OR REPLACE FUNCTION public.trivia_ledger_first_pvp_free_entry(p_idempotency_key text, p_match_id uuid, p_beneficiary_id uuid, p_amount integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_req jsonb; v_pre jsonb; s public.trivia_settlements%ROWTYPE; v_res jsonb; v_detail text; v_rules text;
  c_reason constant text := 'First PvP match is free: stake funded by the Mint-backed Trivia treasury';
BEGIN
  v_req := jsonb_build_object('op', 'subsidy', 'subject_type', 'pvp_match', 'subject_id', p_match_id,
                              'beneficiary_id', p_beneficiary_id, 'amount', p_amount,
                              'purpose', 'first_pvp_free', 'reason', c_reason);
  BEGIN
    v_pre := public.trivia_ledger_begin(p_idempotency_key, 'subsidy', v_req);
    IF v_pre IS NOT NULL THEN RETURN v_pre; END IF;
    IF p_amount IS NULL OR p_amount <= 0
       OR p_idempotency_key IS DISTINCT FROM ('pvp_stake_' || p_match_id::text || '_' || p_beneficiary_id::text) THEN
      PERFORM public.trivia_ledger_raise('invalid_request', jsonb_build_object('amount', p_amount));
    END IF;
    SELECT m.rules_version_id INTO v_rules FROM public.trivia_pvp_matches m
     WHERE m.id = p_match_id AND p_beneficiary_id IN (m.player1_id, m.player2_id) AND m.stake_amount = p_amount;
    IF NOT FOUND OR p_amount IS DISTINCT FROM public.trivia_pvp_first_match_free_stake_v1(v_rules) THEN
      PERFORM public.trivia_ledger_raise('invalid_subject', jsonb_build_object('match_id', p_match_id));
    END IF;
    IF NOT public.trivia_pvp_first_match_free_eligible_v1(p_beneficiary_id, p_match_id) THEN
      PERFORM public.trivia_ledger_raise('first_pvp_free_not_eligible', jsonb_build_object('beneficiary_id', p_beneficiary_id));
    END IF;
    s := public.trivia_ledger_entry_settlement('pvp_match', p_match_id, p_beneficiary_id, p_amount);
    PERFORM public.trivia_ledger_treasury_guard(p_amount);
    v_res := public.trivia_ledger_post(
      jsonb_build_object('idempotency_key', p_idempotency_key, 'operation', 'subsidy', 'request', v_req,
        'source_event', 'pvp_match.first_pvp_free_funded', 'source_type', 'pvp_match', 'source_id', p_match_id::text,
        'subject_type', 'pvp_match', 'subject_id', p_match_id, 'settlement_id', s.id, 'rules_version_id', s.rules_version_id,
        'actor_kind', 'human', 'actor_id', p_beneficiary_id, 'funding_source', 'treasury'),
      jsonb_build_array(
        jsonb_build_object('account', 'treasury:trivia', 'amount', -p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'first PvP match free (Mint-backed treasury)'),
        jsonb_build_object('account', s.escrow_account_code, 'amount', p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'first PvP match free stake held')));
    INSERT INTO public.trivia_settlement_participants (settlement_id, user_id, participant_kind, funding_source,
        entry_amount, hold_journal_id, hold_reference)
    VALUES (s.id, p_beneficiary_id, 'human', 'treasury', p_amount, (v_res ->> 'journal_id')::uuid, p_idempotency_key);
    UPDATE public.trivia_settlements SET held_total = held_total + p_amount, subsidy_total = subsidy_total + p_amount WHERE id = s.id;
    INSERT INTO public.trivia_settlement_events (settlement_id, event, from_state, to_state, detail)
    VALUES (s.id, 'subsidy', s.state, s.state, jsonb_build_object('user_id', p_beneficiary_id, 'amount', p_amount,
            'journal_id', v_res ->> 'journal_id', 'purpose', 'first_pvp_free', 'reason', c_reason));
    RETURN v_res;
  EXCEPTION
    WHEN SQLSTATE 'TL001' THEN
      GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
      RETURN public.trivia_ledger_error(SQLERRM, v_detail, p_idempotency_key, 'subsidy');
    WHEN OTHERS THEN
      RETURN public.trivia_ledger_unexpected(SQLSTATE, SQLERRM, p_idempotency_key, 'subsidy');
  END;
END $function$;

REVOKE ALL ON FUNCTION public.trivia_pvp_first_match_free_stake_v1(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_pvp_first_match_free_eligible_v1(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_ledger_first_pvp_free_entry(text, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_pvp_first_match_free_stake_v1(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_pvp_first_match_free_eligible_v1(uuid, uuid) TO service_role;

-- Each existing function is patched in place from its installed definition:
-- every replacement must match exactly once or the whole migration aborts,
-- so a concurrent change to any of these bodies cannot be silently overwritten.
CREATE FUNCTION pg_temp.fmf_patch(p_def text, p_old text, p_new text, p_label text)
 RETURNS text LANGUAGE plpgsql AS $f$
BEGIN
    IF (length(p_def) - length(replace(p_def, p_old, ''))) / length(p_old) <> 1 THEN
        RAISE EXCEPTION 'first match free patch % did not match exactly once', p_label;
    END IF;
    RETURN replace(p_def, p_old, p_new);
END $f$;

DO $patch$
DECLARE v text;
BEGIN
    v := pg_get_functiondef('public.trivia_pvp__bind_match(uuid,text,uuid,uuid,uuid,uuid,integer,text,timestamptz,jsonb)'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$    v_horse_session uuid;
BEGIN$p$,
        $p$    v_horse_session uuid;
    v_free_sides smallint[] := '{}'::smallint[];
BEGIN$p$, 'bind.1');
    v := pg_temp.fmf_patch(v, $p$        ELSE
            v_res := public.trivia_ledger_hold($p$,
        $p$        ELSIF p_stake = public.trivia_pvp_first_match_free_stake_v1(p_rules_version_id)
              AND public.trivia_pvp_first_match_free_eligible_v1(v_user, p_match_id) THEN
            -- First Match Free (2026-12-17): a real account's first-ever PvP match at the
            -- lowest rules stake is funded once by the Mint-backed Trivia treasury through
            -- the same escrow, settlement and rules as any seat. Fails closed: if the
            -- treasury refuses, no match is created and nothing is charged to the player.
            v_res := public.trivia_ledger_first_pvp_free_entry(
                'pvp_stake_' || p_match_id::text || '_' || v_user::text, p_match_id, v_user, p_stake);
            IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
                RAISE EXCEPTION USING ERRCODE = 'P5002', MESSAGE = 'treasury_unavailable',
                    DETAIL = 'first_match_free:' || COALESCE(v_res ->> 'error', 'unknown');
            END IF;
            INSERT INTO public.trivia_pvp_first_match_grants
                (user_id, match_id, entry_reference, amount, ledger_journal_id, reason)
            VALUES (v_user, p_match_id, 'pvp_stake_' || p_match_id::text || '_' || v_user::text, p_stake,
                    (v_res ->> 'journal_id')::uuid,
                    'First PvP match is free: stake funded by the Mint-backed Trivia treasury');
            v_free_sides := v_free_sides || v_side;
        ELSE
            v_res := public.trivia_ledger_hold($p$, 'bind.2');
    v := pg_temp.fmf_patch(v, $p$'funding', CASE WHEN v_is_horse THEN 'treasury' ELSE 'player_wallet' END));$p$,
        $p$'funding', CASE WHEN v_is_horse OR v_side = ANY (v_free_sides) THEN 'treasury' ELSE 'player_wallet' END));$p$, 'bind.3');
    v := pg_temp.fmf_patch(v, $p$        'horse_finishes_at', v_plan ->> 'finishes_at');$p$,
        $p$        'horse_finishes_at', v_plan ->> 'finishes_at',
        'first_match_free_sides', to_jsonb(v_free_sides));$p$, 'bind.4');
    EXECUTE v;
    v := pg_get_functiondef('public.trivia_pvp__join_core_v3(uuid,integer,uuid,boolean,text,timestamptz,integer)'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$    IF v_available < p_stake THEN
$p$,
        $p$    -- First Match Free: an eligible account may enter its first match at the
    -- lowest stake with any balance; the treasury funds that seat at binding.
    IF v_available < p_stake
       AND NOT (p_stake = public.trivia_pvp_first_match_free_stake_v1(v_rules_version)
                AND public.trivia_pvp_first_match_free_eligible_v1(p_user_id, NULL)) THEN
$p$, 'join.5');
    v := pg_temp.fmf_patch(v, $p$            'horse_eligible_at', v_ticket.horse_eligible_at),
        v_now);$p$,
        $p$            'horse_eligible_at', v_ticket.horse_eligible_at,
            'first_match_free', p_stake = public.trivia_pvp_first_match_free_stake_v1(v_rules_version)
                AND public.trivia_pvp_first_match_free_eligible_v1(p_user_id, NULL)),
        v_now);$p$, 'join.6');
    EXECUTE v;
    v := pg_get_functiondef('public.trivia_pvp_quote_v3(uuid)'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$        'tie', 'stake_refund'
    );$p$,
        $p$        'tie', 'stake_refund',
        'firstMatchFree', jsonb_build_object(
            'eligible', public.trivia_pvp_first_match_free_eligible_v1(p_user_id, NULL),
            'stake', public.trivia_pvp_first_match_free_stake_v1(v_rules ->> 'id'))
    );$p$, 'quote.7');
    EXECUTE v;
    v := pg_get_functiondef('public.trivia_pvp__dto(uuid,timestamptz,boolean)'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$    RETURN dto;
END $function$$p$,
        $p$    -- First Match Free: the ticket, the match and the receipt say so, and the
    -- receipt's net is measured against the diamonds the player actually paid (none).
    IF dto -> 'match' ->> 'id' IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.trivia_pvp_first_match_grants g
         WHERE g.user_id = p_user_id AND g.match_id = (dto -> 'match' ->> 'id')::uuid
    ) THEN
        dto := jsonb_set(dto, '{match,first_match_free}', 'true'::jsonb);
        IF jsonb_typeof(dto -> 'result') = 'object' THEN
            dto := jsonb_set(dto, '{result}', (dto -> 'result') || jsonb_build_object(
                'first_match_free', true,
                'covered_stake', (dto -> 'result' ->> 'stake')::integer,
                'net', COALESCE((dto -> 'result' ->> 'payout')::integer, 0)));
        END IF;
    ELSIF dto ->> 'state' = 'searching' AND jsonb_typeof(dto -> 'ticket') = 'object' THEN
        dto := jsonb_set(dto, '{ticket,first_match_free}', to_jsonb(
            (dto -> 'ticket' ->> 'stake')::integer = public.trivia_pvp_first_match_free_stake_v1(dto -> 'ticket' ->> 'rules_version_id')
            AND public.trivia_pvp_first_match_free_eligible_v1(p_user_id, NULL)));
    END IF;
    RETURN dto;
END $function$$p$, 'dto.8');
    EXECUTE v;
    v := pg_get_functiondef('public.trivia_pvp__settle_core(uuid,boolean,timestamptz)'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$    v_p2_horse boolean;
$p$,
        $p$    v_p2_horse boolean;
    v_p1_treasury boolean;
    v_p2_treasury boolean;
$p$, 'settle.9');
    v := pg_temp.fmf_patch(v, $p$     WHERE p1.id = v_m.player1_id AND p2.id = v_m.player2_id;
$p$,
        $p$     WHERE p1.id = v_m.player1_id AND p2.id = v_m.player2_id;
    -- A seat funded by the treasury (a horse seat or a First Match Free seat)
    -- returns its stake to the treasury on a tie or refund, never to a wallet.
    v_p1_treasury := v_p1_horse OR EXISTS (SELECT 1 FROM public.trivia_pvp_first_match_grants g
                                            WHERE g.match_id = p_match_id AND g.user_id = v_m.player1_id);
    v_p2_treasury := v_p2_horse OR EXISTS (SELECT 1 FROM public.trivia_pvp_first_match_grants g
                                            WHERE g.match_id = p_match_id AND g.user_id = v_m.player2_id);
$p$, 'settle.10');
    v := pg_temp.fmf_patch(v, $p$jsonb_build_object('leg', CASE WHEN v_p1_horse THEN 'treasury_return' ELSE 'player_credit' END,$p$,
        $p$jsonb_build_object('leg', CASE WHEN v_p1_treasury THEN 'treasury_return' ELSE 'player_credit' END,$p$, 'settle.11');
    v := pg_temp.fmf_patch(v, $p$jsonb_build_object('leg', CASE WHEN v_p2_horse THEN 'treasury_return' ELSE 'player_credit' END,$p$,
        $p$jsonb_build_object('leg', CASE WHEN v_p2_treasury THEN 'treasury_return' ELSE 'player_credit' END,$p$, 'settle.12');
    v := pg_temp.fmf_patch(v, $p$'funding', CASE WHEN v_p1_horse THEN 'treasury' ELSE 'player_wallet' END,$p$,
        $p$'funding', CASE WHEN v_p1_treasury THEN 'treasury' ELSE 'player_wallet' END,$p$, 'settle.13');
    v := pg_temp.fmf_patch(v, $p$'funding', CASE WHEN v_p2_horse THEN 'treasury' ELSE 'player_wallet' END,$p$,
        $p$'funding', CASE WHEN v_p2_treasury THEN 'treasury' ELSE 'player_wallet' END,$p$, 'settle.14');
    EXECUTE v;
    v := pg_get_functiondef('public.trivia_pvp__settled_rows(uuid)'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$d.decision_kind = 'tie', credits.amount - m.stake_amount
$p$,
        $p$d.decision_kind = 'tie',
           credits.amount - CASE WHEN EXISTS (SELECT 1 FROM public.trivia_pvp_first_match_grants g
                                               WHERE g.match_id = m.id AND g.user_id = p_user_id)
                                 THEN 0 ELSE m.stake_amount END
$p$, 'rows.15');
    EXECUTE v;
    v := pg_get_functiondef('public.trivia_pvp_history_v2(uuid,integer,integer,text,text)'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$                     'net', credits.amount - m.stake_amount,$p$,
        $p$                     'net', credits.amount - CASE WHEN EXISTS (SELECT 1 FROM public.trivia_pvp_first_match_grants g
                                                          WHERE g.match_id = m.id AND g.user_id = p_user_id)
                                            THEN 0 ELSE m.stake_amount END,
                     'first_match_free', EXISTS (SELECT 1 FROM public.trivia_pvp_first_match_grants g
                                                  WHERE g.match_id = m.id AND g.user_id = p_user_id),$p$, 'hist.16');
    EXECUTE v;
    v := pg_get_functiondef('public.trivia_pvp_validate_session_link_v2()'::regprocedure);
    v := pg_temp.fmf_patch(v, $p$       OR v_p.funding_source IS DISTINCT FROM (CASE WHEN v_is_horse THEN 'treasury' ELSE 'player_wallet' END) THEN$p$,
        $p$       OR v_p.funding_source IS DISTINCT FROM (CASE WHEN v_is_horse OR EXISTS (
              SELECT 1 FROM public.trivia_pvp_first_match_grants g
               WHERE g.match_id = NEW.match_id AND g.user_id = NEW.user_id) THEN 'treasury' ELSE 'player_wallet' END) THEN$p$, 'link.17');
    EXECUTE v;
END $patch$;

DO $post$
DECLARE v_rules text := public.trivia_rules_current('pvp.standard') ->> 'id';
BEGIN
    IF public.trivia_pvp_first_match_free_stake_v1(v_rules) IS DISTINCT FROM 10 THEN
        RAISE EXCEPTION 'post-check: free stake is not 10';
    END IF;
    -- Admin/test identities and accounts with prior matches are never eligible.
    IF public.trivia_pvp_first_match_free_eligible_v1('2d1cd6c3-5700-4af9-a271-d4863fdab20d')
       OR public.trivia_pvp_first_match_free_eligible_v1('47965354-0e56-43ef-931c-ddaab82af765')
       OR public.trivia_pvp_first_match_free_eligible_v1('3bb71bfe-f723-427c-aac7-a853ba04a014') THEN
        RAISE EXCEPTION 'post-check: an admin/test identity is eligible';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_pvp_matches m
                WHERE public.trivia_pvp_first_match_free_eligible_v1(m.player1_id)) THEN
        RAISE EXCEPTION 'post-check: a player with a prior match is eligible';
    END IF;
    IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.is_horse IS TRUE
                AND public.trivia_pvp_first_match_free_eligible_v1(p.id)) THEN
        RAISE EXCEPTION 'post-check: a horse profile is eligible';
    END IF;
    IF (SELECT count(*) FROM public.trivia_pvp_first_match_grants) <> 0 THEN
        RAISE EXCEPTION 'post-check: grants must start empty';
    END IF;
END $post$;


COMMIT;
