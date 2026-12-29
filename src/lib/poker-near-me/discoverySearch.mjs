/**
 * Poker Near Me discovery search: the pure rules behind game, stakes, buy-in
 * and date search, zero-result demand records, the city trip planner and the
 * "next step" links shown when a search or panel comes up empty.
 *
 * Everything here reads real published fields:
 *   - cash games: the live-tables catalog rows (`games[].game`, with the
 *     observed/catalog provenance kept by liveCashGameData.js);
 *   - daily tournaments: `buy_in`, `game_type`, `event_date`, `start_time`;
 *   - series: `start_date` / `end_date`.
 * A row without the field a filter needs is UNKNOWN, never a match and never
 * silently dropped from the count: callers report unknowns separately.
 *
 * Pure: no imports, no IO. Safe for the client bundle, API routes and tests.
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value) {
  const m = ISO.exec(String(value || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function addDaysIso(iso, days) {
  const m = ISO.exec(iso);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days));
  return d.toISOString().slice(0, 10);
}

function weekdayIso(iso) {
  const m = ISO.exec(iso);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
}

/* ─── Buy-in bounds ─────────────────────────────────────────────────────── */

const MONEY = String.raw`\$?\s*(\d{1,6}(?:,\d{3})*(?:\.\d+)?)\s*(k)?`;
function money(value, k) {
  const n = Number(String(value).replace(/,/g, '')) * (k ? 1000 : 1);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * "under $100", "below 100", "less than $100", "$100 or less", "max $100",
 * "over $500", "above $500", "at least $500", "$500+", "$100-$300",
 * "$100 to $300", "between $100 and $300".
 * Returns { minBuyIn, maxBuyIn, matched } or null. Stakes ("2/5") never match.
 */
export function parseBuyInBounds(raw) {
  const q = String(raw || '').toLowerCase()
    .replace(/(?:\b(?:at least|over|above|under|below|min(?:imum)?|max(?:imum)?)\s+)?\$\s*\d[\d,.]*\s*[km]?\+?\s*(?:gtd|guarantee(?:d)?)\b/g, ' ');
  if (!q.trim()) return null;
  let m = q.match(new RegExp(String.raw`\bbetween\s+${MONEY}\s+and\s+${MONEY}`));
  if (!m) m = q.match(new RegExp(String.raw`(?:^|\s)\$\s*(\d{1,6}(?:,\d{3})*)\s*(k)?\s*(?:-|to)\s*\$?\s*(\d{1,6}(?:,\d{3})*)\s*(k)?\b`));
  if (m) {
    const a = money(m[1], m[2]);
    const b = money(m[3], m[4]);
    if (a != null && b != null && b >= a) return { minBuyIn: a, maxBuyIn: b, matched: m[0].trim() };
  }
  m = q.match(new RegExp(String.raw`\b(?:under|below|less\s+than|max(?:imum)?|up\s+to|cheaper\s+than)\s+${MONEY}`));
  if (m) {
    const v = money(m[1], m[2]);
    if (v != null && v > 0) return { minBuyIn: null, maxBuyIn: v, matched: m[0].trim() };
  }
  m = q.match(new RegExp(String.raw`(?:^|\s)\$\s*(\d{1,6}(?:,\d{3})*)\s*(k)?\s+or\s+(less|under|more|over)\b`));
  if (m) {
    const v = money(m[1], m[2]);
    if (v != null) return /less|under/.test(m[3])
      ? { minBuyIn: null, maxBuyIn: v, matched: m[0].trim() }
      : { minBuyIn: v, maxBuyIn: null, matched: m[0].trim() };
  }
  m = q.match(new RegExp(String.raw`\b(?:over|above|more\s+than|at\s+least|min(?:imum)?)\s+${MONEY}`));
  if (m) {
    const v = money(m[1], m[2]);
    if (v != null) return { minBuyIn: v, maxBuyIn: null, matched: m[0].trim() };
  }
  m = q.match(/(?:^|\s)\$\s*(\d{1,6}(?:,\d{3})*)\s*(k)?\s*\+/);
  if (m && !/\b(?:gtd|guaranteed|guarantee)\s*$/i.test(q.slice(0, m.index))) {
    const v = money(m[1], m[2]);
    if (v != null) return { minBuyIn: v, maxBuyIn: null, matched: m[0].trim() };
  }
  const exact = q.match(/(?:^|\s)\$\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k)?\s+(?:buy[- ]?in|tournaments?|tourneys?|mtt)\b/);
  if (exact && !/\b(?:gtd|guarantee(?:d)?)\s*$/.test(q.slice(0, exact.index))) {
    const amount = money(exact[1], exact[2]);
    if (amount > 0) return { minBuyIn: amount, maxBuyIn: amount, matched: exact[0].trim() };
  }
  return null;
}

