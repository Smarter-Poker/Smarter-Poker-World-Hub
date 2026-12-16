-- Tier 2. Project the queue, arrival signals and host controls under the
-- same authenticated audience checks as the installed lineup.
BEGIN;
SET LOCAL lock_timeout='3s';
-- Existing follower scope remains unchanged. Internal row identifiers, queue
-- membership and check-in details are never exposed to followers.
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_board(uuid)'::regprocedure))
   IS DISTINCT FROM '03f8116fb10aeefe097c05df84ff103d' THEN RAISE EXCEPTION 'board preimage drift'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.hg_board(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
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
    'host',g.host,'closed',g.closed,'capacity',g.max_players,'starts',g.starts,'arrivalMinutes',g.grace,
    'offerMinutes',coalesce((SELECT offer_minutes FROM public.hg_game_seat_rules WHERE game_id=g.id),10),
    'paused',coalesce((SELECT paused FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
    'nextNumber',coalesce(g.max_table,0)+1,
    'waiting',(SELECT count(*) FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state='waiting'),
    'interested',(SELECT count(*) FROM public.hg_second_table x WHERE x.game_id=g.id),
    'interest',EXISTS(SELECT 1 FROM public.hg_second_table x WHERE x.game_id=g.id AND x.user_id=viewer),
    'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
    'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
    'myQueue',CASE WHEN member_ok THEN (SELECT jsonb_build_object(
      'state',q.state,'offer',q.offer_id,'until',q.offered_until,'seat',q.seat_number,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),
      'position',(SELECT count(*) FROM public.hg_seat_queue a WHERE a.game_id=g.id AND a.state='waiting'
                     AND (a.joined_at,a.id)<=(q.joined_at,q.id)))
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.user_id=viewer AND q.state IN ('waiting','offered','expired')) END,
    'queue',CASE WHEN g.host THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',q.id,'name',public.fn_hg_caller_display_name(q.user_id),'state',q.state,'until',q.offered_until,
      'seat',q.seat_number) ORDER BY q.joined_at,q.id),'[]'::jsonb)
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state IN ('waiting','offered')) END,
    'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'number',t.table_number,'capacity',t.max_seats,'status',t.status,
      'id',CASE WHEN member_ok THEN t.id END,'gameType',t.game_type,'stakes',t.stakes,
      'offers',(SELECT coalesce(jsonb_agg(q.seat_number),'[]'::jsonb) FROM public.hg_seat_queue q
         WHERE q.table_id=t.id AND q.state='offered'),
      'seats',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'seat',r.seat_number,'status',r.status,
        'name',CASE WHEN member_ok OR r.show_to_followers THEN
          CASE WHEN r.is_guest THEN 'Guest' ELSE public.fn_hg_caller_display_name(r.user_id) END END,
        'avatar',CASE WHEN member_ok AND NOT r.is_guest THEN
           (SELECT avatar_url FROM public.profiles WHERE id=r.user_id) END,
        'arrival',CASE WHEN member_ok THEN coalesce(r.arrival_at,v.checked_in_at) END,
        'late',CASE WHEN member_ok AND r.late_until>now() THEN r.late_until END,
        'expires',CASE WHEN (g.host OR r.user_id=viewer) AND g.grace IS NOT NULL AND r.status='reserved' AND
          coalesce(r.arrival_at,v.checked_in_at) IS NULL THEN greatest(r.late_until,greatest(g.starts,r.claimed_at)+make_interval(mins=>g.grace)) END,
        'manage',CASE WHEN g.host THEN r.id END,'guest',r.is_guest,
        'mine',CASE WHEN r.user_id=viewer AND NOT r.is_guest THEN r.id END,
        'shared',CASE WHEN r.user_id=viewer THEN r.show_to_followers END
      ) ORDER BY r.seat_number),'[]'::jsonb) FROM public.commander_home_seat_reservations r
       LEFT JOIN public.commander_home_rsvps v ON v.game_id=g.id AND v.user_id=r.user_id AND NOT r.is_guest
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))
      ) ORDER BY t.table_number),'[]'::jsonb) FROM public.commander_home_game_tables t
      WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
    ) ORDER BY g.running DESC,g.scheduled_date,g.start_time,g.id),'[]'::jsonb) INTO events
    FROM (SELECT e.id,e.title,e.scheduled_date,e.start_time,e.max_players,
      (e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),'America/Chicago') AS starts,
      member_ok AND (e.host_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_groups h
       WHERE h.id=e.group_id AND h.owner_id=viewer)) AS host,
      e.rsvps_closed IS TRUE OR coalesce(e.rsvp_closes_at<=now(),false) AS closed,
      (SELECT max(table_number) FROM public.commander_home_game_tables t WHERE t.game_id=e.id) max_table,
      (SELECT arrival_minutes FROM public.hg_game_seat_rules h WHERE h.game_id=e.id) grace,
      EXISTS(
      SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'
    ) running FROM public.commander_home_games e WHERE e.group_id=p_group_id
      AND e.status IN ('scheduled','confirmed','in_progress')
      AND (e.scheduled_date>=current_date-1 OR e.status='in_progress' OR EXISTS(
        SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'))
      ORDER BY running DESC,e.scheduled_date,e.start_time,e.id LIMIT 20) g;
  RETURN jsonb_build_object('events',events,'canReserve',member_ok,'preferred',(SELECT preferred FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer));
END $function$;

DO $verify$
BEGIN
 IF has_function_privilege('anon','public.hg_board(uuid)','execute') OR
    NOT has_function_privilege('authenticated','public.hg_board(uuid)','execute') OR
    position('myQueue' in pg_get_functiondef('public.hg_board(uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Board privileges or projection mismatch'; END IF;
END $verify$;
COMMIT;
