/**
 * World Hub /display/[slug] Always-Desktop Zero-Chrome TV Display Law Suite
 *
 * Regression locks for:
 *  1. pages/_app.js suppresses every global floating overlay/header/dock/prompt on isTvDisplayRoute
 *     and emits width=1920 desktop viewport meta for direct TV launches (preserving mobile viewport
 *     on non-TV routes and ?preview=1).
 *  2. tvViewportFit.mjs exact edge-to-edge 1920x1080 scaling math across 640x360, 854x480,
 *     960x484, 960x540, 1280x720, 1366x768, 1920x1080, 3840x2160, and portrait fallback.
 *  3. parseTvDisplayOptions hides staff toolbar on direct TV while supporting ?preview=1,
 *     ?controls=1, ?voice=1, and ?contrast=high.
 *  4. Cold-boot localStorage offline snapshot persistence, sanitization, corrupt-storage defense,
 *     and freshness label formatting.
 *  5. pages/display/[slug].js & TvDisplayErrorBoundary.jsx hardening contracts (dark error
 *     recovery, Wake Lock, remote fullscreen, auto-hide cursor, audio unlock pill, palette/copy).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TV_LOGICAL_WIDTH,
  TV_LOGICAL_HEIGHT,
  TV_SNAPSHOT_STORAGE_PREFIX,
  computeTvViewportFit,
  parseTvDisplayOptions,
  getTvSnapshotStorageKey,
  sanitizeTvSnapshot,
  saveTvDisplaySnapshot,
  loadTvDisplaySnapshot,
  formatTvFreshnessLabel,
} from '../src/lib/display/tvViewportFit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('pages/_app.js defines isTvDisplayRoute and suppresses every global floating chrome and header on /display/[slug]', () => {
  const app = read('pages/_app.js');

  assert.match(
    app,
    /const isTvDisplayRoute =\s*router\.pathname === '\/display\/\[slug\]'\s*\|\|\s*resolvedPath === '\/display'\s*\|\|\s*resolvedPath\.startsWith\('\/display\/'\)/,
    'pages/_app.js must define isTvDisplayRoute covering /display/[slug] and /display/*'
  );

  // Desktop viewport meta for Smart TV browsers on direct TV launch, mobile viewport preserved elsewhere
  assert.match(app, /const isTvDisplayPreview =/);
  assert.match(
    app,
    /isTvDisplayRoute && !isTvDisplayPreview\s*\?\s*'width=1920, viewport-fit=cover'\s*:\s*'width=device-width, initial-scale=1, viewport-fit=cover'/,
    'pages/_app.js must emit width=1920 viewport meta on direct TV routes and preserve width=device-width elsewhere'
  );

  // BottomNav suppression across all three state expressions
  assert.match(app, /const bottomNavRouteConfig =\s*isTvDisplayRoute \|\|/);
  assert.match(app, /const bottomNavConfig = suppressWorldFooterOnMarketplaceStore \|\| isTvDisplayRoute/);
  assert.match(app, /const showBottomNav = Boolean\(\s*!isTvDisplayRoute &&/);

  // Header suppression (folded into hubPageNeedsHeader so the Hub header ownership law stays satisfied)
  assert.match(app, /const hubPageNeedsHeader =\s*HUB_ROUTES_WITHOUT_SHARED_HEADER\.has\(router\.pathname\)\s*&&\s*!isTvDisplayRoute/);
  assert.match(app, /\{hubPageNeedsHeader && <UniversalHeader \/>\}/);

  // Every global floating overlay / dock / toast / prompt must be gated by !isTvDisplayRoute
  const mustBeGated = [
    { name: 'GuestConversionBar', re: /!isTvDisplayRoute[\s\S]{0,300}<GuestConversionBar \/>/ },
    { name: 'SmarterQuickSignupSheet', re: /!isTvDisplayRoute[\s\S]{0,360}<SmarterQuickSignupSheet \/>/ },
    { name: 'SmarterEngagedConversionPrompt', re: /!isTvDisplayRoute[\s\S]{0,420}<SmarterEngagedConversionPrompt \/>/ },
    { name: 'SmarterUnlockedWelcomeBanner', re: /!isTvDisplayRoute[\s\S]{0,480}<SmarterUnlockedWelcomeBanner \/>/ },
    { name: 'WorldCommandDock', re: /!isTvDisplayRoute[\s\S]{0,120}<WorldCommandDock \/>/ },
    { name: 'ActivePokerSeatLink', re: /!isTvDisplayRoute[\s\S]{0,180}<ActivePokerSeatLink \/>/ },
    { name: 'MessengerDockHost', re: /!isTvDisplayRoute[\s\S]{0,220}<MessengerDockHost \/>/ },
    { name: 'OfflineBar', re: /!isTvDisplayRoute[\s\S]{0,180}<OfflineBar \/>/ },
    { name: 'NewsletterCaptureBar', re: /!isTvDisplayRoute[\s\S]{0,180}<NewsletterCaptureBar \/>/ },
    { name: 'TutorialProvider', re: /!isTvDisplayRoute[\s\S]{0,120}<TutorialProvider \/>/ },
    { name: 'CelebrationManager', re: /!isTvDisplayRoute[\s\S]{0,220}<CelebrationManager \/>/ },
    { name: 'DiamondToast', re: /!isTvDisplayRoute[\s\S]{0,420}<DiamondToast \/>/ },
    { name: 'ToastContainer', re: /!isTvDisplayRoute[\s\S]{0,620}<ToastContainer \/>/ },
    { name: 'GlobalPageOverlay', re: /!isTvDisplayRoute\s*&&\s*\(\s*<>[\s\S]*?<GlobalPageOverlay \/>[\s\S]*?<\/>\s*\)/ },
    { name: 'GlobalNotificationPrompt', re: /!isTvDisplayRoute[\s\S]{0,240}<GlobalNotificationPrompt \/>/ },
    { name: 'PWAInstallPrompt', re: /!isTvDisplayRoute[\s\S]{0,220}<PWAInstallPrompt \/>/ },
    { name: 'ProactiveHelp', re: /!isTvDisplayRoute[\s\S]{0,180}<ProactiveHelp\b/ },
    { name: 'DeferredJarvisPanel', re: /!isTvDisplayRoute[\s\S]{0,180}<DeferredJarvisPanel\b/ },
    { name: 'GlobalPiPManager', re: /!isTvDisplayRoute[\s\S]{0,180}<GlobalPiPManager \/>/ },
    { name: 'WelcomeModalGate', re: /!isTvDisplayRoute[\s\S]{0,80}<WelcomeModalGate \/>/ },
    { name: 'EasterEggWatcher', re: /!isTvDisplayRoute[\s\S]{0,200}<EasterEggWatcher \/>/ },
    { name: 'PassportVisit', re: /!isTvDisplayRoute[\s\S]{0,160}<PassportVisit \/>/ },
  ];

  for (const item of mustBeGated) {
    assert.match(app, item.re, `pages/_app.js must suppress ${item.name} when isTvDisplayRoute is true`);
  }
});

test('computeTvViewportFit scales every target landscape TV resolution edge-to-edge and keeps 1920x1080 native', () => {
  const landscapeCases = [
    { vw: 640, vh: 360, expectedMode: 'scaled', expectedScale: 640 / 1920 },
    { vw: 854, vh: 480, expectedMode: 'scaled', expectedScale: 480 / 1080 },
    { vw: 960, vh: 484, expectedMode: 'scaled', expectedScale: 484 / 1080 },
    { vw: 960, vh: 540, expectedMode: 'scaled', expectedScale: 0.5 },
    { vw: 1280, vh: 720, expectedMode: 'scaled', expectedScale: 1280 / 1920 },
    { vw: 1366, vh: 768, expectedMode: 'scaled', expectedScale: 768 / 1080 },
    { vw: 1920, vh: 1080, expectedMode: 'native', expectedScale: 1 },
    { vw: 3840, vh: 2160, expectedMode: 'scaled', expectedScale: 2 },
  ];

  for (const c of landscapeCases) {
    const fit = computeTvViewportFit({ viewportWidth: c.vw, viewportHeight: c.vh });
    assert.equal(fit.mode, c.expectedMode, `${c.vw}x${c.vh} mode`);
    assert.equal(fit.isLandscape, true, `${c.vw}x${c.vh} isLandscape`);
    assert.ok(
      Math.abs(fit.scale - c.expectedScale) < 1e-6,
      `${c.vw}x${c.vh} scale ${fit.scale} !== ${c.expectedScale}`
    );
    assert.ok(fit.canvasWidth >= TV_LOGICAL_WIDTH, `${c.vw}x${c.vh} canvasWidth >= 1920`);
    assert.ok(fit.canvasHeight >= TV_LOGICAL_HEIGHT, `${c.vw}x${c.vh} canvasHeight >= 1080`);
    assert.ok(Math.abs(fit.scaledWidth - c.vw) <= 1, `${c.vw}x${c.vh} scaledWidth fills viewport`);
    assert.ok(Math.abs(fit.scaledHeight - c.vh) <= 1, `${c.vw}x${c.vh} scaledHeight fills viewport`);
  }

  // Portrait phone falls back to stacked portrait mode without horizontal scaling
  const portrait = computeTvViewportFit({ viewportWidth: 390, viewportHeight: 844 });
  assert.equal(portrait.mode, 'portrait');
  assert.equal(portrait.isLandscape, false);
  assert.equal(portrait.scale, 1);

  // Invalid dimensions fail safe to native 1920x1080
  const invalid = computeTvViewportFit({ viewportWidth: 0, viewportHeight: NaN });
  assert.equal(invalid.mode, 'native');
  assert.equal(invalid.scale, 1);
  assert.equal(invalid.canvasWidth, 1920);
  assert.equal(invalid.canvasHeight, 1080);
});

test('parseTvDisplayOptions hides staff toolbar on direct TV and honors query flags', () => {
  assert.deepEqual(parseTvDisplayOptions({ slug: 'club-jaqk' }, '/display/club-jaqk'), {
    isPreview: false,
    showControls: false,
    initialVoice: false,
    initialHighContrast: false,
  });

  assert.deepEqual(parseTvDisplayOptions({ slug: 'club-jaqk', preview: '1' }, '/display/club-jaqk?preview=1'), {
    isPreview: true,
    showControls: true,
    initialVoice: false,
    initialHighContrast: false,
  });

  assert.deepEqual(parseTvDisplayOptions({}, '/display/club-jaqk?controls=1&voice=1&contrast=high'), {
    isPreview: false,
    showControls: true,
    initialVoice: true,
    initialHighContrast: true,
  });

  assert.deepEqual(parseTvDisplayOptions({}, '/display/club-jaqk?voice=1&contrast=high'), {
    isPreview: false,
    showControls: false,
    initialVoice: true,
    initialHighContrast: true,
  });
});

test('Offline snapshot cache persists sanitized board state, survives outages, and computes accurate freshness labels', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
  };

  assert.equal(getTvSnapshotStorageKey('Club-JAQK'), `${TV_SNAPSHOT_STORAGE_PREFIX}club-jaqk`);
  assert.equal(getTvSnapshotStorageKey(''), null);

  const t0 = Date.parse('2026-12-12T20:00:00.000Z');
  const clubInput = {
    id: 'club-1',
    name: 'Club JAQK',
    slug: 'club-jaqk',
    city: 'Houston',
    state: 'TX',
    venue_id: 2442,
    access_token: 'secret-must-not-persist',
  };
  const floorInput = {
    games: [{ id: 'g1', stakes: '1/3', game_type: 'NLH' }],
    waitlists: [{ key: 'nlh-1-3', label: '1/3 NLH', count: 2, players: [] }],
    summary: { tables_running: 4, open_seats: 3, total_waiting: 2 },
    high_hands: [],
    high_hand_ticker: null,
    progressive_jackpots: [{ id: 'jp1', name: 'Bad Beat', current_amount: 12500 }],
    active_tournaments: [],
    interest_signals: [],
    room_open: true,
    venue_id: 2442,
    private_host_email: 'must-strip@example.com',
  };

  const sanitized = sanitizeTvSnapshot(clubInput, floorInput, t0);
  assert.equal('access_token' in sanitized.club, false);
  assert.equal('private_host_email' in sanitized.floor, false);

  assert.equal(saveTvDisplaySnapshot('club-jaqk', clubInput, floorInput, mockStorage, t0), true);
  const loaded = loadTvDisplaySnapshot('club-jaqk', mockStorage, t0 + 5 * 60 * 1000);
  assert.ok(loaded);
  assert.equal(loaded.club.name, 'Club JAQK');
  assert.equal(loaded.floor.summary.tables_running, 4);
  assert.equal(loaded.floor.progressive_jackpots[0].current_amount, 12500);
  assert.equal(loaded.savedAt, t0);
  assert.equal(loaded.ageMs, 5 * 60 * 1000);

  // Freshness labels
  assert.equal(formatTvFreshnessLabel(t0, t0 + 20 * 1000, { offline: true }), 'Updated Just Now · Offline');
  assert.equal(formatTvFreshnessLabel(t0, t0 + 7 * 60 * 1000, { offline: true }), 'Updated 7 Min Ago · Offline');
  assert.equal(formatTvFreshnessLabel(t0, t0 + 2 * 60 * 60 * 1000, { offline: true }), 'Updated 2 Hr Ago · Offline');
  assert.equal(formatTvFreshnessLabel(t0, t0 + 3 * 60 * 1000, { offline: false }), 'Updated 3 Min Ago');

  // Corrupt JSON, expired snapshots, and blocked storage fail safe
  mockStorage.setItem(getTvSnapshotStorageKey('bad-json'), '{not-json');
  assert.equal(loadTvDisplaySnapshot('bad-json', mockStorage, t0), null);
  assert.equal(loadTvDisplaySnapshot('club-jaqk', mockStorage, t0 + 10 * 24 * 60 * 60 * 1000), null);

  const throwingStorage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
  };
  assert.equal(saveTvDisplaySnapshot('club-jaqk', clubInput, floorInput, throwingStorage, t0), false);
  assert.equal(loadTvDisplaySnapshot('club-jaqk', throwingStorage, t0), null);
});

test('pages/display/[slug].js and TvDisplayErrorBoundary enforce TV hardening, zero banned hues, zero em-dashes, and zero tildes', () => {
  const tv = read('pages/display/[slug].js');
  const boundary = read('src/components/display/TvDisplayErrorBoundary.jsx');
  const helper = read('src/lib/display/tvViewportFit.mjs');

  assert.match(tv, /TvDisplayErrorBoundary/);
  assert.match(tv, /data-testid="room-wall-tv-display"/);
  assert.match(tv, /data-tv-stage-canvas=\{stageFit\.mode\}/);
  assert.match(tv, /ResizeObserver/);
  assert.match(tv, /visualViewport/);
  assert.match(tv, /fullscreenchange/);
  assert.match(tv, /navigator\.wakeLock/);
  assert.match(tv, /requestFullscreen\(\{ navigationUI: 'hide' \}\)/);
  assert.match(tv, /cursor:\s*!isPreview && cursorHidden \? 'none' : 'default'/);
  assert.match(tv, /overscrollBehavior:\s*'none'/);
  assert.match(tv, /WebkitTouchCallout:/);
  assert.match(tv, /data-testid="tv-offline-freshness"/);
  assert.match(tv, /data-testid="tv-audio-unlock-pill"/);
  assert.match(tv, /Press OK \/ Tap To Enable Audio/);
  assert.match(boundary, /data-testid="tv-display-error-recovery"/);
  assert.match(boundary, /background:\s*'#060D1A'/);
  assert.match(boundary, /window\.sessionStorage/);

  const bannedHues = /#(?:eab308|f59e0b|fbbf24|fde047|a855f7|8b5cf6|c084fc|ec4899|f472b6|d946ef|ff00ff)/i;
  for (const [name, src] of [
    ['pages/display/[slug].js', tv],
    ['src/components/display/TvDisplayErrorBoundary.jsx', boundary],
    ['src/lib/display/tvViewportFit.mjs', helper],
  ]) {
    assert.doesNotMatch(src, bannedHues, `${name} must stay within approved dark-console palette`);
    assert.doesNotMatch(src, /\u2014/, `${name} must not contain em-dashes`);
    assert.doesNotMatch(src, /~\{?\d/, `${name} must not contain tilde approximations`);
  }
});
