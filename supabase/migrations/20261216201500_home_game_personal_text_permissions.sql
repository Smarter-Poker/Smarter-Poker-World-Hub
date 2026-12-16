-- TIER: 3. AUTHOR: Home Games. AFFECTS: member permissions. IRREVERSIBLE: no.
-- A roster entry or a push preference is not permission to share a number.
-- Store only a per-membership fingerprint, never a second copy of the number.
-- A player can grant only to the current owner. No SMS provider is invoked.
BEGIN;
DO $pre$
BEGIN
  IF to_regclass('smarter_private.home_host_text_permissions') IS NOT NULL OR
     EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='hg_personal_text') OR
     to_regclass('public.commander_home_members') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: home game text schema';
  END IF;
END $pre$;

CREATE TABLE smarter_private.home_host_text_permissions (
  member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
  binding bytea NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE smarter_private.home_host_text_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE smarter_private.home_host_text_permissions FROM PUBLIC, anon, authenticated;
CREATE POLICY no_direct_host_text_access ON smarter_private.home_host_text_permissions
  FOR ALL USING (false) WITH CHECK (false);

CREATE FUNCTION smarter_private.retire_home_text_permission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
  DELETE FROM smarter_private.home_host_text_permissions WHERE member_id=OLD.id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.retire_home_text_permission() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hg_retire_personal_text AFTER UPDATE OF status,user_id,group_id ON public.commander_home_members
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.group_id IS DISTINCT FROM NEW.group_id)
 EXECUTE FUNCTION smarter_private.retire_home_text_permission();

CREATE FUNCTION public.hg_personal_text(p_group_id uuid,p_action text,p_member_id uuid DEFAULT NULL,p_binding text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
  viewer uuid := auth.uid();
  host uuid;
  enabled boolean;
  person record;
  result jsonb := '[]'::jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'SIGN_IN_REQUIRED'; END IF;
  SELECT owner_id, is_active INTO host,enabled FROM public.commander_home_groups WHERE id=p_group_id;
  IF host IS NULL THEN RAISE EXCEPTION 'GROUP_UNAVAILABLE'; END IF;
  -- Serialize grants and withdrawals on the same membership.
  IF p_action IN ('grant','revoke') THEN
    PERFORM 1 FROM public.commander_home_members WHERE group_id=p_group_id AND user_id=viewer FOR UPDATE;
  END IF;
  IF p_action='revoke' THEN
    DELETE FROM smarter_private.home_host_text_permissions t USING public.commander_home_members m
     WHERE m.id=t.member_id AND m.group_id=p_group_id AND m.user_id=viewer;
    RETURN jsonb_build_object('enabled',false);
  END IF;
  IF enabled IS NOT TRUE THEN RAISE EXCEPTION 'GROUP_UNAVAILABLE'; END IF;
  IF p_action IN ('roster','number') THEN
    IF host<>viewer OR (p_action='number' AND p_member_id IS NULL) THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
  ELSIF p_action IS NULL OR p_action NOT IN ('status','grant') THEN
    RAISE EXCEPTION 'INVALID_ACTION';
  ELSIF viewer=host THEN
    RETURN jsonb_build_object('owner',true);
  END IF;

  -- A new owner, phone, membership or account must not inherit an earlier consent.
  FOR person IN
    SELECT m.id, p.display_name, p.phone,
      sha256(convert_to(concat_ws('|',m.id,m.user_id,m.group_id,host,p.phone),'UTF8')) AS fingerprint,
      t.binding,
      CASE
        WHEN p.phone_verified IS NOT TRUE OR p.phone IS NULL OR p.phone !~ '^\+[1-9][0-9]{7,14}$' THEN 'verify'
        WHEN m.notifications_enabled IS FALSE OR m.notify_announcements IS FALSE OR
          EXISTS(SELECT 1 FROM public.notification_preferences n WHERE n.user_id=m.user_id AND (n.mute_all OR n.sms_enabled IS FALSE)) OR
          EXISTS(SELECT 1 FROM public.user_notification_preferences n WHERE n.user_id=m.user_id AND n.home_game_announcements IS FALSE) OR
          EXISTS(SELECT 1 FROM public.newsletter_subscribers n WHERE lower(n.email)='sms:'||p.phone AND (n.is_active IS FALSE OR n.unsubscribed_at IS NOT NULL))
          THEN 'muted'
        ELSE 'eligible'
      END AS eligibility
    FROM public.commander_home_members m JOIN public.profiles p ON p.id=m.user_id
    LEFT JOIN smarter_private.home_host_text_permissions t ON t.member_id=m.id
    WHERE m.group_id=p_group_id AND m.status='approved' AND m.user_id<>host
      AND (CASE WHEN p_action='number' THEN m.id=p_member_id
                WHEN p_action='roster' THEN t.member_id IS NOT NULL ELSE m.user_id=viewer END)
    ORDER BY p.display_name,m.id
  LOOP
    IF p_action='status' THEN
      RETURN jsonb_build_object('enabled',coalesce(person.binding=person.fingerprint,false),
        'reason',person.eligibility,'suffix',right(person.phone,4),'binding',encode(person.fingerprint,'hex'));
    ELSIF p_action='grant' THEN
      IF person.eligibility<>'eligible' OR p_binding IS DISTINCT FROM encode(person.fingerprint,'hex') THEN
        RAISE EXCEPTION 'CHECK_TEXT_SETTINGS';
      END IF;
      INSERT INTO smarter_private.home_host_text_permissions(member_id,binding)
        VALUES(person.id,person.fingerprint)
        ON CONFLICT (member_id) DO UPDATE SET binding=excluded.binding,granted_at=now();
      RETURN jsonb_build_object('enabled',true);
    ELSIF person.eligibility='eligible' AND person.binding=person.fingerprint THEN
      IF p_action='number' THEN
        RETURN jsonb_build_object('id',person.id,'phone',person.phone);
      END IF;
      result := result || jsonb_build_array(jsonb_build_object('id',person.id,'name',coalesce(nullif(person.display_name,''),'Player')));
    END IF;
  END LOOP;
  IF p_action='roster' THEN RETURN result; END IF;
  RAISE EXCEPTION 'TEXT_NOT_AVAILABLE';
END $$;
REVOKE ALL ON FUNCTION public.hg_personal_text(uuid,text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_personal_text(uuid,text,uuid,text) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_personal_text(uuid,text,uuid,text)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.hg_personal_text(uuid,text,uuid,text)','EXECUTE')
 OR has_table_privilege('authenticated','smarter_private.home_host_text_permissions','SELECT')
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='hg_retire_personal_text' AND tgrelid='public.commander_home_members'::regclass)
 THEN RAISE EXCEPTION 'post-apply assertion failed: personal text access'; END IF;
END $post$;
NOTIFY pgrst,'reload schema';
COMMIT;
-- ROLLBACK (retain grants data for review, deny all access)
-- BEGIN;
-- DROP FUNCTION public.hg_personal_text(uuid,text,uuid,text);
-- DROP TRIGGER hg_retire_personal_text ON public.commander_home_members;
-- DROP FUNCTION smarter_private.retire_home_text_permission();
-- COMMIT;
