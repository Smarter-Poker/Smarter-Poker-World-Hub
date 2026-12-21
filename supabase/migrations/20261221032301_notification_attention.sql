-- Tier 3 | Codex | optional push pacing, no change to inbox delivery.
-- Different workers could interrupt the same player at once. Serialize
-- a small, fixed set of optional categories per recipient, after consent.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regclass('public.notification_preferences') IS NULL OR to_regclass('public.table_seats') IS NULL
 OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
  AND proname IN ('set_notification_attention','reserve_optional_push'))
 THEN RAISE EXCEPTION 'Unexpected notification attention schema'; END IF;
END $pre$;
CREATE TABLE public.notification_attention_slots (
 user_id uuid NOT NULL, topic text NOT NULL, outbox_id uuid NOT NULL, reserved_at timestamptz NOT NULL,
 PRIMARY KEY(user_id,topic)
);
ALTER TABLE public.notification_attention_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_attention_slots FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.set_notification_attention(p_user uuid,p_settings jsonb,p_previous jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE current_ jsonb;
BEGIN
 IF p_user IS NULL OR p_settings IS NULL OR jsonb_typeof(p_settings)<>'object'
   OR NOT (p_settings ?& ARRAY['focus','social','streams','reminders'])
   OR p_settings-ARRAY['focus','social','streams','reminders']<>'{}'::jsonb
   OR jsonb_typeof(p_settings->'focus')<>'boolean'
   OR EXISTS (SELECT FROM jsonb_each(p_settings-'focus') WHERE value NOT IN ('0','5','30','60'))
 THEN RAISE EXCEPTION 'Invalid attention settings' USING ERRCODE='22023'; END IF;
 INSERT INTO public.notification_preferences(user_id) VALUES(p_user) ON CONFLICT (user_id) DO NOTHING;
 SELECT preferences->'attention' INTO current_ FROM public.notification_preferences WHERE user_id=p_user FOR UPDATE;
 IF current_ IS DISTINCT FROM p_settings THEN
   IF current_ IS DISTINCT FROM p_previous THEN RETURN jsonb_build_object('conflict',true); END IF;
   UPDATE public.notification_preferences SET
    preferences=jsonb_set(coalesce(preferences,'{}'),'{attention}',p_settings),updated_at=now()
    WHERE user_id=p_user RETURNING preferences->'attention' INTO current_;
   IF current_ IS DISTINCT FROM p_settings THEN RAISE EXCEPTION 'Attention save unconfirmed'; END IF;
 END IF;
 RETURN current_;
END $$;
REVOKE ALL ON FUNCTION public.set_notification_attention(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_notification_attention(uuid,jsonb,jsonb) TO service_role;

CREATE FUNCTION public.reserve_optional_push(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r record; c jsonb; reason text; accepted uuid; result jsonb:='{}'; gap integer;
BEGIN
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>500 THEN
    RAISE EXCEPTION 'Invalid push batch' USING ERRCODE='22023';
 END IF;
 -- Resolve recipient from the claimed row. Lock slots in one order even for
 -- overlapping batches. The newest event wins within a burst.
 FOR r IN SELECT o.id,o.recipient_user_id AS uid,i.topic,n.preferences->'attention' AS options
   FROM jsonb_to_recordset(p_items) AS i(id uuid,topic text)
   JOIN public.push_outbox o ON o.id=i.id AND o.status='processing'
   JOIN public.notification_preferences n ON n.user_id=o.recipient_user_id
   WHERE i.topic IN ('social','streams','reminders')
   ORDER BY o.recipient_user_id,i.topic,o.created_at DESC,o.id
 LOOP
   c:=r.options; reason:='allow';
   gap:=CASE WHEN c->r.topic IN ('5','30','60') THEN (c->>r.topic)::integer ELSE 0 END;
   IF c->'focus'='true'::jsonb AND EXISTS(
     SELECT FROM public.table_seats s WHERE s.user_id=r.uid AND s.left_at IS NULL
       AND s.status='active' AND s.terminal_closed_at IS NULL AND NOT coalesce(s.is_sitting_out,false)
   ) THEN reason:='playing_focus';
   ELSIF gap>0 THEN
     INSERT INTO public.notification_attention_slots AS s(user_id,topic,outbox_id,reserved_at)
       VALUES(r.uid,r.topic,r.id,clock_timestamp())
     ON CONFLICT (user_id,topic) DO UPDATE SET outbox_id=excluded.outbox_id,
       reserved_at=CASE WHEN s.outbox_id=excluded.outbox_id THEN s.reserved_at ELSE excluded.reserved_at END
       WHERE s.outbox_id=excluded.outbox_id OR s.reserved_at<=excluded.reserved_at-make_interval(mins=>gap)
       RETURNING outbox_id INTO accepted;
     IF NOT FOUND THEN reason:='category_cooldown'; END IF;
   END IF;
   result:=result||jsonb_build_object(r.id::text,reason);
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.reserve_optional_push(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_optional_push(jsonb) TO service_role;
DO $post$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.notification_attention_slots'::regclass)
   OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
   AND proname IN ('set_notification_attention','reserve_optional_push') AND
   (has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE')
    OR NOT has_function_privilege('service_role',oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Attention permissions incorrect'; END IF;
END $post$;
COMMIT;
-- ROLLBACK after restoring callers, preserve choices and slots.
-- BEGIN;
-- DROP FUNCTION public.reserve_optional_push(jsonb);
-- DROP FUNCTION public.set_notification_attention(uuid,jsonb,jsonb);
-- COMMIT;
