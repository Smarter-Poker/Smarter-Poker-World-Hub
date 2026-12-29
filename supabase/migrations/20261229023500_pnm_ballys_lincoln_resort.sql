-- TIER: 1 (venue catalog only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, active Lincoln listing only
-- IRREVERSIBLE: no. The previous values are guarded below.
-- Update contact details and the dated gaming-floor policy without changing
-- the venue slug, tournament feeds, schedules or retired Twin River listings.
-- https://casinos.ballys.com/lincoln/
-- https://www.visitrhodeisland.com/listing/ballys-lincoln-casino-resort/8745/
-- https://webserver.rilegislature.gov/Statutes/TITLE23/23-20.10/23-20.10-6.1_23-20.10-6.1.htm
DO $resort$
DECLARE
  policy_text constant text := 'Starting January 1, 2027, all gaming floors are smoke-free under Rhode Island Public Law 2025, Chapter 445. The enclosed smoking lounge is on Level 1 near Players Club. Plume & Proof Cigar Bar remains open.';
BEGIN
  UPDATE public.poker_venues
     SET name = 'Bally''s Lincoln Casino Resort', zip = '02865',
         website = 'https://casinos.ballys.com/lincoln/',
         phone = '(844) 922-5597', about = policy_text
   WHERE id = 3467 AND name = 'Bally''s Lincoln' AND slug = 'ballys-lincoln'
     AND address = '100 Twin River Road' AND city = 'Lincoln' AND state = 'RI'
     AND is_active AND NOT is_suppressed
     AND website = 'https://casinos.ballys.com/lincoln/casino.htm'
     AND zip IS NULL AND phone IS NULL AND about IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.poker_venues
     WHERE id = 3467 AND name = 'Bally''s Lincoln Casino Resort'
       AND address = '100 Twin River Road' AND city = 'Lincoln' AND state = 'RI'
       AND slug = 'ballys-lincoln' AND pokeratlas_slug = 'lincoln'
       AND is_active AND NOT is_suppressed AND zip = '02865'
       AND website = 'https://casinos.ballys.com/lincoln/'
       AND phone = '(844) 922-5597' AND about = policy_text
  ) THEN
    RAISE EXCEPTION 'Lincoln venue 3467 changed or missing. Review the current listing.';
  END IF;
END
$resort$;
