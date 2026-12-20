-- TIER: 3. VIP award settlement. No account or balance is changed at installation.
-- A paid invoice could be acknowledged while its RPC was missing or an award
-- was incomplete. A calendar job also guessed whether a renewal was paid and
-- a user's multiplier could inflate the promised fixed 500. The signed
-- payment owner now settles both parts, with durable reversal and retry proof.
-- All function bodies pinned against the installed definitions in both apps.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
DO $check$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
     IS DISTINCT FROM '4e82a7f8f606b20bd60c4e9c960b9c7e' THEN
    RAISE EXCEPTION 'pre-flight: public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz) changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
     IS DISTINCT FROM 'd7be97f7db91926a158c5d641621b2ce' THEN
    RAISE EXCEPTION 'pre-flight: public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz) changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_claim_chips(uuid)'::regprocedure))
     IS DISTINCT FROM '7f0e955d2e04df348317900e536dba02' THEN
    RAISE EXCEPTION 'pre-flight: public.fn_sp_vip_signup_promo_claim_chips(uuid) changed';
  END IF;
  IF md5(pg_get_functiondef('smarter_private.vip_signup_promo_qualified(uuid)'::regprocedure))
     IS DISTINCT FROM 'd477b6f030001504bef07129c8ca4ab3' THEN
    RAISE EXCEPTION 'pre-flight: smarter_private.vip_signup_promo_qualified(uuid) changed';
  END IF;
  IF md5(pg_get_functiondef('public.award_diamonds_v2(uuid,text,text,text,jsonb)'::regprocedure))
     IS DISTINCT FROM '4050640c2d909bfab829f4922280be24' THEN
    RAISE EXCEPTION 'pre-flight: public.award_diamonds_v2(uuid,text,text,text,jsonb) changed';
  END IF;
END;
$check$;
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('smarter_private.vip_signup_promo_note_chips(uuid,jsonb)'::regprocedure))
     IS DISTINCT FROM '41bd681dd4b54eca8d589d048cbb2dcf' THEN
    RAISE EXCEPTION 'VIP chip receipt contract changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.diamond_reward_catalog WHERE action_key='vip_stipend'
                 AND active AND diamonds=500 AND NOT counts_toward_daily_cap AND NOT lifetime) THEN
    RAISE EXCEPTION 'Unexpected VIP stipend reward configuration';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards) THEN
    RAISE EXCEPTION 'Renewal history changed: reconcile existing stipends before installing';
  END IF;
END;
$pre$;
ALTER TABLE public.vip_signup_promo_awards ADD COLUMN reversed_at timestamptz;
ALTER TABLE public.vip_renewal_promo_awards
  ADD COLUMN reversed_at timestamptz,
  ADD COLUMN diamonds smallint NOT NULL DEFAULT 0,
  ADD COLUMN stipend_reference_id text,
  ADD CONSTRAINT vip_renewal_stipend_receipt CHECK (
    (diamonds = 0 AND stipend_reference_id IS NULL AND status <> 'awarded')
    OR (diamonds = 500 AND stipend_reference_id IS NOT NULL
       AND stipend_reference_id = 'vip_stipend_' || user_id::text || '_' || to_char(paid_at AT TIME ZONE 'America/Chicago','YYYY-MM')));

-- Preserve all shared award machinery and every unrelated action byte for byte.
DO $stipend$
DECLARE
  v_def text := pg_get_functiondef('public.award_diamonds_v2(uuid,text,text,text,jsonb)'::regprocedure);
BEGIN
  EXECUTE replace(v_def,
    $old$IF p_action_key = 'daily_v1_mission'$old$,
    $new$IF p_action_key IN ('daily_v1_mission', 'vip_stipend')$new$);
END;
$stipend$;

