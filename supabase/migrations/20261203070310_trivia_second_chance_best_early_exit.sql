-- 20261203070310_trivia_second_chance_best_early_exit.sql
-- Reserved by scripts/new-migration.mjs against this tree, origin/main and every remote branch.
-- TIER: 3 (tournament engine: admission and schedule step)   IRREVERSIBLE: no
--
-- Owner direction 2026-12-02: a second-chance event for players who bust early.
--
-- WHAT WAS BUILT (the smallest honest version that can be proven safe):
--   "Second Chance: Best Early Exit". Among humans eliminated in round 1 or 2
--   of a public Nightly, the one with the most correct answers in the round
--   they lost (then the faster total answer time, then the earlier finish,
--   then the better seed) earns ONE free entry to a later Nightly. The entry
--   is funded exactly like "Your First Nightly Is Free": a treasury subsidy
--   journal into the target event's escrow at admission time.
--
-- WHAT WAS NOT BUILT: a full consolation bracket. That needs a second engine
--   instance kind with its own scheduler path, seeded bracket, seat sessions
--   and question inventory drawn while the main event is still live. It could
--   not be proven safe against the main event's question inventory and
--   settlement in this release window.
--
-- WHAT IT NEVER TOUCHES: the source event's settlement, pool, bracket, seats or
--   entrants (read only, after the event is settled). The award is a row in
--   its own table; money moves only when the winner enters a LATER event, and
--   then through the same subsidy shape as the first-Nightly grant.
--
-- SWITCH: public.trivia_event_flags key 'second_chance', installed FALSE.
--   While false no award is ever decided, so no subsidy can ever be posted.
--   Awards already decided stay honoured if the switch is later turned off.
--   Exposure while on: at most one entry fee (100 Diamonds at today's rules)
--   per settled public event per day, i.e. 100 Diamonds/day with one daily
--   event, 200 Diamonds/day if the 1 PM second daily start is also on.
--   Awards expire 30 days after they are decided.
--
-- COEXISTENCE: trivia_tournament_admit and trivia_tournament_reconcile_schedule
--   are patched by anchors asserted to occur exactly once, never overwritten,
--   so a concurrent anchored patch (the Nightly streak reward patches the same
--   admit anchor) keeps working whichever installs first.
--
-- DDL: install only outside 23:45-04:15 America/Chicago and outside :50-:03 UTC.

BEGIN;

DO $pre$
BEGIN
    IF to_regclass('public.trivia_event_flags') IS NULL
       OR to_regprocedure('public.trivia_event_flag_enabled(text)') IS NULL
       OR to_regprocedure('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)') IS NULL
       OR to_regprocedure('public.trivia_tournament_reconcile_schedule(bigint,uuid,integer)') IS NULL
       OR to_regprocedure('public.trivia_ledger_entry_settlement(text,uuid,uuid,bigint)') IS NULL
       OR to_regprocedure('public.trivia_ledger_post(jsonb,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: a required trivia object is missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
                    WHERE conrelid = 'public.trivia_event_flags'::regclass AND contype = 'c'
                      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%second_chance%') THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_event_flags does not accept the second_chance key';
    END IF;
END;
$pre$;

-- 1. Switch, installed OFF --------------------------------------------------
INSERT INTO public.trivia_event_flags (key, enabled, reason)
VALUES ('second_chance', false, 'installed off; the owner decides enabling')
ON CONFLICT (key) DO NOTHING;

-- 2. One award per settled source event --------------------------------------
CREATE TABLE public.trivia_second_chance_awards (
    source_tournament_id   uuid        PRIMARY KEY REFERENCES public.trivia_tournaments (id),
    user_id                uuid        NOT NULL,
    entrant_id             uuid        NOT NULL REFERENCES public.trivia_tournament_entrants (id),
    eliminated_round       integer     NOT NULL CHECK (eliminated_round IN (1, 2)),
    correct_count          integer     NOT NULL CHECK (correct_count >= 0),
    answer_time_ms         bigint,
    candidates             integer     NOT NULL CHECK (candidates >= 1),
    decided_at             timestamptz NOT NULL DEFAULT now(),
    expires_at             timestamptz NOT NULL,
    redeemed_tournament_id uuid        REFERENCES public.trivia_tournaments (id),
    redeemed_reference     text        CHECK (redeemed_reference ~ '^trivia_tourn_entry_'),
    ledger_journal_id      uuid,
    redeemed_at            timestamptz,
    CHECK (expires_at > decided_at),
    CHECK (redeemed_tournament_id IS DISTINCT FROM source_tournament_id),
    CHECK ((redeemed_tournament_id IS NULL) = (redeemed_at IS NULL)
       AND (redeemed_tournament_id IS NULL) = (ledger_journal_id IS NULL)
       AND (redeemed_tournament_id IS NULL) = (redeemed_reference IS NULL))
);
-- A player redeems at most one award per event.
CREATE UNIQUE INDEX trivia_second_chance_awards_one_per_entry
    ON public.trivia_second_chance_awards (user_id, redeemed_tournament_id)
 WHERE redeemed_tournament_id IS NOT NULL;
CREATE INDEX trivia_second_chance_awards_open
    ON public.trivia_second_chance_awards (user_id, decided_at)
 WHERE redeemed_tournament_id IS NULL;
COMMENT ON TABLE public.trivia_second_chance_awards IS
    'Second Chance (Best Early Exit): one treasury-funded future Nightly entry per settled public event.';
ALTER TABLE public.trivia_second_chance_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_second_chance_awards FROM PUBLIC, anon, authenticated, service_role;

-- 3. Candidates: humans eliminated in round 1 or 2 who actually played --------
CREATE FUNCTION public.trivia_second_chance_candidates_v1(p_tournament_id uuid)
RETURNS TABLE (entrant_id uuid, user_id uuid, display_name text, eliminated_round integer,
               correct_count integer, answer_time_ms bigint, finished_at timestamptz,
               seed_number integer, rank bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
    SELECT e.id, e.participant_id, e.display_name, e.eliminated_round,
           s.correct_count, s.tiebreak_ms, s.finished_at, e.seed_number,
           row_number() OVER (ORDER BY s.correct_count DESC, s.tiebreak_ms ASC NULLS LAST,
                                       s.finished_at ASC NULLS LAST, e.seed_number ASC NULLS LAST, e.id)
      FROM public.trivia_tournaments t
      JOIN public.trivia_tournament_entrants e ON e.tournament_id = t.id
      JOIN public.trivia_tournament_seats s
        ON s.tournament_id = t.id AND s.entrant_id = e.id AND s.round_number = e.eliminated_round
      JOIN public.trivia_tournament_matchups m ON m.id = s.matchup_id
     WHERE t.id = p_tournament_id
       AND t.schedule_kind = 'public_nightly'
       AND e.participant_kind = 'human'
       AND e.eliminated_round IN (1, 2)
       AND m.status = 'resolved'
       AND m.winner_entrant_id IS DISTINCT FROM e.id
       AND s.status = 'finished'
       AND COALESCE(s.answered_count, 0) > 0
       AND s.correct_count IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.profiles pr
                        WHERE pr.id = e.participant_id AND COALESCE(pr.is_horse, false))
$function$;

-- 4. Decide: only for a SETTLED public event, only while the switch is on -----
CREATE FUNCTION public.trivia_second_chance_decide_v1(p_tournament_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    t public.trivia_tournaments%ROWTYPE;
    w record;
    v_count integer;
BEGIN
    IF NOT public.trivia_event_flag_enabled('second_chance') THEN
        RETURN jsonb_build_object('decided', false, 'reason', 'switch_off');
    END IF;
    SELECT * INTO t FROM public.trivia_tournaments WHERE id = p_tournament_id;
    IF NOT FOUND OR t.schedule_kind IS DISTINCT FROM 'public_nightly' THEN
        RETURN jsonb_build_object('decided', false, 'reason', 'not_public_nightly');
    END IF;
    IF t.lifecycle_state IS DISTINCT FROM 'settled' THEN
        RETURN jsonb_build_object('decided', false, 'reason', 'not_settled');
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_second_chance_awards a WHERE a.source_tournament_id = t.id) THEN
        RETURN jsonb_build_object('decided', false, 'reason', 'already_decided');
    END IF;
    SELECT count(*) INTO v_count FROM public.trivia_second_chance_candidates_v1(t.id);
    SELECT * INTO w FROM public.trivia_second_chance_candidates_v1(t.id) c WHERE c.rank = 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('decided', false, 'reason', 'no_candidates');
    END IF;
    INSERT INTO public.trivia_second_chance_awards
        (source_tournament_id, user_id, entrant_id, eliminated_round, correct_count, answer_time_ms,
         candidates, decided_at, expires_at)
    VALUES (t.id, w.user_id, w.entrant_id, w.eliminated_round, w.correct_count, w.answer_time_ms,
            v_count, now(), now() + interval '30 days')
    ON CONFLICT (source_tournament_id) DO NOTHING;
    RETURN jsonb_build_object('decided', FOUND, 'tournament_id', t.id, 'candidates', v_count);
END;
$function$;

-- Every recently settled public event without an award (bounded scan).
CREATE FUNCTION public.trivia_second_chance_decide_recent_v1()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    v_id uuid;
    v_res jsonb;
    v_decided integer := 0;
BEGIN
    IF NOT public.trivia_event_flag_enabled('second_chance') THEN
        RETURN jsonb_build_object('enabled', false);
    END IF;
    FOR v_id IN
        SELECT t.id FROM public.trivia_tournaments t
         WHERE t.schedule_kind = 'public_nightly'
           AND t.lifecycle_state = 'settled'
           AND t.start_time > now() - interval '3 days'
           AND NOT EXISTS (SELECT 1 FROM public.trivia_second_chance_awards a WHERE a.source_tournament_id = t.id)
         ORDER BY t.start_time
         LIMIT 5
    LOOP
        v_res := public.trivia_second_chance_decide_v1(v_id);
        IF COALESCE((v_res ->> 'decided')::boolean, false) THEN
            v_decided := v_decided + 1;
        END IF;
    END LOOP;
    RETURN jsonb_build_object('enabled', true, 'decided', v_decided);
END;
$function$;

-- 5. Redemption eligibility: an open, unexpired award from another event ------
CREATE FUNCTION public.trivia_second_chance_free_eligible_v1(p_user_id uuid, p_tournament_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
    SELECT p_user_id IS NOT NULL AND p_tournament_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.trivia_tournaments t
                    WHERE t.id = p_tournament_id AND t.schedule_kind = 'public_nightly')
       AND EXISTS (SELECT 1 FROM public.trivia_second_chance_awards a
                    WHERE a.user_id = p_user_id
                      AND a.redeemed_tournament_id IS NULL
                      AND a.expires_at > now()
                      AND a.source_tournament_id <> p_tournament_id)
       AND NOT EXISTS (SELECT 1 FROM public.trivia_second_chance_awards a
                        WHERE a.user_id = p_user_id AND a.redeemed_tournament_id = p_tournament_id)
$function$;

-- 6. Ledger: the same subsidy shape as public.trivia_ledger_first_nightly_free_entry
CREATE FUNCTION public.trivia_ledger_second_chance_free_entry(p_idempotency_key text, p_tournament_id uuid,
                                                              p_beneficiary_id uuid, p_amount integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_req jsonb; v_pre jsonb; s public.trivia_settlements%ROWTYPE; v_res jsonb; v_detail text;
  c_reason constant text := 'Second Chance: best early exit earns a free Nightly entry, funded by the Mint-backed Trivia treasury';
BEGIN
  v_req := jsonb_build_object('op', 'subsidy', 'subject_type', 'tournament', 'subject_id', p_tournament_id,
                              'beneficiary_id', p_beneficiary_id, 'amount', p_amount,
                              'purpose', 'second_chance_free', 'reason', c_reason);
  BEGIN
    v_pre := public.trivia_ledger_begin(p_idempotency_key, 'subsidy', v_req);
    IF v_pre IS NOT NULL THEN RETURN v_pre; END IF;
    IF p_amount IS NULL OR p_amount <= 0 THEN
      PERFORM public.trivia_ledger_raise('invalid_request', jsonb_build_object('amount', p_amount));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_tournaments WHERE id = p_tournament_id AND schedule_kind = 'public_nightly') THEN
      PERFORM public.trivia_ledger_raise('invalid_subject', jsonb_build_object('tournament_id', p_tournament_id));
    END IF;
    IF NOT public.trivia_second_chance_free_eligible_v1(p_beneficiary_id, p_tournament_id) THEN
      PERFORM public.trivia_ledger_raise('second_chance_free_not_eligible', jsonb_build_object('beneficiary_id', p_beneficiary_id));
    END IF;
    s := public.trivia_ledger_entry_settlement('tournament', p_tournament_id, p_beneficiary_id, p_amount);
    PERFORM public.trivia_ledger_treasury_guard(p_amount);
    v_res := public.trivia_ledger_post(
      jsonb_build_object('idempotency_key', p_idempotency_key, 'operation', 'subsidy', 'request', v_req,
        'source_event', 'tournament.second_chance_free_funded', 'source_type', 'tournament', 'source_id', p_tournament_id::text,
        'subject_type', 'tournament', 'subject_id', p_tournament_id, 'settlement_id', s.id, 'rules_version_id', s.rules_version_id,
        'actor_kind', 'human', 'actor_id', p_beneficiary_id, 'funding_source', 'treasury'),
      jsonb_build_array(
        jsonb_build_object('account', 'treasury:trivia', 'amount', -p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'Second Chance free entry (Mint-backed treasury)'),
        jsonb_build_object('account', s.escrow_account_code, 'amount', p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'Second Chance free entry held')));
    INSERT INTO public.trivia_settlement_participants (settlement_id, user_id, participant_kind, funding_source,
        entry_amount, hold_journal_id, hold_reference)
    VALUES (s.id, p_beneficiary_id, 'human', 'treasury', p_amount, (v_res ->> 'journal_id')::uuid, p_idempotency_key);
    UPDATE public.trivia_settlements SET held_total = held_total + p_amount, subsidy_total = subsidy_total + p_amount WHERE id = s.id;
    INSERT INTO public.trivia_settlement_events (settlement_id, event, from_state, to_state, detail)
    VALUES (s.id, 'subsidy', s.state, s.state, jsonb_build_object('user_id', p_beneficiary_id, 'amount', p_amount,
            'journal_id', v_res ->> 'journal_id', 'purpose', 'second_chance_free', 'reason', c_reason));
    RETURN v_res;
  EXCEPTION
    WHEN SQLSTATE 'TL001' THEN
      GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
      RETURN public.trivia_ledger_error(SQLERRM, v_detail, p_idempotency_key, 'subsidy');
    WHEN OTHERS THEN
      RETURN public.trivia_ledger_unexpected(SQLSTATE, SQLERRM, p_idempotency_key, 'subsidy');
  END;
END $function$;

-- 7. Admission: redeem only where the entry would otherwise be paid ----------
--    Injected immediately before the paid hold. The award row is claimed
--    inside the same subtransaction as the ledger journal, so both commit
--    together or not at all; a concurrent second use falls back to a paid hold.
DO $admit$
DECLARE
    v_def text := pg_catalog.pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure);
    c_decl constant text := E'    v_free boolean := false;\n';
    c_hold constant text := E'            IF NOT v_free THEN\n                v_res := public.trivia_ledger_hold(';
    v_anchor text;
BEGIN
    IF strpos(v_def, 'trivia_ledger_second_chance_free_entry') > 0 THEN
        RAISE EXCEPTION 'trivia_tournament_admit already carries the Second Chance redemption';
    END IF;
    FOREACH v_anchor IN ARRAY ARRAY[c_decl, c_hold] LOOP
        IF (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 THEN
            RAISE EXCEPTION 'trivia_tournament_admit has moved: anchor not found exactly once: %', v_anchor;
        END IF;
    END LOOP;
    v_def := replace(v_def, c_decl, c_decl || E'    v_second_chance uuid;\n');
    v_def := replace(v_def, c_hold,
           E'            -- Second Chance award (switch: trivia_event_flags.second_chance decides awards).\n'
        || E'            IF NOT v_free AND t.schedule_kind = ''public_nightly''\n'
        || E'               AND public.trivia_second_chance_free_eligible_v1(p_participant_id, t.id) THEN\n'
        || E'                BEGIN\n'
        || E'                    SELECT a.source_tournament_id INTO v_second_chance\n'
        || E'                      FROM public.trivia_second_chance_awards a\n'
        || E'                     WHERE a.user_id = p_participant_id AND a.redeemed_tournament_id IS NULL\n'
        || E'                       AND a.expires_at > pg_catalog.now() AND a.source_tournament_id <> t.id\n'
        || E'                     ORDER BY a.decided_at\n'
        || E'                     LIMIT 1\n'
        || E'                       FOR UPDATE SKIP LOCKED;\n'
        || E'                    IF v_second_chance IS NOT NULL THEN\n'
        || E'                        v_res := public.trivia_ledger_second_chance_free_entry(v_ref, t.id, p_participant_id, v_fee);\n'
        || E'                        IF COALESCE((v_res->>''success'')::boolean, false) IS NOT TRUE THEN\n'
        || E'                            RAISE EXCEPTION USING ERRCODE = ''P0001'', MESSAGE = ''second_chance_free_refused'';\n'
        || E'                        END IF;\n'
        || E'                        UPDATE public.trivia_second_chance_awards\n'
        || E'                           SET redeemed_tournament_id = t.id, redeemed_reference = v_ref,\n'
        || E'                               ledger_journal_id = (v_res->>''journal_id'')::uuid, redeemed_at = pg_catalog.now()\n'
        || E'                         WHERE source_tournament_id = v_second_chance AND redeemed_tournament_id IS NULL;\n'
        || E'                        v_free := true;\n'
        || E'                    END IF;\n'
        || E'                EXCEPTION\n'
        || E'                    WHEN unique_violation THEN\n'
        || E'                        v_free := false;\n'
        || E'                    WHEN raise_exception THEN\n'
        || E'                        IF SQLERRM = ''second_chance_free_refused'' THEN\n'
        || E'                            RETURN jsonb_build_object(''success'', false, ''error'', COALESCE(v_res->>''error'', ''ledger_refused''),\n'
        || E'                                                      ''ledger_detail'', v_res->''detail'');\n'
        || E'                        END IF;\n'
        || E'                        RAISE;\n'
        || E'                END;\n'
        || E'            END IF;\n'
        || c_hold);
    EXECUTE v_def;
END;
$admit$;

-- 8. Schedule step: decide recent awards, isolated so it can never stop scheduling
DO $reconcile$
DECLARE
    v_def text := pg_catalog.pg_get_functiondef('public.trivia_tournament_reconcile_schedule(bigint,uuid,integer)'::regprocedure);
    c_decl constant text := E'    v_second_created integer := 0;\n';
    c_ret  constant text := E'    RETURN jsonb_build_object(\n        ''local_today'', v_today,\n';
    c_tail constant text := E'        ''second_daily_created'', v_second_created);\n';
    v_anchor text;
BEGIN
    IF strpos(v_def, 'trivia_second_chance_decide_recent_v1') > 0 THEN
        RAISE EXCEPTION 'trivia_tournament_reconcile_schedule already decides Second Chance awards';
    END IF;
    FOREACH v_anchor IN ARRAY ARRAY[c_decl, c_ret, c_tail] LOOP
        IF (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 THEN
            RAISE EXCEPTION 'trivia_tournament_reconcile_schedule has moved: anchor not found exactly once: %', v_anchor;
        END IF;
    END LOOP;
    v_def := replace(v_def, c_decl, c_decl || E'    v_second_chance jsonb;\n');
    v_def := replace(v_def, c_ret,
           E'    -- Second Chance awards: a failure here is reported, never raised.\n'
        || E'    BEGIN\n'
        || E'        v_second_chance := public.trivia_second_chance_decide_recent_v1();\n'
        || E'    EXCEPTION WHEN OTHERS THEN\n'
        || E'        v_second_chance := jsonb_build_object(''error'', SQLSTATE);\n'
        || E'    END;\n\n'
        || c_ret);
    v_def := replace(v_def, c_tail,
           E'        ''second_daily_created'', v_second_created,\n'
        || E'        ''second_chance'', v_second_chance);\n');
    EXECUTE v_def;
END;
$reconcile$;

-- 9. Read model for the tournament page ------------------------------------
CREATE FUNCTION public.trivia_tournament_second_chance_v1(p_tournament_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    t public.trivia_tournaments%ROWTYPE;
    v_enabled boolean := public.trivia_event_flag_enabled('second_chance');
    v_award jsonb;
    v_held jsonb;
    v_me record;
    v_total integer;
BEGIN
    SELECT * INTO t FROM public.trivia_tournaments
     WHERE id = p_tournament_id AND schedule_kind = 'public_nightly';
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
    END IF;
    IF p_user_id IS NOT NULL THEN
        SELECT jsonb_build_object('sourceTournamentId', a.source_tournament_id,
                                  'sourceLocalDate', src.scheduled_local_date,
                                  'expiresAt', a.expires_at)
          INTO v_held
          FROM public.trivia_second_chance_awards a
          JOIN public.trivia_tournaments src ON src.id = a.source_tournament_id
         WHERE a.user_id = p_user_id AND a.redeemed_tournament_id IS NULL AND a.expires_at > now()
         ORDER BY a.decided_at LIMIT 1;
    END IF;
    IF NOT v_enabled AND v_held IS NULL THEN
        RETURN jsonb_build_object('success', true, 'enabled', false);
    END IF;
    SELECT jsonb_build_object('decided', true, 'winnerName', e.display_name,
                              'correct', a.correct_count, 'candidates', a.candidates,
                              'viewerWon', a.user_id IS NOT DISTINCT FROM p_user_id)
      INTO v_award
      FROM public.trivia_second_chance_awards a
      JOIN public.trivia_tournament_entrants e ON e.id = a.entrant_id
     WHERE a.source_tournament_id = t.id;
    SELECT count(*) INTO v_total FROM public.trivia_second_chance_candidates_v1(t.id);
    IF p_user_id IS NOT NULL THEN
        SELECT c.rank, c.correct_count, c.eliminated_round INTO v_me
          FROM public.trivia_second_chance_candidates_v1(t.id) c WHERE c.user_id = p_user_id;
    END IF;
    RETURN jsonb_build_object(
        'success', true,
        'enabled', v_enabled,
        'state', t.lifecycle_state,
        'candidates', v_total,
        'standing', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('rank', c.rank, 'displayName', c.display_name,
                                                'round', c.eliminated_round, 'correct', c.correct_count)
                             ORDER BY c.rank)
              FROM public.trivia_second_chance_candidates_v1(t.id) c WHERE c.rank <= 5), '[]'::jsonb),
        'award', COALESCE(v_award, jsonb_build_object('decided', false)),
        'viewer', CASE WHEN p_user_id IS NULL THEN NULL ELSE jsonb_build_object(
            'inStanding', v_me.rank IS NOT NULL,
            'rank', v_me.rank,
            'correct', v_me.correct_count,
            'round', v_me.eliminated_round,
            'freeEntryHeld', v_held) END);
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_second_chance_candidates_v1(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_second_chance_decide_v1(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_second_chance_decide_recent_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_second_chance_free_eligible_v1(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_ledger_second_chance_free_entry(text, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_tournament_second_chance_v1(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_second_chance_v1(uuid, uuid) TO service_role;

-- 10. Hardening for the second daily start (root cause of a silent no-op) ----
--     The 1 PM CT switch could be turned on while the per-slot unique index
--     (20261203070312) was missing; every scheduler tick would then insert the
--     1 PM instance into ON CONFLICT DO NOTHING and create nothing, silently.
--     The setter now refuses that state instead of accepting a switch that
--     cannot work.
DO $flagset$
DECLARE
    v_def text := pg_catalog.pg_get_functiondef('public.trivia_event_flag_set(text,boolean,text)'::regprocedure);
    c_update constant text := E'    UPDATE public.trivia_event_flags\n';
BEGIN
    IF strpos(v_def, 'slot_index_missing') > 0 THEN
        RAISE EXCEPTION 'trivia_event_flag_set already refuses the missing slot index';
    END IF;
    IF (length(v_def) - length(replace(v_def, c_update, ''))) / length(c_update) <> 1 THEN
        RAISE EXCEPTION 'trivia_event_flag_set has moved: anchor not found exactly once';
    END IF;
    v_def := replace(v_def, c_update,
           E'    IF p_key = ''second_daily_start'' AND p_enabled\n'
        || E'       AND pg_catalog.to_regclass(''public.trivia_tournaments_v2_public_nightly_slot_uidx'') IS NULL THEN\n'
        || E'        RETURN jsonb_build_object(''success'', false, ''error'', ''slot_index_missing'');\n'
        || E'    END IF;\n'
        || c_update);
    EXECUTE v_def;
END;
$flagset$;

-- 11. Post-apply assertions --------------------------------------------------
DO $assert$
DECLARE
    v_admit text := pg_catalog.pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure);
    v_rec text := pg_catalog.pg_get_functiondef('public.trivia_tournament_reconcile_schedule(bigint,uuid,integer)'::regprocedure);
BEGIN
    IF public.trivia_event_flag_enabled('second_chance') THEN
        RAISE EXCEPTION 'post-apply assertion failed: second_chance must install OFF';
    END IF;
    IF strpos(v_admit, 'trivia_ledger_second_chance_free_entry') = 0
       OR strpos(v_admit, 'trivia_ledger_first_nightly_free_entry') = 0
       OR strpos(v_admit, 'trivia_ledger_hold(') = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: admit lost a funding path';
    END IF;
    IF strpos(v_rec, 'trivia_second_chance_decide_recent_v1') = 0
       OR strpos(v_rec, 'time ''20:00''') = 0
       OR strpos(v_rec, '''nightly:'' || c_tz') = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: reconcile lost the 20:00 nightly or the award step';
    END IF;
    IF strpos(pg_catalog.pg_get_functiondef('public.trivia_event_flag_set(text,boolean,text)'::regprocedure),
              'slot_index_missing') = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: the flag setter does not refuse a missing slot index';
    END IF;
    IF (public.trivia_second_chance_decide_recent_v1() ->> 'enabled')::boolean THEN
        RAISE EXCEPTION 'post-apply assertion failed: the award step ran while switched off';
    END IF;
END;
$assert$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- TURN ON (owner decision):
--   SELECT public.trivia_event_flag_set('second_chance', true, '<who enabled it and why>');
-- TURN OFF (no new awards; decided awards stay redeemable until they expire):
--   SELECT public.trivia_event_flag_set('second_chance', false, '<why>');
--
-- ROLLBACK (Tier 3, only while no award has been redeemed):
--   Re-install the previous trivia_tournament_admit and
--   trivia_tournament_reconcile_schedule definitions (remove the two injected
--   blocks and declarations), then:
--   DROP FUNCTION public.trivia_tournament_second_chance_v1(uuid, uuid);
--   DROP FUNCTION public.trivia_ledger_second_chance_free_entry(text, uuid, uuid, integer);
--   DROP FUNCTION public.trivia_second_chance_free_eligible_v1(uuid, uuid);
--   DROP FUNCTION public.trivia_second_chance_decide_recent_v1();
--   DROP FUNCTION public.trivia_second_chance_decide_v1(uuid);
--   DROP FUNCTION public.trivia_second_chance_candidates_v1(uuid);
--   DROP TABLE public.trivia_second_chance_awards;
--   DELETE FROM public.trivia_event_flags WHERE key = 'second_chance';
