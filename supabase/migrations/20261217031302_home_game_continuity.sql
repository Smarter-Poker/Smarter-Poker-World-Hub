-- Tier 3. AUTHOR: Home Games. AFFECTS: shared break clock, schedule revalidation, end-of-night table clocks and reusable physical layouts.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.hg_game_seat_rules') IS NULL OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
 AND proname IN ('hg_continuity','hg_lifecycle','hg_invalidate_plan')) OR EXISTS(SELECT 1 FROM information_schema.columns
 WHERE table_schema='public' AND table_name='hg_decisions' AND column_name='break_until') THEN RAISE EXCEPTION 'continuity drift'; END IF;
END $pre$;
ALTER TABLE public.hg_decisions ADD COLUMN break_until timestamptz;
CREATE FUNCTION public.hg_invalidate_plan() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE g uuid;
BEGIN
 SELECT group_id INTO g FROM public.commander_home_games WHERE id=coalesce(NEW.game_id,OLD.game_id);
 IF g IS NOT NULL THEN PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||g::text,false); END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_invalidate_plan() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_arrival_changed AFTER INSERT OR UPDATE OR DELETE ON public.hg_plans FOR EACH ROW EXECUTE FUNCTION public.hg_invalidate_plan();
CREATE TRIGGER hg_clock_changed AFTER INSERT OR UPDATE ON public.hg_decisions FOR EACH ROW EXECUTE FUNCTION public.hg_invalidate_plan();
CREATE TRIGGER hg_tool_changed AFTER INSERT OR UPDATE OR DELETE ON public.hg_tools FOR EACH ROW EXECUTE FUNCTION public.hg_invalidate_plan();
CREATE FUNCTION public.hg_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status IN ('completed','cancelled') AND NEW.status IS DISTINCT FROM OLD.status THEN
   UPDATE public.commander_home_game_tables SET status=CASE WHEN NEW.status='completed' AND started_at IS NOT NULL THEN 'ended' ELSE 'cancelled' END,
    ended_at=CASE WHEN started_at IS NOT NULL THEN coalesce(ended_at,now()) ELSE ended_at END
    WHERE game_id=NEW.id AND status IN ('running','open_for_rsvp','draft');
   UPDATE public.hg_decisions SET break_until=NULL WHERE game_id=NEW.id AND break_until IS NOT NULL;
 ELSIF NEW.status IN ('scheduled','confirmed') AND
  (NEW.scheduled_date,NEW.start_time,NEW.timezone) IS DISTINCT FROM (OLD.scheduled_date,OLD.start_time,OLD.timezone) THEN
   UPDATE public.hg_decisions SET confirmed_at=NULL,changed_at=now() WHERE game_id=NEW.id AND confirmed_at IS NOT NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hg_lifecycle() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_close_night AFTER UPDATE OF status,scheduled_date,start_time,timezone ON public.commander_home_games
 FOR EACH ROW EXECUTE FUNCTION public.hg_lifecycle();

