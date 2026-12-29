-- Phase 3 Multi-Vertical Poker Growth Lead Engine:
-- 7th Acquisition Vertical ('bar_leagues'), Cash-Game & Bomb-Pot Clock Mode,
-- Multi-Table Seat Draw & Bounty Columns, Persistent Season League Standings
-- (growth_league_standings), Guest Pocket-Clock VAPID Web Push Subscriptions
-- (growth_table_push_subscriptions), and Atomic League Points Upsert RPC.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Widen vertical & role constraints across growth tables for 7th vertical ('bar_leagues')
ALTER TABLE public.growth_social_leads
    DROP CONSTRAINT IF EXISTS growth_social_leads_vertical_check;
ALTER TABLE public.growth_social_leads
    ADD CONSTRAINT growth_social_leads_vertical_check CHECK (vertical IN (
        'home_games',
        'poker_clubs',
        'charities',
        'online_players',
        'casino_vendors',
        'college_corporate',
        'bar_leagues'
    ));

ALTER TABLE public.growth_captured_leads
    DROP CONSTRAINT IF EXISTS growth_captured_leads_vertical_check;
ALTER TABLE public.growth_captured_leads
    ADD CONSTRAINT growth_captured_leads_vertical_check CHECK (vertical IN (
        'home_games',
        'poker_clubs',
        'charities',
        'online_players',
        'casino_vendors',
        'college_corporate',
        'bar_leagues'
    ));

ALTER TABLE public.growth_captured_leads
    DROP CONSTRAINT IF EXISTS growth_captured_leads_role_type_check;
ALTER TABLE public.growth_captured_leads
    ADD CONSTRAINT growth_captured_leads_role_type_check CHECK (role_type IN (
        'host',
        'club_manager',
        'charity_organizer',
        'online_player',
        'table_player',
        'vendor_operator',
        'campus_organizer',
        'bar_league_host',
        'dealer_ambassador',
        'sponsor',
        'player'
    ));

ALTER TABLE public.growth_live_clocks
    DROP CONSTRAINT IF EXISTS growth_live_clocks_vertical_check;
ALTER TABLE public.growth_live_clocks
    ADD CONSTRAINT growth_live_clocks_vertical_check CHECK (vertical IN (
        'home_games',
        'poker_clubs',
        'charities',
        'online_players',
        'casino_vendors',
        'college_corporate',
        'bar_leagues'
    ));

-- 2. Additive Phase 3 columns on growth_captured_leads and growth_live_clocks
ALTER TABLE public.growth_captured_leads
    ADD COLUMN IF NOT EXISTS assigned_table_number integer CHECK (assigned_table_number IS NULL OR (assigned_table_number BETWEEN 1 AND 500)),
    ADD COLUMN IF NOT EXISTS assigned_seat_number integer CHECK (assigned_seat_number IS NULL OR (assigned_seat_number BETWEEN 1 AND 12)),
    ADD COLUMN IF NOT EXISTS bounties_won integer NOT NULL DEFAULT 0 CHECK (bounties_won >= 0),
    ADD COLUMN IF NOT EXISTS rollcall_reminded_at timestamptz,
    ADD COLUMN IF NOT EXISTS recap_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_event_date
    ON public.growth_captured_leads (event_date)
    WHERE event_date IS NOT NULL;

ALTER TABLE public.growth_live_clocks
    ADD COLUMN IF NOT EXISTS game_mode text NOT NULL DEFAULT 'tournament' CHECK (game_mode IN ('tournament', 'cash')),
    ADD COLUMN IF NOT EXISTS bomb_pot_interval_minutes integer NOT NULL DEFAULT 30 CHECK (bomb_pot_interval_minutes BETWEEN 5 AND 240),
    ADD COLUMN IF NOT EXISTS bomb_pot_remaining_seconds integer NOT NULL DEFAULT 1800 CHECK (bomb_pot_remaining_seconds BETWEEN 0 AND 86400),
    ADD COLUMN IF NOT EXISTS cash_stakes_label text,
    ADD COLUMN IF NOT EXISTS rebuy_count integer NOT NULL DEFAULT 0 CHECK (rebuy_count >= 0),
    ADD COLUMN IF NOT EXISTS bounty_amount_dollars integer NOT NULL DEFAULT 0 CHECK (bounty_amount_dollars >= 0),
    ADD COLUMN IF NOT EXISTS seat_assignments jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS cash_ledger jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS sponsor_banners jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. Persistent Season Points & League Standings (/league/[code])
