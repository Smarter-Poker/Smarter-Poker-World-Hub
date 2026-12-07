-- ============================================================================
-- trivia_daily_seat_ticket_issues_at_submit
-- ============================================================================
-- TIER: 2 (issuance timing; the spend path and money are unchanged)
-- AUTHOR: Claude (2026-12-06 audit, owner direction "harden each one")
--
-- A Daily score of 8+ earned its Nightly seat ticket only when the hourly
-- trivia-pool-guard next ran, so a player who scored at 7:30 PM could see no
-- free seat for that night's 8 PM Nightly. The ticket is now issued the moment
-- the qualifying Daily session is submitted, by a row trigger that fires only
-- for that case (WHEN clause: daily, submitted, 8+ correct). The hourly issue
-- stays as the backstop; both go through the same idempotent insert
-- (UNIQUE user_id, earned_day; at most one unused ticket).
--
-- The trigger can never break a Daily submit: its body catches every error and
-- leaves the backstop to issue the ticket.
-- ============================================================================

DO $new$
BEGIN
    IF to_regprocedure('public.trivia_nightly_seat_ticket_on_daily_submit()') IS NOT NULL THEN
        RAISE EXCEPTION 'trivia_nightly_seat_ticket_on_daily_submit already exists: read the installed body before replacing it';
    END IF;
END;
$new$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_seat_ticket_on_daily_submit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    BEGIN
        PERFORM public.trivia_nightly_seat_ticket_issue_v1((NEW.submitted_at AT TIME ZONE 'America/Chicago')::date);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'seat ticket issue at submit skipped (hourly backstop will issue): %', SQLERRM;
    END;
    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_nightly_seat_ticket_on_daily_submit() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trivia_sessions_daily_seat_ticket
    AFTER INSERT OR UPDATE OF submitted_at, correct_count ON public.trivia_sessions
    FOR EACH ROW
    WHEN (NEW.mode = 'daily' AND NEW.submitted_at IS NOT NULL AND NEW.correct_count >= 8)
    EXECUTE FUNCTION public.trivia_nightly_seat_ticket_on_daily_submit();

DO $assert$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trivia_sessions_daily_seat_ticket'
                    AND tgrelid = 'public.trivia_sessions'::regclass) THEN
        RAISE EXCEPTION 'post-apply assertion failed: trigger missing';
    END IF;
END;
$assert$;
