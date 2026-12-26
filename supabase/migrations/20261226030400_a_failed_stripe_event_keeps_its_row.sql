-- ═══════════════════════════════════════════════════════════════════════
-- TIER:         3
-- AUTHOR:       Claude (World Hub VIP money audit, 2026-12-25)
-- AFFECTS:      public.stripe_webhook_events (three columns),
--               public.fail_stripe_webhook_event (new)
-- IRREVERSIBLE: no (ROLLBACK section below)
--
-- WHY:
--   A Stripe event whose handler threw DELETED its own row. The payment_problem
--   page in fn_sp_critical_scan looks for status 'failed', which nothing ever
--   wrote, so a refund, dispute, cancellation or failed payment that failed for
--   three days left no trace and paged nobody.
--
-- HOW:
--   - fail_stripe_webhook_event keeps the row: 'retrying' after the first
--     failure (deliveries for one purchase race, and the next one settles it),
--     'failed' from the second, which the existing page reads, and 'deferred'
--     for a platform break. claim_stripe_webhook_event already reclaims any
--     unlocked row, and complete_stripe_webhook_event makes it 'done', which
--     the existing page already treats as its end.
--   - This file alters one table, so it names no other: the live-table guard
--     reads a whole message, and refuses a table change that arrives with a
--     function naming a live table.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $pre$
BEGIN
  IF to_regprocedure('public.fail_stripe_webhook_event(text,text,boolean)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fail_stripe_webhook_event already exists';
  END IF;
END $pre$;

ALTER TABLE public.stripe_webhook_events
  ADD COLUMN attempt_count integer NOT NULL DEFAULT 0,
  ADD COLUMN last_error_code text,
  ADD COLUMN last_failed_at timestamptz;

CREATE FUNCTION public.fail_stripe_webhook_event(p_event_id text, p_error_code text DEFAULT NULL::text, p_deferred boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.stripe_webhook_events%ROWTYPE;
BEGIN
  -- Only the delivery that holds the claim is recorded. A completed receipt is
  -- never turned back into a failure.
  UPDATE public.stripe_webhook_events e
     SET processing_status = CASE
           WHEN COALESCE(p_deferred, false) THEN 'deferred'
           WHEN e.attempt_count + 1 >= 2 THEN 'failed'
           ELSE 'retrying' END,
         attempt_count = e.attempt_count + CASE WHEN COALESCE(p_deferred, false) THEN 0 ELSE 1 END,
         last_error_code = NULLIF(left(regexp_replace(COALESCE(p_error_code, ''), '[^A-Za-z0-9_.:-]', '', 'g'), 80), ''),
         last_failed_at = now(),
         processed_at = now(),
         locked_at = NULL
   WHERE e.event_id = p_event_id
     AND e.processing_status = 'processing'
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('recorded', false);
  END IF;
  RETURN jsonb_build_object('recorded', true, 'state', v_row.processing_status, 'attempts', v_row.attempt_count);
END;
$function$;

REVOKE ALL ON FUNCTION public.fail_stripe_webhook_event(text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_stripe_webhook_event(text,text,boolean) TO service_role;

DO $post$
BEGIN
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'public.fail_stripe_webhook_event(text,text,boolean)'::regprocedure)
     IS DISTINCT FROM '2fce9c5cb71e0548b365999dbdde1e76' THEN
    RAISE EXCEPTION 'post-apply failed: fail_stripe_webhook_event is not the new body';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.fail_stripe_webhook_event(text,text,boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fail_stripe_webhook_event(text,text,boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fail_stripe_webhook_event(text,text,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: fail_stripe_webhook_event grants changed';
  END IF;
END $post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (paste into a new migration)
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- DROP FUNCTION public.fail_stripe_webhook_event(text,text,boolean);
-- ALTER TABLE public.stripe_webhook_events
--   DROP COLUMN attempt_count, DROP COLUMN last_error_code, DROP COLUMN last_failed_at;
-- COMMIT;
