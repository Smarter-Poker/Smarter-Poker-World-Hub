\set ON_ERROR_STOP on
SET request.jwt.claim.role='service_role';
-- The shipped scheduler tick at production size (ledger 192): a 256-horse round
-- beside 200,000 old horse actions. The proof behind ledger 189 had one matchup,
-- so it never saw what a lookup or a slow seat costs across a full bracket.
ALTER TABLE trivia_tournaments ADD start_time timestamptz, ADD registration_opens_at timestamptz,
    ADD horse_population_mode text, ADD format_snapshot jsonb, ADD engine_version text;
ALTER TABLE trivia_tournament_matchups ADD slot integer;
CREATE UNIQUE INDEX ON trivia_tournament_matchups(id);
CREATE UNIQUE INDEX ON trivia_tournament_seats(matchup_id, seat_no);
CREATE UNIQUE INDEX ON trivia_tournament_seats(session_id);
CREATE TABLE trivia_tournament_scheduler_runs(run_id uuid, fencing_token bigint, ticks integer DEFAULT 0,
    actions jsonb DEFAULT '{}', alerts jsonb, healthy boolean);
INSERT INTO trivia_tournament_scheduler_runs VALUES(md5('run')::uuid,1);
CREATE FUNCTION trivia_tournament_scheduler_renew(bigint,integer) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
CREATE FUNCTION trivia_tournament_assert_fence(bigint) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
CREATE FUNCTION trivia_tournament_reconcile_schedule(bigint,uuid,integer) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
CREATE FUNCTION trivia_tournament_health_v1() RETURNS jsonb LANGUAGE sql AS $$SELECT '{"healthy":true,"alerts":[]}'::jsonb$$;
CREATE FUNCTION tick() RETURNS jsonb LANGUAGE sql AS $$
    SELECT trivia_tournament_scheduler_tick(md5('run')::uuid,1,true,400)$$;
-- A fresh live round of 128 matchups whose horses' plans are all due already.
CREATE FUNCTION tick_round() RETURNS void LANGUAGE plpgsql AS $$
DECLARE opens timestamptz := clock_timestamp() - interval '4 minutes'; mid uuid;
BEGIN
    DELETE FROM trivia_tournament_seats; DELETE FROM trivia_tournament_matchups; DELETE FROM trivia_tournaments;
    INSERT INTO trivia_tournaments(id,lifecycle_state,start_time,engine_version,format_snapshot)
        VALUES(md5('tour')::uuid,'live',opens,'v',jsonb_build_object());
    FOR i IN 1..128 LOOP
        mid := tour_match(opens, opens + interval '300 seconds');
        UPDATE trivia_tournament_matchups SET slot=i WHERE id=mid;
        PERFORM tour_seat(mid,1::smallint,key_for(70),'horse',opens,opens + interval '300 seconds');
        PERFORM tour_seat(mid,2::smallint,key_for(72),'horse',opens,opens + interval '300 seconds');
    END LOOP;
END $$;
INSERT INTO trivia_tournament_horse_actions(matchup_id,seat_no,position,tournament_id,round_number,horse_id,session_id,
    question_id,chosen_original_index,planned_correct,think_ms,response_ms,outcome)
SELECT md5('old'||(g/10))::uuid,1,g%10+1,md5('old')::uuid,1,key_for(70),md5('olds'||(g/10))::uuid,key_for(1),0,true,1000,2000,'recorded'
  FROM generate_series(0,199999) g;
SELECT tick_round();
ANALYZE;

-- 1. A whole round plays through the shipped tick, and no tick reads the old actions.
DO $$
DECLARE r jsonb; before_read bigint; ticks integer := 0; began timestamptz := clock_timestamp();
BEGIN
    SELECT seq_tup_read INTO before_read FROM pg_stat_xact_user_tables WHERE relname='trivia_tournament_horse_actions';
    LOOP
        r := tick(); ticks := ticks + 1;
        PERFORM assert_ok(r->'errors'='[]'::jsonb,'tick errors: '||(r->>'errors'));
        EXIT WHEN ticks >= 40 OR NOT EXISTS (SELECT 1 FROM trivia_tournament_matchups WHERE status<>'resolved');
    END LOOP;
    PERFORM assert_ok(NOT EXISTS (SELECT 1 FROM trivia_tournament_matchups WHERE status<>'resolved'),'every matchup resolves in '||ticks||' ticks');
    PERFORM assert_ok((SELECT count(*)=256 AND bool_and(status='finished' AND answered_count=20 AND result_outcome='submitted')
        FROM trivia_tournament_seats),'every horse played its whole plan');
    PERFORM assert_ok((SELECT seq_tup_read FROM pg_stat_xact_user_tables WHERE relname='trivia_tournament_horse_actions')=before_read,
        'no tick scans the whole actions table');
    RAISE NOTICE '256 horses, % ticks, % s', ticks, round(extract(epoch FROM clock_timestamp()-began),1);
END $$;

-- 2. One seat that raises never stops the other horses, and it is reported.
SELECT tick_round();
ALTER FUNCTION trivia_tournament_drive_horse_seat(uuid,smallint,integer) RENAME TO real_drive;
CREATE TABLE drive_mode(poison uuid, sleep_s numeric);
INSERT INTO drive_mode SELECT id,0 FROM trivia_tournament_matchups ORDER BY id LIMIT 1;
CREATE FUNCTION trivia_tournament_drive_horse_seat(p_matchup_id uuid,p_seat_no smallint,p_max_steps integer) RETURNS integer LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_sleep(sleep_s) FROM public.drive_mode;
    IF EXISTS (SELECT 1 FROM public.drive_mode WHERE poison=p_matchup_id) THEN RAISE EXCEPTION 'poison seat'; END IF;
    RETURN public.real_drive(p_matchup_id,p_seat_no,p_max_steps);
END $$;
DO $$
DECLARE r jsonb;
BEGIN
    r := tick();
    PERFORM assert_ok(jsonb_array_length(r->'errors')=2 AND r#>>'{errors,0,step}'='drive_horse_seat'
        AND r#>>'{errors,0,error}'='poison seat','the failing seats are named: '||(r->>'errors'));
    PERFORM assert_ok((SELECT count(*)>0 FROM trivia_tournament_seats s JOIN trivia_tournament_horse_actions a
        ON a.matchup_id=s.matchup_id AND a.seat_no=s.seat_no WHERE a.outcome='recorded'),'the other horses still play');
END $$;

-- 3. A slow database shortens a tick; it never cancels it. Each drive here
--    takes 0.4 s, so 256 seats need over 100 s: the tick keeps what it did.
SELECT tick_round();
UPDATE drive_mode SET poison=NULL, sleep_s=0.4;
DO $$
DECLARE r jsonb; began timestamptz := clock_timestamp(); took numeric;
BEGIN
    r := tick();
    took := extract(epoch FROM clock_timestamp()-began);
    PERFORM assert_ok(took < 13,'a slow tick ends inside its limit, took '||round(took,1)||' s');
    PERFORM assert_ok((SELECT count(*)>0 FROM trivia_tournament_seats s JOIN trivia_tournament_horse_actions a
        ON a.matchup_id=s.matchup_id AND a.seat_no=s.seat_no WHERE a.outcome='recorded'),'its work is kept');
END $$;
DROP FUNCTION trivia_tournament_drive_horse_seat(uuid,smallint,integer);
ALTER FUNCTION real_drive(uuid,smallint,integer) RENAME TO trivia_tournament_drive_horse_seat;
