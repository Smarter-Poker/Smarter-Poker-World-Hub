-- TIER: 1 (reviewed public poker room information)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Compare audit snapshots before restoring unchanged fields.
-- Require the original address, operator, ownership state and exact rejected
-- legacy schedule. A game start is not a closing time or a verified event.
-- Office corroboration: https://www.casinocity.com/texas/san-antonio/the-office-card-house/
with reviewed(id,name,city,state,address,site,weekday,weekend,local_hours,source_url,publisher) as (values
    (1909, 'KoJack''s Poker Club', 'Midland', 'TX', '3205 West Cuthbert Ave, Suite B-9', 'https://www.kojackspokerclub.com/', '2pm - 2:59pm', null, 'Daily from 2pm (confirm closing time)', 'https://www.kojackspokerclub.com/contact', 'operator'),
    (2817, 'ACES Charity Poker', 'Dacula', 'GA', '1342 Auburn Rd', 'https://acescharitypoker.org', null, null, 'Del Rio Dacula starts Tue/Thu 7pm, Sat 1pm & 7pm, Sun varies (check dates)', 'https://www.acescharitypoker.org/', 'operator'),
    (2836, 'Westgate Poker Room', 'Comstock Park', 'MI', '4486 Alpine Ave. NW', null, null, null, 'Poker Mon-Thu (call 616-913-8900 for times)', 'https://www.westgatebowlingcenter.com/', 'operator'),
    (2857, 'Riverside Resort & Casino', 'Laughlin', 'NV', '1650 S Casino Drive', 'http://www.riversideresort.com/riverside-resort-casino-gaming-riverside-resort-casino-promotions/gaming/poker-room-riverside/', '24/7', null, 'Tournament starts daily 10am & 7pm, also Sun 3pm (check dates)', 'https://www.riversideresort.com/riverside-resort-casino-gaming-riverside-resort-casino-promotions/gaming/poker-room-riverside/', 'operator'),
    (2905, 'Amarillo Social Club', 'Amarillo', 'TX', '1375 N Western St', 'https://amarillosocialclub.com/', '10:00am - 2:00am', '10:00am - 4:00am', 'Tue-Sat noon-2am or later, Sun 2:30pm-2am or later, Mon closed', 'https://amarillosocialclub.com/contact/', 'operator'),
    (2939, 'The Office Card House', 'San Antonio', 'TX', '23535 W I-10, Suite 3002', 'https://pokerattheoffice.com/', '10:00am - 2:00am', '10:00am - 4:00am', 'Daily 10am-4am', 'https://texangambler.com/clubs/the-office-card-house-san-antonio/', 'directory'),
    (3022, 'Roxbury Lanes Casino', 'Seattle', 'WA', '2823 SW Roxbury St', 'http://roxburylanesbowl.com/', '24/7', null, 'Daytime live poker 11am-6pm (confirm days)', 'https://roxburylanesbowl.com/casino', 'operator'),
    (3631, 'Grand River Casino', 'Mobridge', 'SD', '2 US Highway 12', 'http://www.grandrivercasino.com/', null, null, 'Weekly poker Wed (confirm start time)', 'https://grandrivercasino.com/casino/gaming/', 'operator'),
    (3637, 'Imperial Palace Casino', 'Auburn', 'WA', '333 15th St. NE', 'https://imperialpalaceauburn.com/games-promotions/', null, null, 'Game starts Wed 8pm, 9pm & 11pm and Sat noon (confirm current week)', 'https://imperialpalaceauburn.com/poker-wait-list/', 'operator'),
    (2809, 'River Room Players Club', 'Akron', 'OH', '2303 MANCHESTER ROAD', 'https://riverroompoker.net/', null, null, 'Tue cash 6-11pm, events Fri 6:30pm, Sat 5:30pm, Sun 1pm (check exceptions)', 'https://riverroompoker.net/', 'operator')
), eligible as materialized (
  select v.id,v.hours_weekday,v.hours_weekend,s.local_hours,s.source_url,s.publisher
    from public.poker_venues v join reviewed s on v.id=s.id and v.name=s.name
     and v.city=s.city and v.state=s.state and v.address=s.address
     and v.website is not distinct from s.site
     and v.hours_weekday is not distinct from s.weekday
     and v.hours_weekend is not distinct from s.weekend
   where v.is_active and not v.is_suppressed and not v.is_sandbox
     and not v.is_claimed and not v.commander_enabled and v.country='US'
     and v.canonical_venue_id is null and v.retired_at is null and v.hours is null
   for update of v
), changed as (
  update public.poker_venues v
     set hours=e.local_hours, hours_weekday=null, hours_weekend=null
    from eligible e where v.id=e.id
  returning v.id,v.hours,e.hours_weekday,e.hours_weekend,e.source_url,e.publisher
)
insert into public.data_audit_log
  (table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE',
       'cb30a410-f83b-41b6-a010-202612291647'::uuid,'PNM ROOM DIRECTORY REVIEW',
       jsonb_build_object('hours',null,'hours_weekday',hours_weekday,'hours_weekend',hours_weekend),
       jsonb_build_object('hours',hours,'hours_weekday',null,'hours_weekend',null),
       jsonb_build_object('source_url',source_url,'reviewed_on_utc','2026-12-29',
                          'basis','venue_local','source',publisher)
  from changed;

-- The operator's closure announcement supersedes the historical schedule on
-- the same page. Corroboration https://vegasadvantage.com/open-las-vegas-poker-rooms/sahara/
with retired as (
  update public.poker_venues v
     set is_active=false,is_suppressed=true,retired_at=now(),
         retired_reason='Poker room closed November 16, 2024. Operator notice https://www.saharalasvegas.com/casino/sahara-poker-room/1000'
   where id=3407 and name='Sahara' and slug='sahara' and pokeratlas_slug='sahara-las-vegas'
     and city='Las Vegas' and state='NV' and address='2535 S Las Vegas Blvd.'
     and website='https://www.saharalasvegas.com/casino' and country='US'
     and is_active and not is_suppressed and not is_sandbox and not is_claimed
     and not commander_enabled and canonical_venue_id is null and retired_at is null
     and retired_reason is null and hours is null and hours_weekday is null and hours_weekend is null
     and not exists (select from public.venue_daily_tournaments where venue_id=3407 and event_date>=current_date)
   returning v.id,v.retired_at,v.retired_reason
)
insert into public.data_audit_log
  (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE',
       'cb30a410-f83b-41b6-a010-202612291647'::uuid,'PNM ROOM DIRECTORY REVIEW',
       jsonb_build_object('is_active',true,'is_suppressed',false,'retired_at',null,'retired_reason',null),
       jsonb_build_object('is_active',false,'is_suppressed',true,'retired_at',retired_at,'retired_reason',retired_reason),
       jsonb_build_object('source_url','https://www.saharalasvegas.com/casino/sahara-poker-room/1000','reviewed_on_utc','2026-12-29')
  from retired;
