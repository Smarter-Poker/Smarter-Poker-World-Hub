-- Kings Club Ad Offer Auto-Payout Hardening — Part 1: Pinned RPC & Trigger Function Upgrades
-- 1. Blocks accidental manual cancellation of Midway Union promo tickets via
--    fn_cancel_tournament_ticket (which would refund to issued_by's player wallet
--    instead of union_wallets.promo_wallet); only fn_expire_kings_club_ad_promo_tickets
--    (setting app.ca_union_promo_ticket_expire = 'true') may cancel them on 30-day expiry.
-- 2. Records ticket35 issuance in chip_transactions as transaction_type = 'tournament_ticket_issue'
--    with from_user_id = v_system_actor and metadata.escrow_entity_id = ticket_id so
--    hash-pinned fn_redeem_tournament_ticket writes exact from_entity_id = ticket_id on chip_ledger.
-- 3. Prefers exact from_entity_id = NEW.id in fn_ca_union_promo_ticket_play_through.

DO $$
DECLARE
  v_row record;
BEGIN
  FOR v_row IN
    SELECT * FROM (VALUES
      ('public.fn_ca_union_promo_ticket_expiry_guard()', 'ad8fe85eff2668d912069772000a659a'),
      ('public.fn_ca_union_promo_ticket_play_through()', 'ccd77c47a96bc221b833b15f1a498752'),
      ('public.fn_claim_kings_club_ad_offer(uuid,text,text,text,text,text,text,text,boolean)', '0e111b9f1b2fd724fc5f5e9b1c6c6b9b'),
      ('public.fn_expire_kings_club_ad_promo_tickets(integer)', '7f3c9dfdbd7bc37016b5ca5ae0e76bcb')
    ) AS t(sig, expected_md5)
  LOOP
    IF md5(pg_get_functiondef(to_regprocedure(v_row.sig))) IS DISTINCT FROM v_row.expected_md5 THEN
      RAISE EXCEPTION 'Pinned function % drifted from expected md5 %', v_row.sig, v_row.expected_md5;
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.fn_ca_union_promo_ticket_expiry_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF OLD.status = 'issued' AND NEW.status = 'redeemed' THEN
    IF EXISTS (
      SELECT 1
        FROM public.club_invite_promo_offers o
       WHERE o.ticket_id = NEW.id
         AND o.offer_type = 'ticket35'
         AND o.expires_at IS NOT NULL
         AND o.expires_at <= clock_timestamp()
    ) THEN
      RAISE EXCEPTION 'This Promotional Tournament Ticket Expired After 30 Days'
        USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.status = 'issued' AND NEW.status = 'cancelled' THEN
    IF current_setting('app.ca_union_promo_ticket_expire', true) IS DISTINCT FROM 'true'
       AND EXISTS (
         SELECT 1
           FROM public.club_invite_promo_offers o
          WHERE o.ticket_id = NEW.id
            AND o.offer_type = 'ticket35'
       ) THEN
      RAISE EXCEPTION 'Midway Union Promotional Tournament Tickets Can Only Be Returned Automatically On Expiry'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_ca_union_promo_ticket_expiry_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_ca_union_promo_ticket_play_through()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_union_id uuid;
  v_redeem_ledger_id uuid;
