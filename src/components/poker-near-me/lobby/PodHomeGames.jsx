/**
 * PodHomeGames.jsx — "Home Games" tab inside the PNM lobby.
 *
 * UNIFIED DATA SOURCE: /api/public/home-games/discover
 *   Pulls from commander_home_groups (the canonical home-game table) joined
 *   with their social_pages. This is the SAME feed as /hub/home-games, so a
 *   home game listed via any surface (PNM create form, Commander dashboard,
 *   or social-pages create) appears here automatically — no dual writes,
 *   no separate venue_type='home_game' hack.
 *
 * Poker clubs (venue_type='poker_club' in poker_venues) are a different
 * system and are NOT rendered here. They live in the "Poker Clubs" or
 * "Near You" tab of the PNM lobby.
 */

import ImportedHomeGames from '../../home-games/ImportedHomeGames';
import LookingForGame from '../../home-games/LookingForGame';
import { coarsePoint } from '../../../lib/home-games/savedSearchMatch.mjs';
import { readReturnedRequest } from '../../../lib/home-games/localInterest.mjs';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import VenueCard from '../VenueCard';
import { listingFields, useNightDirectory, NightBadges } from '../../home-games/NightDirectory';
import { viewerHeaders } from '../../../lib/home-games/viewerHeaders.mjs';
import { cachedFetch } from './PnmApiCache';
import { homeGameUrl } from '../../../lib/home-games/urls';
import { daysBetweenIsoDates, isoDateInTimeZone, viewerTodayIso } from '../../../lib/poker-near-me/pnmToday.mjs';
import LobbyPodConsole, {
  LobbyPodAction,
  LobbyPodCardList,
  LobbyPodControlPanel,
  LobbyPodField,
  LobbyPodPanel,
  LobbyPodResultsBar,
  LobbyPodState,
  PNM_US_STATE_CODES,
} from './LobbyPodConsole';

const CreateHomeGame = dynamic(() => import('../CreateHomeGame'), { ssr: false });

// Map a commander_home_groups-shaped row (as returned by the public discover
// API) into the venue-shaped object VenueCard expects. This adapter lets us
// keep the existing VenueCard UI while pulling from the canonical home-game
// feed. Navigation is routed to /hub/home-games/[slug].
// Build a rich stakes array from the discover API response.
// The host enters stakes as a freeform string (e.g. "NLH 1/2" or "PLO 2/5").
// We try to split it into per-game rows; if it looks like a single combined
// stake we just keep the whole string as one row. Additional game types
// (typical_buyin_min/max) also generate a formatted row.
function buildStakesArray(g) {
  const rows = [];

  // Primary stake — split on commas/semicolons if the host listed multiple
  if (g.default_stakes) {
    const parts = String(g.default_stakes).split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    parts.forEach(p => rows.push(p));
  }

  // If the host set a buyin range but no stakes string, synthesise one
  if (rows.length === 0 && (g.typical_buyin_min || g.typical_buyin_max)) {
    const gameLabel = (g.default_game_type || 'NLH').toUpperCase();
    const min = g.typical_buyin_min ? `$${g.typical_buyin_min}` : '';
    const max = g.typical_buyin_max ? `$${g.typical_buyin_max}` : '';
    const range = min && max ? `${min}-${max} Buy-In` : (min || max ? `${min || max} Buy-In` : '');
    rows.push(`${gameLabel}${range ? ' · ' + range : ''}`);
  }

  return rows;
}

// Build a games_offered chip array from the discover API response.
function buildGamesOffered(g) {
  const chips = [];
  if (g.default_game_type) {
    chips.push((g.default_game_type || '').toUpperCase());
  }
  return chips;
}

