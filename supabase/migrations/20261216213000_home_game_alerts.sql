-- TIER: 3. AUTHOR: Home Games. AFFECTS: home notifications, targeted audiences and reminders.
-- IRREVERSIBLE: no. The existing 15 minute reminder job used server time and exposed
-- addresses. Keep that job, the existing notification/outbox and per-device gates.
-- Only Home Game events enter this preference and attribution path.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.fn_send_home_game_reminders()'::regprocedure))
   IS DISTINCT FROM '414471630d31f1699e2bfec388a534e6' OR
   to_regclass('public.hg_seat_queue') IS NULL OR
   EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
     AND proname IN ('hg_live_alert','hg_alert_control','hg_target_announcement','hg_alert_dispatch'))
 THEN RAISE EXCEPTION 'pre-flight failed: Home Game alert dependencies or drift'; END IF;
END $pre$;

CREATE TABLE public.hg_alert_settings (
 group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 host boolean NOT NULL, muted text[] NOT NULL DEFAULT '{}',
 frequency text NOT NULL CHECK(frequency IN ('all','essential','off')),
 quiet_start time, quiet_end time, zone text NOT NULL,
 PRIMARY KEY(group_id,user_id,host)
);
CREATE INDEX hg_alert_settings_user ON public.hg_alert_settings(user_id);
CREATE TABLE public.hg_alert_log (
 notification_id uuid PRIMARY KEY REFERENCES public.notifications(id) ON DELETE CASCADE,
 group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 kind text NOT NULL, audience text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hg_alert_log_group ON public.hg_alert_log(group_id,created_at DESC);
CREATE TABLE public.hg_alert_keys (
 group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 operation text NOT NULL, digest bytea, result jsonb, PRIMARY KEY(group_id,operation)
);
ALTER TABLE public.hg_alert_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_alert_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_alert_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hg_alert_settings,public.hg_alert_log,public.hg_alert_keys
 FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY internal_only ON public.hg_alert_settings FOR ALL USING(false) WITH CHECK(false);
CREATE POLICY internal_only ON public.hg_alert_log FOR ALL USING(false) WITH CHECK(false);
CREATE POLICY internal_only ON public.hg_alert_keys FOR ALL USING(false) WITH CHECK(false);

CREATE FUNCTION smarter_private.hg_alert_staff(g uuid,u uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=public,extensions AS $$
 SELECT EXISTS(SELECT 1 FROM public.commander_home_groups h WHERE h.id=g AND h.is_active AND
   (h.owner_id=u OR EXISTS(SELECT 1 FROM public.commander_home_members m
    WHERE m.group_id=h.id AND m.user_id=u AND m.status='approved' AND m.role='admin' AND m.banned_at IS NULL)))
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_alert_staff(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- All audience decisions run under auth.uid(). Host settings belong to the
-- group owner. A new owner cannot inherit the previous owner's settings.
CREATE FUNCTION public.hg_alert_control(p_group_id uuid,p_mode text,p_settings jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 u uuid:=auth.uid(); owner_id_ uuid; staff boolean; is_host boolean:=p_mode='host';
 rec public.hg_alert_settings%ROWTYPE;
 allowed text[]:=ARRAY['new','24h','2h','reserved','available','promoted','started','table','stream','changed','cancelled','ended','late','rsvp','announcement'];
BEGIN
 SELECT owner_id INTO owner_id_ FROM public.commander_home_groups WHERE id=p_group_id AND is_active;
 staff:=smarter_private.hg_alert_staff(p_group_id,u);
 IF u IS NULL OR owner_id_ IS NULL OR p_mode IS NULL OR p_mode NOT IN ('player','host','events','report')
 OR (p_mode<>'player' AND NOT staff)
 OR (NOT staff AND NOT EXISTS (SELECT 1 FROM public.commander_home_members m
       WHERE m.group_id=p_group_id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.commander_home_group_follows f WHERE f.group_id=p_group_id AND f.user_id=u))
 THEN RAISE EXCEPTION 'Alert settings unavailable' USING ERRCODE='42501'; END IF;
 IF p_mode='events' THEN
   RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id,'title',g.title,'date',g.scheduled_date,'time',g.start_time,
    'openTables',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'number',t.table_number)
      ORDER BY t.table_number),'[]') FROM public.commander_home_game_tables t
      WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
   ) ORDER BY g.scheduled_date,g.start_time),'[]') FROM public.commander_home_games g
    WHERE g.group_id=p_group_id AND g.status IN ('scheduled','confirmed','in_progress')
    AND (g.scheduled_date>=current_date-1 OR g.status='in_progress'));
 END IF;
 IF p_mode='report' THEN
   -- Aggregate only. Provider acceptance never implies the device displayed it.
   RETURN (SELECT coalesce(jsonb_agg(to_jsonb(summary) ORDER BY summary.at DESC),'[]') FROM (
    SELECT l.created_at AS at,l.kind,l.audience,count(*) AS created,count(*) FILTER(WHERE n.read) AS opened,
      count(*) FILTER(WHERE p.status='sent') AS accepted,
      count(*) FILTER(WHERE p.status IN ('pending','processing')) AS pending,
      count(*) FILTER(WHERE p.status='skipped' OR n.data ? '_push') AS skipped,
      count(*) FILTER(WHERE p.status='failed' OR (p.id IS NULL AND NOT (n.data ? '_push'))) AS unconfirmed
    FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
    LEFT JOIN LATERAL (SELECT o.id,o.status FROM public.push_outbox o
      WHERE o.recipient_user_id=n.user_id AND o.related_entity_id=n.id
      AND o.created_at BETWEEN l.created_at-interval '1 minute' AND l.created_at+interval '1 minute' LIMIT 1) p ON true
    WHERE l.group_id=p_group_id AND l.created_at>now()-interval '30 days'
    GROUP BY l.created_at,l.kind,l.audience ORDER BY l.created_at DESC LIMIT 30
   ) summary);
 END IF;
 IF is_host THEN u:=owner_id_; END IF;
 IF p_settings IS NOT NULL THEN
   IF jsonb_typeof(p_settings->'muted') IS DISTINCT FROM 'array' OR length(p_settings::text)>1024 THEN
    RAISE EXCEPTION 'Invalid settings'; END IF;
   rec.muted:=ARRAY(SELECT DISTINCT jsonb_array_elements_text(p_settings->'muted'));
   rec.frequency:=CASE WHEN is_host THEN 'all' ELSE p_settings->>'frequency' END;
   rec.zone:=CASE WHEN is_host THEN 'UTC' ELSE p_settings->>'zone' END;
   IF NOT is_host THEN
     rec.quiet_start:=(p_settings->>'start')::time; rec.quiet_end:=(p_settings->>'end')::time;
   END IF;
   IF NOT rec.muted<@allowed OR (is_host AND 'announcement'=ANY(rec.muted))
    OR (rec.quiet_start IS NULL)<>(rec.quiet_end IS NULL) OR rec.quiet_start=rec.quiet_end
    OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=rec.zone)
   THEN RAISE EXCEPTION 'Invalid alert preferences'; END IF;
   INSERT INTO public.hg_alert_settings VALUES
    (p_group_id,u,is_host,rec.muted,rec.frequency,rec.quiet_start,rec.quiet_end,rec.zone)
   ON CONFLICT(group_id,user_id,host) DO UPDATE SET muted=excluded.muted,frequency=excluded.frequency,
      quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end,zone=excluded.zone;
 END IF;
 SELECT * INTO rec FROM public.hg_alert_settings WHERE group_id=p_group_id AND user_id=u AND host=is_host;
 RETURN jsonb_build_object('muted',coalesce(rec.muted,CASE WHEN is_host THEN '{}'::text[] ELSE ARRAY['stream'] END),
   'frequency',coalesce(rec.frequency,'all'),'zone',rec.zone,'start',to_char(rec.quiet_start,'HH24:MI'),'end',to_char(rec.quiet_end,'HH24:MI'));
