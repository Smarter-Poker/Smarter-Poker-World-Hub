-- TIER: 1 (reviewed venue directory data)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore prior fields from this batch only if still unchanged.
-- Only unclaimed rooms and absent or known bulk defaults. Never advance a
-- schedule freshness clock from opening times or infer unspecified days.
with reviewed(id,name,city,state,address,site,source_url,local_hours,publisher) as (values
    (1829, 'Texas Card House Austin', 'Austin', 'TX', '13530 US-183 Ste 100', 'https://texascardhouse.com', 'https://www.texascardhouse.com/', '24/7', 'operator'),
    (1993, 'Peppermill Resort Spa Casino', 'Reno', 'NV', '2707 South Virginia St.', 'http://www.peppermillreno.com/gaming/poker/', 'https://pokerlog.app/poker-rooms/nevada/peppermill-reno-poker-room', '24/7', 'pokerlog'),
    (2483, 'Cadillac Jacks', 'Deadwood', 'SD', '360 Main Street', 'https://www.cadillacjacksgaming.com/', 'https://www.cadillacjacksgaming.com/casino/table-games/', 'Opens 11am (call for closing)', 'operator'),
    (3656, 'Seat Open at Palace Bar & Lanes', 'Laurel', 'MT', '305 E Main St', null, 'https://www.seatopen.com/locations/palace/', 'Fri-Sat 6pm game start (call for closing)', 'operator'),
    (3702, 'Seat Open Lakeside on Hauser', 'Helena', 'MT', '5295 York Rd.', 'https://www.seatopen.com/locations/lakeside/', 'https://www.seatopen.com/locations/lakeside/', 'Fri 6pm game start (call for closing)', 'operator')
), eligible as materialized (
  select v.id, v.hours_weekday, v.hours_weekend, s.local_hours, s.source_url, s.publisher
    from public.poker_venues v join reviewed s on s.id=v.id and s.name=v.name
     and s.city=v.city and s.state=v.state and s.address=v.address
     and s.site is not distinct from v.website
   where v.is_active and v.is_suppressed is false and v.is_sandbox is false
     and v.retired_at is null and v.canonical_venue_id is null
     and v.is_claimed is false and v.commander_enabled is false and v.country='US'
     and v.hours is null and (
       (v.hours_weekday is null and v.hours_weekend is null) or
       (v.hours_weekday='24/7' and v.hours_weekend is null) or
       (v.hours_weekday='10:00am - 2:00am' and v.hours_weekend='10:00am - 4:00am'))
   for update of v
), changed as (
  update public.poker_venues v
     set hours=e.local_hours, hours_weekday=null, hours_weekend=null
    from eligible e where v.id=e.id
  returning v.id,v.hours,e.hours_weekday,e.hours_weekend,e.source_url,e.publisher
)
insert into public.data_audit_log
  (table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE',
       'cb30a410-f83b-41b6-a010-202612291308'::uuid, 'PNM ROOM DIRECTORY REVIEW',
       jsonb_build_object('hours',null,'hours_weekday',hours_weekday,'hours_weekend',hours_weekend),
       jsonb_build_object('hours',hours,'hours_weekday',null,'hours_weekend',null),
       jsonb_build_object('source_url',source_url,'reviewed_on_utc','2026-12-29',
                          'basis','venue_local','source',publisher)
  from changed;
