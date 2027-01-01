/**
 * PERMANENT REGRESSION LAW SUITE - Phase 11 Lane D World Hub
 * (`P11-13` .. `P11-17`)
 *
 * Covers:
 *   0. Route & Webpack Heap Budget Law: `+0` new files under `pages/`, `+0` new `.js`/`.jsx`
 *      modules under `src/`, and `pages/_app.js` completely untouched vs `origin/main`.
 *   1. P11-13: 3-repo vendor sync (`commander-shared@0.1.14`), 1-line pure re-export shims
 *      (`playerLocaleCatalog.js`, `CompBalanceCard.jsx`, `CompTransactionList.jsx`),
 *      and 100% 5-locale (`en`/`es`/`vi`/`zh`/`ko`) parity across all 24 Phase 11 keys.
 *   2. P11-14: Zero remaining stale-only `getAccessToken` files across `pages/hub/commander/**`
 *      and `src/components/commander/**`; all 14 upgraded files resolve `getFreshAccessToken()`
 *      and enforce synchronous `useRef(false)` double-tap latches before the first `await`.
 *   3. P11-15: All 4 `#SMARTERDESIGN` Cobalt 5-locale player sections rendered directly inline
 *      inside their existing host pages (`SignedReceiptsWalletSection` on `history/index.js`,
 *      `TournamentSatisfactionPulseSection` on `tournament-hub.js` & `tournament/[id]/my-status.js`,
 *      `InSeatTableConciergeSection` on `services/index.js`, `LinkedClubsAndPromoPrefsSection` on
 *      `profile/index.js` & `profile/settings.js`) with `AbortController`, `>=44px` targets,
 *      `minmax(min(100%, ...), 1fr)` grids, `role="status"`/`role="alert"`, and synchronous
 *      `submittingRef` latches (`+0` new webpack modules or `next/dynamic` chunk groups).
 *   4. P11-16: Anti-truncation paging (> 1,200 rows) in `commander-evaluate-game-alerts.js` and
 *      `home-games/message-host.js` (with `.limit` fallback when `.range` is absent), explicit
 *      `Cache-Control: private, no-store, max-age=0` across all 16 direct routes + the 2 canonical
 *      targets (`pages/api/commander/home-games/groups/[id]/posts.js` and
 *      `pages/api/commander/tournaments/[[...path]].js`) while preserving pure re-export identity
 *      on their 2 alias routes, and `document.hidden` + `visibilitychange` guards in
 *      `GameNightPowerPack.jsx` & `PlayerPhase3Panel.jsx`.
 *   5. P11-17: Ink-safe `@media print` stylesheet in `src/styles/commander-futuristic.css`, zero
 *      `dangerouslySetInnerHTML` on `tax-center.js` and `history/index.js`, localized `>=44px`
 *      `print:hidden` `window.print()` buttons, and inline `sessionStorage`-debounced
 *      `routeChangeError` chunk skew recovery in `src/components/commander/CommanderPageShell.jsx`.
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
        navigator: customMocks.navigator || { onLine: true, clipboard: { writeText: async () => {} } },
        location: {
          origin: 'https://smarter.poker',
          pathname: '/hub/commander',
          search: '',
          assign: customMocks.onLocationAssign || (() => {}),
          reload: customMocks.onLocationReload || (() => {}),
        },
        localStorage: customMocks.localStorage || { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage: customMocks.sessionStorage || { getItem: () => null, setItem() {}, removeItem() {} },
        print: customMocks.onPrint || (() => {}),
      },
    document:
      customMocks.document
      || {
        visibilityState: 'visible',
        hidden: false,
        body: {},
        querySelector: () => null,
        addEventListener() {},
        removeEventListener() {},
      },
    navigator:
      customMocks.navigator
      || { onLine: true, clipboard: { writeText: async () => {} } },
    localStorage:
      customMocks.localStorage
      || { getItem: () => null, setItem() {}, removeItem() {} },
    MutationObserver:
      customMocks.MutationObserver
      || class MutationObserver {
        observe() {}
        disconnect() {}
      },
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
      if (spec === 'react-dom') {
        return { createPortal: (children) => children };
      }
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
      if (spec.endsWith('/SkeletonLoader')) {
        return { __esModule: true, default: () => React.createElement('div', { 'data-testid': 'skeleton' }) };
      }
      if (spec.endsWith('/SEOHead') || spec.endsWith('/CommanderDiscoverySeoHead')) {
        return { __esModule: true, default: () => null };
      }
      if (spec.endsWith('/UniversalHeader')) {
        return { __esModule: true, default: () => React.createElement('div', { 'data-testid': 'universal-header' }) };
      }
      if (spec.endsWith('/headerHelp')) {
        return { SD_HEADER_HELP_ICON: '/images/smarterdesign/help.webp' };
      }
      if (spec.includes('optimizedSrcSet')) {
        return { optimizedSrcSet: (s) => s };
      }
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
      if (
        spec.endsWith('/PostSessionGtoFlywheelCard')
        || spec.endsWith('/TournamentLiveMediaCard')
        || spec.endsWith('/CalendarSubscribeButton')
        || spec.endsWith('/TournamentCheckInCard')
        || spec.endsWith('/TournamentStoryCard')
        || spec.includes('InSeatServiceAndTransferPanel')
        || spec.endsWith('/PlayerSeatPreferencesCard')
        || spec.endsWith('/VerifiedCommanderSeal')
        || spec.endsWith('/LeagueTrophyCase')
      ) {
        return { __esModule: true, default: () => null };
      }
      if (spec.endsWith('/useTournamentRealtime')) {
        return { __esModule: true, default: () => {} };
      }
      if (spec.endsWith('/pageOverlayStore')) {
        return { openPageOverlay: () => {} };
      }
      if (spec.includes('serviceRequestFormat')) {
        return {
          formatServiceRequestDetails: () => '',
          buildServiceRequestPayload: () => ({}),
        };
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

// ── 0. Route & Webpack Heap Budget Law (`+0` New Pages, `+0` New Modules) ─────

test('Route & Webpack Heap Budget Law: Phase 11 adds +0 files under pages/, +0 .js/.jsx modules under src/, and leaves pages/_app.js untouched', () => {
  const resolveBaseRef = () => {
    for (const candidate of ['origin/main', 'HEAD~1']) {
      try {
        execFileSync('git', ['rev-parse', '--verify', candidate], {
          cwd: ROOT,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        return candidate;
      } catch {
        // Shallow GitHub Actions checkout may not carry origin/main or HEAD~1.
      }
    }
    return null;
  };
  const baseRef = resolveBaseRef();

  const untrackedPages = execFileSync('git', ['ls-files', '--others', '--exclude-standard', 'pages/'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const diffPagesAdded = baseRef
    ? execFileSync('git', ['diff', '--name-only', '--diff-filter=A', baseRef, '--', 'pages/'], {
        cwd: ROOT,
        encoding: 'utf8',
      })
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
    : [];
  assert.deepEqual(
    [...diffPagesAdded, ...untrackedPages],
    [],
    'ZERO (+0) new files allowed under pages/'
  );

  const untrackedSrc = execFileSync('git', ['ls-files', '--others', '--exclude-standard', 'src/'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /\.(?:js|jsx|mjs|ts|tsx)$/.test(l));
  const diffSrcAdded = baseRef
    ? execFileSync('git', ['diff', '--name-only', '--diff-filter=A', baseRef, '--', 'src/'], {
        cwd: ROOT,
        encoding: 'utf8',
      })
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /\.(?:js|jsx|mjs|ts|tsx)$/.test(l))
    : [];
  assert.deepEqual(
    [...diffSrcAdded, ...untrackedSrc],
    [],
    'ZERO (+0) new .js/.jsx modules allowed under src/ (4,096 MB webpack server heap budget)'
  );

  for (const forbiddenRel of [
    'src/lib/commander/versionSkew.js',
    'src/components/commander/player/PlayerReceiptWalletAndVerifierCard.jsx',
    'src/components/commander/player/TournamentSatisfactionPulseCard.jsx',
    'src/components/commander/player/PlayerTableConciergeCard.jsx',
    'src/components/commander/player/LinkedClubAccountsAndPrefsCard.jsx',
  ]) {
    assert.equal(
      fs.existsSync(path.join(ROOT, forbiddenRel)),
      false,
      `${forbiddenRel} must remain inlined, not a standalone module`
    );
  }

  const appSrc = read('pages/_app.js');
  assert.doesNotMatch(appSrc, /versionSkew|RouteChunkSkewBridge|recoverCommanderRouteChunkError/);
  if (baseRef === 'origin/main') {
    const appDiff = execFileSync('git', ['diff', 'origin/main', '--', 'pages/_app.js'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
    assert.equal(appDiff, '', 'pages/_app.js must remain 100% identical to origin/main');
  }
});

// ── 1. P11-13: 3-Repo Vendor Sync, 1-Line Shims & 24 Phase 11 5-Locale Keys ──

test('P11-13: vendor/commander-shared@0.1.14 sync, 1-line pure src/ shims, and 5-locale parity across all 24 Phase 11 keys', () => {
  const pkg = JSON.parse(read('vendor/commander-shared/package.json'));
  assert.equal(pkg.name, '@smarter-poker/commander-shared');
  assert.equal(pkg.version, '0.1.14');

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
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src/lib/commander/versionSkew.js')),
    false,
    'src/lib/commander/versionSkew.js must not exist as an extra module'
  );
  assert.equal(
    fs.existsSync(path.join(ROOT, 'vendor/commander-shared/src/lib/commander/versionSkew.js')),
    false,
    'vendor/commander-shared/src/lib/commander/versionSkew.js must not exist as an extra module'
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
  assert.match(tPlayer('receipt_verify_placeholder', 'es'), /\(Ej\.\s*RCP-2026-0001\)/);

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

// ── 3. P11-15: 4 Inline Cobalt 5-Locale Player Sections (+0 Dynamic Splits) ──

test('P11-15a: All 4 player sections render inline inside their 6 host pages with Cobalt palette, zero dashes, 44px touch targets, minmax clamping, and +0 new dynamic chunk splits', () => {
  const DELETED_SEPARATE_CARDS = [
    'src/components/commander/player/PlayerReceiptWalletAndVerifierCard.jsx',
    'src/components/commander/player/TournamentSatisfactionPulseCard.jsx',
    'src/components/commander/player/PlayerTableConciergeCard.jsx',
    'src/components/commander/player/LinkedClubAccountsAndPrefsCard.jsx',
  ];
  for (const rel of DELETED_SEPARATE_CARDS) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `${rel} must be inlined rather than a separate module`);
  }

  const INLINE_MOUNTS = [
    ['pages/hub/commander/history/index.js', 'SignedReceiptsWalletSection', 'player-receipt-wallet-card'],
    ['pages/hub/commander/tournament-hub.js', 'TournamentSatisfactionPulseSection', 'tournament-satisfaction-pulse-card'],
    ['pages/hub/commander/tournament/[id]/my-status.js', 'TournamentSatisfactionPulseSection', 'tournament-satisfaction-pulse-card'],
    ['pages/hub/commander/services/index.js', 'InSeatTableConciergeSection', 'player-table-concierge-card'],
    ['pages/hub/commander/profile/index.js', 'LinkedClubsAndPromoPrefsSection', 'linked-club-accounts-prefs-card'],
    ['pages/hub/commander/profile/settings.js', 'LinkedClubsAndPromoPrefsSection', 'linked-club-accounts-prefs-card'],
  ];

  for (const [pageRel, fnName, testId] of INLINE_MOUNTS) {
    transpileCommonJs(pageRel);
    const src = read(pageRel);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${pageRel} must contain zero en/em-dashes`);
    assert.match(src, new RegExp(`export function ${fnName}\\b`), `${pageRel} must define inline ${fnName}`);
    assert.match(src, new RegExp(`<${fnName}\\b`), `${pageRel} must render <${fnName}>`);
    assert.match(src, new RegExp(`data-testid="${testId}"`), `${pageRel} must expose ${testId}`);
    assert.match(src, /#1054AE/i, `${pageRel} must use #SMARTERDESIGN Cobalt #1054AE`);
    assert.match(src, /min-h-\[44px\]/, `${pageRel} must enforce >=44px touch targets`);
    assert.match(src, /minmax\(min\(100%,\s*\d+px\),\s*1fr\)/, `${pageRel} must clamp grids for 320px viewports`);
    assert.match(src, /AbortController/, `${pageRel} must clean up requests with AbortController`);
    assert.match(src, /submittingRef\.current/, `${pageRel} must guard mutations synchronously with submittingRef`);
    assert.match(src, /\bgetFreshAccessToken\b/, `${pageRel} must use getFreshAccessToken`);
    assert.match(src, /\busePlayerLocale\b/, `${pageRel} must localize via usePlayerLocale`);
    if (pageRel !== 'pages/hub/commander/history/index.js') {
      assert.doesNotMatch(src, /from 'next\/dynamic'/, `${pageRel} must have zero next/dynamic chunk splits`);
    }
  }

  // tax-center.js must have zero new imports (no next/dynamic, no playerLocaleCatalog)
  const taxSrc = read('pages/hub/commander/tax-center.js');
  assert.doesNotMatch(taxSrc, /from 'next\/dynamic'/, 'tax-center.js must not import next/dynamic');
  assert.doesNotMatch(taxSrc, /playerLocaleCatalog/, 'tax-center.js must not import playerLocaleCatalog');
});

test('P11-15b: Behavioral execution of all 4 inline player sections across 5 locales + API contracts + double-tap protection', async (t) => {
  // 1. SignedReceiptsWalletSection in history/index.js (Spanish 'es')
  const receiptCalls = [];
  const historyMod = evalTranspiledModule(
    'pages/hub/commander/history/index.js',
    {
      localeRef: { current: 'es' },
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
      React.createElement(historyMod.SignedReceiptsWalletSection, {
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

  // 2. TournamentSatisfactionPulseSection in tournament-hub.js (Vietnamese 'vi')
  const pulsePosts = [];
  const pulseHostMod = evalTranspiledModule(
    'pages/hub/commander/tournament-hub.js',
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
      React.createElement(pulseHostMod.TournamentSatisfactionPulseSection, { tournamentId: 'trn-uuid-99' })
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

  // 3. InSeatTableConciergeSection in services/index.js (Chinese 'zh')
  const conciergeCalls = [];
  const servicesHostMod = evalTranspiledModule(
    'pages/hub/commander/services/index.js',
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
      React.createElement(servicesHostMod.InSeatTableConciergeSection, {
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

  // 4. LinkedClubsAndPromoPrefsSection in profile/settings.js (Korean 'ko')
  const prefPuts = [];
  const settingsHostMod = evalTranspiledModule(
    'pages/hub/commander/profile/settings.js',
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
    lTree = renderer.create(React.createElement(settingsHostMod.LinkedClubsAndPromoPrefsSection));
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
    '../../../src/lib/home-games/playerBlocks.server.mjs': { playersBlocked: async () => false },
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

test('P11-16c: All 18 World Hub Commander/Home-Games API routes enforce Cache-Control: private, no-store, max-age=0 while preserving pure re-export identity on the 2 alias routes', () => {
  const CANONICAL_ROUTES_18 = [
    'pages/api/commander/tournaments/[[...path]].js',
    'pages/api/commander/home-games/groups/[id]/posts.js',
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
  assert.equal(CANONICAL_ROUTES_18.length, 18);

  for (const rel of CANONICAL_ROUTES_18) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.match(
      src,
      /res\.setHeader\(\s*['"]Cache-Control['"]\s*,\s*['"]private,\s*no-store,\s*max-age=0['"]\s*\)/,
      `${rel} must set Cache-Control: private, no-store, max-age=0`
    );
  }

  // Verify the 2 alias routes remain pure re-exports so alias.default === canonical.default
  assert.match(
    read('pages/api/home-games/groups/[id]/posts.js'),
    /export\s*\{\s*default\s*\}\s*from\s*['"]\.\.\/\.\.\/\.\.\/commander\/home-games\/groups\/\[id\]\/posts['"]/
  );
  assert.match(
    read('pages/api/commander-tournaments/[[...path]].js'),
    /export\s*\{\s*default\s*\}\s*from\s*['"]\.\.\/commander\/tournaments\/\[\[\.\.\.path\]\]['"]/
  );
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

// ── 5. P11-17: Ink-Safe @media print Stylesheet & Inline routeChangeError Skew Recovery

test('P11-17a: commander-futuristic.css defines ink-safe @media print rules and tax-center.js & history/index.js expose localized >=44px print:hidden window.print() buttons with zero dangerouslySetInnerHTML', async (t) => {
  const css = read('src/styles/commander-futuristic.css');
  assert.match(css, /@media print\s*\{/, 'commander-futuristic.css must define @media print stylesheet');
  const printBlock = css.slice(css.lastIndexOf('@media print'));
  assert.match(printBlock, /#FFFFFF/i, 'print CSS must force #FFFFFF background');
  assert.match(printBlock, /#000000/i, 'print CSS must force #000000 text');
  assert.match(printBlock, /#999999/i, 'print CSS must force #999999 borders');
  assert.match(printBlock, /max-height:\s*none\s*!important/, 'print CSS must unclip scroll containers');
  assert.match(printBlock, /overflow:\s*visible\s*!important/, 'print CSS must set overflow: visible');
  assert.match(printBlock, /break-inside:\s*avoid/, 'print CSS must avoid mid-row page splits');

  for (const [rel, localeKey, testId] of [
    ['pages/hub/commander/tax-center.js', 'print_cpa_statement', 'print-cpa-statement-btn'],
    ['pages/hub/commander/history/index.js', 'print_session_ledger', 'print-session-ledger-btn'],
  ]) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.doesNotMatch(src, /dangerouslySetInnerHTML/, `${rel} must never use dangerouslySetInnerHTML`);
    assert.doesNotMatch(src, /<style\b/, `${rel} must have zero inline <style> tags`);
    assert.match(src, new RegExp(`tr\\('${localeKey}',`), `${rel} must localize print button with ${localeKey}`);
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

test('P11-17b: CommanderPageShell.jsx wires inline routeChangeError chunk skew recovery to router.events & /api/health with 60s sessionStorage cooldown', async (t) => {
  const shellSrc = read('src/components/commander/CommanderPageShell.jsx');
  assert.match(shellSrc, /routeChangeError/, 'CommanderPageShell.jsx must subscribe to routeChangeError');
  assert.match(shellSrc, /commander_skew_reload_at/, 'CommanderPageShell.jsx must debounce via commander_skew_reload_at');
  assert.match(shellSrc, /\/api\/health/, 'CommanderPageShell.jsx must probe /api/health');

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

  const shellMod = evalTranspiledModule('src/components/commander/CommanderPageShell.jsx', {
    routerEvents,
    sessionStorage,
    onLocationAssign: (u) => assignedUrls.push(u),
    onLocationReload: () => { reloads += 1; },
    fetch: async (url, init) => {
      healthProbes.push({ url, cache: init?.cache });
      return { ok: true, status: 200 };
    },
  });

  let sTree;
  await renderer.act(async () => {
    sTree = renderer.create(
      React.createElement(shellMod.default, null, React.createElement('div', null, 'Child'))
    );
  });

  assert.equal(routeHandlers.has('routeChangeError'), true, 'Mounted shell must attach routeChangeError listener');

  // 1. Cancelled route navigation -> ignored
  const cancelledHandled = await shellMod.recoverCommanderRouteChunkError(
    { name: 'ChunkLoadError', message: 'Loading chunk 9 failed', cancelled: true },
    '/hub/commander/tax-center'
  );
  assert.equal(cancelledHandled, false);
  assert.equal(healthProbes.length, 0);
  assert.equal(assignedUrls.length, 0);

  // 2. Real ChunkLoadError -> probes /api/health (no-store) and navigates to target URL once
  const firstHandled = await shellMod.recoverCommanderRouteChunkError(
    new Error('ChunkLoadError: Loading chunk 42 failed'),
    '/hub/commander/tax-center'
  );
  assert.equal(firstHandled, true);
  assert.equal(healthProbes.length, 1);
  assert.deepEqual(healthProbes[0], { url: '/api/health', cache: 'no-store' });
  assert.deepEqual(assignedUrls, ['/hub/commander/tax-center']);
  assert.equal(reloads, 0);

  // 3. Duplicate ChunkLoadError within 60s cooldown -> blocked via sessionStorage
  const duplicateHandled = await shellMod.recoverCommanderRouteChunkError(
    new Error('Loading CSS chunk styles-99 failed'),
    '/hub/commander/history'
  );
  assert.equal(duplicateHandled, false);
  assert.equal(assignedUrls.length, 1, '60-second sessionStorage cooldown must block reload loop');

  await renderer.act(async () => {
    sTree.unmount();
  });
  assert.equal(routeHandlers.has('routeChangeError'), false, 'Unmount must detach routeChangeError listener');
});