BEGIN
  IF OLD.status = 'issued' AND NEW.status = 'redeemed' THEN
    SELECT o.union_id
      INTO v_union_id
      FROM public.club_invite_promo_offers o
     WHERE o.ticket_id = NEW.id
       AND o.offer_type = 'ticket35'
     LIMIT 1;

    IF v_union_id IS NOT NULL THEN
      SELECT cl.id
        INTO v_redeem_ledger_id
        FROM public.chip_ledger cl
       WHERE cl.club_id = NEW.club_id
         AND cl.from_type = 'escrow'
         AND cl.to_type = 'player_wallet'
         AND cl.to_entity_id = NEW.holder_id
         AND cl.category = 'ticket_redeem'
         AND cl.amount = NEW.value
         AND (cl.from_entity_id = NEW.id OR cl.from_entity_id IS NULL)
       ORDER BY (cl.from_entity_id = NEW.id) DESC, cl.created_at DESC, cl.id DESC
       LIMIT 1;

      PERFORM public.fn_ca_promo_play_through_record_grant(
        NEW.club_id,
        NEW.holder_id,
        NEW.value,
        'promo_ticket_redeem',
        'union_promo_ticket_redeem:' || NEW.id::text,
        v_redeem_ledger_id,
        'union_wallet',
        v_union_id,
        NULL
      );
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_ca_union_promo_ticket_play_through() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_claim_kings_club_ad_offer(
  p_user_id uuid,
  p_offer_type text DEFAULT NULL,
  p_invite_code text DEFAULT 'ZG9YGMZ',
  p_ad_id text DEFAULT NULL,
  p_form_id text DEFAULT NULL,
  p_utm_campaign text DEFAULT NULL,
  p_offer_source text DEFAULT NULL,
  p_device_id text DEFAULT NULL,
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

        -- transaction_type = 'tournament_ticket_issue' with from_user_id = v_system_actor
        -- and metadata.escrow_entity_id = v_ticket_id ensures hash-pinned
        -- fn_redeem_tournament_ticket binds from_entity_id = v_ticket_id on chip_ledger.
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

REVOKE ALL ON FUNCTION public.fn_claim_kings_club_ad_offer(uuid, text, text, text, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_claim_kings_club_ad_offer(uuid, text, text, text, text, text, text, text, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_expire_kings_club_ad_promo_tickets(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_row     record;
  v_after   numeric;
  v_context jsonb;
  v_setting text;
  v_expired integer := 0;
  v_failed  integer := 0;
  v_details jsonb := '[]'::jsonb;
  v_err     text;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'fn_expire_kings_club_ad_promo_tickets is service_role only' USING ERRCODE = '42501';
  END IF;

  IF public.fn_platform_frozen() THEN
    RETURN jsonb_build_object('success', false, 'status', 'frozen', 'expired_count', 0, 'failed_count', 0);
  END IF;

  FOR v_row IN
    SELECT o.id AS offer_id, o.user_id, o.club_id, o.union_id, o.ticket_id, o.expires_at,
           tk.value, tk.issued_by
      FROM public.club_invite_promo_offers o
      JOIN public.tournament_tickets tk ON tk.id = o.ticket_id
     WHERE o.offer_type = 'ticket35'
       AND o.status = 'auto_issued'
       AND o.expires_at IS NOT NULL
       AND o.expires_at <= clock_timestamp()
       AND tk.status = 'issued'
     ORDER BY o.expires_at ASC
     LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200))
     FOR UPDATE OF o, tk SKIP LOCKED
  LOOP
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtextextended('agent-agreement:' || v_row.club_id::text, 0));
      PERFORM pg_advisory_xact_lock(hashtextextended('cashier-hierarchy:' || v_row.club_id::text, 0));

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
      PERFORM set_config('app.ledger_category', 'refund', true);
      PERFORM set_config('app.ledger_counterparty', 'escrow', true);
      PERFORM set_config('app.ledger_counterparty_entity', v_row.ticket_id::text, true);
      PERFORM set_config('app.ledger_counterparty_label', '', true);
      PERFORM set_config('app.ledger_autoledger_club_id', v_row.club_id::text, true);
      PERFORM set_config('app.ledger_autoskip_union_wallets', '', true);

      UPDATE public.union_wallets
         SET promo_wallet = promo_wallet + v_row.value,
             updated_at = now()
       WHERE union_id = v_row.union_id
       RETURNING round(promo_wallet, 2) INTO v_after;

      FOR v_setting IN SELECT jsonb_object_keys(v_context) LOOP
        PERFORM set_config(v_setting, v_context ->> v_setting, true);
      END LOOP;

      IF v_after IS NULL THEN
        RAISE EXCEPTION 'Union Wallet Not Found For Expiry Refund';
      END IF;

      PERFORM set_config('app.ca_union_promo_ticket_expire', 'true', true);
      UPDATE public.tournament_tickets
         SET status = 'cancelled',
             cancelled_at = clock_timestamp()
       WHERE id = v_row.ticket_id
         AND status = 'issued';
      PERFORM set_config('app.ca_union_promo_ticket_expire', '', true);

      INSERT INTO public.chip_transactions (
        club_id, from_user_id, to_user_id, amount, transaction_type, notes, balance_after, metadata
      ) VALUES (
        v_row.club_id,
        NULL,
        NULL,
        v_row.value,
        'tournament_ticket_cancel',
        'Promotional Tournament Ticket Expired (30 Days): Returned To Midway Union Promo Wallet',
        v_after,
        jsonb_build_object(
          'ticket_id', v_row.ticket_id,
          'issuer_id', v_row.issued_by,
          'holder_id', v_row.user_id,
          'escrow_action', 'refund_to_union_promo',
          'refund_wallet', 'union_promo_wallet',
          'union_id', v_row.union_id,
          'union_promo_after', v_after,
          'reason', 'promo_ticket_30d_expired'
        )
      );

      INSERT INTO public.union_wallet_transactions (
        union_id, club_id, wallet, direction, amount, balance_after, tx_type, notes, created_by
      ) VALUES (
        v_row.union_id,
        v_row.club_id,
        'promo_wallet',
        'credit',
        v_row.value,
        v_after,
        'promo_ticket_expired',
        format('Unused 35 Promo Ticket %s Expired After 30 Days: Returned To Promo Wallet', v_row.ticket_id),
        NULL
      );

      UPDATE public.club_invite_promo_offers
         SET status = 'expired',
             expired_at = clock_timestamp(),
             updated_at = clock_timestamp()
       WHERE id = v_row.offer_id;

      UPDATE public.club_invite_ticket_queue
         SET auto_payout_status = 'expired',
             notes = '35 Promo Ticket Expired Unused After 30 Days (Returned To Midway Union Promo Wallet)',
             updated_at = clock_timestamp()
       WHERE user_id = v_row.user_id
         AND auto_payout_ticket_id = v_row.ticket_id;

      BEGIN
        PERFORM public.fn_raise_notification(
          v_row.user_id,
          'system',
          '35 Chip Promo Tournament Ticket Expired',
          'Your Unused 35 Chip Promotional Tournament Ticket In KINGS CLUB Expired After 30 Days.',
          '/hub/club-arena/',
          jsonb_build_object('ticket_id', v_row.ticket_id, 'reason', 'promo_ticket_30d_expired')
        );
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;

      v_expired := v_expired + 1;
      v_details := v_details || jsonb_build_object(
        'offer_id', v_row.offer_id,
        'ticket_id', v_row.ticket_id,
        'user_id', v_row.user_id,
        'returned', v_row.value,
        'union_promo_after', v_after
      );
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('app.ca_union_promo_ticket_expire', '', true);
      GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
      UPDATE public.club_invite_promo_offers
         SET last_error = 'expire: ' || v_err, updated_at = clock_timestamp()
       WHERE id = v_row.offer_id;
      v_failed := v_failed + 1;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'expired_count', v_expired,
    'failed_count', v_failed,
    'expired', v_details
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_expire_kings_club_ad_promo_tickets(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_expire_kings_club_ad_promo_tickets(integer) TO service_role;
