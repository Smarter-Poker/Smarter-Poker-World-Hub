-- ═══════════════════════════════════════════════════════════════════════
-- TIER:         3
-- AUTHOR:       Claude (World Hub VIP money audit, 2026-12-26)
-- AFFECTS:      public.fn_sp_vip_renewal_promo_award,
--               public.fn_sp_vip_promo_payment_reversed
-- IRREVERSIBLE: no (ROLLBACK section below)
--
-- WHY:
--   A member who paid $20 while the promo fund was short is owed 20 chips. The
--   daily retry first asked whether the subscription is active today, so a
--   member who cancelled before the fund was refilled was refused for ever:
--   the chips were lost and the alert could never close. Two more ends were
--   missing: a retry that did pay left the failed Stripe event and its page
--   open, and a refund left "20 promo chips owed" open.
--
-- HOW:
--   - A renewal already recorded with the charge that paid it is judged by that
--     record. A new invoice still needs an active, matching subscription.
--   - Paying the chips closes the unconfirmed-payment alert and completes the
--     failed events of that invoice.
--   - A refund closes the owed-chips alert. A dispute does not.
--   - Amounts, order, locks, idempotency and grants are unchanged. No stored
--     row is changed.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
     IS DISTINCT FROM '132324ab7cdaa8f15c7cc2fac433b174'
     OR md5(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure))
     IS DISTINCT FROM '32274c07fdebaef23464606a67e3c984' THEN
    RAISE EXCEPTION 'pre-flight failed: a VIP money function changed since it was read';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.stripe_webhook_events'::regclass
                    AND attname = 'stripe_invoice_id' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'pre-flight failed: a failed Stripe event does not name its invoice yet';
  END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.fn_sp_vip_renewal_promo_award(p_user_id uuid, p_stripe_subscription_id text, p_stripe_invoice_id text, p_amount_paid_cents integer, p_paid_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_union constant uuid := 'fade0000-0000-0000-0000-000000000001';
  v_amount constant numeric := 20;
  v_row public.vip_renewal_promo_awards%ROWTYPE;
  v_club uuid;
  v_club_name text;
  v_payment jsonb;
  v_err text;
  v_state text;
  v_try integer := 0;
  v_month text;
  v_ref text;
  v_stipend jsonb;
  v_missing text;
  v_confirmed boolean := false;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_sp_vip_renewal_promo_award is service_role only' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL
     OR COALESCE(p_stripe_subscription_id, '') !~ '^sub_[A-Za-z0-9]+$'
     OR COALESCE(p_stripe_invoice_id, '') !~ '^in_[A-Za-z0-9]+$'
     OR COALESCE(p_amount_paid_cents, 0) <= 0
     OR p_paid_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_request');
  END IF;

  PERFORM 1 FROM public.profiles p WHERE p.id = p_user_id FOR NO KEY UPDATE;

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
  IF EXISTS (SELECT 1 FROM public.financial_alerts f
              WHERE f.source = 'vip_promo_reversal'
                AND NOT f.resolved
                AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'payment_reversed');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.vip_subscriptions s
     WHERE s.user_id = p_user_id AND s.stripe_subscription_id = p_stripe_subscription_id
       AND s.status = 'active' AND s.price_usd * 100 = p_amount_paid_cents
       AND ((s.tier = 'monthly' AND p_amount_paid_cents IN (1999, 2000))
         OR (s.tier = 'yearly' AND p_amount_paid_cents IN (19999, 20000))))
     -- A renewal already on record, with the Stripe charge that paid it, is owed
     -- whatever became of the subscription since: cancelled, lapsed or replaced.
     AND NOT EXISTS (
    SELECT 1 FROM public.vip_renewal_promo_awards a
      JOIN public.vip_paid_invoice_terms t ON t.stripe_invoice_id = a.stripe_invoice_id
       AND t.user_id = a.user_id AND t.stripe_subscription_id = a.stripe_subscription_id
       AND t.paid_at = a.paid_at AND t.kind = 'renewal' AND t.charge_id IS NOT NULL
     WHERE a.stripe_invoice_id = p_stripe_invoice_id AND a.user_id = p_user_id
       AND a.stripe_subscription_id = p_stripe_subscription_id
       AND a.amount_paid_cents = p_amount_paid_cents AND a.paid_at = p_paid_at
       AND a.reversed_at IS NULL) THEN
    RETURN jsonb_build_object('success', false, 'status', 'subscription_mismatch');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vip-renewal-chips:' || p_stripe_invoice_id, 0));

  INSERT INTO public.vip_renewal_promo_awards
    (stripe_invoice_id, user_id, stripe_subscription_id, amount_paid_cents, paid_at, op_id)
  VALUES (p_stripe_invoice_id, p_user_id, p_stripe_subscription_id, p_amount_paid_cents, p_paid_at,
          md5('vip-renewal-chips:' || p_stripe_invoice_id)::uuid)
  ON CONFLICT (stripe_invoice_id) DO NOTHING;

  SELECT * INTO v_row FROM public.vip_renewal_promo_awards a
   WHERE a.stripe_invoice_id = p_stripe_invoice_id FOR UPDATE;
  IF v_row.user_id <> p_user_id OR v_row.stripe_subscription_id <> p_stripe_subscription_id THEN
    RETURN jsonb_build_object('success', false, 'status', 'invoice_owner_mismatch');
  END IF;
  IF v_row.paid_at IS DISTINCT FROM p_paid_at OR v_row.amount_paid_cents IS DISTINCT FROM p_amount_paid_cents
     OR v_row.reversed_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'invoice_mismatch');
  END IF;
  IF v_row.status = 'awarded' AND v_row.diamonds = 500 THEN
    RETURN jsonb_build_object('success', true, 'status', 'already_awarded', 'amount', v_row.chips,
                              'diamonds', v_row.diamonds, 'transaction_id', v_row.transaction_id);
  END IF;

  IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
    v_err := 'frozen';
  ELSIF smarter_private.bankroll_challenge_has_chip_dumping(p_user_id) THEN
    v_err := 'chip_dumping_disqualified';
  END IF;

  IF v_err IS DISTINCT FROM 'frozen' AND v_row.diamonds = 0 THEN
    v_month := to_char(p_paid_at AT TIME ZONE 'America/Chicago', 'YYYY-MM');
    v_ref := CASE WHEN p_amount_paid_cents IN (1999,2000)
      THEN 'vip_renewal_' || p_stripe_invoice_id
      ELSE 'vip_stipend_' || p_user_id::text || '_' || v_month END;
    BEGIN
      v_stipend := public.award_diamonds_v2(p_user_id, 'vip_stipend', v_ref, NULL,
        jsonb_build_object('source','vip_renewal','stripe_invoice_id',p_stripe_invoice_id,'month',v_month));
      IF COALESCE(v_stipend ->> 'reason', '') = 'diamond_issuance_frozen' THEN
        v_err := 'frozen';
      ELSIF NOT (SELECT count(*) = 1 AND count(*) FILTER (
           WHERE t.transaction_type = 'vip_stipend' AND t.amount = 500
             AND (p_amount_paid_cents IN (19999,20000)
                  OR t.metadata ->> 'stripe_invoice_id' = p_stripe_invoice_id)) = 1
         FROM public.diamond_transactions t
         WHERE t.user_id = p_user_id AND t.reference_id = v_ref) THEN
        RAISE EXCEPTION 'VIP stipend not verified: %', COALESCE(v_stipend ->> 'reason','unknown');
      ELSE
        UPDATE public.vip_renewal_promo_awards SET diamonds = 500, stipend_reference_id = v_ref
         WHERE stripe_invoice_id = p_stripe_invoice_id;
        v_row.diamonds := 500;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE;
      IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
        RAISE;
      END IF;
      v_err := 'stipend_error: ' || v_err;
    END;
  END IF;

  IF v_err IS NULL THEN
    SELECT cm.club_id INTO v_club
      FROM public.club_members cm
      JOIN public.union_clubs uc ON uc.club_id = cm.club_id AND uc.union_id = v_union
     WHERE cm.user_id = p_user_id
       AND cm.role <> 'owner' AND COALESCE(cm.is_active, true)
       AND COALESCE(cm.status, 'active') IN ('active', 'approved')
       AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
     ORDER BY cm.joined_at DESC NULLS LAST, cm.created_at DESC NULLS LAST
     LIMIT 1;
    IF v_club IS NULL THEN
      v_err := 'no_union_club';
    END IF;
  END IF;

  IF v_err IS NULL THEN
    SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id = v_club;
    LOOP
      v_try := v_try + 1;
      BEGIN
        v_payment := public.fn_promo_disburse(
          'union', v_union, 'player', p_user_id, v_amount,
          format('VIP Renewal - 20 promo chips from the Midway Union in %s', COALESCE(v_club_name, 'your club')),
          v_club, v_row.op_id);
        IF NOT COALESCE((v_payment ->> 'success')::boolean, false) THEN
          v_err := 'disburse_refused: ' || COALESCE(v_payment ->> 'error', 'unknown');
        END IF;
        EXIT;
      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE;
        IF v_state = '55P03' AND v_try < 8 THEN
          PERFORM pg_sleep(0.15);
          v_err := NULL;
          CONTINUE;
        END IF;
        IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
          RAISE;
        END IF;
        v_err := 'disburse_error: ' || v_err;
        EXIT;
      END;
    END LOOP;
  END IF;

  IF v_err IS NOT NULL THEN
    UPDATE public.vip_renewal_promo_awards
       SET status = CASE WHEN v_err IN ('frozen', 'chip_dumping_disqualified', 'no_union_club')
                         THEN v_err ELSE 'failed' END,
           club_id = v_club, last_error = v_err, updated_at = clock_timestamp()
     WHERE stripe_invoice_id = p_stripe_invoice_id;
    -- The alert says what is still owed, and it ends: when the chips are paid
    -- (below), or when a person confirmed the dump that refused them. A refusal
    -- whose case is released is paid by the next daily retry.
    v_missing := CASE WHEN v_row.diamonds = 500 THEN 'its 20 promo chips (the 500 Diamonds were paid)'
                      ELSE 'its 500 Diamonds and 20 promo chips' END;
    IF v_err = 'chip_dumping_disqualified' THEN
      v_confirmed := EXISTS (
        SELECT 1 FROM public.ca_chip_dump_confirmations k
          JOIN public.ca_promo_integrity_cases c ON c.id = k.case_id
         WHERE c.source_user_id = p_user_id OR c.recipient_id = p_user_id);
    END IF;
    IF v_confirmed THEN
      UPDATE public.financial_alerts f
         SET resolved = true, resolved_at = clock_timestamp(),
             resolution = 'The chip dumping case was confirmed. The 20 promo chips stay refused.'
       WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
         AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;
    ELSIF v_err <> 'frozen' THEN
      UPDATE public.financial_alerts f
         SET message = 'A paid VIP month did not receive ' || v_missing || '.',
             context = f.context || jsonb_build_object('status', v_err, 'diamonds', v_row.diamonds)
       WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
         AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id
         AND f.context ->> 'status' IS DISTINCT FROM v_err;
      INSERT INTO public.financial_alerts (severity, source, message, context)
      SELECT 'critical', 'vip_renewal_promo_chips',
             'A paid VIP month did not receive ' || v_missing || '.',
             jsonb_build_object('user_id', p_user_id, 'stripe_invoice_id', p_stripe_invoice_id,
                                'status', v_err, 'diamonds', v_row.diamonds)
       WHERE NOT EXISTS (
         SELECT 1 FROM public.financial_alerts f
          WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
            AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id);
    END IF;
    RETURN jsonb_build_object('success', false, 'status', v_err, 'amount', 0, 'diamonds', v_row.diamonds);
  END IF;

  UPDATE public.vip_renewal_promo_awards
     SET status = 'awarded', club_id = v_club,
         transaction_id = NULLIF(v_payment ->> 'transaction_id', '')::uuid,
         awarded_at = clock_timestamp(), last_error = NULL, updated_at = clock_timestamp()
   WHERE stripe_invoice_id = p_stripe_invoice_id;
  UPDATE public.financial_alerts f
     SET resolved = true, resolved_at = clock_timestamp(), resolution = 'The 20 promo chips were paid.'
   WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
     AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;

  -- The daily job can pay after Stripe has stopped sending the event. With the
  -- charge on record this month is settled, so what its failure opened ends too.
  BEGIN
    IF EXISTS (SELECT 1 FROM public.vip_paid_invoice_terms t
                WHERE t.stripe_invoice_id = p_stripe_invoice_id AND t.user_id = p_user_id AND t.charge_id IS NOT NULL) THEN
      PERFORM smarter_private.vip_resolve_paid_invoice_alert(p_stripe_invoice_id);
      UPDATE public.stripe_webhook_events e
         SET processing_status = 'done', completed_at = clock_timestamp(), locked_at = NULL
       WHERE e.stripe_invoice_id = p_stripe_invoice_id
         AND e.processing_status IN ('failed', 'retrying', 'deferred');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
    IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
      RAISE;
    END IF;
  END;

  BEGIN
    PERFORM public.fn_raise_notification(
      p_user_id,
      'vip_renewal_chips',
      format('20 VIP Promo Chips Added To Your %s Wallet', COALESCE(v_club_name, 'Club')),
      format('Thanks For Your VIP Payment. 20 Promo Chips From The Midway Union Are Ready In %s.', COALESCE(v_club_name, 'Your Club')),
      '/hub/club-arena',
      jsonb_build_object('amount', v_amount, 'club_id', v_club, 'club', v_club_name,
                         'op_id', v_row.op_id, 'stripe_invoice_id', p_stripe_invoice_id));
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
    IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
      RAISE;
    END IF;
  END;

  RETURN jsonb_build_object(
    'success', true, 'diamonds', v_row.diamonds,
    'status', CASE WHEN COALESCE((v_payment ->> 'replayed')::boolean, false) THEN 'already_awarded' ELSE 'awarded' END,
    'amount', v_amount, 'club_id', v_club, 'club', v_club_name,
    'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')::uuid, 'op_id', v_row.op_id);
END;
$function$;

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

  -- Money that went back earns nothing more, so nothing is still owed for it.
  -- A dispute can be won, so it leaves the owed chips on the board.
  IF p_event = 'charge.refunded' THEN
    UPDATE public.financial_alerts f
       SET resolved = true, resolved_at = clock_timestamp(),
           resolution = 'The payment was refunded, so its 20 promo chips are not owed.'
     WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
       AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;
  END IF;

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
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure)
     IS DISTINCT FROM 'eacd8fd6f8eb559924a3d86f19de0bb6'
     OR (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure)
     IS DISTINCT FROM '9a9ca85639f1f7b024ff283f1fb90873' THEN
    RAISE EXCEPTION 'post-apply failed: a VIP money function is not the new body';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz) grants changed';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: public.fn_sp_vip_promo_payment_reversed(text,text,text,text) grants changed';
  END IF;
END $post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK: reinstall fn_sp_vip_renewal_promo_award from 20261226030600 and
-- fn_sp_vip_promo_payment_reversed from 20261226030500 in a new migration.
-- ═══════════════════════════════════════════════════════════════════════
