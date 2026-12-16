-- TIER 2. Home Game event seat integrity and opt-in social lineup.
-- Existing table-scoped locks do not prevent seats on two different tables.
-- Never implicitly disclose a member's name to social followers.
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.rpc_hg_list_tables_and_reservations(uuid)'::regprocedure))
    IS DISTINCT FROM '32f36c8bf4fe2ecf10f9d3c8208ffe9c' THEN
    RAISE EXCEPTION 'pre-flight failed: seat reader drift';
  END IF;
END $pre$;
ALTER TABLE public.commander_home_seat_reservations
  ADD COLUMN seat_event_id uuid,
  ADD COLUMN show_to_followers boolean NOT NULL DEFAULT false;
UPDATE public.commander_home_seat_reservations r SET seat_event_id=t.game_id
FROM public.commander_home_game_tables t WHERE t.id=r.table_id;
ALTER TABLE public.commander_home_seat_reservations ALTER COLUMN seat_event_id SET NOT NULL;
CREATE UNIQUE INDEX home_seat_one_person_per_event ON public.commander_home_seat_reservations(seat_event_id,user_id)
  WHERE status IN ('reserved','seated') AND NOT is_guest AND user_id IS NOT NULL;

CREATE FUNCTION public.hg_link_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE t record;
BEGIN
  SELECT tab.game_id, tab.status, tab.max_seats, g.status game_status, g.allow_guests, g.guest_limit
  INTO STRICT t FROM public.commander_home_game_tables tab
  JOIN public.commander_home_games g ON g.id=tab.game_id
  WHERE tab.id=NEW.table_id FOR SHARE OF tab,g;
  NEW.seat_event_id:=t.game_id;
  IF NEW.status='reserved' AND (TG_OP='INSERT' OR NEW.seat_number IS DISTINCT FROM OLD.seat_number OR NEW.status IS DISTINCT FROM OLD.status) THEN
    IF t.status<>'open_for_rsvp' OR t.game_status NOT IN ('scheduled','confirmed','in_progress') THEN
      RAISE EXCEPTION 'TABLE_NOT_OPEN';
    END IF;
    IF NEW.seat_number NOT BETWEEN 1 AND t.max_seats THEN RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS'; END IF;
    IF NEW.is_guest AND (t.allow_guests IS NOT TRUE OR t.guest_limit=0) THEN RAISE EXCEPTION 'GUESTS_DISABLED'; END IF;
  END IF;
  IF NEW.show_to_followers AND (TG_OP='INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR (OLD.show_to_followers IS NOT TRUE AND (NEW.is_guest OR auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid()))) THEN
    RAISE EXCEPTION 'NOT_YOUR_RESERVATION';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hg_link_event() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER hg_event_seat BEFORE INSERT OR UPDATE ON public.commander_home_seat_reservations
FOR EACH ROW EXECUTE FUNCTION public.hg_link_event();

-- Keep the detailed reservation response confined to approved members and owner.
-- Social and legacy followers use the narrow board below.
CREATE OR REPLACE FUNCTION public.rpc_hg_list_tables_and_reservations(p_game_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = public, extensions
AS $function$
DECLARE
  v_group_id uuid;
  v_is_member boolean;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT group_id INTO v_group_id FROM public.commander_home_games WHERE id = p_game_id;
  IF v_group_id IS NULL THEN RAISE EXCEPTION 'GAME_NOT_FOUND'; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.commander_home_members
     WHERE group_id = v_group_id AND user_id = auth.uid() AND status = 'approved'
  ) OR EXISTS (
    SELECT 1 FROM public.commander_home_groups
     WHERE id = v_group_id AND owner_id = auth.uid()
  ) INTO v_is_member;

  IF NOT v_is_member THEN RAISE EXCEPTION 'NOT_A_MEMBER'; END IF;

  SELECT jsonb_build_object(
    'game_id', p_game_id,
    'tables', COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'table_number', t.table_number,
        'name', t.name,
        'game_type', t.game_type,
        'stakes', t.stakes,
        'format', t.format,
        'buyin_min', t.buyin_min,
        'buyin_max', t.buyin_max,
        'max_seats', t.max_seats,
        'status', t.status,
        'is_default', t.is_default,
        'started_at', t.started_at,
        'ended_at', t.ended_at,
        'reservations', (
          SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
              'id', r.id,
              'seat_number', r.seat_number,
              'user_id', r.user_id,
              'member_id', r.member_id,
              'is_guest', r.is_guest,
              'guest_name', r.guest_name,
              'status', r.status,
              'claimed_by_user_id', r.claimed_by_user_id,
              'claimed_at', r.claimed_at,
              'display_name', COALESCE(
                r.guest_name,
                public.fn_hg_caller_display_name(r.user_id),
                'Player'
              ),
              'is_self', (r.user_id = auth.uid() OR r.claimed_by_user_id = auth.uid())
            ) ORDER BY r.seat_number
          ), '[]'::jsonb)
          FROM public.commander_home_seat_reservations r
          WHERE r.table_id = t.id AND r.status IN ('reserved','seated')
        )
      ) ORDER BY t.table_number
    ), '[]'::jsonb)
  ) INTO v_result
  FROM public.commander_home_game_tables t
  WHERE t.game_id = p_game_id;

  RETURN v_result;
