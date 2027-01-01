// Home Games search, 2026-12-30.
//
// "Austin, TX" and "Texas" found nothing: the whole text was looked for inside
// the name, inside the city and inside the state, one column at a time, on the
// page and in discovery alike, and a state is stored as its two letter code.
// Tonight could only be asked of each group's next game, the stakes box of the
// matchmaker searched for its text inside a sentence, and sign-in came back to
// an empty search. Each test below fails without its fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { parsePlace } from '../src/lib/home-games/locationUtils.js';
import { promptNight, readTravelPrompt, tripNights } from '../src/lib/home-games/travelSearch.mjs';
import * as travelSearch from '../src/lib/home-games/travelSearch.mjs';
import * as searchFilters from '../src/lib/home-games/searchFilters.mjs';
import { alertBlocker, directoryFilter, directoryRow, discoveryParams, sameSavedValue, savedSearchMatches, searchUsesLocation, validSavedValue } from '../src/lib/home-games/savedSearchMatch.mjs';
import { saveSearch } from '../src/lib/home-games/savedSearchStore.mjs';
import { discoverHomeGames } from '../src/lib/home-games/discoverServer.mjs';
import { matchReasons } from '../src/lib/home-games/matchReasons.mjs';

const { activeFilters, applyPrompt, directoryPath, directoryQuery, readDirectoryQuery, readSearchPrompt, removeFilter, toggleNight } = searchFilters;
const nodeRequire = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const plain = { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'all' };
const value = (over = {}) => ({ search: '', sortBy: 'default', prefs: {}, filters: plain, ...over });
const group = (over = {}) => ({ id: 'g1', slug: 'g1', name: 'Friday Game', city: 'Austin', state: 'TX', latitude: 30.27, longitude: -97.74,
  default_game_type: 'nlh', default_stakes: '1/2', amenities: [], ...over });
const NOW = Date.parse('2026-12-30T18:00:00Z'); // Wednesday noon in Chicago

test('a typed place is read once: city and state, state name, or state code', () => {
  for (const [text, city, state] of [['Austin, TX', 'Austin', 'TX'], ['austin,tx', 'austin', 'TX'], ['Austin Texas', 'Austin', 'TX'], ['Texas', '', 'TX'], ['tx', '', 'TX'],
    ['St. Louis, Missouri', 'St. Louis', 'MO'], ['West Virginia', '', 'WV'], ['East Texas', '', 'TX'], ['Washington, DC', 'Washington', 'DC']]) {
    assert.deepEqual(parsePlace(text), { city, state }, text);
  }
  for (const text of ['Austin', 'Friday Night Poker', 'Kansas City', 'Port Washington', 'in', 'come in', 'games in Texas', 'a,b,c', '', null]) assert.equal(parsePlace(text), null, String(text));
});

// What PostgREST would answer for the filter discovery sends.
function matchesOr(expression, row) {
  const like = (pattern, text) => new RegExp('^' + pattern.replace(/[.*+?^${}()|[\]]/g, '\\$&').replaceAll('%', '[^]*').replaceAll('_', '[^]') + '$', 'i').test(text || '');
  const one = (term) => {
    const both = term.match(/^and\((.*)\)$/);
    if (both) return both[1].split(',').every(one);
    const [, key, op, pattern] = term.match(/^(\w+)\.(ilike|eq)\.(.*)$/);
    return op === 'eq' ? row[key] === pattern : like(pattern, row[key]);
  };
  return expression.match(/and\([^)]*\)|[^,]+/g).some(one);
}
async function sentOr(search) {
  const sent = [];
  const query = new Proxy({}, { get: (_, key) => (key === 'then' ? (done) => done({ data: [], error: null })
    : (...args) => { if (key === 'or') sent.push(args[0]); return query; }) });
  await discoverHomeGames({ from: () => query }, { search });
  return sent.find((v) => v.startsWith('name.'));
}

