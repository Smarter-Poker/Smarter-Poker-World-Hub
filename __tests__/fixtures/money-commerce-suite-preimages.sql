-- Exact production pre-images captured 2026-12-21 prior to migrations 20261221190500 & 20261221191000

CREATE OR REPLACE FUNCTION public.complete_stripe_webhook_event(p_event_id text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  UPDATE public.stripe_webhook_events
     SET processing_status = 'done', completed_at = now(), locked_at = NULL
   WHERE event_id = p_event_id
$function$;

CREATE OR REPLACE FUNCTION public.fn_record_operational_alert(p_source text, p_event_key text, p_alertname text, p_status text, p_severity text, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE v_id bigint;
BEGIN
  -- A repeat delivery bumps the receipt. It never rewrites evidence, and it
  -- never changes a destination the row already names. The one thing it adds
  -- is the destination a row recorded before its writer addressed alerts:
  -- without it, a long-running alert first recorded unaddressed stays out of
  -- the owning lane for as long as it keeps firing.
  --
  -- AN INFORMATIONAL EVENT IS RECORDED INFORMATIONAL (2026-10-15). A row
  -- whose writer says status 'info' AND severity 'info' is a record, not an
  -- incident: the hourly "Accounting Documents Issued (Owner Copy)" summary
  -- (20260927143752) and the per-release receipts of a Post-Deploy episode
  -- (the episode's own firing row is the alert). It lands as 'informational',
  -- which the fleet does not triage, instead of 'new', which it must close by
  -- hand every hour. Everything else still lands 'new'.
  INSERT INTO public.operational_alert_events(source,event_key,alertname,status,severity,payload,investigation_status)
  VALUES(p_source,p_event_key,p_alertname,p_status,p_severity,p_payload,
         CASE WHEN p_status = 'info' AND p_severity = 'info' THEN 'informational' ELSE 'new' END)
  ON CONFLICT (source,event_key) DO UPDATE
  SET last_received_at=clock_timestamp(), delivery_count=operational_alert_events.delivery_count+1,
      payload=CASE
        WHEN jsonb_typeof(operational_alert_events.payload)='object'
         AND NOT (operational_alert_events.payload ? 'target_task_id')
         AND jsonb_typeof(EXCLUDED.payload->'target_task_id')='string'
        THEN operational_alert_events.payload
             || jsonb_build_object('target_task_id',EXCLUDED.payload->'target_task_id')
        ELSE operational_alert_events.payload END
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_claim_club_invite_chip_offers(p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_offer record;
  v_club_name text;
  v_payment jsonb;
  v_err text;
  v_claimed jsonb := '[]'::jsonb;
  v_failed jsonb := '[]'::jsonb;
  v_claimed_count integer := 0;
  v_failed_count integer := 0;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_claim_club_invite_chip_offers is service_role only' USING ERRCODE = '42501';
  END IF;

  IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 'frozen',
      'claimed_count', 0,
      'failed_count', 0
    );
  END IF;

  FOR v_offer IN
    SELECT o.*
    FROM public.club_invite_chip_offers o
    INNER JOIN public.club_members cm
      ON cm.club_id = o.club_id
     AND cm.user_id = o.user_id
     AND COALESCE(cm.is_active, true) = true
     AND COALESCE(cm.status, 'active') IN ('active', 'approved')
     AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
    WHERE o.status = 'pending'
      AND (p_user_id IS NULL OR o.user_id = p_user_id)
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    BEGIN
      SELECT name INTO v_club_name FROM public.clubs WHERE id = v_offer.club_id;

      v_payment := public.fn_promo_disburse(
        'union',
        v_offer.union_id,
        'player',
        v_offer.user_id,
        v_offer.amount,
        COALESCE(
          v_offer.note,
          format('KINGS CLUB Invite Welcome Bonus - %s free chips for joining %s', to_char(v_offer.amount, 'FM999999990.##'), COALESCE(v_club_name, 'KINGS CLUB'))
        ),
        v_offer.club_id,
        v_offer.op_id
      );

      IF COALESCE((v_payment ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION '%', COALESCE(v_payment ->> 'error', 'Promo disbursement refused');
      END IF;

      UPDATE public.club_invite_chip_offers
         SET status = 'claimed',
             claimed_at = clock_timestamp(),
             transaction_id = NULLIF(v_payment ->> 'transaction_id', '')::uuid,
             last_error = NULL,
             updated_at = clock_timestamp()
       WHERE id = v_offer.id;

      BEGIN
        PERFORM public.fn_raise_notification(
          v_offer.user_id,
          'welcome_back_chips',
          format('%s Free Chips Added To Your %s Wallet', to_char(v_offer.amount, 'FM999999990.##'), COALESCE(v_club_name, 'KINGS CLUB')),
          format('Welcome to %s! Your %s free promo chips are ready in your club wallet. Grab a seat and play!', COALESCE(v_club_name, 'KINGS CLUB'), to_char(v_offer.amount, 'FM999999990.##')),
          '/hub/club-arena/?welcome=chips',
          jsonb_build_object(
            'amount', v_offer.amount,
            'club_id', v_offer.club_id,
            'club', COALESCE(v_club_name, 'KINGS CLUB'),
            'op_id', v_offer.op_id,
            'promotion', 'kings_club_invite_25'
          )
        );
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;

      v_claimed_count := v_claimed_count + 1;
      v_claimed := v_claimed || jsonb_build_object(
        'user_id', v_offer.user_id,
        'club_id', v_offer.club_id,
        'amount', v_offer.amount,
        'transaction_id', NULLIF(v_payment ->> 'transaction_id', '')
      );
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      UPDATE public.club_invite_chip_offers
         SET last_error = v_err,
             updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      v_failed_count := v_failed_count + 1;
      v_failed := v_failed || jsonb_build_object(
        'user_id', v_offer.user_id,
        'error', v_err
      );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'claimed_count', v_claimed_count,
    'failed_count', v_failed_count,
    'claimed', v_claimed,
    'failed', v_failed
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_claim_kings_club_ad_offer(p_user_id uuid, p_offer_type text DEFAULT NULL::text, p_invite_code text DEFAULT 'ZG9YGMZ'::text, p_ad_id text DEFAULT NULL::text, p_form_id text DEFAULT NULL::text, p_utm_campaign text DEFAULT NULL::text, p_offer_source text DEFAULT NULL::text, p_device_id text DEFAULT NULL::text, p_admin_override boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_union          constant uuid := 'fade0000-0000-0000-0000-000000000001';
  v_kings          constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  v_system_actor   constant uuid := '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
  v_offer_in       text := lower(NULLIF(btrim(COALESCE(p_offer_type, '')), ''));
  v_code           text := upper(COALESCE(NULLIF(btrim(COALESCE(p_invite_code, '')), ''), 'ZG9YGMZ'));
  v_device         text := lower(NULLIF(btrim(COALESCE(p_device_id, '')), ''));
  v_offer          public.club_invite_promo_offers%ROWTYPE;
  v_profile        record;
  v_auth_email     text;
  v_canon_email    text;
  v_email_local    text;
  v_email_domain   text;
  v_email_hash     text;
  v_phone_digits   text;
  v_phone_hash     text;
  v_device_hash    text;
  v_club_name      text;
  v_review         text;
  v_risk_level     text;
  v_daily_cap      integer;
  v_today_count    integer;
  v_day_start      timestamptz;
  v_wallet_floor   numeric;
  v_promo_bal      numeric;
  v_ip_claims_24h  integer;
  v_paused_all     numeric;
  v_paused_offer   numeric;
  v_payment        jsonb;
  v_avail          numeric;
  v_after          numeric;
  v_ticket_id      uuid;
  v_tx_id          uuid;
  v_expires_at     timestamptz;
  v_context        jsonb;
  v_setting        text;
  v_prior_tx       record;
  v_clean          boolean;
  v_owner          uuid;
  v_err            text;
  v_offer_label    text;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_claim_kings_club_ad_offer is service_role only' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'status', 'invalid_user', 'amount', 0);
  END IF;

  IF v_offer_in IS NOT NULL AND v_offer_in NOT IN ('chips25', 'ticket35') THEN
    v_offer_in := NULL;
  END IF;

  IF public.fn_platform_frozen() OR public.fn_entry_purchases_frozen() THEN
    RETURN jsonb_build_object('success', false, 'status', 'frozen', 'amount', 0);
  END IF;

  PERFORM public.fn_club_membership_lock(p_user_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || p_user_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('kings-club-ad-offer:' || p_user_id::text, 0));

  IF v_offer_in IS NOT NULL THEN
    INSERT INTO public.club_invite_promo_offers (
      user_id, club_id, union_id, invite_code, offer_type, amount, status,
      ad_id, form_id, utm_campaign, offer_source
    ) VALUES (
      p_user_id, v_kings, v_union, left(v_code, 24), v_offer_in,
      CASE WHEN v_offer_in = 'chips25' THEN 25.00 ELSE 35.00 END,
      'pending',
      NULLIF(left(btrim(COALESCE(p_ad_id, '')), 64), ''),
      NULLIF(left(btrim(COALESCE(p_form_id, '')), 64), ''),
      NULLIF(left(btrim(COALESCE(p_utm_campaign, '')), 120), ''),
      NULLIF(left(btrim(COALESCE(p_offer_source, '')), 64), '')
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  SELECT * INTO v_offer
    FROM public.club_invite_promo_offers
   WHERE user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'status', 'no_offer', 'amount', 0);
  END IF;

  v_offer_label := CASE
    WHEN v_offer.offer_type = 'chips25' THEN '25 Free Bankroll Builder Chips'
    ELSE '35 Free Tournament Ticket (30-Day Expiry)'
  END;

  IF v_offer.status = 'auto_issued' THEN
    RETURN jsonb_build_object(
      'success', true,
      'replayed', true,
      'status', 'already_issued',
      'offer_type', v_offer.offer_type,
      'amount', v_offer.amount,
      'ticket_id', v_offer.ticket_id,
      'transaction_id', v_offer.transaction_id,
      'expires_at', v_offer.expires_at
    );
  END IF;

  IF v_offer.status IN ('declined', 'expired', 'already_claimed') AND NOT p_admin_override THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', v_offer.status,
      'offer_type', v_offer.offer_type,
      'amount', 0
    );
  END IF;

  SELECT p.id, p.username, p.phone, p.phone_verified, p.email_verified, p.is_horse
    INTO v_profile
    FROM public.profiles p
   WHERE p.id = p_user_id;

  IF NOT FOUND OR COALESCE(v_profile.is_horse, false) THEN
    RETURN jsonb_build_object('success', false, 'status', 'ineligible_account', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM smarter_private.sp_real_humans h WHERE h.id = p_user_id) THEN
    RETURN jsonb_build_object('success', false, 'status', 'ineligible_account', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  IF smarter_private.bankroll_challenge_has_chip_dumping(p_user_id) THEN
    UPDATE public.club_invite_promo_offers
       SET status = 'declined', hold_reason = 'chip_dumping_disqualified', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'chip_dumping_disqualified', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  SELECT r.decision INTO v_review FROM public.ca_signup_bonus_reviews r WHERE r.user_id = p_user_id;
  IF v_review = 'denied' AND NOT p_admin_override THEN
    UPDATE public.club_invite_promo_offers
       SET status = 'declined', hold_reason = 'review_denied', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'review_denied', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  IF NULLIF(btrim(COALESCE(v_profile.username, '')), '') IS NULL
     OR v_profile.username ~* '^Player[0-9a-f]{8,}$' THEN
    UPDATE public.club_invite_promo_offers
       SET hold_reason = 'waiting_alias', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'waiting_alias', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.club_members cm
     WHERE cm.club_id = v_offer.club_id
       AND cm.user_id = p_user_id
       AND cm.role <> 'owner'
       AND COALESCE(cm.is_active, true)
       AND COALESCE(cm.status, 'active') IN ('active', 'approved')
       AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
  ) THEN
    UPDATE public.club_invite_promo_offers
       SET hold_reason = 'waiting_club_join', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'waiting_club_join', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  IF v_profile.phone_verified IS DISTINCT FROM true AND v_profile.email_verified IS DISTINCT FROM true THEN
    UPDATE public.club_invite_promo_offers
       SET hold_reason = 'waiting_phone_and_email', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'waiting_phone_and_email', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;
  IF v_profile.phone_verified IS DISTINCT FROM true THEN
    UPDATE public.club_invite_promo_offers
       SET hold_reason = 'waiting_phone_verification', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'waiting_phone_verification', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;
  IF v_profile.email_verified IS DISTINCT FROM true THEN
    UPDATE public.club_invite_promo_offers
       SET hold_reason = 'waiting_email_verification', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'waiting_email_verification', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  SELECT b.phone_hash INTO v_phone_hash
    FROM public.ca_signup_promo_verified_phones b
   WHERE b.user_id = p_user_id;

  IF v_phone_hash IS NULL THEN
    v_phone_digits := regexp_replace(COALESCE(v_profile.phone, ''), '[^0-9]', '', 'g');
    IF length(v_phone_digits) BETWEEN 10 AND 15 THEN
      v_phone_hash := encode(extensions.digest('signup-phone:' || v_phone_digits, 'sha256'), 'hex');
      INSERT INTO public.ca_signup_promo_verified_phones (user_id, phone_hash)
      VALUES (p_user_id, v_phone_hash)
      ON CONFLICT (user_id) DO NOTHING;
    ELSE
      RETURN jsonb_build_object('success', false, 'status', 'waiting_phone_verification', 'offer_type', v_offer.offer_type, 'amount', 0);
    END IF;
  END IF;

  SELECT lower(btrim(COALESCE(u.email, ''))) INTO v_auth_email
    FROM auth.users u
   WHERE u.id = p_user_id;

  IF v_auth_email <> '' AND position('@' IN v_auth_email) > 1 THEN
    v_email_local := split_part(v_auth_email, '@', 1);
    v_email_domain := split_part(v_auth_email, '@', 2);
    IF v_email_domain IN ('gmail.com', 'googlemail.com') THEN
      v_email_domain := 'gmail.com';
      v_email_local := replace(split_part(v_email_local, '+', 1), '.', '');
    ELSE
      v_email_local := split_part(v_email_local, '+', 1);
    END IF;
    v_canon_email := v_email_local || '@' || v_email_domain;
    v_email_hash := encode(extensions.digest('signup-email:' || v_canon_email, 'sha256'), 'hex');
  END IF;

  IF v_device IS NOT NULL AND v_device ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_device_hash := encode(extensions.digest('signup-device:' || v_device, 'sha256'), 'hex');
  END IF;

  UPDATE public.club_invite_promo_offers
     SET email_sha256 = COALESCE(v_email_hash, email_sha256),
         phone_sha256 = COALESCE(v_phone_hash, phone_sha256),
         updated_at = clock_timestamp()
   WHERE id = v_offer.id;

  IF EXISTS (
    SELECT 1 FROM public.sp_signup_welcome_back_awards a
     WHERE a.user_id = p_user_id AND a.status = 'awarded'
  ) OR EXISTS (
    SELECT 1 FROM public.club_invite_chip_offers c
     WHERE c.user_id = p_user_id AND c.status = 'claimed'
  ) THEN
    UPDATE public.club_invite_promo_offers
       SET status = 'already_claimed', hold_reason = 'prior_signup_promo_claimed', updated_at = clock_timestamp()
     WHERE id = v_offer.id;
    RETURN jsonb_build_object('success', false, 'status', 'already_claimed', 'offer_type', v_offer.offer_type, 'amount', 0);
  END IF;

  IF NOT p_admin_override THEN
    -- 1. Operator Instant Pause / Kill Switch
    v_paused_all := COALESCE(public.fn_sp_setting('kings_club_ad_offer_paused_all', 0), 0);
    v_paused_offer := COALESCE(
      public.fn_sp_setting(
        CASE WHEN v_offer.offer_type = 'chips25' THEN 'kings_club_ad_offer_paused_chips25' ELSE 'kings_club_ad_offer_paused_ticket35' END,
        0
      ),
      0
    );
    IF v_paused_all >= 1 OR v_paused_offer >= 1 THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review', hold_reason = 'offer_paused', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             auto_payout_status = 'manual_review',
             notes = COALESCE(NULLIF(notes, ''), 'Paused For Manual Review: Auto-Payout Switch Paused By Operator'),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object('success', false, 'status', 'manual_review', 'reason', 'offer_paused', 'offer_type', v_offer.offer_type, 'amount', 0);
    END IF;

    -- 2. VoIP / Virtual Burner Carrier Hold
    IF lower(COALESCE(v_offer.carrier_type, '')) IN ('voip', 'virtual', 'nonfixedvoip') THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review', hold_reason = 'voip_carrier_review', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             auto_payout_status = 'manual_review',
             notes = COALESCE(NULLIF(notes, ''), 'Paused For Manual Review: VoIP Or Virtual Carrier Detected'),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object('success', false, 'status', 'manual_review', 'reason', 'voip_carrier_review', 'offer_type', v_offer.offer_type, 'amount', 0);
    END IF;

    -- 3. IP Velocity Guard (>2 auto-payouts from same IP within 24 hours)
    IF NULLIF(btrim(COALESCE(v_offer.claim_ip_sha256, '')), '') IS NOT NULL THEN
      SELECT count(*)::integer INTO v_ip_claims_24h
        FROM public.club_invite_promo_offers o_ip
       WHERE o_ip.user_id <> p_user_id
         AND o_ip.status = 'auto_issued'
         AND o_ip.claim_ip_sha256 = v_offer.claim_ip_sha256
         AND o_ip.claimed_at >= clock_timestamp() - interval '24 hours';
      IF v_ip_claims_24h >= 2 THEN
        UPDATE public.club_invite_promo_offers
           SET status = 'manual_review', hold_reason = 'ip_velocity_review', updated_at = clock_timestamp()
         WHERE id = v_offer.id;
        UPDATE public.club_invite_ticket_queue
           SET offer_type = COALESCE(offer_type, v_offer.offer_type),
               auto_payout_status = 'manual_review',
               notes = COALESCE(NULLIF(notes, ''), 'Paused For Manual Review: Multiple Auto-Payouts From Same IP In 24h'),
               updated_at = clock_timestamp()
         WHERE user_id = p_user_id;
        RETURN jsonb_build_object('success', false, 'status', 'manual_review', 'reason', 'ip_velocity_review', 'offer_type', v_offer.offer_type, 'amount', 0);
      END IF;
    END IF;

    -- 4. High Risk Queue Review
    SELECT q.risk_level INTO v_risk_level
      FROM public.club_invite_ticket_queue q
     WHERE q.user_id = p_user_id
     ORDER BY q.created_at DESC
     LIMIT 1;

    IF v_risk_level = 'high' THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review', hold_reason = 'high_risk_review', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             auto_payout_status = 'manual_review',
             notes = COALESCE(NULLIF(notes, ''), 'Paused For Manual Review: High Risk Signals'),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object('success', false, 'status', 'manual_review', 'reason', 'high_risk_review', 'offer_type', v_offer.offer_type, 'amount', 0);
    END IF;

    -- 5. Duplicate Identity Check (Phone, Canonical Email, Device)
    IF EXISTS (
      SELECT 1 FROM public.club_invite_promo_offers o2
       WHERE o2.user_id <> p_user_id
         AND o2.status = 'auto_issued'
         AND (
           o2.phone_sha256 = v_phone_hash
           OR (v_email_hash IS NOT NULL AND o2.email_sha256 = v_email_hash)
         )
    ) OR EXISTS (
      SELECT 1 FROM public.ca_signup_promo_identity_claims ic
       WHERE ic.user_id <> p_user_id
         AND (
           (ic.identity_kind = 'phone' AND ic.identity_hash = v_phone_hash)
           OR (v_device_hash IS NOT NULL AND ic.identity_kind = 'device' AND ic.identity_hash = v_device_hash)
         )
    ) THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review', hold_reason = 'duplicate_identity', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             auto_payout_status = 'manual_review',
             notes = COALESCE(NULLIF(notes, ''), 'Paused For Manual Review: Matching Phone, Email, Or Device Already Claimed Promo'),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object('success', false, 'status', 'manual_review', 'reason', 'duplicate_identity', 'offer_type', v_offer.offer_type, 'amount', 0);
    END IF;

    -- 6. Daily Cap (Default 50/day Central)
    PERFORM pg_advisory_xact_lock(hashtextextended('kings-club-ad-offer-daily-cap', 0));
    v_daily_cap := GREATEST(1, COALESCE(public.fn_sp_setting('kings_club_ad_offer_daily_cap', 50), 50)::integer);
    v_day_start := date_trunc('day', clock_timestamp() AT TIME ZONE 'America/Chicago') AT TIME ZONE 'America/Chicago';
    SELECT count(*)::integer INTO v_today_count
      FROM public.club_invite_promo_offers o
     WHERE o.status = 'auto_issued'
       AND o.claimed_at >= v_day_start;

    IF v_today_count >= v_daily_cap THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review', hold_reason = 'daily_cap_reached', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             auto_payout_status = 'daily_cap_reached',
             notes = COALESCE(NULLIF(notes, ''), format('Daily Auto-Payout Cap Reached (%s/%s Today)', v_today_count, v_daily_cap)),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object(
        'success', false,
        'status', 'daily_cap_reached',
        'offer_type', v_offer.offer_type,
        'today_count', v_today_count,
        'daily_cap', v_daily_cap,
        'amount', 0
      );
    END IF;

    -- 7. Midway Union Promo Wallet Reserve Floor (Default 5,000 chips)
    v_wallet_floor := GREATEST(0, COALESCE(public.fn_sp_setting('kings_club_ad_offer_min_promo_wallet', 5000), 5000));
    SELECT COALESCE(uw.promo_wallet, 0) INTO v_promo_bal
      FROM public.union_wallets uw
     WHERE uw.union_id = v_offer.union_id;
    IF v_promo_bal IS NULL OR (v_promo_bal - v_offer.amount) < v_wallet_floor THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review',
             hold_reason = 'promo_wallet_floor_reached',
             last_error = format('Midway Union Promo Wallet (%s) At Or Below Reserve Floor (%s)', COALESCE(v_promo_bal, 0), v_wallet_floor),
             updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             auto_payout_status = 'manual_review',
             notes = COALESCE(NULLIF(notes, ''), 'Paused For Manual Review: Midway Union Promo Wallet Reserve Floor Reached'),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object(
        'success', false,
        'status', 'insufficient_promo_balance',
        'reason', 'promo_wallet_floor_reached',
        'offer_type', v_offer.offer_type,
        'amount', 0
      );
    END IF;
  END IF;

  SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id = v_offer.club_id;

  BEGIN
    IF NOT p_admin_override THEN
      INSERT INTO public.ca_signup_promo_identity_claims (identity_kind, identity_hash, user_id, operation_id)
      VALUES ('phone', v_phone_hash, p_user_id, v_offer.op_id)
      ON CONFLICT (identity_kind, identity_hash) DO NOTHING;

      SELECT ic.user_id INTO v_owner
        FROM public.ca_signup_promo_identity_claims ic
       WHERE ic.identity_kind = 'phone' AND ic.identity_hash = v_phone_hash;
      IF v_owner IS DISTINCT FROM p_user_id THEN
        RAISE EXCEPTION 'duplicate_identity' USING ERRCODE = 'PPT01';
      END IF;

      IF v_device_hash IS NOT NULL THEN
        INSERT INTO public.ca_signup_promo_identity_claims (identity_kind, identity_hash, user_id, operation_id)
        VALUES ('device', v_device_hash, p_user_id, v_offer.op_id)
        ON CONFLICT (identity_kind, identity_hash) DO NOTHING;

        SELECT ic.user_id INTO v_owner
          FROM public.ca_signup_promo_identity_claims ic
         WHERE ic.identity_kind = 'device' AND ic.identity_hash = v_device_hash;
        IF v_owner IS DISTINCT FROM p_user_id THEN
          RAISE EXCEPTION 'duplicate_identity' USING ERRCODE = 'PPT01';
        END IF;
      END IF;
    END IF;

    IF v_offer.offer_type = 'chips25' THEN
      v_payment := public.fn_promo_disburse(
        'union',
        v_offer.union_id,
        'player',
        p_user_id,
        v_offer.amount,
        format('Kings Club Ad Offer - 25 Free Bankroll Builder Chips From Midway Union In %s', COALESCE(v_club_name, 'KINGS CLUB')),
        v_offer.club_id,
        v_offer.op_id
      );

      IF COALESCE((v_payment ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION '%', COALESCE(v_payment ->> 'error', 'Midway Union Promo Disbursement Refused')
          USING ERRCODE = 'PPT02';
      END IF;

      v_tx_id := NULLIF(v_payment ->> 'transaction_id', '')::uuid;
      v_ticket_id := NULL;
      v_expires_at := NULL;

      IF NOT COALESCE((v_payment ->> 'replayed')::boolean, false) THEN
        v_clean := COALESCE(NULLIF(v_payment ->> 'recipient_after', '')::numeric, v_offer.amount) <= v_offer.amount
          AND COALESCE((SELECT cm.promo_balance FROM public.club_members cm
                         WHERE cm.club_id = v_offer.club_id AND cm.user_id = p_user_id), 0) <= 0;
        INSERT INTO public.ca_bankroll_challenge_entries
          (user_id, club_id, started_at, time_limit_days, status, ended_reason, ended_detail, ended_at)
        VALUES (
          p_user_id, v_offer.club_id, clock_timestamp(), 45,
          CASE WHEN v_clean THEN 'active' ELSE 'ended' END,
          CASE WHEN v_clean THEN NULL ELSE 'transfer' END,
          CASE WHEN v_clean THEN NULL ELSE 'chips_before_ad_offer' END,
          CASE WHEN v_clean THEN NULL ELSE clock_timestamp() END
        )
        ON CONFLICT (user_id) DO NOTHING;
      END IF;
    ELSE
      PERFORM pg_advisory_xact_lock(hashtextextended('agent-agreement:' || v_offer.club_id::text, 0));
      PERFORM pg_advisory_xact_lock(hashtextextended('cashier-hierarchy:' || v_offer.club_id::text, 0));
      PERFORM pg_advisory_xact_lock(hashtextextended('promo-disburse-op:' || v_offer.op_id::text, 0));

      SELECT ct.id, NULLIF(ct.metadata ->> 'ticket_id', '')::uuid AS ticket_id,
             NULLIF(ct.metadata ->> 'expires_at', '')::timestamptz AS expires_at
        INTO v_prior_tx
        FROM public.chip_transactions ct
       WHERE ct.transaction_type IN ('promo_disbursement', 'tournament_ticket_issue')
         AND ct.metadata ->> 'op_id' = v_offer.op_id::text
       LIMIT 1;

      IF FOUND AND v_prior_tx.ticket_id IS NOT NULL THEN
        v_tx_id := v_prior_tx.id;
        v_ticket_id := v_prior_tx.ticket_id;
        v_expires_at := COALESCE(v_prior_tx.expires_at, clock_timestamp() + interval '30 days');
      ELSE
        SELECT COALESCE(uw.promo_wallet, 0)
          INTO v_avail
          FROM public.union_wallets uw
         WHERE uw.union_id = v_offer.union_id
         FOR UPDATE;

        IF v_avail IS NULL THEN
          RAISE EXCEPTION 'Union Wallet Not Found' USING ERRCODE = 'PPT02';
        END IF;
        IF v_avail < v_offer.amount THEN
          RAISE EXCEPTION 'Insufficient Promo Balance' USING ERRCODE = 'PPT03';
        END IF;

        v_ticket_id := gen_random_uuid();
        v_expires_at := clock_timestamp() + interval '30 days';

        SELECT jsonb_object_agg(k, COALESCE(current_setting(k, true), ''))
          INTO v_context
          FROM unnest(ARRAY[
            'app.ledger_category',
            'app.ledger_counterparty',
            'app.ledger_counterparty_entity',
            'app.ledger_counterparty_label',
            'app.ledger_tournament',
            'app.ledger_autoledger_club_id',
            'app.ledger_autoskip_union_wallets'
          ]) settings(k);

        PERFORM set_config('app.ledger_tournament', '', true);
        PERFORM set_config('app.ledger_category', 'ticket_issue', true);
        PERFORM set_config('app.ledger_counterparty', 'escrow', true);
        PERFORM set_config('app.ledger_counterparty_entity', v_ticket_id::text, true);
        PERFORM set_config('app.ledger_counterparty_label', '', true);
        PERFORM set_config('app.ledger_autoledger_club_id', v_offer.club_id::text, true);
        PERFORM set_config('app.ledger_autoskip_union_wallets', '', true);

        UPDATE public.union_wallets
           SET promo_wallet = promo_wallet - v_offer.amount,
               updated_at = now()
         WHERE union_id = v_offer.union_id
           AND COALESCE(promo_wallet, 0) >= v_offer.amount
         RETURNING round(promo_wallet, 2) INTO v_after;

        FOR v_setting IN SELECT jsonb_object_keys(v_context) LOOP
          PERFORM set_config(v_setting, v_context ->> v_setting, true);
        END LOOP;

        IF v_after IS NULL THEN
          RAISE EXCEPTION 'Insufficient Promo Balance' USING ERRCODE = 'PPT03';
        END IF;

        INSERT INTO public.tournament_tickets (
          id, club_id, issued_by, holder_id, value, note, redemption_mode
        ) VALUES (
          v_ticket_id,
          v_offer.club_id,
          v_system_actor,
          p_user_id,
          v_offer.amount,
          format('Kings Club Promo 35 Tournament Ticket (Expires %s)', to_char(v_expires_at AT TIME ZONE 'America/Chicago', 'Mon DD, YYYY')),
          'wallet_chips'
        );

        INSERT INTO public.chip_transactions (
          club_id, from_user_id, to_user_id, amount, transaction_type, notes, metadata, balance_after
        ) VALUES (
          v_offer.club_id,
          v_system_actor,
          p_user_id,
          v_offer.amount,
          'tournament_ticket_issue',
          'Kings Club Ad Offer - 35 Free Tournament Ticket From Midway Union (30-Day Expiry)',
          jsonb_build_object(
            'op_id', v_offer.op_id,
            'funding_source', 'union_promo_wallet',
            'source_kind', 'union',
            'source_id', v_offer.union_id,
            'destination', 'tournament_ticket',
            'ticket_id', v_ticket_id,
            'escrow_entity_id', v_ticket_id,
            'expires_at', v_expires_at,
            'offer_type', 'ticket35',
            'play_through_subject', true,
            'promo_chip_play', true,
            'source_after', v_after
          ),
          NULL
        )
        RETURNING id INTO v_tx_id;

        INSERT INTO public.union_wallet_transactions (
          union_id, club_id, wallet, direction, amount, balance_after, tx_type, notes, created_by
        ) VALUES (
          v_offer.union_id,
          v_offer.club_id,
          'promo_wallet',
          'debit',
          v_offer.amount,
          v_after,
          'promo_ticket_disbursement',
          format('Kings Club Ad Offer - 35 Free Tournament Ticket (%s, 30-Day Expiry)', v_ticket_id),
          NULL
        );
      END IF;
    END IF;
  EXCEPTION
    WHEN SQLSTATE 'PPT01' THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review', hold_reason = 'duplicate_identity', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      RETURN jsonb_build_object('success', false, 'status', 'manual_review', 'reason', 'duplicate_identity', 'offer_type', v_offer.offer_type, 'amount', 0);
    WHEN SQLSTATE 'PPT03' THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'manual_review', hold_reason = 'insufficient_promo_balance', last_error = 'Insufficient Midway Union Promo Wallet Balance', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      RETURN jsonb_build_object('success', false, 'status', 'insufficient_promo_balance', 'offer_type', v_offer.offer_type, 'amount', 0);
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      UPDATE public.club_invite_promo_offers
         SET last_error = v_err, updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      RETURN jsonb_build_object('success', false, 'status', 'disburse_failed', 'error', v_err, 'offer_type', v_offer.offer_type, 'amount', 0);
  END;

  UPDATE public.club_invite_promo_offers
     SET status = 'auto_issued',
         ticket_id = v_ticket_id,
         transaction_id = v_tx_id,
         expires_at = v_expires_at,
         claimed_at = clock_timestamp(),
         hold_reason = NULL,
         last_error = NULL,
         email_code_hash = NULL,
         email_code_expires_at = NULL,
         updated_at = clock_timestamp()
   WHERE id = v_offer.id;

  UPDATE public.club_invite_ticket_queue
     SET offer_type = v_offer.offer_type,
         ticket_status = 'issued',
         ticket_issued_at = clock_timestamp(),
         auto_payout_status = 'auto_issued',
         auto_payout_ticket_id = v_ticket_id,
         auto_payout_transaction_id = v_tx_id,
         auto_payout_expires_at = v_expires_at,
         phone_verified = true,
         club_joined = true,
         notes = format('Auto-Issued From Midway Union Promo Wallet: %s', v_offer_label),
         updated_at = clock_timestamp()
   WHERE user_id = p_user_id;

  IF v_offer.offer_type = 'chips25' THEN
    BEGIN
      PERFORM public.fn_raise_notification(
        p_user_id,
        'welcome_back_chips',
        format('25 Free Chips Added To Your %s Wallet', COALESCE(v_club_name, 'KINGS CLUB')),
        format('Your 25 Free Bankroll Builder Chips From The Midway Union Are Ready In %s. Sit Down And Play!', COALESCE(v_club_name, 'KINGS CLUB')),
        '/hub/club-arena/?welcome=chips',
        jsonb_build_object(
          'amount', v_offer.amount,
          'club_id', v_offer.club_id,
          'club', COALESCE(v_club_name, 'KINGS CLUB'),
          'op_id', v_offer.op_id,
          'promotion', 'kings_club_ad_chips25'
        )
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'replayed', false,
    'status', 'auto_issued',
    'offer_type', v_offer.offer_type,
    'amount', v_offer.amount,
    'club_id', v_offer.club_id,
    'club', COALESCE(v_club_name, 'KINGS CLUB'),
    'ticket_id', v_ticket_id,
    'transaction_id', v_tx_id,
    'expires_at', v_expires_at,
    'op_id', v_offer.op_id,
    'today_count', COALESCE(v_today_count, 0) + 1,
    'daily_cap', COALESCE(v_daily_cap, 50)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_diamond_card_purchase_atomic(p_purchase_id uuid, p_session_id text, p_payment_intent_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_purchase public.diamond_purchases%ROWTYPE; v_credit jsonb; v_redemption jsonb;
  v_intent jsonb; v_total integer; v_new_balance integer; v_kind text;
  v_pkg public.diamond_packages%ROWTYPE; v_pkg_found boolean := false;
  v_refuse text;
BEGIN
  SELECT * INTO v_purchase FROM public.diamond_purchases WHERE id = p_purchase_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'purchase_not_found'); END IF;

  IF v_purchase.status = 'completed' THEN
    IF v_purchase.stripe_checkout_session_id IS DISTINCT FROM p_session_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'settlement_conflict');
    END IF;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'purchase_id', v_purchase.id,
      'redemption_status', v_purchase.metadata ->> 'redemption_status');
  END IF;

  -- A charge fully refunded before checkout.completed never credited this
  -- package. Acknowledge the later event as terminal success, bind its Stripe
  -- identities, and never call the wallet credit path.
  IF v_purchase.status = 'refunded'
     AND COALESCE((v_purchase.metadata ->> 'refund_before_settlement')::boolean, false) THEN
    IF v_purchase.stripe_checkout_session_id IS NOT NULL
       AND v_purchase.stripe_checkout_session_id IS DISTINCT FROM p_session_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'settlement_conflict');
    END IF;
    IF v_purchase.stripe_payment_intent_id IS NOT NULL
       AND v_purchase.stripe_payment_intent_id IS DISTINCT FROM p_payment_intent_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'settlement_conflict');
    END IF;
    UPDATE public.diamond_purchases
       SET stripe_checkout_session_id = COALESCE(stripe_checkout_session_id, p_session_id),
           stripe_payment_intent_id = COALESCE(stripe_payment_intent_id, p_payment_intent_id),
           metadata = COALESCE(metadata, '{}'::jsonb)
             || jsonb_build_object('terminal_settlement_acknowledged_at', now()),
           updated_at = now()
     WHERE id = v_purchase.id;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'terminal_refund', true,
      'purchase_id', v_purchase.id, 'redemption_status', 'not_requested');
  END IF;
  IF v_purchase.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'purchase_not_pending');
  END IF;

  v_total := COALESCE(v_purchase.diamonds_amount, 0) + COALESCE(v_purchase.bonus_diamonds, 0);

  -- === DR7, LOG-ONLY ======================================================
  -- A Stripe TEST-mode session settling into live balances. One such purchase
  -- already exists (fe35f19d, 2026-02-12, 100 diamonds). Whether it is
  -- reversed is Dan decision 6.11. This records it; it does not refuse it,
  -- because refusing a settle strands a charge Stripe has already taken.
  BEGIN
    IF p_session_id IS NOT NULL AND left(p_session_id, 8) = 'cs_test_' THEN
      PERFORM public.fn_ca_diamond_incident(
        'DR7:test_mode_session_settled', 'warning', v_purchase.user_id, v_total,
        'settle_diamond_card_purchase_atomic',
        jsonb_build_object('purchase_id', v_purchase.id, 'session_id', p_session_id,
          'package_name', v_purchase.package_name, 'price_usd', v_purchase.price_usd,
          'note', 'Stripe test-mode session credited real diamonds. Log-only by Dan risk rule 12.'));
      -- DIAMOND-RULINGS 20: once flipped, a cs_test_ session never settles live diamonds.
      IF public.fn_ca_diamond_rule_mode('DR7:test_mode_session_settled') = 'refuse' THEN
        v_refuse := 'DR20:test_mode_session';
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a warning that cannot be written must never fail a paid settle
  END;

  -- === DR8, LOG-ONLY ======================================================
  -- The purchase row is the price oracle at settle time; diamond_packages is
  -- the oracle at checkout time. They must agree. They are compared, never
  -- enforced: a package renamed or repriced between checkout and settle is a
  -- reason to look, not a reason to refuse a paid charge.
  BEGIN
    SELECT * INTO v_pkg FROM public.diamond_packages
     WHERE package_key = lower(COALESCE(v_purchase.package_name, ''))
        OR lower(display_name) = lower(COALESCE(v_purchase.package_name, ''))
     ORDER BY sort LIMIT 1;
    v_pkg_found := FOUND;

    IF NOT v_pkg_found THEN
      IF public.fn_ca_diamond_rule_mode('DR8:purchase_price_disagrees_with_package') = 'refuse' THEN
        v_refuse := COALESCE(v_refuse, 'DR8:purchase_price_disagrees_with_package');
      END IF;
      PERFORM public.fn_ca_diamond_incident(
        'DR8:purchase_price_disagrees_with_package', 'warning', v_purchase.user_id, v_total,
        'settle_diamond_card_purchase_atomic',
        jsonb_build_object('purchase_id', v_purchase.id, 'reason', 'unknown_package',
          'package_name', v_purchase.package_name,
          'row', jsonb_build_object('diamonds', v_purchase.diamonds_amount,
            'bonus', v_purchase.bonus_diamonds, 'price_usd', v_purchase.price_usd)));
    ELSIF COALESCE(v_purchase.diamonds_amount, -1) <> v_pkg.diamonds
       OR COALESCE(v_purchase.bonus_diamonds, -1) <> v_pkg.bonus_diamonds
       OR COALESCE(v_purchase.price_usd, -1) <> v_pkg.price_usd THEN
      IF public.fn_ca_diamond_rule_mode('DR8:purchase_price_disagrees_with_package') = 'refuse' THEN
        v_refuse := COALESCE(v_refuse, 'DR8:purchase_price_disagrees_with_package');
      END IF;
      PERFORM public.fn_ca_diamond_incident(
        'DR8:purchase_price_disagrees_with_package', 'warning', v_purchase.user_id, v_total,
        'settle_diamond_card_purchase_atomic',
        jsonb_build_object('purchase_id', v_purchase.id, 'reason', 'value_mismatch',
          'package_key', v_pkg.package_key,
          'row', jsonb_build_object('diamonds', v_purchase.diamonds_amount,
            'bonus', v_purchase.bonus_diamonds, 'price_usd', v_purchase.price_usd),
          'package', jsonb_build_object('diamonds', v_pkg.diamonds,
            'bonus', v_pkg.bonus_diamonds, 'price_usd', v_pkg.price_usd)));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- same bias: never fail a paid settle over a comparison
  END;

  -- DIAMOND-RULINGS 17: a flipped DR8 or DR20 refuses the settlement. The purchase row keeps
  -- its status and records the refusal; no diamonds move; the webhook acknowledges the event
  -- so Stripe does not retry a decision that will not change, and a human sees the row.
  IF v_refuse IS NOT NULL THEN
    UPDATE public.diamond_purchases
       SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
             'settlement_refused_at', now(), 'settlement_refused_by', v_refuse,
             'settlement_refused_session', p_session_id,
             'settlement_refused_payment_intent', p_payment_intent_id),
           updated_at = now()
     WHERE id = v_purchase.id;
    RETURN jsonb_build_object('success', false, 'error', 'settlement_refused', 'refused_by', v_refuse,
      'purchase_id', v_purchase.id, 'diamonds', v_total);
  END IF;

  v_credit := public.add_diamonds_to_balance(v_purchase.user_id, v_total, 'purchase',
    'Purchased ' || COALESCE(v_purchase.package_name, 'Diamond package') || ' (' || v_total || ' diamonds)',
    v_purchase.id::text);
  IF COALESCE((v_credit ->> 'success')::boolean, false) IS NOT TRUE
     AND COALESCE((v_credit ->> 'duplicate')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'diamond_credit_failed:%', COALESCE(v_credit ->> 'error', 'unknown');
  END IF;

  -- === DR9: the purchase lot, and DR3 on the journal row it produced ======
  -- The lot is the sub-ledger that makes a refund able to know what it is
  -- reversing. ON CONFLICT DO NOTHING makes a replay a no-op. A failure here
  -- files a critical incident rather than rolling back a settled purchase:
  -- the player keeps their diamonds and a human is told the sub-ledger is
  -- short a row.
  BEGIN
    INSERT INTO public.diamond_purchase_lots (user_id, purchase_id, issued, settled_at)
    VALUES (v_purchase.user_id, v_purchase.id, v_total, now())
    ON CONFLICT (purchase_id) DO NOTHING;

    UPDATE public.diamond_transactions
       SET counterparty = 'purchase_clearing', issuance_class = 'purchased'
     WHERE reference_id = v_purchase.id::text
       AND user_id = v_purchase.user_id
       AND counterparty IS NULL;
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      PERFORM public.fn_ca_diamond_incident(
        'DR9:purchase_lot_write_failed', 'critical', v_purchase.user_id, v_total,
        'settle_diamond_card_purchase_atomic',
        jsonb_build_object('purchase_id', v_purchase.id, 'sqlstate', SQLSTATE, 'message', SQLERRM));
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END;

  v_intent := COALESCE(v_purchase.metadata -> 'redemption_intent', '{}'::jsonb);
  v_kind := v_intent ->> 'kind';
  IF v_kind = 'club_shop' THEN
    v_redemption := public.fn_purchase_club_shop_item_diamonds(
      (v_intent ->> 'club_id')::uuid, v_purchase.user_id, (v_intent ->> 'item_id')::uuid,
      'card-redemption:' || v_purchase.id::text);
  ELSIF v_kind = 'vip_daily' THEN
    v_redemption := public.purchase_vip_with_diamonds_atomic_v2(
      v_purchase.user_id, 150, 1, 'daily', 'card-redemption:' || v_purchase.id::text,
      'VIP Daily Pass (Card Funded)');
  ELSE
    v_redemption := jsonb_build_object('success', true, 'skipped', true);
  END IF;

  SELECT COALESCE(diamonds, 0) INTO v_new_balance FROM public.profiles WHERE id = v_purchase.user_id;
  UPDATE public.diamond_purchases
     SET status = 'completed', stripe_checkout_session_id = p_session_id,
         stripe_payment_intent_id = p_payment_intent_id, completed_at = now(),
         metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
           'redemption_status', CASE WHEN v_kind IS NULL THEN 'not_requested'
             WHEN COALESCE((v_redemption ->> 'success')::boolean, false) THEN 'completed'
             ELSE 'needs_review' END,
           'redemption_error', CASE WHEN COALESCE((v_redemption ->> 'success')::boolean, false)
             THEN NULL ELSE v_redemption ->> 'error' END,
           'redemption_result', v_redemption, 'settled_at', now())
   WHERE id = v_purchase.id;
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'purchase_id', v_purchase.id,
    'new_balance', v_new_balance,
    'redemption_status', CASE WHEN v_kind IS NULL THEN 'not_requested'
      WHEN COALESCE((v_redemption ->> 'success')::boolean, false) THEN 'completed'
      ELSE 'needs_review' END,
    'redemption', v_redemption);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_diamond_purchase_refund(p_purchase_id uuid, p_charge_amount_cents integer, p_refunded_amount_cents integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_purchase public.diamond_purchases%ROWTYPE; v_profile public.profiles%ROWTYPE;
  v_total integer; v_cumulative integer; v_target integer; v_delta integer; v_full boolean;
  v_intent jsonb; v_redemption jsonb; v_unwind jsonb; v_wallet jsonb;
  v_unwind_state text := 'not_requested'; v_balance integer; v_daily_cost integer := 150;
  v_available integer; v_applied integer := 0; v_shortfall integer := 0;
BEGIN
  IF p_charge_amount_cents IS NULL OR p_charge_amount_cents <= 0
     OR p_refunded_amount_cents IS NULL OR p_refunded_amount_cents < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_refund_amount');
  END IF;
  SELECT * INTO v_purchase FROM public.diamond_purchases WHERE id = p_purchase_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'purchase_not_found'); END IF;
  v_cumulative := GREATEST(COALESCE(v_purchase.refunded_amount_cents, 0),
    LEAST(p_charge_amount_cents, p_refunded_amount_cents));
  v_full := v_cumulative >= p_charge_amount_cents;

  IF v_purchase.status = 'refunded'
     AND COALESCE((v_purchase.metadata ->> 'refund_before_settlement')::boolean, false) THEN
    UPDATE public.diamond_purchases SET refunded_amount_cents = v_cumulative, updated_at = now()
     WHERE id = v_purchase.id;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'fully_refunded', true,
      'terminal_refund', true, 'refunded_diamonds', 0,
      'new_balance', (SELECT COALESCE(diamonds, diamond_balance, 0) FROM public.profiles WHERE id = v_purchase.user_id));
  END IF;
  IF v_purchase.status = 'pending' THEN
    IF NOT v_full THEN RETURN jsonb_build_object('success', false, 'error', 'settlement_pending'); END IF;
    UPDATE public.diamond_purchases
       SET status = 'refunded', refunded_amount_cents = v_cumulative, refunded_diamonds = 0,
           refunded_at = COALESCE(refunded_at, now()),
           metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('refund_before_settlement', true),
           updated_at = now()
     WHERE id = v_purchase.id;
    RETURN jsonb_build_object('success', true, 'fully_refunded', true, 'terminal_refund', true,
      'refunded_diamonds', 0,
      'new_balance', (SELECT COALESCE(diamonds, diamond_balance, 0) FROM public.profiles WHERE id = v_purchase.user_id));
  END IF;
  IF v_purchase.status NOT IN ('completed', 'refunded') THEN
    RETURN jsonb_build_object('success', false, 'error', 'purchase_not_settled');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_purchase.user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'profile_not_found'); END IF;
  v_total := COALESCE(v_purchase.diamonds_amount, 0) + COALESCE(v_purchase.bonus_diamonds, 0);
  v_target := GREATEST(COALESCE(v_purchase.refunded_diamonds, 0),
    LEAST(v_total, round(v_total::numeric * v_cumulative / p_charge_amount_cents)::integer));
  v_delta := GREATEST(0, v_target - COALESCE(v_purchase.refunded_diamonds, 0));
  v_intent := COALESCE(v_purchase.metadata -> 'redemption_intent', '{}'::jsonb);
  v_redemption := COALESCE(v_purchase.metadata -> 'redemption_result', '{}'::jsonb);
  IF v_full AND COALESCE(v_purchase.metadata ->> 'redemption_status', '') = 'completed'
     AND COALESCE(v_purchase.metadata ->> 'redemption_refund_status', '') NOT IN ('revoked', 'debt_recorded') THEN
    IF v_intent ->> 'kind' = 'club_shop' AND v_redemption ? 'purchase_id' THEN
      v_unwind := public.fn_refund_shop_purchase((v_intent ->> 'club_id')::uuid,
        (v_redemption ->> 'purchase_id')::uuid, v_purchase.user_id,
        'Card-funded Club Shop purchase reversed by Stripe refund');
      v_unwind_state := CASE WHEN COALESCE((v_unwind ->> 'success')::boolean, false) THEN 'revoked' ELSE 'debt_recorded' END;
    ELSIF v_intent ->> 'kind' = 'vip_daily' THEN
      IF v_profile.vip_tier = 'daily' AND v_profile.vip_expires_at IS NOT NULL
         AND v_redemption ? 'expires_at'
         AND abs(extract(epoch FROM (v_profile.vip_expires_at - (v_redemption ->> 'expires_at')::timestamptz))) < 2 THEN
        UPDATE public.profiles SET vip_expires_at = GREATEST(now(), vip_expires_at - interval '1 day'),
          is_vip = (vip_expires_at - interval '1 day') > now(), updated_at = now()
         WHERE id = v_purchase.user_id;
        PERFORM public.fn_ca_authorize_funded_return('vip_card',v_purchase.id,'diamonds',v_purchase.user_id,v_daily_cost,'card-redemption-refund:'||v_purchase.id::text);
        v_wallet := public.add_diamonds_to_balance(v_purchase.user_id, v_daily_cost, 'refund',
          'Reversed card-funded VIP Daily Pass', 'card-redemption-refund:' || v_purchase.id::text);
        IF COALESCE((v_wallet ->> 'success')::boolean, false) IS NOT TRUE
           AND COALESCE((v_wallet ->> 'duplicate')::boolean, false) IS NOT TRUE THEN
          RAISE EXCEPTION 'daily_redemption_refund_failed:%', COALESCE(v_wallet ->> 'error', 'unknown');
        END IF;
        v_unwind_state := 'revoked';
      ELSE v_unwind_state := 'debt_recorded'; END IF;
    END IF;
  END IF;

  IF v_delta > 0 THEN
    SELECT COALESCE(diamonds, diamond_balance, 0) INTO v_available FROM public.profiles WHERE id = v_purchase.user_id;
    v_available := GREATEST(COALESCE(v_available, 0), 0);
    v_applied := LEAST(v_delta, v_available);
    v_shortfall := v_delta - v_applied;

    IF v_applied > 0 THEN
      UPDATE public.profiles
         SET diamonds = COALESCE(diamonds, diamond_balance, 0) - v_applied,
             diamond_balance = COALESCE(diamonds, diamond_balance, 0) - v_applied, updated_at = now()
       WHERE id = v_purchase.user_id RETURNING diamonds INTO v_balance;
    ELSE
      v_balance := v_available;
    END IF;

    IF v_shortfall > 0 THEN
      INSERT INTO public.diamond_debts (user_id, purchase_id, amount, reason)
      VALUES (v_purchase.user_id, v_purchase.id, v_shortfall, 'chargeback_exceeds_balance');
      BEGIN
        PERFORM public.fn_ca_diamond_incident('DR1:chargeback_exceeds_balance', 'critical', v_purchase.user_id, v_shortfall,
          'fn_diamond_purchase_refund',
          jsonb_build_object('purchase_id', v_purchase.id, 'reversal_owed', v_delta, 'balance_applied', v_applied,
                             'debt_booked', v_shortfall, 'balance_after', v_balance));
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;

    INSERT INTO public.diamond_transactions(user_id,type,amount,balance_after,description,
      reference_id,transaction_type,source,metadata,counterparty,issuance_class)
    VALUES (v_purchase.user_id,'refund',-v_applied,v_balance,'Stripe refund',
      'diamond-refund:' || v_purchase.id::text || ':' || v_target,'refund','stripe',
      jsonb_build_object('purchase_id',v_purchase.id,'chargeback_debt',v_shortfall > 0,
        'reversal_owed',v_delta,'balance_applied',v_applied,'debt_booked',v_shortfall),
      'purchase_clearing','refund');

    -- DR9: the lot carries what was reversed. A failure here is loud (review R2-13), never fatal.
    BEGIN
      UPDATE public.diamond_purchase_lots
         SET refunded = LEAST(issued - consumed, GREATEST(refunded, v_target))
       WHERE purchase_id = v_purchase.id;
    EXCEPTION WHEN OTHERS THEN
      BEGIN
        PERFORM public.fn_ca_diamond_incident('DR9:purchase_lot_write_failed', 'critical', v_purchase.user_id, v_target,
          'fn_diamond_purchase_refund',
          jsonb_build_object('purchase_id', v_purchase.id, 'sqlstate', SQLSTATE, 'sqlerrm', SQLERRM, 'target', v_target));
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END;
  ELSE
    SELECT COALESCE(diamonds, diamond_balance, 0) INTO v_balance FROM public.profiles WHERE id = v_purchase.user_id;
  END IF;
  UPDATE public.diamond_purchases
     SET refunded_amount_cents = v_cumulative, refunded_diamonds = v_target,
         refunded_at = CASE WHEN v_full THEN COALESCE(refunded_at,now()) ELSE refunded_at END,
         status = CASE WHEN v_full THEN 'refunded' ELSE status END,
         metadata = COALESCE(metadata,'{}'::jsonb) || jsonb_build_object(
           'redemption_refund_status',v_unwind_state,'refund_balance_after',v_balance,
           'chargeback_debt',v_shortfall > 0,'chargeback_debt_amount',v_shortfall,
           'refunded_diamonds',v_target), updated_at=now()
   WHERE id=v_purchase.id;
  RETURN jsonb_build_object('success',true,'fully_refunded',v_full,'refunded_diamonds',v_target,
    'new_balance',v_balance,'redemption_refund_status',v_unwind_state,
    'chargeback_debt',v_shortfall > 0,'chargeback_debt_amount',v_shortfall,'balance_applied',v_applied);
