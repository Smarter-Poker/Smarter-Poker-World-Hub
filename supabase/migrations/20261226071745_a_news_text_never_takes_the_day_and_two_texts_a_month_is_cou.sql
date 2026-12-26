-- A NEWS TEXT NEVER TAKES THE DAY, AND TWO TEXTS A MONTH IS COUNTED UNDER THE LOCK.
--
-- Left over from #4832, which began to record every promotional text:
--
-- 1. A recorded "Your 25 Free Chips Arrived" text also used up the player's one promotional
--    message that day, so a message that was due waited. fn_promo_told_today leaves out the
--    stages that are news, the same list as MESSAGE_RULES in promoLimit.mjs.
-- 2. Two texts a month was read by the sender just before it claimed. Two jobs at the same
--    instant could each read one and both send. fn_promo_texts_used_up is now asked under
--    the player's own lock by both claims, and counts a text that is still being sent.
--
-- No text has been sent twice by this: one promotional text is on record. TIER 2: moves no
-- chips, writes only low_chip_notices.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_promo_told_today(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '99b8eba073a0268f4ff5170b15e23689' THEN
    RAISE EXCEPTION 'pre-flight: public.fn_promo_told_today(uuid,uuid) changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_low_chips_claim(uuid,text,uuid)'::regprocedure)) IS DISTINCT FROM '50aec0d341a7f52b2d277d18c95c9491' THEN
    RAISE EXCEPTION 'pre-flight: public.fn_low_chips_claim(uuid,text,uuid) changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_promo_message_claim(uuid,text,text,text,boolean,uuid)'::regprocedure)) IS DISTINCT FROM 'f0f94affaee4a1047983fe140b856690' THEN
    RAISE EXCEPTION 'pre-flight: public.fn_promo_message_claim(uuid,text,text,text,boolean,uuid) changed';
  END IF;
END $pre$;

-- Has this player had the month's two promotional texts? Asked under his lock. A text being
-- sent counts, and so does a chip notice that has not yet said how it went.
CREATE FUNCTION public.fn_promo_texts_used_up(p_user uuid, p_except uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $fn$
  SELECT count(*) >= 2 FROM public.low_chip_notices x
   WHERE x.user_id = p_user AND x.id IS DISTINCT FROM p_except AND x.created_at > now() - interval '30 days'
     AND (x.channels ->> 'sms' IN ('sent', 'claimed')
       OR (x.channels = '{}'::jsonb AND x.created_at > now() - interval '10 minutes'))
$fn$;

CREATE OR REPLACE FUNCTION public.fn_promo_told_today(p_user uuid, p_except uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.low_chip_notices x
                  WHERE x.user_id = p_user AND x.created_at > now() - interval '24 hours'
                    AND x.id IS DISTINCT FROM p_except
                    -- NEWS_TAKES_NO_DAY_20261226: chips arrived, or something of his is about to end.
                    AND x.stage NOT IN ('welcome_back_chips', 'ad_offer_paid', 'ad_offer_verify', 'ad_offer_expiring', 'ticket_ready')
                    AND (x.channels = '{}'::jsonb OR EXISTS (SELECT 1 FROM jsonb_each_text(x.channels) c WHERE c.value NOT LIKE 'failed%' AND c.value NOT LIKE 'not sent%')))
$function$;

CREATE OR REPLACE FUNCTION public.fn_low_chips_claim(p_user uuid, p_stage text, p_bust_key uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_now record;
  v_id uuid;
  v_code text;
  v_text_ok boolean;
BEGIN
  -- The same lock as fn_promo_message_claim: one player, one message at a time.
  PERFORM pg_advisory_xact_lock(hashtextextended('low_chips:' || p_user::text, 0));
  -- Asked again under the lock, so a deposit, a seat or a notice since the list
  -- was read stops this one. The statement after the lock sees it all.
  IF p_stage = 'first_play' THEN
    SELECT * INTO v_now FROM public.fn_first_play_candidates(p_user);
  ELSE
    SELECT * INTO v_now FROM public.fn_low_chips_candidates(p_user);
  END IF;
  IF NOT FOUND OR v_now.stage IS DISTINCT FROM p_stage OR v_now.bust_key IS DISTINCT FROM p_bust_key THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'changed');
  END IF;
  IF v_now.blocked IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', v_now.blocked);
  END IF;
  -- TWO_TEXTS_A_MONTH_20261226: counted here, under the lock, whoever sent them.
  v_text_ok := NOT public.fn_promo_texts_used_up(p_user);
  INSERT INTO public.low_chip_notices (user_id, club_id, stage, bust_key)
  VALUES (p_user, v_now.club_id, p_stage, p_bust_key)
  ON CONFLICT (user_id, stage, bust_key) DO NOTHING RETURNING id, code INTO v_id, v_code;
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'capped'); END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'code', v_code, 'text_ok', v_text_ok);
END
$function$;

CREATE OR REPLACE FUNCTION public.fn_promo_message_claim(p_user uuid, p_stage text, p_key text, p_channel text, p_limited boolean DEFAULT true, p_club uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_same public.low_chip_notices;
  v_id uuid;
BEGIN
  IF p_user IS NULL OR p_key IS NULL OR p_channel IS NULL OR p_channel NOT IN ('email', 'sms', 'push')
     OR p_stage IN ('out', 'low', 'promo', 'first_play') THEN
    RAISE EXCEPTION 'a promotional message needs a player, a key, a channel and its own stage' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('low_chips:' || p_user::text, 0));
  SELECT * INTO v_same FROM public.low_chip_notices x
   WHERE x.user_id = p_user AND x.stage = p_stage AND x.message_key = p_key AND x.created_at > now() - interval '24 hours'
   ORDER BY x.created_at DESC LIMIT 1;
  IF v_same.channels ->> p_channel = 'sent' THEN RETURN jsonb_build_object('ok', false, 'reason', 'already_sent'); END IF;
  -- Another run is sending it, or died sending it: one missed beats two sent.
  IF v_same.channels ->> p_channel = 'claimed' THEN RETURN jsonb_build_object('ok', false, 'reason', 'in_progress'); END IF;
  IF p_limited AND public.fn_promo_told_today(p_user, v_same.id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'told_today');
  END IF;
  -- TWO_TEXTS_A_MONTH_20261226: every sender's, an announcement's too.
  IF p_channel = 'sms' AND public.fn_promo_texts_used_up(p_user, v_same.id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'text_cap');
  END IF;
  IF v_same.id IS NOT NULL THEN
    UPDATE public.low_chip_notices SET channels = channels || jsonb_build_object(p_channel, 'claimed') WHERE id = v_same.id RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.low_chip_notices (user_id, club_id, stage, bust_key, message_key, channels)
    VALUES (p_user, p_club, p_stage, gen_random_uuid(), p_key, jsonb_build_object(p_channel, 'claimed')) RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END
$function$;

REVOKE ALL ON FUNCTION public.fn_promo_texts_used_up(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_promo_told_today(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_promo_message_claim(uuid, text, text, text, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_promo_texts_used_up(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_promo_told_today(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_promo_message_claim(uuid, text, text, text, boolean, uuid) TO service_role;
COMMIT;