// Keep the literal parsed endpoints for the API and distinguish strict wording
// from inclusive controls when filtering the returned records.
const exclusiveMaximum = text => /^(?:under|below|less\s+than|cheaper\s+than)\b/i.test(text);
const exclusiveMinimum = text => /^(?:over|above|more\s+than)\b/i.test(text);

export function buyInLabel(bounds) {
  if (!bounds) return '';
  const fmt = (n) => '$' + Number(n).toLocaleString('en-US');
  if (bounds.minBuyIn != null && bounds.maxBuyIn === bounds.minBuyIn) return 'Buy-In ' + fmt(bounds.minBuyIn);
  if (bounds.maxBuyIn != null && exclusiveMaximum(bounds.matched)) return 'Buy-In Under ' + fmt(bounds.maxBuyIn);
  if (bounds.minBuyIn != null && exclusiveMinimum(bounds.matched)) return 'Buy-In Over ' + fmt(bounds.minBuyIn);
  if (bounds.minBuyIn != null && bounds.maxBuyIn != null) return `Buy-In ${fmt(bounds.minBuyIn)} To ${fmt(bounds.maxBuyIn)}`;
  if (bounds.maxBuyIn != null) return `Buy-In Up To ${fmt(bounds.maxBuyIn)}`;
  return `Buy-In ${fmt(bounds.minBuyIn)} Or More`;
}

/* ─── Date windows ──────────────────────────────────────────────────────── */

const WEEKDAY_INDEX = Object.freeze({
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
});

/**
 * Calendar dates a time window covers, from the viewer's own today.
 * Daily tournament reads are per date, so a window is capped at `max` dates.
 */
export function datesForTimeWindow(timeWindow, todayIso, max = 7) {
  if (!isIsoDate(todayIso)) return [];
  const dow = weekdayIso(todayIso);
  const key = String(timeWindow || '').toLowerCase();
  let start = todayIso;
  let count = 1;
  switch (key) {
    case 'today': break;
    case 'tomorrow': start = addDaysIso(todayIso, 1); break;
    case 'this_week': count = 7 - dow; break;
    case 'next_week': start = addDaysIso(todayIso, 7 - dow); count = 7; break;
    case 'weekend':
    case 'this_weekend':
      // Friday, Saturday and Sunday. On a weekend day the rest of it.
      if (dow === 0) count = 1;
      else if (dow === 6) count = 2;
      else if (dow === 5) count = 3;
      else { start = addDaysIso(todayIso, 5 - dow); count = 3; }
      break;
    default:
      if (Object.prototype.hasOwnProperty.call(WEEKDAY_INDEX, key)) {
        const delta = (WEEKDAY_INDEX[key] - dow + 7) % 7;
        start = addDaysIso(todayIso, delta);
        count = 1;
        break;
      }
      return [];
  }
  const out = [];
  for (let i = 0; i < Math.min(count, max); i++) out.push(addDaysIso(start, i));
  return out;
}

/** Inclusive list of dates between two ISO dates, or null when out of bounds. */
export function datesBetween(startIso, endIso, max = 14) {
  if (!isIsoDate(startIso) || !isIsoDate(endIso) || endIso < startIso) return null;
  const out = [];
  for (let d = startIso; d <= endIso; d = addDaysIso(d, 1)) {
    out.push(d);
    if (out.length > max) return null;
  }
  return out;
}

/* ─── Daily tournaments ─────────────────────────────────────────────────── */

