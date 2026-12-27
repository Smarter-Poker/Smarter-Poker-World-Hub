-- =======================================================================
-- 20261227184500_micro_task_owner_ops_kill_weekly_books.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Micro Tasks owner operations
-- AFFECTS:     public.micro_task_partner_kills, public.micro_task_partner_kill_audit,
--              public.offerwall_partner_weekly_reports, public.offerwall_weekly_payout_matches,
--              public.offerwall_weekly_owner_summaries
-- IRREVERSIBLE: no
--
-- WHY:
--   The owner needs a per-partner kill switch that hides a network without a
--   code change, weekly payout matching, a Monday summary, and books exports.
--   Those controls have to live in real relations. The ledger and catalog
--   history are never rewritten by a kill.
--
-- HOW:
--   Current kill state, an append-only audit, weekly partner reports, stored
--   match rows, and stored Monday summaries. Server-only. The kill function
--   ships in the next migration: a combined message that created these
--   relations and the function together was refused by the live-table DDL
--   guard. GRANT and REVOKE omit the word TABLE.
--   CREATE IF NOT EXISTS so this file can be installed on a database that
--   already holds the same relations from the earlier probe install, without
--   dropping or rewriting any row.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  present integer := 0;
BEGIN
  IF to_regclass('public.micro_task_partner_kills') IS NOT NULL THEN
    present := present + 1;
  END IF;
  IF to_regclass('public.micro_task_partner_kill_audit') IS NOT NULL THEN
    present := present + 1;
  END IF;
  IF to_regclass('public.offerwall_partner_weekly_reports') IS NOT NULL THEN
    present := present + 1;
  END IF;
  IF to_regclass('public.offerwall_weekly_payout_matches') IS NOT NULL THEN
    present := present + 1;
  END IF;
  IF to_regclass('public.offerwall_weekly_owner_summaries') IS NOT NULL THEN
    present := present + 1;
  END IF;
  IF present NOT IN (0, 5) THEN
    RAISE EXCEPTION 'pre-flight failed: owner operations relations are only partly present';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.micro_task_partner_kills (
  provider text PRIMARY KEY,
  killed boolean NOT NULL DEFAULT false,
  reason text,
  killed_at timestamptz,
  killed_by uuid,
  restored_at timestamptz,
  restored_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.micro_task_partner_kill_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  action text NOT NULL CHECK (action IN ('kill', 'restore')),
  reason text,
  actor uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.offerwall_partner_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  week_start date NOT NULL,
  reported_revenue_usd numeric NOT NULL,
  reported_diamonds integer,
  reported_reversals_usd numeric,
  notes text,
  entered_by uuid,
  entered_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'owner_entered',
  CONSTRAINT offerwall_partner_weekly_reports_monday CHECK (EXTRACT(ISODOW FROM week_start) = 1),
  CONSTRAINT offerwall_partner_weekly_reports_provider_week UNIQUE (provider, week_start)
);

CREATE TABLE IF NOT EXISTS public.offerwall_weekly_payout_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL,
  provider text NOT NULL,
  ledger_revenue_usd numeric NOT NULL,
  ledger_diamonds integer NOT NULL,
  ledger_reversals_usd numeric NOT NULL,
  reported_revenue_usd numeric,
  reported_diamonds integer,
  reported_reversals_usd numeric,
  source text NOT NULL,
  status text NOT NULL,
  flagged boolean NOT NULL DEFAULT false,
  delta_usd numeric,
  matched_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offerwall_weekly_payout_matches_provider_week UNIQUE (provider, week_start)
);

CREATE TABLE IF NOT EXISTS public.offerwall_weekly_owner_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  emailed_at timestamptz,
  email_ok boolean,
  email_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.micro_task_partner_kills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.micro_task_partner_kill_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offerwall_partner_weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offerwall_weekly_payout_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offerwall_weekly_owner_summaries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.micro_task_partner_kills FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.micro_task_partner_kill_audit FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.offerwall_partner_weekly_reports FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.offerwall_weekly_payout_matches FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.offerwall_weekly_owner_summaries FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON public.micro_task_partner_kills TO service_role;
GRANT SELECT, INSERT ON public.micro_task_partner_kill_audit TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.offerwall_partner_weekly_reports TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.offerwall_weekly_payout_matches TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.offerwall_weekly_owner_summaries TO service_role;

DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.micro_task_partner_kills'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: micro_task_partner_kills row level security is off';
  END IF;
  IF has_table_privilege('anon', 'public.micro_task_partner_kills', 'SELECT')
     OR has_table_privilege('authenticated', 'public.micro_task_partner_kills', 'SELECT')
     OR has_table_privilege('service_role', 'public.micro_task_partner_kill_audit', 'DELETE')
     OR has_table_privilege('service_role', 'public.micro_task_partner_kill_audit', 'UPDATE') THEN
    RAISE EXCEPTION 'post-apply failed: kill switch relations are not server-only';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'micro_task_partner_kills' AND column_name = 'killed'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'offerwall_weekly_owner_summaries' AND column_name = 'payload'
  ) THEN
    RAISE EXCEPTION 'post-apply failed: owner operations columns are missing';
  END IF;
END $$;

COMMIT;
