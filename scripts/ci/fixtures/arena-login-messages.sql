-- Exercise real login and dispatch functions, including a player returning
-- after installation. No test ever connects to a production account.
BEGIN;
DO $cases$
DECLARE
  kings uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  support uuid := '7f5b582a-b07e-40c6-81cc-35fbfd74b885';
  kingfish uuid := gen_random_uuid();
  upcoming uuid := gen_random_uuid();
  used uuid := gen_random_uuid();
  paid uuid := gen_random_uuid();
  blocked uuid := gen_random_uuid();
  outside uuid := gen_random_uuid();
  disposable uuid := gen_random_uuid();
  initial uuid := (SELECT user_id FROM smarter_private.player_login_counts LIMIT 1);
  first_login timestamptz := now() - interval '9 minutes';
  result jsonb;
  original uuid := auth.uid();
BEGIN
  IF EXISTS (SELECT FROM public.arena_login_welcomes WHERE arena_welcome_due IS NOT NULL) THEN
    RAISE EXCEPTION 'Historical send'; END IF;
  INSERT INTO profiles(id,username) VALUES(kingfish,'KingFish');
  INSERT INTO clubs(id,name,owner_id) VALUES(kings,'Kings Club',kingfish);
  INSERT INTO profiles(id,username,phone_verified)
    SELECT id,id::text,id IN (used,initial) FROM unnest(ARRAY[upcoming,used,paid,blocked,outside,disposable,initial]) id;
  INSERT INTO club_members(club_id,user_id) VALUES(kings,upcoming),(kings,used),(kings,paid),(kings,blocked);
  INSERT INTO messenger_blocked VALUES(blocked,support),(kingfish,blocked);
  INSERT INTO ca_mint_ledger VALUES('seed:'||paid);
  INSERT INTO auth.users(id,email,last_sign_in_at)
    SELECT id,id::text||CASE WHEN id=disposable THEN '@mailinator.com' ELSE '@player.invalid' END,first_login
      FROM unnest(ARRAY[upcoming,used,paid,blocked,outside,disposable]) id;
  UPDATE auth.users SET last_sign_in_at=first_login WHERE id=initial;
  UPDATE auth.users SET last_sign_in_at=first_login+interval '3 minutes' WHERE id=upcoming;
  IF (SELECT count(*) FROM public.arena_login_welcomes WHERE arena_welcome_due=first_login+interval '10 minutes')<>7
     OR EXISTS(SELECT FROM social_messages WHERE media_metadata->>'kind'='kings_phone_offer') THEN
    RAISE EXCEPTION 'Wrong first-login deadline or premature reminder'; END IF;
  PERFORM fn_messenger_dispatch_scheduled(200);
  IF EXISTS(SELECT FROM public.arena_login_welcomes WHERE arena_welcome_result IS NOT NULL) THEN
    RAISE EXCEPTION 'Dispatched too early'; END IF;
  INSERT INTO wheel_spins(user_id) VALUES(used);
  INSERT INTO ca_payout_freeze VALUES('crash',NULL);
  IF smarter_private.arena_welcome_spin(upcoming,kings) THEN RAISE EXCEPTION 'Frozen wheel advertised'; END IF;
  UPDATE ca_payout_freeze SET cleared_at=now();
  UPDATE wheel_configs SET welcome_budget_chips=0;
  IF smarter_private.arena_welcome_spin(upcoming,kings) THEN RAISE EXCEPTION 'Empty budget advertised'; END IF;
  UPDATE wheel_configs SET welcome_budget_chips=500;
  UPDATE public.arena_login_welcomes SET arena_welcome_due=now();
  result := fn_messenger_dispatch_scheduled(200);
  IF result->'arena_welcomes' IS DISTINCT FROM '{"sent":6,"failed":0}'::jsonb OR auth.uid() IS DISTINCT FROM original THEN
    RAISE EXCEPTION 'Wrong dispatch counts or leaked caller context %',result; END IF;
  IF NOT EXISTS(SELECT FROM public.arena_login_welcomes l JOIN social_messages m ON m.id=l.arena_welcome_message
      WHERE l.user_id=upcoming AND m.sender_id=support AND m.content LIKE 'Welcome to Poker Arena!%free 100-Diamond spin%https://smarter.poker/hub/club-arena/clubs/'||kings||'/wheel%Smarter.Poker Support')
     OR NOT EXISTS(SELECT FROM public.arena_login_welcomes l JOIN social_messages m ON m.id=l.arena_welcome_message
      WHERE l.user_id=used AND m.sender_id=support AND m.content LIKE 'Welcome to Poker Arena!%' AND m.content NOT ILIKE '%spin%')
     OR NOT EXISTS(SELECT FROM public.arena_login_welcomes WHERE user_id=blocked AND arena_welcome_result='blocked_or_self') THEN
    RAISE EXCEPTION 'Incorrect support identity, spin eligibility or block'; END IF;
  UPDATE auth.users SET last_sign_in_at=first_login+interval '40 minutes' WHERE id<>support;
  UPDATE auth.users SET last_sign_in_at=first_login+interval '80 minutes' WHERE id<>support;
  IF (SELECT count(*) FROM push_outbox)<>2 OR
     NOT EXISTS(SELECT FROM smarter_private.kings_phone_offer_deliveries d JOIN social_messages m ON d.message_id=m.id
       WHERE d.user_id=upcoming AND m.sender_id=kingfish AND d.login_number=2
         AND m.content LIKE E'%500 Diamonds.\nhttps://smarter.poker/hub/verify-phone?choice=phone\n%Diamond Spins%chips.%/wheel'
         AND m.content NOT ILIKE '%vip%') OR
     NOT EXISTS(SELECT FROM smarter_private.kings_phone_offer_deliveries d JOIN social_messages m ON d.message_id=m.id
       WHERE d.user_id=outside AND m.sender_id=support AND m.content NOT LIKE '%/wheel%') OR
     EXISTS(SELECT FROM smarter_private.kings_phone_offer_deliveries WHERE user_id IN (paid,used,blocked,disposable) AND status<>'skipped') THEN
    RAISE EXCEPTION 'Incorrect reminder or duplicate push'; END IF;
  IF (fn_messenger_dispatch_scheduled(200)->'arena_welcomes'->>'sent')::integer<>0 OR
     (SELECT count(*) FROM social_messages WHERE media_metadata->>'kind'='arena_support_welcome')<>6 THEN
    RAISE EXCEPTION 'Welcome delivery repeated'; END IF;
END $cases$;
ROLLBACK;
