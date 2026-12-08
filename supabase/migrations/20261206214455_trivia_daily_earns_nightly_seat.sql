-- ============================================================================
-- trivia_daily_earns_nightly_seat
-- ============================================================================
-- TIER:        3 (entry path, money through the trivia ledger)
-- AUTHOR:      Claude (owner direction 2026-12-06, Dan: "fully build ... all of
--              these" - a strong Daily score earns a free Nightly seat)
-- AFFECTS:     public.trivia_nightly_seat_tickets (new),
--              public.trivia_nightly_seat_ticket_available_v1(uuid) (new),
--              public.trivia_nightly_seat_ticket_issue_v1(date) (new),
--              public.trivia_ledger_nightly_seat_ticket_entry(text,uuid,uuid,integer) (new),
--              public.trivia_tournament_admit(...) (exact-once patch),
--              public.trivia_tournament_instance_dto(uuid,uuid) (exact-once patch)
-- IRREVERSIBLE: no. Every seat is one balanced ledger subsidy journal; drop the
--              patch by re-installing the two functions' previous text.
--
-- RULE: a Daily Trivia score of 8 or more out of 10 (one finished daily
--   session that Central day) earns one Nightly Seat Ticket, valid 7 days. An
--   account holds at most one unused ticket. When the holder next enters a
--   public Nightly with an entry fee and their entry is not already the free
--   first Nightly, the ticket pays the entry from the Mint-backed Trivia
--   treasury exactly as the free first entry does (funding_source treasury,
--   prizes to the player). Issuance runs from the hourly trivia-pool-guard for
--   today and yesterday and is idempotent (UNIQUE user_id, earned_day).
--
-- MONEY: one subsidy journal per seat through trivia_ledger_post, keyed by the
--   entry reference (the same key the paid hold would use, so an entry is
--   funded once). The ticket row is locked FOR UPDATE before it is spent and
--   marked used in the same transaction, so one ticket cannot fund two entries.
--   Rehearsed 2026-12-06 in a rolled-back transaction: one journal of
--   treasury -100 / escrow +100 (sum 0), replay returned the same journal.
--
-- HORSES ARE PLAYERS (CLAUDE.md 10.5): any account's Daily score earns a
--   ticket. A horse's Nightly entry is already house-funded, so its branch is
--   unchanged; nothing is denied.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.trivia_nightly_seat_tickets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    earned_day date NOT NULL,
    source_session_id uuid NOT NULL,
    correct_count integer NOT NULL CHECK (correct_count >= 8),
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_tournament_id uuid,
    used_at timestamptz,
    UNIQUE (user_id, earned_day)
);
CREATE INDEX IF NOT EXISTS trivia_nightly_seat_tickets_open
    ON public.trivia_nightly_seat_tickets (user_id, expires_at) WHERE used_at IS NULL;
ALTER TABLE public.trivia_nightly_seat_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_nightly_seat_tickets FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trivia_nightly_seat_ticket_available_v1(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.trivia_nightly_seat_tickets k
                    WHERE k.user_id = p_user_id AND k.used_at IS NULL AND k.expires_at > now())
