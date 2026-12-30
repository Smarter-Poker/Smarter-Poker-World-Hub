BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Phase 13 Autonomous Outreach Scale, Scanner-Proof Telemetry, MX Pacer, Alternate Fallback & Demo Attribution
ALTER TABLE public.growth_auto_outreach_queue
    ADD COLUMN IF NOT EXISTS series_id integer,
    ADD COLUMN IF NOT EXISTS human_click_count integer NOT NULL DEFAULT 0 CHECK (human_click_count >= 0),
    ADD COLUMN IF NOT EXISTS scanner_prefetch_count integer NOT NULL DEFAULT 0 CHECK (scanner_prefetch_count >= 0),
    ADD COLUMN IF NOT EXISTS demo_launched_at timestamptz,
    ADD COLUMN IF NOT EXISTS demo_surfaces_explored text[] NOT NULL DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS alternate_emails text[] NOT NULL DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS fallback_attempted boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS mx_verified_at timestamptz,
    ADD COLUMN IF NOT EXISTS recipient_domain text;

ALTER TABLE public.growth_auto_outreach_queue
    DROP CONSTRAINT IF EXISTS growth_auto_outreach_queue_source_type_check;

ALTER TABLE public.growth_auto_outreach_queue
    ADD CONSTRAINT growth_auto_outreach_queue_source_type_check CHECK (source_type IN (
        'poker_venue_website',
        'social_lead_website',
        'charity_event_website',
        'league_website',
        'vendor_website',
        'club_website',
        'public_web_scrape',
        'poker_series_website',
        'propublica_nonprofit',
        'creator_channel',
        'meetup_event_website'
    ));

UPDATE public.growth_auto_outreach_queue
SET recipient_domain = NULLIF(split_part(lower(trim(prospect_email)), '@', 2), '')
WHERE recipient_domain IS NULL AND prospect_email LIKE '%@%';

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_queue_domain_pacer
    ON public.growth_auto_outreach_queue (recipient_domain, touch1_sent_at DESC)
    WHERE recipient_domain IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_queue_series
    ON public.growth_auto_outreach_queue (series_id)
    WHERE series_id IS NOT NULL;

-- 2. Missing-Website Venue Discovery & Contact-Form URL Backfill on poker_venues
ALTER TABLE public.poker_venues
    ADD COLUMN IF NOT EXISTS contact_form_url text,
    ADD COLUMN IF NOT EXISTS website_discovery_attempted_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_poker_venues_missing_website_discovery
    ON public.poker_venues (website_discovery_attempted_at ASC NULLS FIRST, id ASC)
    WHERE is_active = true AND website IS NULL;

-- 3. Autonomous Tournament Series Outreach Tracking on poker_series
ALTER TABLE public.poker_series
    ADD COLUMN IF NOT EXISTS last_outreach_crawled_at timestamptz,
    ADD COLUMN IF NOT EXISTS contact_email text;

CREATE INDEX IF NOT EXISTS idx_poker_series_outreach_crawl
    ON public.poker_series (last_outreach_crawled_at ASC NULLS FIRST, start_date ASC)
    WHERE COALESCE(is_suppressed, false) = false;

COMMIT;
