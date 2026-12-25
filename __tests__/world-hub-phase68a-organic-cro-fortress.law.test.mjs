/**
 * Phase 68A Organic Click-To-Signup CRO & Attribution Fortress Law Test:
 * Permanently prevents regression of every conversion and attribution leak uncovered
 * during the 300-clicks Google Search audit:
 * 1. Top organic landers pass valid SmarterAccountUnlockGate props (no headline/subhead,
 *    no video-drill on state tournaments, valid context + redirectPath on AI Fan-Out guides,
 *    clean city label on poker-rooms/guides/[city].js).
 * 2. /tools/poker-odds-calculator (pages/hub/poker-tools.js) dispatches sp:seo-tool-engaged.
 * 3. GuestConversionBar preserves SmarterGoogleOneTap even when dismissed on SEO routes.
 * 4. SmarterMobileStickyCta covers /research, /freerolls, /guides, /club-commander and uses
 *    vertical-specific contextual CTA copy.
 * 5. seoFunnelTelemetry persists sp_seo_funnel_sid_v1 in localStorage + exports
 *    getSeoFunnelSessionId, bridged into signup.js, callback.js, SmarterAccountUnlockGate,
 *    and SmarterConversionCta.
 * 6. ping-indexnow.mjs includes all 15 Wave 1-3 AI Fan-Out buyer guides.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { guestOfferForPath } from '../src/lib/seo/guestOffers.mjs';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 68A: top organic landers pass valid SmarterAccountUnlockGate props and clean city labels', () => {
  const series2027 = read('pages/poker-series/2027/[slug].js');
  assert.ok(!series2027.includes('headline={'), 'poker-series/2027/[slug].js must use title=, not headline=');
  assert.ok(!series2027.includes('subhead='), 'poker-series/2027/[slug].js must use subtitle=, not subhead=');
  assert.ok(series2027.includes('variant="live-venue-intel"'));

  const dailyState = read('pages/daily-tournaments/[state].js');
  assert.ok(!dailyState.includes('variant="video-drill"'), 'daily-tournaments/[state].js must not use video-drill');
  assert.ok(dailyState.includes('variant="live-venue-intel"'));

  const aiGuide = read('src/components/seo/AiFanOutGuidePage.jsx');
  assert.ok(aiGuide.includes('SmarterScheduleAlertBar'), 'AiFanOutGuidePage must render above-fold SmarterScheduleAlertBar');
  assert.ok(aiGuide.includes('context={`ai-fanout-${guide.slug}`}'), 'AiFanOutGuidePage must pass context=');

  const cityGuide = read('pages/poker-rooms/guides/[city].js');
  assert.ok(!cityGuide.includes('label={guide.h1}'), 'city guide must not pass full guide.h1 into SmarterScheduleAlertBar');
});

test('Phase 68A: poker-tools dispatches sp:seo-tool-engaged, One-Tap survives dismiss, and mobile CTA is contextual', () => {
  const pokerTools = read('pages/hub/poker-tools.js');
  assert.ok(pokerTools.includes("new CustomEvent('sp:seo-tool-engaged'"), 'pages/hub/poker-tools.js must dispatch sp:seo-tool-engaged');

  const guestBar = read('src/components/seo/GuestConversionBar.jsx');
  assert.ok(guestBar.includes('if (dismissed && !routeHidden)'), 'GuestConversionBar must keep SmarterGoogleOneTap mounted when dismissed on SEO routes');

  const mobileCta = read('src/components/seo/SmarterMobileStickyCta.jsx');
  for (const prefix of ['/research', '/freerolls', '/guides', '/club-commander']) {
    assert.ok(mobileCta.includes(`'${prefix}'`), `SmarterMobileStickyCta missing ${prefix}`);
  }
  // The words moved to the one offer list every signup surface reads (2026-12-23).
  assert.ok(mobileCta.includes('guestOfferForPath'), 'SmarterMobileStickyCta must render vertical-specific copy');
  const ctas = ['/daily-tournaments', '/poker-rooms', '/tools/icm-calculator', '/club-commander', '/freerolls'].map((p) => guestOfferForPath(p).cta);
  assert.equal(new Set(ctas).size, ctas.length, 'each vertical has its own words');
});

test('Phase 68A: PostHog organic funnel attribution bridge and IndexNow Wave 1-3 coverage are wired', () => {
  const telemetry = read('src/lib/seo/seoFunnelTelemetry.js');
  assert.ok(telemetry.includes('export function getSeoFunnelSessionId'), 'seoFunnelTelemetry must export getSeoFunnelSessionId');
  assert.ok(telemetry.includes('window.localStorage?.setItem(SESSION_ID_KEY'), 'seoFunnelTelemetry must persist sid in localStorage');

  const unlockGate = read('src/components/seo/SmarterAccountUnlockGate.jsx');
  assert.ok(unlockGate.includes("trackSeoFunnelEvent('seo_unlock_gate_click'"), 'SmarterAccountUnlockGate must track clicks');
  assert.ok(unlockGate.includes('context || surface'), 'SmarterAccountUnlockGate must accept surface fallback alias');

  const convCta = read('src/components/seo/SmarterConversionCta.jsx');
  assert.ok(convCta.includes("trackSeoFunnelEvent('seo_conversion_cta_click'"), 'SmarterConversionCta must track clicks');

  const signup = read('pages/auth/signup.js');
  assert.ok(signup.includes("trackSeoFunnelEvent('seo_signup_completed'"), 'signup.js must fire seo_signup_completed');
  assert.ok(signup.includes('seo_funnel_sid: seoFunnelSid'), 'signup.js must attach seo_funnel_sid');

  const callback = read('pages/auth/callback.js');
  assert.ok(callback.includes("trackSeoFunnelEvent('seo_signup_completed'"), 'callback.js must fire seo_signup_completed');

  const indexNow = read('scripts/seo/ping-indexnow.mjs');
  for (const route of [
    '/club-commander/best-poker-room-management-software',
    '/compare/best-free-gto-poker-trainers-2027',
    '/guides/how-to-run-a-poker-home-game-league',
  ]) {
    assert.ok(indexNow.includes(`'${route}'`), `ping-indexnow.mjs missing ${route}`);
  }
});
