-- Tier 3. Empty private series storage. Never index or alter an existing live table.
-- Rollback by retiring the dependent RPCs and retaining series receipts for audit.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE public.trivia_pvp_runbacks (
    source_match_id uuid PRIMARY KEY REFERENCES public.trivia_pvp_matches(id),
    match_id uuid UNIQUE REFERENCES public.trivia_pvp_matches(id),
    series_id uuid NOT NULL,
    game_number integer NOT NULL,
    format text NOT NULL CHECK (format IN ('rematch','best_of_three','best_of_five','sudden_death')),
    best_of integer GENERATED ALWAYS AS
        (CASE format WHEN 'best_of_three' THEN 3 WHEN 'best_of_five' THEN 5 ELSE 1 END) STORED,
    player1_id uuid NOT NULL,
    player2_id uuid NOT NULL,
    stake integer NOT NULL CHECK (stake > 0),
    rules_version text NOT NULL,
    offered_by uuid NOT NULL,
    offered_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    paired_at timestamptz,
    cancelled_at timestamptz,
    UNIQUE (series_id,game_number),
    CHECK (game_number BETWEEN 1 AND best_of),
    CHECK (player1_id <> player2_id AND offered_by IN (player1_id,player2_id)),
    CHECK (offered_at < expires_at),
    CHECK ((paired_at IS NULL) = (match_id IS NULL)),
    CHECK (paired_at IS NULL OR (cancelled_at IS NULL AND paired_at < expires_at AND match_id <> source_match_id))
);
CREATE INDEX trivia_pvp_runbacks_first ON public.trivia_pvp_runbacks(player1_id,offered_at DESC);
CREATE INDEX trivia_pvp_runbacks_second ON public.trivia_pvp_runbacks(player2_id,offered_at DESC);
CREATE INDEX trivia_pvp_runbacks_pending ON public.trivia_pvp_runbacks(offered_by,expires_at)
    WHERE cancelled_at IS NULL AND match_id IS NULL;
ALTER TABLE public.trivia_pvp_runbacks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_pvp_runbacks FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY trivia_runbacks_owner_only ON public.trivia_pvp_runbacks FOR ALL TO postgres
    USING (true) WITH CHECK (true);

DO $check$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.trivia_pvp_runbacks'::regclass)
       OR has_table_privilege('authenticated','public.trivia_pvp_runbacks','SELECT')
       OR has_table_privilege('service_role','public.trivia_pvp_runbacks','INSERT,UPDATE,DELETE')
    THEN RAISE EXCEPTION 'Invalid series table grants'; END IF;
END $check$;
COMMIT;
