-- TIER: 3. AUTHOR: Home Games. AFFECTS: membership metadata and eligible recipients.
-- IRREVERSIBLE: no. WHY: offline players need a claim path without matching a name
-- or importing consent. HOW: private metadata keyed by membership, staff-confirmed
-- claims and availability-aware audiences through the existing alert gate.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regclass('public.hg_roster_info') IS NOT NULL OR to_regclass('public.hg_game_seat_rules') IS NULL
 OR EXISTS(SELECT 1 FROM pg_proc WHERE proname IN ('hg_roster','hg_seat_invite'))
 THEN RAISE EXCEPTION 'Unexpected roster schema'; END IF;
 IF md5(pg_get_functiondef('public.hg_alert_dispatch(uuid[])'::regprocedure))
    IS DISTINCT FROM '9181a2180df3a7455be58d42fbfdc109'
 OR md5(pg_get_functiondef('smarter_private.hg_deliver_alert(uuid,uuid,text,text,text,text,text,uuid,uuid,uuid,boolean,timestamptz)'::regprocedure))
    IS DISTINCT FROM '6760b2d164b97ed17932a64f700bd335'
 THEN RAISE EXCEPTION 'Alert routing changed'; END IF;
END $pre$;

CREATE TABLE public.hg_roster_info(
 member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 tags text[] NOT NULL DEFAULT '{}', note text NOT NULL DEFAULT '',
 weekdays integer[] NOT NULL DEFAULT '{}', tonight date, standby boolean NOT NULL DEFAULT false,
 claim_digest bytea UNIQUE, expires_at timestamptz,
 claimant uuid REFERENCES public.commander_home_members(id) ON DELETE SET NULL,
 linked_to uuid REFERENCES public.commander_home_members(id) ON DELETE SET NULL
);
CREATE INDEX hg_roster_claimant ON public.hg_roster_info(claimant);
CREATE INDEX hg_roster_linked ON public.hg_roster_info(linked_to);
ALTER TABLE public.hg_roster_info ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hg_roster_info FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY internal_only ON public.hg_roster_info FOR ALL USING(false) WITH CHECK(false);

-- Approval after removal never restores prior standby consent or a claim.
CREATE FUNCTION smarter_private.hg_retire_availability() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 UPDATE public.hg_roster_info SET weekdays='{}',tonight=NULL,standby=false,
   expires_at=NULL,claimant=NULL,claim_digest=NULL WHERE member_id=OLD.id;
 UPDATE public.hg_roster_info SET expires_at=NULL,claimant=NULL WHERE claimant=OLD.id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_retire_availability() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_retire_availability AFTER UPDATE OF status,banned_at,user_id,group_id ON public.commander_home_members
 FOR EACH ROW WHEN ((OLD.status='approved' AND NEW.status IS DISTINCT FROM 'approved') OR
  OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.group_id IS DISTINCT FROM NEW.group_id OR
  (OLD.banned_at IS NULL AND NEW.banned_at IS NOT NULL))
 EXECUTE FUNCTION smarter_private.hg_retire_availability();

