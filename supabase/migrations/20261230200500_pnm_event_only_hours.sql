-- TIER: 1 (unclaimed venue directory facts)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore audited hours only while the same venue and reviewed value still match.
-- Published event windows are not daily operating times. Do not infer an
-- upcoming tournament, live game, schedule freshness or open-now state.
with evidence(id,room,region,town,street,site,old_weekday,detail,proof) as (values
  (1884,'Chinook Winds Casino','OR','Lincoln City','1777 Northwest 44th Street','http://www.chinookwindscasino.com/','24/7','Seasonal poker festivals (confirm event dates with the casino)','https://pokerdb.thehendonmob.com/venues/chinook-winds-casino-resort-1455'),
  (2812,'Kontenders Poker League','NC','Multiple Locations',null,'https://kontenderspoker.com',null,'Times vary by host and event (check the regional calendar)','https://kontenderspoker.com/upcoming-events/?region_id=154'),
  (2827,'Monroe Boat Club (MBC-A Charity Poker)','MI','Westland',null,'https://monroeboatclub.org',null,'Charity event weekends only (confirm dates with the organizer)','https://monroeboatclub.org/MBC-A-Charity-Poker'),
  (3639,'Jackpot Junction Casino','MN','Morton','39375 County Highway 24','https://jackpotjunction.com/',null,'Roughrider Poker Tour events only (check the tour schedule)','https://www.pokeratlas.com/poker-room/jackpot-junction-morton')
), eligible as materialized (
  select v.id,v.hours,v.hours_weekday,e.detail,e.proof
  from public.poker_venues v join evidence e
    on v.id=e.id and v.name=e.room and v.state=e.region and v.city=e.town and v.country='US'
   and v.address is not distinct from e.street and v.website=e.site
   and v.hours is null and v.hours_weekday is not distinct from e.old_weekday and v.hours_weekend is null
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
    and not exists (select 1 from public.data_audit_log l
      where l.created_at >= '2026-12-30 00:00:00+00'::timestamptz and l.batch_id='a6eb11d2-3d60-43ea-92ce-202612302005'::uuid and l.record_id='poker_venues:'||v.id)
  for update of v
), changed as (
  update public.poker_venues v set hours=e.detail,hours_weekday=null
  from eligible e where v.id=e.id
  returning v.id,e.hours,e.hours_weekday,e.detail,e.proof
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302005'::uuid,
       'PNM DIRECTORY REVIEW',jsonb_build_object('hours',hours,'hours_weekday',hours_weekday),
       jsonb_build_object('hours',detail,'hours_weekday',null),
       jsonb_build_object('basis',proof,'reviewed_on_utc','2026-12-30')
from changed;
