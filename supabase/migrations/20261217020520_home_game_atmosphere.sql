-- TIER: 3. AUTHOR: Home Games. AFFECTS: public.hg_listing(uuid,jsonb).
-- IRREVERSIBLE: no. Permit explicit host-selected amenities and play styles.
-- Invite preference is descriptive only. Preserve approval, publication and revision guards.
BEGIN;
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_listing(uuid,jsonb)'::regprocedure))
   IS DISTINCT FROM '403bd512e5ee4929e74cca5729f56573' THEN RAISE EXCEPTION 'hg_listing changed'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.hg_listing(p_group_id uuid, p_changes jsonb DEFAULT NULL) RETURNS jsonb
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
   IF NOT amenities <@ ARRAY['parking','food','drinks','accessible','smoke_free','dealer','beginners','byob','pets','shuffler','tvs','social','competitive','experienced','dealer_choice','mixed','invite']
   THEN RAISE EXCEPTION 'INVALID_AMENITY'; END IF;
   IF 'invite'=ANY(amenities) AND p_changes->'accepting'='true'::jsonb
   THEN RAISE EXCEPTION 'CONFLICTING_INVITE'; END IF;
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
 OR position('CONFLICTING_INVITE' in pg_get_functiondef('public.hg_listing(uuid,jsonb)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Listing atmosphere installation failed'; END IF;
END $post$;
COMMIT;
-- ROLLBACK (no saved choices removed)
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.hg_listing(p_group_id uuid, p_changes jsonb DEFAULT NULL) RETURNS jsonb
-- LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
-- DECLARE
--  caller uuid:=auth.uid(); g public.commander_home_groups%ROWTYPE; page public.social_pages%ROWTYPE;
--  details jsonb; revision text; amenities text[]; wants_listing boolean; fresh boolean;
-- BEGIN
--  IF caller IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
--  SELECT * INTO g FROM public.commander_home_groups
--   WHERE id=p_group_id AND owner_id=caller AND is_active IS TRUE FOR SHARE;
--  IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
--  SELECT * INTO STRICT page FROM public.social_pages
--   WHERE linked_entity_type='home_group' AND linked_entity_id=g.id::text AND owner_id=caller FOR UPDATE;
--  details:=coalesce(page.metadata->'home_listing','{}'::jsonb);
--  revision:=coalesce(details->>'revision','initial');
--  IF p_changes IS NOT NULL THEN
--    IF p_changes->>'revision' IS DISTINCT FROM revision THEN RAISE EXCEPTION 'LISTING_CHANGED'; END IF;
--    IF jsonb_typeof(p_changes->'listed') IS DISTINCT FROM 'boolean'
--       OR jsonb_typeof(p_changes->'accepting') IS DISTINCT FROM 'boolean'
--       OR jsonb_typeof(p_changes->'amenities') IS DISTINCT FROM 'array'
--       OR length(p_changes::text)>1024 THEN RAISE EXCEPTION 'INVALID_LISTING'; END IF;
--    wants_listing:=(p_changes->>'listed')::boolean;
--    IF wants_listing AND g.is_private IS NOT FALSE THEN RAISE EXCEPTION 'PRIVATE_GROUP'; END IF;
--    amenities:=ARRAY(SELECT DISTINCT value FROM jsonb_array_elements_text(p_changes->'amenities') ORDER BY value);
--    IF NOT amenities <@ ARRAY['parking','food','drinks','accessible','smoke_free','dealer','beginners']
--    THEN RAISE EXCEPTION 'INVALID_AMENITY'; END IF;
--    details:=jsonb_build_object('revision',gen_random_uuid(),'paused',NOT wants_listing,
--      'accepting',p_changes->'accepting','amenities',amenities,'confirmed_at',now());
--    UPDATE public.social_pages SET is_public=wants_listing,updated_at=now(),
--      metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('home_listing',details)
--      WHERE id=page.id AND owner_id=caller RETURNING * INTO STRICT page;
--  END IF;
--  fresh:=coalesce(greatest(g.created_at,g.last_activity_at)>=now()-interval '45 days'
--          OR g.visibility_override_until>now(),false);
--  RETURN jsonb_build_object('revision',coalesce(details->>'revision','initial'),
--    'listed',g.is_private IS FALSE AND page.is_public IS TRUE,'private',g.is_private IS NOT FALSE,
--    'fresh',fresh,'verified',page.is_verified IS TRUE,'slug',page.slug,
--    'accepting',coalesce(details->'accepting','false'::jsonb),
--    'amenities',coalesce(details->'amenities','[]'::jsonb),'confirmedAt',details->'confirmed_at');
-- END $$;
-- REVOKE ALL ON FUNCTION public.hg_listing(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- GRANT EXECUTE ON FUNCTION public.hg_listing(uuid,jsonb) TO authenticated;
-- COMMIT;
