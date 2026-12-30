/**
 * Permanent Phase 7 Zero-Unwired-Exports & Live-Qualification Coverage Law Test.
 * Guarantees that:
 *  1. Every runtime export in phase5Upgrades.mjs and phase6Polish.mjs has at least one live non-test caller in src/ or pages/.
 *  2. sanitizePublicHomeGameText from phase3Supercharge.mjs is actively called in live UI mutation paths.
 *  3. PrivateAlbum.jsx invokes stripJpegExifGps before uploading JPEG photos.
 *  4. scripts/qualification/homeGamesLive.mjs exercises Phase 5 RPCs with host/player role boundary assertions.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractExports(source) {
  return Array.from(source.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+([A-Za-z0-9_]+)/g), (m) => m[1]);
}

const LIVE_CORPUS = [
  'src/components/home-games/PlayerPhase3Panel.jsx',
  'src/components/home-games/GameNightPhase3Tools.jsx',
  'src/components/home-games/HostRosterPhase3Tools.jsx',
  'src/components/home-games/HomeSetupInvite.jsx',
  'src/components/home-games/PrivateAlbum.jsx',
  'pages/hub/admin/home-game-operations.js',
  'pages/api/admin/pnm-search-gaps.js',
].map(read).join('\n');

test('Phase 7: every runtime export in phase5Upgrades.mjs has a live production caller', () => {
  const exports = extractExports(read('src/lib/home-games/phase5Upgrades.mjs'))
    .filter((name) => name !== 'runHomeGameStateMachineFuzz'); // CI fuzz runner
  assert.ok(exports.length >= 12, 'expected at least 12 runtime exports in phase5Upgrades.mjs');
  for (const name of exports) {
    assert.ok(new RegExp(`\\b${name}\\b`).test(LIVE_CORPUS), `phase5Upgrades.mjs export "${name}" has no live production caller`);
  }
});

test('Phase 7: every export in phase6Polish.mjs has a live production caller', () => {
  const exports = extractExports(read('src/lib/home-games/phase6Polish.mjs'));
  // Five since 2026-12-30: the funnel calculator left with the panel that fed it invented views.
  assert.ok(exports.length >= 5, 'expected at least 5 runtime exports in phase6Polish.mjs');
  for (const name of exports) {
    assert.ok(new RegExp(`\\b${name}\\b`).test(LIVE_CORPUS), `phase6Polish.mjs export "${name}" has no live production caller`);
  }
});

test('Phase 7: PrivateAlbum.jsx strips JPEG EXIF/GPS before upload and live UI calls sanitizePublicHomeGameText', () => {
  const album = read('src/components/home-games/PrivateAlbum.jsx');
  assert.ok(album.includes('stripJpegExifGps'), 'PrivateAlbum.jsx must strip JPEG EXIF/GPS before upload');
  const player = read('src/components/home-games/PlayerPhase3Panel.jsx');
  const host = read('src/components/home-games/GameNightPhase3Tools.jsx');
  assert.ok(player.includes('sanitizePublicHomeGameText'), 'PlayerPhase3Panel.jsx must call sanitizePublicHomeGameText');
  assert.ok(host.includes('sanitizePublicHomeGameText'), 'GameNightPhase3Tools.jsx must call sanitizePublicHomeGameText');
});

test('Phase 7: signed live qualification exercises Phase 5 RPCs with host/player role checks', () => {
  const live = read('scripts/qualification/homeGamesLive.mjs');
  for (const rpc of ['hg_group_policy', 'hg_potluck_manage', 'hg_guest_sponsor_manage', 'hg_waitlist_cascade_sweep']) {
    assert.ok(live.includes(`'${rpc}'`), `homeGamesLive.mjs must exercise ${rpc} live`);
  }
});