test('the page and discovery find the same games for the same text', async () => {
  const rows = [group(), group({ id: 'west', city: 'West Austin' }), group({ id: 'dallas', city: 'Dallas' }), group({ id: 'mn', city: 'Austin', state: 'MN' }),
    group({ id: 'named', name: 'Texas Joe', city: 'Joliet', state: 'IL' }), group({ id: 'stl', city: 'St. Louis', state: 'MO' })];
  for (const [text, expected] of [['Austin, TX', ['g1', 'west']], ['Texas', ['g1', 'west', 'dallas', 'named']], [' austin ', ['g1', 'west', 'mn']],
    ['St. Louis, MO', ['stl']], ['Friday Game', ['g1', 'west', 'dallas', 'mn', 'stl']], ['Nowhere, TX', []]]) {
    assert.deepEqual(directoryFilter(rows.map(directoryRow), value({ search: text }), null).map((r) => r.id), expected, 'page: ' + text);
    const or = await sentOr(text);
    assert.deepEqual(rows.filter((r) => matchesOr(or, r)).map((r) => r.id), expected, 'discovery: ' + text);
  }
});

test('nothing typed can add a condition to the discovery filter', async () => {
  for (const text of ['x,is_private.eq.true', 'a)(b.or(c', 'Austin*, TX', "Aus%tin_, TX", 'Austin),state.eq.CA,and(name.eq.x, TX', '"Austin", TX']) {
    const or = await sentOr(text);
    const terms = or.match(/and\([^)]*\)|[^,]+/g);
    assert.deepEqual(terms.slice(0, 3).map((t) => t.split('.').slice(0, 2).join('.')), ['name.ilike', 'city.ilike', 'state.ilike'], or);
    assert.ok(terms.length <= 4 && terms.slice(3).every((t) => /^(?:state\.eq\.[A-Z]{2}|and\(city\.ilike\.%[^,()*]*%,state\.eq\.[A-Z]{2}\))$/.test(t)), or);
    assert.ok(!or.includes('*'), or);
  }
});

test('a typed place is not cut down by the radius around home, and stores no location', async () => {
  const chicago = { lat: 41.88, lng: -87.63 };
  const search = value({ search: 'Austin, TX', filters: { ...plain, radius: 25 } });
  assert.equal(searchUsesLocation(search), false);
  assert.deepEqual(discoveryParams(search, chicago, { keepRadius: true }), { limit: '100', search: 'Austin, TX' });
  assert.equal(directoryFilter([directoryRow(group())], search, chicago).length, 1);
  assert.equal(alertBlocker(search, null), null);
  // The database asks for a location whenever a radius is stored, so an unused one is not stored.
  let stored;
  await saveSearch({ rpc: async (_, args) => { stored = args.p_value; return { data: { searches: [] } }; } }, 'Austin', search, []);
  assert.equal(stored.filters.radius, 'Any');
  assert.ok(sameSavedValue(stored, search));
  assert.equal(searchUsesLocation(value({ search: 'Friday', filters: { ...plain, radius: 25 } })), true, 'a name still searches around home');
});

test('a sentence is read into filters, and a group name is not', () => {
  const sentence = readSearchPrompt("$1/$2 hold'em in Austin this Friday under $300", new Date(NOW));
  assert.equal(sentence.sentence, true);
  assert.deepEqual(sentence.parsed, { tripCity: 'Austin', tripFrom: '2027-01-01', tripTo: '2027-01-01', gameType: 'nlh', tripStakes: '1/2', maxBuyin: '300' });
  assert.equal(readSearchPrompt('Friday Night Poker', new Date(NOW)).sentence, false);
  assert.equal(readSearchPrompt('Austin, TX', new Date(NOW)).sentence, false);
  assert.equal(readTravelPrompt('under $1/$2').maxBuyin, undefined, 'blinds are not a buy-in');
  assert.equal(readTravelPrompt('PLO up to $1,500').maxBuyin, '1500');
  assert.equal(readTravelPrompt("Texas Hold'em tonight").selectedState, undefined, 'a game, not a state');
  assert.deepEqual([readTravelPrompt('PLO in Texas tonight').selectedState, readTravelPrompt('PLO in Texas tonight').tripCity], ['TX', undefined]);
  const next = applyPrompt(sentence, { ...plain, format: 'cash', selectedState: 'IL' }, { hostVerified: true }, 'America/Chicago');
  assert.deepEqual([next.filters.tripCity, next.filters.selectedState, next.filters.format, next.prefs.hostVerified], ['Austin', 'all', 'cash', true], 'only what it names changes');
  const chips = activeFilters(next, NOW);
  assert.deepEqual(chips.map((c) => c.label), ['Fri, Jan 1', 'Austin', 'No-Limit Hold\u2019Em', 'Cash Games', 'Blinds $1/$2', '$300 Max Buy-In', 'Verified Host']);
  // Every chip comes off, and taking them all off leaves an ordinary search.
  let left = next;
  for (const { key } of chips) left = removeFilter(key, left.filters, left.prefs);
  assert.deepEqual(activeFilters(left, NOW), []);
  assert.equal(left.filters.tripCity, undefined);
});

