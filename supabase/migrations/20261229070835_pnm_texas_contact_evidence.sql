-- TIER: 1 (unclaimed public directory contacts only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore audited old_data only if all corresponding fields still match new_data.
-- Reviewed Dec 29 UTC. Gordon's two official direction links resolve to the same
-- named place (maps.app.goo.gl/gEjzGztBNy9atxW49 and maps.app.goo.gl/YhBRQBCdabbRLyCX6).
-- San Antonio coordinates are each host's own map marker. White Rabbit does not
-- name a suite and directory sources disagree. The Office lists conflicting hours.
-- Do not promote a directory lookup to a tournament read, cash game or open seat.
with contacts(id,room,town,phone,old_address,street,postal,old_y,old_x,y,x,url) as (values
  (2945,'The Speakeasy Card Room','Gordon','(940) 329-3282','73510 I-20 Service Rd.','76500 I-20','76453',32.53682,-98.30975,32.5370026,-98.3098691,'https://thespeakeasycardroom.com/'),
  (2939,'The Office Card House','San Antonio','(210) 481-4266','23535 W I-10, Suite 3002','23535 W I-10, Suite 3002','78257',29.66038270,-98.62905330,29.661030,-98.629190,'https://pokerattheoffice.com/'),
  (2948,'The White Rabbit','San Antonio','(210) 257-9929','20626 Stone Oak Pkwy #103','20626 Stone Oak Pkwy','78258',29.64869890,-98.46282030,29.6486953,-98.462841,'https://thewhiterabbitsa.com/'),
  (2928,'PrymeTyme Poker House','Canton','(848) 203-1370','17445 FM 17','17445 FM 17','75103',32.57289410,-95.83097930,32.57289410,-95.83097930,'https://pokerlog.app/poker-rooms/texas/prymetyme-poker-house-poker-room'),
  (2908,'Broadway Social Club','Richmond','(832) 746-9698','640 Crabb River Road','640 Crabb River Road','77469',29.54426859,-95.69802779,29.54426859,-95.69802779,'https://pokerlog.app/poker-rooms/texas/broadway-social-club-poker-room')
), eligible as materialized (
  select s.*,jsonb_build_object('address',v.address,'zip',v.zip,'latitude',v.latitude,'longitude',v.longitude,
    'hours',v.hours,'hours_weekday',v.hours_weekday,'hours_weekend',v.hours_weekend) as prior
  from contacts s join public.poker_venues v on s.id=v.id and s.room=v.name and v.city=s.town
    and v.state='TX' and v.phone=s.phone and v.address=s.old_address and v.zip is null
    and v.latitude=s.old_y and v.longitude=s.old_x and v.lat is null and v.lng is null
    and v.is_active and not v.is_suppressed and not v.is_claimed and not v.is_sandbox
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
    and (s.id<>2928 or (v.hours is null and v.hours_weekday='10:00am - 2:00am' and v.hours_weekend='10:00am - 4:00am'))
  for update of v
), changed as (
  update public.poker_venues v set address=e.street,zip=e.postal,latitude=e.y,longitude=e.x,
    hours=case when v.id=2928 then 'Mon-Thu Closed, Fri-Sat 5pm-1am, Sun 2pm-1am' else v.hours end,
    hours_weekday=case when v.id<>2928 then v.hours_weekday end,
    hours_weekend=case when v.id<>2928 then v.hours_weekend end
  from eligible e where e.id=v.id
  returning v.id,e.prior,e.url,jsonb_build_object('address',v.address,'zip',v.zip,'latitude',v.latitude,
    'longitude',v.longitude,'hours',v.hours,'hours_weekday',v.hours_weekday,'hours_weekend',v.hours_weekend) as revised
)
insert into public.data_audit_log
  (table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','cb30a410-f83b-41b6-a010-202612290708'::uuid,
  'PNM DIRECTORY CONTACT REVIEW',prior,revised,jsonb_build_object('source_url',url,'reviewed_on_utc','2026-12-29')
from changed;
