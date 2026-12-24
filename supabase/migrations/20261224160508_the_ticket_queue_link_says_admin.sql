-- ═══════════════════════════════════════════════════════════════════════
-- 20261224160508_the_ticket_queue_link_says_admin.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (one function body, twelve message rows; no table DDL)
-- AFFECTS:     public.fn_route_bug_report_to_owner(text, uuid),
--              public.social_messages rows written by it
-- IRREVERSIBLE: no.  ROLLBACK: run the same two statements with the two
--              addresses swapped. /horses redirects to /admin either way.
--
-- WHY:
--   Owner, 2026-12-24: "no link anywhere inside of smarter.poker should ever
--   say horses ... If this is for the admin page, change horses to Admin".
--   The Help Ticket message this function writes into the owner's Messenger
--   read "Open Ticket Queue: https://smarter.poker/horses?tab=players". The
--   staff console now lives at /admin (the old address redirects).
--
-- HOW:
--   - Re-creates the function from its installed definition with that one
--     address changed, so nothing else in it can drift from what is running.
--   - Rewrites the same address in the Help Ticket messages already delivered.
-- ═══════════════════════════════════════════════════════════════════════

-- INSTALLED:   2026-12-24 16:05 UTC through the Supabase migration endpoint (owner-approved);
--              this file records the installed statement. Do not replay it.

DO $migration$
DECLARE
  c_old CONSTANT text := 'Open Ticket Queue: https://smarter.poker/horses?tab=players';
  c_new CONSTANT text := 'Open Ticket Queue: https://smarter.poker/admin?tab=players';
  v_def text;
BEGIN
  v_def := pg_get_functiondef('public.fn_route_bug_report_to_owner(text,uuid)'::regprocedure);
  IF position(c_new in v_def) = 0 THEN
    IF position(c_old in v_def) = 0 THEN
      RAISE EXCEPTION 'pre-flight failed: the ticket queue link is not where this migration expects it';
    END IF;
    EXECUTE replace(v_def, c_old, c_new);
  END IF;

  UPDATE public.social_messages
     SET content = replace(content, c_old, c_new)
   WHERE media_metadata->>'kind' = 'bug_report'
     AND content LIKE '%' || c_old || '%';

  v_def := pg_get_functiondef('public.fn_route_bug_report_to_owner(text,uuid)'::regprocedure);
  IF position('smarter.poker/horses' in v_def) > 0 OR position(c_new in v_def) = 0 THEN
    RAISE EXCEPTION 'the ticket queue link was not changed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.social_messages
              WHERE media_metadata->>'kind' = 'bug_report'
                AND content LIKE '%smarter.poker/horses%') THEN
    RAISE EXCEPTION 'a delivered Help Ticket message still carries the old address';
  END IF;
END
$migration$;
