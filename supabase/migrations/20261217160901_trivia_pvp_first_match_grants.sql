-- Trivia PvP First Match Free, part 1 of 2: the grant ledger table.
--
-- One row per real account that received its free first PvP match (the
-- treasury-funded seat). PRIMARY KEY user_id makes the grant once per account,
-- the append-only trigger keeps it as evidence. Nothing reads or writes it until
-- part 2 (20261217161357_trivia_pvp_first_match_free.sql) installs the functions.
-- This table names and locks no live Club Arena table (checked with
-- smarter_private.fn_ca_live_tables_named), so it installs on its own.
--
-- ROLLBACK: DROP TABLE public.trivia_pvp_first_match_grants; only while it is empty.

BEGIN;

DO $pre$
BEGIN
    IF public.fn_ca_break_window_refuses_migrations(now()) IS NOT NULL THEN
        RAISE EXCEPTION 'inside the maintenance break window';
    END IF;
    IF to_regclass('public.trivia_pvp_first_match_grants') IS NOT NULL THEN
        RAISE EXCEPTION 'trivia_pvp_first_match_grants already exists';
    END IF;
END $pre$;

CREATE TABLE public.trivia_pvp_first_match_grants (
    user_id uuid PRIMARY KEY,
    match_id uuid NOT NULL REFERENCES public.trivia_pvp_matches(id),
    entry_reference text NOT NULL UNIQUE CHECK (entry_reference ~ '^pvp_stake_'),
    amount integer NOT NULL CHECK (amount > 0),
    ledger_journal_id uuid NOT NULL REFERENCES public.trivia_ledger_journals(id),
    reason text NOT NULL CHECK (length(btrim(reason)) >= 8),
    granted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trivia_pvp_first_match_grants_match_idx ON public.trivia_pvp_first_match_grants (match_id);
ALTER TABLE public.trivia_pvp_first_match_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trivia_pvp_first_match_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trivia_pvp_first_match_grants TO service_role;
CREATE TRIGGER trg_trivia_pvp_first_match_grants_append_only
    BEFORE UPDATE OR DELETE ON public.trivia_pvp_first_match_grants
    FOR EACH ROW EXECUTE FUNCTION public.trivia_pvp_append_only_guard();
COMMENT ON TABLE public.trivia_pvp_first_match_grants IS
    'One First Match Free grant per real account: the treasury-funded seat of that account''s first PvP match.';

DO $post$
BEGIN
    IF to_regclass('public.trivia_pvp_first_match_grants') IS NULL
       OR (SELECT count(*) FROM public.trivia_pvp_first_match_grants) <> 0 THEN
        RAISE EXCEPTION 'post-check: grants table missing or not empty';
    END IF;
END $post$;

COMMIT;
