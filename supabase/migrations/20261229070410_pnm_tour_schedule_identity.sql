-- TIER: 2   AUTHOR: Codex   AFFECTS: PNM tour schedule registry and two misattributed stop summaries
-- IRREVERSIBLE: no
-- Evidence: https://www.worldpokertour.com/event/schedule lists the January
-- 2027 Cambodia championships separately from ClubWPT Gold. The old 5M
-- freeroll article had navigation dates paired with the wrong titles. Preserve
-- both full records and the scraper's source digest. Never retarget their dates.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $guard$
declare
  article constant text := 'https://www.worldpokertour.com/article/everything-you-need-to-know-about-the-clubwpt-gold-5m-freeroll/';
  schedule constant text := 'https://www.worldpokertour.com/event/schedule';
  item record;
  held public.tour_stop_events%rowtype;
begin
  for item in select * from (values
    ('2b07fd6c-9491-442c-97fa-940828f6eafb'::uuid, 'WPT Prime Cambodia Championship', date '2027-01-27', date '2027-02-01'),
    ('19698580-e760-4e64-bb92-b1bcc745758a'::uuid, 'WPT Cambodia Championship', date '2027-02-26', date '2027-03-03')
  ) as audit(id, title, starts, ends)
  loop
    select * into held from public.tour_stop_events where id=item.id for update;
    -- A clean installation will not have these production UUIDs.
    if not found then continue; end if;
    if (held.tour_code='CLUBWPTG' and held.stop_name=item.title and held.event_name=item.title
        and held.start_date=item.starts and held.stop_start_date=item.starts and held.stop_end_date=item.ends
        and held.stop_city is null and held.stop_state is null and held.stop_venue is null
        and held.source_url=article and held.scrape_url=article
        and held.scrape_script='tour_stealth_scraper.py'
        and held.scrape_html_hash='39d1386b491f1fad2ce8bb912fcbb34da8a36a8d7664c45df7511d8043e4b3cc'
        and held.scrape_timestamp=timestamptz '2026-10-17 13:27:52.734191+00'
        and held.data_quality in ('scraped_inferred','stale')) is not true
    then raise exception 'ClubWPT Gold source identity drift for %',item.id; end if;
    if held.data_quality='scraped_inferred' then
      update public.tour_stop_events
        set data_quality='stale',
            notes=concat_ws(' | ',nullif(notes,''),'Quarantined 2026-12-29: unrelated WPT schedule navigation on the ClubWPT Gold freeroll article.')
        where id=item.id and data_quality='scraped_inferred';
    end if;
    if not exists (select from public.tour_stop_events where id=item.id and data_quality='stale') then
      raise exception 'Misattributed ClubWPT Gold event still publishable';
    end if;
  end loop;

  -- Do not change ownership, success state, last-check evidence, manual
  -- configurations or a newer registry URL installed by another release.
  update public.tour_source_registry set schedule_url=schedule
    where official_website='https://www.worldpokertour.com' and is_active and scrape_method='puppeteer'
      and ((tour_code='CLUBWPTG' and schedule_url=article)
        or (tour_code='WPTPRIME' and schedule_url='https://www.worldpokertour.com/tours/'));
  if exists (select from public.tour_source_registry
      where official_website='https://www.worldpokertour.com' and is_active and scrape_method='puppeteer'
        and ((tour_code='CLUBWPTG' and schedule_url=article)
          or (tour_code='WPTPRIME' and schedule_url='https://www.worldpokertour.com/tours/'))) then
    raise exception 'Retired tournament schedule registry URL still active';
  end if;
end
$guard$;
commit;
-- Rollback: restore the two prior URLs only while they still equal schedule
-- above. Restore prior quality only if the exact audited source proves ownership.
