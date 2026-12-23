-- =======================================================================
-- 20261223044611_a_failed_diamond_purchase_says_why.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Claude (lane checkout-failures, VIP and diamond programme)
-- AFFECTS:     tables: public.diamond_purchases (metadata backfill, one
--              CHECK constraint)  triggers: diamond_purchases_failed_reason_guard
--              functions: public.diamond_purchases_failed_reason_guard()
-- IRREVERSIBLE: no (ROLLBACK section below)
-- @live-proof: (SELECT NOT EXISTS (SELECT 1 FROM public.diamond_purchases WHERE status = 'failed' AND COALESCE(metadata -> 'failure' ->> 'category', '') NOT IN ('abandoned', 'declined', 'our_error')) AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.diamond_purchases'::regclass AND conname = 'diamond_purchases_failed_has_reason' AND convalidated))
--
-- WHY:
--   On 2026-12-22 production held 26 Diamond purchases with status 'failed'
--   (17 people, first 2026-10-21) and not one of them said why. They read as
--   26 broken card checkouts. They are not. All 26 carry a Stripe Checkout
--   Session id and no PaymentIntent id, and the only code that marks a
--   session-linked purchase failed is the session-expiry path
--   (pages/api/store/webhooks/stripe.js handleCheckoutExpired, and the same
--   close in create-checkout-session.js). Of the 15 rows created since
--   public.stripe_webhook_events began recording (2026-11-20), 13 have a
--   checkout.session.expired event exactly 24.000 hours after the row was
--   created; the other two (both 2026-12-01) match the two expiry events
--   Stripe delivered late on 2026-12-02 and 2026-12-03. The 11 older rows
--   have no event log to compare and were closed by the same path. So the
--   rows are buyers who opened the Stripe page and did not
--   pay, labelled with a word that means something else. Whether any of them
--   tried a card that was declined first was never recorded, and this
--   migration does not pretend to know: the backfill says so.
--
--   The code fix (same pull request) asks Stripe at expiry whether a payment
--   was attempted and records one of three categories: abandoned, declined,
--   our_error. This migration makes the database hold the same law, so no
--   writer, old or new, in this repository or Club Arena's, can leave a
--   reasonless failed row again.
--
-- HOW (high level):
--   - Backfill metadata.failure on the existing reasonless failed rows:
--     session linked -> abandoned / checkout_session_expired, with
--     attempt_lookup = 'not_recorded'; no session -> our_error /
--     checkout_create_failed:not_recorded. Nothing else in the row changes.
--   - BEFORE INSERT OR UPDATE trigger: a row written as 'failed' without a
--     reason gets the same derived reason with source 'db_guard'. This keeps
--     the code that is live before the new deployment working, and a
--     'db_guard' source after it names a writer that bypassed
--     src/lib/store/purchaseFailure.mjs.
--   - CHECK constraint diamond_purchases_failed_has_reason: status 'failed'
--     requires a category, a code and a message.
--   - No money moves. No status changes. No function is replaced.
--
-- ORDER: safe before or after the code deployment. The code does not need
--   this migration; the migration does not break the code it replaces.
-- See .agent/workflows/migration-safety.md for the full protocol.
-- =======================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 1. PRE-FLIGHT ASSERTIONS ------------------------------------------------
DO $pre$
BEGIN
  IF to_regclass('public.diamond_purchases') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.diamond_purchases not found';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'diamond_purchases'
       AND column_name = 'metadata' AND data_type = 'jsonb'
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: diamond_purchases.metadata is not jsonb';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.diamond_purchases'::regclass
       AND conname = 'diamond_purchases_failed_has_reason'
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: diamond_purchases_failed_has_reason already exists';
  END IF;
  IF to_regprocedure('public.diamond_purchases_failed_reason_guard()') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: diamond_purchases_failed_reason_guard() already exists';
  END IF;
  -- The backfill below reads "session linked, never paid" as an expiry. A
  -- failed row that carries a PaymentIntent would contradict that reading.
  IF EXISTS (
    SELECT 1 FROM public.diamond_purchases
     WHERE status = 'failed' AND stripe_payment_intent_id IS NOT NULL
       AND NOT (COALESCE(metadata, '{}'::jsonb) ? 'failure')
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: a reasonless failed purchase carries a PaymentIntent; read it before backfilling';
  END IF;
END $pre$;

-- 2. THE CHANGES ----------------------------------------------------------

-- 2a. One derivation, used by the trigger. A linked Stripe session that was
--     never paid can only have been closed by the expiry path; an unlinked
--     row can only have been closed because the session was never opened.
CREATE FUNCTION public.diamond_purchases_failed_reason_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $fn$
DECLARE
  v_failure jsonb := COALESCE(NEW.metadata, '{}'::jsonb) -> 'failure';
BEGIN
  IF NEW.status IS DISTINCT FROM 'failed' THEN
    RETURN NEW;
  END IF;
  IF COALESCE(v_failure ->> 'category', '') IN ('abandoned', 'declined', 'our_error')
     AND COALESCE(v_failure ->> 'code', '') <> ''
     AND COALESCE(v_failure ->> 'message', '') <> '' THEN
    RETURN NEW;
  END IF;

  NEW.metadata := COALESCE(NEW.metadata, '{}'::jsonb) || jsonb_build_object('failure',
    CASE WHEN NEW.stripe_checkout_session_id IS NOT NULL THEN
      jsonb_build_object(
        'category', 'abandoned',
        'code', 'checkout_session_expired',
        'message', 'The Stripe Checkout page expired unpaid. The writer supplied no reason, so whether a payment was attempted is not recorded.',
        'source', 'db_guard',
        'recorded_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'stripe', jsonb_build_object(
          'checkout_session', NEW.stripe_checkout_session_id,
          'attempt_lookup', 'not_recorded'))
    ELSE
      jsonb_build_object(
        'category', 'our_error',
        'code', 'checkout_create_failed:not_recorded',
        'message', 'No Stripe Checkout Session was opened for this purchase. The writer supplied no reason.',
        'source', 'db_guard',
        'recorded_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    END);
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.diamond_purchases_failed_reason_guard() FROM PUBLIC, anon, authenticated;

-- 2b. Backfill the rows written before the reason existed. Explicit, so the
--     source reads 'backfill_20261223' and not 'db_guard'.
UPDATE public.diamond_purchases dp
   SET metadata = COALESCE(dp.metadata, '{}'::jsonb) || jsonb_build_object('failure',
     CASE WHEN dp.stripe_checkout_session_id IS NOT NULL THEN
       jsonb_build_object(
         'category', 'abandoned',
         'code', 'checkout_session_expired',
         'message', 'The Stripe Checkout page expired unpaid 24 hours after it was opened. Recorded before reasons were kept, so whether a card was tried first is not known.',
         'source', 'backfill_20261223',
         'recorded_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'stripe', jsonb_build_object(
           'checkout_session', dp.stripe_checkout_session_id,
           'attempt_lookup', 'not_recorded',
           'session_expired_at_estimate',
             to_char((dp.created_at + interval '24 hours') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))
     ELSE
       jsonb_build_object(
         'category', 'our_error',
         'code', 'checkout_create_failed:not_recorded',
         'message', 'No Stripe Checkout Session was opened for this purchase. Recorded before reasons were kept.',
         'source', 'backfill_20261223',
         'recorded_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
     END)
 WHERE dp.status = 'failed'
   AND NOT (
     COALESCE(dp.metadata -> 'failure' ->> 'category', '') IN ('abandoned', 'declined', 'our_error')
     AND COALESCE(dp.metadata -> 'failure' ->> 'code', '') <> ''
     AND COALESCE(dp.metadata -> 'failure' ->> 'message', '') <> ''
   );

-- 2c. The guard for every later write.
CREATE TRIGGER diamond_purchases_failed_reason_guard
BEFORE INSERT OR UPDATE ON public.diamond_purchases
FOR EACH ROW
WHEN (NEW.status = 'failed')
EXECUTE FUNCTION public.diamond_purchases_failed_reason_guard();

-- 2d. The law. COALESCE keeps a NULL metadata from passing as "unknown".
ALTER TABLE public.diamond_purchases
  ADD CONSTRAINT diamond_purchases_failed_has_reason CHECK (
    status <> 'failed'
    OR COALESCE(
         (metadata -> 'failure' ->> 'category') IN ('abandoned', 'declined', 'our_error')
         AND (metadata -> 'failure' ->> 'code') <> ''
         AND (metadata -> 'failure' ->> 'message') <> '',
         false)
  );

COMMENT ON CONSTRAINT diamond_purchases_failed_has_reason ON public.diamond_purchases IS
  'A failed Diamond purchase says why: metadata.failure has a category (abandoned, declined, our_error), a code and a message. Written by src/lib/store/purchaseFailure.mjs in World Hub.';

-- 3. POST-APPLY ASSERTIONS ------------------------------------------------
DO $post$
DECLARE
  v_reasonless integer;
  v_db_guard integer;
BEGIN
  SELECT count(*) INTO v_reasonless
    FROM public.diamond_purchases
   WHERE status = 'failed'
     AND COALESCE(metadata -> 'failure' ->> 'category', '') NOT IN ('abandoned', 'declined', 'our_error');
  IF v_reasonless <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % failed purchases still have no reason', v_reasonless;
  END IF;

  SELECT count(*) INTO v_db_guard
    FROM public.diamond_purchases
   WHERE metadata -> 'failure' ->> 'source' = 'db_guard';
  IF v_db_guard <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: the backfill left % rows to the trigger', v_db_guard;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.diamond_purchases'::regclass
       AND conname = 'diamond_purchases_failed_has_reason' AND convalidated
  ) THEN
    RAISE EXCEPTION 'post-apply assertion failed: the reason constraint is not installed and valid';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgrelid = 'public.diamond_purchases'::regclass
       AND tgname = 'diamond_purchases_failed_reason_guard' AND tgenabled = 'O'
  ) THEN
    RAISE EXCEPTION 'post-apply assertion failed: the reason guard trigger is not installed';
  END IF;
END $post$;

COMMIT;

-- =======================================================================
-- ROLLBACK (paste as a NEW migration with a _revert_ slug)
-- =======================================================================
-- BEGIN;
-- ALTER TABLE public.diamond_purchases DROP CONSTRAINT IF EXISTS diamond_purchases_failed_has_reason;
-- DROP TRIGGER IF EXISTS diamond_purchases_failed_reason_guard ON public.diamond_purchases;
-- DROP FUNCTION IF EXISTS public.diamond_purchases_failed_reason_guard();
-- -- The backfilled reasons are true statements about the rows and are left
-- -- in place; to remove them as well:
-- -- UPDATE public.diamond_purchases SET metadata = metadata - 'failure'
-- --  WHERE metadata -> 'failure' ->> 'source' = 'backfill_20261223';
-- COMMIT;
