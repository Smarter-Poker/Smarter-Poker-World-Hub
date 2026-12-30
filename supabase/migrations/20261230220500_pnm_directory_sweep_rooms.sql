-- TIER: 1 (public directory)
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. The audit rows hold every prior value. Retire only unchanged,
-- unclaimed rows of this batch; restore a corrected row only while it still matches.
--
-- Six rooms found by the nationwide directory sweep and confirmed on the
-- operator's own site (December 30, 2026). Street points are US Census
-- interpolated. Hours are the operator's poker hours; Conway and Keene publish
-- casino hours only, so their poker hours stay unknown. A tournament flag means
-- the operator says it runs tournaments, never that a dated event exists.
-- Four listed rooms whose operator renamed them or publishes facts we lacked.
-- Slugs do not change, so every existing link keeps working.

with evidence(name,slug,address,city,state,zip,phone,website,latitude,longitude,timezone,logo_url,hours,kind,runs_tournaments,page,html,stamp,geo,mark,corroboration) as (values
  ('North Coast Casino', 'north-coast-casino-eureka', '26 5th St', 'Eureka', 'CA', '95501', '(707) 407-0011', 'https://nccpoker.com/', 40.80115, -124.170951, 'America/Los_Angeles', 'https://smarter.poker/images/venues/logos/north-coast-casino-5b217b07.png', 'Mon/Fri 6pm-4am, Tue/Thu/Sat 2pm-4am, Wed/Sun closed', 'poker_club', true, 'https://nccpoker.com/contact/', 'f945dc77f42ce9ff2710eb9dda0270f5c0a47c3bfb0f3e424016697dfbffa76c', '2026-12-30T21:41:42.417258+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=26+5th+St,+Eureka,+CA+95501', 'https://nccpoker.com/favicon.png', null),
  ('The Den Poker Lounge', 'the-den-poker-lounge-rowlett', '6320 Dalrock Rd Suite 100', 'Rowlett', 'TX', '75088', '(214) 501-4909', 'https://pokerattheden.com/', 32.915726, -96.517859, 'America/Chicago', 'https://smarter.poker/images/venues/logos/the-den-poker-lounge-5001cf8c.png', 'Mon-Fri noon to last game, Sat-Sun 11am to last game', 'poker_club', true, 'https://pokerattheden.com/contact-us/', 'fee8c0244c5cb940a8046c2dd59139e6e1a513deed68072c14f96267beeb1010', '2026-12-30T21:41:42.720071+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=6320+Dalrock+Rd,+Rowlett,+TX+75088', 'https://pokerattheden.com/wp-content/uploads/2026/12/den-logo.webp', null),
  ('Golden Eagle Casino', 'golden-eagle-casino-horton', '1121 Goldfinch Rd', 'Horton', 'KS', '66439', '(785) 486-6601', 'https://goldeneaglecasino.com/table-games/', 39.670817, -95.639155, 'America/Chicago', 'https://smarter.poker/images/venues/logos/golden-eagle-casino-8c564e9f.png', 'Poker Thu 2pm, Sat 3pm tournament and 5pm game (call to reserve)', 'casino', true, 'https://goldeneaglecasino.com/table-games/', '9f369490362b92201a7cb71777f296a0d314f8053ccaf995860e0e1ccf044ad6', '2026-12-30T21:41:42.949368+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=1121+Goldfinch+Rd,+Horton,+KS+66439', 'https://goldeneaglecasino.com/wp-content/uploads/2023/11/logo33.png', null),
  ('The Tule Room at Running Creek Casino', 'the-tule-room-at-running-creek-casino-upper-lake', '635 E Highway 20', 'Upper Lake', 'CA', '95485', '(707) 262-5490', 'https://www.runningcreekcasino.com/gaming/', 39.161553, -122.903617, 'America/Los_Angeles', 'https://smarter.poker/images/venues/logos/the-tule-room-0c94ddf6.png', 'Mon-Tue closed, Wed-Sun opens noon (call for closing)', 'casino', true, 'https://www.runningcreekcasino.com/gaming/', '3856c029db4018e05aed02913cc20b01c6c265112c485f3159a165f0a3f452df', '2026-12-30T21:41:43.226351+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=635+E+Highway+20,+Upper+Lake,+CA+95485', 'https://www.runningcreekcasino.com/wp-content/uploads/Tule-Room-Logo-1024x1536-1.png', 'https://tgandh.com/articles/gaming-operations/from-one-operator-to-another-why-a-small-casino-bet-big-on-poker/'),
  ('Revo Casino Conway', 'revo-casino-conway', '234 White Mountain Hwy', 'Conway', 'NH', '03818', null, 'https://revocasino.com/conway-casino/', 43.985084, -71.11228, 'America/New_York', 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3461-fccbedd7.png', null, 'poker_club', false, 'https://revocasino.com/conway-casino/', '625d0350141548f7cbb39dc84637857a457ac90c6c1bd54b9c28fb11946d1ecb', '2026-12-30T21:41:43.603899+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=234+White+Mountain+Hwy,+Conway,+NH+03818', 'https://revocasino.com/wp-content/uploads/2025/02/Revo_Logo_Main_Horizontal.png', null),
  ('Revo Casino Keene', 'revo-casino-keene', '172 Emerald St', 'Keene', 'NH', '03431', '(800) 501-4143', 'https://revocasino.com/revo-keene/', 42.930249, -72.284989, 'America/New_York', 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3461-fccbedd7.png', null, 'poker_club', false, 'https://revocasino.com/revo-keene/', 'afbc364485173c65406343b7d9555306bf0c88907724d3bd6efcefd42c564329', '2026-12-30T21:41:43.839932+00:00', 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=172+Emerald+St,+Keene,+NH+03431', 'https://revocasino.com/wp-content/uploads/2025/02/Revo_Logo_Main_Horizontal.png', null)
), added as (
  insert into public.poker_venues(name,slug,address,city,state,zip,phone,website,latitude,longitude,timezone,
    logo_url,hours,scrape_url,scrape_html_hash,scrape_timestamp,venue_type,country,source,scrape_source,
    data_quality,is_active,is_suppressed,is_sandbox,is_claimed,commander_enabled,has_tournaments,last_verified_at)
  select e.name,e.slug,e.address,e.city,e.state,e.zip,e.phone,e.website,e.latitude,e.longitude,e.timezone,
    e.logo_url,e.hours,e.page,e.html,e.stamp::timestamptz,e.kind,'US','official_website','official_website',
    'scraped_verified',true,false,false,false,false,e.runs_tournaments,e.stamp::timestamptz
  from evidence e where not exists (
    select 1 from public.poker_venues v where v.slug=e.slug or v.website=e.website
      or (e.phone is not null and right(regexp_replace(v.phone,'[^0-9]','','g'),10)=right(regexp_replace(e.phone,'[^0-9]','','g'),10))
      or (v.state=e.state and (
        regexp_replace(lower(v.name),'[^a-z0-9]','','g')=regexp_replace(lower(e.name),'[^a-z0-9]','','g')
        or (lower(v.city)=lower(e.city) and split_part(v.address,' ',1)=split_part(e.address,' ',1))
        or (abs(v.latitude-e.latitude)<0.0005 and abs(v.longitude-e.longitude)<0.0005)))
  ) and not exists (
    select 1 from public.data_audit_log l where l.created_at >= '2026-12-30 00:00:00+00'::timestamptz
      and l.batch_id='a6eb11d2-3d60-43ea-92ce-202612302200'::uuid and l.new_data->>'slug'=e.slug
  ) returning id,slug
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||a.id,'INSERT','a6eb11d2-3d60-43ea-92ce-202612302200'::uuid,
  'PNM DIRECTORY REVIEW',to_jsonb(e)-'mark'-'geo'-'html'-'corroboration',
  jsonb_build_object('operator',e.page,'page_sha256',e.html,'geo',e.geo,'logo',e.mark,'corroboration',e.corroboration)
from added a join evidence e using(slug);

with evidence(id,old_name,city,state,address,name,website,phone,hours,logo_url,page,html,stamp) as (values
  (3622, 'Catfish Bend Casino', 'Burlington', 'IA', '3001 Winegard Drive', 'Great River Casino Resort', 'https://www.greatriverresort.com/casino-poker.html', '(319) 753-2946', 'Sun-Wed Closed, Thu-Sat opens 1pm (call for closing)', 'https://smarter.poker/images/venues/logos/great-river-casino-resort-7709a959.png', 'https://www.greatriverresort.com/casino-poker.html', '89d88f8d5bcf0f5feb038b78dff5e0555296c69c86ab2a35128206d7e02c487d', '2026-12-30T21:41:44.408954+00:00'),
  (3024, 'The Last Frontier Casino', 'La Center', 'WA', '105 West Fourth Street', 'Fortune Poker La Center', 'https://www.fortunegamingnw.com/la-center-poker-room', '(360) 573-6442', 'Mon-Tue 9am-4am, Wed-Sun 24 hours (may close early on slow nights)', 'https://smarter.poker/images/venues/logos/fortune-poker-la-center-e7fbd88b.png', 'https://www.fortunegamingnw.com/la-center-poker-room', '49507ca646098c2de3a267504a6ddb0326ec9253b8e64dac8f99b3713c32a6a1', '2026-12-30T21:41:44.588165+00:00'),
  (2281, 'SA Poker Club', 'San Antonio', 'TX', '13400 San Pedro Avenue', 'SA Card House', 'https://sacardhouse.com/', '(210) 474-0023', '24/7', null, 'https://sacardhouse.com/contact/', '5ccc1f753653c84c405f770978961e82664e04bf58d3941e45fd582dc6786eb5', '2026-12-30T21:41:45.688194+00:00'),
  (3461, 'Revo Casino Dover', 'Dover', 'NH', '887b Central Avenue', 'Revo Casino Dover', 'https://revocasino.com/revo-dover/', '(603) 742-9632', 'Sun-Thu 4pm-1am, Fri-Sat 4pm-2am', 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3461-fccbedd7.png', 'https://revocasino.com/revo-dover/', '60e458e72b416f8c858f930f59d99f0a46737faf3d9ca5c2c35928cf8d22de39', '2026-12-30T21:41:44.077780+00:00')
), eligible as materialized (
  select v.id,to_jsonb(v) as before,e.name,e.website,e.phone,e.hours,e.logo_url,e.page,e.html,e.stamp
  from public.poker_venues v join evidence e
    on v.id=e.id and v.name=e.old_name and v.city=e.city and v.state=e.state and v.address=e.address
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
    and not exists (select 1 from public.data_audit_log l
      where l.created_at >= '2026-12-30 00:00:00+00'::timestamptz and l.batch_id='a6eb11d2-3d60-43ea-92ce-202612302200'::uuid
        and l.record_id='poker_venues:'||v.id)
  for update of v
), changed as (
  update public.poker_venues v set name=e.name,website=e.website,phone=e.phone,hours=e.hours,logo_url=e.logo_url,
    last_verified_at=e.stamp::timestamptz
  from eligible e where v.id=e.id
  returning v.id,e.before,e.name,e.website,e.phone,e.hours,e.logo_url,e.page,e.html
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302200'::uuid,'PNM DIRECTORY REVIEW',
  jsonb_build_object('name',before->'name','website',before->'website','phone',before->'phone','hours',before->'hours','logo_url',before->'logo_url','last_verified_at',before->'last_verified_at'),
  jsonb_build_object('name',name,'website',website,'phone',phone,'hours',hours,'logo_url',logo_url),
  jsonb_build_object('operator',page,'page_sha256',html)
from changed;

-- All ten or nothing: a moved, claimed or already listed room stops the batch.
do $check$
declare n int;
begin
  select count(*) into n from public.data_audit_log
   where created_at >= '2026-12-30 00:00:00+00'::timestamptz and batch_id='a6eb11d2-3d60-43ea-92ce-202612302200'::uuid;
  if n <> 10 then raise exception 'expected 10 directory receipts, found %', n; end if;
end
$check$;
