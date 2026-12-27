-- =======================================================================
-- 20261227070000_offerwall_partner_statements.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Micro Tasks owner operations
-- AFFECTS:     public.offerwall_partner_statements (new)
-- IRREVERSIBLE: no
--
-- WHY:
--   The owner needs to match each partner's monthly statement against the
--   ledger. The reported totals have to live in a real table. The ledger
--   itself is never rewritten.
--
-- HOW:
--   One row per partner per Chicago month. Server-only, same boundary as
--   offerwall_ledger. Nothing is scheduled here.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.offerwall_partner_statements') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_partner_statements already exists';
  END IF;
END $$;

CREATE TABLE public.offerwall_partner_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  month date NOT NULL,
  reported_revenue_usd numeric NOT NULL,
  reported_diamonds integer,
  reported_reversals_usd numeric,
  notes text,
  entered_by uuid,
  entered_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offerwall_partner_statements_month_is_first CHECK (month = date_trunc('month', month)::date),
  CONSTRAINT offerwall_partner_statements_provider_month UNIQUE (provider, month)
);

ALTER TABLE public.offerwall_partner_statements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offerwall_partner_statements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.offerwall_partner_statements TO service_role;

DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.offerwall_partner_statements'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_partner_statements row level security is off';
  END IF;
  IF has_table_privilege('anon', 'public.offerwall_partner_statements', 'SELECT')
     OR has_table_privilege('authenticated', 'public.offerwall_partner_statements', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.offerwall_partner_statements', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.offerwall_partner_statements', 'INSERT')
     OR has_table_privilege('service_role', 'public.offerwall_partner_statements', 'DELETE') THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_partner_statements is not server-only';
  END IF;
END $$;

COMMIT;
