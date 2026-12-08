/**
 * WORLD HUB PHASE 11: HIGH-CONTRAST SERP FAVICON & 2027 TOURNAMENT SERIES SCHEDULES FORTRESS
 * ==========================================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SERIES_2027_BASE_PATH,
  SERIES_2027_SCHEDULES,
  getSeries2027BySlug,
} from '../src/content/guides/series2027Schedules.js';
import { SERIES_GUIDE_PAGES } from '../src/lib/seo/sitemapBuilders.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 11: High-contrast favicon.svg and 48x48 PNG exist on disk and are wired in pages/_app.js', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'public/favicon.svg')), 'Missing public/favicon.svg');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/icons/smarter-serp-48.png')), 'Missing public/icons/smarter-serp-48.png');
  const appSrc = readRepoFile('pages/_app.js');
  assert.ok(appSrc.includes('href="/favicon.svg"'));
  assert.ok(appSrc.includes('href="/icons/smarter-serp-48.png"'));
});

test('Phase 11: All 6 2027 Tournament Series Schedule hubs exist, have valid metadata, and are published in sitemapBuilders', () => {
  assert.equal(SERIES_2027_BASE_PATH, '/poker-series/2027');
  assert.equal(SERIES_2027_SCHEDULES.length, 6);
  assert.ok(getSeries2027BySlug('rungood-poker-series-2027-schedule'));
  assert.ok(getSeries2027BySlug('wsop-2027-schedule'));
  for (const s of SERIES_2027_SCHEDULES) {
    assert.ok(s.description.length <= 160, `${s.slug} description exceeds 160 chars`);
    assert.ok(Array.isArray(s.expectedQuarters) && s.expectedQuarters.length === 4);
    assert.ok(Array.isArray(s.faqs) && s.faqs.length >= 2);
  }
  const paths = new Set(SERIES_GUIDE_PAGES.map((p) => p.path));
  assert.ok(paths.has('/poker-series/2027'));
  assert.ok(paths.has('/poker-series/2027/rungood-poker-series-2027-schedule'));
  assert.ok(paths.has('/poker-series/2027/wsop-2027-schedule'));
});
