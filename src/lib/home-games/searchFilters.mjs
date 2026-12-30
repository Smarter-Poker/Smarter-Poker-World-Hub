// The Home Games directory's filters as a player handles them: read from a
// typed sentence, shown as chips that can be taken off one by one, and kept in
// the address bar so sign-in, reload and a shared link hold the same search.
//
// Nothing here decides which game matches. That is savedSearchMatch.mjs only.
import { LISTING_AMENITIES, LISTING_STYLES } from './listingOptions.mjs';
import { selectedKeys, toggleKey } from './amenityFilters.mjs';
import { US_STATES_BY_CODE } from './locationUtils.js';
import { promptNight, readTravelPrompt, TRIP_NIGHTS, tripNights, tripStakeKey, validTrip } from './travelSearch.mjs';
import { isIsoCalendarDate, isoDateToLocalDate, validTimeZone, WEEKDAY_NAMES } from '../poker-near-me/pnmToday.mjs';

const TRIP_KEYS = ['tripCity', 'tripFrom', 'tripTo', 'tripStakes', 'tripWhen', 'tripZone'];

/** Change what a search asks of the calendar, city or blinds. With none left it is an ordinary search again. */
export function withTrip(filters, patch) {
  const base = Object.fromEntries(Object.entries(filters).filter(([key]) => !TRIP_KEYS.includes(key)));
  const next = { ...filters, ...patch };
  const trip = Object.fromEntries(['tripCity', 'tripFrom', 'tripTo', 'tripStakes'].map(key => [key, next[key] || '']));
  if (next.tripWhen) Object.assign(trip, { tripFrom: '', tripTo: '', tripWhen: next.tripWhen, ...(next.tripZone && { tripZone: next.tripZone }) });
  return next.tripWhen || Object.values(trip).some(Boolean) ? { ...base, ...trip } : base;
}

/** Choose a named night, or take it off when it is already the one chosen. */
export function toggleNight(filters, when, zone) {
  return withTrip(filters, filters.tripWhen === when ? { tripWhen: '', tripZone: '' }
    : { tripWhen: when, tripZone: zone || '', tripFrom: '', tripTo: '' });
}

/**
 * What a typed sentence asks for. `sentence` is true when it says at least two
 * things (a place and a night, a game and stakes): one alone may be a group's
 * name, as in "Friday Night Poker".
 */
export function readSearchPrompt(text, now = new Date()) {
  const parsed = readTravelPrompt(text, now);
  const { tripCity, selectedState, tripFrom, tripTo: _through, ...rest } = parsed;
  const facts = Object.keys(rest).length + (tripCity || selectedState ? 1 : 0) + (tripFrom ? 1 : 0);
  return { parsed, when: promptNight(text), facts, sentence: facts > 1 };
}

/** The filters after a sentence is applied. Only what it names changes. */
export function applyPrompt({ parsed, when }, filters, prefs, zone) {
  const place = parsed.tripCity || parsed.selectedState;
  const next = {
    ...filters,
    ...(place && { selectedState: parsed.selectedState || 'all', radius: 'Any' }),
    ...(parsed.gameType && { gameType: parsed.gameType }),
    ...(parsed.format && { format: parsed.format }),
  };
  return {
    filters: withTrip(next, {
      ...(place && { tripCity: parsed.tripCity || '' }),
      ...(parsed.tripStakes && { tripStakes: parsed.tripStakes }),
      ...(when ? { tripWhen: when, tripZone: zone || '' }
        : parsed.tripFrom && { tripWhen: '', tripZone: '', tripFrom: parsed.tripFrom, tripTo: parsed.tripTo }),
    }),
    prefs: {
      ...prefs,
      ...(parsed.maxBuyin && { maxBuyin: parsed.maxBuyin }),
      ...(parsed.hostVerified && { hostVerified: true }),
      ...(parsed.open && { open: true }),
      ...(parsed.beginners && !selectedKeys(prefs.style).includes('beginners') && { style: toggleKey(prefs.style, 'beginners') }),
    },
  };
}