END $$;
REVOKE ALL ON FUNCTION public.hg_alert_control(uuid,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_alert_control(uuid,text,jsonb) TO authenticated;

-- Preserve existing Commander and RSVP producers. Narrow the trigger to
-- typed Home Game rows. Silence means in-app only; explicit opt-outs get no row.
CREATE FUNCTION smarter_private.hg_filter_alert(n public.notifications) RETURNS public.notifications LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions AS $$
DECLARE
 gid uuid; game uuid;
 kind text; local_time time; owner_ uuid; host_ uuid; state_ text; dest text;
 prefs public.hg_alert_settings%ROWTYPE;
 m public.commander_home_members%ROWTYPE;
 p public.user_notification_preferences%ROWTYPE;
BEGIN
 IF NOT (coalesce(n.data,'{}') ?| ARRAY['group_id','game_id']) THEN RETURN n; END IF;
 gid:=(n.data->>'group_id')::uuid; game:=(n.data->>'game_id')::uuid;
 kind:=CASE n.type
  WHEN 'home_game_new' THEN 'new' WHEN 'home_game_new_followed' THEN 'new'
  WHEN 'home_game_cancelled' THEN 'cancelled' WHEN 'home_game_rsvp' THEN 'rsvp'
  WHEN 'home_game_rsvp_confirmed' THEN 'rsvp' WHEN 'home_game_waitlist_promoted' THEN 'promoted'
  WHEN 'home_group_announcement' THEN 'announcement' WHEN 'home_group_announcement_followed' THEN 'announcement'
  ELSE n.data->>'alert_kind' END;
 IF game IS NOT NULL THEN
   SELECT g.group_id,g.host_id,g.status INTO gid,host_,state_ FROM public.commander_home_games g
    WHERE g.id=game AND (gid IS NULL OR g.group_id=gid);
   IF gid IS NULL OR state_='draft' OR (state_ IN ('cancelled','completed') AND kind NOT IN ('cancelled','ended'))
     OR (kind IN ('24h','2h') AND (state_ NOT IN ('scheduled','confirmed') OR
       NOT EXISTS (SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=game AND r.user_id=n.user_id AND r.response='yes')))
     OR (kind='promoted' AND n.type='home_game_seat' AND NOT EXISTS (
       SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=game AND q.user_id=n.user_id AND q.state='offered'
       AND q.offered_until=(n.data->>'expires_at')::timestamptz AND q.offered_until>now()))
    THEN RETURN NULL; END IF;
 END IF;
 IF gid IS NULL OR kind IS NULL THEN RETURN n; END IF;
 SELECT owner_id INTO owner_ FROM public.commander_home_groups WHERE id=gid AND is_active;
 IF owner_ IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO m FROM public.commander_home_members WHERE group_id=gid AND user_id=n.user_id;
 IF m.banned_at IS NOT NULL OR m.notifications_enabled IS FALSE OR m.status IN ('removed','banned','declined')
  OR (kind='new' AND m.notify_new_games IS FALSE)
  OR (kind IN ('24h','2h','changed','started','ended') AND m.notify_game_reminders IS FALSE)
  OR (kind IN ('announcement','stream','table') AND m.notify_announcements IS FALSE)
  OR (kind IN ('rsvp','reserved','available','promoted','late') AND m.notify_rsvp_updates IS FALSE)
 THEN RETURN NULL; END IF;
 IF n.user_id IS DISTINCT FROM owner_ AND n.user_id IS DISTINCT FROM host_ AND m.status IS DISTINCT FROM 'approved'
 AND NOT (kind IN ('new','announcement') AND EXISTS (SELECT 1 FROM public.commander_home_group_follows f
   WHERE f.group_id=gid AND f.user_id=n.user_id AND CASE WHEN kind='new' THEN f.notify_new_games ELSE f.notify_announcements END))
 THEN RETURN NULL; END IF;
 SELECT * INTO p FROM public.user_notification_preferences WHERE user_id=n.user_id;
 IF (kind='new' AND p.home_game_new_game_posted IS FALSE)
 OR (kind='cancelled' AND p.home_game_cancellations IS FALSE)
 OR (kind IN ('24h','2h','changed','started','ended') AND p.home_game_reminders IS FALSE)
 OR (kind IN ('announcement','stream','table') AND p.home_game_announcements IS FALSE)
 OR (kind='stream' AND p.live_notifications IS FALSE)
 OR (kind IN ('reserved','available','promoted') AND p.home_game_rsvp_confirmations IS FALSE)
 OR (kind='late' AND p.home_game_host_requests IS FALSE)
 THEN RETURN NULL; END IF;
 IF kind<>'announcement' AND EXISTS(SELECT 1 FROM public.hg_alert_settings
   WHERE group_id=gid AND user_id=owner_ AND host AND kind=ANY(muted)) THEN RETURN NULL; END IF;
 SELECT * INTO prefs FROM public.hg_alert_settings WHERE group_id=gid AND user_id=n.user_id AND NOT host;
 IF kind=ANY(prefs.muted) OR (kind='stream' AND prefs.user_id IS NULL) THEN RETURN NULL; END IF;
 local_time:=(now() AT TIME ZONE prefs.zone)::time;
 IF prefs.frequency='off' OR (prefs.frequency='essential' AND kind NOT IN ('cancelled','changed','reserved','promoted','2h','late'))
 OR (prefs.quiet_start<prefs.quiet_end AND local_time>=prefs.quiet_start AND local_time<prefs.quiet_end)
 OR (prefs.quiet_start>prefs.quiet_end AND (local_time>=prefs.quiet_start OR local_time<prefs.quiet_end))
 THEN n.data:=n.data||'{"_push":"in_app_only"}'::jsonb; END IF;
 IF kind='announcement' AND NOT n.data ? 'audience' THEN
   n.data:=n.data||jsonb_build_object('audience',CASE WHEN n.type='home_group_announcement_followed' THEN 'followers' ELSE 'members' END);
 END IF;
 IF game IS NOT NULL THEN
   SELECT '/hub/home-games/'||slug INTO dest FROM public.social_pages
     WHERE linked_entity_type='home_group' AND linked_entity_id=gid::text LIMIT 1;
   dest:=coalesce(dest,'/hub/commander/home-games/'||gid);
   n.link:=CASE WHEN kind IN ('cancelled','ended') THEN dest
     ELSE dest||'?lineupEvent='||game||CASE WHEN kind IN ('available','promoted') THEN '&rsvpAction=seat' ELSE '' END||'#lineup' END;
 END IF;
 IF kind='cancelled' THEN
   n.title:='Home Game Cancelled'; n.message:='Open Your Home Game For Details.';
   n.data:=n.data-'reason';
 END IF;
 n.data:=n.data||jsonb_build_object('group_id',gid,'alert_kind',kind);
 RETURN n;
END $$;

REVOKE ALL ON FUNCTION smarter_private.hg_filter_alert(public.notifications) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION smarter_private.hg_gate_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions AS $$
DECLARE filtered public.notifications%ROWTYPE;
BEGIN
 filtered:=smarter_private.hg_filter_alert(NEW);
 IF filtered.id IS NULL THEN RETURN NULL; END IF;
 RETURN filtered;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_gate_alert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_home_alert_gate BEFORE INSERT ON public.notifications FOR EACH ROW
 WHEN (NEW.type IN ('home_game_new','home_game_new_followed','home_game_cancelled','home_game_rsvp','home_game_rsvp_confirmed',
   'home_game_waitlist_promoted','home_group_announcement','home_group_announcement_followed','home_game_reminder',
   'home_game_seat','home_game_live','home_game_table','home_game_late'))
 EXECUTE FUNCTION smarter_private.hg_gate_alert();

CREATE FUNCTION smarter_private.hg_log_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,extensions AS $$
BEGIN
 INSERT INTO public.hg_alert_log(notification_id,group_id,kind,audience)
 VALUES(NEW.id,(NEW.data->>'group_id')::uuid,NEW.data->>'alert_kind',coalesce(NEW.data->>'audience','automatic'));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_log_alert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_home_alert_log AFTER INSERT ON public.notifications FOR EACH ROW
 WHEN (NEW.type IN ('home_game_new','home_game_new_followed','home_game_cancelled','home_game_rsvp','home_game_rsvp_confirmed',
   'home_game_waitlist_promoted','home_group_announcement','home_group_announcement_followed','home_game_reminder',
   'home_game_seat','home_game_live','home_game_table','home_game_late') AND NEW.data ? 'alert_kind' AND NEW.data ? 'group_id')
 EXECUTE FUNCTION smarter_private.hg_log_alert();

-- The only public caller that supplies a message is the host-authorized,
-- rate-limited and idempotent targeted announcement RPC below.
CREATE FUNCTION smarter_private.hg_deliver_alert(
 g uuid,event_id uuid,kind text,audience text,title_ text,body_ text,operation_ text,
 target_user uuid DEFAULT NULL,target_table uuid DEFAULT NULL,sender_ uuid DEFAULT NULL,
 push_ boolean DEFAULT true,expiry_ timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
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
     WHEN 'confirmed' THEN r.response='yes'
     WHEN 'unanswered' THEN r.response IS NULL
     WHEN 'waiting' THEN r.response='waitlist' OR EXISTS(SELECT 1 FROM public.hg_seat_queue q
        WHERE q.game_id=event_id AND q.user_id=m.user_id AND q.state IN ('waiting','offered'))
     WHEN 'attending' THEN r.response IN ('yes','maybe','waitlist') OR EXISTS(SELECT 1 FROM public.hg_seat_queue q
        WHERE q.game_id=event_id AND q.user_id=m.user_id AND q.state IN ('waiting','offered'))
     WHEN 'unseated' THEN r.response='yes' AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
        WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status IN ('reserved','seated'))
     WHEN 'seated' THEN EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
        WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status='seated')
     WHEN 'table' THEN EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
        WHERE s.seat_event_id=event_id AND s.user_id=m.user_id AND s.status IN ('reserved','seated') AND s.table_id=target_table)
     ELSE false END
   UNION SELECT target_user WHERE audience='direct' AND target_user IS NOT NULL
   UNION SELECT f.user_id FROM public.commander_home_group_follows f WHERE kind='new' AND f.group_id=g
    AND f.notify_new_games AND f.user_id<>sender_
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g AND m.user_id=f.user_id)
 ), inserted AS (
   INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
   SELECT user_id,event_type,heading||': '||title_,body_,target_url,
      jsonb_strip_nulls(jsonb_build_object('group_id',g,'game_id',event_id,'alert_kind',kind,
       'audience',audience,'expires_at',expiry_,'_push',CASE WHEN NOT push_ THEN 'in_app_only' END)),false
   FROM recipients RETURNING id
 )
 SELECT jsonb_build_object('success',true,'total',count(*),'members_notified',count(*),'followers_notified',0)
    INTO result_ FROM inserted;
 UPDATE public.hg_alert_keys SET result=result_ WHERE group_id=g AND operation=operation_;
 RETURN result_;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_deliver_alert(uuid,uuid,text,text,text,text,text,uuid,uuid,uuid,boolean,timestamptz)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.hg_target_announcement(p_group_id uuid,p_game uuid,p_audience text,p_table uuid,
 p_message text,p_push boolean,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR NOT smarter_private.hg_alert_staff(p_group_id,actor)
 THEN RAISE EXCEPTION 'Only group staff may announce' USING ERRCODE='42501'; END IF;
 IF p_audience IS NULL OR p_audience NOT IN ('confirmed','unanswered','waiting','seated','table')
 OR p_message IS NULL OR length(btrim(p_message)) NOT BETWEEN 1 AND 2000 OR p_request IS NULL OR p_push IS NULL
 OR (p_audience='table')<>(p_table IS NOT NULL)
 THEN RAISE EXCEPTION 'Invalid announcement'; END IF;
 PERFORM 1 FROM public.commander_home_games WHERE group_id=p_group_id AND id=p_game
   AND status IN ('scheduled','confirmed','in_progress') FOR SHARE;
 IF NOT FOUND OR (p_table IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.commander_home_game_tables
      WHERE game_id=p_game AND id=p_table AND status IN ('open_for_rsvp','running')))
 THEN RAISE EXCEPTION 'Game or table unavailable'; END IF;
 RETURN smarter_private.hg_deliver_alert(p_group_id,p_game,'announcement',p_audience,'Announcement',
    btrim(p_message),'send:'||actor||':'||p_request,NULL,p_table,actor,p_push);
