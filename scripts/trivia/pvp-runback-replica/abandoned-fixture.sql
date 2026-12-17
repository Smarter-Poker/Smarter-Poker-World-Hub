-- Extra replica surface for the abandoned-match qualification. The driver,
-- advance, settle, answer, submit and sweep functions are the shipped ones;
-- only the external ledger, stats and rating writers are stand-ins.
ALTER TABLE trivia_pvp_matches ADD settlement_kind text, ADD winner_id uuid, ADD player1_score integer, ADD player2_score integer;
ALTER TABLE trivia_pvp_settlement_decisions ADD side_state jsonb;
ALTER TABLE trivia_sessions ADD actor_type text, ADD created_at timestamptz DEFAULT clock_timestamp();
ALTER TABLE trivia_session_results ADD correct integer, ADD completed_at timestamptz;
CREATE TABLE trivia_session_reconciliations(session_id uuid,action text,reason text,actor text,UNIQUE(session_id,action));
CREATE TABLE settlements(mid uuid,plan jsonb);
CREATE FUNCTION fill_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.correct:=(NEW.grade->>'correct')::integer; NEW.completed_at:=clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER fill_result BEFORE INSERT ON trivia_session_results FOR EACH ROW EXECUTE FUNCTION fill_result();
CREATE OR REPLACE FUNCTION trivia_rules_pvp_money(text,integer) RETURNS jsonb LANGUAGE sql AS $$
    SELECT jsonb_build_object('rake',2,'pot',$2*2,'winner_payout',$2*2-2)$$;
CREATE FUNCTION trivia_settlement_settle(text,uuid,jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN INSERT INTO settlements VALUES($2,$3); RETURN '{"success":true,"escrow_balance":0}'; END $$;
CREATE FUNCTION record_trivia_pvp_stats_v2(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"success":true}'::jsonb$$;
CREATE FUNCTION trivia_close_roster_scope_v1(uuid,uuid) RETURNS void LANGUAGE sql AS $$SELECT NULL::void$$;
CREATE FUNCTION trivia_pvp_update_rating_v1(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '{"success":true}'::jsonb$$;
CREATE FUNCTION trivia_p3_session_is_held_evidence(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION trivia_p3_expire_session(uuid,text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.trivia_sessions WHERE id=$1 AND status='open') THEN RETURN; END IF;
    PERFORM public.trivia_p3_finalize_session($1,'expired',NULL);
    UPDATE public.trivia_sessions SET status='expired' WHERE id=$1;
END $$;
