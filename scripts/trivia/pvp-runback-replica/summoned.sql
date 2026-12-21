\set ON_ERROR_STOP on
SET request.jwt.claim.role='service_role';
-- A seat bound while its player was away is a no-contest if it never opens a
-- question. The seat whose own action bound the match keeps the ordinary rule.
INSERT INTO profiles(id,display_name,is_horse) SELECT key_for(i),'Screen'||i,false FROM generate_series(81,86)i;
INSERT INTO trivia_pvp_matches(id,player1_id,player2_id,stake_amount,status,completed_at,engine_version,match_kind,rules_version_id)
    SELECT key_for(800+i),key_for(79+2*i),key_for(80+2*i),10,'complete',clock_timestamp(),'pvp-v2','human_human','pvp.standard@2'
      FROM generate_series(1,3)i;
INSERT INTO trivia_pvp_settlement_decisions(match_id,decision_kind,winner_id) SELECT id,'win',player1_id
    FROM trivia_pvp_matches WHERE id IN (SELECT key_for(800+i) FROM generate_series(1,3)i);
DO $$
DECLARE m uuid[]; i integer; d record; sid uuid;
BEGIN
    -- 1: 81 offers a runback and leaves; 82 confirms, which binds the match, and plays.
    -- 2: 83 offers and plays; 84 confirms and never plays.
    -- 3: 85 and 86 are paired, 85 is recorded as the friend challenge's challenger
    --    who never came back; 86 accepted and plays.
    FOR i IN 1..3 LOOP
        PERFORM run(79+2*i,key_for(800+i),'confirm');
        m[i]:=(run(80+2*i,key_for(800+i),'confirm')#>>'{runback,matchId}')::uuid;
    END LOOP;
    PERFORM assert_ok(cardinality(array_remove(m,NULL))=3,'three live matches');
    DELETE FROM trivia_pvp_runbacks WHERE match_id=m[3];
    INSERT INTO trivia_friend_challenges(challenge_code,challenger_id,challenged_user_id,stake_amount,status,match_id)
        VALUES('NOSHOW01',key_for(85),key_for(86),10,'accepted',m[3]);
    PERFORM play(m[1],key_for(82),20,1);
    PERFORM play(m[2],key_for(83),20,1);
    PERFORM play(m[3],key_for(86),20,1);
    FOR i IN 1..3 LOOP PERFORM pass_deadline(m[i]); PERFORM trivia_pvp__advance_match(m[i],NULL); END LOOP;

    SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[1];
    PERFORM assert_ok(d.decision_kind='refund' AND d.winner_id IS NULL AND NOT d.forfeit,'an absent offerer is not charged');
    PERFORM assert_ok((SELECT jsonb_array_length(plan->'refunds')=2 AND jsonb_array_length(plan->'payouts')=0
        FROM settlements WHERE mid=m[1]),'both stakes go back');
    SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[2];
    PERFORM assert_ok(d.decision_kind='win' AND d.winner_id=key_for(83),'confirming and sitting out still loses');
    SELECT * INTO STRICT d FROM trivia_pvp_settlement_decisions WHERE match_id=m[3];
    PERFORM assert_ok(d.decision_kind='refund' AND d.winner_id IS NULL,'an absent challenger is not charged');
END $$;
