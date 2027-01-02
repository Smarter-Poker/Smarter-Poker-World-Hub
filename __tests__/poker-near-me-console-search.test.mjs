import { isVenueOpenAtMinutes } from '../src/lib/poker-near-me/openNow.mjs';
import { parseSmartDiscoveryQuery } from '../src/lib/poker-near-me/smartSearch.mjs';
import { localEvents, localTours } from '../src/lib/poker-near-me/localDiscovery.mjs';
/**
 * Poker Near Me lobby and global search on the painted #ClubArenaConsole
 * system (2026-09-21). Source contracts for the defects this pass fixed, and
 * pins for the behaviour it had to keep.
 *
 * Defects these would have caught:
 *  - GlobalSearchOverlay drew a ClockIcon and three more vector glyphs, tinted
 *    gradient pills, rounded logo wells and glass backdrops; recent searches
 *    each carried a generic vector magnifier.
 *  - The overlay's own Tab trap counted controls inside the inert search
 *    surface, so Tab from the nested detail's last control tried to focus an
 *    inert button and stuck. useAccessibleDialog then re-applied the
 *    aria-hidden it had recorded, hiding the whole search surface from
 *    assistive tech after the first detail closed.
 *  - At 430px and below the Search button was absolutely positioned 52px
 *    under the header: below the viewport at 390x844, over the first result
 *    on wider phones.
 *  - A failed venue request printed "No Results Found".
 *  - The lobby's Voice control was a flat CSS box; a CSS-generated
 *    "POKER NEAR ME / DISCOVERY DECK" eyebrow repeated the family nav; the
 *    search well faded in after a 0.3s delay; unknown counts printed as 0.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fuzzyMatchScore } from '../src/components/poker-near-me/pnm-utils.js';
import * as discoverySearch from '../src/lib/poker-near-me/discoverySearch.mjs';
import { buildLiveCashGameIndex, findLiveCashGameEntry } from '../src/lib/poker-near-me/liveCashGameData.js';
import * as venueCount from '../src/lib/venueCount.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => process.env.PNM_SEARCH_SOURCE_REV && rel === 'src/components/poker-near-me/GlobalSearchOverlay.jsx'
  ? execFileSync('git', ['show', `${process.env.PNM_SEARCH_SOURCE_REV}:${rel}`], { cwd: ROOT, encoding: 'utf8' })
  : process.env.PNM_LOBBY_SOURCE_REV && rel === 'pages/hub/poker-near-me/lobby.js'
    ? execFileSync('git', ['show', `${process.env.PNM_LOBBY_SOURCE_REV}:${rel}`], { cwd: ROOT, encoding: 'utf8' })
  : fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const SEARCH = 'src/components/poker-near-me/GlobalSearchOverlay.jsx';
const SEARCH_CSS = 'src/styles/worlds/poker-near-me-console-search.css';
const OVERLAY = 'src/components/poker-near-me/lobby/LobbyOverlay.jsx';
const LOBBY = 'pages/hub/poker-near-me/lobby.js';
const LOBBY_CSS = 'src/styles/worlds/poker-near-me-lobby.css';

test('actual lobby hydration effects never replace the saved query with initial empty state', async () => {
  const require = createRequire(import.meta.url);
  const React = require('react'); const renderer = require('react-test-renderer');
  const source = read(LOBBY);
  const effects = source.slice(source.indexOf('  // ─── Deep Link: read URL params on mount'), source.indexOf('  // ─── Fetch venues'));
  const query = 'NLH 1/2 in Nevada tonight';
  const planning = JSON.stringify({ schemaVersion: 1, query, filters: { state: 'NV', game: 'NLH', stakes: '1/2', date: 'tonight', type: 'venues' }, location: { city: 'Las Vegas', state: 'NV' } });
  const location = { pathname: '/hub/poker-near-me/lobby', search: `?q=${encodeURIComponent(query)}&pnm_planning=${encodeURIComponent(planning)}` };
  const written = []; let tree;
  function Fixture() {
    const [searchQuery, setSearchQuery] = React.useState('');
    const [urlHydrated, setUrlHydrated] = React.useState(false);
    const hasHydratedRef = React.useRef(false);
    const scope = vm.createContext({ URLSearchParams, console, searchQuery, setSearchQuery, urlHydrated, setUrlHydrated, hasHydratedRef,
      useEffect: React.useEffect, window: { location, history: { replaceState: (_, __, value) => written.push(value) } },
      requestAnimationFrame: (fn) => fn(), setShowGlobalSearch() {}, setShowPanel() {}, setActivePod() {}, setFilters() {}, setSortBy() {},
      POD_FEATURES: {}, activePod: null, filters: {}, sortBy: 'distance', fetchSequenceRef: { current: 0 }, cachedFetch: async () => ({ data: [] }), applyWideVenueFetch() {},
    });
    vm.runInContext(effects, scope);
    return null;
  }
  try {
    await renderer.act(async () => { tree = renderer.create(React.createElement(Fixture)); });
    assert.equal(written.length, 1);
    const restored = new URL(written[0], 'https://smarter.poker').searchParams;
    assert.equal(restored.get('q'), query); assert.equal(restored.get('pnm_planning'), planning);
  } finally { await renderer.act(async () => tree?.unmount()); }
});

test('actual overlay opening effect restores the validated saved document even when parent query is initially empty', async () => {
  const require = createRequire(import.meta.url); const React = require('react'); const renderer = require('react-test-renderer');
  const source = read(SEARCH); const effect = source.slice(source.indexOf('  // Reset & focus when opened'), source.indexOf('  // ESC key'));
  const saved = { schemaVersion: 1, query: 'NLH 1/2 in Nevada tonight', filters: { state: 'NV', game: 'NLH', stakes: '1/2', date: 'tonight', type: 'venues' }, location: { city: 'Las Vegas', state: 'NV' } };
  const submissions = []; let query; let tree;
  function Fixture() {
    const [localQuery, setLocalQuery] = React.useState(''); query = localQuery;
    const savedSearchRef = React.useRef(null);
    const scope = vm.createContext({ URLSearchParams, savedSearchRef, useEffect: React.useEffect, isOpen: true, searchQuery: '', localQuery, setLocalQuery,
      window: { location: { search: `?pnm_planning=${encodeURIComponent(JSON.stringify(saved))}` } },
      validateSearchDocument: value => value, handleSubmit: (_, value) => submissions.push(value),
      setTimeout: fn => { fn(); return 1; }, clearTimeout() {}, setPhase() {}, setSearchError() {}, setNameMatchFallback() {}, setDetailItem() {},
      inputRef: { current: null }, debounceRef: { current: null }, abortControllerRef: { current: null }, submitSeqRef: { current: 0 },
    });
    vm.runInContext(effect, scope); return null;
  }
  try { await renderer.act(async () => { tree = renderer.create(React.createElement(Fixture)); }); assert.equal(query, saved.query); assert.deepEqual(submissions, [saved.query]); }
  finally { await renderer.act(async () => tree?.unmount()); }
});

function searchHelpers() {
  const src = read(SEARCH);
  const scope = vm.createContext({ Date, URLSearchParams, fuzzyMatchScore, isVenueOpenAtMinutes, parseBuyInBounds: discoverySearch.parseBuyInBounds });
  vm.runInContext(src.slice(src.indexOf('const US_STATES ='), src.indexOf('// ─── Painted system'))
    + ';this.helpers={openThisEvening,parseNaturalLanguageQuery,overlapsWindow,timeWindowRange,venueMatchesStakes,collectSearchVenuePages,tourMatchesDiscoveryFilters,venueNameMatchScore};', scope);
  return scope.helpers;
}

test('actual overlay save surface preserves valid filter-only documents and excludes stale/loading/error state', async () => {
  const require = createRequire(import.meta.url); const React = require('react'); const renderer = require('react-test-renderer'); const ts = require('typescript');
  const source = read(SEARCH);
  const start = source.lastIndexOf('{phase ===', source.indexOf('kind="search" context="global-search"'));
  const end = source.indexOf('/>}', start) + 2;
  const expression = source.slice(start + 1, end);
  const compiled = ts.transpileModule(`const render = () => (${expression});`, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  const saved = { schemaVersion: 1, query: '', filters: { state: 'NV', game: 'NLH', stakes: '', date: '', type: 'venues' }, location: { city: 'Las Vegas', state: 'NV' } };
  const captured = []; let tree;
  const SavePlayerPlan = (props) => { captured.push(props.document); return React.createElement('button', {}, 'Save Search To Account'); };
  const render = (overrides = {}) => new Function('React', 'SavePlayerPlan', 'phase', 'isLoading', 'searchError', 'localQuery', 'savedSearchRef', 'nlIntent', `${compiled}\nreturn render();`)(React, SavePlayerPlan, overrides.phase || 'results', !!overrides.loading, !!overrides.error, overrides.query || '', { current: overrides.stale ? { ...saved, query: 'Old Query' } : saved }, null);
  try {
    await renderer.act(async () => { tree = renderer.create(React.createElement('div', {}, render())); });
    assert.equal(tree.root.findByType('button').props.children, 'Save Search To Account'); assert.deepEqual(captured.at(-1), saved);
    for (const state of [{ loading: true }, { error: true }, { stale: true }, { phase: 'input' }]) {
      await renderer.act(async () => tree.update(React.createElement('div', {}, render(state)))); assert.equal(tree.root.findAllByType('button').length, 0);
    }
  } finally { await renderer.act(async () => tree?.unmount()); }
});

test('actual search parser keeps stakes, cities and longest state identity without keyword pollution', () => {
  const { parseNaturalLanguageQuery: parse } = searchHelpers();
  const intent = parse('1/2 PLO tonight in West Virginia');
  assert.equal(intent.stateCode, 'WV');
  assert.equal(intent.cleanQuery, '');
  assert.equal(intent.timeWindow, 'today');
  assert.equal(intent.gameType, 'PLO');
  assert.deepEqual(Array.from(intent.stakes), [1, 2]);
  assert.equal(parse('Texas Holdem in Las Vegas').stateCode, null);
  assert.equal(parse('Texas Holdem in Las Vegas').cleanQuery, 'las vegas');
  assert.equal(parse('cash games in IL').cleanQuery, '');
  assert.equal(parse('poker near me').stateCode, null);
  assert.equal(parse('Virginia City NV').stateCode, 'NV');
  assert.equal(parse('Virginia City NV').cleanQuery, 'virginia city');
  assert.equal(parse("Hold'em tournaments in Chicago").gameType, 'NLH');
  assert.equal(parse("Hold'em tournaments in Chicago").tournament, true);
  assert.equal(parse("Hold'em tournaments in Chicago").cleanQuery, 'chicago');
});

test('a question about a place looks up the place, not a room with that whole name', () => {
  // "poker in tampa" answered No Results Found in a city with three rooms (2026-12-31).
  const { parseNaturalLanguageQuery: parse } = searchHelpers();
  for (const [asked, place] of [['poker in tampa', 'tampa'], ['poker rooms near reno', 'reno'], ['best poker rooms in las vegas', 'las vegas'], ['Where can I play poker in Tampa?', 'tampa'], ['card rooms in san jose', 'san jose'], ['casinos around biloxi', 'biloxi']]) {
    assert.equal(parse(asked).cleanQuery.toLowerCase(), place, asked);
  }
  for (const name of ['Silks Poker Room', 'Casino M8trix', 'The Lodge Poker Club', 'World Series of Poker']) assert.equal(parse(name).cleanQuery, name);
  const source = read(SEARCH);
  assert.match(source, /handleSubmit\(null, submittedRaw, \{ widerMiles: furthest \}\)/, 'nothing nearby looks further out before giving up');
  assert.match(source, /Showing Matches Within \$\{widenedTo\} Miles/, 'and says so');
});

test('spoken prompts remove only the question words, preserving the room, state, blind and guarantee filters', () => {
  const { parseNaturalLanguageQuery: parse } = searchHelpers();
  const game = parse('Find a $1/$3 game within 30 miles.');
  assert.equal(game.cleanQuery, '');
  assert.equal(game.miles, 30);
  assert.deepEqual(Array.from(game.stakes), [1, 3]);
  assert.equal(parse('Where can I play PLO tonight?').cleanQuery, '');
  assert.equal(parse('Where can I play PLO at Rivers tonight?').cleanQuery, 'rivers');
  const series = parse('SHOW ME POKER SERIES IN FLORIDA NEXT MONTH');
  assert.equal(series.cleanQuery, '');
  assert.equal(series.stateCode, 'FL');
  assert.equal(series.timeWindow, 'next_month');
  assert.equal(series.category, 'series');
  assert.equal(parse('Find a tournament with at least a $50,000 guarantee.').cleanQuery, '');
  assert.equal(parse('World Series of Poker').cleanQuery, 'World Series of Poker');
  assert.equal(parse('tournaments in ME').stateCode, 'ME');
  assert.equal(parse('POKER NEAR ME').stateCode, null);
});

test('tonight uses remaining published evening hours in the room timezone', () => {
  const { openThisEvening } = searchHelpers();
  const room = { timezone: 'America/Chicago', hours: '8pm - 1am' };
  const noon = new Date('2026-12-30T18:00:00Z');
  assert.equal(openThisEvening(room, noon), true);
  assert.equal(openThisEvening({ ...room, hours: '10am - 6pm' }, noon), false);
  assert.equal(openThisEvening({ ...room, hours: '7pm - 10pm' }, noon), true);
  assert.equal(openThisEvening({ ...room, hours: '7pm - 10pm' }, new Date('2026-12-31T04:30:00Z')), false);
  assert.equal(openThisEvening({ ...room, timezone: null }, noon), false);
  assert.equal(openThisEvening({ ...room, hours: null }, noon), false);
});

test('date and stake filters require actual published evidence, never unknown or normalized dates', () => {
  const { overlapsWindow, venueMatchesStakes } = searchHelpers();
  const range = { start: new Date(2026, 2, 1), end: new Date(2026, 2, 3) };
  assert.equal(overlapsWindow({}, range), false);
  assert.equal(overlapsWindow({ start_date: '2026-02-30' }, range), false);
  assert.equal(overlapsWindow({ start_date: '2026-03-01' }, range), true);
  assert.equal(venueMatchesStakes({ stakes_cash: ['$1/$2', '$2/$5'] }, [1, 2]), true);
  assert.equal(venueMatchesStakes({ stakes_cash: ['$1/$3'] }, [1, 2]), false);
  assert.equal(venueMatchesStakes({}, [1, 2]), false);
});

test('typing and stale submit errors cannot overwrite the newest search or revive cleared suggestions', () => {
  const src = read(SEARCH);
  const typing = src.slice(src.indexOf('const handleInputChange ='), src.indexOf('// Full search on submit'));
  assert.ok(typing.indexOf('clearTimeout(debounceRef.current)') < typing.indexOf('if (!val.trim())'));
  assert.match(typing, /\+\+submitSeqRef\.current/);
  assert.match(typing, /abortControllerRef\.current\.abort\(\)/);
  const submit = src.slice(src.indexOf('const handleSubmit ='), src.indexOf('const handleHistoryClick'));
  assert.match(submit, /signal\.aborted \|\| !isCurrentSubmit\(\)/);
  assert.match(submit, /catch \(err\) \{\s*if \(!isCurrentSubmit\(\)\) return;/);
  assert.match(submit, /if \(!isCurrentSubmit\(\)\) return;\s*\/\/ For tours/);
});

test('the actual submit callback refuses an older cached failure after a newer result', async () => {
  const src = read(SEARCH);
  const scope = vm.createContext({ Date, URLSearchParams, AbortController, console, clearTimeout, fuzzyMatchScore });
  const pending = [];
  const state = {};
  Object.assign(scope, {
    radius: 50,
    localQuery: '', userLocation: null, inputRef: { current: null },
    submitSeqRef: { current: 0 }, savedSearchRef: { current: null }, debounceRef: { current: null }, abortControllerRef: { current: null },
    // The live-tables catalog and the daily schedule are answered at once
    // (an empty feed), so every venue read below keeps its position in `pending`.
    cachedFetch: url => (/\/api\/poker\/(live-tables|daily-tournaments)/.test(url)
      ? Promise.resolve(url.includes('live-tables') ? { venues: [] } : { byTimeSlot: {} })
      : new Promise((resolve, reject) => pending.push({ url, resolve, reject }))),
    matchTours: () => [], matchSeries: () => [], loadCatalog: async () => true, useCallback: fn => fn,
    recentScope: ':account:test', recentSearches: [], setRecentSearches: () => {},
    ...discoverySearch, buildLiveCashGameIndex, findLiveCashGameEntry,
    viewerTodayIso: () => '2026-12-01', recordSearchGap: () => true, pnmDevice: () => 'phone', locationLabel: '',
  });
  for (const name of ['Phase', 'IsLoading', 'SearchError', 'MissingFilterCoverage', 'VisibleResultCount', 'NameMatchFallback', 'WidenedFrom', 'WidenedTo', 'CitySuggestions', 'DetailItem', 'NlIntent', 'SelectedIndex', 'VenueResults', 'TourResults', 'SeriesResults', 'DailyResults', 'LastNoResultKind']) {
    scope[`set${name}`] = value => { state[name] = value; };
  }
  vm.runInContext(src.slice(src.indexOf('const US_STATES ='), src.indexOf('// ─── Painted system'))
    + src.slice(src.indexOf('const handleSubmit ='), src.indexOf('const handleSuggestionClick ='))
    + ';this.submit=handleSubmit;', scope);
  const older = scope.submit(null, 'old venue');
  const newer = scope.submit(null, 'new venue');
  pending[1].resolve({ data: [{ id: 2, name: 'New Venue' }], has_more: false });
  await newer;
  pending[0].reject(new Error('Late Old Failure'));
  await older;
  assert.equal(state.SearchError, false);
  assert.equal(state.IsLoading, false);
  assert.equal(state.VenueResults[0].id, 2);
  const filtered = scope.submit(null, '1/2 PLO');
  pending[2].resolve({ data: [
    { id: 3, games_offered: ['PLO'], stakes_cash: ['$1/$2'] },
    { id: 4, games_offered: [], stakes_cash: ['$1/$2'] },
    { id: 5, games_offered: ['PLO'], stakes_cash: [] },
  ], has_more: false });
  await filtered;
  assert.equal(state.VenueResults.length, 1);
  assert.equal(state.MissingFilterCoverage, 2, 'combined filters retain the union of missing published evidence');

  const typo = scope.submit(null, '1/2 PLO Bellago in NV');
  pending[3].resolve({ data: [], has_more: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pending.length, 5, 'an empty exact name search must read the filtered published directory for typo suggestions');
  assert.match(pending[4].url, /state=NV/);
  assert.doesNotMatch(pending[4].url, /search=/);
  pending[4].resolve({ data: Array.from({ length: 200 }, (_, id) => ({ id, name: `Unrelated Room ${id}`, city: 'Reno' })), has_more: true, paging_source: 'database' });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(pending[5].url, /offset=200/);
  pending[5].resolve({ data: [{ id: 201, name: 'Bellagio', city: 'Las Vegas', games_offered: ['PLO'], stakes_cash: ['$1/$2'] }, { id: 202, name: 'Bellagio High Stakes', games_offered: ['PLO'], stakes_cash: ['$5/$10'] }], has_more: false, paging_source: 'database' });
  await typo;
  assert.equal(state.VenueResults.length, 1, 'a similar name never overrides the requested stakes or game type');
  assert.equal(state.VenueResults[0].id, 201);
  assert.equal(state.NameMatchFallback, true);

  const invalidated = scope.submit(null, 'Bellago');
  pending[6].resolve({ data: [], has_more: false });
  await new Promise(resolve => setImmediate(resolve));
  const latest = scope.submit(null, 'New Venue');
  pending[8].resolve({ data: [{ id: 999, name: 'New Venue' }], has_more: false });
  await latest;
  pending[7].reject(new Error('Late Fuzzy Fallback Failure'));
  await invalidated;
  assert.equal(state.SearchError, false);
  assert.equal(state.VenueResults[0].id, 999);
  assert.equal(state.NameMatchFallback, false);
  scope.savedSearchRef.current = { schemaVersion: 1, query: 'poker', filters: { state: 'NV', game: 'NLH', stakes: '1/2', date: 'tonight', type: 'venues' }, location: { city: 'Las Vegas', state: 'NV' } };
  const saved = scope.submit(null, 'poker');
  const savedRequest = pending.at(-1);
  const savedParams = new URL(savedRequest.url, 'https://smarter.poker').searchParams;
  assert.equal(savedParams.get('state'), 'NV'); assert.equal(savedParams.get('city'), 'Las Vegas');
  savedRequest.resolve({ data: [{ id: 1828, games_offered: ['NLH'], stakes_cash: ['1/2'] }, { id: 9, games_offered: ['PLO'], stakes_cash: ['1/2'] }], has_more: false });
  await saved;
  assert.equal(state.VenueResults.length, 1); assert.equal(state.VenueResults[0].id, 1828);
  assert.equal(state.TourResults.length, 0); assert.equal(state.SeriesResults.length, 0);
  assert.equal(state.NlIntent.timeWindow, 'today'); assert.deepEqual(Array.from(state.NlIntent.stakes), [1, 2]);
  scope.savedSearchRef.current = { schemaVersion: 1, query: '', filters: { state: 'NV', game: 'NLH', stakes: '', date: '', type: 'venues' }, location: { city: 'Las Vegas', state: 'NV' } };
  const beforeFiltered = pending.length;
  const filterOnly = scope.submit(null, '');
  assert.equal(pending.length, beforeFiltered + 1, 'filter-only saved search must execute the actual submit callback');
  assert.match(pending.at(-1).url, /state=NV/); assert.match(pending.at(-1).url, /city=Las\+Vegas/);
  pending.at(-1).resolve({ data: [{ id: 1828, games_offered: ['NLH'] }], has_more: false });
  await filterOnly;
  assert.equal(state.VenueResults[0].id, 1828);

  scope.savedSearchRef.current = null;
  scope.parseSmartDiscoveryQuery = () => ({openAfterMinutes:null});
  await scope.submit(null, 'tournaments near me');
  assert.equal(state.SearchError, 'distance');
  await scope.submit(null,'Tournaments near me in Florida');
  assert.equal(state.SearchError, 'distance');
  await scope.submit(null,'NLH within 20 miles');
  assert.equal(state.SearchError,'distance');
  scope.userLocation = {lat:41.7143,lng:-87.7516};
  for (const [miles,expected] of [[20,20],[100,50]]) {
    const near = scope.submit(null,'$1/$3 NLH within '+miles+' MI');
    const request = pending.at(-1);
    const params = new URL(request.url,'https://smarter.poker').searchParams;
    assert.equal(params.get('radius'),String(expected));
    assert.equal(params.get('search'),null);
    assert.equal(params.get('state'),null);
    request.resolve({data:[{id:42,games_offered:['NLH'],stakes_cash:['$1/$3']}],has_more:false});
    await near;
    assert.equal(state.VenueResults[0].id,42);
    assert.equal(state.NlIntent.openAfterMinutes,undefined);
  }

  scope.parseSmartDiscoveryQuery = parseSmartDiscoveryQuery;
  scope.matchTours = () => [{ id: 91 }];
  scope.matchSeries = () => [{ id: 92 }];
  const start = { venue_id: 1, buy_in: 99, event_date: '2026-12-04', start_time: '7 PM', game_type: 'PLO' };
  scope.cachedFetch = async url => {
    const params = new URL(url, 'https://smarter.poker').searchParams;
    if (url.includes('/venues?')) {
      assert.equal(params.has('search'), false);
      assert.equal(params.has('state'), false);
      assert.equal(params.get('radius'), '50');
      return { data: [{ id: 1, games_offered: ['NLH'] }], has_more: false };
    }
    return { tournaments: [start, { ...start, venue_id: 2 }, { ...start, buy_in: 100 },
      { ...start, game_type: 'NLH' }, { ...start, start_time: '6 PM' }, { ...start, event_date: '2026-12-03' }] };
  };
  await scope.submit(null, 'PLO tournaments under $100 near me on Friday after 6 PM');
  assert.equal(state.SearchError, false);
  assert.equal(state.DailyResults.matches.length, 1);
  assert.equal(state.DailyResults.matches[0], start);
  assert.equal(state.VenueResults.length + state.TourResults.length + state.SeriesResults.length, 0);

  const requests = [];
  scope.cachedFetch = async url => {
    const params = new URL(url, 'https://smarter.poker').searchParams;
    requests.push(params);
    if (url.includes('/venues?')) return { data: [{id: 1}], has_more: false };
    const event = { ...start, event_date: '2026-12-01', guaranteed: 50000 };
    return { tournaments: [event, { ...event, guaranteed: null }, { ...event, guaranteed: 49999 }, { ...event, venue_id: 2 }] };
  };
  await scope.submit(null, 'Find a tournament with at least a $50,000 guarantee within 30 miles.');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].has('search'), false);
  assert.equal(requests[1].get('minGuaranteed'), '50000');
  assert.ok(requests.every(p => p.get('radius') === '30'));
  assert.equal(state.DailyResults.matches.length, 1);
  assert.equal(state.DailyResults.matches[0].venue_id, 1);

  const next = new Date();
  const start_date = new Date(next.getFullYear(), next.getMonth()+1, 2, 12).toISOString().slice(0,10);
  let seriesQuery;
  scope.matchSeries = (query, limit, miles) => {
    seriesQuery = [query,miles];
    return [{id:3,state:'FL',start_date},{id:4,state:'GA',start_date},{id:5,state:'FL'}];
  };
  await scope.submit(null, 'Show me poker series in Florida next month within 100 miles.');
  assert.deepEqual(seriesQuery, ['',50]);
  assert.deepEqual(Array.from(state.SeriesResults, r => r.id), [3]);
  assert.equal(state.TourResults.length + state.VenueResults.length, 0);
  assert.equal(state.DailyResults, null);
  assert.equal(requests.length, 2, 'catalog-only search needs no venue request');
  // 2026-12-30: typed in Chicago, this found nothing while seven Florida
  // series were published. A named state replaces the player's own area.
  await scope.submit(null, 'Show me poker series in Florida next month.');
  assert.deepEqual(seriesQuery, ['', 'any']);
  assert.deepEqual(Array.from(state.SeriesResults, r => r.id), [3]);
  scope.userLocation = null;
  await scope.submit(null, 'poker series next month');
  assert.deepEqual(seriesQuery, ['', 'any'], 'with no area nothing is dropped for distance');
  scope.userLocation = {lat:41.7143,lng:-87.7516};

  // A room outside the area is found, and the player is told it was widened.
  const reads = [];
  const areaRead = scope.cachedFetch, areaSeries = scope.matchSeries, areaTours = scope.matchTours;
  scope.matchSeries = () => []; scope.matchTours = () => [];
  scope.cachedFetch = async url => {
    const params = new URL(url, 'https://smarter.poker').searchParams;
    reads.push(params);
    return { data: params.has('radius') ? [] : [{ id: 77, name: 'Bellagio' }], has_more: false };
  };
  await scope.submit(null, 'Bellagio');
  assert.equal(state.VenueResults[0].id, 77);
  assert.equal(state.WidenedFrom, 50);
  reads.length = 0;
  await scope.submit(null, 'reno, nv');
  assert.equal(reads[0].get('state'), 'NV');
  assert.equal(reads[0].get('search'), 'reno');
  assert.equal(reads[0].has('radius'), false);
  assert.equal(state.WidenedFrom, null);
  reads.length = 0;
  await scope.submit(null, 'Bellagio near me');
  // The area first, then as far as 150 miles, never the whole country.
  assert.ok(reads.every(p => ['50', '150'].includes(p.get('radius'))), 'near me stays near');
  assert.equal(reads[0].get('radius'), '50');
  assert.equal(state.VenueResults.length, 0);
  reads.length = 0;
  await scope.submit(null, 'Bellagio within 30 miles');
  assert.ok(reads.length && reads.every(p => p.get('radius') === '30'), 'a distance the player gave is never widened');
  scope.loadCatalog = async () => false;
  scope.cachedFetch = async () => ({ data: [], has_more: false });
  await scope.submit(null, 'poker series in Florida');
  assert.equal(state.SearchError, true, 'an unread series list is never reported as no results');
  scope.loadCatalog = async () => true;
  scope.cachedFetch = areaRead; scope.matchSeries = areaSeries; scope.matchTours = areaTours;
  const beforeUnsupported = requests.length;
  await scope.submit(null, "What tournaments can I still register for within an hour's drive?");
  assert.equal(state.SearchError, 'travel');
  await scope.submit(null, 'Tournaments with late registration open');
  assert.equal(state.SearchError, 'registration');
  await scope.submit(null, 'Tournaments within 121.5 miles');
  assert.equal(state.SearchError, 'distance');
  assert.equal(requests.length, beforeUnsupported);
  assert.equal(state.TourResults.length + state.VenueResults.length + state.SeriesResults.length, 0);
  assert.equal(state.IsLoading, false);
  scope.isVenueOpenAtMinutes = isVenueOpenAtMinutes;
  scope.cachedFetch = async url => {
    if (url.includes('/live-tables')) return {venues:[]};
    if (url.includes('/venues?')) return {data:[
      {id:1, games_offered:['PLO'], hours:'24 Hours', timezone:'America/Chicago'},
      {id:2, games_offered:['PLO'], hours:'8am - 4pm', timezone:'America/Chicago'},
      {id:3, games_offered:['PLO']},
      {id:4, games_offered:['NLH'], hours:'24 Hours', timezone:'America/Chicago'},
    ],has_more:false};
    return { tournaments: ['5:59 PM','6 PM','9 PM','TBD'].map(start_time =>
      ({ ...start, event_date:'2026-12-01', start_time })) };
  };
  await scope.submit(null, 'Where can I play PLO tonight?');
  assert.equal(state.SearchError, false);
  assert.deepEqual(Array.from(state.VenueResults, r => r.id), [1]);
  assert.equal(state.NlIntent.applied.evening, true);
  await scope.submit(null, 'Show me tournaments tonight.');
  assert.deepEqual(Array.from(state.DailyResults.matches, r => r.start_time), ['6 PM','9 PM']);
  assert.equal(state.DailyResults.unknown, 1);
});

test('saved search deep links preserve structured scope and open the actual search overlay', () => {
  const lobby = read(LOBBY);
  assert.match(lobby, /if \(params\.has\('pnm_planning'\)\) \{[\s\S]*?setShowGlobalSearch\(true\)/);
  assert.match(lobby, /const planning = new URLSearchParams\(window\.location\.search\)\.get\('pnm_planning'\)/);
  assert.match(lobby, /if \(planning\) params\.set\('pnm_planning', planning\)/);
  assert.match(read(SEARCH), /const restoredQuery = savedSearchRef\.current\?\.query \?\? searchQuery \?\? ''/);
  assert.match(read(SEARCH), /if \(restoredQuery \|\| savedSearchRef\.current\)/);
});

test('venue typo suggestions require every published name or city word and remain labelled', () => {
  const { venueNameMatchScore: score } = searchHelpers();
  assert.ok(Number.isFinite(score('Bellago Las Vgas', { name: 'Bellagio', city: 'Las Vegas' })));
  assert.equal(score('Bellago Chicago', { name: 'Bellagio', city: 'Las Vegas' }), Infinity);
  assert.equal(score('Las Las', { city: 'Las Vegas' }), Infinity);
  assert.equal(score('Unpublished Room', {}), Infinity);
  assert.equal(score('In', { name: 'Indianapolis Club' }), Infinity);
  const src = read(SEARCH);
  assert.match(src, /!venues\.length && apiQuery\.trim\(\)\.length >= 3/);
  assert.match(src, /Closest Published Venue And City Name Matches/);
  assert.match(src, /!isLoading && !searchError && nameMatchFallback/);
});

test('search exhausts published result pages before stakes filtering and refuses incomplete pages', async () => {
  const { collectSearchVenuePages } = searchHelpers();
  const first = { data: Array.from({ length: 200 }, (_, id) => ({ id })), total: 200, has_more: true };
  const calls = [];
  const rows = await collectSearchVenuePages(first, '/api/poker/venues?limit=200&offset=0&state=TX', async url => {
    calls.push(url);
    return { data: [{ id: 200, stakes_cash: ['1/2'] }], total: 1, has_more: false };
  }, () => true);
  assert.equal(rows.length, 201);
  assert.match(calls[0], /offset=200/);
  assert.match(calls[0], /state=TX/);
  await assert.rejects(() => collectSearchVenuePages(first, '/api/poker/venues?limit=200', async () => ({ success: false }), () => true), /Unavailable/);
  await assert.rejects(() => collectSearchVenuePages(first, '/api/poker/venues?limit=200', async () => first, () => true), /Incomplete/);
  assert.equal(await collectSearchVenuePages(first, '/api/poker/venues', async () => { throw new Error('Must Not Read'); }, () => false), null);
  const projected = await collectSearchVenuePages({ data: [], total: 0, has_more: true }, '/api/poker/venues?limit=200', async () => ({ data: [{ id: 201 }], total: 1, has_more: false }), () => true);
  assert.equal(projected[0].id, 201, 'an empty projected page is not underlying exhaustion');
  const legacyCalls = [];
  const legacy = await collectSearchVenuePages({ ...first, has_more: undefined }, '/api/poker/venues?limit=200', async url => { legacyCalls.push(url); return { data: [], total: 0 }; }, () => true);
  assert.equal(legacy.length, 200);
  assert.equal(legacyCalls.length, 1, 'legacy page-local totals never imply complete inventory');
  const fallbackCalls = [];
  const fallbackFirst = { ...first, paging_source: 'snapshot' };
  const fallback = await collectSearchVenuePages(fallbackFirst, '/api/poker/venues?limit=200', async url => {
    fallbackCalls.push(url);
    return { data: [{ id: 200 }], total: 1, has_more: false, paging_source: 'snapshot' };
  }, () => true);
  assert.equal(fallback.length, 201);
  assert.match(fallbackCalls[0], /listing_source=snapshot/);
  await assert.rejects(() => collectSearchVenuePages(fallbackFirst, '/api/poker/venues?limit=200', async () => ({ data: [], has_more: false, paging_source: 'database' }), () => true), /Source Changed/);
  await assert.rejects(() => collectSearchVenuePages({ data: [], degraded: true }, '/api/poker/venues', async () => null, () => true), /Unavailable/);
});

test('filter-only queries search the full event collection before applying dates', () => {
  const src = read(SEARCH);
  const scope = vm.createContext({ useCallback: fn => fn, catalogRef: { current: null }, pageSeries: [{ id: 1, name: 'Venetian DeepStack', start_date: '2026-10-10' }], pageTours: [{ id: 2 }], fuzzyMatchScore: () => 99 });
  Object.assign(scope, {localEvents, localTours, rooms: [], userLocation: null, radius: 50});
  vm.runInContext(src.slice(src.indexOf('const matchTours ='), src.indexOf('// Handle typing')) + ';this.matches={matchTours,matchSeries};', scope);
  assert.equal(scope.matches.matchSeries('', Infinity).length, 0);
  assert.equal(scope.matches.matchTours('', Infinity).length, 0);
  scope.radius = 'any';
  assert.equal(scope.matches.matchSeries('', Infinity)[0].id, 1);
  assert.equal(scope.matches.matchTours('', Infinity)[0].id, 2);
  scope.radius = 25;
  scope.userLocation = {lat:41.71,lng:-87.75};
  scope.pageSeries.push({id:3, latitude:41.72,longitude:-87.75});
  const tomorrow = new Date(Date.now()+86400000).toISOString().slice(0,10);
  const date = {start_date:tomorrow,end_date:tomorrow};
  scope.pageTours.push({id:4, stops:[{...date,latitude:41.73,longitude:-87.75},{...date,latitude:36,longitude:-115}]});
  assert.deepEqual(Array.from(scope.matches.matchSeries('', Infinity), s => s.id), [3]);
  const matches = scope.matches.matchTours('', Infinity);
  assert.deepEqual(Array.from(matches, t => t.id), [4]);
  assert.equal(matches[0].stops.length, 1);
  // The published list wins over the page's own narrowed one.
  scope.catalogRef.current = { series: [{ id: 31, state: 'FL' }], tours: [{ id: 32 }] };
  assert.deepEqual(Array.from(scope.matches.matchSeries('', Infinity, 'any'), s => s.id), [31]);
  assert.deepEqual(Array.from(scope.matches.matchTours('', Infinity, 'any'), s => s.id), [32]);
  assert.match(src, /readList\('\/api\/poker\/series\?upcoming=true&limit=200', 'series'\)/);
  assert.match(src, /const keyword = apiQuery \|\| '';/);
  const { parseNaturalLanguageQuery, tourMatchesDiscoveryFilters } = searchHelpers();
  assert.equal(parseNaturalLanguageQuery('tournaments tonight in Nevada').cleanQuery, '');
  const range = { start: new Date(2026, 9, 10), end: new Date(2026, 9, 11) };
  assert.equal(tourMatchesDiscoveryFilters({ stops_2026: [{ state: 'NV', start_date: '2026-10-10' }] }, 'NV', range), true);
  assert.equal(tourMatchesDiscoveryFilters({ stops_2026: [{ state: 'TX', start_date: '2026-10-10' }] }, 'NV', range), false);
  assert.equal(tourMatchesDiscoveryFilters({ stops_2026: [{ state: 'NV' }] }, 'NV', range), false);
  assert.equal(tourMatchesDiscoveryFilters({ stops: [{ state: 'NV', start_date: '2026-10-10' }] }, 'NV', range), true);
  assert.equal(tourMatchesDiscoveryFilters({ series_2027: [{ state: 'NV', start_date: '2027-02-10' }] }, 'NV', range), false);
  assert.equal(tourMatchesDiscoveryFilters({ stops_2027: [{ state: 'NV', start_date: '2027-02-10' }] }, 'NV', null), true);
  const api = read('pages/api/poker/venues.js');
  assert.match(api, /hasMore = !nearPoint && \(dbVenues \|\| \[\]\)\.length === maxResults/);
  assert.match(api, /hasMore = !nearPoint && venues\.length > offset \+ maxResults/);
  assert.match(api, /has_more: hasMore/);
  assert.match(api, /if \(req\.query\.listing_source !== 'snapshot'\) \{/);
  assert.match(api, /paging_source: pagingSource/);
  assert.match(api, /order\('id', \{ ascending: true \}\)/);
});

const GENERIC_CHROME = /<svg\b|(?:linear|radial|conic)-gradient\(|borderRadius|boxShadow|backdropFilter|WebkitBackdropFilter/;

test('global search is printed on painted console art, with no vector glyphs or fake materials', () => {
  const src = stripComments(read(SEARCH));
  assert.doesNotMatch(src, GENERIC_CHROME);
  assert.doesNotMatch(src, /ClockIcon|CardsIcon|MapIcon|TrophyIcon|TOUR_COLORS|VENUE_TYPE_STYLES/);
  assert.match(src, /import PokerNearMeConsole, \{ PokerNearMeConsoleIcon, PokerNearMePanelShell \} from '\.\/PokerNearMeConsole'/);
  // Result cards are the kit's three-slice result panel; the detail is one console.
  assert.match(src, /<PokerNearMePanelShell as="div" className=\{isSelected \? 'gso-result is-selected' : 'gso-result'\}/);
  assert.match(src, /<PokerNearMeConsole[\s\S]*?titleId="gso-detail-title"[\s\S]*?plates=\{plates\}/);
  // Recent searches print text only on the well: no per-row glyph of any kind.
  const recents = src.slice(src.indexOf('label="Recent Searches"'), src.indexOf('label="Cities"'));
  assert.ok(recents.length > 0 && recents.length < 1200, 'the recent-search block is found');
  assert.match(recents, /<span className="gso-well-row__text">\{formatStoredQuery\(rec\)\}<\/span>/);
  assert.doesNotMatch(recents, /PokerNearMeConsoleIcon|<svg/);
  // Stored lower-case queries print in Title Case with acronyms whole (WSOP).
  assert.match(src, /if \(QUERY_ACRONYMS\.has\(lower\)\) return lower\.toUpperCase\(\);/);
  assert.match(src, /if \(!src \|\| failed\) return null;/);
  assert.match(src, /safeImageUrl\(item\.logo_url\)/);
  // Copy printed from counts is Title Case.
  assert.doesNotMatch(src, /result\{totalResults !== 1 \? 's' : ''\}|venues - Tap A Pin|Search result map|Matching poker rooms/);
  assert.match(src, /\{totalResults === 1 \? 'Result' : 'Results'\}/);
  // The map scrolls with the results instead of pinning a clipped frame above them.
  const body = src.slice(src.indexOf('className="gso-console-body"'));
  assert.match(body, /<div className="pnm-global-search-map gso-map">/);
});

test('the nested detail never counts inert controls, and closing it restores the surface and focus', () => {
  const src = read(SEARCH);
  // The overlay trap skips anything inside an inert or aria-hidden ancestor.
  assert.match(src, /el => \(el\.offsetParent !== null \|\| el === document\.activeElement\)\s*&& !el\.closest\('\[inert\], \[aria-hidden="true"\]'\)/);
  // The opener is remembered before the surface goes inert ...
  assert.match(src, /const openDetail = useCallback\(\(item, type, opener\) => \{[\s\S]*?detailReturnFocusRef\.current = opener[\s\S]*?setDetailItem\(\{ item, type \}\)/);
  assert.match(src, /onClick=\{\(venue, e\) => openDetail\(venue, 'venue', e\?\.currentTarget\)\}/);
  // ... and when the detail clears, the stale aria-hidden is removed and focus returns.
  assert.match(src, /useEffect\(\(\) => \{\s*if \(detailItem\) return;[\s\S]*?surface\.removeAttribute\('aria-hidden'\);\s*surface\.removeAttribute\('inert'\);[\s\S]*?opener\.focus\(\);[\s\S]*?\}, \[detailItem\]\);/);
  // Pinned by the casino-realism contract and kept literally.
  assert.match(src, /className="gso-search-surface"[\s\S]*?aria-hidden=\{detailItem \? 'true' : undefined\}[\s\S]*?inert=\{detailItem \? '' : undefined\}/);
  assert.match(src, /function DetailModal[\s\S]*?useAccessibleDialog\(\{[\s\S]*?open: Boolean\(item\)/);
  assert.match(src, /ref=\{initialFocusRef\}[\s\S]*?aria-label="Close details"/);
});

test('the Search plate flows under the well on phones and is a real 44px target', () => {
  const css = read(SEARCH_CSS);
  const src = read(SEARCH);
  assert.doesNotMatch(css, /bottom:\s*-52px/);
  assert.doesNotMatch(css, /\.gso-console-submit\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.gso-console-header \{[\s\S]*?grid-template-columns: auto minmax\(0, 1fr\);[\s\S]*?\.gso-console-submit \{\s*grid-column: 2;\s*justify-self: end;/);
  assert.match(css, /\.gso-console-submit \{[^}]*height: 44px;[^}]*min-height: 44px;/);
  // Rendered in DOM order after the field; disabled (steel plate) for an empty query.
  assert.match(src, /<\/form>\s*\{\/\*[\s\S]*?\*\/\}\s*<button type="button" className="gso-console-submit" onClick=\{handleSubmit\} disabled=\{!localQuery\.trim\(\) && !savedSearchRef\.current\}>/);
  assert.match(css, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  // Clear keeps its 44px target inside the well.
  assert.match(css, /\.gso-console-form \.gso-clear \{[^}]*width: 44px !important;[^}]*height: 44px !important;/);
});

test('search states: loading announces, no results is not an error, an error is not "no results"', () => {
  const src = read(SEARCH);
  assert.match(src, /const \[searchError, setSearchError\] = useState\(false\);/);
  assert.match(src, /console\.warn\('\[GlobalSearch\] Venue search failed:', err\);\s*readFailed = true;\s*setVenueResults\(\[\]\);\s*setSearchError\(true\);/);
  assert.match(src, /\{!isLoading && searchError && \([\s\S]*?role="alert"[\s\S]*?Venue Search Unavailable[\s\S]*?handleSubmit\(null, localQuery\)/);
  assert.match(src, /\{!isLoading && !searchError && !hasResults && \([\s\S]*?No Results Found/);
  assert.match(src, /className="gso-skeletons" role="status" aria-live="polite"/);
});

test('global search keeps every behaviour it had', () => {
  const src = read(SEARCH);
  for (const pin of [
    /useModalHistory\(!!isOpen, onClose\)/,
    /safe-area-inset-top/,
    /acquireScrollLock\('PokerNearMeGlobalSearch'\)/,
    /if \(e\.key === 'Escape' && !e\.defaultPrevented\) \{\s*if \(detailItem\) setDetailItem\(null\);\s*else onClose\?\.\(\);/,
    /dispatchEvent\(new Event\('pnm:close-map-fullscreen'\)\)/,
    /localStorage\.setItem\('pnm_recent_searches'/,
    /trackSearchEvent\('abandoned_search_query'/,
    /role="combobox" aria-expanded=\{phase === 'input'\} aria-autocomplete="list"/,
    /aria-activedescendant=\{activeDescendantId\}/,
    /role="dialog" aria-modal="true" aria-label="Search Poker Venues, Tours, and Series"/,
    /openNativeMaps\(\{[\s\S]*?mode: 'directions',/,
    /onNavigate=\{\(path\) => \{ setDetailItem\(null\); onClose\?\.\(\); router\.push\(path\); \}\}/,
    /const url = `\/api\/poker\/venues\?\$\{params\.toString\(\)\}`/,
    /key=\{venueResults\.length < 20 \? 'gso-map-nocluster' : 'gso-map-cluster'\}/,
    /href=\{`tel:\$\{String\(phone\)\.replace\(\/\[\^0-9\+\]\/g, ''\)\}`\}/,
  ]) assert.match(src, pin, String(pin));
});

test('search stylesheet is scoped, painted, hover-free and beats the legacy command layer', () => {
  const css = read(SEARCH_CSS);
  assert.doesNotMatch(css, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(css, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  for (const art of ['chrome-row.webp', 'chrome-active-v2.webp']) {
    assert.match(css, new RegExp(art.replace('.', '\\.')));
  }
  assert.doesNotMatch(css, /utility-well/, 'logo holders are chrome wells, not the retired painted utility well (2026-11-28)');
  // Every rule targets the overlay through its dialog scope (0,3,1 or more).
  const selectors = [...css.matchAll(/^([^@\s/}][^{]*)\{/gm)].map((m) => m[1].trim())
    .filter((s) => !/^(from|to|\d+%)/.test(s));
  const unscoped = selectors.filter((s) => !s.includes(".gso-console-overlay[role='dialog']") && s !== '.gso-visually-hidden');
  assert.deepEqual(unscoped, []);
  // The well keeps the art's own ratio and prints on the painted face.
  assert.match(css, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  // The detail sits on black: a transparent console body never shows art through.
  assert.match(css, /\.gso-detail-console \{[^}]*background: #010306 !important;/);
});

test('lobby: no voice option, no duplicate eyebrow, no delayed fade, honest counts', () => {
  const css = read(LOBBY_CSS);
  const overlay = read(OVERLAY);
  const lobby = read(LOBBY);
  // The eyebrow was CSS generated content; no rule may print it again.
  assert.doesNotMatch(stripComments(css), /DISCOVERY DECK/i);
  assert.doesNotMatch(css, /\.lobby-topbar::before/);
  assert.doesNotMatch(css, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  assert.doesNotMatch(css, /\.lobby-search-form \{[^}]*opacity: 0/);
  const live = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  assert.match(live, /:is\(a,button,select\):focus-visible \{\s*outline:3px solid #94deff!important/);
  assert.match(live, /:is\(\.pnm-explore,\.pnm-nearby\) :is\(a,button,select\),[\s\S]{0,400}?min-height:44px;/);
  assert.match(css, /\.pnm-lobby-page \{[^}]*touch-action: pan-y;/s);

  assert.doesNotMatch(overlay, /onVoiceClick|lobby-voice-btn|aria-label="Voice search"/);
  assert.match(overlay, /className="pnm-shortcuts"/);
  assert.match(overlay, /aria-label="Search radius"/);
  assert.match(overlay, /<DiscoveryArt index=\{index\}/);
  assert.doesNotMatch(overlay, /fetchPriority=/);
  // Unknown or unanswered counts are words in muted ink, never 0 and never coloured.
  assert.doesNotMatch(overlay, /liveGameCount \|\| 0|dailyCount \|\| 0|style=\{\{ color: stat\.color \}\}/);
  assert.match(overlay, /Checking Today’s Schedule/);
  assert.match(overlay, /Schedule Unavailable/);
  assert.match(overlay, /No Upcoming Tournaments Within/);
  assert.doesNotMatch(overlay, /platformCounts|totalVenueCount/);
  assert.doesNotMatch(overlay, /text-transform: uppercase;\s*\}\s*`\}<\/style>/);

  assert.doesNotMatch(lobby, /'Est\. Tables'|'Cash Tables'/);
  assert.match(lobby, /\? 'Approx\. Tables Going'/);
  assert.match(lobby, /\? 'Live \+ Estimated Tables'/);
  assert.match(lobby, /setPlatformCountsStatus\('ready'\)/);
  assert.match(lobby, /setDailyCountStatus\('ready'\)/);
  assert.match(lobby, /venueCount=\{totalVenueCount > 0 \? totalVenueCount : \(platformCountsStatus === 'loading' \? null : 'Unknown'\)\}/);
  // The first paint is painted art, not a generic shimmer card.
  assert.doesNotMatch(lobby, /className="pnm-skel"/);
});

test('lobby keeps its route, SEO, sounds, telemetry and sheets', () => {
  const lobby = read(LOBBY);
  for (const pin of [
    /<HubPageSummary page="poker-near-me" \/>/,
    /canonical="\/hub\/poker-near-me\/lobby"/,
    /jsonLd=\{LOBBY_JSON_LD\}/,
    /<section id="pnm-lobby-main"/,
    /Skip To Poker Near Me Choices/,
    /import \{ playClickSound, playPanelOpenSound, playPanelCloseSound \}/,
    /useModalHistory\(showPanel && !!panelContent, closePanel\)/,
    /useModalHistory\(showLoginPrompt, closeLoginPrompt\)/,
    /useModalHistory\(showEnablePopup, closeEnablePopup\)/,
    /useModalHistory\(showManualLocation, closeManualLocation\)/,
    /onSearchBarClick=\{\(\) => setShowGlobalSearch\(true\)\}/,
  ]) assert.match(lobby, pin, String(pin));
  assert.doesNotMatch(lobby, /VoiceSearch|showVoiceSearch|handleVoiceResult|voiceDialogRef|voiceScrim/);
  assert.doesNotMatch(lobby, /&times;/);
  // Lobby status toasts are printed on the painted panel, in Title Case.
  assert.match(lobby, /className="pnm-lobby-toast pnm-lobby-toast--location"/);
  assert.match(lobby, /className="pnm-lobby-toast pnm-lobby-toast--geofence"/);
  assert.match(lobby, /'Geofence Alerts Could Not Start On This Device\.'/);
  assert.match(lobby, /aria-label="Dismiss geofence notice"/);
});

test('all Poker Near Me page owners remove the recognizer import, floating option and voice dialog hooks', () => {
  for (const file of [LOBBY, 'pages/hub/poker-near-me/[pnmTab].js', OVERLAY,
    'src/components/poker-near-me/lobby/useLobbyInteractionController.js']) {
    assert.doesNotMatch(stripComments(read(file)), /VoiceSearch|showVoiceSearch|onVoiceClick|voiceDialogRef|voiceCloseBtnRef|voiceScrim|normalizeVoiceFilters|SpeechRecognition/,
      `${file} must not load or wire a removed voice option`);
  }
});

test('actual lobby overlay has no voice option while pointer, keyboard search, GPS and all destinations stay wired', async () => {
  const require = createRequire(import.meta.url);
  const React = require('react');
  const renderer = require('react-test-renderer');
  const ts = require('typescript');
  const compiled = ts.transpileModule(read(OVERLAY), {
    fileName: 'LobbyOverlay.jsx', compilerOptions: {
      jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const primitives = {
    PokerNearMeConsoleIcon: ({ name }) => React.createElement('span', { 'data-icon': name }),
    PokerNearMePanelShell: ({ children, as = 'section', ...props }) => React.createElement(as, props, children),
  };
  const componentRequire = (name) => {
    if (name === 'react') return React;
    if (name === '../PokerNearMeConsole') return primitives;
    if (name === '../../../lib/poker-near-me/localDiscovery.mjs') return require('../src/lib/poker-near-me/localDiscovery.mjs');
    if (name === '../../../lib/poker-near-me/tournamentPage.mjs') return require('../src/lib/poker-near-me/tournamentPage.mjs');
    if (name === '../../../lib/poker-near-me/lobbyGames.mjs') return require('../src/lib/poker-near-me/lobbyGames.mjs');
    if (name === '../../../lib/poker-near-me/worthTheDrive.mjs') return require('../src/lib/poker-near-me/worthTheDrive.mjs');
    if (name === '../TournamentTogether') return {HowDidItGo: () => null, AlertPrompt: () => null};
    if (name === '../PokerIdentityMark') return () => null;
    if (name === '../ArrivalAsk') return () => null;
    if (name === '../TonightPick') return () => null;
    if (name === '../../../lib/poker-near-me/tonightPick.mjs') return require('../src/lib/poker-near-me/tonightPick.mjs');
    if (name === '../NearestRooms') return {NearbyPokerNights: () => null};
    if (name === '../../../lib/poker-near-me/liveCashGameData') return { cashGameCountLabel: () => 'Approx. 3 Tables' };
    if (name === '../PokerNearMeFamilyNav') return {DiscoveryArt: ({index})=>React.createElement('span',{'data-art':index})};
    if (name === './ManualSearch.module.css') return { search: 'manual-search' };
    if (name === '../pnm-utils') return {getVenueLogoUrl: v => v.logo_url};
    return require(name);
  };
  new Function('require', 'module', 'exports', compiled)(componentRequire, module, module.exports);
  let search = 0; let gps = 0; let radius = 0; let tree;
  const destinations = [];
  try {
    await renderer.act(async () => {
      tree = renderer.create(React.createElement(module.exports.default, {
        radius: 25, onRadiusChange: v => { radius = v; },
        searchQuery: 'Las Vegas NLH', gpsActive: false, gpsLoading: false,
        onSearchBarClick: () => { search++; }, onGpsClick: () => { gps++; },
        onPodSelect: (id) => destinations.push(id),
        // A stale caller cannot bring the removed option back.
        onVoiceClick: () => { throw new Error('Removed voice callback invoked'); },
      }));
    });
    assert.doesNotMatch(JSON.stringify(tree.toJSON()), /Voice|SpeechRecognition|lobby-voice/);
    const searchControl = tree.root.findByProps({ 'aria-label': 'Las Vegas NLH' });
    assert.equal(searchControl.type, 'button', 'native Enter and Space activation');
    assert.equal(searchControl.props.type, 'button');
    assert.equal(searchControl.props.tabIndex, undefined);
    await renderer.act(async () => {
      searchControl.props.onClick();
      tree.root.findByProps({ 'aria-label': 'Use GPS location' }).props.onClick();
      tree.root.findByProps({ 'aria-label': 'Search radius' }).props.onChange({target:{value:'50'}});
    });
    assert.equal(search, 1); assert.equal(radius, 50); assert.equal(gps, 1);
    const links = tree.root.findByType('nav').findAllByType('a');
    assert.deepEqual(links.map(link => link.props.href), ['/hub/poker-near-me/live-games','/hub/events-calendar','/hub/poker-near-me/venues']);
    for (const link of links) {
      assert.match(link.props.href, /^\/hub\//);
      await renderer.act(async () => link.props.onClick({ button: 0, preventDefault() {} }));
    }
    assert.deepEqual(destinations, ['livegames', 'calendar', 'nearme']);
    const chosen = [];
    await renderer.act(async () => tree.update(React.createElement(module.exports.default, {
      manual:true, onGpsClick:assert.fail, onPin:()=>chosen.push('pin'), onManualLocation:()=>chosen.push('zip'),
    })));
    assert.doesNotMatch(JSON.stringify(tree.toJSON()), /GPS|Use My Location/);
    for (const label of ['Enter ZIP Code','Drop A Pin']) {
      tree.root.findAllByType('button').find(button => button.props.children === label).props.onClick();
    }
    assert.deepEqual(chosen, ['zip','pin']);
    const center = {lat:41.71,lng:-87.75};
    const rooms = [
      {id:45, name:'Local Room', stakes_cash:['$2/$5'], latitude:41.72, longitude:-87.75},
      {id:46, name:'Distant Room', stakes_cash:['$1/$3'], latitude:42.2, longitude:-87.75},
    ];
    await renderer.act(async () => tree.update(React.createElement(module.exports.default, {center, rooms, radius:10})));
    const games = tree.root.findAllByProps({className:'pnm-pick pnm-game'});
    assert.deepEqual(games.map(g => g.props.href), ['/hub/venues/45']);
    const content = JSON.stringify(tree.toJSON());
    assert.ok(content.indexOf('$2/$5') < content.indexOf('pnm-shortcuts'));
    assert.doesNotMatch(content, /Distant Room/);
    await renderer.act(async () => tree.update(React.createElement(module.exports.default, {rooms, radius:10})));
    assert.doesNotMatch(JSON.stringify(tree.toJSON()), /Local Room|Distant Room/);
  } finally {
    if (tree) await renderer.act(async () => tree.unmount());
  }
});

test('strict prices, guarantees and real-time evidence remain distinct from inclusive and catalog filters', () => {
  const { parseBuyInBounds, filterDailyTournamentRows, matchingCashGames, buyInLabel } = discoverySearch;
  const rows = [99, 100, 101].map(buy_in => ({ buy_in }));
  const amounts = q => filterDailyTournamentRows(rows, parseBuyInBounds(q)).matches.map(t => t.buy_in);
  assert.deepEqual(amounts('under $100'), [99]);
  assert.deepEqual(amounts('max $100'), [99, 100]);
  assert.deepEqual(amounts('over $100'), [101]);
  assert.deepEqual(amounts('at least $100'), [100, 101]);
  assert.deepEqual(amounts('$100 tournament'), [100]);
  assert.equal(buyInLabel(parseBuyInBounds('under $100')), 'Buy-In Under $100');
  assert.equal(parseSmartDiscoveryQuery('tournaments near me').stateCode, null);
  assert.equal(parseSmartDiscoveryQuery('tournaments in ME').stateCode, 'ME');
  assert.equal(parseSmartDiscoveryQuery('$10,000 GTD').minGuaranteed, 10000);
  assert.equal(parseBuyInBounds('over $10k GTD'), null);
  assert.equal(discoverySearch.minutesOfDay('20:12:00'), 1212);
  assert.equal(discoverySearch.minutesOfDay('29:62'), 1440);
  const observed = { game: '1/3 NL', tables_running: 1, observation_kind: 'observed' };
  const games = [observed, { ...observed, is_stale: true }, { ...observed, tables_running: 0 },
    { ...observed, observation_kind: 'catalog' }, { ...observed, observation_kind: 'estimated' }];
  const filters = { liveOnly: true, gameType: 'NLH', stakes: [1, 3] };
  assert.deepEqual(matchingCashGames({ games }, filters), [observed]);
  assert.deepEqual(matchingCashGames({ games, is_stale: true }, filters), []);
});

test('recent queries isolate guest and each account and reject invalid device data', () => {
  const src = read(SEARCH);
  const part = src.slice(src.indexOf('const recentScope ='),src.indexOf('    const syncGPS ='));
  const store = new Map([['pnm_recent_searches','["unknown owner"]'],['pnm_recent_searches:account:a','["private",null,1]']]);
  function recents(accountId) {
    const ctx = {accountId,localStorage:{getItem:k=>store.get(k)},setRecentSearches:rows=>{ctx.rows=Array.from(rows)}};
    vm.runInNewContext(part.replace('useEffect(() => {','') + ';syncRecents()',ctx);
    return ctx.rows;
  }
  assert.deepEqual(recents('a'),['private']);
  assert.deepEqual(recents('b'),[]);
  assert.deepEqual(recents(null),[]);
  store.set('pnm_recent_searches:guest','["guest"]');
  assert.deepEqual(recents(null),['guest']);
  store.set('pnm_recent_searches:account:a','{');
  assert.deepEqual(recents('a'),[]);
});
