-- Wave 5: Persist birth_year and social_profile_completed at profile birth in handle_new_user()
-- and backfill existing real players who already completed signup / Step 2.

DO $$
BEGIN
    IF md5(pg_get_functiondef('public.handle_new_user()'::regprocedure))
       IS DISTINCT FROM 'e8ad8c44d2be3f385e8276e9386820c8' THEN
        RAISE EXCEPTION 'public.handle_new_user() installed body drifted from expected pin e8ad8c44d2be3f385e8276e9386820c8';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    next_player_num TEXT;
    generated_username TEXT;
    resolved_full_name TEXT;
    v_first_name TEXT;
    v_last_name TEXT;
    v_city TEXT;
    v_state TEXT;
    v_country TEXT;
    v_birth_year INTEGER;
    v_raw_birth_year TEXT;
    v_social_profile_completed BOOLEAN;
BEGIN
    resolved_full_name := COALESCE(
        NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', '')), ''),
        NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'name', '')), ''),
        NULLIF(TRIM(
            COALESCE(NEW.raw_user_meta_data->>'given_name', '') || ' ' ||
            COALESCE(NEW.raw_user_meta_data->>'family_name', '')
        ), ''),
        ''
    );

    v_first_name := COALESCE(NEW.raw_user_meta_data->>'first_name', '');
    v_last_name  := COALESCE(NEW.raw_user_meta_data->>'last_name',  '');

    IF v_first_name = '' AND v_last_name = '' AND resolved_full_name <> '' THEN
        v_first_name := split_part(resolved_full_name, ' ', 1);
        v_last_name  := CASE
            WHEN position(' ' in resolved_full_name) > 0
            THEN substring(resolved_full_name from position(' ' in resolved_full_name) + 1)
            ELSE ''
        END;
    END IF;

    -- Signup location (pages/auth/signup.js). Country is set by every email
    -- signup since 2026-10-22; state only for players in the United States.
    v_city    := LEFT(NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'city', '')), ''), 100);
    v_state   := LEFT(NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'state', '')), ''), 100);
    v_country := LEFT(NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'country', '')), ''), 100);

    -- Persist validated adult birth_year at birth so email signups never lose
    -- their birth_year if ensure-profile does not run before redirect.
    v_birth_year := NULL;
    v_raw_birth_year := BTRIM(COALESCE(NEW.raw_user_meta_data->>'birth_year', ''));
    IF NEW.raw_user_meta_data->>'age_18_confirmed' = 'true'
       AND v_raw_birth_year ~ '^[0-9]{4}$' THEN
        IF v_raw_birth_year::INTEGER BETWEEN 1900 AND (EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER - 18) THEN
            v_birth_year := v_raw_birth_year::INTEGER;
        END IF;
    END IF;

    v_social_profile_completed := (
        NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'poker_alias', NEW.raw_user_meta_data->>'preferred_username', '')), '') IS NOT NULL
    );

    generated_username := COALESCE(
        NULLIF(NEW.raw_user_meta_data->>'poker_alias', ''),
        -- Never the legal name or the email's local part (ruling 25):
        -- a public handle the owner can change, unique by construction.
        'Player' || LEFT(REPLACE(NEW.id::text, '-', ''), 9)
    );
    IF NEW.raw_user_meta_data->>'signup_exact_alias' = 'true' THEN
        IF COALESCE(NEW.raw_user_meta_data->>'poker_alias', '') !~ '^[A-Za-z0-9_]{3,20}$'
           OR public.is_reserved_username(generated_username) THEN
            RAISE EXCEPTION 'Invalid Poker Alias' USING ERRCODE = '22023';
        END IF;
    ELSE
        generated_username := LEFT(generated_username, 15);
    END IF;

    -- If the derived username is reserved, fall back to Player<N> so the row
    -- never lands as @admin / @support / @smarterpoker / etc.
    IF public.is_reserved_username(generated_username) THEN
        generated_username := 'Player' || FLOOR(RANDOM() * 100000)::TEXT;
        v_social_profile_completed := false;
    END IF;

    SELECT public.fn_next_player_number() INTO next_player_num;

    -- THE WELCOME PACKAGE IS EARNED BY PHONE VERIFICATION (2026-10-07).
    -- The profile is born with no VIP card and 0 diamonds. Verifying a phone
    -- on /hub/verify-phone is what pays the 30-day VIP card and the 500
    -- welcome diamonds (pages/api/sms/verify-otp.js, Mint op id signup:<id>).
    INSERT INTO public.profiles (
        id, full_name, first_name, last_name, email, username, avatar_url, arena_avatar_url,
        player_number, streak_count, diamonds, diamond_balance, diamond_multiplier, skill_tier,
        access_tier, is_vip, vip_tier, vip_expires_at,
        city, state, country, birth_year, social_profile_completed,
        created_at, updated_at, last_login, last_active, is_online
    ) VALUES (
        NEW.id, resolved_full_name, v_first_name, v_last_name,
        COALESCE(NEW.email, ''), generated_username,
        CASE
            WHEN NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '')), '') IS NOT NULL
                 AND NOT public.fn_is_unsafe_url(BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '')))
                 AND BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '')) !~ E'[\\s''"()<>\\\\]'
                 AND (
                     BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '')) ~* '^https://'
                     OR (
                         BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '')) ~* '^/avatars/(free|vip|table)/[A-Za-z0-9._@-]+\.(webp|png|jpg|jpeg)$'
                         AND POSITION('..' IN BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', ''))) = 0
                     )
                 )
            THEN BTRIM(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', ''))
            ELSE '/avatars/table/free_ninja@2x.webp'
        END,
        CASE
            WHEN NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'arena_avatar_url', '')), '') IS NOT NULL
                 AND NOT public.fn_is_unsafe_url(BTRIM(COALESCE(NEW.raw_user_meta_data->>'arena_avatar_url', '')))
                 AND BTRIM(COALESCE(NEW.raw_user_meta_data->>'arena_avatar_url', '')) !~ E'[\\s''"()<>\\\\]'
                 AND BTRIM(COALESCE(NEW.raw_user_meta_data->>'arena_avatar_url', '')) ~* '^/avatars/(free|vip|table)/[A-Za-z0-9._@-]+\.(webp|png|jpg|jpeg)$'
                 AND POSITION('..' IN BTRIM(COALESCE(NEW.raw_user_meta_data->>'arena_avatar_url', ''))) = 0
            THEN BTRIM(COALESCE(NEW.raw_user_meta_data->>'arena_avatar_url', ''))
            ELSE NULL /* assign poker portrait in the profile guard */
        END,
        next_player_num, 0, 0, 0, 1.0, 'Newcomer',
        CASE
            WHEN NEW.raw_user_meta_data->>'state' IN ('WA','ID','MI','NV','CA') THEN 'Restricted_Tier'
            ELSE 'Full_Access'
        END,
        false, NULL, NULL,
        v_city, v_state, v_country, v_birth_year, v_social_profile_completed,
        NOW(), NOW(), NOW(), NOW(), true
    )
    ON CONFLICT (id) DO UPDATE SET
        last_login    = NOW(),
        last_active   = NOW(),
        is_online     = true,
        full_name     = CASE WHEN COALESCE(profiles.full_name, '') = '' THEN EXCLUDED.full_name ELSE profiles.full_name END,
        first_name    = CASE WHEN COALESCE(profiles.first_name, '') = '' THEN EXCLUDED.first_name ELSE profiles.first_name END,
        last_name     = CASE WHEN COALESCE(profiles.last_name, '') = '' THEN EXCLUDED.last_name ELSE profiles.last_name END,
        avatar_url       = CASE WHEN COALESCE(BTRIM(profiles.avatar_url), '') = '' THEN EXCLUDED.avatar_url ELSE profiles.avatar_url END,
        arena_avatar_url = CASE WHEN COALESCE(BTRIM(profiles.arena_avatar_url), '') = '' THEN EXCLUDED.arena_avatar_url ELSE profiles.arena_avatar_url END,
        city          = CASE WHEN COALESCE(profiles.city, '') = '' THEN EXCLUDED.city ELSE profiles.city END,
        state         = CASE WHEN COALESCE(profiles.state, '') = '' THEN EXCLUDED.state ELSE profiles.state END,
        country       = CASE WHEN COALESCE(profiles.country, '') = '' THEN EXCLUDED.country ELSE profiles.country END,
        birth_year    = COALESCE(profiles.birth_year, EXCLUDED.birth_year),
        social_profile_completed = (COALESCE(profiles.social_profile_completed, false) OR COALESCE(EXCLUDED.social_profile_completed, false)),
        player_number = COALESCE(profiles.player_number, EXCLUDED.player_number);

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    IF NEW.raw_user_meta_data->>'signup_exact_alias' = 'true' THEN
        RAISE;
    END IF;
    -- Defensive: never block auth.users INSERT, but DO leave a forensic trail.
    BEGIN
      INSERT INTO public.signup_errors (user_id, email, trigger_name, error_code, error_msg, raw_meta)
      VALUES (NEW.id, NEW.email, 'handle_new_user', SQLSTATE, SQLERRM, NEW.raw_user_meta_data);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END;
