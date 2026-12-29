/**
 * PERMANENT REGRESSION LAW TEST - Phase 3 World Hub Player Ecosystem
 *
 * Covers Items #2, #6, #7, #16, #17, #19, #22 across World Hub `/hub/commander/*`:
 *   1. Item #19 - Multilingual 5-Language Player Switcher (`EN` / `ES` / `VI` / `ZH` / `KO`):
 *      `usePlayerLocale` (`sp_commander_player_locale`, SSR-safe `'en'` initial render) +
 *      `PlayerLocaleSwitcher` mounted on `waitlist/[venueId]`, `venues/index`, `venues/[id]`,
 *      `player-card`, and `history/index`, with zero `U+2014` em-dashes across all catalogs & files.
 *   2. Items #6 & #17 - Empirical Waitlist Seat-Turnover ETA Badges (`~12-18 min`) &
 *      Dynamic Happy-Hour / `2x Comps` Yield Badges on `waitlist/[venueId]` and `venues/[id]`.
 *   3. Item #2 - Live Apple/Google Wallet PassKit APNs Auto-Update & Parking-Lot Lock-Screen
 *      Geofence Readiness Pills on `player-card.js` (with graceful unconfigured fallback).
 *   4. Items #7 & #16 - `TournamentLiveMediaCard` (chip leaders, bustouts, embargo-cleared RFID
 *      hands, Winner/Final-Table share copy) mounted on `tournament/[id]/clock` and
 *      `tournament/[id]/my-status`, plus Verified Tournament Staking Splits summary on `my-status`.
 *   5. Item #22 - `PostSessionGtoFlywheelCard` (`buildPostSessionFlywheelPayload`, Loyalty XP,
 *      GTO Hand Analyzer, Personalized Leak Drill, Club Arena bridge) mounted on
 *      `history/index` and `hand-history/index`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as playerApiContracts from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import * as playerWaitlistDomain from '../src/lib/commander/playerWaitlist.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

function nodeText(inst) {
  if (inst == null || typeof inst === 'boolean') return '';
  if (typeof inst === 'string' || typeof inst === 'number') return String(inst);
  if (Array.isArray(inst)) return inst.map(nodeText).join(' ');
  if (Array.isArray(inst.children)) return inst.children.map(nodeText).join(' ');
  return '';
}

const PHASE3_FILES = [
  'vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js',
  'vendor/commander-shared/src/lib/commander/playerApiContracts.js',
  'src/lib/commander/usePlayerLocale.js',
  'src/lib/commander/activeYieldUtils.js',
  'src/components/commander/player/PlayerLocaleSwitcher.jsx',
  'src/components/commander/player/TournamentLiveMediaCard.jsx',
  'src/components/commander/player/PostSessionGtoFlywheelCard.jsx',
  'pages/hub/commander/waitlist/[venueId].js',
  'pages/hub/commander/venues/index.js',
  'pages/hub/commander/venues/[id].js',
  'pages/hub/commander/player-card.js',
  'pages/hub/commander/history/index.js',
  'pages/hub/commander/hand-history/index.js',
  'pages/hub/commander/tournament/[id]/clock.js',
  'pages/hub/commander/tournament/[id]/my-status.js',
];

function transpileFile(relPath) {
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
  const syntaxErrors = (result.diagnostics || []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );
  assert.equal(
    syntaxErrors.length,
    0,
    `${relPath} failed TypeScript/JSX parse: ${syntaxErrors.map((d) => d.messageText).join('; ')}`
  );
  return result.outputText;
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

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    rawMap: map,
  };
}

function evalTranspiled(relPath, customLoad, globals = {}) {
  const code = transpileFile(relPath);
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    require: customLoad,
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
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    ...globals,
  });
  return mod.exports;
}

test('Phase 3.0: All 15 Phase 3 files parse cleanly, enforce Rule 0 (zero U+2014 em-dashes), ban glassmorphism, and ban window.alert/confirm & dangerouslySetInnerHTML', () => {
  for (const rel of PHASE3_FILES) {
    transpileFile(rel);
    const raw = read(rel);
    assert.equal(
      raw.includes('\u2014'),
      false,
      `${rel} violates Rule 0 (contains U+2014 em-dash)`
    );
    const clean = stripComments(raw);
    assert.doesNotMatch(clean, /backdrop-blur/, `${rel} must not use glassmorphism backdrop-blur`);
    assert.doesNotMatch(clean, /\bwindow\.(?:confirm|alert)\s*\(/, `${rel} must not call window.confirm/alert`);
    assert.doesNotMatch(clean, /dangerouslySetInnerHTML/, `${rel} must not use dangerouslySetInnerHTML`);
  }
});

test('Item #19: 5-locale catalog + usePlayerLocale + PlayerLocaleSwitcher persist sp_commander_player_locale safely across SSR/hydration and mount on all 5 required player pages', async (t) => {
  const {
    SUPPORTED_PLAYER_LOCALES,
    PLAYER_LOCALE_OPTIONS,
    normalizePlayerLocale,
    tPlayer,
    getPlayerLocaleCatalog,
  } = playerApiContracts;

  assert.deepEqual([...SUPPORTED_PLAYER_LOCALES], ['en', 'es', 'vi', 'zh', 'ko']);
  assert.equal(PLAYER_LOCALE_OPTIONS.length, 5);
  assert.equal(normalizePlayerLocale('ES-MX'), 'es');
  assert.equal(normalizePlayerLocale('zh_CN'), 'zh');
  assert.equal(normalizePlayerLocale('vi-VN'), 'vi');
  assert.equal(normalizePlayerLocale('ko-KR'), 'ko');
  assert.equal(normalizePlayerLocale('fr-FR'), 'en');
  assert.equal(normalizePlayerLocale(null), 'en');

  for (const loc of SUPPORTED_PLAYER_LOCALES) {
    const dict = getPlayerLocaleCatalog(loc);
    for (const [k, val] of Object.entries(dict)) {
      assert.equal(typeof val, 'string');
      assert.ok(val.length > 0, `empty translation ${loc}.${k}`);
      assert.equal(val.includes('\u2014'), false, `U+2014 em-dash in ${loc}.${k}`);
    }
  }
  assert.notEqual(tPlayer('waitlist_eta_label', 'es'), tPlayer('waitlist_eta_label', 'en'));
  assert.notEqual(tPlayer('waitlist_eta_label', 'vi'), tPlayer('waitlist_eta_label', 'en'));
  assert.notEqual(tPlayer('waitlist_eta_label', 'zh'), tPlayer('waitlist_eta_label', 'en'));
  assert.notEqual(tPlayer('waitlist_eta_label', 'ko'), tPlayer('waitlist_eta_label', 'en'));

  // Verify PlayerLocaleSwitcher is mounted on all 5 required pages
  for (const pageRel of [
    'pages/hub/commander/waitlist/[venueId].js',
    'pages/hub/commander/venues/index.js',
    'pages/hub/commander/venues/[id].js',
    'pages/hub/commander/player-card.js',
    'pages/hub/commander/history/index.js',
  ]) {
    assert.match(read(pageRel), /<PlayerLocaleSwitcher\b/, `${pageRel} must mount <PlayerLocaleSwitcher />`);
  }

  // Verify SSR-safe initial render ('en') + hydration + live cross-hook sync
  const storage = createMemoryStorage({ sp_commander_player_locale: 'vi' });
  const win = createDomEventTarget();

  const usePlayerLocaleExports = evalTranspiled(
    'src/lib/commander/usePlayerLocale.js',
    (name) => {
      if (name.includes('playerApiContracts')) return playerApiContracts;
      return require(name);
    },
    { localStorage: storage, window: win }
  );

  const switcherExports = evalTranspiled(
    'src/components/commander/player/PlayerLocaleSwitcher.jsx',
    (name) => {
      if (name.includes('playerApiContracts')) return playerApiContracts;
      if (name.endsWith('/usePlayerLocale')) return usePlayerLocaleExports;
      return require(name);
    },
    { localStorage: storage, window: win }
  );

  function DualHarness() {
    const { locale, t: tr } = usePlayerLocaleExports.usePlayerLocale();
    return React.createElement(
      'div',
      null,
      React.createElement('span', { 'data-testid': 'active-locale-probe' }, `${locale}:${tr('waitlist_eta_label')}`),
      React.createElement(switcherExports.default)
    );
  }

  // Synchronous render without act() simulates SSR / pre-effect initial frame -> must be 'en'
  let firstFrameLocale = null;
  function SsrProbe() {
    const { locale } = usePlayerLocaleExports.usePlayerLocale();
    if (firstFrameLocale === null) firstFrameLocale = locale;
    return null;
  }
  const ssrTree = renderer.create(React.createElement(SsrProbe));
  assert.equal(firstFrameLocale, 'en', 'initial pre-effect render must always be SSR-safe "en"');
  ssrTree.unmount();

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(DualHarness));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Hydrated from localStorage ('vi')
  assert.match(nodeText(tree.root.findByProps({ 'data-testid': 'active-locale-probe' })), /^vi:/);

  // Switch through ko -> zh -> es -> en and verify persistence + sibling sync
  for (const nextCode of ['ko', 'zh', 'es', 'en']) {
    await renderer.act(async () => {
      tree.root.findByProps({ 'data-testid': `player-locale-btn-${nextCode}` }).props.onClick();
    });
    assert.equal(storage.getItem('sp_commander_player_locale'), nextCode);
    const probeText = nodeText(tree.root.findByProps({ 'data-testid': 'active-locale-probe' }));
    assert.ok(probeText.startsWith(`${nextCode}:`), `expected ${nextCode}, got ${probeText}`);
    assert.equal(
      tree.root.findByProps({ 'data-testid': `player-locale-btn-${nextCode}` }).props['aria-pressed'],
      true
    );
  }
});

test('Items #6 & #17: waitlist/[venueId] & venues/[id] wire empirical Waitlist ETA (~12-18 min) and Happy-Hour / 2x Comps active-yield banners with graceful null fallback', async (t) => {
  const storage = createMemoryStorage();
  const win = createDomEventTarget();

  const activeYieldExports = evalTranspiled(
    'src/lib/commander/activeYieldUtils.js',
    (name) => (name.includes('playerApiContracts') ? playerApiContracts : require(name))
  );
  const usePlayerLocaleExports = evalTranspiled(
    'src/lib/commander/usePlayerLocale.js',
    (name) => (name.includes('playerApiContracts') ? playerApiContracts : require(name)),
    { localStorage: storage, window: win }
  );
  const switcherExports = evalTranspiled(
    'src/components/commander/player/PlayerLocaleSwitcher.jsx',
    (name) => {
      if (name.includes('playerApiContracts')) return playerApiContracts;
      if (name.endsWith('/usePlayerLocale')) return usePlayerLocaleExports;
      return require(name);
    },
    { localStorage: storage, window: win }
  );

  // Unit assertions on normalizers
  assert.equal(playerApiContracts.formatWaitlistEtaLabel({ min_minutes: 12, max_minutes: 18 }), '~12-18 min');
  assert.equal(
    activeYieldExports.resolveWaitlistGameEtaLabel(
      { data: { games: [{ game_type: 'PLO', stakes: '5/5', min_minutes: 12, max_minutes: 18 }] } },
      'PLO',
      '5/5',
      4
    ),
    '~12-18 min'
  );
  assert.equal(activeYieldExports.normalizeActiveVenueYield({ data: { active: false } }), null);

  let yieldOnline = true;
  const waitlistFetchedUrls = [];
  const mockWaitlistFetch = async (url) => {
    waitlistFetchedUrls.push(url);
    if (url.includes('/public/venue/')) {
      return Response.json({
        success: true,
        data: {
          venue: { id: 55, name: 'Lodge Card Club' },
          room_open: true,
          live_games: [{ game_type: 'PLO', stakes: '5/5', status: 'running' }],
        },
      });
    }
    if (url.includes('/waitlist/venue/')) {
      return Response.json({
        success: true,
        data: {
          venue_id: 55,
          room_open: true,
          mobile_waitlist_mode: 'join',
          mobile_waitlist_reason: 'open',
          mobile_games: [{ game_type: 'PLO', stakes: '5/5', kind: 'running' }],
          waitlists: [
            {
              game_type: 'PLO',
              stakes: '5/5',
              players: [{ id: 'p-1', player_name: 'Alex', status: 'waiting', position: 1 }],
            },
          ],
        },
      });
    }
    if (url.includes('/api/commander/waitlist/eta')) {
      if (!yieldOnline) return new Response('unavailable', { status: 503 });
      return Response.json({
        success: true,
        data: {
          games: [{ game_type: 'PLO', stakes: '5/5', min_minutes: 12, max_minutes: 18 }],
        },
      });
    }
    if (url.includes('/api/commander/venues/55/active-yield')) {
      if (!yieldOnline) return Response.json({ success: true, data: { active: false } });
      return Response.json({
        success: true,
        data: {
          active: true,
          badge_label: 'Morning Happy Hour - 2x Comps Active Now',
          comp_multiplier: 2,
          seat_fee_discount_pct: 50,
          description: 'Half-Price Time Collection Until 2 PM',
        },
      });
    }
    return Response.json({ success: true, data: { entries: [] } });
  };

  const channel = { on: () => channel, subscribe: () => channel };
  const WaitlistPage = evalTranspiled(
    'pages/hub/commander/waitlist/[venueId].js',
    (name) => {
      if (name.endsWith('playerWaitlist.mjs')) return playerWaitlistDomain;
      if (name === 'next/router') return { useRouter: () => ({ query: { venueId: '55' }, isReady: true, push: () => {} }) };
      if (name.endsWith('useCommanderSync')) return { useCommanderSync: () => {} };
      if (name.endsWith('/supabase')) return { supabase: { channel: () => channel, removeChannel: () => {} } };
      if (name.endsWith('/authUtils')) return { getAccessToken: () => null };
      if (name.endsWith('/attribution')) return { captureInboundPnmReferral: () => false };
      if (name.endsWith('/SEOHead')) return () => null;
      if (name.endsWith('/CommanderPageShell')) {
        return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
      }
      if (name.endsWith('/GameStarterInterestPoolsCard')) return () => null;
      if (name.includes('InSeatServiceAndTransferPanel')) return { __esModule: true, default: () => null };
      if (name.includes('TournamentExpressAndMysteryBounty')) {
        return {
          __esModule: true,
          ExpressPreRegisterModal: () => null,
          MysteryBountyRevealFeed: () => null,
          ScannableQrSvg: () => null,
        };
      }
      if (name.includes('prepaidTimeTopUpHelpers')) {
        return {
          PREPAID_TIME_LOW_THRESHOLD_MINUTES: 15,
          resolvePrepaidTimeLowState: () => ({ isLow: false, remainingMinutes: null, compBalance: 0 }),
          buildPrepaidTimeServicePayload: () => ({}),
        };
      }
      if (name.includes('offlineMemberPassCache')) {
        return {
          saveOfflineMemberPass: () => true,
          loadOfflineMemberPass: () => null,
          clearOfflineMemberPass: () => {},
          clearAllOfflineMemberPasses: () => {},
        };
      }
      if (name.endsWith('/PlayerLocaleSwitcher')) return switcherExports;
      if (name.endsWith('/usePlayerLocale')) return usePlayerLocaleExports;
      if (name.endsWith('/activeYieldUtils')) return activeYieldExports;
      if (name.includes('seatCallAck')) return { acknowledgeWaitlistSeatCall: async () => ({ ok: true }), isWaitlistEntryAcked: () => false, markWaitlistEntryAcked: () => {} };
      if (name.includes('playerApiContracts')) return playerApiContracts;
      return require(name);
    },
    { fetch: mockWaitlistFetch, localStorage: storage, window: win, navigator: {} }
  ).default;

  let wlTree;
  await renderer.act(async () => {
    wlTree = renderer.create(React.createElement(WaitlistPage));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => wlTree.unmount()));

  assert.ok(waitlistFetchedUrls.some((u) => u.includes('/api/commander/waitlist/eta?venue_id=55')));
  assert.ok(waitlistFetchedUrls.some((u) => u.includes('/api/commander/venues/55/active-yield')));

  const etaBadge = wlTree.root.findByProps({ 'data-testid': 'waitlist-eta-badge-plo|5/5' });
  assert.match(nodeText(etaBadge), /Estimated Wait: ~12-18 min/);

  // Switch locale to Spanish ('es') on waitlist page -> ETA label translates live!
  await renderer.act(async () => {
    wlTree.root.findByProps({ 'data-testid': 'player-locale-btn-es' }).props.onClick();
  });
  assert.match(nodeText(wlTree.root.findByProps({ 'data-testid': 'waitlist-eta-badge-plo|5/5' })), /Espera Estimada: ~12-18 min/);

  const yieldBanner = wlTree.root.findByProps({ 'data-testid': 'active-yield-happy-hour-banner' });
  assert.match(nodeText(yieldBanner), /2x Comps Active Now/);
  assert.match(nodeText(wlTree.root.findByProps({ 'data-testid': 'active-yield-seat-discount-pill' })), /50% Seat Fee Discount/);

  // Also verify venues/[id].js surfaces active-yield promotion banner
  const stableVenueRouter = { query: { id: '88' }, isReady: true, push: () => {}, back: () => {} };
  const stableSeoVenue = { id: 88, name: 'Bellagio Poker Room' };
  const VenueDetailPage = evalTranspiled(
    'pages/hub/commander/venues/[id].js',
    (name) => {
      if (name === 'next/router') return { useRouter: () => stableVenueRouter };
      if (name.endsWith('/SEOHead')) return () => null;
      if (name.includes('CommanderDiscoverySeoHead')) return { __esModule: true, default: () => null };
      if (name.endsWith('/venueSeo')) {
        return {
          fetchVenue: async () => ({ venue: null, status: 'ok' }),
          venueTitle: () => 'Bellagio',
          venueDescription: () => 'Bellagio Poker',
          venueEntityPath: () => '/hub/venues/88',
          isPublicVenue: () => true,
        };
      }
      if (name.endsWith('/commanderBreadcrumbs')) return { commanderBreadcrumbs: () => ({}) };
      if (name.endsWith('/supabase')) return { supabase: { channel: () => channel, removeChannel: () => {} } };
      if (name.endsWith('/authUtils')) return { getAuthUser: () => null };
      if (name.endsWith('/CommanderPageShell')) {
        return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
      }
      if (name.endsWith('/VenueActiveLeagues')) return () => null;
      if (name.endsWith('/commanderPublicReads')) return { normalizePublicPromotion: (x) => x };
      if (name.endsWith('/safeExternalHttpUrl.mjs')) return { safeExternalHttpUrl: () => null };
      if (name.endsWith('/GameStarterInterestPoolsCard')) return () => null;
      if (name.includes('InSeatServiceAndTransferPanel')) return { __esModule: true, default: () => null };
      if (name.includes('TournamentExpressAndMysteryBounty')) {
        return {
          __esModule: true,
          ExpressPreRegisterModal: () => null,
          MysteryBountyRevealFeed: () => null,
          ScannableQrSvg: () => null,
        };
      }
      if (name.includes('prepaidTimeTopUpHelpers')) {
        return {
          PREPAID_TIME_LOW_THRESHOLD_MINUTES: 15,
          resolvePrepaidTimeLowState: () => ({ isLow: false, remainingMinutes: null, compBalance: 0 }),
          buildPrepaidTimeServicePayload: () => ({}),
        };
      }
      if (name.includes('offlineMemberPassCache')) {
        return {
          saveOfflineMemberPass: () => true,
          loadOfflineMemberPass: () => null,
          clearOfflineMemberPass: () => {},
          clearAllOfflineMemberPasses: () => {},
        };
      }
      if (name.endsWith('/PlayerLocaleSwitcher')) return switcherExports;
      if (name.endsWith('/usePlayerLocale')) return usePlayerLocaleExports;
      if (name.includes('playerApiContracts')) return playerApiContracts;
      if (name.endsWith('/activeYieldUtils')) return activeYieldExports;
      if (name.includes('LeagueCareerHallOfFamePanel')) return { __esModule: true, default: () => null };
      if (name.includes('CalendarSubscribeButton')) return { __esModule: true, default: () => null };
      if (name.includes('ExpressDoorPassModal')) return { __esModule: true, default: () => null };
      return require(name);
    },
    {
      fetch: async (url) => {
        if (url.includes('/active-yield')) {
          return Response.json({
            success: true,
            data: {
              active: true,
              badge_label: 'Late Night 2x Comps Window',
              comp_multiplier: 2,
              seat_fee_discount_pct: 25,
            },
          });
        }
        return Response.json({
          success: true,
          data: { venue: { id: 88, name: 'Bellagio Poker Room', city: 'Las Vegas', state: 'NV' }, live_games: [] },
        });
      },
      localStorage: storage,
      window: win,
    }
  ).default;

  let venueTree;
  await renderer.act(async () => {
    venueTree = renderer.create(React.createElement(VenueDetailPage, { seoVenue: stableSeoVenue }));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => venueTree.unmount()));

  const venueYieldText = nodeText(venueTree.root.findByProps({ 'data-testid': 'venue-active-yield-banner' }));
  assert.match(venueYieldText, /Late Night 2x Comps Window/);
  assert.match(venueYieldText, /2x Comps/);
  assert.match(venueYieldText, /25% Seat Fee Off/);
});

test('Item #2: /hub/commander/player-card displays PassKit APNs Auto-Update & Parking-Lot Lock-Screen Geofence readiness pills and degrades gracefully when unconfigured', async (t) => {
  const storage = createMemoryStorage();
  const win = createDomEventTarget();

  const usePlayerLocaleExports = evalTranspiled(
    'src/lib/commander/usePlayerLocale.js',
    (name) => (name.includes('playerApiContracts') ? playerApiContracts : require(name)),
    { localStorage: storage, window: win }
  );
  const switcherExports = evalTranspiled(
    'src/components/commander/player/PlayerLocaleSwitcher.jsx',
    (name) => {
      if (name.includes('playerApiContracts')) return playerApiContracts;
      if (name.endsWith('/usePlayerLocale')) return usePlayerLocaleExports;
      return require(name);
    },
    { localStorage: storage, window: win }
  );

  let probeConfigured = true;
  const mockUseSWR = (key, fetcher) => {
    const [data, setData] = React.useState(null);
    React.useEffect(() => {
      if (!key) return undefined;
      let active = true;
      Promise.resolve(fetcher(key)).then((res) => {
        if (active) setData(res);
      });
      return () => { active = false; };
    }, [key]);
    return { data, isLoading: Boolean(key && !data) };
  };

  const loadCardDeps = (name) => {
    if (name === 'swr') return { __esModule: true, default: mockUseSWR };
    if (name === 'next/router') return { useRouter: () => ({ isReady: true, query: {}, push: () => {} }) };
    if (name.endsWith('/SEOHead')) return () => null;
    if (name.endsWith('/authUtils')) {
      return {
        useRequireAuth: () => ({ checking: false }),
        getAccessToken: () => ['tok', 'card'].join('-'),
        getFreshAccessToken: async () => ['tok', 'card'].join('-'),
      };
    }
    if (name.endsWith('/useTrainingBus')) return () => {};
    if (name.endsWith('/CommanderPageShell')) {
      return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
    }
    if (name.endsWith('/PlayerLocaleSwitcher')) return switcherExports;
    if (name.endsWith('/usePlayerLocale')) return usePlayerLocaleExports;
    if (name.includes('playerApiContracts')) return playerApiContracts;
    if (name.includes('TournamentExpressAndMysteryBounty')) {
      return {
        __esModule: true,
        ExpressPreRegisterModal: () => null,
        MysteryBountyRevealFeed: () => null,
        ScannableQrSvg: () => null,
      };
    }
    if (name.includes('offlineMemberPassCache')) {
      return {
        saveOfflineMemberPass: () => true,
        loadOfflineMemberPass: () => null,
        clearOfflineMemberPass: () => {},
        clearAllOfflineMemberPasses: () => {},
      };
    }
    return require(name);
  };

  const mockCardFetch = async (url) => {
    if (url.includes('/api/commander/public/member-pass-wallet') && url.includes('probe=1')) {
      if (!probeConfigured) {
        return Response.json({ success: true, data: { live_updates_supported: false, geofence_enabled: false } });
      }
      return Response.json({
        success: true,
        data: {
          live_updates_supported: true,
          geofence_enabled: true,
          geofence_radius_meters: 250,
        },
      });
    }
    if (url.includes('/api/commander/player-card/qr')) {
      return Response.json({
        success: true,
        data: { qr_token: ['CMDPLR1', 'demo'].join('.') },
      });
    }
    return Response.json({
      success: true,
      data: { memberships: [{ venue_id: 55, venue_name: 'Lodge Card Club', member_number: '1042' }] },
    });
  };

  const PlayerCardPage = evalTranspiled(
    'pages/hub/commander/player-card.js',
    loadCardDeps,
    {
      fetch: mockCardFetch,
      navigator: { onLine: true },
      document: { hidden: false, addEventListener: () => {}, removeEventListener: () => {} },
      localStorage: storage,
      window: win,
    }
  ).default;

  let treeConfigured;
  await renderer.act(async () => {
    treeConfigured = renderer.create(React.createElement(PlayerCardPage));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => treeConfigured.unmount()));

  assert.match(
    nodeText(treeConfigured.root.findByProps({ 'data-testid': 'wallet-live-updates-pill' })),
    /PassKit APNs Auto-Update Active/
  );
  assert.match(
    nodeText(treeConfigured.root.findByProps({ 'data-testid': 'wallet-geofence-readiness-pill' })),
    /Parking-Lot Lock-Screen Geofence \(250m\)/
  );

  // Unconfigured fallback degradation
  probeConfigured = false;
  let treeDegraded;
  await renderer.act(async () => {
    treeDegraded = renderer.create(React.createElement(PlayerCardPage));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => treeDegraded.unmount()));

  assert.match(
    nodeText(treeDegraded.root.findByProps({ 'data-testid': 'wallet-readiness-fallback-pill' })),
    /Standard Signed QR Ready/
  );
});

test('Items #7 & #16: TournamentLiveMediaCard renders chip leaders, bustouts, RFID hands & share copy on clock + my-status, and my-status renders Verified Staking Splits', async (t) => {
  assert.match(read('pages/hub/commander/tournament/[id]/clock.js'), /<TournamentLiveMediaCard\b/);
  assert.match(read('pages/hub/commander/tournament/[id]/my-status.js'), /<TournamentLiveMediaCard\b/);
  assert.match(read('pages/hub/commander/tournament/[id]/my-status.js'), /\/staking-splits/);

  const copiedTexts = [];
  const MediaCard = evalTranspiled(
    'src/components/commander/player/TournamentLiveMediaCard.jsx',
    (name) => {
      if (name === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
        };
      }
      if (name.endsWith('/authUtils')) return { getAccessToken: () => ['tok', 'media'].join('-') };
      return require(name);
    },
    {
      fetch: async (url) => {
        assert.match(url, /\/api\/commander\/tournaments\/t-777\/media-feed$/);
        return Response.json({
          success: true,
          data: {
            chip_leaders: [
              { player_name: 'Maria Konnikova', chips: 485000, table_number: 2, seat_number: 5, big_blinds: 97 },
              { player_name: 'Phil Ivey', chips: 410000, table_number: 1, seat_number: 3, big_blinds: 82 },
            ],
            updates: [
              {
                id: 'up-1',
                category: 'bustout',
                level: 14,
                title: 'Bubble Bursts On Table 2',
                body: 'Pocket Kings Hold Against Ace-Queen All-In Preflop.',
              },
            ],
            embargo_cleared_hands: [
              {
                id: 'rfid-1',
                hand_id: 'hand-9001',
                hand_number: 142,
                winner_name: 'Maria Konnikova',
                pot_size: 195000,
                summary: 'River Check-Raise Value Bet Called',
                board: ['As', 'Kd', '7d', '2c', 'Jh'],
              },
            ],
            share_card: {
              card_type: 'final_table',
              headline: 'Final Table Set At Lodge Championship',
            },
          },
        });
      },
      navigator: {
        clipboard: {
          writeText: async (txt) => { copiedTexts.push(txt); },
        },
      },
      document: { hidden: false },
    }
  ).default;

  let mediaTree;
  await renderer.act(async () => {
    mediaTree = renderer.create(
      React.createElement(MediaCard, { tournamentId: 't-777', tournamentName: '$1,000 Main Event' })
    );
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => mediaTree.unmount()));

  assert.match(nodeText(mediaTree.root.findByProps({ 'data-testid': 'tournament-media-chip-leaders' })), /Maria Konnikova/);
  assert.match(nodeText(mediaTree.root.findByProps({ 'data-testid': 'tournament-media-chip-leaders' })), /485,000/);
  assert.match(nodeText(mediaTree.root.findByProps({ 'data-testid': 'tournament-media-updates-list' })), /Bubble Bursts On Table 2/);
  assert.match(nodeText(mediaTree.root.findByProps({ 'data-testid': 'tournament-media-rfid-hands' })), /RFID Hand #142/);

  await renderer.act(async () => {
    await mediaTree.root.findByProps({ 'data-testid': 'copy-tournament-share-card-btn' }).props.onClick();
  });
  assert.equal(copiedTexts.length, 1);
  assert.match(copiedTexts[0], /\$1,000 Main Event/);
  assert.match(copiedTexts[0], /Final Table Set At Lodge Championship/);
  assert.equal(copiedTexts[0].includes('\u2014'), false);
  assert.match(
    nodeText(mediaTree.root.findByProps({ 'data-testid': 'tournament-share-card-copied-status' })),
    /Share Card Copied/
  );

  // Now render pages/hub/commander/tournament/[id]/my-status.js with active staking splits
  const fakeQueryChain = (row) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      neq: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: row, error: null }),
    };
    return chain;
  };

  const MyStatusPage = evalTranspiled(
    'pages/hub/commander/tournament/[id]/my-status.js',
    (name) => {
      if (name === 'next/router') return { useRouter: () => ({ query: { id: 't-777' }, push: () => {}, back: () => {} }) };
      if (name.endsWith('/supabase')) {
        return {
          supabase: {
            from: (tbl) =>
              tbl === 'commander_tournaments'
                ? fakeQueryChain({ id: 't-777', name: '$1,000 Main Event', status: 'running', players_remaining: 18 })
                : fakeQueryChain({ id: 'ent-1', tournament_id: 't-777', player_id: 'u-7', status: 'active', current_chips: 220000, table_number: 2, seat_number: 4 }),
          },
        };
      }
      if (name.endsWith('/SEOHead')) return () => null;
      if (name.endsWith('/TournamentStoryCard')) return () => null;
      if (name.endsWith('/useTournamentRealtime')) return () => {};
      if (name.endsWith('/authUtils')) {
        const stableUser = { id: 'u-7' };
        return {
          useRequireAuth: () => ({ user: stableUser, checking: false }),
          getAccessToken: () => ['tok', 'status'].join('-'),
        };
      }
      if (name.endsWith('/useTrainingBus')) return () => {};
      if (name.endsWith('/EventBus')) return { busEmit: { dataMutated: () => {} } };
      if (name.endsWith('/CommanderPageShell')) {
        return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
      }
      if (name.endsWith('/TournamentCheckInCard')) return () => null;
      if (name.endsWith('/TournamentLiveMediaCard')) return { __esModule: true, default: MediaCard };
      if (name.endsWith('/PlayerLocaleSwitcher')) return { __esModule: true, default: () => null };
      if (name.endsWith('/usePlayerLocale')) {
        return { usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k, v) => playerApiContracts.tPlayer(k, 'en', v) }) };
      }
      if (name.includes('playerApiContracts')) return playerApiContracts;
      return require(name);
    },
    {
      fetch: async (url) => {
        if (url.includes('/staking-splits')) {
          return Response.json({
            success: true,
            data: {
              player_retained_pct: 60,
              total_sold_pct: 40,
              escrow_verified: true,
              splits: [
                { id: 'sp-1', backer_name: 'Daniel Negreanu', share_pct: 25, markup: 1.15, payout_amount: 3750 },
                { id: 'sp-2', backer_name: 'Erik Seidel', share_pct: 15, markup: 1.10, payout_amount: null },
              ],
            },
          });
        }
        if (url.includes('/media-feed')) {
          return Response.json({ success: true, data: { chip_leaders: [], updates: [], embargo_cleared_hands: [] } });
        }
        return Response.json({
          success: true,
          data: { entry: { id: 'ent-1', status: 'active', current_chips: 220000, table_number: 2, seat_number: 4 } },
        });
      },
      document: { hidden: false, addEventListener: () => {}, removeEventListener: () => {} },
      window: {},
    }
  ).default;

  let statusTree;
  await renderer.act(async () => {
    statusTree = renderer.create(React.createElement(MyStatusPage));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => statusTree.unmount()));

  const stakingCard = statusTree.root.findByProps({ 'data-testid': 'tournament-staking-splits-card' });
  const stakingText = nodeText(stakingCard);
  assert.match(stakingText, /Verified Tournament Staking Splits/);
  assert.match(stakingText, /Retained 60%/);
  assert.match(stakingText, /Sold 40%/);
  assert.match(stakingText, /Daniel Negreanu/);
  assert.match(stakingText, /\$3,750/);
  assert.match(stakingText, /Erik Seidel/);
  assert.ok(statusTree.root.findByProps({ 'data-testid': 'tournament-live-media-card' }));
});

test('Item #22: PostSessionGtoFlywheelCard computes Loyalty XP and wires GTO Hand Analyzer, Personalized Leak Drill, and Club Arena links on history & hand-history', async (t) => {
  assert.match(read('pages/hub/commander/history/index.js'), /<PostSessionGtoFlywheelCard\b/);
  assert.match(read('pages/hub/commander/hand-history/index.js'), /<PostSessionGtoFlywheelCard\b/);

  const storage = createMemoryStorage();
  const win = createDomEventTarget();

  const usePlayerLocaleExports = evalTranspiled(
    'src/lib/commander/usePlayerLocale.js',
    (name) => (name.includes('playerApiContracts') ? playerApiContracts : require(name)),
    { localStorage: storage, window: win }
  );

  const FlywheelCard = evalTranspiled(
    'src/components/commander/player/PostSessionGtoFlywheelCard.jsx',
    (name) => {
      if (name === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
        };
      }
      if (name.includes('playerApiContracts')) return playerApiContracts;
      if (name.endsWith('/usePlayerLocale')) return usePlayerLocaleExports;
      return require(name);
    },
    { localStorage: storage, window: win }
  ).default;

  // 160 min => round((160/60)*15)=40 XP + 3 cleared hands * 5 = 55 XP
  let tree;
  await renderer.act(async () => {
    tree = renderer.create(
      React.createElement(FlywheelCard, {
        session: {
          id: 'sess-42',
          venue_id: 55,
          venue_name: 'Lodge Card Club',
          game_type: 'PLO',
          stakes: '5/5',
          total_time_minutes: 160,
          embargo_cleared_hand_ids: ['hnd-101', 'hnd-102', 'hnd-103'],
        },
      })
    );
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const xpBadge = nodeText(tree.root.findByProps({ 'data-testid': 'flywheel-loyalty-xp-badge' }));
  assert.match(xpBadge, /\+55 Loyalty XP/);

  const analyzeLink = tree.root.findByProps({ 'data-testid': 'flywheel-analyze-hands-link' });
  assert.equal(analyzeLink.props.href, '/hub/commander/hand-history?variant=plo&hand_id=hnd-101&live_session=sess-42');
  assert.match(nodeText(analyzeLink), /Analyze Embargo-Cleared Hands/);

  const drillLink = tree.root.findByProps({ 'data-testid': 'flywheel-leak-drill-link' });
  assert.equal(drillLink.props.href, '/hub/training?source=commander_live&variant=plo&stakes=5%2F5&live_session=sess-42');
  assert.match(nodeText(drillLink), /Start Personalized Leak Drill/);

  const arenaLink = tree.root.findByProps({ 'data-testid': 'flywheel-club-arena-link' });
  assert.equal(arenaLink.props.href, '/hub/club-arena?source=commander_live&venue_id=55');
  assert.match(nodeText(arenaLink), /Play Online In Club Arena/);
});
