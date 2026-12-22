-- =======================================================================
-- 20261222174932_offerwall_diamond_ledger_schema.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      offerwall earn diamonds
-- AFFECTS:     public.offerwall_ledger
-- IRREVERSIBLE: no
-- NEXT:        20261222174945_offerwall_diamond_ledger_settle
--
-- WHY:
--   Partner offerwalls need a durable record of every postback. The settle
--   function ships in the next file. This file creates only the new relation.
--
-- WHY SEPARATE:
--   The production DDL guard reads the whole message a table, index, or
--   policy statement arrived in, and refuses it when that text names a live
--   relation. This message names only offerwall_ledger.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_ledger') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_ledger already exists';
  END IF;
END
$pre$;

CREATE TABLE public.offerwall_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  transaction_id text NOT NULL,
  reference_id text,
  user_id uuid,
  kind text NOT NULL CHECK (kind IN ('credit', 'reversal', 'screenout', 'pending', 'test')),
  status text NOT NULL,
  payout_usd numeric(12, 6) NOT NULL DEFAULT 0,
  diamonds integer NOT NULL DEFAULT 0,
  unrecovered_diamonds integer NOT NULL DEFAULT 0,
  fraud_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offerwall_ledger_provider_tx_kind UNIQUE (provider, transaction_id, kind)
);

CREATE INDEX offerwall_ledger_user_created_idx
  ON public.offerwall_ledger (user_id, created_at DESC);

ALTER TABLE public.offerwall_ledger ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.offerwall_ledger FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.offerwall_ledger TO authenticated;
GRANT ALL ON public.offerwall_ledger TO service_role;

CREATE POLICY offerwall_ledger_owner_read
  ON public.offerwall_ledger
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DO $post$
BEGIN
  IF to_regclass('public.offerwall_ledger') IS NULL THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_ledger missing';
  END IF;
END
$post$;

COMMIT;
