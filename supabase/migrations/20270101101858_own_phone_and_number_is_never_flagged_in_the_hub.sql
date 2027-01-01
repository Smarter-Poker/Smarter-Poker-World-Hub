-- 20270101101858_own_phone_and_number_is_never_flagged_in_the_hub.sql
-- TIER: 3 (promo chips). AUTHOR: claude.
-- AFFECTS: the bodies of public.fn_claim_kings_club_ad_offer and
-- public.trivia_free_entry_identity_v1 only. No table, row or grant changes.
-- IRREVERSIBLE: no. Roll back by installing the bodies of 20261223045500 and
-- 20261217224820 again.
--
-- WHY: Dan, 2027-01-01 01:34 America/Chicago: "the rule one phone one device, if
-- its its own phone, and phone number... it should never be flagged." Both doors
-- refused a player because somebody else had used the same computer, even when the
-- player had a phone and verified number of their own. Two real players were
-- refused the signup offer that way.
--
-- HOW: both read the one definition Club Arena installed in 20270101074500 and
-- 20270101081500 (its repository owns smarter_private.fn_ca_*). Duplicate phone
-- and duplicate email are still refused.
--
-- INSTALLED 2027-01-01 04:18 Chicago as 20270101101858: the two edits were applied to
-- the pinned live bodies, and the install required the results to equal the bodies
-- below (prosrc md5 7f03acd036eef7e451acf239906e4863 and
-- b91f40a64fe94a38341afb33cee936e4).
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='10s';
DO $pre$ BEGIN
 IF to_regprocedure('smarter_private.fn_ca_has_own_phone_and_number(uuid)') IS NULL
    OR to_regprocedure('smarter_private.fn_ca_evidence_devices(uuid)') IS NULL THEN
  RAISE EXCEPTION 'pre-flight failed: install Club Arena 20270101074500 and 20270101081500 first'; END IF;
 IF md5(pg_get_functiondef('public.fn_claim_kings_club_ad_offer(uuid,text,text,text,text,text,text,text,boolean)'::regprocedure)) <> '2861aa036296871e9b2f14ed43114863' THEN
  RAISE EXCEPTION 'pre-flight failed: fn_claim_kings_club_ad_offer is not the body this replaces'; END IF;
 IF md5(pg_get_functiondef('public.trivia_free_entry_identity_v1(uuid,text)'::regprocedure)) <> '2216d8f404194e5f04ad11579067aed9' THEN
  RAISE EXCEPTION 'pre-flight failed: trivia_free_entry_identity_v1 is not the body this replaces'; END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.fn_claim_kings_club_ad_offer(
  p_user_id uuid,
  p_offer_type text DEFAULT NULL::text,
  p_invite_code text DEFAULT 'ZG9YGMZ'::text,
  p_ad_id text DEFAULT NULL::text,
  p_form_id text DEFAULT NULL::text,
  p_utm_campaign text DEFAULT NULL::text,
  p_offer_source text DEFAULT NULL::text,
  p_device_id text DEFAULT NULL::text,
  p_admin_override boolean DEFAULT false
)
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
  v_state          text;
  v_try            integer := 0;
  v_offer_label    text;
  v_dup_device     boolean := false;
  v_dup_identity   boolean := false;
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

  PERFORM 1 FROM public.profiles p WHERE p.id = p_user_id FOR NO KEY UPDATE;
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
      'reason', v_offer.hold_reason,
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
    -- SAME_DEVICE_AUTO_DENY_20261222 (Dan): any player sharing a device with
    -- another real account is auto-denied free chips/tickets immediately.
    v_dup_device := (
      v_device IS NOT NULL
      AND v_device ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND EXISTS (
        SELECT 1
          FROM public.anti_cheat_device_sightings s_other
          JOIN public.profiles o ON o.id = s_other.user_id
          JOIN auth.users ou ON ou.id = o.id
         WHERE lower(s_other.device_id) = v_device
           AND s_other.user_id <> p_user_id
           AND NOT COALESCE(o.is_horse, false)
           AND NOT COALESCE(ou.is_anonymous, false)
      )
    ) OR EXISTS (
      SELECT 1
        FROM public.anti_cheat_device_sightings s_mine
        JOIN public.anti_cheat_device_sightings s_other
          ON lower(s_other.device_id) = lower(s_mine.device_id)
         AND s_other.user_id <> p_user_id
        JOIN public.profiles o ON o.id = s_other.user_id
        JOIN auth.users ou ON ou.id = o.id
       WHERE s_mine.user_id = p_user_id
         AND s_mine.device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         AND NOT COALESCE(o.is_horse, false)
         AND NOT COALESCE(ou.is_anonymous, false)
    ) OR (
      v_device_hash IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.ca_signup_promo_identity_claims ic
         WHERE ic.user_id <> p_user_id
           AND ic.identity_kind = 'device'
           AND ic.identity_hash = v_device_hash
      )
    );

    -- RECORD_DEVICE_SIGHTING_20261222: anchor this player's device immediately
    -- (after checking other accounts so it never self-matches) so subsequent
    -- accounts on the same device are caught even if this player has not opened
    -- Club Arena yet.
    IF v_device IS NOT NULL
       AND v_device ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      INSERT INTO public.anti_cheat_device_sightings AS s
        (user_id, device_id, ip, user_agent, first_seen, last_seen, hits)
      VALUES (p_user_id, v_device, '', 'kings-club-ad-offer', now(), now(), 1)
      ON CONFLICT (user_id, device_id, ip) DO UPDATE
        SET last_seen = now(),
            hits = s.hits + 1
        WHERE s.last_seen < now() - interval '5 minutes';
    END IF;

    -- OWN_PHONE_OWN_NUMBER_20270101 (Dan): "if its its own phone, and phone
    -- number... it should never be flagged." This replaces SAME_DEVICE_AUTO_DENY
    -- for a player with their own phone and verified number: the computer they
    -- share is a household's, so it neither refuses them nor is claimed by them.
    IF smarter_private.fn_ca_has_own_phone_and_number(p_user_id) THEN
      v_dup_device := false;
      IF v_device IS NOT NULL AND NOT (v_device = ANY(smarter_private.fn_ca_evidence_devices(p_user_id))) THEN
        v_device_hash := NULL;
      END IF;
    END IF;

    IF v_dup_device THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'declined', hold_reason = 'duplicate_device', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             ticket_status = 'declined',
             auto_payout_status = 'declined',
             notes = COALESCE(NULLIF(notes, ''), 'Auto-Denied: Device Already Linked To Another Account'),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object(
        'success', false,
        'status', 'declined',
        'reason', 'duplicate_device',
        'offer_type', v_offer.offer_type,
        'amount', 0
      );
    END IF;

    v_dup_identity := EXISTS (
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
         AND ic.identity_kind = 'phone'
         AND ic.identity_hash = v_phone_hash
    );

    IF v_dup_identity THEN
      UPDATE public.club_invite_promo_offers
         SET status = 'declined', hold_reason = 'duplicate_identity', updated_at = clock_timestamp()
       WHERE id = v_offer.id;
      UPDATE public.club_invite_ticket_queue
         SET offer_type = COALESCE(offer_type, v_offer.offer_type),
             ticket_status = 'declined',
             auto_payout_status = 'declined',
             notes = COALESCE(NULLIF(notes, ''), 'Auto-Denied: Matching Phone Or Email Already Claimed Promo'),
             updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN jsonb_build_object(
        'success', false,
        'status', 'declined',
        'reason', 'duplicate_identity',
        'offer_type', v_offer.offer_type,
        'amount', 0
      );
    END IF;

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

  LOOP
    v_try := v_try + 1;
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
            RAISE EXCEPTION 'duplicate_device' USING ERRCODE = 'PPT01';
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
      EXIT;
    EXCEPTION
      WHEN SQLSTATE 'PPT01' THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
        v_err := CASE WHEN v_err = 'duplicate_device' THEN 'duplicate_device' ELSE 'duplicate_identity' END;
        UPDATE public.club_invite_promo_offers
           SET status = 'declined', hold_reason = v_err, updated_at = clock_timestamp()
         WHERE id = v_offer.id;
        UPDATE public.club_invite_ticket_queue
           SET offer_type = COALESCE(offer_type, v_offer.offer_type),
               ticket_status = 'declined',
               auto_payout_status = 'declined',
               notes = COALESCE(NULLIF(notes, ''), CASE WHEN v_err = 'duplicate_device' THEN 'Auto-Denied: Device Already Linked To Another Account' ELSE 'Auto-Denied: Matching Phone Or Email Already Claimed Promo' END),
               updated_at = clock_timestamp()
         WHERE user_id = p_user_id;
        RETURN jsonb_build_object('success', false, 'status', 'declined', 'reason', v_err, 'offer_type', v_offer.offer_type, 'amount', 0);
      WHEN SQLSTATE 'PPT03' THEN
        UPDATE public.club_invite_promo_offers
           SET status = 'manual_review', hold_reason = 'insufficient_promo_balance', last_error = 'Insufficient Midway Union Promo Wallet Balance', updated_at = clock_timestamp()
         WHERE id = v_offer.id;
        RETURN jsonb_build_object('success', false, 'status', 'insufficient_promo_balance', 'offer_type', v_offer.offer_type, 'amount', 0);
      WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT, v_state = RETURNED_SQLSTATE;
        IF v_state = '55P03' AND v_try < 8 THEN
          PERFORM pg_sleep(0.15);
          CONTINUE;
        END IF;
        IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
          RAISE;
        END IF;
        UPDATE public.club_invite_promo_offers
           SET last_error = v_err, updated_at = clock_timestamp()
         WHERE id = v_offer.id;
        RETURN jsonb_build_object('success', false, 'status', 'disburse_failed', 'error', v_err, 'offer_type', v_offer.offer_type, 'amount', 0);
    END;
  END LOOP;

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
      GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
      IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
        RAISE;
      END IF;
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

