-- =======================================================================
-- 20261223143500_offerwall_activity_listed_diamonds_and_missing_claim.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      db-settlement
-- AFFECTS:     public.offerwall_user_activity
-- IRREVERSIBLE: no
--
-- WHY:
--   Record listed_diamonds on public.offerwall_user_activity when an offer
--   is clicked or started so payout=0 survey screen-out callbacks can read
--   the promised reward for 50% consolation, and allow missing_claim events
--   in offerwall_user_activity_event_check.
--
-- HOW:
--   - Add nullable integer column listed_diamonds to offerwall_user_activity.
--   - Replace offerwall_user_activity_event_check to admit missing_claim.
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
  ADD COLUMN IF NOT EXISTS listed_diamonds integer;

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
    'payout'::text,
    'missing_claim'::text
  ]));

DO $post$
DECLARE
  v_condef text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'offerwall_user_activity'
      AND column_name = 'listed_diamonds'
  ) THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_user_activity.listed_diamonds is missing';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO v_condef
    FROM pg_constraint
   WHERE conrelid = 'public.offerwall_user_activity'::regclass
     AND conname = 'offerwall_user_activity_event_check';
  IF coalesce(v_condef, '') NOT LIKE '%missing_claim%' THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_user_activity_event_check does not allow missing_claim';
  END IF;
END
$post$;

NOTIFY pgrst, 'reload schema';

COMMIT;
