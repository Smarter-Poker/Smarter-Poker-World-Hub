-- TIER: 1 (public tournament discovery only)
-- AUTHOR: Codex
-- AFFECTS: public.venue_daily_tournaments
-- IRREVERSIBLE: no. Review audited prior
-- values against the current host calendar before restoring any listing.
-- These four organizers rotate between addresses. PokerAtlas room listings
-- redirect to Crete, Bridgeview or Skokie. RCG's Dec 29-30 calendar lists
-- Streamwood. Neither an organizer-wide template nor its directory address
-- confirms a game at the selected pin. Retain provenance for review and
-- permit new, individually dated host matches without permanent suppression.
-- Retire unconfirmed public listings without deleting evidence.
update public.venue_daily_tournaments
   set is_active = false, data_quality = 'stale'
 where venue_id in (2803,2804,3479,3480)
   and is_active and human_verified is not true and is_suppressed is not true
   and data_quality in ('scraped_verified','scraped_inferred','stale')
   and (event_date is null or event_date = date '1970-01-01'
        or (event_date >= (now() at time zone 'America/Chicago')::date
            and source_url ~* '^https?://(www[.])?pokeratlas[.]com/poker-room/'));