CREATE OR REPLACE FUNCTION public.fn_sp_vip_signup_promo_award(p_user_id uuid, p_stripe_subscription_id text, p_stripe_invoice_id text, p_amount_paid_cents integer, p_paid_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.vip_signup_promo_awards%ROWTYPE;
  v_mint jsonb;
  v_chips jsonb;
  v_status text;
  v_err text;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_sp_vip_signup_promo_award is service_role only' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL
     OR COALESCE(p_stripe_subscription_id, '') !~ '^sub_[A-Za-z0-9]+$'
     OR COALESCE(p_stripe_invoice_id, '') !~ '^in_[A-Za-z0-9]+$'
     OR p_amount_paid_cents IS DISTINCT FROM 100
     OR p_paid_at IS NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_request');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
  IF EXISTS (SELECT 1 FROM public.financial_alerts f
              WHERE f.source = 'vip_promo_reversal'
                AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'payment_reversed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.vip_subscriptions s WHERE s.user_id = p_user_id
     AND s.stripe_subscription_id = p_stripe_subscription_id AND s.tier = 'monthly' AND s.status = 'active') THEN
    RETURN jsonb_build_object('success', false, 'status', 'subscription_mismatch');
  END IF;
  PERFORM public.fn_club_membership_lock(p_user_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || p_user_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_user');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-signup-promo:' || p_user_id::text, 0));

  INSERT INTO public.vip_signup_promo_awards
    (user_id, stripe_subscription_id, stripe_invoice_id, amount_paid_cents, paid_at)
  VALUES (p_user_id, p_stripe_subscription_id, p_stripe_invoice_id, p_amount_paid_cents, p_paid_at)
  ON CONFLICT DO NOTHING;

  SELECT * INTO v_row FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    -- The subscription or invoice already qualified another account.
    RETURN jsonb_build_object('success', false, 'status', 'invoice_already_used');
  END IF;
  IF v_row.stripe_invoice_id <> p_stripe_invoice_id THEN
    RETURN jsonb_build_object('success', true, 'status', 'already_qualified',
      'diamonds_status', v_row.diamonds_status, 'chips_status', v_row.chips_status);
  END IF;

  IF v_row.stripe_subscription_id IS DISTINCT FROM p_stripe_subscription_id
     OR v_row.amount_paid_cents IS DISTINCT FROM p_amount_paid_cents
     OR v_row.paid_at IS DISTINCT FROM p_paid_at OR v_row.reversed_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'invoice_mismatch');
  END IF;

  IF v_row.diamonds_status <> 'granted' THEN
    BEGIN
      v_mint := public.fn_ca_mint('diamonds', 'player', p_user_id, 500,
        'VIP 1 USD first month signup: 500 Diamonds', 'vip-signup:' || p_user_id::text, 'promotional');
      v_status := CASE WHEN COALESCE((v_mint ->> 'ok')::boolean, false) THEN 'granted'
                       ELSE 'refused' END;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      v_mint := jsonb_build_object('ok', false, 'error', v_err);
      v_status := 'error';
    END;
    UPDATE public.vip_signup_promo_awards
       SET diamonds_status = v_status, diamonds_detail = v_mint, updated_at = clock_timestamp()
     WHERE user_id = p_user_id;
  END IF;

  IF v_status = 'granted' THEN
    UPDATE public.financial_alerts f
       SET resolved = true, resolved_at = clock_timestamp(), resolution = 'The 500 Diamonds were granted.'
     WHERE f.source = 'vip_signup_promo_diamonds' AND NOT f.resolved
       AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id;
  ELSIF v_status IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.financial_alerts f WHERE f.source = 'vip_signup_promo_diamonds'
      AND NOT f.resolved AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
    INSERT INTO public.financial_alerts (severity, source, message, context)
    VALUES ('critical','vip_signup_promo_diamonds','A paid VIP signup did not receive 500 Diamonds.',
      jsonb_build_object('user_id',p_user_id,'stripe_invoice_id',p_stripe_invoice_id,'status',v_status));
  END IF;

  v_chips := public.fn_sp_vip_signup_promo_claim_chips(p_user_id);

  SELECT * INTO v_row FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id;
  RETURN jsonb_build_object(
    'success', true,
    'status', 'qualified',
    'diamonds_status', v_row.diamonds_status,
    'chips_status', v_row.chips_status,
    'diamonds', CASE WHEN v_row.diamonds_status = 'granted' THEN 500 ELSE 0 END,
    'chips', CASE WHEN v_row.chips_status = 'granted'
                  THEN COALESCE(NULLIF(v_row.chips_detail ->> 'amount', '')::numeric, 25) ELSE 0 END
  );
