/**
 * LAW: Phase 2 Wave W -- World Hub _app.js JS/Data-Bank Diet, Wave 2B Additive
 * WebP Media Diet, Hot Query Column Projections, and Expected Auth Rejection
 * Crash-Log Hygiene.
 *
 * IMPORTANT: Executed inside build-safety-gate.yml CHECK 8 via
 * `__tests__/_test-guards-exist.test.mjs` WITHOUT `npm ci`. Must import ONLY
 * Node built-ins (`node:*`) and zero-dependency workspace ESM modules.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  EXPECTED_AUTH_REJECTION_CODES,
  expectedAuthRejectionReason,
} from '../src/lib/expectedAuthRejections.mjs';
import { nonProductionCrashReason } from '../src/lib/crashSource.mjs';
import { buildPersistedCrashStack, enrichClientCrash } from '../src/lib/crashTriage.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function resolveLocalModule(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  if (/\.(css|json|png|webp|jpg|jpeg|svg|gif)$/i.test(spec)) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mjs`,
    path.join(base, 'index.js'),
    path.join(base, 'index.jsx'),
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function walkStaticImportGraph(entryRel) {
  const start = path.join(ROOT, entryRel);
  const seen = new Set();
  const queue = [start];
  // Match top-level static `import ... from '...'` and `export ... from '...'`,
  // excluding `import type` and excluding `dynamic(() => import('...'))`.
  const staticImportRe =
    /^\s*(?:import|export)\s+(?!type\b)(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm;

  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const src = fs.readFileSync(file, 'utf8');
    let m;
    staticImportRe.lastIndex = 0;
    while ((m = staticImportRe.exec(src)) !== null) {
      const target = resolveLocalModule(file, m[1]);
      if (target && !seen.has(target)) queue.push(target);
    }
  }
  return seen;
}

// ---------------------------------------------------------------------------
// 1. Deliverable 1 (Item #13): pages/_app.js JS & Static Data-Bank Diet
// ---------------------------------------------------------------------------
describe('1. World Hub pages/_app.js JS & Static Data-Bank Diet', () => {
  test('pages/_app.js lazy-loads non-critical global overlays via next/dynamic({ ssr: false }) while keeping synchronous Context Providers intact', () => {
    const appSrc = read('pages/_app.js');

    const dynamicOverlays = [
      'GlobalPageOverlay',
      'SmarterEngagedConversionPrompt',
      'ActivePokerSeatLink',
      'OfflineBar',
      'TutorialProvider',
      'ProactiveHelp',
    ];
    for (const name of dynamicOverlays) {
      assert.match(
        appSrc,
        new RegExp(`const\\s+${name}\\s*=\\s*dynamic\\([\\s\\S]*?ssr:\\s*false`),
        `${name} must be lazy-loaded with next/dynamic({ ssr: false }) in pages/_app.js`,
      );
    }

    // SmarterQuickSignupSheet loads on first press via QuickSignupOnDemand, and
    // SmarterUnlockedWelcomeBanner loads only for signed-in members via forMembers.
    assert.match(
      appSrc,
      /import\s+SmarterQuickSignupSheet\s+from\s+['"]\.\.\/src\/components\/seo\/QuickSignupOnDemand['"]/,
    );
    assert.match(
      appSrc,
      /const\s+SmarterUnlockedWelcomeBanner\s*=\s*forMembers\(\(\)\s*=>\s*import\(['"]\.\.\/src\/components\/seo\/SmarterUnlockedWelcomeBanner['"]\)\)/,
    );

    // GuestConversionBar renders in-flow above PageErrorBoundary on SSR for
    // cold /hub/* guests, so it MUST be statically imported for 0.000 CLS while
    // decoupled from SmarterQuickSignupSheet via quickSignup.js.
    assert.match(
      appSrc,
      /import\s+GuestConversionBar\s+from\s+['"]\.\.\/src\/components\/seo\/GuestConversionBar['"]/,
    );
    const guestBarSrc = read('src/components/seo/GuestConversionBar.jsx');
    assert.match(
      guestBarSrc,
      /import\s*\{\s*openQuickSignup\s*\}\s*from\s*['"]\.\/quickSignup['"]/,
    );
    assert.doesNotMatch(guestBarSrc, /from\s*['"]\.\/SmarterQuickSignupSheet['"]/);

    // Unused swrCacheMiddleware (+ lz-string) must not be statically imported in _app.js
    assert.doesNotMatch(appSrc, /swrCacheMiddleware/);

    // ExternalLinkProvider comes from lightweight ExternalLinkContext, not full ExternalLinkModal UI
    assert.match(
      appSrc,
      /import\s*\{\s*ExternalLinkProvider\s*\}\s*from\s*['"]\.\.\/src\/components\/ui\/ExternalLinkContext['"]/,
    );
    const ctxSrc = read('src/components/ui/ExternalLinkContext.jsx');
    assert.match(ctxSrc, /dynamic\(\(\)\s*=>\s*import\(['"]\.\/ExternalLinkModal['"]\),\s*\{[\s\S]*?ssr:\s*false/);
    assert.match(ctxSrc, /mounted\s*&&\s*isOpen/);
    const modalSrc = read('src/components/ui/ExternalLinkModal.jsx');
    assert.match(modalSrc, /export\s*\{\s*ExternalLinkProvider,\s*useExternalLink\s*\}\s*from\s*['"]\.\/ExternalLinkContext['"]/);

    // Critical synchronous Context Providers and shell chrome must remain synchronously mounted
    for (const provider of [
      '<SWRConfig',
      '<GlobalHeaderSlotContext.Provider',
      '<AntiGravityProvider',
      '<ThemeProvider',
      '<UnreadProvider',
      '<AvatarProvider',
      '<ExternalLinkProvider',
      '<PushProvider',
      '<TrainingSettingsProvider',
      '<NavigationGuard',
      '<ActiveIdentityProvider',
      '<CallProvider',
      '<WorldThemeProvider',
      '<ToastProvider',
      '<HubErrorBoundary',
      '<PageErrorBoundary',
      '<UniversalHeader',
      '<GuestConversionBar',
      '<BottomNavBar',
      '<ServiceWorkerUpdater',
      '<WorldCopyPolicy',
    ]) {
      assert.ok(appSrc.includes(provider), `pages/_app.js must keep ${provider} synchronously mounted`);
    }
  });

  test('UniversalHeader drops unreachable LiveHelpPanel/useLiveHelp and _app.js static local JS graph stays under module/byte ceilings', () => {
    const headerSrc = read('src/components/ui/UniversalHeader.js');
    assert.doesNotMatch(
      headerSrc,
      /LiveHelpPanel|useLiveHelp/,
      'UniversalHeader.js must not pull LiveHelpPanel or useLiveHelp into _app.js',
    );
    const liveHelpHookSrc = read('src/world/components/Geeves/useLiveHelp.ts');
    assert.doesNotMatch(
      liveHelpHookSrc,
      /export\s*\{\s*LiveHelpPanel\s*\}\s*from\s*['"]\.\/LiveHelpPanel['"]/,
      'useLiveHelp.ts must not statically re-export LiveHelpPanel into _app.js',
    );

    const staticGraph = walkStaticImportGraph('pages/_app.js');
    const relPaths = [...staticGraph].map((abs) => path.relative(ROOT, abs));
    const totalBytes = [...staticGraph].reduce((sum, abs) => sum + fs.statSync(abs).size, 0);

    assert.ok(
      staticGraph.size <= 75,
      `pages/_app.js static local module count must stay <= 75 (found ${staticGraph.size})`,
    );
    assert.ok(
      totalBytes <= 800 * 1024,
      `pages/_app.js static local JS source bytes must stay <= 800 KB (found ${totalBytes} bytes)`,
    );

    for (const deferredFile of [
      'src/components/ui/ExternalLinkModal.jsx',
      'src/world/components/Geeves/LiveHelpPanel.tsx',
      'src/world/components/Geeves/RichMediaRenderer.tsx',
      'src/components/seo/SmarterQuickSignupSheet.jsx',
      'src/components/seo/SmarterEngagedConversionPrompt.jsx',
      'src/components/seo/SmarterUnlockedWelcomeBanner.jsx',
      'src/components/tutorial/TutorialProvider.jsx',
      'src/world/components/Geeves/ProactiveHelp.tsx',
      // 34 KB of catalogue on every page until 2026-12-22 (AVATAR-CATALOGUE-ON-DEMAND-1).
      'src/data/AVATAR_LIBRARY.js',
    ]) {
      assert.ok(
        !relPaths.includes(deferredFile),
        `${deferredFile} must not be pulled eagerly into pages/_app.js static graph`,
      );
    }
  });

  test('heavy static data banks and table/live modals are not eagerly imported at module top-level on pages', () => {
    const matchupPage = read('pages/tools/odds/[matchup].js');
    assert.doesNotMatch(
      matchupPage,
      /^\s*import\s+[\s\S]*?from\s+['"][^'"]*handMatchups['"]/m,
      'pages/tools/odds/[matchup].js must dynamically import handMatchups inside SSG hooks only',
    );
    assert.match(matchupPage, /await\s+import\(['"]\.\.\/\.\.\/\.\.\/src\/content\/tools\/handMatchups['"]\)/);

    const sitemapPage = read('pages/sitemap.js');
    assert.doesNotMatch(
      sitemapPage,
      /^\s*import\s+[\s\S]*?from\s+['"][^'"]*handMatchups['"]/m,
      'pages/sitemap.js must load TOOL_HAND_MATCHUPS inside getStaticProps only',
    );
    assert.doesNotMatch(
      sitemapPage,
      /^\s*import\s+[\s\S]*?from\s+['"][^'"]*comparisons['"]/m,
      'pages/sitemap.js must load COMPARE_PAGES inside getStaticProps only',
    );

    const liveTablePage = read('pages/hub/poker/table/[tableId].js');
    assert.match(
      liveTablePage,
      /const\s+LivePokerTable\s*=\s*dynamic\([\s\S]*?LivePokerTable['"][\s\S]*?ssr:\s*false/,
    );

    const liveGuestPage = read('pages/hub/live/guest.js');
    assert.match(
      liveGuestPage,
      /const\s+GoLiveModal\s*=\s*dynamic\([\s\S]*?GoLiveModal['"][\s\S]*?ssr:\s*false/,
    );
  });
});

// ---------------------------------------------------------------------------
// 2. Deliverable 2 (Item #11 WH): Wave 2B Additive WebP Media Diet
// ---------------------------------------------------------------------------
const WAVE_2B_ASSETS = [
  'public/hub/table-theme/tables/skin_jade_city',
  'public/hub/table-theme/tables/skin_golden_sand',
  'public/hub/table-theme/tables/skin_carbon_red',
  'public/hub/table-theme/tables/skin_mahogany_red',
  'public/hub/table-theme/tables/skin_classic_green',
  'public/hub/table-theme/tables/skin_amethyst_cavern',
  'public/hub/table-theme/tables/skin_carbon_ion',
  'public/hub/table-theme/tables/skin_crimson',
  'public/hub/table-theme/tables/skin_ice_cavern',
  'public/hub/table-theme/tables/skin_ocean_blue',
  'public/hub/table-theme/tables/skin_final_table',
  'public/hub/table-theme/tables/skin_neon_city',
  'public/hub/table-theme/tables/skin_arctic_white',
  'public/hub/table-theme/tables/skin_electric_purple',
  'public/images/card-backs/red',
  'public/images/card-backs/blue',
  'public/images/card-backs/black',
  'public/images/card-backs/white',
  'public/images/store-v3/diamond-packages-sheet',
  'public/images/store-v3/club-shop-product-atlas-v2',
  'public/images/training/training-orb-hero',
  'public/images/training/training-card-hud-overlay',
  'public/assets/video-library/console/spade-console-v1/top',
];

describe('2. World Hub Wave 2B Additive *-opt-v1.webp Media Diet', () => {
  test('all 23 *-opt-v1.webp derivatives exist with valid RIFF/WEBP headers under size caps while every original .png stays untouched', () => {
    let totalPngBytes = 0;
    let totalWebpBytes = 0;

    for (const stem of WAVE_2B_ASSETS) {
      const pngPath = path.join(ROOT, `${stem}.png`);
      const webpPath = path.join(ROOT, `${stem}-opt-v1.webp`);

      assert.ok(fs.existsSync(pngPath), `original PNG must remain untouched on disk: ${stem}.png`);
      assert.ok(fs.existsSync(webpPath), `optimized WebP must exist on disk: ${stem}-opt-v1.webp`);

      const pngSize = fs.statSync(pngPath).size;
      const webpBuf = fs.readFileSync(webpPath);
      const webpSize = webpBuf.length;

      assert.equal(webpBuf.subarray(0, 4).toString('ascii'), 'RIFF', `${stem}-opt-v1.webp must have RIFF header`);
      assert.equal(webpBuf.subarray(8, 12).toString('ascii'), 'WEBP', `${stem}-opt-v1.webp must have WEBP signature`);
      assert.ok(pngSize >= 300 * 1024, `${stem}.png baseline should be >= 300 KB (got ${pngSize})`);
      assert.ok(webpSize < pngSize, `${stem}-opt-v1.webp (${webpSize}) must be smaller than ${stem}.png (${pngSize})`);
      assert.ok(webpSize <= 300 * 1024, `${stem}-opt-v1.webp (${webpSize}) must stay <= 300 KB`);

      totalPngBytes += pngSize;
      totalWebpBytes += webpSize;
    }

    assert.ok(
      totalWebpBytes <= 2.2 * 1024 * 1024,
      `all 23 Wave 2B WebP assets combined must stay <= 2.2 MB (got ${totalWebpBytes} vs ${totalPngBytes} PNG bytes)`,
    );
    assert.ok(
      totalPngBytes - totalWebpBytes >= 15 * 1024 * 1024,
      `Wave 2B WebP conversion must save at least 15 MB across the 23 active UI assets`,
    );
  });

  test('UI and CSS references point to *-opt-v1.webp while SEO og:image tags stay untouched', () => {
    assert.match(read('src/lib/clubArenaTheme.js'), /skin_classic_green-opt-v1\.webp/);
    assert.doesNotMatch(read('src/lib/clubArenaTheme.js'), /skin_[a-z_]+\.png/);

    assert.match(
      read('src/components/training/games/UniversalDynamicTable.jsx'),
      /\/hub\/table-theme\/tables\/skin_classic_black-opt-v1\.webp/,
    );
    assert.match(
      read('src/components/profile-edit/CardDeckPreferenceSection.js'),
      /\/images\/card-backs\/\$\{deck\}-opt-v1\.webp/,
    );
    const showcaseCss = read('src/components/diamond-store/SmarterStoreShowcase.module.css');
    assert.match(
      showcaseCss,
      /image-set\(\s*url\('\/images\/store-v3\/diamond-packages-sheet-opt-v1\.webp'\)\s*type\('image\/webp'\),\s*url\('\/images\/store-v3\/diamond-packages-sheet\.png'\)\s*type\('image\/png'\)\s*\)/,
    );
    const shellCss = read('src/components/diamond-store/DiamondStoreShell.module.css');
    assert.match(
      shellCss,
      /image-set\(\s*url\('\/images\/store-v3\/club-shop-product-atlas-v2-opt-v1\.webp'\)\s*type\('image\/webp'\),\s*url\('\/images\/store-v3\/club-shop-product-atlas-v2\.png'\)\s*type\('image\/png'\)\s*\)/,
    );
    const trainingHubSrc = read('pages/hub/training.js');
    assert.match(trainingHubSrc, /\/images\/training\/training-orb-hero-opt-v1\.webp/);
    assert.match(trainingHubSrc, /\/images\/training\/training-card-hud-overlay-opt-v1\.webp/);
    assert.doesNotMatch(trainingHubSrc, /og:image[^>]*-opt-v1\.webp/);

    const videoConsoleCss = read('src/components/video-library/console/VideoLibraryConsole.module.css');
    assert.match(
      videoConsoleCss,
      /image-set\(\s*url\('\/assets\/video-library\/console\/spade-console-v1\/top-opt-v1\.webp'\)\s*type\('image\/webp'\),\s*url\('\/assets\/video-library\/console\/spade-console-v1\/top\.png'\)\s*type\('image\/png'\)\s*\)/,
    );
  });
});

// ---------------------------------------------------------------------------
// 3. Deliverable 3 (Item #14 WH): Explicit Column Projections on 15 Hot Files
// ---------------------------------------------------------------------------
const HARDENED_PROJECTION_SPECS = [
  {
    file: 'pages/api/store/vip-gifts.js',
    table: 'vip_gifts',
    constantName: 'VIP_GIFT_PUBLIC_SELECT',
    forbiddenCols: ['stripe_checkout_session_id', 'stripe_payment_intent_id', 'idempotency_key'],
  },
  {
    file: 'src/lib/store/vipGiftStripe.js',
    table: 'vip_gifts',
    constantName: 'VIP_GIFT_SETTLE_SELECT',
    forbiddenCols: ['message', 'recipient_seen_at'],
  },
  {
    file: 'pages/api/assistant/leaks/audit-jobs.js',
    table: 'pa_leak_audit_jobs',
    constantName: 'PA_LEAK_AUDIT_JOB_SELECT',
    forbiddenCols: ['worker_token'],
  },
  {
    file: 'pages/api/poker/venue-alerts.js',
    table: 'venue_game_alerts',
    constantName: 'VENUE_GAME_ALERT_SELECT',
    noBareSelect: true,
  },
  {
    file: 'pages/api/poker-brain/hand/[id].js',
    table: 'pb_hands',
    constantName: 'PB_HAND_DETAIL_SELECT',
  },
  {
    file: 'pages/api/poker-brain/session/[id].js',
    table: 'pb_sessions',
    constantName: 'PB_SESSION_DETAIL_SELECT',
  },
  {
    file: 'pages/api/social/pages/posts.js',
    table: 'social_page_posts',
    constantName: 'SOCIAL_PAGE_POST_SELECT',
    noBareSelect: true,
  },
  {
    file: 'pages/api/social/live-session.js',
    table: 'live_sessions',
    constantName: 'LIVE_SESSION_SELECT',
    noBareSelect: true,
  },
  {
    file: 'pages/api/social/pages/follow.js',
    table: 'social_pages',
    constantName: 'SOCIAL_FOLLOWED_PAGE_SELECT',
    forbiddenCols: ['contact_email', 'phone', 'metadata'],
  },
  {
    file: 'pages/api/employee/schedule.js',
    table: 'commander_staff_shifts',
    constantName: 'EMPLOYEE_SHIFT_SELECT',
    forbiddenCols: ['created_by'],
  },
  {
    file: 'pages/api/employee/time-entries.js',
    table: 'commander_time_clock',
    constantName: 'EMPLOYEE_TIME_CLOCK_SELECT',
  },
  {
    file: 'pages/api/employee/downs.js',
    table: 'commander_dealer_rotations',
    constantName: 'EMPLOYEE_ROTATION_SELECT',
  },
  {
    file: 'src/world/components/Jarvis/useConversationMemory.ts',
    table: 'jarvis_conversations',
    inlineRe: /\.from\('jarvis_conversations'\)[^;]*?\.select\('([^']+)'\)/s,
  },
  {
    file: 'src/world/components/Jarvis/TiltJournal.tsx',
    table: 'tilt_journal',
    inlineRe: /\.from\('tilt_journal'\)[^;]*?\.select\('([^']+)'\)/s,
  },
  {
    file: 'src/world/components/Jarvis/OpponentProfiler.tsx',
    table: 'opponent_profiles',
    inlineRe: /\.from\('opponent_profiles'\)[^;]*?\.select\('([^']+)'\)/s,
  },
];

function extractProjectedColumns(src, spec) {
  if (spec.inlineRe) {
    const m = src.match(spec.inlineRe);
    if (!m) return null;
    return m[1].split(',').map((c) => c.trim()).filter(Boolean);
  }
  const strRe = new RegExp(`const\\s+${spec.constantName}\\s*=\\s*'([^']+)'`);
  const strMatch = src.match(strRe);
  if (strMatch) {
    return strMatch[1].split(',').map((c) => c.trim()).filter(Boolean);
  }
  const arrRe = new RegExp(`const\\s+${spec.constantName}\\s*=\\s*\\[([\\s\\S]*?)\\]\\.join\\(`);
  const arrMatch = src.match(arrRe);
  if (arrMatch) {
    return [...arrMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1].trim()).filter(Boolean);
  }
  return null;
}

describe('3. Hot User-Facing .select("*") Replacement & Schema Parity', () => {
  test('all 15 hardened hot endpoints and components eliminate .select("*") and project only schema-manifest-verified columns', () => {
    const manifestRaw = JSON.parse(read('scripts/ci/world-hub-schema-manifest.json'));
    const manifestTables = manifestRaw.tables || manifestRaw;

    for (const spec of HARDENED_PROJECTION_SPECS) {
      const src = read(spec.file);

      assert.doesNotMatch(
        src,
        /\.select\(\s*['"]\*(?:\s*,|\s*['"])/,
        `${spec.file} must not use wildcard .select('*') or .select('*, ...')`,
      );
      if (spec.noBareSelect) {
        assert.doesNotMatch(src, /\.select\(\s*\)/, `${spec.file} must not use bare .select()`);
      }

      const cols = extractProjectedColumns(src, spec);
      assert.ok(cols && cols.length >= 5, `${spec.file} must define >= 5 explicit projected columns`);

      const entry = manifestTables[spec.table];
      const allowedCols = new Set(Array.isArray(entry) ? entry : entry?.columns || []);
      for (const col of cols) {
        assert.ok(
          allowedCols.has(col) || (
            spec.constantName === 'SOCIAL_FOLLOWED_PAGE_SELECT' &&
            col === 'listing_paused:metadata->home_listing->paused' &&
            allowedCols.has('metadata')
          ),
          `${spec.file} projects unknown column "${col}" not present on ${spec.table} in schema manifest`,
        );
      }

      for (const forbidden of spec.forbiddenCols || []) {
        assert.ok(
          !cols.includes(forbidden),
          `${spec.file} must not project internal/sensitive column "${forbidden}"`,
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Deliverable 4 (Item #15 WH): Exclude Expected Auth Rejections from client_crash_log
// ---------------------------------------------------------------------------
async function loadVmModule(relPath, dependencies = {}, globals = {}) {
  const context = vm.createContext({
    console: { info() {}, warn() {}, error() {}, debug() {} },
    process: { env: { NODE_ENV: 'production', VERCEL_ENV: 'production', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-only' } },
    URL,
    URLSearchParams,
    ...globals,
  });
  const mod = new vm.SourceTextModule(read(relPath), { identifier: relPath, context });
  await mod.link(async (specifier) => {
    assert.ok(
      Object.hasOwn(dependencies, specifier),
      `Unexpected dependency "${specifier}" while linking ${relPath}`,
    );
    const exportsObj = dependencies[specifier];
    return new vm.SyntheticModule(
      Object.keys(exportsObj),
      function () {
        for (const [k, v] of Object.entries(exportsObj)) this.setExport(k, v);
      },
      { context },
    );
  });
  await mod.evaluate();
  return mod.namespace;
}

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      this.headersSent = true;
      return this;
    },
  };
}

describe('4. Expected User Auth Rejection Filtering from client_crash_log', () => {
  test('expectedAuthRejectionReason matches expected user-input auth rejections and never suppresses real crashes or server failures', () => {
    assert.ok(EXPECTED_AUTH_REJECTION_CODES.includes('invalid_credentials'));
    assert.ok(EXPECTED_AUTH_REJECTION_CODES.includes('access_denied'));
    assert.ok(EXPECTED_AUTH_REJECTION_CODES.includes('otp_expired'));
    assert.ok(EXPECTED_AUTH_REJECTION_CODES.includes('email_not_confirmed'));
    assert.ok(EXPECTED_AUTH_REJECTION_CODES.includes('over_email_send_rate_limit'));

    // Expected user-input / user-cancelled cases -> suppressed with deterministic reason
    assert.equal(
      expectedAuthRejectionReason({ errorName: 'invalid_credentials', message: 'Invalid login credentials' }),
      'expected-auth:invalid_credentials',
    );
    assert.equal(
      expectedAuthRejectionReason({ errorName: 'AuthApiError', message: 'AuthApiError: Invalid login credentials' }),
      'expected-auth:invalid_credentials',
    );
    assert.equal(
      expectedAuthRejectionReason({ flow: 'oauth_provider_error', code: 'access_denied', message: 'The user denied your request' }),
      'expected-auth:access_denied',
    );
    assert.equal(
      expectedAuthRejectionReason({
        flow: 'oauth_provider_error',
        code: 'access_denied',
        errorCode: 'otp_expired',
        message: 'Email link is invalid or has expired',
      }),
      'expected-auth:otp_expired',
    );
    assert.equal(
      expectedAuthRejectionReason({ code: 'email_not_confirmed', message: 'Email not confirmed' }),
      'expected-auth:email_not_confirmed',
    );
    assert.equal(
      expectedAuthRejectionReason({ code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' }),
      'expected-auth:over_email_send_rate_limit',
    );

    // Genuine JS crashes & server/provider outages -> null (MUST still log!)
    assert.equal(
      expectedAuthRejectionReason({
        errorName: 'TypeError',
        message: "Cannot read properties of undefined (reading 'invalid_credentials')",
      }),
      null,
    );
    assert.equal(
      expectedAuthRejectionReason({
        errorName: 'ReferenceError',
        message: 'access_denied is not defined',
      }),
      null,
    );
    assert.equal(
      expectedAuthRejectionReason({
        flow: 'oauth_provider_error',
        code: 'server_error',
        errorCode: 'unexpected_failure',
        message: 'Unable to exchange external code',
      }),
      null,
    );
    assert.equal(
      expectedAuthRejectionReason({
        flow: 'oauth_provider_error',
        code: 'access_denied',
        errorCode: 'unexpected_failure',
        message: 'Unable to exchange external code',
      }),
      null,
    );
    assert.equal(
      expectedAuthRejectionReason({
        flow: 'oauth_no_email',
        code: 'facebook',
        message: 'facebook returned a session with no email address',
      }),
      null,
    );
    assert.equal(
      expectedAuthRejectionReason({
        errorName: 'AuthApiError',
        code: 'unexpected_failure',
        message: 'Database error finding user',
      }),
      null,
    );
  });

  test('reportAuthError and reportClientCrash drop expected auth rejections on the client while dispatching real crashes', async () => {
    const authFetchCalls = [];
    const authErrorsMod = await loadVmModule(
      'src/lib/authErrors.js',
      { './expectedAuthRejections.mjs': { expectedAuthRejectionReason } },
      {
        window: { location: { href: 'https://smarter.poker/auth/login' } },
        fetch: async (url, init) => {
          authFetchCalls.push({ url, body: JSON.parse(init.body) });
          return { ok: true };
        },
      },
    );

    authErrorsMod.reportAuthError('login_form_submit', {
      name: 'AuthApiError',
      code: 'invalid_credentials',
      message: 'Invalid login credentials',
    });
    authErrorsMod.reportAuthError('oauth_provider_error', {
      code: 'access_denied',
      message: 'Permissions error',
    });
    authErrorsMod.reportAuthError('magic_link_send', {
      code: 'over_email_send_rate_limit',
      message: 'Email rate limit exceeded',
    });
    assert.equal(authFetchCalls.length, 0, 'expected auth rejections must not POST /api/auth/log-client-error');

    authErrorsMod.reportAuthError('oauth_provider_error', {
      code: 'server_error',
      error_code: 'unexpected_failure',
      message: 'Unable to exchange external code',
    });
    assert.equal(authFetchCalls.length, 1, 'genuine OAuth server_error must still POST /api/auth/log-client-error');
    assert.equal(authFetchCalls[0].body.code, 'server_error');

    const crashFetchCalls = [];
    const reportCrashMod = await loadVmModule(
      'src/lib/reportClientCrash.js',
      { './expectedAuthRejections.mjs': { expectedAuthRejectionReason } },
      {
        window: {
          parent: null,
          location: { pathname: '/auth/login', href: 'https://smarter.poker/auth/login' },
        },
        navigator: { userAgent: 'UnitTest' },
        fetch: async (url, init) => {
          crashFetchCalls.push({ url, body: JSON.parse(init.body) });
          return { ok: true };
        },
      },
    );

    reportCrashMod.reportClientCrash({
      boundary: 'page',
      section: 'login',
      error: Object.assign(new Error('Invalid login credentials'), {
        name: 'AuthApiError',
        code: 'invalid_credentials',
      }),
      componentStack: '',
    });
    assert.equal(crashFetchCalls.length, 0, 'reportClientCrash must not POST expected invalid_credentials');

    reportCrashMod.reportClientCrash({
      boundary: 'page',
      section: 'login',
      error: new TypeError("Cannot read properties of null (reading 'user')"),
      componentStack: '\n    in LoginPage',
    });
    assert.equal(crashFetchCalls.length, 1, 'reportClientCrash must still POST genuine TypeError crashes');
    assert.equal(crashFetchCalls[0].body.errorName, 'TypeError');
  });

  test('/api/auth/log-client-error and /api/client-crash drop expected auth rejections before inserting into client_crash_log while persisting real crashes', async () => {
    const authInserted = [];
    const logClientErrorRoute = await loadVmModule('pages/api/auth/log-client-error.js', {
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true },
      '../../../src/lib/crashSource.mjs': {
        nonProductionCrashReason: ({ url }) => nonProductionCrashReason({ url, env: { VERCEL_ENV: 'production' } }),
      },
      '../../../src/lib/expectedAuthRejections.mjs': { expectedAuthRejectionReason },
      '../../../src/lib/supabaseServerClient': {
        createClient: () => ({
          from(table) {
            assert.equal(table, 'client_crash_log');
            return {
              async insert(row) {
                authInserted.push(row);
                return { error: null };
              },
            };
          },
        }),
      },
    });

    for (const payload of [
      { flow: 'login_form_submit', code: 'invalid_credentials', message: 'Invalid login credentials', url: 'https://smarter.poker/auth/login' },
      { flow: 'oauth_provider_error', code: 'access_denied', message: 'access_denied', url: 'https://smarter.poker/auth/callback' },
      { flow: 'email_confirmation', code: 'otp_expired', message: 'Email link is invalid or has expired', url: 'https://smarter.poker/auth/callback' },
      { flow: 'login_form_submit', code: 'email_not_confirmed', message: 'Email not confirmed', url: 'https://smarter.poker/auth/login' },
      { flow: 'magic_link_send', code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded', url: 'https://smarter.poker/auth/login' },
    ]) {
      const res = mockRes();
      await logClientErrorRoute.default({ method: 'POST', headers: {}, body: payload }, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.ok, false);
      assert.match(res.body.reason, /^expected-auth:/);
    }
    assert.equal(authInserted.length, 0, 'zero expected auth rejections may be inserted into client_crash_log');

    const realAuthRes = mockRes();
    await logClientErrorRoute.default(
      {
        method: 'POST',
        headers: {},
        body: {
          flow: 'oauth_provider_error',
          code: 'server_error',
          error_code: 'unexpected_failure',
          message: 'Unable to exchange external code',
          url: 'https://smarter.poker/auth/callback',
        },
      },
      realAuthRes,
    );
    assert.equal(realAuthRes.body.ok, true);
    assert.equal(authInserted.length, 1, 'real OAuth exchange outage must still insert into client_crash_log');

    const crashInserted = [];
    const clientCrashRoute = await loadVmModule('pages/api/client-crash.js', {
      '../../src/lib/apiRateLimit': { applyRateLimit: () => true },
      '../../src/lib/crashSource.mjs': {
        nonProductionCrashReason: ({ url }) => nonProductionCrashReason({ url, env: { VERCEL_ENV: 'production' } }),
      },
      '../../src/lib/expectedAuthRejections.mjs': { expectedAuthRejectionReason },
      '../../src/lib/crashTriage.mjs': { buildPersistedCrashStack, enrichClientCrash },
      '../../src/lib/supabaseServerClient': {
        createClient: () => ({
          auth: { async getUser() { return { data: { user: null }, error: null }; } },
          from(table) {
            assert.equal(table, 'client_crash_log');
            return {
              async insert(row) {
                crashInserted.push(row);
                return { error: null };
              },
            };
          },
        }),
      },
    });

    const droppedRes = mockRes();
    await clientCrashRoute.default(
      {
        method: 'POST',
        headers: {},
        body: {
          boundary: 'page',
          route: '/auth/login',
          url: 'https://smarter.poker/auth/login',
          errorName: 'invalid_credentials',
          message: 'AuthApiError: Invalid login credentials',
        },
      },
      droppedRes,
    );
    assert.equal(droppedRes.statusCode, 200);
    assert.equal(droppedRes.body.ok, false);
    assert.equal(droppedRes.body.reason, 'expected-auth:invalid_credentials');
    assert.equal(crashInserted.length, 0);

    const realCrashRes = mockRes();
    await clientCrashRoute.default(
      {
        method: 'POST',
        headers: {},
        body: {
          boundary: 'page',
          route: '/hub/training',
          url: 'https://smarter.poker/hub/training',
          errorName: 'TypeError',
          message: "Cannot read properties of undefined (reading 'id')",
          stack: "TypeError: Cannot read properties of undefined (reading 'id')\n    at render (https://smarter.poker/_next/static/chunks/main.js:1:100)",
        },
      },
      realCrashRes,
    );
    assert.equal(realCrashRes.statusCode, 200);
    assert.equal(realCrashRes.body.ok, true);
    assert.equal(crashInserted.length, 1, 'genuine TypeError crash must be persisted in client_crash_log');
  });

  test('pages/auth/login.js and pages/auth/callback.js preserve inline user-facing auth feedback while gating crash telemetry', () => {
    const loginSrc = read('pages/auth/login.js');
    assert.match(
      loginSrc,
      /if\s*\(!isExpectedInvalidCredentials\)\s*\{\s*reportAuthError\('login_form_submit',\s*err\);\s*\}/,
    );
    assert.match(loginSrc, /Email Or Password Doesn't Match/);
    assert.match(loginSrc, /Please Confirm Your Email Before Signing In/);

    const callbackSrc = read('pages/auth/callback.js');
    assert.match(callbackSrc, /expectedAuthRejectionReason\(\{/);
    assert.match(callbackSrc, /return goLogin\(desc \|\| 'Sign-in failed\. Please try again\.', 'provider'\);/);
  });
});