CREATE FUNCTION public.hg_continuity(p_game uuid,p_action text DEFAULT 'read',p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 u uuid:=auth.uid(); e public.commander_home_games; previous uuid; copy_ jsonb; minutes_ int; zone text;
 day_ date; time_ time; starts timestamptz;
BEGIN
 IF u IS NULL OR p_action IS NULL OR octet_length(p_data::text)>400 OR p_data IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 SELECT g.* INTO e FROM public.commander_home_games g JOIN public.commander_home_groups h ON h.id=g.group_id AND h.is_active
 JOIN public.commander_home_members m ON m.group_id=h.id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL
 WHERE g.id=p_game AND (h.owner_id=u OR m.role='admin') AND g.status IN ('scheduled','confirmed','in_progress');
 IF NOT FOUND THEN RAISE EXCEPTION 'STAFF_REQUIRED'; END IF;
 IF p_action<>'read' THEN
   SELECT * INTO e FROM public.commander_home_games WHERE id=p_game AND group_id=e.group_id AND status IN ('scheduled','confirmed','in_progress') FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'GAME_CHANGED'; END IF;
 END IF;
 SELECT g.id INTO previous FROM public.commander_home_games g WHERE g.group_id=e.group_id AND g.status='completed'
   AND g.scheduled_date<=e.scheduled_date AND g.game_type IS NOT DISTINCT FROM e.game_type
   ORDER BY g.scheduled_date DESC,g.start_time DESC,g.id LIMIT 1;
 SELECT jsonb_object_agg(t.id::text,r.layouts->s.id::text) INTO copy_
   FROM public.commander_home_game_tables t JOIN public.commander_home_game_tables s
    ON s.game_id=previous AND s.table_number=t.table_number AND s.max_seats=t.max_seats
   JOIN public.hg_game_seat_rules r ON r.game_id=s.game_id AND r.layouts?s.id::text
   WHERE t.game_id=e.id AND t.status='open_for_rsvp';
 IF p_action='break' AND e.status='in_progress' THEN
   minutes_:=(p_data->>'minutes')::int;
   IF minutes_ IS NULL OR minutes_ NOT IN (0,5,10,15) THEN RAISE EXCEPTION 'INVALID_DURATION'; END IF;
   INSERT INTO public.hg_decisions(game_id,break_until) VALUES(e.id,CASE WHEN minutes_>0 THEN now()+make_interval(mins=>minutes_) END)
    ON CONFLICT(game_id) DO UPDATE SET break_until=excluded.break_until;
 ELSIF p_action='layout' AND e.status IN ('scheduled','confirmed') THEN
   IF copy_ IS NULL OR previous IS DISTINCT FROM (p_data->>'source')::uuid THEN RAISE EXCEPTION 'NO_MATCHING_TABLES'; END IF;
   INSERT INTO public.hg_game_seat_rules(game_id,layouts) VALUES(e.id,copy_)
    ON CONFLICT(game_id) DO UPDATE SET layouts=public.hg_game_seat_rules.layouts||excluded.layouts;
 ELSIF p_action='reschedule' AND e.status IN ('scheduled','confirmed') THEN
   SELECT coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago') INTO zone FROM public.commander_home_groups h WHERE h.id=e.group_id AND h.owner_id=u;
   day_:=(p_data->>'date')::date; time_:=(p_data->>'time')::time;
   starts:=(day_+time_) AT TIME ZONE zone;
   IF starts IS NULL OR starts<=now() OR starts>now()+interval '366 days' OR (starts AT TIME ZONE zone)<>day_+time_
     OR e.rsvp_closes_at IS NOT NULL OR e.end_time IS NOT NULL OR p_data->>'prior' IS DISTINCT FROM (e.scheduled_date::text||'T'||e.start_time::text)
     OR EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE game_id=e.id AND started_at IS NOT NULL)
    THEN RAISE EXCEPTION 'REVIEW_SCHEDULE'; END IF;
   UPDATE public.commander_home_games SET scheduled_date=day_,start_time=time_ WHERE id=e.id;
 ELSIF p_action<>'read' THEN RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 RETURN jsonb_build_object('until',(SELECT break_until FROM public.hg_decisions WHERE game_id=e.id),
 'source',previous,'matchingLayouts',(SELECT count(*) FROM jsonb_object_keys(copy_)),
 'prior',e.scheduled_date::text||'T'||e.start_time::text,'canMove',e.end_time IS NULL AND e.rsvp_closes_at IS NULL AND e.start_time IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.commander_home_groups WHERE id=e.group_id AND owner_id=u),
 'away',(SELECT count(*) FROM public.hg_ticket t JOIN public.commander_home_seat_reservations s ON s.id=t.reservation
  WHERE s.seat_event_id=e.id AND s.status='seated' AND t.away_since IS NOT NULL));
END $$;
REVOKE ALL ON FUNCTION public.hg_continuity(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_continuity(uuid,text,jsonb) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_continuity(uuid,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'continuity boundary'; END IF;
END $post$;
COMMIT;
-- BEGIN;
-- DROP TRIGGER hg_tool_changed ON public.hg_tools;
-- DROP TRIGGER hg_clock_changed ON public.hg_decisions;
-- DROP TRIGGER hg_arrival_changed ON public.hg_plans;
-- DROP FUNCTION public.hg_invalidate_plan();
-- DROP TRIGGER hg_close_night ON public.commander_home_games;
-- DROP FUNCTION public.hg_lifecycle(),public.hg_continuity(uuid,text,jsonb);
-- ALTER TABLE public.hg_decisions DROP COLUMN break_until;
-- COMMIT;
