-- ═══════════════════════════════════════════════════════════════════════
-- 20261218142000_trivia_pvp_runback_horse_answers.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (new private table)
-- AUTHOR:      Claude (Trivia PvP lane), owner authority 2026-12-18
-- AFFECTS:     new table trivia_pvp_runback_horse_answers
-- IRREVERSIBLE: no (rollback below)
--
-- WHY (ledger 193): a rematch against a horse paired the instant the person
--   confirmed, while a rematch against a person waits for that person to
--   confirm. The rhythm told the player who was a horse. A horse now answers a
--   rematch the way a person does: a few seconds later, and not always. How and
--   when it answers is drawn once, when the person confirms, and kept here,
--   server-side only: row level security with no policy and no grant to any
--   browser role or to service_role, so no API payload or client query can see
--   it. The function that uses it is in
--   20261218142100_trivia_pvp_runback_horse_answers_like_a_person.sql. This file
--   is separate because it is the only part that issues table DDL, which the
--   live-table guard reviews on its own.
--
-- ROLLBACK (pasteable):
-- BEGIN;
-- ALTER TABLE public.trivia_pvp_runback_horse_answers RENAME TO trivia_pvp_runback_horse_answers_retained;
-- COMMIT;
-- ═══════════════════════════════════════════════════════════════════════

DO $pre$
BEGIN
    IF to_regclass('public.trivia_pvp_runback_horse_answers') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_runback_horse_answers already exists';
    END IF;
END
$pre$;

CREATE TABLE public.trivia_pvp_runback_horse_answers (
    source_match_id uuid PRIMARY KEY REFERENCES public.trivia_pvp_runbacks(source_match_id) ON DELETE CASCADE,
    horse_id uuid NOT NULL,
    answers boolean NOT NULL,
    answer_at timestamptz,
    attempts smallint NOT NULL DEFAULT 0,
    outcome text,
    outcome_reason text,
    match_id uuid,
    resolved_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT trivia_pvp_runback_horse_answers_outcome CHECK (outcome IS NULL OR outcome IN ('accepted', 'lapsed')),
    CONSTRAINT trivia_pvp_runback_horse_answers_instant CHECK (answers = (answer_at IS NOT NULL))
);
ALTER TABLE public.trivia_pvp_runback_horse_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trivia_pvp_runback_horse_answers FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON TABLE public.trivia_pvp_runback_horse_answers IS
    'How and when a horse answers a Trivia PvP rematch, drawn when the person confirms. Server-side only (ledger 193).';

DO $post$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.trivia_pvp_runback_horse_answers'::regclass)
       OR has_table_privilege('anon', 'public.trivia_pvp_runback_horse_answers', 'SELECT')
       OR has_table_privilege('authenticated', 'public.trivia_pvp_runback_horse_answers', 'SELECT')
       OR has_table_privilege('service_role', 'public.trivia_pvp_runback_horse_answers', 'SELECT') THEN
        RAISE EXCEPTION 'post-check failed: the rematch horse answer table is reachable from an API role';
    END IF;
END
$post$;
