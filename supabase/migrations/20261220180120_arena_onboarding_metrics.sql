-- Tier 2. Service-only attribution and reporting over existing receipts.
BEGIN;
SET LOCAL lock_timeout='2s';
-- Both generations of receipts are valid. Prefer a migrated receipt over
-- the original. Keep the read side independent of deployment order.
CREATE FUNCTION smarter_private.arena_measurement_receipts(p_player uuid)
RETURNS TABLE(kind text, status text, reason text, due_at timestamptz,
              decided_at timestamptz, message_id uuid, variant text)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,public AS $$
DECLARE
  seen text[] := '{}';
  receipt record;
BEGIN
  IF to_regclass('public.arena_onboarding_deliveries') IS NOT NULL THEN
    FOR receipt IN SELECT d.* FROM public.arena_onboarding_deliveries d WHERE d.user_id=p_player LOOP
      seen:=array_append(seen,receipt.kind);
      RETURN QUERY SELECT receipt.kind,receipt.status,receipt.reason,receipt.due_at,
                          receipt.decided_at,receipt.message_id,receipt.variant;
    END LOOP;
  END IF;
  IF NOT ('arena_support_welcome'=ANY(seen)) THEN
    RETURN QUERY SELECT 'arena_support_welcome',coalesce(split_part(w.arena_welcome_result,':',1),'pending'),
      null::text,w.arena_welcome_due,null::timestamptz,w.arena_welcome_message,null::text
      FROM public.arena_login_welcomes w WHERE w.user_id=p_player;
  END IF;
  IF NOT ('kings_phone_offer'=ANY(seen)) THEN
    RETURN QUERY SELECT 'kings_phone_offer',k.status,k.reason,k.decided_at,k.decided_at,k.message_id,null::text
      FROM smarter_private.kings_phone_offer_deliveries k WHERE k.user_id=p_player;
  END IF;
