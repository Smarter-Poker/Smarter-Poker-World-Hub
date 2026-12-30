-- Tier 2, Codex, reversible. Previously gallery insert, active avatar and social
-- profile writes could partially succeed. Accept a verified first-party preview
-- once under a per-player lock, keeping the social photograph untouched.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.custom_avatar_gallery') IS NULL OR to_regclass('storage.objects') IS NULL
    OR to_regclass('public.profiles') IS NULL OR to_regclass('public.user_avatars') IS NULL THEN
    RAISE EXCEPTION 'missing avatar relation';
  END IF;
END $$;

-- Only an owner needs their prompts, including deleted entries. Direct updates
-- cannot substitute a preview or silently re-use a deleted one. Keep the
-- existing soft-delete UI and the service_role management policy.
ALTER POLICY "Public read access" ON public.custom_avatar_gallery TO authenticated USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Public read access" ON public.custom_avatar_gallery RENAME TO "Read own avatar gallery";
REVOKE UPDATE, DELETE ON public.custom_avatar_gallery FROM PUBLIC, anon, authenticated;
GRANT UPDATE (is_deleted) ON public.custom_avatar_gallery TO authenticated;
ALTER POLICY "Users can update their own custom gallery" ON public.custom_avatar_gallery
  TO authenticated USING ((SELECT auth.uid()) = user_id AND NOT is_deleted
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = custom_avatar_gallery.user_id
      AND custom_avatar_gallery.image_url IN (p.arena_avatar_url,p.avatar_url))
    AND NOT EXISTS (SELECT 1 FROM public.user_avatars a WHERE a.user_id = custom_avatar_gallery.user_id
      AND a.is_active AND a.custom_image_url = custom_avatar_gallery.image_url))
  WITH CHECK ((SELECT auth.uid()) = user_id AND is_deleted);

-- The server verifies the JWT and custom_avatar access. No browser grants.
CREATE FUNCTION public.accept_generated_poker_avatar(p_user_id uuid, p_preview_id uuid, p_prompt text, p_is_vip boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, extensions AS $$
DECLARE
  object_path text := 'generated/' || p_user_id || '_' || replace(p_preview_id::text, '-', '') || '.png';
  portrait text := 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/custom-avatars/' || object_path;
  current_url text;
  saved public.custom_avatar_gallery%ROWTYPE;
BEGIN
  IF portrait IS NULL OR p_is_vip IS NULL OR coalesce(length(trim(p_prompt)),0) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'invalid preview';
  END IF;
  SELECT arena_avatar_url INTO STRICT current_url FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'custom-avatars'
    AND name = object_path AND owner_id IS NULL AND metadata->>'mimetype' = 'image/png') THEN
    RAISE EXCEPTION 'preview unavailable';
  END IF;
  SELECT * INTO saved FROM public.custom_avatar_gallery
    WHERE user_id = p_user_id AND image_url = portrait FOR UPDATE;
  IF FOUND THEN
    -- A lost acknowledgement can be replayed. Never re-equip over a newer choice.
    IF saved.is_deleted IS NOT FALSE OR current_url IS DISTINCT FROM portrait OR NOT EXISTS (
      SELECT 1 FROM public.user_avatars WHERE user_id = p_user_id AND is_active AND custom_image_url = portrait
    ) THEN RETURN jsonb_build_object('status', 'changed'); END IF;
  ELSE
    IF (SELECT count(*) FROM public.custom_avatar_gallery
        WHERE user_id = p_user_id AND (NOT p_is_vip OR NOT is_deleted))
        >= (CASE WHEN p_is_vip THEN 5 ELSE 1 END) THEN
      RETURN jsonb_build_object('status', 'full');
    END IF;
    INSERT INTO public.custom_avatar_gallery (user_id, image_url, prompt)
      VALUES (p_user_id, portrait, trim(p_prompt)) RETURNING * INTO STRICT saved;
    INSERT INTO public.user_avatars (user_id, avatar_type, custom_image_url, custom_prompt, generation_timestamp, is_active, updated_at)
      VALUES (p_user_id, 'custom', portrait, saved.prompt, now(), true, now())
      ON CONFLICT (user_id) DO UPDATE SET avatar_type = 'custom', preset_avatar_id = NULL,
        custom_image_url = excluded.custom_image_url, custom_prompt = excluded.custom_prompt,
        generation_timestamp = now(), is_active = true, updated_at = now()
      RETURNING custom_image_url INTO STRICT current_url;
    IF current_url IS DISTINCT FROM portrait THEN RAISE EXCEPTION 'active portrait mismatch'; END IF;
    UPDATE public.profiles SET arena_avatar_url = portrait WHERE id = p_user_id
      RETURNING arena_avatar_url INTO STRICT current_url;
    IF current_url IS DISTINCT FROM portrait THEN RAISE EXCEPTION 'poker portrait mismatch'; END IF;
  END IF;
  RETURN jsonb_build_object('status','saved','id',saved.id,'image_url',saved.image_url,'prompt',saved.prompt);
END $$;
REVOKE ALL ON FUNCTION public.accept_generated_poker_avatar(uuid,uuid,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_generated_poker_avatar(uuid,uuid,text,boolean) TO service_role;
DO $$
DECLARE fn regprocedure := 'public.accept_generated_poker_avatar(uuid,uuid,text,boolean)'::regprocedure;
BEGIN
  IF has_column_privilege('authenticated','public.custom_avatar_gallery','image_url','update')
    OR NOT has_column_privilege('authenticated','public.custom_avatar_gallery','is_deleted','update')
    OR has_function_privilege('anon',fn,'execute') OR has_function_privilege('authenticated',fn,'execute')
    OR NOT has_function_privilege('service_role',fn,'execute') THEN RAISE EXCEPTION 'invalid avatar grants'; END IF;
END $$;
COMMIT;
-- Rollback after removing the caller (retain prompt privacy):
-- GRANT UPDATE ON public.custom_avatar_gallery TO authenticated;
-- DROP FUNCTION public.accept_generated_poker_avatar(uuid,uuid,text,boolean);
