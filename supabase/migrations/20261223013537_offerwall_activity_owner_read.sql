-- =======================================================================
-- 20261223013537_offerwall_activity_owner_read.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      offerwall activity helper
-- AFFECTS:     public.offerwall_user_activity RLS
-- IRREVERSIBLE: no
--
-- WHY:
--   Production already has offerwall_user_activity from 20261223003425,
--   with screened_out from 20261223012436 and click/completion/payout from
--   20261223013229. Those installs are not replayed. The live SELECT policy
--   still calls is_god_mode(), and authenticated currently lacks EXECUTE on
--   that function, so a signed-in player cannot read even their own rows.
--   This file keeps RLS on and replaces the policy with owner read, matching
--   offerwall_ledger.
--
-- HOW:
--   Recreate offerwall_user_activity_owner_read as auth.uid() = user_id.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_user_activity') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_user_activity is missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.offerwall_user_activity'::regclass) THEN
    RAISE EXCEPTION 'pre-flight failed: offerwall_user_activity row level security is off';
  END IF;
END
$pre$;

DROP POLICY IF EXISTS offerwall_user_activity_owner_read ON public.offerwall_user_activity;

CREATE POLICY offerwall_user_activity_owner_read
  ON public.offerwall_user_activity
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.offerwall_user_activity'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_user_activity row level security is off';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy
     WHERE polrelid = 'public.offerwall_user_activity'::regclass
       AND polname = 'offerwall_user_activity_owner_read'
       AND pg_get_expr(polqual, polrelid) = '(auth.uid() = user_id)'
  ) THEN
    RAISE EXCEPTION 'post-apply failed: owner read policy is not auth.uid() = user_id';
  END IF;
  IF has_table_privilege('anon', 'public.offerwall_user_activity', 'SELECT')
     OR has_table_privilege('authenticated', 'public.offerwall_user_activity', 'INSERT') THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_user_activity grants are not the declared boundary';
  END IF;
END
$post$;

COMMIT;
