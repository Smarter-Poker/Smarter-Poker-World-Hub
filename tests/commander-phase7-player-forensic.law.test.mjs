/**
 * PERMANENT REGRESSION LAW SUITE - Phase 7 Lane D World Hub Player Forensic Hardening
 * (`P7-18` .. `P7-21` + `P7-26`)
 *
 * Covers:
 *   1. Route Budget & Config Laws (`+0` new `pages/` files, `next.config.js` redirects for
 *      `/hub/commander/lobby/:venueId`, `/hub/commander/venue/:id/lobby`, and
 *      `/hub/commander/tournament/:id`, plus `vercel.json` cache header for
 *      `/api/commander/public/calendar-feed`).
 *   2. P7-18 [P0 Tax Center]: `normalizePromo1099MiscYtd` deduplicates paired `*_cents` + `*_usd`
 *      keys without 100x cents-as-USD inflation, strips `"Cents"`/`"Usd"` label suffixes, filters
 *      `amount_usd <= 0` categories so `$0.00` YTD renders the empty state, and `normalizeTaxStatement`
 *      preserves signed `certified_net_cents` untouched when supplemental `extraSessions` are present.
 *   3. P7-19 [P0/P1 Hand History]: `CardDisplay` (`[handId].js` & `index.js`) and `ActionLine` guard
 *      malformed inputs without crashing, and `"Analyze With GodMode"` renders structured
 *      `{ overall_grade, game_summary, street_breakdown, key_takeaways, ev_leak_warning }` payloads.
 *   4. P7-20 [P1 Cross-App Player Contracts]:
 *      - `GameStarterInterestPoolsCard.jsx`: `create_pool` & `commit` actions + `locked_count` & `my_commitment.status`.
 *      - `commander-express-register.js`, `venues/[id].js`, `clubs/[slug].js`: `'registration'`, `'scheduled'`,
 *        `'paused'`, `'registering'`, `'running'` (requiring `late_reg_open !== false` when `'running'`/`'paused'`).
 *      - `squads/[id].js`: `"Accept Invitation"` (`POST /join`) & `"Decline"` (`POST /decline`) for pending/invited viewers.
 *      - `InSeatServiceAndTransferPanel.jsx`: polls `/api/commander/services/my?venue_id=...` instead of staff `/services`.
 *      - `FreerollQualificationCard.jsx`: maps `qualification_threshold`, `points_threshold`, `qualification_type`,
 *        `progress_percent`, `scheduled_date`, and `venue_name`.
 *   5. P7-21 [P1/P2 Tournament Hub, QR Posters, ExpressDoorPassModal, 5-Locale Parity & WCAG `<main>` / `>= 44px`]:
 *      - `tournament-hub.js` queryless `!id` stops spinner and links to `/hub/commander/tournaments`.
 *      - `club-commander/qr-posters.js` renders `<ScannableQrSvg value="https://smarter.poker/hub/commander" />`,
 *        lowercase `smarter.poker/hub/commander`, and `minmax(min(100%, 260px), 1fr)`.
 *      - `ExpressDoorPassModal.jsx` resets state on `cleanVenueId` change, displays errors outside `<form>`,
 *        supports `Escape` + backdrop dismissal, and uses `w-[216px] h-[216px]`.
 *      - Complete 5-locale (`EN`/`ES`/`VI`/`ZH`/`KO`) parity across Phase 5 & 6 keys, `usePlayerLocale()` wiring,
 *        and sticky-Spanish fix in `leagues/[id].js`.
 *      - Semantic `<main>` landmarks and `min-h-[44px] min-w-[44px]` touch targets + `aria-label`s.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as playerApiContracts from '../vendor/commander-shared/src/lib/commander/playerApiContracts.js';
import {
  SUPPORTED_PLAYER_LOCALES,
  tPlayer,
  getPlayerLocaleCatalog,
} from '../vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js';
import * as expressPayQrModule from '../src/lib/commander/expressPayQr.js';
import * as squadHelpers from '../src/lib/commander/squadHelpers.mjs';
import * as inSeatPresenceClient from '../src/lib/commander/inSeatPresenceClient.js';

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
    window: customMocks.window || { location: { origin: 'https://smarter.poker', pathname: '/hub/commander', search: '' } },
    document: customMocks.document || { visibilityState: 'visible', hidden: false, addEventListener() {}, removeEventListener() {} },
    navigator: customMocks.navigator || { onLine: true, clipboard: { writeText: async () => {} } },
    process: customMocks.process || process,
    AbortController,
    AbortSignal,
    URLSearchParams,
    URL,
    Blob,
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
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
      if (spec.includes('squadHelpers')) return squadHelpers;
      if (spec.includes('inSeatPresenceClient')) return inSeatPresenceClient;
      if (spec.includes('expressPayQr')) return expressPayQrModule;
      if (spec.endsWith('/SEOHead')) return { __esModule: true, default: () => null };
      if (spec.includes('CommanderDiscoverySeoHead')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/UniversalHeader')) return { __esModule: true, default: () => null };
      if (/\/(?:ClubCommanderSeoFooterKit|CommanderDemo(?:Callout|Form)|CommanderRoomQuotes|ClubCommanderLiveDemoClient)$/.test(spec)) return { __esModule: true, default: () => null };
      if (spec.endsWith('/TournamentLiveMediaCard')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/CalendarSubscribeButton')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/PostSessionGtoFlywheelCard')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/CommanderPageShell')) {
        return {
          __esModule: true,
          default: ({ children }) => React.createElement('div', null, children),
          commanderPageLayout: (p) => p,
        };
      }
      if (spec.endsWith('/PlayerLocaleSwitcher')) {
        return {
          __esModule: true,
          default: () => React.createElement('div', { 'data-testid': 'player-locale-switcher' }),
        };
      }
      if (spec.endsWith('/usePlayerLocale')) {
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
          getAccessToken: customMocks.getAccessToken || (() => 'jwt-phase7-player'),
          getFreshAccessToken: customMocks.getFreshAccessToken || (async () => 'jwt-phase7-player'),
        };
      }
      if (spec.endsWith('/usePrefersReducedMotion')) {
        return { usePrefersReducedMotion: () => false };
      }
      if (spec.endsWith('/mysteryBountyClientHelpers')) {
        return {
          isMysteryBountyTournament: () => false,
          normalizeMysteryBountyReveals: () => [],
        };
      }
      if (spec.endsWith('/useTrainingBus')) return { __esModule: true, default: () => {} };
      if (spec.endsWith('/usePersistedFilters')) {
        return {
          usePersistedFilters: (_k, init) => ({ filters: init, setFilter: () => {} }),
        };
      }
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
      return require(spec);
    },
  });
  return mod.exports;
}

function loadNextConfig() {
  const origLoad = Module._load;
  Module._load = function patched(request, ...rest) {
    if (request === '@ducanh2912/next-pwa') return { default: () => (cfg) => cfg };
    if (request === 'botid/next/config') return { withBotId: (cfg) => cfg };
    return origLoad.call(this, request, ...rest);
  };
  try {
    return require('../next.config.js');
  } finally {
    Module._load = origLoad;
  }
}

// ── 0. Route Ceiling, Legacy Redirects & Calendar Cache Header ───────────────

test('P7-21 & Route Budget: +0 new pages/ files, legacy Commander redirects resolve accurately, and vercel.json caches /api/commander/public/calendar-feed', async () => {
  const statusPages = execFileSync('git', ['status', '--porcelain', 'pages/'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const newPageFiles = statusPages
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('?? ') || line.startsWith('A '));
  assert.deepEqual(
    newPageFiles,
    [],
    `ZERO (+0) new files permitted under pages/, found: ${newPageFiles.join(', ')}`
  );

  // Verify vercel.json valid JSON & specific calendar-feed Cache-Control after /api/(.*)
  const vercelCfg = JSON.parse(read('vercel.json'));
  const wildcardIdx = vercelCfg.headers.findIndex((h) => h.source === '/api/(.*)');
  const calIdx = vercelCfg.headers.findIndex(
    (h) => h.source === '/api/commander/public/calendar-feed'
  );
  assert.ok(wildcardIdx >= 0, 'vercel.json must contain /api/(.*) header baseline');
  assert.ok(
    calIdx > wildcardIdx,
    '/api/commander/public/calendar-feed must appear after /api/(.*) so Vercel applies public 300s cache'
  );
  const calCacheHeader = vercelCfg.headers[calIdx].headers.find(
    (hdr) => hdr.key.toLowerCase() === 'cache-control'
  );
  assert.equal(calCacheHeader?.value, 'public, max-age=300, s-maxage=300');

  // Verify next.config.js legacy redirects
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const redirects = await loadNextConfig().redirects();
  const expectedRedirects = [
    ['/hub/commander/lobby/:venueId', '/hub/commander/venues/:venueId'],
    ['/hub/commander/venue/:id/lobby', '/hub/commander/venues/:id'],
    ['/hub/commander/tournament/:id', '/hub/commander/tournament-hub?id=:id'],
  ];
  for (const [source, destination] of expectedRedirects) {
    const rule = redirects.find((r) => r.source === source);
    assert.ok(rule, `Missing redirect for ${source}`);
    assert.equal(rule.destination, destination);
  }

  const tournRedirectRe = pathToRegexp('/hub/commander/tournament/:id');
  assert.equal(tournRedirectRe.test('/hub/commander/tournament/trn-42'), true);
  assert.equal(
    tournRedirectRe.test('/hub/commander/tournament/trn-42/clock'),
    false,
    '/hub/commander/tournament/:id redirect must never shadow /clock, /my-status, or /register'
  );
});

// ── 1. P7-18: Tax Center 1099-MISC 100x Cents Bug & Certified VER-TAX-* Net ──

test('P7-18: normalizePromo1099MiscYtd deduplicates paired *_cents/*_usd keys without 100x inflation, strips unit suffixes, and hides $0.00 categories', () => {
  const taxMod = evalTranspiledModule('pages/hub/commander/tax-center.js');

  // Paired *_cents and *_usd breakdown from promo1099MiscAggregator
  const activePromo = taxMod.normalizePromo1099MiscYtd(
    {
      year: 2026,
      total_cents: 47500,
      total_usd: 475,
      threshold_usd: 600,
      tin_on_file: false,
      breakdown: {
        high_hand_cents: 30000,
        high_hand_usd: 300,
        splash_pot_cents: 17500,
        splash_pot_usd: 175,
        bad_beat_cents: 0,
        bad_beat_usd: 0,
        hot_seat_cents: 0,
        hot_seat_usd: 0,
        drawing_cents: 0,
        drawing_usd: 0,
        mystery_draw_cents: 0,
        mystery_draw_usd: 0,
        freeroll_cents: 0,
        freeroll_usd: 0,
        other_promo_cents: 0,
        other_promo_usd: 0,
      },
    },
    2026
  );

  assert.equal(activePromo.total_usd, 475);
  assert.equal(
    activePromo.breakdown.length,
    2,
    'Paired *_cents/*_usd keys must deduplicate to canonical categories and filter out $0.00 rows'
  );
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        activePromo.breakdown.map((b) => ({ id: b.id, label: b.label, amount_usd: b.amount_usd }))
      )
    ),
    [
      { id: 'high_hand', label: 'High Hand', amount_usd: 300 },
      { id: 'splash_pot', label: 'Splash Pot', amount_usd: 175 },
    ]
  );
  for (const cat of activePromo.breakdown) {
    assert.doesNotMatch(cat.label, /\b(?:Cents|Usd)\b/i);
  }

  // $0.00 YTD across all 16 paired keys -> 0 breakdown cards (renders clean empty state)
  const zeroPromo = taxMod.normalizePromo1099MiscYtd(
    {
      year: 2026,
      total_cents: 0,
      total_usd: 0,
      threshold_usd: 600,
      breakdown: {
        high_hand_cents: 0,
        high_hand_usd: 0,
        splash_pot_cents: 0,
        splash_pot_usd: 0,
        bad_beat_cents: 0,
        bad_beat_usd: 0,
        hot_seat_cents: 0,
        hot_seat_usd: 0,
        drawing_cents: 0,
        drawing_usd: 0,
        mystery_draw_cents: 0,
        mystery_draw_usd: 0,
        freeroll_cents: 0,
        freeroll_usd: 0,
        other_promo_cents: 0,
        other_promo_usd: 0,
      },
    },
    2026
  );
  assert.equal(zeroPromo.breakdown.length, 0);
});

test('P7-18: normalizeTaxStatement & PlayerTaxCenterPage preserve signed certified_net_cents when supplemental extraSessions load so VER-TAX-* verifies authentic: true', async (t) => {
  const verifyUrls = [];
  const signedNetCents = 345000; // $3,450.00 signed by server
  const playerId = '11111111-2222-4333-8444-555555555555';
  const verCode = 'VER-TAX-2026-CERT3450';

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

  const taxMod = evalTranspiledModule('pages/hub/commander/tax-center.js', {
    useSWR: mockUseSWR,
    fetch: async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('verify_code=')) {
        verifyUrls.push(urlStr);
        const parsed = new URL(urlStr, 'https://smarter.poker');
        const netSent = Number(parsed.searchParams.get('net_cents'));
        const codeSent = parsed.searchParams.get('verify_code');
        const isAuthentic = codeSent === verCode && netSent === signedNetCents;
        return Response.json({
          success: true,
          data: {
            authentic: isAuthentic,
            message: isAuthentic
              ? 'Authentic Tamper-Evident HMAC CPA Statement Verified'
              : 'Signature Mismatch',
          },
        });
      }
      if (urlStr.includes('/api/commander/sessions')) {
        // Supplemental carded session that previously corrupted certified net_cents!
        return Response.json({
          success: true,
          data: {
            sessions: [
              {
                id: 'supp-sess-1',
                venue_id: 1828,
                venue_name: 'The Lodge Card Club',
                session_date: `${new Date().getFullYear()}-06-15T20:00:00Z`,
                game_type: 'NLH',
                stakes: '2/5',
                buyin_amount: 1000,
                cashout_amount: 1950,
                member_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
              },
            ],
          },
        });
      }
      return Response.json({
        success: true,
        data: {
          year: new Date().getFullYear(),
          player_id: playerId,
          verification_code: verCode,
          totals: {
            cash_buyin_cents: 500000,
            cash_out_cents: 720000,
            tournament_buyin_cents: 100000,
            tournament_payout_cents: 225000,
            net_cents: signedNetCents,
          },
        },
      });
    },
  });

  // Direct unit check
  const stmt = taxMod.normalizeTaxStatement(
    {
      data: {
        year: 2026,
        player_id: playerId,
        verification_code: verCode,
        totals: { net_cents: signedNetCents },
      },
    },
    2026,
    [
      {
        id: 'extra-1',
        session_date: '2026-07-01T18:00:00Z',
        buyin_amount: 500,
        cashout_amount: 1400,
        member_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      },
    ]
  );
  assert.equal(stmt.tracked_cash_sessions.length, 1);
  assert.equal(stmt.certified_net_cents, signedNetCents);
  assert.equal(stmt.net_cents, signedNetCents);
  assert.equal(stmt.totals.net_cents, signedNetCents);
  assert.equal(stmt.net_win_loss, 3450);
  const searchParams = taxMod.buildTaxVerifySearchParams({
    year: 2026,
    code: verCode,
    statement: stmt,
  });
  assert.equal(searchParams.get('net_cents'), String(signedNetCents));

  // Full mounted UI flow: extraSessions present + clicking Verify Code verifies authentic: true
  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(taxMod.default));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  assert.equal(
    nodeText(tree.root.findByProps({ 'data-testid': 'tax-statement-net-win-loss' })),
    '+$3,450.00'
  );

  const input = tree.root.findByProps({ 'aria-label': 'Enter Statement Verification Code' });
  await renderer.act(async () => {
    input.props.onChange({ target: { value: verCode } });
  });
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'verify-tax-code-form' }).props.onSubmit({
      preventDefault: () => {},
    });
  });

  assert.equal(verifyUrls.length, 1);
  assert.match(verifyUrls[0], /net_cents=345000/);
  assert.match(
    nodeText(tree.root.findByProps({ 'data-testid': 'verify-tax-code-result' })),
    /Authentic Tamper-Evident HMAC CPA Statement Verified/
  );
});

// ── 2. P7-19: Hand History Crash Guards & Structured GodMode Analysis ────────

test('P7-19: CardDisplay & ActionLine guard malformed payloads, and HandDetailPage renders structured GodMode analysis without throwing Analysis Unavailable', async (t) => {
  const detailMod = evalTranspiledModule('pages/hub/commander/hand-history/[handId].js', {
    router: {
      query: { handId: 'hand-777' },
      asPath: '/hub/commander/hand-history/hand-777',
      isReady: true,
      push: async () => true,
      back: () => {},
    },
    fetch: async (url, init) => {
      if (String(url).endsWith('/analyze') && init?.method === 'POST') {
        return Response.json({
          success: true,
          data: {
            overall_grade: 'A-',
            game_summary: 'Well-timed double barrel on dynamic turn card.',
            street_breakdown: [
              { street: 'preflop', grade: 'A', analysis: 'Standard 3-bet squeeze from button.' },
              { street: 'flop', grade: 'A-', analysis: '1/3 pot range continuation bet.' },
            ],
            key_takeaways: [
              'Preserve nut advantage on paired turn boards',
              'Size up river value vs capped calling ranges',
            ],
            ev_leak_warning: 'Avoid flatting dominated broadways out of position vs UTG.',
          },
        });
      }
      return Response.json({
        success: true,
        data: {
          hand: {
            id: 'hand-777',
            hand_number: 88,
            venue_name: 'The Lodge Card Club',
            game_type: '2/5 NLH',
            profit: 640,
            pot_size: 1280,
            player_seat: 4,
            player_cards: ['As', 'Ks'],
            board: ['Qs', 'Jd', '4s', '2h', 'Ts'],
            rfid_captured: true,
            embargo_cleared: true,
            has_showdown_cards: true,
            showdown_cards: [{ seat: 2, cards: 'not-an-array' }],
            actions_by_street: {
              preflop: [
                { seat: 2, type: 'RAISE', amount: 20 },
                { seat: 4, amount: 75 },
              ],
            },
            created_at: '2026-12-28T18:00:00Z',
          },
        },
      });
    },
  });

  const listMod = evalTranspiledModule('pages/hub/commander/hand-history/index.js');

  // Direct guard assertions on non-array cards & missing action.action
  for (const invalidCards of [null, undefined, [], 'AsKs', 42, { length: 2 }]) {
    assert.equal(detailMod.CardDisplay({ cards: invalidCards }), null);
    assert.equal(listMod.CardDisplay({ cards: invalidCards }), null);
  }
  assert.equal(detailMod.ActionLine({ action: null, isLast: true }), null);

  let actionTree;
  await renderer.act(async () => {
    actionTree = renderer.create(
      React.createElement(detailMod.ActionLine, {
        action: { seat: 5, type: 'BET', amount: 150 },
        isLast: true,
      })
    );
  });
  assert.match(nodeText(actionTree.root), /BET/);
  await renderer.act(async () => { actionTree.unmount(); });

  // Full HandDetailPage mount + click Analyze With GodMode
  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(detailMod.default));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Locale switcher mounted on [handId].js
  assert.ok(tree.root.findByProps({ 'data-testid': 'player-locale-switcher' }));

  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'analyze-with-godmode-btn' }).props.onClick();
  });

  const panel = tree.root.findByProps({ 'data-testid': 'hand-godmode-analysis-panel' });
  const panelText = nodeText(panel);
  assert.doesNotMatch(panelText, /Analysis Unavailable/);
  assert.match(nodeText(tree.root.findByProps({ 'data-testid': 'hand-analysis-grade-badge' })), /Grade: A-/);
  assert.match(nodeText(tree.root.findByProps({ 'data-testid': 'hand-analysis-summary' })), /Well-timed double barrel/);
  assert.match(nodeText(tree.root.findByProps({ 'data-testid': 'hand-analysis-street-breakdown' })), /Preflop/);
  assert.match(nodeText(tree.root.findByProps({ 'data-testid': 'hand-analysis-key-takeaways' })), /Preserve nut advantage/);
  assert.match(nodeText(tree.root.findByProps({ 'data-testid': 'hand-analysis-ev-leak-warning' })), /Avoid flatting dominated broadways/);
});

// ── 3. P7-20: Cross-App Player Contracts ─────────────────────────────────────

test('P7-20a: GameStarterInterestPoolsCard sends create_pool and commit actions and derives locked_seats_count, is_committed, and is_seat_locked from my_commitment', async (t) => {
  const posts = [];
  const poolsMod = evalTranspiledModule(
    'src/components/commander/player/GameStarterInterestPoolsCard.jsx',
    {
      fetch: async (_url, init) => {
        if (init?.method === 'POST') {
          posts.push(JSON.parse(init.body));
          return Response.json({ success: true, data: { ok: true } });
        }
        return Response.json({
          success: true,
          data: {
            pools: [
              {
                id: 'pool-a',
                venue_id: 1828,
                game_type: 'PLO',
                stakes: '5/5',
                committed_count: 5,
                target_players: 8,
                locked_count: 3,
                status: 'forming',
                my_commitment: { status: 'interested' },
              },
              {
                id: 'pool-b',
                venue_id: 1828,
                game_type: 'NLH',
                stakes: '2/5',
                committed_count: 3,
                target_players: 8,
                status: 'forming',
                my_commitment: null,
              },
              {
                id: 'pool-c',
                venue_id: 1828,
                game_type: 'PLO5',
                stakes: '5/10',
                committed_count: 8,
                target_players: 8,
                locked_count: 6,
                status: 'launching',
                my_commitment: { status: 'seat_locked' },
              },
            ],
          },
        });
      },
    }
  );

  const normInterested = poolsMod.normalizeInterestPool({
    id: 'p1',
    locked_count: 4,
    my_commitment: { status: 'interested' },
  });
  assert.equal(normInterested.locked_seats_count, 4);
  assert.equal(normInterested.is_committed, true);
  assert.equal(normInterested.is_seat_locked, false);

  const normLocked = poolsMod.normalizeInterestPool({
    id: 'p2',
    locked_count: 7,
    my_commitment: { status: 'seat_locked' },
  });
  assert.equal(normLocked.locked_seats_count, 7);
  assert.equal(normLocked.is_committed, true);
  assert.equal(normLocked.is_seat_locked, true);

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(poolsMod.default, { venueId: 1828, venueName: 'Lodge' }));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // pool-a has my_commitment.status === 'interested' -> renders Withdraw button
  assert.ok(tree.root.findByProps({ 'data-testid': 'withdraw-interest-pool-btn-pool-a' }));
  // pool-c has my_commitment.status === 'seat_locked' -> renders Seat Locked badge
  assert.ok(tree.root.findByProps({ 'data-testid': 'seat-locked-badge-pool-c' }));

  // Join pool-b -> sends action: 'commit'
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'join-interest-pool-btn-pool-b' }).props.onClick();
  });
  assert.equal(posts[0].action, 'commit');
  assert.equal(posts[0].pool_id, 'pool-b');

  // Propose new pool -> sends action: 'create_pool'
  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'propose-interest-pool-toggle' }).props.onClick();
  });
  await renderer.act(async () => {
    await tree.root.findByProps({ 'data-testid': 'propose-interest-pool-form' }).props.onSubmit({
      preventDefault: () => {},
    });
  });
  assert.equal(posts[1].action, 'create_pool');
});

test('P7-20b: commander-express-register, venues/[id].js, and clubs/[slug].js accept registration/scheduled/paused/registering/running and gate running/paused on late_reg_open !== false', async () => {
  const tournamentById = new Map([
    ['11111111-1111-4111-8111-111111111101', { id: '11111111-1111-4111-8111-111111111101', venue_id: 1828, name: 'Pre-Reg Open', status: 'registration', buyin_amount: 150, buyin_fee: 30 }],
    ['11111111-1111-4111-8111-111111111102', { id: '11111111-1111-4111-8111-111111111102', venue_id: 1828, name: 'Scheduled Event', status: 'scheduled', buyin_amount: 150, buyin_fee: 30 }],
    ['11111111-1111-4111-8111-111111111103', { id: '11111111-1111-4111-8111-111111111103', venue_id: 1828, name: 'Paused Late Reg Open', status: 'paused', late_reg_open: true, buyin_amount: 150, buyin_fee: 30 }],
    ['11111111-1111-4111-8111-111111111104', { id: '11111111-1111-4111-8111-111111111104', venue_id: 1828, name: 'Running Late Reg Closed', status: 'running', late_reg_open: false, buyin_amount: 150, buyin_fee: 30 }],
    ['11111111-1111-4111-8111-111111111105', { id: '11111111-1111-4111-8111-111111111105', venue_id: 1828, name: 'Paused Late Reg Closed', status: 'paused', late_reg_open: false, buyin_amount: 150, buyin_fee: 30 }],
  ]);

  const fakeSupabase = {
    auth: {
      getUser: async () => ({
        data: { user: { id: '22222222-3333-4444-8555-666666666666' } },
        error: null,
      }),
    },
    from(tbl) {
      let eqId = null;
      const chain = {
        select: () => chain,
        eq: (col, val) => { if (col === 'id') eqId = val; return chain; },
        order: () => chain,
        limit: async () => ({ data: [], error: null }),
        insert: (row) => ({
          select: () => ({
            maybeSingle: async () => ({ data: row, error: null }),
          }),
        }),
        maybeSingle: async () => {
          if (tbl === 'commander_tournaments') return { data: tournamentById.get(eqId) || null, error: null };
          return { data: null, error: null };
        },
      };
      return chain;
    },
  };

  const expressMod = evalTranspiledModule('pages/api/commander-express-register.js', {
    '../../src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    '../../src/lib/supabaseServerClient.js': { createClient: () => fakeSupabase },
    '../../src/lib/server/serviceRoleKey.js': {
      requireServiceRoleKey: () => 'sb-key',
      sendServiceKeyMissing: () => false,
      serviceRoleKeyOrNull: () => null,
    },
    '../../src/lib/apiErrorHandler.js': { reportApiError: () => {} },
    '../../vendor/commander-shared/src/lib/commander/venueRealtimePulse.js': {
      emitServerVenuePulse: async () => ({ ok: true }),
    },
    process: {
      env: {
        NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test',
        SUPABASE_JWT_SECRET: 'express-phase7-test-secret',
      },
    },
  });

  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'registration' }), true);
  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'scheduled' }), true);
  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'registering' }), true);
  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'running', late_reg_open: true }), true);
  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'paused', late_reg_open: true }), true);
  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'running', late_reg_open: false }), false);
  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'paused', late_reg_open: false }), false);
  assert.equal(expressMod.isTournamentEligibleForExpressRegister({ status: 'completed' }), false);

  const invokePost = async (tid) => {
    const res = {
      statusCode: 200,
      headers: {},
      body: null,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; },
    };
    await expressMod.default(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-player-jwt-token' },
        body: { tournament_id: tid, entry_type: 'initial' },
      },
      res
    );
    return res;
  };

  for (const openId of [
    '11111111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111102',
    '11111111-1111-4111-8111-111111111103',
  ]) {
    const r = await invokePost(openId);
    assert.equal(r.statusCode, 201, `expected 201 for ${openId}`);
    assert.ok(r.body.data.express_qr_token.startsWith('EXPR1.'));
  }

  for (const closedLateRegId of [
    '11111111-1111-4111-8111-111111111104',
    '11111111-1111-4111-8111-111111111105',
  ]) {
    const r = await invokePost(closedLateRegId);
    assert.equal(r.statusCode, 409, `expected 409 when late_reg_open === false for ${closedLateRegId}`);
  }

  for (const rel of ['pages/hub/commander/venues/[id].js', 'pages/clubs/[slug].js']) {
    const src = read(rel);
    assert.match(src, /\['registration',\s*'scheduled',\s*'registering'\]/);
    assert.match(src, /late_reg_open !== false/);
    assert.match(src, /Express Cage Pre-Register/);
  }
});

test('P7-20c: SquadDetailPage renders >=44px Accept Invitation (POST /join) and Decline (POST /decline) controls for pending/invited viewers', async (t) => {
  const viewerId = '11111111-2222-4333-8444-555555555555';
  const squadCalls = [];
  let inviteState = 'invited';

  const squadMod = evalTranspiledModule('pages/hub/commander/squads/[id].js', {
    authUser: { id: viewerId },
    router: {
      query: { id: 'sq-42' },
      asPath: '/hub/commander/squads/sq-42',
      isReady: true,
      push: () => {},
    },
    fetch: async (url, init) => {
      squadCalls.push({ url: String(url), method: init?.method || 'GET' });
      if (String(url).endsWith('/join') && init?.method === 'POST') {
        inviteState = 'confirmed';
        return Response.json({ success: true });
      }
      if (String(url).endsWith('/decline') && init?.method === 'POST') {
        inviteState = 'declined';
        return Response.json({ success: true });
      }
      return Response.json({
        success: true,
        data: {
          squad: {
            id: 'sq-42',
            name: 'Friday PLO Crew',
            game_type: 'PLO',
            stakes: '2/5',
            status: 'forming',
            leader_id: 'leader-999',
            venue_name: 'The Lodge Card Club',
            members: [
              { player_id: 'leader-999', display_name: 'Leader', status: 'confirmed', is_leader: true },
              { player_id: viewerId, display_name: 'Invited Viewer', status: inviteState === 'invited' ? 'pending' : inviteState, member_status: inviteState },
            ],
          },
        },
      });
    },
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(squadMod.default));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const acceptBtn = tree.root.findByProps({ 'data-testid': 'accept-squad-invitation-btn' });
  const declineBtn = tree.root.findByProps({ 'data-testid': 'decline-squad-invitation-btn' });
  assert.match(acceptBtn.props.className, /min-h-\[44px\]/);
  assert.match(declineBtn.props.className, /min-h-\[44px\]/);

  // Test Decline -> POST /api/commander/squads/sq-42/decline
  inviteState = 'invited';
  await renderer.act(async () => {
    await declineBtn.props.onClick();
  });
  assert.ok(
    squadCalls.some((c) => c.method === 'POST' && c.url === '/api/commander/squads/sq-42/decline')
  );

  // Reset to invited, re-fetch, then test Accept -> POST /api/commander/squads/sq-42/join
  inviteState = 'invited';
  let tree2;
  await renderer.act(async () => {
    tree2 = renderer.create(React.createElement(squadMod.default));
    await new Promise((r) => setTimeout(r, 25));
  });
  t.after(() => renderer.act(() => tree2.unmount()));
  await renderer.act(async () => {
    await tree2.root.findByProps({ 'data-testid': 'accept-squad-invitation-btn' }).props.onClick();
  });
  assert.ok(
    squadCalls.some((c) => c.method === 'POST' && c.url === '/api/commander/squads/sq-42/join')
  );
});

test('P7-20d: InSeatServiceAndTransferPanel polls player-scoped /api/commander/services/my?venue_id=... instead of staff-only /api/commander/services', async (t) => {
  const fetchedUrls = [];
  const panelMod = evalTranspiledModule(
    'src/components/commander/player/InSeatServiceAndTransferPanel.jsx',
    {
      fetch: async (url) => {
        fetchedUrls.push(String(url));
        return Response.json({
          success: true,
          data: {
            requests: [
              { id: 'req-7', request_type: 'food', table_number: 4, seat_number: 2, status: 'in_progress', notes: '2x Espresso' },
            ],
            transfers: [],
          },
        });
      },
    }
  );

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(
      React.createElement(panelMod.default, {
        venueId: 1828,
        venueName: 'The Lodge Card Club',
        defaultTableNumber: 4,
      })
    );
  });
  t.after(() => renderer.act(() => tree.unmount()));

  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'toggle-in-seat-transfer-runner-btn' }).props.onClick();
    await new Promise((r) => setTimeout(r, 20));
  });

  assert.ok(
    fetchedUrls.some((u) => u.startsWith('/api/commander/services/my?venue_id=1828')),
    `expected /api/commander/services/my poll, saw: ${fetchedUrls.join(', ')}`
  );
  assert.equal(
    fetchedUrls.some((u) => /^\/api\/commander\/services\?/.test(u)),
    false,
    'must never call staff-only /api/commander/services?venue_id=...'
  );
});

test('P7-20e: FreerollQualificationCard maps qualification_threshold, points_threshold, qualification_type (tournament_points, high_hand, points), progress_percent, scheduled_date, and venue_name', async (t) => {
  const sample = {
    success: true,
    data: {
      freerolls: [
        {
          id: 'fr-tp',
          name: 'Championship Point Freeroll',
          venue: { name: 'Champions Club Houston' },
          qualification_type: 'tournament_points',
          tournament_points: 180,
          qualification_threshold: 300,
          progress_percent: 60,
          scheduled_date: '2026-12-31',
          prize_pool: 15000,
        },
        {
          id: 'fr-hh',
          name: 'High Hand Winner Freeroll',
          venue_name: 'Texas Card House Austin',
          qualification_type: 'high_hand',
          high_hands_count: 2,
          qualification_threshold: 3,
          progress_percent: 67,
          scheduled_date: '2027-01-15',
        },
        {
          id: 'fr-pts',
          name: 'Monthly Loyalty Points Freeroll',
          venue_name: 'The Lodge Card Club',
          qualification_type: 'points',
          current_points: 900,
          points_threshold: 1000,
          progress_percent: 90,
          scheduled_date: '2027-01-20',
        },
      ],
    },
  };

  const frMod = evalTranspiledModule(
    'src/components/commander/player/FreerollQualificationCard.jsx',
    {
      fetch: async () => Response.json(sample),
    }
  );

  const list = frMod.normalizeFreerollQualificationList(sample);
  assert.equal(list.length, 3);
  assert.equal(list[0].venue_name, 'Champions Club Houston');
  assert.equal(list[0].target_value, 300);
  assert.equal(list[0].unit_label, 'Tournament Points');
  assert.equal(list[0].progress_pct, 60);
  assert.match(list[0].scheduled_date_label, /Dec 31, 2026/);

  assert.equal(list[1].target_value, 3);
  assert.equal(list[1].unit_label, 'High Hands');
  assert.equal(list[1].progress_pct, 67);

  assert.equal(list[2].target_value, 1000);
  assert.equal(list[2].unit_label, 'Points');
  assert.equal(list[2].progress_pct, 90);

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(frMod.default));
    await new Promise((r) => setTimeout(r, 20));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const text = nodeText(tree.root);
  assert.match(text, /Champions Club Houston/);
  assert.match(text, /180 \/ 300 Tournament Points/);
  assert.match(text, /2 \/ 3 High Hands/);
  assert.match(text, /900 \/ 1000 Points/);
  assert.match(text, /Dec 31, 2026/);
});

// ── 4. P7-21: Tournament Hub !id, QR Posters, ExpressDoorPassModal, Locales & WCAG ─

test('P7-21a: tournament-hub.js stops loading when router.isReady && !id and links to /hub/commander/tournaments', async (t) => {
  const hubMod = evalTranspiledModule('pages/hub/commander/tournament-hub.js', {
    router: { query: {}, isReady: true, push: () => {} },
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(React.createElement(hubMod.default));
    await new Promise((r) => setTimeout(r, 15));
  });
  t.after(() => renderer.act(() => tree.unmount()));

  const emptySection = tree.root.findByProps({ 'data-testid': 'tournament-hub-missing-id' });
  assert.ok(emptySection);
  const browseLink = tree.root.findByProps({ 'data-testid': 'tournament-hub-browse-tournaments-link' });
  assert.equal(browseLink.props.href, '/hub/commander/tournaments');
  assert.equal(
    nodeText(tree.root).includes('Loading Tournament Overview...'),
    false,
    'must not spin infinitely when ?id is omitted'
  );
});

test('P7-21b: club-commander/qr-posters.js renders real ScannableQrSvg for https://smarter.poker/hub/commander, lowercase URL, and 320px-safe minmax(min(100%, 260px), 1fr)', async (t) => {
  const qrSrc = read('pages/club-commander/qr-posters.js');
  assert.match(qrSrc, /minmax\(min\(100%,\s*260px\),\s*1fr\)/);
  assert.match(qrSrc, /<ScannableQrSvg[\s\S]*?value="https:\/\/smarter\.poker\/hub\/commander"/);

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

  const svg = tree.root.findByType('svg');
  assert.ok(svg, 'real <svg> QR code must render on poster preview');
  const cardText = nodeText(tree.root.findByProps({ 'data-testid': 'qr-poster-preview-card' }));
  assert.ok(
    cardText.includes('smarter.poker/hub/commander'),
    `expected lowercase smarter.poker/hub/commander in poster preview, got: ${cardText}`
  );
});

test('P7-21c: ExpressDoorPassModal resets state on cleanVenueId change, shows errors outside <form>, dismisses on Escape & backdrop click, and uses w-[216px] h-[216px]', async (t) => {
  const modalSrc = read('src/components/commander/ExpressDoorPassModal.jsx');
  assert.doesNotMatch(modalSrc, /\bw-54\b|\bh-54\b/, 'invalid Tailwind w-54/h-54 must be replaced');
  assert.match(modalSrc, /w-\[216px\]\s+h-\[216px\]/);

  const keyListeners = new Set();
  const fakeWindow = {
    addEventListener(type, fn) { if (type === 'keydown') keyListeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'keydown') keyListeners.delete(fn); },
  };

  let scenario = 'registered_venue_1';
  const modalMod = evalTranspiledModule('src/components/commander/ExpressDoorPassModal.jsx', {
    window: fakeWindow,
    fetch: async () => {
      if (scenario === 'registered_venue_1') {
        return Response.json({
          success: true,
          data: {
            house_rules: 'Venue 1 House Rules',
            already_registered: true,
            member: {
              first_name: 'Alex',
              last_name: 'Rivera',
              member_number: 'M-101',
              qr_code: 'CMD-1828-ABCDEF',
            },
          },
        });
      }
      if (scenario === 'error_non_form') {
        return Response.json(
          { success: false, error: { message: 'Venue Door Scanner Offline' } },
          { status: 503 }
        );
      }
      return Response.json({
        success: true,
        data: { already_registered: false, prefill: {} },
      });
    },
  });

  let tree;
  await renderer.act(async () => {
    tree = renderer.create(
      React.createElement(modalMod.default, { venueId: 1828, venueName: 'Lodge Card Club' })
    );
  });
  t.after(() => renderer.act(() => tree.unmount()));

  // Open modal -> loads memberPass for venue 1828
  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'express-door-pass-open-btn' }).props.onClick();
    await new Promise((r) => setTimeout(r, 20));
  });
  assert.ok(tree.root.findByProps({ 'data-testid': 'express-door-qr-ready' }));

  // Change cleanVenueId -> resets stale memberPass immediately!
  scenario = 'unregistered_venue_2';
  await renderer.act(async () => {
    tree.update(React.createElement(modalMod.default, { venueId: 1996, venueName: 'TCH Austin' }));
  });
  assert.equal(
    tree.root.findAllByProps({ 'data-testid': 'express-door-qr-ready' }).length,
    0,
    'memberPass must reset when cleanVenueId changes'
  );

  // Escape key closes modal
  await renderer.act(async () => {
    for (const fn of [...keyListeners]) fn({ key: 'Escape' });
  });
  assert.equal(tree.root.findAllByProps({ 'data-testid': 'express-door-pass-modal' }).length, 0);

  // Reopen with non-form API failure -> error alert renders cleanly, and backdrop click closes
  scenario = 'error_non_form';
  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'express-door-pass-open-btn' }).props.onClick();
    await new Promise((r) => setTimeout(r, 20));
  });
  const errAlert = tree.root.findByProps({ 'data-testid': 'express-door-error-alert' });
  assert.match(nodeText(errAlert), /Venue Door Scanner Offline/);

  await renderer.act(async () => {
    tree.root.findByProps({ 'data-testid': 'express-door-pass-modal' }).props.onClick();
  });
  assert.equal(tree.root.findAllByProps({ 'data-testid': 'express-door-pass-modal' }).length, 0);
});

test('P7-21d: 5-Locale (EN/ES/VI/ZH/KO) parity covers all Phase 5 & 6 keys, wires usePlayerLocale across all 9 surfaces, and fixes sticky Spanish in leagues/[id].js', () => {
  const REQUIRED_PHASE7_LOCALE_KEYS = [
    'history_title',
    'history_tax_center_cta',
    'history_share_brag',
    'history_sync_bankroll',
    'career_hof_title',
    'career_tab_points',
    'career_tab_titles',
    'career_tab_earnings',
    'career_tab_final_tables',
    'career_tab_hof',
    'calendar_feed_title',
    'calendar_download_ics',
    'calendar_subscribe_webcal',
    'express_door_title',
    'express_door_submit_cta',
    'inseat_panel_open_title',
    'inseat_panel_title',
    'inseat_transfer_submit',
    'interest_pools_title',
    'interest_pools_propose_btn',
    'interest_pools_join_btn',
    'tax_1099_title',
    'tax_1099_w9_verified',
    'tax_1099_w9_required',
    'hh_recent_sessions',
    'hh_rfid_stream_hands',
    'hh_analyze_godmode',
    'hh_godmode_analysis_title',
    'hh_analysis_street_breakdown',
    'hh_analysis_key_takeaways',
    'hh_analysis_ev_leak_warning',
  ];

  for (const loc of SUPPORTED_PLAYER_LOCALES) {
    const dict = getPlayerLocaleCatalog(loc);
    for (const key of REQUIRED_PHASE7_LOCALE_KEYS) {
      assert.equal(typeof dict[key], 'string', `Missing ${loc}.${key}`);
      assert.ok(dict[key].trim().length > 0, `Empty ${loc}.${key}`);
      assert.doesNotMatch(dict[key], /[\u2013\u2014]/, `En/em-dash prohibited in ${loc}.${key}`);
      if (loc !== 'en') {
        assert.notEqual(
          dict[key],
          key,
          `${loc}.${key} must resolve translated text, not raw key`
        );
      }
    }
  }

  for (const rel of [
    'pages/hub/commander/history/index.js',
    'src/components/commander/LeagueCareerHallOfFamePanel.jsx',
    'src/components/commander/CalendarSubscribeButton.jsx',
    'src/components/commander/ExpressDoorPassModal.jsx',
    'src/components/commander/player/InSeatServiceAndTransferPanel.jsx',
    'src/components/commander/player/GameStarterInterestPoolsCard.jsx',
    'pages/hub/commander/tax-center.js',
    'pages/hub/commander/hand-history/index.js',
    'pages/hub/commander/hand-history/[handId].js',
  ]) {
    assert.match(read(rel), /usePlayerLocale\(/, `${rel} must wire usePlayerLocale()`);
  }
  assert.match(
    read('pages/hub/commander/hand-history/[handId].js'),
    /<PlayerLocaleSwitcher\b/,
    'hand-history/[handId].js must mount <PlayerLocaleSwitcher />'
  );

  // Sticky Spanish bug fix in leagues/[id].js: ES -> VI/ZH/KO resets lang to 'en' instead of staying stuck on 'es'
  const leagueDetailSrc = read('pages/hub/commander/leagues/[id].js');
  assert.match(
    leagueDetailSrc,
    /setLang\(playerLocale === 'es' \? 'es' : 'en'\)/,
    'leagues/[id].js must reset lang to en when switching from es to vi/zh/ko'
  );
});

test('P7-21e: Semantic <main> landmarks, >=44px touch targets, aria-labels, and #SMARTERDESIGN hygiene hold across all touched files', () => {
  const MAIN_LANDMARK_PAGES = [
    'pages/hub/commander/player-card.js',
    'pages/hub/commander/tournaments/index.js',
    'pages/hub/commander/rate-table.js',
    'pages/hub/commander/faq.js',
    'pages/hub/commander/tournament/[id]/clock.js',
  ];

  for (const rel of MAIN_LANDMARK_PAGES) {
    const src = read(rel);
    const headerCloseIdx = src.indexOf('</header>');
    const mainOpenIdx = src.indexOf('<main', headerCloseIdx > 0 ? headerCloseIdx : 0);
    assert.ok(headerCloseIdx > 0, `${rel} must contain </header>`);
    assert.ok(mainOpenIdx > headerCloseIdx, `${rel} must wrap primary content after </header> in <main>`);
    assert.match(src, /<\/main>/, `${rel} must close </main>`);
  }

  const TOUCH_TARGET_FILES = [
    'src/components/commander/player/PlayerLocaleSwitcher.jsx',
    'pages/hub/commander/services/index.js',
    'pages/hub/commander/notifications/index.js',
    'src/components/commander/player/TournamentExpressAndMysteryBounty.jsx',
    'src/components/commander/BragCardModal.jsx',
    'src/components/commander/tournaments/TournamentCheckInCard.jsx',
    'pages/hub/commander/squads/[id].js',
    'pages/hub/commander/player-card.js',
  ];

  for (const rel of TOUCH_TARGET_FILES) {
    const src = read(rel);
    assert.match(src, /min-h-\[44px\]/, `${rel} must enforce min-h-[44px] touch targets`);
    assert.match(src, /min-w-\[4(?:4|8)px\]/, `${rel} must enforce >=44px width touch targets`);
  }

  // Explicit aria-label on icon-only controls
  assert.match(read('pages/hub/commander/notifications/index.js'), /aria-label="Mark Notification As Read"/);
  assert.match(read('pages/hub/commander/notifications/index.js'), /aria-label="Delete Notification"/);
  assert.match(read('pages/hub/commander/player-card.js'), /aria-label="Refresh QR Code"/);
  assert.match(read('src/components/commander/BragCardModal.jsx'), /aria-label="Close Verified Brag Card"/);
  assert.match(
    read('src/components/commander/player/TournamentExpressAndMysteryBounty.jsx'),
    /aria-label="Close Express Pre-Register Modal"/
  );

  // Zero U+2013/U+2014 dashes and zero prohibited yellow/purple/pink/amber Tailwind text classes
  const ALL_TOUCHED_FILES = [
    ...MAIN_LANDMARK_PAGES,
    ...TOUCH_TARGET_FILES,
    'pages/hub/commander/tax-center.js',
    'pages/hub/commander/hand-history/index.js',
    'pages/hub/commander/hand-history/[handId].js',
    'pages/hub/commander/history/index.js',
    'pages/hub/commander/tournament-hub.js',
    'pages/hub/commander/venues/[id].js',
    'pages/hub/commander/leagues/[id].js',
    'pages/clubs/[slug].js',
    'pages/club-commander/qr-posters.js',
    'pages/api/commander-express-register.js',
    'src/components/commander/ExpressDoorPassModal.jsx',
    'src/components/commander/LeagueCareerHallOfFamePanel.jsx',
    'src/components/commander/CalendarSubscribeButton.jsx',
    'src/components/commander/player/GameStarterInterestPoolsCard.jsx',
    'src/components/commander/player/InSeatServiceAndTransferPanel.jsx',
    'src/components/commander/player/FreerollQualificationCard.jsx',
    'vendor/commander-shared/src/lib/commander/playerLocaleCatalog.js',
  ];

  for (const rel of new Set(ALL_TOUCHED_FILES)) {
    transpileCommonJs(rel);
    const src = read(rel);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${rel} must contain zero en/em-dashes`);
    assert.doesNotMatch(
      src,
      /\btext-(?:yellow|amber|purple|violet|fuchsia|pink)-\d{2,3}\b/i,
      `${rel} must contain zero prohibited yellow/amber/purple/pink text classes`
    );
  }
});
