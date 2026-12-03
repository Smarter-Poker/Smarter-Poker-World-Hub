-- ═══════════════════════════════════════════════════════════════════════
-- 20261203065726_trivia_nightly_streak_reward_and_standing_entry.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (Lane B, owner direction 2026-12-02)
-- AFFECTS:     new tables public.trivia_nightly_entry_programs,
--              public.trivia_nightly_streak_grants,
--              public.trivia_nightly_standing_entries,
--              public.trivia_nightly_standing_entry_runs;
--              new functions public.trivia_nightly_program_enabled,
--              public.trivia_nightly_streak_v1,
--              public.trivia_nightly_streak_free_eligible_v1,
--              public.trivia_ledger_nightly_streak_free_entry,
--              public.trivia_tournament_nightly_programs_v1,
--              public.trivia_tournament_nightly_standing_entry_v1,
--              public.trivia_nightly_standing_entry_run_v1;
--              functions public.trivia_tournament_admit and
--              public.trivia_tournament_scheduler_tick (both patched in place).
-- IRREVERSIBLE: no (both programs ship DISABLED; see ROLLBACK)
--
-- WHY:
--   Owner direction 2026-12-02: (1) playing the 8 PM CT Nightly seven nights
--   in a row earns a free entry; (2) a player may opt in to be entered every
--   night for seven nights. Both ship behind server switches that default OFF.
--
-- HOW:
--   * Streak (server rule = client rule in src/lib/trivia/nightlyStreak.mjs): a
--     night counts when the player holds an entry in that local date's public
--     Nightly. A cancelled event or a refunded entry neither counts nor breaks
--     the streak. When the nights in a row BEFORE an event are a positive
--     multiple of 7, that event's entry is funded by the Mint-backed Trivia
--     treasury, exactly like Your First Nightly Is Free (same ledger shape,
--     purpose nightly_streak_free). One grant per (player, streak start,
--     streak length): enforced by a primary key, so it cannot be granted twice.
--     First-free takes precedence; a streak grant is only tried when the entry
--     would otherwise be paid.
--   * Standing entry: the player agrees to a server-written consent text that
--     names the seven local dates and the per-night price. On every tick of the
--     existing Open Claw nightly scheduler, while the switch is on, each open public 8 PM Nightly inside an active
--     agreement is entered through public.trivia_tournament_enter (the same
--     RPC the Enter button uses). The entry is idempotent per (event, player),
--     and one run row per (agreement, event) is written, so a night is never
--     charged twice. A price that differs from the agreed price, short
--     diamonds or a full field skip that night and notify the player.
--
-- EXPOSURE (treasury, while the streak switch is on):
--   At most one free entry per player per seven consecutive nights, i.e. at
--   most entry_fee / 7 Diamonds per streaking player per night. At today's
--   100 Diamond entry and the observed 30 to 70 humans per Nightly, the worst
--   case is every human on a streak: 70 x 100 / 7 = 1,000 Diamonds per night.
--   Standing entry spends the player's own diamonds only (no treasury cost).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)') IS NULL
       OR to_regprocedure('public.trivia_tournament_enter(uuid,uuid,text)') IS NULL
       OR to_regprocedure('public.trivia_ledger_entry_settlement(text,uuid,uuid,bigint)') IS NULL
       OR to_regprocedure('public.trivia_ledger_treasury_guard(bigint)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: tournament entry or ledger functions missing';
    END IF;
    IF to_regclass('public.trivia_nightly_entry_programs') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_nightly_entry_programs already exists';
    END IF;
END $$;

-- ── Switches ────────────────────────────────────────────────────────────
CREATE TABLE public.trivia_nightly_entry_programs (
    key        text PRIMARY KEY CHECK (key IN ('streak_reward', 'standing_entry')),
    enabled    boolean     NOT NULL DEFAULT false,
    reason     text        NOT NULL CHECK (length(btrim(reason)) >= 8),
    updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.trivia_nightly_entry_programs IS
    'Server switches for the Nightly streak reward and standing entry. Both ship disabled.';
ALTER TABLE public.trivia_nightly_entry_programs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_nightly_entry_programs FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO public.trivia_nightly_entry_programs (key, enabled, reason) VALUES
    ('streak_reward', false, 'installed off; the owner decides enabling'),
    ('standing_entry', false, 'installed off; the owner decides enabling');

CREATE FUNCTION public.trivia_nightly_program_enabled(p_key text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
    SELECT COALESCE((SELECT p.enabled FROM public.trivia_nightly_entry_programs p WHERE p.key = p_key), false)
$function$;

-- ── Streak ──────────────────────────────────────────────────────────────
CREATE FUNCTION public.trivia_nightly_streak_v1(p_user_id uuid, p_through_local_date date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    v_played date[];
    v_voided date[];
    v_cursor date;
    v_nights integer := 0;
    v_start date;
BEGIN
    IF p_user_id IS NULL OR p_through_local_date IS NULL THEN
        RETURN jsonb_build_object('nights', 0, 'startLocalDate', NULL, 'throughLocalDate', p_through_local_date);
    END IF;
    SELECT COALESCE(array_agg(DISTINCT t.scheduled_local_date)
                        FILTER (WHERE t.lifecycle_state <> 'cancelled' AND e.entry_state = 'entered'), '{}'),
           COALESCE(array_agg(DISTINCT t.scheduled_local_date)
                        FILTER (WHERE t.lifecycle_state = 'cancelled' OR e.entry_state = 'refunded'), '{}')
      INTO v_played, v_voided
      FROM public.trivia_tournament_entrants e
      JOIN public.trivia_tournaments t ON t.id = e.tournament_id
     WHERE e.participant_id = p_user_id
       AND e.participant_kind = 'human'
       AND t.schedule_kind = 'public_nightly'
       AND t.scheduled_local_date BETWEEN p_through_local_date - 400 AND p_through_local_date;
    v_cursor := p_through_local_date;
    WHILE v_cursor = ANY (v_played) OR v_cursor = ANY (v_voided) LOOP
        IF v_cursor = ANY (v_played) THEN
            v_nights := v_nights + 1;
            v_start := v_cursor;
        END IF;
        v_cursor := v_cursor - 1;
        EXIT WHEN p_through_local_date - v_cursor > 400;
    END LOOP;
    RETURN jsonb_build_object('nights', v_nights, 'startLocalDate', v_start, 'throughLocalDate', p_through_local_date);
END;
$function$;

CREATE TABLE public.trivia_nightly_streak_grants (
    user_id           uuid        NOT NULL,
    streak_start_date date        NOT NULL,
    streak_nights     integer     NOT NULL CHECK (streak_nights >= 7 AND streak_nights % 7 = 0),
    tournament_id     uuid        NOT NULL REFERENCES public.trivia_tournaments (id),
    entry_reference   text        NOT NULL CHECK (entry_reference ~ '^trivia_tourn_entry_'),
    amount            integer     NOT NULL CHECK (amount > 0),
    ledger_journal_id uuid        NOT NULL,
    granted_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, streak_start_date, streak_nights),
    UNIQUE (user_id, tournament_id)
);
COMMENT ON TABLE public.trivia_nightly_streak_grants IS
    'One treasury-funded Nightly entry per (player, streak start, streak length that is a multiple of 7).';
ALTER TABLE public.trivia_nightly_streak_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_nightly_streak_grants FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.trivia_nightly_streak_free_eligible_v1(p_user_id uuid, p_tournament_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    t public.trivia_tournaments%ROWTYPE;
    v_prior jsonb;
    v_nights integer;
BEGIN
    IF p_user_id IS NULL OR p_tournament_id IS NULL
       OR NOT public.trivia_nightly_program_enabled('streak_reward') THEN
        RETURN false;
    END IF;
    SELECT * INTO t FROM public.trivia_tournaments WHERE id = p_tournament_id;
    IF NOT FOUND OR t.schedule_kind IS DISTINCT FROM 'public_nightly' THEN
        RETURN false;
    END IF;
    IF EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = p_user_id AND COALESCE(pr.is_horse, false)) THEN
        RETURN false;
    END IF;
    v_prior := public.trivia_nightly_streak_v1(p_user_id, t.scheduled_local_date - 1);
    v_nights := (v_prior ->> 'nights')::integer;
    RETURN v_nights >= 7 AND v_nights % 7 = 0
       AND NOT EXISTS (SELECT 1 FROM public.trivia_nightly_streak_grants g
                        WHERE g.user_id = p_user_id
                          AND g.streak_start_date = (v_prior ->> 'startLocalDate')::date
                          AND g.streak_nights = v_nights);
END;
$function$;

-- Same ledger shape as public.trivia_ledger_first_nightly_free_entry.
CREATE FUNCTION public.trivia_ledger_nightly_streak_free_entry(p_idempotency_key text, p_tournament_id uuid,
                                                               p_beneficiary_id uuid, p_amount integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_req jsonb; v_pre jsonb; s public.trivia_settlements%ROWTYPE; v_res jsonb; v_detail text;
  c_reason constant text := 'Nightly streak reward: seven nights in a row earn a free entry, funded by the Mint-backed Trivia treasury';
BEGIN
  v_req := jsonb_build_object('op', 'subsidy', 'subject_type', 'tournament', 'subject_id', p_tournament_id,
                              'beneficiary_id', p_beneficiary_id, 'amount', p_amount,
                              'purpose', 'nightly_streak_free', 'reason', c_reason);
  BEGIN
    v_pre := public.trivia_ledger_begin(p_idempotency_key, 'subsidy', v_req);
    IF v_pre IS NOT NULL THEN RETURN v_pre; END IF;
    IF p_amount IS NULL OR p_amount <= 0 THEN
      PERFORM public.trivia_ledger_raise('invalid_request', jsonb_build_object('amount', p_amount));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_tournaments WHERE id = p_tournament_id AND schedule_kind = 'public_nightly') THEN
      PERFORM public.trivia_ledger_raise('invalid_subject', jsonb_build_object('tournament_id', p_tournament_id));
    END IF;
    IF NOT public.trivia_nightly_streak_free_eligible_v1(p_beneficiary_id, p_tournament_id) THEN
      PERFORM public.trivia_ledger_raise('nightly_streak_free_not_eligible', jsonb_build_object('beneficiary_id', p_beneficiary_id));
    END IF;
    s := public.trivia_ledger_entry_settlement('tournament', p_tournament_id, p_beneficiary_id, p_amount);
    PERFORM public.trivia_ledger_treasury_guard(p_amount);
    v_res := public.trivia_ledger_post(
      jsonb_build_object('idempotency_key', p_idempotency_key, 'operation', 'subsidy', 'request', v_req,
        'source_event', 'tournament.nightly_streak_free_funded', 'source_type', 'tournament', 'source_id', p_tournament_id::text,
        'subject_type', 'tournament', 'subject_id', p_tournament_id, 'settlement_id', s.id, 'rules_version_id', s.rules_version_id,
        'actor_kind', 'human', 'actor_id', p_beneficiary_id, 'funding_source', 'treasury'),
      jsonb_build_array(
        jsonb_build_object('account', 'treasury:trivia', 'amount', -p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'Nightly streak free entry (Mint-backed treasury)'),
        jsonb_build_object('account', s.escrow_account_code, 'amount', p_amount, 'user_id', p_beneficiary_id,
                           'participant_kind', 'human', 'memo', 'Nightly streak free entry held')));
    INSERT INTO public.trivia_settlement_participants (settlement_id, user_id, participant_kind, funding_source,
        entry_amount, hold_journal_id, hold_reference)
    VALUES (s.id, p_beneficiary_id, 'human', 'treasury', p_amount, (v_res ->> 'journal_id')::uuid, p_idempotency_key);
    UPDATE public.trivia_settlements SET held_total = held_total + p_amount, subsidy_total = subsidy_total + p_amount WHERE id = s.id;
    INSERT INTO public.trivia_settlement_events (settlement_id, event, from_state, to_state, detail)
    VALUES (s.id, 'subsidy', s.state, s.state, jsonb_build_object('user_id', p_beneficiary_id, 'amount', p_amount,
            'journal_id', v_res ->> 'journal_id', 'purpose', 'nightly_streak_free', 'reason', c_reason));
    RETURN v_res;
  EXCEPTION
    WHEN SQLSTATE 'TL001' THEN
      GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
      RETURN public.trivia_ledger_error(SQLERRM, v_detail, p_idempotency_key, 'subsidy');
    WHEN OTHERS THEN
      RETURN public.trivia_ledger_unexpected(SQLSTATE, SQLERRM, p_idempotency_key, 'subsidy');
  END;
END $function$;

-- ── Admission: try the streak grant only where the entry would be paid ───
DO $$
DECLARE
    v_def text := pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure);
    c_decl constant text := E'    v_free boolean := false;\n';
    c_hold constant text := E'            IF NOT v_free THEN\n                v_res := public.trivia_ledger_hold(';
    v_anchor text;
BEGIN
    IF strpos(v_def, 'trivia_ledger_nightly_streak_free_entry') > 0 THEN
        RAISE EXCEPTION 'trivia_tournament_admit already carries the streak grant';
    END IF;
    FOREACH v_anchor IN ARRAY ARRAY[c_decl, c_hold] LOOP
        IF (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 THEN
            RAISE EXCEPTION 'trivia_tournament_admit has moved: anchor not found exactly once: %', v_anchor;
        END IF;
    END LOOP;
    v_def := replace(v_def, c_decl, c_decl || E'    v_streak jsonb;\n');
    v_def := replace(v_def, c_hold,
           E'            -- Nightly streak reward (switch: trivia_nightly_entry_programs.streak_reward).\n'
        || E'            IF NOT v_free AND t.schedule_kind = ''public_nightly''\n'
        || E'               AND public.trivia_nightly_streak_free_eligible_v1(p_participant_id, t.id) THEN\n'
        || E'                BEGIN\n'
        || E'                    v_streak := public.trivia_nightly_streak_v1(p_participant_id, t.scheduled_local_date - 1);\n'
        || E'                    v_res := public.trivia_ledger_nightly_streak_free_entry(v_ref, t.id, p_participant_id, v_fee);\n'
        || E'                    IF COALESCE((v_res->>''success'')::boolean, false) IS NOT TRUE THEN\n'
        || E'                        RAISE EXCEPTION USING ERRCODE = ''P0001'', MESSAGE = ''nightly_streak_free_refused'';\n'
        || E'                    END IF;\n'
        || E'                    INSERT INTO public.trivia_nightly_streak_grants\n'
        || E'                        (user_id, streak_start_date, streak_nights, tournament_id, entry_reference, amount, ledger_journal_id)\n'
        || E'                    VALUES (p_participant_id, (v_streak->>''startLocalDate'')::date, (v_streak->>''nights'')::integer,\n'
        || E'                            t.id, v_ref, v_fee, (v_res->>''journal_id'')::uuid);\n'
        || E'                    v_free := true;\n'
        || E'                EXCEPTION\n'
        || E'                    WHEN unique_violation THEN\n'
        || E'                        v_free := false;\n'
        || E'                    WHEN raise_exception THEN\n'
        || E'                        IF SQLERRM = ''nightly_streak_free_refused'' THEN\n'
        || E'                            RETURN jsonb_build_object(''success'', false, ''error'', COALESCE(v_res->>''error'', ''ledger_refused''),\n'
        || E'                                                      ''ledger_detail'', v_res->''detail'');\n'
        || E'                        END IF;\n'
        || E'                        RAISE;\n'
        || E'                END;\n'
        || E'            END IF;\n'
        || c_hold);
    EXECUTE v_def;
END $$;

-- ── Standing entry ──────────────────────────────────────────────────────
CREATE TABLE public.trivia_nightly_standing_entries (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          uuid        NOT NULL,
    first_local_date date        NOT NULL,
    last_local_date  date        NOT NULL,
    nights           integer     NOT NULL CHECK (nights BETWEEN 1 AND 7),
    per_night_cost   integer     NOT NULL CHECK (per_night_cost >= 0),
    consent_version  text        NOT NULL CHECK (consent_version ~ '^nightly-standing-entry/[0-9]+$'),
    consent_text     text        NOT NULL CHECK (length(consent_text) BETWEEN 40 AND 600),
    opted_in_at      timestamptz NOT NULL DEFAULT now(),
    ended_at         timestamptz,
    end_reason       text        CHECK (end_reason IN ('cancelled', 'completed')),
    CHECK (last_local_date = first_local_date + (nights - 1)),
    CHECK ((ended_at IS NULL) = (end_reason IS NULL))
);
CREATE UNIQUE INDEX trivia_nightly_standing_entries_one_active
    ON public.trivia_nightly_standing_entries (user_id) WHERE ended_at IS NULL;
COMMENT ON TABLE public.trivia_nightly_standing_entries IS
    'Opt-in agreements to be entered in the 8 PM CT Nightly for up to seven local dates at an agreed price.';
ALTER TABLE public.trivia_nightly_standing_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_nightly_standing_entries FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.trivia_nightly_standing_entry_runs (
    standing_id   uuid        NOT NULL REFERENCES public.trivia_nightly_standing_entries (id),
    tournament_id uuid        NOT NULL REFERENCES public.trivia_tournaments (id),
    user_id       uuid        NOT NULL,
    local_date    date        NOT NULL,
    outcome       text        NOT NULL CHECK (outcome IN ('entered', 'already_entered', 'insufficient_diamonds',
                                                         'price_changed', 'registration_closed', 'tournament_full',
                                                         'failed')),
    detail        jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (standing_id, tournament_id)
);
ALTER TABLE public.trivia_nightly_standing_entry_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_nightly_standing_entry_runs FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.trivia_nightly_standing_entry_run_v1(p_standing_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    v_now timestamptz := pg_catalog.now();
    v_today date := (pg_catalog.now() AT TIME ZONE 'America/Chicago')::date;
    r record;
    v_res jsonb;
    v_code text;
    v_outcome text;
    v_cost integer;
    v_counts jsonb := '{}'::jsonb;
    v_title text;
    v_message text;
    v_url text;
    v_nid uuid;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' AND session_user <> 'postgres' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF NOT public.trivia_nightly_program_enabled('standing_entry') THEN
        RETURN jsonb_build_object('success', true, 'skipped', 'program_disabled');
    END IF;
    UPDATE public.trivia_nightly_standing_entries
       SET ended_at = v_now, end_reason = 'completed'
     WHERE ended_at IS NULL AND last_local_date < v_today;

    FOR r IN
        SELECT s.id AS standing_id, s.user_id, s.per_night_cost, t.id AS tournament_id, t.name,
               t.scheduled_local_date, COALESCE((t.format_snapshot ->> 'entry_fee')::integer, 0) AS fee
          FROM public.trivia_nightly_standing_entries s
          JOIN public.trivia_tournaments t
            ON t.schedule_kind = 'public_nightly'
           AND t.scheduled_local_time = time '20:00'
           AND t.scheduled_local_date BETWEEN s.first_local_date AND s.last_local_date
           AND t.lifecycle_state IN ('scheduled', 'registration')
           AND v_now >= t.registration_opens_at AND v_now < t.registration_closes_at
         WHERE s.ended_at IS NULL
           AND (p_standing_id IS NULL OR s.id = p_standing_id)
           AND NOT EXISTS (SELECT 1 FROM public.trivia_nightly_standing_entry_runs x
                            WHERE x.standing_id = s.id AND x.tournament_id = t.id)
         ORDER BY t.start_time, s.opted_in_at
         LIMIT 500
    LOOP
        v_res := NULL;
        v_code := NULL;
        BEGIN
            IF r.fee <> r.per_night_cost THEN
                v_outcome := 'price_changed';
            ELSE
                v_res := public.trivia_tournament_enter(r.tournament_id, r.user_id,
                    'standing:' || left(r.standing_id::text, 8) || ':' || r.scheduled_local_date::text);
                v_code := v_res ->> 'error';
                v_outcome := CASE
                    WHEN COALESCE((v_res ->> 'success')::boolean, false) AND COALESCE((v_res ->> 'duplicate')::boolean, false) THEN 'already_entered'
                    WHEN COALESCE((v_res ->> 'success')::boolean, false) THEN 'entered'
                    WHEN v_code IN ('insufficient_funds', 'insufficient_diamonds') THEN 'insufficient_diamonds'
                    WHEN v_code IN ('tournament_full', 'seats_full', 'field_full') THEN 'tournament_full'
                    WHEN v_code IN ('registration_closed', 'registration_not_open') THEN 'registration_closed'
                    WHEN v_code = 'retryable_conflict' THEN NULL
                    ELSE 'failed' END;
            END IF;
            IF v_outcome IS NOT NULL THEN
                INSERT INTO public.trivia_nightly_standing_entry_runs
                    (standing_id, tournament_id, user_id, local_date, outcome, detail)
                VALUES (r.standing_id, r.tournament_id, r.user_id, r.scheduled_local_date, v_outcome,
                        jsonb_build_object('error', v_code, 'fee', r.fee, 'agreed', r.per_night_cost,
                                           'free_entry', COALESCE((v_res ->> 'free_entry')::boolean, false)));
                v_counts := v_counts || jsonb_build_object(v_outcome, COALESCE((v_counts ->> v_outcome)::integer, 0) + 1);
                IF v_outcome IN ('insufficient_diamonds', 'price_changed', 'tournament_full', 'failed') THEN
                    v_url := '/hub/trivia/tournaments?tournamentId=' || r.tournament_id::text;
                    v_title := 'Nightly Auto-Entry Skipped';
                    v_message := CASE v_outcome
                        WHEN 'insufficient_diamonds' THEN pg_catalog.format(
                            'Tonight''s 8 PM CT Nightly needs %s Diamonds and your balance is short, so you were not entered. Top up and enter by 8 PM CT.', r.fee)
                        WHEN 'price_changed' THEN pg_catalog.format(
                            'Tonight''s 8 PM CT Nightly costs %s Diamonds, not the %s you agreed to, so you were not entered automatically.', r.fee, r.per_night_cost)
                        WHEN 'tournament_full' THEN 'Tonight''s 8 PM CT Nightly field is full, so you were not entered.'
                        ELSE 'We could not enter you in tonight''s 8 PM CT Nightly automatically. Open the Nightly to enter.' END;
                    INSERT INTO public.notifications (user_id, type, title, message, action_url, link, data, metadata, read, is_read)
                    VALUES (r.user_id, 'trivia_nightly_auto_entry', v_title, v_message, v_url, v_url,
                            jsonb_build_object('tournament_id', r.tournament_id, 'standing_id', r.standing_id,
                                               'outcome', v_outcome, '_push', 'outbox_rpc'),
                            jsonb_build_object('tournament_id', r.tournament_id, 'standing_id', r.standing_id,
                                               'outcome', v_outcome, '_push', 'outbox_rpc'),
                            false, false)
                    RETURNING id INTO v_nid;
                    IF EXISTS (SELECT 1 FROM public.push_subscriptions ps WHERE ps.user_id = r.user_id AND ps.is_active IS TRUE) THEN
                        INSERT INTO public.push_outbox (recipient_user_id, title, body, url, event, tag, status, related_entity_id)
                        VALUES (r.user_id, v_title, pg_catalog.left(v_message, 500), v_url, 'trivia_nightly_auto_entry',
                                'trivia_nightly_auto_entry:' || r.tournament_id::text || ':' || r.user_id::text, 'pending', v_nid);
                    END IF;
                END IF;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            -- One player's failure never blocks the others; nothing for this pair was written.
            v_counts := v_counts || jsonb_build_object('errors', COALESCE((v_counts ->> 'errors')::integer, 0) + 1);
        END;
    END LOOP;
    RETURN jsonb_build_object('success', true, 'counts', v_counts);
END;
$function$;

CREATE FUNCTION public.trivia_tournament_nightly_programs_v1(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    v_now timestamptz := pg_catalog.now();
    v_today date := (pg_catalog.now() AT TIME ZONE 'America/Chicago')::date;
    t public.trivia_tournaments%ROWTYPE;
    s public.trivia_nightly_standing_entries%ROWTYPE;
    v_streak jsonb;
    v_prior jsonb;
    v_nights integer;
    v_today_played boolean;
    v_fee integer;
    v_runs jsonb := '[]'::jsonb;
BEGIN
    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'authentication_required');
    END IF;
    SELECT * INTO t FROM public.trivia_tournaments
     WHERE schedule_kind = 'public_nightly' AND scheduled_local_time = time '20:00'
       AND lifecycle_state IN ('scheduled', 'registration', 'held', 'live')
       AND end_time > v_now
     ORDER BY start_time LIMIT 1;
    v_streak := public.trivia_nightly_streak_v1(p_user_id, v_today);
    v_today_played := EXISTS (SELECT 1 FROM public.trivia_tournament_entrants e
                                JOIN public.trivia_tournaments x ON x.id = e.tournament_id
                               WHERE e.participant_id = p_user_id AND e.entry_state = 'entered'
                                 AND x.schedule_kind = 'public_nightly' AND x.lifecycle_state <> 'cancelled'
                                 AND x.scheduled_local_date = v_today);
    v_prior := public.trivia_nightly_streak_v1(p_user_id, COALESCE(t.scheduled_local_date, v_today) - 1);
    v_nights := (v_prior ->> 'nights')::integer;
    v_fee := COALESCE((t.format_snapshot ->> 'entry_fee')::integer, 0);
    SELECT * INTO s FROM public.trivia_nightly_standing_entries
     WHERE user_id = p_user_id AND ended_at IS NULL AND last_local_date >= v_today;
    IF s.id IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object('localDate', r.local_date, 'tournamentId', r.tournament_id,
                                                     'outcome', r.outcome, 'at', r.created_at) ORDER BY r.local_date), '[]')
          INTO v_runs FROM public.trivia_nightly_standing_entry_runs r WHERE r.standing_id = s.id;
    END IF;
    RETURN jsonb_build_object(
        'success', true,
        'nextTournamentId', t.id,
        'nextLocalDate', t.scheduled_local_date,
        'streak', jsonb_build_object(
            'goal', 7,
            'nights', (v_streak ->> 'nights')::integer,
            'playedToday', v_today_played,
            'rewardEnabled', public.trivia_nightly_program_enabled('streak_reward'),
            'freeNext', t.id IS NOT NULL AND public.trivia_nightly_streak_free_eligible_v1(p_user_id, t.id),
            'nightsTowardFree', CASE WHEN v_nights > 0 AND v_nights % 7 = 0 THEN 7 ELSE v_nights % 7 END),
        'standing', jsonb_build_object(
            'enabled', public.trivia_nightly_program_enabled('standing_entry'),
            'active', s.id IS NOT NULL,
            'firstLocalDate', s.first_local_date,
            'lastLocalDate', s.last_local_date,
            'nights', s.nights,
            'perNightCost', COALESCE(s.per_night_cost, v_fee),
            'consentText', s.consent_text,
            'runs', v_runs,
            'offerCost', CASE WHEN t.id IS NOT NULL THEN v_fee END));
END;
$function$;

CREATE FUNCTION public.trivia_tournament_nightly_standing_entry_v1(p_user_id uuid, p_op text, p_expected_cost integer DEFAULT NULL,
                                                        p_consent_version text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
    v_now timestamptz := pg_catalog.now();
    v_today date := (pg_catalog.now() AT TIME ZONE 'America/Chicago')::date;
    t public.trivia_tournaments%ROWTYPE;
    v_fee integer;
    v_id uuid;
    v_text text;
    c_version constant text := 'nightly-standing-entry/1';
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' AND session_user <> 'postgres' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'authentication_required');
    END IF;
    IF p_op = 'cancel' THEN
        UPDATE public.trivia_nightly_standing_entries
           SET ended_at = v_now, end_reason = 'cancelled'
         WHERE user_id = p_user_id AND ended_at IS NULL;
        RETURN public.trivia_tournament_nightly_programs_v1(p_user_id);
    END IF;
    IF p_op IS DISTINCT FROM 'opt_in' THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
    END IF;
    IF NOT public.trivia_nightly_program_enabled('standing_entry') THEN
        RETURN jsonb_build_object('success', false, 'error', 'program_disabled');
    END IF;
    IF p_consent_version IS DISTINCT FROM c_version THEN
        RETURN jsonb_build_object('success', false, 'error', 'consent_required', 'consentVersion', c_version);
    END IF;
    IF EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = p_user_id AND COALESCE(pr.is_horse, false)) THEN
        RETURN jsonb_build_object('success', false, 'error', 'horses_enter_through_population');
    END IF;
    UPDATE public.trivia_nightly_standing_entries
       SET ended_at = v_now, end_reason = 'completed'
     WHERE user_id = p_user_id AND ended_at IS NULL AND last_local_date < v_today;
    IF EXISTS (SELECT 1 FROM public.trivia_nightly_standing_entries WHERE user_id = p_user_id AND ended_at IS NULL) THEN
        RETURN public.trivia_tournament_nightly_programs_v1(p_user_id) || jsonb_build_object('duplicate', true);
    END IF;
    SELECT * INTO t FROM public.trivia_tournaments
     WHERE schedule_kind = 'public_nightly' AND scheduled_local_time = time '20:00'
       AND lifecycle_state IN ('scheduled', 'registration') AND v_now < registration_closes_at
     ORDER BY start_time LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
    END IF;
    v_fee := COALESCE((t.format_snapshot ->> 'entry_fee')::integer, 0);
    IF p_expected_cost IS DISTINCT FROM v_fee THEN
        RETURN jsonb_build_object('success', false, 'error', 'price_changed', 'perNightCost', v_fee);
    END IF;
    v_text := pg_catalog.format(
        'Auto-enter the 8 PM CT Nightly Trivia Tournament for 7 nights, %s through %s. Each entry is charged %s Diamonds from your balance when registration opens. Cancel any time; nights already entered stay entered.',
        to_char(t.scheduled_local_date, 'Mon FMDD'), to_char(t.scheduled_local_date + 6, 'Mon FMDD'), v_fee);
    INSERT INTO public.trivia_nightly_standing_entries
        (user_id, first_local_date, last_local_date, nights, per_night_cost, consent_version, consent_text)
    VALUES (p_user_id, t.scheduled_local_date, t.scheduled_local_date + 6, 7, v_fee, c_version, v_text)
    RETURNING id INTO v_id;
    PERFORM public.trivia_nightly_standing_entry_run_v1(v_id);
    RETURN public.trivia_tournament_nightly_programs_v1(p_user_id);
EXCEPTION WHEN unique_violation THEN
    RETURN public.trivia_tournament_nightly_programs_v1(p_user_id) || jsonb_build_object('duplicate', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_nightly_program_enabled(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_nightly_streak_v1(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_nightly_streak_free_eligible_v1(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_ledger_nightly_streak_free_entry(text, uuid, uuid, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.trivia_tournament_nightly_programs_v1(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_tournament_nightly_standing_entry_v1(uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_nightly_standing_entry_run_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_nightly_programs_v1(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_nightly_standing_entry_v1(uuid, text, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_standing_entry_run_v1(uuid) TO service_role;

-- Standing entry runs inside the EXISTING Open Claw nightly scheduler tick
-- (CLAUDE.md section 11: no new pg_cron or other schedule). It is patched in
-- place after the schedule reconcile step, in its own exception block, and is a
-- single switch read while standing_entry is off.
DO $$
DECLARE
    v_def text := pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)'::regprocedure);
    c_anchor constant text := E'        v_errors := v_errors || jsonb_build_object(''step'', ''reconcile_schedule'', ''error'', left(SQLERRM, 300));\n    END;\n';
BEGIN
    IF strpos(v_def, 'trivia_nightly_standing_entry_run_v1') > 0 THEN
        RAISE EXCEPTION 'trivia_tournament_scheduler_tick already runs standing entry';
    END IF;
    IF (length(v_def) - length(replace(v_def, c_anchor, ''))) / length(c_anchor) <> 1 THEN
        RAISE EXCEPTION 'trivia_tournament_scheduler_tick has moved: reconcile anchor not found exactly once';
    END IF;
    v_def := replace(v_def, c_anchor, c_anchor
        || E'\n    -- Nightly standing entry (switch: trivia_nightly_entry_programs.standing_entry).\n'
        || E'    BEGIN\n'
        || E'        v_res := public.trivia_nightly_standing_entry_run_v1(NULL);\n'
        || E'        IF COALESCE(v_res->''counts'', ''{}''::jsonb) <> ''{}''::jsonb THEN\n'
        || E'            v_actions := v_actions || jsonb_build_object(''standing_entry'', v_res);\n'
        || E'        END IF;\n'
        || E'    EXCEPTION WHEN OTHERS THEN\n'
        || E'        v_errors := v_errors || jsonb_build_object(''step'', ''standing_entry'', ''error'', left(SQLERRM, 300));\n'
        || E'    END;\n');
    EXECUTE v_def;
END $$;

DO $$
DECLARE
    v_def text := pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure);
BEGIN
    IF strpos(v_def, 'public.trivia_ledger_nightly_streak_free_entry(v_ref, t.id, p_participant_id, v_fee)') = 0
       OR strpos(v_def, 'public.trivia_ledger_first_nightly_free_entry(v_ref, t.id, p_participant_id, v_fee)') = 0
       OR strpos(v_def, 'public.trivia_ledger_first_nightly_free_entry') > strpos(v_def, 'public.trivia_ledger_nightly_streak_free_entry') THEN
        RAISE EXCEPTION 'post-apply failed: admission must try first-free, then the streak grant, then the paid hold';
    END IF;
    IF strpos(pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)'::regprocedure),
              'public.trivia_nightly_standing_entry_run_v1(NULL)') = 0 THEN
        RAISE EXCEPTION 'post-apply failed: the scheduler tick does not run standing entry';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_nightly_entry_programs WHERE enabled) THEN
        RAISE EXCEPTION 'post-apply failed: both programs must ship disabled';
    END IF;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ENABLE (owner decision; nothing changes for players until then)
-- ═══════════════════════════════════════════════════════════════════════
-- UPDATE public.trivia_nightly_entry_programs SET enabled = true, updated_at = now(),
--        reason = '<who enabled it and why>' WHERE key IN ('streak_reward' | 'standing_entry');
--
-- ROLLBACK: set enabled = false (immediate). The admission patch is inert while
-- streak_reward is off, and the tick step returns at once while standing_entry is off.