// Only a real Commander tournament can fill the tournament column. Cash
// games keep their own next-game action, even when the group has a template.
export function buildNextGameTournaments(g, now = new Date()) {
  if (!g.next_game_id || g.next_game_format !== 'tournament' || !g.next_game_date) return [];
  const today = g.next_game_zone ? isoDateInTimeZone(now, g.next_game_zone) : viewerTodayIso(now);
  // Show if scheduled within the next 7 days (not just today)
  const diffDays = daysBetweenIsoDates(today, String(g.next_game_date).slice(0, 10));
  if (diffDays === null || diffDays < 0 || diffDays > 7) return [];
  return [{
    id: g.next_game_id,
    scheduled_date: g.next_game_date,
    timezone: g.next_game_zone || null,
    tournament_name: g.next_game_title || `${(g.default_game_type || 'Poker').toUpperCase()} Game`,
    start_time: g.next_game_time || null,
    buy_in: g.next_game_buyin_min ?? null,
    game_type: (g.default_game_type || 'NLH').toUpperCase(),
    _days_away: diffDays,
    _is_today: diffDays === 0,
  }];
}

function adaptHomeGameToVenueShape(g) {
  const game = { ...g, default_game_type: g.next_game_type || g.default_game_type, default_stakes: g.next_game_stakes || g.default_stakes };
  const stakesArr = buildStakesArray(game);
  const gamesOffered = buildGamesOffered(game);
  const nextGameTournaments = buildNextGameTournaments(game);

  // Host data comes from the discover API's nested `host` object
  const host = g.host || null;

  return {
    id: g.id,
    name: g.name,
    // Tell VenueCard this is a home game (not a poker room / club / casino).
    venue_type: 'home_game',
    // UNIFICATION (audit 2026-08-14): canonical destination from the shared
    // builder, so VenueMap popups and card buttons agree with the marker.
    detailUrl: homeGameUrl(g),
    city: g.city,
    state: g.state,
    country: g.country || 'US',
    latitude: g.approximate_lat ?? g.latitude ?? null,
    longitude: g.approximate_lng ?? g.longitude ?? null,
    lat: g.approximate_lat ?? g.latitude ?? null,
    lng: g.approximate_lng ?? g.longitude ?? null,
    games_offered: gamesOffered,
    stakes_cash: stakesArr,
    about: g.description || g.tagline || '',
    description: g.description || g.tagline || '',
    tagline: g.tagline || '',
    // No hardcoded trust_score — let VenueCard show "New" for groups with no reviews.
    // Only set if the group has an explicit rating in the future.
    trust_score: g.trust_score || 0,
    is_active: true,
    is_featured: false,
    cover_photo_url: g.cover_url || null,
    profile_photo_url: g.avatar_url || null,
    logo_url: g.avatar_url || null,
    follower_count: g.saves_count || g.follower_count || 0,
    poker_tables: 1,
    // Canonical identifiers used by onNavigate — prefer slug, fall back to code.
    slug: g.slug || null,
    club_code: g.club_code || null,
    // Host info — populated from discover API's `host` join
    // discover nests host as {id, display_name, avatar_url}; the old
    // `g.host_display_name` tail read a key discover never emits.
    host_display_name: host?.display_name || null,
    host_avatar_url: host?.avatar_url || null,
    host_id: host?.id || null,
    member_count: g.member_count || 0,
    games_hosted: g.games_hosted || 0,
    ...listingFields(g),
    has_tournaments: nextGameTournaments.length > 0,
    daily_tournaments: nextGameTournaments,
  };
}

