-- ============================================================================
-- trivia_nightly_first_entry_grants_table
--
-- WHAT: the table that makes "Your First Nightly Is Free" once per account
--   (PRIMARY KEY user_id, append-only), and the entrant funding value
--   'promo_treasury' a free human entry is recorded with. The functions that use
--   them install in 20261201160100_trivia_nightly_projected_pool_and_first_entry_free.
--
-- WHY SEPARATE: the live-table DDL guard (smarter_private.fn_ca_live_tables_refuse_manual_ddl)
--   refuses table DDL in any message that also names a live table, and the
--   eligibility function reads the player profile. Table DDL ships alone.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.trivia_nightly_first_entry_grants (
    -- No foreign key to the player profile table (a live table under the Club Arena
    -- live-table DDL policy); eligibility reads the profile, the PRIMARY KEY is the
    -- once-per-account rule.
    user_id uuid PRIMARY KEY,
    tournament_id uuid NOT NULL REFERENCES public.trivia_tournaments(id),
    entry_reference text NOT NULL UNIQUE CHECK (entry_reference ~ '^trivia_tourn_entry_'),
    amount integer NOT NULL CHECK (amount > 0),
    ledger_journal_id uuid NOT NULL REFERENCES public.trivia_ledger_journals(id),
    reason text NOT NULL CHECK (length(btrim(reason)) >= 8),
    granted_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.trivia_nightly_first_entry_grants IS
    'One free Nightly entry per account (PRIMARY KEY user_id), funded by the Mint-backed treasury:trivia. Append-only.';
ALTER TABLE public.trivia_nightly_first_entry_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_nightly_first_entry_grants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.trivia_nightly_first_entry_grants TO service_role;
CREATE INDEX IF NOT EXISTS trivia_nightly_first_entry_grants_tournament_idx
    ON public.trivia_nightly_first_entry_grants (tournament_id);
DROP TRIGGER IF EXISTS trg_trivia_nightly_first_entry_grants_append_only ON public.trivia_nightly_first_entry_grants;
CREATE TRIGGER trg_trivia_nightly_first_entry_grants_append_only
    BEFORE UPDATE OR DELETE ON public.trivia_nightly_first_entry_grants
    FOR EACH ROW EXECUTE FUNCTION public.trivia_tournament_append_only();

-- A free human entry is recorded on the entrant as funding_source 'promo_treasury'.
ALTER TABLE public.trivia_tournament_entrants DROP CONSTRAINT trivia_tournament_entrants_funding_source_check;
ALTER TABLE public.trivia_tournament_entrants ADD CONSTRAINT trivia_tournament_entrants_funding_source_check
    CHECK (funding_source = ANY (ARRAY['player_wallet'::text, 'house_treasury'::text, 'promo_treasury'::text, 'none'::text]));
ALTER TABLE public.trivia_tournament_entrants DROP CONSTRAINT trivia_tournament_entrants_check1;
ALTER TABLE public.trivia_tournament_entrants ADD CONSTRAINT trivia_tournament_entrants_check1
    CHECK (((participant_kind = 'horse'::text) AND (created_by = 'horse_population'::text)
            AND (funding_source = ANY (ARRAY['house_treasury'::text, 'none'::text])))
        OR ((participant_kind = 'human'::text) AND (created_by = 'player'::text)
            AND (funding_source = ANY (ARRAY['player_wallet'::text, 'promo_treasury'::text, 'none'::text]))));

COMMIT;
