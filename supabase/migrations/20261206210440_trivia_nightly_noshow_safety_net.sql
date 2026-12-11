-- ============================================================================
-- trivia_nightly_noshow_safety_net
-- ============================================================================
-- TIER:        3 (new tables, new service-only functions, money through the
--              trivia ledger's own idempotent repair path)
-- AUTHOR:      Claude (owner direction 2026-12-06, Dan: "fully build, fix and
--              enhance all of these"; CLAUDE.md 10.6 money grant)
-- AFFECTS:     public.trivia_tournament_play_attempts (new),
--              public.trivia_nightly_noshow_outcomes (new),
--              public.trivia_tournament_record_play_attempt_v1(uuid,uuid,text,text) (new),
--              public.trivia_nightly_noshow_review_v1(integer) (new)
-- IRREVERSIBLE: no. Every refund is one balanced repair journal that
--              trivia_ledger_reverse can reverse; the tables are additive.
--
-- WHY:
--   1. A Nightly no-show the platform caused looked exactly like a player who
--      stayed away. On 2026-11-28 the only real entrant had the page open from
--      7:45 PM, the page asked the server for the wrong thing at 8:00:09 PM, and
--      the seat was recorded no_show; nothing in the database showed they were
--      there, and the refund waited a day for the owner to notice. On
--      2026-12-04 a player entered at 6:07 PM, never opened Round 1 and lost the
--      entry. Nothing records whether a player tried to play.
--   2. Owner direction: refund the entry automatically when the system caused
--      the no-show, alert the owner the same night, and give an absent player a
--      way back in.
--
-- WHAT:
--   a. trivia_tournament_play_attempts: one row per round-open or round-view
--      request from a player's page (written by /api/trivia/nightly/play), with
--      the server's answer. Service-only; capped per player per event.
--   b. trivia_nightly_noshow_review_v1(days): for settled public Nightlies,
--      every entrant with a no_show seat gets exactly one recorded outcome:
--        system  - the player's page asked to open or view that round inside
--                  its window, yet the seat never opened. The entry value is
--                  returned to the wallet (free entries included: the platform
--                  failed them) and the case is returned as an alert event.
--        absent  - no request inside the window. A paid wallet entry is
--                  returned once per 30 days ("grace"); a free or house-funded
--                  entry returns nothing, because nothing was paid (and paying
--                  diamonds for unplayed free entries would invite farming).
--      Only events settled from 2026-12-07 00:00 UTC (the Dec 6 Nightly on)
--      are reviewed: earlier events have no presence record to judge by, and
--      the Nov 28 case was already made whole by hand.
--      Refunds go through trivia_ledger_repair with the key
--      trivia_nightly_noshow_refund_<tournament>_<participant>, so a repeat
--      can never pay twice, and come from treasury:trivia, which received the
--      event's house prizes (the Nov 28 make-whole precedent). Settled
--      entrant, seat and settlement rows are never edited.
--   c. The hourly trivia-pool-guard calls the review and delivers the system
--      events through the existing operational alert path.
--
-- HORSES ARE PLAYERS (CLAUDE.md 10.5): the review covers every entrant. The
--   outcome follows who funded the entry, not participant_kind: a house-funded
--   seat has nothing to return, exactly as a free human entry.
--
-- FORWARD ROLLBACK: trivia_ledger_reverse each journal in
--   trivia_nightly_noshow_outcomes.ledger_journal_id; drop the two functions
--   and two tables.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.trivia_tournament_play_attempts (
    id bigserial PRIMARY KEY,
    tournament_id uuid NOT NULL,
    participant_id uuid NOT NULL,
    round_number integer,
    play_action text NOT NULL CHECK (play_action IN ('open', 'view')),
    outcome text NOT NULL CHECK (length(outcome) BETWEEN 1 AND 64),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trivia_tournament_play_attempts_lookup
    ON public.trivia_tournament_play_attempts (tournament_id, participant_id, created_at);
ALTER TABLE public.trivia_tournament_play_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trivia_tournament_play_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.trivia_tournament_play_attempts_id_seq FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.trivia_nightly_noshow_outcomes (
    tournament_id uuid NOT NULL,
    participant_id uuid NOT NULL,
    round_number integer NOT NULL,
    cause text NOT NULL CHECK (cause IN ('system', 'absent')),
    funding_source text NOT NULL,
    entry_fee integer NOT NULL,
    action text NOT NULL CHECK (action IN ('refunded', 'grace_refunded', 'none_not_player_funded', 'none_grace_used', 'refund_failed')),
    amount integer NOT NULL DEFAULT 0,
    ledger_journal_id uuid,
    attempts_in_window integer NOT NULL DEFAULT 0,
    detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    decided_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tournament_id, participant_id)
);
CREATE INDEX IF NOT EXISTS trivia_nightly_noshow_outcomes_grace
    ON public.trivia_nightly_noshow_outcomes (participant_id, decided_at) WHERE action = 'grace_refunded';
ALTER TABLE public.trivia_nightly_noshow_outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trivia_nightly_noshow_outcomes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trivia_tournament_record_play_attempt_v1(
    p_tournament_id uuid, p_participant_id uuid, p_play_action text, p_outcome text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_round integer;
BEGIN
    IF p_tournament_id IS NULL OR p_participant_id IS NULL OR p_play_action NOT IN ('open', 'view') THEN
        RETURN false;
    END IF;
    -- A page polls; 200 rows per player per event is far beyond any real night.
    IF (SELECT count(*) FROM public.trivia_tournament_play_attempts a
         WHERE a.tournament_id = p_tournament_id AND a.participant_id = p_participant_id) >= 200 THEN
        RETURN false;
    END IF;
    SELECT t.current_round INTO v_round FROM public.trivia_tournaments t WHERE t.id = p_tournament_id;
    IF NOT FOUND THEN
        RETURN false;
    END IF;
    INSERT INTO public.trivia_tournament_play_attempts (tournament_id, participant_id, round_number, play_action, outcome)
    VALUES (p_tournament_id, p_participant_id, v_round, p_play_action,
            left(COALESCE(NULLIF(btrim(p_outcome), ''), 'unknown'), 64));
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.trivia_tournament_record_play_attempt_v1(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_record_play_attempt_v1(uuid, uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.trivia_nightly_noshow_review_v1(p_days integer DEFAULT 3)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    x record;
    v_attempts integer;
    v_cause text;
    v_action text;
    v_amount integer;
    v_key text;
    v_res jsonb;
    v_journal uuid;
    v_events jsonb := '[]'::jsonb;
    v_reviewed integer := 0;
    v_refunded integer := 0;
BEGIN
    FOR x IN
        SELECT DISTINCT ON (e.tournament_id, e.participant_id)
               e.tournament_id, e.participant_id, e.participant_kind, e.display_name, e.entry_fee,
               e.funding_source, e.refunded_at, s.round_number, r.opens_at, r.deadline_at,
               t.scheduled_local_date
          FROM public.trivia_tournaments t
          JOIN public.trivia_tournament_entrants e ON e.tournament_id = t.id
          JOIN public.trivia_tournament_seats s ON s.tournament_id = t.id AND s.entrant_id = e.id AND s.status = 'no_show'
          JOIN public.trivia_tournament_bracket_rounds r ON r.tournament_id = t.id AND r.round_number = s.round_number
         WHERE t.schedule_kind = 'public_nightly'
           AND t.lifecycle_state = 'settled'
           AND t.settled_at > now() - make_interval(days => GREATEST(1, LEAST(COALESCE(p_days, 3), 30)))
           -- Presence is recorded from this release on; an older event has no
           -- record to judge by (and Nov 28 was already made whole by hand).
           AND t.settled_at >= timestamptz '2026-12-07 00:00:00+00'
           AND NOT EXISTS (SELECT 1 FROM public.trivia_nightly_noshow_outcomes o
                            WHERE o.tournament_id = e.tournament_id AND o.participant_id = e.participant_id)
         ORDER BY e.tournament_id, e.participant_id, s.round_number
    LOOP
        v_reviewed := v_reviewed + 1;
        SELECT count(*) INTO v_attempts
          FROM public.trivia_tournament_play_attempts a
         WHERE a.tournament_id = x.tournament_id AND a.participant_id = x.participant_id
           AND a.created_at BETWEEN x.opens_at - interval '30 seconds' AND x.deadline_at + interval '30 seconds';
        v_cause := CASE WHEN v_attempts > 0 THEN 'system' ELSE 'absent' END;
        v_amount := 0;
        v_journal := NULL;

        IF x.refunded_at IS NOT NULL OR COALESCE(x.entry_fee, 0) <= 0 THEN
            v_action := 'none_not_player_funded';
        ELSIF v_cause = 'system' AND x.funding_source IN ('player_wallet', 'promo_treasury') THEN
            v_action := 'refunded';
        ELSIF v_cause = 'absent' AND x.funding_source = 'player_wallet' THEN
            v_action := CASE WHEN EXISTS (
                    SELECT 1 FROM public.trivia_nightly_noshow_outcomes o
                     WHERE o.participant_id = x.participant_id AND o.action = 'grace_refunded'
                       AND o.decided_at > now() - interval '30 days')
                THEN 'none_grace_used' ELSE 'grace_refunded' END;
        ELSE
            v_action := 'none_not_player_funded';
        END IF;

        IF v_action IN ('refunded', 'grace_refunded') THEN
            v_amount := x.entry_fee;
            v_key := 'trivia_nightly_noshow_refund_' || x.tournament_id::text || '_' || x.participant_id::text;
            v_res := public.trivia_ledger_repair(
                v_key,
                jsonb_build_array(
                    jsonb_build_object('account', 'wallet:' || x.participant_id::text, 'amount', v_amount,
                        'wallet_kind', 'tournament_entry_refund',
                        'wallet_reference', 'trivia_nightly_noshow_' || x.tournament_id::text || '_' || x.participant_id::text,
                        'description', CASE WHEN v_cause = 'system'
                            THEN 'Nightly Trivia entry returned: your round did not open on our side'
                            ELSE 'Nightly Trivia entry returned once: you missed Round ' || x.round_number || ', play another night' END),
                    jsonb_build_object('account', 'treasury:trivia', 'amount', -v_amount,
                        'description', 'Nightly no-show entry returned (' || v_cause || ')')),
                jsonb_build_object(
                    'approved_by', 'CLAUDE.md 10.6 money grant (Dan, 2026-09-02); owner direction 2026-12-06',
                    'reason', CASE WHEN v_cause = 'system'
                        THEN 'Platform-caused no-show: the player requested the round inside its window and the seat never opened'
                        ELSE 'Absent no-show grace: one paid Nightly entry returned per 30 days' END,
                    'evidence', jsonb_build_object('round', x.round_number, 'attempts_in_window', v_attempts,
                                                   'opens_at', x.opens_at, 'deadline_at', x.deadline_at)::text),
                jsonb_build_object('source_type', 'trivia_tournament', 'source_id', x.tournament_id::text));
            IF COALESCE((v_res ->> 'success')::boolean, false) IS TRUE THEN
                v_journal := NULLIF(v_res ->> 'journal_id', '')::uuid;
                v_refunded := v_refunded + 1;
            ELSE
                v_action := 'refund_failed';
                v_amount := 0;
            END IF;
        END IF;

        INSERT INTO public.trivia_nightly_noshow_outcomes
            (tournament_id, participant_id, round_number, cause, funding_source, entry_fee, action, amount,
             ledger_journal_id, attempts_in_window, detail)
        VALUES (x.tournament_id, x.participant_id, x.round_number, v_cause, x.funding_source, COALESCE(x.entry_fee, 0),
                v_action, v_amount, v_journal, v_attempts,
                jsonb_build_object('participant_kind', x.participant_kind,
                                   'ledger', CASE WHEN v_action = 'refund_failed' THEN v_res ELSE NULL END))
        ON CONFLICT (tournament_id, participant_id) DO NOTHING;

        IF v_cause = 'system' OR v_action = 'refund_failed' THEN
            v_events := v_events || jsonb_build_array(jsonb_build_object(
                'event_key', 'trivia_nightly_noshow:' || x.tournament_id::text || ':' || x.participant_id::text,
                'alertname', CASE WHEN v_action = 'refund_failed' THEN 'TriviaNightlyNoShowRefundFailed' ELSE 'TriviaNightlySystemNoShow' END,
                'status', 'firing',
                'severity', 'critical',
                'summary', 'Nightly ' || x.scheduled_local_date || ': ' || x.display_name || ' tried to open Round '
                           || x.round_number || ' (' || v_attempts || ' requests) but the seat never opened. Entry '
                           || CASE v_action WHEN 'refunded' THEN 'returned automatically (' || v_amount || ' Diamonds).'
                                            WHEN 'refund_failed' THEN 'NOT returned: ledger refused.'
                                            ELSE 'not player-funded; nothing to return.' END,
                'tournament_id', x.tournament_id,
                'participant_id', x.participant_id));
        END IF;
    END LOOP;
    RETURN jsonb_build_object('success', true, 'reviewed', v_reviewed, 'refunded', v_refunded, 'events', v_events);
END;
$$;
REVOKE ALL ON FUNCTION public.trivia_nightly_noshow_review_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_noshow_review_v1(integer) TO service_role;
