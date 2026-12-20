-- Wave 4a: Single-RPC real-human signup activity rollup over smarter_private.sp_real_humans
-- and authoritative first_hand_played backfill for club_invite_ticket_queue.

UPDATE public.club_invite_ticket_queue q
SET first_hand_played = true,
    updated_at = now()
WHERE q.first_hand_played = false
  AND (
      EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = q.user_id
            AND COALESCE(p.total_hands_played, 0) > 0
      )
      OR EXISTS (
          SELECT 1
          FROM public.ca_hand_player_stat s
          WHERE s.user_id = q.user_id
      )
  );

-- Declare new function explicitly per a-replaced-function-pins-its-installed-body.law
DO $$
BEGIN
    IF to_regprocedure('public.fn_real_human_signup_activity(integer, integer, boolean)') IS NOT NULL THEN
        RAISE EXCEPTION 'public.fn_real_human_signup_activity(integer, integer, boolean) already exists';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_real_human_signup_activity(
    p_window_days integer DEFAULT 7,
    p_recent_limit integer DEFAULT 50,
    p_exclude_example_domains boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, smarter_private, pg_temp
AS $$
DECLARE
    v_window_days integer := GREATEST(1, LEAST(COALESCE(p_window_days, 7), 30));
    v_recent_limit integer := GREATEST(1, LEAST(COALESCE(p_recent_limit, 50), 200));
    v_now timestamptz := now();
    v_cut_15m timestamptz := v_now - interval '15 minutes';
    v_cut_1h  timestamptz := v_now - interval '1 hour';
    v_cut_24h timestamptz := v_now - interval '24 hours';
    v_cut_48h timestamptz := v_now - interval '48 hours';
    v_cut_win timestamptz := v_now - make_interval(days => v_window_days);
    v_cut_2win timestamptz := v_now - make_interval(days => v_window_days * 2);
    v_result jsonb;
BEGIN
    WITH auth_base AS (
        SELECT
            u.id,
            u.created_at,
            u.email_confirmed_at,
            u.deleted_at,
            COALESCE(u.is_anonymous, false) AS is_anonymous,
            u.raw_app_meta_data,
            u.raw_user_meta_data,
            (h.id IS NOT NULL) AS is_real_human
        FROM auth.users u
        LEFT JOIN smarter_private.sp_real_humans h ON h.id = u.id
        WHERE u.deleted_at IS NULL
    ),
    counts AS (
        SELECT
            count(*) FILTER (WHERE is_real_human AND created_at >= v_cut_15m) AS new_users_15m,
            count(*) FILTER (WHERE is_real_human AND created_at >= v_cut_1h) AS new_users_1h,
            count(*) FILTER (WHERE is_real_human AND created_at >= v_cut_24h) AS new_users_24h,
            count(*) FILTER (WHERE is_real_human AND created_at >= v_cut_48h AND created_at < v_cut_24h) AS prior_24h,
            count(*) FILTER (WHERE is_real_human AND created_at >= v_cut_win) AS new_users_7d,
            count(*) FILTER (WHERE is_real_human AND created_at >= v_cut_2win AND created_at < v_cut_win) AS prior_7d,
            max(created_at) FILTER (WHERE is_real_human) AS last_signup_at,
            count(*) FILTER (WHERE NOT is_real_human) AS excluded_total,
            count(*) FILTER (WHERE NOT is_real_human AND created_at >= v_cut_24h) AS excluded_24h,
            count(*) FILTER (WHERE NOT is_real_human AND created_at >= v_cut_win) AS excluded_7d
        FROM auth_base
    ),
    window_humans AS (
        SELECT
            b.id,
            b.created_at,
            b.email_confirmed_at,
            COALESCE(NULLIF(trim(b.raw_app_meta_data->>'provider'), ''), 'email') AS provider,
            b.raw_app_meta_data->>'email_ownership' AS email_ownership,
            jsonb_strip_nulls(jsonb_build_object(
                'acquisition_utm_source', b.raw_user_meta_data->>'acquisition_utm_source',
                'acquisition_utm_medium', b.raw_user_meta_data->>'acquisition_utm_medium',
                'acquisition_utm_campaign', b.raw_user_meta_data->>'acquisition_utm_campaign',
                'acquisition_utm_content', b.raw_user_meta_data->>'acquisition_utm_content',
                'acquisition_utm_term', b.raw_user_meta_data->>'acquisition_utm_term',
                'acquisition_landing_path', b.raw_user_meta_data->>'acquisition_landing_path',
                'acquisition_referrer', b.raw_user_meta_data->>'acquisition_referrer',
                'acquisition_fbclid', b.raw_user_meta_data->>'acquisition_fbclid',
                'acquisition_gclid', b.raw_user_meta_data->>'acquisition_gclid',
                'acquisition_ttclid', b.raw_user_meta_data->>'acquisition_ttclid',
                'acquisition_msclkid', b.raw_user_meta_data->>'acquisition_msclkid',
                'acquisition_captured_at', b.raw_user_meta_data->>'acquisition_captured_at',
                'utm_source', b.raw_user_meta_data->>'utm_source',
                'utm_medium', b.raw_user_meta_data->>'utm_medium',
                'utm_campaign', b.raw_user_meta_data->>'utm_campaign',
                'utm_content', b.raw_user_meta_data->>'utm_content',
                'utm_term', b.raw_user_meta_data->>'utm_term',
                'first_landing_path', b.raw_user_meta_data->>'first_landing_path',
                'landing_path', b.raw_user_meta_data->>'landing_path',
                'referrer', b.raw_user_meta_data->>'referrer',
                'seo_source', b.raw_user_meta_data->>'seo_source',
                'unlock_key', b.raw_user_meta_data->>'unlock_key',
                'experiment_variant', b.raw_user_meta_data->>'experiment_variant',
                'club_invite_code', b.raw_user_meta_data->>'club_invite_code',
                'referral_player_number', b.raw_user_meta_data->>'referral_player_number',
                'referred_by', b.raw_user_meta_data->>'referred_by'
            )) AS user_metadata,
            jsonb_strip_nulls(jsonb_build_object(
                'provider', b.raw_app_meta_data->>'provider',
                'providers', b.raw_app_meta_data->'providers',
                'email_ownership', b.raw_app_meta_data->>'email_ownership',
                'signup_referral', b.raw_app_meta_data->'signup_referral'
            )) AS app_metadata,
            p.username,
            COALESCE(NULLIF(trim(p.display_name), ''), NULLIF(trim(p.full_name), '')) AS display_name,
            COALESCE(p.email_verified, false) AS email_verified,
            COALESCE(p.phone_verified, false) AS phone_verified,
            COALESCE(p.social_profile_completed, false) AS social_profile_completed,
            COALESCE(p.total_hands_played, 0) AS total_hands_played,
            EXISTS (
                SELECT 1
                FROM public.club_members cm
                WHERE cm.user_id = b.id
            ) AS club_joined
        FROM auth_base b
        LEFT JOIN public.profiles p ON p.id = b.id
        WHERE b.is_real_human
          AND b.created_at >= v_cut_win
        ORDER BY b.created_at DESC
    )
    SELECT jsonb_build_object(
        'checked_at', v_now,
        'window_days', v_window_days,
        'counts', (
            SELECT jsonb_build_object(
                'new_users_15m', new_users_15m,
                'new_users_1h', new_users_1h,
                'new_users_24h', new_users_24h,
                'prior_24h', prior_24h,
                'new_users_7d', new_users_7d,
                'prior_7d', prior_7d,
                'last_signup_at', last_signup_at,
                'excluded_total', excluded_total,
                'excluded_24h', excluded_24h,
                'excluded_7d', excluded_7d
            )
            FROM counts
        ),
        'users', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', id,
                    'created_at', created_at,
                    'email_confirmed_at', email_confirmed_at,
                    'provider', provider,
                    'email_ownership', email_ownership,
                    'user_metadata', user_metadata,
                    'app_metadata', app_metadata,
                    'username', username,
                    'display_name', display_name,
                    'email_verified', email_verified,
                    'phone_verified', phone_verified,
                    'social_profile_completed', social_profile_completed,
                    'total_hands_played', total_hands_played,
                    'club_joined', club_joined
                )
                ORDER BY created_at DESC
            )
            FROM window_humans
        ), '[]'::jsonb)
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_real_human_signup_activity(integer, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_real_human_signup_activity(integer, integer, boolean) TO service_role;
