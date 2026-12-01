-- ═══════════════════════════════════════════════════════════════════════
-- 20261129220522_pnm_venue_websites_names_and_closures.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1 (catalog data only; no schema change)
-- AUTHOR:      Claude (Poker Near Me audit, 2026-11-29)
-- AFFECTS:     public.poker_venues (website, name, city, is_active,
--              is_suppressed, retired_reason) for 77 venues
-- IRREVERSIBLE: no (rollback section at the end restores every old value)
--
-- WHY:
--   Every public venue website was requested from a residential US
--   connection on 2026-11-29. About 60 were dead (domain gone, 404, wrong
--   club's Facebook page, a hijacked domain) and 29 more now redirect to a
--   new address from the same operator. The daily collector refuses pages
--   that land on a different domain (website_redirect_origin_mismatch: 141
--   probes in the last cycle), so those venues' own sites were never read.
--   Each replacement below was confirmed by fetching the page or by search
--   results naming that exact URL as the venue's official site.
--
-- HOW:
--   * 74 website corrections, each guarded by the exact old value.
--   * 7 renames and 1 city correction with evidence (official pages).
--   * 3 venues retired (no poker room / closed / nonexistent), following
--     the existing convention: is_active=false, is_suppressed=true and a
--     retired_reason that names the evidence.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Websites
UPDATE public.poker_venues SET website = 'https://graton.com/' WHERE id = 1823 AND website = 'https://www.gratonresortcasino.com';
UPDATE public.poker_venues SET website = 'https://www.livech.com/maryland/casino-and-gaming/poker' WHERE id = 1837 AND website = 'http://www.marylandlivecasino.com';
UPDATE public.poker_venues SET website = 'https://www.caesars.com/horseshoe-hammond/casino' WHERE id = 1844 AND website = 'http://www.harrahs.com/casinos/horseshoe-hammond/hotel-casino/property-home.shtml';
UPDATE public.poker_venues SET website = 'https://casino.hardrock.com/cincinnati/casino/poker' WHERE id = 1879 AND website = 'https://www.hardrockcasinocincinnati.com/poker.htm';
UPDATE public.poker_venues SET website = 'https://www.livech.com/philadelphia/casino-and-gaming/poker' WHERE id = 1887 AND website = 'https://philadelphia.livecasinohotel.com/casino-and-gaming/poker';
UPDATE public.poker_venues SET website = 'https://www.riverscasino.com/pittsburgh/casino/poker-room' WHERE id = 1889 AND website = 'http://www.riverspokerroom.com/';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/tspokeratshooters/' WHERE id = 1942 AND website = 'https://www.facebook.com/shooterspokerroom';
UPDATE public.poker_venues SET website = 'https://www.win-derby.com/poker' WHERE id = 1943 AND website = 'http://www.derbylanepoker.com/';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/BurtonEaglesPoker/' WHERE id = 1965 AND website = 'https://www.facebook.com/burtoneaglespokerroom';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/LegendsPoker/' WHERE id = 1980 AND website = 'https://www.facebook.com/legendspokerplace';
UPDATE public.poker_venues SET website = 'https://www.caesars.com/silver-legacy-reno' WHERE id = 2172 AND website = 'https://www.silverlegacyreno.com/gaming/poker-room';
UPDATE public.poker_venues SET website = 'https://casino.hardrock.com/coconut-creek' WHERE id = 2243 AND website = 'https://www.seminolecoconutcreekcasino.com';
UPDATE public.poker_venues SET website = NULL WHERE id = 2264 AND website = 'https://www.facebook.com/Johnny-Chans-88-Social-102732678001836/';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-meadows/' WHERE id = 2307 AND website = 'https://www.hollywoodmeadows.com';
UPDATE public.poker_venues SET website = 'https://paradice.boydgaming.com/' WHERE id = 2317 AND website = 'https://www.paradicecasino.com';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/offsuitlounge/' WHERE id = 2417 AND website = 'https://www.offsuitlounge.com/';
UPDATE public.poker_venues SET website = NULL WHERE id = 2457 AND website = 'https://www.facebook.com/OdessaCCC/';
UPDATE public.poker_venues SET website = 'https://casinos.ballys.com/dover/' WHERE id = 2497 AND website = 'http://www.doverdowns.com/';
UPDATE public.poker_venues SET website = 'https://riverroompoker.net/' WHERE id = 2809 AND website = 'https://riverroompoker.com';
UPDATE public.poker_venues SET website = NULL WHERE id = 2810 AND website = 'https://opsocialclub.com';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/p/Fernley-Nugget-Casino-61567162345685/' WHERE id = 2852 AND website = 'http://www.nuggetcasinos.com/';
UPDATE public.poker_venues SET website = 'https://500clubcasino.com/games/' WHERE id = 2861 AND website = 'http://www.500clubcasino.com/';
UPDATE public.poker_venues SET website = 'https://casinomerced.com/' WHERE id = 2868 AND website = 'https://www.facebook.com/CasinoMerced/';
UPDATE public.poker_venues SET website = 'https://www.slo-poker.com/' WHERE id = 2870 AND website = 'http://www.slopoker.com/';
UPDATE public.poker_venues SET website = 'https://ovcardroom.com/' WHERE id = 2879 AND website = 'http://oceanviewcasino.com/';
UPDATE public.poker_venues SET website = 'https://petes881club.com/' WHERE id = 2883 AND website = 'http://www.petes881.com/';
UPDATE public.poker_venues SET website = 'https://wanaaha.com/casino/' WHERE id = 2888 AND website = 'https://www.wanaaha.com/casino/wanaaha-casino-poker/';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/alphacardclub' WHERE id = 2904 AND website = 'https://alphacardclub.com/';
UPDATE public.poker_venues SET website = 'https://amarillosocialclub.com/' WHERE id = 2905 AND website = 'https://www.facebook.com/people/Amarillo-Poker-Club/100074334965479/';
UPDATE public.poker_venues SET website = NULL WHERE id = 2908 AND website = 'https://www.pokeratlas.com/poker-room/broadway-social-club-richmond';
UPDATE public.poker_venues SET website = 'https://www.pokerodessa.com/' WHERE id = 2910 AND website = 'https://www.facebook.com/OdessaCCC/';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/p/Johnys-Social-Card-Club-61562468185032/' WHERE id = 2919 AND website = 'https://johnny''ssocialcardclub.com';
UPDATE public.poker_venues SET website = 'https://thespeakeasycardroom.com/' WHERE id = 2945 AND website = 'https://www.pokeratlas.com/poker-room/the-speakeasy-card-room-gordon';
UPDATE public.poker_venues SET website = NULL WHERE id = 2946 AND website = 'https://www.thewarroom.rsvp';
UPDATE public.poker_venues SET website = 'https://www.livech.com/pittsburgh/casino-and-gaming/poker' WHERE id = 2953 AND website = 'https://pittsburgh.livecasinohotel.com/casino-and-gaming/poker';
UPDATE public.poker_venues SET website = 'https://www.senecagames.com/salamanca-poker' WHERE id = 2956 AND website = 'http://www.senecapoker.com/';
UPDATE public.poker_venues SET website = 'https://www.baymillscasinos.com/gaming/table-games/' WHERE id = 2965 AND website = 'http://www.baymillscasinos.com/index.php/casino/table-games/153-poker-room';
UPDATE public.poker_venues SET website = 'https://www.odawacasino.com/game-type/poker/' WHERE id = 2972 AND website = 'http://www.odawacasino.com/gaming/poker-room.html';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/profile.php?id=61570888414421' WHERE id = 2996 AND website = 'http://Broadwaygrill.net';
UPDATE public.poker_venues SET website = 'https://buzzinncasino.com/' WHERE id = 2997 AND website = 'http://www.buzzinncasino.com/home.html';
UPDATE public.poker_venues SET website = 'https://buzzinnsteakhouse.com/' WHERE id = 2999 AND website = 'http://www.buzzinnsteakhouse.com/home.html';
UPDATE public.poker_venues SET website = 'https://buzzinnsteakhouse.com/' WHERE id = 3000 AND website = 'http://www.buzzinnsteakhouse.com/home.html';
UPDATE public.poker_venues SET website = 'https://buzzinnsteakhouse.com/' WHERE id = 3003 AND website = 'http://www.buzzinnsteakhouse.com/home.html';
UPDATE public.poker_venues SET website = 'https://buzzinnsteakhouse.com/' WHERE id = 3004 AND website = 'http://www.buzzinnsteakhouse.com/home.html';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/clearwatersalooncasino/' WHERE id = 3006 AND website = 'https://www.facebook.com/pg/clearwatersalooncasino/about/?ref=page_internal';
UPDATE public.poker_venues SET website = NULL WHERE id = 3008 AND website = 'http://pascocasino.com/';
UPDATE public.poker_venues SET website = 'https://tricitiespoker.com/' WHERE id = 3009 AND website = 'https://desertbluffspoker.com/';
UPDATE public.poker_venues SET website = 'https://littlecreek.com/' WHERE id = 3017 AND website = 'http://www.little-creek.com/';
UPDATE public.poker_venues SET website = 'https://www.fortunegamingnw.com/gaming/poker/the-last-frontier-poker-room' WHERE id = 3024 AND website = 'https://lastfrontiercasino.com/';
UPDATE public.poker_venues SET website = 'https://fortunebay.com/index.php/casino/tablegames' WHERE id = 3037 AND website = 'http://www.fortunebay.com/';
UPDATE public.poker_venues SET website = 'https://northernlightscasino.com/gaming/' WHERE id = 3038 AND website = 'http://www.northernlightscasino.com/gaming.html';
UPDATE public.poker_venues SET website = 'https://www.sevenclanscasino.com/casino/warroad/games/' WHERE id = 3040 AND website = 'https://www.sevenclanscasino.com/wr_poker/';
UPDATE public.poker_venues SET website = 'https://www.starcasino.com/mahnomen/casino/poker/' WHERE id = 3041 AND website = 'https://www.starcasino.com/mahnomen-home-2/mahnomen-casino/poker/';
UPDATE public.poker_venues SET website = 'https://www.caesars.com/indiana-grand' WHERE id = 3055 AND website = 'http://www.indianagrand.com/';
UPDATE public.poker_venues SET website = 'https://ipbiloxi.boydgaming.com/' WHERE id = 3060 AND website = 'http://www.ipbiloxi.com/';
UPDATE public.poker_venues SET website = 'https://choctawpines.com/' WHERE id = 3068 AND website = 'http://www.jenachoctawpinescasino.com/';
UPDATE public.poker_venues SET website = 'https://www.lbatonrouge.com/casino/red-stick-poker' WHERE id = 3069 AND website = 'https://www.lbatonrouge.com/casino/poker-room/';
UPDATE public.poker_venues SET website = 'https://www.silveradofranklin.com/casino/poker/' WHERE id = 3078 AND website = 'https://www.silveradofranklin.com/gaming/poker-room.html';
UPDATE public.poker_venues SET website = 'https://casinos.ballys.com/black-hawk/' WHERE id = 3102 AND website = 'https://www.ballys.com/black-hawk';
UPDATE public.poker_venues SET website = 'https://www.jamulcasino.com/casino/poker-room/' WHERE id = 3352 AND website = 'https://www.jamulcasinosd.com/poker-room/';
UPDATE public.poker_venues SET website = 'https://windcreek.com/bethlehem' WHERE id = 3372 AND website = 'https://www.windcreekbethlehem.com/Gaming/poker-room.html';
UPDATE public.poker_venues SET website = 'https://www.saharalasvegas.com/casino' WHERE id = 3407 AND website = 'https://sahara.lv/pokerroom';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-st-louis/casino/poker' WHERE id = 3431 AND website = 'https://www.hollywoodcasinostlouis.com/casino/poker';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-columbus/' WHERE id = 3433 AND website = 'http://www.hollywoodcolumbus.com/';
UPDATE public.poker_venues SET website = 'https://casino.hardrock.com/immokalee' WHERE id = 3453 AND website = 'http://www.seminoleimmokaleecasino.com/';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-morgantown/casino' WHERE id = 3456 AND website = 'https://www.hollywoodmorgantowncasino.com/casino/poker';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-perryville/casino/poker-room' WHERE id = 3457 AND website = 'https://www.hollywoodcasinoperryville.com/poker/';
UPDATE public.poker_venues SET website = 'https://www.facebook.com/oceancasino/' WHERE id = 3465 AND website = 'http://www.oceangamingcasino.com/gaming.html';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-bangor/' WHERE id = 3466 AND website = 'http://www.hollywoodcasinobangor.com/';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-charles-town/' WHERE id = 3469 AND website = 'http://www.hollywoodcasinocharlestown.com/';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-toledo/' WHERE id = 3472 AND website = 'http://www.hollywoodcasinotoledo.com/';
UPDATE public.poker_venues SET website = 'https://www.potawatomi.com/' WHERE id = 3481 AND website = 'http://paysbig.com/';
UPDATE public.poker_venues SET website = 'https://oneidacasinohotel.com/poker/' WHERE id = 3482 AND website = 'http://www.oneidabingoandcasino.net/casino/poker/';
UPDATE public.poker_venues SET website = 'https://www.pennentertainment.com/hollywood-kansas/' WHERE id = 3483 AND website = 'https://www.hollywoodcasinokansas.com/';

-- 2. Names and city
UPDATE public.poker_venues SET name = 'Win! Derby (Derby Lane)' WHERE id = 1943 AND name = 'Derby Lane Poker Room';
UPDATE public.poker_venues SET name = 'OffSuit Cigar and Poker Lounge' WHERE id = 2417 AND name = 'Offsuit Poker Lounge';
UPDATE public.poker_venues SET name = 'Casino Merced' WHERE id = 2868 AND name = 'Casino Merced Casino';
UPDATE public.poker_venues SET name = 'Seneca Gaming & Entertainment Salamanca' WHERE id = 2956 AND name = 'Seneca Salamanca Casino';
UPDATE public.poker_venues SET name = 'Island Resort & Casino' WHERE id = 2967 AND name = 'Island Casino';
UPDATE public.poker_venues SET name = 'Wind Creek Bethlehem' WHERE id = 3372 AND name = 'Sands Bethlehem';
UPDATE public.poker_venues SET name = 'Oneida Casino Hotel' WHERE id = 3482 AND name = 'Oneida Casino';
UPDATE public.poker_venues SET city = 'Metamora' WHERE id = 1980 AND city = 'Las Vegas';

-- 3. Retirements
UPDATE public.poker_venues SET is_active = false, is_suppressed = true, retired_reason = 'Closed: the host Roundtree Bar & Grill is listed as permanently closed and its domain no longer resolves. Verified 2026-11-29.' WHERE id = 1973 AND is_active;
UPDATE public.poker_venues SET is_active = false, is_suppressed = true, retired_reason = 'No such club: no poker room named Beaumont Card Club exists; this row''s coordinates and Facebook link both belong to Celebrity Card Club Odessa (2910), which is listed separately. Verified 2026-11-29.' WHERE id = 2457 AND is_active;
UPDATE public.poker_venues SET is_active = false, is_suppressed = true, retired_reason = 'Live poker barred: federal courts permanently enjoined the casino''s poker room in 2014-15; the casino itself still operates without poker. Verified 2026-11-29 (cdacasino.com, court rulings).' WHERE id = 2488 AND is_active;

-- 4. Verify every intended value is now in place (aborts the whole change otherwise)
DO $$
DECLARE missing int;
BEGIN
  -- Each condition names one id, so the sum counts satisfied changes, not rows.
  SELECT 85 - coalesce(sum(
      ((id = 1823 AND website IS NOT DISTINCT FROM 'https://graton.com/'))::int
    + ((id = 1837 AND website IS NOT DISTINCT FROM 'https://www.livech.com/maryland/casino-and-gaming/poker'))::int
    + ((id = 1844 AND website IS NOT DISTINCT FROM 'https://www.caesars.com/horseshoe-hammond/casino'))::int
    + ((id = 1879 AND website IS NOT DISTINCT FROM 'https://casino.hardrock.com/cincinnati/casino/poker'))::int
    + ((id = 1887 AND website IS NOT DISTINCT FROM 'https://www.livech.com/philadelphia/casino-and-gaming/poker'))::int
    + ((id = 1889 AND website IS NOT DISTINCT FROM 'https://www.riverscasino.com/pittsburgh/casino/poker-room'))::int
    + ((id = 1942 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/tspokeratshooters/'))::int
    + ((id = 1943 AND website IS NOT DISTINCT FROM 'https://www.win-derby.com/poker'))::int
    + ((id = 1965 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/BurtonEaglesPoker/'))::int
    + ((id = 1980 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/LegendsPoker/'))::int
    + ((id = 2172 AND website IS NOT DISTINCT FROM 'https://www.caesars.com/silver-legacy-reno'))::int
    + ((id = 2243 AND website IS NOT DISTINCT FROM 'https://casino.hardrock.com/coconut-creek'))::int
    + ((id = 2264 AND website IS NOT DISTINCT FROM NULL))::int
    + ((id = 2307 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-meadows/'))::int
    + ((id = 2317 AND website IS NOT DISTINCT FROM 'https://paradice.boydgaming.com/'))::int
    + ((id = 2417 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/offsuitlounge/'))::int
    + ((id = 2457 AND website IS NOT DISTINCT FROM NULL))::int
    + ((id = 2497 AND website IS NOT DISTINCT FROM 'https://casinos.ballys.com/dover/'))::int
    + ((id = 2809 AND website IS NOT DISTINCT FROM 'https://riverroompoker.net/'))::int
    + ((id = 2810 AND website IS NOT DISTINCT FROM NULL))::int
    + ((id = 2852 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/p/Fernley-Nugget-Casino-61567162345685/'))::int
    + ((id = 2861 AND website IS NOT DISTINCT FROM 'https://500clubcasino.com/games/'))::int
    + ((id = 2868 AND website IS NOT DISTINCT FROM 'https://casinomerced.com/'))::int
    + ((id = 2870 AND website IS NOT DISTINCT FROM 'https://www.slo-poker.com/'))::int
    + ((id = 2879 AND website IS NOT DISTINCT FROM 'https://ovcardroom.com/'))::int
    + ((id = 2883 AND website IS NOT DISTINCT FROM 'https://petes881club.com/'))::int
    + ((id = 2888 AND website IS NOT DISTINCT FROM 'https://wanaaha.com/casino/'))::int
    + ((id = 2904 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/alphacardclub'))::int
    + ((id = 2905 AND website IS NOT DISTINCT FROM 'https://amarillosocialclub.com/'))::int
    + ((id = 2908 AND website IS NOT DISTINCT FROM NULL))::int
    + ((id = 2910 AND website IS NOT DISTINCT FROM 'https://www.pokerodessa.com/'))::int
    + ((id = 2919 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/p/Johnys-Social-Card-Club-61562468185032/'))::int
    + ((id = 2945 AND website IS NOT DISTINCT FROM 'https://thespeakeasycardroom.com/'))::int
    + ((id = 2946 AND website IS NOT DISTINCT FROM NULL))::int
    + ((id = 2953 AND website IS NOT DISTINCT FROM 'https://www.livech.com/pittsburgh/casino-and-gaming/poker'))::int
    + ((id = 2956 AND website IS NOT DISTINCT FROM 'https://www.senecagames.com/salamanca-poker'))::int
    + ((id = 2965 AND website IS NOT DISTINCT FROM 'https://www.baymillscasinos.com/gaming/table-games/'))::int
    + ((id = 2972 AND website IS NOT DISTINCT FROM 'https://www.odawacasino.com/game-type/poker/'))::int
    + ((id = 2996 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/profile.php?id=61570888414421'))::int
    + ((id = 2997 AND website IS NOT DISTINCT FROM 'https://buzzinncasino.com/'))::int
    + ((id = 2999 AND website IS NOT DISTINCT FROM 'https://buzzinnsteakhouse.com/'))::int
    + ((id = 3000 AND website IS NOT DISTINCT FROM 'https://buzzinnsteakhouse.com/'))::int
    + ((id = 3003 AND website IS NOT DISTINCT FROM 'https://buzzinnsteakhouse.com/'))::int
    + ((id = 3004 AND website IS NOT DISTINCT FROM 'https://buzzinnsteakhouse.com/'))::int
    + ((id = 3006 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/clearwatersalooncasino/'))::int
    + ((id = 3008 AND website IS NOT DISTINCT FROM NULL))::int
    + ((id = 3009 AND website IS NOT DISTINCT FROM 'https://tricitiespoker.com/'))::int
    + ((id = 3017 AND website IS NOT DISTINCT FROM 'https://littlecreek.com/'))::int
    + ((id = 3024 AND website IS NOT DISTINCT FROM 'https://www.fortunegamingnw.com/gaming/poker/the-last-frontier-poker-room'))::int
    + ((id = 3037 AND website IS NOT DISTINCT FROM 'https://fortunebay.com/index.php/casino/tablegames'))::int
    + ((id = 3038 AND website IS NOT DISTINCT FROM 'https://northernlightscasino.com/gaming/'))::int
    + ((id = 3040 AND website IS NOT DISTINCT FROM 'https://www.sevenclanscasino.com/casino/warroad/games/'))::int
    + ((id = 3041 AND website IS NOT DISTINCT FROM 'https://www.starcasino.com/mahnomen/casino/poker/'))::int
    + ((id = 3055 AND website IS NOT DISTINCT FROM 'https://www.caesars.com/indiana-grand'))::int
    + ((id = 3060 AND website IS NOT DISTINCT FROM 'https://ipbiloxi.boydgaming.com/'))::int
    + ((id = 3068 AND website IS NOT DISTINCT FROM 'https://choctawpines.com/'))::int
    + ((id = 3069 AND website IS NOT DISTINCT FROM 'https://www.lbatonrouge.com/casino/red-stick-poker'))::int
    + ((id = 3078 AND website IS NOT DISTINCT FROM 'https://www.silveradofranklin.com/casino/poker/'))::int
    + ((id = 3102 AND website IS NOT DISTINCT FROM 'https://casinos.ballys.com/black-hawk/'))::int
    + ((id = 3352 AND website IS NOT DISTINCT FROM 'https://www.jamulcasino.com/casino/poker-room/'))::int
    + ((id = 3372 AND website IS NOT DISTINCT FROM 'https://windcreek.com/bethlehem'))::int
    + ((id = 3407 AND website IS NOT DISTINCT FROM 'https://www.saharalasvegas.com/casino'))::int
    + ((id = 3431 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-st-louis/casino/poker'))::int
    + ((id = 3433 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-columbus/'))::int
    + ((id = 3453 AND website IS NOT DISTINCT FROM 'https://casino.hardrock.com/immokalee'))::int
    + ((id = 3456 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-morgantown/casino'))::int
    + ((id = 3457 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-perryville/casino/poker-room'))::int
    + ((id = 3465 AND website IS NOT DISTINCT FROM 'https://www.facebook.com/oceancasino/'))::int
    + ((id = 3466 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-bangor/'))::int
    + ((id = 3469 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-charles-town/'))::int
    + ((id = 3472 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-toledo/'))::int
    + ((id = 3481 AND website IS NOT DISTINCT FROM 'https://www.potawatomi.com/'))::int
    + ((id = 3482 AND website IS NOT DISTINCT FROM 'https://oneidacasinohotel.com/poker/'))::int
    + ((id = 3483 AND website IS NOT DISTINCT FROM 'https://www.pennentertainment.com/hollywood-kansas/'))::int
    + ((id = 1943 AND name = 'Win! Derby (Derby Lane)'))::int
    + ((id = 2417 AND name = 'OffSuit Cigar and Poker Lounge'))::int
    + ((id = 2868 AND name = 'Casino Merced'))::int
    + ((id = 2956 AND name = 'Seneca Gaming & Entertainment Salamanca'))::int
    + ((id = 2967 AND name = 'Island Resort & Casino'))::int
    + ((id = 3372 AND name = 'Wind Creek Bethlehem'))::int
    + ((id = 3482 AND name = 'Oneida Casino Hotel'))::int
    + ((id = 1980 AND city = 'Metamora'))::int
    + ((id = 1973 AND NOT is_active AND is_suppressed AND retired_reason IS NOT NULL))::int
    + ((id = 2457 AND NOT is_active AND is_suppressed AND retired_reason IS NOT NULL))::int
    + ((id = 2488 AND NOT is_active AND is_suppressed AND retired_reason IS NOT NULL))::int
  ), 0) INTO missing FROM public.poker_venues;
  IF missing <> 0 THEN
    RAISE EXCEPTION 'venue catalog fix incomplete: % expected values missing', missing;
  END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste to restore every old value):
-- BEGIN;
-- UPDATE public.poker_venues SET website = 'https://www.gratonresortcasino.com' WHERE id = 1823;
-- UPDATE public.poker_venues SET website = 'http://www.marylandlivecasino.com' WHERE id = 1837;
-- UPDATE public.poker_venues SET website = 'http://www.harrahs.com/casinos/horseshoe-hammond/hotel-casino/property-home.shtml' WHERE id = 1844;
-- UPDATE public.poker_venues SET website = 'https://www.hardrockcasinocincinnati.com/poker.htm' WHERE id = 1879;
-- UPDATE public.poker_venues SET website = 'https://philadelphia.livecasinohotel.com/casino-and-gaming/poker' WHERE id = 1887;
-- UPDATE public.poker_venues SET website = 'http://www.riverspokerroom.com/' WHERE id = 1889;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/shooterspokerroom' WHERE id = 1942;
-- UPDATE public.poker_venues SET website = 'http://www.derbylanepoker.com/' WHERE id = 1943;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/burtoneaglespokerroom' WHERE id = 1965;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/legendspokerplace' WHERE id = 1980;
-- UPDATE public.poker_venues SET website = 'https://www.silverlegacyreno.com/gaming/poker-room' WHERE id = 2172;
-- UPDATE public.poker_venues SET website = 'https://www.seminolecoconutcreekcasino.com' WHERE id = 2243;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/Johnny-Chans-88-Social-102732678001836/' WHERE id = 2264;
-- UPDATE public.poker_venues SET website = 'https://www.hollywoodmeadows.com' WHERE id = 2307;
-- UPDATE public.poker_venues SET website = 'https://www.paradicecasino.com' WHERE id = 2317;
-- UPDATE public.poker_venues SET website = 'https://www.offsuitlounge.com/' WHERE id = 2417;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/OdessaCCC/' WHERE id = 2457;
-- UPDATE public.poker_venues SET website = 'http://www.doverdowns.com/' WHERE id = 2497;
-- UPDATE public.poker_venues SET website = 'https://riverroompoker.com' WHERE id = 2809;
-- UPDATE public.poker_venues SET website = 'https://opsocialclub.com' WHERE id = 2810;
-- UPDATE public.poker_venues SET website = 'http://www.nuggetcasinos.com/' WHERE id = 2852;
-- UPDATE public.poker_venues SET website = 'http://www.500clubcasino.com/' WHERE id = 2861;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/CasinoMerced/' WHERE id = 2868;
-- UPDATE public.poker_venues SET website = 'http://www.slopoker.com/' WHERE id = 2870;
-- UPDATE public.poker_venues SET website = 'http://oceanviewcasino.com/' WHERE id = 2879;
-- UPDATE public.poker_venues SET website = 'http://www.petes881.com/' WHERE id = 2883;
-- UPDATE public.poker_venues SET website = 'https://www.wanaaha.com/casino/wanaaha-casino-poker/' WHERE id = 2888;
-- UPDATE public.poker_venues SET website = 'https://alphacardclub.com/' WHERE id = 2904;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/people/Amarillo-Poker-Club/100074334965479/' WHERE id = 2905;
-- UPDATE public.poker_venues SET website = 'https://www.pokeratlas.com/poker-room/broadway-social-club-richmond' WHERE id = 2908;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/OdessaCCC/' WHERE id = 2910;
-- UPDATE public.poker_venues SET website = 'https://johnny''ssocialcardclub.com' WHERE id = 2919;
-- UPDATE public.poker_venues SET website = 'https://www.pokeratlas.com/poker-room/the-speakeasy-card-room-gordon' WHERE id = 2945;
-- UPDATE public.poker_venues SET website = 'https://www.thewarroom.rsvp' WHERE id = 2946;
-- UPDATE public.poker_venues SET website = 'https://pittsburgh.livecasinohotel.com/casino-and-gaming/poker' WHERE id = 2953;
-- UPDATE public.poker_venues SET website = 'http://www.senecapoker.com/' WHERE id = 2956;
-- UPDATE public.poker_venues SET website = 'http://www.baymillscasinos.com/index.php/casino/table-games/153-poker-room' WHERE id = 2965;
-- UPDATE public.poker_venues SET website = 'http://www.odawacasino.com/gaming/poker-room.html' WHERE id = 2972;
-- UPDATE public.poker_venues SET website = 'http://Broadwaygrill.net' WHERE id = 2996;
-- UPDATE public.poker_venues SET website = 'http://www.buzzinncasino.com/home.html' WHERE id = 2997;
-- UPDATE public.poker_venues SET website = 'http://www.buzzinnsteakhouse.com/home.html' WHERE id = 2999;
-- UPDATE public.poker_venues SET website = 'http://www.buzzinnsteakhouse.com/home.html' WHERE id = 3000;
-- UPDATE public.poker_venues SET website = 'http://www.buzzinnsteakhouse.com/home.html' WHERE id = 3003;
-- UPDATE public.poker_venues SET website = 'http://www.buzzinnsteakhouse.com/home.html' WHERE id = 3004;
-- UPDATE public.poker_venues SET website = 'https://www.facebook.com/pg/clearwatersalooncasino/about/?ref=page_internal' WHERE id = 3006;
-- UPDATE public.poker_venues SET website = 'http://pascocasino.com/' WHERE id = 3008;
-- UPDATE public.poker_venues SET website = 'https://desertbluffspoker.com/' WHERE id = 3009;
-- UPDATE public.poker_venues SET website = 'http://www.little-creek.com/' WHERE id = 3017;
-- UPDATE public.poker_venues SET website = 'https://lastfrontiercasino.com/' WHERE id = 3024;
-- UPDATE public.poker_venues SET website = 'http://www.fortunebay.com/' WHERE id = 3037;
-- UPDATE public.poker_venues SET website = 'http://www.northernlightscasino.com/gaming.html' WHERE id = 3038;
-- UPDATE public.poker_venues SET website = 'https://www.sevenclanscasino.com/wr_poker/' WHERE id = 3040;
-- UPDATE public.poker_venues SET website = 'https://www.starcasino.com/mahnomen-home-2/mahnomen-casino/poker/' WHERE id = 3041;
-- UPDATE public.poker_venues SET website = 'http://www.indianagrand.com/' WHERE id = 3055;
-- UPDATE public.poker_venues SET website = 'http://www.ipbiloxi.com/' WHERE id = 3060;
-- UPDATE public.poker_venues SET website = 'http://www.jenachoctawpinescasino.com/' WHERE id = 3068;
-- UPDATE public.poker_venues SET website = 'https://www.lbatonrouge.com/casino/poker-room/' WHERE id = 3069;
-- UPDATE public.poker_venues SET website = 'https://www.silveradofranklin.com/gaming/poker-room.html' WHERE id = 3078;
-- UPDATE public.poker_venues SET website = 'https://www.ballys.com/black-hawk' WHERE id = 3102;
-- UPDATE public.poker_venues SET website = 'https://www.jamulcasinosd.com/poker-room/' WHERE id = 3352;
-- UPDATE public.poker_venues SET website = 'https://www.windcreekbethlehem.com/Gaming/poker-room.html' WHERE id = 3372;
-- UPDATE public.poker_venues SET website = 'https://sahara.lv/pokerroom' WHERE id = 3407;
-- UPDATE public.poker_venues SET website = 'https://www.hollywoodcasinostlouis.com/casino/poker' WHERE id = 3431;
-- UPDATE public.poker_venues SET website = 'http://www.hollywoodcolumbus.com/' WHERE id = 3433;
-- UPDATE public.poker_venues SET website = 'http://www.seminoleimmokaleecasino.com/' WHERE id = 3453;
-- UPDATE public.poker_venues SET website = 'https://www.hollywoodmorgantowncasino.com/casino/poker' WHERE id = 3456;
-- UPDATE public.poker_venues SET website = 'https://www.hollywoodcasinoperryville.com/poker/' WHERE id = 3457;
-- UPDATE public.poker_venues SET website = 'http://www.oceangamingcasino.com/gaming.html' WHERE id = 3465;
-- UPDATE public.poker_venues SET website = 'http://www.hollywoodcasinobangor.com/' WHERE id = 3466;
-- UPDATE public.poker_venues SET website = 'http://www.hollywoodcasinocharlestown.com/' WHERE id = 3469;
-- UPDATE public.poker_venues SET website = 'http://www.hollywoodcasinotoledo.com/' WHERE id = 3472;
-- UPDATE public.poker_venues SET website = 'http://paysbig.com/' WHERE id = 3481;
-- UPDATE public.poker_venues SET website = 'http://www.oneidabingoandcasino.net/casino/poker/' WHERE id = 3482;
-- UPDATE public.poker_venues SET website = 'https://www.hollywoodcasinokansas.com/' WHERE id = 3483;
-- UPDATE public.poker_venues SET name = 'Derby Lane Poker Room' WHERE id = 1943;
-- UPDATE public.poker_venues SET name = 'Offsuit Poker Lounge' WHERE id = 2417;
-- UPDATE public.poker_venues SET name = 'Casino Merced Casino' WHERE id = 2868;
-- UPDATE public.poker_venues SET name = 'Seneca Salamanca Casino' WHERE id = 2956;
-- UPDATE public.poker_venues SET name = 'Island Casino' WHERE id = 2967;
-- UPDATE public.poker_venues SET name = 'Sands Bethlehem' WHERE id = 3372;
-- UPDATE public.poker_venues SET name = 'Oneida Casino' WHERE id = 3482;
-- UPDATE public.poker_venues SET city = 'Las Vegas' WHERE id = 1980;
-- UPDATE public.poker_venues SET is_active = true, is_suppressed = false, retired_reason = NULL WHERE id = 1973;
-- UPDATE public.poker_venues SET is_active = true, is_suppressed = false, retired_reason = NULL WHERE id = 2457;
-- UPDATE public.poker_venues SET is_active = true, is_suppressed = false, retired_reason = NULL WHERE id = 2488;
-- COMMIT;
