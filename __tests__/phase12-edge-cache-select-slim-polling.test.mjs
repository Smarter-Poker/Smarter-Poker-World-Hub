/**
 * Phase 12: World Hub Edge Caching, News Select Slimming, Background-Tab Polling Guards,
 * and Dynamic Confetti Bundle Splitting
 *
 * Verifies:
 *  1. `vercel.json` is valid JSON with zero duplicate header sources, un-stomps the 6
 *     public `/hub/*` SSR pages AFTER the `/hub/...` wildcard, un-stomps the 13 public
 *     read-only API routes AFTER `/api/(.*)` (clearing Pragma and Expires), and never
 *     publicly caches `/api/auth/*`, `/api/club-arena/*`, or account/commerce routes.
 *  2. `pages/api/news/articles.js` replaces `.select('*')` on `poker_news` with explicit
 *     column projections that always exclude `search_vector` and only include `content`
 *     when `includeContent` is true.
 *  3. `pages/api/video-library/catalog.js` keeps `private, no-store` for 4xx/5xx paths
 *     and sets `public, s-maxage=300, stale-while-revalidate=600` on 200 responses.
 *  4. The 4 previously unguarded network `setInterval` pollers skip ticks when
 *     `document.hidden` is true, catch up on `visibilitychange`, and clean up on unmount.
 *  5. `src/components/social/SharePostModal.jsx` dynamically imports `canvas-confetti`
 *     instead of statically bundling it into every feed/profile page.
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

const EXPECTED_HUB_OVERRIDES = {
  '/hub/news': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
  '/hub/poker-academy': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
  '/hub/training/academy': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
  '/hub/trivia': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
  '/hub/reels': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
  '/hub/lives': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
};

const EXPECTED_API_OVERRIDES = {
  '/api/training/node-range-matrix': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/training/drill-pack': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/training/node-chain': 'public, s-maxage=300, stale-while-revalidate=600',
  '/api/trivia/community-split': 'public, s-maxage=120, stale-while-revalidate=600',
  '/api/trivia/tournament-highlights': 'public, s-maxage=60, stale-while-revalidate=300',
  '/api/video-library/catalog': 'public, s-maxage=300, stale-while-revalidate=600',
  '/api/glossary-markdown': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/learn-markdown': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/compare-markdown': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/discovery-markdown': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/hub-tool-markdown': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/app-links/aasa': 'public, s-maxage=3600, stale-while-revalidate=86400',
  '/api/app-links/assetlinks': 'public, s-maxage=3600, stale-while-revalidate=86400',
};

test('vercel.json un-stomps Phase 12 public /hub/* SSR pages and public read-only APIs safely', () => {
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
  const hasBlank = (entry, key) => (entry?.headers || []).some((h) => h.key === key && h.value === '');

  // Public /hub/* SSR page overrides must sit AFTER the /hub/... wildcard
  const hubWildcardIdx = headers.findIndex((e) => String(e.source).startsWith('/hub/((?!'));
  assert.ok(hubWildcardIdx >= 0, 'vercel.json must retain the /hub/... wildcard rule');

  for (const [source, expectedCache] of Object.entries(EXPECTED_HUB_OVERRIDES)) {
    const idx = headers.findIndex((e) => e.source === source);
    assert.ok(idx > hubWildcardIdx, `${source} must sit AFTER the /hub/... wildcard rule`);
    assert.equal(cacheOf(headers[idx]), expectedCache, `${source} must set Cache-Control: ${expectedCache}`);
    assert.ok(hasBlank(headers[idx], 'Pragma'), `${source} must clear Pragma`);
  }

  // Public read-only API overrides must sit AFTER /api/(.*)
  const apiBlanketIdx = headers.findIndex((e) => e.source === '/api/(.*)');
  assert.ok(apiBlanketIdx >= 0, 'vercel.json must retain /api/(.*) blanket no-store rule');

  for (const [source, expectedCache] of Object.entries(EXPECTED_API_OVERRIDES)) {
    const idx = headers.findIndex((e) => e.source === source);
    assert.ok(idx > apiBlanketIdx, `${source} must sit AFTER /api/(.*)`);
    assert.equal(cacheOf(headers[idx]), expectedCache, `${source} must set Cache-Control: ${expectedCache}`);
    assert.ok(hasBlank(headers[idx], 'Pragma'), `${source} must clear Pragma`);
    assert.ok(hasBlank(headers[idx], 'Expires'), `${source} must clear Expires`);
  }

  // Never publicly cache auth, club-arena, or account/commerce API routes
  const forbidden = /\/api\/auth\/|order-ledger|checkout|cart|diamond|vip|club-arena|fulfillment|wishlist|user\//;
  for (const entry of headers) {
    if (!String(entry.source).startsWith('/api/')) continue;
    if (!cacheOf(entry).startsWith('public')) continue;
    assert.doesNotMatch(entry.source, forbidden, `${entry.source} must never be publicly cached`);
  }
});

test('pages/api/news/articles.js replaces select("*") with explicit column projections', () => {
  const src = read('pages/api/news/articles.js');
  assert.doesNotMatch(
    src,
    /\.from\(\s*['"]poker_news['"]\s*\)\.select\(\s*['"]\*['"]/,
    'articles.js must not use .select("*") on poker_news',
  );

  const listMatch = src.match(/const ARTICLE_LIST_SELECT = '([^']+)'/);
  assert.ok(listMatch, 'articles.js must define ARTICLE_LIST_SELECT');
  const cols = listMatch[1].split(',').map((c) => c.trim()).filter(Boolean);

  for (const required of [
    'id',
    'title',
    'slug',
    'excerpt',
    'summary',
    'image_url',
    'category',
    'read_time',
    'views',
    'author_name',
    'source_name',
    'source_url',
    'source_box',
    'is_featured',
    'published_at',
    'updated_at',
  ]) {
    assert.ok(cols.includes(required), `ARTICLE_LIST_SELECT must include "${required}"`);
  }

  assert.ok(!cols.includes('search_vector'), 'ARTICLE_LIST_SELECT must never include search_vector');
  assert.ok(!cols.includes('content'), 'ARTICLE_LIST_SELECT must exclude content by default');
  assert.match(
    src,
    /const ARTICLE_WITH_CONTENT_SELECT = `\$\{ARTICLE_LIST_SELECT\}, content`/,
    'articles.js must include content only via ARTICLE_WITH_CONTENT_SELECT',
  );
  assert.match(
    src,
    /const selectColumns = includeContent \? ARTICLE_WITH_CONTENT_SELECT : ARTICLE_LIST_SELECT/,
    'articles.js must switch projections based on includeContent',
  );
});

test('pages/api/video-library/catalog.js sets public edge caching on 200 and keeps private, no-store on errors', () => {
  const src = read('pages/api/video-library/catalog.js');
  assert.match(
    src,
    /res\.setHeader\('Cache-Control', 'private, no-store'\)[\s\S]*if \(req\.method !== 'GET'\)/,
    'catalog.js must default to private, no-store before early 4xx/5xx responses',
  );
  assert.match(
    src,
    /res\.setHeader\('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600'\);\s*return res\.status\(200\)\.json\(/,
    'catalog.js must set public, s-maxage=300, stale-while-revalidate=600 on 200 responses',
  );
});

test('all 4 Phase 12 network pollers guard setInterval with document.hidden and resume on visibilitychange', () => {
  const pollers = [
    'pages/hub/venues/[id].js',
    'pages/hub/commander/tournament/[id]/my-status.js',
    'src/components/poker/TableExperienceComponents.jsx',
    'src/hooks/useAssistant.js',
  ];

  for (const rel of pollers) {
    const src = read(rel);
    if (rel === 'src/hooks/useAssistant.js') {
      assert.match(
        src,
        /document\.visibilityState === 'hidden'/,
        `${rel} must skip background-tab polling ticks via document.visibilityState === 'hidden'`,
      );
      // TRAINING-REQUEST-CAPS-1 (2026-12-20): the interval is a shared constant because the audit route's
      // request cap is computed from it (src/lib/personal-assistant/leakAuditBudget.mjs).
      assert.match(src, /setInterval\(poll, LEAK_AUDIT_POLL_INTERVAL_MS\)/, `${rel} must poll on the shared LEAK_AUDIT_POLL_INTERVAL_MS`);
      assert.match(read('src/lib/personal-assistant/leakAuditBudget.mjs'), /export const LEAK_AUDIT_POLL_INTERVAL_MS = 2_000;/, 'the audit poll interval stays 2 seconds');
    } else {
      assert.match(
        src,
        /setInterval\((?:\(\)\s*=>|function\s*\(\))\s*\{\s*if\s*\(typeof document !== 'undefined' && document\.hidden\)\s*return;/,
        `${rel} must skip background-tab polling ticks via typeof document !== 'undefined' && document.hidden`,
      );
    }
    assert.match(
      src,
      /document\.addEventListener\('visibilitychange',/,
      `${rel} must register a visibilitychange listener for foreground catch-up`,
    );
    assert.match(
      src,
      /document\.removeEventListener\('visibilitychange',/,
      `${rel} must remove its visibilitychange listener on unmount`,
    );
  }
});

test('src/components/social/SharePostModal.jsx dynamically imports canvas-confetti', () => {
  const src = read('src/components/social/SharePostModal.jsx');
  assert.doesNotMatch(
    src,
    /^\s*import\s+confetti\s+from\s+['"]canvas-confetti['"]/m,
    'SharePostModal.jsx must not statically import canvas-confetti at top level',
  );
  assert.match(
    src,
    /const\s*\{\s*default:\s*confetti\s*\}\s*=\s*await\s+import\(\s*['"]canvas-confetti['"]\s*\)/,
    'SharePostModal.jsx must dynamically import canvas-confetti inside the share-success handler',
  );
});
