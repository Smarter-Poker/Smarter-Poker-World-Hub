-- 20261203013843_agent_weekly_statement_ledger_grants.sql
-- TIER 3: least privilege on the two weekly statement ledgers. New public
-- relations inherit default grants that give service_role every privilege;
-- the statement API only reads them (the delivery job writes as the function
-- owner), so service_role keeps SELECT and nothing else. No other relation
-- is touched.
BEGIN;

DO $$ BEGIN
 IF to_regclass('public.agent_weekly_statement_deliveries') IS NULL OR to_regclass('public.agent_weekly_statement_runs') IS NULL
 THEN RAISE EXCEPTION 'Agent weekly statement ledger (20261203005628) missing'; END IF;
END $$;

REVOKE ALL ON public.agent_weekly_statement_deliveries FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON public.agent_weekly_statement_runs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.agent_weekly_statement_deliveries TO service_role;
GRANT SELECT ON public.agent_weekly_statement_runs TO service_role;

DO $$ BEGIN
 IF has_table_privilege('service_role','public.agent_weekly_statement_deliveries','INSERT')
 OR has_table_privilege('service_role','public.agent_weekly_statement_deliveries','UPDATE')
 OR has_table_privilege('service_role','public.agent_weekly_statement_deliveries','DELETE')
 OR has_table_privilege('service_role','public.agent_weekly_statement_runs','INSERT')
 OR has_table_privilege('service_role','public.agent_weekly_statement_runs','DELETE')
 OR NOT has_table_privilege('service_role','public.agent_weekly_statement_deliveries','SELECT')
 OR NOT has_table_privilege('service_role','public.agent_weekly_statement_runs','SELECT')
 OR has_table_privilege('authenticated','public.agent_weekly_statement_deliveries','SELECT')
 OR has_table_privilege('anon','public.agent_weekly_statement_runs','SELECT')
 THEN RAISE EXCEPTION 'Agent weekly statement ledger grants assertion failed'; END IF;
END $$;

COMMIT;
-- ROLLBACK (restores the inherited default grants):
-- BEGIN;
-- GRANT ALL ON public.agent_weekly_statement_deliveries TO service_role;
-- GRANT ALL ON public.agent_weekly_statement_runs TO service_role;
-- COMMIT;
