/**
 * PERMANENT REGRESSION LAW SUITE - Phase 5 World Hub Discovery, 5-Locale Parity & B2B Differentiators
 *
 * Covers Items P5-07 (Hub), P5-19, P5-20, P5-21, P5-22, P5-23, and P5-24 (Hub):
 *   1. P5-07 (Hub): `PlayerSeatPreferencesCard` mounted on `pages/hub/commander/profile/index.js`
 *      and `pages/hub/commander/profile/settings.js` -> `GET`/`POST /api/commander/seat-preferences`
 *      with Bearer auth, 1-9 seat toggles (>=44px), quick position presets, comfort flags,
 *      300-char notes cap, and offline `sp_commander_seat_prefs_v1` localStorage fallback.
 *   2. P5-19: `VenueLiveSnapshotBadges` + 30s TTL cached `fetchVenueLiveSnapshot(venueId)`
 *      -> `GET /api/commander/public/venue-live-snapshot` wired on `venues/index.js`,
 *      `venue/[id].js`, and `commander/index.js` with zero PII and silent empty fallback.
 *   3. P5-20 & P5-21: `HomeGameMatchmakerCard` -> `GET /api/commander/home-games/matchmaker`
 *      (429 rate-limit handling + Exact-Address Privacy Shield) and privacy-shielded Host RSVP
 *      approval in the existing Commander Events tab with directory handoff.
 *   4. P5-22: Complete 5-locale (`EN`/`ES`/`VI`/`ZH`/`KO`) parity across all 13 secondary
 *      `/hub/commander/*` sub-pages using `usePlayerLocale` + `PlayerLocaleSwitcher` + `tPlayer`.
 *   5. P5-23: `src/content/product/facts/club-commander.mjs`, `pages/features/club-commander.js`,
 *      and `pages/club-commander/compare.js` carry all 5 Phase 2-4 enterprise differentiators
 *      while preserving `CompetitorSources` citations and zero `U+2014`/`U+2013` dashes.
 *   6. Route Budget Law: `+0` new files added under `pages/`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as playerApiContracts from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import {
  SUPPORTED_PLAYER_LOCALES,
  tPlayer,
  getPlayerLocaleCatalog,
} from '../vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function nodeText(inst) {
  if (inst == null || typeof inst === 'boolean') return '';
  if (typeof inst === 'string' || typeof inst === 'number') return String(inst);
  if (Array.isArray(inst)) return inst.map(nodeText).join(' ');
  if (Array.isArray(inst.children)) return inst.children.map(nodeText).join(' ');
  return '';
}

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    rawMap: map,
  };
}

function createDomEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(evt) {
      const set = listeners.get(evt?.type);
      if (set) {
        for (const fn of [...set]) fn(evt);
      }
      return true;
    },
  };
}

function transpileCommonJs(relPath) {
  const src = read(relPath);
  const result = ts.transpileModule(src, {
    fileName: relPath,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const errors = (result.diagnostics || []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );
  assert.equal(errors.length, 0, `${relPath} failed parse: ${errors.map((e) => e.messageText).join('; ')}`);
  return result.outputText;
}

function evalModule(relPath, customMocks = {}, globals = {}) {
  const code = transpileCommonJs(relPath);
  const mod = { exports: {} };
  const stubIcon = () => null;
  const iconProxy = new Proxy({}, { get: () => stubIcon });

  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    AbortController,
    AbortSignal,
    URLSearchParams,
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    Date,
    ...globals,
    require(spec) {
      if (spec in customMocks) return customMocks[spec];
      if (spec.includes('playerApiContracts')) return playerApiContracts;
      if (spec.includes('playerLocaleCatalog')) {
        return { SUPPORTED_PLAYER_LOCALES, tPlayer, getPlayerLocaleCatalog };
      }
      if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
      if (spec === 'lucide-react') return iconProxy;
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
        };
      }
      return require(spec);
    },
  });
  return mod.exports;
}

// ── 1. P5-07 (Hub): Patron Seat Preferences Self-Service UI ─────────────────

test('P5-07: PlayerSeatPreferencesCard mounts on profile/index.js & profile/settings.js, loads/saves /api/commander/seat-preferences with Bearer auth, and falls back to sp_commander_seat_prefs_v1 cache', async (t) => {
  const profileIdxSrc = read('pages/hub/commander/profile/index.js');
  const profileSettingsSrc = read('pages/hub/commander/profile/settings.js');
  assert.match(profileIdxSrc, /import PlayerSeatPreferencesCard from '\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/commander\/player\/PlayerSeatPreferencesCard'/);
  assert.match(profileIdxSrc, /<PlayerSeatPreferencesCard\b/);
  assert.match(profileSettingsSrc, /import PlayerSeatPreferencesCard from '\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/commander\/player\/PlayerSeatPreferencesCard'/);
  assert.match(profileSettingsSrc, /<PlayerSeatPreferencesCard\b/);

  const storage = createMemoryStorage({
    sp_commander_seat_prefs_v1: JSON.stringify({
      preferred_seats: [3, 7],
      left_handed: true,
      near_tv: false,
      away_from_tv: true,
      notes: 'Cached Offline Seat Note',
    }),
  });
  const win = createDomEventTarget();

  const usePlayerLocaleMod = evalModule(
    'src/lib/commander/usePlayerLocale.js',
    {},
    { localStorage: storage, window: win }
  );

  let currentToken = null;
  const apiCalls = [];

  const seatCardMod = evalModule(
    'src/components/commander/player/PlayerSeatPreferencesCard.jsx',
    {
      '../../../lib/commander/usePlayerLocale': usePlayerLocaleMod,
      '../../../lib/authUtils': {
        getAccessToken: () => currentToken,
        getFreshAccessToken: async () => currentToken,
      },
    },
    {
      localStorage: storage,
      window: win,
      fetch: async (url, init = {}) => {
        apiCalls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : null });
        if ((init.method || 'GET') === 'GET') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                preferences: {
                  preferred_seats: [1, 2],
                  left_handed: false,
                  near_tv: true,
                  away_from_tv: false,
                  notes: 'Dealer Left Near Main TV',
                },
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { preferences: init.body ? JSON.parse(init.body) : {} },
          }),
        };
      },
    }
  );

  // 1a. Signed-out render hydrates offline localStorage cache without calling network
  let offlineTree;
  await renderer.act(async () => {
    offlineTree = renderer.create(React.createElement(seatCardMod.default));
    await new Promise((r) => setTimeout(r, 15));
  });
  assert.equal(apiCalls.length, 0, 'signed-out card must not spam unauthenticated 401 GET requests');
  assert.equal(offlineTree.root.findByProps({ 'data-testid': 'seat-toggle-3' }).props['aria-pressed'], true);
  assert.equal(offlineTree.root.findByProps({ 'data-testid': 'seat-toggle-7' }).props['aria-pressed'], true);
  assert.equal(offlineTree.root.findByProps({ 'data-testid': 'seat-pref-toggle-left_handed' }).props['aria-checked'], true);
  await renderer.act(async () => { offlineTree.unmount(); });

  // 1b. Signed-in render loads GET /api/commander/seat-preferences?venue_id=42 and saves POST
  currentToken = 'jwt-seat-player';
  let onlineTree;
  await renderer.act(async () => {
    onlineTree = renderer.create(React.createElement(seatCardMod.default, { venueId: 42 }));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => onlineTree.unmount()));

  assert.equal(apiCalls.length, 1);
  assert.equal(apiCalls[0].url, '/api/commander/seat-preferences?venue_id=42');
  assert.equal(apiCalls[0].headers.Authorization, 'Bearer jwt-seat-player');
  assert.equal(onlineTree.root.findByProps({ 'data-testid': 'seat-preset-dealer_left' }).props['aria-pressed'], true);

  // Select Center 4-6 preset, toggle seat 9 on, enable left_handed & away_from_tv (auto-clears near_tv), and save
  await renderer.act(async () => {
    onlineTree.root.findByProps({ 'data-testid': 'seat-preset-middle' }).props.onClick();
    onlineTree.root.findByProps({ 'data-testid': 'seat-toggle-9' }).props.onClick();
    onlineTree.root.findByProps({ 'data-testid': 'seat-pref-toggle-left_handed' }).props.onClick();
    onlineTree.root.findByProps({ 'data-testid': 'seat-pref-toggle-away_from_tv' }).props.onClick();
    onlineTree.root.findByProps({ 'data-testid': 'seat-prefs-notes-input' }).props.onChange({
      target: { value: 'Corner Sightline Preferred' },
    });
  });

  await renderer.act(async () => {
    await onlineTree.root.findByProps({ 'data-testid': 'seat-prefs-save-btn' }).props.onClick();
  });

  assert.equal(apiCalls.length, 2);
  assert.equal(apiCalls[1].method, 'POST');
  assert.equal(apiCalls[1].url, '/api/commander/seat-preferences');
  assert.deepEqual(apiCalls[1].body, {
    preferred_seats: [4, 5, 6, 9],
    left_handed: true,
    near_tv: false,
    away_from_tv: true,
    notes: 'Corner Sightline Preferred',
    venue_id: 42,
  });
  assert.match(nodeText(onlineTree.root.findByProps({ 'data-testid': 'seat-prefs-saved-banner' })), /Seat Preferences Saved/);
});

// ── 2. P5-19: Live Zero-PII Room Telemetry Badges & 30s TTL Cache ───────────

test('P5-19: VenueLiveSnapshotBadges wires into venues/index.js, venue/[id].js & commander/index.js, caches GET /api/commander/public/venue-live-snapshot for 30s, and degrades silently', async (t) => {
  for (const pageRel of [
    'pages/hub/commander/venues/index.js',
    'pages/hub/commander/venue/[id].js',
    'pages/hub/commander/index.js',
  ]) {
    const src = read(pageRel);
    assert.match(src, /VenueLiveSnapshotBadges/, `${pageRel} must import and mount VenueLiveSnapshotBadges`);
  }

  const storage = createMemoryStorage();
  const win = createDomEventTarget();
  const usePlayerLocaleMod = evalModule(
    'src/lib/commander/usePlayerLocale.js',
    {},
    { localStorage: storage, window: win }
  );

  let fetchCount = 0;
  const mockSnapshotFetch = async (url) => {
    fetchCount += 1;
    if (url.includes('venue_id=999')) {
      return { ok: false, status: 404, json: async () => ({ success: false }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          venue_id: 55,
          tables_running: 7,
          seats_open: 4,
          total_waiting: 11,
          games_summary: [
            { game_type: 'NLH', stakes: '1/3', label: '1/3 NLH', tables_running: 5, seats_open: 3, waiting_count: 8 },
            { game_type: 'PLO', stakes: '2/5', label: '2/5 PLO', tables_running: 2, seats_open: 1, waiting_count: 3 },
          ],
          next_tournament: {
            id: 'trn-101',
            name: 'Nightly $150 Bounty',
            status: 'registration',
            buyin_amount: 150,
            scheduled_start: '2026-12-28T01:00:00Z',
          },
        },
      }),
    };
  };

  const snapshotMod = evalModule(
    'src/components/commander/player/VenueLiveSnapshotBadges.jsx',
    { '../../../lib/commander/usePlayerLocale': usePlayerLocaleMod },
    { fetch: mockSnapshotFetch, localStorage: storage, window: win }
  );

  assert.equal(snapshotMod.SNAPSHOT_CACHE_TTL_MS, 30000);
  snapshotMod.clearVenueLiveSnapshotCache();

  // First call hits network; second call within 30s uses in-memory cache
  const first = await snapshotMod.fetchVenueLiveSnapshot(55, { fetchImpl: mockSnapshotFetch });
  const second = await snapshotMod.fetchVenueLiveSnapshot(55, { fetchImpl: mockSnapshotFetch });
  assert.equal(fetchCount, 1, '30-second TTL cache must deduplicate repeat reads for the same venue');
  assert.equal(first.tables_running, 7);
  assert.equal(second.seats_open, 4);

  // Missing / non-live venue resolves to null silently and renders null
  const missing = await snapshotMod.fetchVenueLiveSnapshot(999, { fetchImpl: mockSnapshotFetch });
  assert.equal(missing, null);

  let emptyTree;
  await renderer.act(async () => {
    emptyTree = renderer.create(React.createElement(snapshotMod.default, { venueId: 999 }));
    await new Promise((r) => setTimeout(r, 15));
  });
  assert.equal(emptyTree.toJSON(), null, '404 venue snapshot must degrade silently to null');
  await renderer.act(async () => { emptyTree.unmount(); });

  let liveTree;
  await renderer.act(async () => {
    liveTree = renderer.create(React.createElement(snapshotMod.default, { venueId: 55 }));
    await new Promise((r) => setTimeout(r, 15));
  });
  t.after(() => renderer.act(() => liveTree.unmount()));

  assert.match(nodeText(liveTree.root.findByProps({ 'data-testid': 'live-snapshot-tables-pill' })), /7 Tables Running/);
  assert.match(nodeText(liveTree.root.findByProps({ 'data-testid': 'live-snapshot-open-seats-pill' })), /4 Open Seats/);
  assert.match(nodeText(liveTree.root.findByProps({ 'data-testid': 'live-snapshot-waiting-pill' })), /11 Waiting/);
  assert.match(nodeText(liveTree.root.findByProps({ 'data-testid': 'live-snapshot-stakes-list' })), /1\/3 NLH/);
  assert.match(nodeText(liveTree.root.findByProps({ 'data-testid': 'live-snapshot-next-tournament' })), /Nightly \$150 Bounty/);
});

// ── 3. P5-20 & P5-21: Home Games Matchmaker + Privacy-Shielded Host RSVP ────

test('P5-20 & P5-21: HomeGameMatchmakerCard (/api/commander/home-games/matchmaker) & host-only RSVP approval in Club Commander with a directory link', async (t) => {
  const homeGamesPageSrc = read('pages/hub/home-games.js');
  assert.match(homeGamesPageSrc, /HomeGameMatchmakerCard/);
  assert.doesNotMatch(homeGamesPageSrc, /HomeGameHostRsvpShieldPanel|submitHomeGameRsvpDecision/);
  assert.ok(homeGamesPageSrc.includes('href="/hub/commander/home-games"'));
  const consoleEvents = read('src/components/home-games/manage/EventsTab.jsx');
  assert.match(consoleEvents, /<RSVPManager/);
  assert.match(consoleEvents, /isHost=\{isGroupStaff\}/);
  assert.match(consoleEvents, /handleRsvpAction\(rsvpId, 'yes'\)/);

  const storage = createMemoryStorage();
  const win = createDomEventTarget();
  const usePlayerLocaleMod = evalModule(
    'src/lib/commander/usePlayerLocale.js',
    {},
    { localStorage: storage, window: win }
  );

  // 3a. Verify submitHomeGameRsvpDecision -> POST /api/commander/home-games/approve-rsvp
  const rsvpManagerMod = evalModule(
    'vendor/commander-shared/src/components/commander/home-games/RSVPManager.jsx',
    {
      './rsvpCapacity.mjs': {
        rsvpGuestCount: (r) => Number(r?.bringing_guests) || 0,
        rsvpSeatCount: (rows) => (rows || []).length,
      },
    }
  );

  const approveRequests = [];
  const approveOutcome = await rsvpManagerMod.submitHomeGameRsvpDecision({
    rsvpId: '11111111-2222-4333-8444-555555555555',
    action: 'approve',
    authToken: 'host-bearer-jwt',
    fetchImpl: async (url, init) => {
      approveRequests.push({ url, method: init.method, headers: init.headers, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          message: 'Guest Seat Approved. Contact The Host For The Address',
          data: {
            action: 'approve',
            rsvp: { id: '11111111-2222-4333-8444-555555555555', response: 'yes', is_confirmed: true },
            address_unlocked_for_guest: false,
          },
        }),
      };
    },
  });

  assert.equal(approveOutcome.ok, true);
  assert.equal(approveRequests.length, 1);
  assert.equal(approveRequests[0].url, '/api/commander/home-games/approve-rsvp');
  assert.equal(approveRequests[0].method, 'POST');
  assert.equal(approveRequests[0].headers.Authorization, 'Bearer host-bearer-jwt');
  assert.deepEqual(approveRequests[0].body, {
    rsvp_id: '11111111-2222-4333-8444-555555555555',
    action: 'approve',
  });

  // 3b. Run the shared manager used by the Commander Events tab.
  const panelDecisions = [];
  let shieldTree;
  await renderer.act(async () => {
    shieldTree = renderer.create(
      React.createElement(rsvpManagerMod.default, {
        isHost: true,
        event: { id: 'ev-1', max_players: 9 },
        rsvps: [
          {
            id: '11111111-2222-4333-8444-555555555555',
            game_id: 'ev-1',
            status: 'pending',
            response: 'yes',
            is_confirmed: false,
            player_name: 'Sam Trickett',
          },
        ],
        onApprove: async (id) => {
          panelDecisions.push({ id });
          return { ok: true, status: 200, message: 'Guest Seat Approved. Contact The Host For The Address' };
        },
      })
    );
  });
  t.after(() => renderer.act(() => shieldTree.unmount()));

  assert.match(
    nodeText(shieldTree.root.findByProps({ 'data-testid': 'rsvp-privacy-shield-banner' })),
    /Exact Street Address Remains Shielded/
  );
  await renderer.act(async () => {
    await shieldTree.root.findByProps({ 'data-testid': 'rsvp-approve-11111111-2222-4333-8444-555555555555' }).props.onClick();
  });
  assert.equal(panelDecisions.length, 1);
  assert.equal(panelDecisions[0].id, '11111111-2222-4333-8444-555555555555');

  // 3c. Verify HomeGameMatchmakerCard -> GET /api/commander/home-games/matchmaker, strips address, handles 429
  let simulate429 = false;
  const matchmakerUrls = [];
  const matchmakerMod = evalModule(
    'src/components/commander/home-games/HomeGameMatchmakerCard.jsx',
    {
      '../../../lib/home-games/travelSearch.mjs': await import('../src/lib/home-games/travelSearch.mjs'),
      '../../../lib/home-games/searchFilters.mjs': await import('../src/lib/home-games/searchFilters.mjs'),
      '../../../lib/commander/usePlayerLocale': usePlayerLocaleMod,
      '../../../lib/authUtils': {
        getAccessToken: () => 'player-mm-jwt',
        getFreshAccessToken: async () => 'player-mm-jwt',
      },
    },
    {
      localStorage: storage,
      window: win,
      fetch: async (url) => {
        matchmakerUrls.push(url);
        if (simulate429) {
          return {
            ok: false,
            status: 429,
            json: async () => ({
              success: false,
              error: { code: 'RATE_LIMITED', message: 'Too Many Requests. Please Try Again Later.' },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              matches: [
                {
                  type: 'game',
                  id: 'hg-77', group_id: 'room-42',
                  name: 'Austin Friday 1/2 NLH',
                  score: 94,
                  reason: 'Matches Your 1/2 NLH Evening Sessions In Austin.',
                  address: '742 Evergreen Terrace MUST NEVER RENDER',
                },
              ],
              player_summary: { location: 'Austin, TX' },
            },
          }),
        };
      },
    }
  );

  // Pure normalizer strips private street address keys
  const stripped = matchmakerMod.normalizeMatchmakerMatches({
    data: {
      matches: [{ type: 'group', id: 'g-1', name: 'Club', score: 88, reason: 'Great Fit', address: '123 Secret St' }],
    },
  });
  assert.equal('address' in stripped[0], false, 'normalizeMatchmakerMatches must strip private address fields');

  const destination = matchmakerMod.matchDestination;
  assert.equal(destination(stripped[0]), '/hub/commander/home-games/g-1');
  assert.equal(destination({type:'game',id:'event'}), '/hub/home-games');
  assert.equal(destination({type:'game',id:'event',group_id:'..'}), '/hub/home-games');
  let mmTree;
  await renderer.act(async () => {
    mmTree = renderer.create(
      React.createElement(matchmakerMod.default, { defaultCity: 'Austin', defaultState: 'TX', defaultGameType: 'nlhe' })
    );
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => mmTree.unmount()));

  assert.ok(matchmakerUrls[0].startsWith('/api/commander/home-games/matchmaker?'));
  assert.match(matchmakerUrls[0], /game_type=nlhe/);
  assert.match(matchmakerUrls[0], /city=Austin/);
  assert.match(matchmakerUrls[0], /state=TX/);
  assert.ok(mmTree.root.findAllByProps({href:'/hub/commander/home-games/room-42?lineupEvent=hg-77'}).length);
  const renderedText = nodeText(mmTree.root);
  assert.match(renderedText, /Exact-Address Privacy Shield/);
  assert.match(renderedText, /Austin Friday 1\/2 NLH/);
  assert.match(renderedText, /94% Match/);
  assert.equal(renderedText.includes('742 Evergreen Terrace'), false, 'private street address must never appear');

  // Trigger 429 rate-limit response (5/min, 50/day cap) -> graceful banner
  simulate429 = true;
  await renderer.act(async () => {
    await mmTree.root.findByProps({ 'data-testid': 'matchmaker-refresh-btn' }).props.onClick();
  });
  assert.match(
    nodeText(mmTree.root.findByProps({ 'data-testid': 'matchmaker-rate-limit-banner' })),
    /5 Per Minute, 50 Per Day/
  );
});

// ── 4. P5-22: 5-Locale Parity Across All 13 Secondary /hub/commander/* Pages ─

test('P5-22: All 13 secondary /hub/commander/* sub-pages wire usePlayerLocale + PlayerLocaleSwitcher + localized tPlayer title keys across EN/ES/VI/ZH/KO', () => {
  const SECONDARY_13_PAGES = [
    ['pages/hub/commander/check-in/[venueId].js', 'checkin_title'],
    ['pages/hub/commander/leaderboard/[venueId].js', 'leaderboard_title'],
    ['pages/hub/commander/leagues/[id].js', 'league_detail_title'],
    ['pages/hub/commander/leagues/index.js', 'leagues_title'],
    ['pages/hub/commander/notifications/index.js', 'notifications_title'],
    ['pages/hub/commander/profile/index.js', 'profile_title'],
    ['pages/hub/commander/profile/edit.js', 'profile_edit_title'],
    ['pages/hub/commander/profile/settings.js', 'profile_settings_title'],
    ['pages/hub/commander/squads/index.js', 'squads_title'],
    ['pages/hub/commander/squads/[id].js', 'squad_detail_title'],
    ['pages/hub/commander/squads/create.js', 'squad_create_title'],
    ['pages/hub/commander/squads/join/[code].js', 'squad_join_title'],
    ['pages/hub/commander/rewards/index.js', 'transactions_title'],
  ];

  assert.equal(SECONDARY_13_PAGES.length, 13);

  for (const [pageRel, titleKey] of SECONDARY_13_PAGES) {
    transpileCommonJs(pageRel);
    const src = read(pageRel);
    assert.match(src, /usePlayerLocale\(/, `${pageRel} must call usePlayerLocale()`);
    assert.match(src, /<PlayerLocaleSwitcher\b/, `${pageRel} must render <PlayerLocaleSwitcher />`);
    assert.ok(src.includes(`'${titleKey}'`), `${pageRel} must localize header/section via '${titleKey}'`);
    assert.equal(/[\u2013\u2014]/.test(src), false, `${pageRel} must contain zero U+2013/U+2014 dashes`);

    // Verify all 5 locales resolve non-empty copy for every page title key
    for (const loc of SUPPORTED_PLAYER_LOCALES) {
      const translated = tPlayer(titleKey, loc);
      assert.ok(translated && translated !== titleKey, `${loc}.${titleKey} must resolve localized copy`);
      assert.equal(/[\u2013\u2014]/.test(translated), false, `${loc}.${titleKey} must contain zero dashes`);
    }
  }
});

// ── 5. P5-23: B2B Comparison & Product Facts Enterprise Differentiators ─────

test('P5-23: club-commander product facts, features lander, and compare matrix carry all 5 Phase 2-4 enterprise differentiators with CompetitorSources preserved and zero U+2013/U+2014 dashes', async () => {
  const B2B_FILES = [
    'src/content/product/facts/club-commander.mjs',
    'pages/features/club-commander.js',
    'pages/club-commander/compare.js',
  ];

  const REQUIRED_CAPABILITY_PATTERNS = [
    [/FinCEN CTR XML/i, 'FinCEN CTR XML & IRS FIRE Pub. 1220 e-filing'],
    [/IRS FIRE/i, 'IRS FIRE Pub. 1220'],
    [/30-Day SAR/i, 'Confidential 30-Day SAR Vault'],
    [/OFAC/i, 'OFAC Sanctions Gate'],
    [/4-Hour LAN Offline Relay/i, '4-Hour LAN Offline Relay'],
    [/IndexedDB Cryptographic Queue/i, 'IndexedDB Cryptographic Queue'],
    [/1920x1080 RFID OBS/i, 'Signed 1920x1080 RFID OBS Stream Overlay'],
    [/15-Minute Security Embargo/i, '15-Minute Security Embargo'],
    [/EN\/ES\/VI\/ZH\/KO/i, '5-Locale (EN/ES/VI/ZH/KO) Walk-Up Kiosk'],
    [/250m Geofence/i, 'Apple/Google Wallet Live Push & 250m Geofence Passes'],
    [/(?:\.tdt|\bTDT\b)/i, '10-Minute Bravo / PokerAtlas / Tournament Director TDT Switchover Importer'],
  ];

  for (const rel of B2B_FILES) {
    const src = read(rel);
    assert.equal(/[\u2013\u2014]/.test(src), false, `${rel} must contain zero U+2013/U+2014 dashes`);
    for (const [pattern, label] of REQUIRED_CAPABILITY_PATTERNS) {
      assert.match(src, pattern, `${rel} missing enterprise capability: ${label}`);
    }
  }

  // Verify CompetitorSources citations remain intact on compare.js
  const compareSrc = read('pages/club-commander/compare.js');
  assert.match(compareSrc, /<CompetitorSources checked=\{CHECKED\} \/>/);
  assert.match(compareSrc, /competitorSourcesMarkdown\(CHECKED\)/);
});

// ── 6. Vercel Route Ceiling Law: +0 New Files Under pages/ ──────────────────

test('P5-24: Phase 5 adds +0 new files under pages/ and zero U+2013/U+2014 dashes across all Phase 5 components', () => {
  const statusOut = execFileSync('git', ['status', '--porcelain', 'pages/'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const addedOrUntrackedPages = statusOut
    .split('\n')
    .filter(Boolean)
    .filter((line) => line.startsWith('??') || line.startsWith('A ') || line.startsWith(' A'));
  assert.deepEqual(
    addedOrUntrackedPages,
    [],
    `ZERO (+0) new files allowed under pages/ (Vercel 1,950 route budget): found ${addedOrUntrackedPages.join(', ')}`
  );

  for (const rel of [
    'pages/hub/home-games.js',
    'src/components/commander/player/PlayerSeatPreferencesCard.jsx',
    'src/components/commander/player/VenueLiveSnapshotBadges.jsx',
    'src/components/commander/home-games/HomeGameMatchmakerCard.jsx',
    'src/components/commander/home-games/RSVPManager.jsx',
    'vendor/commander-shared/package.json',
    'vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js',
    'vendor/commander-shared/src/components/commander/home-games/RSVPManager.jsx',
  ]) {
    const src = read(rel);
    assert.equal(/[\u2013\u2014]/.test(src), false, `${rel} must contain zero U+2013/U+2014 dashes`);
  }
});
