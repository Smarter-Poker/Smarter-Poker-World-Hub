-- ═══════════════════════════════════════════════════════════════════════════
-- TIER:         3
-- AUTHOR:       Antigravity (money-and-accounting / World Hub VIP)
-- AFFECTS:      public.fn_sp_settle_vip_paid_invoice,
--               public.fn_sp_vip_signup_promo_award,
--               public.fn_sp_vip_renewal_promo_award,
--               public.fn_sp_vip_signup_promo_claim_chips,
--               public.fn_sp_vip_promo_payment_reversed,
--               smarter_private.vip_signup_promo_note_chips,
--               smarter_private.vip_resolve_paid_invoice_alert,
--               public.fn_ca_signup_bonus,
--               public.fn_sp_grant_promo_signup_chips,
--               smarter_private.reliability_alert_classes
-- IRREVERSIBLE: no (explicit paste-able ROLLBACK block included below)
--
-- WHY:
--   On 2026-12-21 13:56:07Z (7:56 AM America/Chicago), concurrent Stripe
--   webhook deliveries for one paid $1 VIP signup (customer.subscription.created,
--   invoice.payment_succeeded, checkout.session.completed) hit an AB-BA
--   row-lock cycle between public.vip_subscriptions and public.profiles:
--     - admit_vip_subscription_checkout / apply_vip_subscription_projection /
--       finalize_vip_subscription_admission locked public.profiles FOR UPDATE
--       then public.vip_subscriptions FOR UPDATE.
--     - fn_sp_settle_vip_paid_invoice / fn_sp_vip_signup_promo_award /
--       fn_sp_vip_renewal_promo_award locked public.vip_subscriptions FOR SHARE
--       before fn_ca_mint / award_diamonds_v2 (profiles FOR UPDATE) and
--       fn_promo_disburse (profiles FOR KEY SHARE).
--   Worse, EXCEPTION WHEN OTHERS subtransactions inside fn_sp_vip_signup_promo_award,
--   fn_sp_vip_signup_promo_claim_chips, fn_sp_vip_renewal_promo_award,
--   fn_ca_signup_bonus, and fn_sp_grant_promo_signup_chips swallowed transient
--   concurrency SQLSTATEs (40P01 deadlock_detected, 40001 serialization_failure,
--   55P03 lock_not_available, 57014 query_canceled) and committed false critical
--   financial_alerts rows (vip_signup_promo_diamonds 3a848879, vip_signup_promo_chips
--   a45adff9) even though the sibling webhook granted both 500 Diamonds and 25
--   Promo Chips 5 seconds later. Simultaneously, StripeVipPaymentUnconfirmed
--   (operational_alert_events 461931) had no resolve path and no
--   smarter_private.reliability_alert_classes mapping.
--
-- HOW:
--   1. Enforce canonical per-user lock order across all VIP settlement, award,
--      claim, and payment-reversal RPCs: lock public.profiles FOR NO KEY UPDATE
--      (compatible with child-table FK FOR KEY SHARE checks while serializing
--      against FOR UPDATE / FOR NO KEY UPDATE) before locking vip_subscriptions,
--      vip_signup_promo_awards, vip_renewal_promo_awards, or fn_club_membership_lock.
--   2. Re-raise transient concurrency/cancellation SQLSTATEs (40P01, 40001,
--      55P03 after bounded retries, 57014, 53300, 57P01, 57P02, 57P03) instead
--      of converting them into partial commits or false critical financial_alerts,
--      and add bounded 55P03 retries to fn_sp_vip_renewal_promo_award and
--      fn_sp_grant_promo_signup_chips.
--   3. Add smarter_private.vip_resolve_paid_invoice_alert(text) invoked on
--      verified VIP invoice settlement, classify StripeVipPaymentUnconfirmed under
--      money_integrity, and reconcile already-settled VIP paid invoice terms.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $pre$
DECLARE
  f record;
