-- =======================================================================
-- 20261224164201_micro_task_offer_milestones.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Earn Diamonds
-- AFFECTS:     public.micro_task_offers
-- IRREVERSIBLE: no
--
-- WHY:
--   The daily sync dropped the milestones a partner lists for a multi-step
--   offer, so the catalog feed could not show them, the Resume banner never
--   appeared, and the first milestone payment closed the whole offer.
--
-- HOW:
--   One nullable column: [{ id, title, payoutDiamonds }], or null when the
--   offer has a single step. The next sync fills it.
--
-- ROLLBACK:
--   The column is nullable and may stay.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.micro_task_offers
  ADD COLUMN IF NOT EXISTS milestones jsonb;

COMMIT;