const GAMES = { nlh: 'No-Limit Hold\u2019Em', plo: 'Pot-Limit Omaha', mixed: 'Mixed Games' };
const FORMATS = { cash: 'Cash Games', tournament: 'Tournaments' };
const SWITCHES = {
  hostVerified: 'Verified Host', verified: 'Verified Page', open: 'Open Seats', soon: 'Starting Soon', recurring: 'Recurring',
  confirmed: 'Host Confirmed This Week', welcoming: 'New Players Welcome', invite: 'Invitation Preferred', inviteOnly: 'Invitation Only',
  friends: 'Friends Attending', now: 'Playing Now',
};
const ENTRY = { instant: 'No Approval Required', approval: 'Host Approval' };
const dayLabel = iso => isoDateToLocalDate(iso)?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) || iso;
export const moneyLabel = value => '$' + Number(value).toLocaleString('en-US');
export const blindsLabel = pair => String(pair).split('/').map(v => '$' + v).join('/');

function nightsLabel(filters, now) {
  const { from, to } = tripNights(filters, now);
  if (!from) return '';
  const dates = from === to ? dayLabel(from) : dayLabel(from) + ' To ' + dayLabel(to);
  return filters.tripWhen ? `${TRIP_NIGHTS[filters.tripWhen]} (${dates})` : dates;
}

/** Every filter in force as { key, label }, in the order it is shown. */
export function activeFilters({ filters, prefs }, now = Date.now()) {
  const chips = [];
  const add = (key, label) => { if (label) chips.push({ key, label }); };
  add('nights', nightsLabel(filters, now));
  add('tripCity', filters.tripCity);
  add('selectedState', filters.selectedState !== 'all' && (US_STATES_BY_CODE[filters.selectedState] || filters.selectedState));
  add('gameType', filters.gameType !== 'all' && (GAMES[filters.gameType] || String(filters.gameType).toUpperCase()));
  add('format', filters.format !== 'all' && (FORMATS[filters.format] || filters.format));
  add('tripStakes', filters.tripStakes && 'Blinds ' + blindsLabel(filters.tripStakes));
  add('pref:maxBuyin', prefs.maxBuyin && `${moneyLabel(prefs.maxBuyin)} Max Buy-In`);
  for (const [key, label] of Object.entries(SWITCHES)) add('pref:' + key, prefs[key] && label);
  add('pref:entry', ENTRY[prefs.entry]);
  add('pref:stakes', prefs.stakes && 'Stakes ' + prefs.stakes);
  add('pref:date', prefs.date && 'Next Game ' + dayLabel(prefs.date));
  add('pref:day', prefs.day && 'Next Game On ' + WEEKDAY_NAMES[Number(prefs.day)]);
  add('pref:start', prefs.start && 'Starts At Or After ' + prefs.start);
  for (const key of selectedKeys(prefs.amenity)) add('amenity:' + key, LISTING_AMENITIES[key]);
  for (const key of selectedKeys(prefs.style)) add('style:' + key, LISTING_STYLES[key]);
  return chips;
}

/** Take one chip off. */
export function removeFilter(key, filters, prefs) {
  const [kind, name] = key.split(':');
  if (kind === 'pref') return { filters, prefs: { ...prefs, [name]: '' } };
  if (kind === 'amenity' || kind === 'style') return { filters, prefs: { ...prefs, [kind]: toggleKey(prefs[kind], name) } };
  if (key === 'nights') return { filters: withTrip(filters, { tripFrom: '', tripTo: '', tripWhen: '', tripZone: '' }), prefs };
  if (key.startsWith('trip')) return { filters: withTrip(filters, { [key]: '' }), prefs };
  return { filters: { ...filters, [key]: 'all' }, prefs };
}

const SORTS = ['default', 'distance', 'next-game', 'members-desc', 'saves-desc', 'name-az', 'name-za'];
// Friends Attending and Playing Now stay out: they answer only for one signed-in player.
const SWITCH_PARAMS = { host_verified: 'hostVerified', page_verified: 'verified', open: 'open', soon: 'soon', recurring: 'recurring',
  confirmed: 'confirmed', welcoming: 'welcoming', invite: 'invite', invite_only: 'inviteOnly' };
