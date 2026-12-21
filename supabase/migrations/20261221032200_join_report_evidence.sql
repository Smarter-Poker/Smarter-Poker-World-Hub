-- Tier 2. Add server-observed acknowledgements and read times to the same
-- bounded, service-only admission report. FCM has no worker receipts.
-- Count overdue web registrations from provider acceptance. A repeat
-- acknowledgement by itself is not evidence of a second banner.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.club_join_report(date,date,text,text,timestamptz,uuid)'::regprocedure)) IS DISTINCT FROM 'bb550bf06ff895cc11f596fa6b764134'
    OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='club_join_report')<>1
 THEN RAISE EXCEPTION 'pre-flight failed: club_join_report changed'; END IF;
 PERFORM read_at FROM public.notifications LIMIT 0;
 PERFORM ack_count FROM smarter_private.push_device_receipts LIMIT 0;
END $pre$;

CREATE OR REPLACE FUNCTION public.club_join_report(p_from date, p_until date, p_club text, p_search text, p_before timestamp with time zone, p_cursor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
 SET statement_timeout TO '4s'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE result jsonb;
BEGIN
 IF p_from IS NULL OR p_until IS NULL OR p_until-p_from NOT BETWEEN 1 AND 93
   OR length(p_club)>80 OR length(p_search)>80 OR (p_before IS NULL)<>(p_cursor IS NULL)
 THEN RAISE EXCEPTION 'invalid report bounds' USING ERRCODE='22023'; END IF;
 WITH scope AS MATERIALIZED (
   SELECT a.*,c.name AS club,p.player_number,coalesce(nullif(p.alias,''),p.username) AS player
   FROM public.club_join_admissions a
   JOIN public.clubs c ON c.id=a.club_id
   LEFT JOIN public.profiles p ON p.id=a.member_user_id
   WHERE a.confirmed_at>=p_from::timestamptz AND a.confirmed_at<p_until::timestamptz
     AND (coalesce(p_club,'')='' OR strpos(lower(c.name),lower(p_club))>0 OR c.club_id::text=p_club OR c.id::text=p_club)
     AND (coalesce(p_search,'')='' OR strpos(lower(p.alias),lower(p_search))>0 OR strpos(lower(p.username),lower(p_search))>0
       OR p.player_number=p_search OR p.id::text=p_search OR a.admission_id::text=p_search)
 ), members AS MATERIALIZED (
   SELECT * FROM scope WHERE reason<>'certification'
 ), page AS MATERIALIZED (
   SELECT * FROM members WHERE p_before IS NULL OR (confirmed_at,admission_id)<(p_before,p_cursor)
   ORDER BY confirmed_at DESC,admission_id DESC LIMIT 101
 ), selected AS MATERIALIZED (
   SELECT * FROM page ORDER BY confirmed_at DESC,admission_id DESC LIMIT 100
 ), delivery AS MATERIALIZED (
   SELECT d.*,s.confirmed_at,n.data,n.read_at,o.status AS push_status,
     CASE WHEN o.failure_reason ~ '^[a-z_]{1,60}$' THEN o.failure_reason END AS push_reason,
     o.sent_at,coalesce(nullif(v.alias,''),v.username) AS recipient
   FROM selected s JOIN public.club_join_deliveries d USING(club_id,member_user_id,admission_id)
   LEFT JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id
   LEFT JOIN public.push_outbox o ON o.id=d.notification_id AND o.recipient_user_id=d.recipient_user_id
   LEFT JOIN public.profiles v ON v.id=d.recipient_user_id
 ), device AS (
   SELECT d.notification_id, left(md5(coalesce(t.subscription_id,r.subscription_id)::text),10) AS registration,
     t.route,t.outcome,t.is_backup,t.started_at,t.finished_at,t.suppressed_reason,t.opened_at,
     r.received_at,r.displayed_at,r.ack_count,true AS receipt_expected,
     round(extract(epoch FROM r.displayed_at-d.confirmed_at)*1000) AS display_ms,
     coalesce(t.transport,s.transport,'unknown') AS transport,coalesce(s.platform,'unknown') AS platform
   FROM delivery d JOIN LATERAL (
     SELECT * FROM smarter_private.push_device_receipts r
     WHERE r.push_outbox_id=d.notification_id AND r.recipient_user_id=d.recipient_user_id
   ) r ON true
   LEFT JOIN public.club_join_push_attempts t ON t.notification_id=d.notification_id
      AND t.recipient_user_id=d.recipient_user_id AND t.subscription_id=r.subscription_id
   LEFT JOIN public.push_subscriptions s ON s.id=r.subscription_id AND s.user_id=d.recipient_user_id
   UNION ALL
   SELECT d.notification_id,left(md5(t.subscription_id::text),10),t.route,t.outcome,t.is_backup,t.started_at,t.finished_at,
     t.suppressed_reason,t.opened_at,NULL,NULL,NULL,false,NULL,t.transport,coalesce(s.platform,'unknown')
   FROM delivery d JOIN public.club_join_push_attempts t ON t.notification_id=d.notification_id
     AND t.recipient_user_id=d.recipient_user_id
   LEFT JOIN public.push_subscriptions s ON s.id=t.subscription_id AND s.user_id=d.recipient_user_id
   WHERE NOT EXISTS(SELECT FROM smarter_private.push_device_receipts r WHERE r.push_outbox_id=d.notification_id AND r.subscription_id=t.subscription_id AND r.recipient_user_id=t.recipient_user_id)
 ), missed AS (
   SELECT left(md5(t.subscription_id::text),10) AS registration,count(*) AS missing
   FROM members m JOIN public.club_join_deliveries d USING(club_id,member_user_id,admission_id)
   JOIN public.club_join_push_attempts t ON t.notification_id=d.notification_id AND t.recipient_user_id=d.recipient_user_id
   JOIN smarter_private.push_device_receipts r ON r.push_outbox_id=d.notification_id
     AND r.subscription_id=t.subscription_id AND r.recipient_user_id=t.recipient_user_id
   WHERE t.outcome='accepted' AND t.transport='webpush' AND t.finished_at<now()-interval '5 minutes'
     AND r.received_at IS NULL AND t.suppressed_reason IS NULL
   GROUP BY t.subscription_id HAVING count(*)>=2 ORDER BY missing DESC LIMIT 10
 ), details AS (
   SELECT d.admission_id,d.recipient,d.recipient_role,d.notification_id,d.state,d.attempts,d.queued_at,
     d.push_status,d.push_reason,d.sent_at,d.read_at,d.opened_at,d.welcome_sent_at,d.dismissed_at,
     CASE WHEN d.data->>'join_suppression'='rapid_rejoin' THEN 'rapid_rejoin'
       WHEN d.data->>'turned_off'='true' THEN 'turned_off'
       WHEN d.data->>'join_push_off'='true' THEN 'push_preference'
       WHEN d.data->>'in_app_disabled'='true' THEN 'feed_preference'
       WHEN d.data->>'recovered'='true' THEN 'delayed' ELSE d.push_reason END AS suppression,
     (SELECT jsonb_agg(to_jsonb(x)-'notification_id' ORDER BY x.registration) FROM device x WHERE x.notification_id=d.notification_id) AS devices
   FROM delivery d
 ), events AS (
   SELECT a.*, EXISTS(SELECT FROM public.club_join_admissions b WHERE b.club_id=a.club_id AND b.member_user_id=a.member_user_id
     AND b.confirmed_at<a.confirmed_at AND b.reason<>'certification') AS returning,
     (SELECT jsonb_agg(to_jsonb(x)-'admission_id' ORDER BY x.notification_id) FROM details x WHERE x.admission_id=a.admission_id) AS deliveries
   FROM selected a
 ), sessions AS (
   SELECT a.admission_id,a.confirmed_at,min(s.bound_at) AS first_at,
     (array_agg(s.bound_at ORDER BY s.bound_at))[2] AS second_at,
     bool_or(s.bound_at>=a.confirmed_at+interval '1 day' AND s.bound_at<a.confirmed_at+interval '2 days') AS d1,
     bool_or(s.bound_at>=a.confirmed_at+interval '7 days' AND s.bound_at<a.confirmed_at+interval '8 days') AS d7,
     bool_or(s.bound_at>=a.confirmed_at+interval '30 days' AND s.bound_at<a.confirmed_at+interval '31 days') AS d30
   FROM members a LEFT JOIN public.ca_session_bindings s ON s.user_id=a.member_user_id AND s.bound_at>=a.confirmed_at
     AND s.bound_at<least(a.closed_at,a.confirmed_at+interval '31 days')
   GROUP BY a.admission_id,a.confirmed_at
 ), funnel AS (
   SELECT CASE WHEN t.utm_source ~ '^[[:alnum:] _.-]{1,80}$' AND t.utm_source !~ '[0-9]{7}' THEN t.utm_source ELSE 'Invite Link' END AS source,
     CASE WHEN t.utm_campaign ~ '^[[:alnum:] _.-]{1,80}$' AND t.utm_campaign !~ '[0-9]{7}' THEN t.utm_campaign ELSE '' END AS campaign,
     t.user_id,t.club_id,a.joined_at,(t.first_hand_played IS TRUE OR m.hands_played>0) AS played
   FROM public.club_invite_ticket_queue t JOIN public.clubs c ON c.id=t.club_id
   LEFT JOIN public.club_invite_attributions a ON (a.club_id,a.user_id,a.inviter_id,a.code)=(t.club_id,t.user_id,t.inviter_id,t.invite_code)
     AND a.status='joined'
   LEFT JOIN public.club_members m ON m.club_id=t.club_id AND m.user_id=t.user_id
   WHERE t.created_at>=p_from::timestamptz AND t.created_at<p_until::timestamptz AND NOT public.fn_ca_is_fixture_account(t.user_id)
     AND (coalesce(p_club,'')='' OR strpos(lower(c.name),lower(p_club))>0 OR c.club_id::text=p_club OR c.id::text=p_club)
     AND (coalesce(p_search,'')='' OR EXISTS(SELECT FROM members a WHERE a.member_user_id=t.user_id AND a.club_id=t.club_id))
 ), campaign_results AS (
   SELECT source,campaign,count(*) AS signups,count(joined_at) AS joined,
     count(*) FILTER(WHERE joined_at IS NOT NULL AND played) AS played,
     count(*) FILTER(WHERE joined_at IS NOT NULL AND EXISTS(
       SELECT FROM public.tournament_players tp JOIN public.tournaments t ON t.id=tp.tournament_id
       WHERE tp.user_id=f.user_id AND t.club_id=f.club_id AND t.started_at>=f.joined_at
       AND tp.status IN ('playing','eliminated','winner') AND t.status NOT IN ('cancelled','canceled'))) AS tournament
   FROM funnel f GROUP BY source,campaign ORDER BY signups DESC,source,campaign LIMIT 50
 )
 SELECT jsonb_build_object('observedAt',now(),'hasMore',(SELECT count(*)>100 FROM page),
   'rows',coalesce((SELECT jsonb_agg(e ORDER BY confirmed_at DESC,admission_id DESC) FROM events e),'[]'::jsonb),
   'admissions',(SELECT count(*) FROM members),'players',(SELECT count(DISTINCT member_user_id) FROM members),
   'qa',(SELECT count(*) FROM scope WHERE reason='certification'),
   'suppressed',(SELECT count(*) FROM members a JOIN public.club_join_deliveries d USING(club_id,member_user_id,admission_id)
     JOIN public.notifications n ON n.id=d.notification_id WHERE n.data->>'join_suppression'='rapid_rejoin'),
   'sessions',(SELECT jsonb_build_object('first',count(first_at),'second',count(second_at),
     'd1',count(*) FILTER(WHERE d1 AND confirmed_at<=now()-interval '2 days'),'n1',count(*) FILTER(WHERE confirmed_at<=now()-interval '2 days'),
     'd7',count(*) FILTER(WHERE d7 AND confirmed_at<=now()-interval '8 days'),'n7',count(*) FILTER(WHERE confirmed_at<=now()-interval '8 days'),
     'd30',count(*) FILTER(WHERE d30 AND confirmed_at<=now()-interval '31 days'),'n30',count(*) FILTER(WHERE confirmed_at<=now()-interval '31 days')) FROM sessions),
   'missing',COALESCE((SELECT jsonb_agg(m) FROM missed m),'[]'::jsonb),
   'campaigns',COALESCE((SELECT jsonb_agg(f) FROM campaign_results f),'[]'::jsonb))
 INTO result;
 RETURN result;
END $function$;

REVOKE ALL ON FUNCTION public.club_join_report(date,date,text,text,timestamptz,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.club_join_report(date,date,text,text,timestamptz,uuid) TO service_role;
DO $post$ BEGIN
 IF has_function_privilege('authenticated','public.club_join_report(date,date,text,text,timestamptz,uuid)','EXECUTE')
 OR has_function_privilege('anon','public.club_join_report(date,date,text,text,timestamptz,uuid)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.club_join_report(date,date,text,text,timestamptz,uuid)','EXECUTE')
 OR position('ack_count' IN pg_get_functiondef('public.club_join_report(date,date,text,text,timestamptz,uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'unexpected club_join_report access or body'; END IF;
END $post$;
COMMIT;

-- ROLLBACK in a separate migration after confirming the installed body.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.club_join_report(p_from date, p_until date, p_club text, p_search text, p_before timestamp with time zone, p_cursor uuid)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  STABLE SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
--  SET statement_timeout TO '4s'
--  SET "TimeZone" TO 'UTC'
-- AS $function$
-- DECLARE result jsonb;
-- BEGIN
--  IF p_from IS NULL OR p_until IS NULL OR p_until-p_from NOT BETWEEN 1 AND 93
--    OR length(p_club)>80 OR length(p_search)>80 OR (p_before IS NULL)<>(p_cursor IS NULL)
--  THEN RAISE EXCEPTION 'invalid report bounds' USING ERRCODE='22023'; END IF;
--  WITH scope AS MATERIALIZED (
--    SELECT a.*,c.name AS club,p.player_number,coalesce(nullif(p.alias,''),p.username) AS player
--    FROM public.club_join_admissions a
--    JOIN public.clubs c ON c.id=a.club_id
--    LEFT JOIN public.profiles p ON p.id=a.member_user_id
--    WHERE a.confirmed_at>=p_from::timestamptz AND a.confirmed_at<p_until::timestamptz
--      AND (coalesce(p_club,'')='' OR strpos(lower(c.name),lower(p_club))>0 OR c.club_id::text=p_club OR c.id::text=p_club)
--      AND (coalesce(p_search,'')='' OR strpos(lower(p.alias),lower(p_search))>0 OR strpos(lower(p.username),lower(p_search))>0
--        OR p.player_number=p_search OR p.id::text=p_search OR a.admission_id::text=p_search)
--  ), members AS MATERIALIZED (
--    SELECT * FROM scope WHERE reason<>'certification'
--  ), page AS MATERIALIZED (
--    SELECT * FROM members WHERE p_before IS NULL OR (confirmed_at,admission_id)<(p_before,p_cursor)
--    ORDER BY confirmed_at DESC,admission_id DESC LIMIT 101
--  ), selected AS MATERIALIZED (
--    SELECT * FROM page ORDER BY confirmed_at DESC,admission_id DESC LIMIT 100
--  ), delivery AS MATERIALIZED (
--    SELECT d.*,s.confirmed_at,n.data,o.status AS push_status,
--      CASE WHEN o.failure_reason ~ '^[a-z_]{1,60}$' THEN o.failure_reason END AS push_reason,
--      o.sent_at,coalesce(nullif(v.alias,''),v.username) AS recipient
--    FROM selected s JOIN public.club_join_deliveries d USING(club_id,member_user_id,admission_id)
--    LEFT JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id
--    LEFT JOIN public.push_outbox o ON o.id=d.notification_id AND o.recipient_user_id=d.recipient_user_id
--    LEFT JOIN public.profiles v ON v.id=d.recipient_user_id
--  ), device AS (
--    SELECT d.notification_id, left(md5(coalesce(t.subscription_id,r.subscription_id)::text),10) AS registration,
--      t.route,t.outcome,t.is_backup,t.started_at,t.finished_at,t.suppressed_reason,t.opened_at,
--      r.received_at,r.displayed_at,
--      round(extract(epoch FROM r.displayed_at-d.confirmed_at)*1000) AS display_ms,
--      coalesce(t.transport,s.transport,'unknown') AS transport,coalesce(s.platform,'unknown') AS platform
--    FROM delivery d JOIN LATERAL (
--      SELECT * FROM smarter_private.push_device_receipts r
--      WHERE r.push_outbox_id=d.notification_id AND r.recipient_user_id=d.recipient_user_id
--    ) r ON true
--    LEFT JOIN public.club_join_push_attempts t ON t.notification_id=d.notification_id
--       AND t.recipient_user_id=d.recipient_user_id AND t.subscription_id=r.subscription_id
--    LEFT JOIN public.push_subscriptions s ON s.id=r.subscription_id AND s.user_id=d.recipient_user_id
--    UNION ALL
--    SELECT d.notification_id,left(md5(t.subscription_id::text),10),t.route,t.outcome,t.is_backup,t.started_at,t.finished_at,
--      t.suppressed_reason,t.opened_at,NULL,NULL,NULL,t.transport,coalesce(s.platform,'unknown')
--    FROM delivery d JOIN public.club_join_push_attempts t ON t.notification_id=d.notification_id
--      AND t.recipient_user_id=d.recipient_user_id
--    LEFT JOIN public.push_subscriptions s ON s.id=t.subscription_id AND s.user_id=d.recipient_user_id
--    WHERE NOT EXISTS(SELECT FROM smarter_private.push_device_receipts r WHERE r.push_outbox_id=d.notification_id AND r.subscription_id=t.subscription_id)
--  ), missed AS (
--    SELECT left(md5(t.subscription_id::text),10) AS registration,count(*) AS missing
--    FROM members m JOIN public.club_join_deliveries d USING(club_id,member_user_id,admission_id)
--    JOIN public.club_join_push_attempts t ON t.notification_id=d.notification_id AND t.recipient_user_id=d.recipient_user_id
--    LEFT JOIN smarter_private.push_device_receipts r ON r.push_outbox_id=d.notification_id AND r.subscription_id=t.subscription_id
--    WHERE t.outcome='accepted' AND t.started_at<now()-interval '5 minutes' AND r.received_at IS NULL AND t.suppressed_reason IS NULL
--    GROUP BY t.subscription_id HAVING count(*)>=2 ORDER BY missing DESC LIMIT 10
--  ), details AS (
--    SELECT d.admission_id,d.recipient,d.recipient_role,d.notification_id,d.state,d.attempts,d.queued_at,
--      d.push_status,d.push_reason,d.sent_at,d.opened_at,d.welcome_sent_at,d.dismissed_at,
--      CASE WHEN d.data->>'join_suppression'='rapid_rejoin' THEN 'rapid_rejoin'
--        WHEN d.data->>'turned_off'='true' THEN 'turned_off'
--        WHEN d.data->>'join_push_off'='true' THEN 'push_preference'
--        WHEN d.data->>'in_app_disabled'='true' THEN 'feed_preference'
--        WHEN d.data->>'recovered'='true' THEN 'delayed' ELSE d.push_reason END AS suppression,
--      (SELECT jsonb_agg(to_jsonb(x)-'notification_id' ORDER BY x.registration) FROM device x WHERE x.notification_id=d.notification_id) AS devices
--    FROM delivery d
--  ), events AS (
--    SELECT a.*, EXISTS(SELECT FROM public.club_join_admissions b WHERE b.club_id=a.club_id AND b.member_user_id=a.member_user_id
--      AND b.confirmed_at<a.confirmed_at AND b.reason<>'certification') AS returning,
--      (SELECT jsonb_agg(to_jsonb(x)-'admission_id' ORDER BY x.notification_id) FROM details x WHERE x.admission_id=a.admission_id) AS deliveries
--    FROM selected a
--  ), sessions AS (
--    SELECT a.admission_id,a.confirmed_at,min(s.bound_at) AS first_at,
--      (array_agg(s.bound_at ORDER BY s.bound_at))[2] AS second_at,
--      bool_or(s.bound_at>=a.confirmed_at+interval '1 day' AND s.bound_at<a.confirmed_at+interval '2 days') AS d1,
--      bool_or(s.bound_at>=a.confirmed_at+interval '7 days' AND s.bound_at<a.confirmed_at+interval '8 days') AS d7,
--      bool_or(s.bound_at>=a.confirmed_at+interval '30 days' AND s.bound_at<a.confirmed_at+interval '31 days') AS d30
--    FROM members a LEFT JOIN public.ca_session_bindings s ON s.user_id=a.member_user_id AND s.bound_at>=a.confirmed_at
--      AND s.bound_at<least(a.closed_at,a.confirmed_at+interval '31 days')
--    GROUP BY a.admission_id,a.confirmed_at
--  ), funnel AS (
--    SELECT CASE WHEN t.utm_source ~ '^[[:alnum:] _.-]{1,80}$' AND t.utm_source !~ '[0-9]{7}' THEN t.utm_source ELSE 'Invite Link' END AS source,
--      CASE WHEN t.utm_campaign ~ '^[[:alnum:] _.-]{1,80}$' AND t.utm_campaign !~ '[0-9]{7}' THEN t.utm_campaign ELSE '' END AS campaign,
--      t.user_id,t.club_id,a.joined_at,(t.first_hand_played IS TRUE OR m.hands_played>0) AS played
--    FROM public.club_invite_ticket_queue t JOIN public.clubs c ON c.id=t.club_id
--    LEFT JOIN public.club_invite_attributions a ON (a.club_id,a.user_id,a.inviter_id,a.code)=(t.club_id,t.user_id,t.inviter_id,t.invite_code)
--      AND a.status='joined'
--    LEFT JOIN public.club_members m ON m.club_id=t.club_id AND m.user_id=t.user_id
--    WHERE t.created_at>=p_from::timestamptz AND t.created_at<p_until::timestamptz AND NOT public.fn_ca_is_fixture_account(t.user_id)
--      AND (coalesce(p_club,'')='' OR strpos(lower(c.name),lower(p_club))>0 OR c.club_id::text=p_club OR c.id::text=p_club)
--      AND (coalesce(p_search,'')='' OR EXISTS(SELECT FROM members a WHERE a.member_user_id=t.user_id AND a.club_id=t.club_id))
--  ), campaign_results AS (
--    SELECT source,campaign,count(*) AS signups,count(joined_at) AS joined,
--      count(*) FILTER(WHERE joined_at IS NOT NULL AND played) AS played,
--      count(*) FILTER(WHERE joined_at IS NOT NULL AND EXISTS(
--        SELECT FROM public.tournament_players tp JOIN public.tournaments t ON t.id=tp.tournament_id
--        WHERE tp.user_id=f.user_id AND t.club_id=f.club_id AND t.started_at>=f.joined_at
--        AND tp.status IN ('playing','eliminated','winner') AND t.status NOT IN ('cancelled','canceled'))) AS tournament
--    FROM funnel f GROUP BY source,campaign ORDER BY signups DESC,source,campaign LIMIT 50
--  )
--  SELECT jsonb_build_object('hasMore',(SELECT count(*)>100 FROM page),
--    'rows',coalesce((SELECT jsonb_agg(e ORDER BY confirmed_at DESC,admission_id DESC) FROM events e),'[]'::jsonb),
--    'admissions',(SELECT count(*) FROM members),'players',(SELECT count(DISTINCT member_user_id) FROM members),
--    'qa',(SELECT count(*) FROM scope WHERE reason='certification'),
--    'suppressed',(SELECT count(*) FROM members a JOIN public.club_join_deliveries d USING(club_id,member_user_id,admission_id)
--      JOIN public.notifications n ON n.id=d.notification_id WHERE n.data->>'join_suppression'='rapid_rejoin'),
--    'sessions',(SELECT jsonb_build_object('first',count(first_at),'second',count(second_at),
--      'd1',count(*) FILTER(WHERE d1 AND confirmed_at<=now()-interval '2 days'),'n1',count(*) FILTER(WHERE confirmed_at<=now()-interval '2 days'),
--      'd7',count(*) FILTER(WHERE d7 AND confirmed_at<=now()-interval '8 days'),'n7',count(*) FILTER(WHERE confirmed_at<=now()-interval '8 days'),
--      'd30',count(*) FILTER(WHERE d30 AND confirmed_at<=now()-interval '31 days'),'n30',count(*) FILTER(WHERE confirmed_at<=now()-interval '31 days')) FROM sessions),
--    'missing',COALESCE((SELECT jsonb_agg(m) FROM missed m),'[]'::jsonb),
--    'campaigns',COALESCE((SELECT jsonb_agg(f) FROM campaign_results f),'[]'::jsonb))
--  INTO result;
--  RETURN result;
-- END $function$;
-- COMMIT;
