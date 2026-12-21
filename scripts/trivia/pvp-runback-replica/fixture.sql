-- Local isolated PG17 only. Real locks, binder, review, answer, submit, view
-- and grading are extracted from their owning migrations. Test doubles below
-- stand in for external ledger, question bank, realtime and telemetry.
DO $$ BEGIN IF current_database()<>'pvp_series' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'local pvp_series fixture only'; END IF; END $$;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;
CREATE SCHEMA realtime;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT current_setting('request.jwt.claim.role',true)$$;
CREATE TABLE notices(topic text,payload jsonb);
CREATE FUNCTION realtime.send(jsonb,text,text,boolean) RETURNS void LANGUAGE sql AS $$INSERT INTO public.notices VALUES($3,$1)$$;
CREATE TABLE profiles(id uuid PRIMARY KEY, display_name text, username text, avatar_url text, diamonds integer DEFAULT 100,
    is_horse boolean DEFAULT false, horse_status text DEFAULT 'available',skill_tier text);
CREATE TABLE trivia_pvp_matches(id uuid PRIMARY KEY,player1_id uuid,player2_id uuid,status text,stake_amount integer,
    completed_at timestamptz,engine_version text,match_kind text,rules_version_id text,questions jsonb,created_at timestamptz,
    roster_snapshot_id uuid,roster_hash text,player1_ticket_id uuid,player2_ticket_id uuid,horse_side smallint,
    deadline_at timestamptz,activated_at timestamptz);
CREATE TABLE trivia_pvp_settlement_decisions(match_id uuid PRIMARY KEY,decision_kind text,winner_id uuid,
    credit_plan jsonb DEFAULT '[]',forfeit boolean DEFAULT false,player1_score integer,player2_score integer,reference_family text);
CREATE TABLE trivia_pvp_engine_config(id integer,joins_enabled boolean,horses_enabled boolean,
    max_search_seconds integer,lease_seconds integer,horse_repeat_window_seconds integer,horse_concurrency_ceiling integer,heartbeat_seconds integer,dealing_seconds integer,result_visible_seconds integer);
INSERT INTO trivia_pvp_engine_config VALUES(1,true,true,300,15,3600,250,5,8,900);
CREATE TABLE trivia_pvp_queue(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,stake_amount integer,
    status text,expires_at timestamptz,created_at timestamptz,engine_version text,client_nonce uuid,rules_version_id text,
    joined_at timestamptz,heartbeat_at timestamptz,lease_expires_at timestamptz,horse_wait_seconds integer,horse_eligible_at timestamptz,
    match_id uuid,matched_at timestamptz,match_kind text,ended_at timestamptz,end_reason text,updated_at timestamptz);
CREATE TABLE trivia_pvp_active_seats(user_id uuid PRIMARY KEY,match_id uuid);
CREATE TABLE trivia_pvp_horse_personas(horse_id uuid PRIMARY KEY,active boolean,category_strengths jsonb,last_pvp_match_id uuid,
    last_pvp_matched_at timestamptz,pvp_appearances integer,updated_at timestamptz);
CREATE TABLE trivia_pvp_horse_plans(match_id uuid,horse_id uuid,side integer,session_id uuid,plan_version text,
    secret_key_id text,model jsonb,plan jsonb,model_hash text,plan_hash text,question_count integer,starts_at timestamptz,finishes_at timestamptz,answers_recorded int DEFAULT 0,submitted_at timestamptz);
CREATE TABLE trivia_pvp_session_links(session_id uuid PRIMARY KEY,match_id uuid,side integer,user_id uuid,
    created_at timestamptz,engine_version text,UNIQUE(match_id,side));
CREATE TABLE competitive_quarantine(entity_type text,entity_id uuid);
CREATE TABLE trivia_rules_current(rules_key text,rules_version_id text);
INSERT INTO trivia_rules_current VALUES('pvp.standard','pvp.standard@2');
CREATE TABLE trivia_sessions(id uuid PRIMARY KEY,user_id uuid,mode text DEFAULT 'pvp',status text DEFAULT 'open',
    question_ids uuid[],engine_version text DEFAULT 'v3',roster_profile_id text DEFAULT 'pvp',permutations jsonb,
    session_contract jsonb,contract_signature text,entry_cost integer,entry_state text,answers jsonb,
    expires_at timestamptz,submitted_at timestamptz,score integer,correct_count integer,diamonds_awarded integer,settlement_result jsonb);
CREATE TABLE trivia_roster_profiles(profile_id text,per_question_seconds integer,grace_ms integer,reveal_policy text,points_per_correct integer);
INSERT INTO trivia_roster_profiles VALUES('pvp',NULL,0,'sealed',1);
CREATE TABLE trivia_session_answers(session_id uuid,question_id uuid,position integer,revision_id uuid,display_index integer,
    original_index integer,outcome text,is_correct boolean,sequence integer,client_nonce uuid,option_count integer,
    opened_at timestamptz,deadline_at timestamptz,answered_at timestamptz,server_voided_at timestamptz,PRIMARY KEY(session_id,position));
CREATE TABLE trivia_session_results(session_id uuid PRIMARY KEY,grade jsonb);
CREATE TABLE trivia_questions(id uuid PRIMARY KEY,question text,options jsonb,correct_index integer,
    explanation text,category text,difficulty text,audit_verified boolean);
