-- Installed definitions, 20 December 2026. Exercise exact preflight pins.
CREATE OR REPLACE FUNCTION public.fn_messenger_dispatch_scheduled(p_limit integer DEFAULT 200)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_lim   int := GREATEST(LEAST(COALESCE(p_limit, 200), 1000), 1);
  v_sent  int := 0;
  v_failed int := 0;
  r       record;
BEGIN
  FOR r IN
    SELECT s.id, s.conversation_id, s.sender_id, s.text, s.message_type, s.media_url
      FROM messenger_scheduled s
     WHERE s.status = 'pending'
       AND s.scheduled_at <= now()
     ORDER BY s.scheduled_at ASC
     LIMIT v_lim
     FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      -- the sender must still be in the conversation at send time
      IF NOT EXISTS (
        SELECT 1 FROM messenger_participants p
         WHERE p.conversation_id = r.conversation_id
           AND p.user_id = r.sender_id
      ) THEN
        UPDATE messenger_scheduled
           SET status = 'failed', updated_at = now()
         WHERE id = r.id;
        v_failed := v_failed + 1;
        CONTINUE;
      END IF;

      INSERT INTO messenger_messages
        (conversation_id, sender_id, text, message_type, media_url, status)
      VALUES
        (r.conversation_id, r.sender_id, r.text,
         COALESCE(NULLIF(r.message_type, ''), 'text'), r.media_url, 'sent');

      UPDATE messenger_conversations
         SET last_message_text = left(COALESCE(r.text, ''), 200),
             last_message_at   = now(),
             updated_at        = now()
       WHERE id = r.conversation_id;

      UPDATE messenger_scheduled
         SET status = 'sent', updated_at = now()
       WHERE id = r.id;

      v_sent := v_sent + 1;
    EXCEPTION WHEN OTHERS THEN
      -- one bad row must not stop the batch
      UPDATE messenger_scheduled
         SET status = 'failed', updated_at = now()
       WHERE id = r.id;
      v_failed := v_failed + 1;
    END;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'sent', v_sent, 'failed', v_failed,
                            'ran_at', now());
END;
$function$;