CREATE TABLE IF NOT EXISTS public.growth_league_standings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    league_code text NOT NULL,
    season_label text NOT NULL DEFAULT '2027 Season 1',
    player_key text NOT NULL,
    display_name text NOT NULL,
    games_played integer NOT NULL DEFAULT 0 CHECK (games_played >= 0),
    wins_count integer NOT NULL DEFAULT 0 CHECK (wins_count >= 0),
    podiums_count integer NOT NULL DEFAULT 0 CHECK (podiums_count >= 0),
    bounties_won integer NOT NULL DEFAULT 0 CHECK (bounties_won >= 0),
    season_points integer NOT NULL DEFAULT 0 CHECK (season_points >= 0),
    last_finish_place integer CHECK (last_finish_place IS NULL OR (last_finish_place BETWEEN 1 AND 2000)),
    last_played_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT growth_league_standings_code_season_player_uniq UNIQUE (league_code, season_label, player_key)
);

CREATE INDEX IF NOT EXISTS idx_growth_league_standings_leaderboard
    ON public.growth_league_standings (league_code, season_label, season_points DESC, wins_count DESC);

-- 4. Guest Pocket-Clock VAPID Web Push Subscriptions (/table-scan/[code])
CREATE TABLE IF NOT EXISTS public.growth_table_push_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    table_code text NOT NULL,
    lead_id uuid REFERENCES public.growth_captured_leads(id) ON DELETE SET NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT growth_table_push_subs_code_endpoint_uniq UNIQUE (table_code, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_growth_table_push_subs_active_code
    ON public.growth_table_push_subscriptions (table_code)
    WHERE is_active = true;

ALTER TABLE public.growth_league_standings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_table_push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.growth_league_standings FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_table_push_subscriptions FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_league_standings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_table_push_subscriptions TO service_role;

-- 5. Atomic Season League Standing Upsert RPC (service_role only, brand-new CREATE FUNCTION)
CREATE FUNCTION public.fn_growth_upsert_league_standing(
    p_league_code text,
    p_season_label text,
    p_player_key text,
    p_display_name text,
    p_finish_place integer,
    p_points_delta integer,
    p_bounties_delta integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := upper(btrim(COALESCE(p_league_code, '')));
    v_season text := COALESCE(NULLIF(btrim(COALESCE(p_season_label, '')), ''), '2027 Season 1');
    v_pkey text := lower(btrim(COALESCE(p_player_key, '')));
    v_name text := COALESCE(NULLIF(btrim(COALESCE(p_display_name, '')), ''), 'Player');
    v_place integer := CASE WHEN p_finish_place IS NOT NULL AND p_finish_place >= 1 THEN p_finish_place ELSE NULL END;
    v_pts integer := GREATEST(0, COALESCE(p_points_delta, 0));
    v_bnt integer := GREATEST(0, COALESCE(p_bounties_delta, 0));
    v_win integer := CASE WHEN v_place = 1 THEN 1 ELSE 0 END;
    v_pod integer := CASE WHEN v_place IS NOT NULL AND v_place <= 3 THEN 1 ELSE 0 END;
    v_row public.growth_league_standings;
BEGIN
    IF v_code = '' OR v_pkey = '' THEN
        RETURN jsonb_build_object('ok', false);
    END IF;

    INSERT INTO public.growth_league_standings (
        league_code,
        season_label,
        player_key,
        display_name,
        games_played,
        wins_count,
        podiums_count,
        bounties_won,
        season_points,
        last_finish_place,
        last_played_at
    )
    VALUES (
        v_code,
        v_season,
        v_pkey,
        v_name,
        1,
        v_win,
        v_pod,
        v_bnt,
        v_pts,
        v_place,
        now()
    )
    ON CONFLICT (league_code, season_label, player_key) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        games_played = public.growth_league_standings.games_played + 1,
        wins_count = public.growth_league_standings.wins_count + v_win,
        podiums_count = public.growth_league_standings.podiums_count + v_pod,
        bounties_won = public.growth_league_standings.bounties_won + v_bnt,
        season_points = public.growth_league_standings.season_points + v_pts,
        last_finish_place = COALESCE(v_place, public.growth_league_standings.last_finish_place),
        last_played_at = now(),
        updated_at = now()
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
        'ok', true,
        'id', v_row.id,
        'league_code', v_row.league_code,
        'season_points', v_row.season_points,
        'games_played', v_row.games_played,
        'wins_count', v_row.wins_count,
        'bounties_won', v_row.bounties_won
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_growth_upsert_league_standing(text, text, text, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_upsert_league_standing(text, text, text, text, integer, integer, integer) TO service_role;

COMMIT;
