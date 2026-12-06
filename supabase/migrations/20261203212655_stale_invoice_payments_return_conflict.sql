-- Tier 3. PostgREST 14 retries 40001 inside the server. An already paid
-- document or a stale expected balance remains stale with the same request.
-- Return HTTP 409 once so the creditor can refresh. Receipt replay is unchanged.
BEGIN;
DO $fix$
DECLARE
  writer regprocedure := 'public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)'::regprocedure;
  source text := pg_get_functiondef(writer);
BEGIN
  IF md5(source) <> '188a61f274e90e0034de548626019973' THEN
    RAISE EXCEPTION 'Unexpected external receipt writer predecessor';
  END IF;
  EXECUTE replace(source, $old$ERRCODE='40001'$old$, $new$ERRCODE='PT409'$new$);
  IF md5(pg_get_functiondef(writer)) <> '64f08f96eeb3aa4508e86442fefc7823' THEN
    RAISE EXCEPTION 'Unexpected external receipt conflict definition';
  END IF;
END $fix$;
COMMIT;
-- Rollback as a new migration.
/*
BEGIN;
DO $restore$
DECLARE
  writer regprocedure := 'public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)'::regprocedure;
  source text := pg_get_functiondef(writer);
BEGIN
  IF md5(source) <> '64f08f96eeb3aa4508e86442fefc7823' THEN
    RAISE EXCEPTION 'Unexpected receipt writer before rollback';
  END IF;
  EXECUTE replace(source, $old$ERRCODE='PT409'$old$, $new$ERRCODE='40001'$new$);
  IF md5(pg_get_functiondef(writer)) <> '188a61f274e90e0034de548626019973' THEN
    RAISE EXCEPTION 'Receipt writer rollback mismatch';
  END IF;
END $restore$;
COMMIT;
*/
