-- Phase 2 Multi-Vertical Poker Growth Lead Engine:
-- Tri-lingual ('en', 'es', 'pt') & Google Play support, Live Synchronized Pocket Blind Clocks
-- & Podium Brag Cards (growth_live_clocks), Freelance Dealer Ambassadors (growth_dealer_ambassadors),
-- Account Conversion Attribution, Recurring Schedules, Non-Cash Charity Prize Mode,
-- and Atomic Postgres Counter & Conversion RPCs.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Widen Phase 1 constraints for Tri-Lingual Portuguese ('pt'), Google Play reviews, and Dealer/Campus roles
ALTER TABLE public.growth_social_leads
    DROP CONSTRAINT IF EXISTS growth_social_leads_language_check;
ALTER TABLE public.growth_social_leads
    ADD CONSTRAINT growth_social_leads_language_check CHECK (language IN ('en', 'es', 'pt'));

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
        'web'
    ));

ALTER TABLE public.growth_captured_leads
    DROP CONSTRAINT IF EXISTS growth_captured_leads_language_check;
ALTER TABLE public.growth_captured_leads
    ADD CONSTRAINT growth_captured_leads_language_check CHECK (language IN ('en', 'es', 'pt'));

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
        'dealer_ambassador',
        'sponsor',
        'player'
    ));

-- 2. Additive Phase 2 columns on growth_captured_leads, growth_charity_events, and growth_venue_demand
ALTER TABLE public.growth_captured_leads
    ADD COLUMN IF NOT EXISTS converted_user_id uuid,
    ADD COLUMN IF NOT EXISTS converted_at timestamptz,
    ADD COLUMN IF NOT EXISTS dealer_referral_code text,
    ADD COLUMN IF NOT EXISTS recurrence_rule text NOT NULL DEFAULT 'none' CHECK (recurrence_rule IN ('none', 'weekly', 'biweekly', 'monthly')),
    ADD COLUMN IF NOT EXISTS recurrence_weekday integer CHECK (recurrence_weekday IS NULL OR (recurrence_weekday BETWEEN 0 AND 6)),
    ADD COLUMN IF NOT EXISTS max_seats integer NOT NULL DEFAULT 9 CHECK (max_seats BETWEEN 2 AND 2000),
    ADD COLUMN IF NOT EXISTS seat_status text NOT NULL DEFAULT 'confirmed' CHECK (seat_status IN ('confirmed', 'waitlist', 'declined')),
    ADD COLUMN IF NOT EXISTS receipt_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_email_lower
    ON public.growth_captured_leads (lower(email))
    WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_phone_e164
    ON public.growth_captured_leads (phone_e164)
    WHERE phone_e164 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_growth_captured_leads_converted_user
    ON public.growth_captured_leads (converted_user_id)
    WHERE converted_user_id IS NOT NULL;

ALTER TABLE public.growth_charity_events
    ADD COLUMN IF NOT EXISTS prize_mode text NOT NULL DEFAULT 'cash_split' CHECK (prize_mode IN ('cash_split', 'prize_in_kind')),
    ADD COLUMN IF NOT EXISTS sponsor_slots jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.growth_venue_demand
    ADD COLUMN IF NOT EXISTS stale_days integer,
    ADD COLUMN IF NOT EXISTS orphan_reason text;