END $$;
REVOKE ALL ON FUNCTION public.hg_target_announcement(uuid,uuid,text,uuid,text,boolean,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_target_announcement(uuid,uuid,text,uuid,text,boolean,uuid) TO authenticated;

-- Invoked only by the stream service after active video and session verification.
CREATE FUNCTION public.hg_live_alert(p_group_id uuid,p_session_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE owner_ uuid;
BEGIN
 SELECT owner_id INTO owner_ FROM public.commander_home_groups WHERE id=p_group_id AND is_active;
 IF NOT FOUND OR p_session_id IS NULL THEN RAISE EXCEPTION 'Live session unavailable'; END IF;
 RETURN smarter_private.hg_deliver_alert(p_group_id,NULL,'stream','members','Room Live',
   'The Room Is Streaming. Open To Watch.','stream:'||p_session_id,NULL,NULL,owner_);
END $$;
REVOKE ALL ON FUNCTION public.hg_live_alert(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_live_alert(uuid,uuid) TO service_role;

CREATE FUNCTION smarter_private.hg_event_alert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE game_ public.commander_home_games%ROWTYPE; e uuid; g uuid;
BEGIN
 IF TG_TABLE_NAME='commander_home_games' THEN
   e:=NEW.id; g:=NEW.group_id;
   IF OLD.status='draft' AND NEW.status IN ('scheduled','confirmed') THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'new','members','New Game Scheduled',
      'Open To RSVP Or Pick A Seat.','new:'||e,NULL,NULL,NEW.host_id);
   ELSIF NEW.status='in_progress' AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'started','attending','Game Started','Open The Lineup.','start:'||e);
   ELSIF NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'ended','confirmed','Game Ended','Thanks For Playing.','end:'||e);
   ELSIF NEW.status IN ('scheduled','confirmed') AND
     (NEW.scheduled_date,NEW.start_time,NEW.timezone) IS DISTINCT FROM (OLD.scheduled_date,OLD.start_time,OLD.timezone)
   THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'changed','attending','Schedule Changed',
      'Check The Updated Date And Time Before You Travel.','change:'||gen_random_uuid());
   END IF;
   RETURN NEW;
 END IF;
 IF TG_TABLE_NAME='commander_home_seat_reservations' THEN e:=NEW.seat_event_id; ELSE e:=NEW.game_id; END IF;
 SELECT * INTO game_ FROM public.commander_home_games WHERE id=e AND status IN ('scheduled','confirmed','in_progress');
 IF NOT FOUND THEN RETURN NEW; END IF;
 g:=game_.group_id;
 IF TG_TABLE_NAME='commander_home_game_tables' THEN
   IF NEW.status='running' AND (TG_OP='INSERT' OR OLD.status<>'running') THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'started','attending','Game Started','Open The Lineup.','start:'||e);
   END IF;
   IF NEW.status IN ('open_for_rsvp','running') AND (TG_OP='INSERT' OR OLD.status NOT IN ('open_for_rsvp','running'))
      AND EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE game_id=e AND id<>NEW.id AND status IN ('open_for_rsvp','running')) THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'table','attending','Another Table Opened',
      'Check The Lineup For Seats.','table:'||NEW.id);
   END IF;
 ELSIF TG_TABLE_NAME='hg_seat_queue' THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'promoted','direct','A Seat Is Held For You',
      'Open The Lineup To Accept Your Waitlist Offer Before It Expires.','offer:'||NEW.offer_id,NEW.user_id,
      NULL,NULL,true,NEW.offered_until);
 ELSE
   IF NEW.status='reserved' AND NEW.user_id IS NOT NULL AND
     (TG_OP='INSERT' OR (OLD.status,OLD.seat_number,OLD.table_id) IS DISTINCT FROM (NEW.status,NEW.seat_number,NEW.table_id)) THEN
     PERFORM smarter_private.hg_deliver_alert(g,e,'reserved','direct','Seat Reserved',
       'Your Seat Is '||NEW.seat_number||'. Open The Lineup For Details.','reserved:'||gen_random_uuid(),NEW.user_id);
   ELSIF TG_OP='UPDATE' AND NEW.late_until IS NOT NULL AND OLD.late_until IS DISTINCT FROM NEW.late_until THEN
     PERFORM smarter_private.hg_deliver_alert(g,e,'late','direct','Player Running Late',
       'Check The Arrival Update For Seat '||NEW.seat_number||'.','late:'||gen_random_uuid(),game_.host_id);
   ELSIF TG_OP='UPDATE' AND OLD.status IN ('reserved','seated') AND NEW.status NOT IN ('reserved','seated')
    AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=e AND state IN ('waiting','offered'))
    AND EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.id=NEW.table_id AND t.status IN ('open_for_rsvp','running')
      AND (SELECT count(*) FROM public.commander_home_seat_reservations s
        WHERE s.table_id=t.id AND s.status IN ('reserved','seated'))=t.max_seats-1)
   THEN
     PERFORM smarter_private.hg_deliver_alert(g,e,'available','unseated','Seat Available',
       'A Numbered Seat Opened. Check Availability.','open:'||gen_random_uuid(),NULL,NULL,NEW.user_id);
   END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_event_alert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_game_alert AFTER UPDATE OF status,scheduled_date,start_time,timezone ON public.commander_home_games
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_event_alert();
CREATE TRIGGER hg_table_alert AFTER INSERT OR UPDATE OF status ON public.commander_home_game_tables
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_event_alert();
CREATE TRIGGER hg_reservation_alert AFTER INSERT OR UPDATE OF status,seat_number,table_id,late_until ON public.commander_home_seat_reservations
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_event_alert();
CREATE TRIGGER hg_offered_alert AFTER UPDATE OF state,offer_id ON public.hg_seat_queue
 FOR EACH ROW WHEN(NEW.state='offered' AND NEW.offer_id IS DISTINCT FROM OLD.offer_id)
 EXECUTE FUNCTION smarter_private.hg_event_alert();

