-- =======================================================================
-- 20261224163920_micro_task_streak_bonuses_and_payout_boost.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Earn Diamonds
-- AFFECTS:     public.diamond_reward_catalog, public.micro_task_offers
-- IRREVERSIBLE: no
--
-- WHY:
--   The Earn Diamonds header named a streak bonus that nothing paid, because
--   award_diamonds_v2 had no catalog row for it. The Payout Boosted badge had
--   no stored payout to compare with, so it could only show to a player who
--   had already opened that same offer.
--
-- HOW:
--   - Two catalog rows: 50 Diamonds at a 3 day streak, 150 at 7 days. They sit
--     outside the free activity cap like other offerwall rewards. The route
--     pays each once per streak through award_diamonds_v2.
--   - Two nullable columns on micro_task_offers that remember a payout rise.
--
-- ROLLBACK:
--   UPDATE public.diamond_reward_catalog SET active = false
--    WHERE action_key IN ('micro_task_streak_3', 'micro_task_streak_7');
--   The columns are nullable and may stay.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.micro_task_offers') IS NULL
     OR to_regclass('public.diamond_reward_catalog') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: a required table is missing';
  END IF;
END
$pre$;

ALTER TABLE public.micro_task_offers
  ADD COLUMN IF NOT EXISTS previous_payout_diamonds integer,
  ADD COLUMN IF NOT EXISTS payout_boosted_at timestamptz;

INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('micro_task_streak_3', 50, 1, false, false, 'daily', true),
  ('micro_task_streak_7', 150, 1, false, false, 'daily', true)
ON CONFLICT (action_key) DO NOTHING;

DO $post$
BEGIN
  IF (SELECT count(*) FROM public.diamond_reward_catalog
       WHERE active AND NOT counts_toward_daily_cap AND NOT lifetime
         AND (action_key, diamonds) IN (('micro_task_streak_3', 50), ('micro_task_streak_7', 150))) <> 2 THEN
    RAISE EXCEPTION 'post-check failed: streak bonus rows are not as declared';
  END IF;
END
$post$;

COMMIT;
