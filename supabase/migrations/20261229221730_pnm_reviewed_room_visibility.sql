-- TIER: 1 (poker directory facts only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore audited prior values only after verifying the same listing still matches.
-- 1996 is the operator's closed test listing. Preserve its account, membership, Commander
-- configuration and transaction history. It must not be converted to a financial sandbox.
-- 1988 and 2036 are claimed. Only fill a null general-hours field corroborated independently
-- for each, preserving every existing field. Never infer nonstop hours from the bulk default.
with reviewed(id,room,room_slug,town,region,street,site,wd,we,claimed,commander,add_hours,fact,proof) as (values
  (1988, 'Orleans Casino', 'orleans-casino', 'Las Vegas', 'NV', '4500 W. Tropicana Ave.', 'https://orleans.boydgaming.com/play/poker-room', '24/7', null, true, false, true, '24 hours', 'https://orleans.boydgaming.com/play/poker-room'),
  (1996, 'Club JAQK', 'the-felt-society-louisville', 'Louisville', 'KY', '165 Outer Loop', null, '10:00am - 2:00am', '10:00am - 4:00am', true, true, false, 'Closed, owner-confirmed Commander test account only', 'Owner instruction 2026-12-29, Poker Near Me'),
  (2036, 'Aria Casino', 'aria-casino', 'Las Vegas', 'NV', '3730 Las Vegas Blvd.', 'https://www.aria.com/en/casino/poker.html', '24/7', null, true, false, true, '24 hours', 'https://pokeratlas.com/poker-room/aria-las-vegas/cash-games'),
  (2230, 'Gulfstream Park', 'gulfstream-park', 'Hallandale Beach', 'FL', '901 S Federal Hwy', 'https://www.gulfstreampark.com', '24/7', null, false, false, false, 'Cardroom currently not operating per Florida license 321', 'https://www.flgaming.gov/pmw/statistics/docs/cardroom/CGrReceiptsandTax-2026-27.pdf'),
  (2417, 'OffSuit Cigar and Poker Lounge', 'offsuit-poker-lounge', 'Houston', 'TX', '140 South Heights Blvd.', 'https://www.facebook.com/offsuitlounge/', '24/7', null, false, false, false, 'Poker lounge closed', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHOOP&v=4019983962'),
  (2418, 'Paramount Social Club', 'paramount-social-club', 'Houston', 'TX', '13153 Northwest Freeway', 'https://paramountsocial.com/', '24/7', null, false, false, true, 'Doors open daily 5:30pm for tournaments (confirm closing)', 'https://pokeratlas.com/poker-room/paramount-social-club-houston'),
  (2473, 'Route 66 Casino', 'route-66-casino', 'Albuquerque', 'NM', '14500 Central Avenue', 'https://www.rt66casino.com/table-games/', '24/7', null, false, false, false, 'Poker room closed indefinitely, current table list has no player poker', 'https://anteupmagazine.com/reopen/18/'),
  (2485, 'Ho-Chunk Gaming Madison', 'ho-chunk-gaming-madison', 'Madison', 'WI', '4002 Evan Acres Rd.', 'https://www.ho-chunkgaming.com/madison/', '24/7', null, false, false, false, 'Madison electronic poker room closed November 2014', 'https://isthmus.com/news/news/ho-chunk-nation-will-shutter-its-madison-casinos-poker-room-in-november/'),
  (2497, 'Dover Downs', 'dover-downs', 'Dover', 'DE', '1131 North DuPont Highway', 'https://casinos.ballys.com/dover/', '24/7', null, false, false, false, 'Poker room no longer operates at Dover Downs', 'https://www.thepokerlobby.com/us-poker/delaware-poker/'),
  (2804, 'Rockford Charitable Games (RCG Poker)', 'rockford-charitable-games-rcg-poker', 'Rosemont', 'IL', '5500 N River Rd', 'https://rcgpoker.com', null, null, false, false, true, 'Event days 12:30pm-12:30am (confirm host and date)', 'https://rcgpoker.com/'),
  (2965, 'Bay Mills Resort & Casino', 'bay-mills-casino-brimley', 'Brimley', 'MI', '11386 West Lakeshore Drive', 'https://www.baymillscasinos.com/gaming/table-games/', '24/7', null, false, false, true, 'Daily 2pm-midnight (confirm holidays)', 'https://www.baymillscasinos.com/gaming/table-games/'),
  (3005, 'Casino Caribbean Kirkland Casino', 'caribbean-kirkland', 'Kirkland', 'WA', '12530 NE 144th St.', 'https://www.maverickgaming.com/maverick-washington/play-maverick/', '24/7', null, false, false, true, 'Mon-Thu 10am-5am, Fri from 10am (confirm close), Sat-Sun all day', 'https://www.pokeratlas.com/poker-room/caribbean-kirkland/cash-games'),
  (3082, 'Doc & Eddy''s', 'doc-eddys-billings', 'Billings', 'MT', '711 15th Street West', null, '10:00am - 2:00am', '10:00am - 4:00am', false, false, true, '2/6 spread Hold’em most evenings (call for times)', 'https://www.pokeratlas.com/poker-cash-game/doc-eddys-billings-spread-limit-holdem-2-6'),
  (3400, 'Seven Feathers Casino Resort', 'seven-feathers-casino-resort', 'Canyonville', 'OR', '146 Chief Miwaleta Lane', 'http://www.sevenfeathers.com/', null, null, false, false, false, 'Poker room closed November 2012', 'https://www.pokeratlas.com/poker-room/seven-feathers-canyonville'),
  (3412, 'Nugget Sparks', 'nugget-sparks', 'Sparks', 'NV', '1100 Nugget Ave', 'https://www.nuggetcasinoresort.com/', null, null, false, false, false, 'No dedicated poker room in current Nugget casino lineup', 'https://gamboool.com/us/nevada/reno-nugget-casino-sparks'),
  (3418, 'Soboba Casino', 'soboba-casino', 'San Jacinto', 'CA', '23333 Soboba Road', 'http://www.soboba.net/', null, null, false, false, false, 'Poker room closed after renovation', 'https://www.worldcasinodirectory.com/casino/soboba-casino-2046'),
  (3480, 'Chicagoland Charity Poker', 'chicagoland-charity-poker-schaumburg', 'Schaumburg', 'IL', '700 National Pkwy', 'http://www.rcgpoker.com/', null, null, false, false, true, 'Event days 12:30pm-12:30am (confirm host and date)', 'https://rcgpoker.com/'),
  (3650, 'Rialto', 'rialto-helena', 'Helena', 'MT', '52 N Last Chance Gulch St', null, null, null, false, false, true, '2/5 limit Hold’em most evenings (call for times)', 'https://pokeratlas.com/poker-cash-game/rialto-helena-limit-holdem-2-5'),
  (3652, 'Rodiron Poker Room', 'rodiron-poker-room-sidney', 'Sidney', 'MT', '520 N. Central Ave.', null, null, null, false, false, false, 'Rodiron replaced by Saloon 27 at this address per Montana license register', 'https://www.dojmt.gov/wp-content/ftp/gambling/mr011.pdf#page=140'),
  (3694, 'Dakota Magic Casino Resort', 'dakota-magic-casino-resort-hankinson', 'Hankinson', 'ND', '16849 102nd St. SE', 'http://www.dakotamagic.com/', null, null, false, false, false, 'No dedicated poker room in current Dakota Magic lineup', 'https://gamboool.com/us/north-dakota/dakota-magic-casino-hankinson')
), matched as materialized (
  select v.id,s.add_hours,s.fact,s.proof,
    jsonb_build_object('hours',v.hours,'is_active',v.is_active,'is_suppressed',v.is_suppressed,
                       'retired_at',v.retired_at,'retired_reason',v.retired_reason) prior
  from reviewed s join public.poker_venues v on v.id=s.id and v.name=s.room and v.slug=s.room_slug
    and v.city=s.town and v.state=s.region and v.country='US'
    and v.address is not distinct from s.street and v.website is not distinct from s.site
    and v.is_claimed=s.claimed and v.commander_enabled=s.commander
    and v.hours is null and v.hours_weekday is not distinct from s.wd and v.hours_weekend is not distinct from s.we
  where v.is_active and not v.is_suppressed and not v.is_sandbox and v.canonical_venue_id is null
    and v.retired_at is null and v.retired_reason is null
    and (s.add_hours or (
      (v.id=1996 or (not v.is_claimed and not v.commander_enabled))
      and not exists (select from public.venue_daily_tournaments t where t.venue_id=v.id and t.is_active and t.event_date>=current_date)
      and not exists (select from public.poker_series p where p.venue_id=v.id and coalesce(p.end_date,p.start_date)>=current_date)))
    and not exists (select from public.data_audit_log a where a.created_at >= timestamptz '2026-12-29 22:17:00+00' and a.batch_id='cb30a410-f83b-41b6-a010-202612292217'::uuid and a.record_id='poker_venues:'||v.id)
  for update of v
), timed as (
  update public.poker_venues v set hours=e.fact
  from matched e where v.id=e.id and e.add_hours and length(e.fact) between 1 and 80
  returning v.id,e.prior,e.proof,v.hours,v.is_active,v.is_suppressed,v.retired_at,v.retired_reason
), retired as (
  update public.poker_venues v set is_active=false,is_suppressed=true,retired_at=now(),retired_reason=e.fact
  from matched e where v.id=e.id and not e.add_hours
  returning v.id,e.prior,e.proof,v.hours,v.is_active,v.is_suppressed,v.retired_at,v.retired_reason
)
insert into public.data_audit_log
  (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE',
       'cb30a410-f83b-41b6-a010-202612292217'::uuid,'PNM DIRECTORY REVIEW',prior,
       jsonb_build_object('hours',hours,'is_active',is_active,'is_suppressed',is_suppressed,
                          'retired_at',retired_at,'retired_reason',retired_reason),
       jsonb_build_object('basis',proof,'reviewed_on_utc','2026-12-29')
from (select * from timed union all select * from retired) changed;

-- Authentic operator marks. Match physical host separately from the brand.
with marks(id,room,room_slug,street,town,region,filename,proof) as (values
  (3091,'Krazy Kopz @ The Ivory Room','krazy-kopz-the-ivory-room','33500 Ford Rd','Westland','MI','3091-5a91c6a4.png','https://web.archive.org/web/20190125080953id_/http://krazykopzpoker.com/wp-content/uploads/2018/08/kkp-logo.jpg'),
  (3697,'Garth''s Place','garths-place-casper','1650 English Ave.','Casper','WY','3697-bd69eb4e.png','https://web.archive.org/web/20241215183904id_/https://www.clubdonk.com/')
), changed as (
  update public.poker_venues v set logo_url='https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/'||m.filename
  from marks m where v.id=m.id and v.name=m.room and v.address=m.street and v.slug=m.room_slug
    and v.city=m.town and v.state=m.region and v.country='US' and v.logo_url is null
    and v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed and not v.commander_enabled
    and v.canonical_venue_id is null and v.retired_at is null
    and not exists (select from public.data_audit_log a where a.created_at >= timestamptz '2026-12-29 22:17:00+00' and a.batch_id='cb30a410-f83b-41b6-a010-202612292217'::uuid and a.record_id='poker_venues:'||v.id)
  returning v.id,v.logo_url,m.proof
)
insert into public.data_audit_log
  (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE',
       'cb30a410-f83b-41b6-a010-202612292217'::uuid,'PNM DIRECTORY REVIEW',
       jsonb_build_object('logo_url',null),jsonb_build_object('logo_url',logo_url),
       jsonb_build_object('source_url',proof,'reviewed_on_utc','2026-12-29')
from changed;
