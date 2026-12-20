-- TIER: 2. AUTHOR: Codex. AFFECTS: club join preferences and opt-in email.
-- IRREVERSIBLE: no. Join alerts previously shared a single club switch and
-- could trigger a second SMS. Keep independent, account-scoped choices. The
-- existing dispatcher claims only fresh, committed receipts. Never backfill.
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $pre$
BEGIN
  IF to_regclass('public.club_join_deliveries') IS NULL
     OR to_regprocedure('smarter_private.weekly_rakeback_email_destination(uuid,uuid,text)') IS NULL
     OR to_regprocedure('public.fn_notification_pref_off(jsonb,timestamp with time zone)') IS NULL
     OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public'
         AND table_name='notification_preferences' AND column_name='preferences' AND data_type='jsonb')
     OR EXISTS (SELECT FROM pg_proc WHERE proname IN ('set_club_join_channel','claim_club_join_email',
         'finish_club_join_email','enqueue_club_join_email')) THEN
    RAISE EXCEPTION 'club join channel dependencies changed';
  END IF;
END $pre$;

-- An authenticated API supplies the verified user id. Merge one key under
-- the row lock, retaining concurrent changes and unrelated preferences.
CREATE FUNCTION public.set_club_join_channel(p_user_id uuid,p_channel text,p_enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, extensions AS $$
DECLARE prefs jsonb;
BEGIN
  IF p_user_id IS NULL OR p_channel IS NULL OR p_channel NOT IN ('feed','sound','push','email')
     OR p_enabled IS NULL THEN RAISE EXCEPTION 'invalid club join preference'; END IF;
  INSERT INTO public.notification_preferences AS p(user_id,preferences)
  VALUES (p_user_id,jsonb_build_object('club_join',jsonb_build_object(p_channel,p_enabled)))
  ON CONFLICT (user_id) DO UPDATE SET
    preferences=coalesce(p.preferences,'{}'::jsonb) || jsonb_build_object('club_join',
        coalesce(p.preferences->'club_join','{}'::jsonb) || (excluded.preferences->'club_join')),
    updated_at=now()
  RETURNING preferences->'club_join' INTO prefs;
  IF (prefs->p_channel) IS DISTINCT FROM to_jsonb(p_enabled) THEN
    RAISE EXCEPTION 'club join channel was not saved';
  END IF;
  RETURN prefs;
END $$;

CREATE FUNCTION smarter_private.enqueue_club_join_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  INSERT INTO public.club_join_email_receipts(notification_id,recipient_id,slot)
  SELECT n.id,n.user_id,date_trunc('minute',n.created_at)
  FROM public.notifications n JOIN public.notification_preferences f ON f.user_id=n.user_id
  JOIN public.profiles p ON p.id=n.user_id
  WHERE n.id=NEW.notification_id AND n.user_id=NEW.recipient_user_id
    AND n.actor_id=NEW.member_user_id AND n.data->>'club_id'=NEW.club_id::text
    AND n.type IN ('club_invite_joined','member_joined')
    AND n.data->'join_delivery'='true'::jsonb AND n.data->>'membership_status'='active'
    AND n.data->>'recovered' IS DISTINCT FROM 'true'
    AND n.data->>'turned_off' IS DISTINCT FROM 'true' AND n.created_at>=now()-interval '30 minutes'
    AND f.preferences#>'{club_join,email}'='true'::jsonb
    AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
    AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE FUNCTION public.claim_club_join_email()
RETURNS TABLE(notification_id uuid,claim uuid,address text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE q public.club_join_email_receipts%ROWTYPE; destination text;
BEGIN
  FOR q IN SELECT e.* FROM public.club_join_email_receipts e
    WHERE e.status IN ('pending','sending') AND e.next_attempt<=now()
    ORDER BY e.next_attempt,e.notification_id LIMIT 10 FOR UPDATE SKIP LOCKED
  LOOP
    IF q.attempts>=3 OR q.slot<now()-interval '30 minutes' THEN
      UPDATE public.club_join_email_receipts e SET status='failed',claim=NULL,
        reason=coalesce(reason,'join_delivery_window_closed') WHERE e.notification_id=q.notification_id;
      CONTINUE;
    END IF;
    -- Recheck live choices and the platform's verified, eligible destination
    -- immediately before each send. A user who opts out while queued wins.
    SELECT smarter_private.weekly_rakeback_email_destination(q.recipient_id,NULL,'player')
    INTO destination FROM public.notification_preferences f
    JOIN public.profiles p ON p.id=f.user_id
    JOIN public.notifications n ON n.id=q.notification_id AND n.user_id=f.user_id
    LEFT JOIN public.user_notification_preferences l ON l.user_id=f.user_id
    WHERE f.user_id=q.recipient_id AND f.preferences#>'{club_join,email}'='true'::jsonb
      AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
      AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
      AND l.club_updates IS NOT FALSE
      AND NOT public.fn_notification_pref_off(f.push_type_prefs->'club_announcement')
      AND n.data->>'join_dismissed' IS DISTINCT FROM 'true'
      AND n.data->>'turned_off' IS DISTINCT FROM 'true';
    IF destination IS NULL THEN
      UPDATE public.club_join_email_receipts e SET status='skipped',claim=NULL,
        reason='no_eligible_destination_or_consent' WHERE e.notification_id=q.notification_id;
      CONTINUE;
    END IF;
    UPDATE public.club_join_email_receipts e
      SET claim=gen_random_uuid(),attempts=e.attempts+1,status='sending',next_attempt=now()+interval '3 minutes'
      WHERE e.notification_id=q.notification_id RETURNING e.notification_id,e.claim INTO notification_id,claim;
    address:=destination;
    RETURN NEXT;
  END LOOP;
END $$;

CREATE FUNCTION public.finish_club_join_email(p_notification uuid,p_claim uuid,p_provider_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  UPDATE public.club_join_email_receipts e SET
    status=CASE WHEN nullif(p_provider_id,'') IS NOT NULL THEN 'sent'
                WHEN e.attempts>=3 THEN 'failed' ELSE 'pending' END,
    provider_id=nullif(p_provider_id,''), claim=NULL,
    reason=CASE WHEN nullif(p_provider_id,'') IS NULL THEN 'provider_acceptance_unconfirmed' END
  WHERE e.notification_id=p_notification AND e.claim=p_claim AND e.status='sending';
  RETURN FOUND;
END $$;

REVOKE EXECUTE ON FUNCTION smarter_private.enqueue_club_join_email(),
  public.set_club_join_channel(uuid,text,boolean), public.claim_club_join_email(),
  public.finish_club_join_email(uuid,uuid,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_club_join_channel(uuid,text,boolean),
  public.claim_club_join_email(), public.finish_club_join_email(uuid,uuid,text) TO service_role;
DO $post$
DECLARE name_ text;
BEGIN
  FOREACH name_ IN ARRAY ARRAY['public.set_club_join_channel(uuid,text,boolean)',
     'public.claim_club_join_email()', 'public.finish_club_join_email(uuid,uuid,text)'] LOOP
    IF has_function_privilege('anon',name_,'EXECUTE') OR has_function_privilege('authenticated',name_,'EXECUTE')
       OR NOT has_function_privilege('service_role',name_,'EXECUTE') THEN
      RAISE EXCEPTION 'join channel grants incorrect';
    END IF;
  END LOOP;
END $post$;
COMMIT;