$function$;

-- Backfill missing birth_year from validated adult signup metadata
UPDATE public.profiles p
SET birth_year = (u.raw_user_meta_data->>'birth_year')::INTEGER,
    updated_at = NOW()
FROM auth.users u
WHERE u.id = p.id
  AND u.deleted_at IS NULL
  AND COALESCE(p.is_horse, false) = false
  AND p.birth_year IS NULL
  AND u.raw_user_meta_data->>'age_18_confirmed' = 'true'
  AND (u.raw_user_meta_data->>'birth_year') ~ '^[0-9]{4}$'
  AND (u.raw_user_meta_data->>'birth_year')::INTEGER BETWEEN 1900 AND (EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER - 18);

-- Backfill social_profile_completed = true for real players who already have a chosen
-- non-placeholder Poker Alias and completed Step 2 / Email signup details.
UPDATE public.profiles p
SET social_profile_completed = true,
    updated_at = NOW()
FROM auth.users u
WHERE u.id = p.id
  AND u.deleted_at IS NULL
  AND COALESCE(p.is_horse, false) = false
  AND p.social_profile_completed IS NOT TRUE
  AND COALESCE(p.username, '') <> ''
  AND p.username !~* '^player[0-9a-f]{4,}$'
  AND (
      p.birth_year IS NOT NULL
      OR NULLIF(BTRIM(COALESCE(u.raw_user_meta_data->>'poker_alias', '')), '') IS NOT NULL
  );
