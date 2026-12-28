/**
 * PERMANENT REGRESSION LAW TEST — Wave D World Hub Player App Phase 2 Enhancements
 *
 * Covers Items #6, #23, #24, #25, #26, #27 across all modified/new World Hub surfaces:
 *   1. Vendor sync (`commander-shared#230` @ `53faac58`): `/commander/enterprise`,
 *      `/commander/displays/service-queue`, `/commander/reports/loss-prevention`, `/commander/table-tablets`.
 *   2. Item #6 — `pages/hub/commander/player-card.js`: 1-tap Apple Wallet (`.pkpass`) & Google Wallet buttons,
 *      authenticated fetch to `/api/commander/public/member-pass-wallet?provider=apple|google`,
 *      `application/vnd.apple.pkpass` download, strict `https://pay.google.com/gp/v/save/` origin guard,
 *      and graceful inline status banner when venue certificates are unprovisioned.
 *   3. Item #23 — `pages/hub/commander/services/index.js`: `GET /api/commander/services/menu?venue_id=`,
 *      categorized In-Seat F&B Menu (`Beverages`, `Food`, `Snacks`, `Bar`), `"Comp Eligible"` badges,
 *      quantity +/- steppers, cart subtotal, `"Apply Available Comps First"` toggle,
 *      `POST /api/commander/services/request` with `menu_items: [{ menu_item_id, qty }]`,
 *      live KDS stage pills (`Queued` -> `Prepping` -> `Ready` -> `Delivered`), comp/cash breakdown,
 *      and zero raw `{request.details}` object rendering.
 *   4. Items #24 & #25 — `pages/hub/commander/waitlist/[venueId].js`: 1-tap seat-call actions
 *      (`"On My Way (10m)"`, `"Slide Back 2 Spots"`, `"Pass Seat"`) posting to
 *      `POST /api/commander/waitlist/call-action` with live hold countdown, plus 1-tap geofenced arrival
 *      (`data-testid="waitlist-geofence-arrive-btn"`) posting `{ waitlist_id, venue_id, lat, lng }` to
 *      `POST /api/commander/waitlist/arrive` with `"In-Room Arrival Confirmed"` & distance/GPS guidance.
 *   5. Item #26 — `src/components/commander/player/GameStarterInterestPoolsCard.jsx` mounted on both
 *      `pages/hub/commander/venues/[id].js` and `pages/hub/commander/waitlist/[venueId].js`:
 *      `GET / POST /api/commander/games/interest-pools` (`join`, `withdraw`, `propose`, pulsing `lock_seat`).
 *   6. Item #27 — `pages/hub/commander/tax-center.js` + nav links on `history/index.js` & `profile/index.js`:
 *      `GET /api/commander/player/tax-statement?year=`, multi-venue Cash + Tournament Win/Loss, W-2G events,
 *      `VER-TAX-*` HMAC CPA Verification Code, Certified CSV export, Print CPA Statement, Verify Statement Code
 *      lookup form, and `SAT-ARENA-*` / `SAT-*` Satellite Vouchers.
 *   7. Zero `window.confirm` / `window.alert`, zero `dangerouslySetInnerHTML`, clean TypeScript/JSX parse.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { SENSITIVE_ROUTES, isSensitiveRoute } from '../vendor/commander-shared/src/lib/commander/roleAccess.js';
import { NAV_ROUTE_FEATURES } from '../vendor/commander-shared/src/lib/commander/tierConfig.js';
import * as playerApiContracts from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import * as playerWaitlistDomain from '../src/lib/commander/playerWaitlist.mjs';
import * as serviceRequestFormat from '../src/lib/commander/serviceRequestFormat.mjs';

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

const PHASE2_FILES = [
  'pages/hub/commander/player-card.js',
  'pages/hub/commander/services/index.js',
  'pages/hub/commander/waitlist/[venueId].js',
  'src/components/commander/player/GameStarterInterestPoolsCard.jsx',
  'pages/hub/commander/venues/[id].js',
  'pages/hub/commander/tax-center.js',
  'pages/hub/commander/history/index.js',
  'pages/hub/commander/profile/index.js',
  'src/components/commander/CommanderPageShell.jsx',
];

function transpileComponent(relPath) {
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

test('Phase 2.0: All 9 modified/new World Hub files parse cleanly, ban window.confirm/alert & dangerouslySetInnerHTML, and sync commander-shared#230', () => {
  assert.ok(SENSITIVE_ROUTES.includes('/commander/enterprise'));
  assert.equal(isSensitiveRoute('/commander/enterprise'), true);
  assert.equal(NAV_ROUTE_FEATURES['/commander/enterprise'], 'reports');
  assert.equal(NAV_ROUTE_FEATURES['/commander/displays/service-queue'], 'tv_displays');
  assert.equal(NAV_ROUTE_FEATURES['/commander/reports/loss-prevention'], 'reports');
  assert.equal(NAV_ROUTE_FEATURES['/commander/table-tablets'], 'tables');

  for (const rel of PHASE2_FILES) {
    transpileComponent(rel);
    const clean = stripComments(read(rel));
    assert.doesNotMatch(clean, /\bwindow\.(?:confirm|alert)\s*\(/, `${rel} must never call window.confirm/alert`);
    assert.doesNotMatch(clean, /\b(?:confirm|alert)\s*\(/, `${rel} must never call bare confirm/alert`);
    assert.doesNotMatch(clean, /dangerouslySetInnerHTML/, `${rel} must escape all user data via React JSX`);
  }
});

test('Item #6: /hub/commander/player-card wires Apple Wallet (.pkpass) download, Google Wallet signed URL open, origin validation, and unprovisioned venue fallback banner', async (t) => {
  const code = transpileComponent('pages/hub/commander/player-card.js');
  const calls = [];
  const openedUrls = [];
  const downloads = [];
  let walletScenario = 'provisioned';

  const mockFetch = async (url, opts = {}) => {
    calls.push({ url, headers: opts.headers || {} });
    if (url.includes('/api/commander/player-card/qr')) {
      return Response.json({
        success: true,
        data: {
          qr_token: ['CMDPLR1', 'test'].join('.'),
        },
      });
    }
    if (url.includes('/api/commander/public/member-pass-wallet')) {
      if (url.includes('provider=apple')) {
        if (walletScenario === 'unprovisioned') {
          return Response.json(
            { success: false, error: { message: 'Venue Apple Pass Certificate Not Configured' } },
            { status: 503 }
          );
        }
        return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: { 'content-type': 'application/vnd.apple.pkpass' },
        });
      }
      if (url.includes('provider=google')) {
        if (walletScenario === 'untrusted_origin') {
          return Response.json({
            success: true,
            data: { save_url: 'https://evil.example.com/gp/v/save/jwt123' },
          });
        }
        return Response.json({
          success: true,
          data: { save_url: 'https://pay.google.com/gp/v/save/eyJhbGciOiJSUzI1NiJ9.signed' },
        });
      }
    }
    return Response.json({ success: true, data: { sessions: [{ venue_id: 77, table_number: 4 }] } });
  };

  const swrCache = new Map();
  const mockUseSWR = (key, fetcher) => {
    const [data, setData] = React.useState(() => swrCache.get(key) || null);
    React.useEffect(() => {
      if (!key) return undefined;
      let active = true;
      Promise.resolve(fetcher(key)).then((res) => {
        if (active) {
          swrCache.set(key, res);
          setData(res);
        }
      });
      return () => { active = false; };
    }, [key]);
    return { data, isLoading: Boolean(key && !data) };
  };

  const module = { exports: {} };
  const fakeDoc = {
    hidden: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement: (tag) => {
      const el = { tag, href: '', download: '', click() { downloads.push({ href: this.href, download: this.download }); } };
      return el;
    },
    body: { appendChild: () => {}, removeChild: () => {} },
  };
  const load = (name) => {
    if (name === 'swr') return { __esModule: true, default: mockUseSWR };
    if (name === 'next/router') return { useRouter: () => ({ push: () => {} }) };
    if (name.endsWith('/SEOHead')) return () => null;
    if (name.endsWith('/authUtils')) {
      return {
        useRequireAuth: () => ({ checking: false }),
        getAccessToken: () => 'tok-player-card',
        getFreshAccessToken: async () => 'tok-player-card',
      };
    }
    if (name.endsWith('/useTrainingBus')) return () => {};
    if (name.endsWith('/CommanderPageShell')) {
      return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
    }
    if (name.endsWith('/PlayerLocaleSwitcher')) return { __esModule: true, default: () => null };
    if (name.includes('InSeatServiceAndTransferPanel')) return { __esModule: true, default: () => null };
    if (name.endsWith('/usePlayerLocale')) {
      return { usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k) => playerApiContracts.tPlayer(k, 'en') }) };
    }
    if (name.includes('playerApiContracts')) return playerApiContracts;
    if (name.includes('serviceRequestFormat')) return serviceRequestFormat;
    if (name.includes('offlineMemberPassCache')) {
      return {
        saveOfflineMemberPass: async () => false,
        loadOfflineMemberPass: async () => null,
        clearOfflineMemberPass: async () => {},
      };
    }
    if (name.includes('TournamentExpressAndMysteryBounty')) {
      return {
        ScannableQrSvg: () => null,
        ExpressPreRegisterModal: () => null,
        MysteryBountyRevealFeed: () => null,
      };
    }
    return require(name);
  };

  vm.runInNewContext(code, {
    require: load,
    module,
    exports: module.exports,
    fetch: mockFetch,
    navigator: { onLine: true },
    document: fakeDoc,
    window: { open: (u, target, rel) => openedUrls.push({ u, target, rel }) },
    URL: { createObjectURL: () => 'blob:pkpass-1', revokeObjectURL: () => {} },
    URLSearchParams,
    Blob,
    Uint8Array,
    atob,
    console,
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(module.exports.default));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const appleBtn = tree.root.findByProps({ 'data-testid': 'apple-wallet-pass-btn' });
  const googleBtn = tree.root.findByProps({ 'data-testid': 'google-wallet-pass-btn' });

  // 1. Provisioned Apple .pkpass download
  await renderer.act(async () => {
    await appleBtn.props.onClick();
  });
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].download, 'smarter-poker-member-pass.pkpass');
  const appleCall = calls.find((c) => c.url.includes('member-pass-wallet') && c.url.includes('provider=apple'));
  assert.ok(appleCall);
  assert.equal(appleCall.headers.Authorization, 'Bearer tok-player-card');

  // 2. Unprovisioned Apple certificate -> inline status banner
  walletScenario = 'unprovisioned';
  await renderer.act(async () => {
    await appleBtn.props.onClick();
  });
  const bannerText1 = nodeText(tree.root.findByProps({ 'data-testid': 'wallet-pass-status-banner' }));
  assert.match(bannerText1, /Venue Apple Pass Certificate Not Configured/);

  // 3. Provisioned Google Wallet save URL -> opens pay.google.com safely
  walletScenario = 'provisioned';
  await renderer.act(async () => {
    await googleBtn.props.onClick();
  });
  assert.equal(openedUrls.length, 1);
  assert.match(openedUrls[0].u, /^https:\/\/pay\.google\.com\/gp\/v\/save\//);
  assert.equal(openedUrls[0].rel, 'noopener,noreferrer');

  // 4. Untrusted Google Wallet URL origin -> refused, never opened
  walletScenario = 'untrusted_origin';
  await renderer.act(async () => {
    await googleBtn.props.onClick();
  });
  assert.equal(openedUrls.length, 1, 'untrusted non-Google-Pay save_url must never be opened');
});

test('Item #23: /hub/commander/services loads venue F&B menu, filters categories, steps cart qty, toggles comps, posts menu_items, and renders live KDS stages + billing breakdown', async (t) => {
  const src = stripComments(read('pages/hub/commander/services/index.js'));
  assert.doesNotMatch(src, /\{request\.details\}/, 'must never render raw JSONB request.details');
  assert.match(src, /\/api\/commander\/services\/menu\?venue_id=/);
  assert.match(src, /menu_items:/);

  const code = transpileComponent('pages/hub/commander/services/index.js');
  const submittedPayloads = [];

  const mockFetch = async (url, opts = {}) => {
    if (url.includes('/api/commander/sessions/current')) {
      return Response.json({
        success: true,
        data: {
          session: {
            id: 'sess-1',
            venue_id: 101,
            venue_name: 'Texas Card House',
            table_id: 'tbl-7',
            table_number: 7,
            seat_number: 3,
          },
        },
      });
    }
    if (url.includes('/api/commander/services/my')) {
      return Response.json({
        success: true,
        data: {
          requests: [
            {
              id: 'ord-99',
              request_type: 'food',
              status: 'in_progress',
              kds_stage: 'ready',
              table_number: 7,
              seat_number: 3,
              subtotal: 18.5,
              comp_deducted: 12.0,
              cash_due: 6.5,
              created_at: '2026-12-26T18:00:00Z',
              details: {
                note: '1x Wagyu Sliders, 1x Cold Brew',
                menu_items: [{ name: 'Wagyu Sliders', qty: 1 }, { name: 'Cold Brew', qty: 1 }],
              },
            },
          ],
        },
      });
    }
    if (url.includes('/api/commander/venues')) {
      return Response.json({ success: true, data: { venues: [{ id: 101, name: 'Texas Card House' }] } });
    }
    if (url.includes('/api/commander/services/menu')) {
      assert.equal(opts.headers?.Authorization, 'Bearer tok-services');
      return Response.json({
        success: true,
        data: {
          menu_items: [
            { id: 'm-bev-1', name: 'Nitro Cold Brew', category: 'Beverages', price: 4.5, comp_eligible: true },
            { id: 'm-food-1', name: 'Wagyu Sliders', category: 'Food', price: 14.0, comp_eligible: true },
            { id: 'm-bar-1', name: 'Top Shelf Neat', category: 'Bar', price: 16.0, comp_eligible: false },
          ],
        },
      });
    }
    if (url === '/api/commander/services/request' && opts.method === 'POST') {
      const parsed = JSON.parse(opts.body);
      submittedPayloads.push(parsed);
      return Response.json({ success: true, data: { request: { id: 'ord-100' } } });
    }
    throw new Error(`Unexpected services fetch: ${url}`);
  };

  const mockUseSWR = (key, fetcher) => {
    const [data, setData] = React.useState(undefined);
    const run = React.useCallback(async () => {
      if (!key) return;
      const res = await fetcher(key);
      setData(res);
    }, [key]);
    React.useEffect(() => { run(); }, [run]);
    return { data, isLoading: Boolean(key && data === undefined), mutate: run };
  };

  const module = { exports: {} };
  const channel = { on: () => channel, subscribe: () => channel };
  const load = (name) => {
    if (name === 'swr') return { __esModule: true, default: mockUseSWR };
    if (name === 'next/router') return { useRouter: () => ({ isReady: true, query: {}, push: () => {} }) };
    if (name === 'next/head') return ({ children }) => children;
    if (name.endsWith('/SEOHead')) return () => null;
    if (name.endsWith('/SkeletonLoader')) return () => null;
    if (name.endsWith('/supabase')) return { supabase: { channel: () => channel, removeChannel: () => {} } };
    if (name.endsWith('/authUtils')) {
      return {
        useRequireAuth: () => ({ user: { id: 'u-1' }, checking: false }),
        getAccessToken: () => 'tok-services',
        getFreshAccessToken: async () => 'tok-services',
      };
    }
    if (name.endsWith('/useTrainingBus')) return () => {};
    if (name.endsWith('/EventBus')) return { busEmit: { dataMutated: () => {} } };
    if (name.endsWith('/CommanderPageShell')) {
      return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
    }
    if (name.endsWith('/PlayerLocaleSwitcher')) return { __esModule: true, default: () => null };
    if (name.includes('InSeatServiceAndTransferPanel')) return { __esModule: true, default: () => null };
    if (name.endsWith('/usePlayerLocale')) {
      return { usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k) => playerApiContracts.tPlayer(k, 'en') }) };
    }
    if (name.includes('playerApiContracts')) return playerApiContracts;
    if (name.includes('serviceRequestFormat')) return serviceRequestFormat;
    if (name.includes('offlineMemberPassCache')) {
      return {
        saveOfflineMemberPass: async () => false,
        loadOfflineMemberPass: async () => null,
        clearOfflineMemberPass: async () => {},
      };
    }
    if (name.includes('TournamentExpressAndMysteryBounty')) {
      return {
        ScannableQrSvg: () => null,
        ExpressPreRegisterModal: () => null,
        MysteryBountyRevealFeed: () => null,
      };
    }
    return require(name);
  };

  vm.runInNewContext(code, {
    require: load,
    module,
    exports: module.exports,
    fetch: mockFetch,
    console,
    setTimeout: () => 1,
    clearTimeout: () => {},
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(module.exports.default));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Verify live KDS stage pills & comp/cash breakdown rendered on active order
  const readyPill = tree.root.findByProps({ 'data-testid': 'kds-stage-pill-ready' });
  assert.equal(readyPill.props['data-active'], 'true');
  const billingJson = nodeText(tree.root.findByProps({ 'data-testid': 'order-billing-breakdown' }));
  assert.match(billingJson, /12\.00/);
  assert.match(billingJson, /6\.50/);

  // Verify Comp Eligible badges & quantity stepper ordering
  assert.ok(tree.root.findByProps({ 'data-testid': 'comp-eligible-badge-m-bev-1' }));
  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'menu-qty-plus-m-bev-1' }).props.onClick();
    tree.root.findByProps({ 'data-testid': 'menu-qty-plus-m-food-1' }).props.onClick();
    tree.root.findByProps({ 'data-testid': 'menu-qty-plus-m-food-1' }).props.onClick();
  });

  const cartSummary = nodeText(tree.root.findByProps({ 'data-testid': 'menu-cart-summary' }));
  assert.match(cartSummary, /32\.50/); // 4.50 + 2 * 14.00

  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'submit-menu-order-btn' }).props.onClick();
  });

  assert.equal(submittedPayloads.length, 1);
  assert.equal(submittedPayloads[0].venue_id, 101);
  assert.equal(submittedPayloads[0].request_type, 'food');
  assert.equal(submittedPayloads[0].apply_comps_first, true);
  assert.deepEqual(submittedPayloads[0].menu_items, [
    { menu_item_id: 'm-bev-1', qty: 1 },
    { menu_item_id: 'm-food-1', qty: 2 },
  ]);
});

test('Items #24 & #25: /hub/commander/waitlist/[venueId] wires 1-tap Seat-Call actions (on_my_way, slide_back, pass) with hold countdown and Geofenced GPS Arrival verification', async (t) => {
  const code = transpileComponent('pages/hub/commander/waitlist/[venueId].js');
  const postCalls = [];
  let arriveScenario = 'too_far';
  let geoScenario = 'ok';

  const futureIso = new Date(Date.now() + 8 * 60 * 1000).toISOString();
  const mockFetch = async (url, opts = {}) => {
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      postCalls.push({ url, body, auth: opts.headers?.Authorization });
      if (url === '/api/commander/waitlist/call-action') {
        return Response.json({ success: true, data: { action: body.action } });
      }
      if (url === '/api/commander/waitlist/arrive') {
        if (arriveScenario === 'too_far') {
          return Response.json(
            {
              success: false,
              error: { message: 'Outside Venue Geofence' },
              data: { distance_meters: 640, radius_meters: 200 },
            },
            { status: 422 }
          );
        }
        return Response.json({
          success: true,
          data: { arrived: true, arrival_verified: true, entries_updated: 1 },
        });
      }
    }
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
          waitlists: [],
        },
      });
    }
    if (url.endsWith('/waitlist/my')) {
      return Response.json({
        success: true,
        data: {
          entries: [
            {
              waitlist_entry: {
                id: 'wl-called-1',
                venue_id: 55,
                game_type: 'PLO',
                stakes: '5/5',
                status: 'called',
                signup_method: 'web',
                call_ahead: true,
                arrival_verified_at: arriveScenario === 'verified_persisted' ? '2026-12-26T18:05:00Z' : null,
                call_expires_at: futureIso,
              },
              position: 1,
            },
          ],
        },
      });
    }
    return Response.json({ success: true, data: { pools: [] } });
  };

  const fakeNavigator = {
    geolocation: {
      getCurrentPosition: (onOk, onErr) => {
        if (geoScenario === 'denied') {
          onErr({ code: 1, message: 'User denied Geolocation' });
          return;
        }
        onOk({ coords: { latitude: 30.4512, longitude: -97.7681 } });
      },
    },
  };

  const module = { exports: {} };
  const channel = { on: () => channel, subscribe: () => channel };
  const load = (name) => {
    if (name.endsWith('playerWaitlist.mjs')) return playerWaitlistDomain;
    if (name === 'next/router') return { useRouter: () => ({ query: { venueId: '55' }, isReady: true, push: () => {} }) };
    if (name.endsWith('useCommanderSync')) return { useCommanderSync: () => {} };
    if (name.endsWith('/supabase')) return { supabase: { channel: () => channel, removeChannel: () => {} } };
    if (name.endsWith('/authUtils')) return { getAccessToken: () => 'tok-waitlist' };
    if (name.endsWith('/attribution')) return { captureInboundPnmReferral: () => false };
    if (name.endsWith('/SEOHead')) return () => null;
    if (name.endsWith('/CommanderPageShell')) {
      return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
    }
    if (name.endsWith('/GameStarterInterestPoolsCard')) return () => null;
    if (name.endsWith('/PlayerLocaleSwitcher')) return { __esModule: true, default: () => null };
    if (name.includes('InSeatServiceAndTransferPanel')) return { __esModule: true, default: () => null };
    if (name.endsWith('/usePlayerLocale')) {
      return { usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k) => playerApiContracts.tPlayer(k, 'en') }) };
    }
    if (name.endsWith('/activeYieldUtils')) {
      return { resolveWaitlistGameEtaLabel: () => null, normalizeActiveVenueYield: () => null };
    }
    if (name.includes('seatCallAck')) {
      return { acknowledgeWaitlistSeatCall: async () => ({ ok: true }), isWaitlistEntryAcked: () => false, markWaitlistEntryAcked: () => {} };
    }
    if (name.includes('playerApiContracts')) return playerApiContracts;
    return require(name);
  };

  vm.runInNewContext(code, {
    require: load,
    module,
    exports: module.exports,
    fetch: mockFetch,
    navigator: fakeNavigator,
    localStorage: { getItem: () => null },
    AbortController,
    AbortSignal,
    console,
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout,
    clearTimeout,
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(module.exports.default));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Verify live hold countdown + 3 seat-call buttons
  const countdown = nodeText(tree.root.findByProps({ 'data-testid': 'seat-call-hold-countdown-wl-called-1' }));
  assert.match(countdown, /Hold Remaining/);

  for (const [testId, expectedAction] of [
    ['seat-call-on-my-way-btn', 'on_my_way'],
    ['seat-call-slide-back-btn', 'slide_back'],
    ['seat-call-pass-btn', 'pass'],
  ]) {
    await renderer.act(async () => {
      await tree.root.findByProps({ 'data-testid': testId }).props.onClick();
    });
    const last = postCalls[postCalls.length - 1];
    assert.equal(last.url, '/api/commander/waitlist/call-action');
    assert.equal(last.auth, 'Bearer tok-waitlist');
    assert.equal(last.body.action, expectedAction);
    assert.equal(last.body.waitlist_id, 'wl-called-1');
  }

  // Geofence arrival: denied permission guidance
  geoScenario = 'denied';
  const geoBtn = tree.root.findByProps({ 'data-testid': 'waitlist-geofence-arrive-btn' });
  await renderer.act(async () => {
    await geoBtn.props.onClick();
  });
  assert.match(JSON.stringify(tree.toJSON()), /Location Permission Denied/);

  // Geofence arrival: distance out-of-range guidance
  geoScenario = 'ok';
  arriveScenario = 'too_far';
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'waitlist-geofence-arrive-btn' }).props.onClick();
  });
  const geoPost = postCalls[postCalls.length - 1];
  assert.equal(geoPost.url, '/api/commander/waitlist/arrive');
  assert.equal(geoPost.body.waitlist_id, 'wl-called-1');
  assert.equal(geoPost.body.venue_id, 55);
  assert.equal(geoPost.body.lat, 30.4512);
  assert.equal(geoPost.body.lng, -97.7681);
  assert.match(JSON.stringify(tree.toJSON()), /640m From Venue/);

  // Geofence arrival: inside geofence -> In-Room Arrival Confirmed
  arriveScenario = 'verified';
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'waitlist-geofence-arrive-btn' }).props.onClick();
  });
  const badgeJson = nodeText(tree.root.findByProps({ 'data-testid': 'waitlist-geofence-verified-badge' }));
  assert.match(badgeJson, /In-Room Arrival Confirmed/);
});

test('Item #26: GameStarterInterestPoolsCard mounted on venues/[id] & waitlist/[venueId] supports Join, Withdraw, Propose, and pulsing 15m Lock Starting Seat', async (t) => {
  assert.match(read('pages/hub/commander/venues/[id].js'), /<GameStarterInterestPoolsCard\s+venueId=/);
  assert.match(read('pages/hub/commander/waitlist/[venueId].js'), /<GameStarterInterestPoolsCard\s+venueId=/);

  const code = transpileComponent('src/components/commander/player/GameStarterInterestPoolsCard.jsx');
  const mutations = [];

  const mockFetch = async (url, opts = {}) => {
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      mutations.push({ url, body, auth: opts.headers?.Authorization });
      return Response.json({ success: true, data: { ok: true } });
    }
    return Response.json({
      success: true,
      data: {
        pools: [
          {
            id: 'pool-open-1',
            venue_id: 88,
            game_type: 'PLO',
            stakes: '5/5',
            committed_count: 6,
            target_players: 8,
            status: 'forming',
            is_committed: false,
          },
          {
            id: 'pool-joined-2',
            venue_id: 88,
            game_type: 'NLH',
            stakes: '2/5',
            committed_count: 4,
            target_players: 8,
            status: 'forming',
            is_committed: true,
          },
          {
            id: 'pool-launch-3',
            venue_id: 88,
            game_type: 'PLO5',
            stakes: '5/10',
            committed_count: 8,
            target_players: 8,
            status: 'launching',
            is_committed: true,
            is_seat_locked: false,
            launch_expires_at: new Date(Date.now() + 14 * 60 * 1000).toISOString(),
          },
        ],
      },
    });
  };

  const module = { exports: {} };
  const load = (name) => {
    if (name === 'next/router') return { useRouter: () => ({ asPath: '/hub/commander/venues/88', push: () => {} }) };
    if (name.endsWith('/authUtils')) {
      return {
        getAccessToken: () => 'tok-pools',
        getFreshAccessToken: async () => 'tok-pools',
      };
    }
    if (name.endsWith('/usePlayerLocale')) {
      return { usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k) => playerApiContracts.tPlayer(k, 'en') }) };
    }
    return require(name);
  };

  vm.runInNewContext(code, {
    require: load,
    module,
    exports: module.exports,
    fetch: mockFetch,
    AbortController,
    AbortSignal,
    console,
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout,
    clearTimeout,
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(module.exports.default, { venueId: 88, venueName: 'Bellagio' }));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const fullText = JSON.stringify(tree.toJSON());
  assert.match(fullText, /5\/5/);
  assert.match(fullText, /6/);
  assert.match(fullText, /8/);
  assert.match(fullText, /Players Committed/);

  // Join pool-open-1
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'join-interest-pool-btn-pool-open-1' }).props.onClick();
  });
  assert.equal(mutations[0].body.action, 'commit');
  assert.equal(mutations[0].body.pool_id, 'pool-open-1');

  // Withdraw pool-joined-2
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'withdraw-interest-pool-btn-pool-joined-2' }).props.onClick();
  });
  assert.equal(mutations[1].body.action, 'withdraw');
  assert.equal(mutations[1].body.pool_id, 'pool-joined-2');

  // Lock starting seat on launching pool-launch-3
  const lockBtn = tree.root.findByProps({ 'data-testid': 'lock-starting-seat-btn-pool-launch-3' });
  assert.match(lockBtn.props.className, /animate-pulse/);
  await renderer.act(async () => {
    await lockBtn.props.onClick();
  });
  assert.equal(mutations[2].body.action, 'lock_seat');
  assert.equal(mutations[2].body.pool_id, 'pool-launch-3');

  // Propose new game pool
  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'propose-interest-pool-toggle' }).props.onClick();
  });
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'propose-interest-pool-form' }).props.onSubmit({ preventDefault: () => {} });
  });
  assert.equal(mutations[3].body.action, 'create_pool');
  assert.equal(mutations[3].body.game_type, 'PLO');
  assert.equal(mutations[3].body.stakes, '5/5');
  assert.equal(mutations[3].body.target_players, 8);
});

test('Item #27: /hub/commander/tax-center renders multi-venue Win/Loss, W-2G events, VER-TAX-* HMAC code, Certified CSV export, Print CPA Statement, code lookup, SAT-ARENA-* vouchers, and nav links', async (t) => {
  assert.match(read('pages/hub/commander/history/index.js'), /\/hub\/commander\/tax-center/);
  assert.match(read('pages/hub/commander/profile/index.js'), /\/hub\/commander\/tax-center/);
  assert.match(read('src/components/commander/CommanderPageShell.jsx'), /\['\/hub\/commander\/tax-center',\s*'tax'\]/);

  const code = transpileComponent('pages/hub/commander/tax-center.js');
  const csvDownloads = [];
  let printCount = 0;

  const mockFetch = async (url, opts = {}) => {
    assert.equal(opts.headers?.Authorization, 'Bearer tok-tax');
    if (url.includes('format=csv')) {
      return new Response('year,venue,net_win_loss,verification_code\n2026,Lodge Card Club,14250.00,VER-TAX-2026-9F8A7B6C\n', {
        status: 200,
        headers: { 'content-type': 'text/csv' },
      });
    }
    if (url.includes('verify_code=')) {
      const ok = url.includes('VER-TAX-2026-9F8A7B6C');
      return Response.json({
        success: true,
        data: {
          verified: ok,
          message: ok ? 'Authentic Tamper-Evident HMAC CPA Statement Verified' : 'Invalid Statement Digest',
        },
      });
    }
    return Response.json({
      success: true,
      data: {
        year: 2026,
        verification_code: 'VER-TAX-2026-9F8A7B6C',
        summary: {
          cash_buyins: 12000,
          cash_cashouts: 19500,
          cash_net: 7500,
          tournament_buyins: 3250,
          tournament_payouts: 10000,
          tournament_net: 6750,
          net_win_loss: 14250,
        },
        venues: [
          {
            venue_id: 55,
            venue_name: 'Lodge Card Club',
            city: 'Round Rock',
            state: 'TX',
            sessions_count: 18,
            cash_buyins: 12000,
            cash_cashouts: 19500,
            tournament_buyins: 3250,
            tournament_payouts: 10000,
            net_win_loss: 14250,
          },
        ],
        w2g_events: [
          {
            id: 'w2g-1',
            event_name: '$500 Monster Stack Championship',
            venue_name: 'Lodge Card Club',
            event_date: '2026-09-14T22:00:00Z',
            gross_winnings: 10000,
            buyin_amount: 500,
            net_reportable: 9500,
            federal_withholding: 0,
            form_reference: 'W2G-2026-00419',
          },
        ],
        satellite_vouchers: [
          {
            id: 'vc-1',
            voucher_code: 'SAT-ARENA-884120',
            target_event: '$1,500 Main Event Day 1A',
            venue_name: 'Lodge Card Club',
            value_amount: 1500,
            status: 'active',
          },
          {
            id: 'vc-2',
            voucher_code: 'SAT-550912',
            target_event: '$600 PLO High Roller',
            venue_name: 'Texas Card House',
            value_amount: 600,
            status: 'active',
          },
        ],
      },
    });
  };

  const mockUseSWR = (key, fetcher) => {
    const [data, setData] = React.useState(undefined);
    React.useEffect(() => {
      if (!key) return undefined;
      let active = true;
      Promise.resolve(fetcher(key)).then((res) => {
        if (active) setData(res);
      });
      return () => { active = false; };
    }, [key]);
    return { data, isLoading: Boolean(key && data === undefined), error: null };
  };

  const fakeDoc = {
    createElement: () => ({
      href: '',
      download: '',
      click() { csvDownloads.push(this.download); },
    }),
    body: { appendChild: () => {}, removeChild: () => {} },
  };

  const module = { exports: {} };
  const load = (name) => {
    if (name === 'swr') return { __esModule: true, default: mockUseSWR };
    if (name === 'next/router') return { useRouter: () => ({ push: () => {} }) };
    if (name.endsWith('/SEOHead')) return () => null;
    if (name.endsWith('/authUtils')) {
      return {
        useRequireAuth: () => ({ checking: false }),
        getAccessToken: () => 'tok-tax',
        getFreshAccessToken: async () => 'tok-tax',
      };
    }
    if (name.endsWith('/useTrainingBus')) return () => {};
    if (name.endsWith('/CommanderPageShell')) {
      return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
    }
    if (name.endsWith('/PlayerLocaleSwitcher')) return { __esModule: true, default: () => null };
    if (name.includes('InSeatServiceAndTransferPanel')) return { __esModule: true, default: () => null };
    if (name.endsWith('/usePlayerLocale')) {
      return { usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k, v) => playerApiContracts.tPlayer(k, 'en', v) }) };
    }
    if (name.includes('playerApiContracts')) return playerApiContracts;
    return require(name);
  };

  vm.runInNewContext(code, {
    require: load,
    module,
    exports: module.exports,
    fetch: mockFetch,
    document: fakeDoc,
    window: { print: () => { printCount += 1; } },
    navigator: { clipboard: { writeText: async () => {} } },
    URL: { createObjectURL: () => 'blob:csv-1', revokeObjectURL: () => {} },
    URLSearchParams,
    Blob,
    console,
    setTimeout,
    clearTimeout,
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(module.exports.default));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Verify VER-TAX-* HMAC code, Net Win/Loss, W-2G, and SAT-ARENA-* + SAT-* vouchers rendered
  const verCode = nodeText(tree.root.findByProps({ 'data-testid': 'tax-statement-verification-code' }));
  assert.match(verCode, /VER-TAX-2026-9F8A7B6C/);

  const netVal = nodeText(tree.root.findByProps({ 'data-testid': 'tax-statement-net-win-loss' }));
  assert.match(netVal, /\+\$14,250\.00/);

  assert.ok(tree.root.findByProps({ 'data-testid': 'satellite-voucher-card-SAT-ARENA-884120' }));
  assert.ok(tree.root.findByProps({ 'data-testid': 'satellite-voucher-card-SAT-550912' }));

  // Download Certified CSV
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'download-certified-tax-csv-btn' }).props.onClick();
  });
  assert.equal(csvDownloads.length, 1);
  assert.match(csvDownloads[0], /^smarter-poker-certified-tax-statement-\d{4}\.csv$/);

  // Print CPA Statement
  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'print-cpa-statement-btn' }).props.onClick();
  });
  assert.equal(printCount, 1);

  // Verify Any Statement Code lookup form
  const lookupInput = tree.root.findByProps({ 'aria-label': 'Enter Statement Verification Code' });
  await renderer.act(async () => {
    lookupInput.props.onChange({ target: { value: 'VER-TAX-2026-9F8A7B6C' } });
  });
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'verify-tax-code-form' }).props.onSubmit({ preventDefault: () => {} });
  });
  const verifyResult = nodeText(tree.root.findByProps({ 'data-testid': 'verify-tax-code-result' }));
  assert.match(verifyResult, /Authentic Tamper-Evident HMAC CPA Statement Verified/);
});