CREATE OR REPLACE FUNCTION smarter_private.kings_phone_offer_refusal(p_user_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  -- The same constants as public.fn_ca_signup_bonus (2026-12-08), pinned to
  -- it by tests/kings-club-phone-offer-on-the-second-login.law.test.ts.
  v_kings     constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  v_kf_from   constant timestamptz := '2026-12-03 00:55:00+00';
  v_open_from constant timestamptz := '2026-12-03 05:30:00+00';
  v_open_to   constant timestamptz := '2027-01-02 05:30:00+00';
  -- src/lib/welcomePackage.js MINT_REGISTER_STARTED in World Hub.
  v_mint_register constant timestamptz := '2026-09-03 01:53:41+00';
  v_kingfish uuid;
  v_lifecycle text;
  v_profile record;
  v_auth record;
  v_born timestamptz;
  v_open boolean;
  v_kf boolean;
  v_review text;
BEGIN
  SELECT c.owner_id, COALESCE(to_jsonb(c) ->> 'lifecycle_status', 'active')
    INTO v_kingfish, v_lifecycle
    FROM public.clubs c WHERE c.id = v_kings;
  IF NOT FOUND OR v_kingfish IS NULL OR v_lifecycle = 'retired' THEN
    RETURN 'club_unavailable';
  END IF;
  IF p_user_id IS NULL OR p_user_id = v_kingfish THEN
    RETURN 'not_a_player';
  END IF;

  SELECT p.created_at, p.phone_verified, p.referred_by, p.is_horse,
         p.is_vip, p.vip_tier, p.vip_expires_at
    INTO v_profile
    FROM public.profiles p WHERE p.id = p_user_id;
  IF NOT FOUND OR COALESCE(v_profile.is_horse, false) THEN
    RETURN 'not_a_player';
  END IF;
  SELECT u.created_at, COALESCE(u.is_anonymous, false) AS is_anonymous
    INTO v_auth
    FROM auth.users u WHERE u.id = p_user_id;
  IF NOT FOUND OR v_auth.is_anonymous
     OR NOT EXISTS (SELECT 1 FROM smarter_private.sp_real_humans h WHERE h.id = p_user_id) THEN
    RETURN 'not_a_player';
  END IF;

  IF v_profile.phone_verified IS TRUE THEN
    RETURN 'phone_already_verified';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sp_signup_welcome_back_awards a
              WHERE a.user_id = p_user_id AND a.status = 'awarded') THEN
    RETURN 'bonus_already_received';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.club_members cm
     WHERE cm.club_id = v_kings AND cm.user_id = p_user_id AND cm.role <> 'owner'
       AND COALESCE(cm.is_active, true)
       AND COALESCE(cm.status, 'active') IN ('active', 'approved')
       AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
  ) THEN
    RETURN 'not_a_kings_member';
  END IF;

  -- The 25 chips: the signup-bonus law of fn_ca_signup_bonus.
  v_born := LEAST(v_profile.created_at, v_auth.created_at);
  -- VIP_SIGNUP_PROMO_ALL_PLAYERS_NO_EXPIRY_20261215
  v_open := true;
  v_kf := v_profile.referred_by = v_kingfish AND v_born >= v_kf_from;
  IF NOT COALESCE(v_open, false) AND NOT COALESCE(v_kf, false) THEN
    RETURN 'not_eligible_for_signup_chips';
  END IF;
  SELECT r.decision INTO v_review FROM public.ca_signup_bonus_reviews r WHERE r.user_id = p_user_id;
  IF v_review = 'denied' THEN
    RETURN 'signup_review_denied';
  END IF;
  IF v_review IS DISTINCT FROM 'approved'
     AND public.fn_ca_signup_bonus_existing_player(p_user_id) IS NOT NULL THEN
    RETURN 'existing_player';
  END IF;
  IF smarter_private.bankroll_challenge_has_chip_dumping(p_user_id) THEN
    RETURN 'chip_dumping_disqualified';
  END IF;

  -- The 500 Diamonds: the welcome package is paid once.
  IF v_profile.created_at < v_mint_register
     OR EXISTS (SELECT 1 FROM public.ca_mint_ledger m
                 WHERE m.op_id::text IN ('signup:' || p_user_id::text, 'seed:' || p_user_id::text))
     OR EXISTS (SELECT 1 FROM public.diamond_transactions d
                 WHERE d.user_id = p_user_id
                   AND (d.transaction_type = 'signup_bonus' OR d.reference_id = 'signup:' || p_user_id::text)) THEN
    RETURN 'welcome_package_already_paid';
  END IF;

  -- The month of VIP: never shortens a longer card.
  IF v_profile.vip_tier = 'lifetime'
     OR (COALESCE(v_profile.is_vip, false) AND v_profile.vip_expires_at > clock_timestamp() + interval '30 days') THEN
    RETURN 'already_vip';
  END IF;

  RETURN NULL;
END
$function$;

