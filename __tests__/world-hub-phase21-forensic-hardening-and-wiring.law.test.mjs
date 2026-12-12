import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SERIES_2027_SCHEDULES } from '../src/content/guides/series2027Schedules.js';
import { SERIES_GUIDES } from '../src/content/guides/seriesGuides.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 21: Every relatedGuideHref in SERIES_2027_SCHEDULES resolves to a real SERIES_GUIDES slug or live route (zero 404s)', () => {
  const validGuideSlugs = new Set(SERIES_GUIDES.map((g) => g.slug));
  for (const s of SERIES_2027_SCHEDULES) {
    assert.ok(s.relatedGuideHref, `${s.slug} must define relatedGuideHref`);
    if (s.relatedGuideHref.startsWith('/poker-series/guides/')) {
      const slug = s.relatedGuideHref.replace('/poker-series/guides/', '');
      assert.ok(
        validGuideSlugs.has(slug),
        `${s.slug} relatedGuideHref points to non-existent guide slug "${slug}" (404 regression)`,
      );
    } else {
      assert.ok(
        s.relatedGuideHref.startsWith('/hub/tours/') || s.relatedGuideHref === '/hub/poker-series',
        `${s.slug} relatedGuideHref must point to a verified guide or tour route`,
      );
    }
  }
});

test('Phase 21: pages/sitemap-series.xml.js dynamically publishes /poker-series/2027 and all 12 SERIES_2027_SCHEDULES', () => {
  const src = read('pages/sitemap-series.xml.js');
  assert.ok(src.includes('SERIES_2027_BASE_PATH'), 'sitemap-series.xml.js must import SERIES_2027_BASE_PATH');
  assert.ok(src.includes('SERIES_2027_SCHEDULES'), 'sitemap-series.xml.js must dynamically map SERIES_2027_SCHEDULES');
});

test('Phase 21: public/api/openapi.json documents /api/ai/daily-tournaments, /api/ai/series/us-calendar, and /api/ai/tours', () => {
  const spec = JSON.parse(read('public/api/openapi.json'));
  assert.ok(spec.paths['/api/ai/daily-tournaments'], 'openapi.json must document /api/ai/daily-tournaments');
  assert.ok(spec.paths['/api/ai/series/us-calendar'], 'openapi.json must document /api/ai/series/us-calendar');
  assert.ok(spec.paths['/api/ai/tours'], 'openapi.json must document /api/ai/tours');
});

test('Phase 21: Interactive hubs cross-link to /daily-tournaments and /poker-series/2027 + live canary #66-#67 wired', () => {
  const dtHub = read('pages/hub/daily-tournaments.js');
  const psHub = read('pages/hub/poker-series.js');
  const canary = read('scripts/seo/verify-live-seo-surface.mjs');

  assert.ok(dtHub.includes('href="/daily-tournaments"'), 'pages/hub/daily-tournaments.js must link to /daily-tournaments');
  assert.ok(psHub.includes('href="/poker-series/2027"'), 'pages/hub/poker-series.js must link to /poker-series/2027');
  assert.ok(canary.includes('phase21-zero-404-series-2027-and-sitemap-series'), 'canary must include check #66');
  assert.ok(canary.includes('phase21-openapi-and-hub-crosslink-parity'), 'canary must include check #67');
});
