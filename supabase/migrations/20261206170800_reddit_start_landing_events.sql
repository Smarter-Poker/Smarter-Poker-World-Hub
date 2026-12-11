-- 20261206170800_reddit_start_landing_events.sql
-- TIER:        2
-- AUTHOR:      cursor agent
-- AFFECTS:     new table public.reddit_start_events, view public.reddit_start_daily_funnel, RLS
-- IRREVERSIBLE: no
--
-- WHY:
--   Reddit ad clicks were landing on the home page and leaving before signup.
--   /start needs a first-party count of arrivals, quiz answers, and signups
--   because Vercel Web Analytics is not enabled. The row is insert-only.
--   Visitors cannot read it back.
--
-- HOW:
--   Create the event table, grant insert on the data columns to anon and
--   authenticated, enable RLS with an insert policy and no select policy,
--   and add a daily funnel view that only the database owner can read.
--
-- ROLLBACK:
--   DROP VIEW IF EXISTS public.reddit_start_daily_funnel;
--   DROP TABLE IF EXISTS public.reddit_start_events;

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.reddit_start_events') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.reddit_start_events already exists';
  END IF;
END $$;

CREATE TABLE public.reddit_start_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  session_key text NOT NULL,
  event text NOT NULL,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  has_rdt_cid boolean NOT NULL DEFAULT false,
  ua_family text NOT NULL,
  in_app boolean NOT NULL,
  CONSTRAINT reddit_start_events_session_key_chk CHECK (session_key ~ '^[a-f0-9]{16,32}$'),
  CONSTRAINT reddit_start_events_event_chk CHECK (event IN ('landing_view', 'quiz_answered', 'signup_started', 'signup_completed')),
  CONSTRAINT reddit_start_events_ua_chk CHECK (ua_family IN ('ios', 'android', 'desktop', 'other')),
  CONSTRAINT reddit_start_events_utm_source_chk CHECK (utm_source IS NULL OR utm_source ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  CONSTRAINT reddit_start_events_utm_medium_chk CHECK (utm_medium IS NULL OR utm_medium ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  CONSTRAINT reddit_start_events_utm_campaign_chk CHECK (utm_campaign IS NULL OR utm_campaign ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  CONSTRAINT reddit_start_events_utm_content_chk CHECK (utm_content IS NULL OR utm_content ~ '^[a-z0-9][a-z0-9._-]{0,63}$')
);

COMMENT ON TABLE public.reddit_start_events IS
  'Insert-only /start funnel events. No click id value, email, or IP is stored.';

CREATE INDEX reddit_start_events_created_at_idx
  ON public.reddit_start_events (created_at DESC);

CREATE INDEX reddit_start_events_session_event_idx
  ON public.reddit_start_events (session_key, event);

ALTER TABLE public.reddit_start_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY reddit_start_events_insert
  ON public.reddit_start_events
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    session_key ~ '^[a-f0-9]{16,32}$'
    AND event IN ('landing_view', 'quiz_answered', 'signup_started', 'signup_completed')
    AND ua_family IN ('ios', 'android', 'desktop', 'other')
    AND (utm_source IS NULL OR utm_source ~ '^[a-z0-9][a-z0-9._-]{0,63}$')
    AND (utm_medium IS NULL OR utm_medium ~ '^[a-z0-9][a-z0-9._-]{0,63}$')
    AND (utm_campaign IS NULL OR utm_campaign ~ '^[a-z0-9][a-z0-9._-]{0,63}$')
    AND (utm_content IS NULL OR utm_content ~ '^[a-z0-9][a-z0-9._-]{0,63}$')
  );

REVOKE ALL ON TABLE public.reddit_start_events FROM PUBLIC, anon, authenticated;
GRANT INSERT (
  session_key, event, utm_source, utm_medium, utm_campaign, utm_content, has_rdt_cid, ua_family, in_app
) ON TABLE public.reddit_start_events TO anon, authenticated;

CREATE VIEW public.reddit_start_daily_funnel
WITH (security_invoker = true) AS
SELECT
  (created_at AT TIME ZONE 'America/Chicago')::date AS day_ct,
  count(*) FILTER (WHERE event = 'landing_view') AS arrivals,
  count(DISTINCT session_key) FILTER (WHERE event = 'landing_view') AS visitors,
  count(DISTINCT session_key) FILTER (WHERE event = 'quiz_answered') AS quiz_answered,
  count(DISTINCT session_key) FILTER (WHERE event = 'signup_started') AS signup_started,
  count(DISTINCT session_key) FILTER (WHERE event = 'signup_completed') AS signup_completed
FROM public.reddit_start_events
GROUP BY 1;

COMMENT ON VIEW public.reddit_start_daily_funnel IS
  'Daily /start funnel in America/Chicago. arrivals is the count of landing_view rows, the ad clicks that loaded the page. Reddit Ads Manager click totals are not stored here.';

REVOKE ALL ON public.reddit_start_daily_funnel FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.reddit_start_events TO service_role;
GRANT SELECT ON public.reddit_start_daily_funnel TO service_role;

INSERT INTO public.reddit_start_events (
  session_key, event, utm_source, utm_medium, utm_campaign, utm_content, has_rdt_cid, ua_family, in_app
) VALUES (
  'abc123abc123abcd', 'landing_view', 'reddit', 'paid', 'chips_traffic', 'qa', true, 'android', true
);

DELETE FROM public.reddit_start_events WHERE session_key = 'abc123abc123abcd';

DO $$
BEGIN
  IF to_regclass('public.reddit_start_events') IS NULL THEN
    RAISE EXCEPTION 'post-check failed: table missing';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.reddit_start_events'::regclass) THEN
    RAISE EXCEPTION 'post-check failed: row level security is off';
  END IF;
  IF NOT has_column_privilege('anon', 'public.reddit_start_events', 'session_key', 'INSERT')
     OR NOT has_column_privilege('anon', 'public.reddit_start_events', 'event', 'INSERT') THEN
    RAISE EXCEPTION 'post-check failed: anon cannot insert';
  END IF;
  IF has_column_privilege('anon', 'public.reddit_start_events', 'id', 'INSERT')
     OR has_column_privilege('anon', 'public.reddit_start_events', 'created_at', 'INSERT') THEN
    RAISE EXCEPTION 'post-check failed: anon can set id or created_at';
  END IF;
  IF has_table_privilege('anon', 'public.reddit_start_events', 'SELECT')
     OR has_table_privilege('anon', 'public.reddit_start_events', 'UPDATE')
     OR has_table_privilege('anon', 'public.reddit_start_events', 'DELETE') THEN
    RAISE EXCEPTION 'post-check failed: anon can read or change rows';
  END IF;
  IF has_table_privilege('authenticated', 'public.reddit_start_events', 'SELECT') THEN
    RAISE EXCEPTION 'post-check failed: authenticated can read rows';
  END IF;
  IF to_regclass('public.reddit_start_daily_funnel') IS NULL THEN
    RAISE EXCEPTION 'post-check failed: funnel view missing';
  END IF;
  IF has_table_privilege('anon', 'public.reddit_start_daily_funnel', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reddit_start_daily_funnel', 'SELECT') THEN
    RAISE EXCEPTION 'post-check failed: players can read the funnel view';
  END IF;
END $$;

COMMIT;
