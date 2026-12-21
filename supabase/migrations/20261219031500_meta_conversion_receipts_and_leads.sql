-- Meta CAPI Server-Side Conversion Idempotency & Lead Ads CRM Matching
-- Prevents unauthenticated/bot/duplicate conversion poisoning of Dataset 1146750628163022
-- and stores hashed-email -> leadgen_id mappings for Meta Conversions API for CRM
-- plus idempotent abandoned-lead recovery emails.
-- Strictly service_role only (SELECT, INSERT, UPDATE); zero anon/authenticated/DELETE access.

CREATE TABLE IF NOT EXISTS public.meta_conversion_receipts (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    event_name TEXT NOT NULL CHECK (event_name IN (
        'CompleteRegistration',
        'PhoneVerified',
        'FirstHandPlayed',
        'FirstDrillCompleted',
        'FirstTriviaCompleted',
        'StartTrial',
        'Purchase'
    )),
    dedupe_key TEXT NOT NULL DEFAULT 'once',
    event_id TEXT NOT NULL,
    meta_sent BOOLEAN NOT NULL DEFAULT false,
    lead_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, event_name, dedupe_key)
);

ALTER TABLE public.meta_conversion_receipts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.meta_conversion_receipts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.meta_conversion_receipts TO service_role;

CREATE TABLE IF NOT EXISTS public.meta_lead_ads_intake (
    leadgen_id TEXT PRIMARY KEY,
    page_id TEXT,
    form_id TEXT,
    ad_id TEXT,
    adgroup_id TEXT,
    email_sha256 TEXT NOT NULL,
    first_name TEXT,
    welcome_email_sent_at TIMESTAMPTZ,
    welcome_email_id TEXT,
    matched_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    matched_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_lead_ads_intake_email_sha256
    ON public.meta_lead_ads_intake (email_sha256, created_at DESC);

ALTER TABLE public.meta_lead_ads_intake ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.meta_lead_ads_intake FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.meta_lead_ads_intake TO service_role;
