import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function getHeader(entry, key) {
  return (entry?.headers ?? []).find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;
}

test('1. vercel.json is valid JSON and places private & public API overrides AFTER /api/(.*)', () => {
  const vercel = JSON.parse(read('vercel.json'));
  assert.ok(Array.isArray(vercel.headers), 'vercel.json.headers must be an array');

  const apiCatchAllIdx = vercel.headers.findIndex((h) => h.source === '/api/(.*)');
  assert.ok(apiCatchAllIdx >= 0, 'vercel.json must define /api/(.*) no-store catch-all');

  // Verify no duplicate source entries exist
  const seenSources = new Set();
  for (const entry of vercel.headers) {
    assert.ok(!seenSources.has(entry.source), `Duplicate vercel.json header source: ${entry.source}`);
    seenSources.add(entry.source);
  }

  // Private per-user routes MUST appear AFTER /api/(.*) so they are not clobbered back to no-store,
  // and MUST remain strictly private (never public / s-maxage).
  const privateOverrides = [
    '/api/notifications/feed',
    '/api/user/get-header-stats',
  ];
  for (const source of privateOverrides) {
    const idx = vercel.headers.findIndex((h) => h.source === source);
    assert.ok(idx > apiCatchAllIdx, `${source} must appear AFTER /api/(.*) (idx=${idx}, catchAll=${apiCatchAllIdx})`);
    const cc = getHeader(vercel.headers[idx], 'Cache-Control') || '';
    assert.match(cc, /\bprivate\b/, `${source} must stay private`);
    assert.doesNotMatch(cc, /\bpublic\b|\bs-maxage=/, `${source} must never be publicly CDN-cached`);
    assert.equal(getHeader(vercel.headers[idx], 'Pragma'), '');
    assert.equal(getHeader(vercel.headers[idx], 'Expires'), '');
  }

  // Verified public GET-only CDN overrides MUST appear AFTER /api/(.*) with public + s-maxage.
  const publicOverrides = [
    '/api/ai/:path*',
    '/api/avatars',
    '/api/club-arena/public-clubs',
    '/api/club-arena/health',
    '/api/training/preflop-ranges',
    '/api/training/solver-policy-contract',
    '/api/assistant/archetypes',
    '/api/assistant/sandbox/weekly-spot',
    '/api/link-preview',
    '/api/og/chart/:type',
    '/api/push/vapid-public-key',
    '/api/openapi',
    '/api/live/gifts',
    '/api/games/:slug',
  ];
  for (const source of publicOverrides) {
    const idx = vercel.headers.findIndex((h) => h.source === source);
    assert.ok(idx > apiCatchAllIdx, `${source} must appear AFTER /api/(.*) (idx=${idx}, catchAll=${apiCatchAllIdx})`);
    const cc = getHeader(vercel.headers[idx], 'Cache-Control') || '';
    assert.match(cc, /\bpublic\b/, `${source} must set public Cache-Control`);
    assert.match(cc, /\bs-maxage=\d+/, `${source} must set s-maxage`);
    assert.equal(getHeader(vercel.headers[idx], 'Pragma'), '');
    assert.equal(getHeader(vercel.headers[idx], 'Expires'), '');
  }
});

test('2. No auth, login, session, admin, or private user API route is publicly cached in vercel.json', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const forbiddenPublicPatterns = [
    /^\/api\/auth(\/|$)/i,
    /^\/api\/login/i,
    /^\/api\/session/i,
    /^\/api\/admin(\/|$)/i,
    /^\/api\/user(\/|$)/i,
    /^\/api\/notifications(\/|$)/i,
    /^\/api\/bankroll\/linked-venues$/i,
    /^\/api\/poker\/checkins\/leaderboard$/i,
    /^\/api\/poker\/checkins\/badges$/i,
    /^\/api\/assistant\/leaks\/examples$/i,
    /^\/api\/club-arena\/sticker-assets$/i,
    /^\/api\/tournaments?(\/|$)/i,
  ];

  for (const entry of vercel.headers) {
    const cc = getHeader(entry, 'Cache-Control') || '';
    if (!/\bpublic\b/.test(cc) && !/\bs-maxage=/.test(cc)) continue;
    for (const pat of forbiddenPublicPatterns) {
      assert.doesNotMatch(
        entry.source,
        pat,
        `Sensitive route ${entry.source} must never have public CDN caching (Cache-Control: "${cc}")`,
      );
    }
  }
});

