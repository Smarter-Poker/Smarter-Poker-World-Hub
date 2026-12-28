-- Multi-Vertical Poker Growth Lead Engine, 2-Step Progressive Capture,
-- Viral QR Table-Scan Multipliers, Venue Reverse-Demand Signals,
-- Public Charity Fundraiser Pages, and Meta Comment-to-DM Idempotency Ledger.
-- Explicit RLS and service_role-only boundary per check-explicit-table-access.mjs.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.growth_social_leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ref_code text NOT NULL UNIQUE,
    vertical text NOT NULL CHECK (vertical IN (
        'home_games',
        'poker_clubs',
        'charities',
        'online_players',
        'casino_vendors',
        'college_corporate'
    )),
    language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'es')),
    platform text NOT NULL CHECK (platform IN (
        'facebook',
        'instagram',
        'tiktok',
        'youtube',
        'reddit',
        'meetup',
        'eventbrite',
        'app_store',
        'web'
    )),
    source_kind text NOT NULL DEFAULT 'post' CHECK (source_kind IN (
        'post',
        'comment',
        'group_post',
        'listing',
        'review',
        'inbound_comment'
    )),
    author_handle text NOT NULL,
    normalized_handle text NOT NULL,
    author_url text,
    post_url text NOT NULL,
    raw_text text NOT NULL,
    quote_problem jsonb NOT NULL DEFAULT '[]'::jsonb,
    quote_wish jsonb NOT NULL DEFAULT '[]'::jsonb,
    quote_objection jsonb NOT NULL DEFAULT '[]'::jsonb,
    why_fit text,
    whale_score integer NOT NULL DEFAULT 50 CHECK (whale_score BETWEEN 0 AND 100),
    lead_tier text NOT NULL DEFAULT 'active_seeker' CHECK (lead_tier IN (
        'organizer_whale',
        'partner_multiplier',
        'competitor_switcher',
        'active_seeker'
    )),
    city text,
    state text,
    matched_venue_slug text,
    matched_venue_name text,
    event_month integer CHECK (event_month IS NULL OR (event_month BETWEEN 1 AND 12)),
    next_anniversary_remind_at date,
    search_query text,
    public_keyword_reply text,
    outreach_message text,
    prebuilt_asset_path text,
    status text NOT NULL DEFAULT 'found' CHECK (status IN (
        'found',
        'messaged',
        'clicked',
        'captured',
        'converted',
        'archived',
        'suppressed'
    )),
    messaged_at timestamptz,
    clicked_at timestamptz,
    captured_at timestamptz,
    converted_at timestamptz,
    captured_lead_id uuid,
    admin_notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT growth_social_leads_platform_handle_post_uniq UNIQUE (platform, normalized_handle, post_url)
);

CREATE INDEX IF NOT EXISTS idx_growth_social_leads_vertical_status_score
    ON public.growth_social_leads (vertical, status, whale_score DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_growth_social_leads_anniversary
    ON public.growth_social_leads (next_anniversary_remind_at)
    WHERE next_anniversary_remind_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_growth_social_leads_normalized_handle
    ON public.growth_social_leads (normalized_handle);

CREATE TABLE IF NOT EXISTS public.growth_captured_leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    capture_token_hash text NOT NULL UNIQUE,
    table_code text NOT NULL UNIQUE,
    vertical text NOT NULL CHECK (vertical IN (
        'home_games',
        'poker_clubs',
        'charities',
        'online_players',
        'casino_vendors',
        'college_corporate'
    )),
    role_type text NOT NULL DEFAULT 'player' CHECK (role_type IN (
        'host',
        'club_manager',
        'charity_organizer',
        'online_player',
        'table_player',
        'vendor_operator',
        'sponsor',
        'player'
    )),
    language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'es')),
    email text,
    phone_e164 text,
    contact_key text NOT NULL,
    display_name text,
    organization_name text,
    city text,
    state text,
    postal_code text,
    expected_players integer CHECK (expected_players IS NULL OR (expected_players BETWEEN 1 AND 100000)),
    table_count integer CHECK (table_count IS NULL OR (table_count BETWEEN 1 AND 2000)),
    event_date date,
    event_month integer CHECK (event_month IS NULL OR (event_month BETWEEN 1 AND 12)),
    preferred_game text,
    tool_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    sms_opt_in boolean NOT NULL DEFAULT false,
    online_opt_in boolean NOT NULL DEFAULT false,
    step_completed integer NOT NULL DEFAULT 1 CHECK (step_completed IN (1, 2)),
    source_ref_code text,
    parent_table_code text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    utm_content text,
    landing_path text,
    invite_count integer NOT NULL DEFAULT 0 CHECK (invite_count >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT growth_captured_leads_contact_present CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL),
    CONSTRAINT growth_captured_leads_vertical_contact_uniq UNIQUE (vertical, contact_key)
);

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_parent_table_code
    ON public.growth_captured_leads (parent_table_code)
    WHERE parent_table_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_source_ref
    ON public.growth_captured_leads (source_ref_code)
    WHERE source_ref_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.growth_suppressions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    suppression_type text NOT NULL CHECK (suppression_type IN ('email', 'phone', 'handle')),
    normalized_value text NOT NULL,
    reason text NOT NULL DEFAULT 'manual_dnc',
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT growth_suppressions_type_val_uniq UNIQUE (suppression_type, normalized_value)
);

