-- ============================================================================
-- trivia_nightly_acquisition_invites
--
-- WHAT (owner-authorized Nightly acquisition build, 2026-12-01): two invites a
--   night for the 8:00 PM CT Nightly Trivia, written to the same push_outbox route
--   the 3-minute reminder (trivia_dispatch_nightly_reminders_v1) uses:
--     noon      12:00-12:29 CT  "Tonight's Nightly Trivia: 8 PM CT, Projected Prize Pool N Diamonds"
--     final_30  19:30-19:44 CT  "Nightly Trivia Starts In 30 Minutes"
--   Recipients: humans (never a horse) who played any Trivia mode in the last
--   30 days (solo sessions, 1v1, Nightly), with an active push subscription, who
--   have not turned the "Nightly Invites" preference off (push_type_prefs
--   nightly_invites, default on), have not muted push, and have not entered
--   tonight. A player eligible for the free first entry is told "Your First
--   Nightly Is Free".
--   Exactly once per player per night per invite: the unique index
--   push_outbox_trivia_nightly_invite_once (recipient, tag) and ON CONFLICT DO
--   NOTHING. The Open Claw dispatcher calls this every minute inside the two
--   windows, like the reminder; the function owns the window and the idempotency.
--   p_now is honored only for a postgres session (rehearsals and tests).
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

