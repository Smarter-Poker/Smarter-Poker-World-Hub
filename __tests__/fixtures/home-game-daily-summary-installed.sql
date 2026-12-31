-- public.hg_daily_summary as production runs it (read 2026-12-31), pinned by md5
-- in home-game-host-figures-postgres.test.mjs, and the columns it reads from
-- relations the host loop fixture does not carry. Do not edit by hand.
CREATE TABLE public.hg_terms_acceptance(user_id uuid NOT NULL, kind text NOT NULL, version integer NOT NULL, accepted_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, kind, version));
CREATE TABLE public.hg_alert_log(notification_id uuid, group_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.push_outbox(id uuid DEFAULT gen_random_uuid(), related_entity_id uuid, status text);
CREATE TABLE public.hg_alert_emails(created_at timestamptz, sent_at timestamptz, status text);
CREATE TABLE public.hg_help(created_at timestamptz, resolved_at timestamptz);
CREATE TABLE public.operational_alert_events(source text, status text, investigation_status text);
CREATE OR REPLACE FUNCTION public.hg_daily_summary(p_day date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 WITH w AS (SELECT p_day::timestamp AT TIME ZONE 'America/Chicago' AS lo,(p_day+1)::timestamp AT TIME ZONE 'America/Chicago' AS hi)
 SELECT jsonb_build_object('day',p_day,
  'newGroups',(SELECT count(*) FROM public.commander_home_groups g WHERE g.created_at>=w.lo AND g.created_at<w.hi AND NOT smarter_private.hg_is_fixture_group(g.id)),
  'gamesRun',(SELECT count(*) FROM public.commander_home_games e WHERE e.scheduled_date=p_day AND e.status IN ('in_progress','completed')),
  'seatsFilled',(SELECT count(*) FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON e.id=s.seat_event_id
     WHERE e.scheduled_date=p_day AND e.status IN ('in_progress','completed') AND (s.status IN ('reserved','seated') OR s.seated_at IS NOT NULL)),
  'alertsCreated',(SELECT count(*) FROM public.hg_alert_log l WHERE l.created_at>=w.lo AND l.created_at<w.hi AND NOT smarter_private.hg_is_fixture_group(l.group_id)),
  'failedAlerts',(SELECT count(DISTINCT o.id) FROM public.hg_alert_log l JOIN public.push_outbox o ON o.related_entity_id=l.notification_id
     WHERE l.created_at>=w.lo AND l.created_at<w.hi AND o.status='failed')
    +(SELECT count(*) FROM public.hg_alert_emails e WHERE e.created_at>=w.lo AND e.created_at<w.hi AND e.status='failed'),
  'emailsSent',(SELECT count(*) FROM public.hg_alert_emails e WHERE e.sent_at>=w.lo AND e.sent_at<w.hi),
  'cappedPushes',(SELECT count(*) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
     WHERE l.created_at>=w.lo AND l.created_at<w.hi AND n.data->>'hg_capped'='true'),
  'newSupport',(SELECT count(*) FROM public.hg_help h WHERE h.created_at>=w.lo AND h.created_at<w.hi),
  'openSupport',(SELECT count(*) FROM public.hg_help h WHERE h.resolved_at IS NULL),
  'openOpsAlerts',(SELECT count(*) FROM public.operational_alert_events a WHERE a.source='home-games-ops'
     AND a.status='firing' AND a.investigation_status IN ('new','investigating')))
 FROM w
$function$;
REVOKE ALL ON FUNCTION public.hg_daily_summary(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hg_daily_summary(date) TO service_role;
