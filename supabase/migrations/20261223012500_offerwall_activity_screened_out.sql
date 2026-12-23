-- =======================================================================
-- 20261223012500_offerwall_activity_screened_out.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      survey screen-out consolation hotfix
-- AFFECTS:     public.offerwall_user_activity
-- IRREVERSIBLE: no
-- NEXT:        20261223012501_offerwall_screenout_consolation
--
-- WHY:
--   A screened-out survey currently records nothing the player can see, and
--   the live activity table only allows start, credit, and reversal. The
--   consolation path records event screened_out. Production already has
--   this table from 20261223003425, which is not on main. This file creates
--   the table only when it is missing, and otherwise only widens the event
--   check. The settle function ships in the next file.
--
-- WHY SEPARATE:
--   The production DDL guard reads the whole message a table, index, or
--   policy statement arrived in, and refuses it when that text names a live
--   relation. This message names only offerwall_user_activity.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $create$
BEGIN
  IF to_regclass('public.offerwall_user_activity') IS NULL THEN
    CREATE TABLE public.offerwall_user_activity (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES auth.users (id),
      provider text NOT NULL,
      offer_id text NOT NULL,
      event text NOT NULL CHECK (event IN ('start', 'credit', 'reversal', 'screened_out')),
      transaction_id text,
      diamonds integer NOT NULL DEFAULT 0,
      title text,
      repeatable boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX offerwall_user_activity_user_created_idx
      ON public.offerwall_user_activity (user_id, created_at DESC);

    CREATE UNIQUE INDEX offerwall_user_activity_tx_idx
      ON public.offerwall_user_activity (provider, transaction_id, event)
      WHERE transaction_id IS NOT NULL;

    ALTER TABLE public.offerwall_user_activity ENABLE ROW LEVEL SECURITY;

    REVOKE ALL ON public.offerwall_user_activity FROM PUBLIC, anon, authenticated, service_role;
    GRANT SELECT ON public.offerwall_user_activity TO authenticated;
    GRANT SELECT, INSERT ON public.offerwall_user_activity TO service_role;

    -- Owner read only. The installed production policy also calls is_god_mode(),
    -- and authenticated currently lacks EXECUTE on that function. A new table
    -- does not copy that grant gap.
    CREATE POLICY offerwall_user_activity_owner_read
      ON public.offerwall_user_activity
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;
END
$create$;

ALTER TABLE public.offerwall_user_activity
  DROP CONSTRAINT IF EXISTS offerwall_user_activity_event_check;

ALTER TABLE public.offerwall_user_activity
  ADD CONSTRAINT offerwall_user_activity_event_check
  CHECK (event IN ('start', 'credit', 'reversal', 'screened_out'));

DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.offerwall_user_activity'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_user_activity row level security is off';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.offerwall_user_activity'::regclass
       AND conname = 'offerwall_user_activity_event_check'
       AND pg_get_constraintdef(oid) LIKE '%screened_out%'
  ) THEN
    RAISE EXCEPTION 'post-apply failed: screened_out is not an allowed activity event';
  END IF;
END
$post$;

COMMIT;