test('Tonight is kept by name and resolved when asked, on the clock of the place searched', () => {
  const filters = toggleNight(plain, 'tonight', 'America/Chicago');
  assert.deepEqual([filters.tripFrom, filters.tripTo, filters.tripWhen], ['', '', 'tonight'], 'no date is stored');
  assert.ok(validSavedValue(value({ filters })));
  const dates = (now, f = filters) => { const p = discoveryParams(value({ filters: f }), null, { now }); return [p.trip_from, p.trip_to]; };
  assert.deepEqual(dates(NOW), ['2026-12-30', '2026-12-30']);
  assert.deepEqual(dates(NOW + 7 * 86400000), ['2027-01-06', '2027-01-06'], 'the same saved search a week later');
  const late = Date.parse('2026-12-31T04:30:00Z'); // 10:30 PM Chicago, 11:30 PM New York, 6:30 PM Honolulu
  assert.deepEqual(dates(late), ['2026-12-30', '2026-12-30'], 'not the UTC date');
  assert.deepEqual(dates(late + 3600000, { ...filters, selectedState: 'NY' }), ['2026-12-31', '2026-12-31']);
  assert.deepEqual(dates(NOW, toggleNight(plain, 'tomorrow')), ['2026-12-31', '2026-12-31']);
  assert.deepEqual(dates(NOW, toggleNight(plain, 'weekend')), ['2027-01-01', '2027-01-03']);
  assert.deepEqual(tripNights({ ...plain, tripWhen: 'weekend' }, Date.parse('2027-01-02T18:00:00Z')), { from: '2027-01-02', to: '2027-01-03' }, 'Friday is gone');
  assert.deepEqual(toggleNight(filters, 'tonight'), plain, 'a second tap takes it off');
  assert.equal(sameSavedValue(value({ filters }), value({ filters: toggleNight(plain, 'tomorrow') })), false);
  for (const bad of [{ ...filters, tripWhen: 'someday' }, { ...plain, tripWhen: 'tonight' }, { ...filters, tripZone: 5 }]) assert.equal(validSavedValue(value({ filters: bad })), false);
  assert.deepEqual(['PLO tonight', 'this weekend', 'next weekend', 'this Friday', '2027-01-01', 'tomorrow'].map(promptNight), ['tonight', 'weekend', '', '', '', 'tomorrow']);
});

test('the page and the alert keep the same games for a night, a buy-in and a verified host', () => {
  const groups = [group({ next_game_date: '2026-12-30', next_game_time: '21:00:00', next_game_zone: 'America/Chicago', host_verified: true, typical_buyin_min: '100', typical_buyin_max: '500' }),
    group({ id: 'dear', next_game_date: '2026-12-30', host_verified: true, typical_buyin_min: 100, next_game_buyin_min: 500 }),
    group({ id: 'unlisted', next_game_date: '2026-12-30', host_verified: true }),
    group({ id: 'unverified', next_game_date: '2026-12-30', typical_buyin_min: 100 }),
    group({ id: 'later', next_game_date: '2027-01-05', host_verified: true, typical_buyin_min: 100 })];
  const search = value({ filters: toggleNight(plain, 'tonight', 'America/Chicago'), prefs: { maxBuyin: '300', hostVerified: true } });
  assert.deepEqual(savedSearchMatches(search, groups, { now: NOW }).map((r) => r.id), ['g1'], 'the next game\u2019s own buy-in wins, and an unlisted one is never assumed to fit');
  assert.deepEqual(savedSearchMatches(search, groups, { now: NOW + 86400000 }), []);
});

