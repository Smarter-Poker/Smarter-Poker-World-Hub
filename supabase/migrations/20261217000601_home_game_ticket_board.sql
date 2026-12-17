-- Tier 2. Authenticated event projection only. Kept separate from seat
-- storage DDL because the avatar lookup reads live profile records.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_board(uuid)'::regprocedure)) IS DISTINCT FROM '40bc4a6f5f58105045d016ccf4baeea7' THEN RAISE EXCEPTION 'hg_board(uuid) preimage drift'; END IF;
 IF to_regclass('public.hg_ticket') IS NULL THEN RAISE EXCEPTION 'missing tickets'; END IF;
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
    'allocation',coalesce((SELECT allocation FROM public.hg_game_seat_rules WHERE game_id=g.id),'fifo'),
    'rolling',coalesce((SELECT rolling FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
    'transfers',coalesce((SELECT transfers FROM public.hg_game_seat_rules WHERE game_id=g.id),true),
    'roster',CASE WHEN g.host AND g.allow_guests AND g.guest_limit>0 AND g.format='cash' THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('member',m.id,'name',coalesce(m.display_name,'Guest')) ORDER BY m.display_name,m.id),'[]'::jsonb)
      FROM public.commander_home_members m WHERE m.group_id=p_group_id AND m.status='approved'
        AND m.user_id IS NULL AND m.is_roster_only AND m.banned_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=g.id AND s.member_id=m.id AND s.status IN ('reserved','seated'))
    ) END,
    'exchange',CASE WHEN member_ok THEN (SELECT jsonb_build_object('id',z.id,'incoming',dst.user_id=viewer,
      'expires',z.created_at+interval '10 minutes','seat',CASE WHEN dst.user_id=viewer THEN z.old_seat ELSE z.new_seat END,
      'table',CASE WHEN dst.user_id=viewer THEN z.old_table ELSE z.new_table END)
      FROM public.hg_exchange z JOIN public.commander_home_seat_reservations src ON src.id=z.initiator
      JOIN public.commander_home_seat_reservations dst ON dst.id=z.recipient
      WHERE z.game_id=g.id AND viewer IN (src.user_id,dst.user_id) AND z.state='pending' AND z.created_at>now()-interval '10 minutes'
        AND src.status='reserved' AND dst.status='reserved' AND src.table_id=z.old_table AND dst.table_id=z.new_table
        AND src.seat_number=z.old_seat AND dst.seat_number=z.new_seat ORDER BY z.created_at DESC LIMIT 1) END,
    'nextNumber',coalesce(g.max_table,0)+1,
    'waiting',(SELECT count(*) FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state='waiting'),
    'interested',(SELECT count(*) FROM public.hg_second_table x WHERE x.game_id=g.id),
    'interest',EXISTS(SELECT 1 FROM public.hg_second_table x WHERE x.game_id=g.id AND x.user_id=viewer),
    'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
    'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
    'myQueue',CASE WHEN member_ok THEN (SELECT jsonb_build_object(
      'state',q.state,'offer',q.offer_id,'until',q.offered_until,'seat',q.seat_number,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),
      'ready',q.ready_at IS NOT NULL,'position',(SELECT count(*) FROM public.hg_seat_queue a WHERE a.game_id=g.id AND a.state='waiting'
                     AND (a.joined_at,a.id)<=(q.joined_at,q.id)))
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.user_id=viewer AND q.state IN ('waiting','offered','expired')) END,
    'queue',CASE WHEN g.host THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',q.id,'offer',q.offer_id,'ready',q.ready_at IS NOT NULL,'approved',q.approved_at IS NOT NULL,'joined',q.joined_at,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),'name',public.fn_hg_caller_display_name(q.user_id),'state',q.state,'until',q.offered_until,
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
        'away',CASE WHEN member_ok THEN k.away_since END,
        'ticket',CASE WHEN member_ok AND (g.host OR r.user_id=viewer) THEN jsonb_build_object(
           'eta',k.eta,'relief',k.relief,'access',k.access_request,'deadline',CASE WHEN r.status='reserved'
             AND coalesce(r.arrival_at,v.checked_in_at,r.late_until) IS NULL THEN k.confirm_by END,
           'confirmed',k.confirmed,'guestName',CASE WHEN g.host AND r.is_guest THEN r.guest_name END) END,
        'manage',CASE WHEN g.host THEN r.id END,'guest',r.is_guest,
        'mine',CASE WHEN r.user_id=viewer AND NOT r.is_guest THEN r.id END,
        'shared',CASE WHEN r.user_id=viewer THEN r.show_to_followers END
      ) ORDER BY r.seat_number),'[]'::jsonb) FROM public.commander_home_seat_reservations r
       LEFT JOIN public.hg_ticket k ON k.reservation=r.id
       LEFT JOIN public.commander_home_rsvps v ON v.game_id=g.id AND v.user_id=r.user_id AND NOT r.is_guest
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))
      ) ORDER BY t.table_number),'[]'::jsonb) FROM public.commander_home_game_tables t
      WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
    ) ORDER BY g.running DESC,g.scheduled_date,g.start_time,g.id),'[]'::jsonb) INTO events
    FROM (SELECT e.id,e.title,e.scheduled_date,e.start_time,e.max_players,e.allow_guests,e.guest_limit,e.format,
      (e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago') AS starts,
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
 IF has_function_privilege('anon','public.hg_board(uuid)','execute')
   OR NOT has_function_privilege('authenticated','public.hg_board(uuid)','execute')
   OR position('public.hg_ticket' IN pg_get_functiondef('public.hg_board(uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Ticket projection mismatch'; END IF;
END $verify$;
COMMIT;
