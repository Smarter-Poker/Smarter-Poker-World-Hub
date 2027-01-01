// Local Home Games interest: what a "Looking For A Game" request says, when two
// requests are the same, and what the public may learn about them.
//
// The card (LookingForGame.jsx), the host desk (GameNightPowerPack.jsx), the
// setup wizard and /api/public/home-games/interest all read this file, so a
// request is spelled one way everywhere. The public only ever sees a group of
// INTEREST_MIN_PLAYERS or more different players. A smaller group is never
// returned, counted or hinted at, and no note or player id leaves the server.
import { US_STATES_BY_CODE, stateSlugToCode } from './locationUtils.js';
import { tripStakeKey } from './travelSearch.mjs';

export const INTEREST_MIN_PLAYERS = 3;
export const INTEREST_DAYS = 30;
const GROUP_LIMIT = 10;
const PAGE = 1000;
const MAX_PAGES = 10;

export const ANY_STAKES = 'Any Stakes';
export const ANY_DAY = 'Any Day';
/** Each game a request can name: the stored value, its label, how a sentence says it, the setup wizard's value. */
export const REQUEST_GAMES = Object.freeze([
  { value: 'NLH', label: "No Limit Hold'em", phrase: 'NLH', wizard: 'nlhe' },
  { value: 'PLO', label: 'Pot Limit Omaha', phrase: 'PLO', wizard: 'plo' },
  { value: 'PLO5', label: 'Five Card Omaha', phrase: 'PLO5', wizard: 'plo5' },
  { value: 'PLO6', label: 'Six Card Omaha', phrase: 'PLO6', wizard: 'plo6' },
  { value: 'Mixed', label: 'Mixed Games', phrase: 'Mixed Games', wizard: 'mixed' },
  { value: 'Tournament', label: 'Tournament', phrase: 'Tournaments', wizard: 'tournament' },
]);
export const REQUEST_STAKES = Object.freeze([ANY_STAKES, '$0.25/$0.50', '$0.50/$1', '$1/$2', '$1/$3', '$2/$5', '$5/$10']);
export const REQUEST_DAYS = Object.freeze([ANY_DAY, 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
export const REQUEST_DEFAULTS = Object.freeze({ city: '', state: '', game_type: 'NLH', stakes: '$1/$2', preferred_day: 'Friday' });

const text = value => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

/** Letters only, so an address, a ZIP code or a note can never pass as a city. */
export function cleanCity(value) {
  const city = text(value).replace(/’/g, "'");
  return /^\p{L}[\p{L} .'-]{0,59}$/u.test(city) && !/^local area$/i.test(city) ? city : '';
}
const cityKey = value => cleanCity(value).toLowerCase().replace(/[.']/g, '').replace(/-/g, ' ').replace(/^st /, 'saint ');
/** A city as written, in title case when it was typed all in one case. */
export const cityLabel = value => (value === value.toLowerCase() || value === value.toUpperCase()
  ? value.toLowerCase().replace(/(^|[ '-])\p{L}/gu, c => c.toUpperCase()) : value);

function gameValue(value) {
  const key = text(value).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (/^(nlhe?|nolimit|nolimitholdem|holdem|texasholdem)$/.test(key)) return 'NLH';
  if (/^(plo4?|omaha|potlimitomaha)$/.test(key)) return 'PLO';
  if (/^(plo5|fivecardomaha|5cardomaha)$/.test(key)) return 'PLO5';
  if (/^(plo6|sixcardomaha|6cardomaha)$/.test(key)) return 'PLO6';
  if (/^mixed(games?)?$/.test(key)) return 'Mixed';
  if (/^(tournaments?|tourneys?|mtt)$/.test(key)) return 'Tournament';
  return '';
}
function stakesValue(value) {
  const raw = text(value);
  if (!raw || /^any( stakes)?$/i.test(raw)) return ANY_STAKES;
  const pair = tripStakeKey(raw);
  return pair && '$' + pair.split('/').map(n => (Number.isInteger(+n) ? n : Number(n).toFixed(2))).join('/$');
}
function dayValue(value) {
  const raw = text(value);
  if (!raw || /^any( day)?$/i.test(raw)) return ANY_DAY;
  return REQUEST_DAYS.find(day => new RegExp('^' + day.slice(0, 3) + '(' + day.slice(3) + 's?)?$', 'i').test(raw)) || '';
}

/** A request in its one spelling, or null when any part of it is not usable. */
export function normalizeRequest(row) {
  const request = {
    city: cityLabel(cleanCity(row?.city)), state: stateSlugToCode(text(row?.state)) || '',
    game_type: gameValue(row?.game_type), stakes: stakesValue(row?.stakes), preferred_day: dayValue(row?.preferred_day),
  };
  return Object.values(request).every(Boolean) ? request : null;
}
const requestKey = request => [cityKey(request.city), request.state, request.game_type, request.stakes, request.preferred_day].join('|');

export function sameRequest(a, b) {
  const one = normalizeRequest(a);
  const two = normalizeRequest(b);
  return !!one && !!two && requestKey(one) === requestKey(two);
}

/** "Austin, TX" as a city and a state, each blank when it is not known. */
export function readArea(label) {
  const [city, state, ...rest] = String(label || '').split(',');
  const code = rest.length ? '' : stateSlugToCode(text(state)) || '';
  return { city: code ? cleanCity(city) : '', state: code };
}

/** Groups of enough different players, largest first. Everything else is dropped here. */
export function aggregateInterest(rows, { city = '' } = {}) {
  const only = cityKey(city);
  const groups = new Map();
  for (const row of rows || []) {
    const request = row?.user_id && normalizeRequest(row);
    if (!request || (only && cityKey(request.city) !== only)) continue;
    const key = requestKey(request);
    if (!groups.has(key)) groups.set(key, { ...request, players: new Set() });
    groups.get(key).players.add(row.user_id);
  }
  return [...groups.values()].filter(group => group.players.size >= INTEREST_MIN_PLAYERS)
    .map(group => ({ ...group, players: group.players.size }))
    .sort((a, b) => b.players - a.players || interestPhrase(a).localeCompare(interestPhrase(b)))
    .slice(0, GROUP_LIMIT);
}

/**
 * How many different players near one city are looking for any game: 0 unless it
 * is enough of them. When the groups above are shown beside it, a remainder of
 * one or two players could be worked out by subtraction, so it is left off.
 */
export function countPlayers(rows, city) {
  const only = cityKey(city);
  const groups = new Map();
  for (const row of only ? rows || [] : []) {
    const request = row?.user_id && normalizeRequest(row);
    if (!request || cityKey(request.city) !== only) continue;
    const key = requestKey(request);
    groups.set(key, (groups.get(key) || new Set()).add(row.user_id));
  }
  const everyone = new Set([...groups.values()].flatMap(players => [...players]));
  const shown = new Set([...groups.values()].filter(players => players.size >= INTEREST_MIN_PLAYERS).flatMap(players => [...players]));
  const others = everyone.size - shown.size;
  const count = others && others < INTEREST_MIN_PLAYERS ? shown.size : everyone.size;
  return count >= INTEREST_MIN_PLAYERS ? count : 0;
}

/** Open requests of the last 30 days, in one state or everywhere. A failed or incomplete read throws: it is never "no interest". */
async function readRequests(db, now, state = '') {
  const name = US_STATES_BY_CODE[state];
  const since = new Date(now - INTEREST_DAYS * 86400000).toISOString();
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let query = db.from('commander_home_local_requests')
      .select('user_id, city, state, game_type, stakes, preferred_day')
      .eq('status', 'open').gte('created_at', since);
    // in-list: one state's four spellings
    if (state) query = query.in('state', [state, state.toLowerCase(), name, name.toLowerCase()]);
    const { data, error } = await query
      .order('created_at', { ascending: false }).order('id')
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Local Interest Read Failed');
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
  throw new Error('Local Interest Read Incomplete');
}

/** One state's groups of enough players, and with a city how many players in all, for the public. */
export async function readLocalInterest(db, { state, city = '' }, now = Date.now()) {
  const rows = await readRequests(db, now, state);
  return { groups: aggregateInterest(rows, { city }), players: countPlayers(rows, city) };
}

/**
 * Who wants which game where, whatever the stakes and day, for
 * hg_send_demand_alerts. The player ids go to the database only, which leaves
 * the host out of their own demand and counts again. Never send this to a page.
 */
export async function readDemand(db, now = Date.now()) {
  const groups = new Map();
  for (const row of await readRequests(db, now)) {
    const request = row?.user_id && normalizeRequest(row);
    if (!request) continue;
    const key = cityKey(request.city);
    const id = [request.state, key, request.game_type].join('|');
    if (!groups.has(id)) groups.set(id, { city: request.city, key, states: [request.state, US_STATES_BY_CODE[request.state]], game: request.game_type,
      label: REQUEST_GAMES.find(item => item.value === request.game_type).phrase, players: new Set() });
    groups.get(id).players.add(row.user_id);
  }
  return [...groups.values()].filter(group => group.players.size >= INTEREST_MIN_PLAYERS)
    .sort((a, b) => b.players.size - a.players.size).slice(0, 200)
    .map(group => ({ ...group, players: [...group.players] }));
}

/** The one client read of the public endpoint. Throws unless the server confirmed an answer. */
async function readInterest({ state, city = '' }, options = {}) {
  const params = new URLSearchParams({ state });
  if (city) params.set('city', city);
  const reply = await fetch('/api/public/home-games/interest?' + params, options);
  const body = await reply.json();
  if (!reply.ok || body?.success !== true || !Array.isArray(body.groups)) throw new Error('Local Interest Unavailable');
  return body;
}
export const fetchInterest = async (area, options) => (await readInterest(area, options)).groups;
/** Players near one city looking for a game: 0 unless there are enough to say so. */
export async function fetchPlayerCount(area, options) {
  const { players } = await readInterest(area, options);
  return Number.isInteger(players) && players >= INTEREST_MIN_PLAYERS ? players : 0;
}

/** "5 Players Near Austin Want $1/$2 NLH On Fridays" */
export function interestPhrase(group) {
  const game = REQUEST_GAMES.find(item => item.value === group.game_type)?.phrase || group.game_type;
  const want = group.stakes === ANY_STAKES ? game + ' At Any Stakes' : group.stakes + ' ' + game;
  return `${group.players} Players Near ${group.city} Want ${want} On ${group.preferred_day === ANY_DAY ? ANY_DAY : group.preferred_day + 's'}`;
}

const FIELDS = ['city', 'state', 'game_type', 'stakes', 'preferred_day'];
const PREFIX = 'lfg_';

/** The same page with the choices kept, for the trip through sign in. */
export function requestReturnPath({ pathname, search }, form) {
  const params = new URLSearchParams(search);
  for (const field of FIELDS) {
    if (form[field]) params.set(PREFIX + field, form[field]);
    else params.delete(PREFIX + field);
  }
  return pathname + '?' + params;
}
/** The choices a page address carries, each checked, or null when it carries none. */
export function readReturnedRequest(search) {
  const params = new URLSearchParams(search);
  if (!FIELDS.some(field => params.has(PREFIX + field))) return null;
  return readChoices(field => params.get(PREFIX + field));
}
function readChoices(get) {
  const stakes = stakesValue(get('stakes'));
  return {
    city: cleanCity(get('city')), state: stateSlugToCode(text(get('state'))) || '',
    game_type: gameValue(get('game_type')) || REQUEST_DEFAULTS.game_type,
    stakes: REQUEST_STAKES.includes(stakes) ? stakes : REQUEST_DEFAULTS.stakes,
    preferred_day: dayValue(get('preferred_day')) || REQUEST_DEFAULTS.preferred_day,
  };
}

/** The setup wizard, opened with what local players asked for. */
export function hostInterestHref(group) {
  return '/hub/commander/home-games/create?' + new URLSearchParams({ from: 'local_interest', ...Object.fromEntries(FIELDS.map(field => [field, group[field]])) });
}
const OWN = Object.freeze({ min_buyin: 'buyin_min', max_buyin: 'buyin_max', max_players: 'max_players' });
/** The setup wizard, opened with what a player usually plays (hg_host_invite). Never whose game it was. */
export function hostOwnHref(invite) {
  const params = new URLSearchParams({ from: 'my_games' });
  for (const field of ['game_type', 'stakes', ...Object.values(OWN)]) if (invite?.[field] != null) params.set(field, invite[field]);
  return '/hub/commander/home-games/create?' + params;
}
function ownPrefill(params, stakesOptions) {
  const game = REQUEST_GAMES.find(item => item.value === gameValue(params.get('game_type')));
  const stakes = stakesValue(params.get('stakes'));
  const numbers = {};
  for (const [field, name] of Object.entries(OWN)) {
    const n = /^\d{1,7}$/.test(params.get(name) || '') ? Number(params.get(name)) : null;
    if (n !== null && (field !== 'max_players' || (n >= 2 && n <= 100))) numbers[field] = n;
  }
  if (!(numbers.max_buyin >= numbers.min_buyin)) { delete numbers.min_buyin; delete numbers.max_buyin; }
  const fields = { ...(game ? { game_type: game.wizard } : {}), ...(!stakes || stakes === ANY_STAKES ? {} : stakesOptions.includes(stakes)
    ? { stakes } : { stakes: 'Custom', custom_stakes: stakes }), ...numbers };
  return Object.keys(fields).length ? fields : null;
}
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
/** What a claimed public listing already says: its name, town, nights and start time. */
function listingPrefill(params) {
  const name = (params.get('name') || '').trim();
  const city = (params.get('city') || '').trim();
  const state = params.get('state') || '';
  const days = (params.get('days') || '').split('.').filter(day => WEEK.includes(day));
  const [, hour, minute] = /^([01]\d|2[0-3])\.([0-5]\d)$/.exec(params.get('time') || '') || [];
  if (name.length < 3 || name.length > 80 || !/^[\p{L}][\p{L} .’'-]{0,59}$/u.test(city) || !/^[A-Z]{2}$/.test(state) || /[<>@]|https?:/i.test(name)) return null;
  return { name, city, state, ...(days.length && { recurring: true, schedule_days: [...new Set(days)] }), ...(hour && { start_time: hour + ':' + minute }) };
}
/** The wizard fields such a link fills in, or null for any other address. `stakesOptions` are the wizard's own buttons. */
export function hostPrefill(search, stakesOptions) {
  const params = new URLSearchParams(search);
  if (params.get('from') === 'listing') return listingPrefill(params);
  if (params.get('from') === 'my_games') return ownPrefill(params, stakesOptions);
  const asked = params.get('from') === 'local_interest'
    && normalizeRequest(Object.fromEntries(FIELDS.map(field => [field, params.get(field)])));
  if (!asked) return null;
  return {
    city: asked.city, state: asked.state,
    game_type: REQUEST_GAMES.find(item => item.value === asked.game_type).wizard,
    ...(asked.stakes === ANY_STAKES ? {} : stakesOptions.includes(asked.stakes)
      ? { stakes: asked.stakes } : { stakes: 'Custom', custom_stakes: asked.stakes }),
    ...(asked.preferred_day === ANY_DAY ? {} : { recurring: true, schedule_days: [asked.preferred_day.toLowerCase()] }),
  };
}
