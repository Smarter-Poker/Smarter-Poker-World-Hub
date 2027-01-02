/**
 * Shared cash-game estimate adapter for every Poker Near Me surface.
 *
 * The live-tables API publishes observed, modeled, and catalog rows together.
 * Consumers must preserve that provenance: modeled rows are useful but are
 * never described as observations, while catalog rows keep an unknown count.
 */

import { activityRowBasis } from './dataTruth.js';
import {
  normalizeForMatch,
  normalizeVenueName,
  resolveVenueName,
} from './venueMatching.js';

export function normalizeLiveVenueName(value) {
  return normalizeForMatch(value);
}
function finiteCount(value) {
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : 0;
}

const CASH_WINDOW_MS = 3 * 60 * 60 * 1000;

function gameBasis(game) {
  const source = String(game?.source || '').trim().toLowerCase();
  const quality = String(game?.data_quality || '').trim().toLowerCase();
  if (quality === 'expired' || quality.includes('unverified')) return 'unqualified';
  if (quality.includes('catalog') || game?.observation_kind === 'catalog') return 'catalog';
  if (['pokeratlas', 'poker_atlas', 'catalog'].includes(source)) {
    // A listing never carries an observed count. It may carry an estimate made
    // from its usual games and hours, and only when the row says it is one.
    return game?.is_simulated === true && game?.observation_kind === 'estimated' ? 'estimated' : 'catalog';
  }
  // Commander is bridged after the server's scraper provenance checks. Apply
  // the same operator rules without changing the source exposed to the user.
  return activityRowBasis(source === 'commander' ? { ...game, source: 'operator' } : game);
}

function qualifyGame(game, venue, seenAt, maxAgeMs) {
  const basis = gameBasis(game);
  // A new catalog refresh or a sibling's recent table count cannot renew
  // this game's activity. Both the tables API and Commander stamp each row.
  const stamp = typeof game.scraped_at === 'string' ? Date.parse(game.scraped_at) : NaN;
  const age = seenAt - stamp;
  if (game.source === 'operator' && game.data_quality === 'operator_verified') {
    maxAgeMs = Math.min(maxAgeMs, 120000);
  }
  const stale = game.is_stale === true || venue.is_stale === true ||
    String(game.data_quality || '').trim().toLowerCase() === 'stale' ||
    !(stamp > 0 && age >= 0 && age <= maxAgeMs);
  const known = !stale && venue.live_count_known !== false && game.live_count_known !== false &&
    venue.data_mode !== 'catalog' && Number.isSafeInteger(game.tables_running) && game.tables_running >= 0;
  if (known && (basis === 'observed' || basis === 'estimated')) {
    const estimated = basis === 'estimated' || venue.is_simulated === true || venue.data_mode === 'estimated';
    if (!estimated && venue.data_mode !== 'none') return game;
    if (estimated) return { ...game, observation_kind: 'estimated', is_simulated: true,
      open_seats: null, players_seated: null };
  }
  return { ...game, live_count_known: false, tables_running: null, players_waiting: null,
    open_seats: null, players_seated: null, estimated_wait_minutes: null,
    is_stale: basis !== 'catalog' && stale };
}

