-- TIER: 2   AFFECTS: public.diamond_reward_catalog (one new row)
-- IRREVERSIBLE: no
-- Owner order 2027-01-01: diamonds for reporting the tables at a poker room, only when a
-- second player confirms, with a daily limit. 10 diamonds, two a day, inside the daily cap.
-- award_diamonds_v2 is unchanged and stays the only payer.
-- ROLLBACK: UPDATE public.diamond_reward_catalog SET active = false WHERE action_key = 'table_report_confirmed';
BEGIN;
SET LOCAL lock_timeout = '2s';
INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('table_report_confirmed', 10, 2, true, false, 'community', true);
COMMIT;