/** /api/poker/daily-tournaments returns flat `tournaments` (or legacy `byTimeSlot`). */
export function flattenDailyTournamentPayload(payload) {
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.tournaments)) return payload.tournaments;
  const slots = payload?.byTimeSlot;
  if (!slots || typeof slots !== 'object') return [];
  const seen = new Set();
  const rows = [];
  for (const slot of ['morning', 'afternoon', 'evening', 'tbd', ...Object.keys(slots)]) {
    for (const row of Array.isArray(slots[slot]) ? slots[slot] : []) {
      const key = row?.id ?? JSON.stringify(row);
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(row);
    }
  }
  return rows;
}

const TOURNAMENT_GAME_PATTERNS = {
  NLH: /\b(?:hold\s*'?\s*em|nlhe?|nl|no[\s-]?limit)\b/i,
  PLO: /\b(?:omaha|plo[4568]?)\b/i,
  Mixed: /mixed|horse|h\.o\.r\.s\.e|stud|dealer/i,
};

/**
 * Apply buy-in / game / venue scope to daily tournament rows.
 * Rows with no published buy-in (or game) under an active filter are counted
 * in `unknown`, never returned as matches.
 */
export function filterDailyTournamentRows(rows, { minBuyIn = null, maxBuyIn = null, matched = null, dates = null, afterMinutes = null, minGuaranteed = null, gameType = null, venueIds = null, city = null } = {}) {
  const matches = [];
  let unknown = 0;
  const pattern = TOURNAMENT_GAME_PATTERNS[gameType] || null;
  const cityKey = city ? String(city).trim().toLowerCase() : null;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row) continue;
    if (venueIds && !venueIds.has(String(row.venue_id))) continue;
    if (dates && !dates.includes(row.event_date)) continue;
    if (afterMinutes != null) {
      const start = minutesOfDay(row.start_time);
      if (start >= 1440) { unknown += 1; continue; }
      if (start <= afterMinutes) continue;
    }
    if (cityKey && String(row.city || '').trim().toLowerCase() !== cityKey) continue;
    const needsBuyIn = minBuyIn != null || maxBuyIn != null;
    const buyIn = row.buy_in == null || row.buy_in === '' ? null : Number(row.buy_in);
    if (needsBuyIn && !(Number.isFinite(buyIn) && buyIn > 0)) { unknown += 1; continue; }
    if (minBuyIn != null && (buyIn < minBuyIn || (buyIn === minBuyIn && exclusiveMinimum(matched)))) continue;
    if (maxBuyIn != null && (buyIn > maxBuyIn || (buyIn === maxBuyIn && exclusiveMaximum(matched)))) continue;
    if (minGuaranteed != null && Number(minGuaranteed) > 0) {
      const gtd = row.guaranteed == null || row.guaranteed === '' ? null : Number(row.guaranteed);
      if (!(Number.isFinite(gtd) && gtd > 0)) { unknown += 1; continue; }
      if (gtd < Number(minGuaranteed)) continue;
    }
    if (pattern) {
      const text = `${row.game_type || ''} ${row.tournament_name || ''}`;
      if (!String(row.game_type || '').trim() && !pattern.test(text)) { unknown += 1; continue; }
      // A game field such as PLO outranks incidental text in the title.
      const evidence = Object.values(TOURNAMENT_GAME_PATTERNS).some(p => p.test(row.game_type || ''))
        ? row.game_type : text;
      if (!pattern.test(evidence) || !matchesCanonicalGameFilter(evidence, { family: gameType })) continue;
    }
    matches.push(row);
  }
  matches.sort((a, b) => String(a.event_date || '').localeCompare(String(b.event_date || ''))
    || minutesOfDay(a.start_time) - minutesOfDay(b.start_time)
    || String(a.venue_name || '').localeCompare(String(b.venue_name || '')));
  return { matches, unknown };
}

/** "7:00PM" / "19:00" / "7 PM" -> minutes after midnight; unknown sorts last. */
export function minutesOfDay(value) {
  const m = String(value || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m?\.?$/i)
    || String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?::[0-5]\d)?()$/);
  if (!m) return 24 * 60;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (min > 59 || (m[3] ? h < 1 || h > 12 : h > 23)) return 1440;
  if (m[3]) {
    const pm = m[3].toLowerCase() === 'p';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  return h * 60 + min;
}

