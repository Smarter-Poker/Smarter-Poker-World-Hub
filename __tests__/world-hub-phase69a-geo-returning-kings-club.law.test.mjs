import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 69A Law 1: /api/seo/referral-stats?geo=1 returns Vercel edge geo headers with private, no-store cache control', () => {
  const src = read('pages/api/seo/referral-stats.js');
  assert.match(src, /String\(req\.query\?\.geo \|\| ''\) === '1'/);
  assert.match(src, /x-vercel-ip-country/);
  assert.match(src, /x-vercel-ip-country-region/);
  assert.match(src, /x-vercel-ip-city/);
  assert.match(src, /Cache-Control',\s*'private, no-store'/);
});

test('Phase 69A Law 2: SmarterGeoNearYouStrip fetches edge geo client-side and is wired into /daily-tournaments and /poker-rooms', () => {
  const strip = read('src/components/seo/SmarterGeoNearYouStrip.jsx');
  assert.match(strip, /\/api\/seo\/referral-stats\?geo=1/);
  assert.match(strip, /US_STATE_REGISTRY/);
  assert.match(strip, /sp:open-quick-signup/);
  assert.match(strip, /geo-near-you-strip/);

  const daily = read('pages/daily-tournaments/index.js');
  assert.match(daily, /import SmarterGeoNearYouStrip from/);
  assert.match(daily, /<SmarterGeoNearYouStrip\s+mode="daily-tournaments"\s*\/>/);

  const rooms = read('pages/poker-rooms/index.js');
  assert.match(rooms, /import SmarterGeoNearYouStrip from/);
  assert.match(rooms, /<SmarterGeoNearYouStrip\s+mode="poker-rooms"\s*\/>/);
});

test('Phase 69A Law 3: SmarterReturningVisitorBar enforces 2nd-visit threshold, 7-day dismiss cooldown, 1-tap signup & KINGS CLUB link', () => {
  const bar = read('src/components/seo/SmarterReturningVisitorBar.jsx');
  assert.match(bar, /visitCount >= 2/);
  assert.match(bar, /7 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(bar, /sp:open-quick-signup/);
  assert.match(bar, /\/auth\/signup\?redirect=%2Fhub%2Fclub-arena&src=returning-visitor-kings-club/);

  for (const page of [
    'pages/daily-tournaments/index.js',
    'pages/poker-rooms/index.js',
    'pages/poker-series/2027/index.js',
  ]) {
    const src = read(page);
    assert.match(src, /import SmarterReturningVisitorBar from/, `${page} must import SmarterReturningVisitorBar`);
    assert.match(src, /<SmarterReturningVisitorBar\b/, `${page} must render SmarterReturningVisitorBar`);
  }
});

test('Phase 69A Law 4: Unclubbed authenticated users receive transient KINGS CLUB nudge via WelcomePackageNudge on /hub', () => {
  const hub = read('pages/hub/index.js');
  assert.match(hub, /from\('club_members'\)/);
  assert.match(hub, /unclubbedKingsClubNudge/);
  assert.match(hub, /unclubbedKingsClub=\{unclubbedKingsClubNudge === true\}/);

  const nudge = read('src/components/hub/WelcomePackageNudge.jsx');
  assert.match(nudge, /KINGS_CLUB_SESSION_KEY/);
  assert.match(nudge, /KINGS_CLUB_SNOOZE_KEY/);
  assert.match(nudge, /kings_club_nudge_tapped/);
  assert.match(nudge, /window\.location\.assign\('\/hub\/club-arena'\)/);
  assert.match(nudge, /Join KINGS CLUB Free In Poker Arena/);
});

test('Phase 69A Law 5: Weekly striking-distance organic CRO auditor passes cleanly', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/audit-striking-distance.mjs')], {
    encoding: 'utf8',
  });
  assert.match(out, /organic landers conversion-ready/);
});

test('Phase 69A Law 6: Zero em-dashes or en-dashes in new Phase 69A user-facing components', () => {
  for (const rel of [
    'src/components/seo/SmarterGeoNearYouStrip.jsx',
    'src/components/seo/SmarterReturningVisitorBar.jsx',
  ]) {
    const src = read(rel);
    assert.equal(src.includes('—'), false, `${rel} must not contain em-dash`);
    assert.equal(src.includes('–'), false, `${rel} must not contain en-dash`);
  }
});
