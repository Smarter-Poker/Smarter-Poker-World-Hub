\set ON_ERROR_STOP on
SET request.jwt.claim.role='service_role';
-- A horse answers a rematch the way a person does (ledger 193): the same
-- pending invitation, a later answer through the same pairing, and a rematch it
-- will not play is one it never answers, never an instant refusal.
INSERT INTO profiles(id,display_name,is_horse,horse_status,skill_tier)
    SELECT key_for(i),'Screen'||i,i=2002,'available','Regular' FROM generate_series(2001,2005)i;
INSERT INTO trivia_pvp_matches(id,player1_id,player2_id,stake_amount,status,completed_at,engine_version,match_kind,rules_version_id)
    SELECT key_for(i),key_for(CASE i WHEN 2101 THEN 2001 WHEN 2102 THEN 2003 WHEN 2104 THEN 2003 WHEN 2105 THEN 2005 ELSE 2004 END),
        key_for(CASE WHEN i=2102 THEN 2004 ELSE 2002 END),10,'complete',clock_timestamp(),'pvp-v2',
        CASE WHEN i=2102 THEN 'human_human' ELSE 'human_horse' END,'pvp.standard@2' FROM generate_series(2101,2106)i;
INSERT INTO trivia_pvp_settlement_decisions SELECT id,'win',player1_id FROM trivia_pvp_matches WHERE id IN
    (SELECT key_for(i) FROM generate_series(2101,2106)i);
INSERT INTO trivia_pvp_horse_personas(horse_id,active,category_strengths,last_pvp_match_id,pvp_appearances)
    VALUES(key_for(2002),true,'{}'::jsonb,key_for(2101),0);
CREATE FUNCTION rb_view(j jsonb) RETURNS jsonb LANGUAGE sql AS $$
    SELECT (j->'runback') - 'sourceMatchId' - 'seriesId' - 'expiresAt' - 'opponentName' - 'matchId'$$;
CREATE FUNCTION rb_answer(src integer) RETURNS trivia_pvp_runback_horse_answers LANGUAGE sql AS $$
    SELECT * FROM trivia_pvp_runback_horse_answers WHERE source_match_id=key_for(src)$$;
DO $$
DECLARE
    p jsonb; h jsonb; v_mid uuid; a trivia_pvp_runback_horse_answers; m record;
