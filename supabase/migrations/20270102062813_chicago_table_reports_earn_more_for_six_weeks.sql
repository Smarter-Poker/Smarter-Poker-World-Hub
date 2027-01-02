-- TIER: 2   AFFECTS: public.diamond_reward_catalog (one new row)
-- IRREVERSIBLE: no
-- Owner order 2027-01-02: start table reports in one city with a higher reward for the first
-- weeks. 25 diamonds, two a day, inside the same daily cap. Which rooms and until when is
-- LAUNCH in src/lib/poker-near-me/tableReportReward.mjs (Chicago area, through 2027-02-14).
-- award_diamonds_v2 is unchanged and stays the only payer.
-- ROLLBACK: UPDATE public.diamond_reward_catalog SET active = false WHERE action_key = 'table_report_confirmed_launch';
BEGIN;
SET LOCAL lock_timeout = '2s';
INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('table_report_confirmed_launch', 25, 2, true, false, 'community', true);
COMMIT;
