-- 20261227120000_micro_task_progress_alerts_and_daily_streak.sql
-- TIER: 2
-- AFFECTS: public.micro_task_offer_alerts (new), public.offerwall_ledger kind,
--          public.diamond_reward_catalog
-- INSTALL: after the nightly freeze, before the code that writes these rows.
--          A missing table makes alerts send nothing. A missing catalog row
--          makes the daily streak bonus refuse rather than invent an amount.
--
-- WHY
--   Players asked to see started games, get a reminder before a published
--   deadline, opt in to high-pay alerts, and earn a small streak bonus for
--   consecutive verified task days. Caps and uniqueness live in the tables.
--
-- AMOUNTS (house-funded, conservative):
--   5 Diamonds on each consecutive verified day from day 2, at most 5 a day
--   and 35 in any seven Chicago days. The existing 50 at 3 days and 150 at
--   7 days stay. Screen-out consolation never counts.
--
-- ROLLBACK:
--   DROP TABLE public.micro_task_offer_alerts;
--   UPDATE diamond_reward_catalog SET active = false WHERE action_key = 'micro_task_streak_day';
--   Restore the previous offerwall_ledger kind check.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.micro_task_offer_alerts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  offer_key text NOT NULL CHECK (char_length(offer_key) BETWEEN 3 AND 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day),
  CONSTRAINT micro_task_offer_alerts_one_offer UNIQUE (user_id, offer_key)
);

ALTER TABLE public.micro_task_offer_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.micro_task_offer_alerts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.micro_task_offer_alerts TO service_role;

ALTER TABLE public.offerwall_ledger DROP CONSTRAINT IF EXISTS offerwall_ledger_kind_check;
ALTER TABLE public.offerwall_ledger
  ADD CONSTRAINT offerwall_ledger_kind_check
  CHECK (kind = ANY (ARRAY['credit'::text, 'reversal'::text, 'screenout'::text, 'pending'::text, 'test'::text, 'streak_bonus'::text]));

INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('micro_task_streak_day', 5, 1, false, false, 'daily', true)
ON CONFLICT (action_key) DO NOTHING;

DO $check$
BEGIN
  IF has_table_privilege('authenticated', 'public.micro_task_offer_alerts', 'SELECT')
     OR has_table_privilege('anon', 'public.micro_task_offer_alerts', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.micro_task_offer_alerts', 'INSERT') THEN
    RAISE EXCEPTION 'micro_task_offer_alerts access is wrong';
  END IF;
  IF (SELECT count(*) FROM public.diamond_reward_catalog
       WHERE active AND action_key = 'micro_task_streak_day' AND diamonds = 5 AND max_per_day = 1) <> 1 THEN
    RAISE EXCEPTION 'daily streak catalog row is not as declared';
  END IF;
END
$check$;

COMMIT;