CREATE OR REPLACE FUNCTION smarter_private.send_kings_phone_offer(p_user_id uuid, p_login_number integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_kings   constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  v_content constant text :=
    'Verify your phone number to get one month of VIP free. Join VIP for 1 USD and you also get 500 Diamonds and 25 chips. '
    || 'Verify here: https://smarter.poker/hub/verify-phone';
  v_refusal text;
  v_sender uuid;
  v_sender_name text;
  v_conv uuid;
  v_msg uuid;
  v_outbox uuid;
  v_push_status text;
BEGIN
  IF EXISTS (SELECT 1 FROM smarter_private.kings_phone_offer_deliveries d WHERE d.user_id = p_user_id) THEN
    RETURN jsonb_build_object('status', 'already_decided');
  END IF;

  v_refusal := smarter_private.kings_phone_offer_refusal(p_user_id);
  IF v_refusal IS NOT NULL THEN
    INSERT INTO smarter_private.kings_phone_offer_deliveries (user_id, status, reason, login_number)
    VALUES (p_user_id, 'skipped', v_refusal, p_login_number)
    ON CONFLICT (user_id) DO NOTHING;
    RETURN jsonb_build_object('status', 'skipped', 'reason', v_refusal);
  END IF;

  SELECT c.owner_id INTO v_sender FROM public.clubs c WHERE c.id = v_kings;
  SELECT COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.alias), ''), 'KingFish')
    INTO v_sender_name FROM public.profiles p WHERE p.id = v_sender;

  -- Their existing plain one-to-one thread, as fn_get_or_create_conversation(uuid,uuid) finds it.
  SELECT c.id INTO v_conv
    FROM public.social_conversations c
    JOIN public.social_conversation_participants p1 ON p1.conversation_id = c.id AND p1.user_id = v_sender
    JOIN public.social_conversation_participants p2 ON p2.conversation_id = c.id AND p2.user_id = p_user_id
   WHERE c.is_group = false
     AND p1.context_entity_id IS NULL AND p2.context_entity_id IS NULL
   ORDER BY c.last_message_at DESC NULLS LAST
   LIMIT 1;

  IF v_conv IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.social_messages m
     WHERE m.conversation_id = v_conv AND m.sender_id = v_sender
       AND NOT COALESCE(m.is_deleted, false)
       AND m.content ILIKE '%verify your phone number%'
  ) THEN
    INSERT INTO smarter_private.kings_phone_offer_deliveries
      (user_id, status, reason, login_number, sender_user_id, conversation_id)
    VALUES (p_user_id, 'skipped', 'already_sent_by_kingfish', p_login_number, v_sender, v_conv)
    ON CONFLICT (user_id) DO NOTHING;
    RETURN jsonb_build_object('status', 'skipped', 'reason', 'already_sent_by_kingfish');
  END IF;

  IF v_conv IS NULL THEN
    INSERT INTO public.social_conversations (is_group) VALUES (false) RETURNING id INTO v_conv;
    INSERT INTO public.social_conversation_participants (conversation_id, user_id)
    VALUES (v_conv, v_sender), (v_conv, p_user_id);
  END IF;

  INSERT INTO public.social_messages (conversation_id, sender_id, content, message_type, media_metadata)
  VALUES (v_conv, v_sender, v_content, 'text',
          jsonb_build_object('kind', 'kings_phone_offer', 'login_number', p_login_number))
  RETURNING id INTO v_msg;

  -- Shaped like World Hub notifyNewMessage, so the push opens this thread.
  INSERT INTO public.push_outbox (recipient_user_id, title, body, url, tag, event, status, related_entity_id)
  VALUES (p_user_id, 'Message from ' || v_sender_name, v_content,
          '/hub/messenger?c=' || v_conv::text, 'msg-' || v_conv::text,
          'new_message', 'pending', v_msg)
  RETURNING id, status INTO v_outbox, v_push_status;

  INSERT INTO smarter_private.kings_phone_offer_deliveries
    (user_id, status, login_number, sender_user_id, conversation_id, message_id, push_outbox_id, push_status)
  VALUES (p_user_id, 'sent', p_login_number, v_sender, v_conv, v_msg, v_outbox, v_push_status);

  RETURN jsonb_build_object('status', 'sent', 'conversation_id', v_conv, 'message_id', v_msg,
                            'push_outbox_id', v_outbox, 'push_status', v_push_status);
END
$function$;

CREATE OR REPLACE FUNCTION smarter_private.on_auth_sign_in()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_login integer;
  v_state text;
  v_error text;
BEGIN
  IF NEW.last_sign_in_at IS NULL OR COALESCE(NEW.is_anonymous, false) THEN
    RETURN NULL;
  END IF;
  BEGIN
    v_login := smarter_private.record_player_login(
      NEW.id, NEW.last_sign_in_at,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.last_sign_in_at END);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'player_login_count_failed for %: %', NEW.id, SQLERRM;
    RETURN NULL;
  END;

  IF v_login = 2 THEN
    BEGIN
      PERFORM smarter_private.send_kings_phone_offer(NEW.id, v_login);
    EXCEPTION WHEN OTHERS THEN
      -- The send rolled back whole: no message without its receipt, no push
      -- without its message. The failure is the decision for this account.
      GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_error = MESSAGE_TEXT;
      BEGIN
        INSERT INTO smarter_private.kings_phone_offer_deliveries (user_id, status, login_number, last_error)
        VALUES (NEW.id, 'failed', v_login, left(v_state || ': ' || v_error, 1000))
        ON CONFLICT (user_id) DO NOTHING;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'kings_phone_offer_receipt_failed for %: %', NEW.id, SQLERRM;
      END;
      RAISE WARNING 'kings_phone_offer_failed for %: % %', NEW.id, v_state, v_error;
    END;
  END IF;
  RETURN NULL;
END
$function$;
