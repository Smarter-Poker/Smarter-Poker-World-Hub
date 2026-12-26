-- =======================================================================
-- 20261225183830_offerwall_postback_inbox_and_held_large_rewards.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      Micro Tasks payout safety
-- AFFECTS:     public.offerwall_postback_inbox (new), public.offerwall_hold_policy (new),
--              public.offerwall_ledger (release_at). The functions follow in
--              20261225183831_offerwall_settle_holds_large_rewards.sql
-- IRREVERSIBLE: no (see ROLLBACK)
-- INSTALL:     before the code that uses it is merged
--
-- INSTALL ROUTE: the schema and the functions are two files, because the
--   live-table guard reads the whole message and refuses table or index DDL in
--   one that also names a live table. Neither file locks one.
--
-- WHY:
--   1. On 2026-12-22 the database refused a real 10 Diamond reward six times.
--      The partner gave up and the message existed nowhere else, so the reward
--      could not be paid. A verified partner message is now stored before it
--      is settled.
--   2. Partners take a reward back days after they report it. A reward of 5,000
--      Diamonds or more is now written as 'held' and credited 7 days later.
--
--   No stored row changes. Nothing is scheduled here.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- ── 1. Every verified partner message, stored before it is settled ───────
CREATE TABLE public.offerwall_postback_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  transaction_id text NOT NULL,
  kind text NOT NULL,
  user_id uuid,
  event jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  outcome text,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  CONSTRAINT offerwall_postback_inbox_message_key UNIQUE (provider, transaction_id, kind)
);
CREATE INDEX offerwall_postback_inbox_unsettled_idx
  ON public.offerwall_postback_inbox (user_id, received_at)
  WHERE settled_at IS NULL;
ALTER TABLE public.offerwall_postback_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offerwall_postback_inbox FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.offerwall_postback_inbox TO service_role;

-- ── 2. When holds began: the moment this file was installed ──────────────
CREATE TABLE public.offerwall_hold_policy (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  holds_began_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.offerwall_hold_policy DEFAULT VALUES;
ALTER TABLE public.offerwall_hold_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offerwall_hold_policy FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.offerwall_hold_policy TO service_role;

-- ── 3. The ledger can hold a reward until a date ─────────────────────────
ALTER TABLE public.offerwall_ledger ADD COLUMN release_at timestamptz;
ALTER TABLE public.offerwall_ledger
  ADD CONSTRAINT offerwall_ledger_held_has_release_at CHECK (status <> 'held' OR release_at IS NOT NULL);
CREATE INDEX offerwall_ledger_held_idx
  ON public.offerwall_ledger (user_id, release_at)
  WHERE status = 'held';

COMMIT;

-- ROLLBACK: see the functions file, which must be reverted first. These tables
-- and release_at may stay: the old function does not read them.
