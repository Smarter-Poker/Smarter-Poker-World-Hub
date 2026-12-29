-- TIER: 1 (public poker room hours only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, public.data_audit_log
-- IRREVERSIBLE: no. Restore NULL only for unchanged rows from this batch,
-- after checking for later owner edits. Keep the audit trail.
--
-- First-party poker room pages reviewed 2026-12-29 UTC. Each schedule
-- uses the room's local clock. Casino floors, single-day listings and
-- event start times are not evidence of weekly poker hours.
-- No tournament, general verification or scrape freshness is advanced.
with verified(id,state,slug,local_hours,source_url) as (values
    (3119, 'FL', 'tgt-poker-tampa', 'Sun-Wed 10am-2am, Thu-Sat 10am-3am (holiday hours vary)', 'https://www.tgtpoker.com/'),
    (3348, 'NV', 'venetian-las-vegas', '24/7', 'https://www.venetianlasvegas.com/resort/casino/poker.html'),
    (3361, 'NV', 'wynn-las-vegas', '24/7', 'https://www.wynnlasvegas.com/casino/poker'),
    (3374, 'MI', 'soaring-eagle-mt-pleasant', 'Sun-Thu 10am-1:45am, Fri-Sat 10am-3:45am', 'https://soaringeaglecasino.com/soaring-eagle/casino/poker/'),
    (3378, 'MS', 'beau-rivage-biloxi', 'Daily 10am-4am', 'https://beaurivage.mgmresorts.com/en/casino/poker-room.html'),
    (3383, 'MI', 'firekeepers-battle-creek', 'Sun-Wed 9am-4am, Thu-Sat 24 hours', 'https://firekeeperscasino.com/casino/games/poker/'),
    (3391, 'CT', 'mohegan-sun-uncasville', 'Daily 9am-4am (last hands 3:30am)', 'https://mohegansun.com/playing/poker.html'),
    (3398, 'TX', 'texas-card-house-houston', '24/7', 'https://blog.texascardhouse.com/houston-poker-club/open-24-hours'),
    (3402, 'FL', 'daytona-beach', 'Sun-Thu 10am-4am, Fri-Sat 10am-6am', 'https://www.daytonabeachpoker.com/about-us/hours-of-operation/'),
    (3431, 'MO', 'hollywood-st-louis-maryland-heights', 'Sun-Thu 8am-3am, Fri-Sat 24 hours', 'https://www.pennentertainment.com/hollywood-st-louis/casino/poker'),
    (3433, 'OH', 'hollywood-columbus', 'Sun-Thu 10am-4am, Fri-Sat 10am-6am', 'https://www.pennentertainment.com/hollywood-columbus/casino/poker-room'),
    (3447, 'OR', 'the-diamond-poker-club-albany', 'Sun 12pm-12am, Mon/Wed 6pm-12am, Tue/Thu 11am-12am, Fri 12pm-2am, Sat 6pm-2am', 'https://www.thediamondpokerclub.com/'),
    (3454, 'FL', 'the-silks-poker-room-tampa', 'Sun-Thu 10am-2am, Fri-Sat 10am-3am', 'https://www.tampabaydowns.com/poker/'),
    (3456, 'PA', 'hollywood-casino-morgantown', 'Mon/Wed Closed, Tue 12pm-2am, Thu-Sun 12pm-3am', 'https://www.pennentertainment.com/hollywood-morgantown/casino'),
    (3458, 'MA', 'encore-boston-harbor-everett', '24/7', 'https://www.encorebostonharbor.com/casino/poker'),
    (3469, 'WV', 'hwood-charles-town', 'Mon-Tue Closed, Wed-Thu 9am-3am, Fri-Sat 9am-6am, Sun 9am-3am', 'https://www.pennentertainment.com/hollywood-charles-town/casino'),
    (3470, 'DE', 'delaware-park-wilmington', 'Daily 10am-3am', 'https://delawarepark.com/poker/'),
    (3472, 'OH', 'hollywood-toledo', 'Sun-Thu 11am-2am, Fri-Sat 11am-4am', 'https://www.pennentertainment.com/hollywood-toledo/casino/poker-room'),
    (3477, 'OH', 'spades-social-west-chester', 'Sun 1pm-3am, Mon-Thu 6pm-3am, Fri-Sat 5pm-3am', 'https://www.spadessocial.com/'),
    (3620, 'CA', 'casino-m8trix-san-jose', '24/7', 'https://www.casinom8trix.com/game/poker/'),
    (3638, 'OH', 'jack-cleveland', '24/7', 'https://jackentertainment.com/faq/'),
    (3699, 'KS', 'prairie-band-casino-resort-mayetta', 'Mon-Tue Closed, Wed 5pm-4am, Thu-Sat 12pm-4am, Sun 12pm-2am', 'https://prairieband.com/prairie-band-poker-room/')
), changed as (
  update public.poker_venues as v
     set hours = s.local_hours
    from verified as s
   where v.id = s.id and v.state = s.state and v.pokeratlas_slug = s.slug
     and v.is_active and v.is_suppressed is false and v.is_sandbox is false
     and v.retired_at is null and v.canonical_venue_id is null
     and v.is_claimed is false and v.commander_enabled is false
     and v.hours is null and v.hours_weekday is null and v.hours_weekend is null
  returning v.id, v.hours, s.source_url, s.slug
)
insert into public.data_audit_log
  (table_name, record_id, action, batch_id, agent_id, old_data, new_data, scrape_proof)
select 'poker_venues', 'poker_venues:' || id, 'UPDATE',
       'cb30a410-f83b-41b6-a010-202612290540'::uuid,
       'PNM OFFICIAL ROOM HOURS REVIEW',
       jsonb_build_object('hours', null), jsonb_build_object('hours', hours),
       jsonb_build_object('source_url', source_url, 'pokeratlas_slug', slug,
                          'reviewed_on_utc', '2026-12-29',
                          'basis', 'venue_local', 'source', 'official_poker_room')
  from changed;

do $verified$
begin
  if (select count(*) from public.data_audit_log
      where batch_id = 'cb30a410-f83b-41b6-a010-202612290540'::uuid
        and agent_id = 'PNM OFFICIAL ROOM HOURS REVIEW') <> 22 then
    raise exception 'Room hours inputs changed. Review the roster before updating.';
  end if;
end
$verified$;
