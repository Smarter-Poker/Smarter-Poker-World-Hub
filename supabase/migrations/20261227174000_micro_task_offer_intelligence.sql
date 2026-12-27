-- =======================================================================
-- 20261227174000_micro_task_offer_intelligence.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      offer-intelligence
-- AFFECTS:     public.offerwall_user_activity, public.fn_micro_task_offer_funnel
-- IRREVERSIBLE: no
--
-- WHY:
--   Per-offer conversion needs a view event. The page funnel already counts
--   promotions, starts and payments; it does not count views per offer.
--
-- HOW:
--   - Admit event view on offerwall_user_activity.
--   - Add read-only fn_micro_task_offer_funnel for distinct-player
--     view, click, start and credit per offer.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_user_activity') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_user_activity is missing';
  END IF;
  IF to_regprocedure('public.fn_micro_task_offer_funnel(integer)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.fn_micro_task_offer_funnel already exists';
  END IF;
END
$pre$;

ALTER TABLE public.offerwall_user_activity
  DROP CONSTRAINT IF EXISTS offerwall_user_activity_event_check;

ALTER TABLE public.offerwall_user_activity
  ADD CONSTRAINT offerwall_user_activity_event_check
  CHECK (event = ANY (ARRAY[
    'view'::text,
    'start'::text,
    'click'::text,
    'credit'::text,
    'completion'::text,
    'reversal'::text,
    'screened_out'::text,
    'payout'::text,
    'missing_claim'::text
  ]));

CREATE FUNCTION public.fn_micro_task_offer_funnel(p_days integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
WITH span AS (
  SELECT (now() AT TIME ZONE 'America/Chicago')::date
           - (least(greatest(coalesce(p_days, 7), 1), 90) - 1) AS first_day
), bounds AS (
  SELECT first_day, (first_day::timestamp AT TIME ZONE 'America/Chicago') AS since FROM span
), activity AS (
  SELECT a.user_id, a.provider, a.event, a.diamonds, a.title, a.created_at,
         CASE WHEN starts_with(a.offer_id, a.provider || ':') THEN substr(a.offer_id, length(a.provider) + 2)
              ELSE a.offer_id END AS offer_id
    FROM public.offerwall_user_activity a, bounds
   WHERE a.created_at >= bounds.since
     AND a.provider NOT IN ('smarter', 'smarterpoker')
     AND NOT public.fn_ca_is_fixture_account(a.user_id)
), offers AS (
  SELECT provider, offer_id, max(title) AS title,
         count(DISTINCT user_id) FILTER (WHERE event = 'view') AS viewed,
         count(DISTINCT user_id) FILTER (WHERE event = 'click') AS clicked,
         count(DISTINCT user_id) FILTER (WHERE event IN ('start', 'click')) AS started,
         count(DISTINCT user_id) FILTER (WHERE event IN ('credit', 'completion', 'payout') AND diamonds > 0) AS credited
    FROM activity
   GROUP BY provider, offer_id
)
SELECT jsonb_build_object(
  'days', least(greatest(coalesce(p_days, 7), 1), 90),
  'since', (SELECT first_day FROM bounds),
  'offers', (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.started DESC, o.viewed DESC, o.title), '[]'::jsonb)
               FROM (SELECT * FROM offers ORDER BY started DESC, viewed DESC, title LIMIT 100) o)
)
$function$;

REVOKE ALL ON FUNCTION public.fn_micro_task_offer_funnel(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_micro_task_offer_funnel(integer) TO service_role;

DO $post$
DECLARE
  v_condef text;
  v jsonb;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO v_condef
    FROM pg_constraint
   WHERE conrelid = 'public.offerwall_user_activity'::regclass
     AND conname = 'offerwall_user_activity_event_check';
  IF coalesce(v_condef, '') NOT LIKE '%view%' THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_user_activity_event_check does not allow view';
  END IF;
  IF has_function_privilege('authenticated', 'public.fn_micro_task_offer_funnel(integer)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.fn_micro_task_offer_funnel(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: fn_micro_task_offer_funnel access is wrong';
  END IF;
  v := public.fn_micro_task_offer_funnel(7);
  IF v ->> 'days' IS DISTINCT FROM '7' OR jsonb_typeof(v -> 'offers') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'post-apply failed: fn_micro_task_offer_funnel did not answer: %', v;
  END IF;
END
$post$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ROLLBACK:
-- DROP FUNCTION IF EXISTS public.fn_micro_task_offer_funnel(integer);
-- ALTER TABLE public.offerwall_user_activity DROP CONSTRAINT IF EXISTS offerwall_user_activity_event_check;
-- ALTER TABLE public.offerwall_user_activity ADD CONSTRAINT offerwall_user_activity_event_check
--   CHECK (event = ANY (ARRAY['start','click','credit','completion','reversal','screened_out','payout','missing_claim']));
