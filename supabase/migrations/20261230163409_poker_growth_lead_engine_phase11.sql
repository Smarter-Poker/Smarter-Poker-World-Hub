BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Widen growth_social_leads source_kind CHECK for structured Schema.org Event & state registry harvesters, plus IRS 501(c)(3) enrichment columns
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
        'manual'
    ));

ALTER TABLE public.growth_social_leads
    ADD COLUMN IF NOT EXISTS nonprofit_ein text,
    ADD COLUMN IF NOT EXISTS nonprofit_revenue_dollars bigint;

-- 2. Add unclaimed public directory seeding & organizer claim tracking onto growth_charity_events
ALTER TABLE public.growth_charity_events
    ADD COLUMN IF NOT EXISTS listing_origin text NOT NULL DEFAULT 'organizer_verified',
    ADD COLUMN IF NOT EXISTS source_url text,
    ADD COLUMN IF NOT EXISTS nonprofit_ein text,
    ADD COLUMN IF NOT EXISTS claimed_at timestamptz;

ALTER TABLE public.growth_charity_events
    DROP CONSTRAINT IF EXISTS growth_charity_events_listing_origin_check;
ALTER TABLE public.growth_charity_events
    ADD CONSTRAINT growth_charity_events_listing_origin_check
    CHECK (listing_origin IN ('organizer_verified', 'public_unclaimed'));

-- 3. Add unclaimed public league seeding & year-round Club Arena online warmup club URL onto growth_live_clocks
ALTER TABLE public.growth_live_clocks
    ADD COLUMN IF NOT EXISTS listing_origin text NOT NULL DEFAULT 'organizer_verified',
    ADD COLUMN IF NOT EXISTS source_url text,
    ADD COLUMN IF NOT EXISTS online_warmup_club_url text;

ALTER TABLE public.growth_live_clocks
    DROP CONSTRAINT IF EXISTS growth_live_clocks_listing_origin_check;
ALTER TABLE public.growth_live_clocks
    ADD CONSTRAINT growth_live_clocks_listing_origin_check
    CHECK (listing_origin IN ('organizer_verified', 'public_unclaimed'));

-- 4. Add bounce-rate roster quarantine & server-side Meta CAPI QualifiedLead dedupe timestamps onto growth_captured_leads
ALTER TABLE public.growth_captured_leads
    ADD COLUMN IF NOT EXISTS bounce_count integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS roster_quarantined_at timestamptz,
    ADD COLUMN IF NOT EXISTS meta_capi_qualified_sent_at timestamptz;

COMMIT;
