-- 20261228210600_notice_board_admins_hear_every_post.sql
-- TIER: 2   AFFECTS: the Notice Board table (one trigger)
-- IRREVERSIBLE: no (DROP TRIGGER notice_tell_admins)
--
-- WHY (Dan, 2026-12-28): "admin's get 100% of notifications". Attaches
-- fn_notice_tell_admins (20261228210500), so a notice, a poll, a scheduled
-- notice going out and a payout sent to the board, by hand or by the overdue
-- job, all reach the club's admins. On its own so the lock is one short one.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $pin$
BEGIN
 IF to_regprocedure('public.fn_notice_tell_admins()') IS NULL THEN
  RAISE EXCEPTION 'Install 20261228210500 first';
 END IF;
END $pin$;

CREATE TRIGGER notice_tell_admins AFTER INSERT OR UPDATE OF mentions_dispatched_at ON public.club_notice_board
 FOR EACH ROW EXECUTE FUNCTION public.fn_notice_tell_admins();
COMMIT;