CREATE OR REPLACE FUNCTION public.fn_send_home_game_reminders() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE item record; result_ jsonb; sent_ int:=0; key_ text;
BEGIN
 FOR item IN
   WITH games AS (
     SELECT g.id,g.group_id,g.scheduled_date+coalesce(g.start_time,time '19:00') AS local_start,
       coalesce(nullif(g.timezone,''),nullif(h.timezone,''),'America/Chicago') AS zone
     FROM public.commander_home_games g JOIN public.commander_home_groups h ON h.id=g.group_id
     WHERE h.is_active AND g.status IN ('scheduled','confirmed') AND g.scheduled_date BETWEEN current_date-1 AND current_date+2
   )
   SELECT a.*,w.kind,(a.local_start AT TIME ZONE zone) AS starts
   FROM games a CROSS JOIN (VALUES('24h',interval '24 hours'),('2h',interval '2 hours')) w(kind,delta)
   WHERE (a.local_start AT TIME ZONE zone) BETWEEN now()+w.delta-interval '30 minutes' AND now()+w.delta
 LOOP
   key_:='reminder:'||item.id||':'||item.kind||':'||extract(epoch FROM item.starts);
   IF EXISTS (SELECT 1 FROM public.hg_alert_keys WHERE group_id=item.group_id AND operation=key_) THEN CONTINUE; END IF;
   result_:=smarter_private.hg_deliver_alert(item.group_id,item.id,item.kind,'confirmed',
     CASE item.kind WHEN '24h' THEN 'Game In 24 Hours' ELSE 'Game In 2 Hours' END,
     'Scheduled For '||to_char(item.local_start,'Dy Mon DD, HH24:MI')||' ('||item.zone||'). Open For Details.',key_);
   sent_:=sent_+(result_->>'total')::int;
 END LOOP;
 RETURN jsonb_build_object('success',true,'sent',sent_,'run_at',now());
