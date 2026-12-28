-- Complete the growth table boundary: create if needed, revoke every API role,
-- grant only service_role, and enable RLS in the same file that creates them.
-- The earlier MCP install created the tables and functions; this file is the
-- source of truth for access. Functions already installed are left unchanged.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.signup_page_attributions (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    landing_path text,
    referrer_host text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    utm_term text,
    utm_content text,
    fbclid text,
    gclid text,
    rdt_cid text,
    ref_code text,
    captured_at timestamptz,
    recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.growth_referral_holds (
    referee_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    reason text NOT NULL CHECK (reason IN ('self_referral', 'same_phone', 'same_device', 'daily_cap', 'invalid_input')),
    held_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.growth_city_welcome (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    skipped_at timestamptz,
    saved_at timestamptz
);

ALTER TABLE public.signup_page_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_referral_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_city_welcome ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.signup_page_attributions FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_referral_holds FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.growth_city_welcome FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.signup_page_attributions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.growth_referral_holds TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.growth_city_welcome TO service_role;

COMMIT;
