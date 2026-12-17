-- Tournament surface for the horse timing qualification (ledger 180). The
-- open, answer, submit, grade, seat sync, resolve and driver functions are the
-- shipped ones; bracket placement, events and round closing are stand-ins.
ALTER TABLE trivia_session_results ADD outcome text, ADD total integer, ADD answered integer, ADD per_question jsonb, ADD result_hash text;
CREATE OR REPLACE FUNCTION fill_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.correct:=(NEW.grade->>'correct')::integer; NEW.completed_at:=clock_timestamp();
    NEW.total:=(NEW.grade->>'total')::integer; NEW.answered:=(NEW.grade->>'answered')::integer;
    NEW.per_question:=NEW.grade->'per_question'; NEW.outcome:='submitted'; NEW.result_hash:=md5(NEW.grade::text);
    RETURN NEW;
END $$;
ALTER TABLE trivia_tournament_seats ADD seat_no smallint, ADD round_number integer, ADD participant_kind text,
    ADD participant_id uuid, ADD status text, ADD entrant_id uuid, ADD result_outcome text, ADD question_total integer,
    ADD answered_count integer, ADD correct_count integer, ADD tiebreak_ms bigint, ADD completed_at timestamptz,
    ADD result_hash text, ADD finished_at timestamptz;
ALTER TABLE trivia_tournament_matchups ADD tournament_id uuid, ADD round_number integer, ADD winner_entrant_id uuid,
    ADD loser_entrant_id uuid, ADD decided_reason text, ADD decided_at timestamptz;
CREATE TABLE trivia_tournament_bracket_rounds(tournament_id uuid, round_number integer, status text, question_count integer,
    shot_clock_seconds integer, opens_at timestamptz, deadline_at timestamptz);
CREATE TABLE trivia_tournament_horse_actions(matchup_id uuid, seat_no smallint, position smallint, tournament_id uuid,
    round_number integer, horse_id uuid, session_id uuid, question_id uuid, chosen_original_index smallint,
    planned_correct boolean, think_ms integer, response_ms integer, opened_at timestamptz, answered_at timestamptz,
    outcome text, PRIMARY KEY (matchup_id, seat_no, position));
CREATE TABLE trivia_tournament_entrants(id uuid PRIMARY KEY, seed_number integer, eliminated_round integer);
INSERT INTO trivia_roster_profiles VALUES('tour',20,1500,'sealed',1);
CREATE FUNCTION trivia_tournament_clock() RETURNS timestamptz LANGUAGE sql AS $$SELECT clock_timestamp()$$;
CREATE FUNCTION trivia_tournament_engine_begin() RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
CREATE FUNCTION trivia_tournament_place_winner(uuid) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
CREATE FUNCTION trivia_tournament_event(uuid,text,jsonb,uuid,integer,uuid,bigint) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
CREATE FUNCTION trivia_tournament_close_round(uuid,integer,bigint) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
-- One seat: a fresh 20-question tournament session with its committed horse plan.
CREATE FUNCTION tour_seat(mid uuid, seat smallint, uid uuid, kind text, opens timestamptz, deadline timestamptz)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE sid uuid := gen_random_uuid(); snap jsonb := trivia_build_roster_v1('t','t','t','{}','{}'); tid uuid := md5('tour')::uuid;
BEGIN
    INSERT INTO trivia_sessions(id,user_id,mode,roster_profile_id,actor_type,expires_at,question_ids,permutations)
        SELECT sid,uid,'tournaments','tour',kind,deadline,array_agg(question_id ORDER BY position),jsonb_object_agg(question_id,'[0,1]'::jsonb)
          FROM trivia_roster_snapshot_items WHERE snapshot_id=(snap->>'snapshot_id')::uuid;
    INSERT INTO trivia_session_answers(session_id,question_id,position,revision_id,option_count)
        SELECT sid,question_id,position,revision_id,2 FROM trivia_roster_snapshot_items WHERE snapshot_id=(snap->>'snapshot_id')::uuid;
    INSERT INTO trivia_tournament_entrants VALUES(gen_random_uuid(),seat,NULL);
    INSERT INTO trivia_tournament_seats(matchup_id,seat_no,tournament_id,round_number,participant_kind,participant_id,status,session_id,entrant_id)
        VALUES(mid,seat,tid,1,kind,uid,'playing',sid,(SELECT id FROM trivia_tournament_entrants WHERE seed_number=seat ORDER BY id DESC LIMIT 1));
    IF kind='horse' THEN
        -- 4 s to read and 5 s to answer each question; every odd question right.
        INSERT INTO trivia_tournament_horse_actions(matchup_id,seat_no,position,tournament_id,round_number,horse_id,session_id,
            question_id,chosen_original_index,planned_correct,think_ms,response_ms)
        SELECT mid,seat,position,tid,1,uid,sid,question_id,CASE WHEN position%2=1 THEN 0 ELSE 1 END,position%2=1,4000,5000
          FROM trivia_session_answers WHERE session_id=sid;
    END IF;
    RETURN sid;
END $$;
CREATE FUNCTION tour_match(opens timestamptz, deadline timestamptz) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE mid uuid := gen_random_uuid();
BEGIN
    DELETE FROM trivia_tournament_bracket_rounds;
    INSERT INTO trivia_tournament_bracket_rounds VALUES(md5('tour')::uuid,1,'open',20,20,opens,deadline);
    INSERT INTO trivia_tournament_matchups(id,status,tournament_id,round_number) VALUES(mid,'ready',md5('tour')::uuid,1);
    RETURN mid;
END $$;
-- The shipped tournament functions run with an empty search_path.
ALTER FUNCTION trivia_p3_finalize_session(uuid,text,uuid) SET search_path = public;
ALTER FUNCTION trivia_p3_expire_session(uuid,text) SET search_path = public;
