-- Kings Club Ad Offer Auto-Payout — Part 1: Schema & Indexes
-- Zero live-table DDL locks: creates new table `club_invite_promo_offers` and
-- adds nullable attribution columns to funnel tables `meta_lead_ads_intake` and
-- `club_invite_ticket_queue`.

CREATE TABLE IF NOT EXISTS public.club_invite_promo_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  club_id uuid NOT NULL DEFAULT 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4'::uuid,
  union_id uuid NOT NULL DEFAULT 'fade0000-0000-0000-0000-000000000001'::uuid,
  invite_code text NOT NULL DEFAULT 'ZG9YGMZ',
  offer_type text NOT NULL CHECK (offer_type IN ('chips25', 'ticket35')),
  amount numeric(12, 2) NOT NULL CHECK (
    (offer_type = 'chips25' AND amount = 25.00)
    OR (offer_type = 'ticket35' AND amount = 35.00)
  ),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'auto_issued', 'manual_review', 'expired', 'declined', 'already_claimed')
  ),
  op_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  ticket_id uuid UNIQUE REFERENCES public.tournament_tickets(id) ON DELETE RESTRICT,
  transaction_id uuid,
  expires_at timestamptz,
  claimed_at timestamptz,
  expired_at timestamptz,
  email_sha256 text,
  phone_sha256 text,
  ad_id text,
  form_id text,
  utm_campaign text,
  offer_source text,
  hold_reason text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_status_expires
  ON public.club_invite_promo_offers (status, expires_at)
  WHERE status = 'auto_issued' AND expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_claimed_day
  ON public.club_invite_promo_offers (claimed_at DESC)
  WHERE status = 'auto_issued';

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_ticket_id
  ON public.club_invite_promo_offers (ticket_id)
  WHERE ticket_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_email_hash
  ON public.club_invite_promo_offers (email_sha256)
  WHERE email_sha256 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_phone_hash
  ON public.club_invite_promo_offers (phone_sha256)
  WHERE phone_sha256 IS NOT NULL;

ALTER TABLE public.club_invite_promo_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.club_invite_promo_offers FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.club_invite_promo_offers TO service_role;

ALTER TABLE public.meta_lead_ads_intake
  ADD COLUMN IF NOT EXISTS offer_type text,
  ADD COLUMN IF NOT EXISTS ad_name text;

ALTER TABLE public.club_invite_ticket_queue
  ADD COLUMN IF NOT EXISTS offer_type text,
  ADD COLUMN IF NOT EXISTS auto_payout_status text,
  ADD COLUMN IF NOT EXISTS auto_payout_ticket_id uuid,
  ADD COLUMN IF NOT EXISTS auto_payout_transaction_id uuid,
  ADD COLUMN IF NOT EXISTS auto_payout_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_club_invite_ticket_queue_offer_status
  ON public.club_invite_ticket_queue (offer_type, auto_payout_status, created_at DESC)
  WHERE offer_type IS NOT NULL;
