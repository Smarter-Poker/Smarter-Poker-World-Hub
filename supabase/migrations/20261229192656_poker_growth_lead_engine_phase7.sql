BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Widen growth_captured_leads triage_status CHECK to support native 'converted' and 'snoozed'
ALTER TABLE public.growth_captured_leads
    DROP CONSTRAINT IF EXISTS growth_captured_leads_triage_status_check;
ALTER TABLE public.growth_captured_leads
    ADD CONSTRAINT growth_captured_leads_triage_status_check CHECK (triage_status IN (
        'new',
        'contacted',
        'vip_starred',
        'snooze_7d',
        'snoozed',
        'converted',
        'suppressed'
    ));

UPDATE public.growth_captured_leads
SET triage_status = 'converted'
WHERE converted_user_id IS NOT NULL
  AND triage_status NOT IN ('suppressed', 'converted');

-- 2. Widen growth_social_leads source_kind CHECK to cover all harvester source kinds natively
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
        'manual'
    ));

-- 3. Add indexed digest/playbook watermark columns on growth_social_leads to eliminate top-N query starvation
ALTER TABLE public.growth_social_leads
    ADD COLUMN IF NOT EXISTS hourly_digest_included_at timestamptz,
    ADD COLUMN IF NOT EXISTS morning_playbook_included_at timestamptz;

UPDATE public.growth_social_leads
SET
    hourly_digest_included_at = CASE
        WHEN btrim(COALESCE(admin_notes, '')) ~ '^\{.*\}$'
         AND ((admin_notes::jsonb)->>'hourlyDigestIncludedAt') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        THEN ((admin_notes::jsonb)->>'hourlyDigestIncludedAt')::timestamptz
        ELSE hourly_digest_included_at
    END,
    morning_playbook_included_at = CASE
        WHEN btrim(COALESCE(admin_notes, '')) ~ '^\{.*\}$'
         AND ((admin_notes::jsonb)->>'morningPlaybookIncludedAt') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        THEN ((admin_notes::jsonb)->>'morningPlaybookIncludedAt')::timestamptz
        ELSE morning_playbook_included_at
    END
WHERE admin_notes LIKE '%DigestIncludedAt%' OR admin_notes LIKE '%PlaybookIncludedAt%';

CREATE INDEX IF NOT EXISTS idx_growth_social_leads_undigested_hourly
    ON public.growth_social_leads (whale_score DESC, created_at DESC)
    WHERE hourly_digest_included_at IS NULL AND status <> 'suppressed';

CREATE INDEX IF NOT EXISTS idx_growth_social_leads_undigested_morning
    ON public.growth_social_leads (whale_score DESC, created_at DESC)
    WHERE morning_playbook_included_at IS NULL AND status = 'found';

-- 4. Per-user idempotent referral attribution ledger on growth_dealer_ambassadors
ALTER TABLE public.growth_dealer_ambassadors
    ADD COLUMN IF NOT EXISTS converted_referral_users uuid[] NOT NULL DEFAULT '{}'::uuid[];

-- 5. Purge non-poker Meetup/Eventbrite App Store noise and migrate legacy iTunes review URLs to live apps.apple.com URLs
DELETE FROM public.growth_social_leads
WHERE platform = 'app_store'
  AND (COALESCE(why_fit, '') LIKE 'Meetup %' OR COALESCE(why_fit, '') LIKE 'Eventbrite %')
  AND COALESCE(raw_text, '') !~* '\m(poker|holdem|hold''em|plo|omaha)\M';

UPDATE public.growth_social_leads
SET post_url = CASE
        WHEN COALESCE(why_fit, '') LIKE 'ClubGG%'
            THEN 'https://apps.apple.com/us/app/id1529839330?see-all=reviews#review-' || regexp_replace(post_url, '^.*/id', '')
        WHEN COALESCE(why_fit, '') LIKE 'PokerBros%'
            THEN 'https://apps.apple.com/us/app/id1463376042?see-all=reviews#review-' || regexp_replace(post_url, '^.*/id', '')
        WHEN COALESCE(why_fit, '') LIKE 'PokerAtlas%'
            THEN 'https://apps.apple.com/us/app/id438847152?see-all=reviews#review-' || regexp_replace(post_url, '^.*/id', '')
        ELSE 'https://apps.apple.com/us/app/id1463376042?see-all=reviews#review-' || md5(post_url)
    END,
    updated_at = now()
