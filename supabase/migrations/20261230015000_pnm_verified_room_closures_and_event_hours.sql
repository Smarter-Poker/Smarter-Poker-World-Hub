-- TIER: 1 (poker directory facts only)
-- AUTHOR: Antigravity
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore audited prior values only after verifying the same listing still matches.
-- Retires four unclaimed non-Commander venues whose official operator pages confirm no live
-- player poker room (house-banked table games only or closed poker room), records verified
-- event-only hours for four charity operators, and removes a scraped time prefix ("00 PM ")
-- from RVA Charity Poker's street address.
with reviewed(id,room,room_slug,town,region,street,site,wd,we,claimed,commander,add_hours,new_street,fact,proof) as (values
  (1935, 'Parkwest Casino Lotus', 'parkwest-casino-lotus', 'Sacramento', 'CA', '6010 Stockton Boulevard', null, '10:00am - 2:00am', '10:00am - 4:00am', false, false, false, null, 'No live player poker room; operator lists house-banked table games only', 'https://parkwestcasinolotus.com/games/'),
  (2222, 'Black Oak Casino', 'black-oak-casino', 'Tuolumne', 'CA', '19400 Tuolumne Road North', 'http://www.blackoakcasino.com/', '24/7', null, false, false, false, null, 'Poker room closed; current lineup lists slots and house table games only', 'https://www.blackoakcasino.com/play/table-games'),
  (3020, 'Papa''s Sports Lounge & Casino', 'papas-moses-lake', 'Moses Lake', 'WA', '1165 N. Stratford Rd.', null, '24/7', null, false, false, false, null, 'Poker room currently closed per Ten Pin Territory official page', 'https://tenpinterritory.com/papas-casino/poker/'),
  (3700, 'Royal River Casino', 'royal-river-casino-flandreau', 'Flandreau', 'SD', '607 S. Veterans Street', 'http://www.royalrivercasino.com/', null, null, false, false, false, null, 'No live player poker room; operator lists house-banked card games only', 'https://www.royalrivercasino.com/casino/gaming/live-card-games'),
  (2811, 'Queens Club Inc.', 'queens-club-inc', 'Raleigh', 'NC', '1205 Inlet Place', 'https://queensclubinc.org', null, null, false, false, true, null, 'Event days only (see chapter page for dates)', 'https://www.queensclubinc.org/chapter/raleigh'),
  (2816, 'RVA Charity Poker', 'rva-charity-poker', 'Midlothian', 'VA', '00 PM American Legion Post 901 Otterdale Rd', 'https://rvacharitypoker.org', null, null, false, false, true, '901 Otterdale Rd', 'Annual charity event (see website for next date)', 'https://rvacharitypoker.org/'),
  (2826, 'Westfield Lions Club Poker', 'westfield-lions-club-poker', 'Noblesville', 'IN', '2000 Pleasant St.', 'https://lionspoker.org', null, null, false, false, true, null, 'Event days only (see tournament schedule)', 'https://lionspoker.org/tournament-details/'),
  (2829, 'Evlos Charity Poker', 'evlos-charity-poker', 'Baltimore', 'MD', null, 'https://evloscharitypoker.com', null, null, false, false, true, null, 'Annual charity event (see website for next date)', 'https://www.evloscharitypoker.com/')
), matched as materialized (
  select v.id,s.add_hours,s.new_street,s.fact,s.proof,
    jsonb_build_object('hours',v.hours,'address',v.address,'is_active',v.is_active,'is_suppressed',v.is_suppressed,
                       'retired_at',v.retired_at,'retired_reason',v.retired_reason) prior
  from reviewed s join public.poker_venues v on v.id=s.id and v.name=s.room and v.slug=s.room_slug
    and v.city=s.town and v.state=s.region and v.country='US'
    and v.address is not distinct from s.street and v.website is not distinct from s.site
    and v.is_claimed=s.claimed and v.commander_enabled=s.commander
    and v.hours is null and v.hours_weekday is not distinct from s.wd and v.hours_weekend is not distinct from s.we
  where v.is_active and not v.is_suppressed and not v.is_sandbox and v.canonical_venue_id is null
    and v.retired_at is null and v.retired_reason is null
    and (s.add_hours or (
      not v.is_claimed and not v.commander_enabled
      and not exists (select from public.venue_daily_tournaments t where t.venue_id=v.id and t.is_active and t.event_date>=current_date)
      and not exists (select from public.poker_series p where p.venue_id=v.id and coalesce(p.end_date,p.start_date)>=current_date)))
    and not exists (select from public.data_audit_log a where a.created_at >= timestamptz '2026-12-30 01:45:00+00' and a.batch_id='cb30a410-f83b-41b6-a010-202612300150'::uuid and a.record_id='poker_venues:'||v.id)
  for update of v
), timed as (
  update public.poker_venues v set
    hours=e.fact,
    address=coalesce(e.new_street, v.address)
  from matched e where v.id=e.id and e.add_hours and length(e.fact) between 1 and 80
  returning v.id,e.prior,e.proof,v.hours,v.address,v.is_active,v.is_suppressed,v.retired_at,v.retired_reason
), retired as (
  update public.poker_venues v set is_active=false,is_suppressed=true,retired_at=now(),retired_reason=e.fact
  from matched e where v.id=e.id and not e.add_hours
  returning v.id,e.prior,e.proof,v.hours,v.address,v.is_active,v.is_suppressed,v.retired_at,v.retired_reason
)
insert into public.data_audit_log
  (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE',
       'cb30a410-f83b-41b6-a010-202612300150'::uuid,'PNM DIRECTORY REVIEW',prior,
       jsonb_build_object('hours',hours,'address',address,'is_active',is_active,'is_suppressed',is_suppressed,
                          'retired_at',retired_at,'retired_reason',retired_reason),
       jsonb_build_object('basis',proof,'reviewed_on_utc','2026-12-30')
from (select * from timed union all select * from retired) changed;