END $$;
REVOKE ALL ON FUNCTION public.fn_send_home_game_reminders() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_send_home_game_reminders() TO service_role;


-- Re-evaluate membership, opt-outs and quiet hours at send time. A seat
-- offer for an old deadline cannot be delivered after release or acceptance.
CREATE FUNCTION public.hg_alert_dispatch(p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE current_ public.notifications%ROWTYPE; n public.notifications%ROWTYPE; result_ jsonb:='{}';
BEGIN
 IF cardinality(p_ids)>300 THEN RAISE EXCEPTION 'Invalid notification batch'; END IF;
 FOR n IN SELECT * FROM public.notifications WHERE id=ANY(p_ids) LOOP
   current_:=smarter_private.hg_filter_alert(n);
   IF current_.id IS NOT NULL AND NOT (coalesce(current_.data,'{}'::jsonb) ? '_push') THEN
     result_:=result_||jsonb_build_object(n.id::text,jsonb_build_object('expires',current_.data->>'expires_at'));
   END IF;
 END LOOP;
 RETURN result_;
END $$;
REVOKE ALL ON FUNCTION public.hg_alert_dispatch(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_alert_dispatch(uuid[]) TO service_role;

DO $post$
BEGIN
 IF has_function_privilege('authenticated','public.hg_alert_dispatch(uuid[])','EXECUTE')
 OR has_function_privilege('authenticated','public.hg_live_alert(uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','public.hg_alert_control(uuid,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.hg_live_alert(uuid,uuid)','EXECUTE')
 OR (SELECT count(*) FROM pg_trigger WHERE tgname IN ('hg_offered_alert','hg_home_alert_gate','hg_home_alert_log',
   'hg_table_alert','hg_game_alert','hg_reservation_alert'))<>6
 THEN RAISE EXCEPTION 'post-apply assertion failed: Home Game alerts'; END IF;
END $post$;
COMMIT;

-- ROLLBACK (keep private settings and delivery history)
-- BEGIN;
-- DROP TRIGGER hg_home_alert_gate ON public.notifications;
-- DROP TRIGGER hg_home_alert_log ON public.notifications;
-- DROP TRIGGER hg_game_alert ON public.commander_home_games;
-- DROP TRIGGER hg_table_alert ON public.commander_home_game_tables;
-- DROP TRIGGER hg_reservation_alert ON public.commander_home_seat_reservations;
-- DROP TRIGGER hg_offered_alert ON public.hg_seat_queue;
-- DROP FUNCTION public.hg_target_announcement(uuid,uuid,text,uuid,text,boolean,uuid);
-- DROP FUNCTION public.hg_alert_dispatch(uuid[]);
-- DROP FUNCTION public.hg_live_alert(uuid,uuid);
-- DROP FUNCTION public.hg_alert_control(uuid,text,jsonb);
-- CREATE OR REPLACE FUNCTION public.fn_send_home_game_reminders()
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--     v_6h_sent int := 0;
--     v_1h_sent int := 0;
--     v_rsvp    RECORD;
--     v_slug    text;
-- BEGIN
--     -- 6-hour reminders: games starting in ~5h45min to ~6h15min from now
--     FOR v_rsvp IN
--         SELECT
--             r.id AS rsvp_id, r.user_id, r.game_id,
--             g.group_id, g.title AS game_title, g.scheduled_date, g.start_time, g.address,
--             grp.name AS group_name
--           FROM commander_home_rsvps r
--           JOIN commander_home_games g ON g.id = r.game_id
--           JOIN commander_home_groups grp ON grp.id = g.group_id
--          WHERE r.response = 'yes'
--            AND r.reminder_6h_sent_at IS NULL
--            AND g.status IN ('scheduled','confirmed')
--            -- scheduled_datetime between 5h45m and 6h15m from now
--            AND (g.scheduled_date + COALESCE(g.start_time, TIME '19:00'))
--                BETWEEN NOW() + INTERVAL '5 hours 45 minutes'
--                    AND NOW() + INTERVAL '6 hours 15 minutes'
--     LOOP
--         SELECT sp.slug INTO v_slug FROM social_pages sp
--          WHERE sp.linked_entity_type = 'home_group' AND sp.linked_entity_id = v_rsvp.group_id::text
--          LIMIT 1;
--
--         PERFORM public.fn_emit_home_notification(
--             v_rsvp.user_id,
--             'home_game_reminder_6h',
--             COALESCE(v_rsvp.game_title, v_rsvp.group_name) || ' - tonight in 6 hours',
--             'See you at ' || COALESCE(v_rsvp.start_time::text, '') ||
--                 CASE WHEN v_rsvp.address IS NOT NULL
--                      THEN ' - ' || v_rsvp.address ELSE '' END,
--             '/hub/home-games/' || COALESCE(v_slug, v_rsvp.group_id::text),
--             jsonb_build_object('game_id', v_rsvp.game_id, 'window', '6h'),
--             'home_game_reminders'
--         );
--
--         UPDATE commander_home_rsvps
--            SET reminder_6h_sent_at = NOW()
--          WHERE id = v_rsvp.rsvp_id;
--
--         v_6h_sent := v_6h_sent + 1;
--     END LOOP;
--
--     -- 1-hour reminders: games starting in ~45min to ~75min from now
--     FOR v_rsvp IN
--         SELECT
--             r.id AS rsvp_id, r.user_id, r.game_id,
--             g.group_id, g.title AS game_title, g.scheduled_date, g.start_time, g.address,
--             grp.name AS group_name
--           FROM commander_home_rsvps r
--           JOIN commander_home_games g ON g.id = r.game_id
--           JOIN commander_home_groups grp ON grp.id = g.group_id
--          WHERE r.response = 'yes'
--            AND r.reminder_1h_sent_at IS NULL
--            AND g.status IN ('scheduled','confirmed')
--            AND (g.scheduled_date + COALESCE(g.start_time, TIME '19:00'))
--                BETWEEN NOW() + INTERVAL '45 minutes'
--                    AND NOW() + INTERVAL '75 minutes'
--     LOOP
--         SELECT sp.slug INTO v_slug FROM social_pages sp
--          WHERE sp.linked_entity_type = 'home_group' AND sp.linked_entity_id = v_rsvp.group_id::text
--          LIMIT 1;
--
--         PERFORM public.fn_emit_home_notification(
--             v_rsvp.user_id,
--             'home_game_reminder_1h',
--             'Starting in 1 hour - ' || COALESCE(v_rsvp.game_title, v_rsvp.group_name),
--             'Head out soon. ' || COALESCE(v_rsvp.start_time::text, 'tonight'),
--             '/hub/home-games/' || COALESCE(v_slug, v_rsvp.group_id::text),
--             jsonb_build_object('game_id', v_rsvp.game_id, 'window', '1h'),
--             'home_game_reminders'
--         );
--
--         UPDATE commander_home_rsvps
--            SET reminder_1h_sent_at = NOW()
--          WHERE id = v_rsvp.rsvp_id;
--
--         v_1h_sent := v_1h_sent + 1;
--     END LOOP;
--
--     RETURN jsonb_build_object(
--         'success', true,
--         'sent_6h', v_6h_sent,
--         'sent_1h', v_1h_sent,
--         'run_at', NOW()
--     );
-- END;
-- $function$;
-- COMMIT;
