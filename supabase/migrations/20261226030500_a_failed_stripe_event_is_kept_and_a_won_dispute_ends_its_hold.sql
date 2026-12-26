-- ═══════════════════════════════════════════════════════════════════════
-- TIER:         3
-- AUTHOR:       Claude (World Hub VIP money audit, 2026-12-25)
-- AFFECTS:      public.fn_sp_vip_promo_payment_reversed
-- IRREVERSIBLE: no (ROLLBACK section below)
--
-- WHY:
--   A won chargeback kept the reward hold for ever: the hold cleared only
--   when no funds were ever withdrawn, and an ordinary chargeback always
--   withdraws them. Stripe's funds_reinstated event had no meaning here.
--
-- HOW:
--   - The failed event's own row is kept by a_failed_stripe_event_keeps_its_row.
--   - The reversal function keeps 'refunded' and 'funds_reinstated' on the
--     hold. A win ends it when nothing was refunded and any withdrawn money
--     came back, in either order.
--   - No stored row is changed.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure))
     IS DISTINCT FROM 'cf26875870e1a86e6aa9985062f934d0' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_sp_vip_promo_payment_reversed changed since it was read';
  END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.fn_sp_vip_promo_payment_reversed(p_stripe_invoice_id text, p_stripe_subscription_id text, p_event text, p_charge_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_pre_user uuid;
  v_user uuid;
  v_refunded boolean := false;
  v_withdrawn boolean := false;
  v_reinstated boolean := false;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'VIP reversal requires service_role' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(p_stripe_invoice_id, '') !~ '^in_[A-Za-z0-9]+$'
     OR COALESCE(p_stripe_subscription_id, '') !~ '^sub_[A-Za-z0-9]+$'
     OR COALESCE(p_charge_id, '') !~ '^(ch|py)_[A-Za-z0-9]+$'
     OR COALESCE(p_event, '') NOT IN (
       'charge.refunded',
       'charge.dispute.created',
       'charge.dispute.funds_withdrawn',
       'charge.dispute.closed',
       'charge.dispute.closed:lost',
       'charge.dispute.closed:won',
       'charge.dispute.funds_reinstated'
     ) THEN
    RAISE EXCEPTION 'Invalid VIP reversal';
  END IF;

  SELECT COALESCE(
    (SELECT a.user_id FROM public.vip_signup_promo_awards a
      WHERE a.stripe_invoice_id = p_stripe_invoice_id AND a.stripe_subscription_id = p_stripe_subscription_id LIMIT 1),
    (SELECT a.user_id FROM public.vip_renewal_promo_awards a
      WHERE a.stripe_invoice_id = p_stripe_invoice_id AND a.stripe_subscription_id = p_stripe_subscription_id LIMIT 1),
    (SELECT s.user_id FROM public.vip_subscriptions s
      WHERE s.stripe_subscription_id = p_stripe_subscription_id LIMIT 1)
  ) INTO v_pre_user;

  IF v_pre_user IS NOT NULL THEN
    PERFORM 1 FROM public.profiles p WHERE p.id = v_pre_user FOR NO KEY UPDATE;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
  IF EXISTS (
    SELECT 1 FROM public.vip_paid_invoice_terms t
     WHERE t.stripe_invoice_id = p_stripe_invoice_id
       AND (t.stripe_subscription_id <> p_stripe_subscription_id
         OR (t.charge_id IS NOT NULL AND t.charge_id <> p_charge_id))) THEN
    RAISE EXCEPTION 'Reversal conflicts with original VIP payment';
  END IF;

  SELECT a.user_id INTO v_user FROM public.vip_signup_promo_awards a
   WHERE a.stripe_invoice_id = p_stripe_invoice_id AND a.stripe_subscription_id = p_stripe_subscription_id;
  IF NOT FOUND THEN
    SELECT a.user_id INTO v_user FROM public.vip_renewal_promo_awards a
     WHERE a.stripe_invoice_id = p_stripe_invoice_id AND a.stripe_subscription_id = p_stripe_subscription_id;
  END IF;
  IF NOT FOUND THEN
    SELECT s.user_id INTO v_user FROM public.vip_subscriptions s
     WHERE s.stripe_subscription_id = p_stripe_subscription_id;
  END IF;
  IF v_user IS NULL THEN
    RETURN false;
  END IF;
  IF v_user IS DISTINCT FROM v_pre_user THEN
    PERFORM 1 FROM public.profiles p WHERE p.id = v_user FOR NO KEY UPDATE;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || v_user::text, 0));

  IF p_event IN ('charge.dispute.closed:won', 'charge.dispute.funds_reinstated') THEN
    -- A dispute hold ends when the money is ours again. An ordinary chargeback
    -- withdraws the funds when it opens and returns them in a separate event
    -- after a win, in either order, so both facts are kept on the hold and the
    -- second one to arrive ends it. A refund never comes back.
    IF p_event = 'charge.dispute.funds_reinstated' THEN
      UPDATE public.financial_alerts f
         SET context = COALESCE(f.context, '{}'::jsonb) || jsonb_build_object('funds_reinstated', true)
       WHERE f.source = 'vip_promo_reversal'
         AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;
    END IF;
    SELECT COALESCE(bool_or(
             COALESCE((f.context ->> 'refunded')::boolean, false)
             OR COALESCE(f.context ->> 'event', '') = 'charge.refunded'
             OR COALESCE(f.context ->> 'latest_event', '') = 'charge.refunded'), false),
           COALESCE(bool_or(
             COALESCE((f.context ->> 'funds_withdrawn')::boolean, false)
             OR COALESCE(f.context ->> 'event', '') = 'charge.dispute.funds_withdrawn'
             OR COALESCE(f.context ->> 'latest_event', '') = 'charge.dispute.funds_withdrawn'), false),
           COALESCE(bool_or(COALESCE((f.context ->> 'funds_reinstated')::boolean, false)), false)
      INTO v_refunded, v_withdrawn, v_reinstated
      FROM public.financial_alerts f
     WHERE f.source = 'vip_promo_reversal'
       AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;

    IF NOT v_refunded AND (NOT v_withdrawn OR v_reinstated) THEN
      UPDATE public.vip_signup_promo_awards
         SET reversed_at = NULL,
             updated_at = clock_timestamp()
       WHERE stripe_invoice_id = p_stripe_invoice_id
         AND reversed_at IS NOT NULL;

      UPDATE public.vip_renewal_promo_awards
         SET reversed_at = NULL,
             updated_at = clock_timestamp()
       WHERE stripe_invoice_id = p_stripe_invoice_id
         AND reversed_at IS NOT NULL;

      UPDATE public.financial_alerts f
         SET resolved = true,
             resolved_at = clock_timestamp(),
             resolution = 'Stripe dispute won and no money is missing: nothing was refunded, and any withdrawn funds were returned.'
       WHERE f.source = 'vip_promo_reversal'
         AND NOT f.resolved
         AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;
    END IF;
    RETURN true;
  END IF;

  UPDATE public.vip_signup_promo_awards
     SET reversed_at = COALESCE(reversed_at, clock_timestamp()),
         updated_at = clock_timestamp()
   WHERE stripe_invoice_id = p_stripe_invoice_id
     AND reversed_at IS NULL;

  UPDATE public.vip_renewal_promo_awards
     SET reversed_at = COALESCE(reversed_at, clock_timestamp()),
         updated_at = clock_timestamp()
   WHERE stripe_invoice_id = p_stripe_invoice_id
     AND reversed_at IS NULL;

  IF EXISTS (
    SELECT 1 FROM public.financial_alerts f
     WHERE f.source = 'vip_promo_reversal'
       AND NOT f.resolved
       AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id
  ) THEN
    UPDATE public.financial_alerts f
       SET context = COALESCE(f.context, '{}'::jsonb) || jsonb_build_object(
             'latest_event', p_event,
             'funds_withdrawn',
             COALESCE((f.context ->> 'funds_withdrawn')::boolean, false)
             OR p_event IN ('charge.refunded', 'charge.dispute.funds_withdrawn'),
             'refunded',
             COALESCE((f.context ->> 'refunded')::boolean, false)
             OR COALESCE(f.context ->> 'event', '') = 'charge.refunded'
             OR COALESCE(f.context ->> 'latest_event', '') = 'charge.refunded'
             OR p_event = 'charge.refunded'
           )
     WHERE f.source = 'vip_promo_reversal'
       AND NOT f.resolved
       AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;
  ELSE
    INSERT INTO public.financial_alerts (severity, source, message, context)
    VALUES (
      'critical',
      'vip_promo_reversal',
      'A paid VIP invoice was refunded or disputed. Review already delivered benefits.',
      jsonb_build_object(
        'user_id', v_user,
        'stripe_invoice_id', p_stripe_invoice_id,
        'stripe_subscription_id', p_stripe_subscription_id,
        'event', p_event,
        'latest_event', p_event,
        'funds_withdrawn', p_event IN ('charge.refunded', 'charge.dispute.funds_withdrawn'),
        'refunded', p_event = 'charge.refunded',
        'charge_id', p_charge_id
      )
    );
  END IF;
  RETURN true;
END;
$function$;

DO $post$
BEGIN
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure)
     IS DISTINCT FROM 'fbff8e3cb34f359649a769bf74d123f4' THEN
    RAISE EXCEPTION 'post-apply failed: fn_sp_vip_promo_payment_reversed is not the new body';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: fn_sp_vip_promo_payment_reversed grants changed';
  END IF;
END $post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK: reinstall fn_sp_vip_promo_payment_reversed from 20261221203010
-- with the (ch|py)_ charge check of Club Arena 20261223142406, in a new
-- migration.
-- ═══════════════════════════════════════════════════════════════════════