BEGIN
    -- Confirming: the same pending invitation, whoever the opponent is.
    p:=run(2003,key_for(2102),'confirm');
    h:=run(2001,key_for(2101),'confirm');
    PERFORM assert_ok(h#>>'{runback,status}'='pending' AND h#>>'{runback,matchId}' IS NULL,'a horse rematch is pending, not paired at once');
    PERFORM assert_ok(rb_view(p)=rb_view(h),format('same payload: person %s horse %s',rb_view(p),rb_view(h)));
    PERFORM assert_ok(h::text !~* 'horse|answer_at|answers"','nothing names the horse');
    PERFORM assert_ok(NOT EXISTS (SELECT 1 FROM holds WHERE uid=key_for(2001)),'no escrow before the answer');
    a:=rb_answer(2101);
    PERFORM assert_ok(a.horse_id=key_for(2002) AND a.outcome IS NULL AND a.answers=(a.answer_at IS NOT NULL),'answer drawn once');
    PERFORM assert_ok(NOT a.answers OR a.answer_at BETWEEN clock_timestamp()+interval '3 seconds'
        AND (SELECT expires_at-interval '3 seconds' FROM trivia_pvp_runbacks WHERE source_match_id=key_for(2101)),'person-like instant');
    -- The person's rematch pairs when the other person confirms, unchanged.
    p:=run(2004,key_for(2102),'confirm');
    PERFORM assert_ok(p#>>'{runback,status}'='paired','a rematch between two people is unchanged');

    -- Before the drawn instant: still pending, nothing bound.
    UPDATE trivia_pvp_runback_horse_answers SET answers=true,answer_at=clock_timestamp()+interval '1 minute' WHERE source_match_id=key_for(2101);
    PERFORM assert_ok(run(2001,key_for(2101))#>>'{runback,status}'='pending','not before its instant');
    PERFORM assert_ok(run(2001,NULL)#>>'{runback,status}'='pending','the open rematch is found without its id');
    -- At its instant, the person's own read pairs it through the same pairing.
    UPDATE trivia_pvp_runback_horse_answers SET answer_at=clock_timestamp()-interval '1 second' WHERE source_match_id=key_for(2101);
    h:=run(2001,NULL);
    v_mid:=(h#>>'{runback,matchId}')::uuid;
    PERFORM assert_ok(h#>>'{runback,status}'='paired' AND v_mid IS NOT NULL,format('paired at its instant: %s',h));
    SELECT * INTO m FROM trivia_pvp_matches WHERE id=v_mid;
    PERFORM assert_ok(m.match_kind='human_horse' AND m.player1_id=key_for(2001) AND m.player2_id=key_for(2002),'the same horse, the same kind');
    PERFORM assert_ok((SELECT count(*)=1 FROM holds WHERE mid=v_mid AND uid=key_for(2001))
        AND (SELECT count(*)=1 FROM holds WHERE mid=v_mid AND subsidy),'the person''s stake and the treasury''s');
    a:=rb_answer(2101);
    PERFORM assert_ok(a.outcome='accepted' AND a.match_id=v_mid AND a.attempts=1,'answer recorded');
    PERFORM assert_ok(run(2001,key_for(2101))=h,'one pairing');

    -- A rematch it will not play (a finished series) is one it never answers.
    PERFORM settle(v_mid,1);
    h:=run(2001,v_mid,'confirm');
    PERFORM assert_ok(h#>>'{runback,status}'='pending',format('never refused at once: %s',h));
    SELECT * INTO a FROM trivia_pvp_runback_horse_answers WHERE source_match_id=v_mid;
    PERFORM assert_ok(NOT a.answers AND a.answer_at IS NULL,'drawn as never answering');
    UPDATE trivia_pvp_runbacks SET offered_at=clock_timestamp()-interval '10 minutes',expires_at=clock_timestamp()-interval '5 minutes'
     WHERE source_match_id=v_mid;
    PERFORM assert_ok(run(2001,v_mid)#>>'{runback,status}'='expired','it expires unanswered, like a person''s');

    -- Busy at its instant: tried again a moment later, then paired.
    UPDATE trivia_pvp_horse_personas SET last_pvp_match_id=key_for(2104) WHERE horse_id=key_for(2002);
    PERFORM assert_ok(run(2003,key_for(2104),'confirm')#>>'{runback,status}'='pending','second person pending');
    UPDATE trivia_pvp_runback_horse_answers SET answers=true,answer_at=clock_timestamp()-interval '1 second' WHERE source_match_id=key_for(2104);
    INSERT INTO trivia_pvp_active_seats VALUES(key_for(2003),gen_random_uuid());
    PERFORM assert_ok(run(2003,key_for(2104))#>>'{runback,status}'='pending','busy: still pending');
    a:=rb_answer(2104);
    PERFORM assert_ok(a.outcome IS NULL AND a.attempts=1 AND a.answer_at>clock_timestamp(),'busy: tried again later');
    PERFORM assert_ok(NOT EXISTS (SELECT 1 FROM holds WHERE uid=key_for(2003) AND mid NOT IN
        (SELECT match_id FROM trivia_pvp_runbacks WHERE source_match_id=key_for(2102))),'busy: nothing bound');
    DELETE FROM trivia_pvp_active_seats WHERE user_id=key_for(2003);
    UPDATE trivia_pvp_runback_horse_answers SET answer_at=clock_timestamp()-interval '1 second' WHERE source_match_id=key_for(2104);
    PERFORM assert_ok(run(2003,key_for(2104))#>>'{runback,status}'='paired','retry pairs');
    PERFORM assert_ok((rb_answer(2104)).attempts=2 AND (rb_answer(2104)).outcome='accepted','second attempt recorded');

    -- Three busy tries in all, then it never answers.
    UPDATE trivia_pvp_horse_personas SET last_pvp_match_id=key_for(2105) WHERE horse_id=key_for(2002);
    PERFORM run(2005,key_for(2105),'confirm');
    INSERT INTO trivia_pvp_active_seats VALUES(key_for(2005),gen_random_uuid());
    UPDATE trivia_pvp_runback_horse_answers SET answers=true,answer_at=clock_timestamp()-interval '1 second',attempts=2
     WHERE source_match_id=key_for(2105);
    PERFORM assert_ok(run(2005,key_for(2105))#>>'{runback,status}'='pending','third busy try');
    a:=rb_answer(2105);
    PERFORM assert_ok(a.outcome='lapsed' AND a.attempts=3,'lapsed after three tries');
    DELETE FROM trivia_pvp_active_seats WHERE user_id=key_for(2005);
    PERFORM assert_ok(run(2005,key_for(2105))#>>'{runback,status}'='pending','a lapsed answer never pairs');

    -- Cancelled while the horse is deciding: the answer never lands.
    UPDATE trivia_pvp_horse_personas SET last_pvp_match_id=key_for(2106) WHERE horse_id=key_for(2002);
    PERFORM run(2004,key_for(2106),'confirm');
    UPDATE trivia_pvp_runback_horse_answers SET answers=true,answer_at=clock_timestamp()+interval '1 minute' WHERE source_match_id=key_for(2106);
    PERFORM assert_ok(run(2004,key_for(2106),'cancel')#>>'{runback,status}'='cancelled','cancel');
    PERFORM assert_ok((rb_answer(2106)).outcome='lapsed' AND (rb_answer(2106)).outcome_reason='cancelled','cancel closes the answer');

    -- No API role can read the answers or draw a delay.
    PERFORM assert_ok(NOT has_table_privilege('anon','trivia_pvp_runback_horse_answers','SELECT')
        AND NOT has_table_privilege('authenticated','trivia_pvp_runback_horse_answers','SELECT')
        AND NOT has_table_privilege('service_role','trivia_pvp_runback_horse_answers','SELECT')
        AND NOT has_function_privilege('anon','trivia_pvp__runback_horse_delay_seconds()','EXECUTE')
        AND NOT has_function_privilege('authenticated','trivia_pvp__runback_horse_delay_seconds()','EXECUTE'),'server side only');
END $$;
