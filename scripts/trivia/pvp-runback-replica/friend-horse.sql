\set ON_ERROR_STOP on
SET request.jwt.claim.role='service_role';
-- A friend challenge can target a horse, and the challenger cannot tell (ledger 187).
-- The horse answers at its drawn instant, through the same bind a person's
-- acceptance uses; every payload the challenger can read is the same shape and
-- the same values as for a person.
INSERT INTO profiles(id,display_name,is_horse,horse_status,skill_tier)
    SELECT key_for(i),'Screen'||i,i IN (1004,1006,1008,1012,1014),CASE WHEN i=1008 THEN 'resting' ELSE 'available' END,'Regular'
      FROM generate_series(1001,1016)i;
INSERT INTO trivia_pvp_horse_personas(horse_id,active,category_strengths,pvp_appearances)
    SELECT key_for(i),true,'{}'::jsonb,0 FROM unnest(ARRAY[1004,1006,1008,1012,1014])i;
-- What a challenger can compare between two challenges: everything except the
-- identities, the code and the instants, which differ between any two challenges.
CREATE FUNCTION fc_view(j jsonb) RETURNS jsonb LANGUAGE sql AS $$
    SELECT (j - 'id' - 'challengeCode' - 'expiresAt' - 'createdAt' - 'challengerDisplayName' - 'challengedDisplayName' - 'matchId')
        || jsonb_build_object('hasMatch', j ? 'matchId' AND j->>'matchId' IS NOT NULL,
                              'namedOpponent', j->>'challengedDisplayName' IS NOT NULL)$$;
CREATE FUNCTION fc_item(owner uuid, code text) RETURNS jsonb LANGUAGE sql AS $$
    SELECT fc_view(i) FROM jsonb_array_elements(trivia_friend_challenge_list_v1(owner,50)->'items') i WHERE i->>'challengeCode'=code$$;
CREATE FUNCTION fc_get(owner uuid, code text) RETURNS jsonb LANGUAGE sql AS $$
    SELECT (trivia_friend_challenge_get_v1(code,owner) - 'challenge') || jsonb_build_object('challenge',
        fc_view(trivia_friend_challenge_get_v1(code,owner)->'challenge'))$$;
