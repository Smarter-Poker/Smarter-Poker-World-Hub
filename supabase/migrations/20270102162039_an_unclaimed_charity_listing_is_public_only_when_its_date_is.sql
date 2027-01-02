-- TIER: 2   AFFECTS: public.growth_charity_events
-- IRREVERSIBLE: no
-- Root cause: the hourly harvester (live-reminders?mode=growth-harvester, :26) published news
--   headlines as charity poker events. 17 rows, none claimed, none with a date. 14 were public.
--   Every one carried the same five figures, which no charity ever stated: goal 5793, buy-in 100,
--   table sponsorship 250, 60 players, 3.5 hours. The first came from a formula, and the table's
--   own defaults (5000 / 100 / 250 / 60 / 3.5) invent the same kind of numbers for any row that
--   leaves them out.
-- Why hiding the rows is not enough: the same job sets is_public = true again on the next run
--   when fewer than 6 listings are public. The rule therefore belongs in the table.
-- Change:
--   1. The five figures may be empty, and nothing fills them in.
--   2. event_date_source_url records where a date was stated.
--   3. The 17 unclaimed rows lose the invented figures, and the 14 public ones are unpublished.
--      No row is deleted; the values removed are the five written above, the same on all 17.
--   4. An unclaimed listing carries no figures, and is public only with a date, the address
--      where that date was stated, and an organization name that is not its own headline.
-- Counted before writing (2027-01-02 16:19 UTC): the rule refuses 14 of 17 rows as they stand,
--   the 14 this file unpublishes. There are 0 claimed or organizer listings; it never applies to one.
-- Nobody signed up, pledged or was written to for any of the 17.
-- ROLLBACK: drop the two constraints and the column. Do not restore the defaults.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

ALTER TABLE public.growth_charity_events
  ALTER COLUMN target_raise_dollars DROP DEFAULT,
  ALTER COLUMN target_raise_dollars DROP NOT NULL,
  ALTER COLUMN suggested_buyin_dollars DROP DEFAULT,
  ALTER COLUMN suggested_buyin_dollars DROP NOT NULL,
  ALTER COLUMN table_sponsor_dollars DROP DEFAULT,
  ALTER COLUMN table_sponsor_dollars DROP NOT NULL,
  ALTER COLUMN expected_players DROP DEFAULT,
  ALTER COLUMN expected_players DROP NOT NULL,
  ALTER COLUMN duration_hours DROP DEFAULT,
  ALTER COLUMN duration_hours DROP NOT NULL,
  ADD COLUMN event_date_source_url text;

COMMENT ON COLUMN public.growth_charity_events.event_date_source_url IS
  'Where event_date was stated: the address of the page that states it. Empty when nobody stated one.';

DO $$
DECLARE
  v_rows integer;
BEGIN
  -- A listing with a person's reservation or pledge on it is not ours to unpublish silently.
  IF EXISTS (
    SELECT 1 FROM public.growth_charity_events e
    WHERE e.listing_origin = 'public_unclaimed'
      AND (e.rsvp_player_count > 0 OR e.sponsor_pledge_count > 0 OR e.claimed_at IS NOT NULL
           OR e.organizer_lead_id IS NOT NULL OR e.event_date IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'An unclaimed charity listing now has a person or a date on it. Read it before unpublishing.';
  END IF;

  UPDATE public.growth_charity_events
  SET is_public = false,
      target_raise_dollars = NULL,
      suggested_buyin_dollars = NULL,
      table_sponsor_dollars = NULL,
      expected_players = NULL,
      duration_hours = NULL,
      updated_at = now()
  WHERE listing_origin = 'public_unclaimed';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 20 THEN
    RAISE EXCEPTION 'Expected about 17 unclaimed charity listings, found %', v_rows;
  END IF;
END $$;

ALTER TABLE public.growth_charity_events
  ADD CONSTRAINT growth_charity_events_unclaimed_has_no_figures CHECK (
    listing_origin <> 'public_unclaimed'
    OR (target_raise_dollars IS NULL AND suggested_buyin_dollars IS NULL
        AND table_sponsor_dollars IS NULL AND expected_players IS NULL AND duration_hours IS NULL)
  ),
  ADD CONSTRAINT growth_charity_events_unclaimed_public_is_stated CHECK (
    listing_origin <> 'public_unclaimed'
    OR NOT is_public
    OR (event_date IS NOT NULL
        AND COALESCE(event_date_source_url, '') ~* '^https?://[^/]+\.[^/]+'
        AND btrim(organization_name) <> ''
        AND lower(btrim(organization_name, ' .')) <> lower(btrim(event_title, ' .')))
  );

COMMIT;
