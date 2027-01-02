import {gameCountdown,calendarLinks,calendarFile,playerSchedule} from '../src/lib/home-games/playerSchedule.mjs';
import { sendAnnouncement } from '../src/components/home-games/sendAnnouncement.mjs';
import assert from 'node:assert/strict';
import { readManageConsole } from './helpers/home-game-manage-source.mjs';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { publishPlannedHomeGameTournaments, submitHomeGameOccurrence } from '../src/lib/home-games/tournamentPublication.mjs';
import { homeGameSocialWriteAccess } from '../src/lib/home-games/socialPrivacyServer.mjs';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-22: the page's discovery request, row adapter and directory filters are the
// shared matcher (also used by the saved search alerts); the page fixture runs the real one.
import * as savedSearchMatch from '../src/lib/home-games/savedSearchMatch.mjs';
import * as searchFilters from '../src/lib/home-games/searchFilters.mjs';
import * as matchReasonsModule from '../src/lib/home-games/matchReasons.mjs';
import { GAME_TYPE_LABELS, FREQUENCY_LABELS, daysLabel, homeGameFaqs } from '../src/lib/home-games/homeGameSeo.mjs';
import * as homeLocations from '../src/lib/home-games/locationUtils.js';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


/**
 * Source contracts for the Home Games surfaces of Poker Near Me.
 *
 * Two kinds of assertion live here and they are deliberately different:
 *
 *   1. RESTORATION contracts pin what the 2026-09-29 #ClubArenaConsole pass
 *      fixed, so a later edit cannot quietly undo it.
 *   2. PRESERVATION contracts pin the privacy, auth and capacity rules that
 *      the pass had to leave untouched. They were true before it and they
 *      must stay true; they are here because a visual pass over these files
 *      is exactly the kind of change that breaks them by accident.
 *
 * Source contracts and isolated actual React page behavior run in the same
 * plain `node --test` lane. Browser location and transport are controlled locally.
 */

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const nodeRequire = createRequire(import.meta.url);

const PUBLIC_INDEX = 'pages/hub/home-games.js';
const NEAR_ME = 'pages/hub/home-games/near-me.js';
const PUBLIC_SLUG = 'pages/hub/home-games/[slug].js';
const HOST_DASHBOARD = 'pages/hub/home-games/[slug]/dashboard.js';
const LEGACY_INVITE = 'pages/home-game/[code].js';
const GEO_INDEX = 'pages/hub/home-games/in/index.js';
const GEO_STATE = 'pages/hub/home-games/in/[state]/index.js';
const GEO_CITY = 'pages/hub/home-games/in/[state]/[city].js';
const CMD_INDEX = 'pages/hub/commander/home-games/index.js';
const CMD_JOIN = 'pages/hub/commander/home-games/join.js';
const CMD_CREATE = 'pages/hub/commander/home-games/create.js';
const CMD_MANAGE = 'pages/hub/commander/home-games/[id]/manage.js';
const CMD_DETAIL = 'pages/hub/commander/home-games/[id].js';
const CMD_ROSTER = 'pages/hub/commander/home-games/[id]/roster.js';
const HOST_BUTTON = 'src/components/poker-near-me/HostHomeGameButton.jsx';
const HOME_GAME_CONSOLE_CSS = 'src/components/poker-near-me/PokerNearMeHomeGameConsole.module.css';
const HOME_GAME_DIRECTORY_CSS = 'src/styles/worlds/poker-near-me-home-games-directory.css';
const DISCOVER_API = 'pages/api/public/home-games/discover.js';
// 2026-12-22: the route answers with this core; the saved search alert sweep calls it in-process.
const DISCOVER_CORE = 'src/lib/home-games/discoverServer.mjs';
const MATCHER = 'src/lib/home-games/savedSearchMatch.mjs';

// `query` is the address the page opens on, `answer` what discovery returns.
// Typing pauses are run by hand (`pause`), so no test waits on a clock.
function homeGamesLocationFixture(saved = {}, { query = null, answer = () => [] } = {}) {
  const React = nodeRequire('react');
  const renderer = nodeRequire('react-test-renderer');
  const compiled = nodeRequire('typescript').transpileModule(read(PUBLIC_INDEX), {
    compilerOptions: { jsx: 2, module: 1, target: 7, esModuleInterop: true },
    fileName: PUBLIC_INDEX,
  }).outputText;
  const storage = new Map(Object.entries(saved));
  const window = new EventTarget();
  const gps = []; const reverse = []; const events = []; const discovery = [];
  window.addEventListener('sp_user_gps_updated', () => events.push('updated'));
  const component = () => null;
  const timers = new Map(); const visits = [];
  const router = { isReady: query != null, query: query || {}, push: path => visits.push(path), back() {},
    replace: async target => { router.query = target.query; } };
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, Date, Event, AbortController, URLSearchParams,
    setTimeout: run => { const id = {}; timers.set(id, run); return id; }, clearTimeout: id => timers.delete(id),
    window, navigator: { geolocation: { getCurrentPosition: (success, error) => gps.push({ success, error }) } },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    fetch: (url, options) => {
      if (url.startsWith('/api/public/home-games/discover?')) discovery.push({ url, options });
      if (url.startsWith('https://nominatim')) return new Promise((resolve, reject) => reverse.push({ resolve, reject, options, url }));
      return Promise.resolve(answer(url)).then(groups => ({ ok: true, json: async () => ({ success: true, groups, pagination: { has_more: false } }) }));
    },
    require(specifier) {
      if (specifier.endsWith('/useOriginPicker')) return { __esModule:true, default: () => ({manual:false, picker:null, open:assert.fail}) };
      if (specifier.endsWith('/manualOrigin.mjs')) return nodeRequire('../src/lib/poker-near-me/manualOrigin.mjs');
      if (specifier.endsWith('/localDiscovery.mjs')) return { savedDiscovery: () => null };
      if (specifier === 'react') return React;
      if (specifier === 'next/router') return { useRouter: () => router };
      if (specifier === 'next/dynamic') return () => props => React.createElement('fixture-map', props);
      if (specifier.endsWith('/NightDirectory')) return { NightBadges: component, useNightDirectory: rows => {
        const [prefs,setPrefs] = React.useState({});
        const matches = React.useMemo(() => savedSearchMatch.browseGames(rows, {}, { ...prefs, sort: 'preserve' }), [rows, prefs]);
        return { matches, controls: null, prefs, setPrefs };
      } };
      if (specifier.endsWith('/HomeGameTravel')) return { __esModule: true, default: props => React.createElement('fixture-travel', props) };
      if (specifier.endsWith('/HomeGameQuickFilters')) return { __esModule: true, default: props => React.createElement('fixture-filters', props) };
      if (specifier.endsWith('/HomeGameMatchmakerCard')) return { __esModule: true, default: props => React.createElement('fixture-matchmaker', props) };
      if (specifier.endsWith('/HomeGameCompare')) return { __esModule: true, COMPARE_LIMIT: 3, buyinLabel: () => '', default: props => React.createElement('fixture-compare', props) };
      if (specifier.endsWith('/searchFilters.mjs')) return searchFilters;
      if (specifier.endsWith('/viewerHeaders.mjs')) return { viewerHeaders: () => ({}) };
      if (specifier.endsWith('/matchReasons.mjs')) return matchReasonsModule;
      if (specifier.endsWith('/pnmToday.mjs')) return { viewerTimeZone: () => 'America/Chicago' };
      if (specifier.endsWith('/savedSearchMatch.mjs')) return savedSearchMatch;
      if (specifier.endsWith('/AvatarContext')) return { useAvatar: () => ({ user: null }) };
      if (specifier.endsWith('/authUtils')) return { getAccessToken: () => null };
      if (specifier.endsWith('/hubPageSchema')) return { hubProductSchema: () => ({}) };
      if (specifier.endsWith('/locationUtils')) return homeLocations;
      if (specifier.endsWith('/useDistanceUnit')) return { __esModule: true, default: () => 'mi' };
      if (specifier.endsWith('/constants.mjs')) return { formatRadiusOption: (mi, u) => (u === 'km' ? `${Math.round(mi * 1.60934)} km` : `${mi} mi`) };
      if (specifier.endsWith('/urls')) return { homeGameUrl: () => '/home-game' };
      if (specifier.endsWith('/pokerNearMeFavorites')) return { getVenueFavorites: async () => [], addVenueFavorite() {}, removeVenueFavorite() {} };
      if (specifier.endsWith('/VenueMap')) return { MapErrorBoundary: ({ children }) => children };
      if (specifier.endsWith('/HomeGameSeoFooterKit')) return { __esModule: true, default: () => null, MoreDetails: ({ children }) => children };
      if (specifier.endsWith('/LocationEnableModal')) return { __esModule: true, default: props => React.createElement('fixture-location-modal', props) };
      if (specifier.endsWith('/PokerNearMeConsole')) return {
        PokerNearMeConsoleIcon: component,
        PokerNearMePanelShell: ({ as = 'section', children, ...props }) => React.createElement(as, props, children),
      };
      return { __esModule: true, default: component };
    },
  }, { filename: PUBLIC_INDEX });
  let tree;
  const act = renderer.act;
  return {
    storage, window, gps, reverse, events, act, discovery,
    async mount() { await act(async () => { tree = renderer.create(React.createElement(module.exports.default)); }); },
    async unmount() { await act(async () => tree?.unmount()); },
    click(label) { return act(async () => tree.root.findAllByType('button').find(node => node.props['aria-label'] === label || node.findAllByType('span').some(span => span.children.includes(label))).props.onClick({ stopPropagation() {} })); },
    find(tag) { return tree.root.findByType(tag).props; },
    visits, router,
    box() { return tree.root.findAllByType('input').find(node => node.props.type === 'search').props; },
    type(value) { return act(async () => this.box().onChange({ target: { value } })); },
    submit() { return act(async () => tree.root.findAllByType('form').find(node => node.props.role === 'search').props.onSubmit({ preventDefault() {} })); },
    pause() { return act(async () => { const due = [...timers.values()]; timers.clear(); due.forEach(run => run()); }); },
    cards() { return tree.root.findAllByType('h3').map(node => node.children.join('')); },
    headings() { return tree.root.findAllByType('h2').map(node => node.children.join('')); },
    travel() { return tree.root.findByType('fixture-travel').props; },
    location() { return tree.root.findByType('fixture-map').props.userLocation; },
    label() { return tree.root.findAll(node => node.type === 'strong').map(node => node.children.join('')).at(-1); },
    modal() { return tree.root.findByType('fixture-location-modal').props; },
    async position(index, lat, lng) { await act(async () => gps[index].success({ coords: { latitude: lat, longitude: lng } })); },
    async geocode(index, city, state) { await act(async () => reverse[index].resolve({ json: async () => ({ address: { city, state } }) })); },
  };
}

test('actual Home Games Clear Location removes every saved location and survives a fresh mount', async () => {
  const saved = { 'sp-user-gps': JSON.stringify({ lat: 30.267, lng: -97.743, time: Date.now(), label: 'Austin, TX' }),
    pnm_last_location: 'stale', pnm_last_city: 'Austin', pnm_last_state: 'TX', pnm_last_selected_city: 'Austin', pnm_location_enabled: '1' };
  const fixture = homeGamesLocationFixture(saved);
  try {
    await fixture.mount(); assert.equal(fixture.label(), 'Austin, TX');
    await fixture.click('Clear Location'); assert.equal(fixture.location(), null);
    for (const key of Object.keys(saved).filter(key => key !== 'pnm_location_enabled')) assert.equal(fixture.storage.has(key), false, key);
    assert.equal(fixture.storage.get('pnm_location_enabled'), '0'); assert.equal(fixture.events.length, 1);
    await fixture.unmount(); await fixture.mount(); assert.equal(fixture.location(), null); assert.equal(fixture.gps.length, 0);
  } finally { await fixture.unmount(); }
});

test('actual Home Games clear invalidates delayed reverse geocoding and stale GPS permission errors', async () => {
  const fixture = homeGamesLocationFixture();
  try {
    await fixture.mount(); await fixture.click('Enable GPS'); await fixture.position(0, 30.267, -97.743);
    await fixture.click('Clear Location'); await fixture.geocode(0, 'Austin', 'Texas');
    assert.equal(fixture.location(), null); assert.equal(fixture.label(), 'GPS Not Enabled'); assert.equal(fixture.storage.has('sp-user-gps'), false);
    await fixture.click('Enable GPS');
    fixture.storage.delete('sp-user-gps'); await fixture.act(async () => fixture.window.dispatchEvent(new Event('sp_user_gps_updated')));
    await fixture.position(1, 34.05, -118.24); assert.equal(fixture.location(), null); assert.equal(fixture.reverse.length, 1);
    await fixture.act(async () => fixture.gps[1].error({ code: 1 })); assert.equal(fixture.modal().isOpen, false);
    await fixture.click('Enable GPS'); await fixture.act(async () => fixture.gps[2].error({ code: 1 }));
    assert.equal(fixture.modal().isOpen, true, 'current permission denial keeps the location help');
    await fixture.act(async () => fixture.modal().onRetry()); assert.equal(fixture.modal().isOpen, false); assert.equal(fixture.gps.length, 4);
  } finally { await fixture.unmount(); }
});

