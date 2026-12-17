-- TIER: 3. AUTHOR: Home Games. AFFECTS: public.social_pages, Home Game owner settings.
-- IRREVERSIBLE: no. Group sync currently re-lists unlisted pages after any group
-- change. Keep an explicit pause across sync without touching admission or the
-- private-group flag. Only the canonical owner can publish a public group.
BEGIN;
DO $pre$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
   AND proname IN ('hg_listing','hg_keep_listing_paused'))
 OR EXISTS(SELECT 1 FROM public.social_pages WHERE linked_entity_type='home_group' AND metadata ? 'home_listing')
 OR to_regclass('public.commander_home_groups') IS NULL
 THEN RAISE EXCEPTION 'Home listing precondition failed'; END IF;
END $pre$;

CREATE FUNCTION public.hg_keep_listing_paused() RETURNS trigger
LANGUAGE plpgsql SET search_path=public,extensions AS $$
BEGIN
 IF NEW.metadata #>> '{home_listing,paused}' = 'true' THEN NEW.is_public:=false; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hg_keep_listing_paused() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER trg_hg_keep_listing_paused BEFORE UPDATE OF is_public,metadata ON public.social_pages
FOR EACH ROW WHEN (NEW.linked_entity_type='home_group' AND NEW.is_public IS TRUE)
EXECUTE FUNCTION public.hg_keep_listing_paused();

CREATE FUNCTION public.hg_listing(p_group_id uuid, p_changes jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 caller uuid:=auth.uid(); g public.commander_home_groups%ROWTYPE; page public.social_pages%ROWTYPE;
 details jsonb; revision text; amenities text[]; wants_listing boolean; fresh boolean;
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT * INTO g FROM public.commander_home_groups
  WHERE id=p_group_id AND owner_id=caller AND is_active IS TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 SELECT * INTO STRICT page FROM public.social_pages
  WHERE linked_entity_type='home_group' AND linked_entity_id=g.id::text AND owner_id=caller FOR UPDATE;
 details:=coalesce(page.metadata->'home_listing','{}'::jsonb);
 revision:=coalesce(details->>'revision','initial');
 IF p_changes IS NOT NULL THEN
   IF p_changes->>'revision' IS DISTINCT FROM revision THEN RAISE EXCEPTION 'LISTING_CHANGED'; END IF;
   IF jsonb_typeof(p_changes->'listed') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(p_changes->'accepting') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(p_changes->'amenities') IS DISTINCT FROM 'array'
      OR length(p_changes::text)>1024 THEN RAISE EXCEPTION 'INVALID_LISTING'; END IF;
   wants_listing:=(p_changes->>'listed')::boolean;
   IF wants_listing AND g.is_private IS NOT FALSE THEN RAISE EXCEPTION 'PRIVATE_GROUP'; END IF;
   amenities:=ARRAY(SELECT DISTINCT value FROM jsonb_array_elements_text(p_changes->'amenities') ORDER BY value);
   IF NOT amenities <@ ARRAY['parking','food','drinks','accessible','smoke_free','dealer','beginners']
   THEN RAISE EXCEPTION 'INVALID_AMENITY'; END IF;
   details:=jsonb_build_object('revision',gen_random_uuid(),'paused',NOT wants_listing,
     'accepting',p_changes->'accepting','amenities',amenities,'confirmed_at',now());
   UPDATE public.social_pages SET is_public=wants_listing,updated_at=now(),
     metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('home_listing',details)
     WHERE id=page.id AND owner_id=caller RETURNING * INTO STRICT page;
 END IF;
 fresh:=coalesce(greatest(g.created_at,g.last_activity_at)>=now()-interval '45 days'
         OR g.visibility_override_until>now(),false);
 RETURN jsonb_build_object('revision',coalesce(details->>'revision','initial'),
   'listed',g.is_private IS FALSE AND page.is_public IS TRUE,'private',g.is_private IS NOT FALSE,
   'fresh',fresh,'verified',page.is_verified IS TRUE,'slug',page.slug,
   'accepting',coalesce(details->'accepting','false'::jsonb),
   'amenities',coalesce(details->'amenities','[]'::jsonb),'confirmedAt',details->'confirmed_at');
END $$;
REVOKE ALL ON FUNCTION public.hg_listing(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hg_listing(uuid,jsonb) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_listing(uuid,jsonb)','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.hg_listing(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.hg_keep_listing_paused()','EXECUTE')
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.social_pages'::regclass
      AND tgname='trg_hg_keep_listing_paused' AND tgenabled='O')
 THEN RAISE EXCEPTION 'Home listing installation failed'; END IF;
END $post$;
COMMIT;
-- ROLLBACK: keep any existing unlisted pages private.
-- BEGIN;
-- DROP TRIGGER trg_hg_keep_listing_paused ON public.social_pages;
-- DROP FUNCTION public.hg_keep_listing_paused();
-- DROP FUNCTION public.hg_listing(uuid,jsonb);
-- COMMIT;
