-- Tier 3. A private album has no object URL and no public read grant.
-- Roll back by revoking service_role execution. Preserve member media.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.hg_album_items') IS NOT NULL OR to_regclass('public.hg_anniversary') IS NOT NULL OR
    to_regclass('public.commander_home_members') IS NULL OR EXISTS(SELECT 1 FROM pg_proc WHERE proname IN
    ('hg_album','hg_album_access_changed','hg_album_group_changed')) THEN RAISE EXCEPTION 'Album prerequisite drift'; END IF;
END $pre$;
CREATE TABLE public.hg_album_items (
 id uuid PRIMARY KEY,
 group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 author uuid NOT NULL REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 uploader uuid NOT NULL,
 album text NOT NULL CHECK(length(album) BETWEEN 1 AND 60),
 caption text NOT NULL CHECK(length(caption) BETWEEN 1 AND 180),
 photo bytea NOT NULL CHECK(octet_length(photo) BETWEEN 4 AND 196608 AND
   substring(photo from 1 for 2)=decode('ffd8','hex') AND substring(photo from octet_length(photo)-1)=decode('ffd9','hex')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX hg_album_author ON public.hg_album_items(author);
CREATE INDEX hg_album_recent ON public.hg_album_items(group_id,created_at DESC);
CREATE TABLE public.hg_anniversary (
 member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE
);
ALTER TABLE public.hg_album_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_anniversary ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hg_album_items, public.hg_anniversary FROM PUBLIC,anon,authenticated,service_role;

-- The server independently verifies the bearer and normalizes JPEGs before
-- sending any upload. Only the trusted server can supply the actor UUID.
CREATE FUNCTION public.hg_album(p_group uuid,p_actor uuid,p_action text,p_data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 member uuid; staff boolean; zone text; item uuid:=(p_data->>'id')::uuid;
 image bytea; items jsonb; celebrations jsonb; title text:=trim(p_data->>'album'); summary text:=trim(p_data->>'caption');
BEGIN
 SELECT m.id,coalesce(g.owner_id=p_actor OR m.role='admin',false),coalesce(nullif(g.timezone,''),'America/Chicago')
 INTO member,staff,zone FROM public.commander_home_groups g JOIN public.commander_home_members m ON m.group_id=g.id
 WHERE g.id=p_group AND g.is_active AND m.user_id=p_actor AND m.status='approved' AND m.banned_at IS NULL
 FOR SHARE OF m;
 IF NOT FOUND THEN RAISE EXCEPTION 'MEMBERS_ONLY'; END IF;
 IF p_action='inspect' THEN RETURN jsonb_build_object('ok',true); END IF;
 IF p_action='read' THEN
   SELECT i.photo INTO image FROM public.hg_album_items i
    JOIN public.commander_home_members m ON m.id=i.author AND m.group_id=i.group_id AND m.user_id=i.uploader
    WHERE i.id=item AND i.group_id=p_group AND m.status='approved' AND m.banned_at IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'ITEM_UNAVAILABLE'; END IF;
   RETURN jsonb_build_object('ok',true,'jpeg',replace(encode(image,'base64'),E'\n',''));
 ELSIF p_action='upload' THEN
   IF p_data->'consent' IS DISTINCT FROM 'true'::jsonb OR item IS NULL
     OR coalesce(length(title),0) NOT BETWEEN 1 AND 60 OR coalesce(length(summary),0) NOT BETWEEN 1 AND 180
     OR coalesce(length(p_data->>'jpeg'),0) NOT BETWEEN 4 AND 262144 THEN RAISE EXCEPTION 'INVALID_UPLOAD'; END IF;
   image:=decode(p_data->>'jpeg','base64');
   -- Bound the per-group cap and retries under one group-level transaction lock.
   PERFORM pg_advisory_xact_lock(hashtextextended('hg_album:'||p_group::text,0));
   IF EXISTS(SELECT 1 FROM public.hg_album_items WHERE group_id=p_group AND author=member AND uploader=p_actor AND photo=image) THEN RETURN jsonb_build_object('ok',true); END IF;
   IF (SELECT count(*) FROM public.hg_album_items WHERE group_id=p_group)>=120 THEN RAISE EXCEPTION 'ALBUM_FULL'; END IF;
   INSERT INTO public.hg_album_items(id,group_id,author,uploader,album,caption,photo) VALUES(item,p_group,member,p_actor,title,summary,image);
 ELSIF p_action='remove' THEN
   DELETE FROM public.hg_album_items WHERE id=item AND group_id=p_group AND (author=member OR staff);
   IF NOT FOUND THEN RAISE EXCEPTION 'ITEM_UNAVAILABLE'; END IF;
 ELSIF p_action='anniversary' THEN
   IF p_data->'enabled'='true'::jsonb THEN
     INSERT INTO public.hg_anniversary(member_id) VALUES(member) ON CONFLICT DO NOTHING;
   ELSE
     DELETE FROM public.hg_anniversary WHERE member_id=member;
   END IF;
 ELSIF p_action='list' THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'album',i.album,'caption',i.caption,
     'author',public.fn_hg_caller_display_name(m.user_id),'created',i.created_at,'remove',staff OR i.author=member)
     ORDER BY i.created_at DESC,i.id),'[]'::jsonb)
    INTO items FROM public.hg_album_items i JOIN public.commander_home_members m ON m.id=i.author AND m.group_id=i.group_id AND m.user_id=i.uploader
    WHERE i.group_id=p_group AND m.status='approved' AND m.banned_at IS NULL;
   SELECT coalesce(jsonb_agg(jsonb_build_object('name',public.fn_hg_caller_display_name(m.user_id),
     'date',to_char(m.joined_at AT TIME ZONE zone,'MM-DD')) ORDER BY to_char(m.joined_at AT TIME ZONE zone,'MM-DD'),m.id),'[]'::jsonb)
   INTO celebrations FROM public.hg_anniversary a JOIN public.commander_home_members m ON m.id=a.member_id
   WHERE m.group_id=p_group AND m.status='approved' AND m.banned_at IS NULL AND m.joined_at IS NOT NULL;
   RETURN jsonb_build_object('ok',true,'photos',items,'anniversaries',celebrations,
     'share',EXISTS(SELECT 1 FROM public.hg_anniversary WHERE member_id=member));
 ELSE RAISE EXCEPTION 'UNKNOWN_ACTION'; END IF;
 PERFORM realtime.send('{}'::jsonb,'changed','hg-album-'||p_group::text,false);
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.hg_album(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hg_album(uuid,uuid,text,jsonb) TO service_role;

CREATE FUNCTION smarter_private.hg_album_access_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 IF OLD.status='approved' AND (TG_OP='DELETE' OR NEW.status IS DISTINCT FROM 'approved'
    OR NEW.banned_at IS NOT NULL OR OLD.user_id IS DISTINCT FROM NEW.user_id) THEN
   DELETE FROM public.hg_anniversary WHERE member_id=OLD.id;
   PERFORM realtime.send('{}'::jsonb,'changed','hg-album-'||OLD.group_id::text,false);
   PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||OLD.group_id::text,false);
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_album_access_changed() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_album_access_changed AFTER DELETE OR UPDATE OF status,banned_at,user_id ON public.commander_home_members
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_album_access_changed();
CREATE FUNCTION smarter_private.hg_album_group_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 PERFORM realtime.send('{}'::jsonb,'changed','hg-album-'||OLD.id::text,false);
 PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||OLD.id::text,false);
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_album_group_changed() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_album_group_changed AFTER DELETE OR UPDATE OF is_active ON public.commander_home_groups
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_album_group_changed();
DO $verify$
BEGIN
 IF has_table_privilege('authenticated','public.hg_album_items','select')
 OR has_function_privilege('anon','public.hg_album(uuid,uuid,text,jsonb)','execute')
 OR has_function_privilege('authenticated','public.hg_album(uuid,uuid,text,jsonb)','execute')
 OR NOT has_function_privilege('service_role','public.hg_album(uuid,uuid,text,jsonb)','execute')
 THEN RAISE EXCEPTION 'Album access drift'; END IF;
END $verify$;
COMMIT;
-- ROLLBACK: disable the entry point, keep private images and revocation triggers protected.
-- BEGIN;
-- REVOKE ALL ON FUNCTION public.hg_album(uuid,uuid,text,jsonb) FROM service_role;
-- COMMIT;
