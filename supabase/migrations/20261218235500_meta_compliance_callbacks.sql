-- Meta Compliance Callbacks (Data Deletion & Deauthorize) + OAuth Identity Lookup
-- Supports Meta App 838993589254717 (Smarter Poker) under Verified Business Portfolio 30085043304518637.
-- Strictly service_role only: no direct anon or authenticated read/write access.

CREATE TABLE IF NOT EXISTS public.meta_compliance_callbacks (
    confirmation_code TEXT PRIMARY KEY,
    callback_type TEXT NOT NULL CHECK (callback_type IN ('data_deletion', 'deauthorize')),
    fb_user_id TEXT NOT NULL,
    matched_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    status TEXT NOT NULL CHECK (status IN ('received', 'queued', 'completed', 'no_account_found', 'revoked', 'failed')),
    detail JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_meta_compliance_callbacks_fb_user
    ON public.meta_compliance_callbacks (fb_user_id, callback_type, created_at DESC);

ALTER TABLE public.meta_compliance_callbacks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.meta_compliance_callbacks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.meta_compliance_callbacks TO service_role;

-- Fast O(1) lookup of a Supabase user_id by external OAuth provider + provider_id.
-- Strictly executable by service_role only.
CREATE OR REPLACE FUNCTION public.fn_find_user_by_oauth_provider_id(
    p_provider TEXT,
    p_provider_id TEXT
)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth
AS $$
    SELECT i.user_id
    FROM auth.identities i
    WHERE i.provider = p_provider
      AND (
          i.provider_id = p_provider_id
          OR i.identity_data ->> 'sub' = p_provider_id
          OR i.identity_data ->> 'provider_id' = p_provider_id
      )
    ORDER BY i.created_at ASC
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.fn_find_user_by_oauth_provider_id(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_find_user_by_oauth_provider_id(TEXT, TEXT) TO service_role;
