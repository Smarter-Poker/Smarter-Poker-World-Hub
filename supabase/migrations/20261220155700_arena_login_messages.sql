-- Tier 3 | Codex | Arena onboarding in Messenger. No reward or wallet writes.
-- The second-login offer still promised VIP and tested the unrelated chip
-- award. Keep its login counter, sender for Kings members, receipt and push.
-- The Support welcome belongs to the first distinct login after installation.
-- No historical send, no extra clock. The existing service-only dispatcher
-- picks up due logins even if the browser has closed.
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('smarter_private.send_kings_phone_offer(uuid,integer)'::regprocedure)) IS DISTINCT FROM 'b657fc76acb7ecdaa3e091df4150aede'
     OR md5(pg_get_functiondef('smarter_private.kings_phone_offer_refusal(uuid)'::regprocedure)) IS DISTINCT FROM '043f34a85807dfd281382994153e08f5'
     OR md5(pg_get_functiondef('public.fn_messenger_dispatch_scheduled(integer)'::regprocedure)) IS DISTINCT FROM '5ee7dfe34f89161ce2b07a0f13e0010a'
     OR md5(pg_get_functiondef('smarter_private.on_auth_sign_in()'::regprocedure)) IS DISTINCT FROM '03be791850df75757b918b46e8fd79b3'
     OR NOT EXISTS (SELECT 1 FROM auth.users u JOIN public.profiles p ON p.id=u.id
         WHERE u.id='7f5b582a-b07e-40c6-81cc-35fbfd74b885' AND lower(u.email)='support@smarter.poker')
     OR to_regclass('public.arena_login_welcomes') IS NULL
     OR to_regprocedure('public.fn_wheel_state_v2(uuid,bigint)') IS NULL THEN
    RAISE EXCEPTION 'Arena login message dependencies changed';
  END IF;
END $pre$;

-- Messenger reads the sender's profile, never a label supplied in a DM.
-- Set only the verified Support account's previously empty public name.
UPDATE public.profiles SET display_name='Smarter.Poker Support'
 WHERE id='7f5b582a-b07e-40c6-81cc-35fbfd74b885' AND display_name IS NULL;