END $$;
REVOKE ALL ON FUNCTION smarter_private.arena_measurement_receipts(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.record_arena_onboarding_click(p_player uuid,p_message uuid,p_action text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('verify','spin','help','rewards') OR NOT EXISTS (
    SELECT FROM smarter_private.arena_measurement_receipts(p_player) d
      JOIN public.social_messages m ON m.id=d.message_id AND m.media_metadata->>'kind'=d.kind
      JOIN public.social_conversation_participants c ON c.conversation_id=m.conversation_id AND c.user_id=p_player
     WHERE d.message_id=p_message AND d.status='sent' AND NOT coalesce(m.is_deleted,false)
       AND m.sender_id<>p_player AND (p_action NOT IN ('verify','spin') OR
          (p_action='verify' AND m.content LIKE '%https://smarter.poker/hub/verify-phone?choice=phone%') OR
          (p_action='spin' AND m.content LIKE '%https://smarter.poker/hub/club-arena/clubs/%/wheel%'))
  ) THEN RETURN false; END IF;
  INSERT INTO public.arena_onboarding_clicks(message_id,action) VALUES(p_message,p_action)
  ON CONFLICT DO NOTHING;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.record_arena_onboarding_click(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_arena_onboarding_click(uuid,uuid,text) TO service_role;

-- Service-only input to the MFA admin route. No message bodies, emails,
-- phone numbers, UUIDs or full profile data. Only return a screen name
-- during an exact lookup. Include older players reached during the period.
CREATE FUNCTION public.arena_onboarding_report(p_days integer,p_screen_name text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  since_at timestamptz;
  recent uuid[]:='{}';
  disabled uuid[];
  rows_json jsonb;
BEGIN
  IF p_days IS NULL OR p_days NOT IN (7,30) OR length(p_screen_name)>64 THEN RAISE EXCEPTION 'Invalid filter'; END IF;
  since_at:=now()-make_interval(days=>p_days);
  IF to_regclass('public.arena_onboarding_deliveries') IS NOT NULL AND p_screen_name IS NULL THEN
    SELECT coalesce(array_agg(DISTINCT d.user_id),'{}') INTO recent FROM public.arena_onboarding_deliveries d
     WHERE greatest(d.created_at,d.decided_at,d.due_at)>=since_at;
  END IF;
  IF to_regclass('public.arena_onboarding_preferences') IS NOT NULL THEN
    SELECT coalesce(array_agg(p.user_id),'{}') INTO disabled FROM public.arena_onboarding_preferences p
      WHERE NOT p.reminders_enabled;
  END IF;
  WITH audience AS MATERIALIZED (
    SELECT h.id,h.username,h.created_at,h.phone_verified,h.last_seen
      FROM smarter_private.sp_real_humans h
     WHERE CASE WHEN p_screen_name IS NOT NULL THEN lower(h.username)=lower(p_screen_name)
       ELSE h.created_at>=since_at OR h.id=ANY(recent)
        OR h.id IN (SELECT user_id FROM public.arena_login_welcomes WHERE arena_welcome_due>=since_at)
        OR h.id IN (SELECT user_id FROM smarter_private.kings_phone_offer_deliveries WHERE decided_at>=since_at)
       END
    ORDER BY h.created_at DESC,h.id LIMIT 2001
  )
  SELECT jsonb_agg(jsonb_build_object(
      'name',CASE WHEN p_screen_name IS NOT NULL THEN a.username END,
      'registered',a.created_at,'verified',coalesce(a.phone_verified,false),
      'lastSeen',a.last_seen,'disabled',a.id=ANY(disabled),
      'played',coalesce(p.total_hands_played>0,false) OR EXISTS(SELECT FROM public.player_stats s WHERE s.user_id=a.id AND s.hands_played>0),
      'paidAt',l.created_at,'diamonds',l.amount,
      'freeSpinAt',spin.first_at,'lastFreeSpinAt',spin.last_at,'chips',spin.chips,
      'messages',coalesce(msg.items,'[]'::jsonb)
    ) ORDER BY a.created_at DESC,a.id) INTO rows_json
  FROM audience a JOIN public.profiles p ON p.id=a.id
  LEFT JOIN public.ca_mint_ledger l ON l.op_id='signup:'||a.id::text AND l.asset='diamonds'
    AND l.action='mint' AND l.holder_type='player' AND l.holder_id=a.id AND l.amount=500
    AND l.reason IN ('Phone verification: 500 Diamonds','Welcome package issued on phone verification')
  LEFT JOIN LATERAL (
    SELECT min(w.created_at) first_at,max(w.created_at) last_at,sum(w.prize_value_chips) chips
      FROM public.wheel_spins w WHERE w.user_id=a.id AND w.is_welcome AND NOT coalesce(w.is_fixture,false)
  ) spin ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
        'kind',d.kind,'status',d.status,'reason',d.reason,
        'variant',coalesce(m.media_metadata->>'variant',d.variant,'Original'),
        'due',d.due_at,'decision',d.decided_at,'sent',m.created_at,
        'opened',m.read_at IS NOT NULL OR coalesce(c.last_read_at>=m.created_at,false),
        'inbox',c.user_id IS NOT NULL AND m.sender_id<>a.id AND m.media_metadata->>'kind'=d.kind,
        'phoneLink',m.content LIKE '%https://smarter.poker/hub/verify-phone?choice=phone%',
        'spinLink',m.content ~ 'https://smarter[.]poker/hub/club-arena/clubs/[0-9A-Fa-f-]{36}/wheel',
        'clicks',(SELECT jsonb_object_agg(t.action,t.clicked_at) FROM public.arena_onboarding_clicks t WHERE t.message_id=m.id)
      ) ORDER BY coalesce(m.created_at,d.decided_at,d.due_at) DESC) items
      FROM smarter_private.arena_measurement_receipts(a.id) d
      LEFT JOIN public.social_messages m ON m.id=d.message_id
      LEFT JOIN public.social_conversation_participants c ON c.conversation_id=m.conversation_id AND c.user_id=a.id
  ) msg ON true;
  RETURN jsonb_build_object('now',now(),'since',since_at,'players',coalesce(rows_json,'[]'::jsonb),
     'preferences',disabled IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.arena_onboarding_report(integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.arena_onboarding_report(integer,text) TO service_role;
DO $assert$
BEGIN
  IF has_table_privilege('authenticated','public.arena_onboarding_clicks','SELECT,INSERT')
     OR has_function_privilege('authenticated','public.arena_onboarding_report(integer,text)','EXECUTE')
     OR has_function_privilege('anon','public.record_arena_onboarding_click(uuid,uuid,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.arena_onboarding_report(integer,text)','EXECUTE')
  THEN RAISE EXCEPTION 'Measurement privileges incorrect'; END IF;
END $assert$;
COMMIT;
