-- TIER: 1 (public, unclaimed poker room hours only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore old_data from this batch for unchanged schedules only.
-- First-party room schedules, local time, reviewed 2026-12-29 UTC.
-- Do not alter owner records, newer scraper observations or freshness clocks.
-- Midnight Rose published more precise weekend closing times than the
-- directory feed. Use its poker desk listing only for that exact prior week.
-- Where only a door time is advertised, leave live open state unknown.
-- The two legacy defaults are ignored by reliableVenueHours in every client.
with verified(id,name,city,state,source_url,local_hours) as (values
    (1853, 'Talking Stick Resort', 'Scottsdale', 'AZ', 'https://www.talkingstickresort.com/phoenix-scottsdale-casino/poker/', '24/7'),
    (2862, 'Ace & Vine', 'Napa', 'CA', 'http://aceandvine.com', 'Mon-Wed 12pm-3am, Thu 12am through Mon 3am'),
    (2850, 'Carson Valley Inn', 'Minden', 'NV', 'https://carsonvalleyinn.com/casino/poker-room', 'Tue-Sat opens 12pm, Sun opens 9am (call for closing)'),
    (2870, 'Central Coast Casino', 'Grover Beach', 'CA', 'https://www.slo-poker.com/', 'Mon-Wed 4pm-2am, Thu 12pm-2am, Fri 4pm-2am, Sat 12pm-2am, Sun Closed'),
    (2953, 'Live! Casino', 'Greensburg', 'PA', 'https://www.livech.com/pittsburgh/casino-and-gaming/poker', 'Mon-Thu opens 12pm, Fri-Sun opens 10am (call for closing)'),
    (2922, 'Lucky J Social Club', 'Houston', 'TX', 'https://www.luckyjsocialclub.com', '24/7'),
    (3362, 'MGM Grand', 'Las Vegas', 'NV', 'https://mgmgrand.mgmresorts.com/en/casino/poker-tables.html', 'Daily opens 10am (call for closing)'),
    (3032, 'Midnight Rose Poker Room', 'Cripple Creek', 'CO', 'http://www.triplecrowncasinos.com/poker', 'Thu 10am-1:30am, Fri-Sat 10am-4am, Sun 10am-1:30am'),
    (3078, 'Silverado Franklin Casino', 'Deadwood', 'SD', 'https://www.silveradofranklin.com/casino/poker/', 'Daily opens 10am (call for closing)')
), eligible as materialized (
  select v.id, v.hours as prior, v.hours_weekday, v.hours_weekend, s.local_hours, s.source_url
    from public.poker_venues v join verified s on s.id=v.id and s.name=v.name
     and s.city=v.city and s.state=v.state and s.source_url=v.website
   where v.is_active and v.is_suppressed is false and v.is_sandbox is false
     and v.retired_at is null and v.canonical_venue_id is null
     and v.is_claimed is false and v.commander_enabled is false
     and ((v.id=3032 and v.hours='Sun 10am-2am, Mon-Wed Closed, Thu-Sat 10am-2am'
        and v.hours_weekday is null and v.hours_weekend is null and v.phone='(719) 286-6060')
       or (v.hours is null and (
       (v.hours_weekday is null and v.hours_weekend is null) or
       (v.hours_weekday='24/7' and v.hours_weekend is null) or
       (v.hours_weekday='10:00am - 2:00am' and v.hours_weekend='10:00am - 4:00am'))))
   for update of v
), changed as (
  update public.poker_venues v
     set hours=e.local_hours, hours_weekday=null, hours_weekend=null
    from eligible e where v.id=e.id
  returning v.id,v.hours,e.prior,e.hours_weekday,e.hours_weekend,e.source_url
)
insert into public.data_audit_log
  (table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE',
       'cb30a410-f83b-41b6-a010-202612290826'::uuid, 'PNM OFFICIAL ROOM HOURS REVIEW',
       jsonb_build_object('hours', prior,'hours_weekday',hours_weekday,'hours_weekend',hours_weekend),
       jsonb_build_object('hours', hours,'hours_weekday',null,'hours_weekend',null),
       jsonb_build_object('source_url',source_url,'reviewed_on_utc','2026-12-29',
                          'basis','venue_local','source','official_poker_room')
  from changed;