CREATE OR REPLACE FUNCTION public.trivia_free_entry_identity_v1(p_user_id uuid, p_program text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    WITH me AS (
        SELECT v.phone_hash FROM public.ca_signup_promo_verified_phones v WHERE v.user_id = p_user_id
    ),
    my_devices AS (
        SELECT DISTINCT lower(d.device_id) AS device_id
          FROM public.anti_cheat_device_sightings d
         WHERE d.user_id = p_user_id AND d.device_id IS NOT NULL AND btrim(d.device_id) <> ''
           -- OWN_PHONE_OWN_NUMBER_20270101: a household's shared computer is not evidence.
           AND lower(d.device_id) = ANY((SELECT smarter_private.fn_ca_evidence_devices(p_user_id))::text[])
    ),
    holders AS (
        SELECT g.user_id FROM public.trivia_pvp_first_match_grants g WHERE p_program = 'pvp'
        UNION ALL
        SELECT g.user_id FROM public.trivia_nightly_first_entry_grants g WHERE p_program = 'nightly'
    )
    SELECT CASE
        WHEN p_program NOT IN ('pvp', 'nightly') THEN 'invalid_program'
        WHEN NOT EXISTS (SELECT 1 FROM me) THEN 'phone_required'
        WHEN EXISTS (SELECT 1 FROM holders h
                       JOIN public.ca_signup_promo_verified_phones v ON v.user_id = h.user_id
                      WHERE h.user_id <> p_user_id AND v.phone_hash = (SELECT phone_hash FROM me)) THEN 'identity_used'
        WHEN EXISTS (SELECT 1 FROM holders h
                       JOIN public.anti_cheat_device_sightings d ON d.user_id = h.user_id
                      WHERE h.user_id <> p_user_id AND lower(d.device_id) IN (SELECT device_id FROM my_devices)) THEN 'identity_used'
        ELSE 'ok'
    END
$function$;

REVOKE ALL ON FUNCTION public.fn_claim_kings_club_ad_offer(uuid,text,text,text,text,text,text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_claim_kings_club_ad_offer(uuid,text,text,text,text,text,text,text,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.trivia_free_entry_identity_v1(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_free_entry_identity_v1(uuid,text) TO service_role;

DO $post$ BEGIN
 IF position('OWN_PHONE_OWN_NUMBER_20270101' IN pg_get_functiondef('public.fn_claim_kings_club_ad_offer(uuid,text,text,text,text,text,text,text,boolean)'::regprocedure)) = 0
    OR position('OWN_PHONE_OWN_NUMBER_20270101' IN pg_get_functiondef('public.trivia_free_entry_identity_v1(uuid,text)'::regprocedure)) = 0 THEN
  RAISE EXCEPTION 'post-apply failed: the own-phone rule is missing'; END IF;
 PERFORM public.trivia_free_entry_identity_v1(gen_random_uuid(), 'pvp');
END $post$;
COMMIT;
