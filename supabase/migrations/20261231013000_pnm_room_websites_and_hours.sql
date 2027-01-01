-- TIER: 1 (public directory), plus one outreach address that was never a club's
-- AUTHOR: Claude
-- AFFECTS: public.poker_venues, public.data_audit_log, public.growth_auto_outreach_queue,
--          public.growth_suppressions, public.growth_captured_leads
-- IRREVERSIBLE: no. The audit rows hold every prior value.
--
-- 1. The hourly website finder saved a site when one word of the room's name was
--    in a search title (a cinema chain, a dictionary, a card game). Every room it
--    touched had no website before, so what it saved is taken back, with the
--    contact details read from those sites.
-- 2. Deep Stack's own site has been broken into and sends visitors to a foreign
--    slot-gambling site: players are sent to the club's Instagram instead.
--    Paramount's and Fortune Lacey's addresses are gone. Prairie Meadows and
--    Seat Open moved their pages.
-- 3. Portland Meadows and The Reserve publish hours we did not show in full.

with eligible as materialized (
  select v.id,to_jsonb(v) as before from public.poker_venues v
  where v.website_discovery_attempted_at is not null and v.website is not null
    and not v.is_claimed and not v.commander_enabled
  for update of v
), changed as (
  update public.poker_venues v set website=null,contact_form_url=null,
    email=case when v.outreach_email_source like 'auto_crawler:%' then null else v.email end,
    outreach_email_source=case when v.outreach_email_source like 'auto_crawler:%' then null else v.outreach_email_source end
  from eligible x where v.id=x.id returning v.id,x.before,to_jsonb(v) as after
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612310130'::uuid,'PNM DIRECTORY REVIEW',
  (select jsonb_object_agg(k,before->k) from unnest(array['website','contact_form_url','outreach_email_source']) k),
  (select jsonb_object_agg(k,after->k) from unnest(array['website','contact_form_url','outreach_email_source']) k),
  jsonb_build_object('source','unproven website finder match') from changed;

with evidence(id,name,old_website,website,old_hours,hours,weekend,source) as (values
  (3715, 'Deep Stack Poker & Card Room', 'https://www.deepstackpokercardroom.com/', 'https://www.instagram.com/deepstackpokerroom/', 'Mon 7pm-5am, Tue/Thu 4pm-5am, Wed 6pm-5am, Fri-Sun 5pm-5am', 'Mon 7pm-5am, Tue/Thu 4pm-5am, Wed 6pm-5am, Fri-Sun 5pm-5am', null, 'https://www.deepstackpokercardroom.com/cash-games'),
  (2418, 'Paramount Social Club', 'https://paramountsocial.com/', null, 'Doors open daily 5:30pm for tournaments (confirm closing)', 'Listed opening 5:30pm (call before you go, its website is gone)', null, 'https://paramountsocial.com/'),
  (3010, 'Fortune Lacey Casino', 'http://www.fortunepokerlacey.com/', null, 'Daily 10am-6am', 'Daily 10am-6am', null, 'http://www.fortunepokerlacey.com/'),
  (3646, 'Prairie Meadows Racetrack & Casino', 'http://www.prairiemeadows.com/casino_poker.cfm', 'https://www.prairiemeadows.com/casino/poker', 'Sun-Tue 10am-2am, Wed-Thu 10am-4am, Fri-Sat 10am-6am', 'Sun-Tue 10am-2am, Wed-Thu 10am-4am, Fri-Sat 10am-6am', null, 'https://www.prairiemeadows.com/casino/poker'),
  (3655, 'Seat Open at the Korner Klub', 'http://seatopen.com/locations/korner-klub/', 'https://www.seatopen.com/locations/', 'Wed/Fri 6pm-2am', 'Wed/Fri 6pm-2am', null, 'https://www.seatopen.com/locations/'),
  (3702, 'Seat Open Lakeside on Hauser', 'https://www.seatopen.com/locations/lakeside/', 'https://www.seatopen.com/locations/', 'Fri 6pm game start (call for closing)', 'Fri 6pm listed (call before you go, not on the operator''s current list)', null, 'https://www.seatopen.com/locations/'),
  (2033, 'Portland Meadows', 'https://portlandmeadows.com/', 'https://portlandmeadows.com/', null, 'Sun-Thu 11am-1am, Fri-Sat 11am-2am', null, 'https://portlandmeadows.com/'),
  (2807, 'The Reserve Poker Club', 'https://thereservepoker.com', 'https://thereservepoker.com', null, 'Mon-Fri 5pm-2am, Sat noon-2am, Sun noon-10pm', 'Sat noon-2am, Sun noon-10pm', 'https://thereserve.cardopz.com/')
), eligible as materialized (
  select v.id,to_jsonb(v) as before,to_jsonb(e) as proof from public.poker_venues v
  join evidence e on v.id=e.id and v.name=e.name and v.website=e.old_website and v.hours is not distinct from e.old_hours
  where v.is_active and not v.is_suppressed and not v.is_sandbox and not v.is_claimed
    and not v.commander_enabled and v.canonical_venue_id is null and v.retired_at is null
  for update of v
), changed as (
  update public.poker_venues v set website=x.proof->>'website',hours=x.proof->>'hours',
    hours_weekend=coalesce(x.proof->>'weekend',v.hours_weekend)
  from eligible x where v.id=x.id returning v.id,x.before,x.proof,to_jsonb(v) as after
)
insert into public.data_audit_log(table_name,record_id,action,batch_id,agent_id,old_data,new_data,scrape_proof)
select 'poker_venues','poker_venues:'||id,'UPDATE','a6eb11d2-3d60-43ea-92ce-202612310130'::uuid,'PNM DIRECTORY REVIEW',
  (select jsonb_object_agg(k,before->k) from unnest(array['website','hours','hours_weekend']) k),
  (select jsonb_object_agg(k,after->k) from unnest(array['website','hours','hours_weekend']) k),
  jsonb_build_object('source',proof->>'source') from changed;

-- The card game was written to once as if it were the Baytown club. Never again.
update public.growth_auto_outreach_queue set outreach_status='skipped'
 where id='9669027f-c415-41bc-b28f-ca5344868afb' and prospect_email='support@cardgames.io' and outreach_status='touch1_sent';
insert into public.growth_suppressions(suppression_type,normalized_value,reason)
select 'email','support@cardgames.io','not_the_club_wrong_website_match'
where not exists (select 1 from public.growth_suppressions where suppression_type='email' and normalized_value='support@cardgames.io');
update public.growth_captured_leads set email=null
 where id='8264edf6-c3dd-4d1b-a129-f3b8642aea70' and email='support@cardgames.io' and phone_e164 is not null;

do $check$
begin
  if (select count(*) from public.data_audit_log where created_at >= '2026-12-31 00:00:00+00'::timestamptz
      and batch_id='a6eb11d2-3d60-43ea-92ce-202612310130'::uuid
      and scrape_proof->>'source' <> 'unproven website finder match') <> 8 then
    raise exception 'expected 8 reviewed corrections';
  end if;
  if exists (select 1 from public.poker_venues where website ~* 'harkins|cambridge\.org|cardgames\.io|//river\.com') then
    raise exception 'an unproven website is still saved';
  end if;
end
$check$;
