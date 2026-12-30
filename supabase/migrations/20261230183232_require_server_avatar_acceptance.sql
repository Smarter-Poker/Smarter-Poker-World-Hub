-- Tier 2, Codex. Apply after the client switches from direct inserts to
-- /api/avatar/accept. An unverified URL must never bypass cutout validation
-- or the service slot lock. The owner may still soft-delete their portraits.
BEGIN;
REVOKE INSERT ON public.custom_avatar_gallery FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF has_table_privilege('authenticated','public.custom_avatar_gallery','insert')
     OR has_table_privilege('anon','public.custom_avatar_gallery','insert')
     OR NOT has_table_privilege('service_role','public.custom_avatar_gallery','insert')
     OR NOT has_function_privilege('service_role','public.accept_generated_poker_avatar(uuid,uuid,text,boolean)','execute')
     THEN RAISE EXCEPTION 'unexpected avatar acceptance permissions'; END IF;
END $$;
COMMIT;
-- Rollback: GRANT INSERT ON public.custom_avatar_gallery TO authenticated;
