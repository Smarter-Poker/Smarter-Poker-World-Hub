-- 20261206181000_reddit_welcome_grants.sql
-- TIER:        2
-- AUTHOR:      antigravity agent
-- AFFECTS:     new table public.reddit_welcome_grants, indexes, RLS
-- IRREVERSIBLE: no
--
-- WHY:
--   Reddit-only /start signups receive an idempotent server-side welcome bonus
--   (30 Days VIP, 500 Diamonds, 25 Chips). This table records every grant and
--   withhold decision with user_id uniqueness, normalized-email uniqueness for
--   granted/pending rows, and IP/device fingerprint indexes for rate limiting.
--
-- HOW:
--   Create public.reddit_welcome_grants with strict constraints, enable RLS,
--   revoke all privileges from PUBLIC, anon, authenticated, and service_role,
--   and grant only SELECT, INSERT, UPDATE to service_role.
--
-- ROLLBACK:
--   DROP TABLE IF EXISTS public.reddit_welcome_grants;

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.reddit_welcome_grants') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.reddit_welcome_grants already exists';
  END IF;
END $$;

CREATE TABLE public.reddit_welcome_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  normalized_email_hash text NOT NULL,
  ip_hash text,
  device_fingerprint_hash text,
  status text NOT NULL DEFAULT 'pending',
  vip_days integer NOT NULL DEFAULT 0,
  vip_expires_at timestamptz,
  diamonds_awarded integer NOT NULL DEFAULT 0,
  chips_awarded numeric(12, 2) NOT NULL DEFAULT 0,
  diamond_op_id text,
  chip_op_id uuid,
  chip_transaction_id uuid,
  club_id uuid,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  rdt_cid text,
  landing_path text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  granted_at timestamptz,
  CONSTRAINT reddit_welcome_grants_email_hash_chk CHECK (normalized_email_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT reddit_welcome_grants_ip_hash_chk CHECK (ip_hash IS NULL OR ip_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT reddit_welcome_grants_device_hash_chk CHECK (device_fingerprint_hash IS NULL OR device_fingerprint_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT reddit_welcome_grants_status_chk CHECK (
    status IN (
      'pending',
      'granted',
      'withheld_disposable',
      'withheld_duplicate_email',
      'withheld_rate_limit_ip',
      'withheld_rate_limit_device',
      'withheld_ineligible',
      'failed'
    )
  ),
  CONSTRAINT reddit_welcome_grants_vip_days_chk CHECK (vip_days >= 0 AND vip_days <= 30),
  CONSTRAINT reddit_welcome_grants_diamonds_chk CHECK (diamonds_awarded >= 0 AND diamonds_awarded <= 500),
  CONSTRAINT reddit_welcome_grants_chips_chk CHECK (chips_awarded >= 0 AND chips_awarded <= 25)
);

COMMENT ON TABLE public.reddit_welcome_grants IS
  'Server-only audit and idempotency ledger for the Reddit /start welcome bonus (30 Days VIP, 500 Diamonds, 25 Chips).';

CREATE UNIQUE INDEX reddit_welcome_grants_email_active_uidx
  ON public.reddit_welcome_grants (normalized_email_hash)
  WHERE status IN ('pending', 'granted');

CREATE INDEX reddit_welcome_grants_ip_recent_idx
  ON public.reddit_welcome_grants (ip_hash, created_at DESC)
  WHERE status IN ('pending', 'granted') AND ip_hash IS NOT NULL;

CREATE INDEX reddit_welcome_grants_device_recent_idx
  ON public.reddit_welcome_grants (device_fingerprint_hash, created_at DESC)
  WHERE status IN ('pending', 'granted') AND device_fingerprint_hash IS NOT NULL;

CREATE INDEX reddit_welcome_grants_created_at_idx
  ON public.reddit_welcome_grants (created_at DESC);

ALTER TABLE public.reddit_welcome_grants ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.reddit_welcome_grants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.reddit_welcome_grants TO service_role;

INSERT INTO public.reddit_welcome_grants (
  user_id, normalized_email_hash, status, utm_source, landing_path
) VALUES (
  '00000000-0000-4000-8000-000000003725',
  repeat('a', 64),
  'withheld_ineligible',
  'reddit',
  '/start'
);

DELETE FROM public.reddit_welcome_grants
 WHERE user_id = '00000000-0000-4000-8000-000000003725';

DO $$
BEGIN
  IF to_regclass('public.reddit_welcome_grants') IS NULL THEN
    RAISE EXCEPTION 'post-check failed: table missing';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.reddit_welcome_grants'::regclass) THEN
    RAISE EXCEPTION 'post-check failed: row level security is off';
  END IF;
  IF has_table_privilege('anon', 'public.reddit_welcome_grants', 'SELECT')
     OR has_table_privilege('anon', 'public.reddit_welcome_grants', 'INSERT')
     OR has_table_privilege('anon', 'public.reddit_welcome_grants', 'UPDATE')
     OR has_table_privilege('anon', 'public.reddit_welcome_grants', 'DELETE') THEN
    RAISE EXCEPTION 'post-check failed: anon has privileges on reddit_welcome_grants';
  END IF;
  IF has_table_privilege('authenticated', 'public.reddit_welcome_grants', 'SELECT')
     OR has_table_privilege('authenticated', 'public.reddit_welcome_grants', 'INSERT')
     OR has_table_privilege('authenticated', 'public.reddit_welcome_grants', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.reddit_welcome_grants', 'DELETE') THEN
    RAISE EXCEPTION 'post-check failed: authenticated has privileges on reddit_welcome_grants';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.reddit_welcome_grants', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.reddit_welcome_grants', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.reddit_welcome_grants', 'UPDATE')
     OR has_table_privilege('service_role', 'public.reddit_welcome_grants', 'DELETE') THEN
    RAISE EXCEPTION 'post-check failed: service_role privilege mismatch on reddit_welcome_grants';
  END IF;
END $$;

COMMIT;