-- Match verify-otp, welcomePackage.js and antiAbuse.js. The purchased VIP
-- offer is independent of the lifetime signup: credit.
CREATE OR REPLACE FUNCTION smarter_private.kings_phone_offer_refusal(p_user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  player record;
BEGIN
  SELECT h.created_at, h.phone_verified, u.email INTO player
    FROM smarter_private.sp_real_humans h JOIN auth.users u ON u.id=h.id
   WHERE h.id=p_user_id;
  IF NOT FOUND THEN RETURN 'not_a_player'; END IF;
  IF player.phone_verified IS TRUE THEN RETURN 'phone_already_verified'; END IF;
  IF split_part(lower(trim(player.email)), '@', 2) IN (
    'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org',
    'guerrillamailblock.com', 'grr.la', 'sharklasers.com',
    'tempmail.com', 'temp-mail.org', 'temp-mail.io',
    'throwaway.email', 'throwaway.com',
    'mailinator.com', 'mailinater.com',
    'yopmail.com', 'yopmail.fr', 'yopmail.net',
    'dispostable.com', 'maildrop.cc',
    'guerrillamail.de', 'guerrillamail.biz',
    'trashmail.com', 'trashmail.net', 'trashmail.me',
    'fakeinbox.com', 'sharklasers.com',
    'mailnesia.com', 'mailcatch.com',
    'tempail.com', 'tempr.email',
    'discard.email', 'discardmail.com', 'discardmail.de',
    'emailondeck.com', 'getnada.com',
    'mohmal.com', 'mailnull.com',
    '10minutemail.com', '10minutemail.net',
    'minutemail.com',
    'harakirimail.com', 'jetable.org',
    'spamgourmet.com', 'mytrashmail.com',
    'bugmenot.com', 'mailexpire.com',
    'safetymail.info', 'filzmail.com',
    'trashymail.com', 'trashymail.net',
    'mailforspam.com', 'tempomail.fr',
    'getairmail.com', 'meltmail.com',
    'spamfree24.org', 'binkmail.com',
    'spamavert.com', 'incognitomail.org',
    'mailnator.com', 'anonbox.net',
    'anonymbox.com', 'greensloth.com'
  ) THEN RETURN 'disposable_email'; END IF;
  IF player.created_at IS NULL OR player.created_at < '2026-09-03 01:53:41+00'::timestamptz
     OR EXISTS (SELECT 1 FROM public.ca_mint_ledger m
                 WHERE m.op_id::text IN ('signup:' || p_user_id::text, 'seed:' || p_user_id::text))
     OR EXISTS (SELECT 1 FROM public.diamond_transactions d
                 WHERE d.user_id = p_user_id
                   AND (d.transaction_type = 'signup_bonus' OR d.reference_id = 'signup:' || p_user_id::text)) THEN
    RETURN 'welcome_package_already_paid';
  END IF;
  RETURN NULL;
END $$;

-- Pick an active club the recipient can actually open. Prefer Kings and
-- keep a shared union's welcome history scoped to the wheel's host.
CREATE FUNCTION smarter_private.arena_message_club(p_user uuid)
RETURNS uuid LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT m.club_id FROM public.club_members m JOIN public.clubs c ON c.id=m.club_id
   WHERE m.user_id=p_user AND COALESCE(m.is_active,true)
     AND COALESCE(m.status,'active') IN ('active','approved')
     AND COALESCE(m.membership_lifecycle_status::text,'active')='active'
     AND COALESCE(c.lifecycle_status::text,'active') <> 'retired'
   ORDER BY (m.club_id='a41434bb-8d0c-400a-8f0d-e8b3d65afed4') DESC, m.club_id LIMIT 1
$$;
REVOKE ALL ON FUNCTION smarter_private.arena_message_club(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION smarter_private.arena_message_thread(p_sender uuid,p_player uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  thread uuid;
BEGIN
  IF p_sender IS NULL OR p_sender=p_player OR EXISTS (
      SELECT 1 FROM public.messenger_blocked
       WHERE (blocker_id=p_sender AND blocked_id=p_player)
          OR (blocker_id=p_player AND blocked_id=p_sender)) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('club-welcome-pair:'||least(p_sender::text,p_player::text)||':'||greatest(p_sender::text,p_player::text),0));
  SELECT c.id INTO thread FROM public.social_conversations c
    JOIN public.social_conversation_participants a ON a.conversation_id=c.id AND a.user_id=p_sender
    JOIN public.social_conversation_participants b ON b.conversation_id=c.id AND b.user_id=p_player
   WHERE NOT c.is_group AND NOT c.is_request AND c.context_entity_id IS NULL
     AND a.context_entity_id IS NULL AND b.context_entity_id IS NULL
     AND (SELECT count(*) FROM public.social_conversation_participants p WHERE p.conversation_id=c.id)=2
   ORDER BY c.last_message_at DESC NULLS LAST, c.id LIMIT 1;
  IF thread IS NULL THEN
    INSERT INTO public.social_conversations(is_group,is_request) VALUES(false,false) RETURNING id INTO thread;
    INSERT INTO public.social_conversation_participants(conversation_id,user_id)
    VALUES(thread,p_sender),(thread,p_player);
  END IF;
  RETURN thread;
END $$;
REVOKE ALL ON FUNCTION smarter_private.arena_message_thread(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION smarter_private.send_kings_phone_offer(p_user_id uuid, p_login_number integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_kings   constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  v_club uuid;
  v_content text := E'Verify your phone number to get 500 Diamonds.\nhttps://smarter.poker/hub/verify-phone?choice=phone\n\nUse your Diamonds in Diamond Spins for a chance to win chips.';
  v_refusal text;
  v_sender uuid;
  v_sender_name text;
  v_conv uuid;
  v_msg uuid;
  v_outbox uuid;
  v_push_status text;
BEGIN
  IF p_login_number IS DISTINCT FROM 2 THEN RETURN jsonb_build_object('status','wrong_login'); END IF;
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

  v_club := smarter_private.arena_message_club(p_user_id);
  IF v_club IS NOT NULL THEN
    v_content := v_content || E'\nhttps://smarter.poker/hub/club-arena/clubs/' || v_club || '/wheel';
  END IF;
  IF v_club=v_kings THEN
    SELECT c.owner_id INTO v_sender FROM public.clubs c WHERE c.id=v_kings;
    SELECT COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.alias), ''), 'KingFish')
      INTO v_sender_name FROM public.profiles p WHERE p.id=v_sender;
  ELSE
    v_sender := '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
    v_sender_name := 'Smarter.Poker Support';
  END IF;
  v_conv := smarter_private.arena_message_thread(v_sender,p_user_id);
  IF v_conv IS NULL THEN
    INSERT INTO smarter_private.kings_phone_offer_deliveries (user_id,status,reason,login_number)
    VALUES(p_user_id,'skipped','blocked_or_self',p_login_number);
    RETURN jsonb_build_object('status','skipped','reason','blocked_or_self');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.social_messages m
     WHERE m.conversation_id = v_conv AND m.sender_id = v_sender
       AND NOT COALESCE(m.is_deleted, false)
       AND m.content ILIKE '%verify your phone number%'
  ) THEN
    INSERT INTO smarter_private.kings_phone_offer_deliveries
      (user_id, status, reason, login_number, sender_user_id, conversation_id)
    VALUES (p_user_id, 'skipped', 'already_sent_by_sender', p_login_number, v_sender, v_conv)
    ON CONFLICT (user_id) DO NOTHING;
    RETURN jsonb_build_object('status', 'skipped', 'reason', 'already_sent_by_sender');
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

  -- The auth server counts distinct logins. Refreshes return NULL.
  -- Never shift a deadline on another device or let a DM block sign-in.
  IF v_login IS NOT NULL THEN
    BEGIN
      INSERT INTO public.arena_login_welcomes(user_id,arena_welcome_due)
        VALUES(NEW.id,NEW.last_sign_in_at + interval '10 minutes')
        ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Arena welcome queue failed for %: %',NEW.id,SQLSTATE;
    END;
  END IF;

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

