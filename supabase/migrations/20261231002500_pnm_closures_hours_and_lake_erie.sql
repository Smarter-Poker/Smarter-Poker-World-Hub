-- TIER: 1 (public directory)
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. The audit rows hold every prior value.
--
-- Due diligence on December 30, 2026 found a running Ohio club we did not list,
-- a Katy club still shown as open daily after deputies sealed it, a Caddo Mills
-- club whose building is now listed for a new room that has not opened, and two
-- New Hampshire casinos whose published hours we did not show. Whole-building
-- hours are labelled as such. Lake Erie's street point is US Census interpolated.

with evidence(id,name,address,old_hours,hours,source,page_sha256) as (values
  (2921, 'Katy Poker', '24445 Katy Fwy Suite 100', 'Daily 11am-5am', 'Reported closed since November 12, 2026 (call before you go)', 'https://news.worldcasinodirectory.com/katy-poker-room-raid-leaves-four-arrested-in-texas-crackdown-125121', null),
  (2900, '52 Pick Up Social', '3277 County Road 2500, Building 4', 'Listed opening 2pm (call for days and closing)', 'Call before you go (a new room is listed as opening soon here)', 'https://www.pokeratlas.com/poker-room/the-poker-room-caddo-mills-11640', null),
  (3725, 'Revo Casino Conway', '234 White Mountain Hwy', null, 'Casino hours Sun-Thu 8am-1am, Fri-Sat 8am-2am (confirm poker times)', 'https://revocasino.com/conway-casino/', '78a03b468c99cf2273f4824916912a2ccc4199f7d57b0db660b1d16335e3cc8d'),
  (3726, 'Revo Casino Keene', '172 Emerald St', null, 'Casino hours Sun-Thu 10am-1am, Fri-Sat 10am-2am (confirm poker times)', 'https://revocasino.com/revo-keene/', '4b4554d9b0f67d1e79d06ad05c2f2cbe5f736603bdf8f07ce7c77ba70af7f4b5')
), eligible as materialized (
  select v.id,to_jsonb(v) as before,to_jsonb(e) as proof from public.poker_venues v
  join evidence e on v.id=e.id and v.name=e.name and v.address=e.address and v.hours is not distinct from e.old_hours
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
  for update of v
), changed as (
  update public.poker_venues v set hours=x.proof->>'hours'
  from eligible x where v.id=x.id returning v.id,x.before,x.proof,v.hours
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612310025'::uuid,'PNM DIRECTORY REVIEW',
  jsonb_build_object('hours',before->'hours'),jsonb_build_object('hours',hours),
  jsonb_build_object('source',proof->>'source','page_sha256',proof->>'page_sha256') from changed;

with added as (
  insert into public.poker_venues(name,slug,address,city,state,zip,phone,website,latitude,longitude,timezone,
    logo_url,hours,venue_type,country,source,scrape_source,data_quality,is_active,is_suppressed,is_sandbox,is_claimed,
    commander_enabled,has_tournaments,last_verified_at,scrape_url,scrape_html_hash,scrape_timestamp)
  select 'Lake Erie Poker Room','lake-erie-poker-room-elyria','1573 W River Rd N','Elyria','OH','44035',
    '(440) 535-2237','https://lakeeriepokerroom.com/',41.396498,-82.107150,'America/New_York',
    'https://smarter.poker/images/venues/logos/lake-erie-poker-room-9edb4cc2.png',
    'Mon-Tue 5pm-3am, Wed noon-3am, Thu 5pm-3am, Fri-Sun noon-3am','poker_club','US',
    'official_website','official_website','scraped_verified',true,false,false,false,false,true,
    '2026-12-31T00:18:00+00:00'::timestamptz,'https://lakeerie.cardopz.com/',
    '0b5053f527bb249eacd463d626f11f0406ec8fea6cd544d9a6756a3e766f29e1','2026-12-31T00:18:00+00:00'::timestamptz
  where not exists (select 1 from public.poker_venues v where v.slug='lake-erie-poker-room-elyria'
    or v.website ilike '%lakeeriepokerroom.com%'
    or right(regexp_replace(v.phone,'[^0-9]','','g'),10)='4405352237'
    or (v.state='OH' and lower(v.city)='elyria'))
  returning id,name,slug,address,city,state,phone,website,hours,logo_url
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'INSERT','a6eb11d2-3d60-43ea-92ce-202612310025'::uuid,'PNM DIRECTORY REVIEW',
  to_jsonb(added),jsonb_build_object('source','https://lakeerie.cardopz.com/','corroboration',website,
    'logo','https://itcsproduction.blob.core.windows.net/lakeerie/cardroom/logo.png',
    'geo','https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=1573+W+River+Rd+N,+Elyria,+OH+44035&benchmark=Public_AR_Current&format=json')
from added;

-- All five or nothing, and the calendar reader names the room by its id.
do $check$
begin
  if (select count(*) from public.data_audit_log where created_at >= '2026-12-31 00:00:00+00'::timestamptz
      and batch_id='a6eb11d2-3d60-43ea-92ce-202612310025'::uuid) <> 5 then
    raise exception 'expected 5 directory receipts';
  end if;
  if not exists (select 1 from public.poker_venues where id=3739 and slug='lake-erie-poker-room-elyria') then
    raise exception 'Lake Erie Poker Room did not take room number 3739';
  end if;
end
$check$;
