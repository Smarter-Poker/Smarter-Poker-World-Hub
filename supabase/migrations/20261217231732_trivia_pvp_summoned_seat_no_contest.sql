-- Trivia PvP: a seat summoned while its player was away is never charged for not
-- turning up (ledger 181, 2026-12-17).
--
-- Why it broke: accepting a friend challenge, or confirming a human runback that
-- the other player offered earlier, binds the match and starts both 30-minute
-- clocks at once. The challenger (or the runback's offerer) may have closed the
-- page long before. If they never came back, settlement scored their empty seat
-- like any other and paid their stake to the opponent, so someone could lose a
-- wager they never saw start. Nothing in settlement knew which seat had been
-- present when the match was bound.
--
-- Fix: before deciding a winner, settlement finds the summoned seat (the
-- challenger of the friend challenge that created the match, or the offerer of a
-- human-to-human runback that the other player's confirmation paired) and, if
-- that seat never opened or answered a single question, decides the match as a refund: both
-- stakes return to where they came from, nobody is rated. The seat whose own
-- action bound the match keeps the ordinary rule, so accepting and then sitting
-- out still loses, and public matchmaking is unchanged (both players were present
-- on a heartbeat), so nobody can dodge a match there. Horses and people get the
-- same rule (an automatic runback against a horse was triggered by the person,
-- who was present).
--
-- Production history: no settled match had a seat that never opened (24 settled,
-- 0 such seats; a rolled-back production rehearsal found 0 matches the rule
-- would change), so nothing is owed retroactively.
DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp__settle_core(uuid, boolean, timestamp with time zone)'::regprocedure))
       IS DISTINCT FROM '6cbaa74cfa1a8e4627717ee062105e42' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__settle_core is not the installed body this edits';
    END IF;
END
$pre$;

DO $mig$
DECLARE d text; n text;
BEGIN
    d := pg_get_functiondef('public.trivia_pvp__settle_core(uuid, boolean, timestamp with time zone)'::regprocedure);
    n := replace(d, E'    IF v_s1.finished AND v_s2.finished THEN\n',
           E'    -- A seat summoned while its player was away (a friend challenge''s challenger,\n'
        || E'    -- or the offerer of a human runback the other player''s confirmation paired)\n'
        || E'    -- that never opened a question did not play: a no-contest, both stakes\n'
        || E'    -- returned, nobody rated (ledger 181).\n'
        || E'    IF EXISTS (\n'
        || E'        SELECT 1 FROM (\n'
        || E'            SELECT c.challenger_id AS summoned FROM public.trivia_friend_challenges c WHERE c.match_id = p_match_id\n'
        || E'            UNION ALL\n'
        || E'            SELECT rb.offered_by FROM public.trivia_pvp_runbacks rb\n'
        || E'             WHERE rb.match_id = p_match_id AND v_m.match_kind = ''human_human''\n'
        || E'        ) s\n'
        || E'        JOIN public.trivia_pvp_session_links l ON l.match_id = p_match_id AND l.user_id = s.summoned\n'
        || E'        WHERE NOT EXISTS (SELECT 1 FROM public.trivia_session_answers a\n'
        || E'                           WHERE a.session_id = l.session_id\n'
        || E'                             AND (a.opened_at IS NOT NULL OR a.answered_at IS NOT NULL))) THEN\n'
        || E'        v_kind := ''refund'';\n'
        || E'    ELSIF v_s1.finished AND v_s2.finished THEN\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: settle decision'; END IF;
    EXECUTE n;
END
$mig$;

-- Post-check: the installed body is exactly the rehearsed one.
DO $post$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp__settle_core(uuid, boolean, timestamp with time zone)'::regprocedure))
       IS DISTINCT FROM '6fe6a5e95925f70aeba3704e240291d6' THEN
        RAISE EXCEPTION 'post-check failed: trivia_pvp__settle_core is not the rehearsed body';
    END IF;
END
$post$;