test('the address holds the whole search and reads back the same', () => {
  const state = { filters: toggleNight({ ...plain, selectedState: 'TX', gameType: 'plo', radius: '25' }, 'weekend', 'America/Chicago'), search: 'Friday', sortBy: 'next-game',
    prefs: { maxBuyin: '300', hostVerified: true, open: true, amenity: 'parking,food', day: '5', friends: true }, savedOnly: true };
  const back = readDirectoryQuery(directoryQuery(state), { radius: '25', zone: 'America/Chicago' });
  const { friends: _private, ...prefs } = state.prefs;
  assert.deepEqual(back, { ...state, prefs });
  assert.equal(directoryPath(value({ search: '' })), '/hub/home-games');
  const trip = { ...plain, tripCity: 'Las Vegas', tripFrom: '2027-03-01', tripTo: '2027-03-03', tripStakes: '1/2' };
  assert.deepEqual(readDirectoryQuery(directoryQuery({ filters: trip })).filters, trip);
  // A shared or hand-made address can never apply a filter the page cannot show, or a request discovery refuses.
  const odd = readDirectoryQuery({ state: 'ZZ', game: 'nlhe', format: 'x', sort: 'x', city: '123 <b>', from: '2027-02-31', when: 'constructor', max_buyin: '-5', amenity: 'nope', after: '99:99', night_day: '9' });
  assert.deepEqual(odd, { filters: { ...plain, gameType: 'nlh' }, prefs: {}, search: '', sortBy: 'default', savedOnly: false });
});

test('Why This Fits says only what the listing or a met filter says', () => {
  const row = directoryRow(group({ next_game_date: '2026-12-30', next_game_seats_left: 1, host_verified: true, typical_buyin_min: 100, amenities: ['parking'] }));
  const filters = { ...toggleNight({ ...plain, gameType: 'nlh' }, 'tonight', 'America/Chicago') };
  assert.deepEqual(matchReasons({ row, soon: true, friends: 2 }, { filters, prefs: { maxBuyin: '300' }, distance: '12 Mi', now: NOW }),
    ['Plays Tonight', 'Offers Hold\u2019Em', 'Sit Down For $300 Or Less', '12 Mi Away', 'Friends Attending']);
  assert.deepEqual(matchReasons({ row }, { filters: plain, prefs: { amenity: 'parking,food' } }), ['1 Open Seat', 'Verified Host', 'Parking'], 'food is not listed, so it is not claimed');
  assert.deepEqual(matchReasons({ row: directoryRow(group()) }, { filters: plain }), [], 'nothing to say, nothing said');
  assert.deepEqual(matchReasons(undefined), []);
  assert.doesNotMatch(read('src/lib/home-games/matchReasons.mjs'), /% Match|\bscore\s*[:=]/i);
});

test('the matchmaker shows a score only when Commander sent one', () => {
  const { exports } = component('src/components/commander/home-games/HomeGameMatchmakerCard.jsx', {
    'next/link': { __esModule: true, default: 'a' }, 'lucide-react': new Proxy({}, { get: () => () => null }),
    '/usePlayerLocale': { usePlayerLocale: () => ({ t: (k) => k }) }, '/authUtils': {}, '/travelSearch.mjs': travelSearch, '/searchFilters.mjs': searchFilters });
  const scores = [94, 0, undefined, null, '88', 140, NaN].map((score, i) => ({ type: 'group', id: 'g' + i, score }));
  assert.deepEqual(Array.from(exports.normalizeMatchmakerMatches({ matches: scores }), (m) => m.score), [94, 0, null, null, null, null, null]);
});

