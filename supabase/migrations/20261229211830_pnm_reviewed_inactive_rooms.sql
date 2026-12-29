-- TIER: 1 (public directory only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore only unchanged retired rows from audit evidence after a documented reopening.
-- Keep the historical records. A casino may still operate after its poker room closes.
with evidence(id,room,town,region,street,site,room_slug,wd,reason,proof) as (values
  (2813, 'Concord Casino', 'Concord', 'NH', '67 S Main St', 'https://concordnhcasino.com', 'concord-casino', null, 'Casino closed, license revocation upheld', 'https://www.wmur.com/article/state-supreme-court-upholds-concord-casinos-gaming-license-removal/74287928'),
  (2820, 'Michigan Charitable Gaming Association (MiCGA)', 'Lansing', 'MI', '208 North Capitol Avenue', 'https://micga.org', 'michigan-charitable-gaming-association-micga', null, 'Trade association, not a poker room', 'https://www.micga.org/about'),
  (3122, 'Ho-Chunk Gaming Wisconsin Dells', 'Baraboo', 'WI', 'S3214 County Road BD', 'https://ho-chunkgaming.com/wisconsindells', 'ho-chunk-gaming-wisconsin-dells', '24/7', 'Poker room closed May 2018', 'https://www.pokeratlas.com/poker-room/ho-chunk-wisconsin-baraboo'),
  (3408, 'Binions', 'Las Vegas', 'NV', '128 Fremont Street', 'http://www.binions.com/gaming/poker_room.php', 'binions', null, 'Poker room closed March 2020', 'https://vegasadvantage.com/casino-hotel/downtown/binions/'),
  (3409, 'The D', 'Las Vegas', 'NV', '301 Fremont Street', 'http://www.thed.com/', 'the-d', null, 'Former Fitzgeralds poker room closed January 2012', 'https://vegasadvantage.com/open-las-vegas-poker-rooms/closed/'),
  (3452, 'Seminole Classic Casino', 'Hollywood', 'FL', '4150 North State Road 7, Hollywood, FL 33021', 'https://casino.hardrock.com/classic', 'seminole-classic-casino-hollywood', null, 'Classic poker room closed October 2012', 'https://anteupmagazine.com/2012/10/25/seminole-classic-closes-pbkc-hits-record-bbj/'),
  (3453, 'Seminole Casino Hotel Immokalee', 'Immokalee', 'FL', '506 South First Street', 'https://casino.hardrock.com/immokalee', 'seminole-casino-hotel-immokalee', null, 'Immokalee poker room closed', 'https://pokerdb.thehendonmob.com/venues/seminole-hard-rock-hotel-casino-poker-room-closed-1741')
), retired as (
  update public.poker_venues v set is_active=false,is_suppressed=true,retired_at=now(),
    retired_reason=e.reason||'. '||e.proof
  from evidence e
  where v.id=e.id and v.name=e.room and v.slug=e.room_slug
    and v.city=e.town and v.state=e.region and v.country='US'
    and v.address=e.street and v.website=e.site
    and v.is_active and not v.is_suppressed and not v.is_sandbox
    and not v.is_claimed and not v.commander_enabled
    and v.canonical_venue_id is null and v.retired_at is null and v.retired_reason is null
    and v.hours is null and v.hours_weekday is not distinct from e.wd and v.hours_weekend is null
    and (v.last_verified_at is null or v.last_verified_at < timestamptz '2026-12-29 00:00:00+00')
    and not exists (select from public.venue_daily_tournaments t where t.venue_id=v.id and t.event_date>=current_date)
    and not exists (select from public.poker_series s where s.venue_id=v.id and coalesce(s.end_date,s.start_date)>=current_date)
  returning v.id,v.retired_at,v.retired_reason,e.proof
)
insert into public.data_audit_log
  (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE',
       'cb30a410-f83b-41b6-a010-202612292121'::uuid,'PNM ROOM DIRECTORY REVIEW',
       jsonb_build_object('is_active',true,'is_suppressed',false,'retired_at',null,'retired_reason',null),
       jsonb_build_object('is_active',false,'is_suppressed',true,'retired_at',retired_at,'retired_reason',retired_reason),
       jsonb_build_object('source_url',proof,'reviewed_on_utc','2026-12-29')
from retired;
