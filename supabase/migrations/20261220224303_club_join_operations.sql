-- Tier 2. Seven-day operator report. Distinguish admission, queue acceptance,
-- device evidence, and explicit interaction. No endpoints, tokens or contacts.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regprocedure('public.record_club_join_interaction(uuid,uuid[],text)') IS NULL
 OR to_regprocedure('public.club_join_card_context(uuid,uuid[])') IS NULL
 OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='club_join_operations')
 THEN RAISE EXCEPTION 'unexpected operator reporting contract'; END IF;
END $pre$;
CREATE FUNCTION public.club_join_operations()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog SET statement_timeout='4s' AS $body$
 WITH events AS MATERIALIZED (
   SELECT a.*,coalesce(m.hands_played,0)>0 AND a.closed_at IS NULL AS played
   FROM public.club_join_admissions a
   LEFT JOIN public.club_members m ON m.club_id=a.club_id AND m.user_id=a.member_user_id
   WHERE a.confirmed_at>=now()-interval '7 days' AND a.reason<>'certification'
 ), receipts AS MATERIALIZED (
   SELECT d.*,a.confirmed_at,a.closed_at,a.reason FROM events a
   JOIN public.club_join_deliveries d USING (club_id,member_user_id,admission_id)
 ), devices AS MATERIALIZED (
   SELECT d.notification_id,r.received_at,r.displayed_at,
     extract(epoch FROM r.displayed_at-d.confirmed_at)*1000 AS elapsed,
     coalesce(s.transport,'unknown') AS transport,coalesce(s.platform,'unknown') AS platform
   FROM receipts d JOIN smarter_private.push_device_receipts r
     ON r.push_outbox_id=d.notification_id AND r.recipient_user_id=d.recipient_user_id
   LEFT JOIN public.push_subscriptions s ON s.id=r.subscription_id AND s.user_id=d.recipient_user_id
 ), channels AS (
   SELECT transport,platform,count(*) AS issued,count(received_at) AS received,count(displayed_at) AS displayed,
     round(percentile_cont(0.5) WITHIN GROUP (ORDER BY elapsed)) AS median_ms,
     round(percentile_cont(0.95) WITHIN GROUP (ORDER BY elapsed)) AS p95_ms,
     count(*) FILTER (WHERE elapsed<3000) AS under_three_seconds
   FROM devices GROUP BY transport,platform
 ), invites AS MATERIALIZED (
   SELECT t.*,a.status='joined' AS joined, a.status='joined' AND (t.first_hand_played OR m.hands_played>0) AS played
   FROM public.club_invite_ticket_queue t
   LEFT JOIN public.club_invite_attributions a ON a.club_id=t.club_id AND a.user_id=t.user_id
     AND a.code=t.invite_code AND a.inviter_id=t.inviter_id
   LEFT JOIN public.club_members m ON m.club_id=t.club_id AND m.user_id=t.user_id
   WHERE t.created_at>=now()-interval '7 days' AND NOT public.fn_ca_is_fixture_account(t.user_id)
 ), campaigns AS (
   SELECT CASE WHEN utm_source ~ '^[[:alnum:] _.-]{1,80}$' AND utm_source !~ '[0-9]{7}'
           THEN utm_source ELSE 'Invite Link' END AS source,
     CASE WHEN utm_campaign ~ '^[[:alnum:] _.-]{1,80}$' AND utm_campaign !~ '[0-9]{7}'
           THEN utm_campaign ELSE '' END AS campaign,
     count(*) AS signups,count(*) FILTER (WHERE joined) AS joins,count(*) FILTER (WHERE played) AS games
   FROM invites GROUP BY 1,2 ORDER BY signups DESC,1,2 LIMIT 25
 ), recent AS (
   SELECT * FROM receipts ORDER BY (state='failed') DESC,created_at DESC,notification_id LIMIT 40
 ), timeline AS (
   SELECT d.notification_id AS id,d.state,d.attempts,d.recipient_role,d.reason,d.confirmed_at,d.queued_at,
     d.closed_at,d.opened_at,d.dismissed_at,d.welcome_sent_at,
     coalesce(nullif(p.alias,''),p.username) AS player,coalesce(nullif(v.alias,''),v.username) AS recipient,c.name AS club,
     n.data->>'join_suppression' AS suppression,n.data->>'join_dismissed'='true' AS dismissed,
     o.status AS push,o.sent_at,e.status AS email,r.received_at,r.displayed_at
   FROM recent d
   LEFT JOIN public.clubs c ON c.id=d.club_id
   LEFT JOIN public.profiles p ON p.id=d.member_user_id
   LEFT JOIN public.profiles v ON v.id=d.recipient_user_id
   LEFT JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id
   LEFT JOIN public.push_outbox o ON o.id=d.notification_id AND o.recipient_user_id=d.recipient_user_id
   LEFT JOIN public.club_join_email_receipts e ON e.notification_id=d.notification_id AND e.recipient_id=d.recipient_user_id
   LEFT JOIN (SELECT notification_id,min(received_at) AS received_at,min(displayed_at) AS displayed_at
     FROM devices GROUP BY notification_id) r ON r.notification_id=d.notification_id
 )
 SELECT jsonb_build_object(
   'active',(SELECT count(*) FROM events WHERE closed_at IS NULL),
   'played',(SELECT count(*) FROM events WHERE played),
   'welcomed',(SELECT count(welcome_sent_at) FROM receipts),
   'welcomeSeconds',(SELECT round(avg(extract(epoch FROM welcome_sent_at-confirmed_at))) FROM receipts),
   'tickets',(SELECT count(*) FROM invites WHERE joined AND ticket_status='pending' AND offer_type IS DISTINCT FROM 'chips25'
      AND coalesce(auto_payout_status,'') NOT IN ('auto_issued','expired')),
   'bonuses',(SELECT count(*) FROM public.club_invite_chip_offers b WHERE b.status='pending'
     AND EXISTS(SELECT FROM events a WHERE a.member_user_id=b.user_id AND a.club_id=b.club_id AND a.closed_at IS NULL)),
   'channels',coalesce((SELECT jsonb_agg(ch ORDER BY transport,platform) FROM channels ch),'[]'::jsonb),
   'campaigns',coalesce((SELECT jsonb_agg(ca ORDER BY signups DESC,source,campaign) FROM campaigns ca),'[]'::jsonb),
   'timeline',coalesce((SELECT jsonb_agg(t ORDER BY (state='failed') DESC,confirmed_at DESC,id) FROM timeline t),'[]'::jsonb)
 );
$body$;
REVOKE ALL ON FUNCTION public.club_join_operations() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.club_join_operations() TO service_role;
DO $post$
BEGIN
 IF has_function_privilege('authenticated','public.club_join_operations()','EXECUTE')
 OR has_function_privilege('anon','public.club_join_operations()','EXECUTE')
 OR NOT has_function_privilege('service_role','public.club_join_operations()','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected operations access'; END IF;
END $post$;
COMMIT;
-- ROLLBACK
-- BEGIN;
-- DROP FUNCTION public.club_join_operations();
-- COMMIT;