END;
$function$;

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

  -- One Chicago calendar month key shared with the existing yearly stipend.
  -- A refused award is never proof of a previous credit. Check the journal,
  -- including owner, amount and action. A failure rolls back partial credit.
  IF v_err IS DISTINCT FROM 'frozen' AND v_row.diamonds = 0 THEN
    v_month := to_char(p_paid_at AT TIME ZONE 'America/Chicago', 'YYYY-MM');
    v_ref := 'vip_stipend_' || p_user_id::text || '_' || v_month;
    BEGIN
      v_stipend := public.award_diamonds_v2(p_user_id, 'vip_stipend', v_ref, NULL,
        jsonb_build_object('source','vip_renewal','stripe_invoice_id',p_stripe_invoice_id,'month',v_month));
      IF NOT EXISTS (SELECT 1 FROM public.diamond_transactions t
         WHERE t.user_id = p_user_id AND t.reference_id = v_ref
           AND t.transaction_type = 'vip_stipend' AND t.amount = 500) THEN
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

CREATE OR REPLACE FUNCTION public.fn_sp_vip_signup_promo_claim_chips(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row public.vip_signup_promo_awards%ROWTYPE;
  v_chips jsonb;
  v_err text;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_sp_vip_signup_promo_claim_chips is service_role only' USING ERRCODE = '42501';
  END IF;
  PERFORM public.fn_club_membership_lock(p_user_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || p_user_id::text, 0));
  SELECT * INTO v_row FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'status', 'vip_signup_required', 'amount', 0);
  END IF;
  IF v_row.reversed_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'payment_reversed', 'amount', 0);
  END IF;
  IF v_row.chips_status = 'granted' THEN
    RETURN jsonb_build_object('success', true, 'status', 'already_granted', 'replayed', true,
      'amount', COALESCE(NULLIF(v_row.chips_detail ->> 'amount', '')::numeric, 25));
  END IF;
  BEGIN
    -- A verified 25-chip welcome award is the same entitlement. The old
    -- producers return already_claimed, so verify the original journal here
    -- and retain its IDs. Never issue a second disbursement for a prior award.
    SELECT jsonb_build_object('success', true, 'status', 'already_granted',
       'replayed', true, 'amount', 25, 'club_id', w.club_id, 'op_id', w.op_id,
       'transaction_id', w.transaction_id, 'chip_ledger_id', l.id)
      INTO v_chips
      FROM public.sp_signup_welcome_back_awards w
      JOIN public.chip_ledger l ON l.to_entity_id = w.user_id AND l.club_id = w.club_id
       AND l.from_entity_id = w.union_id AND l.amount = w.amount
       AND l.from_type = 'union_wallet' AND l.to_type = 'player_wallet'
       AND l.category = 'promo' AND l.status = 'posted'
       AND (l.correlation_id = w.op_id OR l.created_at = w.awarded_at)
     WHERE w.user_id = p_user_id AND w.status = 'awarded' AND w.amount = 25
       AND w.union_id = 'fade0000-0000-0000-0000-000000000001'::uuid
     ORDER BY l.created_at LIMIT 1;
    IF NOT FOUND THEN
      v_chips := public.fn_ca_signup_bonus(p_user_id);
    END IF;
    IF NOT COALESCE((v_chips ->> 'success')::boolean, false)
       AND v_chips ->> 'status' IN ('not_signed_up_under_kingfish', 'signed_up_before_the_law') THEN
      -- Outside the KINGS open window: the welcome-back signup chips law decides.
      v_chips := public.fn_sp_grant_promo_signup_chips(p_user_id, NULL);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    v_chips := jsonb_build_object('success', false, 'status', 'error', 'error', v_err);
  END;
  PERFORM smarter_private.vip_signup_promo_note_chips(p_user_id, v_chips);
  RETURN v_chips;
