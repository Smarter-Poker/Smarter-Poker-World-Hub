-- TIER: 3. AUTHOR: Home Games. AFFECTS: group-only attendance and opted-in alerts.
-- IRREVERSIBLE: no. WHY: Push actions need fresh permission checks and action-specific destinations.
-- HOW: use existing notification gate, receipt and per-minute queue. Never backfill previous messages.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('smarter_private.hg_filter_alert(public.notifications)'::regprocedure)) IS DISTINCT FROM '1639f73393e298caa4d5ee3b109ee6c7' THEN RAISE EXCEPTION 'hg_filter_alert changed'; END IF;
 IF md5(pg_get_functiondef('public.hg_alert_dispatch(uuid[])'::regprocedure)) IS DISTINCT FROM '8512bc37be32eea2dffcec1f341e4795' THEN RAISE EXCEPTION 'hg_alert_dispatch changed'; END IF;
 IF md5(pg_get_functiondef('smarter_private.hg_fill_candidate(uuid,uuid,boolean)'::regprocedure)) IS DISTINCT FROM 'ac0eb9ea3f30d653264b6a8c7a0e4756' THEN RAISE EXCEPTION 'hg_fill_candidate changed'; END IF;
 IF md5(pg_get_functiondef('public.hg_due_offers()'::regprocedure)) IS DISTINCT FROM '35bcfed98d4305922ae3c3b0e4ce3866' THEN RAISE EXCEPTION 'hg_due_offers changed'; END IF;
 IF md5(pg_get_functiondef('public.hg_smart_fill(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '82d63f96a2d5a0719a190a62bc451f60' THEN RAISE EXCEPTION 'hg_smart_fill changed'; END IF;
 IF to_regclass('public.hg_decisions') IS NULL OR to_regclass('public.hg_match_settings') IS NOT NULL OR
   EXISTS(SELECT 1 FROM pg_proc WHERE proname IN ('hg_mint_receipt','hg_record_receipt','hg_repeat_member','hg_match_control','hg_match_event','hg_match_notice','hg_match_due','hg_match_eligible'))
 THEN RAISE EXCEPTION 'Unexpected match schema'; END IF;
END $pre$;
CREATE TABLE public.hg_match_settings (
 member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 topics text[] NOT NULL CHECK(topics<@ARRAY['confirmed','deadline','friend','preferred','location','reconfirm'])
);
CREATE TABLE public.hg_match_replies (
 game_id uuid REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 member_id uuid REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 reply text CHECK(reply IN ('ack','pass','confirm')),at_time timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(game_id,member_id,reply)
);
CREATE INDEX hg_match_reply_member ON public.hg_match_replies(member_id);
ALTER TABLE public.hg_match_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_match_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hg_match_settings,public.hg_match_replies FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY internal_only ON public.hg_match_settings FOR ALL USING(false) WITH CHECK(false);
CREATE POLICY internal_only ON public.hg_match_replies FOR ALL USING(false) WITH CHECK(false);

-- Home-only device proofs. A hashed token belongs to a single in-flight
-- Web Push to one enrolled device, backed by a logged Home Game notice.
CREATE TABLE public.hg_message_receipts (
 outbox_id uuid, device_id uuid, notification_id uuid NOT NULL REFERENCES public.hg_alert_log(notification_id) ON DELETE CASCADE,
 digest text NOT NULL UNIQUE CHECK(digest ~ '^[0-9a-f]{64}$'),
 issued timestamptz NOT NULL DEFAULT now(), received timestamptz, displayed timestamptz,
 PRIMARY KEY(outbox_id,device_id),CHECK(displayed IS NULL OR received IS NOT NULL)
);
CREATE INDEX hg_message_notification ON public.hg_message_receipts(notification_id);
ALTER TABLE public.hg_message_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hg_message_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY internal_only ON public.hg_message_receipts FOR ALL USING(false) WITH CHECK(false);

CREATE FUNCTION public.hg_mint_receipt(p_outbox_id uuid,p_subscription_id uuid,p_token_sha256 text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF p_token_sha256 IS NULL OR p_token_sha256 !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 INSERT INTO public.hg_message_receipts AS r(outbox_id,device_id,notification_id,digest)
 SELECT o.id,s.id,n.id,p_token_sha256
 FROM public.push_outbox o
 JOIN public.push_subscriptions s ON s.id=p_subscription_id AND s.is_active AND s.user_id=o.recipient_user_id
    AND coalesce(s.transport,'webpush')='webpush'
 JOIN public.notifications n ON n.id=o.related_entity_id AND n.user_id=o.recipient_user_id AND n.type=o.event
 JOIN public.hg_alert_log l ON l.notification_id=n.id AND n.data->>'group_id'=l.group_id::text
 WHERE o.id=p_outbox_id AND o.status='processing' AND NOT n.data ? '_push'
   AND o.event IN ('home_game_new','home_game_new_followed','home_game_cancelled','home_game_rsvp','home_game_rsvp_confirmed',
    'home_game_waitlist_promoted','home_group_announcement','home_group_announcement_followed','home_game_reminder',
    'home_game_seat','home_game_live','home_game_table','home_game_late')
 ON CONFLICT(outbox_id,device_id) DO UPDATE SET digest=excluded.digest,issued=now()
   WHERE r.received IS NULL AND r.notification_id=excluded.notification_id;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.hg_mint_receipt(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_mint_receipt(uuid,uuid,text) TO service_role;

CREATE FUNCTION public.hg_record_receipt(p_outbox_id uuid,p_token_sha256 text,p_stage text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE entry public.hg_message_receipts%ROWTYPE; fresh boolean;
BEGIN
 IF p_stage IS NULL OR p_stage NOT IN ('displayed','received') OR p_token_sha256 IS NULL OR p_token_sha256 !~ '^[0-9a-f]{64}$'
 THEN RETURN jsonb_build_object('ok',false,'result','invalid'); END IF;
 SELECT * INTO entry FROM public.hg_message_receipts WHERE outbox_id=p_outbox_id AND digest=p_token_sha256
   AND issued>now()-interval '7 days' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'result','not_found'); END IF;
 fresh:=entry.received IS NULL OR (p_stage='displayed' AND entry.displayed IS NULL);
 IF fresh THEN
   UPDATE public.hg_message_receipts SET received=coalesce(received,now()),
     displayed=CASE WHEN p_stage='displayed' THEN now() ELSE displayed END
   WHERE outbox_id=p_outbox_id AND device_id=entry.device_id RETURNING * INTO entry;
 END IF;
 RETURN jsonb_build_object('ok',true,'result',CASE WHEN fresh THEN 'recorded' ELSE 'duplicate' END,
   'stage',CASE WHEN entry.displayed IS NOT NULL THEN 'displayed' ELSE 'received' END);
END $$;
REVOKE ALL ON FUNCTION public.hg_record_receipt(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_record_receipt(uuid,text,text) TO service_role;

CREATE FUNCTION public.hg_match_control(p_group uuid,p_action text,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE u uuid:=auth.uid(); m uuid; g uuid:=p_group; e uuid:=(p_data->>'game')::uuid; a text:=p_action;
 evt public.commander_home_games%ROWTYPE; answer jsonb; flags text[]; staff boolean;
BEGIN
 IF u IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR octet_length(p_data::text)>2048
 OR NOT EXISTS(SELECT 1 FROM public.commander_home_groups WHERE id=g AND is_active)
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO m FROM public.commander_home_members WHERE group_id=g AND user_id=u AND status='approved' AND banned_at IS NULL FOR SHARE;
 staff:=smarter_private.hg_alert_staff(g,u);
 IF a IN ('read','settings') AND m IS NOT NULL THEN
   IF a='settings' THEN
    IF jsonb_typeof(p_data->'topics') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid preferences'; END IF;
    flags:=ARRAY(SELECT DISTINCT v FROM jsonb_array_elements_text(p_data->'topics') v ORDER BY 1);
    INSERT INTO public.hg_match_settings(member_id,topics) VALUES(m,flags) ON CONFLICT(member_id) DO UPDATE SET topics=excluded.topics;
   END IF;
   RETURN jsonb_build_object('topics',coalesce((SELECT topics FROM public.hg_match_settings WHERE member_id=m),'{}'::text[]),'staff',staff);
 END IF;
 IF a='members' AND staff THEN
   SELECT coalesce(jsonb_agg(z ORDER BY z.name,z.member),'[]') INTO answer FROM (
    SELECT b.id AS member,coalesce(nullif(b.display_name,''),public.fn_hg_caller_display_name(b.user_id),'Member') name,
      EXISTS(SELECT 1 FROM public.push_subscriptions s WHERE s.user_id=b.user_id AND s.is_active)
       AND NOT EXISTS(SELECT 1 FROM public.notification_preferences p WHERE p.user_id=b.user_id AND (p.mute_all OR p.push_enabled IS FALSE))
       AND b.notifications_enabled IS NOT FALSE AND NOT EXISTS(SELECT 1 FROM public.hg_alert_settings p WHERE p.group_id=g AND p.user_id=b.user_id AND NOT p.host AND p.frequency='off') AS enabled,
      (SELECT count(DISTINCT n.id) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
        JOIN public.hg_message_receipts d ON d.notification_id=n.id AND d.received IS NOT NULL
        WHERE l.group_id=g AND n.user_id=b.user_id AND l.created_at>now()-interval '30 days') AS received,
      (SELECT count(DISTINCT n.id) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
        JOIN public.hg_message_receipts d ON d.notification_id=n.id AND d.displayed IS NOT NULL
        WHERE l.group_id=g AND n.user_id=b.user_id AND l.created_at>now()-interval '30 days') AS displayed,
      (SELECT count(DISTINCT n.id) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
        JOIN public.push_outbox d ON d.related_entity_id=n.id AND d.recipient_user_id=b.user_id AND d.status='sent'
        WHERE l.group_id=g AND n.user_id=b.user_id AND l.created_at>now()-interval '30 days') AS accepted,
      (SELECT count(DISTINCT n.id) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
        JOIN public.push_outbox d ON d.related_entity_id=n.id AND d.recipient_user_id=b.user_id AND d.status='failed'
        WHERE l.group_id=g AND n.user_id=b.user_id AND l.created_at>now()-interval '30 days') AS failed
    FROM public.commander_home_members b WHERE b.group_id=g AND b.status='approved' AND b.banned_at IS NULL AND b.user_id IS NOT NULL AND b.user_id<>u
   ) z;
   RETURN jsonb_build_object('members',answer);
 END IF;
 SELECT * INTO evt FROM public.commander_home_games WHERE id=e AND group_id=g;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF m IS NOT NULL AND ((a='ack' AND evt.status='cancelled') OR
    (a IN ('pass','confirm') AND evt.status IN ('scheduled','confirmed','in_progress'))) THEN
   IF a='confirm' AND (NOT EXISTS(SELECT 1 FROM public.commander_home_rsvps WHERE game_id=e AND user_id=u AND response='yes')
    OR EXISTS(SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_seat_reservations r ON k.reservation=r.id
      WHERE r.user_id=u AND r.seat_event_id=e AND r.status='reserved' AND k.confirm_by IS NOT NULL AND k.confirmed IS NULL))
   THEN RAISE EXCEPTION 'Recheck your seat'; END IF;
   INSERT INTO public.hg_match_replies(game_id,member_id,reply) VALUES(e,m,a) ON CONFLICT DO NOTHING;
   RETURN jsonb_build_object('ok',true);
 END IF;
 IF a='insights' AND staff THEN
   SELECT coalesce(jsonb_agg(z ORDER BY z.visits DESC,z.name,z.member),'[]') INTO answer FROM (
    SELECT b.id AS member,coalesce(nullif(b.display_name,''),public.fn_hg_caller_display_name(b.user_id),'Member') name,
      r.response,b.is_regular AS regular,
      EXISTS(SELECT 1 FROM public.hg_second_table t WHERE t.user_id=b.user_id AND t.game_id=e) AS second,
      EXISTS(SELECT 1 FROM public.hg_match_replies t WHERE t.member_id=b.id AND t.game_id=e AND t.reply='confirm')
      OR EXISTS(SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_seat_reservations s ON s.id=k.reservation
          WHERE s.user_id=b.user_id AND s.seat_event_id=e AND s.status='reserved' AND k.confirmed IS NOT NULL) AS reconfirmed,
      EXISTS(SELECT 1 FROM public.hg_match_replies t WHERE t.member_id=b.id AND t.game_id=e AND t.reply='ack') AS acknowledged,
      (SELECT count(*) FROM public.commander_home_rsvps w JOIN public.commander_home_games x ON x.id=w.game_id
        WHERE x.group_id=g AND w.user_id=b.user_id AND w.checked_in_at IS NOT NULL AND x.status='completed'
          AND extract(dow FROM x.scheduled_date)=extract(dow FROM evt.scheduled_date)) AS visits
    FROM public.commander_home_members b LEFT JOIN public.commander_home_rsvps r ON r.game_id=e AND r.user_id=b.user_id
    WHERE b.group_id=g AND b.status='approved' AND b.banned_at IS NULL AND b.user_id IS NOT NULL AND b.user_id<>u
   ) z;
   RETURN jsonb_build_object('people',answer,'capacity',evt.max_players,'minimum',evt.min_players,
     'coming',(SELECT count(*) FROM public.commander_home_rsvps WHERE game_id=e AND response='yes'));
 END IF;
 RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION public.hg_match_control(uuid,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_match_control(uuid,text,jsonb) TO authenticated;

CREATE FUNCTION smarter_private.hg_match_eligible(e uuid,u uuid,topic text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public,extensions AS $$
 SELECT EXISTS(
 SELECT 1 FROM public.commander_home_games a
 JOIN public.commander_home_members b ON b.group_id=a.group_id AND b.user_id=u AND b.status='approved' AND b.banned_at IS NULL
 JOIN public.hg_match_settings c ON c.member_id=b.id AND topic=ANY(c.topics)
 LEFT JOIN public.commander_home_rsvps r ON r.game_id=e AND r.user_id=u
 LEFT JOIN public.hg_decisions d ON d.game_id=e
 WHERE a.id=e AND a.status IN ('scheduled','confirmed','in_progress')
 AND CASE topic
   WHEN 'confirmed' THEN d.confirmed_at IS NOT NULL AND a.status<>'in_progress' AND r.response IS DISTINCT FROM 'no'
   WHEN 'deadline' THEN d.confirmed_at IS NULL AND a.status<>'in_progress' AND a.host_id=u AND now() BETWEEN
    ((a.scheduled_date+a.start_time) AT TIME ZONE coalesce(nullif(a.timezone,''),nullif((SELECT timezone FROM public.commander_home_groups WHERE id=a.group_id),''),'UTC'))-make_interval(mins=>d.lead_minutes)
    AND ((a.scheduled_date+a.start_time) AT TIME ZONE coalesce(nullif(a.timezone,''),nullif((SELECT timezone FROM public.commander_home_groups WHERE id=a.group_id),''),'UTC'))+interval '5 minutes'
   WHEN 'friend' THEN EXISTS(SELECT 1 FROM public.commander_home_rsvps x JOIN public.commander_home_members y
     ON y.group_id=a.group_id AND y.user_id=x.user_id AND y.status='approved' AND y.banned_at IS NULL
     JOIN public.hg_match_settings z ON z.member_id=y.id AND 'friend'=ANY(z.topics)
     WHERE x.game_id=e AND x.response='yes' AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
      AND ((f.user_id=u AND f.friend_id=x.user_id) OR (f.friend_id=u AND f.user_id=x.user_id))))
   WHEN 'preferred' THEN NOT EXISTS(SELECT 1 FROM public.hg_match_choices j WHERE j.member_id=b.id AND
      (NOT smarter_private.hg_planning_match(j,a.scheduled_date,coalesce(a.start_time,time '19:00'),coalesce(a.game_type,''),coalesce(a.stakes,''),coalesce(a.format,'cash'))
       OR (NOT j.short_notice AND (a.scheduled_date+coalesce(a.start_time,time '19:00')) AT TIME ZONE coalesce(nullif(a.timezone,''),'UTC')<=now()+interval '2 hours')))
    AND coalesce(r.response,'maybe') IN ('yes','maybe') AND a.rsvps_closed IS NOT TRUE
    AND (a.rsvp_closes_at IS NULL OR a.rsvp_closes_at>now())
    AND NOT EXISTS(SELECT 1 FROM public.hg_match_replies w WHERE w.game_id=e AND w.member_id=b.id AND w.reply='pass')
    AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=e AND q.state IN ('waiting','offered','claiming'))
    AND NOT EXISTS(SELECT 1 FROM public.hg_game_seat_rules q WHERE q.game_id=e AND q.paused)
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=e AND s.user_id=u AND s.status IN ('reserved','seated'))
    AND (r.response='yes' OR coalesce(a.max_players,100)>(SELECT coalesce(sum(1+coalesce(f.bringing_guests,0)),0) FROM public.commander_home_rsvps f WHERE f.game_id=e AND f.response='yes'))
    AND EXISTS(SELECT 1 FROM public.hg_seat_preferences p JOIN public.commander_home_game_tables t ON t.game_id=e
      WHERE p.group_id=a.group_id AND p.user_id=u AND p.preferred BETWEEN 1 AND t.max_seats AND t.status='open_for_rsvp'
      AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.table_id=t.id AND s.seat_number=p.preferred AND s.status IN ('reserved','seated')))
   WHEN 'location' THEN r.response IN ('yes','maybe','waitlist')
   WHEN 'reconfirm' THEN r.response='yes' AND r.checked_in_at IS NULL AND a.status<>'in_progress'
    AND NOT EXISTS(SELECT 1 FROM public.hg_match_replies w WHERE w.game_id=e AND w.member_id=b.id AND w.reply='confirm')
    AND NOT EXISTS(SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_seat_reservations s ON k.reservation=s.id
      WHERE s.seat_event_id=e AND s.user_id=u AND s.status IN ('reserved','seated') AND (s.arrival_at IS NOT NULL OR k.requested IS NOT NULL))
   ELSE false END)
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_match_eligible(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION smarter_private.hg_match_notice(e uuid,topic text,operation_ text,exclude_ uuid DEFAULT NULL,seat_ int DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE g uuid; heading text; detail text; kind text;
BEGIN
 SELECT group_id INTO g FROM public.commander_home_games WHERE id=e AND status IN ('scheduled','confirmed','in_progress');
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO heading,detail,kind FROM (VALUES
   ('confirmed','Game Is On','The Host Confirmed Your Game. Open For Details.','changed'),
   ('deadline','Decision Time','Review The Minimum And The Lineup In Game Night Mode.','changed'),
   ('friend','A Friend Is Playing','View Your Game Lineup.','rsvp'),
   ('preferred','Your Preferred Seat Opened','Check Availability Before Reserving.','available'),
   ('location','Game Location Updated','Review The New Details Before You Travel.','changed')
 ) AS messages(code,title,body,category) WHERE code=topic;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown notice'; END IF;
 INSERT INTO public.hg_alert_keys(group_id,operation) VALUES(g,operation_) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
 SELECT b.user_id,CASE WHEN topic='preferred' THEN 'home_game_seat' ELSE 'home_game_reminder' END,
   heading,detail,'/hub/commander/home-games/'||g,jsonb_build_object('group_id',g,'game_id',e,'alert_kind',kind,
    'audience',topic,'purpose',topic),false
 FROM public.commander_home_members b JOIN public.hg_match_settings p ON p.member_id=b.id AND topic=ANY(p.topics)
 WHERE b.group_id=g AND b.user_id IS NOT NULL AND b.user_id IS DISTINCT FROM exclude_
 AND smarter_private.hg_match_eligible(e,b.user_id,topic)
 AND (topic<>'preferred' OR (
   EXISTS(SELECT 1 FROM public.hg_seat_preferences z WHERE z.group_id=g AND z.user_id=b.user_id AND z.preferred=seat_)
   AND NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
    WHERE l.group_id=g AND l.kind='available' AND n.user_id=b.user_id AND n.data->>'game_id'=e::text AND l.created_at>now()-interval '15 minutes')))
 AND (topic<>'friend' OR EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
    AND ((f.user_id=b.user_id AND f.friend_id=exclude_) OR (f.friend_id=b.user_id AND f.user_id=exclude_))))
 AND (topic<>'friend' OR NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
    WHERE l.group_id=g AND l.audience='friend' AND n.user_id=b.user_id AND n.data->>'game_id'=e::text));
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_match_notice(uuid,text,text,uuid,int) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION smarter_private.hg_match_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 IF TG_TABLE_NAME='commander_home_members' THEN
   DELETE FROM public.hg_match_settings WHERE member_id=OLD.id;
   DELETE FROM public.hg_match_replies WHERE member_id=OLD.id;
 ELSIF TG_TABLE_NAME='hg_decisions' THEN
   IF NEW.confirmed_at IS NOT NULL AND (TG_OP='INSERT' OR OLD.confirmed_at IS NULL) THEN
     PERFORM smarter_private.hg_match_notice(NEW.game_id,'confirmed','game-on:'||NEW.game_id,auth.uid());
   END IF;
 ELSIF TG_TABLE_NAME='commander_home_games' THEN
   IF (NEW.scheduled_date,NEW.start_time,NEW.timezone) IS DISTINCT FROM (OLD.scheduled_date,OLD.start_time,OLD.timezone) THEN
     DELETE FROM public.hg_match_replies WHERE game_id=NEW.id AND reply='confirm';
   ELSIF (NEW.address,NEW.location_notes) IS DISTINCT FROM (OLD.address,OLD.location_notes) THEN
     PERFORM smarter_private.hg_match_notice(NEW.id,'location','location:'||gen_random_uuid(),NEW.host_id);
   END IF;
 ELSIF TG_TABLE_NAME='commander_home_rsvps' THEN
   IF TG_OP='UPDATE' AND OLD.response='yes' AND NEW.response IS DISTINCT FROM 'yes' THEN
     DELETE FROM public.hg_match_replies w USING public.commander_home_members b,public.commander_home_games e
     WHERE w.game_id=NEW.game_id AND w.member_id=b.id AND b.user_id=NEW.user_id AND b.group_id=e.group_id AND e.id=NEW.game_id AND w.reply='confirm';
   ELSIF NEW.response='yes' AND (TG_OP='INSERT' OR OLD.response IS DISTINCT FROM 'yes')
    AND EXISTS(SELECT 1 FROM public.commander_home_games e JOIN public.commander_home_members m ON m.group_id=e.group_id
      JOIN public.hg_match_settings p ON p.member_id=m.id AND 'friend'=ANY(p.topics)
      WHERE e.id=NEW.game_id AND m.user_id=NEW.user_id AND m.status='approved' AND m.banned_at IS NULL)
   THEN PERFORM smarter_private.hg_match_notice(NEW.game_id,'friend','friend:'||NEW.game_id||':'||NEW.user_id,NEW.user_id);
   END IF;
 ELSIF OLD.status IN ('reserved','seated') AND NEW.status NOT IN ('reserved','seated')
   AND NOT EXISTS(SELECT 1 FROM public.hg_exchange x WHERE x.game_id=OLD.seat_event_id AND x.state='moving')
   AND EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.id=OLD.table_id AND t.status='open_for_rsvp') THEN
   PERFORM smarter_private.hg_match_notice(OLD.seat_event_id,'preferred','preferred:'||OLD.id,OLD.user_id,OLD.seat_number);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_match_event() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_match_retire AFTER UPDATE OF status,banned_at,user_id ON public.commander_home_members
 FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM 'approved' OR NEW.banned_at IS NOT NULL OR OLD.user_id IS DISTINCT FROM NEW.user_id)
 EXECUTE FUNCTION smarter_private.hg_match_event();
CREATE TRIGGER zz_match_confirm AFTER INSERT OR UPDATE OF confirmed_at ON public.hg_decisions
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_match_event();
CREATE TRIGGER zz_match_location AFTER UPDATE OF address,location_notes,scheduled_date,start_time,timezone ON public.commander_home_games
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_match_event();
CREATE TRIGGER zz_match_friend AFTER INSERT OR UPDATE OF response ON public.commander_home_rsvps
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_match_event();
CREATE TRIGGER zz_match_preferred AFTER UPDATE OF status ON public.commander_home_seat_reservations
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_match_event();

CREATE FUNCTION smarter_private.hg_match_due() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE item record; failed int:=0;
BEGIN
 FOR item IN
   SELECT x.id,x.key FROM (
     SELECT e.id,e.group_id,'decision:'||e.id||':'||e.scheduled_date||':'||e.start_time||':'||d.lead_minutes AS key,
       (e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'UTC') AS starts,
       make_interval(mins=>d.lead_minutes) AS lead
     FROM public.hg_decisions d JOIN public.commander_home_games e ON e.id=d.game_id
     JOIN public.commander_home_groups g ON g.id=e.group_id AND g.is_active
     WHERE e.status IN ('scheduled','confirmed') AND d.confirmed_at IS NULL AND e.scheduled_date BETWEEN current_date-1 AND current_date+9
       AND smarter_private.hg_match_eligible(e.id,e.host_id,'deadline')
   ) x WHERE now()>=x.starts-x.lead AND now()<x.starts+interval '5 minutes'
     AND NOT EXISTS(SELECT 1 FROM public.hg_alert_keys k WHERE k.group_id=x.group_id AND k.operation=x.key)
   ORDER BY x.starts LIMIT 50
 LOOP
   BEGIN
     PERFORM smarter_private.hg_match_notice(item.id,'deadline',item.key);
   EXCEPTION WHEN OTHERS THEN
     failed:=failed+1; RAISE WARNING 'Decision notification failed: %',SQLSTATE;
   END;
 END LOOP;
 RETURN failed;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_match_due() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION smarter_private.hg_filter_alert(n notifications)
 RETURNS notifications
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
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
 IF kind='available' AND EXISTS(SELECT 1 FROM public.hg_match_replies w JOIN public.commander_home_members b ON b.id=w.member_id
    WHERE w.game_id=game AND b.user_id=n.user_id AND w.reply='pass') THEN RETURN NULL; END IF;
 IF n.data->>'purpose' IN ('location','deadline','friend','preferred','reconfirm','confirmed') AND NOT smarter_private.hg_match_eligible(game,n.user_id,n.data->>'purpose') THEN RETURN NULL; END IF;
 IF kind='2h' AND smarter_private.hg_match_eligible(game,n.user_id,'reconfirm') THEN
    n.title:='Still Playing?'; n.message:='Reconfirm Your RSVP Or Tell The Host If You Are Late.';
    n.data:=n.data||jsonb_build_object('purpose','reconfirm');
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
   n.link:=CASE WHEN n.data->>'purpose'='deadline' THEN '/hub/commander/home-games/'||gid||'/manage?tab=night'
     WHEN kind='cancelled' THEN dest||'?lineupEvent='||game||'&rsvpAction=ack#lineup'
     WHEN kind='ended' THEN dest
     ELSE dest||'?lineupEvent='||game||CASE WHEN kind IN ('available','promoted') THEN '&rsvpAction=seat' ELSE '' END||'#lineup' END;
 END IF;
 IF kind='cancelled' THEN
   n.title:='Home Game Cancelled'; n.message:='Open Your Home Game For Details.';
   n.data:=n.data-'reason';
 END IF;
 n.data:=n.data||jsonb_build_object('group_id',gid,'alert_kind',kind);
 RETURN n;
END $function$;
CREATE OR REPLACE FUNCTION smarter_private.hg_fill_candidate(e uuid, u uuid, standby_only boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
 SELECT EXISTS(
   SELECT 1 FROM public.commander_home_games g
   JOIN public.commander_home_members m ON m.group_id=g.group_id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL
   JOIN public.hg_roster_info a ON a.member_id=m.id
   LEFT JOIN public.hg_match_choices c ON c.member_id=m.id
   JOIN public.commander_home_groups gr ON gr.id=g.group_id AND gr.is_active
   WHERE g.id=e AND g.status IN ('scheduled','confirmed','in_progress')
    AND NOT EXISTS(SELECT 1 FROM public.hg_match_replies w WHERE w.member_id=m.id AND w.game_id=e AND w.reply='pass')
    AND (a.standby OR (NOT standby_only AND c.invites AND m.is_regular))
    AND (g.scheduled_date=a.tonight OR extract(dow FROM g.scheduled_date)::int=ANY(a.weekdays)
         OR (c.vote=g.scheduled_date AND c.invites))
    AND smarter_private.hg_planning_match(c,g.scheduled_date,coalesce(g.start_time,time '19:00'),coalesce(g.game_type,''),coalesce(g.stakes,''),coalesce(g.format,'cash'))
    AND (coalesce(c.short_notice,true) OR (g.scheduled_date+coalesce(g.start_time,time '19:00'))
          AT TIME ZONE coalesce(nullif(g.timezone,''),nullif(gr.timezone,''),'UTC')>now()+interval '2 hours')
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
$function$;
CREATE FUNCTION smarter_private.hg_repeat_member(e uuid,u uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public,extensions AS $$
 SELECT EXISTS(
   SELECT 1 FROM public.commander_home_rsvps r JOIN public.commander_home_games next_game ON next_game.id=e
   WHERE r.user_id=u AND r.checked_in_at IS NOT NULL AND r.game_id=(
     SELECT past.id FROM public.commander_home_games past WHERE past.group_id=next_game.group_id AND past.status='completed'
     ORDER BY past.scheduled_date DESC,past.start_time DESC,past.id LIMIT 1
   ) AND next_game.status IN ('scheduled','confirmed')
 )
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_repeat_member(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.hg_smart_fill(p_group uuid, p_action text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
 actor uuid:=auth.uid(); g uuid:=p_group; d jsonb:=p_input;
 h public.commander_home_groups%ROWTYPE; staff boolean; today date; zone_ text; me uuid; subject uuid; mid uuid;
 c public.hg_match_choices%ROWTYPE; result_ jsonb; rec record; notice_ int; event_ uuid;
 at_time time; prefs jsonb; final_ text; requested boolean; revision text; operation_ text; segment text:=coalesce(p_input->>'audience','smart');
 ids uuid[]:='{}'; preview jsonb:='[]'; push_count int:=0; eligible int:=0; cap_ int;
 prev public.hg_alert_keys%ROWTYPE; signature_ bytea;
 proposed public.notifications%ROWTYPE; filtered public.notifications%ROWTYPE;
 game_ public.commander_home_games%ROWTYPE;
BEGIN
 SELECT * INTO h FROM public.commander_home_groups WHERE id=g AND is_active;
 IF actor IS NULL OR NOT FOUND OR p_action IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>12000
 THEN RAISE EXCEPTION 'Group unavailable' USING ERRCODE='42501'; END IF;
 zone_:=coalesce(nullif(h.timezone,''),'UTC');
 BEGIN today:=(now() AT TIME ZONE zone_)::date;
 EXCEPTION WHEN invalid_parameter_value THEN zone_:='UTC'; today:=(now() AT TIME ZONE zone_)::date; END;
 staff:=smarter_private.hg_alert_staff(g,actor);
 IF p_action IN ('profile','save','mine') THEN
   SELECT id INTO me FROM public.commander_home_members WHERE group_id=g AND user_id=actor AND status='approved' AND banned_at IS NULL FOR SHARE;
   IF me IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
 ELSIF NOT staff THEN RAISE EXCEPTION 'Staff only' USING ERRCODE='42501'; END IF;
 SELECT notice_minutes INTO notice_ FROM public.hg_cancel_rules WHERE group_id=g;
 IF p_action IN ('profile','save') THEN
   IF p_action='save' THEN
     prefs:=d->'preferences';
     IF jsonb_typeof(prefs) IS DISTINCT FROM 'object' OR jsonb_typeof(prefs->'invites') IS DISTINCT FROM 'boolean'
       OR jsonb_typeof(prefs->'short_notice') IS DISTINCT FROM 'boolean'
     THEN RAISE EXCEPTION 'Invalid preferences'; END IF;
     c:=jsonb_populate_record(NULL::public.hg_match_choices,prefs-'member_id');
     c.member_id:=me;
     c.games:=ARRAY(SELECT DISTINCT lower(trim(v)) FROM unnest(c.games) v WHERE trim(v)<>'' ORDER BY 1);
     c.stakes:=ARRAY(SELECT DISTINCT lower(replace(v,' ','')) FROM unnest(c.stakes) v WHERE trim(v)<>'' ORDER BY 1);
     c.formats:=ARRAY(SELECT DISTINCT lower(trim(v)) FROM unnest(c.formats) v WHERE trim(v)<>'' ORDER BY 1);
     IF cardinality(c.games)>12 OR cardinality(c.stakes)>12 OR NOT c.formats<@ARRAY['cash','tournament']
       OR EXISTS(SELECT 1 FROM unnest(c.games||c.stakes) v WHERE length(v)>60)
       OR c.earliest=c.latest OR c.vote<today OR c.vote>today+13 OR (c.max_miles IS NOT NULL AND c.miles IS NULL)
       OR (c.vote IS NOT NULL AND (NOT c.invites OR c.vote<=c.vacation))
     THEN RAISE EXCEPTION 'Invalid preferences'; END IF;
     result_:=public.hg_roster(g,'availability',d-'preferences');
     INSERT INTO public.hg_match_choices SELECT c.* ON CONFLICT(member_id) DO UPDATE SET
       invites=c.invites,short_notice=c.short_notice,earliest=c.earliest,latest=c.latest,vacation=c.vacation,vote=c.vote,
       games=c.games,formats=c.formats,stakes=c.stakes,miles=c.miles,max_miles=c.max_miles;
   ELSE result_:=public.hg_roster(g,'mine'); END IF;
   SELECT * INTO c FROM public.hg_match_choices WHERE member_id=me;
   IF c.vote<today THEN c.vote:=NULL; END IF;
   RETURN result_||jsonb_build_object('preferences',to_jsonb(c)-'member_id','dates',
      (SELECT jsonb_agg(today+n ORDER BY n) FROM generate_series(0,13) n));
 END IF;
 IF p_action IN ('mine','attendance','review') THEN
   mid:=CASE WHEN p_action='mine' THEN me ELSE (d->>'member')::uuid END;
   SELECT user_id INTO subject FROM public.commander_home_members WHERE group_id=g AND id=mid
    AND status='approved' AND banned_at IS NULL AND user_id IS NOT NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'Member unavailable'; END IF;
   IF p_action='review' THEN
     event_:=(d->>'event')::uuid;
     IF (d->>'state') IS NULL OR d->>'state' NOT IN ('excused','present') THEN RAISE EXCEPTION 'Invalid review'; END IF;
     PERFORM 1 FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
      WHERE r.game_id=event_ AND r.user_id=subject AND e.group_id=g AND e.status IN ('scheduled','confirmed','in_progress','completed')
       AND r.checked_in_at IS NULL AND (r.response='yes' OR EXISTS(SELECT 1 FROM public.hg_private_attendance a
          WHERE a.member_id=mid AND a.game_id=event_ AND a.withdrew_at IS NOT NULL))
       AND (d->>'state'='excused' OR e.status='completed') FOR UPDATE OF r;
     IF NOT FOUND THEN RAISE EXCEPTION 'Review unavailable'; END IF;
     INSERT INTO public.hg_private_attendance(member_id,game_id,review,changed_by,reviewed_at)
       VALUES(mid,event_,d->>'state',actor,now()) ON CONFLICT(member_id,game_id) DO UPDATE
       SET review=excluded.review,changed_by=actor,reviewed_at=now();
     -- Correct the RSVP flag, never erase unrelated strikes or undo moderation.
     UPDATE public.commander_home_rsvps SET flaked=false WHERE game_id=event_ AND user_id=subject AND flaked;
   END IF;
   RETURN jsonb_build_object('minutes',notice_,'zone',zone_,'history',(
     SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.date DESC),'[]') FROM (
       SELECT e.id AS event,e.title,e.scheduled_date AS date,e.status='completed' AS finished,
        EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=e.id AND s.user_id=subject) AS reserved,
        CASE WHEN e.status='cancelled' THEN 'cancelled'
          WHEN r.checked_in_at IS NOT NULL THEN 'attended' WHEN a.review IS NOT NULL THEN a.review
          WHEN a.withdrew_at>a.deadline THEN 'late' WHEN a.withdrew_at IS NOT NULL THEN 'withdrawn'
          WHEN r.flaked THEN 'absent' WHEN e.status='completed' THEN 'unverified' ELSE 'coming' END state,
        CASE WHEN a.withdrew_at IS NOT NULL THEN a.deadline ELSE
          ((e.scheduled_date+coalesce(e.start_time,time '19:00')) AT TIME ZONE coalesce(nullif(e.timezone,''),zone_))
             - make_interval(mins=>notice_) END deadline
       FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id AND e.group_id=g
       LEFT JOIN public.hg_private_attendance a ON a.member_id=mid AND a.game_id=e.id
       WHERE r.user_id=subject AND (r.response='yes' OR r.checked_in_at IS NOT NULL OR a.withdrew_at IS NOT NULL)
       ORDER BY (e.status IN ('scheduled','confirmed','in_progress')) DESC,e.scheduled_date DESC LIMIT 40
     ) x));
 END IF;
 IF p_action='deadline' THEN
   notice_:=(d->>'minutes')::int;
   IF notice_ IS NULL THEN DELETE FROM public.hg_cancel_rules WHERE group_id=g;
   ELSE INSERT INTO public.hg_cancel_rules(group_id,notice_minutes) VALUES(g,notice_)
       ON CONFLICT(group_id) DO UPDATE SET notice_minutes=excluded.notice_minutes; END IF;
   RETURN jsonb_build_object('minutes',notice_);
 END IF;
 IF p_action='best' THEN
   at_time:=coalesce((d->>'time')::time,time '19:00');
   RETURN jsonb_build_object('minutes',notice_,'zone',zone_,'dates',(
     SELECT jsonb_agg(to_jsonb(x) ORDER BY x.available DESC,x.votes DESC,x.date) FROM (
       SELECT today+n AS date,count(m.id) AS available,count(m.id) FILTER(WHERE m.vote=today+n) AS votes
       FROM generate_series(0,13) n LEFT JOIN LATERAL (
         SELECT b.id,j.vote FROM public.commander_home_members b JOIN public.hg_match_choices j ON j.member_id=b.id AND j.invites
          JOIN public.hg_roster_info a ON a.member_id=b.id
          WHERE b.group_id=g AND b.user_id IS NOT NULL AND b.status='approved' AND b.banned_at IS NULL
          AND (j.vote=today+n OR today+n=a.tonight OR extract(dow FROM today+n)::int=ANY(a.weekdays))
          AND smarter_private.hg_planning_match(j,today+n,at_time,nullif(d->>'game',''),nullif(d->>'stakes',''),nullif(d->>'format',''))
          AND (j.short_notice OR (today+n+at_time) AT TIME ZONE zone_>now()+interval '2 hours')
       ) m ON true WHERE (today+n+at_time) AT TIME ZONE zone_>now() GROUP BY n
     ) x));
 END IF;
 IF p_action='health' THEN
   RETURN public.hg_roster(g,'coverage')||(
     SELECT jsonb_build_object('accepted',count(*) FILTER(WHERE o.status='sent'),
        'failed',count(*) FILTER(WHERE o.status='failed'),'skipped',count(*) FILTER(WHERE o.status='skipped'),
        'pending',count(*) FILTER(WHERE o.status IN ('pending','processing')),
        'reads',count(*) FILTER(WHERE n.read),'alerts',count(*),
        'responses',count(*) FILTER(WHERE r.responded_at>=l.created_at AND r.response IN ('yes','maybe','no')))
     FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
     LEFT JOIN LATERAL (SELECT p.status FROM public.push_outbox p
       WHERE p.recipient_user_id=n.user_id AND p.related_entity_id=n.id
         AND p.created_at BETWEEN l.created_at-interval '1 minute' AND l.created_at+interval '1 minute' LIMIT 1) o ON true
     LEFT JOIN public.commander_home_rsvps r ON r.game_id=(n.data->>'game_id')::uuid AND r.user_id=n.user_id
     WHERE l.group_id=g AND l.created_at>now()-interval '30 days' AND l.audience IN ('smart','return'));
 END IF;
 IF segment NOT IN ('smart','return') OR p_action NOT IN ('preview','send') THEN RAISE EXCEPTION 'Invalid action'; END IF;
 event_:=(d->>'game')::uuid; requested:=(d->>'push')::boolean; final_:=trim(d->>'message'); cap_:=(d->>'limit')::int;
 IF requested IS NULL OR event_ IS NULL OR cap_ IS NULL OR cap_ NOT BETWEEN 1 AND 50 OR coalesce(length(final_),0) NOT BETWEEN 1 AND 2000
 THEN RAISE EXCEPTION 'Invalid invitation'; END IF;
 IF p_action='send' THEN
   operation_:='smart:'||actor||':'||(d->>'request')::uuid;
   IF operation_ IS NULL OR d->>'revision' IS NULL THEN RAISE EXCEPTION 'Preview required'; END IF;
   signature_:=sha256(convert_to(d::text,'UTF8'));
   INSERT INTO public.hg_alert_keys(group_id,operation,digest) VALUES(g,operation_,signature_) ON CONFLICT DO NOTHING;
   IF NOT FOUND THEN
     SELECT * INTO prev FROM public.hg_alert_keys WHERE group_id=g AND operation=operation_;
     IF prev.digest IS DISTINCT FROM signature_ THEN RAISE EXCEPTION 'Announcement request conflict'; END IF;
     RETURN prev.result;
   END IF;
 END IF;
 SELECT * INTO game_ FROM public.commander_home_games WHERE id=event_ AND group_id=g
   AND status IN ('scheduled','confirmed','in_progress') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Game or table unavailable'; END IF;
 proposed.id:=gen_random_uuid(); proposed.type:='home_group_announcement';
 proposed.title:=h.name||': Seats Available'; proposed.message:=final_; proposed.read:=false;
 proposed.data:=jsonb_strip_nulls(jsonb_build_object('group_id',g,'game_id',event_,'audience',segment,
       '_push',CASE WHEN NOT requested THEN 'in_app_only' END));
 FOR rec IN
   SELECT b.id,b.user_id,coalesce(nullif(b.display_name,''),public.fn_hg_caller_display_name(b.user_id),'Member') name,
      b.is_regular,a.standby,(SELECT count(*) FROM public.commander_home_rsvps rr JOIN public.commander_home_games ee
        ON ee.id=rr.game_id AND ee.group_id=g AND ee.status='completed'
        WHERE rr.user_id=b.user_id AND rr.checked_in_at IS NOT NULL AND
          extract(dow FROM ee.scheduled_date)=extract(dow FROM game_.scheduled_date)) AS visits
   FROM public.commander_home_members b JOIN public.hg_roster_info a ON a.member_id=b.id
   WHERE b.group_id=g AND b.status='approved' AND b.user_id<>actor AND b.banned_at IS NULL
   AND smarter_private.hg_fill_candidate(event_,b.user_id,false)
   AND (segment='smart' OR smarter_private.hg_repeat_member(event_,b.user_id))
   AND NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
     WHERE l.group_id=g AND l.created_at>now()-interval '12 hours' AND n.user_id=b.user_id
       AND l.audience IN ('smart','return','standby','unseated','last') AND n.data->>'game_id'=event_::text)
   ORDER BY a.standby DESC,b.is_regular DESC NULLS LAST,visits DESC,b.id
 LOOP
   proposed.user_id:=rec.user_id;
   filtered:=smarter_private.hg_filter_alert(proposed);
   IF filtered.id IS NULL THEN CONTINUE; END IF;
   eligible:=eligible+1;
   IF cardinality(ids)>=cap_ THEN CONTINUE; END IF;
   ids:=array_append(ids,rec.user_id);
   preview:=preview||jsonb_build_array(jsonb_build_object('name',rec.name,'suffix',right(rec.id::text,6),
     'standby',rec.standby,'visits',rec.visits,'regular',rec.is_regular));
   IF NOT filtered.data ? '_push' AND EXISTS(SELECT 1 FROM public.push_subscriptions b WHERE b.user_id=rec.user_id AND b.is_active)
    AND NOT EXISTS(SELECT 1 FROM public.notification_preferences np WHERE np.user_id=rec.user_id AND (np.mute_all OR np.push_enabled IS FALSE))
   THEN push_count:=push_count+1; END IF;
 END LOOP;
 revision:=encode(sha256(convert_to(jsonb_build_array(actor,g,event_,game_.scheduled_date,game_.start_time,game_.game_type,
   game_.stakes,game_.format,segment,cap_,requested,final_,ids,preview,push_count)::text,'UTF8')),'hex');
 IF p_action='preview' THEN
   RETURN jsonb_build_object('revision',revision,'eligible',eligible,'players',preview,'devices',push_count,
     'game',game_.game_type,'stakes',game_.stakes,'format',game_.format);
 END IF;
 IF revision IS DISTINCT FROM d->>'revision' OR cardinality(ids)=0 THEN RAISE EXCEPTION 'Preview changed'; END IF;
 IF public.fn_try_consume_home_rate_limit(actor,'home_broadcast_group',5,60) IS NOT TRUE
 THEN RAISE EXCEPTION 'Announcement limit reached'; END IF;
 WITH sent AS (
    INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
    SELECT recipient,proposed.type,proposed.title,proposed.message,'/hub/commander/home-games/'||g,proposed.data,false
     FROM unnest(ids) recipient WHERE smarter_private.hg_fill_candidate(event_,recipient,false)
     AND (segment='smart' OR smarter_private.hg_repeat_member(event_,recipient)) RETURNING id
 )
 SELECT jsonb_build_object('success',true,'total',count(*),'members_notified',count(*),'followers_notified',0)
  INTO result_ FROM sent;
 IF (result_->>'total')::int<>cardinality(ids) THEN RAISE EXCEPTION 'Preview changed'; END IF;
 UPDATE public.hg_alert_keys SET result=result_ WHERE group_id=g AND operation=operation_;
 RETURN result_;
END $function$
;
REVOKE ALL ON FUNCTION public.hg_smart_fill(uuid,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_smart_fill(uuid,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.hg_alert_dispatch(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE current_ public.notifications%ROWTYPE; n public.notifications%ROWTYPE; result_ jsonb:='{}';
BEGIN
 IF cardinality(p_ids)>300 THEN RAISE EXCEPTION 'Invalid notification batch'; END IF;
 FOR n IN SELECT * FROM public.notifications WHERE id=ANY(p_ids) LOOP
   IF n.data->>'audience'='return' AND NOT smarter_private.hg_repeat_member((n.data->>'game_id')::uuid,n.user_id)
     THEN CONTINUE; END IF;
   IF n.data->>'audience' IN ('smart','return') AND NOT smarter_private.hg_fill_candidate((n.data->>'game_id')::uuid,n.user_id,false)
     THEN CONTINUE; END IF;
   IF n.data->>'audience' IN ('standby','unseated') THEN
     IF NOT smarter_private.hg_seat_invite((n.data->>'game_id')::uuid,n.user_id)
       AND NOT (n.data->>'audience'='unseated' AND EXISTS(
         SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=(n.data->>'game_id')::uuid
           AND r.user_id=n.user_id AND r.response='yes'))
     THEN CONTINUE; END IF;
   END IF;
   current_:=smarter_private.hg_filter_alert(n);
   IF current_.id IS NOT NULL AND NOT (coalesce(current_.data,'{}'::jsonb) ? '_push') THEN
     result_:=result_||jsonb_build_object(n.id::text,jsonb_build_object('expires',current_.data->>'expires_at',
       'intent',CASE WHEN current_.data->>'alert_kind'='reserved' AND current_.data ? 'expires_at' THEN 'reconfirm'
         ELSE coalesce(current_.data->>'purpose',current_.data->>'alert_kind') END));
   END IF;
 END LOOP;
 RETURN result_;
END $function$;
CREATE OR REPLACE FUNCTION public.hg_due_offers()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE eid uuid; processed integer:=0; failed integer:=0;
BEGIN
 FOR eid IN
   SELECT e.id FROM public.commander_home_games e
   LEFT JOIN public.hg_game_seat_rules rules ON rules.game_id=e.id
   WHERE e.status IN ('scheduled','confirmed','in_progress') AND (
      EXISTS(SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_seat_reservations s ON s.id=k.reservation
       JOIN public.commander_home_rsvps v ON v.game_id=s.seat_event_id AND v.user_id=s.user_id
       WHERE s.seat_event_id=e.id AND s.status='reserved' AND s.arrival_at IS NULL AND s.late_until IS NULL
        AND v.checked_in_at IS NULL AND v.response='yes' AND k.confirm_by<=now() AND k.confirmed IS NULL)
      OR EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=e.id AND q.state='offered' AND q.offered_until<=now())
      OR (rules.arrival_minutes IS NOT NULL AND EXISTS(
        SELECT 1 FROM public.commander_home_seat_reservations s JOIN public.commander_home_rsvps v
         ON v.game_id=s.seat_event_id AND v.user_id=s.user_id AND v.response='yes' AND v.checked_in_at IS NULL
         WHERE s.seat_event_id=e.id AND s.status='reserved' AND NOT s.is_guest AND s.arrival_at IS NULL AND s.user_id IS NOT NULL
         AND greatest(s.late_until, greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE
            coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago'))+make_interval(mins=>rules.arrival_minutes))<=now())))
   ORDER BY e.scheduled_date,e.id LIMIT 100 FOR UPDATE OF e SKIP LOCKED
 LOOP
   BEGIN
     UPDATE public.commander_home_rsvps v SET response='no',seat_number=NULL
       FROM public.commander_home_seat_reservations s JOIN public.hg_ticket k ON s.id=k.reservation
       WHERE v.game_id=eid AND s.seat_event_id=eid AND v.user_id=s.user_id AND v.response='yes' AND v.checked_in_at IS NULL
         AND s.status='reserved' AND s.arrival_at IS NULL AND s.late_until IS NULL AND k.confirm_by<=now() AND k.confirmed IS NULL;
     UPDATE public.commander_home_rsvps v SET response='no',seat_number=NULL
     FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON s.seat_event_id=e.id
     JOIN public.hg_game_seat_rules rules ON rules.game_id=e.id
     WHERE e.id=eid AND v.game_id=eid AND v.user_id=s.user_id AND v.response='yes'
       AND s.status='reserved' AND NOT s.is_guest AND s.arrival_at IS NULL AND v.checked_in_at IS NULL
       AND rules.arrival_minutes IS NOT NULL AND greatest(s.late_until,
          greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago'))
            +make_interval(mins=>rules.arrival_minutes))<=now();
     PERFORM public.hg_refresh_offers(eid);
     processed:=processed+1;
   EXCEPTION WHEN OTHERS THEN
     failed:=failed+1;
     RAISE WARNING 'Home Game offer transition failed: %', SQLSTATE;
   END;
 END LOOP;
 BEGIN
   failed:=failed+smarter_private.hg_match_due();
 EXCEPTION WHEN OTHERS THEN
   failed:=failed+1; RAISE WARNING 'Decision scan failed: %',SQLSTATE;
 END;
 RETURN jsonb_build_object('ok',failed=0,'processed',processed,'failed',failed);
END $function$;
REVOKE ALL ON FUNCTION smarter_private.hg_filter_alert(public.notifications) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION smarter_private.hg_fill_candidate(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.hg_alert_dispatch(uuid[]) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hg_due_offers() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_alert_dispatch(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.hg_due_offers() TO service_role;
DO $post$
BEGIN
 IF has_table_privilege('authenticated','public.hg_message_receipts','SELECT') OR
 has_function_privilege('authenticated','public.hg_record_receipt(uuid,text,text)','EXECUTE') OR
 has_function_privilege('anon','public.hg_mint_receipt(uuid,uuid,text)','EXECUTE') OR
 has_function_privilege('anon','public.hg_match_control(uuid,text,jsonb)','EXECUTE') OR
 NOT has_function_privilege('authenticated','public.hg_match_control(uuid,text,jsonb)','EXECUTE') OR
 has_function_privilege('authenticated','public.hg_due_offers()','EXECUTE') OR
 has_table_privilege('authenticated','public.hg_match_settings','SELECT') OR
 has_table_privilege('service_role','public.hg_match_replies','SELECT')
 THEN RAISE EXCEPTION 'Unexpected match access'; END IF;
END $post$;
COMMIT;

-- ROLLBACK: restore previous pinned routing, retain historical replies privately.
-- BEGIN;
-- DROP TRIGGER zz_match_retire ON public.commander_home_members;
-- DROP TRIGGER zz_match_confirm ON public.hg_decisions;
-- DROP TRIGGER zz_match_location ON public.commander_home_games;
-- DROP TRIGGER zz_match_friend ON public.commander_home_rsvps;
-- DROP TRIGGER zz_match_preferred ON public.commander_home_seat_reservations;
-- CREATE OR REPLACE FUNCTION smarter_private.hg_filter_alert(n notifications)
--  RETURNS notifications
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--  gid uuid; game uuid;
--  kind text; local_time time; owner_ uuid; host_ uuid; state_ text; dest text;
--  prefs public.hg_alert_settings%ROWTYPE;
--  m public.commander_home_members%ROWTYPE;
--  p public.user_notification_preferences%ROWTYPE;
-- BEGIN
--  IF NOT (coalesce(n.data,'{}') ?| ARRAY['group_id','game_id']) THEN RETURN n; END IF;
--  gid:=(n.data->>'group_id')::uuid; game:=(n.data->>'game_id')::uuid;
--  kind:=CASE n.type
--   WHEN 'home_game_new' THEN 'new' WHEN 'home_game_new_followed' THEN 'new'
--   WHEN 'home_game_cancelled' THEN 'cancelled' WHEN 'home_game_rsvp' THEN 'rsvp'
--   WHEN 'home_game_rsvp_confirmed' THEN 'rsvp' WHEN 'home_game_waitlist_promoted' THEN 'promoted'
--   WHEN 'home_group_announcement' THEN 'announcement' WHEN 'home_group_announcement_followed' THEN 'announcement'
--   ELSE n.data->>'alert_kind' END;
--  IF game IS NOT NULL THEN
--    SELECT g.group_id,g.host_id,g.status INTO gid,host_,state_ FROM public.commander_home_games g
--     WHERE g.id=game AND (gid IS NULL OR g.group_id=gid);
--    IF gid IS NULL OR state_='draft' OR (state_ IN ('cancelled','completed') AND kind NOT IN ('cancelled','ended'))
--      OR (kind IN ('24h','2h') AND (state_ NOT IN ('scheduled','confirmed') OR
--        NOT EXISTS (SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=game AND r.user_id=n.user_id AND r.response='yes')))
--      OR (kind='promoted' AND n.type='home_game_seat' AND NOT EXISTS (
--        SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=game AND q.user_id=n.user_id AND q.state='offered'
--        AND q.offered_until=(n.data->>'expires_at')::timestamptz AND q.offered_until>now()))
--     THEN RETURN NULL; END IF;
--  END IF;
--  IF gid IS NULL OR kind IS NULL THEN RETURN n; END IF;
--  SELECT owner_id INTO owner_ FROM public.commander_home_groups WHERE id=gid AND is_active;
--  IF owner_ IS NULL THEN RETURN NULL; END IF;
--  SELECT * INTO m FROM public.commander_home_members WHERE group_id=gid AND user_id=n.user_id;
--  IF m.banned_at IS NOT NULL OR m.notifications_enabled IS FALSE OR m.status IN ('removed','banned','declined')
--   OR (kind='new' AND m.notify_new_games IS FALSE)
--   OR (kind IN ('24h','2h','changed','started','ended') AND m.notify_game_reminders IS FALSE)
--   OR (kind IN ('announcement','stream','table') AND m.notify_announcements IS FALSE)
--   OR (kind IN ('rsvp','reserved','available','promoted','late') AND m.notify_rsvp_updates IS FALSE)
--  THEN RETURN NULL; END IF;
--  IF n.user_id IS DISTINCT FROM owner_ AND n.user_id IS DISTINCT FROM host_ AND m.status IS DISTINCT FROM 'approved'
--  AND NOT (kind IN ('new','announcement') AND EXISTS (SELECT 1 FROM public.commander_home_group_follows f
--    WHERE f.group_id=gid AND f.user_id=n.user_id AND CASE WHEN kind='new' THEN f.notify_new_games ELSE f.notify_announcements END))
--  THEN RETURN NULL; END IF;
--  SELECT * INTO p FROM public.user_notification_preferences WHERE user_id=n.user_id;
--  IF (kind='new' AND p.home_game_new_game_posted IS FALSE)
--  OR (kind='cancelled' AND p.home_game_cancellations IS FALSE)
--  OR (kind IN ('24h','2h','changed','started','ended') AND p.home_game_reminders IS FALSE)
--  OR (kind IN ('announcement','stream','table') AND p.home_game_announcements IS FALSE)
--  OR (kind='stream' AND p.live_notifications IS FALSE)
--  OR (kind IN ('reserved','available','promoted') AND p.home_game_rsvp_confirmations IS FALSE)
--  OR (kind='late' AND p.home_game_host_requests IS FALSE)
--  THEN RETURN NULL; END IF;
--  IF kind<>'announcement' AND EXISTS(SELECT 1 FROM public.hg_alert_settings
--    WHERE group_id=gid AND user_id=owner_ AND host AND kind=ANY(muted)) THEN RETURN NULL; END IF;
--  SELECT * INTO prefs FROM public.hg_alert_settings WHERE group_id=gid AND user_id=n.user_id AND NOT host;
--  IF kind=ANY(prefs.muted) OR (kind='stream' AND prefs.user_id IS NULL) THEN RETURN NULL; END IF;
--  local_time:=(now() AT TIME ZONE prefs.zone)::time;
--  IF prefs.frequency='off' OR (prefs.frequency='essential' AND kind NOT IN ('cancelled','changed','reserved','promoted','2h','late'))
--  OR (prefs.quiet_start<prefs.quiet_end AND local_time>=prefs.quiet_start AND local_time<prefs.quiet_end)
--  OR (prefs.quiet_start>prefs.quiet_end AND (local_time>=prefs.quiet_start OR local_time<prefs.quiet_end))
--  THEN n.data:=n.data||'{"_push":"in_app_only"}'::jsonb; END IF;
--  IF kind='announcement' AND NOT n.data ? 'audience' THEN
--    n.data:=n.data||jsonb_build_object('audience',CASE WHEN n.type='home_group_announcement_followed' THEN 'followers' ELSE 'members' END);
--  END IF;
--  IF game IS NOT NULL THEN
--    SELECT '/hub/home-games/'||slug INTO dest FROM public.social_pages
--      WHERE linked_entity_type='home_group' AND linked_entity_id=gid::text LIMIT 1;
--    dest:=coalesce(dest,'/hub/commander/home-games/'||gid);
--    n.link:=CASE WHEN kind IN ('cancelled','ended') THEN dest
--      ELSE dest||'?lineupEvent='||game||CASE WHEN kind IN ('available','promoted') THEN '&rsvpAction=seat' ELSE '' END||'#lineup' END;
--  END IF;
--  IF kind='cancelled' THEN
--    n.title:='Home Game Cancelled'; n.message:='Open Your Home Game For Details.';
--    n.data:=n.data-'reason';
--  END IF;
--  n.data:=n.data||jsonb_build_object('group_id',gid,'alert_kind',kind);
--  RETURN n;
-- END $function$;
-- CREATE OR REPLACE FUNCTION smarter_private.hg_fill_candidate(e uuid, u uuid, standby_only boolean)
--  RETURNS boolean
--  LANGUAGE sql
--  STABLE
--  SET search_path TO 'public', 'extensions'
-- AS $function$
--  SELECT EXISTS(
--    SELECT 1 FROM public.commander_home_games g
--    JOIN public.commander_home_members m ON m.group_id=g.group_id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL
--    JOIN public.hg_roster_info a ON a.member_id=m.id
--    LEFT JOIN public.hg_match_choices c ON c.member_id=m.id
--    JOIN public.commander_home_groups gr ON gr.id=g.group_id AND gr.is_active
--    WHERE g.id=e AND g.status IN ('scheduled','confirmed','in_progress')
--     AND (a.standby OR (NOT standby_only AND c.invites AND m.is_regular))
--     AND (g.scheduled_date=a.tonight OR extract(dow FROM g.scheduled_date)::int=ANY(a.weekdays)
--          OR (c.vote=g.scheduled_date AND c.invites))
--     AND smarter_private.hg_planning_match(c,g.scheduled_date,coalesce(g.start_time,time '19:00'),coalesce(g.game_type,''),coalesce(g.stakes,''),coalesce(g.format,'cash'))
--     AND (coalesce(c.short_notice,true) OR (g.scheduled_date+coalesce(g.start_time,time '19:00'))
--           AT TIME ZONE coalesce(nullif(g.timezone,''),nullif(gr.timezone,''),'UTC')>now()+interval '2 hours')
--     AND g.rsvps_closed IS NOT TRUE AND (g.rsvp_closes_at IS NULL OR g.rsvp_closes_at>now())
--     AND NOT EXISTS(SELECT 1 FROM public.hg_game_seat_rules z WHERE z.game_id=e AND z.paused)
--     AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=e AND q.state IN ('offered','waiting','claiming'))
--     AND NOT EXISTS(SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=e AND r.user_id=u AND r.response<>'maybe')
--     AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=e AND s.user_id=u AND s.status IN ('reserved','seated'))
--     AND coalesce(g.max_players,100)>(SELECT coalesce(sum(1+coalesce(r.bringing_guests,0)),0) FROM public.commander_home_rsvps r
--          WHERE r.game_id=e AND r.response='yes')
--     AND EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e AND t.status='open_for_rsvp'
--       AND t.max_seats>(SELECT count(*) FROM public.commander_home_seat_reservations s WHERE s.table_id=t.id AND s.status IN ('reserved','seated')))
--  )
-- $function$;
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
--    IF n.data->>'audience'='smart' AND NOT smarter_private.hg_fill_candidate((n.data->>'game_id')::uuid,n.user_id,false)
--      THEN CONTINUE; END IF;
--    IF n.data->>'audience' IN ('standby','unseated') THEN
--      IF NOT smarter_private.hg_seat_invite((n.data->>'game_id')::uuid,n.user_id)
--        AND NOT (n.data->>'audience'='unseated' AND EXISTS(
--          SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=(n.data->>'game_id')::uuid
--            AND r.user_id=n.user_id AND r.response='yes'))
--      THEN CONTINUE; END IF;
--    END IF;
--    current_:=smarter_private.hg_filter_alert(n);
--    IF current_.id IS NOT NULL AND NOT (coalesce(current_.data,'{}'::jsonb) ? '_push') THEN
--      result_:=result_||jsonb_build_object(n.id::text,jsonb_build_object('expires',current_.data->>'expires_at'));
--    END IF;
--  END LOOP;
--  RETURN result_;
-- END $function$;
-- CREATE OR REPLACE FUNCTION public.hg_due_offers()
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE eid uuid; processed integer:=0; failed integer:=0;
-- BEGIN
--  FOR eid IN
--    SELECT e.id FROM public.commander_home_games e
--    LEFT JOIN public.hg_game_seat_rules rules ON rules.game_id=e.id
--    WHERE e.status IN ('scheduled','confirmed','in_progress') AND (
--       EXISTS(SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_seat_reservations s ON s.id=k.reservation
--        JOIN public.commander_home_rsvps v ON v.game_id=s.seat_event_id AND v.user_id=s.user_id
--        WHERE s.seat_event_id=e.id AND s.status='reserved' AND s.arrival_at IS NULL AND s.late_until IS NULL
--         AND v.checked_in_at IS NULL AND v.response='yes' AND k.confirm_by<=now() AND k.confirmed IS NULL)
--       OR EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=e.id AND q.state='offered' AND q.offered_until<=now())
--       OR (rules.arrival_minutes IS NOT NULL AND EXISTS(
--         SELECT 1 FROM public.commander_home_seat_reservations s JOIN public.commander_home_rsvps v
--          ON v.game_id=s.seat_event_id AND v.user_id=s.user_id AND v.response='yes' AND v.checked_in_at IS NULL
--          WHERE s.seat_event_id=e.id AND s.status='reserved' AND NOT s.is_guest AND s.arrival_at IS NULL AND s.user_id IS NOT NULL
--          AND greatest(s.late_until, greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE
--             coalesce(nullif(e.timezone,''),
--         (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
--         'America/Chicago'))+make_interval(mins=>rules.arrival_minutes))<=now())))
--    ORDER BY e.scheduled_date,e.id LIMIT 100 FOR UPDATE OF e SKIP LOCKED
--  LOOP
--    BEGIN
--      UPDATE public.commander_home_rsvps v SET response='no',seat_number=NULL
--        FROM public.commander_home_seat_reservations s JOIN public.hg_ticket k ON s.id=k.reservation
--        WHERE v.game_id=eid AND s.seat_event_id=eid AND v.user_id=s.user_id AND v.response='yes' AND v.checked_in_at IS NULL
--          AND s.status='reserved' AND s.arrival_at IS NULL AND s.late_until IS NULL AND k.confirm_by<=now() AND k.confirmed IS NULL;
--      UPDATE public.commander_home_rsvps v SET response='no',seat_number=NULL
--      FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON s.seat_event_id=e.id
--      JOIN public.hg_game_seat_rules rules ON rules.game_id=e.id
--      WHERE e.id=eid AND v.game_id=eid AND v.user_id=s.user_id AND v.response='yes'
--        AND s.status='reserved' AND NOT s.is_guest AND s.arrival_at IS NULL AND v.checked_in_at IS NULL
--        AND rules.arrival_minutes IS NOT NULL AND greatest(s.late_until,
--           greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),
--         (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
--         'America/Chicago'))
--             +make_interval(mins=>rules.arrival_minutes))<=now();
--      PERFORM public.hg_refresh_offers(eid);
--      processed:=processed+1;
--    EXCEPTION WHEN OTHERS THEN
--      failed:=failed+1;
--      RAISE WARNING 'Home Game offer transition failed: %', SQLSTATE;
--    END;
--  END LOOP;
--  RETURN jsonb_build_object('ok',failed=0,'processed',processed,'failed',failed);
-- END $function$;
-- CREATE OR REPLACE FUNCTION public.hg_smart_fill(p_group uuid, p_action text, p_input jsonb DEFAULT '{}'::jsonb)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--  actor uuid:=auth.uid(); g uuid:=p_group; d jsonb:=p_input;
--  h public.commander_home_groups%ROWTYPE; staff boolean; today date; zone_ text; me uuid; subject uuid; mid uuid;
--  c public.hg_match_choices%ROWTYPE; result_ jsonb; rec record; notice_ int; event_ uuid;
--  at_time time; prefs jsonb; final_ text; requested boolean; revision text; operation_ text;
--  ids uuid[]:='{}'; preview jsonb:='[]'; push_count int:=0; eligible int:=0; cap_ int;
--  prev public.hg_alert_keys%ROWTYPE; signature_ bytea;
--  proposed public.notifications%ROWTYPE; filtered public.notifications%ROWTYPE;
--  game_ public.commander_home_games%ROWTYPE;
-- BEGIN
--  SELECT * INTO h FROM public.commander_home_groups WHERE id=g AND is_active;
--  IF actor IS NULL OR NOT FOUND OR p_action IS NULL OR jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>12000
--  THEN RAISE EXCEPTION 'Group unavailable' USING ERRCODE='42501'; END IF;
--  zone_:=coalesce(nullif(h.timezone,''),'UTC');
--  BEGIN today:=(now() AT TIME ZONE zone_)::date;
--  EXCEPTION WHEN invalid_parameter_value THEN zone_:='UTC'; today:=(now() AT TIME ZONE zone_)::date; END;
--  staff:=smarter_private.hg_alert_staff(g,actor);
--  IF p_action IN ('profile','save','mine') THEN
--    SELECT id INTO me FROM public.commander_home_members WHERE group_id=g AND user_id=actor AND status='approved' AND banned_at IS NULL FOR SHARE;
--    IF me IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
--  ELSIF NOT staff THEN RAISE EXCEPTION 'Staff only' USING ERRCODE='42501'; END IF;
--  SELECT notice_minutes INTO notice_ FROM public.hg_cancel_rules WHERE group_id=g;
--  IF p_action IN ('profile','save') THEN
--    IF p_action='save' THEN
--      prefs:=d->'preferences';
--      IF jsonb_typeof(prefs) IS DISTINCT FROM 'object' OR jsonb_typeof(prefs->'invites') IS DISTINCT FROM 'boolean'
--        OR jsonb_typeof(prefs->'short_notice') IS DISTINCT FROM 'boolean'
--      THEN RAISE EXCEPTION 'Invalid preferences'; END IF;
--      c:=jsonb_populate_record(NULL::public.hg_match_choices,prefs-'member_id');
--      c.member_id:=me;
--      c.games:=ARRAY(SELECT DISTINCT lower(trim(v)) FROM unnest(c.games) v WHERE trim(v)<>'' ORDER BY 1);
--      c.stakes:=ARRAY(SELECT DISTINCT lower(replace(v,' ','')) FROM unnest(c.stakes) v WHERE trim(v)<>'' ORDER BY 1);
--      c.formats:=ARRAY(SELECT DISTINCT lower(trim(v)) FROM unnest(c.formats) v WHERE trim(v)<>'' ORDER BY 1);
--      IF cardinality(c.games)>12 OR cardinality(c.stakes)>12 OR NOT c.formats<@ARRAY['cash','tournament']
--        OR EXISTS(SELECT 1 FROM unnest(c.games||c.stakes) v WHERE length(v)>60)
--        OR c.earliest=c.latest OR c.vote<today OR c.vote>today+13 OR (c.max_miles IS NOT NULL AND c.miles IS NULL)
--        OR (c.vote IS NOT NULL AND (NOT c.invites OR c.vote<=c.vacation))
--      THEN RAISE EXCEPTION 'Invalid preferences'; END IF;
--      result_:=public.hg_roster(g,'availability',d-'preferences');
--      INSERT INTO public.hg_match_choices SELECT c.* ON CONFLICT(member_id) DO UPDATE SET
--        invites=c.invites,short_notice=c.short_notice,earliest=c.earliest,latest=c.latest,vacation=c.vacation,vote=c.vote,
--        games=c.games,formats=c.formats,stakes=c.stakes,miles=c.miles,max_miles=c.max_miles;
--    ELSE result_:=public.hg_roster(g,'mine'); END IF;
--    SELECT * INTO c FROM public.hg_match_choices WHERE member_id=me;
--    IF c.vote<today THEN c.vote:=NULL; END IF;
--    RETURN result_||jsonb_build_object('preferences',to_jsonb(c)-'member_id','dates',
--       (SELECT jsonb_agg(today+n ORDER BY n) FROM generate_series(0,13) n));
--  END IF;
--  IF p_action IN ('mine','attendance','review') THEN
--    mid:=CASE WHEN p_action='mine' THEN me ELSE (d->>'member')::uuid END;
--    SELECT user_id INTO subject FROM public.commander_home_members WHERE group_id=g AND id=mid
--     AND status='approved' AND banned_at IS NULL AND user_id IS NOT NULL;
--    IF NOT FOUND THEN RAISE EXCEPTION 'Member unavailable'; END IF;
--    IF p_action='review' THEN
--      event_:=(d->>'event')::uuid;
--      IF (d->>'state') IS NULL OR d->>'state' NOT IN ('excused','present') THEN RAISE EXCEPTION 'Invalid review'; END IF;
--      PERFORM 1 FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
--       WHERE r.game_id=event_ AND r.user_id=subject AND e.group_id=g AND e.status IN ('scheduled','confirmed','in_progress','completed')
--        AND r.checked_in_at IS NULL AND (r.response='yes' OR EXISTS(SELECT 1 FROM public.hg_private_attendance a
--           WHERE a.member_id=mid AND a.game_id=event_ AND a.withdrew_at IS NOT NULL))
--        AND (d->>'state'='excused' OR e.status='completed') FOR UPDATE OF r;
--      IF NOT FOUND THEN RAISE EXCEPTION 'Review unavailable'; END IF;
--      INSERT INTO public.hg_private_attendance(member_id,game_id,review,changed_by,reviewed_at)
--        VALUES(mid,event_,d->>'state',actor,now()) ON CONFLICT(member_id,game_id) DO UPDATE
--        SET review=excluded.review,changed_by=actor,reviewed_at=now();
--      -- Correct the RSVP flag, never erase unrelated strikes or undo moderation.
--      UPDATE public.commander_home_rsvps SET flaked=false WHERE game_id=event_ AND user_id=subject AND flaked;
--    END IF;
--    RETURN jsonb_build_object('minutes',notice_,'zone',zone_,'history',(
--      SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.date DESC),'[]') FROM (
--        SELECT e.id AS event,e.title,e.scheduled_date AS date,e.status='completed' AS finished,
--         CASE WHEN e.status='cancelled' THEN 'cancelled'
--           WHEN r.checked_in_at IS NOT NULL THEN 'attended' WHEN a.review IS NOT NULL THEN a.review
--           WHEN a.withdrew_at>a.deadline THEN 'late' WHEN a.withdrew_at IS NOT NULL THEN 'withdrawn'
--           WHEN r.flaked THEN 'absent' WHEN e.status='completed' THEN 'unverified' ELSE 'coming' END state,
--         CASE WHEN a.withdrew_at IS NOT NULL THEN a.deadline ELSE
--           ((e.scheduled_date+coalesce(e.start_time,time '19:00')) AT TIME ZONE coalesce(nullif(e.timezone,''),zone_))
--              - make_interval(mins=>notice_) END deadline
--        FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id AND e.group_id=g
--        LEFT JOIN public.hg_private_attendance a ON a.member_id=mid AND a.game_id=e.id
--        WHERE r.user_id=subject AND (r.response='yes' OR r.checked_in_at IS NOT NULL OR a.withdrew_at IS NOT NULL)
--        ORDER BY (e.status IN ('scheduled','confirmed','in_progress')) DESC,e.scheduled_date DESC LIMIT 40
--      ) x));
--  END IF;
--  IF p_action='deadline' THEN
--    notice_:=(d->>'minutes')::int;
--    IF notice_ IS NULL THEN DELETE FROM public.hg_cancel_rules WHERE group_id=g;
--    ELSE INSERT INTO public.hg_cancel_rules(group_id,notice_minutes) VALUES(g,notice_)
--        ON CONFLICT(group_id) DO UPDATE SET notice_minutes=excluded.notice_minutes; END IF;
--    RETURN jsonb_build_object('minutes',notice_);
--  END IF;
--  IF p_action='best' THEN
--    at_time:=coalesce((d->>'time')::time,time '19:00');
--    RETURN jsonb_build_object('minutes',notice_,'zone',zone_,'dates',(
--      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.available DESC,x.votes DESC,x.date) FROM (
--        SELECT today+n AS date,count(m.id) AS available,count(m.id) FILTER(WHERE m.vote=today+n) AS votes
--        FROM generate_series(0,13) n LEFT JOIN LATERAL (
--          SELECT b.id,j.vote FROM public.commander_home_members b JOIN public.hg_match_choices j ON j.member_id=b.id AND j.invites
--           JOIN public.hg_roster_info a ON a.member_id=b.id
--           WHERE b.group_id=g AND b.user_id IS NOT NULL AND b.status='approved' AND b.banned_at IS NULL
--           AND (j.vote=today+n OR today+n=a.tonight OR extract(dow FROM today+n)::int=ANY(a.weekdays))
--           AND smarter_private.hg_planning_match(j,today+n,at_time,nullif(d->>'game',''),nullif(d->>'stakes',''),nullif(d->>'format',''))
--           AND (j.short_notice OR (today+n+at_time) AT TIME ZONE zone_>now()+interval '2 hours')
--        ) m ON true WHERE (today+n+at_time) AT TIME ZONE zone_>now() GROUP BY n
--      ) x));
--  END IF;
--  IF p_action='health' THEN
--    RETURN public.hg_roster(g,'coverage')||(
--      SELECT jsonb_build_object('accepted',count(*) FILTER(WHERE o.status='sent'),
--         'failed',count(*) FILTER(WHERE o.status='failed'),'skipped',count(*) FILTER(WHERE o.status='skipped'),
--         'pending',count(*) FILTER(WHERE o.status IN ('pending','processing')),
--         'reads',count(*) FILTER(WHERE n.read),'alerts',count(*),
--         'responses',count(*) FILTER(WHERE r.responded_at>=l.created_at AND r.response IN ('yes','maybe','no')))
--      FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
--      LEFT JOIN LATERAL (SELECT p.status FROM public.push_outbox p
--        WHERE p.recipient_user_id=n.user_id AND p.related_entity_id=n.id
--          AND p.created_at BETWEEN l.created_at-interval '1 minute' AND l.created_at+interval '1 minute' LIMIT 1) o ON true
--      LEFT JOIN public.commander_home_rsvps r ON r.game_id=(n.data->>'game_id')::uuid AND r.user_id=n.user_id
--      WHERE l.group_id=g AND l.created_at>now()-interval '30 days' AND l.audience='smart');
--  END IF;
--  IF p_action NOT IN ('preview','send') THEN RAISE EXCEPTION 'Invalid action'; END IF;
--  event_:=(d->>'game')::uuid; requested:=(d->>'push')::boolean; final_:=trim(d->>'message'); cap_:=(d->>'limit')::int;
--  IF requested IS NULL OR event_ IS NULL OR cap_ IS NULL OR cap_ NOT BETWEEN 1 AND 50 OR coalesce(length(final_),0) NOT BETWEEN 1 AND 2000
--  THEN RAISE EXCEPTION 'Invalid invitation'; END IF;
--  IF p_action='send' THEN
--    operation_:='smart:'||actor||':'||(d->>'request')::uuid;
--    IF operation_ IS NULL OR d->>'revision' IS NULL THEN RAISE EXCEPTION 'Preview required'; END IF;
--    signature_:=sha256(convert_to(d::text,'UTF8'));
--    INSERT INTO public.hg_alert_keys(group_id,operation,digest) VALUES(g,operation_,signature_) ON CONFLICT DO NOTHING;
--    IF NOT FOUND THEN
--      SELECT * INTO prev FROM public.hg_alert_keys WHERE group_id=g AND operation=operation_;
--      IF prev.digest IS DISTINCT FROM signature_ THEN RAISE EXCEPTION 'Announcement request conflict'; END IF;
--      RETURN prev.result;
--    END IF;
--  END IF;
--  SELECT * INTO game_ FROM public.commander_home_games WHERE id=event_ AND group_id=g
--    AND status IN ('scheduled','confirmed','in_progress') FOR UPDATE;
--  IF NOT FOUND THEN RAISE EXCEPTION 'Game or table unavailable'; END IF;
--  proposed.id:=gen_random_uuid(); proposed.type:='home_group_announcement';
--  proposed.title:=h.name||': Seats Available'; proposed.message:=final_; proposed.read:=false;
--  proposed.data:=jsonb_strip_nulls(jsonb_build_object('group_id',g,'game_id',event_,'audience','smart',
--        '_push',CASE WHEN NOT requested THEN 'in_app_only' END));
--  FOR rec IN
--    SELECT b.id,b.user_id,coalesce(nullif(b.display_name,''),public.fn_hg_caller_display_name(b.user_id),'Member') name,
--       b.is_regular,a.standby
--    FROM public.commander_home_members b JOIN public.hg_roster_info a ON a.member_id=b.id
--    WHERE b.group_id=g AND b.status='approved' AND b.user_id<>actor AND b.banned_at IS NULL
--    AND smarter_private.hg_fill_candidate(event_,b.user_id,false)
--    AND NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
--      WHERE l.group_id=g AND l.created_at>now()-interval '12 hours' AND n.user_id=b.user_id
--        AND l.audience IN ('smart','standby','unseated') AND n.data->>'game_id'=event_::text)
--    ORDER BY a.standby DESC,b.is_regular DESC NULLS LAST,b.id
--  LOOP
--    proposed.user_id:=rec.user_id;
--    filtered:=smarter_private.hg_filter_alert(proposed);
--    IF filtered.id IS NULL THEN CONTINUE; END IF;
--    eligible:=eligible+1;
--    IF cardinality(ids)>=cap_ THEN CONTINUE; END IF;
--    ids:=array_append(ids,rec.user_id);
--    preview:=preview||jsonb_build_array(jsonb_build_object('name',rec.name,'suffix',right(rec.id::text,6),
--      'standby',rec.standby,'regular',rec.is_regular));
--    IF NOT filtered.data ? '_push' AND EXISTS(SELECT 1 FROM public.push_subscriptions b WHERE b.user_id=rec.user_id AND b.is_active)
--     AND NOT EXISTS(SELECT 1 FROM public.notification_preferences np WHERE np.user_id=rec.user_id AND (np.mute_all OR np.push_enabled IS FALSE))
--    THEN push_count:=push_count+1; END IF;
--  END LOOP;
--  revision:=encode(sha256(convert_to(jsonb_build_array(actor,g,event_,game_.scheduled_date,game_.start_time,game_.game_type,
--    game_.stakes,game_.format,cap_,requested,final_,ids,preview,push_count)::text,'UTF8')),'hex');
--  IF p_action='preview' THEN
--    RETURN jsonb_build_object('revision',revision,'eligible',eligible,'players',preview,'devices',push_count,
--      'game',game_.game_type,'stakes',game_.stakes,'format',game_.format);
--  END IF;
--  IF revision IS DISTINCT FROM d->>'revision' OR cardinality(ids)=0 THEN RAISE EXCEPTION 'Preview changed'; END IF;
--  IF public.fn_try_consume_home_rate_limit(actor,'home_broadcast_group',5,60) IS NOT TRUE
--  THEN RAISE EXCEPTION 'Announcement limit reached'; END IF;
--  WITH sent AS (
--     INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
--     SELECT recipient,proposed.type,proposed.title,proposed.message,'/hub/commander/home-games/'||g,proposed.data,false
--      FROM unnest(ids) recipient WHERE smarter_private.hg_fill_candidate(event_,recipient,false) RETURNING id
--  )
--  SELECT jsonb_build_object('success',true,'total',count(*),'members_notified',count(*),'followers_notified',0)
--   INTO result_ FROM sent;
--  IF (result_->>'total')::int<>cardinality(ids) THEN RAISE EXCEPTION 'Preview changed'; END IF;
--  UPDATE public.hg_alert_keys SET result=result_ WHERE group_id=g AND operation=operation_;
--  RETURN result_;
-- END $function$
-- ;
-- DROP FUNCTION smarter_private.hg_repeat_member(uuid,uuid);
-- DROP FUNCTION smarter_private.hg_match_due();
-- DROP FUNCTION smarter_private.hg_match_event();
-- DROP FUNCTION smarter_private.hg_match_notice(uuid,text,text,uuid,int);
-- DROP FUNCTION smarter_private.hg_match_eligible(uuid,uuid,text);
-- DROP FUNCTION public.hg_match_control(uuid,text,jsonb);
-- DROP FUNCTION public.hg_mint_receipt(uuid,uuid,text);
-- DROP FUNCTION public.hg_record_receipt(uuid,text,text);
-- ALTER TABLE public.hg_message_receipts RENAME TO hg_message_receipts_archive;
-- ALTER TABLE public.hg_match_settings RENAME TO hg_match_settings_archive;
-- ALTER TABLE public.hg_match_replies RENAME TO hg_match_replies_archive;
-- COMMIT;