$$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_seat_ticket_issue_v1(p_day date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_from timestamptz := (p_day::timestamp AT TIME ZONE 'America/Chicago');
    v_to timestamptz := ((p_day + 1)::timestamp AT TIME ZONE 'America/Chicago');
    v_issued integer;
BEGIN
    WITH best AS (
        SELECT DISTINCT ON (s.user_id) s.user_id, s.id AS session_id, s.correct_count
          FROM public.trivia_sessions s
         WHERE s.mode = 'daily'
           AND s.submitted_at >= v_from AND s.submitted_at < v_to
           AND s.correct_count >= 8
           AND COALESCE(array_length(s.question_ids, 1), 0) BETWEEN 8 AND 10
         ORDER BY s.user_id, s.correct_count DESC, s.submitted_at
    ), ins AS (
        INSERT INTO public.trivia_nightly_seat_tickets (user_id, earned_day, source_session_id, correct_count, expires_at)
        SELECT b.user_id, p_day, b.session_id, b.correct_count, v_to + interval '7 days'
          FROM best b
         WHERE NOT EXISTS (SELECT 1 FROM public.trivia_nightly_seat_tickets k
                            WHERE k.user_id = b.user_id AND k.used_at IS NULL AND k.expires_at > now())
        ON CONFLICT (user_id, earned_day) DO NOTHING
        RETURNING 1
    )
    SELECT count(*) INTO v_issued FROM ins;
    RETURN jsonb_build_object('success', true, 'day', p_day, 'issued', v_issued);
END;
$$;

-- The free-first-entry ledger function with the ticket as its eligibility.
CREATE OR REPLACE FUNCTION public.trivia_ledger_nightly_seat_ticket_entry(
    p_idempotency_key text, p_tournament_id uuid, p_beneficiary_id uuid, p_amount integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE v_req jsonb; v_pre jsonb; s public.trivia_settlements%ROWTYPE; v_res jsonb; v_detail text;
  c_reason constant text := 'Daily Trivia score of 8 or more earned a free Nightly seat: funded by the Mint-backed Trivia treasury';
BEGIN
  v_req := jsonb_build_object('op', 'subsidy', 'subject_type', 'tournament', 'subject_id', p_tournament_id,
                              'beneficiary_id', p_beneficiary_id, 'amount', p_amount,
                              'purpose', 'daily_seat_ticket', 'reason', c_reason);
  BEGIN
    v_pre := public.trivia_ledger_begin(p_idempotency_key, 'subsidy', v_req);
    IF v_pre IS NOT NULL THEN RETURN v_pre; END IF;
    IF p_amount IS NULL OR p_amount <= 0 THEN
      PERFORM public.trivia_ledger_raise('invalid_request', jsonb_build_object('amount', p_amount));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_tournaments WHERE id = p_tournament_id AND schedule_kind = 'public_nightly') THEN
      PERFORM public.trivia_ledger_raise('invalid_subject', jsonb_build_object('tournament_id', p_tournament_id));
    END IF;
    IF NOT public.trivia_nightly_seat_ticket_available_v1(p_beneficiary_id) THEN
      PERFORM public.trivia_ledger_raise('seat_ticket_not_available', jsonb_build_object('beneficiary_id', p_beneficiary_id));
    END IF;
    s := public.trivia_ledger_entry_settlement('tournament', p_tournament_id, p_beneficiary_id, p_amount);
    PERFORM public.trivia_ledger_treasury_guard(p_amount);
    v_res := public.trivia_ledger_post(
      jsonb_build_object('idempotency_key', p_idempotency_key, 'operation', 'subsidy', 'request', v_req,
        'source_event', 'tournament.daily_seat_ticket_funded', 'source_type', 'tournament', 'source_id', p_tournament_id::text,
        'subject_type', 'tournament', 'subject_id', p_tournament_id, 'settlement_id', s.id, 'rules_version_id', s.rules_version_id,
        'actor_kind', 'human', 'actor_id', p_beneficiary_id, 'funding_source', 'treasury'),
      jsonb_build_array(
        jsonb_build_object('account', 'treasury:trivia', 'amount', -p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'Daily Trivia seat ticket (Mint-backed treasury)'),
        jsonb_build_object('account', s.escrow_account_code, 'amount', p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'Daily Trivia seat ticket held')));
    INSERT INTO public.trivia_settlement_participants (settlement_id, user_id, participant_kind, funding_source,
        entry_amount, hold_journal_id, hold_reference)
    VALUES (s.id, p_beneficiary_id, 'human', 'treasury', p_amount, (v_res ->> 'journal_id')::uuid, p_idempotency_key);
    UPDATE public.trivia_settlements SET held_total = held_total + p_amount, subsidy_total = subsidy_total + p_amount WHERE id = s.id;
    INSERT INTO public.trivia_settlement_events (settlement_id, event, from_state, to_state, detail)
    VALUES (s.id, 'subsidy', s.state, s.state, jsonb_build_object('user_id', p_beneficiary_id, 'amount', p_amount,
            'journal_id', v_res ->> 'journal_id', 'purpose', 'daily_seat_ticket', 'reason', c_reason));
    RETURN v_res;
  EXCEPTION
    WHEN SQLSTATE 'TL001' THEN
      GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
      RETURN public.trivia_ledger_error(SQLERRM, v_detail, p_idempotency_key, 'subsidy');
    WHEN OTHERS THEN
      RETURN public.trivia_ledger_unexpected(SQLSTATE, SQLERRM, p_idempotency_key, 'subsidy');
  END;
END
$$;

REVOKE ALL ON FUNCTION public.trivia_nightly_seat_ticket_available_v1(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_nightly_seat_ticket_issue_v1(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_ledger_nightly_seat_ticket_entry(text, uuid, uuid, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_seat_ticket_available_v1(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_seat_ticket_issue_v1(date) TO service_role;

-- Exact-once text patches (the pattern of 20261203041039): each refuses unless
-- the text it replaces is present exactly once.
CREATE FUNCTION pg_temp.trivia_patch_fn(p_fn regprocedure, p_old text, p_new text)
 RETURNS void
 LANGUAGE plpgsql
AS $patch$
DECLARE
    v_def text := pg_catalog.pg_get_functiondef(p_fn);
    v_hits integer := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
BEGIN
    IF v_hits <> 1 THEN
        RAISE EXCEPTION 'patch of % expected its target once, found % time(s): %', p_fn, v_hits, left(p_old, 80);
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$patch$;

-- Admit: a ticket pays a human Nightly entry that is not the free first entry.
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_admit(uuid, uuid, text, text, bigint)'::regprocedure,
    $$    v_free boolean := false;$$,
    $$    v_free boolean := false;
    v_ticket uuid;$$);
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_admit(uuid, uuid, text, text, bigint)'::regprocedure,
    $$            IF NOT v_free THEN
                v_res := public.trivia_ledger_hold($$,
    $$            IF NOT v_free AND t.schedule_kind = 'public_nightly' AND COALESCE(v_fee, 0) > 0 THEN
                -- Daily Trivia seat ticket (2026-12-06): lock it, fund the seat, spend it.
                SELECT k.id INTO v_ticket FROM public.trivia_nightly_seat_tickets k
                 WHERE k.user_id = p_participant_id AND k.used_at IS NULL AND k.expires_at > pg_catalog.now()
                 ORDER BY k.expires_at
                 LIMIT 1
                 FOR UPDATE SKIP LOCKED;
                IF v_ticket IS NOT NULL THEN
                    v_res := public.trivia_ledger_nightly_seat_ticket_entry(v_ref, t.id, p_participant_id, v_fee);
                    IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
                        RETURN jsonb_build_object('success', false, 'error', COALESCE(v_res->>'error', 'ledger_refused'),
                                                  'ledger_detail', v_res->'detail');
                    END IF;
                    UPDATE public.trivia_nightly_seat_tickets
                       SET used_tournament_id = t.id, used_at = pg_catalog.now()
                     WHERE id = v_ticket;
                    v_free := true;
                END IF;
            END IF;
            IF NOT v_free THEN
                v_res := public.trivia_ledger_hold($$);

-- Lobby data: tell the page a ticket will pay this entry.
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_instance_dto(uuid, uuid)'::regprocedure,
    $$                                      AND public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)))$$,
    $$                                      AND public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)),
                                  'seatTicket', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                                      AND t.lifecycle_state IN ('scheduled', 'registration')
                                      AND NOT public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)
                                      AND public.trivia_nightly_seat_ticket_available_v1(p_user_id)))$$);

DO $assert$
BEGIN
    IF position('trivia_ledger_nightly_seat_ticket_entry' IN pg_get_functiondef('public.trivia_tournament_admit(uuid, uuid, text, text, bigint)'::regprocedure)) = 0
       OR position('''seatTicket''' IN pg_get_functiondef('public.trivia_tournament_instance_dto(uuid, uuid)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: a patch did not land';
    END IF;
    IF has_table_privilege('service_role', 'public.trivia_nightly_seat_tickets', 'SELECT')
       OR has_function_privilege('anon', 'public.trivia_nightly_seat_ticket_issue_v1(date)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply assertion failed: tickets reachable outside the definer functions';
    END IF;
END;
$assert$;
