-- Keep an explicit Bridge signup handle, or roll back that signup atomically.
-- Older clients and provider-created usernames retain the existing fallback.
BEGIN;
SET LOCAL lock_timeout = '3s';

DO $migration$
DECLARE
    original text := pg_get_functiondef('public.handle_new_user()'::regprocedure);
    truncate_line text := 'generated_username := LEFT(generated_username, 15);';
    catch_line text := 'EXCEPTION WHEN OTHERS THEN
    -- Defensive:';
    exact_alias text := $body$IF NEW.raw_user_meta_data->>'signup_exact_alias' = 'true' THEN
        IF COALESCE(NEW.raw_user_meta_data->>'poker_alias', '') !~ '^[A-Za-z0-9_]{3,20}$'
           OR public.is_reserved_username(generated_username) THEN
            RAISE EXCEPTION 'Invalid Poker Alias' USING ERRCODE = '22023';
        END IF;
    ELSE
        generated_username := LEFT(generated_username, 15);
    END IF;$body$;
BEGIN
    IF position(truncate_line IN original) = 0 OR position(catch_line IN original) = 0
       OR position('signup_exact_alias' IN original) > 0 THEN
        RAISE EXCEPTION 'Signup alias preimage changed; inspect the current function';
    END IF;
    EXECUTE replace(replace(original, truncate_line, exact_alias), catch_line, $body$EXCEPTION WHEN OTHERS THEN
    IF NEW.raw_user_meta_data->>'signup_exact_alias' = 'true' THEN
        RAISE;
    END IF;
    -- Defensive:$body$);
END $migration$;
COMMIT;