import { parseCanonicalCashGame, matchesCanonicalGameFilter } from './gameTaxonomy.mjs';

/* ─── Cash games from the live-tables catalog ───────────────────────────── */

const CASH_GAME_PATTERNS = {
  NLH: /\b(?:hold\s*'?\s*em|nlhe?|nl|no[\s-]?limit)\b/i,
  PLO: /omaha|plo/i,
  Mixed: /mixed|horse|stud|dealer/i,
};

/** Parse "2/5 No Limit Holdem" or "2-5 NL" -> [2, 5]. */
export function stakesOfGame(name) {
  const parsed = parseCanonicalCashGame(name);
  if (parsed.smallBlind != null && parsed.bigBlind != null) {
    return [parsed.smallBlind, parsed.bigBlind];
  }
  const m = String(name || '').match(/\$?(\d+(?:\.\d+)?)\s*\/\s*\$?(\d+(?:\.\d+)?)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function confirmedTables(game) {
  if (game.observation_kind !== 'observed' || game.live_count_known === false
    || game.is_simulated || game.is_stale || game.data_quality === 'modeled_estimate'
    || /^(?:catalog|pokeratlas)$/i.test(game.source || '')) return 0;
  return Number.isSafeInteger(game.tables_running) && game.tables_running > 0 ? game.tables_running : 0;
}

/**
 * Games on one live-tables entry (liveCashGameData.buildLiveCashGameEntry)
 * that match the requested stakes and game. `catalog` rows are listed games
 * with an unknown table count; `observed` rows carry a real count.
 */
export function matchingCashGames(entry, { stakes = null, gameType = null, liveOnly = false } = {}) {
  if (entry?.is_stale || (liveOnly && entry?.live_count_known === false)) return [];
  const games = Array.isArray(entry?.games) ? entry.games : [];
  const pattern = CASH_GAME_PATTERNS[gameType] || null;
  return games.filter((g) => {
    if (!g || g.is_simulated || g.is_stale || g.data_quality === 'modeled_estimate'
      || /^(estimated|modeled|modelled|simulated)$/i.test(g.observation_kind || '')
      || (liveOnly && !confirmedTables(g))) return false;
    const name = String(g.game || '');
    if (gameType && gameType !== 'all') {
      const patternMatched = pattern ? pattern.test(name) : false;
      const canonicalMatched = matchesCanonicalGameFilter(g.canonical || name, { family: gameType });
      if (!canonicalMatched || (!patternMatched && !g.canonical?.family)) return false;
    }
    if (stakes) {
      const s = stakesOfGame(name);
      if (!s || s[0] !== stakes[0] || s[1] !== stakes[1]) return false;
    }
    return true;
  });
}

export function cashGameEvidenceLabel(games) {
  const list = Array.isArray(games) ? games : [];
  if (!list.length) return '';
  const running = list.reduce((sum, g) => sum + confirmedTables(g), 0);
  const names = [...new Set(list.map((g) => String(g.game || '').trim()).filter(Boolean))].slice(0, 2).join(', ');
  if (running > 0) return `${names}: ${running} ${running === 1 ? 'Table' : 'Tables'} Reported`;
  return `${names}: Listed, Live Count Unknown`;
}

/* ─── Series overlap ────────────────────────────────────────────────────── */

export function seriesOverlapsRange(series, startIso, endIso) {
  const start = String(series?.start_date || '').slice(0, 10);
  if (!isIsoDate(start)) return false;
  const endRaw = String(series?.end_date || '').slice(0, 10);
  const end = isIsoDate(endRaw) ? endRaw : start;
  return start <= endIso && end >= startIso;
}

/* ─── Zero-result search records ────────────────────────────────────────── */

export const SEARCH_GAP_SURFACES = Object.freeze(['global-search', 'daily-schedule', 'trip-planner']);
const GAP_FILTER_KEYS = ['type', 'game', 'stakes', 'date', 'minBuyIn', 'maxBuyIn'];

/**
 * The only shape a zero-result search is ever stored in. Coarse place only
 * (city and two-letter state); coordinates, user ids and free-form keys are
 * dropped here, and again by the database function.
 */
export function normalizeSearchGap(input) {
  const src = input && typeof input === 'object' ? input : {};
  const query = String(src.query || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[-+]?\d{1,3}\.\d{3,}/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/(^|\s)[,.;:]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const filters = {};
  const rawFilters = src.filters && typeof src.filters === 'object' ? src.filters : {};
  for (const key of GAP_FILTER_KEYS) {
    const value = rawFilters[key];
    if (value == null || value === '' || value === false) continue;
    const text = String(value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
    if (text) filters[key] = text;
  }
  const state = String(src.state || '').trim().toUpperCase();
  const city = String(src.city || '').replace(/[^A-Za-z .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const surface = SEARCH_GAP_SURFACES.includes(src.surface) ? src.surface : null;
  if (!surface || (!query && !Object.keys(filters).length)) return null;
  return { query, filters, city, state: /^[A-Z]{2}$/.test(state) ? state : '', surface };
}

/** Split "Las Vegas, NV" into a coarse city/state pair. */
export function splitPlaceLabel(label) {
  const m = String(label || '').match(/^\s*([A-Za-z .'-]{2,80}?)\s*,\s*([A-Za-z]{2})\b/);
  return m ? { city: m[1].trim(), state: m[2].toUpperCase() } : { city: '', state: '' };
}

/* ─── City trip planner ─────────────────────────────────────────────────── */

export const CITY_TRIP_MAX_DAYS = 14;

/** Validate a city trip request. Returns { city, state, dates } or { error }. */
export function validateCityTrip({ place, start, end } = {}) {
  const { city, state } = splitPlaceLabel(place);
  if (!city || !state) return { error: 'Enter A City And State, For Example Las Vegas, NV' };
  if (!isIsoDate(start) || !isIsoDate(end)) return { error: 'Choose A Start And End Date' };
  if (end < start) return { error: 'The End Date Must Be On Or After The Start Date' };
  const dates = datesBetween(start, end, CITY_TRIP_MAX_DAYS);
  if (!dates) return { error: `Plan Up To ${CITY_TRIP_MAX_DAYS} Days At A Time` };
  return { city, state, dates };
}

/** Public share link: destination and dates only, never an origin or account. */
export function buildCityTripShareUrl({ city, state, start, end }) {
  const params = new URLSearchParams({ tripCity: `${city}, ${state}`, tripStart: start, tripEnd: end });
  return `/hub/poker-near-me/roadtrip?${params}`;
}

export function readCityTripQuery(query) {
  const one = (v) => (Array.isArray(v) ? v[0] : v);
  const place = String(one(query?.tripCity) || '').slice(0, 100);
  const start = String(one(query?.tripStart) || '');
  const end = String(one(query?.tripEnd) || '');
  return place && start && end ? { place, start, end } : null;
}

/* ─── Dead ends become next steps ───────────────────────────────────────── */

/** Existing destinations only; each is a real page, never a redirect. */
export const NEXT_STEP_ROUTES = Object.freeze({
  clubArena: '/hub/club-arena',
  trainingCash: '/hub/training/category/cash',
  trainingTournaments: '/hub/training/category/mtt',
  bankroll: '/hub/bankroll-manager',
});

/**
 * Links offered where Poker Near Me has nothing nearby. `kind` is the game the
 * player was looking for: 'cash' or 'tournament'.
 */
export function nextStepLinks({ kind = 'cash', context = 'empty' } = {}) {
  const training = kind === 'tournament'
    ? { href: NEXT_STEP_ROUTES.trainingTournaments, label: 'Train Tournament Spots' }
    : { href: NEXT_STEP_ROUTES.trainingCash, label: 'Train Cash Game Spots' };
  const links = [];
  if (context === 'empty') links.push({ href: NEXT_STEP_ROUTES.clubArena, label: kind === 'tournament' ? 'Play A Club Arena Tournament' : 'Sit At A Club Arena Table' });
  links.push(training);
  links.push({ href: NEXT_STEP_ROUTES.bankroll, label: context === 'trip' ? 'Set A Trip Bankroll' : 'Track Your Bankroll' });
  return links;
}

/** The game a room is best known for, from its published games and schedule. */
export function typicalGameKind({ cashGames = 0, tournaments = 0 } = {}) {
  return tournaments > cashGames ? 'tournament' : 'cash';
}
