import { createClient } from '@supabase/supabase-js';
import { serviceRoleKeyOrNull } from '../server/serviceRoleKey.js';
import { fetchPublicClubProfiles } from '../clubs/fetchPublicClubProfiles.mjs';
import { homeGamesInCity } from './cityPageExtras.mjs';
import { fetchIntentRows, publicTournamentRow, requestOrigin, weekendWindowDates } from '../poker-near-me/intentPagesServer.mjs';
import { filterTournamentsForPlace, upcomingWindowDates } from './weekendTournamentPages.mjs';
import {
  fetchAllHomeGameDirectoryRows,
  fetchHomeGameGroupsInChunks,
} from '../home-games/geoDirectoryServer.mjs';
import { isGroupPubliclyVisible } from '../home-games/locationUtils.js';

export async function fetchCityPageExtras({ req, state, city }) {
  const extras = {
    homeGames: [],
    clubs: [],
    weekendTournaments: [],
    upcomingTournaments: [],
    extrasDegraded: false,
  };

  const clubs = await fetchPublicClubProfiles('page:city-extras');
  extras.clubs = clubs.clubs;
  if (clubs.degraded) extras.extrasDegraded = true;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:city-extras');
  if (url && key) {
    try {
      const supabase = createClient(url, key);
      const pageResult = await fetchAllHomeGameDirectoryRows((from, to) => supabase
        .from('social_pages')
        .select('id, slug, name, location_state, location_city, linked_entity_id')
        .eq('page_type', 'home_game')
        .eq('is_public', true)
        .eq('location_state', String(state || '').toUpperCase())
        .order('id', { ascending: true })
        .range(from, to));
      if (!pageResult.error && pageResult.complete) {
        const groupIds = pageResult.rows.map((row) => row.linked_entity_id).filter(Boolean);
        const groupResult = await fetchHomeGameGroupsInChunks(groupIds, (ids) => supabase
          .from('commander_home_groups')
          .select('id, is_active, is_private, last_activity_at, created_at, visibility_override_until')
          // in-list: bounded by HOME_GAME_DIRECTORY_GROUP_CHUNK_SIZE
          .in('id', ids));
        const visible = new Set(
          (groupResult.rows || [])
            .filter((group) => isGroupPubliclyVisible(group))
            .map((group) => String(group.id)),
        );
        extras.homeGames = homeGamesInCity(
          pageResult.rows.filter((row) => row.linked_entity_id && visible.has(String(row.linked_entity_id))),
          { state, city },
        );
      } else {
        extras.extrasDegraded = true;
      }
    } catch (_) {
      extras.extrasDegraded = true;
    }
  } else {
    extras.extrasDegraded = true;
  }

  try {
    const origin = requestOrigin(req);
    const weekendDates = weekendWindowDates();
    const upcomingDates = upcomingWindowDates();
    const weekend = weekendDates.length
      ? await fetchIntentRows({ origin, dates: weekendDates, state })
      : { complete: true, rows: [] };
    const upcoming = await fetchIntentRows({ origin, dates: upcomingDates, state });
    if (weekend.complete) {
      extras.weekendTournaments = filterTournamentsForPlace(weekend.rows, { state, city, dates: weekendDates }).map(publicTournamentRow);
    } else {
      extras.extrasDegraded = true;
    }
    if (upcoming.complete) {
      extras.upcomingTournaments = filterTournamentsForPlace(upcoming.rows, { state, city, dates: upcomingDates }).map(publicTournamentRow);
    }
  } catch (_) {
    extras.extrasDegraded = true;
  }

  return extras;
}
