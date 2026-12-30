-- Tier 2, Codex. Changes only custom_avatar_gallery permissions.
BEGIN;
-- Only an owner needs their prompts, including deleted entries. Direct updates
-- cannot substitute a preview or silently re-use a deleted one. Keep the
-- existing soft-delete UI and the service_role management policy.
ALTER POLICY "Public read access" ON public.custom_avatar_gallery TO authenticated USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Public read access" ON public.custom_avatar_gallery RENAME TO "Read own avatar gallery";
REVOKE UPDATE, DELETE ON public.custom_avatar_gallery FROM PUBLIC, anon, authenticated;
GRANT UPDATE (is_deleted) ON public.custom_avatar_gallery TO authenticated;
ALTER POLICY "Users can update their own custom gallery" ON public.custom_avatar_gallery
  TO authenticated USING ((SELECT auth.uid()) = user_id AND NOT is_deleted
    AND NOT public.own_portrait_in_use(image_url))
  WITH CHECK ((SELECT auth.uid()) = user_id AND is_deleted);

DO $$
BEGIN
  IF has_column_privilege('authenticated','public.custom_avatar_gallery','image_url','update')
    OR NOT has_column_privilege('authenticated','public.custom_avatar_gallery','is_deleted','update')
    OR NOT has_function_privilege('authenticated','public.own_portrait_in_use(text)','execute')
    THEN RAISE EXCEPTION 'invalid avatar gallery grants'; END IF;
END $$;
COMMIT;
-- Rollback (retain privacy): GRANT UPDATE ON public.custom_avatar_gallery TO authenticated;
