\set ON_ERROR_STOP on
SET request.jwt.claim.role='service_role';
-- Nobody polls until the deadline has passed. The wager is still decided by the
-- answers both seats committed to, and never by who happened to be watching.
INSERT INTO profiles(id,display_name,is_horse) SELECT key_for(i),'Screen'||i,i>=60 FROM unnest(ARRAY[51,52,53,54,55,61,62,63])i;
INSERT INTO trivia_pvp_matches(id,player1_id,player2_id,stake_amount,status,completed_at,engine_version,match_kind,rules_version_id)
    SELECT key_for(500+i),key_for(50+i),key_for(CASE WHEN i=4 THEN 55 ELSE 60+i END),10,'complete',clock_timestamp(),
        'pvp-v2',CASE WHEN i=4 THEN 'human_human' ELSE 'human_horse' END,'pvp.standard@2' FROM generate_series(1,4)i;
INSERT INTO trivia_pvp_settlement_decisions(match_id,decision_kind,winner_id) SELECT id,'win',player1_id
    FROM trivia_pvp_matches WHERE id IN (SELECT key_for(500+i) FROM generate_series(1,4)i);
INSERT INTO trivia_pvp_horse_personas(horse_id,active,last_pvp_match_id) SELECT key_for(60+i),true,key_for(500+i) FROM generate_series(1,3)i;
CREATE FUNCTION play(mid uuid,uid uuid,n integer,display integer) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE sid uuid; q record;
BEGIN
    SELECT session_id INTO STRICT sid FROM trivia_pvp_session_links WHERE match_id=mid AND user_id=uid;
    FOR q IN SELECT question_id FROM trivia_session_answers WHERE session_id=sid ORDER BY position LIMIT n LOOP
        PERFORM assert_ok(trivia_session_answer_v3(sid,uid,q.question_id,display)->>'recorded'='true','player answer');
    END LOOP;
    IF n=20 THEN PERFORM assert_ok(trivia_session_submit_v3(sid,uid)->>'success'='true','player submit'); END IF;
    RETURN sid;
END $$;
CREATE FUNCTION pass_deadline(mid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    UPDATE trivia_pvp_matches SET activated_at=activated_at-interval '31 minutes',deadline_at=deadline_at-interval '31 minutes' WHERE id=mid;
    UPDATE trivia_sessions SET expires_at=expires_at-interval '31 minutes'
        WHERE id IN (SELECT session_id FROM trivia_pvp_session_links WHERE match_id=mid);
    UPDATE trivia_session_answers SET answered_at=answered_at-interval '31 minutes'
        WHERE session_id IN (SELECT session_id FROM trivia_pvp_session_links WHERE match_id=mid);
    UPDATE trivia_pvp_horse_plans SET starts_at=starts_at-interval '31 minutes',finishes_at=finishes_at-interval '31 minutes' WHERE match_id=mid;
END $$;
DO $$
DECLARE m uuid[]; i integer; sid uuid; d record; planned integer; swept jsonb; unplayed uuid; solo uuid:=key_for(900);
BEGIN
    FOR i IN 1..3 LOOP m[i]:=(run(50+i,key_for(500+i),'confirm')#>>'{runback,matchId}')::uuid; END LOOP;
    PERFORM run(54,key_for(504),'confirm');
    m[4]:=(run(55,key_for(504),'confirm')#>>'{runback,matchId}')::uuid;
    PERFORM assert_ok(cardinality(array_remove(m,NULL))=4,'four live matches');

    -- 1 finishes with nothing correct and leaves. 2 finishes perfect and leaves.
    -- 3 leaves after five answers. 4 is the same exit against another person.
    PERFORM play(m[1],key_for(51),20,1);
    PERFORM play(m[2],key_for(52),20,0);
    sid:=play(m[3],key_for(53),5,0);
    PERFORM play(m[4],key_for(54),20,1);
    INSERT INTO trivia_sessions(id,user_id,mode,question_ids,expires_at) VALUES(solo,key_for(51),'daily','{}',now()-interval '1 hour');

    -- The stale sweep leaves a live match alone until its own deadline.
    swept:=trivia_expire_stale_sessions_v1(500);
    PERFORM assert_ok(coalesce(swept->>'pvp_settled','0')='0' AND (SELECT status='expired' FROM trivia_sessions WHERE id=solo),'solo only');
    FOR i IN 1..4 LOOP PERFORM pass_deadline(m[i]); END LOOP;

    -- A person past the deadline is still refused.
    SELECT question_id INTO STRICT unplayed FROM trivia_session_answers WHERE session_id=sid AND position=6;
    PERFORM assert_ok(trivia_session_answer_v3(sid,key_for(53),unplayed,0)->>'error'='session_expired','late player answer');

    -- The first player comes back and polls; the sweep reaches the rest.
    PERFORM assert_ok(trivia_pvp__advance_match(m[1],NULL)->>'state'='decided','returning player');
    swept:=trivia_expire_stale_sessions_v1(500);
    PERFORM assert_ok(swept->>'pvp_settled'='3' AND swept->>'pvp_failed'='0','sweep settles through the match');

    FOR i IN 1..3 LOOP
        SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[i];
        SELECT count(*) FILTER (WHERE (e->>'o')::integer=0) INTO planned
          FROM trivia_pvp_horse_plans p, jsonb_array_elements(p.plan) e WHERE p.match_id=m[i];
        PERFORM assert_ok((SELECT answers_recorded=20 FROM trivia_pvp_horse_plans WHERE match_id=m[i]),'every committed answer counts '||i);
        PERFORM assert_ok(d.player2_score=planned,'committed score stands '||i);
        PERFORM assert_ok((SELECT bool_and(a.answered_at<=s.expires_at) FROM trivia_session_answers a
            JOIN trivia_sessions s ON s.id=a.session_id JOIN trivia_pvp_session_links l ON l.session_id=s.id
            WHERE l.match_id=m[i] AND a.outcome IS NOT NULL),'recorded as of the committed instant '||i);
    END LOOP;
    SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[1];
    PERFORM assert_ok(NOT d.forfeit AND d.player1_score=0 AND d.winner_id=key_for(61),'leaving early never buys a forfeit');
    SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[2];
    PERFORM assert_ok(NOT d.forfeit AND d.player1_score=20 AND (d.winner_id=key_for(52) OR d.player2_score=20),'a real win is still a win');
    SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[3];
    PERFORM assert_ok(d.forfeit AND d.winner_id=key_for(63),'quitting loses to a finisher');
    SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[4];
    PERFORM assert_ok(d.forfeit AND d.winner_id=key_for(54),'the same rule between two people');

    PERFORM trivia_expire_stale_sessions_v1(500);
    PERFORM trivia_pvp__advance_match(m[1],NULL);
    PERFORM assert_ok((SELECT count(*)=4 AND count(DISTINCT mid)=4 FROM settlements),'one settlement per match');
    PERFORM assert_ok(NOT EXISTS (SELECT 1 FROM trivia_sessions s JOIN trivia_pvp_session_links l ON l.session_id=s.id
        WHERE l.match_id=ANY(m) AND s.status='open'),'no seat left open');
END $$;
