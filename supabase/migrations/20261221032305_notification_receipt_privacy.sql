-- Tier 2 | Codex | notification receipt privacy.
-- These internal ledgers have no direct grants and RLS already defaults
-- to deny. A restrictive policy keeps future permissive policies from
-- exposing receipt identifiers or player timing to client roles.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
DECLARE ledger regclass;
BEGIN
 FOREACH ledger IN ARRAY ARRAY['public.notification_event_receipts'::regclass,
    'public.notification_attention_slots'::regclass,'public.inbox_delivery_checks'::regclass] LOOP
   IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=ledger) OR
      EXISTS (SELECT FROM pg_policy WHERE polrelid=ledger) THEN
     RAISE EXCEPTION 'Changed notification receipt policies';
   END IF;
 END LOOP;
END $pre$;
CREATE POLICY internal_receipts_only ON public.notification_event_receipts AS RESTRICTIVE
 FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_receipts_only ON public.notification_attention_slots AS RESTRICTIVE
 FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY internal_receipts_only ON public.inbox_delivery_checks AS RESTRICTIVE
 FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
DO $post$
BEGIN
 IF (SELECT count(*) FROM pg_policy WHERE NOT polpermissive AND polname='internal_receipts_only'
   AND polrelid IN ('public.notification_event_receipts'::regclass,
    'public.notification_attention_slots'::regclass,'public.inbox_delivery_checks'::regclass))<>3
 THEN RAISE EXCEPTION 'Missing notification privacy policy'; END IF;
END $post$;
COMMIT;
-- ROLLBACK as a new migration. Original deny-by-default and revoked grants remain.
-- BEGIN;
-- DROP POLICY internal_receipts_only ON public.inbox_delivery_checks;
-- DROP POLICY internal_receipts_only ON public.notification_attention_slots;
-- DROP POLICY internal_receipts_only ON public.notification_event_receipts;
-- COMMIT;
