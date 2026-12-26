-- 20261225184200_micro_task_funnel.sql
-- TIER: 2 (one read-only function). AFFECTS: public.fn_micro_task_funnel (new).
--
-- WHY: smarter_private.club_promo_offer_taps is not readable by service_role, so
--   the admin funnel is counted here. It returns counts and task names only,
--   never a player id.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 4. The Promotions to payment funnel -----------------------------------------
CREATE OR REPLACE FUNCTION public.fn_micro_task_funnel(p_days integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
WITH span AS (
  SELECT d.first_day, (d.first_day::timestamp AT TIME ZONE 'America/Chicago') AS since
    FROM (SELECT (now() AT TIME ZONE 'America/Chicago')::date - (least(greatest(coalesce(p_days, 7), 1), 90) - 1) AS first_day) d
), taps AS (
  SELECT t.offer, t.user_id, t.taps
    FROM smarter_private.club_promo_offer_taps t, span
   WHERE t.day >= span.first_day AND t.offer IN ('page', 'micro_task')
     AND NOT public.fn_ca_is_fixture_account(t.user_id)
), activity AS (
  -- One offer is stored both as "9155" and as "offerwallgg:9155".
  SELECT a.user_id, a.provider, a.event, a.diamonds, a.title, a.created_at,
         CASE WHEN starts_with(a.offer_id, a.provider || ':') THEN substr(a.offer_id, length(a.provider) + 2)
              ELSE a.offer_id END AS offer_id
    FROM public.offerwall_user_activity a
   WHERE a.provider NOT IN ('smarter', 'smarterpoker')
     AND NOT public.fn_ca_is_fixture_account(a.user_id)
), starts AS (
  SELECT a.user_id, a.provider, a.offer_id, a.title FROM activity a, span
   WHERE a.event IN ('start', 'click') AND a.created_at >= span.since
  UNION ALL
  SELECT s.user_id, 'smarterpoker', 'player-survey', 'Smarter.Poker Player Survey'
    FROM public.player_profile_survey_attempts s, span
   WHERE s.started_at >= span.since AND NOT public.fn_ca_is_fixture_account(s.user_id)
), finishes AS (
  SELECT l.user_id, l.provider, l.status, l.diamonds
    FROM public.offerwall_ledger l, span
   WHERE l.created_at >= span.since AND l.user_id IS NOT NULL
     AND l.kind IN ('credit', 'screenout')
     AND l.status IN ('credited', 'held', 'reversed', 'already_reversed', 'below_one_diamond', 'daily_cap', 'screened_out')
     AND NOT public.fn_ca_is_fixture_account(l.user_id)
  UNION ALL
  SELECT s.user_id, 'smarterpoker', CASE WHEN s.quality_passed THEN 'passed' ELSE 'failed_check' END, 0
    FROM public.player_profile_survey_attempts s, span
   WHERE s.completed_at >= span.since AND NOT public.fn_ca_is_fixture_account(s.user_id)
), paid AS (
  SELECT f.user_id, f.provider, f.diamonds FROM finishes f WHERE f.status = 'credited' AND f.diamonds > 0
  UNION ALL
  -- By player, which is how the journal is indexed.
  SELECT t.user_id, 'smarterpoker', t.amount
    FROM (SELECT DISTINCT s.user_id FROM public.player_profile_survey_attempts s) s
    CROSS JOIN span
    JOIN public.diamond_transactions t ON t.user_id = s.user_id
   WHERE t.transaction_type = 'player_profile_survey' AND t.amount > 0 AND t.created_at >= span.since
     AND NOT public.fn_ca_is_fixture_account(t.user_id)
), partners AS (
  SELECT p.provider,
         (SELECT count(DISTINCT s.user_id) FROM starts s WHERE s.provider = p.provider) AS started,
         (SELECT count(DISTINCT f.user_id) FROM finishes f WHERE f.provider = p.provider) AS finished,
         (SELECT count(DISTINCT x.user_id) FROM paid x WHERE x.provider = p.provider) AS paid,
         (SELECT coalesce(sum(x.diamonds), 0) FROM paid x WHERE x.provider = p.provider) AS diamonds
    FROM (SELECT provider FROM starts UNION SELECT provider FROM finishes UNION SELECT provider FROM paid) p
), tasks AS (
  SELECT s.provider, s.offer_id, max(s.title) AS title, count(DISTINCT s.user_id) AS started
    FROM starts s GROUP BY s.provider, s.offer_id
), task_rows AS (
  SELECT t.provider, t.offer_id, t.started,
         coalesce(o.title, t.title, t.offer_id) AS title,
         CASE WHEN t.provider = 'smarterpoker'
              THEN (SELECT count(DISTINCT x.user_id) FROM paid x WHERE x.provider = 'smarterpoker')
              ELSE (SELECT count(DISTINCT a.user_id) FROM activity a, span
                     WHERE a.provider = t.provider AND a.offer_id = t.offer_id AND a.event = 'credit'
                       AND a.diamonds > 0 AND a.created_at >= span.since) END AS paid,
         CASE WHEN t.provider = 'smarterpoker'
              THEN EXISTS (SELECT 1 FROM public.player_profile_survey_attempts s WHERE s.paid)
              ELSE EXISTS (SELECT 1 FROM public.offerwall_user_activity a
                     WHERE a.provider = t.provider AND a.offer_id IN (t.offer_id, t.provider || ':' || t.offer_id)
                       AND a.event = 'credit' AND a.diamonds > 0)
                OR EXISTS (SELECT 1 FROM public.offerwall_ledger l
                     WHERE l.provider = t.provider AND l.raw_payload ->> 'offerId' = t.offer_id AND l.status = 'held') END AS ever_paid
    FROM tasks t
    LEFT JOIN public.micro_task_offers o ON o.id = t.provider || ':' || t.offer_id
)
SELECT jsonb_build_object(
  'days', least(greatest(coalesce(p_days, 7), 1), 90),
  'since', (SELECT first_day FROM span),
  'opened_promotions', (SELECT count(DISTINCT user_id) FROM taps WHERE offer = 'page'),
  'opened_task', (SELECT count(DISTINCT user_id) FROM taps WHERE offer = 'micro_task'),
  'opened_task_tracked_since', (SELECT min(day) FROM smarter_private.club_promo_offer_taps WHERE offer = 'micro_task'),
  'started', (SELECT count(DISTINCT user_id) FROM starts),
  'finished', (SELECT count(DISTINCT user_id) FROM finishes),
  'screened_out', (SELECT count(DISTINCT user_id) FROM finishes WHERE status = 'screened_out'),
  'held', (SELECT count(DISTINCT user_id) FROM finishes WHERE status = 'held'),
  'paid', (SELECT count(DISTINCT user_id) FROM paid),
  'diamonds_paid', (SELECT coalesce(sum(diamonds), 0) FROM paid),
  'partners', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.started DESC, p.provider), '[]'::jsonb) FROM partners p),
  'top_tasks', (SELECT coalesce(jsonb_agg(to_jsonb(t) - 'ever_paid' ORDER BY t.started DESC, t.title), '[]'::jsonb)
                  FROM (SELECT * FROM task_rows ORDER BY started DESC, title LIMIT 15) t),
  'never_paid_count', (SELECT count(*) FROM task_rows WHERE NOT ever_paid),
  'never_paid', (SELECT coalesce(jsonb_agg(to_jsonb(t) - 'ever_paid' ORDER BY t.started DESC, t.title), '[]'::jsonb)
                   FROM (SELECT * FROM task_rows WHERE NOT ever_paid ORDER BY started DESC, title LIMIT 50) t)
)
$function$;

REVOKE ALL ON FUNCTION public.fn_micro_task_funnel(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_micro_task_funnel(integer) TO service_role;

-- Nothing is committed unless it holds.
DO $check$
DECLARE v jsonb;
BEGIN
  IF has_function_privilege('authenticated', 'public.fn_micro_task_funnel(integer)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.fn_micro_task_funnel(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'fn_micro_task_funnel access is wrong';
  END IF;
  v := public.fn_micro_task_funnel(7);
  IF v ->> 'days' IS DISTINCT FROM '7' OR jsonb_typeof(v -> 'partners') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'fn_micro_task_funnel did not answer: %', v;
  END IF;
END
$check$;

COMMIT;

-- ROLLBACK: DROP FUNCTION IF EXISTS public.fn_micro_task_funnel(integer);
