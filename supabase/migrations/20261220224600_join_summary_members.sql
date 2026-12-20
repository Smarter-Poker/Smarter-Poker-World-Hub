-- Tier 2. Keep the IDs that must qualify independently before a digest.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public'
   AND table_name='club_join_email_receipts' AND column_name='summary_count')
 THEN RAISE EXCEPTION 'missing summary count'; END IF;
END $pre$;
ALTER TABLE public.club_join_email_receipts ADD COLUMN notice_ids uuid[];
DO $post$ BEGIN
 IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public'
   AND table_name='club_join_email_receipts' AND column_name='notice_ids' AND udt_name='_uuid')
 THEN RAISE EXCEPTION 'missing summary members'; END IF;
END $post$;
COMMIT;
-- ROLLBACK after restoring prior mail functions
-- BEGIN;
-- ALTER TABLE public.club_join_email_receipts DROP COLUMN notice_ids;
-- COMMIT;
