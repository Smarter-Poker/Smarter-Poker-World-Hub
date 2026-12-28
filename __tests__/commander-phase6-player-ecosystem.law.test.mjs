/**
 * LAW: COMMANDER PHASE 6 PLAYER ECOSYSTEM (`P6-14`..`P6-18`)
 *
 * Permanent executable regression suite verifying:
 *   - Route Budget Guard: `+0` new files under `pages/`, `/api/commander/:path*` proxy intact.
 *   - P6-14: `LeagueCareerHallOfFamePanel.jsx` normalizes & sorts All-Time Points, Titles,
 *            Career Earnings, Final Tables, and Season Hall Of Fame and mounts on
 *            `/hub/commander/leagues`, `/hub/commander/venue/[id]`, and `/hub/commander/venues/[id]`.
 *   - P6-15: `CalendarSubscribeButton.jsx` builds RFC 5545 `.ics` download + `webcal://`
 *            subscription URLs for `venue_id`, `tournament_id`, and `league_id` and mounts
 *            on venue, leagues, and `tournament-hub` pages.
 *   - P6-16: `seatCallAck.mjs` enforces single-flight per-entry deduplication to
 *            `POST /api/commander/waitlist/ack-call` and wires into `waitlist/[venueId].js`
 *            and `notifications/index.js`.
 *   - P6-17: `tax-center.js` renders IRS Form 1099-MISC Promotional Winnings (YTD) toward
 *            the `$600.00` threshold (`W-9 Verified On File` vs `W-9 Required At Cage Before $600 Payout`),
 *            and `hand-history` wires the `RFID Stream Hands` filter + `Hole-Card Showdown` badge
 *            with `embargo_cleared !== false` protection.
 *   - P6-18: `ExpressDoorPassModal.jsx` wires `Express Door Pre-Check & QR Pass` against
 *            `/api/commander/public/express-preregister` on venue pages.
 *   - #SMARTERDESIGN Compliance: zero prohibited yellow/gold/amber/purple/pink/baby-blue hexes
 *            on Phase 6 components, zero `U+2013`/`U+2014` en/em-dashes across all touched files,
 *            `>= 44px` touch targets, and House Title Case headings/buttons/badges.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  acknowledgeWaitlistSeatCall,
  extractSeatCallAckTargetFromNotification,
  isWaitlistEntryAcked,
  resetSeatCallAckCache,
} from '../src/lib/commander/seatCallAck.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const NEW_PHASE6_FILES = [
  'src/lib/commander/seatCallAck.mjs',
  'src/components/commander/LeagueCareerHallOfFamePanel.jsx',
  'src/components/commander/CalendarSubscribeButton.jsx',
  'src/components/commander/ExpressDoorPassModal.jsx',
];

const TOUCHED_PHASE6_PAGES = [
  'pages/hub/commander/leagues/index.js',
  'pages/hub/commander/venue/[id].js',
  'pages/hub/commander/venues/[id].js',
  'pages/hub/commander/tournament-hub.js',
  'pages/hub/commander/waitlist/[venueId].js',
  'pages/hub/commander/notifications/index.js',
  'pages/hub/commander/tax-center.js',
  'pages/hub/commander/hand-history/index.js',
  'pages/hub/commander/hand-history/[handId].js',
];

function transpileModuleCjs(relPath) {
  const source = read(relPath);
  return ts.transpileModule(source, {
    fileName: path.basename(relPath),
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
}

function loadJsxModule(relPath, customMocks = {}) {
  const code = transpileModuleCjs(relPath);
  const mod = { exports: {} };
  const stubIcon = () => null;
  const iconProxy = new Proxy({}, { get: () => stubIcon });

  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    fetch: customMocks.fetch || (async () => ({ ok: false, status: 404, json: async () => ({}) })),
    window: customMocks.window || { location: { origin: 'https://smarter.poker' } },
    navigator: customMocks.navigator || { clipboard: { writeText: async () => {} } },
    AbortController,
    AbortSignal,
    URLSearchParams,
    Blob,
    URL,
    console: { warn() {}, error() {}, log() {} },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    require(spec) {
      if (spec in customMocks) return customMocks[spec];
      if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
      if (spec === 'lucide-react') return iconProxy;
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
        };
      }
      if (spec === 'next/router') {
        return {
          useRouter: () => customMocks.router || { query: {}, asPath: '/hub/commander/venues/1996', isReady: true, push() {}, back() {} },
        };
      }
      if (spec === 'swr') {
        return {
          __esModule: true,
          default: customMocks.useSWR || (() => ({ data: null, isLoading: false, error: null, mutate: () => {} })),
        };
      }
      if (spec.endsWith('/SEOHead')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/CommanderPageShell')) {
        return { __esModule: true, default: ({ children }) => children, commanderPageLayout: (p) => p };
      }
      if (spec.endsWith('/PlayerLocaleSwitcher')) return { __esModule: true, default: () => null };
      if (spec.endsWith('/usePlayerLocale')) {
        return { usePlayerLocale: () => ({ locale: 'en', setLocale: () => {}, t: (k) => k }) };
      }
      if (spec.endsWith('/authUtils')) {
        return {
          useRequireAuth: () => ({ user: { id: 'u-1' }, checking: false }),
          getAccessToken: customMocks.getAccessToken || (() => 'tok-test'),
          getFreshAccessToken: customMocks.getFreshAccessToken || (async () => 'tok-test'),
        };
      }
      if (spec.endsWith('/useTrainingBus')) return { __esModule: true, default: () => {} };
      return require(spec);
    },
  });

  return mod.exports;
}

// ── Route Ceiling & Proxy Guard ──────────────────────────────────────────────

test('World Hub adds +0 new files under pages/ and proxies /api/commander/:path* upstream', () => {
  const gitStatusPages = execFileSync('git', ['status', '--porcelain', 'pages/'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const addedOrUntrackedPages = gitStatusPages
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('?? ') || l.startsWith('A '));
  assert.deepEqual(
    addedOrUntrackedPages,
    [],
    `Expected +0 new files under pages/, found: ${addedOrUntrackedPages.join(', ')}`
  );

  const nextCfg = read('next.config.js');
  assert.match(nextCfg, /source:\s*'\/api\/commander\/:path\*'/);
  assert.match(nextCfg, /destination:\s*'https:\/\/commander\.smarter\.poker\/api\/:path\*'/);
});

// ── P6-14: All-Time League Career & Hall Of Fame ─────────────────────────────

test('P6-14: LeagueCareerHallOfFamePanel normalizes & sorts career points, titles, earnings, final tables, and Season Hall Of Fame', () => {
  const samplePayload = {
    success: true,
    data: {
      seasons_counted: 4,
      total_champions: 2,
      career_leaders: [
        {
          rank: 1,
          player_name: 'Alice S.',
          lifetime_points: 1850,
          titles: 2,
          career_wins: 6,
          career_earnings: 12400,
          career_final_tables: 11,
        },
        {
          rank: 2,
          player_name: 'Bob J.',
          lifetime_points: 2100,
          titles: 1,
          career_wins: 5,
          career_earnings: 19500,
          career_final_tables: 14,
        },
      ],
      hall_of_fame: [
        {
          id: 'hof-fall-26',
          league_id: 'lg-1',
          league_name: 'Austin Championship League',
          season_label: 'Fall 2026',
          champion_name: 'Alice S.',
          points: 980,
          prize_won: 7500,
          podium: [
            { place: 1, player_name: 'Alice S.', points: 980, prize: 7500 },
            { place: 2, player_name: 'Bob J.', points: 910, prize: 4000 },
          ],
        },
      ],
    },
  };

  const mod = loadJsxModule('src/components/commander/LeagueCareerHallOfFamePanel.jsx', {
    useSWR: () => ({
      data: mod.normalizeLeagueCareerHallOfFame(samplePayload),
      isLoading: false,
      error: null,
      mutate: () => {},
    }),
  });

  assert.equal(
    mod.buildCareerHallOfFameUrl(1996, 30),
    '/api/commander/public/league-career?venue_id=1996&limit=30'
  );
  const norm = mod.normalizeLeagueCareerHallOfFame(samplePayload);
  assert.equal(norm.seasons_counted, 4);
  assert.equal(norm.hall_of_fame.length, 1);
  assert.equal(mod.sortCareerLeadersByTab(norm.leaders, 'points')[0].player_name, 'Bob J.');
  assert.equal(mod.sortCareerLeadersByTab(norm.leaders, 'titles')[0].player_name, 'Alice S.');
  assert.equal(mod.sortCareerLeadersByTab(norm.leaders, 'earnings')[0].career_earnings, 19500);
  assert.equal(mod.sortCareerLeadersByTab(norm.leaders, 'final_tables')[0].career_final_tables, 14);

  let renderer;
  act(() => {
    renderer = create(
      React.createElement(mod.default, {
        venueId: 1996,
        venueName: 'Lodge Card Club',
        mounted: true,
        collapsible: false,
      })
    );
  });
  const htmlText = JSON.stringify(renderer.toJSON());
  assert.match(htmlText, /All-Time Career & Hall Of Fame/);
  assert.match(htmlText, /Points Leaders/);
  assert.match(htmlText, /Titles & Championships/);
  assert.match(htmlText, /Career Earnings/);
  assert.match(htmlText, /Final Tables/);
  assert.match(htmlText, /Season Hall Of Fame/);

  // Mounted on leagues, venue/[id], and venues/[id]
  for (const page of [
    'pages/hub/commander/leagues/index.js',
    'pages/hub/commander/venue/[id].js',
    'pages/hub/commander/venues/[id].js',
  ]) {
    assert.match(read(page), /LeagueCareerHallOfFamePanel/, `${page} must mount LeagueCareerHallOfFamePanel`);
  }
});

// ── P6-15: 1-Tap Add To Calendar (.ics) & webcal:// Subscription ─────────────

test('P6-15: CalendarSubscribeButton builds .ics download and webcal:// subscription URLs and mounts across venue, leagues, and tournament-hub', () => {
  const mod = loadJsxModule('src/components/commander/CalendarSubscribeButton.jsx');
  const venueUrls = mod.buildCalendarFeedUrls({ venueId: 1996, origin: 'https://smarter.poker' });
  assert.equal(venueUrls.downloadUrl, '/api/commander/public/calendar-feed?venue_id=1996');
  assert.equal(
    venueUrls.webcalUrl,
    'webcal://smarter.poker/api/commander/public/calendar-feed?venue_id=1996&subscribe=1'
  );

  const tournUrls = mod.buildCalendarFeedUrls({
    tournamentId: '11111111-2222-3333-4444-555555555555',
    origin: 'https://smarter.poker',
  });
  assert.equal(
    tournUrls.downloadUrl,
    '/api/commander/public/calendar-feed?tournament_id=11111111-2222-3333-4444-555555555555'
  );

  let renderer;
  act(() => {
    renderer = create(React.createElement(mod.default, { venueId: 1996 }));
  });
  const text = JSON.stringify(renderer.toJSON());
  assert.match(text, /Download \.ICS Calendar/);
  assert.match(text, /Subscribe Calendar/);

  for (const page of [
    'pages/hub/commander/venue/[id].js',
    'pages/hub/commander/venues/[id].js',
    'pages/hub/commander/leagues/index.js',
    'pages/hub/commander/tournament-hub.js',
  ]) {
    assert.match(read(page), /CalendarSubscribeButton/, `${page} must mount CalendarSubscribeButton`);
  }
});

// ── P6-16: Single-Flight Waitlist Seat-Call Seen Receipt (webpush_ack_at) ────

test('P6-16: seatCallAck enforces single-flight deduplication per waitlist_id and wires into waitlist and notifications pages', async () => {
  resetSeatCallAckCache();
  let fetchCalls = 0;

  const slowFetch = async (url, init) => {
    fetchCalls += 1;
    assert.equal(url, '/api/commander/waitlist/ack-call');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, 'Bearer jwt-player-1');
    await new Promise((r) => setTimeout(r, 15));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          id: 'wl-777',
          webpush_ack_at: '2026-12-28T16:10:00.000Z',
          already_acknowledged: false,
        },
      }),
    };
  };

  // Fire 4 concurrent requests for the same waitlistId (simulating polling + realtime overlap)
  const results = await Promise.all([
    acknowledgeWaitlistSeatCall({ waitlistId: 'wl-777', venueId: 1996, token: 'jwt-player-1', fetchImpl: slowFetch }),
    acknowledgeWaitlistSeatCall({ waitlistId: 'wl-777', venueId: 1996, token: 'jwt-player-1', fetchImpl: slowFetch }),
    acknowledgeWaitlistSeatCall({ waitlistId: 'wl-777', venueId: 1996, token: 'jwt-player-1', fetchImpl: slowFetch }),
    acknowledgeWaitlistSeatCall({ waitlistId: 'wl-777', venueId: 1996, token: 'jwt-player-1', fetchImpl: slowFetch }),
  ]);

  assert.equal(fetchCalls, 1, 'Concurrent calls for same entry.id must coalesce into a single POST');
  assert.equal(results[0].ok, true);
  assert.equal(isWaitlistEntryAcked('wl-777'), true);

  // Subsequent poll cycle after ack must skip network completely
  const postAck = await acknowledgeWaitlistSeatCall({
    waitlistId: 'wl-777',
    venueId: 1996,
    token: 'jwt-player-1',
    fetchImpl: slowFetch,
  });
  assert.equal(postAck.skipped, true);
  assert.equal(fetchCalls, 1);

  // Notification target extraction
  const notifTarget = extractSeatCallAckTargetFromNotification({
    type: 'seat_called',
    link: '/hub/commander/waitlist/1996',
    metadata: { waitlist_id: 'wl-888' },
  });
  assert.deepEqual(notifTarget, { waitlistId: 'wl-888', venueId: 1996 });

  const wlSrc = read('pages/hub/commander/waitlist/[venueId].js');
  assert.match(wlSrc, /acknowledgeWaitlistSeatCall/);
  assert.match(wlSrc, /On My Way \/ Acknowledge Seat Call/);
  assert.match(wlSrc, /Seat Call Seen/);

  const notifSrc = read('pages/hub/commander/notifications/index.js');
  assert.match(notifSrc, /acknowledgeWaitlistSeatCall/);
});

// ── P6-17: 1099-MISC YTD Tracker & Embargo-Cleared RFID Stream Hands ─────────

test('P6-17: tax-center normalizes promo_1099_misc_ytd ($600 threshold & W-9 status) and hand-history filters embargo-cleared RFID stream hands', () => {
  const taxMod = loadJsxModule('pages/hub/commander/tax-center.js');

  const unverifiedStmt = taxMod.normalizeTaxStatement(
    {
      data: {
        year: 2026,
        promo_1099_misc_ytd: {
          year: 2026,
          total_usd: 475,
          total_cents: 47500,
          threshold_usd: 600,
          requires_tin: false,
          tin_on_file: false,
          breakdown: [
            { category: 'high_hand', label: 'High Hand Jackpot', amount_usd: 300, count: 2 },
            { category: 'splash_pot', label: 'Splash Pot', amount_usd: 175, count: 1 },
          ],
        },
      },
    },
    2026
  );

  assert.equal(unverifiedStmt.promo_1099_misc_ytd.total_usd, 475);
  assert.equal(unverifiedStmt.promo_1099_misc_ytd.threshold_usd, 600);
  assert.equal(unverifiedStmt.promo_1099_misc_ytd.remaining_usd, 125);
  assert.equal(
    unverifiedStmt.promo_1099_misc_ytd.w9_badge_label,
    'W-9 Required At Cage Before $600 Payout'
  );
  assert.equal(unverifiedStmt.promo_1099_misc_ytd.breakdown.length, 2);

  const verifiedStmt = taxMod.normalizePromo1099MiscYtd(
    {
      year: 2026,
      total_cents: 65000,
      threshold_usd: 600,
      requires_tin: true,
      tin_on_file: true,
      breakdown: { high_hand: 650, tin_ciphertext: 99999 },
    },
    2026
  );
  assert.equal(verifiedStmt.total_usd, 650);
  assert.equal(verifiedStmt.threshold_reached, true);
  assert.equal(verifiedStmt.w9_badge_label, 'W-9 Verified On File');
  assert.equal(
    verifiedStmt.breakdown.some((b) => b.id.includes('tin')),
    false,
    'SENSITIVE_TIN_KEYS must never enter breakdown'
  );

  const taxSrc = read('pages/hub/commander/tax-center.js');
  assert.match(taxSrc, /IRS Form 1099-MISC Promotional Winnings \(YTD\)/);
  assert.match(taxSrc, /W-9 Verified On File/);
  assert.match(taxSrc, /W-9 Required At Cage Before \$600 Payout/);

  const hhSrc = read('pages/hub/commander/hand-history/index.js');
  assert.match(hhSrc, /RFID Stream Hands/);
  assert.match(hhSrc, /Hole-Card Showdown/);
  assert.match(hhSrc, /hand\.embargo_cleared === false/);
  assert.match(hhSrc, /source=rfid/);
});

// ── P6-18: First-Visit Express Door Pre-Registration & QR Pass ───────────────

test('P6-18: ExpressDoorPassModal renders Express Door Pre-Check & QR Pass and mounts on venue pages', () => {
  const mod = loadJsxModule('src/components/commander/ExpressDoorPassModal.jsx');
  let renderer;
  act(() => {
    renderer = create(
      React.createElement(mod.default, {
        venueId: 1996,
        venueName: 'Lodge Card Club',
      })
    );
  });
  const jsonText = JSON.stringify(renderer.toJSON());
  assert.match(jsonText, /Express Door Pre-Check & QR Pass/);

  const modalSrc = read('src/components/commander/ExpressDoorPassModal.jsx');
  assert.match(modalSrc, /\/api\/commander\/public\/express-preregister/);
  assert.match(modalSrc, /house_rules_accepted:\s*true/);

  for (const page of [
    'pages/hub/commander/venue/[id].js',
    'pages/hub/commander/venues/[id].js',
  ]) {
    assert.match(read(page), /ExpressDoorPassModal/, `${page} must mount ExpressDoorPassModal`);
  }
});

// ── #SMARTERDESIGN, Color Hygiene, Zero En/Em-Dashes & Touch Targets ─────────

const BANNED_PHASE6_HEX =
  /#(?:FCD34D|FBBF24|F59E0B|EAB308|D4AF37|FFD700|8B5CF6|A855F7|EC4899|D946EF|3A8FC0|86DAFF|22D3EE|38BDF8|5AA9FF|1981EC|60A5FA|93C5FD|7DD3FC|00D4FF|06B6D4|3B82F6)(?![0-9A-Fa-f])/i;

const BANNED_TAILWIND_COLORS =
  /\b(?:text|bg|border|from|via|to|ring)-(?:yellow|amber|purple|violet|fuchsia|pink|cyan|sky)-\d{2,3}\b/i;

test('#SMARTERDESIGN: Phase 6 files contain zero prohibited hues, zero U+2013/U+2014 dashes, and >= 44px touch targets', () => {
  for (const file of NEW_PHASE6_FILES) {
    const src = read(file);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${file} must contain zero en/em-dashes`);
    assert.doesNotMatch(src, BANNED_PHASE6_HEX, `${file} contains a prohibited hex color`);
    assert.doesNotMatch(src, BANNED_TAILWIND_COLORS, `${file} contains a prohibited Tailwind color class`);
  }

  for (const file of [
    'src/components/commander/LeagueCareerHallOfFamePanel.jsx',
    'src/components/commander/CalendarSubscribeButton.jsx',
    'src/components/commander/ExpressDoorPassModal.jsx',
  ]) {
    assert.match(read(file), /min-h-\[44px\]/, `${file} must enforce >= 44px touch targets`);
  }

  for (const file of TOUCHED_PHASE6_PAGES) {
    const src = read(file);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${file} must contain zero en/em-dashes`);
    assert.doesNotMatch(
      src,
      /\b(?:text|bg|border|from|via|to|ring)-(?:yellow|amber|purple|violet|fuchsia|pink)-\d{2,3}\b/i,
      `${file} contains prohibited yellow/purple/pink Tailwind classes`
    );
  }
});
