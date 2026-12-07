-- ============================================================================
-- trivia_daily_digest_reports_the_matinee
-- ============================================================================
-- TIER: 2 (reporting only)   IRREVERSIBLE: no
-- AUTHOR: Claude (2026-12-06, with the second daily start going live)
--
-- fn_sp_digest_trivia picked "the" day's Nightly as the latest public event of
-- the day. With the 1:00 PM Matinee live that is still the 8 PM event, but only
-- by accident of ordering, and the Matinee was never reported at all. The
-- Nightly block now names the 20:00 event explicitly, and a 'matinee' block
-- reports the 13:00 event (entrants, real players, horses, paid out, champion
-- kind) whenever one exists that day.
-- ============================================================================

CREATE FUNCTION pg_temp.trivia_patch_fn(p_fn regprocedure, p_old text, p_new text)
 RETURNS void
 LANGUAGE plpgsql
AS $patch$
DECLARE
    v_def text := pg_catalog.pg_get_functiondef(p_fn);
    v_hits integer := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
BEGIN
    IF v_hits <> 1 THEN
        RAISE EXCEPTION 'patch of % expected its target once, found % time(s): %', p_fn, v_hits, left(p_old, 80);
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$patch$;

SELECT pg_temp.trivia_patch_fn('public.fn_sp_digest_trivia(date)'::regprocedure,
    $$WHERE n.schedule_kind = 'public_nightly' AND n.scheduled_local_date = p_day$$,
    $$WHERE n.schedule_kind = 'public_nightly' AND n.scheduled_local_date = p_day
       AND n.scheduled_local_time = time '20:00'$$);

SELECT pg_temp.trivia_patch_fn('public.fn_sp_digest_trivia(date)'::regprocedure,
    $$        'nightly', v_nightly,$$,
    $$        'nightly', v_nightly,
        'matinee', (SELECT jsonb_build_object(
                        'name', m.name, 'state', m.lifecycle_state, 'entry_fee', m.entry_fee,
                        'start_time', m.start_time, 'settled_at', m.settled_at,
                        'entrants', count(e.*) FILTER (WHERE e.entry_state = 'entered'),
                        'real_players', count(e.*) FILTER (WHERE e.entry_state = 'entered' AND e.participant_kind = 'human'),
                        'horses', count(e.*) FILTER (WHERE e.entry_state = 'entered' AND e.participant_kind = 'horse'),
                        'diamonds_paid_out', COALESCE(sum(e.final_payout), 0),
                        'paid_to_real_players', COALESCE(sum(e.final_payout) FILTER (WHERE e.participant_kind = 'human'), 0),
                        'champion_kind', (SELECT c.participant_kind FROM public.trivia_tournament_entrants c
                                           WHERE c.tournament_id = m.id AND c.final_rank = 1 LIMIT 1))
                      FROM public.trivia_tournaments m
                      LEFT JOIN public.trivia_tournament_entrants e ON e.tournament_id = m.id
                     WHERE m.schedule_kind = 'public_nightly' AND m.scheduled_local_date = p_day
                       AND m.scheduled_local_time = time '13:00'
                     GROUP BY m.id, m.name, m.lifecycle_state, m.entry_fee, m.start_time, m.settled_at),$$);

DO $assert$
BEGIN
    IF position('''matinee''' IN pg_get_functiondef('public.fn_sp_digest_trivia(date)'::regprocedure)) = 0
       OR position('n.scheduled_local_time = time ''20:00''' IN pg_get_functiondef('public.fn_sp_digest_trivia(date)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: digest matinee patch did not land';
    END IF;
END;
$assert$;