export default function PodHomeGames({
  filters, setFilters, manual, onRadius,
  venues, podHomeGames, setPodHomeGames,
  userId,
  userLocation,
  favorites, handleToggleFavorite,
  checkinCounts, reviewStatsMap,
  handleVenueNavigate
}) {
  // NOTE: no onHomeGameCreated prop — CreateHomeGame routes users through the
  // Club Commander wizard on another page (it never creates a listing
  // in-place), so there is no creation event to forward. New listings appear
  // via the discover API on the next search.
  const hgSearch = filters.hgSearch || '';
  const hgState = filters.hgState || 'all';
  const hgHasSearched = filters.hgHasSearched || false;
  const [discoverError, setDiscoverError] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [nextOffset, setNextOffset] = useState(null);
  const [discoverTotal, setDiscoverTotal] = useState(null);
  const requestRef = useRef(null);
  // The query of the current search; the directory re-asks discover with the
  // amenity and style choices added (see serverListingIds in NightDirectory).
  const [discoverQuery, setDiscoverQuery] = useState(null);
  useEffect(() => () => { requestRef.current = null; }, []);
  // Back from sign in with a game request: the search is gone, the card is not.
  const [returned] = useState(() => typeof window !== 'undefined' && !!readReturnedRequest(window.location.search));
  const noMatches = hgHasSearched && !discovering && !discoverError;

  // Only the canonical home-game feed populates this list. We no longer
  // pull from `venues.filter(v => v.venue_type === 'home_game')` — that
  // table is for commercial poker rooms and never contains home games.
  const displayGames = Array.isArray(podHomeGames) ? podHomeGames : [];

  const fetchPage = useCallback(async (request, offset) => {
    if (requestRef.current !== request || request.busy) return;
    request.busy = true;
    setDiscovering(true);
    setDiscoverError('');
    const params = new URLSearchParams(request.params);
    params.set('offset', String(offset));
    try {
      const data = await cachedFetch(`/api/public/home-games/discover?${params.toString()}`, 0, viewerHeaders());
      if (requestRef.current !== request) return;
      if (!Array.isArray(data?.groups) || data.success === false) throw new Error('Invalid discover response');
      const pagination = data.pagination;
      if (typeof pagination?.has_more !== 'boolean') throw new Error('Invalid discover pagination');
      let next = null;
      if (pagination?.has_more === true) {
        next = pagination.next_offset;
        if (!Number.isSafeInteger(next) || next <= offset || request.offsets.has(next)) {
          throw new Error('Invalid discover continuation');
        }
      } else if (pagination?.has_more != null && pagination.has_more !== false) {
        throw new Error('Invalid discover pagination');
      }
      const rows = new Map(request.rows.map(row => [String(row.id), row]));
      for (const group of data.groups) {
        if (group?.id == null || String(group.id).trim() === '') throw new Error('Missing home game identity');
        const id = String(group.id);
        if (!rows.has(id)) rows.set(id, adaptHomeGameToVenueShape(group));
      }
      request.rows = [...rows.values()];
      request.offsets.add(offset);
      request.next = next;
      setPodHomeGames(request.rows);
      setNextOffset(next);
      const total = pagination?.total ?? data.total;
      setDiscoverTotal(Number.isSafeInteger(total) && total >= request.rows.length ? total : null);
    } catch (err) {
      if (requestRef.current !== request) return;
      console.warn('[PodHomeGames] discover fetch failed:', err);
      setDiscoverError(request.rows.length
        ? 'More Home Games Are Temporarily Unavailable. Your Loaded Games Were Kept.'
        : 'Home Game Search Is Temporarily Unavailable.');
    } finally {
      if (requestRef.current === request) {
        request.busy = false;
        setDiscovering(false);
      }
    }
  }, [setPodHomeGames]);

  const handleClearSearch = useCallback(() => {
    requestRef.current = null;
    setDiscoverQuery(null);
    setDiscovering(false);
    setDiscoverError('');
    setNextOffset(null);
    setDiscoverTotal(null);
    setPodHomeGames([]);
    setFilters(prev => ({ ...prev, hgSearch: '', hgState: 'all', hgHasSearched: false, hgRadius: 150 }));
  }, [setFilters, setPodHomeGames]);

  const handleSearch = useCallback(() => {
    setFilters(prev => ({ ...prev, hgHasSearched: true }));
    const params = new URLSearchParams();
    params.set('limit', '100');
    if (hgState && hgState !== 'all') params.set('state', hgState);
    if (hgSearch && hgSearch.trim()) params.set('search', hgSearch.trim());
    // [WIRING FIX] Without lat/lng the discover endpoint takes its no-GPS branch
    // and returns the 100 largest public groups in the COUNTRY sorted by
    // member_count, with distance_miles null on every row. Sending the user's
    // coordinates switches it to the bounding-box + haversine + nearest-first
    // path, which is what "Find Home Games" is supposed to mean.
    //
    // Desktop only: discover.js applies `state` /
    // `search` AND the GPS bounding box + radius filter together (see the GEO
    // PRE-FILTER block), so attaching coordinates to an explicit "state = NY"
    // or "search = Austin" query from a user sitting in California returns zero
    // rows. This pod is documented as "Search for Home Games Near You OR Filter
    // by State" — an explicit state/search is a request to look somewhere else,
    // and it must not be silently intersected with the user's own location.
    const hasExplicitScope = (hgState && hgState !== 'all') || !!(hgSearch && hgSearch.trim());
    if ((!hasExplicitScope || manual) && userLocation?.lat != null && userLocation?.lng != null) {
      // Home Games never needs a player's exact position.
      const near = coarsePoint(userLocation);
      if (near) { params.set('lat', String(near.lat)); params.set('lng', String(near.lng)); }
      // Sparse listings use the widest PNM radius until the player chooses one.
      const parsedRadius = parseInt(manual ? filters.radius || 50 : filters.hgRadius, 10);
      params.set('radius_miles', String(!parsedRadius || isNaN(parsedRadius) ? 150 : Math.min(parsedRadius, 150)));
    }
    const request = { params: params.toString(), rows: [], offsets: new Set(), next: null, busy: false };
    requestRef.current = request;
    setDiscoverQuery(request.params);
    setPodHomeGames([]);
    setNextOffset(null);
    setDiscoverTotal(null);
    void fetchPage(request, 0);
  }, [hgSearch, hgState, filters.hgRadius, filters.radius, manual, userLocation, setFilters, setPodHomeGames, fetchPage]);

  const handleLoadMore = useCallback(() => {
    const request = requestRef.current;
    if (request && request.next != null) void fetchPage(request, request.next);
  }, [fetchPage]);

  // Unified per-card navigation must preserve the actual button destination:
  // the host conversation, follow anchor, and seat picker are separate actions.
  const navigateToHomeGame = useCallback((venue, destination) => {
    handleVenueNavigate(destination || homeGameUrl(venue), venue);
  }, [handleVenueNavigate]);

  const { controls, matches, loading, failed, reset } = useNightDirectory(podHomeGames, userId, undefined, discoverQuery);
  useEffect(() => { if (!hgHasSearched) reset(); }, [hgHasSearched]);
  const byLocation = (manual || (!hgSearch.trim() && hgState === 'all')) && userLocation?.lat != null && userLocation?.lng != null;
  return (
    <LobbyPodConsole className="pnm-lobby-pod--home-games">
      <LobbyPodControlPanel
        title="Home Game Discovery"
        description="Find A Home Game By Location, Schedule And Open Seats."
        icon="home"
      >
        <div className="pnm-lobby-pod__field-row">
          <LobbyPodField label="Home Game Search" icon="search">
            <input
              type="text"
              aria-label="Search Home Games"
              placeholder="Search Home Games..."
              value={hgSearch}
              autoComplete="off"
              onChange={(e) => setFilters(prev => ({ ...prev, hgSearch: e.target.value }))}
              spellCheck={false}
              onKeyDown={(e) => { if (e.key === 'Escape' && (hgSearch)) { e.preventDefault(); e.stopPropagation(); setFilters(prev => ({ ...prev, hgSearch: '' })); } }}
            />
          </LobbyPodField>
          <LobbyPodField label="State" icon="filter">
            <select
              aria-label="Filter Home Games By State"
              value={hgState}
              onChange={(e) => setFilters(prev => ({ ...prev, hgState: e.target.value }))}
            >
              <option value="all">All States</option>
              {PNM_US_STATE_CODES.map(st => <option key={st} value={st}>{st}</option>)}
            </select>
          </LobbyPodField>
          {byLocation && <LobbyPodField label="Distance" icon="filter">
            <select aria-label="Distance In Miles" value={manual ? filters.radius || 50 : filters.hgRadius || 150}
              onChange={e => {
                const radius = Number(e.target.value);
                if (manual) onRadius(radius);
                setFilters(prev => ({ ...prev, hgRadius:radius, ...(manual ? {radius,nmRadius:String(radius)} : {}) }));
              }}>
              {[5, 10, 25, 50, 100, 150].map(n => <option key={n} value={n}>Within {n} Miles</option>)}
            </select>
          </LobbyPodField>}
        </div>
        <div className="pnm-lobby-pod__actions">
          <LobbyPodAction variant="primary" onClick={handleSearch} disabled={discovering}>
            {discovering ? 'Searching Home Games' : 'Find Home Games'}
          </LobbyPodAction>
        </div>
      </LobbyPodControlPanel>

      <ImportedHomeGames defaultState={hgState} />
      {hgHasSearched ? (
        <>
          {controls}
          <LobbyPodResultsBar
            onClear={handleClearSearch}
            clearLabel="Clear Home Game Search"
          >
            <strong>{matches.length}</strong> Matching {matches.length === 1 ? 'Home Game' : 'Home Games'} Of {displayGames.length}
            {nextOffset != null ? ` Loaded${discoverTotal != null ? ` (${discoverTotal} Total)` : ''}. More Games Available.` : ''}
          </LobbyPodResultsBar>

          {discoverError ? (
            <LobbyPodState
              kind="error"
              title="Home Game Search Unavailable"
              action={(
                <LobbyPodAction variant="danger" onClick={nextOffset != null ? handleLoadMore : handleSearch} disabled={discovering}>
                  {discovering ? 'Retrying Search' : nextOffset != null ? 'Retry More Home Games' : 'Retry Search'}
                </LobbyPodAction>
              )}
            >
              <p>{discoverError}</p>
            </LobbyPodState>
          ) : null}

          {discovering ? (
            <LobbyPodState kind="loading" title="Searching Home Games">
              <p>Checking The Club Commander Directory For Matching Public Games.</p>
            </LobbyPodState>
          ) : null}

          {matches.length > 0 ? (
            <LobbyPodCardList>
              {matches.map(game => {
                const v = game.row;
                return (
                  <div key={v.id} className="min-w-0 space-y-2">
                    <NightBadges game={game} onCamera={url => handleVenueNavigate(url, v)} />
                <VenueCard
                  venue={v}
                  isFavorited={!!favorites['venue-' + v.id]}
                  onFavorite={(e) => { e?.stopPropagation(); handleToggleFavorite(v.id, v); }}
                  onNavigate={(destination) => navigateToHomeGame(v, destination)}
                  userLocation={userLocation}
                  checkinCount={checkinCounts[String(v.id)] || 0}
                  reviewStats={reviewStatsMap[String(v.id)]}
                />
                </div>
              ); })}
            </LobbyPodCardList>
          ) : null}

          {nextOffset != null && !discoverError ? (
            <div className="pnm-lobby-pod__actions">
              <LobbyPodAction onClick={handleLoadMore} disabled={discovering}>
                {discovering ? 'Loading More Home Games' : 'Load More Home Games'}
              </LobbyPodAction>
            </div>
          ) : null}

          {matches.length === 0 && !discovering && !discoverError && !loading && !failed ? (
            <LobbyPodState kind="empty" title="No Home Games Found">
              <p>{displayGames.length > 0 ? 'Your Filters Hide Every Loaded Game.' : 'Try Another Search Or Ask For A Game Below.'}</p>
            </LobbyPodState>
          ) : null}
        </>
      ) : (
        <LobbyPodState kind="intro" title="Find Or List Home Games">
          <p>Search For Home Games Near You Or Filter By State. Use The Search Controls Above To Get Started.</p>
        </LobbyPodState>
      )}

      {returned || (noMatches && matches.length === 0 && !loading && !failed) ? (
        <LobbyPodPanel as="div"><LookingForGame state={hgState} /></LobbyPodPanel>
      ) : null}

      <section className="pnm-lobby-pod__create-region" aria-label="List Your Home Game">
        <LobbyPodAction
          variant={filters.showCreateHomeGame ? 'primary' : 'secondary'}
          onClick={() => setFilters(prev => ({ ...prev, showCreateHomeGame: !prev.showCreateHomeGame }))}
          aria-expanded={Boolean(filters.showCreateHomeGame)}
        >
          {filters.showCreateHomeGame ? 'Hide Home Game Setup' : 'List Your Home Game'}
        </LobbyPodAction>
        {filters.showCreateHomeGame && (
          <LobbyPodPanel
            as="div"
            className="pnm-lobby-pod__create-panel"
            bodyClassName="pnm-lobby-pod__create-body"
          >
            <CreateHomeGame
              onCancel={() => setFilters(prev => ({ ...prev, showCreateHomeGame: false }))}
            />
          </LobbyPodPanel>
        )}
      </section>
    </LobbyPodConsole>
  );
}