END;
$function$;

CREATE OR REPLACE FUNCTION smarter_private.vip_signup_promo_qualified(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id AND a.reversed_at IS NULL AND a.amount_paid_cents = 100);
$function$;

CREATE FUNCTION public.fn_sp_vip_promo_payment_reversed(
  p_stripe_invoice_id text, p_stripe_subscription_id text, p_event text, p_charge_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_user uuid;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'VIP reversal requires service_role' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(p_stripe_invoice_id,'') !~ '^in_[A-Za-z0-9]+$'
     OR COALESCE(p_stripe_subscription_id,'') !~ '^sub_[A-Za-z0-9]+$'
     OR COALESCE(p_charge_id,'') !~ '^ch_[A-Za-z0-9]+$'
     OR COALESCE(p_event,'') NOT IN ('charge.refunded','charge.dispute.created',
                                  'charge.dispute.funds_withdrawn','charge.dispute.closed') THEN
    RAISE EXCEPTION 'Invalid VIP reversal';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
  SELECT a.user_id INTO v_user FROM public.vip_signup_promo_awards a
   WHERE a.stripe_invoice_id = p_stripe_invoice_id AND a.stripe_subscription_id = p_stripe_subscription_id;
  IF NOT FOUND THEN
    SELECT a.user_id INTO v_user FROM public.vip_renewal_promo_awards a
     WHERE a.stripe_invoice_id = p_stripe_invoice_id AND a.stripe_subscription_id = p_stripe_subscription_id;
  END IF;
  IF NOT FOUND THEN
    -- The projection can land before the award. Unadmitted (compensated)
    -- signups and unrelated subscriptions have no ledger or award to flag.
    SELECT s.user_id INTO v_user FROM public.vip_subscriptions s
     WHERE s.stripe_subscription_id = p_stripe_subscription_id;
  END IF;
  IF v_user IS NULL THEN RETURN false; END IF;

  -- All direct signup/chip claim paths share this lock and qualification.
  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || v_user::text, 0));
  UPDATE public.vip_signup_promo_awards SET reversed_at = clock_timestamp()
   WHERE stripe_invoice_id = p_stripe_invoice_id AND reversed_at IS NULL;
  UPDATE public.vip_renewal_promo_awards SET reversed_at = clock_timestamp()
   WHERE stripe_invoice_id = p_stripe_invoice_id AND reversed_at IS NULL;
  IF NOT EXISTS (SELECT 1 FROM public.financial_alerts f WHERE f.source = 'vip_promo_reversal'
                 AND f.context ->> 'stripe_invoice_id' = p_stripe_invoice_id) THEN
    INSERT INTO public.financial_alerts (severity,source,message,context)
    VALUES ('critical','vip_promo_reversal','A paid VIP invoice was refunded or disputed. Review already delivered benefits.',
      jsonb_build_object('user_id',v_user,'stripe_invoice_id',p_stripe_invoice_id,
        'stripe_subscription_id',p_stripe_subscription_id,'event',p_event,'charge_id',p_charge_id));
  END IF;
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_sp_vip_promo_payment_reversed(text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_vip_promo_payment_reversed(text,text,text,text) TO service_role;

-- The phone and club membership triggers call the welcome producer
-- directly. Persist the grant on the paid receipt in the SAME transaction.
CREATE FUNCTION smarter_private.vip_note_welcome_chips()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.amount = 25 AND NEW.union_id = 'fade0000-0000-0000-0000-000000000001'::uuid
     AND NEW.op_id IN (md5('kingfish-signup-bonus:' || NEW.user_id::text)::uuid,
                       md5('signup-welcome-back:' || NEW.user_id::text)::uuid)
     AND EXISTS (SELECT 1 FROM public.vip_signup_promo_awards a
                  WHERE a.user_id = NEW.user_id AND a.chips_status <> 'granted'
                    AND a.amount_paid_cents = 100 AND a.reversed_at IS NULL
                    AND a.paid_at <= NEW.awarded_at) THEN
    PERFORM smarter_private.vip_signup_promo_note_chips(NEW.user_id,
      jsonb_build_object('success',true,'status','granted','amount',NEW.amount,
        'club_id',NEW.club_id,'op_id',NEW.op_id,'transaction_id',NEW.transaction_id));
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION smarter_private.vip_note_welcome_chips() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER vip_note_welcome_chips
AFTER INSERT OR UPDATE OF status ON public.sp_signup_welcome_back_awards
FOR EACH ROW WHEN (NEW.status = 'awarded') EXECUTE FUNCTION smarter_private.vip_note_welcome_chips();

DO $check$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
     IS DISTINCT FROM '3730367d2d3ab19508665bddc786c893' THEN
    RAISE EXCEPTION 'post-apply: public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz) changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
     IS DISTINCT FROM 'c6db86e5f1ae47aeec69530e1f94d5f4' THEN
    RAISE EXCEPTION 'post-apply: public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz) changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_claim_chips(uuid)'::regprocedure))
     IS DISTINCT FROM '91c85a8bb86c368a4902107eb5efb982' THEN
    RAISE EXCEPTION 'post-apply: public.fn_sp_vip_signup_promo_claim_chips(uuid) changed';
  END IF;
  IF md5(pg_get_functiondef('smarter_private.vip_signup_promo_qualified(uuid)'::regprocedure))
     IS DISTINCT FROM '3e11e0a079708e9a1152a1e50389b36f' THEN
    RAISE EXCEPTION 'post-apply: smarter_private.vip_signup_promo_qualified(uuid) changed';
  END IF;
  IF md5(pg_get_functiondef('public.award_diamonds_v2(uuid,text,text,text,jsonb)'::regprocedure))
     IS DISTINCT FROM '1ddaa4a48a0f072088dfd9e1979f3897' THEN
    RAISE EXCEPTION 'post-apply: public.award_diamonds_v2(uuid,text,text,text,jsonb) changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure))
     IS DISTINCT FROM '1c4612b2df778a3907d23a251a69fe82' THEN
    RAISE EXCEPTION 'post-apply: public.fn_sp_vip_promo_payment_reversed(text,text,text,text) changed';
  END IF;
