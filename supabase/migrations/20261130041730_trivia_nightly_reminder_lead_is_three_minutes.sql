-- ============================================================================
-- trivia_nightly_reminder_lead_is_three_minutes
--
-- WHAT: trivia_nightly_reminder_status_v1 and trivia_nightly_reminder_toggle_v1
--   report reminderLeadMinutes = 3, the lead the dispatcher actually uses.
--
-- WHY: Owner direction 2026-11-29 moved the Nightly push to 3 minutes before
--   the start (trivia_dispatch_nightly_reminders_v1, migration
--   20261129211629). The two functions that tell the app when the reminder
--   arrives still said 15. The app's copy is right today because it does not
--   read the field, but any client that trusted the contract would tell players
--   the wrong time.
--
-- HOW: exact replacements on the live definitions (md5 pinned).
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $migrate$
DECLARE v_def text; v_sig text; v_n integer;
BEGIN
    IF md5(pg_get_functiondef('public.trivia_nightly_reminder_status_v1(uuid,uuid)'::regprocedure)) <> '43cb563a1e2d57a3a324f7c5c1600b9e'
       OR md5(pg_get_functiondef('public.trivia_nightly_reminder_toggle_v1(uuid,uuid,boolean,text)'::regprocedure)) <> '3eec600152f5e90b932e3b3f932513c7'
       OR md5(pg_get_functiondef('public.trivia_dispatch_nightly_reminders_v1(uuid,integer)'::regprocedure)) <> '6e252627df0509019338d0e0d2ffbf10' THEN
        RAISE EXCEPTION 'a nightly reminder function changed since this migration was written';
    END IF;
    -- The dispatcher's lead is the authority: at most 3 minutes.
    IF pg_get_functiondef('public.trivia_dispatch_nightly_reminders_v1(uuid,integer)'::regprocedure) !~ 'LEAST\(3, GREATEST\(1, COALESCE\(p_window_minutes, 3\)\)\)' THEN
        RAISE EXCEPTION 'the dispatcher lead is no longer 3 minutes';
    END IF;
    FOREACH v_sig IN ARRAY ARRAY['public.trivia_nightly_reminder_status_v1(uuid,uuid)',
                                 'public.trivia_nightly_reminder_toggle_v1(uuid,uuid,boolean,text)'] LOOP
        v_def := pg_get_functiondef(v_sig::regprocedure);
        v_n := (length(v_def) - length(replace(v_def, $o$'reminderLeadMinutes', 15$o$, ''))) / length($o$'reminderLeadMinutes', 15$o$);
        IF v_n < 1 THEN RAISE EXCEPTION '% reports no 15-minute lead to correct', v_sig; END IF;
        EXECUTE replace(v_def, $o$'reminderLeadMinutes', 15$o$, $n$'reminderLeadMinutes', 3$n$);
    END LOOP;
END
$migrate$;

DO $postflight$
BEGIN
    IF pg_get_functiondef('public.trivia_nightly_reminder_status_v1(uuid,uuid)'::regprocedure) ~ $r$'reminderLeadMinutes', 15$r$
       OR pg_get_functiondef('public.trivia_nightly_reminder_toggle_v1(uuid,uuid,boolean,text)'::regprocedure) ~ $r$'reminderLeadMinutes', 15$r$ THEN
        RAISE EXCEPTION 'a reminder function still reports a 15-minute lead';
    END IF;
END
$postflight$;

COMMIT;
