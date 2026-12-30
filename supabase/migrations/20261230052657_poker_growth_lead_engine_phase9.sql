BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Widen growth_social_leads platform CHECK for Google News, Bing News, and TwoPlusTwo zero-auth harvesters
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
        'stackexchange',
        'hackernews',
        'google_news',
        'bing_news',
        'twoplustwo',
        'web'
    ));

-- 2. Widen growth_social_leads source_kind CHECK for news_event and forum_thread discoveries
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
        'manual'
    ));

-- 3. Add Step-1 -> Step-2 abandoned setup recovery timestamp & Charity <-> Vendor/Dealer RFP flags onto growth_captured_leads
ALTER TABLE public.growth_captured_leads
    ADD COLUMN IF NOT EXISTS step1_recovery_sent_at timestamptz,
    ADD COLUMN IF NOT EXISTS vendor_rfp_requested boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS vendor_rfp_matched_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_step1_recovery
    ON public.growth_captured_leads (created_at)
    WHERE step_completed = 1 AND step1_recovery_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_vendor_rfp
    ON public.growth_captured_leads (state, created_at DESC)
    WHERE vendor_rfp_requested = true;

-- 4. Add Rainout Rescue live player broadcast & Public Session Recap timestamps onto growth_live_clocks
ALTER TABLE public.growth_live_clocks
    ADD COLUMN IF NOT EXISTS rescue_announced_at timestamptz,
    ADD COLUMN IF NOT EXISTS last_recap_at timestamptz;

-- 5. Atomic city & venue player-demand increment RPC for zero-result /leagues, /charity, and unclaimed venue capture
CREATE FUNCTION public.fn_growth_record_city_demand(
    p_city text,
    p_state text DEFAULT NULL,
    p_venue_slug text DEFAULT NULL,
    p_venue_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean_city text := NULLIF(btrim(COALESCE(p_city, '')), '');
    v_clean_state text := NULLIF(upper(btrim(COALESCE(p_state, ''))), '');
    v_clean_slug text := NULLIF(lower(regexp_replace(btrim(COALESCE(p_venue_slug, '')), '[^a-zA-Z0-9_-]+', '-', 'g')), '');
    v_clean_name text := NULLIF(btrim(COALESCE(p_venue_name, '')), '');
    v_city_slug text := NULL;
    v_venue_key text := NULL;
    v_req_count integer := 0;
    v_alert_ready boolean := false;
BEGIN
    IF v_clean_city IS NULL AND v_clean_slug IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'city_or_venue_required');
    END IF;

    IF v_clean_city IS NULL THEN
        v_clean_city := COALESCE(v_clean_name, v_clean_slug);
    END IF;

    v_city_slug := NULLIF(btrim(regexp_replace(lower(v_clean_city), '[^a-z0-9]+', '-', 'g'), '-'), '');
    IF v_city_slug IS NULL THEN
        v_city_slug := 'general';
    END IF;

    IF v_clean_slug IS NOT NULL THEN
        v_venue_key := 'venue:' || v_clean_slug;
    ELSE
        v_venue_key := 'city:' || v_city_slug || ':' || lower(COALESCE(v_clean_state, 'us'));
    END IF;

    INSERT INTO public.growth_venue_demand (
        venue_key,
        venue_slug,
        venue_name,
        city,
        state,
        player_request_count,
        claim_alert_ready,
        last_requested_at
    )
    VALUES (
        v_venue_key,
        v_clean_slug,
        v_clean_name,
        left(v_clean_city, 120),
        CASE WHEN v_clean_state ~ '^[A-Z]{2}$' THEN v_clean_state ELSE NULL END,
        1,
        false,
        now()
    )
    ON CONFLICT (venue_key) DO UPDATE
    SET player_request_count = public.growth_venue_demand.player_request_count + 1,
        claim_alert_ready = ((public.growth_venue_demand.player_request_count + 1) >= 5),
        venue_name = COALESCE(public.growth_venue_demand.venue_name, EXCLUDED.venue_name),
        venue_slug = COALESCE(public.growth_venue_demand.venue_slug, EXCLUDED.venue_slug),
        last_requested_at = now()
    RETURNING player_request_count, claim_alert_ready
    INTO v_req_count, v_alert_ready;

    RETURN jsonb_build_object(
        'ok', true,
        'venue_key', v_venue_key,
        'player_request_count', v_req_count,
        'claim_alert_ready', v_alert_ready
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_growth_record_city_demand(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_record_city_demand(text, text, text, text) TO service_role;

COMMIT;