const VALUE_PARAMS = {
  max_buyin: ['maxBuyin', v => /^\d{1,6}$/.test(v) && Number(v) > 0],
  entry: ['entry', v => Object.hasOwn(ENTRY, v)],
  stakes: ['stakes', v => v.length <= 40],
  night_date: ['date', isIsoCalendarDate],
  night_day: ['day', v => /^[0-6]$/.test(v)],
  after: ['start', v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)],
  amenity: ['amenity', v => selectedKeys(v).every(k => Object.hasOwn(LISTING_AMENITIES, k))],
  style: ['style', v => selectedKeys(v).every(k => Object.hasOwn(LISTING_STYLES, k))],
};
const TRIP_PARAMS = { city: 'tripCity', from: 'tripFrom', to: 'tripTo', blinds: 'tripStakes', when: 'tripWhen' };

/** The address bar keys this directory owns. Every other key is left alone. */
export const DIRECTORY_OWNED_KEYS = Object.freeze(['state', 'game', 'format', 'radius', 'sort', 'q', 'mine',
  ...Object.keys(TRIP_PARAMS), ...Object.keys(SWITCH_PARAMS), ...Object.keys(VALUE_PARAMS)]);

export function directoryQuery({ filters, search = '', sortBy = 'default', prefs = {}, savedOnly = false }) {
  const query = {};
  const put = (key, value, none) => { if (value && value !== none) query[key] = String(value); };
  put('state', filters.selectedState, 'all');
  put('game', filters.gameType, 'all');
  put('format', filters.format, 'all');
  put('radius', filters.radius, 'Any');
  put('sort', sortBy, 'default');
  put('q', search.trim());
  if (savedOnly) query.mine = '1';
  for (const [param, key] of Object.entries(TRIP_PARAMS)) put(param, filters[key]);
  for (const [param, key] of Object.entries(SWITCH_PARAMS)) if (prefs[key]) query[param] = '1';
  for (const [param, [key]] of Object.entries(VALUE_PARAMS)) put(param, prefs[key]);
  return query;
}

/** This search as a path on this site, for coming back after sign-in. */
export function directoryPath(state) {
  const query = new URLSearchParams(directoryQuery(state)).toString();
  return '/hub/home-games' + (query ? '?' + query : '');
}

function gameParam(value) {
  const game = value.toLowerCase();
  if (/^nlhe?$/.test(game)) return 'nlh';
  if (game.startsWith('plo')) return 'plo';
  return game === 'mixed' ? 'mixed' : 'all';
}

/** Read an address back. A value this directory cannot show as a filter is ignored, never applied unseen. */
export function readDirectoryQuery(query, { radius = 'Any', zone = '' } = {}) {
  const text = key => (typeof query?.[key] === 'string' ? query[key].trim() : '');
  const state = text('state').toUpperCase();
  const plain = {
    radius,
    gameType: gameParam(text('game')),
    format: Object.hasOwn(FORMATS, text('format').toLowerCase()) ? text('format').toLowerCase() : 'all',
    selectedState: Object.hasOwn(US_STATES_BY_CODE, state) ? state : 'all',
  };
  const when = Object.hasOwn(TRIP_NIGHTS, text('when')) ? text('when') : '';
  const trip = withTrip(plain, { tripCity: text('city'), tripFrom: text('from'), tripTo: text('to'), tripStakes: tripStakeKey(text('blinds')),
    tripWhen: when, tripZone: when ? validTimeZone(zone) || '' : '' });
  const filters = trip.tripCity !== undefined && !validTrip(trip) ? plain : trip;
  const prefs = {};
  for (const [param, key] of Object.entries(SWITCH_PARAMS)) if (text(param) === '1') prefs[key] = true;
  for (const [param, [key, valid]] of Object.entries(VALUE_PARAMS)) if (text(param) && valid(text(param))) prefs[key] = text(param);
  return {
    filters: filters.tripCity ? { ...filters, radius: 'Any' } : filters,
    prefs,
    search: text('q').slice(0, 200),
    sortBy: SORTS.includes(text('sort')) ? text('sort') : 'default',
    savedOnly: text('mine') === '1',
  };
}
