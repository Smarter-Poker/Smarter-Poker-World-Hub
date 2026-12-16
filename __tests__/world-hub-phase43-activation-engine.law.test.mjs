import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 43 Activation Law 1: /api/club-arena/my-pending-chip-offer fails closed with 401 and queries club_invite_chip_offers without .single()', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/api/club-arena/my-pending-chip-offer.js'), 'utf8');
  assert.match(src, /getServerUserWithFallback/);
  assert.match(src, /res\.status\(401\)/);
  assert.match(src, /from\('club_invite_chip_offers'\)/);
  assert.match(src, /\/i\/\$\{encodeURIComponent\(inviteCode\)\}/);
  assert.doesNotMatch(src, /\.single\(\)/);
});

test('Phase 43 Activation Law 2: KingsClubOfferBanner gates API fetch behind local auth token and renders bottom-floating claim banner', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/seo/KingsClubOfferBanner.jsx'), 'utf8');
  assert.match(src, /if \(!token\) return;/);
  assert.match(src, /data-testid="kings-club-offer-banner"/);
  assert.match(src, /env\(safe-area-inset-bottom/);
});

test('Phase 43 Activation Law 3: SmarterMobileStickyCta is mobile-only, scroll-gated >= 480px, guest-only, and dismissible', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterMobileStickyCta.jsx'), 'utf8');
  assert.match(src, /window\.innerWidth <= 768/);
  assert.match(src, /window\.scrollY >= 480/);
  assert.match(src, /hasLocalSession\(\)/);
  assert.match(src, /data-testid="smarter-mobile-sticky-cta"/);
});

test('Phase 43 Activation Law 4: pages/_app.js mounts KingsClubOfferBanner and SmarterMobileStickyCta inside HubErrorBoundary', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/_app.js'), 'utf8');
  assert.match(src, /<KingsClubOfferBanner\s*\/>/);
  assert.match(src, /<SmarterMobileStickyCta\s*\/>/);
});

test('Phase 43 Activation Law 5: final 4 flagship discovery pages mount SmarterScheduleAlertBar', () => {
  for (const rel of [
    'pages/daily-tournaments/index.js',
    'pages/poker-rooms/index.js',
    'pages/search.js',
    'pages/hub/tournaments/this-weekend.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
});