BEGIN
  FOR f IN SELECT * FROM (VALUES
    ('public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamp with time zone,text,text,text,text,timestamp with time zone,timestamp with time zone,text)', 'd2544a1809fdcaa73a6a30f9962790e7'),
    ('public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamp with time zone)', '3730367d2d3ab19508665bddc786c893'),
    ('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamp with time zone)', '0f5d2e83d1f9c29be2fcdd3c945ee7c9'),
    ('public.fn_sp_vip_signup_promo_claim_chips(uuid)', '91c85a8bb86c368a4902107eb5efb982'),
    ('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)', '77013e220bd8160d130ce03ba8172f22'),
    ('smarter_private.vip_signup_promo_note_chips(uuid,jsonb)', '41bd681dd4b54eca8d589d048cbb2dcf'),
    ('public.fn_ca_signup_bonus(uuid)', 'c3f933958ef92cb22263a0571eb3d342'),
    ('public.fn_sp_grant_promo_signup_chips(uuid,text)', '3dbe47d380dbae24016a318ebd7e0c40')
  ) v(sig, hash) LOOP
    IF md5(pg_get_functiondef(to_regprocedure(f.sig))) IS DISTINCT FROM f.hash THEN
      RAISE EXCEPTION 'pre-flight failed: % changed since review (got %)',
        f.sig, md5(pg_get_functiondef(to_regprocedure(f.sig)));
    END IF;
  END LOOP;

  IF to_regprocedure('smarter_private.vip_resolve_paid_invoice_alert(text)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: smarter_private.vip_resolve_paid_invoice_alert(text) already exists';
  END IF;
END
$pre$;

CREATE FUNCTION smarter_private.vip_resolve_paid_invoice_alert(p_stripe_invoice_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_key text;
  v_id bigint;
BEGIN
  IF COALESCE(p_stripe_invoice_id, '') !~ '^in_[A-Za-z0-9]+$'
     OR to_regclass('public.operational_alert_events') IS NULL
     OR to_regprocedure('public.fn_record_operational_alert(text,text,text,text,text,jsonb)') IS NULL THEN
    RETURN;
  END IF;

  v_key := pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(
        '{"alertname":"StripeVipPaymentUnconfirmed","payment":"' || p_stripe_invoice_id || '","source":"worldhub.stripe-webhook"}',
        'UTF8'
      )
    ),
    'hex'
  );

  SELECT e.id INTO v_id
    FROM public.operational_alert_events e
   WHERE e.source = 'worldhub.stripe-webhook'
     AND e.event_key = v_key
     AND e.alertname = 'StripeVipPaymentUnconfirmed'
     AND e.status = 'firing'
   LIMIT 1;

  IF v_id IS NOT NULL THEN
    PERFORM public.fn_record_operational_alert(
      'worldhub.stripe-webhook',
      v_key || ':resolved',
      'StripeVipPaymentUnconfirmed',
      'resolved',
      'info',
      jsonb_build_object(
        'invoice_id', p_stripe_invoice_id,
        'resolves', v_key,
        'resolves_event_ids', jsonb_build_array(v_id),
        'resolved_at', clock_timestamp(),
        'summary', 'VIP payment ' || p_stripe_invoice_id || ' membership and reward receipts verified settled.',
        'target_task_id', '01a09b86-5ba8-7290-8657-1041f13dd3ca'
      )
    );
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION smarter_private.vip_resolve_paid_invoice_alert(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION smarter_private.vip_signup_promo_note_chips(p_user_id uuid, p_result jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  UPDATE public.vip_signup_promo_awards a
     SET chips_status = CASE WHEN COALESCE((p_result ->> 'success')::boolean, false)
                             THEN 'granted'
                             ELSE COALESCE(NULLIF(p_result ->> 'status', ''), 'refused') END,
         chips_detail = p_result,
         updated_at = clock_timestamp()
   WHERE a.user_id = p_user_id
     AND a.chips_status <> 'granted';
  -- PAID_SIGNUP_CHIPS_ALERT_CLOSES_20261218: the alert closes itself once the chips land.
  IF COALESCE((p_result ->> 'success')::boolean, false) THEN
    UPDATE public.financial_alerts f
       SET resolved = true, resolved_at = clock_timestamp(), resolution = 'The 25 promo chips were paid.'
     WHERE f.source = 'vip_signup_promo_chips' AND NOT f.resolved
       AND f.context ->> 'user_id' = p_user_id::text;
  END IF;
  -- PAID_SIGNUP_CHIPS_ALERT_20261217: a paid signup whose chips did not land is a
  -- critical financial alert (one open alert per player), never a silent row.
  -- Transient concurrency SQLSTATEs propagate before reaching here; the status and
  -- sqlstate guard below is defense-in-depth so retryable contention never pages.
  IF NOT COALESCE((p_result ->> 'success')::boolean, false)
     AND COALESCE(p_result ->> 'status', '') NOT IN
         ('frozen', 'phone_not_verified', 'waiting_for_club_join', 'review_denied', 'transient_conflict')
     AND COALESCE(p_result ->> 'sqlstate', '') NOT IN
         ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03')
     AND EXISTS (SELECT 1 FROM public.vip_signup_promo_awards a
                  WHERE a.user_id = p_user_id AND a.chips_status <> 'granted')
     AND NOT EXISTS (SELECT 1 FROM public.financial_alerts f
                      WHERE f.source = 'vip_signup_promo_chips' AND NOT f.resolved
                        AND f.context ->> 'user_id' = p_user_id::text) THEN
    INSERT INTO public.financial_alerts (severity, source, message, context)
    VALUES ('critical', 'vip_signup_promo_chips',
            'A player paid the 1 USD VIP signup and their 25 promo chips were not paid.',
            jsonb_build_object('user_id', p_user_id, 'result', p_result));
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION smarter_private.vip_signup_promo_note_chips(uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_ca_signup_bonus(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  -- SIGNUP_BONUS_FOR_EVERYONE_20261202
  -- BANKROLL_CHALLENGE_ENROLLMENT_20261202
  -- NEW_PLAYERS_ONLY_20261203
  -- OWNER_REVIEW_20261203
  -- BANKROLL_CHALLENGE_45D_AND_CHIP_DUMPING_20261206
  -- PHONE_NOT_EMAIL_20261208: verifying the phone earns the 25 chips; the email is not a condition.
  -- PAID_SIGNUP_ALWAYS_PAYS_CHIPS_20261217: a paid 1 USD VIP signup always gets its 25
  -- promo chips. No older-account phone/device refusal and no shared phone/device
  -- claim: the purchase itself (one first month per card, one award per account,
  -- verified phone, chip-dumping and owner-denial checks) is the gate.
  -- VIP_TRANSIENT_CONCURRENCY_PROPAGATION_20261221: deadlock/serialization/lock-timeout
  -- SQLSTATEs propagate cleanly so the caller retries without false critical alerts.
  v_union     constant uuid := 'fade0000-0000-0000-0000-000000000001';
  v_kings     constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  v_kf_from   constant timestamptz := '2026-12-03 00:55:00+00';
  v_open_from constant timestamptz := '2026-12-03 05:30:00+00';
  v_open_to   constant timestamptz := '2027-01-02 05:30:00+00';
  v_amount    constant numeric := 25;
  v_kingfish uuid;
  v_kings_lifecycle text;
  v_kings_approval boolean;
  v_profile record;
  v_open boolean;
  v_kf boolean;
  v_human record;
  v_email text;
  v_club uuid;
  v_club_name text;
  v_member record;
  v_active_count integer;
  v_admission jsonb;
  v_prev_source text := coalesce(current_setting('app.club_membership_source', true), '');
  v_prev_lifecycle text := coalesce(current_setting('app.club_membership_lifecycle_write', true), '');
  v_op uuid;
  v_identity jsonb;
  v_payment jsonb;
  v_err text;
  v_state text;
  v_try integer := 0;
  v_clean boolean;
  v_auth_created timestamptz;
  v_existing text;
  v_review text;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_ca_signup_bonus is service_role only' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_user', 'amount', 0);
  END IF;

  SELECT c.owner_id, COALESCE(to_jsonb(c) ->> 'lifecycle_status', 'active'), COALESCE(c.requires_approval, false)
    INTO v_kingfish, v_kings_lifecycle, v_kings_approval
    FROM public.clubs c
   WHERE c.id = v_kings;
  IF NOT FOUND OR v_kingfish IS NULL OR v_kings_lifecycle = 'retired' THEN
    RETURN jsonb_build_object('success', false, 'status', 'club_unavailable', 'amount', 0);
  END IF;

  SELECT p.id, p.created_at, p.phone, p.phone_verified, p.email_verified, p.referred_by
    INTO v_profile
    FROM public.profiles p
   WHERE p.id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_user', 'amount', 0);
  END IF;

  SELECT u.created_at INTO v_auth_created FROM auth.users u WHERE u.id = p_user_id;
  -- VIP_SIGNUP_PROMO_ALL_PLAYERS_NO_EXPIRY_20261215: Dan (2026-12-15) removed the
  -- new-player cutoff and 2027-01-02 expiry so every player (new or existing)
  -- can claim the 25 chips once upon verified phone + paid 1 USD VIP signup.
  v_open := v_auth_created IS NOT NULL;
  v_kf := v_auth_created IS NOT NULL
    AND v_profile.referred_by = v_kingfish
    AND LEAST(v_profile.created_at, v_auth_created) >= v_kf_from
    AND p_user_id <> v_kingfish;
  IF NOT COALESCE(v_open, false) AND NOT COALESCE(v_kf, false) THEN
    RETURN jsonb_build_object('success', false, 'amount', 0, 'status',
      CASE WHEN v_profile.referred_by IS DISTINCT FROM v_kingfish OR p_user_id = v_kingfish
           THEN 'not_signed_up_under_kingfish' ELSE 'signed_up_before_the_law' END);
  END IF;
  IF v_profile.phone_verified IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'status', 'phone_not_verified', 'amount', 0);
  END IF;

  -- The email is kept on the award record only; it is not a condition.
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_user_id;

  IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
    RETURN jsonb_build_object('success', false, 'status', 'frozen', 'amount', 0);
  END IF;

  -- Players caught dumping or receiving dumped chips are not eligible for the promo.
  IF smarter_private.bankroll_challenge_has_chip_dumping(p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'chip_dumping_disqualified', 'amount', 0);
  END IF;

  PERFORM public.fn_club_membership_lock(p_user_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || p_user_id::text, 0));

  -- An original promo-request retry can retry a failed event already recorded
  -- for this player without replaying a chip payment or historical cohort.
  PERFORM public.fn_club_invite_emit_joined(j.club_id,p_user_id)
    FROM smarter_private.club_invite_join_notifications j
   WHERE j.member_user_id=p_user_id AND j.state IN ('pending','failed');

  IF EXISTS (
    SELECT 1 FROM public.sp_signup_welcome_back_awards a
     WHERE a.user_id = p_user_id AND a.status = 'awarded'
  ) THEN
    RETURN jsonb_build_object('success', false, 'status', 'already_claimed', 'amount', 0);
  END IF;

  SELECT h.id, h.created_at INTO v_human
    FROM smarter_private.sp_real_humans h
   WHERE h.id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'status', 'ineligible_account', 'amount', 0);
  END IF;

  SELECT r.decision INTO v_review FROM public.ca_signup_bonus_reviews r WHERE r.user_id = p_user_id;
  IF v_review = 'denied' THEN
    RETURN jsonb_build_object('success', false, 'status', 'review_denied', 'amount', 0);
  END IF;

  SELECT a.club_id INTO v_club
    FROM public.club_invite_attributions a
    JOIN public.union_clubs uc ON uc.club_id = a.club_id AND uc.union_id = v_union
    JOIN public.club_members cm ON cm.club_id = a.club_id AND cm.user_id = a.user_id
   WHERE a.user_id = p_user_id AND a.status = 'joined'
     AND cm.role <> 'owner' AND COALESCE(cm.is_active, true)
     AND COALESCE(cm.status, 'active') IN ('active', 'approved')
     AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
   ORDER BY a.joined_at DESC NULLS LAST
   LIMIT 1;
  IF v_club IS NULL THEN
    SELECT cm.club_id INTO v_club
      FROM public.club_members cm
      JOIN public.union_clubs uc ON uc.club_id = cm.club_id AND uc.union_id = v_union
     WHERE cm.user_id = p_user_id
       AND cm.role <> 'owner' AND COALESCE(cm.is_active, true)
       AND COALESCE(cm.status, 'active') IN ('active', 'approved')
       AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
     ORDER BY cm.joined_at DESC NULLS LAST, cm.created_at DESC NULLS LAST
     LIMIT 1;
  END IF;

  IF v_club IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.club_invite_attributions a
                WHERE a.user_id = p_user_id AND a.status IN ('signed_up', 'verified')) THEN
      RETURN jsonb_build_object('success', false, 'status', 'waiting_for_club_join', 'amount', 0);
    END IF;
    IF NOT v_open THEN
      RETURN jsonb_build_object('success', false, 'status', 'not_a_member_yet', 'amount', 0);
    END IF;

    SELECT cm.status, COALESCE(cm.membership_lifecycle_status::text, 'active') AS lifecycle_status, cm.role
      INTO v_member
      FROM public.club_members cm
     WHERE cm.club_id = v_kings AND cm.user_id = p_user_id
     FOR UPDATE;
    IF NOT FOUND THEN
      v_active_count := public.fn_club_membership_count(p_user_id, v_kings);
      IF v_active_count >= public.fn_club_membership_cap() THEN
        RETURN jsonb_build_object('success', false, 'status', 'club_cap_reached', 'amount', 0);
      END IF;
      v_admission := public.fn_ca_commerce_admit('club', v_kings, 'join_member', 'fn_ca_signup_bonus', p_user_id);
      IF NOT COALESCE((v_admission ->> 'allowed')::boolean, true) THEN
        RETURN jsonb_build_object('success', false, 'status', 'commerce_refused', 'error', v_admission ->> 'message', 'amount', 0);
      END IF;
      PERFORM set_config('app.club_membership_source', 'join_club', true);
      PERFORM set_config('app.signup_bonus_door', '1', true);
      BEGIN
        INSERT INTO public.club_members
          (club_id, user_id, role, status, tier, rank_level, orange_ball_status, chip_balance, agent_id)
        VALUES
          (v_kings, p_user_id, 'player',
           CASE WHEN NOT v_kings_approval THEN 'active' ELSE 'pending' END,
           'bronze', 0, 'cold', 0, COALESCE(public.fn_club_recorded_upline(v_kings, p_user_id), v_kingfish))
        ON CONFLICT (club_id, user_id) DO NOTHING;
        IF FOUND THEN
          PERFORM smarter_private.remember_club_referral(v_kings,p_user_id,
            smarter_private.club_placement_referrer(v_kings,p_user_id),public.fn_club_recorded_upline(v_kings,p_user_id));
        END IF;
        PERFORM set_config('app.club_membership_source', v_prev_source, true);
        PERFORM set_config('app.signup_bonus_door', '', true);
      EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.club_membership_source', v_prev_source, true);
        PERFORM set_config('app.signup_bonus_door', '', true);
        RAISE;
      END;
    ELSIF v_member.lifecycle_status = 'departed' THEN
      v_active_count := public.fn_club_membership_count(p_user_id, v_kings);
      IF v_active_count >= public.fn_club_membership_cap() THEN
        RETURN jsonb_build_object('success', false, 'status', 'club_cap_reached', 'amount', 0);
      END IF;
      PERFORM set_config('app.club_membership_source', 'join_club', true);
      PERFORM set_config('app.club_membership_lifecycle_write', 'rejoin', true);
      PERFORM set_config('app.signup_bonus_door', '1', true);
      BEGIN
        UPDATE public.club_members cm
           SET membership_lifecycle_status = 'active',
               status = CASE WHEN NOT v_kings_approval THEN 'active' ELSE 'pending' END,
               is_active = true, departed_at = NULL, departed_by = NULL, departure_reason = NULL,
               updated_at = clock_timestamp()
         WHERE cm.club_id = v_kings AND cm.user_id = p_user_id
           AND cm.membership_lifecycle_status = 'departed';
        PERFORM set_config('app.club_membership_source', v_prev_source, true);
        PERFORM set_config('app.club_membership_lifecycle_write', v_prev_lifecycle, true);
        PERFORM set_config('app.signup_bonus_door', '', true);
      EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.club_membership_source', v_prev_source, true);
        PERFORM set_config('app.club_membership_lifecycle_write', v_prev_lifecycle, true);
        PERFORM set_config('app.signup_bonus_door', '', true);
        RAISE;
      END;
    END IF;

    -- Membership and its notice are independent of whether the bonus pays.
    PERFORM public.fn_club_invite_emit_joined(v_kings,p_user_id);

    IF NOT EXISTS (
      SELECT 1 FROM public.club_members cm
       WHERE cm.club_id = v_kings AND cm.user_id = p_user_id AND cm.role <> 'owner'
         AND COALESCE(cm.is_active, true)
         AND COALESCE(cm.status, 'active') IN ('active', 'approved')
         AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
    ) THEN
      RETURN jsonb_build_object('success', false, 'status', 'membership_not_active_player', 'amount', 0);
    END IF;
    v_club := v_kings;
  END IF;

  -- Only this recent membership event or its existing failed receipt. A bonus
  -- retry is not a blanket historical notification backfill.
  PERFORM public.fn_club_invite_emit_joined(v_club,p_user_id)
    FROM public.club_members cm
   WHERE cm.club_id=v_club AND cm.user_id=p_user_id
     AND (cm.created_at>now()-interval '1 hour' OR EXISTS (
       SELECT 1 FROM smarter_private.club_invite_join_notifications j
        WHERE j.club_id=v_club AND j.member_user_id=p_user_id AND j.state IN ('pending','failed')));

  SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id = v_club;
  -- VIP_SIGNUP_PROMO_GATE_20261214: the 25 signup chips are part of the paid 1 USD
  -- VIP signup (Dan, 2026-12-14). Phone verification alone earns the free VIP month only.
  IF NOT smarter_private.vip_signup_promo_qualified(p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'vip_signup_required', 'amount', 0);
  END IF;

  v_op := md5('kingfish-signup-bonus:' || p_user_id::text)::uuid;

  LOOP
    v_try := v_try + 1;
    BEGIN
      v_payment := public.fn_promo_disburse(
        'union', v_union, 'player', p_user_id, v_amount,
        format('VIP Signup - 25 promo chips from the Midway Union promo fund in %s', COALESCE(v_club_name, 'your club')),
        v_club, v_op
      );
      IF COALESCE((v_payment ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION '%', COALESCE(v_payment ->> 'error', 'Signup Bonus Credit Was Refused')
          USING ERRCODE = 'PPT02';
      END IF;
      v_err := NULL;
      EXIT;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE;
      IF v_state = '55P03' AND v_try < 8 THEN
        PERFORM pg_sleep(0.15);
        CONTINUE;
      END IF;
      IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
        RAISE;
      END IF;
      EXIT;
    END;
  END LOOP;

  IF v_err IS NOT NULL THEN
    INSERT INTO public.sp_signup_welcome_back_awards AS a
      (user_id, signed_up_at, status, amount, union_id, club_id, op_id, email, phone, last_error, failed_at)
    VALUES
      (p_user_id, v_human.created_at, 'failed', v_amount, v_union, v_club, v_op, v_email,
       NULLIF(btrim(v_profile.phone), ''), 'signup bonus: ' || v_err, clock_timestamp())
    ON CONFLICT (user_id) DO UPDATE
      SET status = 'failed',
          last_error = EXCLUDED.last_error,
          failed_at = EXCLUDED.failed_at,
          updated_at = clock_timestamp()
      WHERE a.status <> 'awarded';
    RETURN jsonb_build_object('success', false, 'status', 'disburse_refused', 'error', v_err, 'amount', 0);
  END IF;

  INSERT INTO public.sp_signup_welcome_back_awards AS a
    (user_id, signed_up_at, status, amount, union_id, club_id, op_id, transaction_id, awarded_at, email, phone, last_error)
  VALUES
    (p_user_id, v_human.created_at, 'awarded',
     COALESCE(NULLIF(v_payment ->> 'amount', '')::numeric, v_amount),
     v_union, v_club, v_op,
     NULLIF(v_payment ->> 'transaction_id', '')::uuid,
     clock_timestamp(), v_email, NULLIF(btrim(v_profile.phone), ''), NULL)
  ON CONFLICT (user_id) DO UPDATE
    SET status = 'awarded',
        amount = EXCLUDED.amount,
        union_id = EXCLUDED.union_id,
        club_id = EXCLUDED.club_id,
        op_id = EXCLUDED.op_id,
        transaction_id = EXCLUDED.transaction_id,
        awarded_at = EXCLUDED.awarded_at,
        email = EXCLUDED.email,
        phone = EXCLUDED.phone,
        last_error = NULL,
        failed_at = NULL,
        updated_at = clock_timestamp();

  IF NOT COALESCE((v_payment ->> 'replayed')::boolean, false) THEN
    v_clean := COALESCE(NULLIF(v_payment ->> 'recipient_after', '')::numeric, v_amount) <= v_amount
      AND COALESCE((SELECT cm.promo_balance FROM public.club_members cm
                     WHERE cm.club_id = v_club AND cm.user_id = p_user_id), 0) <= 0
      AND NOT EXISTS (
        SELECT 1 FROM public.chip_ledger l
         WHERE l.to_entity_id = p_user_id
           AND l.to_type IN ('player_wallet', 'promo_wallet')
           AND l.amount > 0
           AND COALESCE(l.correlation_id::text, l.metadata ->> 'op_id', '') <> v_op::text
           AND NOT (l.to_type = 'player_wallet'
                    AND smarter_private.bankroll_challenge_earned_credit(l.from_type, l.category)));
    INSERT INTO public.ca_bankroll_challenge_entries
      (user_id, club_id, started_at, time_limit_days, status, ended_reason, ended_detail, ended_at)
    VALUES (p_user_id, v_club, clock_timestamp(), 45,
            CASE WHEN v_clean THEN 'active' ELSE 'ended' END,
            CASE WHEN v_clean THEN NULL ELSE 'transfer' END,
            CASE WHEN v_clean THEN NULL ELSE 'chips_before_signup_bonus' END,
            CASE WHEN v_clean THEN NULL ELSE clock_timestamp() END)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  BEGIN
    PERFORM public.fn_raise_notification(
      p_user_id,
      'welcome_back_chips',
      format('25 Free Chips Added To Your %s Wallet', COALESCE(v_club_name, 'Club')),
      format('Your 25 Free Signup Chips From The Midway Union Are Ready In %s. Turn Them Into 1,000 Within 45 Days To Claim A 2,500 Chip Bonus.', COALESCE(v_club_name, 'Your Club')),
      '/hub/club-arena/bankroll-challenge',
      jsonb_build_object('amount', v_amount, 'club_id', v_club, 'club', v_club_name, 'op_id', v_op,
                         'promotion', CASE WHEN v_open THEN 'open_signup_bonus' ELSE 'kingfish_signup_bonus' END)
    );
    UPDATE public.sp_signup_welcome_back_awards
       SET notification_at = clock_timestamp(), updated_at = clock_timestamp()
     WHERE user_id = p_user_id;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    UPDATE public.sp_signup_welcome_back_awards
       SET last_error = 'notification: ' || v_err, updated_at = clock_timestamp()
     WHERE user_id = p_user_id;
  END;

  RETURN jsonb_build_object(
    'success', true,
    'status', CASE WHEN COALESCE((v_payment ->> 'replayed')::boolean, false) THEN 'already_claimed' ELSE 'granted' END,
    'amount', COALESCE(NULLIF(v_payment ->> 'amount', '')::numeric, v_amount),
    'club_id', v_club,
    'club', v_club_name,
    'law', CASE WHEN v_open THEN 'open_signup' ELSE 'kingfish' END,
    'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')::uuid,
    'op_id', v_op,
    'replayed', COALESCE((v_payment ->> 'replayed')::boolean, false)
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_ca_signup_bonus(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_ca_signup_bonus(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_sp_grant_promo_signup_chips(p_user_id uuid, p_device_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_union constant uuid := 'fade0000-0000-0000-0000-000000000001';
  v_kings constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  v_amount numeric := round(public.fn_sp_setting('welcome_back_chips', 25), 2);
  v_amount_txt text := to_char(round(public.fn_sp_setting('welcome_back_chips', 25), 2), 'FM999999990.##');
  v_device text := lower(NULLIF(btrim(COALESCE(p_device_id, '')), ''));
  v_human record;
  v_owner uuid;
  v_requires_approval boolean;
  v_club_name text;
  v_lifecycle text;
  v_member record;
  v_active_count integer;
  v_admission jsonb;
  v_previous_source text := coalesce(current_setting('app.club_membership_source', true), '');
  v_previous_lifecycle text := coalesce(current_setting('app.club_membership_lifecycle_write', true), '');
  v_op uuid;
  v_identity jsonb;
  v_payment jsonb;
  v_err text;
  v_state text;
  v_try integer := 0;
  v_email text;
  v_phone text;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_sp_grant_promo_signup_chips is service_role only' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_user', 'error', 'User ID is required');
  END IF;

  IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
    RETURN jsonb_build_object('success', false, 'status', 'frozen', 'error', 'Platform maintenance in progress');
  END IF;

  -- Serialize with all signup promo and membership operations for this player.
  PERFORM public.fn_club_membership_lock(p_user_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || p_user_id::text, 0));

  -- Retry only existing failed intent before returning an already-paid result.
  PERFORM public.fn_club_invite_emit_joined(j.club_id,p_user_id)
    FROM smarter_private.club_invite_join_notifications j
   WHERE j.member_user_id=p_user_id AND j.state IN ('pending','failed');

  -- Already awarded under the single lifetime guard.
  IF EXISTS (
    SELECT 1 FROM public.sp_signup_welcome_back_awards a
     WHERE a.user_id = p_user_id AND a.status = 'awarded'
  ) THEN
    RETURN jsonb_build_object('success', false, 'status', 'already_claimed', 'amount', 0);
  END IF;

  -- Must be a verified-phone real human account (excludes horses, anon, disposable/internal test domains).
  SELECT h.id, h.username, h.created_at, h.phone_verified
    INTO v_human
    FROM smarter_private.sp_real_humans h
   WHERE h.id = p_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'status', 'ineligible_account', 'amount', 0);
  END IF;

  IF v_human.phone_verified IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'status', 'phone_not_verified', 'amount', 0);
  END IF;

  -- Signup promo chips are strictly for brand-new players who have never played a hand or received chips.
  IF public.fn_sp_player_has_played(p_user_id) OR public.fn_sp_player_has_received_chips(p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'already_active_player', 'amount', 0);
  END IF;

  -- NEW_PLAYERS_ONLY_20261203
  IF COALESCE((SELECT LEAST(p.created_at, u.created_at)
                 FROM public.profiles p JOIN auth.users u ON u.id = p.id
                WHERE p.id = p_user_id) < '2026-11-23 06:00:00+00'::timestamptz, true) THEN
    RETURN jsonb_build_object('success', false, 'status', 'existing_player', 'amount', 0);
  END IF;

  IF v_device IS NOT NULL
     AND v_device ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    INSERT INTO public.anti_cheat_device_sightings AS s
      (user_id, device_id, ip, user_agent, first_seen, last_seen, hits)
    VALUES (p_user_id, v_device, '', 'verify-phone-promo-signup', now(), now(), 1)
    ON CONFLICT (user_id, device_id, ip) DO UPDATE
      SET last_seen = now(),
          hits = s.hits + 1
      WHERE s.last_seen < now() - interval '5 minutes';
  END IF;

  IF (SELECT r.decision FROM public.ca_signup_bonus_reviews r WHERE r.user_id = p_user_id) = 'denied' THEN
    RETURN jsonb_build_object('success', false, 'status', 'review_denied', 'amount', 0);
  END IF;
  IF (SELECT r.decision FROM public.ca_signup_bonus_reviews r WHERE r.user_id = p_user_id) IS DISTINCT FROM 'approved'
     AND public.fn_ca_signup_bonus_existing_player(p_user_id) IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'existing_player', 'amount', 0);
  END IF;

  SELECT c.owner_id, COALESCE(c.requires_approval, false), c.name,
         COALESCE(to_jsonb(c) ->> 'lifecycle_status', 'active')
    INTO v_owner, v_requires_approval, v_club_name, v_lifecycle
    FROM public.clubs c
   WHERE c.id = v_kings;

  IF NOT FOUND OR v_lifecycle = 'retired' THEN
    RETURN jsonb_build_object('success', false, 'status', 'club_unavailable', 'amount', 0);
  END IF;

  SELECT cm.status, COALESCE(cm.membership_lifecycle_status::text, 'active') AS lifecycle_status, cm.role
    INTO v_member
    FROM public.club_members cm
   WHERE cm.club_id = v_kings AND cm.user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    IF p_user_id IS DISTINCT FROM v_owner THEN
      v_active_count := public.fn_club_membership_count(p_user_id, v_kings);
      IF v_active_count >= public.fn_club_membership_cap() THEN
        RETURN jsonb_build_object('success', false, 'status', 'club_cap_reached', 'amount', 0);
      END IF;
      v_admission := public.fn_ca_commerce_admit('club', v_kings, 'join_member', 'fn_sp_grant_promo_signup_chips', p_user_id);
      IF NOT COALESCE((v_admission ->> 'allowed')::boolean, true) THEN
        RETURN jsonb_build_object('success', false, 'status', 'commerce_refused', 'error', v_admission ->> 'message', 'amount', 0);
      END IF;
    END IF;

    PERFORM set_config('app.club_membership_source', 'join_club', true);
    BEGIN
      INSERT INTO public.club_members
        (club_id, user_id, role, status, tier, rank_level, orange_ball_status, chip_balance, agent_id)
      VALUES
        (v_kings, p_user_id,
         CASE WHEN p_user_id = v_owner THEN 'owner' ELSE 'player' END,
         CASE WHEN p_user_id = v_owner OR NOT v_requires_approval THEN 'active' ELSE 'pending' END,
         'bronze', 0, 'cold', 0,
         CASE WHEN p_user_id = v_owner THEN NULL
              ELSE COALESCE(public.fn_club_recorded_upline(v_kings, p_user_id), v_owner) END)
      ON CONFLICT (club_id, user_id) DO NOTHING;
      IF FOUND THEN
        PERFORM smarter_private.remember_club_referral(v_kings,p_user_id,
          smarter_private.club_placement_referrer(v_kings,p_user_id),public.fn_club_recorded_upline(v_kings,p_user_id));
      END IF;
      PERFORM set_config('app.club_membership_source', v_previous_source, true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('app.club_membership_source', v_previous_source, true);
      RAISE;
    END;
  ELSIF v_member.lifecycle_status = 'departed' THEN
    IF p_user_id IS DISTINCT FROM v_owner THEN
      v_active_count := public.fn_club_membership_count(p_user_id, v_kings);
      IF v_active_count >= public.fn_club_membership_cap() THEN
        RETURN jsonb_build_object('success', false, 'status', 'club_cap_reached', 'amount', 0);
      END IF;
    END IF;
    PERFORM set_config('app.club_membership_source', 'join_club', true);
    PERFORM set_config('app.club_membership_lifecycle_write', 'rejoin', true);
    BEGIN
      UPDATE public.club_members cm
         SET membership_lifecycle_status = 'active',
             status = CASE WHEN p_user_id = v_owner OR NOT v_requires_approval THEN 'active' ELSE 'pending' END,
             is_active = true,
             departed_at = NULL,
             departed_by = NULL,
             departure_reason = NULL,
             updated_at = clock_timestamp()
       WHERE cm.club_id = v_kings
         AND cm.user_id = p_user_id
         AND cm.membership_lifecycle_status = 'departed';
      PERFORM set_config('app.club_membership_source', v_previous_source, true);
      PERFORM set_config('app.club_membership_lifecycle_write', v_previous_lifecycle, true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('app.club_membership_source', v_previous_source, true);
      PERFORM set_config('app.club_membership_lifecycle_write', v_previous_lifecycle, true);
      RAISE;
    END;
  END IF;

  PERFORM public.fn_club_invite_emit_joined(v_kings,p_user_id)
    FROM public.club_members cm
   WHERE cm.club_id=v_kings AND cm.user_id=p_user_id
     AND (cm.created_at>now()-interval '1 hour' OR EXISTS (
       SELECT 1 FROM smarter_private.club_invite_join_notifications j
        WHERE j.club_id=v_kings AND j.member_user_id=p_user_id AND j.state IN ('pending','failed')));

  IF NOT EXISTS (
    SELECT 1 FROM public.club_members cm
     WHERE cm.club_id = v_kings
       AND cm.user_id = p_user_id
       AND cm.role = 'player'
       AND COALESCE(cm.is_active, true)
       AND COALESCE(cm.status, 'active') IN ('active', 'approved')
       AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
  ) THEN
    RETURN jsonb_build_object('success', false, 'status', 'membership_not_active_player', 'amount', 0);
  END IF;

  -- VIP_SIGNUP_PROMO_GATE_20261214: see public.fn_ca_signup_bonus.
  IF NOT smarter_private.vip_signup_promo_qualified(p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'vip_signup_required', 'amount', 0);
  END IF;

  v_op := md5('signup-welcome-back:' || p_user_id::text)::uuid;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_user_id;
  SELECT NULLIF(btrim(p.phone), '') INTO v_phone FROM public.profiles p WHERE p.id = p_user_id;

  -- Claim verified-phone + device identity and disburse 25 chips in one atomic
  -- subtransaction with bounded 55P03 retry; propagate transient concurrency
  -- SQLSTATEs so the caller retries cleanly without false critical alerts.
  LOOP
    v_try := v_try + 1;
    BEGIN
      v_identity := public.fn_ca_signup_promo_claim_identity(p_user_id, v_op);
      IF COALESCE((v_identity ->> 'success')::boolean, false) IS NOT TRUE THEN
        RETURN jsonb_build_object(
          'success', false,
          'status', COALESCE(v_identity ->> 'error_code', 'identity_refused'),
          'error', COALESCE(v_identity ->> 'error', 'Signup Promo Identity Refused'),
          'amount', 0
        );
      END IF;

      v_payment := public.fn_promo_disburse(
        'union',
        v_union,
        'player',
        p_user_id,
        v_amount,
        format('Promotional Signup Bonus - %s free chips from the Midway Union in %s', v_amount_txt, COALESCE(v_club_name, 'KINGS CLUB')),
        v_kings,
        v_op
      );

      IF COALESCE((v_payment ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION '%', COALESCE(v_payment ->> 'error', 'Signup Promo Credit Was Refused')
          USING ERRCODE = 'PPT02';
      END IF;
      v_err := NULL;
      EXIT;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE;
      IF v_state = '55P03' AND v_try < 8 THEN
        PERFORM pg_sleep(0.15);
        CONTINUE;
      END IF;
      IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
        RAISE;
      END IF;
      RETURN jsonb_build_object('success', false, 'status', 'disburse_refused', 'error', v_err, 'amount', 0);
    END;
  END LOOP;

  INSERT INTO public.sp_signup_welcome_back_awards AS a
    (user_id, signed_up_at, status, amount, union_id, club_id, op_id, transaction_id, awarded_at, email, phone, last_error)
  VALUES
    (p_user_id, v_human.created_at, 'awarded',
     COALESCE(NULLIF(v_payment ->> 'amount', '')::numeric, v_amount),
     v_union, v_kings, v_op,
     NULLIF(v_payment ->> 'transaction_id', '')::uuid,
     clock_timestamp(), v_email, v_phone, NULL)
  ON CONFLICT (user_id) DO UPDATE
    SET status = 'awarded',
        amount = EXCLUDED.amount,
        union_id = EXCLUDED.union_id,
        club_id = EXCLUDED.club_id,
        op_id = EXCLUDED.op_id,
        transaction_id = EXCLUDED.transaction_id,
        awarded_at = EXCLUDED.awarded_at,
        email = EXCLUDED.email,
        phone = EXCLUDED.phone,
        last_error = NULL,
        failed_at = NULL,
        updated_at = clock_timestamp();

  BEGIN
    PERFORM public.fn_raise_notification(
      p_user_id,
      'welcome_back_chips',
      format('%s Free Chips Added To Your %s Wallet', v_amount_txt, COALESCE(v_club_name, 'KINGS CLUB')),
      format('Your %s promotional free chips from the Midway Union are ready in %s. Sit down and play your first hand.', v_amount_txt, COALESCE(v_club_name, 'KINGS CLUB')),
      '/hub/club-arena/?welcome=chips',
      jsonb_build_object('amount', v_amount, 'club_id', v_kings, 'club', v_club_name, 'op_id', v_op, 'promotion', 'promo_signup_campaign')
    );
    UPDATE public.sp_signup_welcome_back_awards
       SET notification_at = clock_timestamp(), updated_at = clock_timestamp()
     WHERE user_id = p_user_id;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
    UPDATE public.sp_signup_welcome_back_awards
       SET last_error = 'notification: ' || v_err, updated_at = clock_timestamp()
     WHERE user_id = p_user_id;
  END;

  RETURN jsonb_build_object(
    'success', true,
    'status', CASE WHEN COALESCE((v_payment ->> 'replayed')::boolean, false) THEN 'already_claimed' ELSE 'granted' END,
    'amount', COALESCE(NULLIF(v_payment ->> 'amount', '')::numeric, v_amount),
    'club_id', v_kings,
    'club_code', 25450,
    'club', COALESCE(v_club_name, 'KINGS CLUB'),
    'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')::uuid,
    'op_id', v_op,
    'replayed', COALESCE((v_payment ->> 'replayed')::boolean, false)
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_sp_grant_promo_signup_chips(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_grant_promo_signup_chips(uuid, text) TO service_role;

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
  v_state text;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_sp_vip_signup_promo_claim_chips is service_role only' USING ERRCODE = '42501';
  END IF;
  -- Canonical per-user lock order: lock profiles FOR NO KEY UPDATE before
  -- fn_club_membership_lock and VIP award tables.
  IF p_user_id IS NOT NULL THEN
    PERFORM 1 FROM public.profiles p WHERE p.id = p_user_id FOR NO KEY UPDATE;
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
      v_chips := public.fn_sp_grant_promo_signup_chips(p_user_id, NULL);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE;
    IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
      RAISE;
    END IF;
    v_chips := jsonb_build_object('success', false, 'status', 'error', 'error', v_err, 'sqlstate', v_state);
  END;
  PERFORM smarter_private.vip_signup_promo_note_chips(p_user_id, v_chips);
  IF COALESCE((v_chips ->> 'success')::boolean, false) AND v_row.diamonds_status = 'granted' THEN
    PERFORM smarter_private.vip_resolve_paid_invoice_alert(v_row.stripe_invoice_id);
  END IF;
  RETURN v_chips;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_sp_vip_signup_promo_claim_chips(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_vip_signup_promo_claim_chips(uuid) TO service_role;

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
  v_state text;
  v_has_profile boolean := false;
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

  -- Canonical per-user lock order: lock profiles FOR NO KEY UPDATE and
  -- fn_club_membership_lock BEFORE vip_subscriptions or fn_ca_mint so concurrent
  -- webhook projections and club joins never invert locks into a 40P01 deadlock.
  PERFORM 1 FROM public.profiles p WHERE p.id = p_user_id FOR NO KEY UPDATE;
  v_has_profile := FOUND;
  PERFORM public.fn_club_membership_lock(p_user_id);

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
  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || p_user_id::text, 0));
  IF NOT v_has_profile THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_user');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-signup-promo:' || p_user_id::text, 0));

  INSERT INTO public.vip_signup_promo_awards
    (user_id, stripe_subscription_id, stripe_invoice_id, amount_paid_cents, paid_at)
  VALUES (p_user_id, p_stripe_subscription_id, p_stripe_invoice_id, p_amount_paid_cents, p_paid_at)
  ON CONFLICT DO NOTHING;

  SELECT * INTO v_row FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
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
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE;
      IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
        RAISE;
      END IF;
      v_mint := jsonb_build_object('ok', false, 'error', v_err, 'sqlstate', v_state);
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
REVOKE ALL ON FUNCTION public.fn_sp_vip_signup_promo_award(uuid, text, text, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_vip_signup_promo_award(uuid, text, text, integer, timestamptz) TO service_role;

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

  -- Canonical per-user lock order: lock profiles FOR NO KEY UPDATE before
  -- vip_subscriptions and award_diamonds_v2 (profiles FOR UPDATE).
  PERFORM 1 FROM public.profiles p WHERE p.id = p_user_id FOR NO KEY UPDATE;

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
REVOKE ALL ON FUNCTION public.fn_sp_vip_renewal_promo_award(uuid, text, text, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_vip_renewal_promo_award(uuid, text, text, integer, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_sp_settle_vip_paid_invoice(
  p_user_id uuid, p_stripe_subscription_id text, p_stripe_invoice_id text,
  p_amount_paid_cents integer, p_paid_at timestamp with time zone, p_kind text,
  p_customer_id text, p_charge_id text, p_payment_intent_id text,
  p_period_start timestamp with time zone, p_period_end timestamp with time zone, p_currency text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'VIP settlement requires service_role' USING ERRCODE = '42501';
  END IF;
  IF p_currency IS DISTINCT FROM 'usd' OR COALESCE(p_kind,'') NOT IN ('signup','renewal')
     OR COALESCE(p_charge_id,'') !~ '^ch_[A-Za-z0-9]+$'
     OR COALESCE(p_payment_intent_id,'') !~ '^pi_[A-Za-z0-9]+$'
     OR COALESCE(p_customer_id,'') !~ '^cus_[A-Za-z0-9]+$'
     OR NOT COALESCE(p_paid_at >= p_period_start AND p_paid_at < p_period_end, false) THEN
    RAISE EXCEPTION 'Invalid VIP invoice identity or paid period';
  END IF;

  -- Canonical per-user lock order: lock profiles FOR NO KEY UPDATE before
  -- vip-paid-invoice and vip_subscriptions FOR SHARE so concurrent Stripe
  -- subscription projections (profiles -> vip_subscriptions) never AB-BA deadlock.
  IF p_user_id IS NOT NULL THEN
    PERFORM 1 FROM public.profiles p WHERE p.id = p_user_id FOR NO KEY UPDATE;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
  PERFORM 1 FROM public.vip_subscriptions s
   WHERE s.stripe_subscription_id = p_stripe_subscription_id AND s.user_id = p_user_id
     AND s.stripe_customer_id = p_customer_id AND s.status = 'active'
     AND s.current_period_start = p_period_start AND s.current_period_end = p_period_end FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VIP paid period or owner changed'; END IF;

  IF p_kind = 'signup' THEN
    v_result := public.fn_sp_vip_signup_promo_award(p_user_id,p_stripe_subscription_id,
      p_stripe_invoice_id,p_amount_paid_cents,p_paid_at);
  ELSE
    v_result := public.fn_sp_vip_renewal_promo_award(p_user_id,p_stripe_subscription_id,
      p_stripe_invoice_id,p_amount_paid_cents,p_paid_at);
  END IF;
  IF v_result ->> 'status' IN ('payment_reversed','already_qualified') THEN RETURN v_result; END IF;

  IF p_kind = 'signup' AND v_result ->> 'status' = 'qualified' THEN
    INSERT INTO public.vip_paid_invoice_terms
      (stripe_invoice_id,stripe_subscription_id,user_id,kind,period_start,period_end,paid_at)
    SELECT a.stripe_invoice_id,a.stripe_subscription_id,a.user_id,p_kind,p_period_start,p_period_end,a.paid_at
      FROM public.vip_signup_promo_awards a
     WHERE a.user_id = p_user_id AND a.stripe_invoice_id = p_stripe_invoice_id
       AND a.stripe_subscription_id = p_stripe_subscription_id AND a.paid_at = p_paid_at
    ON CONFLICT (stripe_invoice_id) DO NOTHING;
  END IF;

  UPDATE public.vip_paid_invoice_terms
     SET charge_id = p_charge_id, payment_intent_id = p_payment_intent_id
   WHERE stripe_invoice_id = p_stripe_invoice_id AND user_id = p_user_id AND kind = p_kind
     AND stripe_subscription_id = p_stripe_subscription_id AND paid_at = p_paid_at
     AND period_start = p_period_start AND period_end = p_period_end
     AND (charge_id IS NULL OR (charge_id = p_charge_id AND payment_intent_id = p_payment_intent_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'VIP settlement does not match the recorded payment'; END IF;

  -- Close any prior StripeVipPaymentUnconfirmed firing row for this exact settled invoice.
  IF (p_kind = 'signup'
      AND COALESCE((v_result ->> 'success')::boolean, false)
      AND v_result ->> 'status' = 'qualified'
      AND v_result ->> 'diamonds_status' = 'granted'
      AND COALESCE(v_result ->> 'chips_status', '') IN
          ('granted', 'phone_not_verified', 'waiting_for_club_join', 'review_denied', 'chip_dumping_disqualified'))
     OR (p_kind = 'renewal'
      AND COALESCE((v_result ->> 'diamonds')::integer, 0) = 500
      AND COALESCE(v_result ->> 'status', '') IN
          ('awarded', 'already_awarded', 'no_union_club', 'chip_dumping_disqualified')) THEN
    PERFORM smarter_private.vip_resolve_paid_invoice_alert(p_stripe_invoice_id);
  END IF;

  RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.fn_sp_vip_promo_payment_reversed(p_stripe_invoice_id text, p_stripe_subscription_id text, p_event text, p_charge_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_pre_user uuid;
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

  -- Canonical per-user lock order: read candidate user_id without row locks and
  -- acquire profiles FOR NO KEY UPDATE before vip-paid-invoice advisory lock.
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
  IF v_user IS NULL THEN RETURN false; END IF;
  IF v_user IS DISTINCT FROM v_pre_user THEN
    PERFORM 1 FROM public.profiles p WHERE p.id = v_user FOR NO KEY UPDATE;
  END IF;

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

INSERT INTO smarter_private.reliability_alert_classes (
  priority, source_pattern, alertname_pattern, severity_pattern, job_pattern,
  incident_class, default_severity, is_incident, escalate_immediately, quiet_window_seconds,
  note
)
SELECT
  150, 'worldhub.stripe-webhook', 'StripeVipPaymentUnconfirmed', '%', '%',
  'money_integrity', 'critical', true, false, 1800,
  'World Hub Stripe VIP paid webhook settlement verification; resolves automatically via vip_resolve_paid_invoice_alert / resolvePaidVipWebhookAlerts when the paid VIP invoice settles'
WHERE NOT EXISTS (
  SELECT 1 FROM smarter_private.reliability_alert_classes c
   WHERE c.source_pattern = 'worldhub.stripe-webhook'
     AND c.alertname_pattern = 'StripeVipPaymentUnconfirmed'
);

DO $reconcile$
DECLARE
  v_inv text;
BEGIN
  FOR v_inv IN
    SELECT t.stripe_invoice_id
      FROM public.vip_paid_invoice_terms t
     WHERE t.charge_id IS NOT NULL
       AND t.payment_intent_id IS NOT NULL
       AND (
         (t.kind = 'signup' AND EXISTS (
            SELECT 1 FROM public.vip_signup_promo_awards a
             WHERE a.stripe_invoice_id = t.stripe_invoice_id
               AND a.reversed_at IS NULL
               AND a.diamonds_status = 'granted'
               AND a.chips_status IN ('granted', 'phone_not_verified', 'waiting_for_club_join', 'review_denied', 'chip_dumping_disqualified')))
         OR
         (t.kind = 'renewal' AND EXISTS (
            SELECT 1 FROM public.vip_renewal_promo_awards a
             WHERE a.stripe_invoice_id = t.stripe_invoice_id
               AND a.reversed_at IS NULL
               AND a.diamonds = 500
               AND a.status IN ('awarded', 'no_union_club', 'chip_dumping_disqualified')))
       )
  LOOP
    PERFORM smarter_private.vip_resolve_paid_invoice_alert(v_inv);
  END LOOP;
END
$reconcile$;

DO $post$
DECLARE
  v_settle regprocedure := 'public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text)'::regprocedure;
  v_signup regprocedure := 'public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure;
  v_renewal regprocedure := 'public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure;
  v_claim regprocedure := 'public.fn_sp_vip_signup_promo_claim_chips(uuid)'::regprocedure;
  v_reverse regprocedure := 'public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure;
  v_helper regprocedure := 'smarter_private.vip_resolve_paid_invoice_alert(text)'::regprocedure;
BEGIN
  IF strpos(pg_get_functiondef(v_settle), 'FOR NO KEY UPDATE') = 0
     OR strpos(pg_get_functiondef(v_signup), 'FOR NO KEY UPDATE') = 0
     OR strpos(pg_get_functiondef(v_renewal), 'FOR NO KEY UPDATE') = 0
     OR strpos(pg_get_functiondef(v_claim), 'FOR NO KEY UPDATE') = 0
     OR strpos(pg_get_functiondef(v_reverse), 'FOR NO KEY UPDATE') = 0
     OR strpos(pg_get_functiondef(v_signup), '40P01') = 0
     OR strpos(pg_get_functiondef(v_renewal), '40P01') = 0
     OR strpos(pg_get_functiondef(v_claim), '40P01') = 0
     OR strpos(pg_get_functiondef('public.fn_ca_signup_bonus(uuid)'::regprocedure), '40P01') = 0
     OR strpos(pg_get_functiondef('public.fn_sp_grant_promo_signup_chips(uuid,text)'::regprocedure), '40P01') = 0
     OR NOT has_function_privilege('service_role', v_settle, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_signup, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_renewal, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_claim, 'EXECUTE')
     OR NOT has_function_privilege('service_role', v_reverse, 'EXECUTE')
     OR has_function_privilege('authenticated', v_settle, 'EXECUTE')
     OR has_function_privilege('authenticated', v_signup, 'EXECUTE')
     OR has_function_privilege('authenticated', v_renewal, 'EXECUTE')
     OR has_function_privilege('authenticated', v_claim, 'EXECUTE')
     OR has_function_privilege('authenticated', v_reverse, 'EXECUTE')
     OR has_function_privilege('anon', v_settle, 'EXECUTE')
     OR has_function_privilege('service_role', v_helper, 'EXECUTE')
     OR has_function_privilege('authenticated', v_helper, 'EXECUTE')
     OR has_function_privilege('anon', v_helper, 'EXECUTE')
     OR NOT EXISTS (
       SELECT 1 FROM smarter_private.reliability_alert_classes c
        WHERE c.source_pattern = 'worldhub.stripe-webhook'
          AND c.alertname_pattern = 'StripeVipPaymentUnconfirmed'
          AND c.incident_class = 'money_integrity'
     ) THEN
    RAISE EXCEPTION 'post-apply verification failed for VIP settlement lock-order and alert resolution hardening';
  END IF;
END
$post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════════
-- ROLLBACK (Tier 3 — paste as a new forward revert migration if needed)
-- ═══════════════════════════════════════════════════════════════════════════
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- SET LOCAL statement_timeout = '20s';
-- DELETE FROM smarter_private.reliability_alert_classes
--  WHERE source_pattern = 'worldhub.stripe-webhook'
--    AND alertname_pattern = 'StripeVipPaymentUnconfirmed';
-- -- Re-apply predecessor definitions of the 8 pinned functions (md5s in $pre$)
-- -- and DROP FUNCTION IF EXISTS smarter_private.vip_resolve_paid_invoice_alert(text);
-- COMMIT;
