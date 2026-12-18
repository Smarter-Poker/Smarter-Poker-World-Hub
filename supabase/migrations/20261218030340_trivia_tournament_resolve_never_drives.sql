-- Trivia tournaments: resolution never drives horses (ledger 189, 2026-12-18).
--
-- Why it broke: 20261217230747 (ledger 180) made trivia_tournament_resolve_matchup
-- drive every playing horse seat (up to 40 steps each) before closing seats, so
-- no planned answer could be lost to a missed worker minute. The scheduler tick
-- calls resolve for every ready matchup on every pass, on top of its own drive
-- loop, which has a budget (25 steps a seat, 400 a tick). Resolution's drive had
-- none. At the 2026-12-18 Nightly (tournament 6ea86e2a, 128 first-round
-- matchups) a tick took longer than the worker's statement limit (about 19 s),
-- rolled back and wrote nothing, every minute: the round sat open past its
-- deadline with 394 of 400 horse answers unwritten until they were driven by
-- hand. The replica proof covered one matchup, so it never measured a full
-- bracket inside one tick.
--
-- Fix: resolution no longer drives. It declines to resolve a matchup while a
-- horse seat still has an unwritten action planned inside the deadline; the
-- scheduler's budgeted drive writes it first, at its planned instant, on a
-- later pass. No planned answer is ever discarded, and a tick's work stays
-- bounded by the drive budget.
DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_tournament_resolve_matchup(uuid, bigint)'::regprocedure))
       IS DISTINCT FROM '3298ffb6ae45cc21bf476904847ad300' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_resolve_matchup is not the installed body this edits';
    END IF;
END
$pre$;

DO $mig$
DECLARE d text; n text;
BEGIN
    d := pg_get_functiondef('public.trivia_tournament_resolve_matchup(uuid, bigint)'::regprocedure);
    n := replace(d,
           E'    -- Every committed horse answer is written as of its planned instant before\n'
        || E'    -- a seat is closed, however late this call arrives (ledger 180).\n'
        || E'    FOR x IN SELECT * FROM public.trivia_tournament_seats\n'
        || E'              WHERE matchup_id = p_matchup_id AND participant_kind = ''horse'' AND status = ''playing''\n'
        || E'              ORDER BY seat_no LOOP\n'
        || E'        PERFORM public.trivia_tournament_drive_horse_seat(p_matchup_id, x.seat_no, 40);\n'
        || E'    END LOOP;\n',
           E'    -- A matchup is never resolved while a horse seat still has a planned action\n'
        || E'    -- inside the deadline that is not written yet; the scheduler''s budgeted\n'
        || E'    -- drive writes it first, at its planned instant (ledgers 180 and 189).\n'
        || E'    -- Resolution itself never drives, so a tick''s work stays bounded.\n'
        || E'    IF EXISTS (SELECT 1 FROM public.trivia_tournament_seats hs\n'
        || E'                CROSS JOIN LATERAL public.trivia_tournament_horse_plan_times_v1(hs.session_id) t\n'
        || E'                JOIN public.trivia_tournament_horse_actions a\n'
        || E'                  ON a.matchup_id = hs.matchup_id AND a.seat_no = hs.seat_no AND a.position = t.question_position\n'
        || E'               WHERE hs.matchup_id = p_matchup_id AND hs.participant_kind = ''horse'' AND hs.status = ''playing''\n'
        || E'                 AND a.outcome IS NULL AND t.planned_open < rd.deadline_at) THEN\n'
        || E'        RETURN false;\n'
        || E'    END IF;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: resolve drive loop'; END IF;
    EXECUTE n;
END
$mig$;

-- Post-check: the installed body is exactly the rehearsed one.
DO $post$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_tournament_resolve_matchup(uuid, bigint)'::regprocedure))
       IS DISTINCT FROM '4ccd3ebc07529a56b5a5a4f7e374af22' THEN
        RAISE EXCEPTION 'post-check failed: trivia_tournament_resolve_matchup is not the rehearsed body';
    END IF;
END
$post$;
