-- TIER: 1 (public directory)
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Retire the row only while it is unchanged and unclaimed.
--
-- Corbin, Kentucky club confirmed on the operator's own page (December 30, 2026)
-- and its dated game listings. Its posts disagree on opening days, so its hours
-- stay unknown. The street point is US Census interpolated.
with added as (
  insert into public.poker_venues(name,slug,address,city,state,zip,phone,website,latitude,longitude,timezone,
    venue_type,country,source,scrape_source,data_quality,is_active,is_suppressed,is_sandbox,is_claimed,
    commander_enabled,has_tournaments,last_verified_at,scrape_url,scrape_html_hash,scrape_timestamp)
  select 'The Diamond Social Club','the-diamond-social-club-corbin','13475 US Highway 25E','Corbin','KY','40701',
    '(833) 765-3775','https://www.facebook.com/p/The-Diamond-Social-Club-LLC-61574287092762/',36.949794,-84.058259,
    'America/New_York','poker_club','US','official_website','official_website','scraped_verified',
    true,false,false,false,false,true,'2026-12-30T22:28:45.204152+00:00'::timestamptz,
    'https://allevents.in/north-corbin/$2-$5-nl-holdem-cash-game-tuesday/200029783018305',
    'da7ae376c12871aaf79fde4948d00138f77db3c1795cca8bb1a11523f5acf6bd','2026-12-30T22:28:45.204152+00:00'::timestamptz
  where not exists (select 1 from public.poker_venues v where v.slug='the-diamond-social-club-corbin'
    or (v.state='KY' and lower(v.city)='corbin'))
  returning id,name,slug,address,city,state,phone,website
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'INSERT','a6eb11d2-3d60-43ea-92ce-202612302301'::uuid,'PNM DIRECTORY REVIEW',
  to_jsonb(added),jsonb_build_object('source',website,'corroboration','https://allevents.in/north-corbin/$2-$5-nl-holdem-cash-game-tuesday/200029783018305','matched_on','13475 US Highway 25E')
from added;

do $check$
begin
  if (select count(*) from public.data_audit_log where created_at >= '2026-12-30 00:00:00+00'::timestamptz
      and batch_id='a6eb11d2-3d60-43ea-92ce-202612302301'::uuid) <> 1 then
    raise exception 'expected 1 directory receipt';
  end if;
end
$check$;
