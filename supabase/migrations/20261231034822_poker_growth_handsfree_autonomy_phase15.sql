SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '11s';

-- Phase 15: Hands-Free Autonomous Acquisition, Touch-3 Breakup, Concierge Auto-Reply,
-- Subject Bandit, Self-Serve Trial Provisioning Attribution & Off-Site Domain Search Rescue

ALTER TABLE public.growth_auto_outreach_queue
  ADD COLUMN IF NOT EXISTS touch3_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS concierge_auto_replied_at timestamptz,
  ADD COLUMN IF NOT EXISTS subject_variant text,
  ADD COLUMN IF NOT EXISTS trial_provisioned_at timestamptz,
  ADD COLUMN IF NOT EXISTS provisioned_venue_id integer;

ALTER TABLE public.growth_auto_outreach_queue
  DROP CONSTRAINT IF EXISTS growth_auto_outreach_queue_outreach_status_check;

ALTER TABLE public.growth_auto_outreach_queue
  ADD CONSTRAINT growth_auto_outreach_queue_outreach_status_check
  CHECK (
    outreach_status = ANY (
      ARRAY[
        'queued'::text,
        'sending'::text,
        'touch1_sent'::text,
        'touch2_sent'::text,
        'touch3_sent'::text,
        'clicked'::text,
        'replied'::text,
        'claimed'::text,
        'converted'::text,
        'bounced'::text,
        'unsubscribed'::text,
        'skipped'::text,
        'failed'::text
      ]
    )
  );

ALTER TABLE public.growth_auto_outreach_queue
  DROP CONSTRAINT IF EXISTS growth_auto_outreach_queue_source_type_check;

ALTER TABLE public.growth_auto_outreach_queue
  ADD CONSTRAINT growth_auto_outreach_queue_source_type_check
  CHECK (
    source_type = ANY (
      ARRAY[
        'poker_venue_website'::text,
        'social_lead_website'::text,
        'charity_event_website'::text,
        'league_website'::text,
        'vendor_website'::text,
        'club_website'::text,
        'public_web_scrape'::text,
        'poker_series_website'::text,
        'propublica_nonprofit'::text,
        'creator_channel'::text,
        'meetup_event_website'::text,
        'poker_tour_registry'::text,
        'bar_league_network'::text,
        'charitable_gaming_supplier'::text,
        'inbound_referral'::text,
        'facebook_page_rescue'::text,
        'domain_search_rescue'::text,
        'player_demand_trigger'::text
      ]
    )
  );

ALTER TABLE public.growth_auto_outreach_queue
  DROP CONSTRAINT IF EXISTS growth_auto_outreach_queue_subject_variant_check;

ALTER TABLE public.growth_auto_outreach_queue
  ADD CONSTRAINT growth_auto_outreach_queue_subject_variant_check
  CHECK (subject_variant IS NULL OR subject_variant = ANY (ARRAY['a'::text, 'b'::text, 'c'::text]));

ALTER TABLE public.poker_venues
  ADD COLUMN IF NOT EXISTS domain_search_attempted_at timestamptz;

ALTER TABLE public.growth_captured_leads
  ADD COLUMN IF NOT EXISTS dormant_reactivation_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_provisioned_at timestamptz,
  ADD COLUMN IF NOT EXISTS provisioned_venue_id integer;

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_touch3_due
  ON public.growth_auto_outreach_queue (next_touch_after)
  WHERE outreach_status = 'touch2_sent' AND touch_count = 2;

-- Sanitize queued municipal (.gov/.mil), city tourism, non-poker retail, and mega-competitor false positives before send window opens
UPDATE public.growth_auto_outreach_queue
SET
  outreach_status = 'skipped',
  next_touch_after = NULL,
  last_error = 'disqualified_non_prospect_domain',
  updated_at = now()
WHERE outreach_status = 'queued'
  AND (
    lower(COALESCE(recipient_domain, '')) LIKE '%.gov'
    OR lower(COALESCE(recipient_domain, '')) LIKE '%.mil'
    OR lower(COALESCE(recipient_domain, '')) LIKE 'visit%.com'
    OR lower(COALESCE(recipient_domain, '')) LIKE 'visit%.org'
    OR lower(COALESCE(recipient_domain, '')) IN ('houston.com', 'san.com', 'sanmar.com', 'timeout.com')
    OR lower(COALESCE(recipient_domain, '')) LIKE '%pokerstars%'
    OR lower(COALESCE(recipient_domain, '')) LIKE '%ggpoker%'
    OR lower(COALESCE(recipient_domain, '')) LIKE '%betmgm%'
    OR lower(COALESCE(recipient_domain, '')) LIKE '%partypoker%'
    OR lower(COALESCE(recipient_domain, '')) LIKE '%888poker%'
    OR lower(COALESCE(recipient_domain, '')) IN ('wsop.com', 'wpt.com')
  );