test('actual Home Games accepts only its newest GPS request and ignores callbacks after unmount', async () => {
  const fixture = homeGamesLocationFixture();
  try {
    await fixture.mount(); await fixture.click('Enable GPS'); await fixture.position(0, 30.267, -97.743);
    await fixture.click('Clear Location'); await fixture.click('Enable GPS'); await fixture.position(1, 41.878, -87.629);
    await fixture.position(0, 34.05, -118.24); assert.equal(fixture.reverse.length, 2, 'a superseded GPS callback never starts another lookup');
    await fixture.geocode(1, 'Chicago', 'Illinois'); await fixture.geocode(0, 'Austin', 'Texas');
    assert.equal(fixture.label(), 'Chicago, IL'); assert.equal(JSON.parse(fixture.storage.get('sp-user-gps')).lat, 41.88);
    await fixture.unmount(); await fixture.position(1, 34.05, -118.24);
    assert.equal(fixture.reverse.length, 2, 'unmounted GPS callback never starts another reverse lookup');
  } finally { await fixture.unmount(); }
});

test('actual Home Games unmount prevents delayed reverse geocoding from writing browser storage', async () => {
  const fixture = homeGamesLocationFixture();
  await fixture.mount(); await fixture.click('Enable GPS'); await fixture.position(0, 30.267, -97.743);
  await fixture.unmount(); await fixture.geocode(0, 'Austin', 'Texas');
  assert.equal(fixture.storage.has('sp-user-gps'), false); assert.equal(fixture.reverse[0].options.signal.aborted, true);
});

test('actual Home Games follows sibling storage clears while reverse geocoding is pending', async () => {
  const fixture = homeGamesLocationFixture();
  try {
    await fixture.mount(); await fixture.click('Enable GPS'); await fixture.position(0, 30.267, -97.743);
    const event = new Event('storage'); Object.defineProperty(event, 'key', { value: 'sp-user-gps' });
    await fixture.act(async () => fixture.window.dispatchEvent(event)); await fixture.geocode(0, 'Austin', 'Texas');
    assert.equal(fixture.location(), null); assert.equal(fixture.storage.has('sp-user-gps'), false);
  } finally { await fixture.unmount(); }
});

function runPublicHomeGameHandler(file, tables, query = {}, request = {}) {
  class Query {
    constructor(table) { this.table = table; this.filters = []; this.start = 0; this.end = null; this.one = false; }
    select() { return this; }
    update(values) { this.updates = values; return this; }
    insert(values) { this.inserted = values; return this; }
    eq(key, value) { this.filters.push((row) => row[key] === value); return this; }
    in(key, values) { this.filters.push((row) => values.includes(row[key])); return this; }
    gte() { return this; }
    lte() { return this; }
    not() { return this; }
    is() { return this; }
    or() { return this; }
    order() { return this; }
    ilike() { return this; }
    range(start, end) { this.start = start; this.end = end; return this; }
    limit(count) { this.end = this.start + count - 1; return this; }
    maybeSingle() { this.one = true; return this; }
    then(resolve, reject) {
      const fixture = tables[this.table] || [];
      if (fixture.error) return Promise.resolve({ data: null, error: fixture.error }).then(resolve, reject);
      // Match the installed page-post CHECK, not the different global-post enum.
      const mutation = this.inserted || this.updates;
      if (this.table === 'social_page_posts' && mutation?.visibility !== undefined
          && !['public', 'members', 'admins'].includes(mutation.visibility)) {
        return Promise.resolve({ data: null, error: { code: '23514' } }).then(resolve, reject);
      }
      if (this.inserted) {
        const row = { id: 'created-post', ...this.inserted };
        fixture.push(row);
        return Promise.resolve({ data: this.one ? row : [row], error: null }).then(resolve, reject);
      }
      let rows = fixture.filter((row) => this.filters.every((filter) => filter(row)));
      if (this.updates) rows = rows.map(row => ({ ...row, ...this.updates }));
      rows = rows.slice(this.start, this.end === null ? undefined : this.end + 1);
      return Promise.resolve({ data: this.one ? rows[0] || null : rows, error: null, count: rows.length }).then(resolve, reject);
    }
  }
  // hg_hosts_verified answers no verified hosts here.
  const supabase = { from: (table) => new Query(table), rpc: async () => ({ data: {}, error: null }) };
  const load = (path) => {
    const compiled = nodeRequire('@babel/core').transformSync(read(path), {
      babelrc: false, configFile: false,
      plugins: [nodeRequire.resolve('@babel/plugin-transform-modules-commonjs')],
    }).code;
    const module = { exports: {} };
    vm.runInNewContext(compiled, {
      module, exports: module.exports, process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://qualification.invalid', SUPABASE_SERVICE_ROLE_KEY: 'qualification-only-placeholder' } },
      console: { warn() {}, error() {} }, setTimeout, clearTimeout,
      require(specifier) {
        if (isServiceRoleKeySpecifier(specifier)) return SERVICE_ROLE_KEY_DOUBLE;
        if (specifier.endsWith('/supabaseServerClient')) return { createClient: () => supabase };
        if (specifier.endsWith('/apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
        if (specifier.endsWith('/apiErrorHandler')) return { reportApiError() {} };
        if (specifier.endsWith('/serverAuth')) return { getServerUserWithFallback: async () => ({ user: null }) };
        if (specifier.endsWith('/auth-middleware')) return { requireAuth: async () => request.authUser || null };
        if (specifier.endsWith('/publicOrigin.mjs')) return { canonicalPublicUrl: (value) => `https://smarter.poker${value}` };
        const resolved = new URL(specifier, new URL(path, root));
        return load(resolved.pathname.slice(root.pathname.length));
      },
    }, { filename: path });
    return module.exports;
  };
  const res = {
    headersSent: false, statusCode: 200, headers: {}, body: null,
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  return load(file).default({ method: 'GET', query, headers: {}, ...request }, res).then(() => res);
}

const publicGroupFixture = {
  id: 'group-a', name: 'Scoped Game', club_code: 'SHARE1', created_at: new Date().toISOString(), inactivity_hidden_sent_at: null, is_private: false,
  is_active: true, owner: { id: 'host-a', display_name: 'Host' },
};
const publicPageFixture = {
  id: 'page-a', slug: 'scoped-game', page_type: 'home_game', is_public: true,
  linked_entity_type: 'home_group', linked_entity_id: 'group-a',
};

test('editing a Home Games post cannot bypass a ban or publish private-group content', async () => {
  for (const status of ['pending', 'banned', 'approved']) {
    const response = await runPublicHomeGameHandler('pages/api/social/pages/posts.js', {
      social_pages: [publicPageFixture],
      commander_home_groups: [{ ...publicGroupFixture, owner_id: 'host-a', is_private: true }],
      commander_home_members: [{ group_id: 'group-a', user_id: 'member-a', status, role: 'member' }],
      social_page_posts: [{ id: 'post-a', page_id: 'page-a', author_id: 'member-a' }],
    }, {}, { method: 'PUT', authUser: { id: 'member-a' }, body: { id: 'post-a', content: 'Edited', visibility: 'public' } });
    assert.equal(response.statusCode, status === 'approved' ? 200 : 403);
    if (status === 'approved') assert.equal(response.body.data.visibility, 'members');
  }
});

test('private and unlisted Home Game page posts persist the actual members enum and never mirror publicly', async () => {
  for (const [isPrivate, isPublic] of [[true, true], [false, false], [false, true]]) {
    const tables = {
      social_pages: [{ ...publicPageFixture, owner_id: 'host-a', allow_member_posts: true, is_public: isPublic }],
      commander_home_groups: [{ ...publicGroupFixture, owner_id: 'host-a', is_private: isPrivate }],
      social_page_posts: [], social_posts: [],
    };
    const response = await runPublicHomeGameHandler('pages/api/social/pages/posts.js', tables, {}, {
      method: 'POST', authUser: { id: 'host-a' }, body: { page_id: 'page-a', content: 'Scoped Update', visibility: 'public' },
    });
    assert.equal(response.statusCode, 201);
    const isListed = !isPrivate && isPublic;
    assert.equal(response.body.data.visibility, isListed ? 'public' : 'members');
    assert.equal(tables.social_page_posts.length, 1, 'one durable page post');
    assert.equal(tables.social_posts.length, isListed ? 1 : 0, 'only approved public content can mirror');
  }
});

test('first game writes confirm only durable identifiers and never retry an unknown acknowledgment', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const cases = [
    [200, { event: { id } }, 'confirmed'],
    [200, { success: true }, 'unknown'],
    [200, { event: { id: true } }, 'unknown'],
    [503, { error: 'Unavailable' }, 'unknown'],
    [409, { error: 'Conflict' }, 'unknown'],
    [403, { error: 'Refused' }, 'rejected'],
  ];
  for (const [status, body, expected] of cases) {
    const calls = [];
    const result = await submitHomeGameOccurrence(async (url, init) => {
      calls.push({ url, init });
      return { ok: status < 300, status, json: async () => body };
    }, { group_id: 'group-a', address: 'Private Street', location_notes: 'Gate', notes_for_attendees: 'Side Door' }, 'scoped-token', 'same-operation');
    assert.deepEqual(JSON.parse(calls[0].init.body), { group_id: 'group-a', address: null });
    assert.equal(result.status, expected);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.headers['X-Idempotency-Key'], 'same-operation');
  }
  assert.equal((await submitHomeGameOccurrence(async () => { throw new Error('Disconnected'); }, {}, 'token', 'operation')).status, 'unknown');
  const source = read(CMD_CREATE);
  assert.match(source, /submitHomeGameOccurrence\(/);
  assert.match(source, /eventSubmissionLockRef\.current/);
  assert.match(source, /Review Saved Group Schedule/);
});

test('a code share link honors the linked page unlisting and bypasses schedule reads', async () => {
  const res = await runPublicHomeGameHandler('pages/api/public/home-game/[code].js', {
    commander_home_groups: [publicGroupFixture],
    social_pages: [{ ...publicPageFixture, is_public: false }],
    commander_home_games: [{ id: 'event-a', group_id: 'group-a', status: 'scheduled', title: 'Private Schedule' }],
  }, { code: 'SHARE1' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.group.is_private, true);
  assert.equal(res.body.data.upcoming_games.length, 0);
  assert.match(res.headers['Cache-Control'], /no-store/);
});

test('revoked listings expose only the invitation identity through either public profile', async () => {
  for (const [path, query] of [
    ['pages/api/public/home-game/[code].js', { code: 'SHARE1' }],
    ['pages/api/public/home-games/[slug].js', { slug: 'scoped-game' }],
  ]) {
    for (const blocked of [{ is_public: null }, { is_public: false }, { home_listing: { paused: true } }, { expired: true }]) {
      const result = await runPublicHomeGameHandler(path, {
        commander_home_groups: [blocked.expired ? { ...publicGroupFixture, inactivity_hidden_sent_at: '2026-12-01' } : publicGroupFixture],
        social_pages: [{ ...publicPageFixture, ...blocked, description: 'Unlisted details' }],
        commander_home_games: { error: { message: 'schedule must not be read' } },
      }, query);
      assert.equal(result.statusCode, 200);
      assert.equal(result.body.data.group.is_private, true);
      assert.equal(result.body.data.group.club_code, 'SHARE1');
      assert.equal(result.body.data.upcoming_games.length, 0);
      assert.doesNotMatch(JSON.stringify(result.body), /Unlisted details/);
    }
  }
});

test('past starts cannot fill the public profile window before future games are selected', async () => {
  const event = { group_id: 'group-a', status: 'scheduled', start_time: '19:00', timezone: 'UTC' };
  const atDay = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const games = Array.from({ length: 51 }, (_, i) => ({ ...event, id: 'old' + i, scheduled_date: atDay(-1) }));
  games.push(...Array.from({ length: 23 }, (_, i) => ({ ...event, id: 'live' + i, scheduled_date: atDay(i + 1) })));
  for (const [path, query] of [
    ['pages/api/public/home-game/[code].js', { code: 'SHARE1' }],
    ['pages/api/public/home-games/[slug].js', { slug: 'scoped-game' }],
  ]) {
    const result = await runPublicHomeGameHandler(path, {
      commander_home_groups: [publicGroupFixture], social_pages: [publicPageFixture], commander_home_games: games,
    }, query);
    assert.equal(result.statusCode, 200);
    assert.deepEqual(Array.from(result.body.data.upcoming_games, (g) => g.id), games.slice(51, 71).map(g => g.id));
  }
});

test('both public profile APIs distinguish missing groups from dependency failures', async () => {
  for (const [file, query] of [
    ['pages/api/public/home-game/[code].js', { code: 'SHARE1' }],
    ['pages/api/public/home-games/[slug].js', { slug: 'scoped-game' }],
  ]) {
    for (const failedTable of ['commander_home_groups', 'social_pages', 'commander_home_games', 'commander_home_rsvps']) {
      const tables = {
        commander_home_groups: [publicGroupFixture], social_pages: [publicPageFixture],
        commander_home_games: [{ id: 'event-a', group_id: 'group-a', status: 'scheduled', scheduled_date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) }],
        commander_home_rsvps: [],
      };
      tables[failedTable] = { error: { message: 'Sensitive Database Detail' } };
      const res = await runPublicHomeGameHandler(file, tables, query);
      assert.equal(res.statusCode, 503, `${file}: ${failedTable} outage is unavailable, not empty/not found`);
      assert.match(res.headers['Cache-Control'], /no-store/);
      assert.doesNotMatch(JSON.stringify(res.body), /Sensitive Database Detail/);
    }
  }
});

test('both public profiles include every RSVP party when publishing guest-aware capacity', async () => {
  for (const [file, query] of [
    ['pages/api/public/home-game/[code].js', { code: 'SHARE1' }],
    ['pages/api/public/home-games/[slug].js', { slug: 'scoped-game' }],
  ]) {
    const res = await runPublicHomeGameHandler(file, {
      commander_home_groups: [publicGroupFixture], social_pages: [publicPageFixture],
      commander_home_games: [{ id: 'event-a', group_id: 'group-a', status: 'scheduled', scheduled_date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) }],
      commander_home_rsvps: Array.from({ length: 1_005 }, (_, index) => ({
        id: `rsvp-${index}`, game_id: 'event-a', response: 'yes', bringing_guests: 2,
      })),
    }, query);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.upcoming_games[0].rsvp_seats, 3_015);
  }
});

