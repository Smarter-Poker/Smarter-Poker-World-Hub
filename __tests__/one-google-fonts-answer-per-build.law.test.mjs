/**
 * ONE GOOGLE FONTS ANSWER PER BUILD (2026-12-01).
 *
 * The Preflop Charts "Frequently Asked Questions" heading rendered in Times
 * New Roman on production and failed e2e/036 at every width. The heading was
 * right: font-family: var(--font-roboto-condensed), ... But the server HTML
 * carried Roboto Condensed's class as `__variable_4b56ce` while the shipped
 * CSS defined `__variable_3ee9ea`, so the variable was never set.
 *
 * next/font/google names that class after a hash of the @font-face CSS it
 * builds from what Google Fonts returns, and it memoizes downloads only in
 * process memory. #3339 (2026-11-28) put each webpack compiler in its own
 * build worker process, so the server and client compilations downloaded
 * separately, and Google sometimes answers Roboto Condensed with dynamically
 * subset `/l/font?kit=` files whose bytes differ from the static ones.
 *
 * scripts/patch-next.js (patch 7b) routes Next's Google fetch through a
 * store that next.config.js names once per build, so every worker of one
 * build gets the same bytes. This file proves it against the installed
 * Next source with a server that, like Google, answers differently each time.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const {
  FETCH_RESOURCE_CACHE_ENV,
  patchNextGoogleFontFetchResourceSource,
} = require('../scripts/next-google-font-loader-patch.cjs');

const INSTALLED = path.join(REPO, 'node_modules/next/dist/compiled/@next/font/dist/google/fetch-resource.js');

function patchedInstalledSource() {
  const result = patchNextGoogleFontFetchResourceSource(fs.readFileSync(INSTALLED, 'utf8'));
  assert.ok(['patched', 'already-patched'].includes(result.status));
  return result.source;
}

// Each call is a fresh copy of Next's fetch-resource module, as each build
// worker is a fresh process with its own module cache.
function loadWorkerCopy(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'font-worker-'));
  fs.writeFileSync(path.join(dir, 'fetch-resource.js'), source);
  fs.writeFileSync(path.join(dir, 'get-proxy-agent.js'), 'exports.getProxyAgent = () => undefined;\n');
  return require(path.join(dir, 'fetch-resource.js')).fetchResource;
}

async function withVaryingServer(run) {
  let hits = 0;
  const server = http.createServer((request, response) => {
    hits += 1;
    response.writeHead(200);
    response.end(`answer-${hits}`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(`http://127.0.0.1:${server.address().port}/css2?family=Roboto+Condensed`, () => hits);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('the installed Next Google fetch is patchable, and the patch is idempotent', () => {
  const source = patchedInstalledSource();
  assert.match(source, /function fetchResourceFromNetwork\(url, isDev, errorMessage\) \{/);
  assert.match(source, /function fetchResource\(url, isDev, errorMessage\) \{/);
  assert.ok(source.includes(FETCH_RESOURCE_CACHE_ENV));
  const again = patchNextGoogleFontFetchResourceSource(source);
  assert.equal(again.status, 'already-patched');
  assert.equal(again.source, source);
});

test('a Next upgrade that renames the fetch fails the build instead of downloading per worker', () => {
  assert.throws(
    () => patchNextGoogleFontFetchResourceSource('function fetchUrl(url) {}\n'),
    /Expected one Next Google font fetchResource declaration, found 0/
  );
});

test('two build workers of one build get the same Google answer, fetched once', async () => {
  const source = patchedInstalledSource();
  const previous = process.env[FETCH_RESOURCE_CACHE_ENV];
  process.env[FETCH_RESOURCE_CACHE_ENV] = fs.mkdtempSync(path.join(os.tmpdir(), 'font-store-'));
  try {
    await withVaryingServer(async (url, hits) => {
      const server = await loadWorkerCopy(source)(url, false);
      const client = await loadWorkerCopy(source)(url, false);
      assert.equal(server.toString(), 'answer-1');
      assert.equal(client.toString(), 'answer-1', 'the client compilation must reuse the server compilation bytes');
      assert.equal(hits(), 1);
    });
  } finally {
    if (previous === undefined) delete process.env[FETCH_RESOURCE_CACHE_ENV];
    else process.env[FETCH_RESOURCE_CACHE_ENV] = previous;
  }
});

test('without the build store each worker asks again, which is how the classes diverged', async () => {
  const source = patchedInstalledSource();
  const previous = process.env[FETCH_RESOURCE_CACHE_ENV];
  delete process.env[FETCH_RESOURCE_CACHE_ENV];
  try {
    await withVaryingServer(async (url) => {
      const server = await loadWorkerCopy(source)(url, false);
      const client = await loadWorkerCopy(source)(url, false);
      assert.notEqual(server.toString(), client.toString());
    });
  } finally {
    if (previous !== undefined) process.env[FETCH_RESOURCE_CACHE_ENV] = previous;
  }
});

test('next.config.js names one store per build before any compiler worker forks', () => {
  const config = fs.readFileSync(path.join(REPO, 'next.config.js'), 'utf8');
  const naming = config.indexOf(`process.env.${FETCH_RESOURCE_CACHE_ENV} = `);
  assert.ok(naming > 0, 'next.config.js must name the build store');
  assert.ok(naming < config.indexOf('const nextConfig = {'), 'the store is named at load, before the build starts');
  assert.match(config, new RegExp(`if \\(!process\\.env\\.${FETCH_RESOURCE_CACHE_ENV}\\)`), 'workers keep the inherited store');
  assert.match(config, /`smarter-next-font-\$\{process\.pid\}-\$\{Date\.now\(\)\}`/, 'one store per build, never reused');
  assert.match(config, /webpackBuildWorker: true/);
});

test('both production build entry points apply the patch before next build', () => {
  const patchScript = fs.readFileSync(path.join(REPO, 'scripts/patch-next.js'), 'utf8');
  assert.match(patchScript, /patchNextGoogleFontFetchResourceSource\(fs\.readFileSync\(fetchResourcePath, 'utf8'\)\)/);
  assert.match(patchScript, /next\/dist\/compiled\/@next\/font\/dist\/google\/fetch-resource\.js/);
  const { scripts } = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  for (const name of ['build', 'build:vercel']) {
    const command = scripts[name];
    const patch = command.indexOf('node scripts/patch-next.js');
    const build = command.search(/next(?:\/dist\/bin\/next)? build/);
    assert.ok(patch >= 0 && build > patch, `${name} must run scripts/patch-next.js before next build`);
  }
});
