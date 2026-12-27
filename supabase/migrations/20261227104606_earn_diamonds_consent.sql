-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: public.earn_diamonds_consent
-- IRREVERSIBLE: no
-- WHY: Partner offers need a recorded Diamonds-terms acceptance, and survey
-- matching needs a separate opt-in. Neither belongs on the Player Survey row:
-- taking the survey must not share answers with partners.
-- HOW: One row per player. RLS lets a player read only their own row. Writes
-- and account-close deletes go through the service role. Every API role,
-- including service_role, is revoked first; then only the operations a caller
-- uses are granted. Auth is soft-deleted on account close, so CASCADE does
-- not run and the Hub API deletes the row.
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

REVOKE ALL ON public.earn_diamonds_consent FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.earn_diamonds_consent TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.earn_diamonds_consent TO service_role;

DO $$
BEGIN
  IF to_regclass('public.earn_diamonds_consent') IS NULL THEN
    RAISE EXCEPTION 'earn_diamonds_consent was not created';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.earn_diamonds_consent'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: earn_diamonds_consent row level security is off';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.earn_diamonds_consent', 'SELECT')
     OR has_table_privilege('authenticated', 'public.earn_diamonds_consent', 'INSERT')
     OR has_table_privilege('authenticated', 'public.earn_diamonds_consent', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.earn_diamonds_consent', 'DELETE')
     OR has_table_privilege('anon', 'public.earn_diamonds_consent', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.earn_diamonds_consent', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.earn_diamonds_consent', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.earn_diamonds_consent', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.earn_diamonds_consent', 'DELETE')
     OR has_table_privilege('service_role', 'public.earn_diamonds_consent', 'TRUNCATE') THEN
    RAISE EXCEPTION 'post-apply failed: earn_diamonds_consent grants are not the declared boundary';
  END IF;
END $$;

COMMIT;
