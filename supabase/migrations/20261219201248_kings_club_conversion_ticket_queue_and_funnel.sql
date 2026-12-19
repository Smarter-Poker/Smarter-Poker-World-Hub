-- Kings Club Invite Ticket Queue, Ad-Creative Funnel Ledger & Lead Ads Scheduled Follow-Up IDs
-- Zero FK locks on live tables (plain UUID columns).
-- Zero raw email / zero PII on meta_lead_ads_intake (stores only Resend scheduled email IDs).
-- Strictly service_role only (SELECT, INSERT, UPDATE); zero anon/authenticated/DELETE access.

ALTER TABLE public.meta_lead_ads_intake
    ADD COLUMN IF NOT EXISTS followup_24h_email_id TEXT,
    ADD COLUMN IF NOT EXISTS followup_72h_email_id TEXT,
    ADD COLUMN IF NOT EXISTS followups_cancelled_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.club_invite_ticket_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    club_id UUID NOT NULL,
    invite_code TEXT NOT NULL,
    inviter_id UUID,
    username TEXT,
    display_name TEXT,
    email_sha256 TEXT,
    phone_verified BOOLEAN NOT NULL DEFAULT false,
    club_joined BOOLEAN NOT NULL DEFAULT false,
    first_hand_played BOOLEAN NOT NULL DEFAULT false,
    auth_method TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    utm_content TEXT,
    risk_level TEXT NOT NULL DEFAULT 'low' CHECK (risk_level IN ('low', 'medium', 'high')),
    risk_flags TEXT[] NOT NULL DEFAULT '{}',
    ticket_status TEXT NOT NULL DEFAULT 'pending' CHECK (ticket_status IN ('pending', 'issued', 'declined', 'duplicate')),
    host_alert_sent_at TIMESTAMPTZ,
    ticket_issued_at TIMESTAMPTZ,
    ticket_issued_by UUID,
    reminder_sent_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, invite_code)
);

CREATE INDEX IF NOT EXISTS idx_club_invite_ticket_queue_status
    ON public.club_invite_ticket_queue (invite_code, ticket_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_club_invite_ticket_queue_created
    ON public.club_invite_ticket_queue (created_at DESC);

ALTER TABLE public.club_invite_ticket_queue ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.club_invite_ticket_queue FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.club_invite_ticket_queue TO service_role;

CREATE TABLE IF NOT EXISTS public.club_invite_funnel_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invite_code TEXT NOT NULL,
    step TEXT NOT NULL CHECK (step IN (
        'click',
        'view_step1',
        'oauth_tap',
        'step2_reached',
        'signup_completed',
        'club_joined',
        'first_hand'
    )),
    provider TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    utm_content TEXT,
    session_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_invite_funnel_events_window
    ON public.club_invite_funnel_events (invite_code, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_club_invite_funnel_events_campaign
    ON public.club_invite_funnel_events (utm_campaign, utm_content, step, created_at DESC);

ALTER TABLE public.club_invite_funnel_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.club_invite_funnel_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.club_invite_funnel_events TO service_role;
