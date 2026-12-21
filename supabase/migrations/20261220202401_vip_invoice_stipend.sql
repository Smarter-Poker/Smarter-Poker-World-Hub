-- TIER: 3
-- AUTHOR: World Hub VIP
-- AFFECTS: fn_sp_vip_renewal_promo_award
-- IRREVERSIBLE: no, undo only before any renewal receipts exist.
-- WHY: A delayed February payment and a March renewal could share one
-- Chicago month posting. Reproduced by vip-paid-settlement.test.mjs.
-- HOW: Bind monthly credits to their paid invoice. Preserve annual stipend
-- identity, journal verification, daily issuance limits and service ACL.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
      IS DISTINCT FROM 'c6db86e5f1ae47aeec69530e1f94d5f4' THEN
    RAISE EXCEPTION 'VIP renewal function changed since review';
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
  v_month text;
  v_ref text;
  v_stipend jsonb;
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

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
  IF EXISTS (SELECT 1 FROM public.financial_alerts f
              WHERE f.source = 'vip_promo_reversal'
                AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'payment_reversed');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.vip_subscriptions s
     WHERE s.user_id = p_user_id AND s.stripe_subscription_id = p_stripe_subscription_id
       AND s.status = 'active' AND s.price_usd * 100 = p_amount_paid_cents
       AND ((s.tier = 'monthly' AND p_amount_paid_cents IN (1999, 2000))
         OR (s.tier = 'yearly' AND p_amount_paid_cents IN (19999, 20000)))) THEN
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

  -- A monthly payment earns one stipend per invoice, even if two cycles
  -- settle in March. Only annual plans share the calendar stipend key.
  -- A refused award is never proof of a previous credit. Check the journal,
  -- including owner, amount and action. A failure rolls back partial credit.
  IF v_err IS DISTINCT FROM 'frozen' AND v_row.diamonds = 0 THEN
    v_month := to_char(p_paid_at AT TIME ZONE 'America/Chicago', 'YYYY-MM');
    v_ref := CASE WHEN p_amount_paid_cents IN (1999,2000)
      THEN 'vip_renewal_' || p_stripe_invoice_id
      ELSE 'vip_stipend_' || p_user_id::text || '_' || v_month END;
    BEGIN
      v_stipend := public.award_diamonds_v2(p_user_id, 'vip_stipend', v_ref, NULL,
        jsonb_build_object('source','vip_renewal','stripe_invoice_id',p_stripe_invoice_id,'month',v_month));
      IF NOT (SELECT count(*) = 1 AND count(*) FILTER (
           WHERE t.transaction_type = 'vip_stipend' AND t.amount = 500
             AND (p_amount_paid_cents IN (19999,20000)
                  OR t.metadata ->> 'stripe_invoice_id' = p_stripe_invoice_id)) = 1
         FROM public.diamond_transactions t
         WHERE t.user_id = p_user_id AND t.reference_id = v_ref) THEN
        RAISE EXCEPTION 'VIP stipend not verified: %', COALESCE(v_stipend ->> 'reason','unknown');
      END IF;
      UPDATE public.vip_renewal_promo_awards SET diamonds = 500, stipend_reference_id = v_ref
       WHERE stripe_invoice_id = p_stripe_invoice_id;
      v_row.diamonds := 500;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      v_err := 'stipend_error: ' || v_err;
    END;
  END IF;

  IF v_err IS NULL THEN
    -- The player's own Midway Union club, most recent active membership first.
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
    BEGIN
      v_payment := public.fn_promo_disburse(
        'union', v_union, 'player', p_user_id, v_amount,
        format('VIP Renewal - 20 promo chips from the Midway Union in %s', COALESCE(v_club_name, 'your club')),
        v_club, v_row.op_id);
      IF NOT COALESCE((v_payment ->> 'success')::boolean, false) THEN
        v_err := 'disburse_refused: ' || COALESCE(v_payment ->> 'error', 'unknown');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      v_err := 'disburse_error: ' || v_err;
    END;
  END IF;

  IF v_err IS NOT NULL THEN
    UPDATE public.vip_renewal_promo_awards
       SET status = CASE WHEN v_err IN ('frozen', 'chip_dumping_disqualified', 'no_union_club')
                         THEN v_err ELSE 'failed' END,
           club_id = v_club, last_error = v_err, updated_at = clock_timestamp()
     WHERE stripe_invoice_id = p_stripe_invoice_id;
    -- PAID_RENEWAL_CHIPS_ALERT_20261218: a paid renewal whose chips did not land is a
    -- critical alert (one open per invoice), never a silent row. 'frozen' is an engine
    -- break: the webhook answers Stripe with an error and Stripe sends it again.
    IF v_err <> 'frozen' AND NOT EXISTS (
      SELECT 1 FROM public.financial_alerts f
       WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
         AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
      INSERT INTO public.financial_alerts (severity, source, message, context)
      VALUES ('critical', 'vip_renewal_promo_chips',
              'A paid VIP renewal did not receive its full 500 Diamonds and 20 promo chips.',
              jsonb_build_object('user_id', p_user_id, 'stripe_invoice_id', p_stripe_invoice_id, 'status', v_err));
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

  BEGIN
    PERFORM public.fn_raise_notification(
      p_user_id,
      'vip_renewal_chips',
      format('20 VIP Promo Chips Added To Your %s Wallet', COALESCE(v_club_name, 'Club')),
      format('Thanks For Renewing VIP. 20 Promo Chips From The Midway Union Are Ready In %s.', COALESCE(v_club_name, 'Your Club')),
      '/hub/club-arena',
      jsonb_build_object('amount', v_amount, 'club_id', v_club, 'club', v_club_name,
                         'op_id', v_row.op_id, 'stripe_invoice_id', p_stripe_invoice_id));
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN jsonb_build_object(
    'success', true, 'diamonds', v_row.diamonds,
    'status', CASE WHEN COALESCE((v_payment ->> 'replayed')::boolean, false) THEN 'already_awarded' ELSE 'awarded' END,
    'amount', v_amount, 'club_id', v_club, 'club', v_club_name,
    'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')::uuid, 'op_id', v_row.op_id);