export function buildLiveCashGameEntry(venue, metadata = {}, seenAt = Date.now(), maxAgeMs = CASH_WINDOW_MS) {
  const games = (Array.isArray(venue?.games) ? venue.games : [])
    .filter(game => game && typeof game === 'object')
    .map(game => qualifyGame(game, venue, seenAt, maxAgeMs));
  const activityGames = games.filter(game => game.live_count_known !== false);
  const catalogGames = games.filter(game => gameBasis(game) === 'catalog');
  const observed = activityGames.filter(game => gameBasis(game) === 'observed');
  const estimated = activityGames.filter(game => gameBasis(game) === 'estimated');
  const liveCountKnown = activityGames.length > 0;
  const calculatedWaiting = liveCountKnown && activityGames.every(game =>
    Number.isSafeInteger(game.players_waiting) && game.players_waiting >= 0)
    ? activityGames.reduce((sum, game) => sum + game.players_waiting, 0) : null;
  const observedTables = observed.reduce((sum, game) => sum + game.tables_running, 0);
  const simulatedTables = estimated.reduce((sum, game) => sum + game.tables_running, 0);
  const tablesRunning = liveCountKnown ? observedTables + simulatedTables : null;
  const dataMode = observed.length ? (estimated.length ? 'mixed' : 'live')
    : estimated.length ? 'estimated' : catalogGames.length ? 'catalog' : 'none';
  const latest = activityGames.reduce((stamp, game) => Math.max(stamp, Date.parse(game.scraped_at)), 0);

  return {
    tables_running: tablesRunning,
    tables_running_observed: observedTables,
    tables_running_simulated: simulatedTables,
    players_waiting: liveCountKnown ? calculatedWaiting : null,
    games,
    data_mode: dataMode,
    is_simulated: dataMode === 'estimated',
    is_stale: venue?.is_stale === true || (!liveCountKnown && games.some(game => game.is_stale)),
    live_count_known: liveCountKnown,
    has_catalog_data: venue?.has_catalog_data === true || catalogGames.length > 0,
    catalog_game_count: catalogGames.length,
    age_minutes: Number.isFinite(Number(venue?.age_minutes)) ? Number(venue.age_minutes) : null,
    last_updated: venue?.last_updated || null,
    last_activity_updated: latest ? new Date(latest).toISOString() : null,
    bravo_slug: venue?.bravo_slug || null,
    venue_id: venue?.venue_id ?? null,
    state: venue?.state || null,
    often_no_game: venue?.often_no_game === true,
    estimate_basis: venue?.estimate_basis || null,
    usual_tables_by_hour: Array.isArray(venue?.usual_tables_by_hour) ? venue.usual_tables_by_hour : null,
    _seen_at: seenAt,
    feed_data_mode: metadata?.data_mode || null,
  };
}

function addIndexKey(index, value, entry) {
  const key = String(value || '').trim().toLowerCase();
  if (!key) return;
  if (!Object.prototype.hasOwnProperty.call(index, key)) {
    index[key] = entry;
  } else if (index[key] !== entry) {
    // Fuzzy identity keys must fail closed. Two independently identified feed
    // venues can share a generic normalized name; silently choosing the last
    // one would attach live counts to the wrong casino card.
    index[key] = null;
  }
}

function addTaggedIndexKey(index, tag, value, entry) {
  const key = String(value || '').trim().toLowerCase();
  if (key) addIndexKey(index, `${tag}:${key}`, entry);
}

/** Build a deterministic, ambiguity-safe index of directory venue identity. */
export function buildVenueDirectoryIdentityIndex(venues) {
  const index = {};
  for (const venue of Array.isArray(venues) ? venues : []) {
    addTaggedIndexKey(index, 'id', venue?.id, venue);
    [venue?.bravo_slug, venue?.pokeratlas_slug, venue?.slug].forEach((rawSlug) => {
      const slug = String(rawSlug || '').trim().toLowerCase();
      if (!slug) return;
      addTaggedIndexKey(index, 'slug', slug, venue);
      if (slug.startsWith('pa-')) addTaggedIndexKey(index, 'slug', slug.slice(3), venue);
      else addTaggedIndexKey(index, 'slug', `pa-${slug}`, venue);
    });

    const rawName = venue?.name || venue?.venue_name;
    const canonicalName = resolveVenueName(rawName);
    addTaggedIndexKey(index, 'name', normalizeLiveVenueName(rawName), venue);
    addTaggedIndexKey(index, 'name', normalizeLiveVenueName(canonicalName), venue);
    addTaggedIndexKey(index, 'core', normalizeVenueName(canonicalName), venue);
  }
  return index;
}

