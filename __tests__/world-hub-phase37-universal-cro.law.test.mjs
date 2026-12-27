import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 37 Universal CRO Law 1: FeatureLanderLayout, AcademyContextualBridge, and HubPageSummary mount SmarterScheduleAlertBar', () => {
  for (const rel of [
    'src/components/features/FeatureLanderLayout.js',
    'src/components/seo/AcademyContextualBridge.jsx',
    'src/components/seo/HubPageSummary.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
});

test('Phase 37 Universal CRO Law 2: all remaining /learn/ authority pages and /features/index mount SmarterScheduleAlertBar', () => {
  for (const rel of [
    'pages/learn/best-cash-game-poker-players.js',
    'pages/learn/best-poker-players-of-all-time.js',
    'pages/learn/best-tournament-poker-players.js',
    'pages/learn/most-wsop-bracelets.js',
    'pages/learn/poker-hand-rankings.js',
    'pages/learn/poker-math.js',
    'pages/features/index.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
});

test('Phase 39 Daily GTO Spot Law 3: pages/daily-spot.js exists with SSR cache, Quiz/FAQPage JSON-LD, shareable grid, and SmarterScheduleAlertBar', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/daily-spot.js'), 'utf8');
  assert.match(src, /setPublicSeoHtmlCache/);
  assert.match(src, /'@type':\s*'Quiz'/);
  assert.match(src, /'@type':\s*'FAQPage'/);
  assert.match(src, /data-testid="daily-spot-share-btn"/);
  assert.match(src, /<SmarterScheduleAlertBar\b/);
  assert.match(src, /<SmarterScheduleEmbedBox\b/);
});

test('Phase 40 B2B Venue Badge Law 4: venues/[id].js renders Claim Or Update This Room CTA and tools/embeds.js ships poker-room-schedule-badge', () => {
  const venueSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/venues/[id].js'), 'utf8');
  assert.match(venueSrc, /data-testid="venue-claim-embed-cta"/);
  assert.match(venueSrc, /Claim Or Update This Room/);
  assert.match(venueSrc, /claim-venue\?venue_id=/);
  assert.match(venueSrc, /#poker-room-schedule-badge/);
  const embedsSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/embeds.js'), 'utf8');
  assert.match(embedsSrc, /id="poker-room-schedule-badge"/);
});

test('Phase 41 404 Telemetry Law 5: pages/404.js tracks seo_404_hit and links /daily-spot recovery route', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/404.js'), 'utf8');
  assert.match(src, /trackSeoFunnelEvent\('seo_404_hit'/);
  assert.match(src, /href:\s*'\/daily-spot'/);
});

test('Phase 42 ES/PT & Sitemap Law 6: /daily-spot is in sitemapBuilders.mjs and ES/PT tool hubs mount SmarterScheduleAlertBar', () => {
  const sm = fs.readFileSync(path.join(ROOT, 'src/lib/seo/sitemapBuilders.mjs'), 'utf8');
  assert.match(sm, /path:\s*'\/daily-spot'/);
  for (const rel of ['pages/es/herramientas-poker.js', 'pages/pt/ferramentas-poker.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
});
