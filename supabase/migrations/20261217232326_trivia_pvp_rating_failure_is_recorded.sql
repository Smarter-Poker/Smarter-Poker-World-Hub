-- Trivia PvP: a rating that fails is recorded, never swallowed (ledger 185, 2026-12-17).
--
-- Why it broke: trivia_pvp__advance_match runs the rating after a match settles,
-- outside the money decision so a rating fault can never hold a payout. It
-- caught every rating error with WHEN OTHERS THEN NULL and ignored a
-- {"success": false} reply, so a match could stay unrated with no trace at all.
-- The audit found three unrated decided matches (a4053c10, 91fe9b26, bad880fe);
-- all three completed before the first rating event (2026-11-24 20:14:34 UTC),
-- so they are history from before ratings existed and are deliberately left
-- unrated: applying Elo now, on top of 21 later results, would rate them out of
-- order. Every decided match since the launch has its rating.
--
-- Fix: the rating still runs outside the settlement and still cannot block it,
-- but a failure (an error or a reply that is not success) writes a
-- 'rating_failed' system event with the reason, and the next advance of the
-- match retries it (the rating is deduplicated per match). The event type is
-- added to trivia_pvp_match_events' allowed list, and the log write has its own
-- guard: the rehearsal showed an unlisted event type raising inside the handler,
-- which would have rolled back the settlement it was reporting on.
DO $pre$
BEGIN
    IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint
         WHERE conrelid = 'public.trivia_pvp_match_events'::regclass AND conname = 'trivia_pvp_match_events_type_check')
       IS DISTINCT FROM 'CHECK ((event_type = ANY (ARRAY[''ticket_joined''::text, ''ticket_join_replayed''::text, ''ticket_join_adopted''::text, ''ticket_cancelled''::text, ''ticket_cancel_lost_race''::text, ''ticket_expired''::text, ''ticket_insufficient_funds''::text, ''ticket_revived''::text, ''match_created''::text, ''match_active''::text, ''horse_selected''::text, ''horse_unavailable''::text, ''match_create_failed''::text, ''horse_answer''::text, ''horse_submitted''::text, ''match_settled''::text, ''settlement_failed''::text, ''recovery_forced''::text])))' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_match_events_type_check is not the installed list this extends';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp__advance_match(uuid, timestamp with time zone)'::regprocedure))
       IS DISTINCT FROM 'd26a311b8f8d9d581f122d4647882c88' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__advance_match is not the installed body this edits';
    END IF;
END
$pre$;

ALTER TABLE public.trivia_pvp_match_events DROP CONSTRAINT trivia_pvp_match_events_type_check;
ALTER TABLE public.trivia_pvp_match_events ADD CONSTRAINT trivia_pvp_match_events_type_check CHECK (event_type = ANY (ARRAY[
    'ticket_joined', 'ticket_join_replayed', 'ticket_join_adopted', 'ticket_cancelled', 'ticket_cancel_lost_race',
    'ticket_expired', 'ticket_insufficient_funds', 'ticket_revived', 'match_created', 'match_active',
    'horse_selected', 'horse_unavailable', 'match_create_failed', 'horse_answer', 'horse_submitted',
    'match_settled', 'settlement_failed', 'recovery_forced', 'rating_failed']));

DO $mig$
DECLARE d text; n text;
BEGIN
    d := pg_get_functiondef('public.trivia_pvp__advance_match(uuid, timestamp with time zone)'::regprocedure);
    n := replace(d,
           E'        BEGIN\n'
        || E'            PERFORM public.trivia_pvp_update_rating_v1(p_match_id);\n'
        || E'        EXCEPTION WHEN OTHERS THEN\n'
        || E'            NULL;\n'
        || E'        END;\n',
           E'        -- The rating never blocks the settlement, and a failure is never silent\n'
        || E'        -- (ledger 185): it is logged, and the next advance retries it.\n'
        || E'        DECLARE\n'
        || E'            v_rating jsonb;\n'
        || E'        BEGIN\n'
        || E'            v_rating := public.trivia_pvp_update_rating_v1(p_match_id);\n'
        || E'            IF COALESCE((v_rating ->> ''success'')::boolean, false) IS NOT TRUE THEN\n'
        || E'                PERFORM public.trivia_pvp__log(p_match_id, NULL, NULL, ''system'', ''rating_failed'',\n'
        || E'                    jsonb_build_object(''result'', left(COALESCE(v_rating::text, ''null''), 300)),\n'
        || E'                    COALESCE(p_now, clock_timestamp()));\n'
        || E'            END IF;\n'
        || E'        EXCEPTION WHEN OTHERS THEN\n'
        || E'            GET STACKED DIAGNOSTICS v_sqlstate = RETURNED_SQLSTATE, v_message = MESSAGE_TEXT;\n'
        || E'            BEGIN\n'
        || E'                PERFORM public.trivia_pvp__log(p_match_id, NULL, NULL, ''system'', ''rating_failed'',\n'
        || E'                    jsonb_build_object(''sqlstate'', v_sqlstate, ''message'', left(v_message, 300)),\n'
        || E'                    COALESCE(p_now, clock_timestamp()));\n'
        || E'            EXCEPTION WHEN OTHERS THEN\n'
        || E'                RAISE WARNING ''trivia pvp rating failed for match % and could not be logged: %'', p_match_id, v_message;\n'
        || E'            END;\n'
        || E'        END;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: rating block'; END IF;
    EXECUTE n;
END
$mig$;

-- Post-check: the installed body and event list are exactly the rehearsed ones.
DO $post$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp__advance_match(uuid, timestamp with time zone)'::regprocedure))
       IS DISTINCT FROM 'd3c16bcf63f3cd8b6246d75d0fe2da26' THEN
        RAISE EXCEPTION 'post-check failed: trivia_pvp__advance_match is not the rehearsed body';
    END IF;
    IF md5(pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conrelid = 'public.trivia_pvp_match_events'::regclass
                                   AND conname = 'trivia_pvp_match_events_type_check')))
       IS DISTINCT FROM 'd22094b89fd9a2faf471a43d9f4e4fb5' THEN
        RAISE EXCEPTION 'post-check failed: trivia_pvp_match_events_type_check is not the rehearsed list';
    END IF;
END
$post$;
