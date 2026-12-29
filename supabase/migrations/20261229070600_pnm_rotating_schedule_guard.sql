-- TIER: 1 (public tournament discovery only)
-- AUTHOR: Codex
-- AFFECTS: public.venue_daily_tournaments, smarter_private.pnm_rotating_schedule_guard
-- IRREVERSIBLE: no. Drop the trigger and function and review audited prior
-- values against the current host calendar before restoring any listing.
-- These four organizers rotate between addresses. PokerAtlas room listings
-- redirect to Crete, Bridgeview or Skokie. RCG's Dec 29-30 calendar lists
-- Streamwood. Neither an organizer-wide template nor its directory address
-- confirms a game at the selected pin. Retain provenance for review and
-- permit new, individually dated host matches without permanent suppression.
set local lock_timeout = '3s';
set local statement_timeout = '30s';
create function smarter_private.pnm_rotating_schedule_guard()
returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $guard$
begin
  -- A dated row from a generic room calendar can still belong to
  -- another city. Accept only the sources the host-specific parsers emit.
  if new.event_date is null or new.event_date = date '1970-01-01'
     or new.is_recurring is true
     or (case new.venue_id
       when 3480 then new.scrape_source='website' and new.source_url='https://rcgpoker.com/'
       when 3479 then new.scrape_source='website' and new.source_url ~
         '^https://www[.]chicagocharitablegames[.]com/events/[a-z0-9-]+/$'
       when 2803 then
          -- Google Calendar keys use UTC, including next-day keys for evening games.
          (new.scrape_source='website' and case
            when new.start_time ~ '^(0?[1-9]|1[0-2]):[0-5][0-9](AM|PM)$' then new.source_url ~
            ('^https://(www[.])?windycity[.]poker/calendar/g-28-[a-z0-9]+_' ||
             to_char(((new.event_date + new.start_time::time) at time zone 'America/Chicago')
               at time zone 'UTC', 'YYYYMMDDHH24MI') || '$')
            else false end)
          or (new.scrape_source='pokeratlas' and new.source_url ~
            ('^https://www[.]pokeratlas[.]com/poker-tournament/windy-city-poker-[a-z0-9-]+[?]topid=[0-9]+-' ||
             to_char(new.event_date,'YYYY-MM-DD') || '$'))
       -- No automated source currently confirms dates at the Rosemont pin.
       else false end) is not true then
    new.is_active := false;
    new.data_quality := 'stale';
  end if;
  return new;
end
$guard$;
revoke all on function smarter_private.pnm_rotating_schedule_guard() from public, anon, authenticated;

create trigger trg_pnm_rotating_schedule_guard
before insert or update on public.venue_daily_tournaments
for each row when (new.venue_id in (2803,2804,3479,3480)
  and new.is_active and new.human_verified is not true
  and new.data_quality in ('scraped_verified','scraped_inferred','stale'))
execute function smarter_private.pnm_rotating_schedule_guard();

-- Earlier review retired bad rows. Recheck only untrusted rows that
-- reappeared between that review and installation, leaving accepted rows
-- and human-verified rows untouched.
update public.venue_daily_tournaments
   set is_active=false,data_quality='stale'
 where venue_id in (2803,2804,3479,3480)
   and is_active and human_verified is not true and is_suppressed is not true
   and data_quality in ('scraped_verified','scraped_inferred','stale')
   and (event_date is null or event_date = date '1970-01-01'
        or (event_date >= (now() at time zone 'America/Chicago')::date
            and (is_recurring or venue_id=2804 or source_url is null
              or source_url ~* '^https?://(www[.])?pokeratlas[.]com/poker-room/')));
