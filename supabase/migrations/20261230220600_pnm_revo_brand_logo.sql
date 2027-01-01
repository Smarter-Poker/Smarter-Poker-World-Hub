-- TIER: 1 (public directory)
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. The audit rows hold the prior logo.
-- 20261230220500 gave Revo Conway and Revo Keene the artwork mirrored for Revo
-- Dover, which has the word Dover in it. Use the operator's brand logo.
with changed as (
  update public.poker_venues v set logo_url='https://smarter.poker/images/venues/logos/revo-casino-b6a71919.png'
  where v.id in (3725,3726) and v.slug in ('revo-casino-conway','revo-casino-keene')
    and v.logo_url='https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3461-fccbedd7.png'
    and v.is_active and not v.is_suppressed and not v.is_claimed and not v.commander_enabled
  returning v.id,v.logo_url
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302150'::uuid,'PNM DIRECTORY REVIEW',
  jsonb_build_object('logo_url','https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3461-fccbedd7.png'),
  jsonb_build_object('logo_url',logo_url),
  jsonb_build_object('logo','https://revocasino.com/wp-content/uploads/2025/02/Revo_Logo_Main_Horizontal.png')
from changed;

do $check$
declare n int;
begin
  select count(*) into n from public.data_audit_log
   where created_at >= '2026-12-30 00:00:00+00'::timestamptz and batch_id='a6eb11d2-3d60-43ea-92ce-202612302150'::uuid;
  if n <> 2 then raise exception 'expected 2 logo receipts, found %', n; end if;
end
$check$;