WHERE platform = 'app_store'
  AND post_url LIKE 'https://itunes.apple.com/%';

-- 6. Pinned replacement of fn_growth_link_user_conversion (pre-captured partner credit, role-aware counts, per-user idempotency)
DO $$
BEGIN
    IF md5(pg_get_functiondef('public.fn_growth_link_user_conversion(uuid, text, text, text)'::regprocedure)) <> '57d8258a5634aea51a1c7ac535272718' THEN
        RAISE EXCEPTION 'Pinned body hash mismatch on public.fn_growth_link_user_conversion(uuid, text, text, text)';
    END IF;
END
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
    v_effective_dealer text := NULL;
    v_matched_leads integer := 0;
    v_matched_social integer := 0;
    v_has_host_role boolean := false;
    v_has_club_role boolean := false;
    v_credited_ambassador boolean := false;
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
                triage_status = CASE WHEN triage_status = 'suppressed' THEN 'suppressed' ELSE 'converted' END,
                updated_at = now()
            WHERE (v_norm_email IS NOT NULL AND lower(email) = v_norm_email)
               OR (v_norm_phone IS NOT NULL AND phone_e164 = v_norm_phone)
            RETURNING
                id,
                source_ref_code,
                role_type,
                upper(btrim(COALESCE(dealer_referral_code, ''))) AS resolved_dealer
        )
        SELECT
            count(*),
            NULLIF(MAX(NULLIF(resolved_dealer, '')), ''),
            COALESCE(bool_or(role_type IN ('host', 'bar_league_host', 'campus_organizer', 'charity_organizer', 'vendor_operator', 'creator_partner')), false),
            COALESCE(bool_or(role_type = 'club_manager'), false)
        INTO v_matched_leads, v_effective_dealer, v_has_host_role, v_has_club_role
        FROM updated_leads;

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

    v_effective_dealer := COALESCE(v_norm_dealer, v_effective_dealer);

    IF v_effective_dealer IS NOT NULL THEN
        UPDATE public.growth_dealer_ambassadors
        SET referred_players_count = referred_players_count + 1,
            referred_hosts_count = referred_hosts_count + CASE WHEN v_has_host_role THEN 1 ELSE 0 END,
            referred_clubs_count = referred_clubs_count + CASE WHEN v_has_club_role THEN 1 ELSE 0 END,
            converted_referral_users = array_append(converted_referral_users, p_user_id),
            updated_at = now()
        WHERE dealer_code = v_effective_dealer
          AND (user_id IS NULL OR user_id <> p_user_id)
          AND NOT (p_user_id = ANY(converted_referral_users));

        v_credited_ambassador := FOUND;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'matched_leads', v_matched_leads,
        'matched_social', v_matched_social,
        'effective_dealer_code', v_effective_dealer,
        'credited_ambassador', v_credited_ambassador
    );
END;
$$;

