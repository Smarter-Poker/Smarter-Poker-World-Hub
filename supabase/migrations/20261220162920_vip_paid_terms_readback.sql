-- Tier 3. Server readback of VIP invoice evidence. PostgREST's service
-- catalog omits a table when all of the caller's privileges were revoked.
-- Only the existing SECURITY DEFINER settlement functions may write it.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
DO $pre$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.vip_paid_invoice_terms'::regclass)
    OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.vip_paid_invoice_terms'::regclass)
    OR EXISTS (
      SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
       WHERE c.oid = 'public.vip_paid_invoice_terms'::regclass AND a.grantee <> c.relowner) THEN
    RAISE EXCEPTION 'Unexpected VIP settlement evidence permissions';
  END IF;
END;
$pre$;
CREATE POLICY vip_paid_terms_browser_denied ON public.vip_paid_invoice_terms
  AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY vip_paid_terms_service_read ON public.vip_paid_invoice_terms
  FOR SELECT TO service_role USING (true);
GRANT SELECT ON TABLE public.vip_paid_invoice_terms TO service_role;
DO $post$
DECLARE
  v_terms regclass := 'public.vip_paid_invoice_terms'::regclass;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = v_terms)
    OR NOT has_table_privilege('service_role', v_terms, 'SELECT')
    OR EXISTS (
      SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
       WHERE c.oid = v_terms AND a.grantee <> c.relowner
         AND (a.grantee <> 'service_role'::regrole OR a.privilege_type <> 'SELECT' OR a.is_grantable))
    OR EXISTS (
      SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) AS r(role_name)
       WHERE has_table_privilege(role_name,v_terms,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          OR has_any_column_privilege(role_name,v_terms,'INSERT,UPDATE,REFERENCES')
          OR (role_name <> 'service_role' AND has_any_column_privilege(role_name,v_terms,'SELECT'))) THEN
    RAISE EXCEPTION 'Invalid VIP settlement evidence permissions';
  END IF;
END;
$post$;
COMMIT;

-- ROLLBACK: retain records and the original function-only access boundary.
-- BEGIN;
-- SET LOCAL lock_timeout = '2s';
-- REVOKE SELECT ON TABLE public.vip_paid_invoice_terms FROM service_role;
-- DROP POLICY vip_paid_terms_service_read ON public.vip_paid_invoice_terms;
-- DROP POLICY vip_paid_terms_browser_denied ON public.vip_paid_invoice_terms;
-- COMMIT;
