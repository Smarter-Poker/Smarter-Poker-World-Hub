import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('OTC TIER 10A LAW 1: pages/freerolls.js wires 1-tap Remind Me on countdown and all 5 schedule rows with sp_saved_spots_v1 persistence and sb-*-auth-token guard', () => {
  const src = read('pages/freerolls.js');
  assert.match(src, /export function buildFreerollReminderSpot\(/, 'must export buildFreerollReminderSpot');
  assert.match(src, /export function persistFreerollReminderSpot\(/, 'must export persistFreerollReminderSpot');
  assert.match(src, /kind:\s*'freeroll-reminder'/, 'freeroll spot must tag kind freeroll-reminder');
  assert.match(src, /sp_saved_spots_v1/, 'must persist to sp_saved_spots_v1');
  assert.match(src, /sp:saved-spots-updated/, 'must dispatch sp:saved-spots-updated for same-tab sync pill');
  assert.match(src, /\^sb-\.\*-auth-token\$/, 'must recognize Supabase sb-*-auth-token sessions so signed-in members never hit guest sheet');
  assert.match(src, /data-testid="freeroll-next-remind-btn"/, 'countdown must mount freeroll-next-remind-btn');
  assert.match(src, /data-testid=\{`freeroll-remind-btn-\$\{idx\}`\}/, 'each daily schedule row must mount freeroll-remind-btn-idx');
  assert.match(src, /unlockKey:\s*'freeroll-reminder'/, 'guest clicks must open Quick Signup with freeroll-reminder unlockKey');
  assert.match(src, /seo_local_action_bar_click/, 'must emit canonical seo_local_action_bar_click telemetry');
});

test('OTC TIER 10A LAW 2: SmarterLocalGeoActionBar is mounted on both /hub/poker-near-me/in/[state] and /in/[state]/[city] with auth awareness and spot persistence', () => {
  const barSrc = read('src/components/seo/SmarterLocalGeoActionBar.jsx');
  const citySrc = read('pages/hub/poker-near-me/in/[state]/[city].js');
  const stateSrc = read('pages/hub/poker-near-me/in/[state]/index.js');

  assert.match(barSrc, /export function persistLocalGeoAlertSpot\(/, 'must export persistLocalGeoAlertSpot');
  assert.match(barSrc, /kind:\s*'local-geo-alert'/, 'must tag local-geo-alert spot kind');
  assert.match(barSrc, /sp:saved-spots-updated/, 'must dispatch sp:saved-spots-updated');
  assert.match(barSrc, /\^sb-\.\*-auth-token\$/, 'must check Supabase sb-*-auth-token');
  assert.match(barSrc, /data-testid="pnm-local-geo-action-bar"/, 'must expose pnm-local-geo-action-bar testid');
  assert.match(barSrc, /data-testid="pnm-geo-follow-btn"/, 'must expose pnm-geo-follow-btn testid');
  assert.match(barSrc, /data-testid="pnm-geo-bankroll-cta"/, 'must expose pnm-geo-bankroll-cta testid');
  assert.match(barSrc, /data-testid="pnm-geo-weekend-cta"/, 'must expose pnm-geo-weekend-cta testid');
  assert.doesNotMatch(barSrc, /lib\/analytics/, 'must never statically import lib/analytics');

  assert.match(citySrc, /<SmarterLocalGeoActionBar/, 'PNM city page must mount SmarterLocalGeoActionBar');
  assert.match(stateSrc, /<SmarterLocalGeoActionBar/, 'PNM state page must mount SmarterLocalGeoActionBar');
});

test('OTC TIER 10A LAW 3: Cross-surface parity across NewsletterCaptureBar, verify-phone, SmarterUnlockedWelcomeBanner, and PWAInstallPrompt', () => {
  const newsSrc = read('src/components/news/NewsletterCaptureBar.js');
  const phoneSrc = read('pages/hub/verify-phone.js');
  const bannerSrc = read('src/components/seo/SmarterUnlockedWelcomeBanner.jsx');
  const pwaSrc = read('src/components/ui/PWAInstallPrompt.jsx');

  assert.match(newsSrc, /'\/games\/'/, 'NewsletterCaptureBar must suppress on /games/ interactive routes');
  assert.match(phoneSrc, /'\/games\/'/, 'verify-phone SEO_UNLOCK_PREFIXES must include /games/');
  assert.match(bannerSrc, /'freeroll-reminder':/, 'UNLOCK_COPY_MAP must cover freeroll-reminder');
  assert.match(bannerSrc, /'local-pnm-geo':/, 'UNLOCK_COPY_MAP must cover local-pnm-geo');
  assert.match(bannerSrc, /'learn-bridge-save':/, 'UNLOCK_COPY_MAP must cover learn-bridge-save');
  assert.match(pwaSrc, /'local-pnm-geo'/, 'PWAInstallPrompt must cover local-pnm-geo');
  assert.match(pwaSrc, /'learn-bridge-save'/, 'PWAInstallPrompt must cover learn-bridge-save');
  assert.match(pwaSrc, /'freeroll-reminder'/, 'PWAInstallPrompt must cover freeroll-reminder');
});

test('OTC TIER 10A LAW 4: Strict #SMARTERDESIGN hygiene on SmarterLocalGeoActionBar.jsx (zero em/en dashes, zero banned gold, zero &apos;)', () => {
  const src = read('src/components/seo/SmarterLocalGeoActionBar.jsx');
  assert.doesNotMatch(src, /[\u2013\u2014]/, 'zero em/en dashes allowed');
  assert.doesNotMatch(src, /&apos;/, 'zero &apos; entities allowed');
  assert.doesNotMatch(src, /#(?:d4af37|f59e0b|eab308|fbbf24|ffd700)/i, 'zero banned gold hexes allowed');
});