test('discovery withholds unlisted groups and fails closed on publication-read errors', async () => {
  const tables = {
    commander_home_groups: [publicGroupFixture],
    social_pages: [{ ...publicPageFixture, is_public: false }],
  };
  const hidden = await runPublicHomeGameHandler(DISCOVER_API, tables);
  assert.equal(hidden.statusCode, 200);
  assert.equal(hidden.body.groups.length, 0);
  tables.social_pages = { error: { message: 'Sensitive Publication Error' } };
  const failed = await runPublicHomeGameHandler(DISCOVER_API, tables);
  assert.equal(failed.statusCode, 503);
  assert.match(failed.headers['Cache-Control'], /no-store/);
  assert.doesNotMatch(JSON.stringify(failed.body), /Sensitive Publication Error/);
});

test('a dense schedule cannot starve another group next-game card and seats include guests', async () => {
  // The next game is one that is still ahead, so the dates follow today.
  const ahead = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const tables = {
    commander_home_groups: [publicGroupFixture, { ...publicGroupFixture, id: 'group-b' }],
    social_pages: [publicPageFixture],
    commander_home_games: [
      ...Array.from({ length: 1_000 }, (_, index) => ({
        id: `a-${index}`, group_id: 'group-a', status: 'scheduled', scheduled_date: ahead(3), max_players: 9,
      })),
      { id: 'b-1', group_id: 'group-b', status: 'confirmed', scheduled_date: ahead(30), title: 'Next B', max_players: 9 },
    ],
    commander_home_rsvps: [{ id: 'rsvp-b', game_id: 'b-1', response: 'yes', bringing_guests: 3 }],
  };
  const res = await runPublicHomeGameHandler(DISCOVER_API, tables);
  assert.equal(res.statusCode, 200);
  const next = res.body.groups.find((group) => group.id === 'group-b');
  assert.equal(next.next_game_title, 'Next B');
  assert.equal(next.next_game_seats_left, 5);
  tables.commander_home_games = { error: { message: 'Schedule Failed' } };
  const failed = await runPublicHomeGameHandler(DISCOVER_API, tables);
  assert.equal(failed.statusCode, 503);
});

test('creation distinguishes confirmed, unconfirmed and undated tournament plans without retrying writes', async () => {
  const calls = [];
  const sb = { rpc(name, args) {
    calls.push({ name, args });
    if (args.p_name === 'Confirmed') return { data: '11111111-1111-4111-8111-111111111111', error: null };
    if (args.p_name === 'Unknown Ack') throw new Error('Transport Failed');
    if (args.p_name === 'Rejected') return { data: null, error: { message: 'Rejected' } };
    return { data: null, error: null };
  } };
  const result = await publishPlannedHomeGameTournaments(sb, 'group-a', [
    ...['Confirmed', 'Unknown Ack', 'Rejected', 'Empty Response'].map((name) => ({
      name, scheduled_date: '2026-11-01', scheduled_time: '19:00', buy_in: 100,
    })),
    { name: 'Undated Preference', recurring: true }, { name: '' },
  ]);
  assert.deepEqual(result.confirmed.map((plan) => plan.name), ['Confirmed']);
  assert.deepEqual(result.unconfirmed.map((plan) => plan.name), ['Unknown Ack', 'Rejected', 'Empty Response']);
  assert.deepEqual(result.unscheduled.map((plan) => plan.name), ['Undated Preference']);
  assert.equal(calls.length, 4, 'one invocation per dated plan, no retries');
  assert.ok(calls.every((call) => call.name === 'rpc_hg_create_tournament' && call.args.p_group_id === 'group-a'));
  const source = read(CMD_CREATE);
  assert.match(source, /setTournamentPublication\(await publishPlannedHomeGameTournaments/);
  assert.match(source, /tournamentPublication\.unconfirmed\.length > 0/);
  assert.match(source, /Review Saved Schedule/);
  assert.match(source, /groupSubmissionLockRef\.current \|\| createdGroup/);
  assert.doesNotMatch(source, /token\.substring|localStorage\.getItem\('smarter-poker-auth'\)\?\.slice/);
  assert.doesNotMatch(source, /Is Live\. Your Social Page Was Auto-Created/);
});

test('public social page/author reads cannot reveal Home Games posts after privacy or unlisting changes', async () => {
  const file = 'pages/api/social/pages/posts.js';
  for (const restriction of ['private', 'unlisted', 'inactive', 'paused', 'unknown']) {
    const tables = {
      social_pages: [{ ...publicPageFixture, is_public: restriction === 'unknown' ? null : restriction !== 'unlisted',
        home_listing: { paused: restriction === 'paused' } }],
      commander_home_groups: [{ ...publicGroupFixture, is_private: restriction === 'private', is_active: restriction !== 'inactive' }],
      social_page_posts: [{ id: 'post-a', page_id: 'page-a', author_id: 'host-a', visibility: 'public', is_approved: true, content: 'Restricted Content' }],
    };
    for (const query of [{ page_id: 'page-a' }, { author_id: 'host-a' }]) {
      const res = await runPublicHomeGameHandler(file, tables, query);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data.length, 0, `${restriction} must cover page and author lookups`);
    }
  }
});