END;
$check$;
DO $permissions$
DECLARE f regprocedure;
BEGIN
  IF md5(pg_get_functiondef('smarter_private.vip_note_welcome_chips()'::regprocedure))
       IS DISTINCT FROM '8ec45d343402c6fafe5fe8f6711d932c'
     OR has_function_privilege('service_role','smarter_private.vip_note_welcome_chips()','EXECUTE')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='vip_note_welcome_chips'
        AND tgrelid='public.sp_signup_welcome_back_awards'::regclass AND tgenabled='O') THEN
    RAISE EXCEPTION 'Unexpected VIP claim trigger or execution privileges';
  END IF;
  FOREACH f IN ARRAY ARRAY[
    'public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure,
    'public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure,
    'public.fn_sp_vip_signup_promo_claim_chips(uuid)'::regprocedure,
    'smarter_private.vip_signup_promo_qualified(uuid)'::regprocedure,
    'public.award_diamonds_v2(uuid,text,text,text,jsonb)'::regprocedure,
    'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure] LOOP
    IF has_function_privilege('anon', f, 'EXECUTE')
       OR has_function_privilege('authenticated', f, 'EXECUTE')
       OR has_function_privilege('service_role', f, 'EXECUTE') IS DISTINCT FROM
          (f <> 'smarter_private.vip_signup_promo_qualified(uuid)'::regprocedure) THEN
      RAISE EXCEPTION 'Unexpected VIP award permissions on %', f;
    END IF;
  END LOOP;
END;
$permissions$;
COMMIT;

-- ROLLBACK: use a new migration. No previously paid benefits may be erased.
-- BEGIN;
-- SET LOCAL lock_timeout = '2s';
-- DO $check$
-- BEGIN
--   IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
--      IS DISTINCT FROM '3730367d2d3ab19508665bddc786c893' THEN
--     RAISE EXCEPTION 'post-apply: public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz) changed';
--   END IF;
--   IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
--      IS DISTINCT FROM 'c6db86e5f1ae47aeec69530e1f94d5f4' THEN
--     RAISE EXCEPTION 'post-apply: public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz) changed';
--   END IF;
--   IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_claim_chips(uuid)'::regprocedure))
--      IS DISTINCT FROM '91c85a8bb86c368a4902107eb5efb982' THEN
--     RAISE EXCEPTION 'post-apply: public.fn_sp_vip_signup_promo_claim_chips(uuid) changed';
--   END IF;
--   IF md5(pg_get_functiondef('smarter_private.vip_signup_promo_qualified(uuid)'::regprocedure))
--      IS DISTINCT FROM '3e11e0a079708e9a1152a1e50389b36f' THEN
--     RAISE EXCEPTION 'post-apply: smarter_private.vip_signup_promo_qualified(uuid) changed';
--   END IF;
--   IF md5(pg_get_functiondef('public.award_diamonds_v2(uuid,text,text,text,jsonb)'::regprocedure))
--      IS DISTINCT FROM '1ddaa4a48a0f072088dfd9e1979f3897' THEN
--     RAISE EXCEPTION 'post-apply: public.award_diamonds_v2(uuid,text,text,text,jsonb) changed';
--   END IF;
--   IF md5(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure))
--      IS DISTINCT FROM '1c4612b2df778a3907d23a251a69fe82' THEN
--     RAISE EXCEPTION 'post-apply: public.fn_sp_vip_promo_payment_reversed(text,text,text,text) changed';
--   END IF;
-- END;
-- $check$;
-- DO $protect$
-- BEGIN
--   IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards)
--      OR EXISTS (SELECT 1 FROM public.financial_alerts WHERE source = 'vip_promo_reversal') THEN
--     RAISE EXCEPTION 'Preserve new receipts and reversal evidence. Forward migration required.';
--   END IF;
-- END;
-- $protect$;
-- DROP TRIGGER vip_note_welcome_chips ON public.sp_signup_welcome_back_awards;
-- DROP FUNCTION smarter_private.vip_note_welcome_chips();
-- DROP FUNCTION public.fn_sp_vip_promo_payment_reversed(text,text,text,text);
-- CREATE OR REPLACE FUNCTION public.fn_sp_vip_signup_promo_award(p_user_id uuid, p_stripe_subscription_id text, p_stripe_invoice_id text, p_amount_paid_cents integer, p_paid_at timestamp with time zone)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'pg_temp'
-- AS $function$
-- DECLARE
--   v_row public.vip_signup_promo_awards%ROWTYPE;
--   v_mint jsonb;
--   v_chips jsonb;
--   v_status text;
--   v_err text;
-- BEGIN
--   IF NOT public.fn_caller_is_engine() THEN
--     RAISE EXCEPTION 'fn_sp_vip_signup_promo_award is service_role only' USING ERRCODE = '42501';
--   END IF;
--   IF p_user_id IS NULL
--      OR COALESCE(p_stripe_subscription_id, '') !~ '^sub_[A-Za-z0-9]+$'
--      OR COALESCE(p_stripe_invoice_id, '') !~ '^in_[A-Za-z0-9]+$'
--      OR COALESCE(p_amount_paid_cents, 0) <= 0
--      OR p_paid_at IS NULL THEN
--     RETURN jsonb_build_object('success', false, 'status', 'invalid_request');
--   END IF;
--   IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id) THEN
--     RETURN jsonb_build_object('success', false, 'status', 'invalid_user');
--   END IF;
--
--   PERFORM pg_advisory_xact_lock(hashtextextended('vip-signup-promo:' || p_user_id::text, 0));
--
--   INSERT INTO public.vip_signup_promo_awards
--     (user_id, stripe_subscription_id, stripe_invoice_id, amount_paid_cents, paid_at)
--   VALUES (p_user_id, p_stripe_subscription_id, p_stripe_invoice_id, p_amount_paid_cents, p_paid_at)
--   ON CONFLICT DO NOTHING;
--
--   SELECT * INTO v_row FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id FOR UPDATE;
--   IF NOT FOUND THEN
--     -- The subscription or invoice already qualified another account.
--     RETURN jsonb_build_object('success', false, 'status', 'invoice_already_used');
--   END IF;
--   IF v_row.stripe_invoice_id <> p_stripe_invoice_id THEN
--     RETURN jsonb_build_object('success', true, 'status', 'already_qualified',
--       'diamonds_status', v_row.diamonds_status, 'chips_status', v_row.chips_status);
--   END IF;
--
--   IF v_row.diamonds_status <> 'granted' THEN
--     BEGIN
--       v_mint := public.fn_ca_mint('diamonds', 'player', p_user_id, 500,
--         'VIP 1 USD first month signup: 500 Diamonds', 'vip-signup:' || p_user_id::text, 'promotional');
--       v_status := CASE WHEN COALESCE((v_mint ->> 'ok')::boolean, false) THEN 'granted'
--                        ELSE 'refused' END;
--     EXCEPTION WHEN OTHERS THEN
--       GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
--       v_mint := jsonb_build_object('ok', false, 'error', v_err);
--       v_status := 'error';
--     END;
--     UPDATE public.vip_signup_promo_awards
--        SET diamonds_status = v_status, diamonds_detail = v_mint, updated_at = clock_timestamp()
--      WHERE user_id = p_user_id;
--   END IF;
--
--   v_chips := public.fn_sp_vip_signup_promo_claim_chips(p_user_id);
--
--   SELECT * INTO v_row FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id;
--   RETURN jsonb_build_object(
--     'success', true,
--     'status', 'qualified',
--     'diamonds_status', v_row.diamonds_status,
--     'chips_status', v_row.chips_status,
--     'diamonds', CASE WHEN v_row.diamonds_status = 'granted' THEN 500 ELSE 0 END,
--     'chips', CASE WHEN v_row.chips_status = 'granted'
--                   THEN COALESCE(NULLIF(v_row.chips_detail ->> 'amount', '')::numeric, 25) ELSE 0 END
--   );
-- END;
-- $function$;
--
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
--   IF v_row.status = 'awarded' THEN
--     RETURN jsonb_build_object('success', true, 'status', 'already_awarded', 'amount', v_row.chips,
--                               'transaction_id', v_row.transaction_id);
--   END IF;
--
--   IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
--     v_err := 'frozen';
--   ELSIF smarter_private.bankroll_challenge_has_chip_dumping(p_user_id) THEN
--     v_err := 'chip_dumping_disqualified';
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
--               'A player paid a VIP renewal and their 20 promo chips were not paid.',
--               jsonb_build_object('user_id', p_user_id, 'stripe_invoice_id', p_stripe_invoice_id, 'status', v_err));
--     END IF;
--     RETURN jsonb_build_object('success', false, 'status', v_err, 'amount', 0);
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
--     'success', true,
--     'status', CASE WHEN COALESCE((v_payment ->> 'replayed')::boolean, false) THEN 'already_awarded' ELSE 'awarded' END,
--     'amount', v_amount, 'club_id', v_club, 'club', v_club_name,
--     'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')::uuid, 'op_id', v_row.op_id);
-- END;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.fn_sp_vip_signup_promo_claim_chips(p_user_id uuid)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'pg_temp'
-- AS $function$
-- DECLARE
--   v_row public.vip_signup_promo_awards%ROWTYPE;
--   v_chips jsonb;
--   v_err text;
-- BEGIN
--   IF NOT public.fn_caller_is_engine() THEN
--     RAISE EXCEPTION 'fn_sp_vip_signup_promo_claim_chips is service_role only' USING ERRCODE = '42501';
--   END IF;
--   SELECT * INTO v_row FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id;
--   IF NOT FOUND THEN
--     RETURN jsonb_build_object('success', false, 'status', 'vip_signup_required', 'amount', 0);
--   END IF;
--   IF v_row.chips_status = 'granted' THEN
--     RETURN jsonb_build_object('success', true, 'status', 'already_granted', 'replayed', true,
--       'amount', COALESCE(NULLIF(v_row.chips_detail ->> 'amount', '')::numeric, 25));
--   END IF;
--   BEGIN
--     v_chips := public.fn_ca_signup_bonus(p_user_id);
--     IF NOT COALESCE((v_chips ->> 'success')::boolean, false)
--        AND v_chips ->> 'status' IN ('not_signed_up_under_kingfish', 'signed_up_before_the_law') THEN
--       -- Outside the KINGS open window: the welcome-back signup chips law decides.
--       v_chips := public.fn_sp_grant_promo_signup_chips(p_user_id, NULL);
--     END IF;
--   EXCEPTION WHEN OTHERS THEN
--     GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
--     v_chips := jsonb_build_object('success', false, 'status', 'error', 'error', v_err);
--   END;
--   PERFORM smarter_private.vip_signup_promo_note_chips(p_user_id, v_chips);
--   RETURN v_chips;
-- END;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION smarter_private.vip_signup_promo_qualified(p_user_id uuid)
--  RETURNS boolean
--  LANGUAGE sql
--  STABLE SECURITY DEFINER
--  SET search_path TO 'pg_catalog', 'public'
-- AS $function$
--   SELECT EXISTS (SELECT 1 FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id);
-- $function$;
-- DO $stipend$
-- DECLARE
--   v_def text := pg_get_functiondef('public.award_diamonds_v2(uuid,text,text,text,jsonb)'::regprocedure);
-- BEGIN
--   EXECUTE replace(v_def,
--     $old$IF p_action_key IN ('daily_v1_mission', 'vip_stipend')$old$,
--     $new$IF p_action_key = 'daily_v1_mission'$new$);
-- END;
-- $stipend$;
-- ALTER TABLE public.vip_signup_promo_awards DROP COLUMN reversed_at;
-- ALTER TABLE public.vip_renewal_promo_awards DROP CONSTRAINT vip_renewal_stipend_receipt,
--   DROP COLUMN reversed_at, DROP COLUMN diamonds, DROP COLUMN stipend_reference_id;
-- DO $check$
-- BEGIN
--   IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
--      IS DISTINCT FROM '4e82a7f8f606b20bd60c4e9c960b9c7e' THEN
--     RAISE EXCEPTION 'pre-flight: public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz) changed';
--   END IF;
--   IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
--      IS DISTINCT FROM 'd7be97f7db91926a158c5d641621b2ce' THEN
--     RAISE EXCEPTION 'pre-flight: public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz) changed';
--   END IF;
--   IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_claim_chips(uuid)'::regprocedure))
--      IS DISTINCT FROM '7f0e955d2e04df348317900e536dba02' THEN
--     RAISE EXCEPTION 'pre-flight: public.fn_sp_vip_signup_promo_claim_chips(uuid) changed';
--   END IF;
--   IF md5(pg_get_functiondef('smarter_private.vip_signup_promo_qualified(uuid)'::regprocedure))
--      IS DISTINCT FROM 'd477b6f030001504bef07129c8ca4ab3' THEN
--     RAISE EXCEPTION 'pre-flight: smarter_private.vip_signup_promo_qualified(uuid) changed';
--   END IF;
--   IF md5(pg_get_functiondef('public.award_diamonds_v2(uuid,text,text,text,jsonb)'::regprocedure))
--      IS DISTINCT FROM '4050640c2d909bfab829f4922280be24' THEN
--     RAISE EXCEPTION 'pre-flight: public.award_diamonds_v2(uuid,text,text,text,jsonb) changed';
--   END IF;
-- END;
-- $check$;
-- COMMIT;
