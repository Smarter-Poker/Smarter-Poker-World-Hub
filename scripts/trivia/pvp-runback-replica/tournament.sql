\set ON_ERROR_STOP on
SET request.jwt.claim.role='service_role';
-- A horse's tournament answers are judged at the instants its committed plan
-- fixed, never when the worker arrived (ledger 180).
INSERT INTO profiles(id,display_name,is_horse) VALUES(key_for(70),'Screen70',true),(key_for(71),'Screen71',false),(key_for(72),'Screen72',true);
DO $$
DECLARE mid uuid; hs uuid; ps uuid; s record; opens timestamptz; n integer;
BEGIN
    -- 1. The worker is 100 seconds behind in an open round: everything the plan
    --    has reached is written as of its plan, none of it late.
    opens := clock_timestamp() - interval '100 seconds';
    mid := tour_match(opens, opens + interval '300 seconds');
    hs := tour_seat(mid,1::smallint,key_for(70),'horse',opens,opens + interval '300 seconds');
    PERFORM trivia_tournament_drive_horse_seat(mid,1::smallint,40);
    SELECT count(*) INTO n FROM trivia_session_answers WHERE session_id=hs AND outcome IS NOT NULL;
    PERFORM assert_ok(n=11,'a lagging worker catches up to the plan, answered '||n);
    PERFORM assert_ok(NOT EXISTS (SELECT 1 FROM trivia_session_answers WHERE session_id=hs AND outcome IN ('late','timeout')),'nothing late');
    PERFORM assert_ok((SELECT bool_and(a.answered_at = t.planned_answer AND a.opened_at = t.planned_open)
        FROM trivia_session_answers a JOIN trivia_tournament_horse_plan_times_v1(hs) t ON t.question_position=a.position
        WHERE a.session_id=hs AND a.outcome IS NOT NULL),'answers and opens carry the planned instants');
    PERFORM assert_ok((SELECT count(*)=6 FROM trivia_session_answers WHERE session_id=hs AND outcome='correct'),'planned correct answers count');

    -- 2. Nobody drove the horse at all and the round is over: resolving the
    --    matchup writes the whole plan first, then decides on the answers.
    opens := clock_timestamp() - interval '6 minutes';
    mid := tour_match(opens, opens + interval '300 seconds');
    hs := tour_seat(mid,1::smallint,key_for(72),'horse',opens,opens + interval '300 seconds');
    ps := tour_seat(mid,2::smallint,key_for(71),'human',opens,opens + interval '300 seconds');
    PERFORM assert_ok(trivia_tournament_resolve_matchup(mid,NULL),'resolves after the deadline');
    SELECT * INTO s FROM trivia_tournament_seats WHERE matchup_id=mid AND seat_no=1;
    PERFORM assert_ok(s.status='finished' AND s.answered_count=20 AND s.correct_count=10,
        format('the whole plan counts: %s answered, %s correct', s.answered_count, s.correct_count));
    PERFORM assert_ok(s.tiebreak_ms=100000,'tiebreak is the planned response time, '||s.tiebreak_ms);
    PERFORM assert_ok((SELECT decided_reason='score' AND winner_entrant_id=s.entrant_id FROM trivia_tournament_matchups WHERE id=mid),
        'decided on the answers');

    -- 3. A person's seat keeps the plain clock: after the deadline it is refused.
    PERFORM assert_ok(trivia_session_answer_v3(ps,key_for(71),(SELECT question_id FROM trivia_session_answers WHERE session_id=ps AND position=1),0)->>'error'
        IN ('session_expired','session_closed'),'a late human answer is refused');
END $$;