DO $preflight$
BEGIN
    IF to_regclass('public.push_outbox_trivia_nightly_invite_once') IS NULL
       OR to_regprocedure('public.trivia_nightly_projected_pool_v1(jsonb,integer,bigint,boolean)') IS NULL
       OR to_regprocedure('public.trivia_nightly_first_entry_free_eligible_v1(uuid)') IS NULL THEN
        RAISE EXCEPTION 'preflight: install 20261201155900, 20261201160100 and 20261201160200 first';
    END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.trivia_dispatch_nightly_invites_v1(p_now timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_now timestamptz := now();
    v_local timestamp;
    v_kind text;
    t public.trivia_tournaments%ROWTYPE;
    v_entered bigint;
    v_pool bigint;
    v_fee integer;
    v_pool_text text;
    v_title text;
    v_url text;
    v_tag text;
    v_enqueued integer := 0;
    v_candidates integer := 0;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' AND session_user <> 'postgres' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_now IS NOT NULL AND session_user = 'postgres' THEN
        v_now := p_now;
    END IF;
    v_local := v_now AT TIME ZONE 'America/Chicago';
    v_kind := CASE
        WHEN v_local::time >= time '12:00' AND v_local::time < time '12:30' THEN 'noon'
        WHEN v_local::time >= time '19:30' AND v_local::time < time '19:45' THEN 'final_30'
    END;
    IF v_kind IS NULL THEN
        RETURN jsonb_build_object('success', true, 'enqueued', 0, 'skipped_reason', 'outside_invite_window');
    END IF;

    SELECT * INTO t
      FROM public.trivia_tournaments
     WHERE schedule_kind = 'public_nightly'
       AND scheduled_local_date = v_local::date
       AND lifecycle_state IN ('scheduled', 'registration')
       AND v_now >= registration_opens_at AND v_now < registration_closes_at
     ORDER BY start_time
     LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', true, 'kind', v_kind, 'enqueued', 0, 'skipped_reason', 'no_open_nightly');
    END IF;

    SELECT count(*) INTO v_entered FROM public.trivia_tournament_entrants
     WHERE tournament_id = t.id AND entry_state = 'entered';
    SELECT pp.pool INTO v_pool
      FROM public.trivia_nightly_projected_pool_v1(t.format_snapshot, t.bracket_capacity, v_entered,
                                                   t.horse_population_mode IS DISTINCT FROM 'disabled') pp;
    v_fee := COALESCE((t.format_snapshot ->> 'entry_fee')::integer, 0);
    v_pool_text := to_char(COALESCE(v_pool, 0), 'FM999,999,999,990');
    v_title := CASE v_kind
        WHEN 'noon' THEN format('Tonight''s Nightly Trivia: 8 PM CT, Projected Prize Pool %s Diamonds', v_pool_text)
        ELSE 'Nightly Trivia Starts In 30 Minutes' END;
    v_url := '/hub/trivia/tournaments?tournamentId=' || t.id::text;
    v_tag := 'trivia_nightly_invite:' || v_kind || ':' || t.id::text;

    WITH players AS (
        SELECT s.user_id AS u FROM public.trivia_sessions s WHERE s.created_at >= v_now - interval '30 days'
        UNION SELECT m.player1_id FROM public.trivia_pvp_matches m WHERE m.created_at >= v_now - interval '30 days'
        UNION SELECT m.player2_id FROM public.trivia_pvp_matches m WHERE m.created_at >= v_now - interval '30 days'
        UNION SELECT e.participant_id FROM public.trivia_tournament_entrants e
               WHERE e.participant_kind = 'human' AND e.entered_at >= v_now - interval '30 days'
    ), eligible AS (
        SELECT p.u, public.trivia_nightly_first_entry_free_eligible_v1(p.u) AS free_first
          FROM players p
          JOIN public.profiles pr ON pr.id = p.u
         WHERE p.u IS NOT NULL
           AND COALESCE(pr.is_horse, false) IS FALSE
           AND EXISTS (SELECT 1 FROM public.push_subscriptions ps WHERE ps.user_id = p.u AND ps.is_active IS TRUE)
           AND NOT EXISTS (SELECT 1 FROM public.trivia_tournament_entrants e
                            WHERE e.tournament_id = t.id AND e.participant_id = p.u)
           AND NOT EXISTS (SELECT 1 FROM public.notification_preferences np
                            WHERE np.user_id = p.u
                              AND (np.mute_all IS TRUE OR np.push_enabled IS FALSE
                                   OR np.push_type_prefs ->> 'nightly_invites' = 'false'))
    ), counted AS (
        SELECT e.*, count(*) OVER () AS n FROM eligible e
    ), ins AS (
        INSERT INTO public.push_outbox (recipient_user_id, title, body, url, event, tag, status, related_entity_id)
        SELECT c.u,
               left(v_title, 120),
               left(CASE
                   WHEN v_kind = 'noon' AND c.free_first THEN 'Your First Nightly Is Free. Tap To Enter Before 8 PM CT.'
                   WHEN v_kind = 'noon' THEN format('%s Diamond Entry. Tap To Enter Before 8 PM CT.', v_fee)
                   WHEN c.free_first THEN format('Your First Nightly Is Free. Projected Prize Pool %s Diamonds.', v_pool_text)
                   ELSE format('Projected Prize Pool %s Diamonds. Tap To Enter.', v_pool_text) END, 500),
               v_url, 'trivia_nightly_invite', v_tag, 'pending', t.id
          FROM counted c
        ON CONFLICT (recipient_user_id, tag) WHERE event = 'trivia_nightly_invite' DO NOTHING
        RETURNING 1
    )
    SELECT (SELECT count(*) FROM ins), COALESCE((SELECT max(n) FROM counted), 0)
      INTO v_enqueued, v_candidates;

    RETURN jsonb_build_object('success', true, 'kind', v_kind, 'tournament_id', t.id,
                              'projected_prize_pool', v_pool, 'candidates', v_candidates,
                              'enqueued', v_enqueued, 'already_sent', v_candidates - v_enqueued);
END;
$function$;
REVOKE ALL ON FUNCTION public.trivia_dispatch_nightly_invites_v1(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_dispatch_nightly_invites_v1(timestamptz) TO service_role;

DO $postflight$
DECLARE r jsonb;
BEGIN
    -- Outside both windows it enqueues nothing.
    r := public.trivia_dispatch_nightly_invites_v1(
        ((now() AT TIME ZONE 'America/Chicago')::date + time '03:00') AT TIME ZONE 'America/Chicago');
    IF r ->> 'skipped_reason' IS DISTINCT FROM 'outside_invite_window' THEN
        RAISE EXCEPTION 'postflight: the invite dispatcher ran outside its windows: %', r;
    END IF;
END
$postflight$;

COMMIT;
