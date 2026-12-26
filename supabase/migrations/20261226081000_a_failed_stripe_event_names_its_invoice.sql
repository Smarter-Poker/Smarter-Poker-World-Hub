-- ═══════════════════════════════════════════════════════════════════════
-- TIER:         3
-- AUTHOR:       Claude (World Hub VIP money audit, 2026-12-26)
-- AFFECTS:      public.stripe_webhook_events (one column),
--               public.fail_stripe_webhook_event (one more optional argument)
-- IRREVERSIBLE: no (ROLLBACK section below)
--
-- WHY:
--   A VIP payment event that failed until Stripe stopped sending it stayed
--   'failed', and its payment_problem page stayed open, after the daily job had
--   paid what was owed. Nothing on the row said which payment it was about.
--
-- HOW:
--   - A failed event keeps the Stripe invoice it was about. The award function
--     (next file) completes those rows when that invoice is settled.
--   - The new argument has a default, so the code running now still works.
--   - This file alters one table, so it names no live one.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $pre$
BEGIN
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = to_regprocedure('public.fail_stripe_webhook_event(text,text,boolean)'))
     IS DISTINCT FROM '2fce9c5cb71e0548b365999dbdde1e76' THEN
    RAISE EXCEPTION 'pre-flight failed: fail_stripe_webhook_event changed since it was read';
  END IF;
END $pre$;

ALTER TABLE public.stripe_webhook_events ADD COLUMN stripe_invoice_id text;

-- Two versions would make a three-argument call ambiguous.
DROP FUNCTION public.fail_stripe_webhook_event(text,text,boolean);

CREATE FUNCTION public.fail_stripe_webhook_event(p_event_id text, p_error_code text DEFAULT NULL::text, p_deferred boolean DEFAULT false, p_stripe_invoice_id text DEFAULT NULL::text)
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
         stripe_invoice_id = COALESCE(substring(p_stripe_invoice_id FROM '^in_[A-Za-z0-9]+$'), e.stripe_invoice_id),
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

REVOKE ALL ON FUNCTION public.fail_stripe_webhook_event(text,text,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_stripe_webhook_event(text,text,boolean,text) TO service_role;

DO $post$
BEGIN
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'public.fail_stripe_webhook_event(text,text,boolean,text)'::regprocedure)
     IS DISTINCT FROM 'ce85e343071770ccd81e648d82191765' THEN
    RAISE EXCEPTION 'post-apply failed: fail_stripe_webhook_event is not the new body';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.fail_stripe_webhook_event(text,text,boolean,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fail_stripe_webhook_event(text,text,boolean,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fail_stripe_webhook_event(text,text,boolean,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: public.fail_stripe_webhook_event(text,text,boolean,text) grants changed';
  END IF;
END $post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (paste into a new migration): drop the four-argument function,
-- reinstall the three-argument one from
-- 20261226030400_a_failed_stripe_event_keeps_its_row.sql, then
-- ALTER TABLE public.stripe_webhook_events DROP COLUMN stripe_invoice_id;
-- ═══════════════════════════════════════════════════════════════════════