-- Service calls have no player session. Read only the welcome predicates of
-- fn_wheel_state_v2(uuid,bigint) v6 (installed md5 30b6a1b6cc44ecf239be24554885e7b6).
-- Keep the host-wide receipt and the wheel's own budget and cap helpers.
CREATE FUNCTION smarter_private.arena_welcome_spin(p_player uuid,p_club uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public AS $$
DECLARE
  host uuid;
  kind text;
  owner_id uuid;
  rate integer;
  cover numeric;
  room numeric;
  held numeric;
  game_name text;
  cfg public.diamond_game_configs;
  pool public.diamond_game_pools;
  required_cap integer;
  stake numeric;
BEGIN
  IF p_club IS NULL OR NOT public.fn_wheel_v2_enabled() THEN RETURN false; END IF;
  SELECT h.host_id,h.host_kind INTO host,kind FROM public.fn_wheel_host(p_club) h;
  IF host IS NULL OR EXISTS (SELECT FROM public.wheel_spins s
      WHERE s.host_id=host AND s.user_id=p_player AND s.is_welcome) THEN RETURN false; END IF;
  SELECT w.welcome_budget_chips-public.fn_wheel_v2_welcome_spent(host) INTO room
    FROM public.wheel_configs w WHERE w.host_id=host AND w.enabled AND w.welcome_spin_enabled;
  IF room IS NULL THEN RETURN false; END IF;
  rate := public.fn_ca_bridge_rate();
  owner_id := public.fn_diamond_game_owner(host,kind);
  cover := public.fn_diamond_game_cover(host,kind);
  SELECT coalesce(sum(g.reserved_chips),0) INTO held FROM public.diamond_game_pools g WHERE g.host_id=host;
  IF (owner_id IS DISTINCT FROM p_player AND public.fn_diamond_spin_available(owner_id)>=50
      AND public.fn_diamond_spins_owner_agreed(host,kind)
      AND room>=10000::numeric/rate AND cover-held>=10000::numeric/rate
      AND EXISTS (SELECT FROM public.plinko_tables WHERE activated_at IS NOT NULL AND max_multiplier_cents<=2000))
      IS NOT TRUE THEN RETURN false; END IF;

  FOREACH game_name IN ARRAY ARRAY['crash','crossing','mines','plinko'] LOOP
    SELECT * INTO cfg FROM public.diamond_game_configs g WHERE g.host_id=host AND g.game=game_name;
    IF NOT FOUND OR NOT cfg.enabled OR cfg.max_multiplier_cents<2000
       OR ((public.fn_ca_is_fixture_account(p_player) OR public.fn_ca_is_cert_account(p_player))
           AND NOT cfg.allow_fixture_accounts)
       OR EXISTS (SELECT FROM public.ca_payout_freeze f WHERE f.scope=game_name AND f.cleared_at IS NULL)
       THEN RETURN false; END IF;
    SELECT * INTO pool FROM public.diamond_game_pools g WHERE g.host_id=host AND g.game=game_name;
    FOR boost IN 1..2 LOOP
      required_cap := 2000*(boost+1)/boost;
      stake := 100*boost::numeric/rate;
      IF least(public.fn_diamond_game_cap_cents(cfg,pool,cover,stake,greatest(cfg.max_multiplier_cents,required_cap)),
               floor(room/stake*100)::integer)<required_cap THEN RETURN false; END IF;
    END LOOP;
  END LOOP;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION smarter_private.arena_welcome_spin(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION smarter_private.dispatch_arena_welcomes(p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  support_id constant uuid := '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
  player uuid;
  club uuid;
  thread uuid;
  msg uuid;
  body text;
  sent integer := 0;
  failed integer := 0;
BEGIN
  FOR player IN SELECT l.user_id FROM public.arena_login_welcomes l
     WHERE l.arena_welcome_result IS NULL AND l.arena_welcome_due <= now()
     ORDER BY l.arena_welcome_due LIMIT least(p_limit,50) FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM smarter_private.sp_real_humans h WHERE h.id=player) THEN
        UPDATE public.arena_login_welcomes SET arena_welcome_result='not_player' WHERE user_id=player;
        CONTINUE;
      END IF;
      thread := smarter_private.arena_message_thread(support_id,player);
      IF thread IS NULL THEN
        UPDATE public.arena_login_welcomes SET arena_welcome_result='blocked_or_self' WHERE user_id=player;
        CONTINUE;
      END IF;
      body := E'Welcome to Poker Arena! We’re glad you’re here. If you need help, reply to this message.\n\nSmarter.Poker Support';
      club := smarter_private.arena_message_club(player);
      BEGIN
        IF smarter_private.arena_welcome_spin(player,club) THEN
          body := E'Welcome to Poker Arena! You have one free 100-Diamond spin. Try Diamond Spins for a chance to win chips.\nhttps://smarter.poker/hub/club-arena/clubs/'
                  || club || E'/wheel\n\nNeed help? Reply here.\nSmarter.Poker Support';
        END IF;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'Arena welcome wheel read failed: %', SQLSTATE;
      END;
      INSERT INTO public.social_messages(conversation_id,sender_id,content,message_type,media_metadata)
        VALUES(thread,support_id,body,'text',jsonb_build_object('kind','arena_support_welcome'))
        RETURNING id INTO msg;
      UPDATE public.arena_login_welcomes SET arena_welcome_result='sent',arena_welcome_message=msg WHERE user_id=player;
      sent := sent+1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE public.arena_login_welcomes SET arena_welcome_result='failed:'||SQLSTATE WHERE user_id=player;
      failed := failed+1;
      RAISE WARNING 'Arena welcome failed: %', SQLSTATE;
    END;
  END LOOP;
  RETURN jsonb_build_object('sent',sent,'failed',failed);
END $$;
REVOKE ALL ON FUNCTION smarter_private.dispatch_arena_welcomes(integer) FROM PUBLIC, anon, authenticated, service_role;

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
                            'ran_at', now(), 'arena_welcomes', smarter_private.dispatch_arena_welcomes(v_lim));
END;
$function$;

DO $post$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id='7f5b582a-b07e-40c6-81cc-35fbfd74b885'
                 AND display_name='Smarter.Poker Support')
     OR position('arena_login_welcomes' in pg_get_functiondef('smarter_private.on_auth_sign_in()'::regprocedure))=0
     OR position('dispatch_arena_welcomes' in pg_get_functiondef('public.fn_messenger_dispatch_scheduled(integer)'::regprocedure))=0
     OR position('choice=phone' in pg_get_functiondef('smarter_private.send_kings_phone_offer(uuid,integer)'::regprocedure))=0
     OR has_function_privilege('authenticated','public.fn_messenger_dispatch_scheduled(integer)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.fn_messenger_dispatch_scheduled(integer)','EXECUTE')
     OR has_function_privilege('anon','smarter_private.dispatch_arena_welcomes(integer)','EXECUTE') THEN
    RAISE EXCEPTION 'Arena message wiring or grants incorrect';
  END IF;
END $post$;
COMMIT;

-- Rollback in a new migration using the four pinned originals in
-- scripts/ci/fixtures/arena-login-before.sql. Retain the sent receipts.
-- BEGIN;
-- UPDATE public.profiles SET display_name=NULL WHERE id='7f5b582a-b07e-40c6-81cc-35fbfd74b885' AND display_name='Smarter.Poker Support';
-- \i scripts/ci/fixtures/arena-login-before.sql
-- DROP FUNCTION smarter_private.dispatch_arena_welcomes(integer);
-- DROP FUNCTION smarter_private.arena_welcome_spin(uuid,uuid);
-- DROP FUNCTION smarter_private.arena_message_thread(uuid,uuid);
-- DROP FUNCTION smarter_private.arena_message_club(uuid);
-- COMMIT;
