-- TIER: 2. Author: World Hub. Affects: notification center only.
-- Why: device-only settings were lost and two independent mark-all writes
-- could partially succeed. Keep one revision and one reversible receipt per
-- account. Neither setting nor undo creates an alert or a delivery.
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $pre$
BEGIN
  IF to_regclass('public.personal_notifications') IS NULL OR
     to_regclass('public.notification_reads') IS NULL OR
     to_regclass('public.notification_center_states') IS NOT NULL OR
     EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
             AND proname='notification_center_change') THEN
    RAISE EXCEPTION 'Unexpected notification center schema';
  END IF;
END $pre$;

CREATE TABLE public.notification_center_states (
  user_id uuid PRIMARY KEY,
  revision bigint NOT NULL DEFAULT 0,
  settings jsonb CHECK (jsonb_typeof(settings)='object' AND octet_length(settings::text)<=32768),
  undo_before timestamptz,
  receipt jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(receipt)='object')
);
ALTER TABLE public.notification_center_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_center_states FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY no_direct_access ON public.notification_center_states FOR ALL USING (false) WITH CHECK (false);

CREATE FUNCTION public.notification_center_change(p_user uuid,p_command text,p_revision bigint,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE
  s public.notification_center_states%ROWTYPE;
  social jsonb;
  pages jsonb;
  conflict boolean := false;
  changed jsonb := '[]'::jsonb;
  affected integer := 0;
BEGIN
  IF p_user IS NULL OR p_command IS NULL OR p_command NOT IN ('get','save','mark','undo') THEN
    RAISE EXCEPTION 'Invalid notification request';
  END IF;
  IF p_command='get' THEN
    SELECT * INTO s FROM public.notification_center_states WHERE user_id=p_user;
  ELSE
    INSERT INTO public.notification_center_states(user_id) VALUES (p_user) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT s FROM public.notification_center_states WHERE user_id=p_user FOR UPDATE;
    -- A retry, two devices or an old undo can never mutate a newer snapshot.
    IF p_revision IS DISTINCT FROM s.revision THEN
      conflict := true;
    ELSIF p_command='save' THEN
      IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid settings'; END IF;
      s.settings := p_payload;
    ELSIF p_command='mark' THEN
      IF jsonb_typeof(p_payload) IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload)>10000 THEN
        RAISE EXCEPTION 'Invalid notification selection';
      END IF;
      -- The server derives the UUID list via the caller's RLS view and
      -- switches. Recheck ownership, destination and unread state at write.
      WITH marked AS (
        UPDATE public.notifications n SET read=true,is_read=true,read_at=clock_timestamp()
        WHERE n.user_id=p_user AND n.id IN (SELECT value::uuid FROM jsonb_array_elements_text(p_payload))
          AND n.read IS NOT TRUE AND n.is_read IS NOT TRUE AND n.read_at IS NULL
          AND public.fn_notification_has_personal_destination(n.id,p_user)
          AND n.data->>'join_dismissed' IS DISTINCT FROM 'true'
        RETURNING n.id,n.xmin::text AS version
      ) SELECT coalesce(jsonb_object_agg(id,version),'{}') INTO social FROM marked;
      WITH marked AS (
        INSERT INTO public.notification_reads(notification_id,user_id,read_at)
        SELECT n.id,p_user,clock_timestamp() FROM public.page_notifications n
        WHERE EXISTS (SELECT 1 FROM public.page_followers f WHERE f.user_id=p_user
                      AND f.page_type=n.page_type AND f.page_id=n.page_id)
          AND NOT EXISTS (SELECT 1 FROM public.notification_reads r
                          WHERE r.user_id=p_user AND r.notification_id=n.id)
        ORDER BY n.id LIMIT 10001
        ON CONFLICT (notification_id,user_id) DO NOTHING
        RETURNING notification_id,xmin::text AS version
      ) SELECT coalesce(jsonb_object_agg(notification_id,version),'{}') INTO pages FROM marked;
      IF (SELECT count(*) FROM jsonb_object_keys(pages))>10000 THEN
        RAISE EXCEPTION 'Notification selection too large';
      END IF;
      SELECT count(*) INTO affected FROM jsonb_object_keys(social);
      affected := affected + (SELECT count(*) FROM jsonb_object_keys(pages));
      IF affected>0 THEN
        s.receipt := jsonb_build_object('social',social,'pages',pages,'count',affected);
        s.undo_before := clock_timestamp()+interval '10 minutes';
      END IF;
    ELSIF s.undo_before IS NULL OR s.undo_before<=clock_timestamp() THEN
      conflict := true;
    ELSE
      -- Skip later edits (including dismissals), old reads, and new arrivals.
      WITH restored AS (
        UPDATE public.notifications n SET read=false,is_read=false,read_at=NULL
        FROM jsonb_each_text(s.receipt->'social') x
        WHERE n.id=x.key::uuid AND n.user_id=p_user AND n.xmin::text=x.value
          AND public.fn_notification_has_personal_destination(n.id,p_user)
        RETURNING n.id
      ), removed AS (
        DELETE FROM public.notification_reads r USING jsonb_each_text(s.receipt->'pages') x
        WHERE r.notification_id=x.key::uuid AND r.user_id=p_user AND r.xmin::text=x.value
        RETURNING r.notification_id
      ) SELECT coalesce(jsonb_agg(id),'[]'),count(*) INTO changed,affected FROM (
        SELECT id::text AS id FROM restored UNION ALL SELECT 'poker-'||notification_id FROM removed
      ) ids;
      s.undo_before := NULL;
    END IF;
    IF NOT conflict THEN
      IF s.undo_before IS NULL OR s.undo_before<=clock_timestamp() THEN
        s.undo_before := NULL;
        s.receipt := '{}';
      END IF;
      UPDATE public.notification_center_states SET revision=s.revision+1,settings=s.settings,
        undo_before=s.undo_before,receipt=s.receipt WHERE user_id=p_user RETURNING * INTO s;
    END IF;
  END IF;
  RETURN jsonb_build_object('revision',coalesce(s.revision,0),'settings',s.settings,
    'undoRemainingMs',greatest(0,floor(extract(epoch FROM s.undo_before-clock_timestamp())*1000))::bigint,
    'undo',CASE WHEN s.undo_before>clock_timestamp() THEN (s.receipt->>'count')::int ELSE 0 END,
    'conflict',conflict,'changed',changed,'affected',affected);
END $fn$;
REVOKE ALL ON FUNCTION public.notification_center_change(uuid,text,bigint,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.notification_center_change(uuid,text,bigint,jsonb) TO service_role;

DO $post$
DECLARE f regprocedure := 'public.notification_center_change(uuid,text,bigint,jsonb)'::regprocedure;
BEGIN
  IF has_function_privilege('authenticated',f,'execute') OR has_function_privilege('anon',f,'execute')
    OR NOT has_function_privilege('service_role',f,'execute')
    OR has_table_privilege('service_role','public.notification_center_states','SELECT,INSERT,UPDATE,DELETE')
    OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.notification_center_states'::regclass)
  THEN RAISE EXCEPTION 'Notification center is not private'; END IF;
END $post$;
COMMIT;
-- Rollback after restoring prior API and archiving settings if needed:
-- BEGIN;
-- DROP FUNCTION public.notification_center_change(uuid,text,bigint,jsonb);
-- DROP TABLE public.notification_center_states;
-- COMMIT;
