import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 49 Law 1: /api/training/health bounds critical queries <= 3200ms, soft-bounds telemetry, and never negative-caches 503 for 30s', () => {
  const src = read('pages/api/training/health.js');
  assert.match(src, /export const NEGATIVE_PROBE_TTL_MS\s*=\s*2_000/);
  assert.match(src, /export const HEALTH_QUERY_TIMEOUT_MS\s*=\s*3_200/);
  assert.match(src, /export const HEALTH_TELEMETRY_SOFT_TIMEOUT_MS\s*=\s*2_400/);
  assert.match(src, /const activeTtl = _probe\?\.status === 200 \? PROBE_TTL_MS : NEGATIVE_PROBE_TTL_MS/);
  assert.match(src, /if \(slo\.activeSolverExactQuestions === null && rpcTotalActive > 0\)/);
});

test('Phase 49 Law 2: Training session-dashboard renders leak heatmap and Club Arena matcher exactly once (never duplicated inside sc.metrics)', () => {
  const src = read('pages/hub/training/session-dashboard.js');
  const heatmapMatches = src.match(/data-training-pos-street-heatmap="true"/g) || [];
  const matcherMatches = src.match(/data-training-club-arena-matcher="true"/g) || [];
  assert.equal(heatmapMatches.length, 1, `Expected 1 heatmap render, found ${heatmapMatches.length}`);
  assert.equal(matcherMatches.length, 1, `Expected 1 Club Arena matcher render, found ${matcherMatches.length}`);
  assert.match(src, /@media \(prefers-reduced-motion: reduce\)[\s\S]*sd-skeleton-shimmer/);
});

