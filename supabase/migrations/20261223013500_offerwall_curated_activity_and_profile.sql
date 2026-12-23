-- =======================================================================
-- 20261223013500_offerwall_curated_activity_and_profile.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      offer quality gate
-- AFFECTS:     public.offerwall_user_activity, public.offerwall_player_profile,
--              public.diamond_reward_catalog
-- IRREVERSIBLE: no
--
-- WHY:
--   The curated Earn Diamonds list needs first-party start/click/completion
--   time and an optional consented player profile. The feed Project owns
--   offerwall_user_activity; this file only adds columns and events.
--
-- HOW:
--   - Add category, duration_seconds, claimed_minutes to activity.
--   - Allow click, completion, and payout events.
--   - Create offerwall_player_profile with RLS.
--   - Add a one-time 25 Diamond profile bonus catalog row.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_user_activity') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_user_activity is missing';
  END IF;
END
$pre$;

ALTER TABLE public.offerwall_user_activity
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS duration_seconds integer,
  ADD COLUMN IF NOT EXISTS claimed_minutes numeric(8, 2);

ALTER TABLE public.offerwall_user_activity
  DROP CONSTRAINT IF EXISTS offerwall_user_activity_event_check;

ALTER TABLE public.offerwall_user_activity
  ADD CONSTRAINT offerwall_user_activity_event_check
  CHECK (event = ANY (ARRAY[
    'start'::text,
    'click'::text,
    'credit'::text,
    'completion'::text,
    'reversal'::text,
    'screened_out'::text,
    'payout'::text
  ]));

CREATE TABLE IF NOT EXISTS public.offerwall_player_profile (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id),
  age_range text,
  country text,
  state text,
  device text,
  interests text[] NOT NULL DEFAULT '{}'::text[],
  game_genres text[] NOT NULL DEFAULT '{}'::text[],
  time_available_minutes integer,
  consented_at timestamptz,
  bonus_paid_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.offerwall_player_profile ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.offerwall_player_profile FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.offerwall_player_profile TO authenticated;
GRANT ALL ON public.offerwall_player_profile TO service_role;

DROP POLICY IF EXISTS offerwall_player_profile_owner_read ON public.offerwall_player_profile;
CREATE POLICY offerwall_player_profile_owner_read
  ON public.offerwall_player_profile
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('offerwall_profile_bonus', 25, 1, false, true, 'profile', true)
ON CONFLICT (action_key) DO UPDATE SET
  diamonds = EXCLUDED.diamonds,
  max_per_day = EXCLUDED.max_per_day,
  counts_toward_daily_cap = EXCLUDED.counts_toward_daily_cap,
  lifetime = EXCLUDED.lifetime,
  category = EXCLUDED.category,
  active = EXCLUDED.active,
  updated_at = NOW();

DO $post$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'offerwall_user_activity'
      AND column_name = 'duration_seconds'
  ) THEN
    RAISE EXCEPTION 'post-apply failed: duration_seconds missing';
  END IF;
  IF to_regclass('public.offerwall_player_profile') IS NULL THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_player_profile missing';
  END IF;
END
$post$;

COMMIT;
