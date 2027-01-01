BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. 7-Day Persistent DNS MX & Null-MX Verdict Cache
CREATE TABLE IF NOT EXISTS public.growth_mx_domain_cache (
    domain text PRIMARY KEY,
    mx_valid boolean NOT NULL DEFAULT false,
    mx_reason text NOT NULL DEFAULT 'unknown' CHECK (mx_reason IN (
        'mx_ok',
        'implicit_a_ok',
        'rfc7505_null_mx',
        'no_mx_or_a',
        'dns_error',
        'unknown'
    )),
    primary_exchange text,
    checked_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

CREATE INDEX IF NOT EXISTS idx_growth_mx_domain_cache_expires
    ON public.growth_mx_domain_cache (expires_at);

ALTER TABLE public.growth_mx_domain_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.growth_mx_domain_cache FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_mx_domain_cache TO service_role;

-- 2. Phase 14 Autonomous Outreach Post-Demo Follow-Up, Custom Mirror, Timezone, Referral & Smart-Reply Columns
ALTER TABLE public.growth_auto_outreach_queue
    ADD COLUMN IF NOT EXISTS demo_followup_sent_at timestamptz,
    ADD COLUMN IF NOT EXISTS custom_mirror_requested_at timestamptz,
    ADD COLUMN IF NOT EXISTS prospect_timezone text,
    ADD COLUMN IF NOT EXISTS referred_email text,
    ADD COLUMN IF NOT EXISTS reply_intent text,
    ADD COLUMN IF NOT EXISTS smart_reply_draft text;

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
        'meetup_event_website',
        'poker_tour_registry',
        'bar_league_network',
        'charitable_gaming_supplier',
        'inbound_referral',
        'facebook_page_rescue'
    ));

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_demo_followup
    ON public.growth_auto_outreach_queue (demo_launched_at)
    WHERE demo_launched_at IS NOT NULL AND demo_followup_sent_at IS NULL;

-- 3. Extractor-Version Watermarks, Website Health Self-Healing & Tour Registry Columns
ALTER TABLE public.poker_venues
    ADD COLUMN IF NOT EXISTS outreach_extractor_version integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS website_health_status text;

ALTER TABLE public.poker_series
    ADD COLUMN IF NOT EXISTS outreach_extractor_version integer NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF to_regclass('public.tour_source_registry') IS NOT NULL THEN
        ALTER TABLE public.tour_source_registry
            ADD COLUMN IF NOT EXISTS last_outreach_crawled_at timestamptz,
            ADD COLUMN IF NOT EXISTS contact_email text,
            ADD COLUMN IF NOT EXISTS outreach_extractor_version integer NOT NULL DEFAULT 0;
    END IF;
END $$;

-- 4. Reset Zero-Email Previously Crawled Venues/Series & Heal Corrupted Movie-Theatre URL (#18, #3)
UPDATE public.poker_venues
SET website = NULL,
    website_discovery_attempted_at = NULL,
    last_outreach_crawled_at = NULL,
    website_health_status = 'healed_off_topic'
WHERE website ILIKE '%harkins.com%';

UPDATE public.poker_venues
SET last_outreach_crawled_at = NULL
WHERE (email IS NULL OR btrim(email) = '')
  AND last_outreach_crawled_at IS NOT NULL;

UPDATE public.poker_series
SET last_outreach_crawled_at = NULL
WHERE (contact_email IS NULL OR btrim(contact_email) = '')
  AND last_outreach_crawled_at IS NOT NULL;

COMMIT;