/** Resolve one live/catalog feed venue to one directory venue, never a guess. */
export function findVenueDirectoryEntry(liveVenue, index) {
  if (!liveVenue || !index) return null;
  const expectedState = liveVenue.state?.trim?.().toLowerCase();
  const accepts = entry => entry && (!expectedState || !entry.state ||
    entry.state.trim().toLowerCase() === expectedState);
  if (liveVenue.venue_id != null) {
    const entry = index[`id:${String(liveVenue.venue_id).trim().toLowerCase()}`];
    return accepts(entry) ? entry : null;
  }
  const rawName = liveVenue.venue_name || liveVenue.name;
  const canonicalName = resolveVenueName(rawName);
  const slugCandidates = [
    liveVenue.bravo_slug,
    liveVenue.pokeratlas_slug,
    liveVenue.slug,
  ];
  for (const rawSlug of slugCandidates) {
    const slug = String(rawSlug || '').trim().toLowerCase();
    if (!slug) continue;
    const candidates = slug.startsWith('pa-') ? [slug, slug.slice(3)] : [slug, `pa-${slug}`];
    for (const candidate of candidates) {
      const matched = index[`slug:${candidate}`];
      if (accepts(matched)) return matched;
    }
  }

  const identityCandidates = [
    ['name', normalizeLiveVenueName(rawName)],
    ['name', normalizeLiveVenueName(canonicalName)],
    ['core', normalizeVenueName(canonicalName)],
  ];
  for (const [tag, value] of identityCandidates) {
    const matched = index[`${tag}:${String(value || '').trim().toLowerCase()}`];
    if (value && accepts(matched)) return matched;
  }
  return null;
}

export function buildLiveCashGameIndex(payload, seenAt = Date.now()) {
  const index = {};
  const metadata = payload?.metadata || {};
  for (const venue of Array.isArray(payload?.venues) ? payload.venues : []) {
    const entry = buildLiveCashGameEntry(venue, metadata, seenAt);
    const slug = String(venue?.bravo_slug || '').trim().toLowerCase();
    addTaggedIndexKey(index, 'id', entry.venue_id, entry);
    addIndexKey(index, slug, entry);
    if (slug.startsWith('pa-')) addIndexKey(index, slug.slice(3), entry);
    addIndexKey(index, normalizeLiveVenueName(venue?.venue_name), entry);
    const normalizedCore = normalizeVenueName(venue?.venue_name);
    if (normalizedCore) addIndexKey(index, `core:${normalizedCore}`, entry);
  }
  return index;
}

export function findLiveCashGameEntry(venue, index) {
  if (!venue || !index) return null;
  const candidates = [
    venue.id != null ? `id:${venue.id}` : null,
    venue.bravo_slug,
    venue.pokeratlas_slug,
    venue.slug,
    venue.pokeratlas_slug ? `pa-${venue.pokeratlas_slug}` : null,
    venue.slug ? `pa-${venue.slug}` : null,
    normalizeLiveVenueName(venue.name),
    normalizeVenueName(venue.name) ? `core:${normalizeVenueName(venue.name)}` : null,
  ];
  for (const candidate of candidates) {
    const key = String(candidate || '').trim().toLowerCase();
    const entry = key && Object.hasOwn(index,key) ? index[key] : null;
    if (!entry) continue;
    if (venue.id != null && entry.venue_id != null && String(venue.id) !== String(entry.venue_id)) continue;
    if (venue.state && entry.state && venue.state.toLowerCase() !== entry.state.toLowerCase()) continue;
    return entry;
  }
  return null;
}

export function liveCashGameEntrySignature(entry) {
  if (!entry) return 'none';
  const games = (Array.isArray(entry.games) ? entry.games : [])
    .map((game) => [
      String(game?.game || '').trim().toLowerCase(),
      gameBasis(game) === 'catalog' ? 'unknown' : finiteCount(game?.tables_running),
      game?.players_waiting ?? 'unknown',
      game?.players_seated ?? 'unknown',
      game?.open_seats ?? 'unknown',
      game?.buyin ?? '',
      game?.runs ?? '',
      game?.scraped_at ?? '',
      game?.live_count_known === false ? 'unknown' : 'known',
      gameBasis(game),
      game?.is_stale === true ? 'stale' : 'fresh',
    ].join(':'))
    .sort()
    .join(',');
  return [
    entry.last_updated || '',
    entry.often_no_game === true,
    entry.live_count_known === false ? 'unknown' : finiteCount(entry.tables_running),
    finiteCount(entry.tables_running_observed),
    finiteCount(entry.tables_running_simulated),
    finiteCount(entry.players_waiting),
    entry.data_mode || '',
    entry.live_count_known === false ? 'count-unknown' : 'count-known',
    entry.is_stale === true ? 'stale' : 'fresh',
    games,
  ].join('|');
}

