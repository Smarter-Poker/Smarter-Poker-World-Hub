-- Follow-up to trivia_second_daily_start_flagged: no role touches the flags table directly.
REVOKE ALL ON TABLE public.trivia_event_flags FROM PUBLIC, anon, authenticated, service_role;

DO $assert$
BEGIN
    IF has_table_privilege('service_role', 'public.trivia_event_flags', 'SELECT')
       OR has_table_privilege('anon', 'public.trivia_event_flags', 'SELECT')
       OR has_table_privilege('authenticated', 'public.trivia_event_flags', 'SELECT') THEN
        RAISE EXCEPTION 'post-apply assertion failed: a client role can still read trivia_event_flags';
    END IF;
    IF public.trivia_event_flag_enabled('second_daily_start') THEN
        RAISE EXCEPTION 'post-apply assertion failed: the flag must still be OFF';
    END IF;
END;
$assert$;