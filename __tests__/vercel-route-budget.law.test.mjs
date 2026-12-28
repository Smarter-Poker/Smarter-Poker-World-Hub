/**
 * Vercel refuses a deployment with more than 2048 routes. On 2026-12-22 one new
 * dynamic API page made 2049 and production stopped deploying, with every check
 * green, because nothing counted routes before the merge (alert 462693).
 *
 * The estimate adds up what the builder (@vercel/next) emits and is calibrated
 * on that failed build. If this fails, remove or combine rules; do not raise
 * the budget.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const {
  compactMarkdownRewrites,
  expandMarkdownRewrites,
} = require('../src/lib/build/markdownRewriteGroups.js');

const VERCEL_LIMIT = 2048;
const BUDGET = 1950;
// Commit 6d845f786 was refused with 2049 routes; the countable parts below came
// to 1958 there. The other 91 are the builder's own routes and the middleware
// matchers.
const BUILDER_ROUTES = 91;

function loadNextConfig() {
  const load = Module._load;
  Module._load = function patched(request, ...rest) {
    if (request === '@ducanh2912/next-pwa') return { default: () => (config) => config };
    if (request === 'botid/next/config') return { withBotId: (config) => config };
    return load.call(this, request, ...rest);
  };
  try {
    return require('../next.config.js');
  } finally {
    Module._load = load;
  }
}

function pageFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pageFiles(full);
    return /\.(js|jsx|ts|tsx)$/.test(entry.name) && !entry.name.startsWith('_') ? [full] : [];
  });
}

const DATA_EXPORT =
  /export (?:async )?(?:function|const) (?:getServerSideProps|getStaticProps)|export \{[^}]*(?:getServerSideProps|getStaticProps)/;

async function countRoutes() {
  const config = loadNextConfig();
  const [headers, redirects, rewrites] = await Promise.all([
    config.headers(), config.redirects(), config.rewrites(),
  ]);
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const pages = pageFiles(path.join(ROOT, 'pages'));
  const dynamic = pages.filter((file) => path.relative(ROOT, file).includes('['));
  const withData = pages.filter(
    (file) =>
      !dynamic.includes(file) &&
      !file.includes(`${path.sep}pages${path.sep}api${path.sep}`) &&
      DATA_EXPORT.test(fs.readFileSync(file, 'utf8'))
  );
  const parts = {
    vercelJson: vercel.headers.length + vercel.redirects.length + vercel.rewrites.length,
    headers: headers.length,
    redirects: redirects.length,
    rewrites: rewrites.beforeFiles.length + rewrites.afterFiles.length + rewrites.fallback.length,
    // Each is emitted once as a page and once as its /_next/data twin.
    dynamicPages: dynamic.length * 2,
    dataPages: withData.length * 2,
    builder: BUILDER_ROUTES,
  };
  return { parts, rewrites, total: Object.values(parts).reduce((sum, n) => sum + n, 0) };
}

const accept = [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }];
const query = [{ type: 'query', key: 'format', value: 'md' }];
const page = (source, has = accept) => ({
  source, has, destination: `/api/hub-tool-markdown?path=${source}`,
});

test('the site stays well under the number of routes Vercel will deploy', async () => {
  const { parts, total } = await countRoutes();
  assert.ok(
    total <= BUDGET,
    `about ${total} routes, budget ${BUDGET}, Vercel refuses more than ${VERCEL_LIMIT}: ${JSON.stringify(parts)}`
  );
});

test('exact Markdown pages compile into shared rules, and every page is still there', () => {
  const rules = ['/tools', '/press', '/hub/poker-news'].flatMap((s) => [page(s), page(s, query)]);
  const compiled = compactMarkdownRewrites(rules);
  assert.deepEqual(compiled, [
    { source: '/:path(tools|press|hub/poker-news)', has: accept, destination: '/api/hub-tool-markdown?path=/:path' },
    { source: '/:path(tools|press|hub/poker-news)', has: query, destination: '/api/hub-tool-markdown?path=/:path' },
  ]);
  const byKey = (a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b));
  assert.deepEqual(expandMarkdownRewrites(compiled).sort(byKey), rules.sort(byKey));
});

test('a page never jumps ahead of an earlier rule that takes the same path', () => {
  for (const source of ['/compare/:slug', '/compare/:rest*', '/:any(.*)', '/compare/best']) {
    const earlier = { source, has: accept, destination: '/api/compare-markdown' };
    const compiled = compactMarkdownRewrites([page('/tools'), earlier, page('/compare/best')]);
    assert.deepEqual(compiled, [page('/tools'), earlier, page('/compare/best')], source);
  }
  const unrelated = { source: '/learn/:slug', has: accept, destination: '/api/learn-markdown' };
  assert.equal(compactMarkdownRewrites([page('/tools'), unrelated, page('/compare/best')]).length, 2);
});

test('the rules that ship list exact pages only and fit the source limit', async () => {
  const { rewrites } = await countRoutes();
  const groups = rewrites.beforeFiles.filter((rule) => rule.source.startsWith('/:path('));
  assert.ok(groups.length > 0 && groups.length < 20, `${groups.length} compiled rules`);
  let pages = 0;
  for (const rule of groups) {
    assert.ok(rule.source.length <= 4096, 'Next and Vercel cap a source at 4096 characters');
    // `path` is the one key the handler ignores, so the capture adds nothing.
    assert.equal(rule.destination, '/api/hub-tool-markdown?path=/:path');
    const match = new RegExp(`^/${rule.source.slice('/:path'.length)}$`);
    for (const { source, destination } of expandMarkdownRewrites([rule])) {
      assert.equal(`/${match.exec(source)?.[1]}`, source);
      assert.equal(match.test(`${source}/extra`), false);
      assert.equal(destination, `/api/hub-tool-markdown?path=${source}`);
      pages += 1;
    }
  }
  assert.ok(pages >= 180, `expected at least 180 page rules, got ${pages}`);
});

test('the five Academy aliases share an exact permanent redirect without catching nested pages', async () => {
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const redirects = await loadNextConfig().redirects();
  const aliases = ['/poker-academy', '/academy', '/free-poker-course', '/learn-poker', '/learn/poker'];
  const matching = redirects.filter(rule => !rule.has && !rule.missing && aliases.some(alias => pathToRegexp(rule.source).test(alias)));
  assert.equal(matching.length, 1);
  const [rule] = matching;
  assert.equal(rule.destination, '/hub/poker-academy');
  assert.equal(rule.permanent, true);
  const pattern = pathToRegexp(rule.source);
  for (const alias of aliases) {
    assert.match(alias, pattern);
    assert.doesNotMatch(alias + '/other', pattern);
    assert.doesNotMatch(alias + '-other', pattern);
  }
  assert.doesNotMatch(rule.destination, pattern);
});

test('the retired videos ship as a few rules and every address still answers the same', async () => {
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const { buildMergedPageRedirects } = require('../src/lib/seo/mergedPages.js');
  const source = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
  const start = source.indexOf('async redirects()');
  const method = source.slice(start, source.indexOf('async rewrites()', start)).replace(/,\s*$/, '');
  const written = await Function('buildMergedPageRedirects', `return ({${method}})`)(buildMergedPageRedirects).redirects();
  const shipped = await loadNextConfig().redirects();
  const isWatch = (rule) => rule.source.startsWith('/hub/video-library/watch/');
  const answer = (rules) => {
    const compiled = rules.filter(isWatch).map((rule) => [pathToRegexp(rule.source, [], { strict: true, sensitive: false }), rule]);
    return (address) => compiled.find(([pattern]) => pattern.test(address))?.[1].destination;
  };
  const before = answer(written);
  const after = answer(shipped);
  const videos = [...new Set(written.filter(isWatch).map((rule) => rule.source.split('/')[4]))];
  assert.ok(videos.length >= 70, `${videos.length} retired videos`);
  for (const id of [...videos, 'dQw4w9WgXcQ', `${videos[0]}x`]) {
    for (const tail of ['', '/any-slug', '/a/b']) {
      const address = `/hub/video-library/watch/${id}${tail}`;
      assert.equal(after(address), before(address), address);
    }
  }
  for (const rule of written.filter((r) => isWatch(r) && !r.source.includes(':')))
    assert.equal(after(rule.source), rule.destination, rule.source);
  assert.ok(shipped.filter(isWatch).length <= 6, 'one rule per destination, not one per video');
  assert.deepEqual(shipped.filter((r) => !isWatch(r)), written.filter((r) => !isWatch(r)));
  for (const rule of shipped.filter(isWatch)) assert.ok(rule.source.length <= 4096);
});
