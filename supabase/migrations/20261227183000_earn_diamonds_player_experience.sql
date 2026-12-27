-- 20261227183000_earn_diamonds_player_experience.sql
-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: earn_diamonds_consent, micro_task_featured_days, micro_task_comeback_nudges,
--          micro_task_chip_conversions, offerwall_ledger kind
-- IRREVERSIBLE: no
--
-- WHY:
--   Earn Diamonds needs a weekly username-only leaderboard with opt-out, a daily
--   featured offer with a first-party bonus, frequency-capped comeback nudges,
--   and Diamonds-to-promo-chip conversion at documented levels. fn_purchase_chips
--   stays revoked. Conversion credits Kings Club promo chips at the live bridge rate.
--
-- HOW:
--   Additive columns and tables. Ledger kinds featured_bonus only. Conversion
--   runs in the API through deduct_diamonds and the existing Kings Club wallet
--   write, so this migration never names club_members or profiles.
--
-- ROLLBACK:
--   DROP TABLE public.micro_task_chip_conversions, public.micro_task_comeback_nudges,
--     public.micro_task_featured_days;
--   Restore the previous offerwall_ledger kind check and consent columns.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.earn_diamonds_consent
  ADD COLUMN IF NOT EXISTS leaderboard_opt_out boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS comeback_opt_out boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.micro_task_featured_days (
  day date PRIMARY KEY,
  offer_key text NOT NULL CHECK (char_length(offer_key) BETWEEN 3 AND 300),
  bonus_diamonds integer NOT NULL CHECK (bonus_diamonds BETWEEN 1 AND 100),
  picked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.micro_task_comeback_nudges (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  offer_key text NOT NULL CHECK (char_length(offer_key) BETWEEN 3 AND 300),
  channel text NOT NULL CHECK (channel IN ('in_app', 'sms')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, channel)
);

CREATE TABLE IF NOT EXISTS public.micro_task_chip_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('pack', 'milestone')),
  option_id text NOT NULL CHECK (char_length(option_id) BETWEEN 3 AND 80),
  diamonds integer NOT NULL CHECK (diamonds > 0),
  chips numeric NOT NULL CHECK (chips > 0),
  rate integer NOT NULL CHECK (rate > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS micro_task_chip_conversions_one_milestone
  ON public.micro_task_chip_conversions (user_id, option_id)
  WHERE kind = 'milestone';

ALTER TABLE public.micro_task_featured_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.micro_task_comeback_nudges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.micro_task_chip_conversions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.micro_task_featured_days FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.micro_task_comeback_nudges FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.micro_task_chip_conversions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.micro_task_featured_days TO service_role;
GRANT SELECT, INSERT ON TABLE public.micro_task_comeback_nudges TO service_role;
GRANT SELECT, INSERT ON TABLE public.micro_task_chip_conversions TO service_role;

ALTER TABLE public.offerwall_ledger DROP CONSTRAINT IF EXISTS offerwall_ledger_kind_check;
ALTER TABLE public.offerwall_ledger
  ADD CONSTRAINT offerwall_ledger_kind_check
  CHECK (kind = ANY (ARRAY[
    'credit'::text, 'reversal'::text, 'screenout'::text, 'pending'::text,
    'test'::text, 'streak_bonus'::text, 'featured_bonus'::text
  ]));

DO $$
BEGIN
  IF NOT has_table_privilege('service_role', 'public.micro_task_featured_days', 'INSERT')
     OR has_table_privilege('authenticated', 'public.micro_task_featured_days', 'SELECT')
     OR has_table_privilege('anon', 'public.micro_task_chip_conversions', 'SELECT') THEN
    RAISE EXCEPTION 'player experience table grants are wrong';
  END IF;
END $$;

COMMIT;
