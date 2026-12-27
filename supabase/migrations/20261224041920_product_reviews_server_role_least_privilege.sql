-- ═══════════════════════════════════════════════════════════════════════
-- product_reviews_server_role_least_privilege
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (grants only, no table DDL)
-- AFFECTS:     privileges of service_role on public.product_reviews
-- IRREVERSIBLE: no.  ROLLBACK: GRANT ALL ON public.product_reviews TO service_role;
--
-- WHY:
--   product_reviews_storage granted service_role the four operations it needs
--   but never revoked the platform's default ALL first, so TRUNCATE, TRIGGER
--   and REFERENCES stayed. check-explicit-table-access refused the push for it.
--   Writes go through the two functions, which run as their owner, so the
--   server needs only to read, and to delete a member's own review.
-- ═══════════════════════════════════════════════════════════════════════

REVOKE ALL ON TABLE public.product_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.product_reviews TO service_role;

DO $$
BEGIN
  IF has_table_privilege('service_role', 'public.product_reviews', 'TRUNCATE')
     OR has_table_privilege('service_role', 'public.product_reviews', 'INSERT')
     OR has_table_privilege('service_role', 'public.product_reviews', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.product_reviews', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.product_reviews', 'DELETE')
     OR has_table_privilege('authenticated', 'public.product_reviews', 'SELECT')
  THEN RAISE EXCEPTION 'product_reviews privileges are not the ones intended'; END IF;
END $$;
