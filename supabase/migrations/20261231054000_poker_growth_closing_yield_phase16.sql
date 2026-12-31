SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '11s';

-- Phase 16: High-Intent Clicked-Prospect Closing Follow-Up, Drip Attribution,
-- Schedule Verification Timestamp, Subject Bandit Seed Backfill & Off-Topic Casual-Game Domain Heal

ALTER TABLE public.growth_auto_outreach_queue
  ADD COLUMN IF NOT EXISTS clicked_followup_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS auto_enrolled_drip_at timestamptz;

ALTER TABLE public.poker_venues
  ADD COLUMN IF NOT EXISTS last_schedule_verified_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_growth_auto_outreach_clicked_followup_due
  ON public.growth_auto_outreach_queue (first_clicked_at)
  WHERE outreach_status = 'clicked'
    AND demo_launched_at IS NULL
    AND trial_provisioned_at IS NULL
    AND replied_at IS NULL
    AND clicked_followup_sent_at IS NULL;

-- Sanitize off-topic casual browser-game domains (e.g. cardgames.io) from outreach queue
UPDATE public.growth_auto_outreach_queue
SET
  outreach_status = 'skipped',
  next_touch_after = NULL,
  last_error = 'disqualified_casual_browser_game_domain',
  updated_at = now()
WHERE outreach_status IN ('queued', 'skipped')
  AND lower(COALESCE(recipient_domain, '')) IN (
    'cardgames.io',
    'solitaired.com',
    '247freepoker.com',
    'arkadium.com',
    'poki.com',
    'crazygames.com'
  );

-- Deterministically seed subject_variant ('a'|'b'|'c') on existing queued rows missing a variant
UPDATE public.growth_auto_outreach_queue
SET subject_variant = (ARRAY['a', 'b', 'c'])[1 + (abs(hashtext(COALESCE(tracking_token, id::text))) % 3)]
WHERE outreach_status = 'queued'
  AND subject_variant IS NULL;
