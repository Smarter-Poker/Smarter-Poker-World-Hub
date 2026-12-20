BEGIN;
DO $test$
DECLARE
  player uuid:=gen_random_uuid();
  kings uuid:='a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  owner_id uuid:=gen_random_uuid();
  support uuid:='7f5b582a-b07e-40c6-81cc-35fbfd74b885';
  result jsonb;
  tx uuid:=gen_random_uuid();
  second uuid:=gen_random_uuid();
  app_user uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid();
  anonymous uuid:=gen_random_uuid();
BEGIN
  INSERT INTO profiles(id,username) VALUES(owner_id,'KingFish'),(player,'Ana');
  INSERT INTO clubs(id,name,owner_id) VALUES(kings,'Kings Club',owner_id);
  INSERT INTO club_members(club_id,user_id) VALUES(kings,player);
  INSERT INTO auth.users(id,email,last_sign_in_at) VALUES(player,'player@player.invalid',now()-interval '1 hour');
  PERFORM set_config('request.jwt.claim.sub',player::text,true);
  PERFORM fn_set_my_arena_locale('es','America/Chicago');
  result:=fn_my_arena_rewards();
  IF result->>'user_id'<>player::text OR NOT (result->>'free_spin_available')::boolean OR result->>'locale'<>'es'
    THEN RAISE EXCEPTION 'Invalid snapshot %',result; END IF;
  result:=fn_messenger_dispatch_scheduled(10);
  IF (result->'arena_welcomes'->>'sent')::integer<>1 THEN RAISE EXCEPTION 'Invalid welcome %',result; END IF;
  UPDATE auth.users SET last_sign_in_at=now() WHERE id=player;
  IF EXISTS(SELECT FROM smarter_private.kings_phone_offer_deliveries WHERE user_id=player)
    THEN RAISE EXCEPTION 'Auth wrote inbox synchronously'; END IF;
  result:=fn_messenger_dispatch_scheduled(10);
  IF (result->'arena_welcomes'->>'sent')::integer<>1 THEN RAISE EXCEPTION 'Invalid phone %',result; END IF;

  IF NOT EXISTS(SELECT FROM public.arena_onboarding_deliveries d
     JOIN social_messages m ON m.id=d.message_id
     WHERE d.user_id=player AND m.sender_id=owner_id AND d.kind='kings_phone_offer'
     AND m.content LIKE 'Hola Ana!%500 Diamantes%https://smarter.poker/hub/verify-phone?choice=phone%Diamond Spins%/wheel'
     AND m.media_metadata->>'variant'=d.variant AND m.media_metadata->>'locale'='es')
     OR jsonb_array_length(fn_my_arena_rewards()->'message_ids')<>2
     OR (SELECT count(*) FROM push_outbox WHERE recipient_user_id=player)<>1
     THEN RAISE EXCEPTION 'Receipt, metadata, sender, localized copy or push missing'; END IF;
  UPDATE auth.users SET last_sign_in_at=now()+interval '2 minutes' WHERE id=player;
  IF (SELECT logins FROM smarter_private.player_login_counts WHERE user_id=player)<>2 THEN RAISE EXCEPTION 'Refresh counted'; END IF;
  UPDATE auth.users SET last_sign_in_at=now()+interval '1 hour' WHERE id=player;
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE kind='arena_phone_reminder'
       AND user_id=player AND due_at>=now()+interval '24 hours' AND status='pending') THEN
     RAISE EXCEPTION 'Third login failed frequency cap'; END IF;
  UPDATE arena_onboarding_deliveries SET due_at=now(),decided_at=decided_at-interval '25 hours' WHERE user_id=player
    AND kind IN ('kings_phone_offer','arena_phone_reminder','arena_spin_reminder');
  UPDATE smarter_private.kings_phone_offer_deliveries SET decided_at=now()-interval '25 hours' WHERE user_id=player;
  INSERT INTO table_seats(user_id) VALUES(player);
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF (SELECT count(*) FROM arena_onboarding_deliveries WHERE user_id=player AND reason='deferred' AND attempts=0)<>2 THEN
    RAISE EXCEPTION 'Interrupted a hand or used a retry while seated'; END IF;
  UPDATE table_seats SET left_at=now() WHERE user_id=player;
  INSERT INTO notification_preferences(user_id,quiet_hours_start,quiet_hours_end,quiet_hours_tz)
    VALUES(player,extract(hour from now() AT TIME ZONE 'America/Chicago')::int,
           (extract(hour from now() AT TIME ZONE 'America/Chicago')::int+1)%24,'America/Chicago');
  UPDATE arena_onboarding_deliveries SET due_at=now() WHERE user_id=player AND reason='deferred';
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF (SELECT count(*) FROM arena_onboarding_deliveries WHERE user_id=player AND due_at=now()+interval '30 minutes')<>2 THEN
    RAISE EXCEPTION 'Quiet hours ignored'; END IF;
  UPDATE notification_preferences SET quiet_hours_start=NULL WHERE user_id=player;
  UPDATE arena_onboarding_deliveries SET due_at=now() WHERE user_id=player AND reason='deferred';
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=player AND kind='arena_spin_reminder'
       AND status='skipped' AND reason='combined') OR NOT EXISTS(SELECT FROM arena_onboarding_deliveries d
       JOIN social_messages m ON m.id=d.message_id WHERE d.user_id=player AND d.kind='arena_phone_reminder'
       AND m.content LIKE '%500 Diamantes%100 Diamantes%' AND m.media_metadata->>'login_number'='3')
    THEN RAISE EXCEPTION 'Follow-ups not combined'; END IF;
  -- No acknowledgement until BOTH the mint and the transaction match.
  UPDATE profiles SET phone_verified=true,phone='+12025550123' WHERE id=player;
  INSERT INTO ca_signup_promo_verified_phones VALUES(player,encode(extensions.digest('signup-phone:12025550123','sha256'),'hex'));
  IF NOT fn_prepare_phone_diamond_receipt(player) OR NOT fn_prepare_phone_diamond_receipt(player) THEN
    RAISE EXCEPTION 'An unpaid retry was denied'; END IF;
  INSERT INTO ca_mint_ledger VALUES('signup:'||player,tx,player,'mint','diamonds','player',500,'Phone verification: 500 Diamonds');
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=player AND kind='arena_phone_reward'
     AND status='pending' AND attempts=1 AND reason='PAM01') THEN RAISE EXCEPTION 'Premature reward receipt'; END IF;
  INSERT INTO diamond_transactions VALUES(player,'promotional','signup:'||player,tx,500);
  UPDATE arena_onboarding_deliveries SET due_at=now() WHERE user_id=player AND kind='arena_phone_reward';
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF NOT EXISTS(SELECT FROM arena_onboarding_deliveries d JOIN social_messages m ON m.id=d.message_id
    WHERE d.user_id=player AND d.kind='arena_phone_reward' AND m.sender_id=support AND m.content LIKE '%500 Diamantes%/wheel')
    OR fn_prepare_phone_diamond_receipt(player) THEN RAISE EXCEPTION 'Confirmation or duplicate check failed'; END IF;
  UPDATE profiles SET phone='+12025550124' WHERE id=player;
  INSERT INTO profiles(id,phone_verified,phone) VALUES(second,true,'+12025550123');
  INSERT INTO ca_signup_promo_verified_phones SELECT second,phone_hash FROM ca_signup_promo_verified_phones WHERE user_id=player;
  IF fn_prepare_phone_diamond_receipt(second) THEN RAISE EXCEPTION 'Paid phone reused'; END IF;
  INSERT INTO wheel_spins(user_id) VALUES(player);
  INSERT INTO player_stats VALUES(player,1);
  INSERT INTO tournaments VALUES(tx,'RUNNING',0,0);
  INSERT INTO tournament_players VALUES(tx,player,'playing');
  result:=fn_my_arena_rewards();
  IF NOT result @> '{"free_spin_used":true,"free_spin_available":false,"phone_verified":true,
      "phone_reward_paid":true,"phone_eligible":false,"first_hand":true,"first_freeroll":true}'::jsonb THEN
    RAISE EXCEPTION 'Stale reward state %',result; END IF;
  UPDATE arena_onboarding_deliveries SET due_at=now() WHERE user_id=player AND kind='arena_welcome_back';
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=player AND kind='arena_welcome_back'
     AND reason='deferred') THEN RAISE EXCEPTION 'Active player sent inactive reminder'; END IF;
  UPDATE tournament_players SET status='winner' WHERE user_id=player;
  UPDATE auth.users SET last_sign_in_at=now()-interval '8 days' WHERE id=player;
  UPDATE arena_onboarding_deliveries SET due_at=now(),decided_at=decided_at-interval '25 hours' WHERE user_id=player;
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=player AND kind='arena_welcome_back'
     AND status='sent') THEN RAISE EXCEPTION 'Missing inactive reminder'; END IF;
  -- A user can only opt out themselves. A used spin, disabled reminders,
  -- blocked recipient and an anonymous account all suppress new work.
  INSERT INTO profiles(id,username) VALUES(app_user,'https://invalid'),(outsider,'Luke');
  INSERT INTO auth.users(id,email,last_sign_in_at) VALUES(app_user,'a@player.invalid',now()-interval '25 hours'),
    (outsider,'b@player.invalid',now()-interval '25 hours');
  INSERT INTO auth.users(id,is_anonymous,last_sign_in_at) VALUES(anonymous,true,now());
  INSERT INTO club_members(club_id,user_id) VALUES(kings,app_user);
  INSERT INTO messenger_blocked VALUES(outsider,support);
  PERFORM set_config('request.jwt.claim.sub',app_user::text,true);
  IF fn_set_my_arena_reminders(false) OR fn_set_my_arena_locale('xx',NULL)
     OR fn_set_my_arena_locale('en','not-a-timezone') THEN RAISE EXCEPTION 'Preference validation failed'; END IF;
  PERFORM fn_messenger_dispatch_scheduled(50);
  UPDATE auth.users SET last_sign_in_at=now() WHERE id=app_user;
  INSERT INTO wheel_spins(user_id) VALUES(app_user);
  PERFORM fn_messenger_dispatch_scheduled(50);
  IF EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=anonymous)
    OR NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=app_user AND kind='kings_phone_offer' AND reason='opted_out')
    OR NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=outsider AND reason='blocked_or_self')
    OR EXISTS(SELECT FROM arena_onboarding_deliveries d JOIN social_messages m ON d.message_id=m.id
      WHERE d.user_id=app_user AND (m.content LIKE '%https://invalid%' OR m.content ILIKE '%spin%'))
    OR jsonb_array_length(fn_my_arena_rewards()->'message_ids')<>1 THEN RAISE EXCEPTION 'Account isolation failed'; END IF;
  UPDATE profiles SET phone_verified=true,phone='+35812345' WHERE id=app_user;
  IF NOT fn_prepare_phone_diamond_receipt(app_user) THEN RAISE EXCEPTION 'Short international number refused'; END IF;
  FOR attempt IN 1..3 LOOP
    UPDATE arena_onboarding_deliveries SET due_at=now() WHERE user_id=app_user AND kind='arena_phone_reward';
    PERFORM fn_messenger_dispatch_scheduled(50);
  END LOOP;
  IF NOT EXISTS(SELECT FROM arena_onboarding_deliveries WHERE user_id=app_user AND kind='arena_phone_reward'
    AND status='failed' AND attempts=3 AND message_id IS NULL) THEN RAISE EXCEPTION 'Unbounded retry'; END IF;
END $test$;
ROLLBACK;
