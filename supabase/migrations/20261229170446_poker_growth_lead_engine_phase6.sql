-- Phase 6 Multi-Vertical Poker Growth Lead Engine:
-- Native 8th Acquisition Vertical ('creators') & Social Platform ('linkedin', 'x', 'twitch', 'kick')
-- Constraint Promotion, Multi-Venue Regional Circuit Rollups (circuit_code), Public Leagues
-- Directory Columns (is_public_league, league_city, league_state, qualifying_spots, championship_date),
-- Verified QR Scan Telemetry (qr_scans_count), Same-Day Urgency Tier (urgency_tier), and Indexed
-- First-Class Whale / Triage Columns on growth_captured_leads.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Widen vertical, platform, and role_type CHECK constraints across growth tables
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
        'bar_leagues',
        'creators'
    ));

ALTER TABLE public.growth_social_leads
    DROP CONSTRAINT IF EXISTS growth_social_leads_platform_check;
ALTER TABLE public.growth_social_leads
    ADD CONSTRAINT growth_social_leads_platform_check CHECK (platform IN (
        'facebook',
        'instagram',
        'tiktok',
        'youtube',
        'reddit',
        'meetup',
        'eventbrite',
        'app_store',
        'google_play',
        'linkedin',
        'x',
        'twitch',
        'kick',
        'web'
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
        'bar_leagues',
        'creators'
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
        'creator_partner',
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
        'bar_leagues',
        'creators'
    ));

-- 2. Additive Phase 6 columns for circuits, public /leagues directory, QR telemetry, urgency & CRM indexing
ALTER TABLE public.growth_live_clocks
    ADD COLUMN IF NOT EXISTS circuit_code text,
    ADD COLUMN IF NOT EXISTS is_public_league boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS league_city text,
    ADD COLUMN IF NOT EXISTS league_state text,
    ADD COLUMN IF NOT EXISTS qualifying_spots integer NOT NULL DEFAULT 9 CHECK (qualifying_spots BETWEEN 1 AND 500),
    ADD COLUMN IF NOT EXISTS championship_date date,
    ADD COLUMN IF NOT EXISTS qr_scans_count integer NOT NULL DEFAULT 0 CHECK (qr_scans_count >= 0);

ALTER TABLE public.growth_league_standings
    ADD COLUMN IF NOT EXISTS circuit_code text;

ALTER TABLE public.growth_captured_leads
    ADD COLUMN IF NOT EXISTS whale_score integer NOT NULL DEFAULT 40 CHECK (whale_score BETWEEN 0 AND 100),
    ADD COLUMN IF NOT EXISTS triage_status text NOT NULL DEFAULT 'new' CHECK (triage_status IN (
        'new',
        'contacted',
        'vip_starred',
        'snooze_7d',
        'suppressed'
    ));

ALTER TABLE public.growth_social_leads
    ADD COLUMN IF NOT EXISTS urgency_tier text NOT NULL DEFAULT 'standard' CHECK (urgency_tier IN (
        'standard',
        'this_weekend',
        'urgent_tonight'
    ));

-- 3. Targeted indexes for /leagues directory, regional circuits, and high-intent CRM triage
CREATE INDEX IF NOT EXISTS idx_growth_live_clocks_public_leagues
    ON public.growth_live_clocks (league_state, updated_at DESC)
    WHERE is_public_league = true;

CREATE INDEX IF NOT EXISTS idx_growth_live_clocks_circuit_code
    ON public.growth_live_clocks (circuit_code)
    WHERE circuit_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_growth_league_standings_circuit
    ON public.growth_league_standings (circuit_code, season_points DESC, wins_count DESC)
    WHERE circuit_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_whale_triage
    ON public.growth_captured_leads (triage_status, whale_score DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_growth_social_leads_urgency_whale
    ON public.growth_social_leads (urgency_tier, whale_score DESC, created_at DESC);

-- 4. Backfill Phase 4/5 JSONB-mapped 'creators' rows & whale/triage columns cleanly
UPDATE public.growth_captured_leads
SET
    vertical = CASE
        WHEN tool_config->>'verticalSubtype' = 'creators' THEN 'creators'
        ELSE vertical
    END,
    whale_score = CASE
        WHEN (tool_config->>'whaleScore') ~ '^[0-9]+$'
            THEN LEAST(100, GREATEST(0, (tool_config->>'whaleScore')::integer))
        ELSE whale_score
    END,
    triage_status = CASE
        WHEN (tool_config->>'triageStatus') IN ('new', 'contacted', 'vip_starred', 'snooze_7d', 'suppressed')
            THEN tool_config->>'triageStatus'
        ELSE triage_status
    END
WHERE
    tool_config->>'verticalSubtype' = 'creators'
    OR (tool_config->>'whaleScore') ~ '^[0-9]+$'
    OR (tool_config->>'triageStatus') IN ('new', 'contacted', 'vip_starred', 'snooze_7d', 'suppressed');

UPDATE public.growth_social_leads
SET vertical = 'creators'
WHERE vertical = 'online_players'
  AND admin_notes LIKE '%[CREATORS]%';

COMMIT;
