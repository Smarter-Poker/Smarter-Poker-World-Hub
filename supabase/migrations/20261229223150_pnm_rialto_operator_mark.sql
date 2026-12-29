-- TIER: 1 (public directory logo)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore null only if the exact operator mark and room still match.
-- The original Rialto Bar profile image matches the 52 N Last Chance Gulch
-- operator and its published number. No event poster or generated mark.
with changed as (
  update public.poker_venues v set logo_url='https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3650-280772db.png'
  where v.id=3650 and v.name='Rialto' and v.city='Helena' and v.state='MT' and v.country='US'
    and v.address='52 N Last Chance Gulch St' and v.phone='(406) 442-1890'
    and v.slug='rialto-helena' and v.pokeratlas_slug='rialto-helena' and v.venue_type='poker_club'
    and v.is_active and not v.is_claimed and not v.commander_enabled and not v.is_sandbox
    and not v.is_suppressed and v.retired_at is null and v.canonical_venue_id is null and v.logo_url is null
    and not exists (select from public.data_audit_log a where a.created_at>=timestamptz '2026-12-29 22:31:00+00'
      and a.batch_id='cb30a410-f83b-41b6-a010-202612292231'::uuid and a.record_id='poker_venues:3650')
  returning v.id,v.logo_url
)
insert into public.data_audit_log
  (table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','cb30a410-f83b-41b6-a010-202612292231'::uuid,
 'PNM OPERATOR MARK REVIEW',jsonb_build_object('logo_url',null),jsonb_build_object('logo_url',logo_url),
 jsonb_build_object('reviewed_on_utc','2026-12-29','source_url','https://graph.facebook.com/798539330224710/picture?type=large',
 'operator','https://www.facebook.com/rialto.bar.montana',
 'listing','https://www.nightclubs1.com/US/Helena/798539330224710/Rialto-Bar')
from changed;
