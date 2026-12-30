-- TIER: 1 (public directory)
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. The audit row holds the prior logo address.
-- The club's touch icon has opaque white corners. Its site publishes the same
-- mark as a vector file with clear corners, rendered here at 512 pixels.
with changed as (
  update public.poker_venues set logo_url='https://smarter.poker/images/venues/logos/river-cities-royale-poker-club-2ae115a5.png'
   where slug='river-cities-royale-poker-club-south-point' and not is_claimed
     and logo_url='https://smarter.poker/images/venues/logos/river-cities-royale-poker-club-f7290474.png'
  returning id,logo_url
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612302302'::uuid,'PNM DIRECTORY REVIEW',
  jsonb_build_object('logo_url','https://smarter.poker/images/venues/logos/river-cities-royale-poker-club-f7290474.png'),
  jsonb_build_object('logo_url',logo_url),jsonb_build_object('source','https://rivercitiesroyale.com/favicon.svg') from changed;