-- 7. Atomic QR Scan Telemetry RPC (upserts clock row when host has not opened /tv/[code] yet & prevents payout_structure JSONB races)
CREATE FUNCTION public.fn_growth_record_qr_scan(
    p_table_code text,
    p_surface text DEFAULT 'direct'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := upper(btrim(COALESCE(p_table_code, '')));
    v_surface text := lower(btrim(COALESCE(p_surface, 'direct')));
    v_host_id uuid := NULL;
    v_vertical text := 'home_games';
    v_title text := 'Verified Poker Table';
    v_max_seats integer := 9;
    v_existing_payouts jsonb := '[]'::jsonb;
    v_clean_payouts jsonb := '[]'::jsonb;
    v_meta jsonb := NULL;
    v_by_surface jsonb := '{}'::jsonb;
    v_prev_surface_cnt integer := 0;
    v_next_total integer := 1;
    v_elem jsonb;
BEGIN
    IF v_code = '' OR v_code !~ '^[A-Z0-9-]{4,24}$' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'invalid_table_code');
    END IF;

    IF v_surface NOT IN ('qr_tent', 'tv_bug', 'obs_overlay', 'brag_card', 'direct') THEN
        v_surface := 'direct';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.growth_live_clocks WHERE table_code = v_code) THEN
        SELECT id, vertical, COALESCE(NULLIF(btrim(organization_name), ''), NULLIF(btrim(display_name), ''), 'Poker Night'), COALESCE(max_seats, 9)
        INTO v_host_id, v_vertical, v_title, v_max_seats
        FROM public.growth_captured_leads
        WHERE table_code = v_code
        LIMIT 1;

        IF v_host_id IS NULL THEN
            SELECT organizer_lead_id, 'charities', COALESCE(NULLIF(btrim(event_title), ''), 'Charity Poker Night'), LEAST(2000, GREATEST(2, COALESCE(expected_players, 60)))
            INTO v_host_id, v_vertical, v_title, v_max_seats
            FROM public.growth_charity_events
            WHERE table_code = v_code
            LIMIT 1;
        END IF;

        IF v_host_id IS NULL THEN
            v_vertical := CASE
                WHEN v_code LIKE 'PC-%' THEN 'poker_clubs'
                WHEN v_code LIKE 'CH-%' OR v_code LIKE 'CP-%' THEN 'charities'
                WHEN v_code LIKE 'OP-%' THEN 'online_players'
                WHEN v_code LIKE 'VN-%' OR v_code LIKE 'CV-%' THEN 'casino_vendors'
                WHEN v_code LIKE 'CC-%' OR v_code LIKE 'CM-%' THEN 'college_corporate'
                WHEN v_code LIKE 'BL-%' THEN 'bar_leagues'
                WHEN v_code LIKE 'CR-%' THEN 'creators'
                ELSE 'home_games'
            END;
        END IF;

        INSERT INTO public.growth_live_clocks (
            table_code, host_lead_id, vertical, event_title, max_seats, is_public_league, payout_structure, qr_scans_count
        )
        VALUES (
            v_code,
            v_host_id,
            v_vertical,
            v_title,
            LEAST(2000, GREATEST(2, COALESCE(v_max_seats, 9))),
            (v_vertical = 'bar_leagues'),
            '[]'::jsonb,
            0
        )
        ON CONFLICT (table_code) DO NOTHING;
    END IF;

    SELECT COALESCE(payout_structure, '[]'::jsonb), COALESCE(qr_scans_count, 0)
    INTO v_existing_payouts, v_next_total
    FROM public.growth_live_clocks
    WHERE table_code = v_code
    FOR UPDATE;

    IF jsonb_typeof(v_existing_payouts) = 'array' THEN
        FOR v_elem IN SELECT value FROM jsonb_array_elements(v_existing_payouts)
        LOOP
            IF jsonb_typeof(v_elem) = 'object' AND COALESCE((v_elem->>'__clockMeta')::boolean, false) THEN
                v_meta := v_elem;
            ELSE
                v_clean_payouts := v_clean_payouts || jsonb_build_array(v_elem);
            END IF;
        END LOOP;
    END IF;

    IF v_meta IS NULL THEN
        v_meta := jsonb_build_object('__clockMeta', true);
    END IF;

    IF jsonb_typeof(v_meta->'qr_scans_by_surface') = 'object' THEN
        v_by_surface := v_meta->'qr_scans_by_surface';
    END IF;

    v_prev_surface_cnt := GREATEST(0, COALESCE((v_by_surface->>v_surface)::integer, 0));
    v_by_surface := jsonb_set(v_by_surface, ARRAY[v_surface], to_jsonb(v_prev_surface_cnt + 1), true);
    v_next_total := GREATEST(v_next_total, COALESCE((v_meta->>'qr_scans_total')::integer, 0)) + 1;

    v_meta := v_meta || jsonb_build_object(
        '__clockMeta', true,
        'qr_scans_total', v_next_total,
        'qr_scans_by_surface', v_by_surface
    );

    UPDATE public.growth_live_clocks
    SET payout_structure = v_clean_payouts || jsonb_build_array(v_meta),
        qr_scans_count = v_next_total,
        updated_at = now()
    WHERE table_code = v_code;

    RETURN jsonb_build_object(
        'ok', true,
        'table_code', v_code,
        'surface', v_surface,
        'qr_scans_total', v_next_total,
        'qr_scans_by_surface', v_by_surface
    );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_growth_link_user_conversion(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_link_user_conversion(uuid, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.fn_growth_record_qr_scan(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_record_qr_scan(text, text) TO service_role;

COMMIT;