-- 3. Live Synchronized Pocket Blind Clocks & Podium Brag Cards
CREATE TABLE IF NOT EXISTS public.growth_live_clocks (
    table_code text PRIMARY KEY,
    host_lead_id uuid REFERENCES public.growth_captured_leads(id) ON DELETE CASCADE,
    vertical text NOT NULL DEFAULT 'home_games' CHECK (vertical IN (
        'home_games',
        'poker_clubs',
        'charities',
        'online_players',
        'casino_vendors',
        'college_corporate'
    )),
    event_title text NOT NULL DEFAULT 'Poker Night',
    cobrand_vendor_name text,
    current_level integer NOT NULL DEFAULT 1 CHECK (current_level BETWEEN 1 AND 100),
    remaining_seconds integer NOT NULL DEFAULT 1200 CHECK (remaining_seconds BETWEEN 0 AND 86400),
    is_paused boolean NOT NULL DEFAULT true,
    level_started_at timestamptz,
    players_remaining integer CHECK (players_remaining IS NULL OR (players_remaining BETWEEN 0 AND 10000)),
    total_entrants integer CHECK (total_entrants IS NULL OR (total_entrants BETWEEN 0 AND 10000)),
    max_seats integer NOT NULL DEFAULT 9 CHECK (max_seats BETWEEN 2 AND 2000),
    blind_structure jsonb NOT NULL DEFAULT '[]'::jsonb,
    payout_structure jsonb NOT NULL DEFAULT '[]'::jsonb,
    podium_winners jsonb NOT NULL DEFAULT '[]'::jsonb,
    club_arena_rescue_url text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Freelance Dealer & Traveling TD Ambassador Cards (Toke Tracker Integration)
CREATE TABLE IF NOT EXISTS public.growth_dealer_ambassadors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dealer_code text NOT NULL UNIQUE,
    user_id uuid NOT NULL UNIQUE,
    display_name text NOT NULL,
    home_city text,
    home_state text,
    referred_hosts_count integer NOT NULL DEFAULT 0 CHECK (referred_hosts_count >= 0),
    referred_players_count integer NOT NULL DEFAULT 0 CHECK (referred_players_count >= 0),
    referred_clubs_count integer NOT NULL DEFAULT 0 CHECK (referred_clubs_count >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_growth_dealer_ambassadors_code
    ON public.growth_dealer_ambassadors (dealer_code);

ALTER TABLE public.growth_live_clocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_dealer_ambassadors ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.growth_live_clocks FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_dealer_ambassadors FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_live_clocks TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_dealer_ambassadors TO service_role;

-- 5. Atomic Counter & Account-Conversion RPCs (service_role only)
CREATE OR REPLACE FUNCTION public.fn_growth_increment_venue_demand(
    p_venue_key text,
    p_venue_slug text,
    p_venue_name text,
    p_city text,
    p_state text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.growth_venue_demand;
BEGIN
    IF p_venue_key IS NULL OR btrim(p_venue_key) = '' THEN
        RETURN NULL;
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
        btrim(p_venue_key),
        NULLIF(btrim(COALESCE(p_venue_slug, '')), ''),
        NULLIF(btrim(COALESCE(p_venue_name, '')), ''),
        COALESCE(NULLIF(btrim(COALESCE(p_city, '')), ''), 'Local Area'),
        NULLIF(btrim(COALESCE(p_state, '')), ''),
        1,
        false,
        now()
    )
    ON CONFLICT (venue_key) DO UPDATE SET
        player_request_count = public.growth_venue_demand.player_request_count + 1,
        claim_alert_ready = (public.growth_venue_demand.player_request_count + 1) >= 3,
        venue_name = COALESCE(EXCLUDED.venue_name, public.growth_venue_demand.venue_name),
        state = COALESCE(EXCLUDED.state, public.growth_venue_demand.state),
        last_requested_at = now()
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'venue_key', v_row.venue_key,
        'player_request_count', v_row.player_request_count,
        'claim_alert_ready', v_row.claim_alert_ready
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_growth_increment_event_counters(
    p_table_code text,
    p_invite_delta integer DEFAULT 0,
    p_rsvp_delta integer DEFAULT 0,
    p_sponsor_delta integer DEFAULT 0,
    p_sponsor_slot jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_invites integer := 0;
    v_rsvps integer := 0;
    v_sponsors integer := 0;
BEGIN
    IF p_table_code IS NULL OR btrim(p_table_code) = '' THEN
        RETURN jsonb_build_object('ok', false);
    END IF;

    IF COALESCE(p_invite_delta, 0) <> 0 THEN
        UPDATE public.growth_captured_leads
        SET invite_count = GREATEST(0, invite_count + p_invite_delta),
            updated_at = now()
        WHERE table_code = btrim(p_table_code)
        RETURNING invite_count INTO v_invites;
    END IF;

    IF COALESCE(p_rsvp_delta, 0) <> 0 OR COALESCE(p_sponsor_delta, 0) <> 0 OR p_sponsor_slot IS NOT NULL THEN
        UPDATE public.growth_charity_events
        SET rsvp_player_count = GREATEST(0, rsvp_player_count + COALESCE(p_rsvp_delta, 0)),
            sponsor_pledge_count = GREATEST(0, sponsor_pledge_count + COALESCE(p_sponsor_delta, 0)),
            sponsor_slots = CASE
                WHEN p_sponsor_slot IS NOT NULL AND jsonb_array_length(sponsor_slots) < 100
                THEN sponsor_slots || jsonb_build_array(p_sponsor_slot)
                ELSE sponsor_slots
            END,
            updated_at = now()
        WHERE table_code = btrim(p_table_code)
        RETURNING rsvp_player_count, sponsor_pledge_count INTO v_rsvps, v_sponsors;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'invite_count', COALESCE(v_invites, 0),
        'rsvp_player_count', COALESCE(v_rsvps, 0),
        'sponsor_pledge_count', COALESCE(v_sponsors, 0)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_growth_link_user_conversion(
    p_user_id uuid,
    p_email text DEFAULT NULL,
    p_phone_e164 text DEFAULT NULL,
    p_dealer_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_norm_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
    v_norm_phone text := NULLIF(btrim(COALESCE(p_phone_e164, '')), '');
    v_norm_dealer text := NULLIF(upper(btrim(COALESCE(p_dealer_code, ''))), '');
    v_matched_leads integer := 0;
    v_matched_social integer := 0;
BEGIN
    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'matched_leads', 0);
    END IF;

    IF v_norm_email IS NOT NULL OR v_norm_phone IS NOT NULL THEN
        WITH updated_leads AS (
            UPDATE public.growth_captured_leads
            SET converted_user_id = COALESCE(converted_user_id, p_user_id),
                converted_at = COALESCE(converted_at, now()),
                dealer_referral_code = COALESCE(dealer_referral_code, v_norm_dealer),
                updated_at = now()
            WHERE (v_norm_email IS NOT NULL AND lower(email) = v_norm_email)
               OR (v_norm_phone IS NOT NULL AND phone_e164 = v_norm_phone)
            RETURNING id, source_ref_code, role_type, dealer_referral_code
        )
        SELECT count(*) INTO v_matched_leads FROM updated_leads;

        WITH updated_social AS (
            UPDATE public.growth_social_leads s
            SET status = 'converted',
                converted_at = COALESCE(s.converted_at, now()),
                updated_at = now()
            FROM public.growth_captured_leads c
            WHERE c.converted_user_id = p_user_id
              AND (s.captured_lead_id = c.id OR (c.source_ref_code IS NOT NULL AND s.ref_code = c.source_ref_code))
              AND s.status <> 'suppressed'
            RETURNING s.id
        )
        SELECT count(*) INTO v_matched_social FROM updated_social;
    END IF;

    IF v_norm_dealer IS NOT NULL THEN
        UPDATE public.growth_dealer_ambassadors
        SET referred_players_count = referred_players_count + 1,
            updated_at = now()
        WHERE dealer_code = v_norm_dealer AND user_id <> p_user_id;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'matched_leads', v_matched_leads,
        'matched_social', v_matched_social
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_growth_increment_venue_demand(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_increment_venue_demand(text, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.fn_growth_increment_event_counters(text, integer, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_increment_event_counters(text, integer, integer, integer, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.fn_growth_link_user_conversion(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_link_user_conversion(uuid, text, text, text) TO service_role;

COMMIT;
