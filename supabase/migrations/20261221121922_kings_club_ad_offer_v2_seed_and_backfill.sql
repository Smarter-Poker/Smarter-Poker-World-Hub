-- Kings Club Ad Offer Suite v2 — Additive Column, Nightly 35K Ad-ID Seed & Queue Sync Backfill
-- 1. Durable idempotency timestamp for 50+ hands Played Meta CAPI ActivatedPlayer event
ALTER TABLE public.club_invite_promo_offers
  ADD COLUMN IF NOT EXISTS activated_capi_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_club_invite_promo_offers_activated_capi
  ON public.club_invite_promo_offers (status, claimed_at)
  WHERE status = 'auto_issued' AND activated_capi_sent_at IS NULL;

-- 2. Seed live Nightly 35K Free Ticket 4C Meta Ad ID into club_invite_ad_offer_map
INSERT INTO public.club_invite_ad_offer_map (ad_or_campaign_id, offer_type, label)
VALUES
  ('120249378908160539', 'ticket35', 'New Leads Ad - Nightly 35K Free Ticket 4C')
ON CONFLICT (ad_or_campaign_id) DO NOTHING;

-- 3. Backfill recent 7-day Meta leads matching club_invite_ad_offer_map
UPDATE public.meta_lead_ads_intake m
   SET offer_type = map.offer_type,
       ad_name = COALESCE(NULLIF(m.ad_name, ''), map.label)
  FROM public.club_invite_ad_offer_map map
 WHERE m.ad_id = map.ad_or_campaign_id
   AND m.offer_type IS NULL
   AND m.created_at >= now() - interval '7 days';

-- 4. Reconcile any auto_issued offers back onto club_invite_ticket_queue for zero drift
UPDATE public.club_invite_ticket_queue q
   SET offer_type = COALESCE(q.offer_type, o.offer_type),
       auto_payout_status = 'auto_issued',
       auto_payout_ticket_id = COALESCE(q.auto_payout_ticket_id, o.ticket_id),
       auto_payout_expires_at = COALESCE(q.auto_payout_expires_at, o.expires_at),
       ticket_status = CASE WHEN q.ticket_status = 'pending' THEN 'issued' ELSE q.ticket_status END,
       ticket_issued_at = COALESCE(q.ticket_issued_at, o.claimed_at),
       updated_at = now()
  FROM public.club_invite_promo_offers o
 WHERE o.user_id = q.user_id
   AND o.status = 'auto_issued'
   AND (q.auto_payout_status IS DISTINCT FROM 'auto_issued' OR q.ticket_status = 'pending');
