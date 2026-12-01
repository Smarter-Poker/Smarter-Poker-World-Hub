-- ============================================================================
-- trivia_one_valid_report_pulls_a_question
--
-- WHAT: eligibility policy 2. One valid player report takes a question out of every
--   mode at once (report_quarantine_threshold 3 -> 1). Every other policy term is
--   copied unchanged from policy 1.
--
-- WHY: owner direction 2026-12-01: when a player reports a question, take it out of play
--   straight away until it is reviewed, so a bad question never reaches a second player.
--   Under policy 1 a single valid report removed the question from paid pools only;
--   free modes kept serving it until three different players had reported it.
--   A report is "valid" only from an account older than 24 hours that was actually served
--   the question in its own session, and each reporter is limited to 10 reports a day and
--   25 open, so one account cannot empty a category. The quarantine is released with
--   trivia_release_question_quarantine_v1 after review.
--
-- HOW: trivia_submit_question_report_v2 reads the latest policy row
--   (ORDER BY policy_version DESC LIMIT 1); no function changes.
-- ============================================================================

DO $policy$
DECLARE
    p public.trivia_eligibility_policies%ROWTYPE;
BEGIN
    SELECT * INTO p FROM public.trivia_eligibility_policies ORDER BY policy_version DESC LIMIT 1;
    IF p.policy_version <> 1 OR p.report_quarantine_threshold <> 3 THEN
        RAISE EXCEPTION 'preflight: expected policy 1 with threshold 3, found % / %',
            p.policy_version, p.report_quarantine_threshold;
    END IF;
    p.policy_version := 2;
    p.report_quarantine_threshold := 1;
    p.provisional := false;
    p.decided_by := 'owner direction 2026-12-01 (Dan): one valid report takes a question out of play';
    p.decided_at := now();
    p.note := 'Copied from policy 1 except report_quarantine_threshold 3 -> 1. Validity (account older than 24 hours, served in its own session) and the 10-a-day / 25-open reporter limits are unchanged.';
    INSERT INTO public.trivia_eligibility_policies SELECT p.*;

    IF (SELECT report_quarantine_threshold FROM public.trivia_eligibility_policies
          ORDER BY policy_version DESC LIMIT 1) <> 1 THEN
        RAISE EXCEPTION 'postflight: the current policy threshold is not 1';
    END IF;
END
$policy$;
