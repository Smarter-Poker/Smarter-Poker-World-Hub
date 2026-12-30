BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Widen growth_social_leads platform CHECK for native cloud-resilient StackExchange & HackerNews harvesters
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
        'web'
    ));

-- 2. Widen growth_social_leads source_kind CHECK for native QA questions and B2B venue demand rows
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
        'manual'
    ));

-- 3. Add claimed_user_id & claimed_at onto growth_league_standings for Career Stats claiming
ALTER TABLE public.growth_league_standings
    ADD COLUMN IF NOT EXISTS claimed_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS claimed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_growth_league_standings_claimed_user
    ON public.growth_league_standings (claimed_user_id)
    WHERE claimed_user_id IS NOT NULL;

-- 4. Closed-loop ?table=<CODE>, ?ref=lf_<id>, and Career-Stats Player Claim conversion RPC
CREATE FUNCTION public.fn_growth_link_table_or_social_conversion(
    p_user_id uuid,
    p_email text DEFAULT NULL,
    p_phone_e164 text DEFAULT NULL,
    p_dealer_code text DEFAULT NULL,
    p_table_code text DEFAULT NULL,
    p_source_ref_code text DEFAULT NULL,
    p_player_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_base jsonb := '{}'::jsonb;
    v_norm_table text := NULLIF(upper(btrim(COALESCE(p_table_code, ''))), '');
    v_norm_ref text := NULLIF(btrim(COALESCE(p_source_ref_code, '')), '');
    v_norm_player text := NULLIF(btrim(COALESCE(p_player_name, '')), '');
    v_norm_player_key text := NULL;
    v_extra_leads integer := 0;
    v_extra_social integer := 0;
    v_claimed_standings integer := 0;
BEGIN
    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'matched_leads', 0);
    END IF;

    v_base := public.fn_growth_link_user_conversion(
        p_user_id,
        p_email,
        p_phone_e164,
        p_dealer_code
    );

    IF v_norm_player IS NOT NULL THEN
        v_norm_player_key := NULLIF(btrim(lower(regexp_replace(v_norm_player, '[^a-zA-Z0-9]+', '_', 'g')), '_'), '');
    END IF;

    -- Link unconverted captured leads matching explicit ?ref=lf_... OR (?table=<CODE> + ?player=<name>)
    IF v_norm_ref IS NOT NULL OR (v_norm_table IS NOT NULL AND v_norm_player IS NOT NULL) THEN
        WITH updated_extra_leads AS (
            UPDATE public.growth_captured_leads
            SET converted_user_id = COALESCE(converted_user_id, p_user_id),
                converted_at = COALESCE(converted_at, now()),
                triage_status = CASE WHEN triage_status = 'suppressed' THEN 'suppressed' ELSE 'converted' END,
                updated_at = now()
            WHERE converted_user_id IS NULL
              AND (
                  (v_norm_ref IS NOT NULL AND lower(COALESCE(source_ref_code, '')) = lower(v_norm_ref))
                  OR (
                      v_norm_table IS NOT NULL
                      AND v_norm_player IS NOT NULL
                      AND (upper(COALESCE(parent_table_code, '')) = v_norm_table OR upper(COALESCE(table_code, '')) = v_norm_table)
                      AND lower(btrim(COALESCE(display_name, ''))) = lower(v_norm_player)
                  )
              )
            RETURNING id
        )
        SELECT count(*) INTO v_extra_leads FROM updated_extra_leads;
    END IF;

    -- Directly promote growth_social_leads matching ?ref=lf_... OR any captured lead converted to p_user_id
    WITH updated_extra_social AS (
        UPDATE public.growth_social_leads s
        SET status = 'converted',
            converted_at = COALESCE(s.converted_at, now()),
            updated_at = now()
        WHERE s.status NOT IN ('suppressed', 'converted')
          AND (
              (v_norm_ref IS NOT NULL AND lower(COALESCE(s.ref_code, '')) = lower(v_norm_ref))
              OR EXISTS (
                  SELECT 1
                  FROM public.growth_captured_leads c
                  WHERE c.converted_user_id = p_user_id
                    AND (
                        s.captured_lead_id = c.id
                        OR (c.source_ref_code IS NOT NULL AND lower(s.ref_code) = lower(c.source_ref_code))
                    )
              )
          )
        RETURNING s.id
    )
    SELECT count(*) INTO v_extra_social FROM updated_extra_social;

    -- Claim matching league standings rows for (?table=<CODE> + ?player=<name>)
    IF v_norm_table IS NOT NULL AND v_norm_player IS NOT NULL THEN
        WITH claimed_rows AS (
            UPDATE public.growth_league_standings
            SET claimed_user_id = p_user_id,
                claimed_at = COALESCE(claimed_at, now()),
                updated_at = now()
            WHERE claimed_user_id IS NULL
              AND (league_code = v_norm_table OR circuit_code = v_norm_table)
              AND (
                  lower(btrim(COALESCE(display_name, ''))) = lower(v_norm_player)
                  OR (v_norm_player_key IS NOT NULL AND lower(COALESCE(player_key, '')) = v_norm_player_key)
              )
            RETURNING id
        )
        SELECT count(*) INTO v_claimed_standings FROM claimed_rows;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'matched_leads', COALESCE((v_base->>'matched_leads')::integer, 0) + v_extra_leads,
        'matched_social', COALESCE((v_base->>'matched_social')::integer, 0) + v_extra_social,
        'claimed_standings', v_claimed_standings,
        'effective_dealer_code', v_base->>'effective_dealer_code',
        'credited_ambassador', COALESCE((v_base->>'credited_ambassador')::boolean, false)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_growth_link_table_or_social_conversion(uuid, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_link_table_or_social_conversion(uuid, text, text, text, text, text, text) TO service_role;

COMMIT;
