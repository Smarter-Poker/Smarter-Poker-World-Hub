-- TIER: 1 (public directory)
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. The audit rows hold every prior value; restore a row only
-- while it still matches this batch.
--
-- Working through the collector's review queue (December 30, 2026) found five
-- Houston rooms still listed after they closed or were replaced, two listed as
-- open around the clock that are not open, two travelling Illinois hosts at an
-- address they left, and nine running rooms we did not list. Street points are
-- US Census interpolated. Hours come from the operator, except Prime Time
-- Social, which has no website; Poker Knights publishes none, so its stay
-- unknown. Slugs of existing rooms do not change, so every link keeps working.

with evidence(id,name,address,reason,source) as (values
  (2262, 'Prime Social', '7801 Westheimer Road', 'Retired closed poker club: Prime Social (Houston, TX) closed; Prime Time Social opened at the same address on December 4, 2026 and is listed separately. Verified 2026-12-30.', 'https://houstonpoker.com/'),
  (2263, 'Legends Poker Room', '9275 Richmond Ave, Suite 101', 'Retired closed poker club: Legends Poker Room (Houston, TX) is reported closed by the Houston room guide and marked closed all day on PokerAtlas. Verified 2026-12-30.', 'https://houstonpoker.com/'),
  (2419, 'River Room Social Club', '2730 Fondren Road', 'Retired closed poker club: River Room Social Club (Houston, TX) announced its permanent closure on PokerAtlas; Houston Social Cardroom is listed separately at the address. Verified 2026-12-30.', 'https://www.pokeratlas.com/poker-room/river-room-social-club-houston'),
  (2421, 'Stars Poker Club', '11078 Veterans Memorial Drive, #450', 'Retired replaced poker club: Stars Poker Club (Houston, TX) lists no games or hours; The Wheel Social Club runs in the same suite and is listed separately. Verified 2026-12-30.', 'https://www.pokeratlas.com/poker-room/stars-poker-club-houston/cash-games'),
  (2901, '9 Dragons Social Club', '6821 S Gessner Road', 'Retired closed poker club: 9 Dragons Social Club (Houston, TX) is reported closed by the Houston room guide and marked closed on PokerAtlas. Verified 2026-12-30.', 'https://houstonpoker.com/')
), eligible as materialized (
  select v.id,to_jsonb(v) as before,to_jsonb(e) as proof from public.poker_venues v join evidence e on v.id=e.id and v.name=e.name and v.address=e.address
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
  for update of v
), changed as (
  update public.poker_venues v set is_active=false,is_suppressed=true,retired_at=now(),retired_reason=x.proof->>'reason'
  from eligible x where v.id=x.id returning v.id,x.before,x.proof,to_jsonb(v) as after
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302300'::uuid,'PNM DIRECTORY REVIEW',
  (select jsonb_object_agg(k,before->k) from unnest(array['is_active','is_suppressed','retired_at','retired_reason']) k),
  (select jsonb_object_agg(k,after->k) from unnest(array['is_active','is_suppressed','retired_at','retired_reason']) k),
  jsonb_build_object('source',proof->>'source') from changed;

with evidence(id,name,old_hours,hours,source) as (values
  (2909, 'Capri Poker Room', '24/7', 'Temporarily closed while it relocates (call before you go)', 'https://houstonpoker.com/'),
  (2915, 'Fortune Poker Club', '24/7', 'Not open yet (call before you go)', 'https://www.pokeratlas.com/poker-room/fortune-poker-club-houston')
), eligible as materialized (
  select v.id,to_jsonb(v) as before,to_jsonb(e) as proof from public.poker_venues v join evidence e on v.id=e.id and v.name=e.name and v.hours=e.old_hours
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
  for update of v
), changed as (
  update public.poker_venues v set hours=x.proof->>'hours'
  from eligible x where v.id=x.id returning v.id,x.before,x.proof,to_jsonb(v) as after
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302300'::uuid,'PNM DIRECTORY REVIEW',
  (select jsonb_object_agg(k,before->k) from unnest(array['hours']) k),
  (select jsonb_object_agg(k,after->k) from unnest(array['hours']) k),
  jsonb_build_object('source',proof->>'source') from changed;

with evidence(id,name,old_address,address,city,zip,latitude,longitude,atlas,source) as (values
  (2803, 'Windy City Poker Championship', '4201 W. 167th Street', '395 E Richton Rd', 'Crete', '60417', 41.459583, -87.605896, 'windy-city-poker-crete', 'https://windycity.poker/calendar/g-30-1mq5g02370u42fohqelk80dgda_202512211800'),
  (2823, 'Play Poker Chicago', '1416 West Jefferson Street', '2625 Ingalls Avenue', 'Joliet', '60435', 41.544033, -88.141413, null, 'https://www.playpokerchicago.com/')
), eligible as materialized (
  select v.id,to_jsonb(v) as before,to_jsonb(e) as proof from public.poker_venues v join evidence e on v.id=e.id and v.name=e.name and v.address=e.old_address
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
  for update of v
), changed as (
  update public.poker_venues v set address=x.proof->>'address',city=x.proof->>'city',zip=x.proof->>'zip',
    latitude=(x.proof->>'latitude')::numeric,longitude=(x.proof->>'longitude')::numeric,
    pokeratlas_slug=coalesce(x.proof->>'atlas',v.pokeratlas_slug),
    pokeratlas_url=coalesce('https://www.pokeratlas.com/poker-room/'||(x.proof->>'atlas'),v.pokeratlas_url),
    scrape_url=coalesce('https://www.pokeratlas.com/poker-room/'||(x.proof->>'atlas')||'/tournaments',v.scrape_url),
    schedule_scrape_url=coalesce('https://www.pokeratlas.com/poker-room/'||(x.proof->>'atlas')||'/tournaments',v.schedule_scrape_url)
  from eligible x where v.id=x.id returning v.id,x.before,x.proof,to_jsonb(v) as after
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302300'::uuid,'PNM DIRECTORY REVIEW',
  (select jsonb_object_agg(k,before->k) from unnest(array['address','city','zip','latitude','longitude','pokeratlas_slug','pokeratlas_url','scrape_url','schedule_scrape_url']) k),
  (select jsonb_object_agg(k,after->k) from unnest(array['address','city','zip','latitude','longitude','pokeratlas_slug','pokeratlas_url','scrape_url','schedule_scrape_url']) k),
  jsonb_build_object('source',proof->>'source') from changed;

with evidence(name,slug,address,city,state,zip,phone,website,latitude,longitude,timezone,logo_url,hours,kind,runs_tournaments,page,html,stamp,geo,mark,corroboration,atlas) as (values
  ('Prime Time Social', 'prime-time-social-houston', '7801 Westheimer Rd', 'Houston', 'TX', '77063', '(346) 324-5188', null, 29.737409, -95.505109, 'America/Chicago', null, '24/7', 'poker_club', true, 'https://houstonpoker.com/', '2ddb49785c658b14db6e63044b93a72221a5d621925b4152de71d2c1f8e99ecf', '2026-12-30T22:23:41.725653+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=7801+Westheimer+Rd%2C+Houston%2C+TX+77063', null, 'https://www.texaspokernetwork.com/rooms/prime-time-social', 'prime-time-social-houston'),
  ('Mineral Wells Social Lounge', 'mineral-wells-social-lounge', '401 N Oak Ave Suite 123', 'Mineral Wells', 'TX', '76067', '(940) 654-5150', 'https://mwsociallounge.com/', 32.811718, -98.113004, 'America/Chicago', 'https://smarter.poker/images/venues/logos/mineral-wells-social-lounge-dd3df518.png', 'Wed-Sat opens 5pm until the last game ends, Sun-Tue closed', 'poker_club', false, 'https://mwsociallounge.com/', 'e7187f856c89a05b72217df857c8e41d65fc0c10a2d5f032d3df3a2ff16fae6a', '2026-12-30T22:23:41.915561+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=401+N+Oak+Ave%2C+Mineral+Wells%2C+TX+76067', 'https://mwsociallounge.com/wp-content/uploads/2026/09/mwsl-logo.png', null, 'mineral-wells-social-lounge'),
  ('Northern Waters Casino Resort', 'northern-waters-casino-resort-watersmeet', 'N5384 US Highway 45', 'Watersmeet', 'MI', '49969', '(800) 583-3599', 'https://www.northernwaterscasino.com/', 46.292007, -89.178403, 'America/Chicago', 'https://smarter.poker/images/venues/logos/northern-waters-casino-resort-3c670eee.png', 'Live poker Fri night, tournament Sun (electronic tables 24/7)', 'casino', true, 'https://www.northernwaterscasino.com/Content/Jackpot_Blitz_Poker_Room.cfm', '192eaa0ac717120fd953ce44a450d3f9a5ce694b325d0e85abc64ecdd40bee56', '2026-12-30T22:23:42.234890+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=N5384+US+Highway+45%2C+Watersmeet%2C+MI+49969', 'https://www.northernwaterscasino.com/media/images/Logo-Northern-Waters-Casino.svg', null, 'nortern-waters-watersmeet'),
  ('Poker Knights Card House', 'poker-knights-card-house-corpus-christi', '2743 Airline Rd Suite 101', 'Corpus Christi', 'TX', '78414', '(361) 257-1801', 'https://pokerknightscc.com/', 27.678786, -97.364168, 'America/Chicago', 'https://smarter.poker/images/venues/logos/poker-knights-card-house-3eeb4952.png', null, 'poker_club', true, 'https://pokerknightscc.com/', '2f09740f6e4581038a21874ba7b0c7632336e9c261a95360a16b99c523360024', '2026-12-30T22:23:42.544885+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=2743+Airline+Rd%2C+Corpus+Christi%2C+TX+78414', 'https://assets.cdn.filesafe.space/ktiR863wfHnSBUzuJied/media/68d3206526b7f7fb4876df09.png', 'https://www.texaspokernetwork.com/rooms/poker-knights-card-house', null),
  ('The Royal Flush Social Club', 'the-royal-flush-social-club-brownsville', '2501 Paredes Line Rd Suite B-2', 'Brownsville', 'TX', '78526', '(956) 243-6795', 'https://theroyalflushsc.com/', 25.954145, -97.486824, 'America/Chicago', 'https://smarter.poker/images/venues/logos/the-royal-flush-social-club-b5986702.png', 'Mon-Sat 5pm-2am, Sun closed', 'poker_club', false, 'https://theroyalflushsc.com/', '9a29409ff58d86a95a55024e46c662f00ce06e04236b0e3e1fece45ced21151c', '2026-12-30T22:23:43.581189+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=2501+Paredes+Line+Rd%2C+Brownsville%2C+TX+78526', 'https://theroyalflushsc.com/wp-content/uploads/2023/03/cropped-logo_royal_flush.png', 'https://www.texaspokernetwork.com/rooms', null),
  ('The Phoenix Poker Club', 'the-phoenix-poker-club-massillon', '48 2nd St SE', 'Massillon', 'OH', '44646', '(330) 333-6767', 'https://www.thephoenixpokerclub.com/', 40.796561, -81.519854, 'America/New_York', 'https://smarter.poker/images/venues/logos/the-phoenix-poker-club-7fe79c1c.png', 'Mon-Fri opens 4pm, Sat-Sun opens noon (call for closing)', 'poker_club', true, 'https://www.thephoenixpokerclub.com/', '766be5412bb54b562a73cf3152cd44eefb62faa695f33d164e547b60be0a2f76', '2026-12-30T22:23:45.066651+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=48+2nd+St+SE%2C+Massillon%2C+OH+44646', 'https://www.thephoenixpokerclub.com/wp-content/uploads/2025/09/PPC-Logo-Gold-Smaller.png', 'https://ohiopokernetwork.com/rooms/the-phoenix-poker-club', null),
  ('River Cities Royale Poker Club', 'river-cities-royale-poker-club-south-point', '250 Township Rd 1013', 'South Point', 'OH', '45680', '(681) 535-2350', 'https://rivercitiesroyale.com/', 38.413136, -82.520518, 'America/New_York', 'https://smarter.poker/images/venues/logos/river-cities-royale-poker-club-f7290474.png', 'Mon/Wed opens 6pm, Tue/Fri opens 4:30pm, Sat opens 4pm, Thu/Sun closed', 'poker_club', true, 'https://rivercitiesroyale.com/', '59791d52425fa8c587464e62f1847f5225825c347aab4a9c81b535ee96e67d33', '2026-12-30T22:23:45.433103+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=250+Township+Rd+1013%2C+South+Point%2C+OH+45680', 'https://rivercitiesroyale.com/apple-touch-icon.png', null, null),
  ('Ship It Poker Club', 'ship-it-poker-club-sandusky', '1172 Cleveland Rd W', 'Sandusky', 'OH', '44870', null, 'https://shipitpokerclub.com/', 41.445881, -82.695846, 'America/New_York', 'https://smarter.poker/images/venues/logos/ship-it-poker-club-f7185eab.png', 'Mon/Wed/Thu/Fri/Sat opens 7pm, Tue/Sun closed', 'poker_club', true, 'https://shipitpokerclub.com/', 'ad5b475585c5b5d2df871158a56c06fd08632319943c8d0af779bc4662dae77a', '2026-12-30T22:23:45.577350+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=1172+Cleveland+Rd+W%2C+Sandusky%2C+OH+44870', 'https://shipitpokerclub.com/shipit-logo.png', 'https://ohiopokernetwork.com/rooms/ship-it-poker-club', null),
  ('Motor Head Reds Poker Club', 'motor-head-reds-poker-club-west-alexandria', '33 Quinn Rd', 'West Alexandria', 'OH', '45381', '(937) 839-7158', 'https://motorheadreds.com/', 39.744686, -84.576282, 'America/New_York', 'https://smarter.poker/images/venues/logos/motor-head-reds-poker-club-0abb47a9.png', 'Mon/Wed/Fri/Sat opens 6pm, Tue/Thu/Sun closed', 'poker_club', true, 'https://motorheadreds.com/', 'b9a47b877b941559d977fdc45b91bd6151a2b72c8d51ba23305959a4ad5c7674', '2026-12-30T22:23:45.699879+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=33+Quinn+Rd%2C+West+Alexandria%2C+OH+45381', 'https://motorheadreds.com/logo.png', null, null)
), added as (
  insert into public.poker_venues(name,slug,address,city,state,zip,phone,website,latitude,longitude,timezone,
    logo_url,hours,scrape_url,scrape_html_hash,scrape_timestamp,venue_type,country,source,scrape_source,
    data_quality,is_active,is_suppressed,is_sandbox,is_claimed,commander_enabled,has_tournaments,last_verified_at,pokeratlas_slug)
  select e.name,e.slug,e.address,e.city,e.state,e.zip,e.phone,e.website,e.latitude,e.longitude,e.timezone,
    e.logo_url,e.hours,e.page,e.html,e.stamp::timestamptz,e.kind,'US',case when e.website is null then 'pokeratlas' else 'official_website' end,
    case when e.website is null then 'pokeratlas' else 'official_website' end,
    'scraped_verified',true,false,false,false,false,e.runs_tournaments,e.stamp::timestamptz,e.atlas
  from evidence e where not exists (select 1 from public.poker_venues v where v.slug=e.slug)
  and not exists (
    select 1 from public.poker_venues v where v.id not in (2262) and (v.website=e.website
      or (e.atlas is not null and v.pokeratlas_slug=e.atlas)
      or (e.phone is not null and right(regexp_replace(v.phone,'[^0-9]','','g'),10)=right(regexp_replace(e.phone,'[^0-9]','','g'),10))
      or (v.state=e.state and (
        regexp_replace(lower(v.name),'[^a-z0-9]','','g')=regexp_replace(lower(e.name),'[^a-z0-9]','','g')
        or (lower(v.city)=lower(e.city) and split_part(v.address,' ',1)=split_part(e.address,' ',1))
        or (abs(v.latitude-e.latitude)<0.0005 and abs(v.longitude-e.longitude)<0.0005))))
  ) returning id,slug
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||a.id,'INSERT','a6eb11d2-3d60-43ea-92ce-202612302300'::uuid,
  'PNM DIRECTORY REVIEW',to_jsonb(e)-'mark'-'geo'-'html'-'corroboration',
  jsonb_build_object('source',e.page,'page_sha256',e.html,'geo',e.geo,'logo',e.mark,'corroboration',e.corroboration)
from added a join evidence e using(slug);

-- All eighteen or nothing: a moved, claimed or already listed room stops the batch.
do $check$
declare n int;
begin
  select count(*) into n from public.data_audit_log
   where created_at >= '2026-12-30 00:00:00+00'::timestamptz and batch_id='a6eb11d2-3d60-43ea-92ce-202612302300'::uuid;
  if n <> 18 then raise exception 'expected 18 directory receipts, found %', n; end if;
end
$check$;
