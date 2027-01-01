/**
 * PERMANENT REGRESSION LAW SUITE - Phase 9 Lane D World Hub Contracts, Perf & A11y
 * (`P9-14` .. `P9-18`)
 *
 * Covers:
 *   0. Route Budget Law: `+0` new files under `pages/`.
 *   1. P9-14: `pages/hub/commander/rewards/index.js` uses `getFreshAccessToken`, forwards
 *      paired `x-device-credential`, replaces `#3B82F6`/`#5AA9FF` with Cobalt, and renders
 *      inline `cage-kiosk-comp-redemption-pass` with `ScannableQrSvg` on `403 STAFF_OR_KIOSK_REQUIRED`.
 *   2. P9-15: `pages/api/commander/tournaments/[[...path]].js` sets `Cache-Control: private, no-store, max-age=0`,
 *      `Vary: Authorization, X-Staff-Session, X-Commander-Device-Credential`, `redirect: 'error'`,
 *      and conditional `X-Idempotency-Key` forwarding; `pages/hub/commander/hand-history/[handId].js`
 *      uses `getFreshAccessToken`, retries `?allow_deterministic=1` on `501 NOT_CONFIGURED` with
 *      `Deterministic Street-Math Analysis` badge, and surfaces `403 STREAM_DELAY_ACTIVE`.
 *   3. P9-16: `GameStartAlertsPanel.jsx` uses `getFreshAccessToken`, surfaces non-2xx delete errors,
 *      loads partnered venues with manual Venue ID fallback, and enforces `grid-cols-1 sm:grid-cols-2`
 *      + `min-h-[44px]`; `tax-center.js` `normalizePromo1099MiscYtd` preserves sanitized per-venue
 *      1099-MISC W-9 rows (`SENSITIVE_TIN_KEYS` stripped) and renders `promo-1099-per-venue-breakdown`;
 *      `us-poker-rooms-2027.js` `csvSafeCell` neutralizes spreadsheet formula triggers (`=`, `+`, `-`, `@`, `\t`, `\r`).
 *   4. P9-17: Visibility-aware interval suppression + `visibilitychange` foreground resync across all 7
 *      player surfaces, zero `#3B82F6` in `TournamentExpressAndMysteryBounty.jsx`, and `next/dynamic`
 *      (`ssr: false`) cold-boot splits for `BragCardModal` and `ExpressDoorPassModal`.
 *   5. P9-18: Byte-identical `src/` and `vendor/commander-shared/` `playerLocaleCatalog.js` across all
 *      5 locales (`en`/`es`/`vi`/`zh`/`ko`) with zero `U+2013`/`U+2014` dashes; VM-safe optional `t` prop
 *      on `TournamentCheckInCard` & `TournamentLiveMediaCard` (zero new imports); localized child components;
 *      `minmax(min(100%, <N>px), 1fr)` across all 12 B2B surfaces + stepper `aria-label`s; IRS IRIS XML +
 *      Form 8027 + `IRS FIRE Pub. 1220` compliance copy; and `qr-posters.js` optional Venue ID deep-link + `@media print`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  SUPPORTED_PLAYER_LOCALES,
  tPlayer,
  getPlayerLocaleCatalog,
} from '../src/lib/commander/playerLocaleCatalog.js';
import {
  getPlayerLocaleCatalog as getVendorLocaleCatalog,
} from '../vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js';
import * as playerApiContracts from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import * as arenaFlywheelHelpers from '../src/lib/commander/arenaFlywheelHelpers.js';
import * as inSeatPresenceClient from '../src/lib/commander/inSeatPresenceClient.js';
import { csvSafeCell } from '../pages/api/datasets/us-poker-rooms-2027.js';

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
  assert.equal(
    errors.length,
    0,
    `${relPath} failed TypeScript/JSX parse: ${errors.map((e) => e.messageText).join('; ')}`
  );
  return result.outputText;
}

function evalTranspiledModule(relPath, customMocks = {}, globals = {}) {
  const code = transpileCommonJs(relPath);
  const mod = { exports: {} };
  const stubIcon = (props) => React.createElement('span', props);
  const iconProxy = new Proxy({}, { get: () => stubIcon });
  const activeLocaleRef = customMocks.localeRef || { current: 'en' };

  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    fetch: customMocks.fetch || (async () => ({ ok: false, status: 404, json: async () => ({}) })),
    window:
      customMocks.window
      || {
        location: { origin: 'https://smarter.poker', pathname: '/hub/commander', search: '' },
        localStorage: customMocks.localStorage || { getItem: () => null, setItem() {}, removeItem() {} },
        print() {},
      },
    document:
      customMocks.document
      || {
        visibilityState: 'visible',
        hidden: false,
        addEventListener() {},
        removeEventListener() {},
      },
    navigator:
      customMocks.navigator
      || { onLine: true, clipboard: { writeText: async () => {} } },
    localStorage:
      customMocks.localStorage
      || { getItem: () => null, setItem() {}, removeItem() {} },
    process: customMocks.process || process,
    Response,
    Buffer,
    AbortController,
    AbortSignal,
    URLSearchParams,
    URL,
    Blob,
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    setInterval: customMocks.setInterval || (() => 1),
    clearInterval: customMocks.clearInterval || (() => {}),
    ...globals,
    require(spec) {
      if (spec in customMocks) return customMocks[spec];
      if (spec === 'node:crypto' || spec === 'crypto') return crypto;
      if (spec === 'react' || spec === 'react/jsx-runtime' || spec === 'qrcode') return require(spec);
      if (spec === 'lucide-react') return iconProxy;
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
        };
      }
      if (spec === 'next/head') {
        return {
          __esModule: true,
          default: ({ children }) => React.createElement('div', null, children),
        };
      }
      if (spec === 'next/dynamic') {
        return {
          __esModule: true,
          default: () => () => null,
        };
      }
      if (spec === 'next/router') {
        return {
          useRouter: () =>
            customMocks.router || {
              query: {},
              asPath: '/hub/commander',
              isReady: true,
              push: customMocks.onPush || (async () => true),
              back: () => {},
            },
        };
      }
      if (spec === 'swr') {
        return {
          __esModule: true,
          default:
            customMocks.useSWR
            || (() => ({ data: null, isLoading: false, error: null, mutate: () => {} })),
        };
      }
      if (spec.includes('playerApiContracts')) return playerApiContracts;
      if (spec.includes('playerLocaleCatalog')) {
        return { SUPPORTED_PLAYER_LOCALES, tPlayer, getPlayerLocaleCatalog };
      }
      if (spec.includes('arenaFlywheelHelpers')) return arenaFlywheelHelpers;
      if (spec.includes('inSeatPresenceClient')) return inSeatPresenceClient;
      if (spec.endsWith('/SkeletonLoader')) {
        return { __esModule: true, default: () => React.createElement('div', { 'data-testid': 'skeleton' }) };
      }
      if (spec.endsWith('/FreerollQualificationCard')) {
        return { __esModule: true, default: () => null };
      }
      if (spec.endsWith('/SEOHead')) return { __esModule: true, default: () => null };
      if (spec.includes('CommanderDiscoverySeoHead')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/UniversalHeader')) return { __esModule: true, default: () => null };
      if (/\/(?:ClubCommanderSeoFooterKit|CommanderDemo(?:Callout|Form)|CommanderRoomQuotes|ClubCommanderLiveDemoClient)$/.test(spec)) return { __esModule: true, default: () => null };
      if (spec.endsWith('/CommanderPageShell')) {
        return {
          __esModule: true,
          default: ({ children }) => React.createElement('div', null, children),
          commanderPageLayout: (p) => p,
        };
      }
      if (/\/PlayerLocaleSwitcher(?:\.jsx)?$/.test(spec)) {
        return {
          __esModule: true,
          default: () => React.createElement('div', { 'data-testid': 'player-locale-switcher' }),
        };
      }
      if (/\/usePlayerLocale(?:\.js)?$/.test(spec)) {
        return {
          usePlayerLocale: () => ({
            locale: activeLocaleRef.current,
            setLocale: (next) => { activeLocaleRef.current = next; },
            t: (k, vars = null) => tPlayer(k, activeLocaleRef.current, vars),
          }),
        };
      }
      if (spec.endsWith('/authUtils')) {
        return {
          useRequireAuth: () => ({
            user: customMocks.authUser || { id: '11111111-2222-4333-8444-555555555555' },
            checking: false,
          }),
          getAuthUser: () => customMocks.authUser || { id: '11111111-2222-4333-8444-555555555555' },
          getAccessToken: customMocks.getAccessToken || (() => 'stale-token'),
          getFreshAccessToken: customMocks.getFreshAccessToken || (async () => 'fresh-jwt-phase9'),
        };
      }
      if (spec.endsWith('/usePrefersReducedMotion')) {
        return { usePrefersReducedMotion: () => false };
      }
      if (spec.endsWith('/mysteryBountyClientHelpers')) {
        return {
          isMysteryBountyTournament: () => true,
          normalizeMysteryBountyReveals: () => [],
        };
      }
      if (spec.endsWith('/useTrainingBus')) return { __esModule: true, default: () => {} };
      if (spec.endsWith('/clipboard')) {
        return { safeCopyToClipboard: async () => true };
      }
      if (spec.endsWith('/EventBus')) {
        return { busEmit: { dataMutated: customMocks.onDataMutated || (() => {}) } };
      }
      if (spec.endsWith('/supabase')) {
        const ch = { on: () => ch, subscribe: () => ch };
        return { supabase: { channel: () => ch, removeChannel: () => {} } };
      }
      if (spec.endsWith('/commanderPlans.mjs') || spec.endsWith('/commanderPlans')) {
        return {
          FIRST_MONTH_CENTS: 100,
          COMMANDER_PLANS: {
            home_game: { name: 'Home Game', cents: 4900 },
            charity: { name: 'Charity', cents: 14900 },
            club: { name: 'Club', cents: 29900 },
          },
        };
      }
      if (spec.includes('seoFunnelTelemetry')) {
        return { trackSeoFunnelEvent: () => {} };
      }
      if (spec.startsWith('@smarter-poker/commander-shared/')) {
        const sub = spec.slice('@smarter-poker/commander-shared/'.length);
        for (const cand of [
          `vendor/commander-shared/src/${sub}`,
          `vendor/commander-shared/src/${sub}.jsx`,
          `vendor/commander-shared/src/${sub}.js`,
        ]) {
          if (fs.existsSync(path.join(ROOT, cand))) {
            return evalTranspiledModule(cand, customMocks, globals);
          }
        }
      }
      return require(spec);
    },
  });
  return mod.exports;
}

function fakeApiRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, val) {
      this.headers[String(name).toLowerCase()] = val;
      return this;
    },
    getHeader(name) {
      return this.headers[String(name).toLowerCase()];
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    end(payload) {
      if (payload !== undefined) this.body = payload;
      return this;
    },
  };
}

// ── 0. Route Budget Law (`+0` New Files Under `pages/`) ──────────────────────

test('Route Budget Law: Phase 9 adds +0 new files under pages/', () => {
  const statusPages = execFileSync('git', ['status', '--porcelain', 'pages/'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const addedPages = statusPages
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('??') || line.startsWith('A ') || line.startsWith(' A'));
  assert.deepEqual(
    addedPages,
    [],
    `ZERO (+0) new files allowed under pages/, found: ${addedPages.join(', ')}`
  );
});

// ── 1. P9-14: Rewards Fresh Token, Kiosk Credential & Cage Redemption Pass ──

test('P9-14: rewards/index.js uses getFreshAccessToken, forwards paired x-device-credential, and renders scannable Cage & Kiosk Comp Redemption Pass on 403 STAFF_OR_KIOSK_REQUIRED', async (t) => {
  const rewardsSrc = read('pages/hub/commander/rewards/index.js');
  assert.match(rewardsSrc, /\bgetFreshAccessToken\b/);
  assert.match(rewardsSrc, /commander_kiosk_device_credential/);
  assert.match(rewardsSrc, /'x-device-credential'/);
  assert.doesNotMatch(rewardsSrc, /#3B82F6|#5AA9FF/i, 'rewards/index.js must not use banned baby-blue hexes');
  assert.doesNotMatch(rewardsSrc, /[\u2013\u2014]/, 'rewards/index.js must have zero en/em-dashes');

  let freshTokenCalls = 0;
  let kioskCredentialValue = '';
  const redeemRequests = [];
  let redeemScenario = 'staff_or_kiosk_required';

  const realQrMod = evalTranspiledModule(
    'src/components/commander/player/TournamentExpressAndMysteryBounty.jsx'
  );
  const realBalanceCard = evalTranspiledModule('src/components/commander/comps/CompBalanceCard.jsx');
  const realTxList = evalTranspiledModule('src/components/commander/comps/CompTransactionList.jsx');

  const fakeStorage = {
    getItem(key) {
      if (key === 'commander_kiosk_device_credential') return kioskCredentialValue;
      return null;
    },
    setItem() {},
    removeItem() {},
  };

  const rewardsMod = evalTranspiledModule('pages/hub/commander/rewards/index.js', {
    '../../../../src/components/commander/player/TournamentExpressAndMysteryBounty': realQrMod,
    '../../../../src/components/commander/comps/CompBalanceCard': realBalanceCard,
    '../../../../src/components/commander/comps/CompTransactionList': realTxList,
    localStorage: fakeStorage,
    window: {
      location: { origin: 'https://smarter.poker', pathname: '/hub/commander/rewards', search: '' },
      localStorage: fakeStorage,
    },
    getFreshAccessToken: async () => {
      freshTokenCalls += 1;
      return 'fresh-rewards-jwt';
    },
    useSWR: (key, fetcher) => {
      if (Array.isArray(key) && key[0] === '/api/commander/comps/balances') {
        void fetcher();
        return {
          data: {
            balance: 45,
            lifetime_earned: 120,
            total_hours: 30,
            earnRate: 2,
            transactions: [],
            balances: [
              {
                venue_id: 1828,
                current_balance: 45,
                lifetime_earned: 120,
                poker_venues: { id: 1828, name: 'Lodge Card Club' },
              },
            ],
          },
          error: null,
          isLoading: false,
          mutate: () => {},
        };
      }
      return { data: null, error: null, isLoading: false, mutate: () => {} };
    },
    fetch: async (url, init = {}) => {
      if (String(url) === '/api/commander/comps/redeem') {
        redeemRequests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
        if (redeemScenario === 'staff_or_kiosk_required') {
          return Response.json(
            {
              success: false,
              code: 'STAFF_OR_KIOSK_REQUIRED',
              error: 'Comp Redemption Requires Authorized Staff Or A Paired Venue Kiosk',
            },
            { status: 403 }
          );
        }
        return Response.json({ success: true, data: { redeemed: true } }, { status: 200 });
      }
      return Response.json({
        success: true,
        data: { balance: 45, balances: [], transactions: [] },
      });
    },
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(rewardsMod.default));
    await new Promise((r) => setTimeout(r, 15));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  assert.ok(freshTokenCalls >= 1, 'SWR fetcher must call getFreshAccessToken');

  // Open Food & Beverage category (auto-selects single venue 1828)
  const foodBtn = tree.root
    .findAllByType('button')
    .find((b) => nodeText(b).includes('Food & Beverage'));
  assert.ok(foodBtn, 'Food & Beverage category button must render');
  await renderer.act(async () => {
    foodBtn.props.onClick();
  });

  const amountInput = tree.root.findByProps({ 'aria-label': 'Redemption Amount' });
  await renderer.act(async () => {
    amountInput.props.onChange({ target: { value: '15.00' } });
  });

  // 1. Unpaired device submits -> no x-device-credential -> 403 STAFF_OR_KIOSK_REQUIRED -> renders Cage Pass!
  const form = tree.root.findByType('form');
  await renderer.act(async () => {
    await form.props.onSubmit({ preventDefault() {} });
  });

  assert.equal(redeemRequests.length, 1);
  assert.equal(redeemRequests[0].headers.Authorization, 'Bearer fresh-rewards-jwt');
  assert.equal('x-device-credential' in redeemRequests[0].headers, false);

  const passPanel = tree.root.findByProps({ 'data-testid': 'cage-kiosk-comp-redemption-pass' });
  assert.match(
    nodeText(passPanel),
    /Present Pass At Venue Cage Or Paired Kiosk To Complete Comp Redemption/
  );
  assert.match(nodeText(passPanel), /\$15\.00/);
  assert.match(nodeText(passPanel), /Lodge Card Club/);
  assert.ok(passPanel.findByType('svg'), 'Cage Redemption Pass must render ScannableQrSvg <svg>');

  // Form amount preserved (not discarded into dead-end)
  assert.equal(
    tree.root.findByProps({ 'aria-label': 'Redemption Amount' }).props.value,
    '15.00'
  );

  // Dismiss button has min-h-11 / min-h-[44px] and clears pass
  const dismissBtn = passPanel
    .findAllByType('button')
    .find((b) => nodeText(b).includes('Dismiss'));
  assert.ok(dismissBtn);
  assert.match(dismissBtn.props.className, /min-h-11|min-h-\[44px\]/);
  await renderer.act(async () => {
    dismissBtn.props.onClick();
  });
  assert.equal(
    tree.root.findAllByProps({ 'data-testid': 'cage-kiosk-comp-redemption-pass' }).length,
    0
  );

  // 2. Paired kiosk browser forwards x-device-credential and succeeds on 200 even under synchronous double-tap
  kioskCredentialValue = '  kiosk-cred-venue-1828  ';
  redeemScenario = 'kiosk_ok';
  await renderer.act(async () => {
    const activeForm = tree.root.findByType('form');
    const firstTap = activeForm.props.onSubmit({ preventDefault() {} });
    const secondTap = activeForm.props.onSubmit({ preventDefault() {} });
    await Promise.all([firstTap, secondTap]);
  });
  assert.equal(
    redeemRequests.length,
    2,
    'Synchronous double-tap during async token resolution must lock submitting.current immediately and emit only 1 POST'
  );
  assert.equal(redeemRequests[1].headers['x-device-credential'], 'kiosk-cred-venue-1828');
});

// ── 2. P9-15: Tournaments Proxy Cache/Idempotency & Hand-History Deterministic Fallback

test('P9-15a: pages/api/commander/tournaments/[[...path]].js sets private no-store Cache-Control, Vary, redirect: error, and conditional X-Idempotency-Key', async () => {
  const calls = [];
  const proxyMod = evalTranspiledModule('pages/api/commander/tournaments/[[...path]].js', {
    '../../../../src/lib/apiRateLimit': {
      applyRateLimit: () => true,
      LIMITS: { read: 'READ', write: 'WRITE' },
    },
    fetch: async (url, init) => {
      calls.push({ url, init });
      return {
        status: 200,
        headers: {
          get: (k) => (String(k).toLowerCase() === 'content-type' ? 'application/json' : null),
        },
        text: async () => JSON.stringify({ success: true }),
      };
    },
  });

  const tid = '11111111-2222-3333-4444-555555555555';

  // 1. Without x-idempotency-key -> exact ['Authorization', 'Content-Type'] header keys + Cache-Control + Vary + redirect: 'error'
  const res1 = fakeApiRes();
  await proxyMod.default(
    {
      method: 'POST',
      query: { path: [tid, 'register'] },
      url: `/api/commander/tournaments/${tid}/register`,
      headers: { authorization: 'Bearer player-jwt' },
      body: { buyin: true },
    },
    res1
  );
  assert.equal(res1.statusCode, 200);
  assert.equal(res1.headers['cache-control'], 'private, no-store, max-age=0');
  assert.equal(
    res1.headers.vary,
    'Authorization, X-Staff-Session, X-Commander-Device-Credential'
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.redirect, 'error');
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type']);

  // 2. With non-empty x-idempotency-key -> forwards X-Idempotency-Key trimmed
  const res2 = fakeApiRes();
  await proxyMod.default(
    {
      method: 'POST',
      query: { path: [tid, 'register'] },
      url: `/api/commander/tournaments/${tid}/register`,
      headers: {
        authorization: 'Bearer player-jwt',
        'x-idempotency-key': '  idem-reg-999  ',
      },
      body: { buyin: true },
    },
    res2
  );
  assert.equal(res2.statusCode, 200);
  assert.equal(calls[1].init.headers['X-Idempotency-Key'], 'idem-reg-999');
  assert.equal(calls[1].init.redirect, 'error');

  // 3. Method refusal (405) also carries private Cache-Control & Vary
  const res405 = fakeApiRes();
  await proxyMod.default(
    {
      method: 'PATCH',
      query: { path: [tid, 'my-checkin'] },
      url: `/api/commander/tournaments/${tid}/my-checkin`,
      headers: {},
    },
    res405
  );
  assert.equal(res405.statusCode, 405);
  assert.equal(res405.headers['cache-control'], 'private, no-store, max-age=0');
  assert.equal(
    res405.headers.vary,
    'Authorization, X-Staff-Session, X-Commander-Device-Credential'
  );
});

test('P9-15b: hand-history/[handId].js uses getFreshAccessToken, retries ?allow_deterministic=1 on 501 NOT_CONFIGURED, and surfaces 403 STREAM_DELAY_ACTIVE', async (t) => {
  const analyzeCalls = [];
  let freshCalls = 0;
  let analyzeMode = '501_then_deterministic';

  const detailMod = evalTranspiledModule('pages/hub/commander/hand-history/[handId].js', {
    router: {
      query: { handId: 'hand-909' },
      asPath: '/hub/commander/hand-history/hand-909',
      isReady: true,
      push: async () => true,
      back: () => {},
    },
    getFreshAccessToken: async () => {
      freshCalls += 1;
      return 'fresh-hand-token';
    },
    fetch: async (url, init = {}) => {
      const u = String(url);
      if (u.includes('/analyze')) {
        analyzeCalls.push({ url: u, auth: init?.headers?.Authorization });
        if (analyzeMode === 'stream_delay') {
          return Response.json(
            {
              success: false,
              error: {
                code: 'STREAM_DELAY_ACTIVE',
                message: 'Feature Table Broadcast Embargo Active For 9 More Minutes.',
              },
            },
            { status: 403 }
          );
        }
        if (!u.includes('allow_deterministic=1')) {
          return Response.json(
            {
              success: false,
              error: { code: 'NOT_CONFIGURED', message: 'Grok API Key Not Configured' },
            },
            { status: 501 }
          );
        }
        return Response.json({
          success: true,
          data: {
            overall_grade: 'B+',
            game_summary: 'Deterministic pot-odds and SPR street evaluation.',
            street_breakdown: [
              { street: 'flop', grade: 'B+', analysis: 'Pot odds 2.8:1 justify turn peel.' },
            ],
            key_takeaways: ['Maintain pot control on paired river'],
          },
        });
      }
      return Response.json({
        success: true,
        data: {
          hand: {
            id: 'hand-909',
            hand_number: 42,
            venue_name: 'Texas Card House',
            game_type: '2/5 NLH',
            profit: 310,
            pot_size: 720,
            player_seat: 3,
            player_cards: ['Ah', 'Kh'],
            board: ['Qh', 'Jh', '2c', '7d', '3h'],
            actions_by_street: { preflop: [{ seat: 3, action: 'RAISE', amount: 25 }] },
            created_at: '2026-12-29T05:00:00Z',
          },
        },
      });
    },
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(detailMod.default));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  assert.ok(freshCalls >= 1, 'initial hand load must call getFreshAccessToken');

  // 1. 501 NOT_CONFIGURED -> automatically retries ?allow_deterministic=1 and renders Deterministic badge
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'analyze-with-godmode-btn' }).props.onClick();
  });

  assert.equal(analyzeCalls.length, 2);
  assert.equal(analyzeCalls[0].url, '/api/commander/hands/hand-909/analyze');
  assert.equal(analyzeCalls[1].url, '/api/commander/hands/hand-909/analyze?allow_deterministic=1');
  assert.equal(analyzeCalls[0].auth, 'Bearer fresh-hand-token');
  assert.equal(analyzeCalls[1].auth, 'Bearer fresh-hand-token');

  const badge = tree.root.findByProps({ 'data-testid': 'hand-analysis-deterministic-badge' });
  assert.match(nodeText(badge), /Deterministic Street-Math Analysis/);
  assert.match(
    nodeText(tree.root.findByProps({ 'data-testid': 'hand-godmode-analysis-panel' })),
    /Deterministic pot-odds and SPR street evaluation/
  );

  // 2. 403 STREAM_DELAY_ACTIVE -> surfaces specific broadcast-delay message
  analyzeMode = 'stream_delay';
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'analyze-with-godmode-btn' }).props.onClick();
  });
  const errEl = tree.root.findByProps({ 'data-testid': 'hand-godmode-analysis-error' });
  assert.match(nodeText(errEl), /Feature Table Broadcast Embargo Active For 9 More Minutes/);
});

// ── 3. P9-16: GameStartAlertsPanel, Tax-Center Per-Venue 1099-MISC & Safe CSV

test('P9-16a: GameStartAlertsPanel uses getFreshAccessToken, loads partnered venues with manual fallback, surfaces non-2xx delete errors, and enforces 44px touch targets', async (t) => {
  const panelSrc = read('src/components/commander/player/GameStartAlertsPanel.jsx');
  assert.match(panelSrc, /\bgetFreshAccessToken\b/);
  assert.match(panelSrc, /grid-cols-1\s+sm:grid-cols-2/);
  assert.match(panelSrc, /min-h-\[44px\]/);
  assert.match(panelSrc, /min-w-\[44px\]/);
  assert.doesNotMatch(panelSrc, /\bgrid-cols-2\b(?!\s)/);

  let freshCalls = 0;
  const panelMod = evalTranspiledModule('src/components/commander/player/GameStartAlertsPanel.jsx', {
    getFreshAccessToken: async () => {
      freshCalls += 1;
      return 'fresh-alerts-jwt';
    },
    fetch: async (url, init = {}) => {
      const u = String(url);
      if (u.startsWith('/api/commander/venues')) {
        return Response.json({
          success: true,
          data: {
            venues: [
              { id: 1828, name: 'The Lodge Card Club', city: 'Round Rock', state: 'TX' },
            ],
          },
        });
      }
      if (u.startsWith('/api/commander-game-alerts') && init?.method === 'DELETE') {
        return Response.json(
          { success: false, error: { message: 'Alert Locked By Cooling-Off Window' } },
          { status: 409 }
        );
      }
      return Response.json({
        success: true,
        data: {
          alerts: [
            { id: 'al-1', alert_type: 'game_start', venue_id: '1828', game_type: 'PLO', stakes: '2/5', min_players: 6 },
          ],
          rg_suppressed: false,
          global_rg_suppressed: false,
        },
      });
    },
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(panelMod.default));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  assert.ok(freshCalls >= 1, 'loadAlerts must call getFreshAccessToken');

  // Partnered venue <select> loaded with option to switch to manual Venue ID input
  const venueSelect = tree.root.findByProps({ 'data-testid': 'game-alert-venue-select' });
  assert.match(nodeText(venueSelect), /The Lodge Card Club/);
  await renderer.act(async () => {
    venueSelect.props.onChange({ target: { value: '__manual__' } });
  });
  assert.ok(tree.root.findByProps({ 'data-testid': 'game-alert-venue-input' }));

  // Non-2xx DELETE surfaces server error instead of failing silently
  const deleteBtn = tree.root.findByProps({ 'data-testid': 'delete-game-alert-al-1' });
  await renderer.act(async () => {
    await deleteBtn.props.onClick();
  });
  const alertErr = tree.root.findByProps({ 'data-testid': 'game-alert-error' });
  assert.match(nodeText(alertErr), /Alert Locked By Cooling-Off Window/);
});

test('P9-16b: tax-center normalizePromo1099MiscYtd preserves per-venue W-9 breakdown while stripping SENSITIVE_TIN_KEYS and renders promo-1099-per-venue-breakdown', async (t) => {
  const useMockSwr = (key, fetcher) => {
    const keyId = key ? JSON.stringify(key) : '';
    const [data, setData] = React.useState(undefined);
    React.useEffect(() => {
      let alive = true;
      if (!key || typeof fetcher !== 'function') return undefined;
      Promise.resolve(fetcher(key)).then((res) => {
        if (alive) setData(res);
      });
      return () => { alive = false; };
    }, [keyId]);
    return { data, isLoading: Boolean(key && data === undefined), error: null, mutate: () => {} };
  };

  const taxMod = evalTranspiledModule('pages/hub/commander/tax-center.js', {
    useSWR: useMockSwr,
    fetch: async (url) => {
      const u = String(url);
      if (u.includes('satellite-vouchers')) {
        return Response.json({ success: true, data: { vouchers: [] } });
      }
      if (u.includes('/api/commander/sessions')) {
        return Response.json({ success: true, data: { sessions: [] } });
      }
      return Response.json({
        success: true,
        data: {
          year: new Date().getFullYear(),
          player_id: '11111111-2222-4333-8444-555555555555',
          verification_code: 'VER-TAX-2026-ABCD1234',
          summary: { cash_buyins: 1000, cash_cashouts: 1400, net_win_loss: 400 },
          venues: [],
          promo_1099_misc_ytd: {
            year: new Date().getFullYear(),
            total_cents: 85000,
            threshold_usd: 600,
            tin_on_file: false,
            breakdown: { high_hand_cents: 85000 },
            venues: [
              {
                venue_id: 1828,
                venue_name: 'The Lodge Card Club',
                ytd_cents: 62500,
                threshold_cents: 60000,
                requires_1099_misc: true,
                tin_on_file: true,
                ssn: '123-45-6789',
                tin_ciphertext: 'ENC_SECRET',
              },
              {
                venue_id: 1996,
                venue_name: 'Champions Club Houston',
                ytd_cents: 22500,
                threshold_cents: 60000,
                requires_1099_misc: false,
                tin_on_file: false,
                raw_tin: '987-65-4321',
              },
            ],
          },
        },
      });
    },
  });

  const normalized = taxMod.normalizePromo1099MiscYtd(
    {
      year: 2026,
      total_cents: 85000,
      venues: [
        {
          venue_id: 1828,
          venue_name: 'The Lodge Card Club',
          ytd_cents: 62500,
          threshold_cents: 60000,
          requires_1099_misc: true,
          tin_on_file: true,
          ssn: '123-45-6789',
          tin_ciphertext: 'SECRET_CIPHER',
          tin_hash: 'SECRET_HASH',
        },
      ],
    },
    2026
  );

  assert.equal(normalized.venues.length, 1);
  assert.equal(normalized.venues[0].venue_name, 'The Lodge Card Club');
  assert.equal(normalized.venues[0].ytd_usd, 625);
  assert.equal(normalized.venues[0].requires_1099_misc, true);
  assert.equal(normalized.venues[0].tin_on_file, true);
  assert.equal('ssn' in normalized.venues[0], false);
  assert.equal('tin_ciphertext' in normalized.venues[0], false);
  assert.equal('tin_hash' in normalized.venues[0], false);
  assert.equal(JSON.stringify(normalized).includes('123-45-6789'), false);

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(taxMod.default));
    await new Promise((r) => setTimeout(r, 15));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const venueBreakdown = tree.root.findByProps({ 'data-testid': 'promo-1099-per-venue-breakdown' });
  const breakdownText = nodeText(venueBreakdown);
  assert.match(breakdownText, /The Lodge Card Club/);
  assert.match(breakdownText, /\$625\.00/);
  assert.match(breakdownText, /W-9 Verified On File/);
  assert.match(breakdownText, /Champions Club Houston/);
  assert.match(breakdownText, /\$225\.00/);
  assert.match(breakdownText, /W-9 Required At Cage/);
});

test('P9-16c: us-poker-rooms-2027.js csvSafeCell neutralizes spreadsheet formula triggers and quotes embedded commas/quotes with CRLF + nosniff', async () => {
  assert.equal(csvSafeCell('=CMD()'), `"'=CMD()"`);
  assert.equal(csvSafeCell('  =1+1'), `"'  =1+1"`);
  assert.equal(csvSafeCell('+18005551212'), `"'+18005551212"`);
  assert.equal(csvSafeCell('-2+3'), `"'-2+3"`);
  assert.equal(csvSafeCell('@SUM(A1:A2)'), `"'@SUM(A1:A2)"`);
  assert.equal(csvSafeCell('\tcalc'), `"'\tcalc"`);
  assert.equal(csvSafeCell('\rcalc'), `"'\rcalc"`);
  assert.equal(csvSafeCell('Austin, "TX"'), `"Austin, ""TX"""`);
  assert.equal(csvSafeCell('Texas'), 'Texas');

  const datasetMod = await import('../pages/api/datasets/us-poker-rooms-2027.js');
  const res = fakeApiRes();
  await datasetMod.default(
    { method: 'GET', query: { format: 'csv' }, headers: { accept: 'text/csv' } },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.ok(String(res.body).includes('\r\n'), 'CSV output must join rows with CRLF (\\r\\n)');
  assert.ok(String(res.body).startsWith('scope,slug,name,region,url,license,source\r\n'));
});

// ── 4. P9-17: Visibility-Aware Polling Across 7 Surfaces & next/dynamic Modals

test('P9-17a: All 7 player polling surfaces suppress hidden setInterval ticks and resync on visibilitychange, with zero #3B82F6 in TournamentExpressAndMysteryBounty.jsx', async (t) => {
  const POLLING_FILES = [
    'pages/hub/commander/tournament/[id]/clock.js',
    'pages/hub/commander/waitlist/[venueId].js',
    'src/components/commander/player/TournamentExpressAndMysteryBounty.jsx',
    'src/components/commander/player/GameStarterInterestPoolsCard.jsx',
    'src/components/commander/player/InSeatServiceAndTransferPanel.jsx',
    'src/components/commander/player/TournamentLiveMediaCard.jsx',
    'pages/hub/commander/home-games/index.js',
    'pages/hub/commander/home-games/[id].js',
  ];

  for (const rel of POLLING_FILES) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.match(
      src,
      /document\.visibilityState/,
      `${rel} must check document.visibilityState`
    );
    assert.match(
      src,
      /addEventListener\(\s*'visibilitychange'/,
      `${rel} must register a visibilitychange listener for foreground resync`
    );
    assert.match(
      src,
      /removeEventListener\(\s*'visibilitychange'/,
      `${rel} must clean up its visibilitychange listener on unmount`
    );
  }

  const expressSrc = read('src/components/commander/player/TournamentExpressAndMysteryBounty.jsx');
  assert.doesNotMatch(
    expressSrc,
    /#3B82F6/i,
    'TournamentExpressAndMysteryBounty.jsx must contain zero #3B82F6 hex colors'
  );

  // Behavioral verification: TournamentLiveMediaCard suppresses hidden interval ticks and resyncs when visible
  let mediaFetches = 0;
  let intervalCb = null;
  const visListeners = new Set();
  const fakeDoc = {
    visibilityState: 'visible',
    hidden: false,
    addEventListener(ev, fn) {
      if (ev === 'visibilitychange') visListeners.add(fn);
    },
    removeEventListener(ev, fn) {
      if (ev === 'visibilitychange') visListeners.delete(fn);
    },
  };

  const mediaMod = evalTranspiledModule(
    'src/components/commander/player/TournamentLiveMediaCard.jsx',
    {
      document: fakeDoc,
      setInterval: (fn) => {
        intervalCb = fn;
        return 101;
      },
      clearInterval: () => {
        intervalCb = null;
      },
      fetch: async () => {
        mediaFetches += 1;
        return Response.json({ success: true, data: { chip_leaders: [], updates: [] } });
      },
    }
  );

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(
      React.createElement(mediaMod.default, { tournamentId: 'trn-55', tournamentName: 'Main Event' })
    );
    await new Promise((r) => setTimeout(r, 15));
  });
  assert.equal(mediaFetches, 1, 'initial mount fetch executed');
  assert.equal(visListeners.size, 1, 'visibilitychange listener attached');
  assert.equal(typeof intervalCb, 'function');

  // Hidden tab -> setInterval tick suppressed
  fakeDoc.visibilityState = 'hidden';
  await renderer.act(async () => {
    intervalCb();
  });
  assert.equal(mediaFetches, 1, 'hidden tab must suppress interval network poll');

  // Foreground return -> visibilitychange triggers immediate resync
  fakeDoc.visibilityState = 'visible';
  await renderer.act(async () => {
    for (const fn of [...visListeners]) fn();
    await new Promise((r) => setTimeout(r, 10));
  });
  assert.equal(mediaFetches, 2, 'returning to foreground must trigger immediate resync');

  await renderer.act(async () => {
    tree.unmount();
  });
  assert.equal(visListeners.size, 0, 'visibilitychange listener cleaned up on unmount');
});

test('P9-17b: BragCardModal and ExpressDoorPassModal are code-split via next/dynamic ({ ssr: false })', () => {
  const historySrc = read('pages/hub/commander/history/index.js');
  assert.match(historySrc, /import dynamic from 'next\/dynamic'/);
  assert.match(
    historySrc,
    /const BragCardModal\s*=\s*dynamic\(\s*\(\)\s*=>\s*import\(['"][^'"]+BragCardModal['"]\)\s*,\s*\{\s*ssr:\s*false\s*,?\s*\}\s*\)/
  );

  for (const venueRel of [
    'pages/hub/commander/venues/[id].js',
    'pages/hub/commander/venue/[id].js',
  ]) {
    const src = read(venueRel);
    assert.match(src, /import dynamic from 'next\/dynamic'/, `${venueRel} must import next/dynamic`);
    assert.match(
      src,
      /const ExpressDoorPassModal\s*=\s*dynamic\(\s*\(\)\s*=>\s*import\(['"][^'"]+ExpressDoorPassModal['"]\)\s*,\s*\{\s*ssr:\s*false\s*,?\s*\}\s*\)/,
      `${venueRel} must dynamically load ExpressDoorPassModal with ssr: false`
    );
  }
});

// ── 5. P9-18: 5-Locale Child Parity, 320px B2B Clamping, Stepper A11y & QR Print

test('P9-18a: src/ re-exports vendor/commander-shared/ single-source-of-truth across all 5 locales with all Phase 9 keys, zero duplicate AST bloat, and zero en/em-dashes', async () => {
  const srcCatalogText = read('src/lib/commander/playerLocaleCatalog.js');
  assert.match(
    srcCatalogText,
    /from '\.\.\/\.\.\/\.\.\/vendor\/commander-shared\/src\/lib\/commander\/playerLocaleCatalog\.js'/,
    'src/lib/commander/playerLocaleCatalog.js must stay a single-source-of-truth re-export shim to avoid duplicating AST weight in webpack'
  );
  const compBalText = read('src/components/commander/comps/CompBalanceCard.jsx');
  assert.match(
    compBalText,
    /from '@smarter-poker\/commander-shared\/components\/commander\/comps\/CompBalanceCard'/,
    'src/components/commander/comps/CompBalanceCard.jsx must stay a single-source-of-truth re-export shim'
  );
  const compTxText = read('src/components/commander/comps/CompTransactionList.jsx');
  assert.match(
    compTxText,
    /from '@smarter-poker\/commander-shared\/components\/commander\/comps\/CompTransactionList'/,
    'src/components/commander/comps/CompTransactionList.jsx must stay a single-source-of-truth re-export shim'
  );

  const srcCatalogMod = await import('../src/lib/commander/playerLocaleCatalog.js');
  const vendorCatalogMod = await import('../vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js');
  assert.equal(
    srcCatalogMod.getPlayerLocaleCatalog,
    vendorCatalogMod.getPlayerLocaleCatalog,
    'src and vendor playerLocaleCatalog exports must resolve to the exact same runtime function'
  );

  const PHASE9_REQUIRED_KEYS = [
    'hh_deterministic_badge',
    'brag_verified_seal',
    'brag_copy_verified_link',
    'brag_verified_link_copied',
    'alerts_panel_title',
    'alerts_type_game_start',
    'alerts_type_friend_seated',
    'alerts_add_push_btn',
    'express_prereg_title',
    'express_prereg_generate_cta',
    'mystery_bounty_feed_title',
    'rg_info_heading',
    'rg_info_help_heading',
    'checkin_card_title',
    'checkin_card_remind_label',
    'media_feed_title',
    'media_feed_share_btn',
    'comp_balance_title',
    'comp_tx_empty',
  ];

  const enCatalog = getPlayerLocaleCatalog('en');
  const enKeys = Object.keys(enCatalog).sort();

  for (const locale of SUPPORTED_PLAYER_LOCALES) {
    const cat = getPlayerLocaleCatalog(locale);
    const vCat = getVendorLocaleCatalog(locale);
    assert.deepEqual(cat, vCat);
    assert.deepEqual(Object.keys(cat).sort(), enKeys, `100% key parity required in ${locale}`);

    for (const key of PHASE9_REQUIRED_KEYS) {
      assert.equal(typeof cat[key], 'string', `Missing ${locale}.${key}`);
      assert.ok(cat[key].trim().length > 0, `Empty ${locale}.${key}`);
      assert.doesNotMatch(cat[key], /[\u2013\u2014]/, `En/em-dash forbidden in ${locale}.${key}`);
      if (locale !== 'en') {
        assert.notEqual(cat[key], key);
      }
    }
  }
});

test('P9-18b: TournamentCheckInCard & TournamentLiveMediaCard accept optional t prop without importing usePlayerLocale, and child components localize cleanly', async () => {
  const checkinSrc = read('src/components/commander/tournaments/TournamentCheckInCard.jsx');
  const mediaSrc = read('src/components/commander/player/TournamentLiveMediaCard.jsx');
  assert.doesNotMatch(
    checkinSrc,
    /usePlayerLocale/,
    'TournamentCheckInCard.jsx must NOT import usePlayerLocale (VM allowlist guardrail)'
  );
  assert.doesNotMatch(
    mediaSrc,
    /usePlayerLocale/,
    'TournamentLiveMediaCard.jsx must NOT import usePlayerLocale (VM allowlist guardrail)'
  );

  // Render TournamentLiveMediaCard with Spanish `t` prop vs omitted `t` prop
  const mediaMod = evalTranspiledModule(
    'src/components/commander/player/TournamentLiveMediaCard.jsx'
  );
  let enTree;
  let esTree;
  await renderer.act(async () => {
    enTree = renderer.create(
      React.createElement(mediaMod.default, { tournamentId: 't-1' })
    );
    esTree = renderer.create(
      React.createElement(mediaMod.default, {
        tournamentId: 't-1',
        t: (k) => tPlayer(k, 'es'),
      })
    );
  });
  assert.match(nodeText(enTree.root), /Live Media Blog & Chip Leaderboard/);
  assert.match(nodeText(esTree.root), /Blog En Vivo Y Líderes En Fichas/);
  await renderer.act(async () => {
    enTree.unmount();
    esTree.unmount();
  });

  // Render CompBalanceCard & CompTransactionList with Korean `t` prop vs omitted `t`
  const compBalMod = evalTranspiledModule('src/components/commander/comps/CompBalanceCard.jsx');
  const compTxMod = evalTranspiledModule('src/components/commander/comps/CompTransactionList.jsx');
  let balTree;
  let txTree;
  renderer.act(() => {
    balTree = renderer.create(
      React.createElement(compBalMod.default, {
        balance: { current_balance: 25, lifetime_earned: 80, lifetime_redeemed: 55 },
        compact: true,
        t: (k) => tPlayer(k, 'ko'),
      })
    );
    txTree = renderer.create(
      React.createElement(compTxMod.default, {
        transactions: [],
        t: (k) => tPlayer(k, 'ko'),
      })
    );
  });
  assert.match(nodeText(balTree.root), /콤프 포인트 잔액/);
  assert.match(nodeText(txTree.root), /아직 거래 내역이 없습니다/);
  renderer.act(() => {
    balTree.unmount();
    txTree.unmount();
  });

  // Render BragCardModal & ResponsibleGamingInfo in Vietnamese ('vi')
  const localeRef = { current: 'vi' };
  const rgMod = evalTranspiledModule('src/components/commander/ResponsibleGamingInfo.js', {
    localeRef,
  });
  let rgTree;
  renderer.act(() => {
    rgTree = renderer.create(React.createElement(rgMod.default));
  });
  assert.match(nodeText(rgTree.root), /Chơi Có Trách Nhiệm Trên Club Commander/);
  renderer.act(() => rgTree.unmount());
});

test('P9-18c: All 12 B2B surfaces clamp grids with minmax(min(100%, <N>px), 1fr), steppers expose aria-labels, and home-game-qr-poster enforces 44px copy buttons', () => {
  const B2B_12_FILES = [
    'src/components/commander/CommanderRoiCalculator.jsx',
    'src/components/commander/CommanderEmbedBuilder.jsx',
    'pages/club-commander/demo.js',
    'pages/club-commander/templates.js',
    'pages/club-commander/index.js',
    'pages/club-commander/startup-cost-calculator.js',
    'pages/club-commander/badges.js',
    'pages/club-commander/home-game-partners.js',
    'pages/club-commander/bar-poker-league-software.js',
    'pages/club-commander/charity-poker-tournament-software.js',
    'pages/club-commander/cities/[city].js',
    'pages/club-commander/states/[state].js',
  ];

  assert.equal(B2B_12_FILES.length, 12);

  for (const rel of B2B_12_FILES) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.match(
      src,
      /minmax\(min\(100%,\s*\d+px\),\s*1fr\)/,
      `${rel} must use 320px-safe minmax(min(100%, <N>px), 1fr)`
    );
    assert.doesNotMatch(
      src,
      /minmax\(\s*[2-9]\d{2}px\s*,\s*1fr\s*\)/,
      `${rel} must have zero unclamped minmax(<N>=200px, 1fr) grids`
    );
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${rel} must contain zero en/em-dashes`);
  }

  const roiSrc = read('src/components/commander/CommanderRoiCalculator.jsx');
  assert.match(roiSrc, /aria-label="Decrease Monthly Software Cost"/);
  assert.match(roiSrc, /aria-label="Increase Monthly Software Cost"/);
  assert.match(roiSrc, /aria-label="Decrease One-Time Setup Or Hardware Quote"/);
  assert.match(roiSrc, /aria-label="Increase One-Time Setup Or Hardware Quote"/);

  const startupSrc = read('pages/club-commander/startup-cost-calculator.js');
  assert.match(startupSrc, /aria-label="Decrease Planned Poker Tables"/);
  assert.match(startupSrc, /aria-label="Increase Planned Poker Tables"/);
  assert.match(startupSrc, /aria-label="Decrease Floor Smart TV Displays"/);
  assert.match(startupSrc, /aria-label="Increase Floor Smart TV Displays"/);

  const hgPosterSrc = read('pages/club-commander/home-game-qr-poster.js');
  assert.match(hgPosterSrc, /Copy Share URL/);
  assert.doesNotMatch(hgPosterSrc, /minHeight:\s*(?:3\d|40)\b/, 'home-game-qr-poster controls must be >= 44px');
});

test('P9-18d: B2B compliance copy highlights IRS IRIS XML (W-2G & $600+ 1099-MISC) + Form 8027 while preserving IRS FIRE Pub. 1220, and qr-posters.js supports optional Venue ID deep-link + @media print', async (t) => {
  for (const rel of [
    'pages/club-commander/compare.js',
    'pages/features/club-commander.js',
    'src/content/product/facts/club-commander.mjs',
  ]) {
    const src = read(rel);
    assert.match(src, /IRS IRIS XML/, `${rel} must highlight IRS IRIS XML`);
    assert.match(src, /1099-MISC/, `${rel} must highlight $600+ 1099-MISC`);
    assert.match(src, /Form 8027/, `${rel} must highlight Form 8027`);
    assert.match(src, /IRS FIRE Pub\. 1220/, `${rel} must preserve exact substring IRS FIRE Pub. 1220`);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${rel} must contain zero en/em-dashes`);
  }

  const qrSrc = read('pages/club-commander/qr-posters.js');
  assert.match(qrSrc, /@media print/);
  assert.match(qrSrc, /data-no-print="true"/);
  assert.match(qrSrc, /value="https:\/\/smarter\.poker\/hub\/commander"/);

  const realQrMod = evalTranspiledModule(
    'src/components/commander/player/TournamentExpressAndMysteryBounty.jsx'
  );
  const postersMod = evalTranspiledModule('pages/club-commander/qr-posters.js', {
    '../../src/components/commander/player/TournamentExpressAndMysteryBounty.jsx': realQrMod,
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(postersMod.default));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Default empty Venue ID -> preserves https://smarter.poker/hub/commander
  const previewCard = tree.root.findByProps({ 'data-testid': 'qr-poster-preview-card' });
  assert.match(nodeText(previewCard), /smarter\.poker\/hub\/commander/);
  assert.doesNotMatch(nodeText(previewCard), /\/venues\//);

  // Fill optional Venue ID -> deep-links QR & URL banner to /hub/commander/venues/1828
  const venueInput = tree.root.findByProps({ 'data-testid': 'poster-venue-id-input' });
  await renderer.act(async () => {
    venueInput.props.onChange({ target: { value: '1828' } });
  });
  assert.match(
    nodeText(tree.root.findByProps({ 'data-testid': 'qr-poster-preview-card' })),
    /smarter\.poker\/hub\/commander\/venues\/1828/
  );
});
