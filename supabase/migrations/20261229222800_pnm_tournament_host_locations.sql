-- TIER: 2 (public directory host identity and coordinates)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log, venue_location_integrity_state via trigger
-- IRREVERSIBLE: no. Restore prior audited fields only if the installed values still match.
-- Shuffle's official address, marker, logo, phone and primary schedule identify the
-- same physical room. Preserve the existing public URL and all linked records.
-- The Lions organizer is based in Westfield. Both the fall and spring event pages
-- point to the same fairgrounds in Noblesville. Use the marker, not the viewport.
with matched as materialized (
  select v.id, jsonb_build_object('name',name,'city',city,'address',address,'zip',zip,
    'latitude',latitude,'longitude',longitude,'website',website,'logo_url',logo_url,
    'pokeratlas_slug',pokeratlas_slug,'hours',hours) prior
  from public.poker_venues v
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
    and v.country='US' and v.hours is null and v.hours_weekend is null and v.zip is null
    and v.lat is null and v.lng is null and v.pokeratlas_slug is null
    and v.data_quality='scraped_verified'
    and ((v.id=2274 and v.name='Dallas Poker Room' and v.slug='dallas-poker-room'
      and v.venue_type='poker_club' and v.city='Arlington' and v.state='TX'
      and v.address='11411 E. Northwest Highway, Suite 111' and v.phone='(214) 258-5505'
      and v.latitude=32.86512160 and v.longitude=-96.68139630 and v.website is null
      and v.hours_weekday='24/7' and v.pokeratlas_url='https://www.pokeratlas.com/poker-room/shuffle-214-dallas'
      and v.schedule_scrape_url=v.pokeratlas_url||'/tournaments'
      and v.logo_url='https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/2274.png'
      and not exists (select from public.poker_venues x where x.id<>v.id and x.pokeratlas_slug='shuffle-214-dallas'))
    or (v.id=2826 and v.name='Westfield Lions Club Poker' and v.slug='westfield-lions-club-poker'
      and v.venue_type='charity' and v.city='Westfield' and v.state='IN' and v.source='charity_scraper'
      and v.address is null and v.phone='(317) 804-1875' and v.hours_weekday is null
      and v.latitude=40.04281510 and v.longitude=-86.12748880 and v.website='https://lionspoker.org'
      and not exists (select from public.venue_daily_tournaments t where t.venue_id=v.id and t.is_active)))
  for update of v
), changed as (
  update public.poker_venues v set
    name=case when v.id=2274 then 'Shuffle 214' else v.name end,
    city=case when v.id=2274 then 'Dallas' else 'Noblesville' end,
    address=case when v.id=2274 then v.address else '2000 Pleasant St.' end,
    zip=case when v.id=2274 then '75218' else v.zip end,
    latitude=case when v.id=2274 then 32.8655644 else 40.0381801 end,
    longitude=case when v.id=2274 then -96.6819397 else -85.9994159 end,
    website=case when v.id=2274 then 'https://www.shuffle214.com/' else v.website end,
    logo_url=case when v.id=2274 then 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/2274-c3f8ca6b.png' else v.logo_url end,
    pokeratlas_slug=case when v.id=2274 then 'shuffle-214-dallas' else v.pokeratlas_slug end,
    hours=case when v.id=2274 then '10am until the last game ends' else v.hours end
  from matched m where m.id=v.id
  returning v.id,m.prior,jsonb_build_object('name',v.name,'city',v.city,'address',v.address,'zip',v.zip,
    'latitude',v.latitude,'longitude',v.longitude,'website',v.website,'logo_url',v.logo_url,
    'pokeratlas_slug',v.pokeratlas_slug,'hours',v.hours) latest
)
insert into public.data_audit_log
  (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','cb30a410-f83b-41b6-a010-202612292228'::uuid,
 'PNM HOST LOCATION REVIEW',prior,latest,jsonb_build_object('reviewed_on_utc','2026-12-29',
 'source_url',case when id=2274 then 'https://www.shuffle214.com/' else 'https://lionspoker.org/tournament-details/' end)
from changed;
