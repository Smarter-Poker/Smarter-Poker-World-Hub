-- Tier 2. Prepare the delivery ledger independently of the read model,
-- so no ledger DDL is mixed with reads of active game and roster tables.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.club_join_deliveries'::regclass)
 THEN RAISE EXCEPTION 'join ledger permissions changed'; END IF;
END $pre$;
ALTER TABLE public.club_join_deliveries ADD COLUMN welcome_sent_at timestamptz;
CREATE UNIQUE INDEX club_join_one_welcome ON public.club_join_deliveries(club_id,member_user_id,admission_id)
  WHERE welcome_sent_at IS NOT NULL;

DO $post$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_index WHERE indexrelid='public.club_join_one_welcome'::regclass
   AND indisvalid AND indisunique) THEN RAISE EXCEPTION 'missing welcome guarantee'; END IF;
END $post$;
COMMIT;
-- ROLLBACK only before receipt activation
-- BEGIN;
-- DROP INDEX public.club_join_one_welcome;
-- ALTER TABLE public.club_join_deliveries DROP COLUMN welcome_sent_at;
-- COMMIT;