CREATE TABLE trivia_question_revisions(LIKE trivia_questions,structurally_valid boolean);
CREATE TABLE trivia_question_quarantine(question_id uuid,released_at timestamptz);
CREATE TABLE trivia_tournament_seats(session_id uuid,matchup_id uuid,tournament_id uuid);
CREATE TABLE trivia_tournament_matchups(id uuid,status text);
CREATE TABLE trivia_tournaments(id uuid,lifecycle_state text);
CREATE TABLE trivia_roster_snapshot_items(snapshot_id uuid,question_id uuid,revision_id uuid,round_no integer,
    position integer,category text,difficulty text);
CREATE TABLE holds(ref text PRIMARY KEY,mid uuid,uid uuid,stake int,subsidy boolean);
CREATE FUNCTION trivia_rules_get(text) RETURNS jsonb LANGUAGE sql AS $$
    SELECT '{"rules":{"stakes":[10,25],"questions":{"count":20},"match_window_seconds":1800}}'::jsonb$$;
CREATE FUNCTION trivia_pvp__active_secret(OUT key_id text) LANGUAGE sql AS $$SELECT 'test'::text$$;
CREATE FUNCTION trivia_pvp__draw_wait_seconds() RETURNS integer LANGUAGE sql AS $$SELECT 20$$;
CREATE FUNCTION trivia_pvp__log(uuid,uuid,uuid,text,text,jsonb,timestamptz) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
CREATE FUNCTION trivia_pvp__secret(text) RETURNS bytea LANGUAGE sql AS $$SELECT extensions.digest('local fixture','sha256')$$;
CREATE FUNCTION trivia_pvp__opponent_key(uuid,uuid) RETURNS text LANGUAGE sql AS $$SELECT md5($1::text||$2::text)$$;
CREATE FUNCTION trivia_rules_pvp_money(text,integer) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"rake":2}'::jsonb$$;
CREATE FUNCTION trivia_build_roster_v1(text,text,text,uuid[],uuid[]) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE sid uuid:=gen_random_uuid();
BEGIN
    INSERT INTO trivia_roster_snapshot_items SELECT sid,gen_random_uuid(),gen_random_uuid(),1,n,'test','easy'
        FROM generate_series(1,20) n;
    INSERT INTO trivia_questions SELECT question_id,'Q'||position,'["A","B"]'::jsonb,0,'Why',category,difficulty,true
        FROM trivia_roster_snapshot_items WHERE snapshot_id=sid;
    INSERT INTO trivia_question_revisions SELECT revision_id,q.question,q.options,0,'Why',q.category,q.difficulty,true,true
        FROM trivia_roster_snapshot_items i JOIN trivia_questions q ON i.question_id=q.id WHERE i.snapshot_id=sid;
    RETURN jsonb_build_object('success',true,'snapshot_id',sid,'roster_hash',sid);
END $$;
CREATE FUNCTION trivia_open_session_v3(uuid,uuid,uuid,integer,text,timestamptz,jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO trivia_sessions(id,user_id,expires_at,question_ids,permutations)
        SELECT $1,$2,$6,array_agg(question_id ORDER BY position),jsonb_object_agg(question_id,'[0,1]'::jsonb)
        FROM trivia_roster_snapshot_items WHERE snapshot_id=$3;
    INSERT INTO trivia_session_answers(session_id,question_id,position,revision_id,option_count)
        SELECT $1,question_id,position,revision_id,2 FROM trivia_roster_snapshot_items WHERE snapshot_id=$3;
    RETURN '{"success":true}';
END $$;
CREATE FUNCTION trivia_settlement_open(text,uuid,text,jsonb) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"success":true}'::jsonb$$;
CREATE FUNCTION trivia_settlement_lock(text,uuid) RETURNS jsonb LANGUAGE sql AS $$
    SELECT jsonb_build_object('success',true,'gross_pool',sum(stake)) FROM holds WHERE mid=$2$$;
CREATE FUNCTION trivia_ledger_hold(text,text,uuid,uuid,integer,text,text,text,jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO holds VALUES($1,$3,$4,$5,false);
    IF current_setting('test.fail_second',true)='yes' AND (SELECT count(*) FROM holds WHERE mid=$3)=2 THEN
        RETURN '{"success":false,"error":"insufficient_funds"}';
    END IF;
    RETURN '{"success":true}';
END $$;
CREATE FUNCTION trivia_ledger_subsidy(text,text,uuid,uuid,integer,text,jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
    IF current_setting('test.fail_subsidy',true)='yes' THEN RETURN '{"success":false,"error":"treasury_unavailable"}'; END IF;
    INSERT INTO holds VALUES($1,$3,$4,$5,true); RETURN '{"success":true}';
END $$;
CREATE FUNCTION trivia_p3_revealed(trivia_sessions,text) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION trivia_p3_finalize_session(uuid,text,uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE g jsonb;
BEGIN
    SELECT grade INTO g FROM trivia_session_results WHERE session_id=$1;
    IF FOUND THEN RETURN g||'{"replayed":true}'::jsonb; END IF;
    g:=trivia_p3_grade($1)||jsonb_build_object('completed_at',clock_timestamp(),'replayed',false);
    INSERT INTO trivia_session_results VALUES($1,g); RETURN g;
END $$;
