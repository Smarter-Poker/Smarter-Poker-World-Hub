// LAW (2026-12-10): `Access-Control-Allow-Origin: *` is for public data only,
// never with credentials, and pages state their own origin.
//
// OWASP ZAP (2026-12-08, medium "Cross-Domain Misconfiguration") found pages
// answering `Access-Control-Allow-Origin: *`. Nothing here wrote it on a
// page: it was the platform's default for static and prerendered responses.
// next.config.js now states this origin on every non-API, non-build-asset
// path, which replaces that default.
//
// API routes split two ways. Private routes use src/lib/cors.js (an
// allowlist of our own origins, Phase 6.1.13 and the 2026-12-08 review F6.9).
// The routes below are public, read-only or stateless data that third parties
// are meant to read (the /api/ai agent endpoints, the MCP read endpoint,
// datasets, feeds, oEmbed, badges, the streamer command bots), so they keep
// `*`. The law: a route may send `*` only if it is on this list, and none
// of them may send Allow-Credentials or read the caller's session, so `*`
// can never hand a third party anything a signed-in visitor sees.
// Adding a route here is a decision that its answer is public; say why in
// the route.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PUBLIC_WILDCARD_ROUTES = new Set([
  'pages/api/ai/backlink-opportunities.js',
  'pages/api/ai/bankroll.js',
  'pages/api/ai/batch-solve.js',
  'pages/api/ai/club-arena.js',
  'pages/api/ai/commander.js',
  'pages/api/ai/comparisons.js',
  'pages/api/ai/corpus.js',
  'pages/api/ai/crawler-status.js',
  'pages/api/ai/facts.js',
  'pages/api/ai/freerolls.js',
  'pages/api/ai/freshness-ledger.js',
  'pages/api/ai/geo-directory.geojson.js',
  'pages/api/ai/home-games.js',
  'pages/api/ai/icm.js',
  'pages/api/ai/knowledge-graph.js',
  'pages/api/ai/lessons.js',
  'pages/api/ai/messenger.js',
  'pages/api/ai/odds.js',
  'pages/api/ai/poker-academy.js',
  'pages/api/ai/poker-brain.js',
  'pages/api/ai/preflop.js',
  'pages/api/ai/rag-chunks.js',
  'pages/api/ai/sandbox.js',
  'pages/api/ai/social-reels.js',
  'pages/api/ai/solve-question.js',
  'pages/api/ai/terms.js',
  'pages/api/ai/toke-tracker.js',
  'pages/api/ai/training.js',
  'pages/api/ai/trivia.js',
  'pages/api/ai/video-library.js',
  'pages/api/datasets/catalog.js',
  'pages/api/datasets/citation.js',
  'pages/api/datasets/notebook.js',
  'pages/api/datasets/us-poker-rooms-2027.js',
  'pages/api/feeds/research.js',
  'pages/api/mcp/index.js',
  'pages/api/og/formula-card.js',
  'pages/api/search/suggest.js',
  'pages/api/seo/badge.js',
  'pages/api/seo/indexnow.js',
  'pages/api/seo/oembed.js',
  'pages/api/seo/outreach-generator.js',
  'pages/api/seo/referral-stats.js',
  'pages/api/seo/research-chart.js',
  'pages/api/seo/series-calendar.js',
  'pages/api/stream/cmd.js',
  'pages/api/stream/discord.js',
]);

const WILDCARD = /Access-Control-Allow-Origin['"]\s*[,:]\s*['"]\*['"]/;

function walk(dir, out = []) {
  for (const name of fs.readdirSync(path.join(ROOT, dir))) {
    const rel = path.posix.join(dir, name);
    if (fs.statSync(path.join(ROOT, rel)).isDirectory()) walk(rel, out);
    else if (/\.(jsx?|tsx?|mjs)$/.test(name)) out.push(rel);
  }
  return out;
}

test('only the listed public routes answer with a wildcard origin', () => {
  const wildcard = walk('pages/api').filter((f) => WILDCARD.test(read(f)));
  const unlisted = wildcard.filter((f) => !PUBLIC_WILDCARD_ROUTES.has(f));
  assert.deepEqual(unlisted, [], 'a route that is not public data must use src/lib/cors.js applyCors');
  for (const f of PUBLIC_WILDCARD_ROUTES) assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} is gone; drop it from the list`);
});

test('no wildcard route sends credentials or reads the caller session', () => {
  for (const f of PUBLIC_WILDCARD_ROUTES) {
    const src = read(f);
    assert.doesNotMatch(src, /Access-Control-Allow-Credentials/i, `${f} pairs * with credentials`);
    assert.doesNotMatch(src, /auth\.getUser\(|req\.cookies|headers\.cookie|getUserFromRequest|requireAuth|guardUser/, `${f} reads a session behind *`);
  }
});

test('src/lib/cors.js never answers *', () => {
  const src = read('src/lib/cors.js');
  assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, ''), WILDCARD);
});

test('pages state this origin instead of the platform default *', async () => {
  const mod = { exports: {} };
  runInNewContext(read('next.config.js'), {
    module: mod,
    require: (name) => name === '@ducanh2912/next-pwa'
      ? { default: () => (config) => config }
      : createRequire(path.join(ROOT, 'next.config.js'))(name),
    __dirname: ROOT,
    process, console,
  });
  const rules = await mod.exports.headers();
  const require = createRequire(import.meta.url);
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const acao = (p) => rules
    .filter((r) => pathToRegexp(r.source).test(p))
    .flatMap((r) => r.headers)
    .filter((h) => h.key.toLowerCase() === 'access-control-allow-origin')
    .map((h) => String(h.value));
  const values = (p) => [...acao(p)];
  for (const p of ['/', '/hub', '/hub/club-arena/clubs', '/compare', '/hub/poker-near-me/venues']) {
    assert.deepEqual(values(p), ['https://smarter.poker'], `${p} states its own origin`);
  }
  for (const p of ['/api/health', '/api/ai/facts', '/_next/static/chunks/main.js']) {
    assert.deepEqual(values(p), [], `${p} keeps its own answer`);
  }
});
