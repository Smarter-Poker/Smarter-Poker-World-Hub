-- Kings Club Ad Offer Conversion, Anti-Abuse & Operator Controls Suite — Part 1: Schema
-- Additive columns on public.club_invite_promo_offers + public.club_invite_ad_offer_map
-- for 6-digit in-page email verification codes, IP velocity & VoIP carrier review,
-- Resend bounce visibility, 45-min verify / 24h first-hand / 7d & 2d expiry nudges,
-- and numeric Meta ad_id / campaign_id -> offer_type attribution fallback.

ALTER TABLE public.club_invite_promo_offers
  ADD COLUMN IF NOT EXISTS email_code_hash text,
  ADD COLUMN IF NOT EXISTS email_code_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_code_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_code_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS verify_nudge_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS first_hand_nudge_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS expiry_warn_7d_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS expiry_warn_2d_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS claim_ip_sha256 text,
  ADD COLUMN IF NOT EXISTS carrier_type text,
  ADD COLUMN IF NOT EXISTS email_bounce_reason text;

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_ip_claimed
  ON public.club_invite_promo_offers (claim_ip_sha256, claimed_at DESC)
  WHERE status = 'auto_issued' AND claim_ip_sha256 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_pending_nudge
  ON public.club_invite_promo_offers (status, created_at)
  WHERE status = 'pending' AND verify_nudge_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_first_hand_nudge
  ON public.club_invite_promo_offers (status, claimed_at)
  WHERE status = 'auto_issued' AND first_hand_nudge_sent_at IS NULL;

CREATE TABLE IF NOT EXISTS public.club_invite_ad_offer_map (
  ad_or_campaign_id text PRIMARY KEY,
  offer_type text NOT NULL CHECK (offer_type IN ('chips25', 'ticket35')),
  label text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.club_invite_ad_offer_map ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.club_invite_ad_offer_map FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.club_invite_ad_offer_map TO service_role;

INSERT INTO public.club_invite_ad_offer_map (ad_or_campaign_id, offer_type, label)
VALUES
  ('120249378908140539', 'chips25', 'New Leads Ad - Bankroll Ad 3 v10')
ON CONFLICT (ad_or_campaign_id) DO NOTHING;

-- Backfill recent pre-deploy leads from known Bankroll Ad ID that lacked offer_type.
UPDATE public.meta_lead_ads_intake m
   SET offer_type = map.offer_type,
       ad_name = COALESCE(NULLIF(m.ad_name, ''), map.label)
  FROM public.club_invite_ad_offer_map map
 WHERE m.ad_id = map.ad_or_campaign_id
   AND m.offer_type IS NULL
   AND m.created_at >= now() - interval '7 days';

-- Seed default operational settings in sp_digest_settings (idempotent; preserves any owner overrides).
INSERT INTO public.sp_digest_settings (key, value, note)
VALUES
  ('kings_club_ad_offer_daily_cap', 50, 'Max automatic Kings Club ad-offer payouts per Central calendar day before pausing to manual_review'),
  ('kings_club_ad_offer_min_promo_wallet', 5000, 'Minimum Midway Union promo_wallet balance floor reserved for regular club/VIP operations'),
  ('kings_club_ad_offer_paused_all', 0, '1 = pause all Kings Club ad-offer auto-payouts into manual_review'),
  ('kings_club_ad_offer_paused_chips25', 0, '1 = pause 25-chip Bankroll Builder ad auto-payouts into manual_review'),
  ('kings_club_ad_offer_paused_ticket35', 0, '1 = pause 35-chip tournament ticket ad auto-payouts into manual_review')
ON CONFLICT (key) DO NOTHING;
