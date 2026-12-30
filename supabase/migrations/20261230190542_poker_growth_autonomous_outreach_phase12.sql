BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Autonomous Lead Scraping, Deep Website Contact Extraction & Zero-Human-Intervention Outreach Queue
CREATE TABLE IF NOT EXISTS public.growth_auto_outreach_queue (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dedupe_key text NOT NULL UNIQUE,
    tracking_token text NOT NULL UNIQUE,
    prospect_email text NOT NULL,
    prospect_phone text,
    prospect_name text NOT NULL,
    organization_name text,
    vertical text NOT NULL CHECK (vertical IN (
        'home_games',
        'poker_clubs',
        'charities',
        'online_players',
        'casino_vendors',
        'college_corporate',
        'bar_leagues',
        'creators'
    )),
    source_type text NOT NULL CHECK (source_type IN (
        'poker_venue_website',
        'social_lead_website',
        'charity_event_website',
        'league_website',
        'vendor_website',
        'club_website',
        'public_web_scrape'
    )),
    source_url text,
    website_url text,
    venue_id integer,
    social_lead_id uuid REFERENCES public.growth_social_leads(id) ON DELETE SET NULL,
    captured_lead_id uuid REFERENCES public.growth_captured_leads(id) ON DELETE SET NULL,
    city text,
    state text,
    prebuilt_asset_url text,
    demo_url text,
    outreach_status text NOT NULL DEFAULT 'queued' CHECK (outreach_status IN (
        'queued',
        'sending',
        'touch1_sent',
        'touch2_sent',
        'clicked',
        'replied',
        'claimed',
        'converted',
        'bounced',
        'unsubscribed',
        'skipped',
        'failed'
    )),
    touch_count integer NOT NULL DEFAULT 0 CHECK (touch_count >= 0),
    touch1_sent_at timestamptz,
    touch2_sent_at timestamptz,
    next_touch_after timestamptz,
    first_clicked_at timestamptz,
    last_clicked_at timestamptz,
    click_count integer NOT NULL DEFAULT 0 CHECK (click_count >= 0),
    replied_at timestamptz,
    resend_message_id text,
    last_error text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_queue_dispatch
    ON public.growth_auto_outreach_queue (outreach_status, next_touch_after, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_queue_email
    ON public.growth_auto_outreach_queue (lower(prospect_email));

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_queue_venue
    ON public.growth_auto_outreach_queue (venue_id)
    WHERE venue_id IS NOT NULL;

ALTER TABLE public.growth_auto_outreach_queue ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.growth_auto_outreach_queue FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_auto_outreach_queue TO service_role;

-- 2. Additive autonomous website crawler tracking on poker_venues
ALTER TABLE public.poker_venues
    ADD COLUMN IF NOT EXISTS last_outreach_crawled_at timestamptz,
    ADD COLUMN IF NOT EXISTS outreach_email_source text;

CREATE INDEX IF NOT EXISTS idx_poker_venues_unclaimed_outreach_crawl
    ON public.poker_venues (last_outreach_crawled_at ASC NULLS FIRST, id ASC)
    WHERE is_active = true AND website IS NOT NULL;

-- 3. Additive deep website contact extraction & auto-outreach tracking on growth_social_leads
ALTER TABLE public.growth_social_leads
    ADD COLUMN IF NOT EXISTS deep_crawled_at timestamptz,
    ADD COLUMN IF NOT EXISTS extracted_email text,
    ADD COLUMN IF NOT EXISTS extracted_website text,
    ADD COLUMN IF NOT EXISTS auto_contacted_at timestamptz;

ALTER TABLE public.growth_social_leads
    DROP CONSTRAINT IF EXISTS growth_social_leads_source_kind_check;
ALTER TABLE public.growth_social_leads
    ADD CONSTRAINT growth_social_leads_source_kind_check CHECK (source_kind IN (
        'post',
        'comment',
        'group_post',
        'listing',
        'review',
        'inbound_comment',
        'inbound_keyword',
        'rss_feed',
        'charity_calendar',
        'event_feed',
        'streamer_directory',
        'bar_prospect',
        'youtube_comment',
        'qa_question',
        'venue_b2b',
        'news_event',
        'forum_thread',
        'event_schema',
        'state_registry',
        'website_scrape',
        'manual'
    ));

CREATE INDEX IF NOT EXISTS idx_growth_social_leads_deep_crawl
    ON public.growth_social_leads (deep_crawled_at ASC NULLS FIRST, whale_score DESC, created_at DESC);

COMMIT;
