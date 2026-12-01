-- ============================================================================
-- trivia_retire_same_fact_duplicates_and_wrong_details_20261201
--
-- WHAT: 1,829 live questions leave play through trivia_quarantine_question_v1 (reversible,
--   nothing deleted): 1,804 that ask a fact another kept question already asks, 4 with a
--   wrong answer, 13 with a false detail in the stem or explanation, 8 unverifiable.
--
-- WHY: owner rule: questions are never duplicated and every detail is verified true. On
--   2026-12-01 an independent reviewer found clusters of live questions asking one fact in
--   different words (three on who beat Martin Staszko in 2011, 28 on Moneymaker vs Farha,
--   16 on the string-bet rule), so a player could meet the same fact several times in one
--   game. Two read-only audits clustered the fact categories (famous_hands,
--   player_profiles, poker_history, tournament_facts, rule_knowledge, gto_theory), kept one
--   question per cluster (a sourced one where possible) and checked precise details
--   against PokerNews, Card Player, WSOP.com, Wikipedia and the 2026 Poker TDA rules.
--   Examples of wrong answers: three premature-turn questions taught the pre-2026 TDA
--   procedure (RP-5 now re-deals the card); 2010 WSOP Europe Main Event was won by James
--   Bord, not Kevin MacPhee.
--
-- HOW: supabase/data/trivia-question-bank-2026-12-01/retire.json at commit
--   f3303becf6b62318359e046d5906a60da346ca82 (SHA-256 below). No keeper is in the list.
--   Postflight: every listed question is out of the servable pool, every keeper is still
--   servable, and the question health check still builds every roster (no thin profile,
--   no empty category, 256- and 512-seat Nightly supported).
-- ============================================================================
SET LOCAL statement_timeout = '900s';

DO $retire$
DECLARE
    c_url constant text := 'https://raw.githubusercontent.com/Smarter-Poker/Smarter-Poker-World-Hub/f3303becf6b62318359e046d5906a60da346ca82/supabase/data/trivia-question-bank-2026-12-01/retire.json';
    c_actor constant text := 'claude-opus-5-5 pool dedupe audit 2026-12-01';
    r extensions.http_response;
    v_list jsonb; x jsonb; v_res jsonb; v_n integer := 0; v_health jsonb; v_left integer; v_keep_gone integer;
BEGIN
    r := extensions.http_get(c_url);
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> '16105f308db85b3685a24b52a37cef0db979de7a62a02ccee2fd593c1fe7d166' THEN
        RAISE EXCEPTION 'retire.json missing or altered (status %)', r.status;
    END IF;
    v_list := r.content::jsonb;
    IF jsonb_array_length(v_list) <> 1829 THEN RAISE EXCEPTION 'pre-flight failed: list size'; END IF;

    FOR x IN SELECT value FROM jsonb_array_elements(v_list) LOOP
        v_res := public.trivia_quarantine_question_v1((x ->> 'question_id')::uuid, 'audit_20261201_' || (x ->> 'code'),
            'review', c_actor,
            jsonb_build_object('audit', 'trivia-pool-dedupe-2026-12-01', 'code', x ->> 'code',
                               'kept', x ->> 'keep', 'why', left(coalesce(x ->> 'reason', ''), 600)));
        IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
            RAISE EXCEPTION 'quarantine failed for %: %', x ->> 'question_id', v_res;
        END IF;
        v_n := v_n + 1;
    END LOOP;

    SELECT count(*) INTO v_left FROM jsonb_array_elements(v_list) e
      JOIN public.trivia_eligible_question_pool_v1 p ON p.question_id = (e ->> 'question_id')::uuid;
    SELECT count(*) INTO v_keep_gone FROM (SELECT DISTINCT e ->> 'keep' k FROM jsonb_array_elements(v_list) e WHERE e ->> 'keep' IS NOT NULL) k
     WHERE NOT EXISTS (SELECT 1 FROM public.trivia_eligible_question_pool_v1 p WHERE p.question_id = k.k::uuid);
    v_health := public.trivia_question_health_v1(false);
    IF v_left <> 0 OR v_keep_gone <> 0
       OR v_health -> 'metrics' -> 'thin_profiles' <> '{}'::jsonb
       OR jsonb_array_length(v_health -> 'metrics' -> 'empty_profile_categories') <> 0
       OR (v_health -> 'metrics' -> 'tournament_256' ->> 'supports')::boolean IS NOT TRUE
       OR (v_health -> 'metrics' -> 'tournament_512' ->> 'supports')::boolean IS NOT TRUE THEN
        RAISE EXCEPTION 'post-flight failed: still servable %, keepers lost %, health %', v_left, v_keep_gone, v_health -> 'metrics';
    END IF;
    RAISE NOTICE 'retired %, pool now %', v_n, (v_health -> 'metrics' ->> 'eligible_pool');
END
$retire$;
