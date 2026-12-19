-- Tighten explicit service_role privilege boundary on public.meta_compliance_callbacks.
-- Follow-up to 20261218235500_meta_compliance_callbacks.sql (never edit an already-applied migration).

REVOKE ALL ON TABLE public.meta_compliance_callbacks FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.meta_compliance_callbacks TO service_role;
