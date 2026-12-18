-- Production definitions of public.hg_smart_fill and public.hg_ops_watch, read
-- with pg_get_functiondef from PokerIQ-Production on 2026-12-18 (md5
-- 6c44103a799cdbfed2284e9190c245f1 and 635e8f87c1b976936d80d54d059f1f78).
-- home-game-feature-switches-postgres.test.mjs installs them so the in-place
-- edit of 20261218020023 runs against the exact bytes it pins.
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
CREATE OR REPLACE FUNCTION public.hg_ops_watch(p_force boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE claims_ bigint; internal_ bigint; sent_ bigint; failed_ bigint; stuck_ jsonb; stuck_count int; out_ jsonb;
BEGIN
 UPDATE public.hg_ops_watch_state SET last_run=now() WHERE id AND (p_force OR last_run<now()-interval '5 minutes');
 IF NOT FOUND THEN RETURN jsonb_build_object('ran',false); END IF;
 SELECT coalesce(sum(attempts),0),coalesce(sum(attempts) FILTER(WHERE category='internal'),0) INTO claims_,internal_
  FROM public.hg_claim_failures_hourly WHERE hour>=date_trunc('hour',now())-interval '1 hour';
 SELECT count(*) FILTER(WHERE o.status='sent'),count(*) FILTER(WHERE o.status='failed') INTO sent_,failed_
  FROM public.push_outbox o WHERE o.created_at>now()-interval '1 hour' AND o.status IN ('sent','failed')
   AND o.event IN ('home_game_new','home_game_new_followed','home_game_cancelled','home_game_rsvp','home_game_rsvp_confirmed',
    'home_game_waitlist_promoted','home_group_announcement','home_group_announcement_followed','home_game_reminder',
    'home_game_seat','home_game_live','home_game_table','home_game_late','home_game_digest');
 SELECT count(*),coalesce(jsonb_agg(x.id) FILTER(WHERE x.n<=20),'[]') INTO stuck_count,stuck_ FROM (
   SELECT e.id,row_number() OVER(ORDER BY e.scheduled_date,e.start_time) n
   FROM public.commander_home_games e JOIN public.commander_home_groups g ON g.id=e.group_id
   WHERE g.is_active AND e.status IN ('in_progress','scheduled','confirmed')
     AND ((e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),g.timezone))
       < now()-CASE WHEN e.status='in_progress' THEN interval '18 hours' ELSE interval '6 hours' END) x;
 out_:=jsonb_build_object('ran',true,
  'HomeGamesSeatClaimFailures',smarter_private.hg_ops_signal('HomeGamesSeatClaimFailures',claims_>=15 OR internal_>=3,
    jsonb_build_object('summary','Home Game seat claims rejected: '||claims_||' ('||internal_||' internal) in the current and previous hour',
      'rejected',claims_,'internal',internal_,'threshold','>=15 rejected or >=3 internal')),
  'HomeGamesPushFailureRate',smarter_private.hg_ops_signal('HomeGamesPushFailureRate',
    sent_+failed_>=20 AND failed_*4>=sent_+failed_,
    jsonb_build_object('summary','Home Game pushes failed: '||failed_||' of '||(sent_+failed_)||' in the last hour',
      'failed',failed_,'sent',sent_,'threshold','>=25% of >=20')),
  'HomeGamesStuckGame',smarter_private.hg_ops_signal('HomeGamesStuckGame',stuck_count>0,
    jsonb_build_object('summary',stuck_count||' Home Game event(s) stuck past their start','games',stuck_,'count',stuck_count,
      'threshold','in progress 18h past start, or scheduled 6h past start')));
 RETURN out_;
END $function$

;