// ---- the real components -----------------------------------------------------
function component(path, mocks) {
  const React = nodeRequire('react');
  const { outputText } = nodeRequire('typescript').transpileModule(read(path), { compilerOptions: { jsx: 2, module: 1, target: 7, esModuleInterop: true }, fileName: path });
  const module = { exports: {} };
  vm.runInNewContext(outputText, { React, module, exports: module.exports, console, URLSearchParams, AbortController, ...mocks.globals,
    require(name) {
      if (name === 'react') return React;
      const key = Object.keys(mocks).find((k) => name.endsWith(k));
      assert.ok(key, 'unexpected import ' + name);
      return mocks[key];
    } }, { filename: path });
  return { React, exports: module.exports, renderer: nodeRequire('react-test-renderer') };
}
const textOf = (node) => (node == null ? '' : typeof node === 'string' ? node : Array.isArray(node) ? node.map(textOf).join('|') : textOf(node.children));

test('the comparison shows listed facts side by side and Not Listed for the rest', async () => {
  const { React, exports, renderer } = component('src/components/home-games/HomeGameCompare.jsx', {
    '/listingOptions.mjs': await import('../src/lib/home-games/listingOptions.mjs'), '/hostVerification.mjs': await import('../src/lib/home-games/hostVerification.mjs'),
    '/searchFilters.mjs': searchFilters, '/travelSearch.mjs': travelSearch, '/pnmToday.mjs': await import('../src/lib/poker-near-me/pnmToday.mjs') });
  const full = directoryRow(group({ next_game_date: '2027-01-01', next_game_time: '19:00:00', next_game_seats_left: 0, typical_buyin_min: 100, typical_buyin_max: 300, host_verified: true, requires_approval: true, frequency: 'weekly', typical_day: 'friday' }));
  assert.deepEqual(Array.from(exports.compareFacts(full, '12 Mi'), ([, v]) => v),
    ['Austin, TX', '12 Mi', 'Fri, Jan 1, 7:00 PM', 'Full', 'NLH 1/2', '$1/$2', '$100-$300', 'Not Listed', 'Weekly, Friday', 'Host Approval', 'Verified', 'Not Listed']);
  const bare = exports.compareFacts({ id: 'bare', name: 'Bare' });
  assert.ok(bare.every(([, v]) => v === 'Not Listed'));
  const removed = [];
  const props = { rows: [full, { id: 'bare', name: 'Bare' }], distanceOf: () => '', onOpen() {}, onRemove: (r) => removed.push(r.id), onClear() {} };
  let tree;
  renderer.act(() => { tree = renderer.create(React.createElement(exports.default, props)); });
  assert.equal(tree.root.findAllByType('td').length, 22);
  assert.doesNotMatch(textOf(tree.toJSON()), /Distance/);
  renderer.act(() => tree.update(React.createElement(exports.default, { ...props, distanceOf: (r) => r.id === 'bare' ? '' : '12 Mi' })));
  assert.equal(tree.root.findAllByType('td').length, 24);
  const days = exports.compareFacts({ frequency: 'weekly', typical_day: 'monday,wednesday' }).find(([label]) => label === 'Usual Schedule');
  assert.equal(days[1], 'Weekly, Monday, Wednesday');
  assert.match(read('pages/hub/home-games.js'), /isCompared && compareReady && <a className="hgd-chip" href=\{'#' \+ COMPARE_ANCHOR\}/);
  assert.equal(tree.root.findByType('section').props.id, exports.COMPARE_ANCHOR);
  tree.root.findAllByType('button').find((b) => b.props['aria-label'] === 'Remove Bare From Comparison').props.onClick();
  assert.deepEqual(removed, ['bare']);
  renderer.act(() => tree.update(React.createElement(exports.default, { ...props, rows: [full] })));
  assert.match(textOf(tree.toJSON()), /Add Another Game To Compare Side By Side\./);
});

