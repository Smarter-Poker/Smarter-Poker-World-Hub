/**
 * Phase 8 Stream 2: World Hub Root `public/` Static Image Caching + Top Public GET `SELECT *` Slimming
 *
 * Verifies:
 *  1. `vercel.json` is valid JSON with zero duplicate header sources, defines
 *     the 6 clean single-segment root static image rules (`/:file.png`,
 *     `/:file.jpg`, `/:file.jpeg`, `/:file.webp`, `/:file.svg`, `/:file.ico`)
 *     with `Cache-Control: public, max-age=2592000, stale-while-revalidate=604800`,
 *     and places `/default-avatar.png` AFTER `/:file.png` (immediately after
 *     the 6 rules) with `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`
 *     to honor the `AVATARS ARE NOT CACHED FOR A MONTH` law.
 *  2. `pages/api/poker/live-tables.js`, `pages/api/poker/promotions.js`, and
 *     `pages/api/news/magazine-pdf.js` no longer use `.select('*')` on their
 *     target public GET queries and preserve every required column.
 *
 * Zero node_modules dependencies so CHECK 8 runs this suite without npm ci.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ROOT_IMAGE_SOURCES = [
  '/:file.png',
  '/:file.jpg',
  '/:file.jpeg',
  '/:file.webp',
  '/:file.svg',
  '/:file.ico',
];

const EXPECTED_ROOT_IMAGE_CC = 'public, max-age=2592000, stale-while-revalidate=604800';
const EXPECTED_DEFAULT_AVATAR_CC = 'public, max-age=86400, stale-while-revalidate=604800';

test('vercel.json is valid JSON, has zero duplicate header sources, and caches root static images safely', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers || [];
  assert.ok(Array.isArray(headers) && headers.length > 0, 'vercel.json must define headers array');

  // Zero duplicate header sources
  const seen = new Set();
  const duplicates = [];
  for (const entry of headers) {
    if (seen.has(entry.source)) duplicates.push(entry.source);
    seen.add(entry.source);
  }
  assert.deepEqual(duplicates, [], `vercel.json has duplicate header source(s): ${duplicates.join(', ')}`);

  const cacheOf = (entry) => (entry?.headers || []).find((h) => h.key === 'Cache-Control')?.value || '';

  // All 6 single-segment root static image rules present with expected Cache-Control
  const rootIndices = [];
  for (const src of ROOT_IMAGE_SOURCES) {
    const idx = headers.findIndex((e) => e.source === src);
    assert.ok(idx >= 0, `vercel.json must define root static image header rule for ${src}`);
    assert.equal(
      cacheOf(headers[idx]),
      EXPECTED_ROOT_IMAGE_CC,
      `${src} must set Cache-Control: ${EXPECTED_ROOT_IMAGE_CC}`,
    );
    rootIndices.push(idx);
  }

  // /default-avatar.png must appear AFTER /:file.png (and immediately after the 6 root image rules) with max-age=86400
  const pngIdx = headers.findIndex((e) => e.source === '/:file.png');
  const defaultAvatarIdx = headers.findIndex((e) => e.source === '/default-avatar.png');
  assert.ok(defaultAvatarIdx >= 0, 'vercel.json must define /default-avatar.png header rule');
  assert.ok(
    defaultAvatarIdx > pngIdx,
    `/default-avatar.png (index ${defaultAvatarIdx}) must appear AFTER /:file.png (index ${pngIdx}) so it overrides the 30-day rule`,
  );
  assert.equal(
    defaultAvatarIdx,
    Math.max(...rootIndices) + 1,
    '/default-avatar.png must appear immediately after the 6 root static image rules',
  );
  assert.equal(
    cacheOf(headers[defaultAvatarIdx]),
    EXPECTED_DEFAULT_AVATAR_CC,
    `/default-avatar.png must set Cache-Control: ${EXPECTED_DEFAULT_AVATAR_CC}`,
  );
});

function parseSelectColumns(selectLiteral) {
  return selectLiteral
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
}

test('pages/api/poker/live-tables.js replaces .select("*") on venue_live_tables Mode 2 with explicit columns', () => {
  const src = read('pages/api/poker/live-tables.js');
  assert.doesNotMatch(
    src,
    /\.from\(\s*['"]venue_live_tables['"]\s*\)[\s\S]{0,120}\.select\(\s*['"]\*['"]\s*\)/,
    'live-tables.js must not use .select("*") on venue_live_tables',
  );

  const matches = [...src.matchAll(/\.from\(\s*['"]venue_live_tables['"]\s*\)\s*\.select\(\s*['"]([^'"]+)['"]\s*\)/g)];
  assert.ok(matches.length >= 2, `expected at least 2 venue_live_tables .select() calls, found ${matches.length}`);

  const requiredMode2Columns = [
    'id',
    'bravo_slug',
    'venue_name',
    'game_name',
    'tables_running',
    'players_waiting',
    'scrape_timestamp',
    'scrape_batch_id',
    'source',
    'data_quality',
    'observation_kind',
    'buyin_range',
    'runs_schedule',
  ];

  // Mode 2 is the second venue_live_tables query
  const mode2Cols = parseSelectColumns(matches[1][1]);
  for (const col of requiredMode2Columns) {
    assert.ok(
      mode2Cols.includes(col),
      `live-tables.js Mode 2 venue_live_tables select must include required column "${col}"`,
    );
  }
});

test('pages/api/poker/promotions.js replaces .select("*") on page_activity and page_notifications with explicit columns', () => {
  const src = read('pages/api/poker/promotions.js');
  assert.doesNotMatch(
    src,
    /\.select\(\s*['"]\*['"]\s*\)/,
    'promotions.js must not use .select("*")',
  );

  const activityMatch = src.match(/\.from\(\s*['"]page_activity['"]\s*\)\s*\.select\(\s*['"]([^'"]+)['"]\s*\)/);
  assert.ok(activityMatch, 'promotions.js must have explicit .select(...) on page_activity');
  const activityCols = parseSelectColumns(activityMatch[1]);
  for (const col of ['id', 'page_type', 'page_id', 'content', 'created_at']) {
    assert.ok(activityCols.includes(col), `promotions.js page_activity select must include "${col}"`);
  }

  const notifMatch = src.match(/\.from\(\s*['"]page_notifications['"]\s*\)\s*\.select\(\s*['"]([^'"]+)['"]\s*\)/);
  assert.ok(notifMatch, 'promotions.js must have explicit .select(...) on page_notifications');
  const notifCols = parseSelectColumns(notifMatch[1]);
  for (const col of ['id', 'page_type', 'page_id', 'title', 'message', 'created_at']) {
    assert.ok(notifCols.includes(col), `promotions.js page_notifications select must include "${col}"`);
  }
});

test('pages/api/news/magazine-pdf.js replaces .select("*") on both magazine_issues queries with explicit columns', () => {
  const src = read('pages/api/news/magazine-pdf.js');
  assert.doesNotMatch(
    src,
    /\.select\(\s*['"]\*['"]\s*\)/,
    'magazine-pdf.js must not use .select("*")',
  );

  const matches = [...src.matchAll(/\.from\(\s*['"]magazine_issues['"]\s*\)\s*\.select\(\s*['"]([^'"]+)['"]\s*\)/g)];
  assert.equal(matches.length, 2, `expected 2 magazine_issues .select() calls in magazine-pdf.js, found ${matches.length}`);

  const requiredCols = [
    'id',
    'status',
    'slug',
    'issue_period',
    'issue_number',
    'volume_number',
    'title',
    'cover_headline',
    'cover_subheadline',
    'cover_image_url',
    'editor_note',
    'page_count',
    'pdf_url',
    'manifest_json',
  ];

  for (const [idx, m] of matches.entries()) {
    const cols = parseSelectColumns(m[1]);
    for (const col of requiredCols) {
      assert.ok(
        cols.includes(col),
        `magazine-pdf.js magazine_issues query #${idx + 1} must include required column "${col}"`,
      );
    }
  }
});
