/**
 * World Hub /display/[slug] TV Display Parity Law & Unit Suite
 *
 * Regression locks for Item #7 (World Hub TV Display Parity):
 *  1. Portrait 1080x1920 vertical wall TV scaling (?orientation=portrait) inside 540x960,
 *     1080x1920, and other viewports while preserving 1920x1080 landscape default.
 *  2. Symmetric bezel overscan safe-area inset (?overscan=0..5 in 0.5% steps) with zero clipping.
 *  3. Day / Late-Night ambient luminance curve (resolveAmbientMode: day 07:00-19:59, night 20:00-06:59).
 *  4. Sponsor / Room promo rotation strip extraction, sanitization, empty hide, and 12s rotation math.
 *  5. Opt-in live high-hand chime new-leader detection (never on initial load, never throwing when
 *     AudioContext is unavailable/suspended) and strict direct-TV zero-button gating.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TV_PORTRAIT_LOGICAL_WIDTH,
  TV_PORTRAIT_LOGICAL_HEIGHT,
  PROMO_ROTATION_INTERVAL_MS,
  AMBIENT_PALETTES,
  normalizeTvOrientation,
  normalizeOverscanPct,
  parseTvParityOptions,
  computeTvStageFit,
  resolveAmbientMode,
  buildPromoRotationItems,
  getPromoRotationIndex,
  getHighHandLeaderSignature,
  detectNewHighHandLeader,
  playSoftCasinoChime,
} from '../src/lib/display/tvDisplayParity.mjs';
import { sanitizeTvSnapshot } from '../src/lib/display/tvViewportFit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('computeTvStageFit supports explicit 1080x1920 portrait wall TV while preserving 1920x1080 landscape', () => {
  // Portrait 540x960 -> exact 0.5x scale of 1080x1920 vertical wall canvas
  const p540 = computeTvStageFit({
    viewportWidth: 540,
    viewportHeight: 960,
    orientation: 'portrait',
  });
  assert.equal(p540.mode, 'portrait-scaled');
  assert.equal(p540.orientation, 'portrait');
  assert.equal(p540.isPortraitWall, true);
  assert.equal(p540.isLandscape, false);
  assert.equal(p540.canvasWidth, TV_PORTRAIT_LOGICAL_WIDTH);
  assert.equal(p540.canvasHeight, TV_PORTRAIT_LOGICAL_HEIGHT);
  assert.ok(Math.abs(p540.scale - 0.5) < 1e-6);
  assert.equal(p540.scaledWidth, 540);
  assert.equal(p540.scaledHeight, 960);
  assert.equal(p540.transform, 'scale(0.5)');

  // Native 1080x1920 portrait wall TV -> native without transform
  const p1080 = computeTvStageFit({
    viewportWidth: 1080,
    viewportHeight: 1920,
    orientation: 'portrait',
  });
  assert.equal(p1080.mode, 'portrait-native');
  assert.equal(p1080.orientation, 'portrait');
  assert.equal(p1080.isPortraitWall, true);
  assert.equal(p1080.scale, 1);
  assert.equal(p1080.transform, '');

  // Other portrait TV resolutions (720x1280, 1080x1800, 2160x3840) fit with zero overflow
  for (const [vw, vh] of [
    [720, 1280],
    [1080, 1800],
    [2160, 3840],
  ]) {
    const fit = computeTvStageFit({ viewportWidth: vw, viewportHeight: vh, orientation: 'portrait' });
    assert.equal(fit.mode, 'portrait-scaled');
    assert.equal(fit.isPortraitWall, true);
    assert.ok(fit.canvasWidth >= 1080, `${vw}x${vh} canvasWidth >= 1080`);
    assert.ok(fit.canvasHeight >= 1920, `${vw}x${vh} canvasHeight >= 1920`);
    assert.ok(fit.scaledWidth <= vw + 0.5, `${vw}x${vh} zero horizontal overflow`);
    assert.ok(fit.scaledHeight <= vh + 0.5, `${vw}x${vh} zero vertical overflow`);
  }

  // Landscape preview forcing ?orientation=portrait centers 1080x1920 cleanly without clipping
  const widePreview = computeTvStageFit({
    viewportWidth: 1280,
    viewportHeight: 720,
    orientation: 'portrait',
  });
  assert.equal(widePreview.mode, 'portrait-scaled');
  assert.equal(widePreview.canvasWidth, 1080);
  assert.equal(widePreview.canvasHeight, 1920);
  assert.ok(widePreview.offsetX > 0, 'centered horizontally in wide preview');
  assert.ok(widePreview.offsetX + widePreview.scaledWidth <= 1280.5);
  assert.ok(widePreview.offsetY + widePreview.scaledHeight <= 720.5);

  // Default landscape 1920x1080 & 960x540 remain intact
  const l1080 = computeTvStageFit({ viewportWidth: 1920, viewportHeight: 1080 });
  assert.equal(l1080.mode, 'native');
  assert.equal(l1080.orientation, 'landscape');
  assert.equal(l1080.isPortraitWall, false);
  assert.equal(l1080.scale, 1);
  assert.equal(l1080.transform, '');

  const l960 = computeTvStageFit({ viewportWidth: 960, viewportHeight: 540 });
  assert.equal(l960.mode, 'scaled');
  assert.equal(l960.orientation, 'landscape');
  assert.ok(Math.abs(l960.scale - 0.5) < 1e-6);
  assert.equal(l960.canvasWidth, 1920);
  assert.equal(l960.canvasHeight, 1080);

  // Auto orientation on narrow phone preserves responsive portrait stack
  const phone = computeTvStageFit({ viewportWidth: 390, viewportHeight: 844, orientation: 'auto' });
  assert.equal(phone.mode, 'portrait');
  assert.equal(phone.isPortraitWall, false);
  assert.equal(phone.scale, 1);
});

test('normalizeOverscanPct and computeTvStageFit enforce [0, 5] in 0.5% steps with symmetric safe-area insets', () => {
  assert.equal(normalizeOverscanPct(undefined), 0);
  assert.equal(normalizeOverscanPct(''), 0);
  assert.equal(normalizeOverscanPct('invalid'), 0);
  assert.equal(normalizeOverscanPct(-3), 0);
  assert.equal(normalizeOverscanPct(0), 0);
  assert.equal(normalizeOverscanPct(0.24), 0);
  assert.equal(normalizeOverscanPct(0.26), 0.5);
  assert.equal(normalizeOverscanPct(1.3), 1.5);
  assert.equal(normalizeOverscanPct('2.5%'), 2.5);
  assert.equal(normalizeOverscanPct(4.76), 5);
  assert.equal(normalizeOverscanPct(12), 5);

  // Landscape 960x540 with 2.5% overscan: insetX=24, insetY=13.5, safe=912x513, scale=0.475
  const landOverscan = computeTvStageFit({
    viewportWidth: 960,
    viewportHeight: 540,
    overscanPct: 2.5,
  });
  assert.equal(landOverscan.mode, 'scaled');
  assert.equal(landOverscan.overscanPct, 2.5);
  assert.equal(landOverscan.insetX, 24);
  assert.equal(landOverscan.insetY, 13.5);
  assert.equal(landOverscan.safeWidth, 912);
  assert.equal(landOverscan.safeHeight, 513);
  assert.ok(Math.abs(landOverscan.scale - 0.475) < 1e-6);
  assert.equal(landOverscan.scaledWidth, 912);
  assert.equal(landOverscan.scaledHeight, 513);
  assert.equal(landOverscan.transform, 'translate(24px, 13.5px) scale(0.475)');
  assert.equal(landOverscan.offsetX + landOverscan.scaledWidth + landOverscan.insetX, 960);
  assert.equal(landOverscan.offsetY + landOverscan.scaledHeight + landOverscan.insetY, 540);

  // Native 1920x1080 with 2.5% overscan switches to scaled with 0.95 scale and 48x27 inset
  const nativeOverscan = computeTvStageFit({
    viewportWidth: 1920,
    viewportHeight: 1080,
    overscanPct: 2.5,
  });
  assert.equal(nativeOverscan.mode, 'scaled');
  assert.equal(nativeOverscan.insetX, 48);
  assert.equal(nativeOverscan.insetY, 27);
  assert.ok(Math.abs(nativeOverscan.scale - 0.95) < 1e-6);

  // Portrait 540x960 with 5% max overscan: insetX=27, insetY=48, safe=486x864, scale=0.45
  const portOverscan = computeTvStageFit({
    viewportWidth: 540,
    viewportHeight: 960,
    orientation: 'portrait',
    overscanPct: 5,
  });
  assert.equal(portOverscan.mode, 'portrait-scaled');
  assert.equal(portOverscan.overscanPct, 5);
  assert.equal(portOverscan.insetX, 27);
  assert.equal(portOverscan.insetY, 48);
  assert.ok(Math.abs(portOverscan.scale - 0.45) < 1e-6);
  assert.equal(portOverscan.scaledWidth, 486);
  assert.equal(portOverscan.scaledHeight, 864);
  assert.equal(portOverscan.offsetX + portOverscan.scaledWidth + portOverscan.insetX, 540);
  assert.equal(portOverscan.offsetY + portOverscan.scaledHeight + portOverscan.insetY, 960);
});

test('resolveAmbientMode shifts luminance between day (07:00-19:59) and night (20:00-06:59) and honors explicit overrides', () => {
  // Explicit overrides ignore clock
  assert.equal(resolveAmbientMode('day', new Date('2026-12-13T08:00:00Z'), 'America/Chicago').mode, 'day');
  assert.equal(resolveAmbientMode('night', new Date('2026-12-13T18:00:00Z'), 'America/Chicago').mode, 'night');
  assert.equal(resolveAmbientMode('off', new Date('2026-12-13T08:00:00Z'), 'America/Chicago').mode, 'off');

  // America/Chicago in December is UTC-6:
  // 06:59 CST = 12:59 UTC -> night
  const preDawn = resolveAmbientMode('auto', new Date('2026-12-13T12:59:00Z'), 'America/Chicago');
  assert.equal(preDawn.mode, 'night');
  assert.equal(preDawn.hour, 6);

  // 07:00 CST = 13:00 UTC -> day
  const morning = resolveAmbientMode('auto', new Date('2026-12-13T13:00:00Z'), 'America/Chicago');
  assert.equal(morning.mode, 'day');
  assert.equal(morning.hour, 7);

  // 19:59 CST = 01:59 UTC next day -> day
  const dusk = resolveAmbientMode('auto', new Date('2026-12-14T01:59:00Z'), 'America/Chicago');
  assert.equal(dusk.mode, 'day');
  assert.equal(dusk.hour, 19);

  // 20:00 CST = 02:00 UTC next day -> night
  const nightStart = resolveAmbientMode('auto', new Date('2026-12-14T02:00:00Z'), 'America/Chicago');
  assert.equal(nightStart.mode, 'night');
  assert.equal(nightStart.hour, 20);

  // 02:15 CST = 08:15 UTC -> night (2 AM poker room dim curve)
  const twoAm = resolveAmbientMode('auto', new Date('2026-12-13T08:15:00Z'), 'America/Chicago');
  assert.equal(twoAm.mode, 'night');
  assert.equal(twoAm.hour, 2);
  assert.notEqual(twoAm.palette.bgMain, AMBIENT_PALETTES.day.bgMain);
  assert.match(twoAm.palette.canvasFilter, /brightness\(0\.86\)/);

  // Invalid timezone degrades gracefully without throwing
  const badTz = resolveAmbientMode('auto', new Date('2026-12-13T15:00:00Z'), 'Mars/Olympus');
  assert.ok(badTz.mode === 'day' || badTz.mode === 'night');
});

test('parseTvParityOptions parses orientation, overscan, ambient, and opt-in chime cleanly', () => {
  assert.equal(normalizeTvOrientation('portrait'), 'portrait');
  assert.equal(normalizeTvOrientation('1080x1920'), 'portrait');
  assert.equal(normalizeTvOrientation('landscape'), 'landscape');
  assert.equal(normalizeTvOrientation('unknown'), 'auto');

  assert.deepEqual(parseTvParityOptions({}, '/display/grand-victoria-casino'), {
    orientation: 'auto',
    overscanPct: 0,
    ambient: 'auto',
    initialChime: false,
  });

  assert.deepEqual(
    parseTvParityOptions({}, '/display/grand-victoria-casino?orientation=portrait&overscan=2.5&ambient=night&chime=1'),
    {
      orientation: 'portrait',
      overscanPct: 2.5,
      ambient: 'night',
      initialChime: true,
    }
  );

  assert.deepEqual(
    parseTvParityOptions({ overscan: '9', ambient: 'bogus', chime: 'false' }, '/display/test'),
    {
      orientation: 'auto',
      overscanPct: 5,
      ambient: 'auto',
      initialChime: false,
    }
  );
});

test('buildPromoRotationItems extracts active promos/announcements/tournaments/schedules, hides when empty, and rotates cleanly', () => {
  assert.equal(PROMO_ROTATION_INTERVAL_MS, 12000);
  assert.deepEqual(buildPromoRotationItems(null), []);
  assert.deepEqual(buildPromoRotationItems({}), []);
  assert.equal(getPromoRotationIndex(0, 0), -1);

  const nowMs = Date.parse('2026-12-13T03:00:00Z');
  const floor = {
    promotions: [
      { id: 'p1', name: '$500 Hourly High Hand', description: 'Quads Or Better Qualify', days_active: ['Fri', 'Sat'], start_time: '6PM', end_time: '2AM', is_active: true },
      { id: 'p2', name: 'Inactive Promo', description: 'Should Be Skipped', is_active: false },
    ],
    announcements: [
      { id: 'a1', title: 'New $2/$5 PLO Table Opening At 8 PM', content: 'Sign Up At The Brush Desk', expires_at: '2026-12-14T00:00:00Z' },
      { id: 'a2', title: 'Expired Notice', expires_at: '2026-12-10T00:00:00Z' },
    ],
    active_tournaments: [
      { id: 't1', name: 'Saturday Night Deepstack', buyin_amount: 300, guaranteed_pool: 15000, current_level: 5 },
    ],
    daily_schedule: [
      { id: 'd1', tournament_name: 'Sunday Deep Stack NLH', day_of_week: 'Sunday', start_time: '12:00PM', buy_in: 300, is_active: true, is_suppressed: false },
      { id: 'd2', tournament_name: 'Suppressed Event', is_suppressed: true },
    ],
    progressive_jackpots: [
      { id: 'j1', name: 'Bad Beat Jackpot', current_amount: 42500 },
    ],
  };

  const items = buildPromoRotationItems(floor, nowMs);
  assert.equal(items.length, 5);
  assert.equal(items[0].badge, 'ROOM PROMO');
  assert.equal(items[0].title, '$500 Hourly High Hand');
  assert.equal(items[1].badge, 'ANNOUNCEMENT');
  assert.equal(items[2].badge, 'TOURNAMENT');
  assert.equal(items[3].badge, 'SCHEDULE');
  assert.equal(items[4].badge, 'JACKPOT');
  assert.match(items[4].detail, /\$42,500/);

  assert.equal(getPromoRotationIndex(items.length, 0), 0);
  assert.equal(getPromoRotationIndex(items.length, 4), 4);
  assert.equal(getPromoRotationIndex(items.length, 5), 0);
  assert.equal(getPromoRotationIndex(items.length, 12), 2);

  // Offline snapshot sanitization retains safe promo fields and drops private keys
  const snap = sanitizeTvSnapshot(
    { id: 'c1', name: 'Test Club' },
    { ...floor, secret_promo_key: 'strip-me', timezone: 'America/Chicago' },
    nowMs
  );
  assert.equal('secret_promo_key' in snap.floor, false);
  assert.equal(snap.floor.promotions.length, 2);
  assert.equal(snap.floor.timezone, 'America/Chicago');
});

test('detectNewHighHandLeader and playSoftCasinoChime trigger only on genuinely new high hands and never throw', () => {
  const hh1 = {
    high_hand_ticker: {
      id: 'hh-1',
      player_name: 'Alex R.',
      hand_description: 'Quad Aces',
      prize_amount: 500,
      next_payout_at: '2026-12-13T04:00:00.000Z',
    },
  };
  const hh1CountdownTick = {
    high_hand_ticker: {
      id: 'hh-1',
      player_name: 'Alex R.',
      hand_description: 'Quad Aces',
      prize_amount: 500,
      next_payout_at: '2026-12-13T04:30:00.000Z',
    },
  };
  const hh2 = {
    high_hand_ticker: {
      id: 'hh-2',
      player_name: 'Jordan M.',
      hand_description: 'Royal Flush',
      prize_amount: 1000,
      next_payout_at: '2026-12-13T04:30:00.000Z',
    },
  };

  // Initial load MUST NOT chime
  const r0 = detectNewHighHandLeader({ initialized: false, previousSignature: null, nextFloor: hh1 });
  assert.equal(r0.shouldChime, false);
  assert.equal(r0.initialized, true);
  assert.ok(r0.nextSignature);

  // Countdown boundary tick for the same high hand MUST NOT chime
  assert.equal(getHighHandLeaderSignature(hh1), getHighHandLeaderSignature(hh1CountdownTick));
  const r1 = detectNewHighHandLeader({ initialized: r0.initialized, previousSignature: r0.nextSignature, nextFloor: hh1CountdownTick });
  assert.equal(r1.shouldChime, false);

  // Genuinely new high hand arrives -> SHOULD chime
  const r2 = detectNewHighHandLeader({ initialized: r1.initialized, previousSignature: r1.nextSignature, nextFloor: hh2 });
  assert.equal(r2.shouldChime, true);
  assert.notEqual(r2.nextSignature, r1.nextSignature);

  // Cleared / voided high hand -> MUST NOT chime
  const r3 = detectNewHighHandLeader({ initialized: r2.initialized, previousSignature: r2.nextSignature, nextFloor: { high_hands: [], high_hand_ticker: null } });
  assert.equal(r3.shouldChime, false);
  assert.equal(r3.nextSignature, null);

  // First live high hand arriving on an initialized empty floor -> SHOULD chime
  const r4 = detectNewHighHandLeader({ initialized: r3.initialized, previousSignature: r3.nextSignature, nextFloor: hh1 });
  assert.equal(r4.shouldChime, true);

  // Web Audio soft casino chime safety checks
  assert.deepEqual(playSoftCasinoChime(null), { played: false, reason: 'unavailable' });
  assert.deepEqual(playSoftCasinoChime({}), { played: false, reason: 'unavailable' });

  let resumed = false;
  const suspendedCtx = {
    state: 'suspended',
    createOscillator() { return {}; },
    createGain() { return {}; },
    resume() { resumed = true; return Promise.resolve(); },
  };
  assert.deepEqual(playSoftCasinoChime(suspendedCtx), { played: false, reason: 'suspended' });
  assert.equal(resumed, true);

  assert.deepEqual(
    playSoftCasinoChime({ state: 'closed', createOscillator() {}, createGain() {} }),
    { played: false, reason: 'closed' }
  );

  // Running mock AudioContext synthesizes 3 notes cleanly
  const startedFreqs = [];
  const runningCtx = {
    state: 'running',
    currentTime: 10,
    destination: {},
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime(f) { startedFreqs.push(f); } },
        connect() {},
        start() {},
        stop() {},
      };
    },
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    },
  };
  assert.deepEqual(playSoftCasinoChime(runningCtx), { played: true, reason: 'ok' });
  assert.equal(startedFreqs.length, 3);

  // Throwing AudioContext never bubbles an exception
  const throwingCtx = {
    state: 'running',
    createOscillator() { throw new Error('Audio hardware lost'); },
    createGain() { return {}; },
  };
  assert.deepEqual(playSoftCasinoChime(throwingCtx), { played: false, reason: 'error' });
});

test('pages/display/[slug].js wires all parity features with zero direct-TV buttons and clean palette', () => {
  const tv = read('pages/display/[slug].js');
  const parity = read('src/lib/display/tvDisplayParity.mjs');

  assert.match(tv, /data-tv-orientation=\{stageFit\.orientation\}/);
  assert.match(tv, /data-tv-overscan=\{String\(stageFit\.overscanPct\)\}/);
  assert.match(tv, /data-tv-ambient=\{resolvedAmbient\.mode\}/);
  assert.match(tv, /data-tv-chime=\{chimeEnabled \? 'on' : 'off'\}/);
  assert.match(tv, /data-testid="tv-promo-rotation-strip"/);
  assert.match(tv, /PROMO_ROTATION_INTERVAL_MS/);
  assert.match(tv, /detectNewHighHandLeader/);
  assert.match(tv, /playSoftCasinoChime/);

  // Chime toggle button MUST live strictly inside the {showControls ? (...) : (...)} branch
  const controlsStart = tv.indexOf('{showControls ? (');
  const controlsElse = tv.indexOf(') : (', controlsStart);
  const chimeBtnIdx = tv.indexOf('data-testid="tv-chime-toggle"');
  assert.ok(controlsStart > 0 && controlsElse > controlsStart, 'showControls ternary must exist');
  assert.ok(
    chimeBtnIdx > controlsStart && chimeBtnIdx < controlsElse,
    'tv-chime-toggle button must only render inside showControls (?preview=1 or ?controls=1)'
  );

  // Promo rotation strip must NOT contain interactive <button> tags
  const promoIdx = tv.indexOf('data-testid="tv-promo-rotation-strip"');
  assert.ok(promoIdx > 0);
  const promoBlock = tv.slice(promoIdx);
  assert.doesNotMatch(promoBlock, /<button\b/, 'promo rotation strip must have zero interactive buttons');

  // Palette, em-dash, and tilde hygiene
  const bannedHues = /#(?:eab308|f59e0b|fbbf24|fde047|a855f7|8b5cf6|c084fc|ec4899|f472b6|d946ef|ff00ff)/i;
  for (const [name, src] of [
    ['pages/display/[slug].js', tv],
    ['src/lib/display/tvDisplayParity.mjs', parity],
  ]) {
    assert.doesNotMatch(src, bannedHues, `${name} must stay within approved dark-console palette`);
    assert.doesNotMatch(src, /\u2014/, `${name} must not contain em-dashes`);
    assert.doesNotMatch(src, /~\{?\d/, `${name} must not contain tilde approximations`);
  }
});