END $function$;
CREATE FUNCTION public.hg_board(p_group_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE viewer uuid:=auth.uid(); member_ok boolean; listed boolean; events jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
      m.group_id=h.id AND m.user_id=viewer AND m.status='approved'), NOT h.is_private
  INTO member_ok,listed FROM public.commander_home_groups h WHERE h.id=p_group_id AND h.is_active
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
      m.group_id=h.id AND m.user_id=viewer AND m.status IN ('banned','declined'));
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF member_ok IS NOT TRUE AND NOT (listed IS TRUE AND EXISTS(
    SELECT 1 FROM public.social_pages s JOIN public.social_page_followers f ON f.page_id=s.id
    WHERE s.linked_entity_type='home_group' AND s.linked_entity_id=p_group_id::text
      AND s.is_public IS TRUE AND f.user_id=viewer AND f.status='approved'
  )) THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'title', g.title, 'date',g.scheduled_date, 'time',g.start_time,
    'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'number',t.table_number,'capacity',t.max_seats,'status',t.status,
      'seats',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'seat',r.seat_number,'status',r.status,
        'name',CASE WHEN member_ok OR r.show_to_followers THEN
          CASE WHEN r.is_guest THEN 'Guest' ELSE public.fn_hg_caller_display_name(r.user_id) END END,
        'mine',CASE WHEN r.user_id=viewer AND NOT r.is_guest THEN r.id END,
        'shared',CASE WHEN r.user_id=viewer THEN r.show_to_followers END
      ) ORDER BY r.seat_number),'[]'::jsonb) FROM public.commander_home_seat_reservations r
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))
      ) ORDER BY t.table_number),'[]'::jsonb) FROM public.commander_home_game_tables t
      WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
    ) ORDER BY g.running DESC,g.scheduled_date,g.start_time,g.id),'[]'::jsonb) INTO events
    FROM (SELECT e.id,e.title,e.scheduled_date,e.start_time,EXISTS(
      SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'
    ) running FROM public.commander_home_games e WHERE e.group_id=p_group_id
      AND e.status IN ('scheduled','confirmed','in_progress')
      AND (e.scheduled_date>=current_date-1 OR e.status='in_progress' OR EXISTS(
        SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'))
      ORDER BY running DESC,e.scheduled_date,e.start_time,e.id LIMIT 20) g;
  RETURN jsonb_build_object('events',events,'canReserve',member_ok);
END $$;
REVOKE ALL ON FUNCTION public.hg_board(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_board(uuid) TO authenticated;

CREATE FUNCTION public.hg_set_seat_visibility(p_seat uuid,p_shared boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  UPDATE public.commander_home_seat_reservations SET show_to_followers=p_shared
  WHERE id=p_seat AND user_id=auth.uid() AND NOT is_guest AND status IN ('reserved','seated');
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_YOUR_RESERVATION'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.hg_set_seat_visibility(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_set_seat_visibility(uuid,boolean) TO authenticated;

-- Only an invalidation signal travels over realtime. Every subsequent read rechecks access.
CREATE FUNCTION public.hg_seats_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE gid uuid; eid uuid;
BEGIN
  IF TG_TABLE_NAME='commander_home_games' THEN
    gid:=coalesce(NEW.group_id,OLD.group_id);
  ELSIF TG_TABLE_NAME='commander_home_seat_reservations' THEN
    eid:=coalesce(NEW.seat_event_id,OLD.seat_event_id);
  ELSE eid:=coalesce(NEW.game_id,OLD.game_id); END IF;
  IF gid IS NULL THEN SELECT group_id INTO gid FROM public.commander_home_games WHERE id=eid; END IF;
  IF gid IS NOT NULL THEN
    PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||gid::text,false);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_seats_changed() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hg_board_events AFTER UPDATE OF status, scheduled_date, start_time, title OR DELETE ON public.commander_home_games
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
CREATE TRIGGER hg_board_reservations AFTER INSERT OR UPDATE OR DELETE ON public.commander_home_seat_reservations
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
CREATE TRIGGER hg_board_tables AFTER INSERT OR UPDATE OR DELETE ON public.commander_home_game_tables
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
DO $verify$
BEGIN
 IF to_regclass('public.home_seat_one_person_per_event') IS NULL
    OR has_function_privilege('anon','public.hg_board(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.hg_board(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Home game board postflight failed'; END IF;
END $verify$;
COMMIT;