-- A release must respect waiting players, outstanding offers, RSVP capacity,
-- the selected date and both opt-outs. Recheck these on delayed push, too.
CREATE FUNCTION smarter_private.hg_seat_invite(e uuid,u uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=public,extensions AS $$
 SELECT EXISTS(
   SELECT 1 FROM public.commander_home_games g
   JOIN public.commander_home_members m ON m.group_id=g.group_id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL
   JOIN public.hg_roster_info a ON a.member_id=m.id AND a.standby
   WHERE g.id=e AND g.status IN ('scheduled','confirmed','in_progress')
    AND (g.scheduled_date=a.tonight OR extract(dow FROM g.scheduled_date)::int=ANY(a.weekdays))
    AND g.rsvps_closed IS NOT TRUE AND (g.rsvp_closes_at IS NULL OR g.rsvp_closes_at>now())
    AND NOT EXISTS(SELECT 1 FROM public.hg_game_seat_rules z WHERE z.game_id=e AND z.paused)
    AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=e AND q.state IN ('offered','waiting','claiming'))
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=e AND r.user_id=u AND r.response<>'maybe')
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=e AND s.user_id=u AND s.status IN ('reserved','seated'))
    AND coalesce(g.max_players,100)>(SELECT coalesce(sum(1+coalesce(r.bringing_guests,0)),0) FROM public.commander_home_rsvps r
         WHERE r.game_id=e AND r.response='yes')
    AND EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e AND t.status='open_for_rsvp'
      AND t.max_seats>(SELECT count(*) FROM public.commander_home_seat_reservations s WHERE s.table_id=t.id AND s.status IN ('reserved','seated')))
 )
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_seat_invite(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION smarter_private.hg_deliver_alert(g uuid, event_id uuid, kind text, audience text, title_ text, body_ text, operation_ text, target_user uuid DEFAULT NULL::uuid, target_table uuid DEFAULT NULL::uuid, sender_ uuid DEFAULT NULL::uuid, push_ boolean DEFAULT true, expiry_ timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path=public,extensions
AS $function$
DECLARE
 signature_ bytea; previous_ public.hg_alert_keys%ROWTYPE; result_ jsonb;
 heading text; event_type text; target_url text;
BEGIN
 SELECT name INTO heading FROM public.commander_home_groups WHERE id=g AND is_active;
 IF NOT FOUND THEN RAISE EXCEPTION 'Home game unavailable'; END IF;
 signature_:=sha256(convert_to(jsonb_build_array(event_id,kind,audience,title_,body_,target_user,target_table,sender_,push_,expiry_)::text,'UTF8'));
 INSERT INTO public.hg_alert_keys(group_id,operation,digest) VALUES(g,operation_,signature_) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN
    SELECT * INTO previous_ FROM public.hg_alert_keys WHERE group_id=g AND operation=operation_;
    IF previous_.digest IS DISTINCT FROM signature_ THEN RAISE EXCEPTION 'Announcement request conflict'; END IF;
    RETURN previous_.result;
 END IF;
 IF kind='announcement' AND public.fn_try_consume_home_rate_limit(sender_,'home_broadcast_group',5,60) IS NOT TRUE
 THEN RAISE EXCEPTION 'Announcement limit reached'; END IF;
 event_type:=CASE kind WHEN 'announcement' THEN 'home_group_announcement'
    WHEN 'stream' THEN 'home_game_live' WHEN 'table' THEN 'home_game_table'
    WHEN 'reserved' THEN 'home_game_seat' WHEN 'available' THEN 'home_game_seat'
    WHEN 'promoted' THEN 'home_game_seat' WHEN 'late' THEN 'home_game_late'
    WHEN 'new' THEN 'home_game_new' ELSE 'home_game_reminder' END;
 target_url:=CASE WHEN kind='stream' THEN '/room-live?group='||g ELSE '/hub/commander/home-games/'||g END;
 WITH recipients AS (
   SELECT m.user_id FROM public.commander_home_members m
   LEFT JOIN public.commander_home_rsvps r ON r.game_id=event_id AND r.user_id=m.user_id
   WHERE m.group_id=g AND m.user_id IS NOT NULL AND m.status='approved' AND m.banned_at IS NULL
   AND m.user_id IS DISTINCT FROM sender_ AND CASE audience
     WHEN 'members' THEN true
     WHEN 'regulars' THEN m.is_regular
     WHEN 'maybe' THEN r.response='maybe'
     WHEN 'last' THEN EXISTS(
       SELECT 1 FROM (SELECT h.id FROM public.commander_home_games h WHERE h.group_id=g AND h.status='completed'
          ORDER BY h.scheduled_date DESC,h.start_time DESC,h.id LIMIT 1) prev
       WHERE EXISTS(SELECT 1 FROM public.commander_home_rsvps past WHERE past.game_id=prev.id AND past.user_id=m.user_id AND past.checked_in_at IS NOT NULL)
          OR EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=prev.id
            AND (s.arrival_at IS NOT NULL OR s.seated_at IS NOT NULL OR s.status='seated')
            AND (s.user_id=m.user_id OR s.member_id=m.id OR EXISTS(SELECT 1 FROM public.hg_roster_info a WHERE a.member_id=s.member_id AND a.linked_to=m.id))))
     WHEN 'standby' THEN smarter_private.hg_seat_invite(event_id,m.user_id)
     WHEN 'confirmed' THEN r.response='yes'
     WHEN 'unanswered' THEN r.response IS NULL
     WHEN 'waiting' THEN r.response='waitlist' OR EXISTS(SELECT 1 FROM public.hg_seat_queue q
        WHERE q.game_id=event_id AND q.user_id=m.user_id AND q.state IN ('waiting','offered'))
     WHEN 'attending' THEN r.response IN ('yes','maybe','waitlist') OR EXISTS(SELECT 1 FROM public.hg_seat_queue q
        WHERE q.game_id=event_id AND q.user_id=m.user_id AND q.state IN ('waiting','offered'))
     WHEN 'unseated' THEN smarter_private.hg_seat_invite(event_id,m.user_id) OR r.response='yes' AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
        WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status IN ('reserved','seated'))
     WHEN 'seated' THEN EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
        WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status='seated')
     WHEN 'table' THEN EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
        WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status IN ('reserved','seated') AND s.table_id=target_table)
     ELSE left(audience,4)='tag:' AND EXISTS(SELECT 1 FROM public.hg_roster_info a
        WHERE a.member_id=m.id AND substr(audience,5)=ANY(a.tags)) END
   UNION SELECT target_user WHERE audience='direct' AND target_user IS NOT NULL
   UNION SELECT f.user_id FROM public.commander_home_group_follows f WHERE kind='new' AND f.group_id=g
    AND f.notify_new_games AND f.user_id<>sender_
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g AND m.user_id=f.user_id)
 ), inserted AS (
   INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
   SELECT user_id,event_type,heading||': '||title_,body_,target_url,
      jsonb_strip_nulls(jsonb_build_object('group_id',g,'game_id',event_id,'alert_kind',kind,
       'audience',split_part(audience,':',1),'expires_at',expiry_,'_push',CASE WHEN NOT push_ THEN 'in_app_only' END)),false
   FROM recipients RETURNING id
 )
 SELECT jsonb_build_object('success',true,'total',count(*),'members_notified',count(*),'followers_notified',0)
    INTO result_ FROM inserted;
 UPDATE public.hg_alert_keys SET result=result_ WHERE group_id=g AND operation=operation_;
 RETURN result_;