test('Phase 49 Law 3: Training achievements CTA uses cta={{ label, onClick }}, aggregate uses activeDataset.gameId, quick-warmup uses non-overlapping top bar, tournament/[id] uses modulo-100 ordinals', () => {
  const ach = read('pages/hub/training/achievements.js');
  assert.match(ach, /cta=\{user \? undefined : \{ label: 'Sign In', onClick:/);
  assert.doesNotMatch(ach, /ctaLabel=/);

  const agg = read('pages/hub/training/aggregate.js');
  assert.match(agg, /\/hub\/training\/arena\/\$\{activeDataset\.gameId\}\?level=1&artifactId=/);
  assert.doesNotMatch(agg, /\/hub\/training\/arena\/cash-002\?level=1&artifactId=/);

  const warmup = read('pages/hub/training/quick-warmup.js');
  assert.doesNotMatch(warmup, /position:\s*'fixed',\s*top:\s*12,\s*right:\s*12/);

  const tourn = read('pages/hub/training/tournament/[id].js');
  assert.match(tourn, /const mod100 = Math\.abs\(num\) % 100/);
});

test('Phase 49 Law 4: Arena reduced-motion, dialog hotkey guard, accessible EV sparkline, and 44px Spot Lab CTA', () => {
  const arena = read('src/components/training/GodModeArena.jsx');
  assert.match(arena, /prefers-reduced-motion: reduce[\s\S]*?<Confetti/);

  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(udt, /@media \(prefers-reduced-motion: reduce\)[\s\S]*sp-table-skeleton-pulse/);
  const dialogGuards = udt.match(/document\.querySelector\('\[role="dialog"\], \[data-hotkey-remap-drawer="true"\], \[data-multistreet-pio-modal="true"\]'\)/g) || [];
  assert.ok(dialogGuards.length >= 2, `Expected >= 2 [role="dialog"] hotkey guards in UniversalDynamicTable.jsx, found ${dialogGuards.length}`);
  assert.match(udt, /data-arena-ev-sparkline="true"[\s\S]*role="img"[\s\S]*aria-label=/);

  const drawer = read('src/components/training/games/ArenaTrustAndJarvisDrawer.jsx');
  assert.match(drawer, /minHeight:\s*44,[\s\S]*Open Full Node In Spot Lab/);
});

test('Phase 49 Law 5: SmarterScheduleEmbedBox resolves embedPath/title/subtitle, under-100 & daily-spot set Vary: Accept, and /embed/daily-tournaments supports maxBuyIn', () => {
  const box = read('src/components/seo/SmarterScheduleEmbedBox.jsx');
  assert.match(box, /const resolvedEmbedUrl =/);
  assert.match(box, /minHeight:\s*44/);

  const u100 = read('pages/daily-tournaments/under-100.js');
  const varyMatches = u100.match(/res\.setHeader\('Vary',\s*'Accept'\)/g) || [];
  assert.equal(varyMatches.length, 2, 'under-100.js must set Vary: Accept on both Markdown and HTML branches');
  assert.match(u100, /<main id="main-content"/);
  assert.match(u100, /events\.length === 0/);
  assert.match(u100, /embedUrl="https:\/\/smarter\.poker\/embed\/daily-tournaments\?maxBuyIn=100"/);

  const embedDt = read('pages/embed/daily-tournaments.js');
  assert.match(embedDt, /query\?\.maxBuyIn/);

  const spot = read('pages/daily-spot.js');
  const spotVary = spot.match(/res\.setHeader\('Vary',\s*'Accept'\)/g) || [];
  assert.equal(spotVary.length, 2, 'daily-spot.js must set Vary: Accept on both Markdown and HTML branches');
  assert.match(spot, /staleWhileRevalidate:\s*86400/);
  assert.match(spot, /yesterdayStr/);
  assert.match(spot, /role="status" aria-live="polite"/);
});

test('Phase 49 Law 6: Venue embed chain uses venue.id -> /embed/poker-venue/<id>, bot syntax regex strips &q=$(querystring)), preflop ranges drop duplicate CitationBacklinkBox, Poker IQ starts unanswered, OG SVGs scale text, and CRO banners sync auth with 44px targets', () => {
  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /\/tools\/embeds\?venue=\$\{encodeURIComponent\(String\(venue\.id \|\| ''\)\)\}/);

  const embeds = read('pages/tools/embeds.js');
  assert.ok(embeds.includes('&q=\\$\\(querystring\\)\\)$/'), 'embeds.js must strip &q=$(querystring)) for StreamElements/Fossabot');
  assert.match(embeds, /https:\/\/smarter\.poker\/embed\/poker-venue\/\$\{encodeURIComponent\(venueParam\)\}/);

  const ranges = read('pages/tools/preflop-ranges.js');
  const posRanges = read('pages/tools/preflop-ranges/[position].js');
  assert.match(ranges, /canonicalUrl="https:\/\/smarter\.poker\/tools\/preflop-ranges"/);
  assert.doesNotMatch(ranges, /canonicalPath="/);
  assert.match(posRanges, /canonicalUrl=\{`https:\/\/smarter\.poker\$\{canonicalPath\}`\}/);

  const iq = read('pages/tools/poker-iq-test.js');
  assert.match(iq, /useState\(\(\) => IQ_QUESTIONS\.map\(\(\) => null\)\)/);
  assert.match(iq, /aria-pressed=\{selected\}/);

  const ogSpot = read('pages/api/og/daily-spot.js');
  const ogIq = read('pages/api/og/poker-iq.js');
  assert.match(ogSpot, /const streakFontSize =/);
  assert.match(ogIq, /const scoreFontSize =/);

  const mobileCta = read('src/components/seo/SmarterMobileStickyCta.jsx');
  assert.match(mobileCta, /role="region"/);
  assert.match(mobileCta, /minWidth:\s*44,\s*\n\s*minHeight:\s*44/);
  assert.match(mobileCta, /smarter-auth-changed/);

  const kingsBanner = read('src/components/seo/KingsClubOfferBanner.jsx');
  assert.match(kingsBanner, /smarter-auth-changed/);
  assert.match(kingsBanner, /minHeight:\s*44/);

  const starterBanner = read('src/components/seo/SmarterStarterChecklistBanner.jsx');
  assert.match(starterBanner, /smarter-auth-changed/);
  assert.match(starterBanner, /parsed\?\.access_token \|\| parsed\?\.user/);
});
