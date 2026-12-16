-- TIER: 2. AUTHOR: Home Games. AFFECTS: grants. IRREVERSIBLE: no.
-- No API client or background task needs direct access to member consent.
-- Only the checked function and membership trigger run as the owning role.
BEGIN;
DO $pre$
BEGIN
 IF to_regprocedure('public.hg_personal_text(uuid,text,uuid,text)') IS NULL OR
    to_regclass('public.home_host_text_permissions') IS NULL
 THEN RAISE EXCEPTION 'pre-flight failed: consent functions missing'; END IF;
END $pre$;
REVOKE ALL ON TABLE public.home_host_text_permissions FROM service_role;
DO $post$
BEGIN
 IF has_table_privilege('service_role','public.home_host_text_permissions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 THEN RAISE EXCEPTION 'post-apply assertion failed: direct service privileges'; END IF;
END $post$;
COMMIT;
-- ROLLBACK (only if direct service access becomes required)
-- BEGIN;
-- GRANT ALL ON TABLE public.home_host_text_permissions TO service_role;
-- COMMIT;