export function isModeledCashGameData(liveData) {
  return liveData?.data_mode === 'estimated'
    || liveData?.is_simulated === true
    || (finiteCount(liveData?.tables_running_simulated) > 0 && finiteCount(liveData?.tables_running_observed) === 0);
}

/** Charity and travelling rooms run on event days only; their hours say so. A count is not unknown there, there is none to know. */
export function runsOnEventDays(hours) {
  return /\bevent (?:days?|weekends?|dates?)\b|\bcharity event\b|\bevents? only\b|\bvary by (?:host|event)|\(confirm host and date\)/i.test(String(hours || ''));
}

export function cashGameCountLabel(liveData, hours = '') {
  if (!liveData) return null;
  if (liveData.data_mode === 'catalog') {
    if (runsOnEventDays(hours)) return 'Runs On Event Days';
    return 'Games Listed, Ask For Tables';
  }
  // A count that is missing is not a count of zero.
  const given = liveData.tables_running ?? liveData.tables_running_total;
  if (liveData.live_count_known === false || given == null || !Number.isFinite(Number(given))) return 'Live Count Unavailable';
  const count = finiteCount(given);
  const noun = count === 1 ? 'Table' : 'Tables';
  if (count === 0 && liveData.data_mode === 'estimated') return 'Usually None At This Hour';
  if (isModeledCashGameData(liveData)) return `Approx. ${count} ${noun}`;
  if (liveData.data_mode === 'mixed') return `${count} ${noun} (Live + Estimated)`;
  if (liveData.data_mode === 'live') return `Live Now: ${count} ${noun}`;
  return `${count} ${noun}`;
}

/**
 * Age a client-side last-good venue snapshot without reviving its counts.
 * Network failures may preserve identity, game names, and last-known values,
 * but after the contract window the snapshot becomes explicitly unavailable.
 */
export function expireCachedLiveCashGameEntry(
  entry,
  seenAt = Date.now(),
  maxAgeMs = CASH_WINDOW_MS,
) {
  if (!entry || entry.data_mode === 'catalog') return entry;
  const current = buildLiveCashGameEntry(entry, { data_mode: entry.feed_data_mode }, seenAt, maxAgeMs);
  if (current.live_count_known) {
    return { ...entry, ...current, _seen_at: entry._seen_at,
      has_simulated_data: current.data_mode === 'mixed' || current.is_simulated,
      tables_running_total: current.tables_running, totalTables: current.tables_running,
      total_players_waiting: current.players_waiting, totalWait: current.players_waiting };
  }

  const games = (Array.isArray(entry.games) ? entry.games : []).map((game) => {
    if (gameBasis(game) === 'catalog') return game;
    return {
      ...game,
      last_known_tables_running: game?.last_known_tables_running ?? finiteCount(game?.tables_running),
      last_known_players_waiting: game?.last_known_players_waiting ?? finiteCount(game?.players_waiting),
      tables_running: 0,
      players_waiting: null,
      players_seated: null,
      open_seats: null,
      estimated_wait_minutes: null,
      live_count_known: false,
      is_stale: true,
    };
  });
  const hasCatalogData = entry.has_catalog_data === true
    || games.some((game) => gameBasis(game) === 'catalog');

  return {
    ...entry,
    games,
    last_known_data_mode: entry.data_mode || null,
    tables_running_last_known: entry.tables_running_last_known
      ?? (entry.tables_running_total ?? entry.totalTables ?? null),
    players_waiting_last_known: entry.players_waiting_last_known
      ?? (entry.total_players_waiting ?? entry.totalWait ?? null),
    tables_running_observed: 0,
    tables_running_simulated: 0,
    tables_running_total: null,
    tables_running: null,
    players_waiting: null,
    totalTables: null,
    totalWait: null,
    live_count_known: false,
    is_stale: true,
    has_stale_activity: true,
    is_simulated: false,
    has_simulated_data: false,
    data_mode: hasCatalogData ? 'catalog' : 'none',
  };
}

export function expireCachedLiveCashGameMap(entries, seenAt, maxAgeMs) {
  return Object.fromEntries(Object.entries(entries || {}).map(([key, entry]) => [
    key,
    expireCachedLiveCashGameEntry(entry, seenAt, maxAgeMs),
  ]));
}