CREATE FUNCTION fc_same(p_code text, p_owner uuid, h_code text, h_owner uuid, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM assert_ok(fc_get(p_owner,p_code)=fc_get(h_owner,h_code),
        format('%s: get differs: person %s horse %s',what,fc_get(p_owner,p_code),fc_get(h_owner,h_code)));
    PERFORM assert_ok(fc_item(p_owner,p_code)=fc_item(h_owner,h_code),
        format('%s: list differs: person %s horse %s',what,fc_item(p_owner,p_code),fc_item(h_owner,h_code)));
    PERFORM assert_ok(trivia_friend_challenge_get_v1(h_code,h_owner)::text !~* 'horse|answer_at|answers'
        AND trivia_friend_challenge_list_v1(h_owner,50)::text !~* 'horse|answer_at|answers',what||': nothing names the horse');
END $$;
CREATE FUNCTION fc_due(owner uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN RETURN trivia_friend_challenge_horse_answers_due_v1(owner,NULL,25,false); END $$;
DO $$
DECLARE
    cp jsonb; ch jsonb; pcode text; hcode text; d jsonb; v_mid uuid; m record; a record; t timestamptz; i integer;
    c3 text; c4 text; c5 text; c6 text; dec record;
BEGIN
    -- Creating: the same refusal rules and the same payload, whoever the target is.
    PERFORM assert_ok(trivia_friend_challenge_create_v1(key_for(1003),10,30,key_for(1003))->>'error'='cannot_challenge_self','no self challenge');
    cp := trivia_friend_challenge_create_v1(key_for(1001),10,30,key_for(1002));
    ch := trivia_friend_challenge_create_v1(key_for(1003),10,30,key_for(1004));
    PERFORM assert_ok(ch->>'success'='true',format('a horse can be challenged: %s',ch));
    PERFORM assert_ok(fc_view(cp->'challenge')=fc_view(ch->'challenge') AND (cp-'challenge')=(ch-'challenge'),
        format('create payloads differ: %s / %s',cp,ch));
    PERFORM assert_ok(ch::text !~* 'horse|answer_at','the create payload names nothing');
    pcode := cp#>>'{challenge,challengeCode}'; hcode := ch#>>'{challenge,challengeCode}';
    PERFORM assert_ok((SELECT count(*)=1 FROM trivia_friend_challenge_horse_answers WHERE horse_id=key_for(1004)),'the answer is drawn');
    PERFORM assert_ok(NOT EXISTS (SELECT 1 FROM trivia_friend_challenge_horse_answers WHERE horse_id=key_for(1002)),'a person has no draw');

    -- Before its instant the horse has not answered: open, like a person still deciding.
    UPDATE trivia_friend_challenge_horse_answers SET answers=true,answer_at=clock_timestamp()+interval '1 minute'
     WHERE challenge_id=(ch#>>'{challenge,id}')::uuid;
    d := fc_due(key_for(1003));
    PERFORM assert_ok(jsonb_array_length(d->'bound')=0 AND (SELECT status='open' FROM trivia_friend_challenges WHERE challenge_code=hcode),
        'no acceptance before the drawn instant');
    PERFORM fc_same(pcode,key_for(1001),hcode,key_for(1003),'open');

    -- At its instant: accepted through the same bind, as a human_horse match with a plan.
    UPDATE trivia_friend_challenge_horse_answers SET answer_at=clock_timestamp()-interval '5 seconds'
     WHERE challenge_id=(ch#>>'{challenge,id}')::uuid;
    t := clock_timestamp();
    d := fc_due(key_for(1003));
    PERFORM assert_ok(jsonb_array_length(d->'bound')=1,format('accepted after the instant: %s',d));
    v_mid := (d#>>'{bound,0,matchId}')::uuid;
    SELECT * INTO m FROM trivia_pvp_matches WHERE id=v_mid;
    PERFORM assert_ok(m.match_kind='human_horse' AND m.player1_id=key_for(1003) AND m.player2_id=key_for(1004)
        AND m.horse_side=2 AND m.status='active' AND m.activated_at>=t,'bound now for a watching challenger');
    PERFORM assert_ok((SELECT count(*)=1 FROM trivia_pvp_horse_plans WHERE match_id=v_mid AND horse_id=key_for(1004)),'committed plan');
    PERFORM assert_ok((SELECT count(*) FILTER (WHERE NOT subsidy AND uid=key_for(1003) AND stake=10)=1
        AND count(*) FILTER (WHERE subsidy AND uid=key_for(1004) AND stake=10)=1 FROM holds WHERE holds.mid=v_mid),
        'the person''s stake is escrowed, the horse''s comes from the treasury');
    PERFORM assert_ok(jsonb_array_length(fc_due(key_for(1003))->'bound')=0,'answered once');
    -- Announced exactly once, however many readers poll.
    d := trivia_friend_challenge_horse_acceptances_announce_v1(key_for(1003),NULL,25);
    PERFORM assert_ok(jsonb_array_length(d->'items')=1 AND (d#>>'{items,0,matchId}')::uuid=v_mid
        AND (d#>>'{items,0,stakeAmount}')::int=10,format('announced once: %s',d));
    d := trivia_friend_challenge_horse_acceptances_announce_v1(key_for(1003),NULL,25);
    PERFORM assert_ok(jsonb_array_length(d->'items')=0,'never announced twice');
    PERFORM assert_ok(trivia_friend_challenge_accept_v1(key_for(1002),pcode)->>'success'='true','the person accepts');
    PERFORM fc_same(pcode,key_for(1001),hcode,key_for(1003),'accepted');

    -- Settles on the answers like any match: the challenger plays all twenty.
    PERFORM play(v_mid,key_for(1003),20,0);
    PERFORM pass_deadline(v_mid);
    PERFORM trivia_pvp__advance_match(v_mid,NULL);
    SELECT * INTO STRICT dec FROM trivia_pvp_settlement_decisions WHERE match_id=v_mid;
    PERFORM assert_ok(dec.decision_kind IN ('win','tie') AND NOT dec.forfeit,format('settled on the answers: %s',to_jsonb(dec)));
    PERFORM assert_ok((SELECT player1_score=20 FROM trivia_pvp_matches WHERE id=v_mid),'twenty answers scored');

    -- An away challenger: the match started when the horse answered, exactly as a
    -- person's acceptance would have, with its 30-minute window from then.
    c3 := trivia_friend_challenge_create_v1(key_for(1005),10,30,key_for(1006))#>>'{challenge,challengeCode}';
    UPDATE trivia_friend_challenge_horse_answers SET answers=true,answer_at=clock_timestamp()-interval '10 minutes'
     WHERE horse_id=key_for(1006) RETURNING * INTO a;
    d := fc_due(key_for(1005));
    v_mid := (d#>>'{bound,0,matchId}')::uuid;
    SELECT * INTO m FROM trivia_pvp_matches WHERE id=v_mid;
    PERFORM assert_ok(m.activated_at=a.answer_at AND m.deadline_at=a.answer_at+interval '1800 seconds','bound at the drawn instant');
    -- The away challenger never opens a question.
    PERFORM pass_deadline(v_mid);
    PERFORM trivia_pvp__advance_match(v_mid,NULL);
    SELECT * INTO STRICT dec FROM trivia_pvp_settlement_decisions WHERE match_id=v_mid;
    PERFORM assert_ok(dec.decision_kind='refund' AND dec.winner_id IS NULL,'an absent challenger is not charged, horse or person');

    -- An answer nobody read while it could be played is tried again later.
    c5 := trivia_friend_challenge_create_v1(key_for(1013),10,30,key_for(1012))#>>'{challenge,challengeCode}';
    UPDATE trivia_friend_challenge_horse_answers SET answers=true,answer_at=clock_timestamp()-interval '26 minutes'
     WHERE horse_id=key_for(1012);
    d := fc_due(key_for(1013));
    PERFORM assert_ok(jsonb_array_length(d->'bound')=0
        AND (SELECT outcome IS NULL AND attempts=1 AND answer_at>clock_timestamp() FROM trivia_friend_challenge_horse_answers WHERE horse_id=key_for(1012)),
        'an unseen answer is retried');

    -- A busy horse tries again later; an unavailable one never answers, and its
    -- invitation expires like a person's that was never answered.
    INSERT INTO trivia_pvp_active_seats VALUES(key_for(1014),gen_random_uuid());
    c6 := trivia_friend_challenge_create_v1(key_for(1015),10,30,key_for(1014))#>>'{challenge,challengeCode}';
    UPDATE trivia_friend_challenge_horse_answers SET answers=true,answer_at=clock_timestamp()-interval '2 seconds' WHERE horse_id=key_for(1014);
    PERFORM fc_due(key_for(1015));
    PERFORM assert_ok((SELECT outcome IS NULL AND outcome_reason='horse_in_match' AND answer_at>clock_timestamp()
        FROM trivia_friend_challenge_horse_answers WHERE horse_id=key_for(1014)),'a busy horse retries');
    DELETE FROM trivia_pvp_active_seats WHERE user_id=key_for(1014);

    c4 := trivia_friend_challenge_create_v1(key_for(1007),10,30,key_for(1008))#>>'{challenge,challengeCode}';
    pcode := trivia_friend_challenge_create_v1(key_for(1009),10,30,key_for(1010))#>>'{challenge,challengeCode}';
    UPDATE trivia_friend_challenge_horse_answers SET answers=true,answer_at=clock_timestamp()-interval '2 seconds' WHERE horse_id=key_for(1008);
    d := fc_due(key_for(1007));
    PERFORM assert_ok(jsonb_array_length(d->'bound')=0 AND (SELECT outcome='lapsed' AND outcome_reason='horse_unavailable'
        FROM trivia_friend_challenge_horse_answers WHERE horse_id=key_for(1008)),'an unavailable horse never accepts');
    PERFORM fc_same(pcode,key_for(1009),c4,key_for(1007),'unanswered and open');
    UPDATE trivia_friend_challenges SET expires_at=clock_timestamp()-interval '1 second',created_at=created_at-interval '31 minutes'
     WHERE challenge_code IN (pcode,c4);
    PERFORM fc_same(pcode,key_for(1009),c4,key_for(1007),'expired');

    -- The hourly stale sweep is a reader too.
    UPDATE trivia_friend_challenge_horse_answers SET answers=true,answer_at=clock_timestamp()-interval '2 minutes'
     WHERE horse_id=key_for(1012);
    PERFORM trivia_expire_stale_sessions_v1(10);
    PERFORM assert_ok((SELECT status='accepted' AND match_id IS NOT NULL FROM trivia_friend_challenges WHERE challenge_code=c5),
        'the hourly sweep answers a due invitation');
    -- The cron announces what its sweep accepted, once.
    d := trivia_friend_challenge_horse_acceptances_announce_v1(NULL,NULL,25);
    PERFORM assert_ok((SELECT count(*) FROM jsonb_array_elements(d->'items') e(v) WHERE e.v->>'challengeCode'=c5)=1,'the sweep''s acceptance is announced');
    PERFORM assert_ok(jsonb_array_length(trivia_friend_challenge_horse_acceptances_announce_v1(NULL,NULL,25)->'items')=0,'and only once');

    -- The open-challenge limit counts a horse target like any other.
    FOR i IN 1..5 LOOP
        PERFORM assert_ok(trivia_friend_challenge_create_v1(key_for(1016),10,30,key_for(1014))->>'success'='true','open '||i);
    END LOOP;
    PERFORM assert_ok(trivia_friend_challenge_create_v1(key_for(1016),10,30,key_for(1014))->>'error'='too_many_open_challenges','limit');

    -- A browser role reaches none of it.
    PERFORM assert_ok(NOT has_table_privilege('authenticated','trivia_friend_challenge_horse_answers','SELECT')
        AND NOT has_function_privilege('authenticated','trivia_friend_challenge_horse_answers_due_v1(uuid,text,integer,boolean)','EXECUTE'),
        'server-side only');
END $$;
