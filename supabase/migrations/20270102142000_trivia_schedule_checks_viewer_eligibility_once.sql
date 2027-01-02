-- TIER: 2   AFFECTS: public.trivia_tournament_instance_dto(uuid,uuid), public.trivia_tournament_schedule_v1(uuid,integer)
-- IRREVERSIBLE: no
-- Root cause (fn_ca_post_commit_lag_watch alerts 467802 & 467816, 2027-01-02):
--   trivia_tournament_schedule_v1(p_user_id, p_days) called trivia_tournament_instance_dto(t.id, p_user_id)
--   for every nightly tournament in the 8-day window (~14 rows), and each DTO evaluated
--   trivia_nightly_first_entry_free_eligible_v1(p_user_id) 3 times and
--   trivia_nightly_seat_ticket_available_v1(p_user_id) 2 times. Because
--   trivia_free_entry_identity_v1 scans anti_cheat_device_sightings (~189 ms per call),
--   a single logged-in schedule load ran ~42 redundant identity scans (~7,985 ms on the
--   primary database), saturating CPU and triggering fn_ca_post_commit_lag_watch on live tables.
-- Fix:
--   1. Compute user-level nightly eligibility (first_free, seat_ticket, seat_ticket_expires_at)
--      ONCE per call in trivia_tournament_instance_dto via a LATERAL.
--   2. Compute those user-level flags ONCE per schedule request in trivia_tournament_schedule_v1
--      so all ~14 schedule instances reuse the single evaluation (42 scans -> 1 scan).
-- Output JSONB shape, signatures, SECURITY DEFINER, search_path and grants are unchanged.
-- ROLLBACK: restore the preimage definitions pinned below.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $$
BEGIN
  IF md5(pg_get_functiondef('public.trivia_tournament_instance_dto(uuid, uuid)'::regprocedure))
       IS DISTINCT FROM 'd6f6b557149537b49d8cd2b0d3a9e72a' THEN
    RAISE EXCEPTION 'Installed trivia_tournament_instance_dto(uuid, uuid) changed';
  END IF;
  IF md5(pg_get_functiondef('public.trivia_tournament_schedule_v1(uuid, integer)'::regprocedure))
       IS DISTINCT FROM 'b0be515724fe06320ae15412f5124ae2' THEN
    RAISE EXCEPTION 'Installed trivia_tournament_schedule_v1(uuid, integer) changed';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_instance_dto(p_tournament_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT jsonb_build_object(
    'tournamentId', t.id,
    'name', t.name,
    'scheduleKind', t.schedule_kind,
    'officialTimezone', t.schedule_timezone,
    'localDate', t.scheduled_local_date,
    'localStartTime', to_char(t.scheduled_local_time, 'HH24:MI'),
    'startsAt', t.start_time,
    'plannedEndAt', t.end_time,
    'registrationOpensAt', t.registration_opens_at,
    'registrationClosesAt', t.registration_closes_at,
    'state', t.lifecycle_state,
    'rulesVersionId', t.rules_version_id,
    'rulesProvisional', COALESCE((SELECT rv.provisional FROM public.trivia_rules_versions rv WHERE rv.id = t.rules_version_id), false),
    'currency', 'diamonds',
    'entryFee', (t.format_snapshot->>'entry_fee')::integer,
    'rakePerEntry', CASE WHEN (t.format_snapshot->>'entry_fee')::integer > 0
        THEN GREATEST((t.format_snapshot->>'rake_minimum')::integer,
                      round((t.format_snapshot->>'entry_fee')::integer * (t.format_snapshot->>'rake_rate_bp')::integer / 10000.0)::integer)
        ELSE 0 END,
    'bracketCapacity', t.bracket_capacity,
    'horseTarget', t.horse_target,
    'horsesEntered', c.horses,
    'humansEntered', c.humans,
    'humanSeatsRemaining', GREATEST(0, t.bracket_capacity - t.horse_target - c.humans),
    'estimatedPrizePool', c.net_pool,
    'projectedEntrants', pp.entrants,
    'projectedPrizePool', pp.pool,
    'prizePoolBasis', CASE WHEN t.lifecycle_state IN ('scheduled', 'registration', 'held') THEN 'projected' ELSE 'actual' END,
    'format', jsonb_build_object(
        'questionsPerRound', (t.format_snapshot->>'questions_per_round')::integer,
        'shotClockSeconds', (t.format_snapshot->>'shot_clock_seconds')::integer,
        'roundWindowSeconds', (t.format_snapshot->>'round_window_seconds')::integer,
        'transitionSeconds', jsonb_build_array((t.format_snapshot->>'transition_seconds')::integer,
                                               (t.format_snapshot->>'transition_max_seconds')::integer),
        'tieBreak', jsonb_build_array('more_correct', 'lower_total_answer_time', 'earlier_completion', 'better_seed'),
        'horsesDisclosed', true),
    'terminalReason', t.terminal_reason,
    'viewer', CASE WHEN p_user_id IS NULL THEN NULL ELSE (
        SELECT jsonb_build_object(
            'entered', e.id IS NOT NULL,
            'entrantId', e.id,
            'entryReference', e.entry_reference,
            'entryState', e.entry_state,
            'freeEntry', COALESCE(e.funding_source = 'promo_treasury', false),
            'firstNightlyFree', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                AND t.lifecycle_state IN ('scheduled', 'registration')
                AND elig.first_free),
            'seatTicket', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                AND t.lifecycle_state IN ('scheduled', 'registration')
                AND NOT elig.first_free
                AND elig.seat_ticket),
            'secondChanceFree', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                AND t.lifecycle_state IN ('scheduled', 'registration')
                AND NOT elig.first_free
                AND NOT elig.seat_ticket
                AND public.trivia_second_chance_free_eligible_v1(p_user_id, t.id)),
            'seatTicketExpiresAt', elig.seat_ticket_expires_at)
          FROM (SELECT 1) one
          LEFT JOIN public.trivia_tournament_entrants e
            ON e.tournament_id = t.id AND e.participant_id = p_user_id
          CROSS JOIN LATERAL (
              SELECT CASE WHEN e.id IS NULL AND t.schedule_kind = 'public_nightly'
                               AND t.lifecycle_state IN ('scheduled', 'registration')
                          THEN public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)
                          ELSE false END AS first_free,
                     CASE WHEN e.id IS NULL AND t.schedule_kind = 'public_nightly'
                               AND t.lifecycle_state IN ('scheduled', 'registration')
                          THEN public.trivia_nightly_seat_ticket_available_v1(p_user_id)
                          ELSE false END AS seat_ticket,
                     (SELECT min(k.expires_at)
                        FROM public.trivia_nightly_seat_tickets k
                       WHERE k.user_id = p_user_id
                         AND k.used_at IS NULL
                         AND k.expires_at > now()) AS seat_ticket_expires_at
          ) elig) END)
  FROM public.trivia_tournaments t
  CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE e.participant_kind = 'horse' AND e.entry_state = 'entered') AS horses,
             count(*) FILTER (WHERE e.participant_kind = 'human' AND e.entry_state = 'entered') AS humans,
             COALESCE(sum(e.net_contribution) FILTER (WHERE e.entry_state = 'entered'), 0) AS net_pool
        FROM public.trivia_tournament_entrants e WHERE e.tournament_id = t.id) c
  CROSS JOIN LATERAL public.trivia_nightly_projected_pool_v1(t.format_snapshot, t.bracket_capacity,
      c.humans + c.horses, t.horse_population_mode IS DISTINCT FROM 'disabled') pp
 WHERE t.id = p_tournament_id AND t.engine_version IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_schedule_v1(p_user_id uuid DEFAULT NULL::uuid, p_days integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
WITH viewer_elig AS MATERIALIZED (
    SELECT CASE WHEN p_user_id IS NOT NULL
                THEN public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)
                ELSE false END AS first_free,
           CASE WHEN p_user_id IS NOT NULL
                THEN public.trivia_nightly_seat_ticket_available_v1(p_user_id)
                ELSE false END AS seat_ticket,
           CASE WHEN p_user_id IS NOT NULL
                THEN (SELECT min(k.expires_at)
                        FROM public.trivia_nightly_seat_tickets k
                       WHERE k.user_id = p_user_id
                         AND k.used_at IS NULL
                         AND k.expires_at > now())
                ELSE NULL::timestamptz END AS seat_ticket_expires_at
)
SELECT jsonb_build_object(
    'success', true,
    'serverTime', public.trivia_tournament_clock(),
    'officialTimezone', 'America/Chicago',
    'instances', COALESCE((
        SELECT jsonb_agg(
            jsonb_build_object(
                'tournamentId', t.id,
                'name', t.name,
                'scheduleKind', t.schedule_kind,
                'officialTimezone', t.schedule_timezone,
                'localDate', t.scheduled_local_date,
                'localStartTime', to_char(t.scheduled_local_time, 'HH24:MI'),
                'startsAt', t.start_time,
                'plannedEndAt', t.end_time,
                'registrationOpensAt', t.registration_opens_at,
                'registrationClosesAt', t.registration_closes_at,
                'state', t.lifecycle_state,
                'rulesVersionId', t.rules_version_id,
                'rulesProvisional', COALESCE((SELECT rv.provisional FROM public.trivia_rules_versions rv WHERE rv.id = t.rules_version_id), false),
                'currency', 'diamonds',
                'entryFee', (t.format_snapshot->>'entry_fee')::integer,
                'rakePerEntry', CASE WHEN (t.format_snapshot->>'entry_fee')::integer > 0
                    THEN GREATEST((t.format_snapshot->>'rake_minimum')::integer,
                                  round((t.format_snapshot->>'entry_fee')::integer * (t.format_snapshot->>'rake_rate_bp')::integer / 10000.0)::integer)
                    ELSE 0 END,
                'bracketCapacity', t.bracket_capacity,
                'horseTarget', t.horse_target,
                'horsesEntered', c.horses,
                'humansEntered', c.humans,
                'humanSeatsRemaining', GREATEST(0, t.bracket_capacity - t.horse_target - c.humans),
                'estimatedPrizePool', c.net_pool,
                'projectedEntrants', pp.entrants,
                'projectedPrizePool', pp.pool,
                'prizePoolBasis', CASE WHEN t.lifecycle_state IN ('scheduled', 'registration', 'held') THEN 'projected' ELSE 'actual' END,
                'format', jsonb_build_object(
                    'questionsPerRound', (t.format_snapshot->>'questions_per_round')::integer,
                    'shotClockSeconds', (t.format_snapshot->>'shot_clock_seconds')::integer,
                    'roundWindowSeconds', (t.format_snapshot->>'round_window_seconds')::integer,
                    'transitionSeconds', jsonb_build_array((t.format_snapshot->>'transition_seconds')::integer,
                                                           (t.format_snapshot->>'transition_max_seconds')::integer),
                    'tieBreak', jsonb_build_array('more_correct', 'lower_total_answer_time', 'earlier_completion', 'better_seed'),
                    'horsesDisclosed', true),
                'terminalReason', t.terminal_reason,
                'viewer', CASE WHEN p_user_id IS NULL THEN NULL ELSE jsonb_build_object(
                    'entered', e.id IS NOT NULL,
                    'entrantId', e.id,
                    'entryReference', e.entry_reference,
                    'entryState', e.entry_state,
                    'freeEntry', COALESCE(e.funding_source = 'promo_treasury', false),
                    'firstNightlyFree', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                        AND t.lifecycle_state IN ('scheduled', 'registration')
                        AND ve.first_free),
                    'seatTicket', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                        AND t.lifecycle_state IN ('scheduled', 'registration')
                        AND NOT ve.first_free
                        AND ve.seat_ticket),
                    'secondChanceFree', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                        AND t.lifecycle_state IN ('scheduled', 'registration')
                        AND NOT ve.first_free
                        AND NOT ve.seat_ticket
                        AND public.trivia_second_chance_free_eligible_v1(p_user_id, t.id)),
                    'seatTicketExpiresAt', ve.seat_ticket_expires_at) END)
            ORDER BY t.start_time)
          FROM public.trivia_tournaments t
          CROSS JOIN viewer_elig ve
          LEFT JOIN public.trivia_tournament_entrants e
            ON p_user_id IS NOT NULL AND e.tournament_id = t.id AND e.participant_id = p_user_id
          CROSS JOIN LATERAL (
              SELECT count(*) FILTER (WHERE ent.participant_kind = 'horse' AND ent.entry_state = 'entered') AS horses,
                     count(*) FILTER (WHERE ent.participant_kind = 'human' AND ent.entry_state = 'entered') AS humans,
                     COALESCE(sum(ent.net_contribution) FILTER (WHERE ent.entry_state = 'entered'), 0) AS net_pool
                FROM public.trivia_tournament_entrants ent WHERE ent.tournament_id = t.id) c
          CROSS JOIN LATERAL public.trivia_nightly_projected_pool_v1(t.format_snapshot, t.bracket_capacity,
              c.humans + c.horses, t.horse_population_mode IS DISTINCT FROM 'disabled') pp
         WHERE t.schedule_kind = 'public_nightly'
           AND t.engine_version IS NOT NULL
           AND (t.lifecycle_state IN ('live', 'settling', 'held')
                OR t.start_time > public.trivia_tournament_clock() - interval '2 hours'
                OR t.id = (
                    SELECT s.id
                      FROM public.trivia_tournaments s
                     WHERE s.schedule_kind = 'public_nightly'
                       AND s.lifecycle_state = 'settled'
                     ORDER BY s.start_time DESC
                     LIMIT 1
                ))
           AND t.start_time < public.trivia_tournament_clock() + make_interval(days => LEAST(GREATEST(COALESCE(p_days, 8), 1), 14))),
        '[]'::jsonb))
$function$;

COMMIT;