END;
$function$;

DO $post$
DECLARE
  routine constant regprocedure := 'public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure;
BEGIN
  IF md5(pg_get_functiondef(routine)) IS DISTINCT FROM '0f5d2e83d1f9c29be2fcdd3c945ee7c9'
     OR NOT has_function_privilege('service_role',routine,'EXECUTE')
     OR has_function_privilege('anon',routine,'EXECUTE')
     OR has_function_privilege('authenticated',routine,'EXECUTE')
     OR (SELECT count(*) FROM pg_constraint
         WHERE conrelid='public.vip_renewal_promo_awards'::regclass AND convalidated
           AND conname IN ('vip_renewal_stipend_receipt','vip_one_renewal_per_stipend')) <> 2 THEN
    RAISE EXCEPTION 'VIP renewal function, access or stipend constraints failed verification';
  END IF;
END $post$;
COMMIT;

-- ROLLBACK: before receipts exist, then roll back the invoice constraint migration.
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- SET LOCAL statement_timeout = '20s';
-- LOCK TABLE public.vip_renewal_promo_awards IN ACCESS EXCLUSIVE MODE;
-- DO $pre$
-- BEGIN
--   IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
--       IS DISTINCT FROM '0f5d2e83d1f9c29be2fcdd3c945ee7c9' THEN
--     RAISE EXCEPTION 'VIP renewal function changed since review';
--   END IF;
--   IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards) THEN
--     RAISE EXCEPTION 'Preserve existing renewal receipts and review their reference keys before proceeding';
--   END IF;
-- END $pre$;
-- CREATE OR REPLACE FUNCTION public.fn_sp_vip_renewal_promo_award(p_user_id uuid, p_stripe_subscription_id text, p_stripe_invoice_id text, p_amount_paid_cents integer, p_paid_at timestamp with time zone)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'pg_temp'
-- AS $function$
-- DECLARE
--   v_union constant uuid := 'fade0000-0000-0000-0000-000000000001';
--   v_amount constant numeric := 20;
--   v_row public.vip_renewal_promo_awards%ROWTYPE;
--   v_club uuid;
--   v_club_name text;
--   v_payment jsonb;
--   v_err text;
--   v_month text;
--   v_ref text;
--   v_stipend jsonb;
-- BEGIN
--   IF NOT public.fn_caller_is_engine() THEN
--     RAISE EXCEPTION 'fn_sp_vip_renewal_promo_award is service_role only' USING ERRCODE = '42501';
--   END IF;
--   IF p_user_id IS NULL
--      OR COALESCE(p_stripe_subscription_id, '') !~ '^sub_[A-Za-z0-9]+$'
--      OR COALESCE(p_stripe_invoice_id, '') !~ '^in_[A-Za-z0-9]+$'
--      OR COALESCE(p_amount_paid_cents, 0) <= 0
--      OR p_paid_at IS NULL THEN
--     RETURN jsonb_build_object('success', false, 'status', 'invalid_request');
--   END IF;
--
--   PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
--   IF EXISTS (SELECT 1 FROM public.financial_alerts f
--               WHERE f.source = 'vip_promo_reversal'
--                 AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
--     RETURN jsonb_build_object('success', false, 'status', 'payment_reversed');
--   END IF;
--   IF NOT EXISTS (
--     SELECT 1 FROM public.vip_subscriptions s
--      WHERE s.user_id = p_user_id AND s.stripe_subscription_id = p_stripe_subscription_id
--        AND s.status = 'active' AND s.price_usd * 100 = p_amount_paid_cents
--        AND ((s.tier = 'monthly' AND p_amount_paid_cents IN (1999, 2000))
--          OR (s.tier = 'yearly' AND p_amount_paid_cents IN (19999, 20000)))) THEN
--     RETURN jsonb_build_object('success', false, 'status', 'subscription_mismatch');
--   END IF;
--   PERFORM pg_advisory_xact_lock(hashtextextended('vip-renewal-chips:' || p_stripe_invoice_id, 0));
--
--   INSERT INTO public.vip_renewal_promo_awards
--     (stripe_invoice_id, user_id, stripe_subscription_id, amount_paid_cents, paid_at, op_id)
--   VALUES (p_stripe_invoice_id, p_user_id, p_stripe_subscription_id, p_amount_paid_cents, p_paid_at,
--           md5('vip-renewal-chips:' || p_stripe_invoice_id)::uuid)
--   ON CONFLICT (stripe_invoice_id) DO NOTHING;
--
--   SELECT * INTO v_row FROM public.vip_renewal_promo_awards a
--    WHERE a.stripe_invoice_id = p_stripe_invoice_id FOR UPDATE;
--   IF v_row.user_id <> p_user_id OR v_row.stripe_subscription_id <> p_stripe_subscription_id THEN
--     RETURN jsonb_build_object('success', false, 'status', 'invoice_owner_mismatch');
--   END IF;
--   IF v_row.paid_at IS DISTINCT FROM p_paid_at OR v_row.amount_paid_cents IS DISTINCT FROM p_amount_paid_cents
--      OR v_row.reversed_at IS NOT NULL THEN
--     RETURN jsonb_build_object('success', false, 'status', 'invoice_mismatch');
--   END IF;
--   IF v_row.status = 'awarded' AND v_row.diamonds = 500 THEN
--     RETURN jsonb_build_object('success', true, 'status', 'already_awarded', 'amount', v_row.chips,
--                               'diamonds', v_row.diamonds, 'transaction_id', v_row.transaction_id);
--   END IF;
--
--   IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
--     v_err := 'frozen';
--   ELSIF smarter_private.bankroll_challenge_has_chip_dumping(p_user_id) THEN
--     v_err := 'chip_dumping_disqualified';
--   END IF;
--
--   -- One Chicago calendar month key shared with the existing yearly stipend.
--   -- A refused award is never proof of a previous credit. Check the journal,
--   -- including owner, amount and action. A failure rolls back partial credit.
--   IF v_err IS DISTINCT FROM 'frozen' AND v_row.diamonds = 0 THEN
--     v_month := to_char(p_paid_at AT TIME ZONE 'America/Chicago', 'YYYY-MM');
--     v_ref := 'vip_stipend_' || p_user_id::text || '_' || v_month;
--     BEGIN
--       v_stipend := public.award_diamonds_v2(p_user_id, 'vip_stipend', v_ref, NULL,
--         jsonb_build_object('source','vip_renewal','stripe_invoice_id',p_stripe_invoice_id,'month',v_month));
--       IF NOT EXISTS (SELECT 1 FROM public.diamond_transactions t
--          WHERE t.user_id = p_user_id AND t.reference_id = v_ref
--            AND t.transaction_type = 'vip_stipend' AND t.amount = 500) THEN
--         RAISE EXCEPTION 'VIP stipend not verified: %', COALESCE(v_stipend ->> 'reason','unknown');
--       END IF;
--       UPDATE public.vip_renewal_promo_awards SET diamonds = 500, stipend_reference_id = v_ref
--        WHERE stripe_invoice_id = p_stripe_invoice_id;
--       v_row.diamonds := 500;
--     EXCEPTION WHEN OTHERS THEN
--       GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
--       v_err := 'stipend_error: ' || v_err;
--     END;
--   END IF;
--
--   IF v_err IS NULL THEN
--     -- The player's own Midway Union club, most recent active membership first.
--     SELECT cm.club_id INTO v_club
--       FROM public.club_members cm
--       JOIN public.union_clubs uc ON uc.club_id = cm.club_id AND uc.union_id = v_union
--      WHERE cm.user_id = p_user_id
--        AND cm.role <> 'owner' AND COALESCE(cm.is_active, true)
--        AND COALESCE(cm.status, 'active') IN ('active', 'approved')
--        AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
--      ORDER BY cm.joined_at DESC NULLS LAST, cm.created_at DESC NULLS LAST
--      LIMIT 1;
--     IF v_club IS NULL THEN
--       v_err := 'no_union_club';
--     END IF;
--   END IF;
--
--   IF v_err IS NULL THEN
--     SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id = v_club;
--     BEGIN
--       v_payment := public.fn_promo_disburse(
--         'union', v_union, 'player', p_user_id, v_amount,
--         format('VIP Renewal - 20 promo chips from the Midway Union in %s', COALESCE(v_club_name, 'your club')),
--         v_club, v_row.op_id);
--       IF NOT COALESCE((v_payment ->> 'success')::boolean, false) THEN
--         v_err := 'disburse_refused: ' || COALESCE(v_payment ->> 'error', 'unknown');
--       END IF;
--     EXCEPTION WHEN OTHERS THEN
--       GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
--       v_err := 'disburse_error: ' || v_err;
--     END;
--   END IF;
--
--   IF v_err IS NOT NULL THEN
--     UPDATE public.vip_renewal_promo_awards
--        SET status = CASE WHEN v_err IN ('frozen', 'chip_dumping_disqualified', 'no_union_club')
--                          THEN v_err ELSE 'failed' END,
--            club_id = v_club, last_error = v_err, updated_at = clock_timestamp()
--      WHERE stripe_invoice_id = p_stripe_invoice_id;
--     -- PAID_RENEWAL_CHIPS_ALERT_20261218: a paid renewal whose chips did not land is a
--     -- critical alert (one open per invoice), never a silent row. 'frozen' is an engine
--     -- break: the webhook answers Stripe with an error and Stripe sends it again.
--     IF v_err <> 'frozen' AND NOT EXISTS (
--       SELECT 1 FROM public.financial_alerts f
--        WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
--          AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
--       INSERT INTO public.financial_alerts (severity, source, message, context)
--       VALUES ('critical', 'vip_renewal_promo_chips',
--               'A paid VIP renewal did not receive its full 500 Diamonds and 20 promo chips.',
--               jsonb_build_object('user_id', p_user_id, 'stripe_invoice_id', p_stripe_invoice_id, 'status', v_err));
--     END IF;
--     RETURN jsonb_build_object('success', false, 'status', v_err, 'amount', 0, 'diamonds', v_row.diamonds);
--   END IF;
--
--   UPDATE public.vip_renewal_promo_awards
--      SET status = 'awarded', club_id = v_club,
--          transaction_id = NULLIF(v_payment ->> 'transaction_id', '')::uuid,
--          awarded_at = clock_timestamp(), last_error = NULL, updated_at = clock_timestamp()
--    WHERE stripe_invoice_id = p_stripe_invoice_id;
--   UPDATE public.financial_alerts f
--      SET resolved = true, resolved_at = clock_timestamp(), resolution = 'The 20 promo chips were paid.'
--    WHERE f.source = 'vip_renewal_promo_chips' AND NOT f.resolved
--      AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;
--
--   BEGIN
--     PERFORM public.fn_raise_notification(
--       p_user_id,
--       'vip_renewal_chips',
--       format('20 VIP Promo Chips Added To Your %s Wallet', COALESCE(v_club_name, 'Club')),
--       format('Thanks For Renewing VIP. 20 Promo Chips From The Midway Union Are Ready In %s.', COALESCE(v_club_name, 'Your Club')),
--       '/hub/club-arena',
--       jsonb_build_object('amount', v_amount, 'club_id', v_club, 'club', v_club_name,
--                          'op_id', v_row.op_id, 'stripe_invoice_id', p_stripe_invoice_id));
--   EXCEPTION WHEN OTHERS THEN
--     NULL;
--   END;
--
--   RETURN jsonb_build_object(
--     'success', true, 'diamonds', v_row.diamonds,
--     'status', CASE WHEN COALESCE((v_payment ->> 'replayed')::boolean, false) THEN 'already_awarded' ELSE 'awarded' END,
--     'amount', v_amount, 'club_id', v_club, 'club', v_club_name,
--     'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')::uuid, 'op_id', v_row.op_id);
-- END;
-- $function$;
-- COMMIT;
