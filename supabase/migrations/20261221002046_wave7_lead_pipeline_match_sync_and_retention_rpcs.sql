-- Wave 7: Ground-truth Meta Lead Ads pipeline (combining public.meta_lead_ads_intake
-- + smarter_private.lead_contacts), real-time matched_user_id sync back to lead_contacts,
-- and zero-PII Day-1/Day-3/Day-7 provider retention RPC over smarter_private.sp_real_humans.

-- 1. One-time authoritative backfill: mirror existing matched_user_id from
-- public.meta_lead_ads_intake into smarter_private.lead_contacts so Mac Lead
-- Watcher never sends unconverted follow-ups to players who already signed up.
UPDATE smarter_private.lead_contacts lc
SET matched_user_id = m.matched_user_id,
    updated_at = now()
FROM public.meta_lead_ads_intake m
WHERE lc.meta_lead_id = m.leadgen_id
  AND lc.matched_user_id IS NULL
  AND m.matched_user_id IS NOT NULL;

-- 2. New function: mirror future signup matches into smarter_private.lead_contacts
DO $$
BEGIN
    IF to_regprocedure('public.fn_sync_lead_contact_match(text, uuid)') IS NOT NULL THEN
        RAISE EXCEPTION 'public.fn_sync_lead_contact_match(text, uuid) already exists';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_sync_lead_contact_match(
    p_leadgen_id text,
    p_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, smarter_private, pg_temp
AS $$
DECLARE
    v_updated integer := 0;
BEGIN
    IF p_leadgen_id IS NULL OR length(trim(p_leadgen_id)) = 0 OR p_user_id IS NULL THEN
        RETURN false;
    END IF;

    UPDATE smarter_private.lead_contacts
    SET matched_user_id = p_user_id,
        updated_at = now()
    WHERE meta_lead_id = trim(p_leadgen_id)
      AND matched_user_id IS NULL;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_sync_lead_contact_match(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sync_lead_contact_match(text, uuid) TO service_role;

-- 3. New function: combined zero-PII Meta Lead Ads pipeline summary (Resend + Mac Lead Watcher)
DO $$
BEGIN
    IF to_regprocedure('public.fn_lead_pipeline_7d_summary(integer)') IS NOT NULL THEN
        RAISE EXCEPTION 'public.fn_lead_pipeline_7d_summary(integer) already exists';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_lead_pipeline_7d_summary(
    p_window_days integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, smarter_private, pg_temp
AS $$
DECLARE
    v_days integer := GREATEST(1, LEAST(COALESCE(p_window_days, 7), 30));
    v_cut timestamptz := now() - make_interval(days => v_days);
    v_cut24h timestamptz := now() - interval '24 hours';
    v_result jsonb;
BEGIN
    WITH combined AS (
        SELECT
            m.leadgen_id,
            m.created_at,
            (m.welcome_email_sent_at IS NOT NULL OR lc.welcome_email_sent_at IS NOT NULL) AS welcome_sent,
            (m.followup_24h_email_id IS NOT NULL OR lc.followup_24h_sent_at IS NOT NULL) AS f24h_covered,
            (m.followup_72h_email_id IS NOT NULL OR lc.followup_72h_sent_at IS NOT NULL) AS f72h_covered,
            (lc.followup_24h_sent_at IS NOT NULL) AS watcher_f24h,
            (lc.followup_72h_sent_at IS NOT NULL) AS watcher_f72h,
            (lc.bounced_at IS NOT NULL) AS bounced,
            (lc.replied_at IS NOT NULL) AS replied,
            (m.matched_user_id IS NOT NULL OR lc.matched_user_id IS NOT NULL) AS matched,
            (m.followups_cancelled_at IS NOT NULL) AS followups_cancelled,
            (m.encrypted_prefill IS NOT NULL) AS with_prefill,
            COALESCE(NULLIF(trim(m.offer_type), ''), 'unspecified') AS offer_type
        FROM public.meta_lead_ads_intake m
        LEFT JOIN smarter_private.lead_contacts lc ON lc.meta_lead_id = m.leadgen_id
        WHERE m.created_at >= v_cut
    ),
    agg AS (
        SELECT
            count(*)::int AS total,
            count(*) FILTER (WHERE welcome_sent)::int AS welcome_sent,
            count(*) FILTER (WHERE f24h_covered)::int AS f24h_covered,
            count(*) FILTER (WHERE f72h_covered)::int AS f72h_covered,
            count(*) FILTER (WHERE watcher_f24h)::int AS watcher_f24h,
            count(*) FILTER (WHERE watcher_f72h)::int AS watcher_f72h,
            count(*) FILTER (WHERE bounced)::int AS bounced,
            count(*) FILTER (WHERE replied)::int AS replied,
            count(*) FILTER (WHERE matched)::int AS matched,
            count(*) FILTER (WHERE followups_cancelled)::int AS followups_cancelled,
            count(*) FILTER (WHERE with_prefill)::int AS with_prefill,
            count(*) FILTER (WHERE NOT matched AND created_at <= v_cut24h)::int AS unmatched_over_24h,
            count(*) FILTER (WHERE NOT matched AND created_at <= v_cut24h AND NOT f24h_covered)::int AS unmatched_missing_24h
        FROM combined
    ),
    offers AS (
        SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object('offerType', offer_type, 'count', cnt)
                ORDER BY cnt DESC, offer_type ASC
            ),
            '[]'::jsonb
        ) AS by_offer
        FROM (
            SELECT offer_type, count(*)::int AS cnt
            FROM combined
            GROUP BY offer_type
        ) t
    )
    SELECT jsonb_build_object(
        'windowDays', v_days,
        'total', agg.total,
        'welcomeSent', agg.welcome_sent,
        'welcomeRatePct', CASE WHEN agg.total > 0 THEN LEAST(100, round((agg.welcome_sent::numeric / agg.total) * 100)::int) ELSE NULL END,
        'followup24hScheduled', agg.f24h_covered,
        'followup72hScheduled', agg.f72h_covered,
        'watcherFollowup24hSent', agg.watcher_f24h,
        'watcherFollowup72hSent', agg.watcher_f72h,
        'followupScheduleRatePct', CASE WHEN agg.total > 0 THEN LEAST(100, round((agg.f24h_covered::numeric / agg.total) * 100)::int) ELSE NULL END,
        'bounced', agg.bounced,
        'replied', agg.replied,
        'matchedSignups', agg.matched,
        'matchRatePct', CASE WHEN agg.total > 0 THEN LEAST(100, round((agg.matched::numeric / agg.total) * 100)::int) ELSE NULL END,
        'followupsCancelled', agg.followups_cancelled,
        'withPrefill', agg.with_prefill,
        'unmatchedOver24h', agg.unmatched_over_24h,
        'unmatchedMissing24hFollowup', agg.unmatched_missing_24h,
        'byOffer', offers.by_offer
    )
    INTO v_result
    FROM agg, offers;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_lead_pipeline_7d_summary(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_lead_pipeline_7d_summary(integer) TO service_role;

-- 4. New function: zero-PII Day-1 / Day-3 / Day-7 return retention by auth provider
DO $$
BEGIN
    IF to_regprocedure('public.fn_real_human_retention_summary(integer)') IS NOT NULL THEN
        RAISE EXCEPTION 'public.fn_real_human_retention_summary(integer) already exists';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_real_human_retention_summary(
    p_window_days integer DEFAULT 30
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, smarter_private, pg_temp
AS $$
DECLARE
    v_days integer := GREATEST(7, LEAST(COALESCE(p_window_days, 30), 90));
    v_now timestamptz := now();
    v_cut timestamptz := v_now - make_interval(days => v_days);
    v_result jsonb;
BEGIN
    WITH cohort AS (
        SELECT
            CASE
                WHEN lower(COALESCE(u.raw_app_meta_data->>'provider', 'email')) IN ('google', 'facebook')
                    THEN lower(u.raw_app_meta_data->>'provider')
                ELSE 'email'
            END AS provider,
            u.created_at,
            GREATEST(
                COALESCE(u.last_sign_in_at, u.created_at),
                COALESCE(p.last_active, u.created_at)
            ) AS latest_seen_at
        FROM smarter_private.sp_real_humans h
        JOIN auth.users u ON u.id = h.id
        LEFT JOIN public.profiles p ON p.id = h.id
        WHERE u.deleted_at IS NULL
          AND u.created_at >= v_cut
    ),
    by_prov AS (
        SELECT
            provider,
            count(*)::int AS signups,
            count(*) FILTER (WHERE created_at <= v_now - interval '1 day')::int AS d1_eligible,
            count(*) FILTER (WHERE created_at <= v_now - interval '1 day' AND latest_seen_at >= created_at + interval '1 day')::int AS d1_retained,
            count(*) FILTER (WHERE created_at <= v_now - interval '3 days')::int AS d3_eligible,
            count(*) FILTER (WHERE created_at <= v_now - interval '3 days' AND latest_seen_at >= created_at + interval '3 days')::int AS d3_retained,
            count(*) FILTER (WHERE created_at <= v_now - interval '7 days')::int AS d7_eligible,
            count(*) FILTER (WHERE created_at <= v_now - interval '7 days' AND latest_seen_at >= created_at + interval '7 days')::int AS d7_retained
        FROM cohort
        GROUP BY provider
    )
    SELECT jsonb_build_object(
        'windowDays', v_days,
        'providers', COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'provider', provider,
                    'signups', signups,
                    'd1Eligible', d1_eligible,
                    'd1Retained', d1_retained,
                    'd1Pct', CASE WHEN d1_eligible > 0 THEN LEAST(100, round((d1_retained::numeric / d1_eligible) * 100)::int) ELSE NULL END,
                    'd3Eligible', d3_eligible,
                    'd3Retained', d3_retained,
                    'd3Pct', CASE WHEN d3_eligible > 0 THEN LEAST(100, round((d3_retained::numeric / d3_eligible) * 100)::int) ELSE NULL END,
                    'd7Eligible', d7_eligible,
                    'd7Retained', d7_retained,
                    'd7Pct', CASE WHEN d7_eligible > 0 THEN LEAST(100, round((d7_retained::numeric / d7_eligible) * 100)::int) ELSE NULL END
                )
                ORDER BY signups DESC, provider ASC
            ),
            '[]'::jsonb
        )
    )
    INTO v_result
    FROM by_prov;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_real_human_retention_summary(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_real_human_retention_summary(integer) TO service_role;
