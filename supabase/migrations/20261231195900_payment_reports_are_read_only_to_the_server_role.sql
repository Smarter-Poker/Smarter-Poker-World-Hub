-- Completes 20261231193028. Default privileges gave service_role every right on
-- the new table; it reads it only. The functions of 20261231194028 write it.
BEGIN;
SET LOCAL lock_timeout='3s';
REVOKE ALL ON public.accounting_payment_reports FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.accounting_payment_reports TO service_role;
DO $$ BEGIN
 IF has_table_privilege('service_role','public.accounting_payment_reports','INSERT,UPDATE,DELETE,TRUNCATE') OR NOT has_table_privilege('service_role','public.accounting_payment_reports','SELECT')
 THEN RAISE EXCEPTION 'accounting_payment_reports access is wrong'; END IF;
END $$;
COMMIT;
