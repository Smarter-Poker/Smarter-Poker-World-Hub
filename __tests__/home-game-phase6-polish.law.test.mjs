/**
 * Permanent Phase 6 Polish, Privacy, EXIF-Strip, Onboarding Importer, Ops Diagnostics & SSR-Graph Law Test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildShortTableTentUrl,
  buildWebcalUrl,
  computeAttributionFunnel,
  isClubInactiveNudgeDue,
  parseExistingInviteText,
  stripJpegExifGps,
} from '../src/lib/home-games/phase6Polish.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 6: 15-second invite text parser extracts game details and redacts street addresses + map links', () => {
  const parsed = parseExistingInviteText(
    'Friday 7:30 PM $1/$2 PLO 9-max at 1234 Oak Street https://maps.google.com/?q=41.7,-87.7 friendly game',
  );
  assert.equal(parsed.day, 'Friday');
  assert.equal(parsed.startTime, '19:30');
  assert.equal(parsed.gameType, 'PLO');
  assert.equal(parsed.stakes, '$1/$2');
  assert.equal(parsed.maxPlayers, 9);
  assert.ok(!parsed.safeNotes.includes('1234 Oak Street'), 'street address must be redacted');
  assert.ok(!parsed.safeNotes.includes('maps.google.com'), 'map link must be redacted');
});

test('Phase 6: stripJpegExifGps removes APP1 EXIF/GPS segment while preserving JPEG SOI and scan data', () => {
  // Construct minimal synthetic JPEG: SOI (FFD8) + APP1 EXIF (FFE1 len=000A 'ExifGPS!') + SOS (FFDA 01 02) + EOI (FFD9)
  const exifPayload = [0x45, 0x78, 0x69, 0x66, 0x47, 0x50, 0x53, 0x21]; // "ExifGPS!"
  const segLen = exifPayload.length + 2;
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, (segLen >> 8) & 0xff, segLen & 0xff, ...exifPayload,
    0xff, 0xda, 0x01, 0x02,
    0xff, 0xd9,
  ]);
  const stripped = stripJpegExifGps(jpeg);
  assert.equal(stripped[0], 0xff);
  assert.equal(stripped[1], 0xd8);
  assert.equal(stripped[2], 0xff);
  assert.equal(stripped[3], 0xda);
  assert.equal(stripped.length, 8);
  // Non-JPEG buffer is untouched
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  assert.deepEqual(stripJpegExifGps(png), png);
});

test('Phase 6: webcal URL, short table-tent URL, attribution funnel, and Day-14 inactive club nudge', () => {
  assert.equal(buildWebcalUrl('the-midway-club'), 'webcal://smarter.poker/api/public/home-games/the-midway-club/calendar.ics');
  assert.equal(buildWebcalUrl(''), '');
  assert.equal(buildShortTableTentUrl('the-midway-club'), 'https://smarter.poker/hg/the-midway-club');
  const funnel = computeAttributionFunnel({ views: 40, follows: 20, seats: 10, checkins: 8 });
  assert.equal(funnel.viewToFollowPct, 50);
  assert.equal(funnel.followToSeatPct, 50);
  assert.equal(funnel.seatToCheckinPct, 80);
  assert.equal(isClubInactiveNudgeDue('', Date.parse('2026-12-29T12:00:00Z')), true);
  assert.equal(isClubInactiveNudgeDue('2026-12-25', Date.parse('2026-12-29T12:00:00Z')), false);
  assert.equal(isClubInactiveNudgeDue('2026-12-01', Date.parse('2026-12-29T12:00:00Z')), true);
});

test('Phase 6: Admin Ops renders opsDiagnostics + cohorts, HomeSetupInvite wires Share Kit, and SSR graph stays clean', () => {
  const adminPage = read('pages/hub/admin/home-game-operations.js');
  assert.ok(adminPage.includes('report.opsDiagnostics'), 'home-game-operations.js must render opsDiagnostics');
  assert.ok(adminPage.includes('report.cohorts'), 'home-game-operations.js must render cohorts');

  const setupInvite = read('src/components/home-games/HomeSetupInvite.jsx');
  assert.ok(setupInvite.includes('buildShortTableTentUrl'), 'HomeSetupInvite must wire /hg/<slug> short link');
  assert.ok(setupInvite.includes('buildWebcalUrl'), 'HomeSetupInvite must wire webcal:// calendar link');
  assert.ok(setupInvite.includes('Schedule First Night'), 'HomeSetupInvite must offer Schedule First Night CTA');
  assert.ok(setupInvite.includes('parseExistingInviteText'), 'HomeSetupInvite must wire 15-second invite importer');

  const og = read('pages/api/public/home-games/[slug]/og.js');
  assert.ok(og.includes('private, no-store'), 'og.js must keep private, no-store so privacy/timezone flips never serve stale cards');
  assert.ok(og.includes('noindex, nofollow'), 'og.js must emit noindex, nofollow for private/inactive rooms');

  // Webpack Server-Graph Guard: SSR files never statically import phase6Polish.mjs
  const ssrFiles = [
    'src/components/home-games/RoomCompanion.jsx',
    'pages/hub/home-games/[slug].js',
    'pages/hub/home-games/host-guide.js',
    'pages/hub/commander/home-games/create.js',
  ];
  for (const rel of ssrFiles) {
    const src = read(rel);
    assert.ok(!/from\s+['"][^'"]*phase6Polish\.mjs['"]/.test(src), `${rel} must not statically import phase6Polish.mjs`);
  }
});
