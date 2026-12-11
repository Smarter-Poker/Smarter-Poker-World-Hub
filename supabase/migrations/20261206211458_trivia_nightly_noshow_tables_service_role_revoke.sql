-- Follow-up to trivia_nightly_noshow_safety_net: no role touches the two new
-- tables directly. Only the SECURITY DEFINER functions
-- trivia_tournament_record_play_attempt_v1 and trivia_nightly_noshow_review_v1
-- read and write them, so service_role needs no table privilege at all.
REVOKE ALL ON TABLE public.trivia_tournament_play_attempts FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.trivia_tournament_play_attempts_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.trivia_nightly_noshow_outcomes FROM PUBLIC, anon, authenticated, service_role;

DO $assert$
BEGIN
    IF has_table_privilege('service_role', 'public.trivia_tournament_play_attempts', 'SELECT')
       OR has_table_privilege('service_role', 'public.trivia_tournament_play_attempts', 'INSERT')
       OR has_table_privilege('service_role', 'public.trivia_nightly_noshow_outcomes', 'SELECT')
       OR has_table_privilege('service_role', 'public.trivia_nightly_noshow_outcomes', 'INSERT')
       OR has_table_privilege('anon', 'public.trivia_nightly_noshow_outcomes', 'SELECT')
       OR has_table_privilege('authenticated', 'public.trivia_tournament_play_attempts', 'SELECT') THEN
        RAISE EXCEPTION 'post-apply assertion failed: a client role can still reach a no-show table';
    END IF;
    IF NOT has_function_privilege('service_role', 'public.trivia_tournament_record_play_attempt_v1(uuid,uuid,text,text)', 'EXECUTE')
       OR NOT has_function_privilege('service_role', 'public.trivia_nightly_noshow_review_v1(integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply assertion failed: service_role must still execute both functions';
    END IF;
END;
$assert$;
