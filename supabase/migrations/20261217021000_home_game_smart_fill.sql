-- TIER: 3. AUTHOR: Home Games. AFFECTS: voluntary matches, private attendance, alert dispatch.
-- IRREVERSIBLE: no. WHY: A waitlist, changed availability or an opt-out can invalidate an invitation.
-- HOW: derive candidates from the live event, bind confirmation to exact recipients, then
-- re-evaluate before delivery. Preserve historical seat and moderation records.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regclass('public.hg_roster_info') IS NULL OR to_regclass('public.hg_match_choices') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_proc WHERE proname IN ('hg_smart_fill','hg_planning_match','hg_fill_candidate','hg_attendance_change'))
 THEN RAISE EXCEPTION 'Unexpected planning schema'; END IF;
 IF md5(pg_get_functiondef('public.hg_alert_dispatch(uuid[])'::regprocedure)) IS DISTINCT FROM 'd9b7e756bd0b472577e3f867f7614947'
 OR md5(pg_get_functiondef('smarter_private.hg_seat_invite(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '7391208754fec794e7e483b2aee63f01'
 OR md5(pg_get_functiondef('smarter_private.hg_retire_availability()'::regprocedure)) IS DISTINCT FROM 'b63128a943ec2017260fdc4c9cecb989'
 THEN RAISE EXCEPTION 'Alert routing changed'; END IF;
END $pre$;

CREATE TABLE public.hg_match_choices(
 member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 invites boolean NOT NULL DEFAULT false, short_notice boolean NOT NULL DEFAULT true,
 earliest time, latest time, vacation date, vote date,
 games text[] NOT NULL DEFAULT '{}', stakes text[] NOT NULL DEFAULT '{}', formats text[] NOT NULL DEFAULT '{}',
 miles integer CHECK(miles BETWEEN 0 AND 5000), max_miles integer CHECK(max_miles BETWEEN 0 AND 5000)
);
CREATE TABLE public.hg_cancel_rules(
 group_id uuid PRIMARY KEY REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 notice_minutes int NOT NULL CHECK(notice_minutes BETWEEN 0 AND 10080)
);
CREATE TABLE public.hg_private_attendance(
 member_id uuid REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 game_id uuid REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 withdrew_at timestamptz, deadline timestamptz, review text CHECK(review IN ('excused','present')),
 changed_by uuid, reviewed_at timestamptz,
 PRIMARY KEY(member_id,game_id)
);
CREATE INDEX hg_private_attendance_game ON public.hg_private_attendance(game_id);
ALTER TABLE public.hg_match_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_cancel_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_private_attendance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hg_match_choices,public.hg_cancel_rules,public.hg_private_attendance FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY internal_only ON public.hg_match_choices FOR ALL USING(false) WITH CHECK(false);
CREATE POLICY internal_only ON public.hg_cancel_rules FOR ALL USING(false) WITH CHECK(false);
CREATE POLICY internal_only ON public.hg_private_attendance FOR ALL USING(false) WITH CHECK(false);

CREATE FUNCTION smarter_private.hg_planning_match(c public.hg_match_choices,d date,t time,game text,stake text,fmt text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public,extensions AS $$
 SELECT c.member_id IS NULL OR (
  (c.vacation IS NULL OR d>c.vacation) AND (c.max_miles IS NULL OR c.miles<=c.max_miles)
  AND CASE WHEN c.earliest>c.latest THEN t>=c.earliest OR t<=c.latest
    ELSE (c.earliest IS NULL OR t>=c.earliest) AND (c.latest IS NULL OR t<=c.latest) END
  AND (game IS NULL OR cardinality(c.games)=0 OR lower(trim(game))=ANY(c.games))
  AND (stake IS NULL OR cardinality(c.stakes)=0 OR lower(replace(stake,' ',''))=ANY(c.stakes))
  AND (fmt IS NULL OR cardinality(c.formats)=0 OR lower(trim(fmt))=ANY(c.formats)))
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_planning_match(public.hg_match_choices,date,time,text,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION smarter_private.hg_fill_candidate(e uuid, u uuid, standby_only boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path=public,extensions
AS $function$
 SELECT EXISTS(
   SELECT 1 FROM public.commander_home_games g
   JOIN public.commander_home_members m ON m.group_id=g.group_id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL
   JOIN public.hg_roster_info a ON a.member_id=m.id
   LEFT JOIN public.hg_match_choices c ON c.member_id=m.id
   JOIN public.commander_home_groups gr ON gr.id=g.group_id AND gr.is_active
   WHERE g.id=e AND g.status IN ('scheduled','confirmed','in_progress')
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
REVOKE ALL ON FUNCTION smarter_private.hg_fill_candidate(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION smarter_private.hg_seat_invite(e uuid,u uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public,extensions AS $$
 SELECT smarter_private.hg_fill_candidate(e,u,true)
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_seat_invite(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION smarter_private.hg_retire_availability()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path=public,extensions
AS $function$
BEGIN
 DELETE FROM public.hg_match_choices WHERE member_id=OLD.id;
 UPDATE public.hg_roster_info SET weekdays='{}',tonight=NULL,standby=false,
   expires_at=NULL,claimant=NULL,claim_digest=NULL WHERE member_id=OLD.id;
 UPDATE public.hg_roster_info SET expires_at=NULL,claimant=NULL WHERE claimant=OLD.id;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION smarter_private.hg_retire_availability() FROM PUBLIC,anon,authenticated,service_role;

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
   IF n.data->>'audience'='smart' AND NOT smarter_private.hg_fill_candidate((n.data->>'game_id')::uuid,n.user_id,false)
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
     result_:=result_||jsonb_build_object(n.id::text,jsonb_build_object('expires',current_.data->>'expires_at'));
   END IF;
 END LOOP;
 RETURN result_;
END $function$;
REVOKE ALL ON FUNCTION public.hg_alert_dispatch(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_alert_dispatch(uuid[]) TO service_role;

-- Preserve the exact deadline at withdrawal. Staff cleanup, waitlist transitions and
-- a host cancelling a game are never attributed to a player. A previously excused
-- absence cannot become an automatic no-show during closeout.
CREATE FUNCTION smarter_private.hg_attendance_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE who uuid; cut timestamptz;
BEGIN
 IF OLD.response IS NOT DISTINCT FROM NEW.response AND NEW.flaked IS NOT TRUE THEN RETURN NEW; END IF;
 SELECT m.id, ((e.scheduled_date+coalesce(e.start_time,time '19:00')) AT TIME ZONE
    coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'UTC')) - make_interval(mins=>r.notice_minutes)
 INTO who,cut FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id
 JOIN public.commander_home_members m ON m.group_id=h.id AND m.user_id=OLD.user_id
 LEFT JOIN public.hg_cancel_rules r ON r.group_id=h.id
 WHERE e.id=OLD.game_id AND e.status<>'cancelled';
 IF who IS NULL THEN RETURN NEW; END IF;
 IF NEW.flaked AND OLD.flaked IS DISTINCT FROM true AND EXISTS(SELECT 1 FROM public.hg_private_attendance a
     WHERE a.member_id=who AND a.game_id=OLD.game_id AND a.review IS NOT NULL)
 THEN NEW.flaked:=false; END IF;
 IF OLD.response='yes' AND NEW.response IN ('no','maybe') AND auth.uid()=OLD.user_id THEN
   INSERT INTO public.hg_private_attendance(member_id,game_id,withdrew_at,deadline)
   VALUES(who,OLD.game_id,now(),cut) ON CONFLICT(member_id,game_id) DO UPDATE SET withdrew_at=now(),deadline=cut;
 ELSIF OLD.response IS DISTINCT FROM 'yes' AND NEW.response='yes' THEN
   UPDATE public.hg_private_attendance SET withdrew_at=NULL,deadline=NULL WHERE member_id=who AND game_id=OLD.game_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_attendance_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_hg_attendance_change BEFORE UPDATE OF response,flaked ON public.commander_home_rsvps
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_attendance_change();

CREATE FUNCTION public.hg_smart_fill(p_group uuid,p_action text,p_input jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 actor uuid:=auth.uid(); g uuid:=p_group; d jsonb:=p_input;
 h public.commander_home_groups%ROWTYPE; staff boolean; today date; zone_ text; me uuid; subject uuid; mid uuid;
 c public.hg_match_choices%ROWTYPE; result_ jsonb; rec record; notice_ int; event_ uuid;
 at_time time; prefs jsonb; final_ text; requested boolean; revision text; operation_ text;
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
     WHERE l.group_id=g AND l.created_at>now()-interval '30 days' AND l.audience='smart');
 END IF;
 IF p_action NOT IN ('preview','send') THEN RAISE EXCEPTION 'Invalid action'; END IF;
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
 proposed.data:=jsonb_strip_nulls(jsonb_build_object('group_id',g,'game_id',event_,'audience','smart',
       '_push',CASE WHEN NOT requested THEN 'in_app_only' END));
 FOR rec IN
   SELECT b.id,b.user_id,coalesce(nullif(b.display_name,''),public.fn_hg_caller_display_name(b.user_id),'Member') name,
      b.is_regular,a.standby
   FROM public.commander_home_members b JOIN public.hg_roster_info a ON a.member_id=b.id
   WHERE b.group_id=g AND b.status='approved' AND b.user_id<>actor AND b.banned_at IS NULL
   AND smarter_private.hg_fill_candidate(event_,b.user_id,false)
   AND NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
     WHERE l.group_id=g AND l.created_at>now()-interval '12 hours' AND n.user_id=b.user_id
       AND l.audience IN ('smart','standby','unseated') AND n.data->>'game_id'=event_::text)
   ORDER BY a.standby DESC,b.is_regular DESC NULLS LAST,b.id
 LOOP
   proposed.user_id:=rec.user_id;
   filtered:=smarter_private.hg_filter_alert(proposed);
   IF filtered.id IS NULL THEN CONTINUE; END IF;
   eligible:=eligible+1;
   IF cardinality(ids)>=cap_ THEN CONTINUE; END IF;
   ids:=array_append(ids,rec.user_id);
   preview:=preview||jsonb_build_array(jsonb_build_object('name',rec.name,'suffix',right(rec.id::text,6),
     'standby',rec.standby,'regular',rec.is_regular));
   IF NOT filtered.data ? '_push' AND EXISTS(SELECT 1 FROM public.push_subscriptions b WHERE b.user_id=rec.user_id AND b.is_active)
    AND NOT EXISTS(SELECT 1 FROM public.notification_preferences np WHERE np.user_id=rec.user_id AND (np.mute_all OR np.push_enabled IS FALSE))
   THEN push_count:=push_count+1; END IF;
 END LOOP;
 revision:=encode(sha256(convert_to(jsonb_build_array(actor,g,event_,game_.scheduled_date,game_.start_time,game_.game_type,
   game_.stakes,game_.format,cap_,requested,final_,ids,preview,push_count)::text,'UTF8')),'hex');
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
     FROM unnest(ids) recipient WHERE smarter_private.hg_fill_candidate(event_,recipient,false) RETURNING id
 )
 SELECT jsonb_build_object('success',true,'total',count(*),'members_notified',count(*),'followers_notified',0)
  INTO result_ FROM sent;
 IF (result_->>'total')::int<>cardinality(ids) THEN RAISE EXCEPTION 'Preview changed'; END IF;
 UPDATE public.hg_alert_keys SET result=result_ WHERE group_id=g AND operation=operation_;
 RETURN result_;
END $$;
REVOKE ALL ON FUNCTION public.hg_smart_fill(uuid,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_smart_fill(uuid,text,jsonb) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_smart_fill(uuid,text,jsonb)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.hg_smart_fill(uuid,text,jsonb)','EXECUTE')
 OR has_table_privilege('authenticated','public.hg_match_choices','SELECT')
 OR has_table_privilege('service_role','public.hg_private_attendance','SELECT')
 OR has_function_privilege('authenticated','public.hg_alert_dispatch(uuid[])','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected smart fill privileges'; END IF;
END $post$;
COMMIT;

-- ROLLBACK: preserve private settings under archival names.
-- BEGIN;
-- DROP FUNCTION public.hg_smart_fill(uuid,text,jsonb);
-- DROP TRIGGER zz_hg_attendance_change ON public.commander_home_rsvps;
-- DROP FUNCTION smarter_private.hg_attendance_change();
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
-- CREATE OR REPLACE FUNCTION smarter_private.hg_retire_availability()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- BEGIN
--  UPDATE public.hg_roster_info SET weekdays='{}',tonight=NULL,standby=false,
--    expires_at=NULL,claimant=NULL,claim_digest=NULL WHERE member_id=OLD.id;
--  UPDATE public.hg_roster_info SET expires_at=NULL,claimant=NULL WHERE claimant=OLD.id;
--  RETURN NEW;
-- END $function$;
-- CREATE OR REPLACE FUNCTION smarter_private.hg_seat_invite(e uuid, u uuid)
--  RETURNS boolean
--  LANGUAGE sql
--  STABLE
--  SET search_path TO 'public', 'extensions'
-- AS $function$
--  SELECT EXISTS(
--    SELECT 1 FROM public.commander_home_games g
--    JOIN public.commander_home_members m ON m.group_id=g.group_id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL
--    JOIN public.hg_roster_info a ON a.member_id=m.id AND a.standby
--    WHERE g.id=e AND g.status IN ('scheduled','confirmed','in_progress')
--     AND (g.scheduled_date=a.tonight OR extract(dow FROM g.scheduled_date)::int=ANY(a.weekdays))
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
-- DROP FUNCTION smarter_private.hg_fill_candidate(uuid,uuid,boolean);
-- DROP FUNCTION smarter_private.hg_planning_match(public.hg_match_choices,date,time,text,text,text);
-- ALTER TABLE public.hg_match_choices RENAME TO hg_match_choices_archive;
-- ALTER TABLE public.hg_private_attendance RENAME TO hg_private_attendance_archive;
-- ALTER TABLE public.hg_cancel_rules RENAME TO hg_cancel_rules_archive;
-- COMMIT;