test('the matchmaker follows the page\u2019s filters and never hides a match for its stakes', async () => {
  const asked = [];
  const matches = [{ type: 'group', id: 'a', name: 'Alpha', reason: 'Close To You' }, { type: 'group', id: 'b', name: 'Beta', reason: 'Plays Often', score: 91 },
    { type: 'game', id: 'other-night', group_id: 'b', name: 'Beta Special' }];
  const icon = () => null;
  const { React, exports, renderer } = component('src/components/commander/home-games/HomeGameMatchmakerCard.jsx', {
    globals: { fetch: async (url) => { asked.push(new URL(url, 'https://smarter.poker').searchParams); return { ok: true, status: 200, json: async () => ({ success: true, data: { matches } }) }; } },
    'next/link': { __esModule: true, default: 'a' },
    'lucide-react': new Proxy({}, { get: () => icon }), '/usePlayerLocale': { usePlayerLocale: () => ({ t: (k) => k }) },
    '/authUtils': { getAccessToken: () => 't', getFreshAccessToken: async () => 't' }, '/travelSearch.mjs': travelSearch, '/searchFilters.mjs': searchFilters });
  const listings = [{ id: 'a', stakes: '$2/$5' }, { id: 'b', stakes: '1/2', next_game_id: 'n1' }];
  let tree;
  const show = (props) => renderer.act(async () => { const el = React.createElement(exports.default, { listings, returnPath: '/hub/home-games?game=nlh', ...props }); if (tree) tree.update(el); else tree = renderer.create(el); });
  await show({ defaultGameType: 'all', autoLoadWhenSignedIn: false });
  assert.equal(asked.length, 0, 'nothing is asked before the address is read');
  await show({ defaultGameType: 'nlh', defaultState: 'TX', defaultCity: 'Austin', autoLoadWhenSignedIn: true });
  assert.deepEqual([asked.length, asked[0].get('game_type'), asked[0].get('state'), asked[0].get('city')], [1, 'nlhe', 'TX', 'Austin']);
  const field = (id) => tree.root.findAll((n) => typeof n.type === 'string' && n.props.id === id)[0].props;
  assert.ok(tree.root.findAllByType('option').some((o) => o.props.value === field('hg-mm-game-type').value), 'the list shows the game searched for');
  const names = () => tree.root.findAllByType('h3').map((h) => h.children.join(''));
  assert.deepEqual(names(), ['Alpha', 'Beta', 'Beta Special']);
  await renderer.act(async () => field('hg-mm-stakes').onChange({ target: { value: '$1/$2' } }));
  assert.deepEqual(names(), ['Beta', 'Alpha', 'Beta Special'], 'the preferred stakes come first and nothing is dropped');
  const words = textOf(tree.toJSON());
  assert.match(words, /Stakes \$1\/\$2/); assert.match(words, /Stakes \$2\/\$5/); assert.match(words, /Stakes Not Listed/);
  assert.deepEqual(words.match(/\d+% ?Match/g), ['91% Match'], 'only the score Commander sent');
  // A field the player set stays theirs when the page's filters change; the others follow.
  await renderer.act(async () => field('hg-mm-city').onChange({ target: { value: 'Dallas' } }));
  await show({ defaultGameType: 'plo', defaultState: 'IL', defaultCity: 'Joliet', autoLoadWhenSignedIn: true });
  assert.deepEqual([field('hg-mm-city').value, field('hg-mm-state').value, field('hg-mm-game-type').value], ['Dallas', 'IL', 'plo']);
  assert.match(read('src/components/commander/home-games/HomeGameMatchmakerCard.jsx'), /href=\{`\/auth\/login\?redirect=\$\{encodeURIComponent\(returnPath\)\}`\}/);
});

