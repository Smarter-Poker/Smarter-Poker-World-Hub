-- ============================================================================
-- trivia_horse_gates_mint_before_refusing
--
-- WHAT: the 1v1 horse gate and the Nightly horse gate top the Trivia treasury up
--   from the Mint before they read it, so a low treasury can never refuse a horse.
--   The Nightly horse reserve is restated at the live 100-Diamond entry.
--
-- WHY: 1v1 against a horse silently refused every match from 2026-11-25 to 11-29.
--   trivia_competitive_pvp_match_cutover (BEFORE INSERT on trivia_pvp_matches) calls
--   trivia_competitive_release_required_v1('pvp_horses'), which RAISES when the
--   treasury holds less than 25,000. The Mint top-up added on 2026-11-29
--   (20261129211629) lives in trivia_ledger_treasury_guard, which only runs when a
--   subsidy or payout is drawn. The gate itself never minted, so 1v1 stayed safe
--   only while every treasury debit happened to pass through the guard; the
--   2026-11-29 make-whole repair debited the treasury outside it. The gate now
--   cannot refuse for lack of Diamonds, whatever debits the treasury.
--   The Nightly horse reserve was 140 x 10 (the old 10-Diamond entry); a full horse
--   fill at 100 Diamonds needs 140 x 100.
--
-- HOW: md5 preflight of the three live definitions, exact text replacements, and
--   postflight assertions. trivia_treasury_mint_to_reserve_v1 is a no-op at or above
--   its 60,000 low water and otherwise mints to 100,000 through the Mint's
--   platform_issuance journal, under the treasury row lock.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION pg_temp.replace_once(p_src text, p_old text, p_new text)
RETURNS text LANGUAGE plpgsql AS $$
BEGIN
    IF (length(p_src) - length(replace(p_src, p_old, ''))) / length(p_old) <> 1 THEN
        RAISE EXCEPTION 'replace_once: expected exactly one occurrence of %', left(p_old, 80);
    END IF;
    RETURN replace(p_src, p_old, p_new);
END $$;

DO $migration$
DECLARE
    v_pvp text := pg_get_functiondef('public.trivia_competitive_pvp_match_cutover()'::regprocedure);
    v_tour text := pg_get_functiondef('public.trivia_competitive_tournament_entrant_cutover()'::regprocedure);
    v_gate text := pg_get_functiondef('public.trivia_competitive_release_required_v1(text)'::regprocedure);
BEGIN
    IF md5(v_pvp) <> '8d206fad193309e551f715f2f20ce4ae'
       OR md5(v_tour) <> 'cce7675c9dcdd704a641756d49a73f4a'
       OR md5(v_gate) <> '5a7d8e7f69801c654685c7f24536d8af' THEN
        RAISE EXCEPTION 'preflight: a gate definition changed since this migration was written (pvp %, tour %, gate %)',
            md5(v_pvp), md5(v_tour), md5(v_gate);
    END IF;

    v_pvp := pg_temp.replace_once(v_pvp,
        E'        IF NEW.match_kind = ''human_horse'' THEN\n',
        E'        IF NEW.match_kind = ''human_horse'' THEN\n'
        || E'            -- The Mint funds the house side: top up before the reserve is read.\n'
        || E'            PERFORM public.trivia_treasury_mint_to_reserve_v1(''automatic top-up before a 1v1 horse match'', 0);\n');
    EXECUTE v_pvp;

    v_tour := pg_temp.replace_once(v_tour,
        E'        IF NEW.participant_kind = ''horse'' THEN\n            PERFORM public.trivia_competitive_release_required_v1(''tournament_horses'');',
        E'        IF NEW.participant_kind = ''horse'' THEN\n'
        || E'            -- The Mint funds horse seats: top up before the reserve is read.\n'
        || E'            PERFORM public.trivia_treasury_mint_to_reserve_v1(''automatic top-up before a Nightly horse seat'', 0);\n'
        || E'            PERFORM public.trivia_competitive_release_required_v1(''tournament_horses'');');
    EXECUTE v_tour;

    v_gate := pg_temp.replace_once(v_gate,
        'public.trivia_competitive_treasury_available_v1() < 140 * 10)',
        'public.trivia_competitive_treasury_available_v1() < 140 * 100)');
    EXECUTE v_gate;
END
$migration$;

DO $postflight$
DECLARE
    v_pvp text := pg_get_functiondef('public.trivia_competitive_pvp_match_cutover()'::regprocedure);
    v_tour text := pg_get_functiondef('public.trivia_competitive_tournament_entrant_cutover()'::regprocedure);
    v_gate text := pg_get_functiondef('public.trivia_competitive_release_required_v1(text)'::regprocedure);
BEGIN
    IF strpos(v_pvp, 'trivia_treasury_mint_to_reserve_v1') = 0
       OR strpos(v_pvp, 'trivia_treasury_mint_to_reserve_v1') > strpos(v_pvp, 'release_required_v1(''pvp_horses'')') THEN
        RAISE EXCEPTION 'postflight: the 1v1 gate does not mint before reading the reserve';
    END IF;
    IF strpos(v_tour, 'trivia_treasury_mint_to_reserve_v1') = 0
       OR strpos(v_tour, 'trivia_treasury_mint_to_reserve_v1') > strpos(v_tour, 'release_required_v1(''tournament_horses'')') THEN
        RAISE EXCEPTION 'postflight: the Nightly horse gate does not mint before reading the reserve';
    END IF;
    IF strpos(v_gate, '140 * 100') = 0 OR strpos(v_gate, '140 * 10)') > 0 THEN
        RAISE EXCEPTION 'postflight: the Nightly horse reserve is not 140 x 100';
    END IF;
    -- Both gates pass now.
    PERFORM public.trivia_competitive_release_required_v1('pvp_horses');
    PERFORM public.trivia_competitive_release_required_v1('tournament_horses');
END
$postflight$;

COMMIT;
