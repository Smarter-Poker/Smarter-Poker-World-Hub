-- Route B Phone Number Match Prefill (zero raw PII: SHA-256 phone hash + AES-256-GCM ciphertext)
-- plus expanded diagnostic drop-off steps on club_invite_funnel_events.
-- Zero FK locks, strictly service_role only (existing RLS & REVOKE/GRANT boundaries preserved).

ALTER TABLE public.meta_lead_ads_intake
    ADD COLUMN IF NOT EXISTS phone_sha256 TEXT,
    ADD COLUMN IF NOT EXISTS encrypted_prefill TEXT;

CREATE INDEX IF NOT EXISTS idx_meta_lead_ads_intake_phone_sha256
    ON public.meta_lead_ads_intake (phone_sha256, created_at DESC)
    WHERE phone_sha256 IS NOT NULL;

ALTER TABLE public.club_invite_funnel_events
    DROP CONSTRAINT IF EXISTS club_invite_funnel_events_step_check;

ALTER TABLE public.club_invite_funnel_events
    ADD CONSTRAINT club_invite_funnel_events_step_check CHECK (step IN (
        'click',
        'view_step1',
        'oauth_tap',
        'step2_reached',
        'signup_completed',
        'club_joined',
        'first_hand',
        'oauth_blocked_iab',
        'oauth_cancelled',
        'oauth_error',
        'email_error',
        'step2_error',
        'route_b_match',
        'route_b_miss',
        'typo_autofix'
    ));
