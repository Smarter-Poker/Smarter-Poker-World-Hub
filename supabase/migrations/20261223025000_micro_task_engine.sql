-- =======================================================================
-- 20261223025000_micro_task_engine.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      micro task engine
-- AFFECTS:     public.micro_task_providers, public.micro_task_offers,
--              public.micro_task_sync_log
-- IRREVERSIBLE: no
--
-- WHY:
--   Earn Diamonds needs a stored catalog that a daily sync can refresh from
--   every partner. These tables hold provider health, gated offers, and the
--   sync log. Players do not read them directly.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.micro_task_providers (
  id text PRIMARY KEY,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  adapter text NOT NULL,
  health text NOT NULL DEFAULT 'unknown',
  last_error text,
  last_sync_at timestamptz,
  last_raw_count integer NOT NULL DEFAULT 0,
  last_gated_count integer NOT NULL DEFAULT 0,
  kept_last_good boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.micro_task_offers (
  id text PRIMARY KEY,
  provider text NOT NULL,
  offer_id text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'other',
  devices text[] NOT NULL DEFAULT '{}',
  geo text[] NOT NULL DEFAULT '{}',
  payout_usd numeric,
  payout_diamonds integer NOT NULL,
  estimated_minutes numeric,
  claimed_minutes numeric,
  requirements text NOT NULL DEFAULT '',
  tracking_url text NOT NULL,
  hero_image text NOT NULL DEFAULT '',
  rating numeric,
  conversion numeric,
  status text NOT NULL DEFAULT 'probation'
    CHECK (status IN ('probation', 'live', 'featured', 'hidden', 'expired')),
  featured boolean NOT NULL DEFAULT false,
  probation boolean NOT NULL DEFAULT true,
  hidden_reason text,
  measured_success_rate numeric,
  measured_screenout_rate numeric,
  measured_median_minutes numeric,
  diamonds_per_minute numeric,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.micro_task_sync_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  kind text NOT NULL DEFAULT 'daily',
  status text NOT NULL DEFAULT 'ok',
  before_gate integer NOT NULL DEFAULT 0,
  after_gate integer NOT NULL DEFAULT 0,
  expired_count integer NOT NULL DEFAULT 0,
  provider_counts jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text
);

ALTER TABLE public.micro_task_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.micro_task_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.micro_task_sync_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.micro_task_providers FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.micro_task_offers FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.micro_task_sync_log FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON public.micro_task_providers TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.micro_task_offers TO service_role;
GRANT SELECT, INSERT ON public.micro_task_sync_log TO service_role;

DO $post$
BEGIN
  IF to_regclass('public.micro_task_providers') IS NULL
     OR to_regclass('public.micro_task_offers') IS NULL
     OR to_regclass('public.micro_task_sync_log') IS NULL THEN
    RAISE EXCEPTION 'post-apply failed: micro task engine tables missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.micro_task_offers'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: micro_task_offers row level security is off';
  END IF;
END
$post$;

COMMIT;
