-- TIER: 1 (public directory facts)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore the audited old fields only while revised fields still match.
-- The Dallas hours are business hours. No poker schedule or open seat is inferred.
-- Burleson operator, local chamber, third floor ticketing address and map corroboration.
-- https://www.txdoubledeuce.com/
-- https://business.burlesonchamber.com/list/Details/texas-double-deuce-3274743
-- https://www.prekindle.com/events/texas-double-deuce
-- https://texangambler.com/clubs/texas-double-deuce-social-club-burleson/
-- https://www.restaurants10.com/US/Burleson/118853187892805/Texas-Double-Deuce
DO $rooms$
BEGIN
  WITH reviewed AS MATERIALIZED (
    SELECT id, website, jsonb_build_object('address',address,'zip',zip,'latitude',latitude,
      'longitude',longitude,'hours',hours,'hours_weekday',hours_weekday,'hours_weekend',hours_weekend) AS prior
    FROM public.poker_venues
    WHERE state='TX' AND is_active AND NOT is_suppressed AND NOT is_claimed AND NOT is_sandbox
      AND NOT commander_enabled AND canonical_venue_id IS NULL AND retired_at IS NULL
      AND zip IS NULL AND lat IS NULL AND lng IS NULL AND hours IS NULL
      AND hours_weekday='10:00am - 2:00am' AND hours_weekend='10:00am - 4:00am'
      AND ((id=2934 AND name='Texas Double Deuce Social Club' AND city='Burleson'
        AND website='https://www.txdoubledeuce.com/' AND phone='(817) 717-2222'
        AND address='3509 SW Wilshire blvd' AND latitude=32.48333251 AND longitude=-97.37736150)
       OR (id=2932 AND name='Sportsbook Bishop Arts' AND city='Dallas'
        AND website='https://www.sportsbookba.com/' AND phone='(214) 831-6110'
        AND address='233 W 7th St #100'))
    FOR UPDATE
  ), changed AS (
    UPDATE public.poker_venues AS v SET
      address=CASE WHEN v.id=2934 THEN '309 W Hidden Creek Pkwy' ELSE v.address END,
      zip=CASE WHEN v.id=2934 THEN '76028' ELSE '75208' END,
      latitude=CASE WHEN v.id=2934 THEN 32.525399 ELSE v.latitude END,
      longitude=CASE WHEN v.id=2934 THEN -97.324108 ELSE v.longitude END,
      hours=CASE WHEN v.id=2932 THEN 'Venue hours Mon-Thu 3pm-2am, Fri-Sun 11am-2am' END,
      hours_weekday=NULL, hours_weekend=NULL
    FROM reviewed r WHERE v.id=r.id
    RETURNING v.id,r.website,r.prior,jsonb_build_object('address',v.address,'zip',v.zip,
      'latitude',v.latitude,'longitude',v.longitude,'hours',v.hours,
      'hours_weekday',v.hours_weekday,'hours_weekend',v.hours_weekend) AS revised
  )
  INSERT INTO public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
  SELECT 'poker_venues','poker_venues:'||id,'UPDATE','cb30a410-f83b-41b6-a010-202612291640'::uuid,
    'PNM DIRECTORY CONTACT REVIEW',prior,revised,jsonb_build_object('source_url',website,'reviewed_on_utc','2026-12-29')
  FROM changed;
  IF NOT EXISTS (SELECT 1 FROM public.poker_venues WHERE id=2934 AND address='309 W Hidden Creek Pkwy'
        AND zip='76028' AND latitude=32.525399 AND longitude=-97.324108)
     OR NOT EXISTS (SELECT 1 FROM public.poker_venues WHERE id=2932 AND zip='75208'
        AND hours='Venue hours Mon-Thu 3pm-2am, Fri-Sun 11am-2am') THEN
    RAISE EXCEPTION 'Texas room identity or directory facts changed, recheck sources';
  END IF;
END
$rooms$;