test('3. All pages/api/ai/** routes are public read-only/stateless endpoints compatible with /api/ai/:path*', () => {
  const aiFiles = walkFiles(join(ROOT, 'pages/api/ai')).sort();
  assert.ok(aiFiles.length > 0, 'Expected pages/api/ai routes to exist');
  for (const fullPath of aiFiles) {
    const src = readFileSync(fullPath, 'utf8');
    assert.match(
      src,
      /Cache-Control['"],\s*['"]public,[^'"]*s-maxage=\d+/,
      `${fullPath} must emit public s-maxage Cache-Control`,
    );
    assert.doesNotMatch(
      src,
      /\b(getServerUserWithFallback|getSession|req\.cookies)\b/,
      `${fullPath} must not depend on user auth/cookies while covered by /api/ai/:path*`,
    );
  }
});

test('4. Newly cached public GET-only catalog/aggregate handlers emit explicit public Cache-Control headers', () => {
  const expected = [
    ['pages/api/live/gifts.js', 'public, s-maxage=30, stale-while-revalidate=120'],
    ['pages/api/games/[slug].js', 'public, s-maxage=300, stale-while-revalidate=3600'],
  ];

  for (const [rel, headerVal] of expected) {
    const src = read(rel);
    assert.ok(
      src.includes(`res.setHeader('Cache-Control', '${headerVal}')`),
      `${rel} must set Cache-Control: ${headerVal}`,
    );
    assert.doesNotMatch(
      src,
      /\b(getServerUserWithFallback|req\.headers\.authorization|req\.cookies)\b/i,
      `${rel} must remain anonymous/public`,
    );
  }
});

test('5. Postgres Pools enforce bounded max and idleTimeoutMillis across API and operator scripts', () => {
  const execSql = read('pages/api/admin/execute-sql.js');
  const execStart = execSql.indexOf('new Pool({');
  const execPool = execSql.slice(execStart, execSql.indexOf('});', execStart) + 3);
  assert.match(execPool, /max:\s*1\b/, 'execute-sql.js must set max: 1');
  const execIdleMatch = execPool.match(/idleTimeoutMillis:\s*(\d[\d_]*)/);
  assert.ok(execIdleMatch, 'execute-sql.js must set idleTimeoutMillis');
  const execIdle = Number(execIdleMatch[1].replace(/_/g, ''));
  assert.ok(execIdle > 0 && execIdle <= 5000, `execute-sql.js idleTimeoutMillis (${execIdle}) must be in (0, 5000]`);

  const solverDb = read('scripts/lib/solver-operator-db.js');
  const solverStart = solverDb.indexOf('new Pool({');
  const solverPool = solverDb.slice(solverStart, solverDb.indexOf('});', solverStart) + 3);
  assert.match(solverPool, /\bmax\b/, 'solver-operator-db.js must pass bounded max');
  const solverIdleMatch = solverPool.match(/idleTimeoutMillis:\s*(\d[\d_]*)/);
  assert.ok(solverIdleMatch, 'solver-operator-db.js must set idleTimeoutMillis');
  const solverIdle = Number(solverIdleMatch[1].replace(/_/g, ''));
  assert.ok(solverIdle > 0 && solverIdle <= 30000, `solver-operator-db.js idleTimeoutMillis (${solverIdle}) must be in (0, 30000]`);

  const tmpTable = read('scripts/_tmp_table_state.js');
  const tmpStart = tmpTable.indexOf('new Pool({');
  const tmpPool = tmpTable.slice(tmpStart, tmpTable.indexOf('});', tmpStart) + 3);
  assert.match(tmpPool, /max:\s*1\b/, '_tmp_table_state.js must set max: 1');
  const tmpIdleMatch = tmpPool.match(/idleTimeoutMillis:\s*(\d[\d_]*)/);
  assert.ok(tmpIdleMatch, '_tmp_table_state.js must set idleTimeoutMillis');
  const tmpIdle = Number(tmpIdleMatch[1].replace(/_/g, ''));
  assert.ok(tmpIdle > 0 && tmpIdle <= 30000, `_tmp_table_state.js idleTimeoutMillis (${tmpIdle}) must be in (0, 30000]`);
});
