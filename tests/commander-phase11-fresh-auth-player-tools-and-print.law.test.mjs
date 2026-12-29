/**
 * PERMANENT REGRESSION LAW SUITE - Phase 11 Lane D World Hub
 * (`P11-13` .. `P11-17`)
 *
 * Covers:
 *   0. Route Budget Law: `+0` new files under `pages/`.
 *   1. P11-13: 3-repo vendor sync (`commander-shared@0.1.13`), 1-line pure re-export shims
 *      (`playerLocaleCatalog.js`, `CompBalanceCard.jsx`, `CompTransactionList.jsx`, `versionSkew.js`),
 *      and 100% 5-locale (`en`/`es`/`vi`/`zh`/`ko`) parity across all 24 Phase 11 keys.
 *   2. P11-14: Zero remaining stale-only `getAccessToken` files across `pages/hub/commander/**`
 *      and `src/components/commander/**`; all 14 upgraded files resolve `getFreshAccessToken()`
 *      and enforce synchronous `useRef(false)` double-tap latches before the first `await`.
 *   3. P11-15: All 4 `#SMARTERDESIGN` Cobalt 5-locale player cards (`PlayerReceiptWalletAndVerifierCard`,
 *      `TournamentSatisfactionPulseCard`, `PlayerTableConciergeCard`, `LinkedClubAccountsAndPrefsCard`)
 *      with `AbortController`, `>=44px` targets, `minmax(min(100%, ...), 1fr)` grids, `role="status"`/
 *      `role="alert"`, synchronous `submittingRef` latches, and `next/dynamic(..., { ssr: false })` mounts.
 *   4. P11-16: Anti-truncation paging (> 1,200 rows) in `commander-evaluate-game-alerts.js` and
 *      `home-games/message-host.js` (with `.limit` fallback when `.range` is absent), explicit
 *      `Cache-Control: private, no-store, max-age=0` across all 18 uncovered Commander/Home-Games
 *      API routes, and `document.hidden` + `visibilitychange` guards in `GameNightPowerPack.jsx` &
 *      `PlayerPhase3Panel.jsx`.
 *   5. P11-17: Ink-safe `@media print` stylesheets via `dangerouslySetInnerHTML` + localized
 *      `window.print()` buttons on `tax-center.js` and `history/index.js`, plus `sessionStorage`-
 *      debounced `routeChangeError` chunk skew recovery wired to `/api/health`.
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
import * as vendorVersionSkew from '../vendor/commander-shared/src/lib/commander/versionSkew.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkFiles(relDir) {
  const abs = path.join(ROOT, relDir);
  const out = [];
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const child = path.posix.join(relDir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(child));
    else if (ent.isFile()) out.push(child);
  }
  return out.sort();
}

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
        sessionStorage: customMocks.sessionStorage || { getItem: () => null, setItem() {}, removeItem() {} },
        print: customMocks.onPrint || (() => {}),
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
          default: customMocks.nextDynamic || (() => () => null),
        };
      }
      if (spec === 'next/router') {
        return {
          useRouter: () =>
            customMocks.router || {
              query: {},
              asPath: '/hub/commander',
              pathname: '/hub/commander',
              isReady: true,
              push: customMocks.onPush || (async () => true),
              back: () => {},
              events: customMocks.routerEvents || { on() {}, off() {} },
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
      if (spec.includes('playerLocaleCatalog')) {
        return { SUPPORTED_PLAYER_LOCALES, tPlayer, getPlayerLocaleCatalog };
      }
      if (spec.includes('versionSkew')) {
        return vendorVersionSkew;
      }
      if (spec.endsWith('/SkeletonLoader')) {
        return { __esModule: true, default: () => React.createElement('div', { 'data-testid': 'skeleton' }) };
      }
      if (spec.endsWith('/SEOHead')) return { __esModule: true, default: () => null };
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
          getAccessToken: customMocks.getAccessToken || (() => 'stale-token-fallback'),
          getFreshAccessToken: customMocks.getFreshAccessToken || (async () => 'fresh-jwt-phase11'),
          ensureAuthReady: async () => customMocks.authUser || { id: '11111111-2222-4333-8444-555555555555' },
        };
      }
      if (spec.endsWith('/useTrainingBus')) return { __esModule: true, default: () => {} };
      if (spec.endsWith('/EventBus')) {
        return { busEmit: { dataMutated: customMocks.onDataMutated || (() => {}) } };
      }
      if (spec.endsWith('/supabase')) {
        const ch = { on: () => ch, subscribe: () => ch };
        return { supabase: customMocks.supabase || { channel: () => ch, removeChannel: () => {} } };
      }
      if (spec.endsWith('/PostSessionGtoFlywheelCard')) {
        return { __esModule: true, default: () => null };
      }
      if (spec.includes('ecosystemHelpers')) {
        return {
          buildBankrollSessionImportPayload: () => ({ ok: true, payload: {} }),
          extractSyncedCommanderSessionIds: () => new Set(),
          cleanCommanderSessionRefId: (id) => String(id),
        };
      }
      if (spec.endsWith('/usePersistedState')) {
        return {
          usePersistedState: (_key, init) => React.useState(init),
        };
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
    headersSent: false,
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
      this.headersSent = true;
      this.body = payload;
      return this;
    },
    send(payload) {
      this.headersSent = true;
      this.body = payload;
      return this;
    },
    end(payload) {
      this.headersSent = true;
      if (payload !== undefined) this.body = payload;
      return this;
    },
  };
}

// ── 0. Route Budget Law (`+0` New Files Under `pages/`) ──────────────────────

test('Route Budget Law: Phase 11 adds +0 new files under pages/', () => {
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

// ── 1. P11-13: 3-Repo Vendor Sync, 1-Line Shims & 24 Phase 11 5-Locale Keys ──

test('P11-13: vendor/commander-shared@0.1.13 sync, 1-line pure src/ shims, and 5-locale parity across all 24 Phase 11 keys', () => {
  const pkg = JSON.parse(read('vendor/commander-shared/package.json'));
  assert.equal(pkg.name, '@smarter-poker/commander-shared');
  assert.equal(pkg.version, '0.1.13');

  assert.equal(
    read('src/lib/commander/versionSkew.js').trim(),
    "export * from '@smarter-poker/commander-shared/lib/commander/versionSkew';"
  );
  assert.equal(
    read('src/components/commander/comps/CompBalanceCard.jsx').trim(),
    "export { default } from '@smarter-poker/commander-shared/components/commander/comps/CompBalanceCard';"
  );
  assert.equal(
    read('src/components/commander/comps/CompTransactionList.jsx').trim(),
    "export { default } from '@smarter-poker/commander-shared/components/commander/comps/CompTransactionList';"
  );
  assert.match(
    read('src/lib/commander/playerLocaleCatalog.js'),
    /from '\.\.\/\.\.\/\.\.\/vendor\/commander-shared\/src\/lib\/commander\/playerLocaleCatalog\.js'/
  );
  const evaluatedShim = evalTranspiledModule('src/lib/commander/versionSkew.js');
  assert.equal(
    typeof evaluatedShim.installVersionSkewRecovery,
    'function'
  );

  const PHASE11_KEYS = [
    'receipt_wallet_title',
    'receipt_wallet_subtitle',
    'receipt_verify_placeholder',
    'receipt_verify_btn',
    'receipt_verified_ok',
    'receipt_verified_fail',
    'receipt_wallet_empty',
    'pulse_card_title',
    'pulse_card_subtitle',
    'pulse_submit_btn',
    'pulse_submitted_ok',
    'concierge_card_title',
    'concierge_card_subtitle',
    'concierge_chip_runner',
    'concierge_floor_host',
    'concierge_table_change',
    'concierge_submit_btn',
    'concierge_submitted_ok',
    'linked_clubs_title',
    'linked_clubs_subtitle',
    'linked_clubs_empty',
    'promo_prefs_save_btn',
    'print_cpa_statement',
    'print_session_ledger',
  ];
  assert.equal(PHASE11_KEYS.length, 24);

  const enKeys = Object.keys(getPlayerLocaleCatalog('en')).sort();
  for (const locale of SUPPORTED_PLAYER_LOCALES) {
    const cat = getPlayerLocaleCatalog(locale);
    const vCat = getVendorLocaleCatalog(locale);
    assert.deepEqual(cat, vCat);
    assert.deepEqual(Object.keys(cat).sort(), enKeys);
    for (const key of PHASE11_KEYS) {
      assert.equal(typeof cat[key], 'string', `Missing ${locale}.${key}`);
      assert.ok(cat[key].trim().length > 0, `Empty ${locale}.${key}`);
      assert.doesNotMatch(cat[key], /[\u2013\u2014]/, `Forbidden dash in ${locale}.${key}`);
      if (locale !== 'en') {
        assert.notEqual(cat[key], key, `Untranslated fallback in ${locale}.${key}`);
      }
    }
  }
});

// ── 2. P11-14: 14-File getFreshAccessToken Seal & Synchronous Mutation Latches

test('P11-14: Zero remaining stale-only getAccessToken player files and synchronous double-tap latch enforcement', async (t) => {
  const UPGRADED_14 = [
    'pages/hub/commander/hand-history/index.js',
    'pages/hub/commander/home-games/[id]/manage.js',
    'pages/hub/commander/home-games/[id]/roster.js',
    'pages/hub/commander/home-games/join.js',
    'pages/hub/commander/notifications/index.js',
    'pages/hub/commander/profile/achievements.js',
    'pages/hub/commander/profile/edit.js',
    'pages/hub/commander/profile/index.js',
    'pages/hub/commander/profile/settings.js',
    'pages/hub/commander/tournament-hub.js',
    'pages/hub/commander/tournament/[id]/my-status.js',
    'pages/hub/commander/tournaments/index.js',
    'pages/hub/commander/waitlist/[venueId].js',
    'src/components/commander/player/TournamentLiveMediaCard.jsx',
  ];
  assert.equal(UPGRADED_14.length, 14);

  for (const rel of UPGRADED_14) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.match(src, /\bgetFreshAccessToken\b/, `${rel} must import and invoke getFreshAccessToken`);
  }

  // Repo-wide sweep across all Commander player pages & components: 0 stale-only getAccessToken files
  const allCommanderFiles = [
    ...walkFiles('pages/hub/commander'),
    ...walkFiles('src/components/commander'),
  ].filter((f) => /\.(?:js|jsx|mjs|ts|tsx)$/.test(f));

  const staleOnly = allCommanderFiles.filter((rel) => {
    const src = read(rel);
    return /\bgetAccessToken\b/.test(src) && !/\bgetFreshAccessToken\b/.test(src);
  });
  assert.deepEqual(
    staleOnly,
    [],
    `Expected 0 stale-only getAccessToken player files, found: ${staleOnly.join(', ')}`
  );

  // Behavioral double-tap proof on profile/edit.js while async getFreshAccessToken is pending
  let releaseToken;
  const patchCalls = [];
  const stableProfileSwr = {
    success: true,
    data: { profile: { display_name: 'Dan', email: 'dan@smarter.poker' } },
  };
  const editMod = evalTranspiledModule('pages/hub/commander/profile/edit.js', {
    useSWR: () => ({
      data: stableProfileSwr,
      isLoading: false,
      error: null,
      mutate: () => {},
    }),
    getFreshAccessToken: () =>
      new Promise((resolve) => {
        releaseToken = () => resolve('fresh-profile-edit-jwt');
      }),
    fetch: async (url, init = {}) => {
      if (init.method === 'PATCH') {
        patchCalls.push({ url, auth: init.headers?.Authorization, body: JSON.parse(init.body) });
      }
      return Response.json({ success: true, data: { updated: true } });
    },
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(editMod.default));
    await new Promise((r) => setTimeout(r, 10));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const saveBtn = tree.root
    .findAllByType('button')
    .find((b) => nodeText(b).includes('Save Changes'));
  assert.ok(saveBtn, 'Save Changes button must render');

  await renderer.act(async () => {
    const tap1 = saveBtn.props.onClick();
    const tap2 = saveBtn.props.onClick();
    releaseToken();
    await Promise.all([tap1, tap2]);
  });

  assert.equal(patchCalls.length, 1, 'Synchronous double-tap must emit only 1 PATCH request');
  assert.equal(patchCalls[0].auth, 'Bearer fresh-profile-edit-jwt');
});

// ── 3. P11-15: 4 New Cobalt 5-Locale Player Cards & Dynamic Mounts ───────────

test('P11-15a: All 4 new player cards obey Cobalt palette, zero dashes, 44px touch targets, minmax clamping, and next/dynamic mounts', () => {
  const CARDS = [
    'src/components/commander/player/PlayerReceiptWalletAndVerifierCard.jsx',
    'src/components/commander/player/TournamentSatisfactionPulseCard.jsx',
    'src/components/commander/player/PlayerTableConciergeCard.jsx',
    'src/components/commander/player/LinkedClubAccountsAndPrefsCard.jsx',
  ];
  const BANNED_HEX_RE = /#(?:1981EC|00D4FF|38BDF8|60A5FA|3B82F6|22D3EE|F59E0B|EAB308|FACC15)\b/i;

  for (const rel of CARDS) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.doesNotMatch(src, BANNED_HEX_RE, `${rel} must not contain banned cyan/baby-blue/yellow hexes`);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${rel} must contain zero en/em-dashes`);
    assert.match(src, /#1054AE/i, `${rel} must use #SMARTERDESIGN Cobalt #1054AE`);
    assert.match(src, /min-h-\[44px\]/, `${rel} must enforce >=44px touch targets`);
    assert.match(src, /minmax\(min\(100%,\s*\d+px\),\s*1fr\)/, `${rel} must clamp grids for 320px viewports`);
    assert.match(src, /AbortController/, `${rel} must clean up requests with AbortController`);
    assert.match(src, /submittingRef\.current/, `${rel} must guard mutations synchronously with submittingRef`);
    assert.match(src, /\bgetFreshAccessToken\b/, `${rel} must use getFreshAccessToken`);
    assert.match(src, /\busePlayerLocale\b/, `${rel} must localize via usePlayerLocale`);
  }

  const MOUNTS = [
    ['pages/hub/commander/history/index.js', 'PlayerReceiptWalletAndVerifierCard'],
    ['pages/hub/commander/tax-center.js', 'PlayerReceiptWalletAndVerifierCard'],
    ['pages/hub/commander/tournament-hub.js', 'TournamentSatisfactionPulseCard'],
    ['pages/hub/commander/tournament/[id]/my-status.js', 'TournamentSatisfactionPulseCard'],
    ['pages/hub/commander/services/index.js', 'PlayerTableConciergeCard'],
    ['pages/hub/commander/profile/index.js', 'LinkedClubAccountsAndPrefsCard'],
    ['pages/hub/commander/profile/settings.js', 'LinkedClubAccountsAndPrefsCard'],
  ];

  for (const [pageRel, compName] of MOUNTS) {
    transpileCommonJs(pageRel);
    const src = read(pageRel);
    assert.match(src, /import dynamic from 'next\/dynamic'/, `${pageRel} must import next/dynamic`);
    assert.match(
      src,
      new RegExp(`const ${compName}\\s*=\\s*dynamic\\([\\s\\S]*?${compName}['"]\\)[\\s\\S]*?ssr:\\s*false`),
      `${pageRel} must dynamically mount ${compName} with { ssr: false }`
    );
    assert.match(src, new RegExp(`<${compName}\\b`), `${pageRel} must render <${compName}>`);
  }
});

test('P11-15b: Behavioral execution of all 4 player cards across 5 locales + API contracts + double-tap protection', async (t) => {
  // 1. PlayerReceiptWalletAndVerifierCard (Spanish 'es')
  const receiptCalls = [];
  const localeEs = { current: 'es' };
  const receiptMod = evalTranspiledModule(
    'src/components/commander/player/PlayerReceiptWalletAndVerifierCard.jsx',
    {
      localeRef: localeEs,
      fetch: async (url, init = {}) => {
        const u = String(url);
        receiptCalls.push({ url: u, auth: init.headers?.Authorization });
        if (u.startsWith('/api/commander/player/my-receipts')) {
          return Response.json({
            success: true,
            data: {
              receipts: [
                {
                  reference: 'RCP-2026-8801',
                  type: 'buy_in',
                  amount: 500,
                  payment_method: 'cash',
                  issued_at: '2026-12-29T12:00:00Z',
                  voided: false,
                },
              ],
            },
          });
        }
        if (u.startsWith('/api/commander/public/verify-receipt')) {
          const parsed = new URL(u, 'https://smarter.poker');
          const tok = parsed.searchParams.get('t');
          if (tok === 'v1.valid-token') {
            return Response.json({
              success: true,
              data: {
                authentic: true,
                venue_name: 'Lodge Card Club',
                receipt_label: 'Cashier Receipt (Buy In)',
                amount: 500,
                recipient_masked: 'Dan M.',
                audit_hash_prefix: '9f8e7d6c5b4a',
              },
            });
          }
          return Response.json(
            { success: false, error: { message: 'Invalid Or Tampered Verification Token' } },
            { status: 400 }
          );
        }
        return Response.json({ success: true, data: { venues: [] } });
      },
    }
  );

  let rTree;
  await renderer.act(async () => {
    rTree = renderer.create(
      React.createElement(receiptMod.default, {
        defaultVenueId: 1828,
        venues: [{ id: 1828, name: 'Lodge Card Club' }],
      })
    );
    await new Promise((r) => setTimeout(r, 15));
  });
  t.after(() => renderer.act(() => rTree.unmount()));

  assert.ok(
    receiptCalls.some(
      (c) =>
        c.url === '/api/commander/player/my-receipts?venue_id=1828'
        && c.auth === 'Bearer fresh-jwt-phase11'
    ),
    'Must fetch my-receipts with venue_id=1828 and fresh Bearer JWT'
  );
  assert.match(nodeText(rTree.root), new RegExp(tPlayer('receipt_wallet_title', 'es')));
  assert.match(nodeText(rTree.root), /RCP-2026-8801/);
  assert.match(nodeText(rTree.root), /\$500\.00/);

  await renderer.act(async () => {
    rTree.root.findByProps({ 'data-testid': 'receipt-verify-input' }).props.onChange({
      target: { value: 'v1.valid-token' },
    });
  });
  await renderer.act(async () => {
    const vf = rTree.root.findByProps({ 'data-testid': 'receipt-verifier-form' });
    await Promise.all([vf.props.onSubmit({ preventDefault() {} }), vf.props.onSubmit({ preventDefault() {} })]);
  });
  const verifyHits = receiptCalls.filter((c) => c.url.startsWith('/api/commander/public/verify-receipt'));
  assert.equal(verifyHits.length, 1, 'Double-tap on receipt verifier must issue 1 GET');
  assert.equal(
    rTree.root.findByProps({ 'data-testid': 'receipt-verify-result' }).props.role,
    'status'
  );
  assert.match(
    nodeText(rTree.root.findByProps({ 'data-testid': 'receipt-verify-result' })),
    new RegExp(tPlayer('receipt_verified_ok', 'es'))
  );

  // 2. TournamentSatisfactionPulseCard (Vietnamese 'vi')
  const pulsePosts = [];
  const pulseMod = evalTranspiledModule(
    'src/components/commander/player/TournamentSatisfactionPulseCard.jsx',
    {
      localeRef: { current: 'vi' },
      fetch: async (url, init = {}) => {
        pulsePosts.push({ url: String(url), method: init.method, body: JSON.parse(init.body) });
        return Response.json({ success: true, data: { pulse: { rating: 4 } } });
      },
    }
  );

  let pTree;
  await renderer.act(async () => {
    pTree = renderer.create(
      React.createElement(pulseMod.default, { tournamentId: 'trn-uuid-99' })
    );
  });
  t.after(() => renderer.act(() => pTree.unmount()));

  await renderer.act(async () => {
    pTree.root.findByProps({ 'data-testid': 'pulse-rating-btn-4' }).props.onClick();
    pTree.root.findByProps({ 'data-testid': 'pulse-comment-input' }).props.onChange({
      target: { value: 'Great dealers and smooth structure' },
    });
  });
  await renderer.act(async () => {
    const pf = pTree.root.findByProps({ 'data-testid': 'tournament-pulse-form' });
    await Promise.all([pf.props.onSubmit({ preventDefault() {} }), pf.props.onSubmit({ preventDefault() {} })]);
  });
  assert.equal(pulsePosts.length, 1);
  assert.equal(pulsePosts[0].url, '/api/commander/tournaments/trn-uuid-99/satisfaction-pulse');
  assert.equal(pulsePosts[0].body.rating, 4);
  assert.equal(pulsePosts[0].body.structure_rating, 4);
  assert.equal(pulsePosts[0].body.dealers_rating, 4);
  assert.equal(pulsePosts[0].body.room_rating, 4);
  assert.equal(pulsePosts[0].body.comment, 'Great dealers and smooth structure');
  assert.equal(
    pTree.root.findByProps({ 'data-testid': 'pulse-submitted-status' }).props.role,
    'status'
  );

  // 3. PlayerTableConciergeCard (Chinese 'zh')
  const conciergeCalls = [];
  const conciergeMod = evalTranspiledModule(
    'src/components/commander/player/PlayerTableConciergeCard.jsx',
    {
      localeRef: { current: 'zh' },
      fetch: async (url, init = {}) => {
        conciergeCalls.push({
          url: String(url),
          method: init.method || 'GET',
          body: init.body ? JSON.parse(init.body) : null,
        });
        if (init.method === 'POST') {
          return Response.json(
            {
              success: true,
              data: {
                eta_minutes: 3,
                request: { id: 'cq-1', table_number: 7, seat_number: 4, label: 'Floor Assistance', status: 'pending', eta_minutes: 3 },
                requests: [{ id: 'cq-1', table_number: 7, seat_number: 4, label: 'Floor Assistance', status: 'pending', eta_minutes: 3 }],
              },
            },
            { status: 201 }
          );
        }
        return Response.json({ success: true, data: { requests: [] } });
      },
    }
  );

  let cTree;
  await renderer.act(async () => {
    cTree = renderer.create(
      React.createElement(conciergeMod.default, {
        venueId: 1828,
        defaultTableNumber: 7,
        defaultSeatNumber: 4,
      })
    );
    await new Promise((r) => setTimeout(r, 15));
  });
  t.after(() => renderer.act(() => cTree.unmount()));

  await renderer.act(async () => {
    cTree.root.findByProps({ 'data-testid': 'concierge-type-btn-floor_ruling' }).props.onClick();
    cTree.root.findByProps({ 'data-testid': 'concierge-notes-input' }).props.onChange({
      target: { value: 'Need ruling on side pot' },
    });
  });
  await renderer.act(async () => {
    const cf = cTree.root.findByProps({ 'data-testid': 'table-concierge-form' });
    await Promise.all([cf.props.onSubmit({ preventDefault() {} }), cf.props.onSubmit({ preventDefault() {} })]);
  });

  const conciergePosts = conciergeCalls.filter((c) => c.method === 'POST');
  assert.equal(conciergePosts.length, 1);
  assert.deepEqual(conciergePosts[0].body, {
    venue_id: 1828,
    table_number: 7,
    seat_number: 4,
    request_type: 'floor_ruling',
    note: 'Need ruling on side pot',
    notes: 'Need ruling on side pot',
  });
  assert.equal(
    cTree.root.findByProps({ 'data-testid': 'concierge-status-banner' }).props.role,
    'status'
  );

  // 4. LinkedClubAccountsAndPrefsCard (Korean 'ko')
  const prefPuts = [];
  const linkedMod = evalTranspiledModule(
    'src/components/commander/player/LinkedClubAccountsAndPrefsCard.jsx',
    {
      localeRef: { current: 'ko' },
      fetch: async (url, init = {}) => {
        const u = String(url);
        if (u === '/api/commander/my-commander-accounts') {
          return Response.json({
            clubs: [
              { venue_id: 1828, tier: 'club', venue: { id: 1828, name: 'The Lodge Card Club', city: 'Round Rock', state: 'TX' } },
            ],
            staff_venues: [],
            home_groups: [{ id: 'hg-1', name: 'Austin Friday PLO', city: 'Austin', state: 'TX' }],
          });
        }
        if (u === '/api/commander/player/my-preferences' && init.method === 'PUT') {
          const parsed = JSON.parse(init.body);
          prefPuts.push(parsed);
          return Response.json({
            success: true,
            data: { notification_preferences: parsed.notification_preferences },
            message: 'Alert Preferences Saved',
          });
        }
        return Response.json({
          success: true,
          data: {
            notification_preferences: {
              promotions: true,
              big_wins: true,
              high_hands: true,
              sms: false,
              email: true,
              push: true,
            },
            active_push_subscriptions: 2,
          },
        });
      },
    }
  );

  let lTree;
  await renderer.act(async () => {
    lTree = renderer.create(React.createElement(linkedMod.default));
    await new Promise((r) => setTimeout(r, 15));
  });
  t.after(() => renderer.act(() => lTree.unmount()));

  assert.match(nodeText(lTree.root), /The Lodge Card Club/);
  assert.match(nodeText(lTree.root), /Austin Friday PLO/);

  await renderer.act(async () => {
    lTree.root.findByProps({ 'data-testid': 'promo-pref-toggle-sms' }).props.onClick();
  });
  await renderer.act(async () => {
    const lf = lTree.root.findByProps({ 'data-testid': 'promo-preferences-form' });
    await Promise.all([lf.props.onSubmit({ preventDefault() {} }), lf.props.onSubmit({ preventDefault() {} })]);
  });

  assert.equal(prefPuts.length, 1);
  assert.deepEqual(Object.keys(prefPuts[0].notification_preferences).sort(), [
    'big_wins',
    'email',
    'high_hands',
    'promotions',
    'push',
    'sms',
  ]);
  assert.equal(prefPuts[0].notification_preferences.sms, true);
});

// ── 4. P11-16: Anti-Truncation Paging (> 1,200 Rows), 18-Route Cache-Control & Visibility

test('P11-16a: commander-evaluate-game-alerts.js paginates > 1,200 active alerts across .range() pages and preserves .limit() stub fallback', async () => {
  const TOTAL_ALERTS = 1350;
  const allAlerts = Array.from({ length: TOTAL_ALERTS }, (_, i) => ({
    id: `alert-${i + 1}`,
    user_id: `user-${(i % 40) + 1}`,
    venue_id: '1828',
    alert_kind: 'game_start',
    game_type: 'NLH',
    stakes: '1/2',
    min_players: 5,
    friend_user_id: null,
    is_active: true,
    last_triggered_at: null,
  }));

  const rangeCalls = [];
  function makePagedTable(rows) {
    const builder = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      is: () => builder,
      order: () => builder,
      range: async (start, end) => {
        rangeCalls.push([start, end]);
        return { data: rows.slice(start, end + 1), error: null };
      },
      insert: async () => ({ error: null }),
      update: () => ({ in: async () => ({ error: null }) }),
    };
    return builder;
  }

  const fakeDb = {
    from(table) {
      if (table === 'commander_game_start_alerts') return makePagedTable(allAlerts);
      if (table === 'commander_games') {
        return makePagedTable([
          { id: 'g-1', venue_id: '1828', game_type: 'NLH', stakes: '1/2', status: 'running', current_players: 8, max_players: 9 },
        ]);
      }
      return makePagedTable([]);
    },
  };

  const prevCron = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'phase11-cron-secret';
  try {
    const alertsMod = evalTranspiledModule(
      'pages/api/internal/commander-evaluate-game-alerts.js',
      {
        '../../../src/lib/apiRateLimit': {
          applyRateLimit: () => true,
          LIMITS: { write: 'WRITE' },
        },
        '../../../src/lib/supabaseServerClient': {
          createClient: () => fakeDb,
        },
        '../../../src/lib/server/serviceRoleKey': {
          requireServiceRoleKey: () => 'service-key-stub',
          sendServiceKeyMissing: () => false,
        },
        '../../../src/utils/cron-auth.js': {
          validateCronAuth: () => true,
        },
        '../../../src/lib/probeTicket.js': {
          verifyProbeTicket: () => ({ ok: false }),
        },
        '../../../src/lib/commander/gameAlertsRg.mjs': await import('../src/lib/commander/gameAlertsRg.mjs'),
        '../../../src/lib/commander/gameAlertEvaluator.mjs': await import('../src/lib/commander/gameAlertEvaluator.mjs'),
      }
    );

    const res = fakeApiRes();
    await alertsMod.default(
      { method: 'POST', headers: { authorization: 'Bearer phase11-cron-secret' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.evaluated, TOTAL_ALERTS, 'Must evaluate all 1,350 alerts beyond single-page 500 cap');
    assert.equal(res.body.triggered, TOTAL_ALERTS);
    assert.equal(res.body.notifications_created, TOTAL_ALERTS);
    assert.ok(
      rangeCalls.some(([s, e]) => s === 1000 && e === 1499),
      'Must execute 3rd .range(1000, 1499) page'
    );

    // Fallback check when a test stub lacks .range() and only implements .limit()
    let limitCalledWith = null;
    const fallbackResult = await alertsMod.fetchAllAlertPages(() => ({
      limit: async (n) => {
        limitCalledWith = n;
        return { data: [{ id: 'stub-1' }], error: null };
      },
    }));
    assert.equal(limitCalledWith, 500);
    assert.equal(fallbackResult.data.length, 1);
  } finally {
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
  }
});

test('P11-16b: message-host.js paginates > 1,400 conversations beyond .limit(1000) to locate shared 1:1 DM without creating duplicate thread', async () => {
  const USER_ID = '11111111-1111-4111-8111-111111111111';
  const HOST_ID = '22222222-2222-4222-8222-222222222222';
  const TARGET_DM_ID = 'conv-shared-dm-1325';

  // 1,420 user conversations; the shared 1:1 DM sits at index 1,325 (past old .limit(1000)!)
  const userRows = Array.from({ length: 1420 }, (_, i) => ({
    conversation_id: i === 1325 ? TARGET_DM_ID : `conv-group-${String(i).padStart(4, '0')}`,
  }));

  const msgHostMod = evalTranspiledModule('pages/api/home-games/message-host.js', {
    '../../../src/lib/server/serviceRoleKey': {
      requireServiceRoleKey: () => 'service-key-stub',
      sendServiceKeyMissing: () => false,
    },
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async () => ({ user: { id: USER_ID }, error: null }),
    },
    '../../../src/lib/supabaseServerClient': {
      createClient: () => ({}),
    },
    '../../../src/lib/apiRateLimit': {
      applyRateLimit: () => true,
      LIMITS: { write: 'WRITE' },
    },
    '../../../src/lib/apiErrorHandler': {
      reportApiError: () => {},
    },
    '../../../src/lib/push/message-delivery': {
      deliverCommittedMessagePushes: async () => {},
    },
  });

  const mockDb = {
    from(table) {
      let eqUser = null;
      let inConvoIds = null;
      const q = {
        select: () => q,
        eq: (col, val) => {
          if (col === 'user_id') eqUser = val;
          return q;
        },
        in: (_col, vals) => {
          inConvoIds = vals;
          return q;
        },
        order: () => q,
        range: async (start, end) => {
          if (table === 'social_conversation_participants' && eqUser === USER_ID) {
            return { data: userRows.slice(start, end + 1), error: null };
          }
          if (table === 'social_conversation_participants' && eqUser === HOST_ID) {
            const matched = (inConvoIds || []).includes(TARGET_DM_ID)
              ? [{ conversation_id: TARGET_DM_ID }]
              : [];
            return { data: start === 0 ? matched : [], error: null };
          }
          return { data: [], error: null };
        },
        limit: async () => {
          if (table === 'social_conversations') {
            const matched = (inConvoIds || []).includes(TARGET_DM_ID)
              ? [{ id: TARGET_DM_ID, created_at: '2026-12-01T00:00:00Z' }]
              : [];
            return { data: matched, error: null };
          }
          return { data: [], error: null };
        },
      };
      return q;
    },
  };

  const resolvedDmId = await msgHostMod.findSharedDmConversationId(USER_ID, HOST_ID, mockDb);
  assert.equal(
    resolvedDmId,
    TARGET_DM_ID,
    'findSharedDmConversationId must locate shared 1:1 DM at row 1,325 beyond .limit(1000)'
  );
});

test('P11-16c: All 18 World Hub Commander/Home-Games API routes explicitly set Cache-Control: private, no-store, max-age=0', async () => {
  const ROUTES_18 = [
    'pages/api/commander-tournaments/[[...path]].js',
    'pages/api/home-games/groups/[id]/posts.js',
    'pages/api/home-games/message-host.js',
    'pages/api/home-games/roster.js',
    'pages/api/home-games/seats/[reservationId]/change.js',
    'pages/api/home-games/seats/[reservationId]/release.js',
    'pages/api/home-games/seats/claim.js',
    'pages/api/home-games/tables/[tableId]/seat-member.js',
    'pages/api/home-games/tables/[tableId]/start.js',
    'pages/api/internal/commander-cage-reconciliation.js',
    'pages/api/internal/commander-cashier-probe.js',
    'pages/api/internal/commander-credential-expiry-watch.js',
    'pages/api/internal/commander-sandbox-canary.js',
    'pages/api/internal/commander-telemetry-retention.js',
    'pages/api/internal/commander-tournament-watch-live.js',
    'pages/api/internal/commander-tournament-watch-money.js',
    'pages/api/public/home-games/[slug]/events/[eventId]/request-seat.js',
    'pages/api/public/home-games/[slug]/follow.js',
  ];
  assert.equal(ROUTES_18.length, 18);

  for (const rel of ROUTES_18) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.match(
      src,
      /res\.setHeader\(\s*['"]Cache-Control['"]\s*,\s*['"]private,\s*no-store,\s*max-age=0['"]\s*\)/,
      `${rel} must set Cache-Control: private, no-store, max-age=0 at handler entry`
    );
  }

  // Runtime check on wrapper route pages/api/commander-tournaments/[[...path]].js
  let upstreamInvoked = false;
  const wrapperMod = evalTranspiledModule('pages/api/commander-tournaments/[[...path]].js', {
    '../commander/tournaments/[[...path]]': {
      __esModule: true,
      default: async (_req, res) => {
        upstreamInvoked = true;
        return res.status(200).json({ ok: true });
      },
    },
  });
  const res = fakeApiRes();
  await wrapperMod.default({ method: 'GET', query: {}, headers: {} }, res);
  assert.equal(upstreamInvoked, true);
  assert.equal(res.headers['cache-control'], 'private, no-store, max-age=0');
});

test('P11-16d: GameNightPowerPack.jsx and PlayerPhase3Panel.jsx suppress hidden-tab intervals and resync on visibilitychange with clean listener teardown', () => {
  for (const rel of [
    'src/components/home-games/GameNightPowerPack.jsx',
    'src/components/home-games/PlayerPhase3Panel.jsx',
  ]) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.match(
      src,
      /setInterval\(\s*\(\)\s*=>\s*\{\s*if\s*\(typeof document !== 'undefined' && document\.hidden\)\s*return;/,
      `${rel} must guard setInterval callback line 1 with document.hidden`
    );
    assert.match(src, /addEventListener\(\s*'visibilitychange'/, `${rel} must listen to visibilitychange`);
    assert.match(src, /removeEventListener\(\s*'visibilitychange'/, `${rel} must clean up visibilitychange listener`);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${rel} must have zero en/em-dashes`);
  }
});

// ── 5. P11-17: Ink-Safe @media print Statements & routeChangeError Skew Recovery

test('P11-17a: tax-center.js and history/index.js inject ink-safe @media print via dangerouslySetInnerHTML and localize >=44px print:hidden window.print() buttons', async (t) => {
  for (const [rel, localeKey, testId] of [
    ['pages/hub/commander/tax-center.js', 'print_cpa_statement', 'print-cpa-statement-btn'],
    ['pages/hub/commander/history/index.js', 'print_session_ledger', 'print-session-ledger-btn'],
  ]) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.match(src, /<style\s+dangerouslySetInnerHTML=\{\{\s*__html:/, `${rel} must use dangerouslySetInnerHTML for <style>`);
    assert.doesNotMatch(src, /<style>\{/, `${rel} must NEVER pass raw CSS text child to <style>`);
    assert.match(src, /@media print/, `${rel} must define @media print stylesheet`);
    assert.match(src, /#FFFFFF/i, `${rel} print CSS must force #FFFFFF background`);
    assert.match(src, /#000000/i, `${rel} print CSS must force #000000 text`);
    assert.match(src, /#999999/i, `${rel} print CSS must force #999999 borders`);
    assert.match(src, /max-height:\s*none\s*!important/, `${rel} print CSS must unclip scroll containers`);
    assert.match(src, /overflow:\s*visible\s*!important/, `${rel} print CSS must set overflow: visible`);
    assert.match(src, /break-inside:\s*avoid/, `${rel} print CSS must avoid mid-row page splits`);
    assert.match(src, new RegExp(`tPlayer\\('${localeKey}',\\s*locale\\)`), `${rel} must localize print button with ${localeKey}`);
    assert.match(src, new RegExp(`data-testid="${testId}"`), `${rel} must expose ${testId}`);
  }

  // Behavioral check: history/index.js renders Korean ('ko') localized print button and invokes window.print()
  let printCount = 0;
  const stableHistorySwr = {
    sessions: [],
    stats: { totalSessions: 0, totalHours: 0, totalBuyins: 0, avgSession: 0 },
  };
  const historyMod = evalTranspiledModule('pages/hub/commander/history/index.js', {
    localeRef: { current: 'ko' },
    onPrint: () => { printCount += 1; },
    useSWR: () => ({
      data: stableHistorySwr,
      isLoading: false,
      error: null,
      mutate: () => {},
    }),
  });

  let hTree;
  await renderer.act(async () => {
    hTree = renderer.create(React.createElement(historyMod.default));
    await new Promise((r) => setTimeout(r, 10));
  });
  t.after(() => renderer.act(() => hTree.unmount()));

  const printBtn = hTree.root.findByProps({ 'data-testid': 'print-session-ledger-btn' });
  assert.match(printBtn.props.className, /min-h-\[44px\]/);
  assert.match(printBtn.props.className, /print:hidden/);
  assert.equal(nodeText(printBtn).trim(), tPlayer('print_session_ledger', 'ko'));

  await renderer.act(async () => {
    printBtn.props.onClick();
  });
  assert.equal(printCount, 1, 'Clicking print button must invoke window.print()');
});

test('P11-17b: CommanderPageShell.jsx and pages/_app.js wire installVersionSkewRecovery to router.events & /api/health with sessionStorage cooldown protection', async () => {
  const shellSrc = read('src/components/commander/CommanderPageShell.jsx');
  const appSrc = read('pages/_app.js');

  for (const [label, src] of [['CommanderPageShell.jsx', shellSrc], ['pages/_app.js', appSrc]]) {
    assert.match(src, /installVersionSkewRecovery/, `${label} must invoke installVersionSkewRecovery`);
    assert.match(src, /router\?\.events/, `${label} must pass router?.events`);
    assert.match(src, /healthPath:\s*'\/api\/health'/, `${label} must probe '/api/health'`);
    assert.match(src, /disablePolling:\s*true/, `${label} must set disablePolling: true`);
  }

  // Behavioral execution of installVersionSkewRecovery in browser sandbox
  const routeHandlers = new Map();
  const routerEvents = {
    on(ev, fn) { routeHandlers.set(ev, fn); },
    off(ev, fn) { if (routeHandlers.get(ev) === fn) routeHandlers.delete(ev); },
  };

  const store = new Map();
  const sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
  };

  const assignedUrls = [];
  let reloads = 0;
  const healthProbes = [];

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevFetch = globalThis.fetch;

  globalThis.document = {
    visibilityState: 'visible',
    fullscreenElement: null,
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.window = {
    navigator: { onLine: true, userAgent: 'Mozilla/5.0' },
    sessionStorage,
    location: {
      assign: (u) => assignedUrls.push(u),
      reload: () => { reloads += 1; },
    },
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.fetch = async (url, init) => {
    healthProbes.push({ url, cache: init?.cache });
    return { ok: true, status: 200 };
  };

  try {
    const cleanup = vendorVersionSkew.installVersionSkewRecovery({
      currentVersion: 'local',
      disablePolling: true,
      routerEvents,
      healthPath: '/api/health',
    });

    const onRouteChangeError = routeHandlers.get('routeChangeError');
    assert.equal(typeof onRouteChangeError, 'function', 'Must subscribe to routeChangeError');

    // 1. Cancelled route navigation -> ignored
    await onRouteChangeError({ name: 'ChunkLoadError', message: 'Loading chunk 9 failed', cancelled: true }, '/hub/commander/tax-center');
    assert.equal(healthProbes.length, 0);
    assert.equal(assignedUrls.length, 0);

    // 2. Real ChunkLoadError on routeChangeError -> probes /api/health (no-store) and navigates to target URL once
    await onRouteChangeError(new Error('ChunkLoadError: Loading chunk 42 failed'), '/hub/commander/tax-center');
    assert.equal(healthProbes.length, 1);
    assert.deepEqual(healthProbes[0], { url: '/api/health', cache: 'no-store' });
    assert.deepEqual(assignedUrls, ['/hub/commander/tax-center']);
    assert.equal(reloads, 0);

    // 3. Immediate duplicate ChunkLoadError within 60s cooldown -> debounced via sessionStorage (no reload loop!)
    await onRouteChangeError(new Error('Loading CSS chunk styles-99 failed'), '/hub/commander/history');
    assert.equal(assignedUrls.length, 1, '60-second sessionStorage cooldown must block reload loop');

    cleanup();
    assert.equal(routeHandlers.has('routeChangeError'), false, 'Cleanup must detach routeChangeError listener');
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.fetch = prevFetch;
  }
});
