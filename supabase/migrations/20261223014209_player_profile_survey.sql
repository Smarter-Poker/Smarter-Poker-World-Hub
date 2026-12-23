-- TIER: 2
-- AUTHOR: Grok
-- AFFECTS: public.player_profile_survey, public.player_profile_survey_attempts,
--          public.player_survey_referral_chip_awards, public.diamond_reward_catalog
-- IRREVERSIBLE: no
--
-- WHY:
--   Owner request 2026-12-22: a first-party player survey saved to the profile,
--   paid 500 Diamonds once after a server-side quality check. We never sell
--   this data. Quality score and flags stay with each attempt for admin review.
--
-- HOW:
--   One profile row per user, attempt history with timings, referral chip
--   receipts, RLS for owner read/write and admin read, catalog payout 500.
--
-- @live-proof: to_regclass('public.player_profile_survey') IS NOT NULL

BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $$
BEGIN
  IF to_regclass('public.player_profile_survey') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: player_profile_survey already exists';
  END IF;
  IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: award_diamonds_v2 missing';
  END IF;
END $$;

CREATE TABLE public.player_profile_survey (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  survey_version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'failed', 'passed', 'rewarded')),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  age_range text,
  birth_year text,
  gender text,
  country text,
  region text,
  postal_code text,
  education text,
  employment text,
  industry text,
  household_income text,
  household_size text,
  marital_status text,
  has_kids text,
  home_ownership text,
  phone_os text,
  years_playing text,
  skill_rating integer,
  stakes_range text,
  bankroll_range text,
  live_play_frequency text,
  heard_about text,
  email_opt_in boolean,
  sms_opt_in boolean,
  push_opt_in boolean,
  quality_score integer,
  quality_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  quality_passed boolean NOT NULL DEFAULT false,
  flagged_for_review boolean NOT NULL DEFAULT false,
  attempt_count integer NOT NULL DEFAULT 0,
  last_failed_at timestamptz,
  rewarded_at timestamptz,
  consent_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.player_profile_survey_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL,
  survey_version integer NOT NULL DEFAULT 1,
  shuffle_seed text NOT NULL,
  question_order jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  timings_ms jsonb NOT NULL DEFAULT '{}'::jsonb,
  shown_at jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  total_seconds integer,
  quality_score integer,
  quality_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  quality_passed boolean,
  paid boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, attempt_number)
);

CREATE TABLE public.player_survey_referral_chip_awards (
  referee_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chips numeric NOT NULL DEFAULT 10,
  op_id uuid NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.player_profile_survey ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_profile_survey_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_survey_referral_chip_awards ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.player_profile_survey FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.player_profile_survey_attempts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.player_survey_referral_chip_awards FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.player_profile_survey TO authenticated;
GRANT SELECT ON public.player_profile_survey_attempts TO authenticated;
GRANT SELECT ON public.player_survey_referral_chip_awards TO authenticated;
GRANT ALL ON public.player_profile_survey TO service_role;
GRANT ALL ON public.player_profile_survey_attempts TO service_role;
GRANT ALL ON public.player_survey_referral_chip_awards TO service_role;

CREATE POLICY player_profile_survey_owner_read
  ON public.player_profile_survey FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY player_profile_survey_owner_insert
  ON public.player_profile_survey FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY player_profile_survey_owner_update
  ON public.player_profile_survey FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY player_profile_survey_attempts_owner_read
  ON public.player_profile_survey_attempts FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY player_survey_referral_chip_awards_owner_read
  ON public.player_survey_referral_chip_awards FOR SELECT TO authenticated
  USING (auth.uid() = referrer_id OR auth.uid() = referee_id);

INSERT INTO public.diamond_reward_catalog
  (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
  ('player_profile_survey', 500, 1, false, true, 'profile', true)
ON CONFLICT (action_key) DO UPDATE SET
  diamonds = EXCLUDED.diamonds,
  max_per_day = EXCLUDED.max_per_day,
  counts_toward_daily_cap = EXCLUDED.counts_toward_daily_cap,
  lifetime = EXCLUDED.lifetime,
  category = EXCLUDED.category,
  active = EXCLUDED.active,
  updated_at = NOW();

DO $$
BEGIN
  IF to_regclass('public.player_profile_survey') IS NULL
     OR to_regclass('public.player_profile_survey_attempts') IS NULL
     OR to_regclass('public.player_survey_referral_chip_awards') IS NULL THEN
    RAISE EXCEPTION 'post-apply failed: survey relations missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.diamond_reward_catalog
    WHERE action_key = 'player_profile_survey' AND diamonds = 500 AND lifetime = true
  ) THEN
    RAISE EXCEPTION 'post-apply failed: survey catalog row missing';
  END IF;
END $$;

COMMIT;
