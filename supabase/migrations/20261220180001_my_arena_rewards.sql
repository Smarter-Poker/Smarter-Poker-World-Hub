-- Tier 2. Caller-only snapshots for Rewards and verified Messenger actions.
-- Paid signup, Reddit and birth grants use related keys but are NOT proof
-- of a phone award. Require both sides of the actual 500-Diamond receipt.
BEGIN;
SET LOCAL lock_timeout='2s';
CREATE FUNCTION smarter_private.arena_phone_paid(p_player uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT EXISTS (
    SELECT FROM public.ca_mint_ledger m JOIN public.diamond_transactions t
      ON t.id=m.diamond_tx_id AND t.user_id=m.holder_id AND t.reference_id=m.op_id AND t.amount=m.amount
     WHERE m.op_id='signup:'||p_player AND m.action='mint' AND m.asset='diamonds'
       AND m.holder_type='player' AND m.holder_id=p_player AND m.amount=500
       AND m.reason='Phone verification: 500 Diamonds')
$$;
REVOKE ALL ON FUNCTION smarter_private.arena_phone_paid(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION smarter_private.arena_message_locale(p_player uuid)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT CASE left(lower(coalesce(pref.locale,p.app_settings->>'language',
      p.preferences->>'language',u.raw_user_meta_data->>'locale')),2)
    WHEN 'es' THEN 'es' WHEN 'fr' THEN 'fr' WHEN 'pt' THEN 'pt' ELSE 'en' END
  FROM public.profiles p JOIN auth.users u ON u.id=p.id
  LEFT JOIN public.arena_onboarding_preferences pref ON pref.user_id=p.id WHERE p.id=p_player
$$;
REVOKE ALL ON FUNCTION smarter_private.arena_message_locale(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.fn_my_arena_rewards()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  player uuid:=auth.uid();
  club uuid;
  host uuid;
  wheel jsonb;
  result jsonb;
BEGIN
  IF player IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
  club:=smarter_private.arena_message_club(player);
  IF club IS NOT NULL THEN
    SELECT h.host_id INTO host FROM public.fn_wheel_host(club) h;
    wheel:=public.fn_wheel_state_v2(club,100);
  END IF;
  SELECT jsonb_build_object(
    'user_id',player,'club_id',club,'diamond_balance',coalesce(p.diamond_balance,0),
    'locale',smarter_private.arena_message_locale(player),'locale_set',
      coalesce(pref.locale,p.app_settings->>'language',p.preferences->>'language',u.raw_user_meta_data->>'locale') IS NOT NULL,
    'timezone',coalesce(pref.timezone,np.quiet_hours_tz),
    'phone_verified',p.phone_verified IS TRUE,
    'phone_eligible',smarter_private.kings_phone_offer_refusal(player) IS NULL,
    'phone_reward_paid',smarter_private.arena_phone_paid(player),
    'wheel_available',coalesce(wheel->>'ok'='true' AND wheel->>'enabled'='true' AND wheel->>'available'='true',false),
    'free_spin_available',coalesce(wheel#>>'{welcome,available}'='true',false),
    'free_spin_used',EXISTS(SELECT FROM public.wheel_spins s
                             WHERE s.user_id=player AND s.host_id=host AND s.is_welcome),
    'first_hand',coalesce(p.total_hands_played,0)>0 OR
      EXISTS(SELECT FROM public.player_stats s WHERE s.user_id=player AND s.hands_played>0),
    'first_freeroll',EXISTS(SELECT FROM public.tournament_players tp JOIN public.tournaments t
      ON t.id=tp.tournament_id WHERE tp.user_id=player AND t.buy_in_amount=0
      AND coalesce(t.buy_in_fee,0)=0 AND tp.status IN ('registered','playing','eliminated','winner')
      AND upper(t.status)<>'CANCELLED'),
    'reminders_enabled',coalesce(pref.reminders_enabled,true),
    'message_ids',(SELECT coalesce(jsonb_agg(distinct r.mid) FILTER(WHERE r.mid IS NOT NULL),'[]'::jsonb)
      FROM (SELECT message_id mid FROM public.arena_onboarding_deliveries WHERE user_id=player
            UNION ALL SELECT arena_welcome_message FROM public.arena_login_welcomes WHERE user_id=player
            UNION ALL SELECT message_id FROM smarter_private.kings_phone_offer_deliveries WHERE user_id=player) r)
  ) INTO result FROM public.profiles p JOIN auth.users u ON u.id=p.id
    LEFT JOIN public.arena_onboarding_preferences pref ON pref.user_id=p.id
    LEFT JOIN public.notification_preferences np ON np.user_id=p.id WHERE p.id=player;
  IF result IS NULL THEN RAISE EXCEPTION 'Profile unavailable'; END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.fn_my_arena_rewards() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fn_my_arena_rewards() TO authenticated;

CREATE FUNCTION public.fn_set_my_arena_reminders(p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE player uuid:=auth.uid();
BEGIN
  IF player IS NULL OR p_enabled IS NULL THEN RAISE EXCEPTION 'Player and preference required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('arena-onboarding:'||player,0));
  INSERT INTO public.arena_onboarding_preferences(user_id,reminders_enabled)
  VALUES(player,p_enabled)
  ON CONFLICT (user_id) DO UPDATE SET reminders_enabled=excluded.reminders_enabled,updated_at=now();
  RETURN p_enabled;
END $$;
REVOKE ALL ON FUNCTION public.fn_set_my_arena_reminders(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fn_set_my_arena_reminders(boolean) TO authenticated;

CREATE FUNCTION public.fn_set_my_arena_locale(p_locale text,p_timezone text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE player uuid:=auth.uid();
BEGIN
  IF player IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
  IF p_locale IS NULL OR p_locale NOT IN ('en','es','fr','pt') THEN RETURN false; END IF;
  IF p_timezone IS NOT NULL AND NOT EXISTS(SELECT FROM pg_timezone_names WHERE name=p_timezone) THEN RETURN false; END IF;
  INSERT INTO public.arena_onboarding_preferences(user_id,locale,timezone)
    VALUES(player,p_locale,p_timezone)
    ON CONFLICT (user_id) DO UPDATE SET locale=excluded.locale,
      timezone=coalesce(excluded.timezone,arena_onboarding_preferences.timezone),updated_at=now();
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.fn_set_my_arena_locale(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fn_set_my_arena_locale(text,text) TO authenticated;

DO $post$
DECLARE sig regprocedure;
BEGIN
  FOREACH sig IN ARRAY ARRAY['public.fn_my_arena_rewards()'::regprocedure,
     'public.fn_set_my_arena_reminders(boolean)'::regprocedure,'public.fn_set_my_arena_locale(text,text)'::regprocedure] LOOP
    IF has_function_privilege('anon',sig,'EXECUTE') OR NOT has_function_privilege('authenticated',sig,'EXECUTE')
      THEN RAISE EXCEPTION 'Incorrect RPC grants %',sig; END IF;
  END LOOP;
END $post$;
COMMIT;
