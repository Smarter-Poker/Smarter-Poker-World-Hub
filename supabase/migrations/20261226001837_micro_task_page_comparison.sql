-- 20261226001837_micro_task_page_comparison.sql
-- TIER: 2 (one new read-only function). AFFECTS: public.fn_micro_task_page_comparison (new).
--
-- WHY: the Club Arena Micro Tasks page was replaced on December 25, 2026 at 5:47 PM
--   Chicago. fn_micro_task_funnel only counts windows that end today, so the old page
--   and the new one could not be read side by side.
--
-- HOW: the same counts as fn_micro_task_funnel (20261225184200), over two periods of
--   the same number of whole Chicago days: before the change day, and after it. The
--   change day holds both pages and today is not over, so neither is counted. Page
--   opens are stored one row a day, so a day is the smallest honest unit here.
--   It returns counts only, never a player id.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $new$
BEGIN
  IF to_regprocedure('public.fn_micro_task_page_comparison(date,integer)') IS NOT NULL THEN
    RAISE EXCEPTION 'fn_micro_task_page_comparison already exists';
  END IF;
END
$new$;

CREATE FUNCTION public.fn_micro_task_page_comparison(p_changed_on date, p_max_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
WITH size AS (
  SELECT least(greatest(coalesce(p_max_days, 30), 1), 90, greatest((now() AT TIME ZONE 'America/Chicago')::date - p_changed_on - 1, 0)) AS days
), periods AS (
  SELECT 'before' AS period, p_changed_on - days AS first_day, p_changed_on - 1 AS last_day FROM size WHERE days > 0
  UNION ALL
  SELECT 'after', p_changed_on + 1, p_changed_on + days FROM size WHERE days > 0
), spans AS (
  SELECT p.*, (p.first_day::timestamp AT TIME ZONE 'America/Chicago') AS since,
         ((p.last_day + 1)::timestamp AT TIME ZONE 'America/Chicago') AS until
    FROM periods p
), steps AS (
  -- Our own survey is kept apart: no partner pays for it.
  SELECT s.period, 'partner' AS source, 'started' AS step, a.user_id
    FROM spans s JOIN public.offerwall_user_activity a ON a.created_at >= s.since AND a.created_at < s.until
   WHERE a.event IN ('start', 'click') AND a.provider NOT IN ('smarter', 'smarterpoker')
  UNION ALL
  SELECT s.period, 'survey', 'started', t.user_id
    FROM spans s JOIN public.player_profile_survey_attempts t ON t.started_at >= s.since AND t.started_at < s.until
  UNION ALL
  SELECT s.period, 'partner', 'finished', l.user_id
    FROM spans s JOIN public.offerwall_ledger l ON l.created_at >= s.since AND l.created_at < s.until
   WHERE l.kind IN ('credit', 'screenout')
     AND l.status IN ('credited', 'held', 'reversed', 'already_reversed', 'below_one_diamond', 'daily_cap', 'screened_out')
  UNION ALL
  SELECT s.period, 'survey', 'finished', t.user_id
    FROM spans s JOIN public.player_profile_survey_attempts t ON t.completed_at >= s.since AND t.completed_at < s.until
  UNION ALL
  SELECT s.period, 'partner', 'paid', l.user_id
    FROM spans s JOIN public.offerwall_ledger l ON l.created_at >= s.since AND l.created_at < s.until
   WHERE l.kind = 'credit' AND l.status = 'credited' AND l.diamonds > 0
  UNION ALL
  -- By player, which is how the journal is indexed.
  SELECT s.period, 'survey', 'paid', t.user_id
    FROM (SELECT DISTINCT user_id FROM public.player_profile_survey_attempts) p
    CROSS JOIN spans s
    JOIN public.diamond_transactions t ON t.user_id = p.user_id AND t.created_at >= s.since AND t.created_at < s.until
   WHERE t.transaction_type = 'player_profile_survey' AND t.amount > 0
), counts AS (
  SELECT period, source, step, count(DISTINCT user_id) AS players
    FROM steps
   WHERE user_id IS NOT NULL AND NOT public.fn_ca_is_fixture_account(user_id)
   GROUP BY period, source, step
), opens AS (
  SELECT s.period, t.offer, count(DISTINCT t.user_id) AS players
    FROM spans s JOIN smarter_private.club_promo_offer_taps t ON t.day BETWEEN s.first_day AND s.last_day
   WHERE t.offer IN ('page', 'micro_task') AND NOT public.fn_ca_is_fixture_account(t.user_id)
   GROUP BY s.period, t.offer
)
SELECT jsonb_build_object(
  'days', (SELECT days FROM size),
  'changed_on', p_changed_on,
  'opened_promotions_tracked_since', (SELECT min(day) FROM smarter_private.club_promo_offer_taps WHERE offer = 'page'),
  'opened_task_tracked_since', (SELECT min(day) FROM smarter_private.club_promo_offer_taps WHERE offer = 'micro_task'),
  'periods', (SELECT coalesce(jsonb_object_agg(s.period, jsonb_build_object(
      'first_day', s.first_day,
      'last_day', s.last_day,
      'opened_promotions', coalesce((SELECT o.players FROM opens o WHERE o.period = s.period AND o.offer = 'page'), 0),
      'opened_task', coalesce((SELECT o.players FROM opens o WHERE o.period = s.period AND o.offer = 'micro_task'), 0),
      'partner', (SELECT jsonb_object_agg(k.step, coalesce(c.players, 0)) FROM (VALUES ('started'), ('finished'), ('paid')) k(step)
                    LEFT JOIN counts c ON c.period = s.period AND c.source = 'partner' AND c.step = k.step),
      'survey', (SELECT jsonb_object_agg(k.step, coalesce(c.players, 0)) FROM (VALUES ('started'), ('finished'), ('paid')) k(step)
                   LEFT JOIN counts c ON c.period = s.period AND c.source = 'survey' AND c.step = k.step)
    )), '{}'::jsonb) FROM spans s)
)
$function$;

REVOKE ALL ON FUNCTION public.fn_micro_task_page_comparison(date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_micro_task_page_comparison(date, integer) TO service_role;

-- Nothing is committed unless it holds.
DO $check$
DECLARE v jsonb;
BEGIN
  IF has_function_privilege('authenticated', 'public.fn_micro_task_page_comparison(date,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_micro_task_page_comparison(date,integer)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.fn_micro_task_page_comparison(date,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'fn_micro_task_page_comparison access is wrong';
  END IF;
  -- A change day a week ago has both periods, six whole days each.
  v := public.fn_micro_task_page_comparison((now() AT TIME ZONE 'America/Chicago')::date - 7, 30);
  IF v ->> 'days' IS DISTINCT FROM '6'
     OR (v #>> '{periods,before,last_day}')::date - (v #>> '{periods,before,first_day}')::date IS DISTINCT FROM 5
     OR (v #>> '{periods,after,last_day}')::date - (v #>> '{periods,after,first_day}')::date IS DISTINCT FROM 5
     OR jsonb_typeof(v #> '{periods,after,partner,paid}') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'fn_micro_task_page_comparison did not answer: %', v;
  END IF;
END
$check$;

COMMIT;

-- ROLLBACK: DROP FUNCTION IF EXISTS public.fn_micro_task_page_comparison(date, integer);