test('one-tap filters, the sentence offer and the chips are buttons that do what they say', async () => {
  const { React, exports, renderer } = component('src/components/home-games/HomeGameQuickFilters.jsx', { '/travelSearch.mjs': travelSearch, '/searchFilters.mjs': searchFilters });
  const calls = [];
  const log = (name) => (...args) => calls.push([name, ...args]);
  let tree;
  renderer.act(() => { tree = renderer.create(React.createElement(exports.default, { filters: toggleNight(plain, 'tonight', 'America/Chicago'), prefs: { maxBuyin: '250' },
    prompt: { sentence: true, labels: ['Austin'] }, savedOnly: false, onNight: log('night'), onPref: log('pref'), onRemove: log('remove'), onClear: log('clear'), onPrompt: log('prompt'), onExactText: log('exact'), onSavedOnly: log('saved') })); });
  const press = (label) => tree.root.findAllByType('button').find((b) => textOf(b.children.filter((c) => typeof c === 'string')) === label).props;
  assert.equal(press('Tonight')['aria-pressed'], true);
  for (const label of ['This Weekend', 'Verified Host', 'Saved Only', 'Use These Filters', 'Search The Exact Text', 'Clear All']) press(label).onClick();
  tree.root.findByType('select').props.onChange({ target: { value: '100' } });
  tree.root.findAllByType('button').find((b) => b.props['aria-label'] === 'Remove Filter $250 Max Buy-In').props.onClick();
  assert.deepEqual(calls, [['night', 'weekend'], ['pref', 'hostVerified', true], ['saved'], ['prompt'], ['exact'], ['clear'], ['pref', 'maxBuyin', '100'], ['remove', 'pref:maxBuyin']]);
  assert.ok(tree.root.findAllByType('option').some((o) => o.props.value === 250), 'a typed amount stays visible');
  assert.match(textOf(tree.toJSON()), /Games That Do Not List A Buy-In Are Hidden\./);
});

test('the travel form keeps "Tonight" by name, and a date typed by hand replaces it', async () => {
  const pass = (tag) => ({ children, label, variant, icon, ...rest }) => React.createElement(tag, rest, label, children);
  const { React, exports, renderer } = component('src/components/home-games/HomeGameTravel.jsx', { '/travelSearch.mjs': travelSearch,
    '/amenityFilters.mjs': await import('../src/lib/home-games/amenityFilters.mjs'), '/pnmToday.mjs': { viewerTimeZone: () => 'America/Chicago' },
    '/LobbyPodConsole': { LobbyPodAction: pass('button'), LobbyPodField: pass('label'), LobbyPodPanel: pass('section'), PNM_US_STATE_CODES: ['TX'] } });
  const applied = [];
  let tree;
  renderer.act(() => { tree = renderer.create(React.createElement(exports.default, { filters: plain, prefs: { style: 'social', hostVerified: true }, onApply: (...a) => applied.push(a), onClear() {} })); });
  const [describe, form] = tree.root.findAllByType('form');
  const event = { preventDefault() {}, currentTarget: { closest: () => ({}) } };
  const dates = () => tree.root.findAllByType('input').filter((i) => i.props.type === 'date');
  const ask = (text) => { renderer.act(() => describe.findByType('input').props.onChange({ target: { value: text } })); renderer.act(() => describe.props.onSubmit(event)); };
  ask('PLO in Austin, TX tonight under $300');
  assert.match(dates()[0].props.value, /^\d{4}-/, 'the player sees the date');
  renderer.act(() => form.props.onSubmit(event));
  const [trip, prefs] = applied[0];
  assert.deepEqual([trip.tripCity, trip.selectedState, trip.tripWhen, trip.tripZone, trip.tripFrom, trip.tripTo, prefs.maxBuyin, prefs.style], ['Austin', 'TX', 'tonight', 'America/Chicago', '', '', '300', 'social']);
  for (const [i, day] of ['2027-01-08', '2027-01-09'].entries()) renderer.act(() => dates()[i].props.onChange({ target: { value: day } }));
  renderer.act(() => form.props.onSubmit(event));
  assert.deepEqual([applied[1][0].tripWhen, applied[1][0].tripFrom, applied[1][0].tripTo], [undefined, '2027-01-08', '2027-01-09']);
});

test('the Max Buy-In select keeps its value centred after its styles are reset', () => {
  const css = read('src/styles/worlds/poker-near-me-home-games-directory.css');
  const rule = css.match(/\.hgd-chip select\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(rule.indexOf('align-items:center') > rule.indexOf('all:unset'),
    'all:unset also removes the browser centring, so it must be put back after it');
});
