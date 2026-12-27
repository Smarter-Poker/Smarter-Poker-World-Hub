-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: public.earn_diamonds_consent
-- IRREVERSIBLE: no
-- WHY: Partner offers need a recorded Diamonds-terms acceptance, and survey
-- matching needs a separate opt-in. Neither belongs on the Player Survey row:
-- taking the survey must not share answers with partners.
-- HOW: One row per player. RLS lets a player read only their own row. Writes
-- go through the service role. Account close deletes the row in the Hub API
-- because Auth is soft-deleted and CASCADE does not run.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.earn_diamonds_consent (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  diamonds_terms_accepted_at timestamptz,
  diamonds_terms_version text,
  survey_match_opt_in boolean NOT NULL DEFAULT false,
  survey_match_opt_in_at timestamptz,
  privacy_acknowledged_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.earn_diamonds_consent ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS earn_diamonds_consent_owner_read ON public.earn_diamonds_consent;
CREATE POLICY earn_diamonds_consent_owner_read
  ON public.earn_diamonds_consent
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.earn_diamonds_consent FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.earn_diamonds_consent TO authenticated;
GRANT ALL ON public.earn_diamonds_consent TO service_role;

DO $$
BEGIN
  IF to_regclass('public.earn_diamonds_consent') IS NULL THEN
    RAISE EXCEPTION 'earn_diamonds_consent was not created';
  END IF;
END $$;

COMMIT;
