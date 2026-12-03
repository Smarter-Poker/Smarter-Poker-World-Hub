-- ═══════════════════════════════════════════════════════════════════════
-- 20261203043738_trivia_tournament_live_verdict.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (Lane B, owner direction 2026-12-02)
-- AFFECTS:     new table public.trivia_roster_live_verdict;
--              function public.trivia_session_answer_v3
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   The owner asked for a Correct / Wrong animation on every Nightly
--   Tournament answer. Until now the tournament roster profile
--   (reveal_policy = after_scope_close) returned only `outcome: recorded`, so
--   the page could say no more than "Locked In".
--
-- HOW:
--   * Roster profiles are append-only and their reveal_policy also governs the
--     answer key, the explanation and the review. None of that changes.
--   * A separate, per-profile allowance says whether a player may learn the
--     verdict of THEIR OWN recorded answer straight away. It is enabled for
--     tournament.nightly/roster@1 only. Head-to-head PvP has no row and stays
--     hidden until its scope closes.
--   * When the allowance is on and the full reveal is not, the answer
--     acknowledgement gains exactly one key: `wasCorrect` (boolean). It never
--     gains `correctDisplayIndex`, `explanation`, or anything about the
--     opponent, and `outcome` stays `recorded`.
--   * The function is patched in place from its installed definition, with an
--     assertion on every anchor, so a body another change has already moved
--     makes this migration fail instead of overwriting it.
--
-- NARROWER GUARANTEE (states honestly what changed):
--   Before: a tournament player learned nothing about grading until the round
--   closed. After: a tournament player learns right or wrong for each of their
--   own answers as it is recorded. The correct option of a missed question,
--   the explanation, and every other player's score stay hidden until close.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_session_answer_v3 not found';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_roster_profiles
                    WHERE profile_id = 'tournament.nightly/roster@1' AND reveal_policy = 'after_scope_close') THEN
        RAISE EXCEPTION 'pre-flight failed: tournament.nightly/roster@1 is not after_scope_close';
    END IF;
    IF to_regclass('public.trivia_roster_live_verdict') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_roster_live_verdict already exists';
    END IF;
END $$;

CREATE TABLE public.trivia_roster_live_verdict (
    profile_id text PRIMARY KEY REFERENCES public.trivia_roster_profiles (profile_id),
    enabled    boolean     NOT NULL,
    reason     text        NOT NULL CHECK (length(btrim(reason)) >= 12),
    updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.trivia_roster_live_verdict IS
    'Per roster profile: may a player learn right/wrong for their OWN recorded answer immediately. '
    'Never widens the answer key, explanation or opponent data; those follow reveal_policy.';
ALTER TABLE public.trivia_roster_live_verdict ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_roster_live_verdict FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO public.trivia_roster_live_verdict (profile_id, enabled, reason)
VALUES ('tournament.nightly/roster@1', true,
        'Owner direction 2026-12-02: live Correct / Wrong on each Nightly Tournament answer.');

DO $$
DECLARE
    v_def text := pg_get_functiondef('public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid)'::regprocedure);
    c_decl   constant text := 'v_orig integer; v_correct boolean; v_outcome text; v_seq integer; v_reveal boolean; v_res jsonb;';
    c_reveal constant text := 'v_reveal := public.trivia_p3_revealed(s, v_p.reveal_policy);';
    c_dup    constant text := E'        RETURN v_res;\n    END IF;\n    IF s.status <> ''open'' THEN';
    c_end    constant text := E'    RETURN v_res;\nEND $function$';
    v_anchor text;
BEGIN
    IF strpos(v_def, 'v_live') > 0 THEN
        RAISE EXCEPTION 'trivia_session_answer_v3 already carries the live verdict patch';
    END IF;
    FOREACH v_anchor IN ARRAY ARRAY[c_decl, c_reveal, c_dup, c_end] LOOP
        IF (length(v_def) - length(replace(v_def, v_anchor, ''))) / length(v_anchor) <> 1 THEN
            RAISE EXCEPTION 'trivia_session_answer_v3 has moved: anchor not found exactly once: %', v_anchor;
        END IF;
    END LOOP;
    v_def := replace(v_def, c_decl, c_decl || ' v_live boolean;');
    v_def := replace(v_def, c_reveal, c_reveal || E'\n'
        || E'    -- Own-answer verdict only (never the key): see public.trivia_roster_live_verdict.\n'
        || E'    v_live := NOT v_reveal AND EXISTS (SELECT 1 FROM public.trivia_roster_live_verdict lv\n'
        || E'                                        WHERE lv.profile_id = s.roster_profile_id AND lv.enabled);');
    v_def := replace(v_def, c_dup,
           E'        IF v_live AND a.outcome IN (''correct'', ''wrong'') THEN\n'
        || E'            v_res := v_res || jsonb_build_object(''wasCorrect'', coalesce(a.is_correct, false));\n'
        || E'        END IF;\n' || c_dup);
    v_def := replace(v_def, c_end,
           E'    IF v_live AND p_display_index >= 0 THEN\n'
        || E'        v_res := v_res || jsonb_build_object(''wasCorrect'', v_correct);\n'
        || E'    END IF;\n' || c_end);
    EXECUTE v_def;
END $$;

DO $$
DECLARE
    v_def text := pg_get_functiondef('public.trivia_session_answer_v3(uuid,uuid,uuid,integer,uuid)'::regprocedure);
BEGIN
    IF (length(v_def) - length(replace(v_def, '''wasCorrect''', ''))) / length('''wasCorrect''') <> 4 THEN
        RAISE EXCEPTION 'post-apply failed: expected the two full-reveal and two live-verdict wasCorrect sites';
    END IF;
    IF (length(v_def) - length(replace(v_def, '''correctDisplayIndex''', ''))) / length('''correctDisplayIndex''') <> 2 THEN
        RAISE EXCEPTION 'post-apply failed: the answer key must still be emitted only under the full reveal';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_roster_live_verdict WHERE enabled) THEN
        RAISE EXCEPTION 'post-apply failed: no live-verdict profile';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_roster_live_verdict WHERE profile_id LIKE 'pvp.%') THEN
        RAISE EXCEPTION 'post-apply failed: PvP must stay hidden until scope close';
    END IF;
    IF has_table_privilege('anon', 'public.trivia_roster_live_verdict', 'SELECT')
       OR has_table_privilege('authenticated', 'public.trivia_roster_live_verdict', 'SELECT') THEN
        RAISE EXCEPTION 'post-apply failed: browser roles can read the allowance table';
    END IF;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (run as a new migration to undo; nothing else depends on it)
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- UPDATE public.trivia_roster_live_verdict SET enabled = false, updated_at = now(),
--        reason = '<why live verdicts were turned off>';
-- COMMIT;
-- (The function reads the table on every answer, so disabling the row restores
--  the previous behaviour immediately without replacing the function.)
