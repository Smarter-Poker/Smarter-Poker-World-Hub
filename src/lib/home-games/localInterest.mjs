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
const cityLabel = value => (value === value.toLowerCase() || value === value.toUpperCase()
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

/** Reads one state's open requests. A failed or incomplete read throws: it is never "no interest". */
export async function readLocalInterest(db, { state, city = '' }, now = Date.now()) {
  const name = US_STATES_BY_CODE[state];
  const since = new Date(now - INTEREST_DAYS * 86400000).toISOString();
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await db.from('commander_home_local_requests')
      .select('user_id, city, state, game_type, stakes, preferred_day')
      .eq('status', 'open').gte('created_at', since)
      .in('state', [state, state.toLowerCase(), name, name.toLowerCase()])
      .order('created_at', { ascending: false }).order('id')
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Local Interest Read Failed');
    rows.push(...data);
    if (data.length < PAGE) return aggregateInterest(rows, { city });
  }
  throw new Error('Local Interest Read Incomplete');
}

/** The one client read of the public endpoint. Throws unless the server confirmed an answer. */
export async function fetchInterest({ state, city = '' }, options = {}) {
  const params = new URLSearchParams({ state });
  if (city) params.set('city', city);
  const reply = await fetch('/api/public/home-games/interest?' + params, options);
  const body = await reply.json();
  if (!reply.ok || body?.success !== true || !Array.isArray(body.groups)) throw new Error('Local Interest Unavailable');
  return body.groups;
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
/** The wizard fields such a link fills in, or null for any other address. `stakesOptions` are the wizard's own buttons. */
export function hostPrefill(search, stakesOptions) {
  const params = new URLSearchParams(search);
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
