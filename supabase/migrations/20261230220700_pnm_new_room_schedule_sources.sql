-- TIER: 1 (public directory)
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. The audit rows hold the prior values.
-- The daily tournament collector reads a room by its PokerAtlas slug. The rooms
-- admitted on December 30, 2026 had none, so they could never show a schedule.
-- Each slug below was matched on street address and phone number. The flag means
-- the operator runs tournaments; dated events still come only from the collector.
with evidence(id,room,atlas,phone,runs) as (values
  (3714,'resorts-world-new-york-city-jamaica','resorts-world-new-york-city-jamaica','8888888801',false),
  (3715,'deep-stack-poker-card-room-hilliard','deep-stack-poker-card-room-hilliard','6147101616',true),
  (3716,'clifton-card-house-bacliff','clifton-card-house-bacliff','8328990076',false),
  (3718,'georgetown-poker-club-georgetown','georgetown-poker-club','5128191964',true),
  (3722,'the-den-poker-lounge-rowlett','the-den-poker-lounge-rowlett','2145014909',true),
  (3726,'revo-casino-keene','revo-casino-social-house-keene','8005014143',false)
), eligible as materialized (
  select v.id,v.pokeratlas_slug,v.has_tournaments,e.atlas,e.runs
  from public.poker_venues v join evidence e on v.id=e.id and v.slug=e.room
   and right(regexp_replace(v.phone,'[^0-9]','','g'),10)=e.phone
  where v.pokeratlas_slug is null and v.is_active and not v.is_suppressed and not v.is_sandbox
    and not v.is_claimed and not v.commander_enabled and v.canonical_venue_id is null
  for update of v
), changed as (
  update public.poker_venues v set pokeratlas_slug=e.atlas,has_tournaments=(v.has_tournaments or e.runs)
  from eligible e where v.id=e.id
  returning v.id,e.pokeratlas_slug as old_slug,e.has_tournaments as old_flag,v.pokeratlas_slug,v.has_tournaments
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302205'::uuid,'PNM DIRECTORY REVIEW',
  jsonb_build_object('pokeratlas_slug',old_slug,'has_tournaments',old_flag),
  jsonb_build_object('pokeratlas_slug',pokeratlas_slug,'has_tournaments',has_tournaments),
  jsonb_build_object('source','https://www.pokeratlas.com/poker-room/'||pokeratlas_slug,'matched_on','street address and phone')
from changed;

do $check$
declare n int;
begin
  select count(*) into n from public.data_audit_log
   where created_at >= '2026-12-30 00:00:00+00'::timestamptz and batch_id='a6eb11d2-3d60-43ea-92ce-202612302205'::uuid;
  if n <> 6 then raise exception 'expected 6 schedule source receipts, found %', n; end if;
end
$check$;
