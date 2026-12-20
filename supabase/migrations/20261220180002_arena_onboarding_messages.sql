-- Tier 3. An Auth transaction formerly wrote the DM itself, so a transient
-- Messenger error became a permanent failure and the player waited on inbox
-- locks. Auth now only records the login and durable work. The existing minute
-- dispatcher rechecks eligibility at send, in the same transaction as the
-- actual message, optional push intent and receipt. No backfill or extra clock.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('smarter_private.on_auth_sign_in()'::regprocedure)) IS DISTINCT FROM 'e1712b799beb9b5e47c0d81a51ca3dbf'
    OR md5(pg_get_functiondef('smarter_private.dispatch_arena_welcomes(integer)'::regprocedure)) IS DISTINCT FROM 'e3931cf7ab6645fb3d6aaa50528a1803'
    OR md5(pg_get_functiondef('smarter_private.send_kings_phone_offer(uuid,integer)'::regprocedure)) IS DISTINCT FROM 'a83a1067cccdfdae72e6fffea8e09fa8'
    OR position('dispatch_arena_welcomes' in pg_get_functiondef('public.fn_messenger_dispatch_scheduled(integer)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Arena dispatcher dependencies changed';
  END IF;
END $pre$;

CREATE FUNCTION smarter_private.enqueue_arena_message(p_player uuid,p_kind text,p_due timestamptz)
RETURNS void LANGUAGE sql SET search_path=pg_catalog,public AS $$
  INSERT INTO public.arena_onboarding_deliveries(user_id,kind,variant,due_at)
    VALUES(p_player,p_kind,CASE WHEN get_byte(uuid_send(p_player),0)<128 THEN 'A' ELSE 'B' END,p_due)
    ON CONFLICT (user_id,kind) DO NOTHING
$$;
REVOKE ALL ON FUNCTION smarter_private.enqueue_arena_message(uuid,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

-- The verified, unique active number and the service-bound first phone
-- must agree. A released number with a proven payment stays spent. An
-- unfinished verification is NOT a payment. Never send before settlement.
CREATE FUNCTION public.fn_prepare_phone_diamond_receipt(p_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE binding text;
BEGIN
  SELECT encode(extensions.digest('signup-phone:'||substr(p.phone,2),'sha256'),'hex')
    INTO binding FROM public.profiles p
    WHERE p.id=p_user_id AND p.phone_verified IS TRUE AND p.phone ~ '^[+][1-9][0-9]{6,14}$'
    FOR SHARE OF p;
  IF binding IS NULL OR EXISTS(SELECT FROM public.ca_signup_promo_verified_phones v
    WHERE v.user_id=p_user_id AND v.phone_hash<>binding) THEN
    RAISE EXCEPTION 'No verified phone binding';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('arena-receipt:'||binding,0));
  IF EXISTS(SELECT FROM (
         SELECT user_id,phone_hash FROM public.ca_signup_promo_verified_phones
         UNION ALL SELECT user_id,phone_hash FROM public.arena_phone_bindings
       ) v
       WHERE v.phone_hash=binding AND v.user_id<>p_user_id
         AND (smarter_private.arena_phone_paid(v.user_id) OR EXISTS(
           SELECT FROM public.arena_onboarding_deliveries d WHERE d.user_id=v.user_id
             AND d.kind='arena_phone_reward' AND d.status='pending'
             AND d.created_at>now()-interval '5 minutes'))) THEN RETURN false; END IF;
  IF smarter_private.arena_phone_paid(p_user_id) THEN RETURN false; END IF;
  INSERT INTO public.arena_phone_bindings(user_id,phone_hash) VALUES(p_user_id,binding)
    ON CONFLICT(user_id) DO NOTHING;
  IF NOT EXISTS(SELECT FROM public.arena_phone_bindings WHERE user_id=p_user_id AND phone_hash=binding)
    THEN RAISE EXCEPTION 'Phone binding changed'; END IF;
  PERFORM smarter_private.enqueue_arena_message(p_user_id,'arena_phone_reward',now());
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.fn_prepare_phone_diamond_receipt(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fn_prepare_phone_diamond_receipt(uuid) TO service_role;

CREATE OR REPLACE FUNCTION smarter_private.send_kings_phone_offer(p_user_id uuid,p_login_number integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF p_login_number IS DISTINCT FROM 2 THEN RETURN jsonb_build_object('status','wrong_login'); END IF;
  IF EXISTS (SELECT FROM smarter_private.kings_phone_offer_deliveries WHERE user_id=p_user_id) THEN
    RETURN jsonb_build_object('status','already_decided');
  END IF;
  PERFORM smarter_private.enqueue_arena_message(p_user_id,'kings_phone_offer',now());
  RETURN jsonb_build_object('status','queued');
END $$;
REVOKE ALL ON FUNCTION smarter_private.send_kings_phone_offer(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION smarter_private.on_auth_sign_in()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_login int;
BEGIN
  IF NEW.last_sign_in_at IS NULL OR COALESCE(NEW.is_anonymous,false) THEN RETURN NULL; END IF;
  v_login:=smarter_private.record_player_login(NEW.id,NEW.last_sign_in_at,
       CASE WHEN TG_OP='UPDATE' THEN OLD.last_sign_in_at END);
  IF v_login IS NULL THEN RETURN NULL; END IF;
  BEGIN
    INSERT INTO public.arena_login_welcomes(user_id,arena_welcome_due)
      VALUES(NEW.id,NEW.last_sign_in_at + interval '10 minutes') ON CONFLICT (user_id) DO NOTHING;
    IF v_login=2 THEN
      PERFORM smarter_private.send_kings_phone_offer(NEW.id,v_login);
    ELSIF v_login=3 THEN
      PERFORM smarter_private.enqueue_arena_message(NEW.id,'arena_phone_reminder',now());
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Arena message scheduling failed: %',SQLSTATE;
  END;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Arena login count failed: %',SQLSTATE;
  RETURN NULL;
END $$;

-- Never interpolate arbitrary profile HTML, mentions, links or line breaks.
-- Language choice is independent of the stable per-player copy experiment.
CREATE FUNCTION smarter_private.arena_copy(p_kind text,lang text,variant text,
      screen_name text,phone boolean,spin boolean,club uuid)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,public AS $$
DECLARE
  i int:=coalesce(array_position(ARRAY['en','es','pt','fr'],lang),1);
  greeting text:=CASE WHEN screen_name ~ '^[[:alnum:]_ -]{1,28}$'
    THEN (ARRAY['Hi ','Hola ','Olá ','Bonjour '])[i]||btrim(screen_name)||'! ' ELSE '' END;
  body text:='';
  wheel text:=CASE WHEN club IS NOT NULL THEN E'\nhttps://smarter.poker/hub/club-arena/clubs/'||club||'/wheel' ELSE '' END;
BEGIN
  IF p_kind='arena_support_welcome' THEN
    body:=CASE WHEN variant='A' THEN
      (ARRAY['Welcome to Poker Arena!','¡Te damos la bienvenida a Poker Arena!','Boas-vindas ao Poker Arena!','Bienvenue dans Poker Arena !'])[i]
    ELSE
      (ARRAY['Welcome to Poker Arena! We’re glad you’re here.','¡Bienvenido a Poker Arena! Nos alegra verte aquí.',
        'Boas-vindas ao Poker Arena! Que bom ter você aqui.','Bienvenue dans Poker Arena ! Merci de nous rejoindre.'])[i] END;
  ELSIF p_kind='arena_phone_reward' THEN
    body:=(ARRAY['Your phone is verified. We added 500 Diamonds to your balance.',
      'Tu teléfono está verificado. Agregamos 500 Diamantes a tu saldo.',
      'Seu telefone foi verificado. Adicionamos 500 Diamantes ao seu saldo.',
      'Votre téléphone est vérifié. Nous avons ajouté 500 Diamants à votre solde.'])[i];
  ELSIF p_kind='arena_welcome_back' THEN
    body:=(ARRAY['Welcome back to Poker Arena! Find your next game here.',
      '¡Qué bueno verte de nuevo en Poker Arena! Encuentra tu próxima partida aquí.',
      'Bom ter você de volta ao Poker Arena! Encontre sua próxima partida aqui.',
      'Bon retour dans Poker Arena ! Retrouvez votre prochaine partie ici.'])[i]
      ||E'\nhttps://smarter.poker/hub/club-arena/';
  END IF;
  IF phone THEN
    body:=body||CASE WHEN variant='A' THEN
      (ARRAY['Verify your phone number to get 500 Diamonds.','Verifica tu teléfono para recibir 500 Diamantes.',
        'Verifique seu telefone para receber 500 Diamantes.','Vérifiez votre téléphone pour recevoir 500 Diamants.'])[i]
    ELSE
      (ARRAY['Get 500 Diamonds when you verify your phone number.','Recibe 500 Diamantes al verificar tu teléfono.',
        'Receba 500 Diamantes ao verificar seu telefone.','Recevez 500 Diamants en vérifiant votre téléphone.'])[i] END
      ||E'\nhttps://smarter.poker/hub/verify-phone?choice=phone';
  END IF;
  IF spin THEN
    body:=body||CASE WHEN body='' THEN '' ELSE E'\n\n' END||
      (ARRAY['You have one free 100-Diamond spin. Try Diamond Spins for a chance to win chips.',
       'Tienes un giro gratis de 100 Diamantes en Diamond Spins para intentar ganar fichas.',
       'Você tem um giro grátis de 100 Diamantes no Diamond Spins para tentar ganhar fichas.',
       'Vous avez un tour gratuit de 100 Diamants dans Diamond Spins pour tenter de gagner des jetons.'])[i]||wheel;
  ELSIF phone OR p_kind='arena_phone_reward' THEN
    body:=body||E'\n\n'||(ARRAY['Use your Diamonds in Diamond Spins for a chance to win chips.',
      'Usa tus Diamantes en Diamond Spins para intentar ganar fichas.',
      'Use seus Diamantes no Diamond Spins para tentar ganhar fichas.',
      'Utilisez vos Diamants dans Diamond Spins pour tenter de gagner des jetons.'])[i]||wheel;
  END IF;
  IF p_kind='arena_support_welcome' THEN
    body:=body||E'\n\n'||(ARRAY['Need help? Reply here.','¿Necesitas ayuda? Responde aquí.',
       'Precisa de ajuda? Responda aqui.','Besoin d’aide ? Répondez ici.'])[i]||E'\nSmarter.Poker Support';
  END IF;
  RETURN greeting||body;
END $$;
REVOKE ALL ON FUNCTION smarter_private.arena_copy(text,text,text,text,boolean,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Process exactly one locked job. Stable keys, the existing pair advisory
-- lock and per-recipient serialization cover two devices and multiple workers.
CREATE FUNCTION smarter_private.deliver_arena_message(job public.arena_onboarding_deliveries)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
  player uuid:=job.user_id;
  welcome boolean:=job.kind='arena_support_welcome';
  confirmation boolean:=job.kind='arena_phone_reward';
  offer boolean:=job.kind='kings_phone_offer';
  phone boolean:=job.kind IN ('kings_phone_offer','arena_phone_reminder');
  spin boolean:=false;
  reminder boolean:=NOT (welcome OR confirmation);
  outcome text:='sent';
  refusal text;
  actor record;
  quiet boolean:=false;
  local_hour int;
  recent timestamptz;
  later timestamptz;
  club uuid;
  sender uuid:='7f5b582a-b07e-40c6-81cc-35fbfd74b885';
  sender_name text:='Smarter.Poker Support';
  thread uuid;
  msg uuid;
  push_id uuid;
  push_state text;
  body text;
  lang text;
BEGIN
  SELECT coalesce(nullif(trim(p.display_name),''),nullif(trim(p.username),''),p.alias) screen_name,
     greatest(p.last_seen,u.last_sign_in_at) last_active,coalesce(pref.reminders_enabled,true)
        AND NOT coalesce(np.mute_all,false) AND coalesce(np.social_alerts,true)
        AND coalesce(np.marketing_enabled,true) allowed,
     coalesce(np.push_enabled,true) push_ok,coalesce(np.quiet_hours_tz,pref.timezone) tz,
     np.quiet_hours_start qstart,np.quiet_hours_end qend
   INTO actor FROM public.profiles p JOIN auth.users u ON u.id=p.id
    JOIN smarter_private.sp_real_humans h ON h.id=p.id
    LEFT JOIN public.arena_onboarding_preferences pref ON pref.user_id=p.id
    LEFT JOIN public.notification_preferences np ON np.user_id=p.id
   WHERE p.id=player AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now());
  IF NOT FOUND THEN refusal:='not_player';
  ELSIF reminder AND NOT actor.allowed THEN refusal:='opted_out';
  ELSIF offer AND EXISTS(SELECT FROM smarter_private.kings_phone_offer_deliveries WHERE user_id=player)
    THEN refusal:='already_decided';
  ELSIF confirmation AND NOT smarter_private.arena_phone_paid(player) THEN
    -- The authenticated route prepared this before calling the Mint. Never
    -- issue or replay money here and never mistake an unrelated promo for it.
    RAISE EXCEPTION 'Credit not confirmed' USING ERRCODE='PAM01';
  ELSIF phone THEN
    refusal:=smarter_private.kings_phone_offer_refusal(player);
  END IF;
  IF refusal IS NULL AND job.kind='arena_phone_reminder' THEN
    SELECT d.decided_at INTO recent FROM smarter_private.kings_phone_offer_deliveries d
      WHERE d.user_id=player AND d.status='sent';
    IF recent IS NULL AND EXISTS(SELECT FROM public.arena_onboarding_deliveries d
      WHERE d.user_id=player AND d.kind='kings_phone_offer' AND d.status='pending') THEN
      later:=now()+interval '1 hour';
    ELSIF recent IS NULL THEN refusal:='no_prior_offer';
    ELSIF recent>now()-interval '24 hours' THEN later:=recent+interval '24 hours'; END IF;
  END IF;
  IF refusal IS NULL AND job.kind='arena_welcome_back' AND actor.last_active>now()-interval '7 days'
    THEN later:=actor.last_active+interval '7 days'; END IF;
  IF refusal IS NULL AND reminder THEN
    SELECT max(d.decided_at) INTO recent FROM public.arena_onboarding_deliveries d
     WHERE d.user_id=player AND d.status='sent' AND d.kind NOT IN ('arena_support_welcome','arena_phone_reward');
    IF recent>now()-interval '24 hours' THEN later:=greatest(later,recent+interval '24 hours'); END IF;
    IF actor.tz IS NOT NULL AND actor.qstart IS NOT NULL AND actor.qend IS NOT NULL THEN
      BEGIN
        local_hour:=extract(hour from now() AT TIME ZONE actor.tz);
        quiet:=CASE WHEN actor.qstart>actor.qend THEN local_hour>=actor.qstart OR local_hour<actor.qend
                   ELSE local_hour>=actor.qstart AND local_hour<actor.qend END;
      EXCEPTION WHEN invalid_parameter_value THEN quiet:=false;
      END;
      IF quiet THEN later:=greatest(later,now()+interval '30 minutes'); END IF;
    END IF;
  END IF;
  IF refusal IS NULL AND NOT confirmation AND
     (EXISTS(SELECT FROM public.table_seats s WHERE s.user_id=player AND s.left_at IS NULL)
     OR EXISTS(SELECT FROM public.tournament_players tp JOIN public.tournaments t ON t.id=tp.tournament_id
        WHERE tp.user_id=player AND tp.status='playing' AND t.status IN ('RUNNING','LATE_REG'))) THEN
    later:=greatest(later,now()+interval '5 minutes');
  END IF;
  IF reminder AND job.created_at<now()-(CASE WHEN job.kind='arena_welcome_back' THEN interval '30 days' ELSE interval '4 days' END)
    THEN refusal:=coalesce(refusal,'expired'); END IF;
  IF refusal IS NULL AND later IS NOT NULL THEN
    IF later<=job.created_at+(CASE WHEN job.kind='arena_welcome_back' THEN interval '30 days' ELSE interval '4 days' END) THEN
      UPDATE public.arena_onboarding_deliveries SET due_at=later,reason='deferred'
        WHERE user_id=player AND kind=job.kind;
      RETURN 'deferred';
    END IF;
    refusal:='expired';
  END IF;
  IF refusal IS NULL THEN
    club:=smarter_private.arena_message_club(player);
    IF phone AND club='a41434bb-8d0c-400a-8f0d-e8b3d65afed4' THEN
      SELECT c.owner_id,coalesce(nullif(trim(p.username),''),nullif(trim(p.alias),''),'KingFish')
        INTO sender,sender_name FROM public.clubs c JOIN public.profiles p ON p.id=c.owner_id WHERE c.id=club;
    END IF;
    IF (welcome AND actor.allowed) OR job.kind='arena_spin_reminder' THEN
      spin:=smarter_private.arena_welcome_spin(player,club) IS TRUE;
      IF NOT spin AND NOT welcome THEN refusal:='spin_used_or_unavailable'; END IF;
    END IF;
    IF refusal IS NULL THEN
      thread:=smarter_private.arena_message_thread(sender,player);
      IF thread IS NULL THEN refusal:='blocked_or_self';
      ELSIF offer AND EXISTS(SELECT FROM public.social_messages m
        WHERE m.conversation_id=thread AND m.sender_id=sender AND NOT coalesce(m.is_deleted,false)
        AND (m.content ILIKE '%verify your phone number%' OR m.media_metadata->>'kind'='kings_phone_offer'))
        THEN refusal:='already_sent_by_sender'; END IF;
    END IF;
  END IF;
  IF refusal IS NULL THEN
    lang:=smarter_private.arena_message_locale(player);
    -- Combine overlapping follow-ups, but never advertise a redeemed spin.
    IF phone AND club IS NOT NULL AND EXISTS(SELECT FROM public.arena_onboarding_deliveries d
        WHERE d.user_id=player AND d.kind='arena_spin_reminder' AND d.status='pending' AND d.due_at<=now()) THEN
      spin:=smarter_private.arena_welcome_spin(player,club) IS TRUE;
    END IF;
    body:=smarter_private.arena_copy(job.kind,lang,job.variant,actor.screen_name,phone,spin,club);
    INSERT INTO public.social_messages(conversation_id,sender_id,content,message_type,media_metadata)
     VALUES(thread,sender,body,'text',jsonb_strip_nulls(jsonb_build_object('kind',job.kind,'variant',job.variant,
      'locale',lang,'club_id',club,'free_spin',spin,'login_number',CASE WHEN offer THEN 2 WHEN phone THEN 3 END)))
      RETURNING id INTO STRICT msg;
    IF reminder AND actor.push_ok THEN
      INSERT INTO public.push_outbox(recipient_user_id,title,body,url,tag,event,status,related_entity_id)
        VALUES(player,(ARRAY['Message from ','Mensaje de ','Mensagem de ','Message de '])
          [array_position(ARRAY['en','es','pt','fr'],lang)]||sender_name,body,
          '/hub/messenger?c='||thread,'msg-'||thread,'new_message','pending',msg)
        RETURNING id,status INTO push_id,push_state;
    END IF;
    IF welcome THEN
      PERFORM smarter_private.enqueue_arena_message(player,'arena_spin_reminder',
        job.created_at+interval '24 hours');
      PERFORM smarter_private.enqueue_arena_message(player,'arena_welcome_back',job.created_at+CASE WHEN job.variant='A' THEN interval '7 days' ELSE interval '169 hours' END);
    ELSIF phone AND spin THEN
      UPDATE public.arena_onboarding_deliveries SET status='skipped',reason='combined',decided_at=now()
        WHERE user_id=player AND kind='arena_spin_reminder' AND status='pending';
    END IF;
  ELSE outcome:='skipped';
  END IF;
  IF offer AND refusal IS DISTINCT FROM 'already_decided' THEN
    INSERT INTO smarter_private.kings_phone_offer_deliveries
      (user_id,status,reason,login_number,sender_user_id,conversation_id,message_id,push_outbox_id,push_status)
    VALUES(player,outcome,refusal,2,sender,thread,msg,push_id,push_state);
  ELSIF welcome THEN
    UPDATE public.arena_login_welcomes SET arena_welcome_result=coalesce(refusal,'sent'),arena_welcome_message=msg
     WHERE user_id=player;
  END IF;
  UPDATE public.arena_onboarding_deliveries
    SET status=outcome,reason=refusal,message_id=msg,decided_at=now(),attempts=attempts+1
    WHERE user_id=player AND kind=job.kind;
  RETURN outcome;
END $$;
REVOKE ALL ON FUNCTION smarter_private.deliver_arena_message(public.arena_onboarding_deliveries) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION smarter_private.dispatch_arena_welcomes(p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
  job public.arena_onboarding_deliveries;
  state text;
  sent int:=0;
  failed int:=0;
  n int:=least(greatest(p_limit,1),50);
BEGIN
  -- Adopt already scheduled, never dispatched welcomes as well as new ones.
  -- Marking them queued keeps deferred work from starving the next batch.
  FOR job IN
    INSERT INTO public.arena_onboarding_deliveries(user_id,kind,variant,created_at,due_at)
      SELECT w.user_id,'arena_support_welcome',CASE WHEN get_byte(uuid_send(w.user_id),0)<128 THEN 'A' ELSE 'B' END,
             w.arena_welcome_due-interval '10 minutes',w.arena_welcome_due
      FROM public.arena_login_welcomes w WHERE w.arena_welcome_result IS NULL AND w.arena_welcome_due<=now()
      ORDER BY w.arena_welcome_due LIMIT n FOR UPDATE SKIP LOCKED
      ON CONFLICT (user_id,kind) DO NOTHING RETURNING *
  LOOP
    UPDATE public.arena_login_welcomes SET arena_welcome_result='queued' WHERE user_id=job.user_id;
  END LOOP;
  FOR job IN SELECT d.* FROM public.arena_onboarding_deliveries d
     WHERE d.status='pending' AND d.due_at<=now()
     ORDER BY d.due_at,d.kind LIMIT n FOR UPDATE SKIP LOCKED
  LOOP
    IF NOT pg_try_advisory_xact_lock(hashtextextended('arena-onboarding:'||job.user_id,0))
       OR NOT EXISTS(SELECT FROM public.arena_onboarding_deliveries
         WHERE user_id=job.user_id AND kind=job.kind AND status='pending' AND due_at<=now()) THEN CONTINUE; END IF;
    BEGIN
      state:=smarter_private.deliver_arena_message(job);
      IF state='sent' THEN sent:=sent+1; END IF;
    EXCEPTION WHEN OTHERS THEN
      -- The whole send subtransaction rolled back. Never retry a payment.
      state:=SQLSTATE;
      UPDATE public.arena_onboarding_deliveries
         SET attempts=attempts+1,status=CASE WHEN attempts=2 THEN 'failed' ELSE 'pending' END,
             decided_at=CASE WHEN attempts=2 THEN now() END,reason=state,
             due_at=now()+CASE WHEN attempts=0 THEN interval '1 minute' ELSE interval '5 minutes' END
       WHERE user_id=job.user_id AND kind=job.kind;
      IF job.attempts=2 THEN
        failed:=failed+1;
        IF job.kind='arena_support_welcome' THEN
          UPDATE public.arena_login_welcomes SET arena_welcome_result='failed:'||state WHERE user_id=job.user_id;
        ELSIF job.kind='kings_phone_offer' THEN
          INSERT INTO smarter_private.kings_phone_offer_deliveries(user_id,status,login_number,last_error)
            VALUES(job.user_id,'failed',2,state) ON CONFLICT (user_id) DO NOTHING;
        END IF;
      END IF;
      RAISE WARNING 'Arena delivery % failed: %',job.kind,state;
    END;
  END LOOP;
  RETURN jsonb_build_object('sent',sent,'failed',failed);
END $$;
REVOKE ALL ON FUNCTION smarter_private.dispatch_arena_welcomes(integer) FROM PUBLIC,anon,authenticated,service_role;

DO $post$
BEGIN
  IF has_function_privilege('authenticated','public.fn_prepare_phone_diamond_receipt(uuid)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.fn_prepare_phone_diamond_receipt(uuid)','EXECUTE')
     OR has_function_privilege('anon','smarter_private.dispatch_arena_welcomes(integer)','EXECUTE')
     OR position('arena_phone_reminder' in pg_get_functiondef('smarter_private.on_auth_sign_in()'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Arena onboarding wiring changed';
  END IF;
END $post$;
COMMIT;
-- Rollback in a new migration after returning the verification route to
-- its previous version. Preserve every receipt. Do not replay existing DMs.
-- BEGIN;
-- UPDATE public.arena_onboarding_deliveries SET status='skipped',reason='release_rollback',
--   decided_at=now() WHERE status='pending';
-- UPDATE public.arena_login_welcomes SET arena_welcome_result=NULL
--   WHERE arena_welcome_result='queued' AND arena_welcome_message IS NULL;
-- REVOKE EXECUTE ON FUNCTION public.fn_prepare_phone_diamond_receipt(uuid) FROM service_role;
-- CREATE OR REPLACE FUNCTION smarter_private.send_kings_phone_offer(p_user_id uuid, p_login_number integer)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog', 'public'
-- AS $function$
-- DECLARE
--   v_kings   constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
--   v_club uuid;
--   v_content text := E'Verify your phone number to get 500 Diamonds.\nhttps://smarter.poker/hub/verify-phone?choice=phone\n\nUse your Diamonds in Diamond Spins for a chance to win chips.';
--   v_refusal text;
--   v_sender uuid;
--   v_sender_name text;
--   v_conv uuid;
--   v_msg uuid;
--   v_outbox uuid;
--   v_push_status text;
-- BEGIN
--   IF p_login_number IS DISTINCT FROM 2 THEN RETURN jsonb_build_object('status','wrong_login'); END IF;
--   IF EXISTS (SELECT 1 FROM smarter_private.kings_phone_offer_deliveries d WHERE d.user_id = p_user_id) THEN
--     RETURN jsonb_build_object('status', 'already_decided');
--   END IF;
--
--   v_refusal := smarter_private.kings_phone_offer_refusal(p_user_id);
--   IF v_refusal IS NOT NULL THEN
--     INSERT INTO smarter_private.kings_phone_offer_deliveries (user_id, status, reason, login_number)
--     VALUES (p_user_id, 'skipped', v_refusal, p_login_number)
--     ON CONFLICT (user_id) DO NOTHING;
--     RETURN jsonb_build_object('status', 'skipped', 'reason', v_refusal);
--   END IF;
--
--   v_club := smarter_private.arena_message_club(p_user_id);
--   IF v_club IS NOT NULL THEN
--     v_content := v_content || E'\nhttps://smarter.poker/hub/club-arena/clubs/' || v_club || '/wheel';
--   END IF;
--   IF v_club=v_kings THEN
--     SELECT c.owner_id INTO v_sender FROM public.clubs c WHERE c.id=v_kings;
--     SELECT COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.alias), ''), 'KingFish')
--       INTO v_sender_name FROM public.profiles p WHERE p.id=v_sender;
--   ELSE
--     v_sender := '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
--     v_sender_name := 'Smarter.Poker Support';
--   END IF;
--   v_conv := smarter_private.arena_message_thread(v_sender,p_user_id);
--   IF v_conv IS NULL THEN
--     INSERT INTO smarter_private.kings_phone_offer_deliveries (user_id,status,reason,login_number)
--     VALUES(p_user_id,'skipped','blocked_or_self',p_login_number);
--     RETURN jsonb_build_object('status','skipped','reason','blocked_or_self');
--   END IF;
--
--   IF EXISTS (
--     SELECT 1 FROM public.social_messages m
--      WHERE m.conversation_id = v_conv AND m.sender_id = v_sender
--        AND NOT COALESCE(m.is_deleted, false)
--        AND m.content ILIKE '%verify your phone number%'
--   ) THEN
--     INSERT INTO smarter_private.kings_phone_offer_deliveries
--       (user_id, status, reason, login_number, sender_user_id, conversation_id)
--     VALUES (p_user_id, 'skipped', 'already_sent_by_sender', p_login_number, v_sender, v_conv)
--     ON CONFLICT (user_id) DO NOTHING;
--     RETURN jsonb_build_object('status', 'skipped', 'reason', 'already_sent_by_sender');
--   END IF;
--
--   INSERT INTO public.social_messages (conversation_id, sender_id, content, message_type, media_metadata)
--   VALUES (v_conv, v_sender, v_content, 'text',
--           jsonb_build_object('kind', 'kings_phone_offer', 'login_number', p_login_number))
--   RETURNING id INTO v_msg;
--
--   -- Shaped like World Hub notifyNewMessage, so the push opens this thread.
--   INSERT INTO public.push_outbox (recipient_user_id, title, body, url, tag, event, status, related_entity_id)
--   VALUES (p_user_id, 'Message from ' || v_sender_name, v_content,
--           '/hub/messenger?c=' || v_conv::text, 'msg-' || v_conv::text,
--           'new_message', 'pending', v_msg)
--   RETURNING id, status INTO v_outbox, v_push_status;
--
--   INSERT INTO smarter_private.kings_phone_offer_deliveries
--     (user_id, status, login_number, sender_user_id, conversation_id, message_id, push_outbox_id, push_status)
--   VALUES (p_user_id, 'sent', p_login_number, v_sender, v_conv, v_msg, v_outbox, v_push_status);
--
--   RETURN jsonb_build_object('status', 'sent', 'conversation_id', v_conv, 'message_id', v_msg,
--                             'push_outbox_id', v_outbox, 'push_status', v_push_status);
-- END
-- $function$;
-- CREATE OR REPLACE FUNCTION smarter_private.on_auth_sign_in()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog', 'public'
-- AS $function$
-- DECLARE
--   v_login integer;
--   v_state text;
--   v_error text;
-- BEGIN
--   IF NEW.last_sign_in_at IS NULL OR COALESCE(NEW.is_anonymous, false) THEN
--     RETURN NULL;
--   END IF;
--   BEGIN
--     v_login := smarter_private.record_player_login(
--       NEW.id, NEW.last_sign_in_at,
--       CASE WHEN TG_OP = 'UPDATE' THEN OLD.last_sign_in_at END);
--   EXCEPTION WHEN OTHERS THEN
--     RAISE WARNING 'player_login_count_failed for %: %', NEW.id, SQLERRM;
--     RETURN NULL;
--   END;
--
--   -- The auth server counts distinct logins. Refreshes return NULL.
--   -- Never shift a deadline on another device or let a DM block sign-in.
--   IF v_login IS NOT NULL THEN
--     BEGIN
--       INSERT INTO public.arena_login_welcomes(user_id,arena_welcome_due)
--         VALUES(NEW.id,NEW.last_sign_in_at + interval '10 minutes')
--         ON CONFLICT (user_id) DO NOTHING;
--     EXCEPTION WHEN OTHERS THEN
--       RAISE WARNING 'Arena welcome queue failed for %: %',NEW.id,SQLSTATE;
--     END;
--   END IF;
--
--   IF v_login = 2 THEN
--     BEGIN
--       PERFORM smarter_private.send_kings_phone_offer(NEW.id, v_login);
--     EXCEPTION WHEN OTHERS THEN
--       -- The send rolled back whole: no message without its receipt, no push
--       -- without its message. The failure is the decision for this account.
--       GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_error = MESSAGE_TEXT;
--       BEGIN
--         INSERT INTO smarter_private.kings_phone_offer_deliveries (user_id, status, login_number, last_error)
--         VALUES (NEW.id, 'failed', v_login, left(v_state || ': ' || v_error, 1000))
--         ON CONFLICT (user_id) DO NOTHING;
--       EXCEPTION WHEN OTHERS THEN
--         RAISE WARNING 'kings_phone_offer_receipt_failed for %: %', NEW.id, SQLERRM;
--       END;
--       RAISE WARNING 'kings_phone_offer_failed for %: % %', NEW.id, v_state, v_error;
--     END;
--   END IF;
--   RETURN NULL;
-- END
-- $function$;
-- CREATE OR REPLACE FUNCTION smarter_private.dispatch_arena_welcomes(p_limit integer)
-- RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
-- DECLARE
--   support_id constant uuid := '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
--   player uuid;
--   club uuid;
--   thread uuid;
--   msg uuid;
--   body text;
--   sent integer := 0;
--   failed integer := 0;
-- BEGIN
--   FOR player IN SELECT l.user_id FROM public.arena_login_welcomes l
--      WHERE l.arena_welcome_result IS NULL AND l.arena_welcome_due <= now()
--      ORDER BY l.arena_welcome_due LIMIT least(p_limit,50) FOR UPDATE SKIP LOCKED
--   LOOP
--     BEGIN
--       IF NOT EXISTS (SELECT 1 FROM smarter_private.sp_real_humans h WHERE h.id=player) THEN
--         UPDATE public.arena_login_welcomes SET arena_welcome_result='not_player' WHERE user_id=player;
--         CONTINUE;
--       END IF;
--       thread := smarter_private.arena_message_thread(support_id,player);
--       IF thread IS NULL THEN
--         UPDATE public.arena_login_welcomes SET arena_welcome_result='blocked_or_self' WHERE user_id=player;
--         CONTINUE;
--       END IF;
--       body := E'Welcome to Poker Arena! We’re glad you’re here. If you need help, reply to this message.\n\nSmarter.Poker Support';
--       club := smarter_private.arena_message_club(player);
--       BEGIN
--         IF smarter_private.arena_welcome_spin(player,club) THEN
--           body := E'Welcome to Poker Arena! You have one free 100-Diamond spin. Try Diamond Spins for a chance to win chips.\nhttps://smarter.poker/hub/club-arena/clubs/'
--                   || club || E'/wheel\n\nNeed help? Reply here.\nSmarter.Poker Support';
--         END IF;
--       EXCEPTION WHEN OTHERS THEN
--         RAISE WARNING 'Arena welcome wheel read failed: %', SQLSTATE;
--       END;
--       INSERT INTO public.social_messages(conversation_id,sender_id,content,message_type,media_metadata)
--         VALUES(thread,support_id,body,'text',jsonb_build_object('kind','arena_support_welcome'))
--         RETURNING id INTO msg;
--       UPDATE public.arena_login_welcomes SET arena_welcome_result='sent',arena_welcome_message=msg WHERE user_id=player;
--       sent := sent+1;
--     EXCEPTION WHEN OTHERS THEN
--       UPDATE public.arena_login_welcomes SET arena_welcome_result='failed:'||SQLSTATE WHERE user_id=player;
--       failed := failed+1;
--       RAISE WARNING 'Arena welcome failed: %', SQLSTATE;
--     END;
--   END LOOP;
--   RETURN jsonb_build_object('sent',sent,'failed',failed);
-- END $$;
-- COMMIT;