CREATE TABLE IF NOT EXISTS public.growth_venue_demand (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue_key text NOT NULL UNIQUE,
    venue_slug text,
    venue_name text,
    city text NOT NULL,
    state text,
    player_request_count integer NOT NULL DEFAULT 1 CHECK (player_request_count >= 0),
    claim_alert_ready boolean NOT NULL DEFAULT false,
    last_requested_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_growth_venue_demand_ready
    ON public.growth_venue_demand (claim_alert_ready, player_request_count DESC);

CREATE TABLE IF NOT EXISTS public.growth_charity_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    table_code text NOT NULL UNIQUE,
    organizer_lead_id uuid REFERENCES public.growth_captured_leads(id) ON DELETE SET NULL,
    organization_name text NOT NULL,
    event_title text NOT NULL,
    city text,
    state text,
    event_date date,
    event_month integer CHECK (event_month IS NULL OR (event_month BETWEEN 1 AND 12)),
    target_raise_dollars integer NOT NULL DEFAULT 5000 CHECK (target_raise_dollars >= 0),
    suggested_buyin_dollars integer NOT NULL DEFAULT 100 CHECK (suggested_buyin_dollars >= 0),
    table_sponsor_dollars integer NOT NULL DEFAULT 250 CHECK (table_sponsor_dollars >= 0),
    expected_players integer NOT NULL DEFAULT 60 CHECK (expected_players BETWEEN 2 AND 10000),
    duration_hours numeric(4,1) NOT NULL DEFAULT 3.5,
    cobrand_vendor_name text,
    online_warmup_enabled boolean NOT NULL DEFAULT true,
    blind_structure jsonb NOT NULL DEFAULT '[]'::jsonb,
    rsvp_player_count integer NOT NULL DEFAULT 0 CHECK (rsvp_player_count >= 0),
    sponsor_pledge_count integer NOT NULL DEFAULT 0 CHECK (sponsor_pledge_count >= 0),
    is_public boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.growth_comment_dm_receipts (
    comment_id text PRIMARY KEY,
    platform text NOT NULL CHECK (platform IN ('instagram', 'facebook')),
    keyword_matched text NOT NULL,
    vertical text NOT NULL,
    commenter_id text,
    commenter_handle text,
    media_id text,
    ref_code text NOT NULL,
    dm_status text NOT NULL CHECK (dm_status IN ('queued_dry_run', 'sent', 'failed', 'duplicate_skipped')),
    error_detail text,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.growth_social_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_captured_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_suppressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_venue_demand ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_charity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_comment_dm_receipts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.growth_social_leads FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_captured_leads FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_suppressions FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_venue_demand FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_charity_events FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_comment_dm_receipts FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.growth_social_leads TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.growth_captured_leads TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_suppressions TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.growth_venue_demand TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.growth_charity_events TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.growth_comment_dm_receipts TO service_role;

COMMIT;