test('Home Games social writes require an approved canonical member or host, not a pending/banned follower', async () => {
  for (const status of ['pending', 'banned', 'approved']) {
    const query = {
      select() { return this; }, eq() { return this; },
      maybeSingle: async () => ({ data: { status, role: 'co_host' }, error: null }),
    };
    const sb = { from: (table) => table === 'commander_home_groups' ? {
      select() { return this; }, eq() { return this; },
      maybeSingle: async () => ({ data: { id: 'group-a', owner_id: 'host-a', is_active: true, is_private: true }, error: null }),
    } : query };
    const result = await homeGameSocialWriteAccess(sb, publicPageFixture, 'member-a');
    assert.equal(result.allowed, status === 'approved');
    assert.equal(result.staff, status === 'approved');
    assert.equal(result.public, false, 'private groups never mirror globally');
  }
  const posts = read('pages/api/social/pages/posts.js');
  assert.match(posts, /homeGameSocialWriteAccess\(getSupabase\(\), page, author_id\)/);
  assert.match(posts, /if \(!homeAccess.allowed\) return res.status\(403\)/);
  assert.match(posts, /if \(homeAccess.public && data && data.is_approved/);
  const feed = read('pages/api/social/feed.js');
  assert.match(feed, /homeGamePagePublicFlags\(mirroredPages/);
  assert.match(feed, /homePageFlags.get\(post.metadata.source_page_id\) !== true\) continue/);
});

/* ═══════════════════════════════════════════════════════════════════════════
   1. RESTORATION — what this pass fixed
   ═══════════════════════════════════════════════════════════════════════════ */

test('every Home Games route renders exactly one main landmark in every state', () => {
  // The harness measured mains: 0 on the Commander index and on the host
  // dashboard's loading and refusal states. A landmark that only exists on the
  // happy path is not a landmark.
  const dashboard = read(HOST_DASHBOARD);
  const loadingBlock = dashboard.slice(
    dashboard.indexOf('if (loading) return ('),
    dashboard.indexOf('if (err) return (')
  );
  const errBlock = dashboard.slice(
    dashboard.indexOf('if (err) return ('),
    dashboard.indexOf('  return (\n    <>')
  );
  assert.ok(loadingBlock.includes('<main'), 'dashboard loading state must carry <main>');
  assert.ok(errBlock.includes('<main'), 'dashboard host/co-host refusal must carry <main>');

  // Counted on the CLOSING tag: several of these files write "<main>" inside
  // a comment while explaining themselves, and a landmark audit must not be
  // fooled by prose.
  // One landmark per RENDERED STATE, so a file with N early-return states
  // closes N of them. The legacy invite route has four (loading, request
  // failure, not found, loaded); the Commander detail, manage and roster
  // consoles each carry their pre-content states plus the console itself.
  const expected = new Map([
    [LEGACY_INVITE, 4],
    [CMD_DETAIL, 4], // Loading, no answer with a retry, not found, and the room.
    [CMD_MANAGE, 4], // Loading, unavailable access check, denied, and the console.
    [CMD_ROSTER, 3], // Loading, failed access/read with retry, and the authorized roster.
  ]);
  for (const file of [
    PUBLIC_INDEX, NEAR_ME, GEO_INDEX, GEO_STATE, GEO_CITY,
    CMD_CREATE, CMD_INDEX, CMD_JOIN, LEGACY_INVITE,
    CMD_DETAIL, CMD_MANAGE, CMD_ROSTER,
  ]) {
    assert.equal(
      (read(file).match(/<\/main>/g) || []).length,
      expected.get(file) ?? 1,
      `${file} must close one <main> per rendered state`
    );
  }
});

test('the legacy invite route prints its pre-content states on the painted chassis', () => {
  const src = read(LEGACY_INVITE);
  assert.ok(
    src.includes("import PokerNearMeConsole from '../../src/components/poker-near-me/PokerNearMeConsole'"),
    'legacy invite route must use the painted Poker Near Me chassis'
  );
  // Loading, request-failed and not-found are three different truths.
  assert.ok(src.includes('title="Loading Invite"'), 'loading state');
  assert.ok(src.includes('title="Invite Did Not Load"'), 'request-failure state');
  assert.ok(src.includes('title="Home Game Not Found"'), 'not-found state');
  // Each of the three is an <h1>; the route rendered none before.
  assert.equal((src.match(/titleAs="h1"/g) || []).length, 3, 'each state needs its own h1');
  // The failure state is recoverable without a page reload.
  assert.ok(src.includes('setReloadToken'), 'request failure must offer a retry');
  assert.ok(
    /loadError/.test(src) && src.includes("setLoadError('We Could Not Load This Home Game Just Now.')"),
    'a failed request must not be reported as a missing game'
  );
});

test('the public game detail server-error state is painted and its copy is intact', () => {
  const src = read(PUBLIC_SLUG);
  assert.ok(src.includes('title="Temporarily Unavailable"'));
  assert.ok(src.includes('titleId="hgs-server-error-title"'));
  // The Title Case fixer capitalised the letter after an HTML entity and
  // shipped "We Couldn&apos;T Load". Written without the contraction the
  // failure mode cannot recur.
  assert.ok(!src.includes('Couldn&apos;T'), 'the entity-capitalisation bug must stay fixed');
  assert.ok(src.includes('We Could Not Load This Home Game Right Now.'));
});

test('Home Games manual fields and public Back action retain 44px touch floors above the global cascade', () => {
  const css = read(HOME_GAME_CONSOLE_CSS);
  // Global body.world-poker-near-me :is(input, select, textarea) has
  // specificity 0,2,2 and sets 42px. A lone module class loses to it.
  assert.match(css, /\.page\s+\.fieldWell\s+\.fieldControl\s*\{[^}]*min-height:\s*44px/s);
  const near = read(NEAR_ME);
  assert.match(near, /<select\s+aria-label="Search Home Games By State"/);
  assert.match(near, /<input\s+aria-label="Search Home Games By City"/);
  const detail = read(PUBLIC_SLUG);
  assert.match(detail, /<button\s+type="button"\s+aria-label="Back To Previous Page"[^\n]*className="hgs-back-btn"/);
  assert.match(detail, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(detail, /window\.history\.back\(\) : router\.push\('\/hub\/poker-near-me\/venues'\)/);
});

test('the public vouch disclosure keeps a 44px target on desktop and mobile', () => {
  const detail = read(PUBLIC_SLUG);
  const owner = detail.match(/\.hgs-vouch-count-btn\{([^}]+)\}/);
  assert.ok(owner, 'the vouch disclosure keeps its route-owned rule');
  assert.match(owner[1], /min-width:44px/);
  assert.match(owner[1], /min-height:44px/);
  assert.match(owner[1], /box-sizing:border-box/);
  assert.match(owner[1], /justify-content:center/);
  assert.match(detail, /className="hgs-vouch-count-btn"[\s\S]*?Player' : 'Players'\} Vouched/);
});

test('near-me is dressed as Poker Near Me, not as Club Commander', () => {
  const src = read(NEAR_ME);
  assert.ok(src.includes('PokerNearMePanelShell'), 'states ride the painted panel');
  assert.ok(src.includes('titleAs="h1"') && src.includes('title="Home Games Near Me"'));
  // The flat vector icon family is gone; the kit paints every pictogram.
  assert.ok(!/from 'lucide-react'/.test(src), 'no flat vector icon family on this route');
  assert.ok(src.includes('PokerNearMeConsoleIcon'), 'pictograms come from the painted kit');
  // Every state this page can be in still exists.
  for (const marker of [
    "status === 'denied'",
    "status === 'error'",
    'isLoading &&',
    "groups.length === 0",
    'retryLastSearch',
  ]) {
    assert.ok(src.includes(marker), `near-me lost its ${marker} state`);
  }
});

test('the public directory and its companion states load painted route-owned chrome', () => {
  const app = read('pages/_app.js');
  const index = read(PUBLIC_INDEX);
  const directoryCss = read(HOME_GAME_DIRECTORY_CSS);
  const companionCss = read(HOME_GAME_CONSOLE_CSS);

  assert.ok(app.includes("import '../src/styles/worlds/poker-near-me-home-games-directory.css';"));
  assert.match(index, /PokerNearMeConsole/);
  assert.match(index, /PokerNearMePanelShell/);
  assert.match(index, /<PnmImageHeader route="home-games"/);
  assert.match(index, /className="hgd-select-well"/);
  assert.match(directoryCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(directoryCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(companionCss, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  for (const source of [index, directoryCss, companionCss]) {
    assert.doesNotMatch(source, /painted-controls-v1\/(?:button-(?:primary|secondary)\.png|search-well\.webp)/, 'no retired painted plate or well (2026-11-27)');
  }
});

test('the public directory pages every result and keeps its distance promises', () => {
  const index = read(PUBLIC_INDEX);
  const route = read(DISCOVER_API);
  const api = read(DISCOVER_CORE);
  const matcher = read(MATCHER);

  assert.match(index, /while \(hasMore && pageCount < DISCOVERY_MAX_PAGES\)/, 'the directory consumes every API page');
  assert.equal(savedSearchMatch.DISCOVERY_MAX_PAGES, 501);
  assert.match(index, /params\.set\('offset', String\(offset\)\)/);
  assert.match(index, /json\?\.pagination\?\.has_more === true/);
  // The request itself is built once, in the matcher the page and the alerts share.
  assert.match(index, /new URLSearchParams\(discoveryParams\(\{ filters, search: searchQuery \}, userLocation(?:, \{ keepRadius: manualOnly\(\) \})?\)\)/);
  assert.match(matcher, /Math\.min\(Number\(filters\.radius\) \|\| 100, 500\)/);
  assert.doesNotMatch(index + matcher, /Math\.min\(Number\(filters\.radius\)[^)]*, 150\)/);
  assert.match(matcher, /radius !== 'Any'/, 'Any is nationwide rather than a hidden 150-mile radius');
  assert.deepEqual(savedSearchMatch.discoveryParams({ search: '', filters: { radius: 'Any', selectedState: 'all' } }, { lat: 1, lng: 2 }), { limit: '100' });
  assert.deepEqual(savedSearchMatch.discoveryParams({ search: '', filters: { radius: 900, selectedState: 'all' } }, { lat: 1, lng: 2 }),
    { limit: '100', lat: '1', lng: '2', radius_miles: '500' });
  assert.match(index, /Object\.keys\(US_STATES_BY_CODE\)\.sort\(\)/, 'every state remains selectable');

  assert.match(route, /await discoverHomeGames\(getSupabase, req\.query\)/);
  assert.match(api, /const rawOffset = safeQ\(params\.offset\)/);
  assert.match(api, /\.range\(offset, offset \+ limit\)/, 'non-GPS queries expose stable paging');
  assert.match(api, /\.order\('id', \{ ascending: true \}\)/, 'equal member counts have a stable tiebreaker');
  assert.match(api, /has_more: hasMore/);
  assert.match(api, /next_offset: hasMore \? offset \+ limit : null/);
});

test('GPS discovery behavior pages and returns more than 500 in-radius groups', async () => {
  const babel = nodeRequire('@babel/core');
  const compiled = babel.transformSync(read(DISCOVER_API), {
    babelrc: false,
    configFile: false,
    plugins: [nodeRequire.resolve('@babel/plugin-transform-modules-commonjs')],
  }).code;
  const rows = Array.from({ length: 650 }, (_, index) => ({
    id: `group-${String(index).padStart(4, '0')}`,
    name: `Home Game ${index}`,
    description: '',
    tagline: '',
    city: 'Tucson',
    state: 'AZ',
    latitude: 32.2 + index * 0.000001,
    longitude: -110.9,
    default_game_type: 'nlh',
    default_stakes: '1/2',
    typical_buyin_min: 100,
    typical_buyin_max: 300,
    frequency: 'weekly',
    typical_day: 'friday',
    typical_time: '19:00',
    member_count: 650 - index,
    games_hosted: 1,
    cover_photo_url: null,
    profile_photo_url: null,
    club_code: null,
    owner_id: null,
    profiles: null,
  }));
  const groupRanges = [];

  class Query {
    constructor(table) {
      this.table = table;
      this.start = 0;
      this.end = null;
      this.rowLimit = null;
    }
    select() { return this; }
    eq() { return this; }
    is() { return this; }
    or() { return this; }
    gte() { return this; }
    lte() { return this; }
    not() { return this; }
    ilike() { return this; }
    in() { return this; }
    order() { return this; }
    range(start, end) {
      this.start = start;
      this.end = end;
      if (this.table === 'commander_home_groups') groupRanges.push([start, end]);
      return this;
    }
    limit(value) {
      this.rowLimit = value;
      return this;
    }
    then(resolve, reject) {
      let data = [];
      if (this.table === 'commander_home_groups') {
        const end = this.end == null ? rows.length : this.end + 1;
        data = rows.slice(this.start, end);
        if (this.rowLimit != null) data = data.slice(0, this.rowLimit);
      }
      return Promise.resolve({ data, error: null }).then(resolve, reject);
    }
  }

  // hg_hosts_verified answers no verified hosts here.
  const supabase = { from: (table) => new Query(table), rpc: async () => ({ data: {}, error: null }) };
  const module = { exports: {} };
  const context = {
    module,
    exports: module.exports,
    require(specifier) {
      if (isServiceRoleKeySpecifier(specifier)) return SERVICE_ROLE_KEY_DOUBLE;
      if (specifier.endsWith('/supabaseServerClient')) return { createClient: () => supabase };
      if (specifier.endsWith('/apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
      if (specifier.endsWith('/apiErrorHandler')) return { reportApiError: () => undefined };
      if (specifier.endsWith('/geoDirectoryServer.mjs')) return nodeRequire('../src/lib/home-games/geoDirectoryServer.mjs');
      if (specifier.endsWith('/publicScheduleServer.mjs')) return nodeRequire('../src/lib/home-games/publicScheduleServer.mjs');
      if (specifier.endsWith('/listingOptions.mjs')) return nodeRequire('../src/lib/home-games/listingOptions.mjs');
      if (specifier.endsWith('/hostVerification.mjs')) return nodeRequire('../src/lib/home-games/hostVerification.mjs');
      if (specifier.endsWith('/discoverServer.mjs')) return nodeRequire('../src/lib/home-games/discoverServer.mjs');
      if (specifier.endsWith('/playerBlocks.server.mjs')) return nodeRequire('../src/lib/home-games/playerBlocks.server.mjs');
      if (specifier.endsWith('/hostReliability.mjs')) return nodeRequire('../src/lib/home-games/hostReliability.mjs');
      throw new Error(`Unexpected import in discover handler: ${specifier}`);
    },
    console,
    process: { env: {} },
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(compiled, context, { filename: DISCOVER_API });
  const handler = module.exports.default;

  const foundIds = [];
  let offset = 0;
  let pageCount = 0;
  for (;;) {
    let body = null;
    const res = {
      headersSent: false,
      setHeader() {},
      status() { return this; },
      json(value) { body = value; return this; },
    };
    await handler({
      method: 'GET',
      query: {
        lat: '32.2',
        lng: '-110.9',
        radius_miles: '500',
        limit: '100',
        offset: String(offset),
      },
    }, res);
    assert.equal(body?.success, true);
    foundIds.push(...body.groups.map((group) => group.id));
    pageCount += 1;
    if (!body.pagination.has_more) break;
    offset = body.pagination.next_offset;
  }

  assert.equal(pageCount, 7);
  assert.equal(foundIds.length, 650);
  assert.equal(new Set(foundIds).size, 650);
  assert.ok(groupRanges.some(([start, end]) => start === 0 && end === 499));
  assert.ok(groupRanges.some(([start, end]) => start === 500 && end === 999));
});

test('Home Game cards always navigate, isolate nested keys, and explain signed-out saving', () => {
  const index = read(PUBLIC_INDEX);

  assert.match(index, /onVenueClick=\{\(venue\) => router\.push\(homeGameUrl\(venue\)\)/, 'marker uses the UUID-safe canonical URL');
  assert.match(index, /onNavigate=\{destination => router\.push\(destination \|\| homeGameUrl\(venue\)\)/, 'card uses the same canonical fallback');
  assert.match(index, /seatLink = hasNextGame && venue\.slug && venue\.next_game_id && !venue\.next_game_rsvp_closed\s*\? homeGameUrl\(\{ slug: venue\.slug, seat_event_id: venue\.next_game_id \}\) : null/);
  assert.match(index, /e\.stopPropagation\(\); if \(onNavigate\) onNavigate\(seatLink\)/);
  assert.match(index, /role="link"/);
  assert.match(index, /e\.target === e\.currentTarget && e\.key === 'Enter'/);
  assert.match(index, /favoriteRequiresSignIn=\{!userId\}/);
  assert.match(index, /aria-label=\{favoriteRequiresSignIn[\s\S]*?'Sign In To Save Home Game'/);
  // 2026-12-30: sign-in returns to the same search, not to the bare page.
  assert.match(index, /router\.push\(`\/auth\/login\?redirect=\$\{encodeURIComponent\(returnPath\)\}`\)/);
});

test('the kit never paints a bell where a page means a warning', () => {
  // painted-controls-v1/icon-alert.png is a notification bell. Using it for a
  // denied permission or a failed search said the wrong thing in chrome.
  const src = read(NEAR_ME);
  assert.ok(!src.includes('name="alert"'), 'no bell on a warning');
});

test('no Home Games surface moves a control on hover alone', () => {
  // A phone cannot hover, and a lift that a tap leaves stuck is a bug.
  for (const file of [PUBLIC_INDEX, PUBLIC_SLUG, HOST_DASHBOARD, LEGACY_INVITE, NEAR_ME]) {
    const src = read(file);
    for (const match of src.matchAll(/([^\n{}]*:hover[^\n{]*)\{([^}]*)\}/g)) {
      assert.ok(
        !/transform\s*:/.test(match[2]),
        `${file} moves ${match[1].trim()} on hover only`
      );
    }
  }
});

test('the loudest control on the public index delegates to the painted host action', () => {
  const src = read(PUBLIC_INDEX);
  const button = read(HOST_BUTTON);
  const css = read(HOME_GAME_CONSOLE_CSS);
  assert.ok(src.includes('<HostHomeGameButton className="hgd-host-action" />'));
  assert.match(button, /styles\.paintedActionPrimary/);
  assert.match(button, /styles\.hostAction/);
  const rule = css.slice(css.indexOf('.hostAction.hostAction {'), css.indexOf('.geofencePosition'));
  assert.match(rule, /min-height:\s*44px !important/);
  assert.match(rule, /chrome-(?:row|active-v2|readout|stat)\.webp/, 'the painted control is a #SMARTERDESIGN chrome rim (2026-11-27)');
  assert.match(css, /\.paintedAction:focus-visible/);
});

test('a button that can land inside a form declares its type', () => {
  const join = read(CMD_JOIN);
  const buttons = join.match(/<button[\s\S]{0,120}?>/g) || [];
  for (const b of buttons) {
    assert.ok(/type="(button|submit)"/.test(b), `commander join button missing type: ${b.slice(0, 60)}`);
  }
});

test('copy a player reads starts every word with a capital', () => {
  // The repo gate reads JsxText and a short list of attributes. None of these
  // strings is either, so they shipped in sentence case.
  const cases = [
    [PUBLIC_INDEX, 'mapEyebrow="Community Game Map"'],
    [PUBLIC_INDEX, "mapTitle={filters.tripCity ? 'Home Games On Your Trip' : 'Home Games Near You'}"],
    [PUBLIC_INDEX, 'Privacy Safe Locations'],
    [HOST_DASHBOARD, 'eyebrow="Host Operations"'],
    [HOST_DASHBOARD, 'status="Host Access Verified"'],
    [HOST_DASHBOARD, "'You Must Be A Host Or Co-Host To Open This Dashboard.'"],
    [LEGACY_INVITE, "'Private Group · Membership Required'"],
    [LEGACY_INVITE, "'Published Community Record'"],
    [CMD_INDEX, "'No Home Games Found'"],
    [CMD_INDEX, "'Be The First To Host A Game In Your Area'"],
    [NEAR_ME, "'Finding Your Location…'"],
    [NEAR_ME, "'Try A Different State Or City.'"],
  ];
  for (const [file, needle] of cases) {
    assert.ok(read(file).includes(needle), `${file} is missing ${needle}`);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   2. PRESERVATION — the rules this pass was not allowed to touch
   ═══════════════════════════════════════════════════════════════════════════ */

test('a private home game is never offered to a crawler', () => {
  // Both public routes that can render a private group must emit noindex.
  // /hub/home-games/[slug] got this in audit C-3; the legacy invite route,
  // which the reduced private payload also reaches, did not until this pass.
  assert.ok(read(PUBLIC_SLUG).includes('noindex={!!group.is_private}'), 'slug route');
  assert.ok(read(LEGACY_INVITE).includes('noindex={!!group.is_private}'), 'legacy invite route');
});

test('a private home game is never listed in the public geography directory', () => {
  for (const file of [GEO_INDEX, GEO_STATE, GEO_CITY]) {
    const src = read(file);
    assert.ok(src.includes('isGroupPubliclyVisible'), `${file} must apply the visibility rule`);
    assert.ok(src.includes("is_private"), `${file} must select is_private to apply it`);
    assert.ok(
      src.includes(".eq('is_public', true)"),
      `${file} must restrict social_pages to public rows`
    );
  }
});

test('mutable Home Game publication cannot retain an old public projection in a shared cache', () => {
  const src = read(PUBLIC_SLUG);
  assert.ok(
    src.includes("res.setHeader('Cache-Control', 'private, no-store')"),
    'private groups must not be edge-cached'
  );
  assert.ok(
    !/s-maxage|stale-while-revalidate/.test(src),
    'public-to-private changes must not leave stale public HTML'
  );
  for (const file of ['pages/api/public/home-game/[code].js', 'pages/api/public/home-games/[slug].js', DISCOVER_API]) {
    assert.ok(read(file).includes("res.setHeader('Cache-Control', 'private, no-store')"), file);
    assert.doesNotMatch(read(file), /s-maxage|stale-while-revalidate/);
  }
});

test('the secret invite credential never reaches a public surface', () => {
  // club_code is the share-safe code. invite_code is the membership
  // credential and belongs only to the host's own staff surface.
  for (const file of [PUBLIC_INDEX, NEAR_ME, PUBLIC_SLUG, HOST_DASHBOARD, GEO_INDEX, GEO_STATE, GEO_CITY]) {
    const src = read(file);
    for (const line of src.split('\n')) {
      if (!line.includes('invite_code')) continue;
      assert.ok(
        line.trimStart().startsWith('//') || line.trimStart().startsWith('*'),
        `${file} names invite_code outside a comment: ${line.trim()}`
      );
    }
  }
  // Exactly one owned surface prints it, and it is the host's manage page.
  assert.ok(readManageConsole().includes('group?.invite_code'), 'the host can still read their own code');
});

test('the seat request keeps its signed-out gate, its guest policy and its clamps', () => {
  const src = read(PUBLIC_SLUG);
  assert.ok(
    src.includes('router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`)'),
    'a signed-out visitor is sent to login, not silently dropped'
  );
  assert.ok(src.includes('?seatEvent='), 'and returns to the seat they picked');
  // Guests are opt-in per event and hard-clamped to ten.
  assert.ok(src.includes("seatEvent.allow_guests === true"), 'guests are opt-in');
  assert.ok(src.includes('Math.max(0, Math.min(10, Math.trunc(rawGuestLimit)))'), 'guest limit clamp');
  assert.ok(src.includes('guest_names'), 'guest names still travel with the request');
  assert.ok(src.includes('seatRequestLockRef'), 'the double-tap guard stays');
});

test('the seat list stays member-gated and the host is not asked to join their own game', () => {
  const src = read(PUBLIC_SLUG);
  assert.ok(src.includes('const canSeeSeatList = isOwnerViewing'), 'owner sees the grid');
  assert.ok(
    src.includes("['active', 'approved', 'owner', 'host'].includes(memberStatus)"),
    'and so does an approved member, and nobody else'
  );
});

test('the Commander management console keeps its ownership gate', () => {
  const src = read(CMD_MANAGE);
  const everyPart = readManageConsole();
  assert.ok(src.includes('const isGroupStaff ='), 'staff-ness is derived');
  assert.ok(
    src.includes("['owner', 'admin', 'co_host'].includes(viewerMembership.role)"),
    'and from an approved role, not from any membership row'
  );
  assert.ok(src.includes("viewerMembership.status === 'approved'"), 'status is checked with role');
  assert.ok(!/isHost\s*=\s*\{?true/.test(everyPart), 'isHost must never be hardcoded true again');
  assert.ok(src.includes('You Do Not Manage This Game'), 'the refusal state still exists');
  assert.ok(src.includes('noindex={true}'), 'a staff console is never indexed');
});

test('the host dashboard checks membership status as well as role', () => {
  const src = read(HOST_DASHBOARD);
  assert.ok(src.includes("from('commander_home_members')"), 'canonical membership table');
  assert.ok(src.includes(".select('role, status')"), 'status travels with role');
  assert.ok(src.includes("role = mem?.status === 'approved'"), 'a pending or banned admin row is not staff');
  assert.ok(src.includes('HOST_ROLES.includes(role)'), 'the host gate stays');
  assert.ok(src.includes('.maybeSingle()') && !src.includes('.single()'), 'maybeSingle, never single');
  assert.ok(src.includes('noindex, nofollow'), 'a host workspace is never indexed');
});

test('mutating home-game calls still carry an idempotency key', () => {
  const src = read('src/components/home-games/HomeGamesSeatReservation.jsx');
  // A retry of one action reuses that action's key (src/lib/home-games/seatClaim.mjs).
  assert.ok(src.includes("'X-Idempotency-Key': idempotencyKey || makeIdemKey()"), 'a retried claim must not double-seat');
});

test('the geography directory degrades to 503, never to a 500 or a lie', () => {
  for (const file of [GEO_INDEX, GEO_STATE, GEO_CITY]) {
    assert.ok(
      read(file).includes('homeGameDirectoryUnavailable'),
      `${file} must answer "come back shortly" when Supabase is down`
    );
  }
  // And the slug route says the same thing to a crawler rather than 500ing
  // a URL out of the index.
  const source = read(PUBLIC_SLUG);
  const ssr = source.slice(source.indexOf('export async function getServerSideProps'), source.indexOf('function formatStakesLine'));
  assert.match(ssr, /res\.statusCode = 503/);
  assert.doesNotMatch(ssr, /res\.statusCode = 500/);
});

test('actual Home Games SSR honors unavailable and non-cacheable publication responses', async () => {
  const source = read(PUBLIC_SLUG);
  const fn = source.slice(source.indexOf('export async function getServerSideProps'), source.indexOf('function formatStakesLine')).replace('export ', '');
  for (const status of [200, 429, 503]) {
    const context = { SITE_URL: 'https://smarter.poker', console: { warn() {} }, fetch: async () => ({ status, ok: status === 200, json: async () => ({ success: true, data: { group: { is_private: false } } }) }) };
    vm.createContext(context);
    vm.runInContext(`${fn}; this.load = getServerSideProps`, context);
    const headers = {};
    const res = { statusCode: 200, setHeader(key, value) { headers[key] = value; } };
    const out = await context.load({ params: { slug: 'scoped-game' }, req: { headers: {} }, res });
    assert.equal(headers['Cache-Control'], 'private, no-store');
    assert.equal(res.statusCode, status === 200 ? 200 : 503);
    assert.equal(out.props.serverError, status !== 200);
    if (status !== 200) assert.equal(headers['Retry-After'], '60');
  }
});


test('both host composers share a receipt-safe audience contract', async t => {
  const calls = [];
  const result = { members_notified: 3, followers_notified: 0, total: 3 };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({url, ...init});
    if (calls.length === 1) throw new Error('timeout');
    if (calls.length === 4) return Response.json({success:true});
    return Response.json({success:true,result});
  });
  const attempt = {};
  const draft = {groupId:'group', message:' Game night ', token:'test', audience:'members', push:false};
  await assert.rejects(sendAnnouncement(draft,attempt), /Unconfirmed/);
  assert.deepEqual(await sendAnnouncement(draft,attempt), result);
  assert.equal(calls[0].headers['X-Idempotency-Key'],calls[1].headers['X-Idempotency-Key']);
  assert.equal(calls[0].url,'/api/commander/home-games/groups/group/broadcast');
  assert.deepEqual(JSON.parse(calls[0].body),{title:'Announcement',body:'Game night',include_members:true,include_followers:false,push:false});
  await sendAnnouncement({...draft,audience:'followers',push:true},attempt);
  assert.notEqual(calls[2].headers['X-Idempotency-Key'],calls[1].headers['X-Idempotency-Key']);
  assert.deepEqual(JSON.parse(calls[2].body),{title:'Announcement',body:'Game night',include_members:false,include_followers:true,push:true});
  await assert.rejects(sendAnnouncement({...draft,audience:'both'},attempt), /Unconfirmed/);
  assert.equal(JSON.parse(calls[3].body).include_members,true);
  assert.equal(JSON.parse(calls[3].body).include_followers,true);
});

const game={id:'1',title:'Friday, Poker',status:'scheduled',scheduled_date:'2026-12-18',start_time:'21:00:00',end_time:'01:00:00',timezone:'America/Chicago',my_rsvp:'yes',address:'PRIVATE'};
test('room time, cross-midnight conflict, ignored cancellations and no false endpoint conflict',()=>{
  const slots=playerSchedule([game,{...game,id:'2',status:'cancelled'}, {...game,id:'3',scheduled_date:'2026-12-19',start_time:'00:00',end_time:'01:00'}, {...game,id:'4',scheduled_date:'2026-12-19',start_time:'01:00',end_time:null}]);
  assert.deepEqual(slots.map(s=>s.conflict),[true,true,false]);
  const file=calendarFile(slots[0]);
  assert.match(file,/DTSTART:20261219T030000Z/);
  assert.match(file,/DTEND:20261219T070000Z/);
  assert.ok(!file.includes('PRIVATE'));
});
test('never exports invalid local times or injects calendar fields',()=>{
  const [missing]=playerSchedule([{...game,scheduled_date:'2026-03-08',start_time:'02:30'}]);
  assert.equal(calendarFile(missing),null);
  const [safe]=playerSchedule([{...game,title:'Hi\r\nLOCATION:private'}]);
  assert.ok(!calendarFile(safe).includes('\r\nLOCATION:'));
});

test('personal text rechecks one recipient every time, isolates drafts and fails closed on stale access', async () => {
  const {composeText} = await import('../src/components/home-games/sendAnnouncement.mjs');
  let calls = 0;
  let data = {id:'m1',phone:'+12025550127'};
  const client = {rpc: async (fn, args) => {
    assert.equal(fn,'hg_personal_text');
    assert.deepEqual(args,{p_action:'number',p_group_id:'g1',p_member_id:'m1'});
    calls++;
    return {data};
  }};
  const open = android => composeText(client,'g1','m1','  A & B? #5\n✓  ',android);
  assert.equal(await open(false),'sms:+12025550127');
  assert.equal(await open(true),'sms:+12025550127?body=A%20%26%20B%3F%20%235%0A%E2%9C%93');
  for (const invalid of [{id:'other',phone:data.phone},{id:'m1',phone:data.phone+',+12025550128'},null]) {
    data = invalid;
    await assert.rejects(open(true));
  }
  await assert.rejects(composeText(client,'g1','m1',' ',true));
  assert.equal(calls,5);
});

test('public Home Game discovery uses verified pages and never serves private attendance', async () => {
  const tables = {
    commander_home_groups: [{ ...publicGroupFixture, requires_approval:false, invite_code:'private', settings:{address:'unlisted'} }],
    social_pages: [{...publicPageFixture, is_verified:true}],
    commander_home_games: [{group_id:'group-a',id:'event', status:'scheduled', scheduled_date:'2028-01-01',
      game_type:'PLO', stakes:'1/2', timezone:'America/Chicago', rsvps_closed:true, address:'secret'}],
  };
  const res = await runPublicHomeGameHandler(DISCOVER_API,tables);
  const row = res.body.groups[0];
  assert.equal(row.page_verified,true);
  assert.equal(row.requires_approval,false);
  assert.equal(row.next_game_type,'PLO');
  assert.equal(row.next_game_zone,'America/Chicago');
  assert.equal(row.next_game_stakes,'1/2');
  assert.equal(row.next_game_rsvp_closed,true);
  assert.doesNotMatch(JSON.stringify(row), /invite_code|address|friends|member_ids|secret/);
  tables.social_pages[0].is_verified=false;
  assert.equal((await runPublicHomeGameHandler(DISCOVER_API,tables)).body.groups[0].page_verified,false);
});

test('calendar providers honor room time and receive only title and times',()=>{
  const [night]=playerSchedule([{...game,title:'Friends & Guests?'}]);
  const {google,outlook}=calendarLinks(night);
  const params=new URL(google).searchParams;
  assert.equal(params.get('dates'),'20261219T030000Z/20261219T070000Z');
  assert.equal(params.get('text'),night.title);
  assert.equal(new URL(outlook).searchParams.get('enddt'),'2026-12-19T07:00:00.000Z');
  assert.doesNotMatch(google+outlook,/PRIVATE/);
  assert.equal(calendarLinks({start:null}),null);
  assert.equal(gameCountdown(90000000),'1 Day 1 Hour');
  assert.equal(gameCountdown(61000),'2 Minutes');
});

test('directory admits only explicitly advertised amenities and current host confirmations', async () => {
  const listing={ accepting:true, confirmed_at:new Date().toISOString(), amenities:['parking','invite_code','food','pets','mixed','social','pets_present','multiple_tvs'], privateNotes:'secret' };
  const tables={ commander_home_groups:[publicGroupFixture], social_pages:[{...publicPageFixture,home_listing:listing}] };
  const result=async()=> (await runPublicHomeGameHandler(DISCOVER_API,tables)).body.groups[0];
  const row=await result();
  assert.equal(row.new_players_welcome,true);
  assert.deepEqual([...row.amenities],['parking','food','pets','social','mixed','pets_present','multiple_tvs']);
  assert.doesNotMatch(JSON.stringify(row),/secret|invite_code/);
  listing.confirmed_at='2001-01-01';
  assert.equal((await result()).new_players_welcome,false);
  listing.paused=true;
  assert.equal(await result(),undefined);
});

test('closed games remain listed without bookable seats and partial pins are removed', async () => {
  for (const [fields, closed] of [[{rsvps_closed:true},true], [{rsvp_closes_at:'invalid'},true], [{rsvp_closes_at:'2020-01-01T00:00:00Z'},true], [{rsvp_closes_at:'2099-01-01T00:00:00Z'},false]]) {
    const tables = {
      commander_home_groups: [publicGroupFixture], social_pages: [publicPageFixture],
      commander_home_games: [{id:'ev',group_id:'group-a',status:'scheduled',max_players:8,
        scheduled_date:new Date(Date.now()+3*86400000).toISOString().slice(0,10),...fields}],
    };
    const directory = (await runPublicHomeGameHandler(DISCOVER_API,tables)).body.groups[0];
    assert.equal(directory.next_game_rsvp_closed,closed);
    assert.equal(directory.next_game_seats_left,closed ? null : 8);
    const byCode = await runPublicHomeGameHandler('pages/api/public/home-game/[code].js',tables,{code:'SHARE1'});
    assert.equal(byCode.body.data.upcoming_games[0].rsvp_closed,closed);
    for (const pin of [{approximate_lat:41.67321},{approximate_lng:-87.51234}]) {
      tables.commander_home_games[0] = {...tables.commander_home_games[0],approximate_lat:null,approximate_lng:null,...pin};
      const profile = await runPublicHomeGameHandler('pages/api/public/home-games/[slug].js',tables,{slug:'scoped-game'});
      const game = profile.body.data.upcoming_games[0];
      assert.equal(game.rsvp_closed,closed);
      assert.equal(game.approximate_lat,null);
      assert.equal(game.approximate_lng,null);
    }
  }
  const profile = read(PUBLIC_SLUG);
  assert.match(profile,/if \(seatRequestsClosed\(match\)\)[^;]+;\s*else setSeatEvent\(match\)/);
  assert.match(profile,/disabled=\{closed\}/);
  assert.match(read('src/components/home-games/TournamentList.jsx'),/disabled=\{t.rsvp_closed\}/);
});


test('Home Games sends only general locations to maps, discovery, storage and the geocoder', async () => {
  const fixture = homeGamesLocationFixture({'sp-user-gps': JSON.stringify({lat:41.87855,lng:-87.62943,label:'123 Private Way',time:Date.now()})});
  try {
    await fixture.mount();
    assert.equal(fixture.location().lat,41.88);
    assert.equal(fixture.label(),'General Location');
    await fixture.click('Clear Location');
    await fixture.click('Enable GPS');
    await fixture.position(0,30.26735,-97.74312);
    assert.equal(fixture.location().lat,30.27);
    const reverse = fixture.reverse[0];
    assert.deepEqual([...new URL(reverse.url).searchParams.values()],['30.27','-97.74','json','10']);
    assert.equal(reverse.options.referrerPolicy,'no-referrer');
    await fixture.geocode(0,'Austin','Texas');
    assert.equal(JSON.parse(fixture.storage.get('sp-user-gps')).lng,-97.74);
    assert.ok(fixture.discovery.length);
    for (const {url,options} of fixture.discovery) {
      assert.doesNotMatch(url,/41\.87855|87\.62943|30\.26735|97\.74312/);
      assert.equal(options.credentials,'omit');
      assert.equal(options.headers?.Authorization,undefined);
    }
  } finally { await fixture.unmount(); }
});

function publicRules(fetch) {
  const source = read(PUBLIC_SLUG);
  const code = source.slice(source.indexOf('function formatStakesLine('),source.indexOf('export default function PublicHomeGamePage'));
  const context = vm.createContext({
    fetch, SITE_URL:'https://smarter.poker', GAME_TYPE_LABELS, FREQUENCY_LABELS, daysLabel, homeGameFaqs,
    DEFAULT_EVENT_IMAGE:'image',stateCodeToSlug:homeLocations.stateCodeToSlug,deriveEventEndDate:value=>value,deriveOfferValidFrom:value=>value,
  });
  vm.runInContext(code,context);
  return context;
}

test('the public profile and search metadata agree on guests, closure and withheld events',()=>{
  const rules=publicRules();
  const page={slug:'friday',name:'Friday'},group={id:'group'};
  const game={id:'event',status:'scheduled',scheduled_date:'2099-01-01',buyin_min:60,format:'tournament',max_players:9,rsvp_yes:2,rsvp_seats:8};
  const event=patch=>rules.buildJsonLd({page,group,upcoming_games:[{...game,...patch}]}).find(row=>row['@type']==='Event');
  assert.equal(event({}).remainingAttendeeCapacity,1);
  assert.equal(event({}).offers.availability,'https://schema.org/InStock');
  assert.equal(event({rsvp_seats:9}).offers.availability,'https://schema.org/SoldOut');
  for(const patch of [{rsvps_closed:true},{rsvp_closed:true},{rsvp_closes_at:'invalid'},{rsvp_closes_at:'2020-01-01'}]) {
    assert.equal(event(patch).offers.availability,'https://schema.org/OutOfStock');
    assert.equal(event(patch).remainingAttendeeCapacity,0);
  }
  assert.equal(rules.buildJsonLd({page,group:{...group,is_private:true},upcoming_games:[game]}).length,0);
});

test('public sharing rechecks the same group, event and visibility without account credentials',async()=>{
  const page={slug:'friday',name:'Friday'},group={id:'g'},game={id:'event',status:'confirmed'};
  const data={page,group,upcoming_games:[game]};
  let live=data;
  const requests=[];
  const rules=publicRules(async(url,options)=>{
    requests.push({url,options});
    return {ok:true,json:async()=>({success:true,data:live})};
  });
  assert.equal(await rules.verifiedShare(page,group,game.id),true);
  assert.equal(requests[0].url,'/api/public/home-games/friday?preview=1');
  assert.equal(requests[0].options.credentials,'omit');
  assert.equal(requests[0].options.cache,'no-store');
  for(const patch of [{group:{id:'other'}},{page:{...page,name:'Renamed'}},{group:{...group,is_private:true}},
    {page:{...page,home_listing:{paused:true}}},{upcoming_games:[]},{upcoming_games:[{...game,rsvp_closed:true}]}]) {
    live={...data,...patch};
    assert.equal(await rules.verifiedShare(page,group,game.id),false);
  }
});

test('a seat receipt must belong to this event and pending requests cannot claim host confirmation',()=>{
  const {seatReceipt}=publicRules();
  const data={event:{id:'event'},rsvp:{response:'yes',is_confirmed:true},membership:{status:'approved'},wait_for_host_approval:false};
  const receipt=patch=>seatReceipt({success:true,data:{...data,...patch}},'event');
  assert.equal(receipt({}).confirmed,true);
  assert.equal(receipt({membership:{status:'pending'}}).confirmed,false);
  assert.equal(receipt({rsvp:{response:'waitlist',is_confirmed:true}}).confirmed,false);
  for(const patch of [{membership:null},{event:{id:'other'}},{rsvp:{}},{membership:{status:'banned'}}]) assert.equal(receipt(patch),null);
  const page=read(PUBLIC_SLUG);
  const submit=page.slice(page.indexOf('const submitSeatRequest = async'),page.indexOf('const isOwnerViewing'));
  assert.ok(submit.indexOf('seatRequestLockRef.current = true;')>=0);
  assert.ok(submit.indexOf('seatRequestLockRef.current = true;')<submit.indexOf('await getAccessToken()'));
  assert.match(submit,/finally\s*\{\s*seatRequestLockRef.current = false/);
  assert.match(page,/RoomProfile key=\{JSON\.stringify\(\[data\?\.page\?\.slug,data\?\.group\?\.id,!!data\?\.group\?\.is_private,identity\]/);
});

test('host conversation honors refusal and locks repeated taps', async () => {
  const profile = read(PUBLIC_SLUG);
  const body = profile.slice(profile.indexOf('  const handleMessageHost = async'), profile.indexOf('  const handleAddFriend = async'));
  const pushes = [], calls = [], alerts = [];
  const context = vm.createContext({
    host: { id: 'h' }, getAccessToken: async () => 'fake', mounted: { current: true },
    messageLockRef: { current: false }, setMessageBusy() {},
    fetch: async () => {
      calls.push('send');
      return { ok: false, json: async () => ({ success: false }) };
    },
    toast: { error: m => alerts.push(m) }, router: { push: u => pushes.push(u) },
  });
  vm.runInContext(body + ';this.run=handleMessageHost', context);
  await Promise.all([context.run(), context.run()]);
  assert.equal(calls.length, 1);
  assert.equal(pushes.length, 0);
  assert.equal(alerts.length, 1);
});

test('old addresses, GPS values and map links are filtered in public profiles, directory and social posts', async()=>{
  const tables={
    commander_home_groups:[{...publicGroupFixture,typical_buyin_min:0,description:'123 Main Street',tagline:'geo:41.1111,-87.1111'}],
    social_pages:[{...publicPageFixture,name:'Friday',description:'https://maps.app.goo.gl/secret'}],
    social_page_posts:[{page_id:'page-a',visibility:'public',is_approved:true,content:'44 River Drive',media_urls:['https://maps.apple.com/?q=secret']}],
    commander_home_games:[{id:'e',group_id:'group-a',scheduled_date:'2099-01-03',start_time:'19:00',timezone:'UTC',
      status:'scheduled',game_type:'PLO',title:'123 Main St',food_drinks:'41.1234,-87.1234',stakes:'$1/$2'}]
  };
  for(const [path,query] of [[DISCOVER_API,{}],['pages/api/public/home-games/[slug].js',{slug:'scoped-game'}],['pages/api/public/home-game/[code].js',{code:'SHARE1'}]]){
    const result=await runPublicHomeGameHandler(path,tables,query);
    assert.equal(result.statusCode,200,path);
    const data=result.body.data;
    const row=path===DISCOVER_API?result.body.groups[0]:data.group;
    assert.equal(row.typical_buyin_min,0);
    assert.equal(path===DISCOVER_API?row.next_game_stakes:data.upcoming_games[0].stakes,'$1/$2');
    assert.doesNotMatch(JSON.stringify(result.body),/123 Main|44 River|maps\.|geo:|41\.1234/);
    if(query.slug)assert.equal(data.posts[0].content,'Contact The Host Directly For The Address.');
  }
});

test('a player reviews changed terms before submitting, and a transferred profile cannot be shared',async()=>{
  const group={id:'g'},page={id:'p',slug:'friday',name:'Friday'};
  const chosen={id:'game',status:'scheduled',scheduled_date:'2099-01-01',start_time:'19:00',stakes:'1/2',max_players:9,allow_guests:true,guest_limit:2};
  const data={page,group,host:{id:'new'},upcoming_games:[chosen]};
  const rules=publicRules(async()=>({ok:true,json:async()=>({success:true,data})}));
  assert.equal(await rules.verifiedShare(page,group,chosen.id,'old'),false);
  assert.equal(await rules.verifiedShare(page,group,chosen.id,'new'),true);
  assert.equal(rules.sameSeatOffer(chosen,{...chosen,rsvp_seats:8}),true);
  for(const patch of [{id:'wrong'},{status:'cancelled'},{rsvps_closed:true},{scheduled_date:'2099-01-02'},
    {start_time:'21:00'},{stakes:'5/10'},{allow_guests:false},{guest_limit:1},{max_players:12}]){
    assert.equal(rules.sameSeatOffer(chosen,{...chosen,...patch}),false);
  }
});

test('a public join only unlocks a verified membership and only approved outcomes earn attribution',async()=>{
  const {homeGameJoinOutcome}=await import('../src/lib/home-games/joinOutcome.mjs');
  const source=read(PUBLIC_SLUG);
  const action=source.slice(source.indexOf('  const handleJoinGroup = async'),source.indexOf('  // ── Pick-a-Seat'));
  for(const [response,status] of [
    [{success:true},null],[{status:'banned'},null],[{status:'approved',membership:{status:'pending'}},null],
    [{membership:{status:'approved',group_id:'wrong'}},null],[{status:'pending'},'pending'],
    [{data:{membership:{status:'approved',group_id:'g',user_id:'user'}}},'approved']
  ]){
    const updates=[],stages=[],errors=[];
    const context=vm.createContext({joinBusy:false,joinLockRef:{current:false},currentUserId:'user',mounted:{current:true},
      getAccessToken:async()=>'session',data:{group:{id:'g',club_code:'share'}},supabase:{},ageConfirmed:true,
      ensurePlayerAge:async()=>{},setJoinBusy(){},setMembershipError(){},membershipRevision:{current:0},
      fetch:async()=>({ok:true,json:async()=>response}),homeGameJoinOutcome,recordOutcome:stage=>stages.push(stage),
      setMemberStatus:v=>updates.push(v),toast:{error:m=>errors.push(m),success(){}}});
    vm.runInContext(action+';this.run=handleJoinGroup',context);
    await Promise.all([context.run(),context.run()]);
    assert.deepEqual(updates,status?[status]:[]);
    assert.deepEqual(stages,status==='approved'?['join']:[]);
    assert.equal(errors.length,status?0:1);
  }
});

test('the source label survives a seat login and sends no raw URL, note or referral data',async()=>{
  const {readAttributionSource}=await import('../src/lib/home-games/powerPack.mjs');
  const page=read(PUBLIC_SLUG);
  const functions=page.slice(page.indexOf('  function sourceLabel()'),page.indexOf('  const [mutualRegulars'));
  const calls=[];
  const context=vm.createContext({sourceRef:{current:null},readAttributionSource,encodedSlug:'friday',
    window:{location:{search:'?src=pnm&secret=hidden'}},document:{referrer:'https://example.com/private'},
    currentUserId:'u',groupIdForMemberCheck:'g',groupIsPrivate:false,mounted:{current:true},supabase:{rpc:(...args)=>calls.push(args)}});
  vm.runInContext(functions,context);
  assert.equal(context.seatDestination('game'),'/hub/home-games/friday?seatEvent=game&src=pnm_directory');
  context.window.location.search='';
  context.recordOutcome('rsvp','game');
  context.groupIsPrivate=true;
  context.recordOutcome('join');
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[['hg_record_attribution',{p_group:'g',p_source:'pnm_directory',p_stage:'rsvp',p_game:'game'}]]);
  assert.match(page,/if \(receipt\.confirmed\) recordOutcome\('rsvp',seatEvent.id\)/);
});

test('a restored public page loses access on a paused listing or unverified response',async()=>{
  const initial={page:{name:'Friday',slug:'friday'},group:{id:'g'},upcoming_games:[]};
  let data=initial,revoked=false;
  const env=publicRules(async()=>{
    if(revoked) throw Error('offline');
    return {ok:true,json:async()=>({success:true,data})};
  });
  const listeners={};
  const target={addEventListener:(event,fn)=>{listeners[event]=fn},removeEventListener:event=>{delete listeners[event]}};
  let current,dispose;
  Object.assign(env,{document:target,window:target,initial,serverError:false,setRefreshed:v=>{current=v.room},useEffect:fn=>{dispose=fn()}});
  const source=read(PUBLIC_SLUG);
  vm.runInContext(source.slice(source.indexOf('useEffect(()=>{',source.indexOf('const [refreshed,setRefreshed]')),source.indexOf('// The Pages router reuses')),env);
  await listeners.online();
  assert.equal(current,initial);
  data={...initial,page:{...initial.page,home_listing:{paused:true}}};
  await listeners.visibilitychange();
  assert.equal(current,null);
  data=initial;
  await listeners.online();
  revoked=true;
  await listeners.online();
  assert.equal(current,null);
  dispose();
  assert.deepEqual(Object.keys(listeners),[]);
});

test('listing the same room twice never gives a second pin or raw coordinates', async()=>{
  const tables={commander_home_groups:[publicGroupFixture],social_pages:[publicPageFixture]};
  const pins=[];
  for(const id of ['ev1','ev2']){
    tables.commander_home_games=[{id,group_id:'group-a',status:'scheduled',max_players:8,
      scheduled_date:new Date(Date.now()+3*86400000).toISOString().slice(0,10),
      approximate_lat:41.67321,approximate_lng:-87.51234}];
    const profile=await runPublicHomeGameHandler('pages/api/public/home-games/[slug].js',tables,{slug:'scoped-game'});
    const {approximate_lat:lat,approximate_lng:lng}=profile.body.data.upcoming_games[0];
    assert.ok(Number.isFinite(lat)&&Number.isFinite(lng));
    assert.notEqual(lat,41.67321);
    assert.notEqual(lng,-87.51234);
    pins.push([lat,lng]);
  }
  assert.deepEqual(pins[0],pins[1]);
});

test('the access check answers confirmed only when the database answered', async () => {
  const exports = {};
  let reply;
  const admin = {
    auth: {getUser: async token => ({data:{user:token === 'valid' ? {id:'host'} : null}})},
    rpc: async (name, params) => {
      assert.equal(name,'get_commander_access_details');
      assert.equal(params.p_user_id,'host');
      return reply;
    },
  };
  const ts=nodeRequire('typescript');
  vm.runInNewContext(ts.transpileModule(read('pages/api/check-access.js'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText,{exports,require:()=>({getSupabaseAdmin:()=>admin})});
  const ask=async token=>{
    let answer;
    await exports.default({method:'GET',headers:{authorization:'Bearer '+token}},{
      setHeader:(_,v)=>assert.match(v,/no-store/),status:()=>({json:body=>{answer=body;}}),
    });
    return answer.confirmed ? answer.hasAccess : null;
  };
  for (const hasAccess of [false,true]) {
    reply={data:{hasAccess}};
    assert.equal(await ask('valid'),hasAccess);
  }
  assert.equal(await ask('expired'),null);
  for (reply of [{data:{hasAccess:'false'}},{error:true},{data:null}]) assert.equal(await ask('valid'),null);
});

// The unclaimed directory uses a separate public projection. It has neither
// membership nor a seat request, and checking the exact id is mandatory.
import { load as loadImported, mount as mountImported, world as importedWorld } from './helpers/home-game-screen.mjs';
const importedRow = {
  id: '27477f09-e095-4b5b-9deb-4de1ed5d962d', name: 'Thursday Game', city: 'Austin', state: 'TX', game_type: 'PLO', frequency: 'weekly',
  starts_at: '2030-03-17T20:00:00Z', last_seen_at: '2030-02-01T10:01:00Z',
  source_url: 'sensitive.example', address: 'Private Street', host: { name: 'Private Host' }, phone: 'Private Phone',
};
const externalAnswer = (listings = [importedRow], hasMore = false) => ({
  status: 200, body: { success: true, listings, hasMore },
});
function importedFixture(server, user = 'ana') {
  const env = importedWorld({ user, server });
  // A player's own saved games are asked for beside the directory. These tests count the directory.
  const real = env.fetch;
  env.savedReads = 0;
  env.fetch = async (url, init) => (String(url).endsWith('?saved=1')
    ? (env.savedReads += 1, { ok: true, status: 200, json: async () => ({ success: true, listings: [] }) }) : real(url, init));
  env.globals.fetch = env.fetch;
  const LobbyPodConsole = loadImported('src/components/poker-near-me/lobby/LobbyPodConsole.jsx', env);
  const ui = loadImported('src/components/home-games/ImportedHomeGames.jsx', env, {
    LobbyPodConsole, link: { __esModule: true, default: 'a' },
    authUtils: { getAuthUserId: () => env.user, getAccessToken: () => env.user ? 'test' : null },
  });
  return { env, ui };
}

test('unclaimed directory is available from both discovery surfaces with independent, stable paging and no GPS', async () => {
  for (const file of [PUBLIC_INDEX, 'src/components/poker-near-me/lobby/PodHomeGames.jsx']) {
    assert.match(read(file), /<ImportedHomeGames defaultState=/);
  }
  const { env, ui } = importedFixture(() => externalAnswer([importedRow], true));
  const view = await mountImported(ui.default, { defaultState: 'TX' }, env);
  try {
    assert.equal(env.requests.length, 0);
    await view.do(() => view.root.findByType('button').props.onClick());
    assert.match(view.text(), /Thursday Game/);
    assert.match(view.text(), /PLO · Weekly/);
    assert.doesNotMatch(view.text(), /Private|sensitive|Request Seat/);
    assert.equal(view.root.findAllByType('a').at(-1).props.href, '/hub/home-games/imported/' + importedRow.id);
    const field = (name, value) => view.do(() => view.root.findAllByType(name)[0].props.onChange({ target: { value } }));
    const search = () => view.do(() => view.root.findAllByType('form')[0].props.onSubmit({ preventDefault() {} }));
    await field('input', '123 Private Street');
    await search();
    assert.equal(env.requests.length, 1);
    await field('input', ' Austin ');
    await search();
    await field('select', 'CA');
    await view.do(() => view.root.findAllByType('button').at(-1).props.onClick());
    assert.deepEqual(env.requests.map(r => r.url), [
      '/api/public/home-games/imported?limit=20&offset=0&bars=1&state=TX',
      '/api/public/home-games/imported?limit=20&offset=0&bars=1&state=TX&city=Austin',
      '/api/public/home-games/imported?limit=20&offset=20&bars=1&state=TX&city=Austin',
    ]);
    env.server = () => externalAnswer([]);
    await search();
    assert.match(view.text(), /No Games Found Here Yet/);
    assert.doesNotMatch(view.text(), /Thursday Game/);
  } finally { await view.close(); }
});

test('the public directory opens on the games a player can reach, nearest first, with the contact and logo', async () => {
  const row = { ...importedRow, miles: 12, contact: { organizer: 'Free Poker Network', kind: 'bar_league', phone: null, email: 'info@league.example', url: 'https://league.example/', logo: 6 } };
  const { env, ui } = importedFixture(() => ({ status: 200, body: { success: true, listings: [row], hasMore: true, total: 459 } }));
  const view = await mountImported(ui.default, { near: { lat: 41.8781, lng: -87.6298 }, startOpen: true }, env);
  try {
    assert.equal(env.requests[0].url, '/api/public/home-games/imported?limit=20&offset=0&bars=1&lat=41.88&lng=-87.63', 'never an exact position');
    assert.match(view.text(), /459 Places To Play · Page 1 Of 23/);
    assert.match(view.text(), /Tonight First, Then Nearest/); assert.match(view.text(), /12 Mi/);
    assert.ok(view.root.findAllByType('a').some((a) => a.props.href === 'mailto:info@league.example'));
    assert.match(view.text(), /Email The League info@league\.example/);
    assert.ok(view.root.findAllByType('span').some((span) => span.props['data-preserve-case'] === 'true' && span.props.children === 'info@league.example'), 'an address keeps its own letters');
    await view.do(() => view.root.findAllByProps({ type: 'checkbox' })[0].props.onChange({ target: { checked: true } }));
    await view.do(() => view.root.findAllByType('form')[0].props.onSubmit({ preventDefault() {} }));
    assert.match(env.requests.at(-1).url, /&all=1&/);
  } finally { await view.close(); }
  assert.match(read('src/components/poker-near-me/lobby/LobbyOverlay.jsx'), /<NearbyPokerNights center=\{center\} radius=\{radius\}/);
  assert.match(read('src/components/poker-near-me/lobby/PodHomeGames.jsx'), /<ImportedHomeGames [^>]*startOpen/);
});

test('unclaimed page rejects wrong IDs and stale answers, hides revoked rows, and returns signed-out visitors to the same listing', async () => {
  const { env, ui } = importedFixture(() => externalAnswer(), null);
  const page = loadImported('pages/hub/home-games/imported/[id].js', env, {
    AvatarContext: { useAvatar: () => ({ user: null }) }, ImportedHomeGames: ui,
  });
  env.router.query.id = importedRow.id;
  const view = await mountImported(page.default, {}, env);
  try {
    assert.equal(env.requests[0].url, '/api/public/home-games/imported?id=' + importedRow.id + '&bars=1');
    assert.match(view.text(), /Thursday Game/);
    assert.equal(view.root.findAllByType('a').at(-1).props.href, '/auth/login?redirect=' + encodeURIComponent('/hub/home-games/imported/' + importedRow.id));
    env.failing = 'dead';
    await env.hide(true); await env.hide(false);
    assert.doesNotMatch(view.text(), /Thursday Game/);
    assert.match(view.text(), /Try Again/);
    env.failing = null;
    let finish;
    env.server = () => new Promise(resolve => { finish = resolve; });
    await env.hide(true); await env.hide(false);
    env.server = () => externalAnswer([{ ...importedRow, id: '67477f09-e095-4b5b-9deb-4de1ed5d962d' }]);
    await env.hide(true); await env.hide(false);
    await view.do(() => finish(externalAnswer()));
    assert.doesNotMatch(view.text(), /Thursday Game/);
    assert.match(view.text(), /No Longer Available/);
    env.server = () => externalAnswer([]);
    await env.hide(true); await env.hide(false);
    assert.match(view.text(), /No Longer Available/);
  } finally { await view.close(); }
});

const words = node => (typeof node === 'string' ? node : node.children.map(words).join(''));
test('claim and report are authenticated, separate, single-submit and confirmed only after a successful response', async () => {
  const { env, ui } = importedFixture(() => externalAnswer());
  const view = await mountImported(ui.ImportedListing, { id: importedRow.id, userId: env.user }, env);
  // A view is counted on its own, and is not part of what this proves.
  const asked = () => env.requests.filter(request => request.body?.action !== 'tap');
  const press = name => view.do(() => view.root.findAllByType('button').find(button => words(button) === name).props.onClick());
  const write = () => view.root.findAllByType('form').at(-1).props.onSubmit({ preventDefault() {} });
  const type = value => view.do(() => view.root.findByType('textarea').props.onChange({ target: { value } }));
  try {
    await press('Claim This Game');
    await type('Short');
    await view.do(write);
    assert.equal(asked().length, 1);
    const reason = 'I Published The First Ad';
    await type(reason);
    env.user = 'ben';
    await view.do(write);
    assert.equal(asked().length, 1);
    assert.match(view.text(), /Session Changed/);
    env.user = 'ana';
    const group = 'b45677f1-f27e-49f5-a489-83d9e009a1cd';
    await view.do(() => view.root.findByType('input').props.onChange({ target: { value: group } }));
    env.server = () => ({ status: 409, body: { success: false } });
    await view.do(write);
    assert.match(view.text(), /Original Note Was Kept/);
    assert.doesNotMatch(view.text(), /Claim Submitted/);
    env.server = () => ({ status: 200, body: { success: false } });
    await view.do(write);
    assert.match(view.text(), /Could Not Confirm/);
    assert.equal(view.root.findByType('textarea').props.value, reason);
    env.server = () => ({ status: 200, body: { success: true } });
    await view.do(() => Promise.all([write(), write()]));
    assert.equal(asked().length, 4);
    assert.deepEqual(env.requests.at(-1).body, { id: importedRow.id, action: 'claim', reason, group_id: group });
    assert.match(view.text(), /Ownership Is Pending/);
    await press('Report Listing');
    assert.equal(view.root.findByType('textarea').props.value, '');
    await type('The Ad Has Expired');
    await view.do(write);
    assert.equal(env.requests.at(-1).body.action, 'report');
    assert.match(view.text(), /Report Submitted/);
  } finally { await view.close(); }
});

test('reporting an already withdrawn advertisement rechecks visibility and removes the card', async () => {
  const { env, ui } = importedFixture(() => externalAnswer());
  const view = await mountImported(ui.ImportedListing, { id: importedRow.id, userId: env.user }, env);
  try {
    await view.do(() => view.root.findAllByType('button').find(button => words(button) === 'Report Listing').props.onClick());
    await view.do(() => view.root.findByType('textarea').props.onChange({ target: { value: 'The Game Was Removed' } }));
    env.server = request => request.method === 'POST' ? { status: 404, body: { success: false } } : externalAnswer([]);
    await view.do(() => view.root.findAllByType('form').at(-1).props.onSubmit({ preventDefault() {} }));
    assert.match(view.text(), /No Longer Available/);
    assert.doesNotMatch(view.text(), /Thursday Game|Report Submitted/);
  } finally { await view.close(); }
});


test('actual Home Games trip apply, edit and exit use a destination without losing the home location', async () => {
  const saved = { 'sp-user-gps': JSON.stringify({ lat: 30.267, lng: -97.743, time: Date.now(), label: 'Austin, TX' }) };
  const fixture = homeGamesLocationFixture(saved);
  const query = () => new URL(fixture.discovery.at(-1).url, 'https://smarter.poker').searchParams;
  const trip = { tripCity: 'Boston', selectedState: 'MA', tripFrom: '2027-03-12', tripTo: '2027-03-14',
    tripStakes: '2/5', gameType: 'plo', format: 'cash', radius: 'Any' };
  try {
    await fixture.mount();
    const home = fixture.location();
    assert.ok(home);
    await fixture.act(async () => fixture.travel().onApply(trip, { open: true }));
    assert.equal(fixture.location(), null);
    assert.equal(query().get('city'), 'Boston');
    assert.equal(query().get('trip_game'), 'plo');
    assert.equal(query().get('trip_stakes'), '2/5');
    assert.equal(query().has('lat'), false);
    assert.equal(fixture.travel().prefs.open, true);
    await fixture.act(async () => fixture.travel().onApply({ ...trip, tripTo: '2027-03-19' }, {}));
    assert.equal(query().get('trip_to'), '2027-03-19');
    await fixture.act(async () => fixture.travel().onClear());
    assert.equal(query().has('trip_to'), false);
    assert.deepEqual(fixture.location(), home);
    assert.equal(fixture.storage.get('sp-user-gps'), saved['sp-user-gps']);
    assert.equal(fixture.gps.length, 0);
    await fixture.act(async () => fixture.travel().onApply({ ...trip, tripCity: '', selectedState: 'all', tripFrom: '', tripTo: '' }, {}));
    assert.deepEqual(fixture.location(), home);
    assert.equal(query().get('trip_game'), 'plo');
    assert.equal(query().get('trip_from'), '');
  } finally { await fixture.unmount(); }
});

// 2026-12-30. Every keystroke started a request and set `loading`, and
// `loading` replaced the whole result list with a spinner.
const listedGroup = (over = {}) => ({ id: 'g1', slug: 'friday', name: 'Friday Game', city: 'Austin', state: 'TX', default_game_type: 'nlh', default_stakes: '1/2', ...over });

test('typing waits for a pause, and the results stay on screen while a new search loads', async () => {
  let release = null;
  const fixture = homeGamesLocationFixture({}, { query: {}, answer: () => (release === null ? [listedGroup()] : new Promise(done => { release = done; })) });
  try {
    await fixture.mount();
    assert.deepEqual(fixture.cards(), ['Friday Game']);
    const before = fixture.discovery.length;
    for (const text of ['A', 'Au', 'Aus', 'Aust']) await fixture.type(text);
    assert.equal(fixture.box().value, 'Aust', 'the box follows the keys');
    assert.equal(fixture.discovery.length, before, 'no request while typing');
    release = () => {};
    await fixture.pause();
    assert.equal(fixture.discovery.length, before + 1, 'one request after the pause');
    assert.match(fixture.discovery.at(-1).url, /search=Aust(&|$)/);
    assert.deepEqual(fixture.cards(), ['Friday Game'], 'the list is not blanked while it loads');
    await fixture.type('Nowhere'); await fixture.pause();
    assert.ok(fixture.headings().includes('Finding Home Games Near You'), 'nothing left to show: searching, never "none found" too early');
    assert.ok(!fixture.headings().includes('No Home Games Found'));
    await fixture.act(async () => release([]));
    assert.ok(fixture.headings().includes('No Home Games Found'));
  } finally { await fixture.unmount(); }
});

test('a typed sentence becomes filters; it is never searched as a name', async () => {
  const fixture = homeGamesLocationFixture({}, { query: {} });
  try {
    await fixture.mount();
    await fixture.type("$1/$2 hold'em in Austin tonight under $300"); await fixture.pause();
    assert.doesNotMatch(fixture.discovery.at(-1).url, /search=/);
    assert.deepEqual([...fixture.find('fixture-filters').prompt.labels].slice(1), ['Austin', 'No-Limit Hold\u2019Em', 'Blinds $1/$2', '$300 Max Buy-In']);
    await fixture.submit();
    assert.equal(fixture.box().value, '');
    const { filters, prefs } = fixture.find('fixture-filters');
    assert.deepEqual([filters.tripCity, filters.gameType, filters.tripStakes, filters.tripWhen, filters.tripFrom, prefs.maxBuyin], ['Austin', 'nlh', '1/2', 'tonight', '', '300']);
    const asked = new URL(fixture.discovery.at(-1).url, 'https://smarter.poker').searchParams;
    assert.equal(asked.get('city'), 'Austin');
    assert.match(asked.get('trip_from'), /^\d{4}-\d\d-\d\d$/);
    assert.equal(fixture.router.query.when, 'tonight', 'the address keeps the night');
  } finally { await fixture.unmount(); }
});

test('the address restores every filter, and sign-in from the heart or the matchmaker returns to it', async () => {
  const query = { utm_source: 'x', q: 'Friday', game: 'nlh', when: 'weekend', max_buyin: '300', host_verified: '1' };
  const fixture = homeGamesLocationFixture({}, { query, answer: () => [listedGroup({ host_verified: true, typical_buyin_min: 100, next_game_date: '2099-01-02' })] });
  try {
    await fixture.mount();
    const { filters, prefs } = fixture.find('fixture-filters');
    assert.deepEqual([filters.gameType, filters.tripWhen, prefs.maxBuyin, prefs.hostVerified, fixture.box().value], ['nlh', 'weekend', '300', true, 'Friday']);
    assert.deepEqual(fixture.router.query, query, 'nothing lost, nothing added');
    const back = '/hub/home-games?game=nlh&q=Friday&when=weekend&host_verified=1&max_buyin=300';
    const card = fixture.find('fixture-matchmaker');
    assert.equal(card.returnPath, back);
    assert.deepEqual([card.defaultGameType, card.autoLoadWhenSignedIn], ['nlh', true]);
    await fixture.act(async () => fixture.find('fixture-filters').onNight('weekend'));
    await fixture.click('Sign In To Save Home Game');
    assert.equal(fixture.visits.at(-1), '/auth/login?redirect=' + encodeURIComponent('/hub/home-games?game=nlh&q=Friday&host_verified=1&max_buyin=300'));
  } finally { await fixture.unmount(); }
});

test('a bar shows its next night first, whose phone rings, directions, and one-tap answers; a private group shows only its page', async () => {
  const id = importedRow.id;
  const night = { ...importedRow, title: 'FPN At Demma', when: 'Tonight 7:00 PM', nights: [{ id, name: 'Friday 7:00 PM' }, { id: 'n2', name: 'Monday 7:00 PM' }], votes: { running: 0, closed: 1 },
    contact: { organizer: 'Free Poker Network', kind: 'bar_league', phone: '+17085550142', whose: 'Bar', unsure: true, url: 'https://l.example/', address: '1 Main St, Oak Lawn, IL 60453' } };
  const group = { ...importedRow, id: '37477f09-e095-4b5b-9deb-4de1ed5d962d', name: 'Private Club', contact: { organizer: 'Private Club', kind: 'home_group', phone: null, url: 'https://www.meetup.com/x/', address: '9 Hidden Ln' } };
  const { env, ui } = importedFixture((request) => request.method === 'POST' ? { status: 200, body: { success: true, saved: true } } : externalAnswer([night, group]));
  const view = await mountImported(ui.default, { startOpen: true }, env);
  try {
    for (const words of [/Tonight 7:00 PM/, /Also Monday 7:00 PM/, /Call The Bar \(708\) 555-0142/, /1 Main St/, /A Player Says This Game Has Stopped/, /Prints A Different Number/, /Is The Friday 7:00 PM Game Still Running/, /Contact On Their Page/, /New To Bar Poker/]) assert.match(view.text(), words);
    assert.doesNotMatch(view.text(), /Hidden/);
    const links = view.root.findAllByType('a').map((a) => a.props.href);
    assert.ok(links.includes('https://www.google.com/maps/dir/?api=1&destination=1%20Main%20St%2C%20Oak%20Lawn%2C%20IL%2060453'));
    const press = (label) => view.do(() => view.root.findAllByType('button').find((b) => b.props.children?.props?.children === label).props.onClick());
    const sent = () => env.requests.filter((request) => request.method === 'POST').map((request) => request.body);
    await press('Still Running'); await press('Save And Remind Me');
    await view.do(() => view.root.findAllByType('a').find((a) => a.props.href === 'tel:+17085550142').props.onClick());
    assert.deepEqual(sent(), [{ action: 'vote', id, vote: 'running' }, { action: 'save', ids: [id, 'n2'] }, { action: 'tap', id, kind: 'call' }]);
    assert.match(view.text(), /We Will Remind You The Morning It Meets/);
    assert.equal(ui.setupHref(night), '/hub/commander/home-games/create?from=listing&name=FPN+At+Demma&city=Austin&state=TX&days=friday.monday&time=19.00');
  } finally { await view.close(); }
});

test('a player says they are going, went, and which alerts they want, with every answer a tap', async () => {
  const bar = { ...importedRow, title: 'League At Bar', when: 'Tonight 7:00 PM', starts: '2027-01-04T19:00:00-06:00', going: 2, off: '', nights: [{ id: importedRow.id, when: 'Tonight 7:00 PM', name: 'Monday 7:00 PM' }],
    went: { players: 2, tables: 3, prize: 'gift', again: 2, asked: 2 }, contact: { organizer: 'League', kind: 'bar', phone: '+17085550142', url: 'https://x.example/' } };
  const { env, ui } = importedFixture(() => ({ ...externalAnswer([bar]), settings: { remind: true, ask_after: true }, going: [], alert: null }));
  const find = (view, name) => view.root.findAllByType('button').find(button => words(button) === name);
  const sent = action => env.requests.filter(request => request.body?.action === action).map(request => request.body);
  let view = await mountImported(ui.ImportedListing, { id: importedRow.id, userId: 'ana' }, env);
  try {
    for (const line of [/2 Players Are Going/, /2 Players Say They Went · About 3 Tables · Prize: Gift Cards · 2 Of 2 Would Go Again/]) assert.match(view.text(), line);
    await view.do(() => find(view, 'I Am Going').props.onClick());
    assert.equal(sent('going')[0].id, importedRow.id);
    await view.do(() => view.root.findAllByType('form')[0].props.onSubmit({ preventDefault() {} }));
    assert.deepEqual(Object.keys(sent('visit')[0]).sort(), ['action', 'again', 'id', 'prize', 'tables']);
  } finally { await view.close(); }
});
