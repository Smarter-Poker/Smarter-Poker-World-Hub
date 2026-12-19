-- =============================================================================
-- trivia_health_sees_horses_not_answering.sql
-- =============================================================================
-- TIER:        2 (one function body; no table DDL, no data change)
-- AUTHOR:      Claude (Trivia lane)
-- AFFECTS:     public.trivia_tournament_health_v1()
-- IRREVERSIBLE: no (rollback at the end)
--
-- WHY (ledger 199): at the 2026-12-17 8:00 PM Central Nightly 216 of 256 horses
--   never opened their first round. Health knew about short fields, late starts
--   and stuck rounds, but nothing in it says "the round is open and the field is
--   not playing", so the first code it could raise was round_stuck, two minutes
--   after the round's five minute deadline.
--
-- WHAT: code horses_not_answering, two and a half minutes into an open round,
--   when more than 5% of its horse seats (and more than one) have no opened
--   session or no first answer written. In the 11 healthy events measured, every
--   horse seat was open within 45 seconds of its round.
--   An alert makes the scheduler route answer 500, which already pages after two
--   consecutive minutes: about four minutes into round 1 instead of eight.
--   It reads the round's seats and each seat's first action by primary key.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_tournament_health_v1()'::regprocedure))
       IS DISTINCT FROM '9e881d9f91522a2ba4d5732b7c3d4ca7' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_health_v1 changed since it was read';
    END IF;
END
$pre$;

DO $mig$
DECLARE
    d text := pg_get_functiondef('public.trivia_tournament_health_v1()'::regprocedure);
    anchor text := E'            UNION ALL\n            SELECT jsonb_build_object(''code'', ''settlement_late''';
    n text;
BEGIN
    n := replace(d, anchor,
        E'            UNION ALL\n'
     || E'            -- The round is open and the field is not playing (ledger 199).\n'
     || E'            SELECT jsonb_build_object(''code'', ''horses_not_answering'', ''tournament_id'', q.tournament_id,\n'
     || E'                                      ''round'', q.round_number, ''silent'', q.silent, ''horses'', q.horses)\n'
     || E'              FROM (SELECT r.tournament_id, r.round_number, count(*) AS horses,\n'
     || E'                           count(*) FILTER (WHERE s.session_opened_at IS NULL OR NOT EXISTS (\n'
     || E'                               SELECT 1 FROM public.trivia_tournament_horse_actions a\n'
     || E'                                WHERE a.matchup_id = s.matchup_id AND a.seat_no = s.seat_no\n'
     || E'                                  AND a."position" = 1 AND a.outcome IS NOT NULL)) AS silent\n'
     || E'                      FROM public.trivia_tournament_bracket_rounds r\n'
     || E'                      JOIN public.trivia_tournament_seats s\n'
     || E'                        ON s.tournament_id = r.tournament_id AND s.round_number = r.round_number\n'
     || E'                     WHERE r.status = ''open'' AND s.participant_kind = ''horse''\n'
     || E'                       AND r.opens_at < v_now - interval ''150 seconds''\n'
     || E'                     GROUP BY r.tournament_id, r.round_number) q\n'
     || E'             WHERE q.silent > 1 AND q.silent > 0.05 * q.horses\n'
     || anchor);
    IF n = d THEN RAISE EXCEPTION 'anchor missing: settlement_late'; END IF;
    EXECUTE n;
END
$mig$;

DO $post$
DECLARE r jsonb := public.trivia_tournament_health_v1();
BEGIN
    IF jsonb_typeof(r -> 'alerts') <> 'array' THEN RAISE EXCEPTION 'post-check failed: %', r; END IF;
    IF jsonb_path_exists(r, '$.alerts[*] ? (@.code == "horses_not_answering")') THEN
        RAISE EXCEPTION 'post-check failed: a healthy field is reported as silent: %', r;
    END IF;
END
$post$;
COMMIT;

-- ROLLBACK: reinstall the previous body (its newest definition in this
-- repository) as a new migration.