END $function$;
REVOKE ALL ON FUNCTION smarter_private.hg_deliver_alert(uuid,uuid,text,text,text,text,text,uuid,uuid,uuid,boolean,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hg_alert_dispatch(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path=public,extensions
AS $function$
DECLARE current_ public.notifications%ROWTYPE; n public.notifications%ROWTYPE; result_ jsonb:='{}';
BEGIN
 IF cardinality(p_ids)>300 THEN RAISE EXCEPTION 'Invalid notification batch'; END IF;
 FOR n IN SELECT * FROM public.notifications WHERE id=ANY(p_ids) LOOP
   IF n.data->>'audience' IN ('standby','unseated') THEN
     IF NOT smarter_private.hg_seat_invite((n.data->>'game_id')::uuid,n.user_id)
       AND NOT (n.data->>'audience'='unseated' AND EXISTS(
         SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=(n.data->>'game_id')::uuid
           AND r.user_id=n.user_id AND r.response='yes'))
     THEN CONTINUE; END IF;
   END IF;
   current_:=smarter_private.hg_filter_alert(n);
   IF current_.id IS NOT NULL AND NOT (coalesce(current_.data,'{}'::jsonb) ? '_push') THEN
     result_:=result_||jsonb_build_object(n.id::text,jsonb_build_object('expires',current_.data->>'expires_at'));
   END IF;
 END LOOP;
 RETURN result_;
END $function$;
REVOKE ALL ON FUNCTION public.hg_alert_dispatch(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_alert_dispatch(uuid[]) TO service_role;

CREATE FUNCTION public.hg_roster(p_group_id uuid,p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 actor uuid:=auth.uid(); g uuid:=p_group_id; d jsonb:=p_data;
 staff boolean; today date; zone_ text; code_ text; me uuid; dest uuid; mid uuid;
 person public.commander_home_members%ROWTYPE; info public.hg_roster_info%ROWTYPE;
 row_ jsonb; label_ text; key_ uuid; added int:=0; days_ integer[]; labels_ text[];
 event_ uuid; segment_ text; msg text; push_ boolean; op_ uuid;
BEGIN
 SELECT coalesce(nullif(h.timezone,''),'UTC'),club_code
   INTO zone_,code_ FROM public.commander_home_groups h WHERE h.id=g AND h.is_active;
 IF actor IS NULL OR NOT FOUND OR p_action IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object'
 OR octet_length(d::text)>64000 THEN RAISE EXCEPTION 'Roster unavailable' USING ERRCODE='42501'; END IF;
 BEGIN
   today:=(now() AT TIME ZONE zone_)::date;
 EXCEPTION WHEN invalid_parameter_value THEN zone_:='UTC'; today:=(now() AT TIME ZONE 'UTC')::date;
 END;
 staff:=smarter_private.hg_alert_staff(g,actor);
 IF p_action IN ('mine','availability','claim') THEN
   SELECT id INTO me FROM public.commander_home_members WHERE group_id=g AND user_id=actor AND status='approved' AND banned_at IS NULL FOR SHARE;
   IF me IS NULL THEN RAISE EXCEPTION 'Join first' USING ERRCODE='42501'; END IF;
   IF p_action='availability' THEN
     IF jsonb_typeof(d->'days') IS DISTINCT FROM 'array' OR jsonb_typeof(d->'today') IS DISTINCT FROM 'boolean'
       OR jsonb_typeof(d->'standby') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid availability'; END IF;
     days_:=ARRAY(SELECT DISTINCT v::int FROM jsonb_array_elements_text(d->'days') v ORDER BY 1);
     IF array_position(days_,NULL) IS NOT NULL OR NOT (days_<@ARRAY[0,1,2,3,4,5,6]) THEN RAISE EXCEPTION 'Invalid days'; END IF;
     INSERT INTO public.hg_roster_info(member_id,weekdays,tonight,standby)
     VALUES(me,days_,CASE WHEN (d->>'today')::boolean THEN today END,(d->>'standby')::boolean)
     ON CONFLICT(member_id) DO UPDATE SET weekdays=excluded.weekdays,tonight=excluded.tonight,standby=excluded.standby;
   ELSIF p_action='claim' THEN
     UPDATE public.hg_roster_info i SET claimant=me,claim_digest=NULL
       FROM public.commander_home_members m
       WHERE i.member_id=m.id AND m.group_id=g AND m.is_roster_only AND m.user_id IS NULL
         AND m.status='approved' AND m.banned_at IS NULL AND i.expires_at>now() AND i.linked_to IS NULL
         AND i.claim_digest=sha256(convert_to((d->>'key')::uuid::text,'UTF8'));
     IF NOT FOUND THEN RAISE EXCEPTION 'Claim unavailable'; END IF;
   END IF;
   SELECT * INTO info FROM public.hg_roster_info WHERE member_id=me;
   RETURN jsonb_build_object('zone',zone_,'days',coalesce(info.weekdays,'{}'),'today',coalesce(info.tonight=today,false),
     'standby',coalesce(info.standby,false),'pending',EXISTS(SELECT 1 FROM public.hg_roster_info WHERE claimant=me AND expires_at>now()),
     'linked',(SELECT count(*) FROM public.hg_roster_info WHERE linked_to=me));
 END IF;
 IF NOT staff THEN RAISE EXCEPTION 'Staff only' USING ERRCODE='42501'; END IF;
 IF p_action='send' THEN
   segment_:=d->>'audience'; event_:=(d->>'game')::uuid; msg:=btrim(d->>'message');
   push_:=(d->>'push')::boolean; op_:=(d->>'request')::uuid;
   IF segment_ IS NULL OR segment_ NOT IN ('standby','maybe','regulars','last','tag')
     OR msg IS NULL OR length(msg) NOT BETWEEN 1 AND 2000 OR push_ IS NULL OR op_ IS NULL
     OR (segment_='tag' AND coalesce(length(d->>'tag'),0) NOT BETWEEN 1 AND 40)
   THEN RAISE EXCEPTION 'Invalid announcement'; END IF;
   PERFORM 1 FROM public.commander_home_games WHERE id=event_ AND group_id=g
    AND status IN ('scheduled','confirmed','in_progress') FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Game or table unavailable'; END IF;
   RETURN smarter_private.hg_deliver_alert(g,event_,'announcement',
     CASE WHEN segment_='tag' THEN 'tag:'||lower(trim(d->>'tag')) ELSE segment_ END,
     CASE WHEN segment_='standby' THEN 'Seats Available' ELSE 'Announcement' END,
     msg,'send:'||actor||':'||op_,NULL,NULL,actor,push_);
 END IF;
 IF p_action='coverage' THEN
   RETURN (SELECT jsonb_build_object('members',count(*),'subscribed',count(*) FILTER(WHERE subscribed),
       'muted',count(*) FILTER(WHERE muted),'standby',count(*) FILTER(WHERE standby),
       'recent',count(*) FILTER(WHERE recent))
     FROM (SELECT m.id,coalesce(a.standby,false) standby,
       (m.notifications_enabled IS FALSE OR m.notify_announcements IS FALSE OR p.home_game_announcements IS FALSE
         OR coalesce('announcement'=ANY(s.muted),false) OR coalesce(s.frequency,'all')<>'all') muted,
       EXISTS(SELECT 1 FROM public.push_subscriptions b WHERE b.user_id=m.user_id AND b.is_active) subscribed,
       EXISTS(SELECT 1 FROM public.push_subscriptions b WHERE b.user_id=m.user_id AND b.is_active AND b.last_receipt_at>now()-interval '30 days') recent
       FROM public.commander_home_members m LEFT JOIN public.hg_roster_info a ON a.member_id=m.id
       LEFT JOIN public.hg_alert_settings s ON s.group_id=g AND s.user_id=m.user_id AND NOT s.host
       LEFT JOIN public.user_notification_preferences p ON p.user_id=m.user_id
       WHERE m.group_id=g AND m.status='approved' AND m.banned_at IS NULL AND m.user_id IS NOT NULL AND m.user_id<>actor
     ) counts);
 END IF;
 IF p_action='list' THEN
   RETURN jsonb_build_object('code',code_,'zone',zone_,'people',(
    SELECT coalesce(jsonb_agg(to_jsonb(line) ORDER BY line.name,line.id),'[]') FROM (
      SELECT m.id,coalesce(nullif(m.display_name,''),public.fn_hg_caller_display_name(m.user_id),'Member') AS name,
       m.user_id IS NULL AS guest,m.is_regular AS regular,coalesce(a.tags,'{}') AS tags,coalesce(a.note,'') AS note,
       a.expires_at>now() AS invited,CASE WHEN a.expires_at>now() THEN a.claimant END AS claimant,
       coalesce(a.weekdays,'{}') AS days,a.tonight=today AS tonight,a.standby,
       greatest(m.games_attended,h.games) AS games,greatest(m.last_attended,h.latest) AS latest
      FROM public.commander_home_members m LEFT JOIN public.hg_roster_info a ON a.member_id=m.id
      LEFT JOIN LATERAL (
       SELECT count(DISTINCT played.event_id) games,max(played.played_at) latest FROM (
       SELECT r.game_id event_id,r.checked_in_at played_at FROM public.commander_home_rsvps r
        JOIN public.commander_home_games z ON z.id=r.game_id AND z.group_id=g
        WHERE r.user_id=m.user_id AND r.checked_in_at IS NOT NULL
       UNION ALL SELECT s.seat_event_id,coalesce(s.arrival_at,s.seated_at)
       FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON e.id=s.seat_event_id AND e.group_id=g
       WHERE (s.arrival_at IS NOT NULL OR s.seated_at IS NOT NULL OR s.status='seated')
        AND (s.member_id=m.id OR s.user_id=m.user_id OR EXISTS(
          SELECT 1 FROM public.hg_roster_info j WHERE j.member_id=s.member_id AND j.linked_to=m.id))
       ) played
      ) h ON true
      WHERE m.group_id=g AND m.status='approved' AND m.banned_at IS NULL AND a.linked_to IS NULL
    ) line));
 END IF;
 IF p_action='import' THEN
   IF jsonb_typeof(d->'people') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'people') NOT BETWEEN 1 AND 100
   THEN RAISE EXCEPTION 'Import 1 to 100 names'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('hg:import:'||g,0));
   FOR row_ IN SELECT value FROM jsonb_array_elements(d->'people') LOOP
     label_:=trim(regexp_replace(row_->>'name','[[:space:]]+',' ','g'));
     IF label_ IS NULL OR length(label_) NOT BETWEEN 1 AND 120 OR label_ ~ '[[:cntrl:]]'
     THEN RAISE EXCEPTION 'Invalid guest name'; END IF;
     IF EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g AND m.is_roster_only
          AND lower(trim(m.display_name))=lower(label_)) THEN CONTINUE; END IF;
     INSERT INTO public.commander_home_members(group_id,user_id,display_name,role,status,is_roster_only,added_by_user_id,joined_at,notifications_enabled)
       VALUES(g,NULL,label_,'member','approved',true,actor,now(),false) RETURNING id INTO mid;
     added:=added+1;
   END LOOP;
   RETURN jsonb_build_object('added',added,'skipped',jsonb_array_length(d->'people')-added);
 END IF;
 mid:=(d->>'id')::uuid;
 SELECT * INTO person FROM public.commander_home_members WHERE id=mid AND group_id=g AND status='approved' AND banned_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Player unavailable'; END IF;
 INSERT INTO public.hg_roster_info(member_id) VALUES(mid) ON CONFLICT DO NOTHING;
 SELECT * INTO info FROM public.hg_roster_info WHERE member_id=mid FOR UPDATE;
 IF info.linked_to IS NOT NULL THEN RAISE EXCEPTION 'Player already linked'; END IF;
 IF p_action='edit' THEN
   labels_:=ARRAY(SELECT DISTINCT lower(trim(x)) FROM jsonb_array_elements_text(d->'tags') x WHERE trim(x)<>'' ORDER BY 1);
   IF cardinality(labels_)>12 OR EXISTS(SELECT 1 FROM unnest(labels_) t WHERE length(t)>40)
     OR jsonb_typeof(d->'tags') IS DISTINCT FROM 'array' OR jsonb_typeof(d->'regular') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(d->'note') IS DISTINCT FROM 'string' OR length(d->>'note')>2000 THEN RAISE EXCEPTION 'Invalid details'; END IF;
   UPDATE public.hg_roster_info SET tags=labels_,note=d->>'note' WHERE member_id=mid;
   UPDATE public.commander_home_members SET is_regular=(d->>'regular')::boolean WHERE id=mid;
 ELSIF person.user_id IS NOT NULL OR person.is_roster_only IS NOT TRUE THEN RAISE EXCEPTION 'Guest required';
 ELSIF p_action='invite' THEN
   key_:=gen_random_uuid();
   UPDATE public.hg_roster_info SET claim_digest=sha256(convert_to(key_::text,'UTF8')),expires_at=now()+interval '7 days',claimant=NULL WHERE member_id=mid;
   RETURN jsonb_build_object('key',key_,'code',code_);
 ELSIF p_action='revoke' THEN
   UPDATE public.hg_roster_info SET claim_digest=NULL,expires_at=NULL,claimant=NULL WHERE member_id=mid;
 ELSIF p_action IN ('approve','archive') THEN
   IF EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON s.seat_event_id=e.id
       WHERE s.member_id=mid AND s.status IN ('reserved','seated') AND e.status IN ('confirmed','scheduled','in_progress'))
     THEN RAISE EXCEPTION 'Guest still seated'; END IF;
   IF p_action='approve' THEN
     dest:=(d->>'claimant')::uuid;
     IF dest IS NULL OR dest IS DISTINCT FROM info.claimant OR info.expires_at IS NULL OR info.expires_at<=now()
      OR NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.id=dest AND m.group_id=g
        AND m.status='approved' AND m.user_id IS NOT NULL AND m.banned_at IS NULL FOR UPDATE)
      THEN RAISE EXCEPTION 'Claim unavailable'; END IF;
     INSERT INTO public.hg_roster_info(member_id,tags,note) VALUES(dest,info.tags,info.note)
      ON CONFLICT(member_id) DO UPDATE SET tags=ARRAY(SELECT DISTINCT v FROM unnest(hg_roster_info.tags||info.tags) v ORDER BY 1),
        note=concat_ws(E'\n',nullif(hg_roster_info.note,''),nullif(info.note,''));
     IF EXISTS(SELECT 1 FROM public.hg_roster_info WHERE member_id=dest AND (cardinality(tags)>12 OR length(note)>2000))
      THEN RAISE EXCEPTION 'Too many combined notes or tags'; END IF;
     UPDATE public.commander_home_members SET games_attended=coalesce(games_attended,0)+coalesce(person.games_attended,0),
       is_regular=coalesce(is_regular,false) OR coalesce(person.is_regular,false),
       last_attended=greatest(last_attended,person.last_attended) WHERE id=dest;
   END IF;
   UPDATE public.hg_roster_info SET claim_digest=NULL,expires_at=NULL,claimant=NULL,linked_to=dest,tags='{}',note='' WHERE member_id=mid;
   UPDATE public.commander_home_members SET status='declined' WHERE id=mid;
 ELSE RAISE EXCEPTION 'Invalid roster action'; END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.hg_roster(uuid,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_roster(uuid,text,jsonb) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_roster(uuid,text,jsonb)','EXECUTE')
   OR NOT has_function_privilege('authenticated','public.hg_roster(uuid,text,jsonb)','EXECUTE')
   OR has_table_privilege('authenticated','public.hg_roster_info','SELECT')
   OR has_table_privilege('service_role','public.hg_roster_info','SELECT')
   OR has_function_privilege('authenticated','public.hg_alert_dispatch(uuid[])','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected permissions'; END IF;
END $post$;
COMMIT;

-- ROLLBACK: retain private roster history and restore dispatch/selection first.
-- BEGIN;
-- DROP TRIGGER hg_retire_availability ON public.commander_home_members;
-- DROP FUNCTION smarter_private.hg_retire_availability();
-- DROP FUNCTION public.hg_roster(uuid,text,jsonb);
-- CREATE OR REPLACE FUNCTION public.hg_alert_dispatch(p_ids uuid[])
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE current_ public.notifications%ROWTYPE; n public.notifications%ROWTYPE; result_ jsonb:='{}';
-- BEGIN
--  IF cardinality(p_ids)>300 THEN RAISE EXCEPTION 'Invalid notification batch'; END IF;
--  FOR n IN SELECT * FROM public.notifications WHERE id=ANY(p_ids) LOOP
--    current_:=smarter_private.hg_filter_alert(n);
--    IF current_.id IS NOT NULL AND NOT (coalesce(current_.data,'{}'::jsonb) ? '_push') THEN
--      result_:=result_||jsonb_build_object(n.id::text,jsonb_build_object('expires',current_.data->>'expires_at'));
--    END IF;
--  END LOOP;
--  RETURN result_;
-- END $function$;
-- CREATE OR REPLACE FUNCTION smarter_private.hg_deliver_alert(g uuid, event_id uuid, kind text, audience text, title_ text, body_ text, operation_ text, target_user uuid DEFAULT NULL::uuid, target_table uuid DEFAULT NULL::uuid, sender_ uuid DEFAULT NULL::uuid, push_ boolean DEFAULT true, expiry_ timestamp with time zone DEFAULT NULL::timestamp with time zone)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--  signature_ bytea; previous_ public.hg_alert_keys%ROWTYPE; result_ jsonb;
--  heading text; event_type text; target_url text;
-- BEGIN
--  SELECT name INTO heading FROM public.commander_home_groups WHERE id=g AND is_active;
--  IF NOT FOUND THEN RAISE EXCEPTION 'Home game unavailable'; END IF;
--  signature_:=sha256(convert_to(jsonb_build_array(event_id,kind,audience,title_,body_,target_user,target_table,sender_,push_,expiry_)::text,'UTF8'));
--  INSERT INTO public.hg_alert_keys(group_id,operation,digest) VALUES(g,operation_,signature_) ON CONFLICT DO NOTHING;
--  IF NOT FOUND THEN
--     SELECT * INTO previous_ FROM public.hg_alert_keys WHERE group_id=g AND operation=operation_;
--     IF previous_.digest IS DISTINCT FROM signature_ THEN RAISE EXCEPTION 'Announcement request conflict'; END IF;
--     RETURN previous_.result;
--  END IF;
--  IF kind='announcement' AND public.fn_try_consume_home_rate_limit(sender_,'home_broadcast_group',5,60) IS NOT TRUE
--  THEN RAISE EXCEPTION 'Announcement limit reached'; END IF;
--  event_type:=CASE kind WHEN 'announcement' THEN 'home_group_announcement'
--     WHEN 'stream' THEN 'home_game_live' WHEN 'table' THEN 'home_game_table'
--     WHEN 'reserved' THEN 'home_game_seat' WHEN 'available' THEN 'home_game_seat'
--     WHEN 'promoted' THEN 'home_game_seat' WHEN 'late' THEN 'home_game_late'
--     WHEN 'new' THEN 'home_game_new' ELSE 'home_game_reminder' END;
--  target_url:=CASE WHEN kind='stream' THEN '/room-live?group='||g ELSE '/hub/commander/home-games/'||g END;
--  WITH recipients AS (
--    SELECT m.user_id FROM public.commander_home_members m
--    LEFT JOIN public.commander_home_rsvps r ON r.game_id=event_id AND r.user_id=m.user_id
--    WHERE m.group_id=g AND m.user_id IS NOT NULL AND m.status='approved' AND m.banned_at IS NULL
--    AND m.user_id IS DISTINCT FROM sender_ AND CASE audience
--      WHEN 'members' THEN true
--      WHEN 'confirmed' THEN r.response='yes'
--      WHEN 'unanswered' THEN r.response IS NULL
--      WHEN 'waiting' THEN r.response='waitlist' OR EXISTS(SELECT 1 FROM public.hg_seat_queue q
--         WHERE q.game_id=event_id AND q.user_id=m.user_id AND q.state IN ('waiting','offered'))
--      WHEN 'attending' THEN r.response IN ('yes','maybe','waitlist') OR EXISTS(SELECT 1 FROM public.hg_seat_queue q
--         WHERE q.game_id=event_id AND q.user_id=m.user_id AND q.state IN ('waiting','offered'))
--      WHEN 'unseated' THEN r.response='yes' AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
--         WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status IN ('reserved','seated'))
--      WHEN 'seated' THEN EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
--         WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status='seated')
--      WHEN 'table' THEN EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
--         WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status IN ('reserved','seated') AND s.table_id=target_table)
--      ELSE false END
--    UNION SELECT target_user WHERE audience='direct' AND target_user IS NOT NULL
--    UNION SELECT f.user_id FROM public.commander_home_group_follows f WHERE kind='new' AND f.group_id=g
--     AND f.notify_new_games AND f.user_id<>sender_
--     AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g AND m.user_id=f.user_id)
--  ), inserted AS (
--    INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
--    SELECT user_id,event_type,heading||': '||title_,body_,target_url,
--       jsonb_strip_nulls(jsonb_build_object('group_id',g,'game_id',event_id,'alert_kind',kind,
--        'audience',audience,'expires_at',expiry_,'_push',CASE WHEN NOT push_ THEN 'in_app_only' END)),false
--    FROM recipients RETURNING id
--  )
--  SELECT jsonb_build_object('success',true,'total',count(*),'members_notified',count(*),'followers_notified',0)
--     INTO result_ FROM inserted;
--  UPDATE public.hg_alert_keys SET result=result_ WHERE group_id=g AND operation=operation_;
--  RETURN result_;
-- END $function$;
-- DROP FUNCTION smarter_private.hg_seat_invite(uuid,uuid);
-- ALTER TABLE public.hg_roster_info RENAME TO hg_roster_info_archive;
-- COMMIT;
