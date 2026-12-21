\set ON_ERROR_STOP on
SET request.jwt.claim.role='service_role';
CREATE FUNCTION assert_ok(ok boolean, why text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'assertion failed: %',why; END IF; END $$;
CREATE FUNCTION key_for(n integer) RETURNS uuid LANGUAGE sql AS $$SELECT md5(n::text)::uuid$$;
CREATE FUNCTION run(uid integer,mid uuid,act text DEFAULT 'status',fmt text DEFAULT 'rematch',
    stake integer DEFAULT 10,enabled boolean DEFAULT true) RETURNS jsonb LANGUAGE sql AS $$
    SELECT trivia_pvp_runback_v1(key_for(uid),mid,act,fmt,stake,'pvp.standard@2',enabled)$$;
CREATE FUNCTION settle(mid uuid,winner integer) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO trivia_pvp_settlement_decisions VALUES(mid,CASE WHEN winner=0 THEN 'tie' ELSE 'win' END,key_for(nullif(winner,0)));
    UPDATE trivia_pvp_matches SET status='complete',completed_at=clock_timestamp() WHERE id=mid;
END $$;
INSERT INTO profiles(id,display_name,is_horse) SELECT key_for(i),'Screen'||i,i=3 FROM generate_series(1,4)i;
INSERT INTO trivia_pvp_matches(id,player1_id,player2_id,stake_amount,status,completed_at,engine_version,match_kind,rules_version_id)
    SELECT key_for(i),key_for(1),key_for(CASE WHEN i=20 THEN 3 ELSE 2 END),10,'complete',clock_timestamp(),
        'pvp-v2',CASE WHEN i=20 THEN 'human_horse' ELSE 'human_human' END,'pvp.standard@2' FROM generate_series(10,21)i;
INSERT INTO trivia_pvp_settlement_decisions SELECT id,'win',player1_id FROM trivia_pvp_matches;
INSERT INTO trivia_pvp_horse_personas(horse_id,active,last_pvp_match_id) VALUES(key_for(3),true,key_for(20));
DO $$
DECLARE
    a jsonb; b jsonb; mid uuid; n integer;
BEGIN
    PERFORM assert_ok(run(4,key_for(10),'confirm')->>'error'='match_not_found','non-participant');
    PERFORM assert_ok(run(1,key_for(10),'confirm','rematch',25)->>'error'='terms_mismatch','stake change');
    PERFORM assert_ok(run(1,key_for(10))#>>'{runback,status}'='available','available');
    a:=run(1,key_for(10),'confirm');
    PERFORM assert_ok(a#>>'{runback,status}'='pending' AND a#>>'{runback,opponentName}'='Screen2','pending');
    PERFORM assert_ok(run(1,key_for(10),'confirm')=a,'same voter replay');
    PERFORM assert_ok((SELECT count(*)=0 FROM holds),'no escrow on invite');
    b:=run(2,NULL);
    PERFORM assert_ok(b#>>'{runback,opponentName}'='Screen1' AND b#>>'{runback,canConfirm}'='true','incoming invitation');
    PERFORM assert_ok(run(2,key_for(10),'confirm','sudden_death')->>'error'='terms_mismatch','format swap');
    PERFORM set_config('test.fail_second','yes',true);
    PERFORM assert_ok(run(2,key_for(10),'confirm')->>'error'='insufficient_funds','second hold failed');
    PERFORM assert_ok((SELECT count(*)=0 FROM holds) AND (SELECT count(*)=0 FROM trivia_pvp_queue),'atomic refusal');
    PERFORM set_config('test.fail_second','no',true);
    b:=run(2,key_for(10),'confirm');
    mid:=(b#>>'{runback,matchId}')::uuid;
    PERFORM assert_ok(b#>>'{runback,status}'='paired' AND run(2,key_for(10),'confirm')=b,'one pairing');
    PERFORM assert_ok(run(1,key_for(10),'cancel')->>'error'='invitation_closed','late cancel');
    PERFORM assert_ok((SELECT count(*)=2 AND sum(stake)=20 FROM holds WHERE holds.mid=(b#>>'{runback,matchId}')::uuid),'two committed stakes');
    PERFORM assert_ok((SELECT count(*)=4 AND bool_and(payload='{"type":"state_change","action":"runback"}'::jsonb)
        FROM notices),'one invalidation per transition and user');
    PERFORM settle(mid,1);
    PERFORM assert_ok(run(1,mid)#>>'{runback,nextFormat}' IS NULL,'no auto reenroll');
    PERFORM assert_ok(run(1,mid,'confirm')#>>'{runback,status}'='pending','human repeat');
    PERFORM assert_ok(run(2,mid,'cancel')#>>'{runback,status}'='cancelled','decline');
    PERFORM assert_ok(run(2,mid,'confirm')->>'error'='invitation_closed','no replay after cancel');
    PERFORM run(1,key_for(11),'confirm');
    UPDATE trivia_pvp_runbacks SET offered_at=now()-interval '10 minutes', expires_at=now()-interval '5 minutes' WHERE source_match_id=key_for(11);
    PERFORM assert_ok(run(2,key_for(11),'confirm')->>'error'='invitation_closed','expired');
    FOR n IN 2..3 LOOP
        mid:=key_for(10+n);
        FOR k IN 1..n LOOP
            a:=run(1,mid,'confirm',CASE WHEN n=2 THEN 'best_of_three' ELSE 'best_of_five' END);
            b:=run(2,mid,'confirm',CASE WHEN n=2 THEN 'best_of_three' ELSE 'best_of_five' END);
            mid:=(b#>>'{runback,matchId}')::uuid;
            PERFORM assert_ok((b#>>'{runback,gameNumber}')::int=k,'game progression');
            PERFORM settle(mid,1);
            b:=run(2,mid);
            PERFORM assert_ok((b#>>'{runback,opponentWins}')::int=k AND b#>>'{runback,myWins}'='0','viewer scores');
            PERFORM assert_ok((b#>>'{runback,nextFormat}' IS NULL)=(n=k),'early clinch');
            PERFORM assert_ok(b#>>'{runback,canConfirm}'='true','explicit continuation or rematch available');
            IF k<n THEN PERFORM assert_ok(run(1,mid,'confirm','rematch')->>'error'='terms_mismatch','no format switch'); END IF;
        END LOOP;
    END LOOP;
    PERFORM assert_ok(run(1,key_for(20),'confirm','rematch',10,false)->>'error'='opponent_unavailable','release gate');
    PERFORM set_config('test.fail_subsidy','yes',true);
    PERFORM assert_ok(run(1,key_for(20),'confirm')->>'error'='opponent_unavailable','treasury failure');
    PERFORM assert_ok(NOT EXISTS(SELECT 1 FROM trivia_pvp_runbacks WHERE source_match_id=key_for(20)),'no partial reservation');
    PERFORM set_config('test.fail_subsidy','no',true);
    a:=run(1,key_for(20),'confirm');
    mid:=(a#>>'{runback,matchId}')::uuid;
    PERFORM assert_ok(a#>>'{runback,status}'='paired' AND a#>>'{runback,opponentName}'='Screen3','exact opponent');
    PERFORM assert_ok((SELECT count(*)=1 FROM holds WHERE subsidy),'single subsidy');
    PERFORM settle(mid,1);
    PERFORM assert_ok(run(1,mid,'confirm')->>'error'='opponent_unavailable','subsidy chain prevented');
END $$;

DO $$
DECLARE
    sid1 uuid; sid2 uuid; mid uuid; q uuid[]; a jsonb; b jsonb; snap jsonb;
BEGIN
    FOR i IN 14..15 LOOP
        PERFORM run(1,key_for(i),'confirm','sudden_death');
        b:=run(2,key_for(i),'confirm','sudden_death');
        mid:=(b#>>'{runback,matchId}')::uuid;
        SELECT session_id INTO STRICT sid1 FROM trivia_pvp_session_links WHERE match_id=mid AND side=1;
        SELECT session_id INTO STRICT sid2 FROM trivia_pvp_session_links WHERE match_id=mid AND side=2;
        SELECT question_ids INTO q FROM trivia_sessions WHERE id=sid1;
        snap:=trivia_session_view_v3(sid1,key_for(1));
        PERFORM assert_ok(snap->>'suddenDeath'='true' AND snap#>>'{questions,0,question}'='Q1' AND
            snap#>'{questions,1}'='{"position":2,"state":"locked"}'::jsonb,'only first question');
        PERFORM assert_ok(trivia_session_submit_v3(sid1,key_for(1))->>'success'='false','early submit');
        PERFORM assert_ok(trivia_session_answer_v3(sid2,key_for(2),q[2],0)->>'recorded'='false','future answer');
        FOR k IN 1..(CASE WHEN i=14 THEN 3 ELSE 20 END) LOOP
            IF i=14 AND k=2 THEN INSERT INTO trivia_question_quarantine VALUES(q[k],NULL); END IF;
            a:=trivia_session_answer_v3(sid1,key_for(1),q[k],0);
            PERFORM assert_ok(a->>'recorded'='true' AND NOT a?'wasCorrect','sealed answer');
            PERFORM assert_ok(run(1,mid)#>>'{runback,answeredCurrent}'='true','restored wait');
            PERFORM assert_ok((trivia_pvp__dto(key_for(2),NULL,true)#>>'{match,opponent,answered}')::integer=k,'live paired progress');
            PERFORM assert_ok(trivia_session_answer_v3(sid1,key_for(1),q[k],1)->>'storedDisplayIndex'='0','first answer wins');
            b:=trivia_session_answer_v3(sid2,key_for(2),q[k],CASE WHEN i=14 AND k>=2 THEN 1 ELSE 0 END);
            PERFORM assert_ok(b->>'recorded'='true','second sealed answer');
        END LOOP;
        PERFORM assert_ok((SELECT count(*)=2 FROM trivia_sessions WHERE id IN (sid1,sid2) AND status='submitted'),'closed both');
        PERFORM assert_ok((SELECT correct_count=CASE WHEN i=14 THEN 2 ELSE 20 END FROM trivia_sessions WHERE id=sid1),'void excluded');
        PERFORM assert_ok((SELECT correct_count=CASE WHEN i=14 THEN 1 ELSE 20 END FROM trivia_sessions WHERE id=sid2),'winner or tie');
        PERFORM assert_ok(trivia_session_submit_v3(sid1,key_for(1))->>'replayed'='true','replay settlement');
        PERFORM assert_ok(trivia_post_settlement_review_v1(key_for(1),sid1)->>'success'='false','review locked');
        PERFORM settle(mid,CASE WHEN i=14 THEN 1 ELSE 0 END);
        PERFORM assert_ok((trivia_pvp__dto(key_for(1),NULL,true)#>>'{match,question_count}')::integer=
            CASE WHEN i=14 THEN 3 ELSE 20 END,'only played questions count');
        snap:=trivia_post_settlement_review_v1(key_for(1),sid1);
        PERFORM assert_ok(jsonb_array_length(snap->'items')=CASE WHEN i=14 THEN 3 ELSE 20 END,'hide unplayed rows');
    END LOOP;
END $$;

-- Ordinary sessions keep the original roster and answer contract intact.
DO $$
DECLARE sid uuid; q uuid[]; mid uuid;
BEGIN
    SELECT match_id INTO STRICT mid FROM trivia_pvp_runbacks WHERE source_match_id=key_for(10);
    SELECT session_id INTO STRICT sid FROM trivia_pvp_session_links WHERE match_id=mid AND side=1;
    SELECT question_ids INTO q FROM trivia_sessions WHERE id=sid;
    PERFORM assert_ok(trivia_session_view_v3(sid,key_for(1))#>>'{questions,19,question}'='Q20','regular roster intact');
    PERFORM assert_ok(trivia_session_answer_v3(sid,key_for(1),q[2],1)->>'recorded'='true','regular answers unchanged');
    PERFORM assert_ok(trivia_session_submit_v3(sid,key_for(1))->>'success'='true','regular submit unchanged');
    PERFORM assert_ok(run(1,key_for(16),'confirm')#>>'{runback,status}'='pending','concurrency setup');
    PERFORM assert_ok(run(1,key_for(17),'confirm')->>'error'='invitation_pending','one pending offer');
END $$;

-- Exercise the shipped solver, committed blind planner and matching driver.
DO $$
DECLARE
    q text := 'Blinds are 100 and 200, and your stack is 5,000. How many big blinds is your stack?';
    seed bytea := extensions.digest('test seed','sha256');
    n integer;
    mid uuid;
    sid uuid;
    first_q uuid;
    played integer;
    b jsonb;
BEGIN
    PERFORM assert_ok(trivia_pvp__blind_solve(q,'["25","50","10"]')=0,'known stack');
    PERFORM assert_ok(trivia_pvp__blind_solve(q,'["50","10","25"]')=2,'permutation');
    PERFORM assert_ok(trivia_pvp__blind_solve(q,'["25","25","50"]') IS NULL,'ambiguous');
    PERFORM assert_ok(trivia_pvp__blind_solve('Unknown question','["25","50","10"]') IS NULL,'unknown');
    PERFORM assert_ok(trivia_pvp__blind_solve('The pot is 100. You face 50. What share of the time must your call win?',
        '["50%","25%","33%"]')=1,'pot odds');
    PERFORM assert_ok(trivia_pvp__blind_solve('The board is Ah Kh Qh Jh 3d. You hold Th 2s. What is your best five-card hand?',
        '["Flush","Straight","Royal flush"]')=2,'royal');
    PERFORM assert_ok(trivia_pvp__blind_solve('The board is Ac 2s 3d 4h 9d. You hold 5h 7h. What is your best five-card hand?',
        '["Straight, five-high","Straight, seven-high"]')=0,'wheel');
    PERFORM assert_ok(trivia_pvp__blind_solve('The board is As As 3d 4h 9d. You hold 5h 7h. What is your best five-card hand?',
        '["Straight, five-high","One pair, aces"]') IS NULL,'duplicate card');
    PERFORM assert_ok(trivia_pvp__blind_solve('Two players have 100 chips each. Using the Malmuth-Harville ICM model for $80 and $20?',
        '["$20","$50","$80"]')=1,'even stacks');
    PERFORM assert_ok((SELECT bool_and(trivia_pvp__blind_choice(q,'["10","25","50"]',seed,i)=1)
        FROM generate_series(1,60)i),'internal permutations return correct original position');
    SELECT count(DISTINCT trivia_pvp__blind_choice('Unknown','["A","B","C"]',seed,i))
      INTO n FROM generate_series(1,60)i;
    PERFORM assert_ok(n=3,'fallback uses all options');
    PERFORM assert_ok(NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace
        AND p.proname IN ('trivia_pvp__blind_solve','trivia_pvp__blind_rank','trivia_pvp__blind_choice',
            'trivia_pvp__build_horse_plan','trivia_pvp__bind_match','trivia_session_view_base_v3',
            'trivia_session_answer_base_v3','trivia_session_submit_base_v3','trivia_post_settlement_review_base_v1')
        AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE')
          OR has_function_privilege('service_role',p.oid,'EXECUTE'))),'no direct access');

    UPDATE trivia_pvp_matches SET player1_id=key_for(4),player2_id=key_for(3),match_kind='human_horse' WHERE id=key_for(19);
    UPDATE trivia_pvp_horse_personas SET last_pvp_match_id=key_for(19) WHERE horse_id=key_for(3);
    b:=run(4,key_for(19),'confirm','sudden_death');
    mid:=(b#>>'{runback,matchId}')::uuid;
    PERFORM assert_ok((SELECT model->>'version'='pvp-blind/1' AND jsonb_array_length(plan)=20
        FROM trivia_pvp_horse_plans WHERE match_id=mid),'actual plan commitment');
    PERFORM trivia_pvp__drive_match(mid,clock_timestamp()+interval '25 minutes');
    PERFORM assert_ok((SELECT answers_recorded=1 FROM trivia_pvp_horse_plans WHERE match_id=mid),'cannot run ahead');
    SELECT session_id INTO STRICT sid FROM trivia_pvp_session_links WHERE match_id=mid AND side=1;
    SELECT a.question_id,a.display_index INTO STRICT first_q,played FROM trivia_session_answers a
        JOIN trivia_pvp_session_links l USING(session_id) WHERE l.match_id=mid AND l.side=2 AND a.position=1;
    PERFORM trivia_session_answer_v3(sid,key_for(4),first_q,1-played);
    PERFORM trivia_pvp__drive_match(mid,clock_timestamp()+interval '25 minutes');
    PERFORM assert_ok((SELECT count(*)=2 FROM trivia_sessions s JOIN trivia_pvp_session_links l ON l.session_id=s.id
        WHERE l.match_id=mid AND s.status='submitted'),'first difference terminal');
    PERFORM assert_ok((SELECT answers_recorded=1 FROM trivia_pvp_horse_plans WHERE match_id=mid),'no play after close');
END $$;