END;
$function$;

CREATE OR REPLACE FUNCTION public.redeem_vip_gift_atomic(p_user uuid, p_gift uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE g public.vip_gifts%ROWTYPE; p public.profiles%ROWTYPE; v_expiry timestamptz; v_tier text;
BEGIN
 SELECT * INTO g FROM public.vip_gifts WHERE id=p_gift FOR UPDATE;
 IF NOT FOUND OR g.recipient_id IS DISTINCT FROM p_user THEN
   RETURN jsonb_build_object('success',false,'error','gift_not_found'); END IF;
 IF g.status='redeemed' THEN RETURN jsonb_build_object('success',true,'duplicate',true); END IF;
 IF g.status<>'available' THEN RETURN jsonb_build_object('success',false,'error','gift_not_available'); END IF;
 SELECT * INTO p FROM public.profiles WHERE id=p_user FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','profile_not_found'); END IF;
 IF p.vip_tier='lifetime' THEN RETURN jsonb_build_object('success',false,'error','already_lifetime'); END IF;
 IF EXISTS(SELECT 1 FROM public.vip_subscription_checkout_claims WHERE user_id=p_user AND
   (state='admitting' OR expires_at>now())) OR
 EXISTS(SELECT 1 FROM public.vip_subscriptions WHERE user_id=p_user AND
   status IN('active','trialing','past_due','unpaid','incomplete','paused') AND
   stripe_subscription_id IS NOT NULL AND left(stripe_subscription_id,8)<>'diamond_') THEN
   RETURN jsonb_build_object('success',false,'error','manage_card_subscription_first');
 END IF;
 v_tier:=CASE WHEN g.plan='monthly' AND p.vip_tier='yearly' AND p.vip_expires_at>now() THEN 'yearly' ELSE g.plan END;
 v_expiry:=CASE WHEN g.plan='lifetime' THEN NULL ELSE greatest(now(),COALESCE(p.vip_expires_at,now()))+
   make_interval(days=>CASE WHEN g.plan='monthly' THEN 30 ELSE 365 END) END;
 UPDATE public.vip_gifts SET status='redeemed',redeemed_at=now(),
   previous_entitlement=jsonb_build_object('is_vip',p.is_vip,'tier',p.vip_tier,'expires_at',p.vip_expires_at),
   granted_entitlement=jsonb_build_object('tier',v_tier,'expires_at',v_expiry) WHERE id=g.id;
 UPDATE public.profiles SET is_vip=true,vip_tier=v_tier,vip_expires_at=v_expiry,vip_gift_id=g.id,updated_at=now() WHERE id=p_user;
 RETURN jsonb_build_object('success',true,'tier',v_tier,'expiresAt',v_expiry);
END $function$;

CREATE OR REPLACE FUNCTION public.settle_vip_gift_atomic(p_gift uuid, p_session text, p_intent text, p_amount integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE g public.vip_gifts%ROWTYPE;
BEGIN
 SELECT * INTO g FROM public.vip_gifts WHERE id=p_gift FOR UPDATE;
 IF NOT FOUND OR g.method<>'card' OR g.amount IS DISTINCT FROM p_amount OR
    COALESCE(p_session,'')='' OR COALESCE(p_intent,'')='' OR
    (g.session_id IS NOT NULL AND g.session_id<>p_session) OR
    (g.payment_intent_id IS NOT NULL AND g.payment_intent_id<>p_intent) THEN
   RETURN jsonb_build_object('success',false,'error','settlement_conflict');
 END IF;
 -- Bind even reversed-before-payment records, without resurrecting them.
 UPDATE public.vip_gifts SET session_id=p_session,payment_intent_id=p_intent WHERE id=g.id;
 IF g.status<>'pending' THEN RETURN jsonb_build_object('success',true,'duplicate',true); END IF;
 UPDATE public.vip_gifts SET status='available',delivered_at=now() WHERE id=g.id;
 INSERT INTO public.notifications(user_id,actor_id,type,title,message,link,action_url,data)
 VALUES(g.recipient_id,g.sender_id,'vip_gift','You Received A VIP Gift',
   'A Friend Sent You '||initcap(g.plan)||' VIP. Open Your Gift Card To Redeem It.',
   '/hub/vip-membership#gifts','/hub/vip-membership#gifts',jsonb_build_object('gift_id',g.id));
 RETURN jsonb_build_object('success',true);
END $function$;

CREATE OR REPLACE FUNCTION public.settle_paid_merch_order_atomic(p_order_id uuid, p_session_id text, p_payment_intent_id text, p_shipping_address jsonb, p_metadata jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_order public.merchandise_orders%ROWTYPE;
  v_stock_lines jsonb;
  v_reservation jsonb := jsonb_build_object('success', true);
  v_stock_taken boolean := true;
  v_mode text;
  v_status text;
  v_metadata jsonb;
BEGIN
  IF p_session_id IS NULL OR btrim(p_session_id) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_session');
  END IF;

  SELECT * INTO v_order
    FROM public.merchandise_orders
   WHERE id = p_order_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'order_not_found');
  END IF;
  IF v_order.payment_method = 'diamonds' THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_payment_method');
  END IF;

  IF v_order.status <> 'pending' THEN
    IF v_order.stripe_checkout_session_id = p_session_id THEN
      RETURN jsonb_build_object(
        'success', true,
        'duplicate', true,
        'order_id', v_order.id,
        'status', v_order.status,
        'stock_taken', COALESCE((v_order.metadata ->> 'stock_reserved')::boolean, false),
        'metadata', v_order.metadata
      );
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'settlement_conflict');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', COALESCE(line ->> 'id', line ->> 'catalogId'),
    'variant_id', COALESCE(line ->> 'variantId', line ->> 'variant_id'),
    'qty', LEAST(GREATEST(COALESCE((line ->> 'quantity')::integer, 1), 1), 10)
  )), '[]'::jsonb)
    INTO v_stock_lines
    FROM jsonb_array_elements(COALESCE(v_order.items, '[]'::jsonb)) line
   WHERE COALESCE((line ->> 'madeToOrder')::boolean, false) IS NOT TRUE;

  IF jsonb_array_length(v_stock_lines) > 0 THEN
    v_reservation := public.reserve_merch_order(v_stock_lines);
    v_stock_taken := COALESCE((v_reservation ->> 'success')::boolean, false);
  END IF;

  v_mode := CASE WHEN COALESCE(p_metadata ->> 'fulfillment_mode', '') = 'automatic'
    THEN 'automatic' ELSE 'manual' END;
  v_status := CASE WHEN v_stock_taken AND v_mode = 'automatic' THEN 'processing' ELSE 'paid' END;
  v_metadata := COALESCE(v_order.metadata, '{}'::jsonb)
    || COALESCE(p_metadata, '{}'::jsonb)
    || jsonb_build_object(
      'stock_reserved', v_stock_taken,
      'settled_at', now()
    );
  IF NOT v_stock_taken THEN
    v_metadata := v_metadata || jsonb_build_object(
      'needs_review', true,
      'reason', 'stock_unavailable_at_payment',
      'fulfillment_status', 'blocked',
      'stock_error', v_reservation ->> 'error',
      'flagged_at', now()
    );
  END IF;

  UPDATE public.merchandise_orders
     SET status = v_status,
         stripe_checkout_session_id = p_session_id,
         stripe_payment_intent_id = p_payment_intent_id,
         shipping_address = COALESCE(p_shipping_address, shipping_address),
         metadata = v_metadata,
         updated_at = now()
   WHERE id = v_order.id
   RETURNING * INTO v_order;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'order_id', v_order.id,
    'status', v_order.status,
    'stock_taken', v_stock_taken,
    'metadata', v_order.metadata
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_vip_lifetime_card_purchase_atomic(p_purchase_id uuid, p_session_id text, p_payment_intent_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_purchase public.vip_lifetime_purchases%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF p_purchase_id IS NULL OR COALESCE(btrim(p_session_id), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;

  SELECT * INTO v_purchase
    FROM public.vip_lifetime_purchases
   WHERE id = p_purchase_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'purchase_not_found');
  END IF;
  IF v_purchase.price_usd NOT IN (499.00, 500.00) OR v_purchase.price_usd IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'price_mismatch');
  END IF;

  IF v_purchase.status = 'completed' THEN
    IF v_purchase.stripe_checkout_session_id IS DISTINCT FROM p_session_id
       OR (
         v_purchase.stripe_payment_intent_id IS NOT NULL
         AND p_payment_intent_id IS NOT NULL
         AND v_purchase.stripe_payment_intent_id IS DISTINCT FROM p_payment_intent_id
       ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'settlement_conflict');
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'purchase_id', v_purchase.id,
      'tier', 'lifetime'
    );
  END IF;
  IF v_purchase.status = 'refunded' THEN
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'terminal_refund', true,
      'purchase_id', v_purchase.id
    );
  END IF;
  IF v_purchase.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'purchase_not_pending');
  END IF;
  IF v_purchase.stripe_checkout_session_id IS NOT NULL
     AND v_purchase.stripe_checkout_session_id IS DISTINCT FROM p_session_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'settlement_conflict');
  END IF;

  SELECT * INTO v_profile
    FROM public.profiles
   WHERE id = v_purchase.user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  UPDATE public.vip_lifetime_purchases
     SET previous_is_vip = COALESCE(previous_is_vip, v_profile.is_vip),
         previous_vip_tier = CASE
           WHEN previous_is_vip IS NULL THEN v_profile.vip_tier
           ELSE previous_vip_tier
         END,
         previous_vip_expires_at = CASE
           WHEN previous_is_vip IS NULL THEN v_profile.vip_expires_at
           ELSE previous_vip_expires_at
         END,
         status = 'completed',
         stripe_checkout_session_id = p_session_id,
         stripe_payment_intent_id = COALESCE(p_payment_intent_id, stripe_payment_intent_id),
         completed_at = COALESCE(completed_at, v_now),
         entitlement_acquired_at = COALESCE(entitlement_acquired_at, v_now),
         updated_at = v_now
   WHERE id = p_purchase_id;

  UPDATE public.profiles
     SET is_vip = true,
         vip_tier = 'lifetime',
         vip_expires_at = NULL,
         vip_lifetime_card_purchase_id = p_purchase_id,
         updated_at = v_now
   WHERE id = v_purchase.user_id;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'purchase_id', v_purchase.id,
    'user_id', v_purchase.user_id,
    'tier', 'lifetime',
    'previous_tier', v_profile.vip_tier
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reconcile_vip_lifetime_card_reversal_atomic(p_purchase_id uuid, p_charge_amount_cents integer, p_refunded_amount_cents integer DEFAULT 0, p_event text DEFAULT 'refund'::text, p_dispute_id text DEFAULT NULL::text, p_dispute_amount_cents integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_purchase public.vip_lifetime_purchases%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_event text := lower(btrim(COALESCE(p_event, '')));
  v_effective_refund integer;
  v_dispute_amount integer := COALESCE(p_dispute_amount_cents, 0);
  v_full_reversal boolean := false;
  v_should_restore boolean := false;
  v_should_regrant boolean := false;
  v_now timestamptz := now();
BEGIN
  IF p_purchase_id IS NULL
     OR (p_charge_amount_cents IS NULL OR p_charge_amount_cents NOT IN (49900,50000))
     OR p_refunded_amount_cents IS NULL
     OR p_refunded_amount_cents < 0
     OR p_refunded_amount_cents > p_charge_amount_cents
     OR v_event NOT IN (
       'refund', 'dispute_created', 'dispute_funds_withdrawn',
       'dispute_closed_won', 'dispute_closed_lost'
     )
     OR (v_event <> 'refund' AND COALESCE(btrim(p_dispute_id), '') = '')
     OR (p_dispute_amount_cents IS NOT NULL AND (
       p_dispute_amount_cents < 0 OR p_dispute_amount_cents > p_charge_amount_cents
     ))
  THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;

  SELECT * INTO v_purchase
    FROM public.vip_lifetime_purchases
   WHERE id = p_purchase_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'purchase_not_found');
  END IF;
  IF v_purchase.price_usd NOT IN (499.00, 500.00) OR v_purchase.price_usd IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'price_mismatch');
  END IF;
  IF p_charge_amount_cents IS DISTINCT FROM round(v_purchase.price_usd * 100)::integer THEN
    RETURN jsonb_build_object('success', false, 'error', 'price_mismatch');
  END IF;
  IF v_purchase.status NOT IN ('completed', 'refunded') THEN
    RETURN jsonb_build_object('success', false, 'error', 'purchase_not_settled');
  END IF;
  IF v_purchase.dispute_id IS NOT NULL
     AND p_dispute_id IS NOT NULL
     AND v_purchase.dispute_id IS DISTINCT FROM p_dispute_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'dispute_conflict');
  END IF;

  SELECT * INTO v_profile
    FROM public.profiles
   WHERE id = v_purchase.user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  v_effective_refund := GREATEST(
    COALESCE(v_purchase.refunded_amount_cents, 0),
    p_refunded_amount_cents
  );
  v_full_reversal := v_effective_refund >= p_charge_amount_cents
    OR (
      v_event IN ('dispute_funds_withdrawn', 'dispute_closed_lost')
      AND v_dispute_amount >= p_charge_amount_cents
    );
  v_should_restore := v_full_reversal
    AND v_profile.vip_lifetime_card_purchase_id = p_purchase_id;

  IF v_event = 'dispute_closed_won' THEN
    -- A won dispute may reverse only a dispute-driven revocation. It must
    -- never overwrite an independent full refund, newer VIP grant, or other
    -- entitlement writer.
    v_should_regrant := v_purchase.reversal_reason = 'dispute'
      AND v_effective_refund < p_charge_amount_cents
      AND v_profile.vip_lifetime_card_purchase_id IS NULL
      AND v_profile.is_vip IS NOT DISTINCT FROM COALESCE(v_purchase.previous_is_vip, false)
      AND v_profile.vip_tier IS NOT DISTINCT FROM v_purchase.previous_vip_tier
      AND v_profile.vip_expires_at IS NOT DISTINCT FROM v_purchase.previous_vip_expires_at;

    UPDATE public.vip_lifetime_purchases
       SET status = CASE WHEN v_should_regrant THEN 'completed' ELSE status END,
           dispute_id = p_dispute_id,
           dispute_status = 'won',
           reversal_reason = CASE
             WHEN v_should_regrant THEN NULL
             ELSE reversal_reason
           END,
           reversed_at = CASE
             WHEN v_should_regrant THEN NULL
             ELSE reversed_at
           END,
           updated_at = v_now
     WHERE id = p_purchase_id;

    IF v_should_regrant
       AND (
         v_profile.vip_tier IS DISTINCT FROM 'lifetime'
         OR COALESCE(v_profile.is_vip, false) IS NOT TRUE
       ) THEN
      UPDATE public.profiles
         SET is_vip = true,
             vip_tier = 'lifetime',
             vip_expires_at = NULL,
             vip_lifetime_card_purchase_id = p_purchase_id,
             updated_at = v_now
       WHERE id = v_purchase.user_id;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'purchase_id', p_purchase_id,
      'event', v_event,
      'restored', v_should_regrant,
      'duplicate', v_purchase.dispute_status = 'won',
      'refund_preserved', v_effective_refund >= p_charge_amount_cents
    );
  END IF;

  IF v_should_restore THEN
    UPDATE public.profiles
       SET is_vip = COALESCE(v_purchase.previous_is_vip, false),
           vip_tier = v_purchase.previous_vip_tier,
           vip_expires_at = v_purchase.previous_vip_expires_at,
           vip_lifetime_card_purchase_id = NULL,
           updated_at = v_now
     WHERE id = v_purchase.user_id;
  END IF;

  UPDATE public.vip_lifetime_purchases
     SET refunded_amount_cents = v_effective_refund,
         status = CASE WHEN v_full_reversal THEN 'refunded' ELSE status END,
         dispute_id = COALESCE(p_dispute_id, dispute_id),
         dispute_status = CASE v_event
           WHEN 'dispute_created' THEN 'open'
           WHEN 'dispute_funds_withdrawn' THEN 'funds_withdrawn'
           WHEN 'dispute_closed_lost' THEN 'lost'
           ELSE dispute_status
         END,
         reversal_reason = CASE
           WHEN v_full_reversal AND v_event = 'refund' THEN 'refund'
           WHEN v_full_reversal THEN 'dispute'
           ELSE reversal_reason
         END,
         reversed_at = CASE WHEN v_full_reversal THEN COALESCE(reversed_at, v_now) ELSE reversed_at END,
         updated_at = v_now
   WHERE id = p_purchase_id;

  RETURN jsonb_build_object(
    'success', true,
    'purchase_id', p_purchase_id,
    'event', v_event,
    'refunded_amount_cents', v_effective_refund,
    'full_reversal', v_full_reversal,
    'profile_restored', v_should_restore
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_iap_settle_event(p_event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_event_id   text := p_event ->> 'id';
  v_type       text := upper(COALESCE(p_event ->> 'type', ''));
  v_user_id    uuid;
  v_product_id text := p_event ->> 'product_id';
  v_txn        text := COALESCE(p_event ->> 'transaction_id', p_event ->> 'id');
  v_orig_txn   text := COALESCE(p_event ->> 'original_transaction_id', p_event ->> 'transaction_id', p_event ->> 'id');
  v_store      text := p_event ->> 'store';
  v_env        text := upper(COALESCE(p_event ->> 'environment', 'PRODUCTION'));
  v_price      numeric;
  v_expires    timestamptz;
  v_period_start timestamptz;
  v_product    public.iap_products%ROWTYPE;
  v_pkg        public.diamond_packages%ROWTYPE;
  v_purchase_id uuid;
  v_settle     jsonb;
  v_result     jsonb;
  v_profile    record;
  v_tier       text;
  v_effective_tier text;
  v_existing_ms bigint;
  v_new_ms     bigint;
  v_rank_existing int;
  v_rank_new   int;
  v_inserted   boolean := false;
BEGIN
  -- Service role only. This is a webhook consumer, never a browser call:
  -- REVOKEd from anon and authenticated below, and asked here as well so a
  -- future grant cannot quietly open it.
  IF COALESCE(auth.role(), current_user) NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'fn_iap_settle_event: service role only (caller %)', COALESCE(auth.role(), current_user)
      USING ERRCODE = '42501';
  END IF;
  IF v_event_id IS NULL OR v_event_id = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_event_id');
  END IF;
  -- Idempotency: the event id is the key. A replay returns what it returned.
  INSERT INTO public.iap_events (event_id, event_type, app_user_id, product_id, transaction_id,
                                 original_transaction_id, store, environment, raw)
  VALUES (v_event_id, v_type,
          CASE WHEN (p_event ->> 'app_user_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               THEN (p_event ->> 'app_user_id')::uuid END,
          v_product_id, v_txn, v_orig_txn, v_store, v_env, p_event)
  ON CONFLICT (event_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF NOT v_inserted THEN
    SELECT COALESCE(result, jsonb_build_object('success', true, 'duplicate', true, 'pending', true))
      INTO v_result FROM public.iap_events WHERE event_id = v_event_id;
    RETURN v_result || jsonb_build_object('duplicate', true);
  END IF;
  SELECT app_user_id INTO v_user_id FROM public.iap_events WHERE event_id = v_event_id;
  -- Events that carry no settlement: recorded, acknowledged, nothing moves.
  IF v_type IN ('TEST', 'TRANSFER', 'SUBSCRIBER_ALIAS', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT') THEN
    v_result := jsonb_build_object('success', true, 'ignored', true, 'reason', 'no_settlement_for_type', 'type', v_type);
    UPDATE public.iap_events SET processed_at = now(), result = v_result WHERE event_id = v_event_id;
    RETURN v_result;
  END IF;
  IF v_user_id IS NULL THEN
    v_result := jsonb_build_object('success', false, 'error', 'unknown_user', 'app_user_id', p_event ->> 'app_user_id');
    UPDATE public.iap_events SET processed_at = now(), result = v_result WHERE event_id = v_event_id;
    RETURN v_result;
  END IF;
  SELECT * INTO v_product FROM public.iap_products WHERE product_id = v_product_id;
  IF NOT FOUND THEN
    v_result := jsonb_build_object('success', false, 'error', 'unknown_product', 'product_id', v_product_id);
    UPDATE public.iap_events SET processed_at = now(), result = v_result WHERE event_id = v_event_id;
    BEGIN
      PERFORM public.fn_ca_diamond_incident('IAP:unknown_product', 'critical', v_user_id, 0,
        'fn_iap_settle_event', jsonb_build_object('event_id', v_event_id, 'product_id', v_product_id, 'type', v_type));
    EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN v_result;
  END IF;
  v_price := COALESCE(NULLIF(p_event ->> 'price', '')::numeric, v_product.price_usd);
  -- Sandbox purchases settle (App Review buys diamonds and must receive them)
  -- and are logged, exactly as a Stripe test-mode session is (DR7, log-only).
  IF v_env <> 'PRODUCTION' THEN
    BEGIN
      PERFORM public.fn_ca_diamond_incident('IAP:sandbox_event_settled', 'warning', v_user_id, v_price,
        'fn_iap_settle_event', jsonb_build_object('event_id', v_event_id, 'environment', v_env,
          'product_id', v_product_id, 'type', v_type, 'store', v_store,
          'note', 'Store sandbox event settled into live balances. Log-only, as DR7 is for Stripe test mode.'));
    EXCEPTION WHEN OTHERS THEN NULL; END;
  END IF;
  -- ═══════════════════════ DIAMONDS (consumable) ═══════════════════════
  IF v_product.kind = 'diamonds' THEN
    IF v_type IN ('NON_RENEWING_PURCHASE', 'INITIAL_PURCHASE') THEN
      SELECT * INTO v_pkg FROM public.diamond_packages WHERE package_key = v_product.package_key;
      -- The purchase row for this transaction, created once.
      SELECT id INTO v_purchase_id FROM public.diamond_purchases
       WHERE metadata ->> 'iap_transaction_id' = v_txn;
      IF v_purchase_id IS NULL THEN
        INSERT INTO public.diamond_purchases (user_id, package_name, diamonds_amount, bonus_diamonds,
                                              price_usd, status, metadata)
        VALUES (v_user_id, v_pkg.display_name, v_pkg.diamonds, v_pkg.bonus_diamonds, v_pkg.price_usd, 'pending',
                jsonb_build_object('provider', 'iap', 'iap_transaction_id', v_txn,
                  'iap_original_transaction_id', v_orig_txn, 'iap_store', v_store,
                  'iap_environment', v_env, 'iap_product_id', v_product_id, 'iap_event_id', v_event_id,
                  'store_price', v_price))
        RETURNING id INTO v_purchase_id;
      END IF;
      -- THE SAME SETTLEMENT A CARD PURCHASE GETS. Idempotent on the purchase
      -- id inside; a replay of the transaction returns duplicate:true.
      v_settle := public.settle_diamond_card_purchase_atomic(v_purchase_id, 'iap:' || v_txn, 'iap:' || v_orig_txn);
      v_result := jsonb_build_object('success', COALESCE((v_settle ->> 'success')::boolean, false),
                                     'kind', 'diamonds', 'purchase_id', v_purchase_id, 'settlement', v_settle);
    ELSIF v_type IN ('CANCELLATION', 'REFUND', 'REFUND_REVERSED') THEN
      -- The store has already refunded the customer. Nothing is taken back
      -- (10.9 rule 3); a human is told.
      SELECT id INTO v_purchase_id FROM public.diamond_purchases WHERE metadata ->> 'iap_transaction_id' = v_txn;
      BEGIN
        PERFORM public.fn_ca_diamond_incident('IAP:diamond_refund_received', 'warning', v_user_id, v_price,
          'fn_iap_settle_event', jsonb_build_object('event_id', v_event_id, 'type', v_type,
            'purchase_id', v_purchase_id, 'transaction_id', v_txn, 'store', v_store,
            'note', 'Store refunded a diamond purchase. Diamonds are not clawed back (10.9 rule 3). Review by hand.'));
      EXCEPTION WHEN OTHERS THEN NULL; END;
      IF v_purchase_id IS NOT NULL THEN
        UPDATE public.diamond_purchases
           SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('iap_refund_event_id', v_event_id,
                 'iap_refund_type', v_type, 'iap_refund_at', now()),
               updated_at = now()
         WHERE id = v_purchase_id;
      END IF;
      v_result := jsonb_build_object('success', true, 'kind', 'diamonds', 'refund_noted', true, 'purchase_id', v_purchase_id);
    ELSE
      v_result := jsonb_build_object('success', true, 'ignored', true, 'kind', 'diamonds', 'reason', 'no_settlement_for_type', 'type', v_type);
    END IF;
  -- ═══════════════════════ VIP (auto-renewing) ═══════════════════════
  ELSE
    v_tier := v_product.vip_tier;   -- 'monthly' | 'yearly'
    v_expires := CASE WHEN (p_event ->> 'expiration_at_ms') ~ '^[0-9]+$'
                      THEN to_timestamp((p_event ->> 'expiration_at_ms')::bigint / 1000.0) END;
    v_period_start := CASE WHEN (p_event ->> 'purchased_at_ms') ~ '^[0-9]+$'
                           THEN to_timestamp((p_event ->> 'purchased_at_ms')::bigint / 1000.0) ELSE now() END;
    SELECT id, vip_tier, vip_expires_at, is_vip INTO v_profile FROM public.profiles WHERE id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
      v_result := jsonb_build_object('success', false, 'error', 'profile_not_found');
      UPDATE public.iap_events SET processed_at = now(), result = v_result WHERE event_id = v_event_id;
      RETURN v_result;
    END IF;
    IF v_type IN ('INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE', 'NON_RENEWING_PURCHASE') THEN
      IF v_expires IS NULL THEN
        v_expires := v_period_start + CASE WHEN v_tier = 'yearly' THEN interval '1 year' ELSE interval '1 month' END;
      END IF;
      -- The Stripe webhook's rules, verbatim in intent: lifetime is never
      -- downgraded; a longer prepaid expiry on a higher tier is never shortened.
      v_existing_ms := CASE WHEN v_profile.vip_expires_at IS NULL THEN 0
                            ELSE (extract(epoch FROM v_profile.vip_expires_at) * 1000)::bigint END;
      v_new_ms := (extract(epoch FROM v_expires) * 1000)::bigint;
      v_rank_existing := CASE v_profile.vip_tier WHEN 'daily' THEN 1 WHEN 'monthly' THEN 2
                              WHEN 'annual' THEN 3 WHEN 'yearly' THEN 3 WHEN 'lifetime' THEN 4 ELSE 0 END;
      v_rank_new := CASE v_tier WHEN 'monthly' THEN 2 WHEN 'yearly' THEN 3 ELSE 0 END;
      IF v_profile.vip_tier = 'lifetime' THEN
        v_effective_tier := 'lifetime';
        UPDATE public.profiles SET is_vip = true, updated_at = now() WHERE id = v_user_id;
      ELSIF v_existing_ms > v_new_ms AND v_rank_existing > v_rank_new THEN
        v_effective_tier := v_profile.vip_tier;
        UPDATE public.profiles SET is_vip = true, updated_at = now() WHERE id = v_user_id;
      ELSE
        v_effective_tier := v_tier;
        UPDATE public.profiles
           SET is_vip = true, vip_tier = v_tier, vip_expires_at = v_expires, updated_at = now()
         WHERE id = v_user_id;
      END IF;
      INSERT INTO public.vip_subscriptions (user_id, stripe_subscription_id, plan, tier, status, price_usd,
                                            current_period_start, current_period_end, cancel_at_period_end, updated_at)
      VALUES (v_user_id, 'iap:' || v_orig_txn, v_tier, v_tier, 'active', v_price,
              v_period_start, v_expires, false, now())
      ON CONFLICT (user_id) DO UPDATE
        SET stripe_subscription_id = EXCLUDED.stripe_subscription_id, plan = EXCLUDED.plan, tier = EXCLUDED.tier,
            status = 'active', price_usd = EXCLUDED.price_usd,
            current_period_start = EXCLUDED.current_period_start, current_period_end = EXCLUDED.current_period_end,
            cancel_at_period_end = false, canceled_at = NULL, updated_at = now();
      v_result := jsonb_build_object('success', true, 'kind', 'vip', 'tier', v_effective_tier, 'expires_at', v_expires);
    ELSIF v_type = 'CANCELLATION' THEN
      -- Auto-renew turned off. Access runs to the paid-through date.
      UPDATE public.vip_subscriptions
         SET cancel_at_period_end = true, canceled_at = now(),
             cancel_reason = COALESCE(p_event ->> 'cancel_reason', cancel_reason), updated_at = now()
       WHERE user_id = v_user_id AND stripe_subscription_id = 'iap:' || v_orig_txn;
      v_result := jsonb_build_object('success', true, 'kind', 'vip', 'cancel_at_period_end', true);
    ELSIF v_type IN ('EXPIRATION') THEN
      UPDATE public.vip_subscriptions
         SET status = 'canceled', canceled_at = COALESCE(canceled_at, now()), updated_at = now()
       WHERE user_id = v_user_id AND stripe_subscription_id = 'iap:' || v_orig_txn;
      IF v_profile.vip_tier IS DISTINCT FROM 'lifetime'
         AND (v_profile.vip_expires_at IS NULL OR v_profile.vip_expires_at <= now()) THEN
        UPDATE public.profiles SET is_vip = false, updated_at = now() WHERE id = v_user_id;
        v_result := jsonb_build_object('success', true, 'kind', 'vip', 'expired', true, 'is_vip', false);
      ELSE
        v_result := jsonb_build_object('success', true, 'kind', 'vip', 'expired', true, 'is_vip', true,
                                       'reason', 'other_coverage_still_active');
      END IF;
    ELSIF v_type = 'BILLING_ISSUE' THEN
      UPDATE public.vip_subscriptions SET status = 'past_due', updated_at = now()
       WHERE user_id = v_user_id AND stripe_subscription_id = 'iap:' || v_orig_txn;
      v_result := jsonb_build_object('success', true, 'kind', 'vip', 'past_due', true);
    ELSE
      v_result := jsonb_build_object('success', true, 'ignored', true, 'kind', 'vip', 'reason', 'no_settlement_for_type', 'type', v_type);
    END IF;
  END IF;
  UPDATE public.iap_events SET processed_at = now(), result = v_result WHERE event_id = v_event_id;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.expire_lapsed_vip()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_count integer := 0;
BEGIN
    UPDATE public.profiles
       SET is_vip     = false,
           vip_tier   = NULL,
           updated_at = now()
     WHERE is_vip = true
       AND vip_expires_at IS NOT NULL
       AND vip_expires_at < now()
       AND COALESCE(vip_tier, '') <> 'lifetime';

    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION smarter_private.vip_note_welcome_chips()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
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
