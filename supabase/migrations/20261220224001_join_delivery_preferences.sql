-- TIER: 2. One optional count distinguishes a daily issue from instant mail.
-- Nullable metadata only. Existing queue, idempotency keys and row ownership stay intact.
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $pre$ BEGIN
 IF to_regclass('public.club_join_email_receipts') IS NULL THEN
  RAISE EXCEPTION 'join mail receipts missing';
 END IF;
END $pre$;
ALTER TABLE public.club_join_email_receipts ADD COLUMN summary_count integer;
CREATE INDEX join_delivery_by_viewer ON public.club_join_deliveries(recipient_user_id,created_at DESC)
 WHERE state='queued';
DO $post$ BEGIN
 IF NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public'
  AND table_name='club_join_email_receipts' AND column_name='summary_count' AND data_type='integer') THEN
   RAISE EXCEPTION 'join summary count missing';
 END IF;
END $post$;
COMMIT;
-- Rollback after restoring the prior functions. Keep this nullable metadata
-- until the last queued summary has been accounted for.
-- BEGIN;
-- DROP INDEX public.join_delivery_by_viewer;
-- ALTER TABLE public.club_join_email_receipts DROP COLUMN summary_count;
-- COMMIT;
