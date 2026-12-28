/**
 * CLIENT BUNDLES NEVER IMPORT NODE CRYPTO OR STREAM (2026-11-28)
 *
 * e2e/mobile-budget.spec.ts counts every script a World root downloads at
 * 375px. On main b398ad1e almost every root carried
 * next/dist/compiled/crypto-browserify (about 98 KB) and stream-browserify
 * (about 24 KB). No root imported Node's crypto itself. The sign-in and
 * sign-up pages did, and World roots prefetch those pages (the unlock gates,
 * Sign In links and Create Free Account calls to action are on screen for a
 * signed-out visitor):
 *
 *   pages/auth/login.js, pages/auth/reset-password.js, pages/auth/signup.js
 *     -> src/lib/passwordStrength.js: require('crypto') behind a
 *        "server only" runtime branch. Webpack bundles a require() whatever
 *        branch it sits in.
 *   pages/auth/signup.js, pages/auth/callback.js, pages/hub/verify-phone.js
 *     -> src/lib/promoCampaigns/promoSignupToken.mjs: `import crypto from
 *        'crypto'` for the server-side HMAC signer, next to the localStorage
 *        and device-id helpers those pages actually call.
 *
 * Next resolves a browser `crypto` import to crypto-browserify, whose hash
 * streams pull in stream-browserify. Fixed at the root: SHA-1 for the HIBP
 * check uses Web Crypto only, and the browser helpers moved to
 * promoSignupStorage.mjs, which imports nothing (Web Crypto randomUUID /
 * getRandomValues for the device id). The signer stays server-side and
 * re-exports the helpers. No webpack fallback stubs crypto out.
 *
 * This law walks the static import graph (scripts/ci/lib/clientImportGraph.mjs:
 * local files, vendored commander-shared and node_modules resolved for the
 * browser; dynamic import() not followed) from pages/_app.js, every World
 * root and the guest pages they prefetch, and fails on any path to Node's
 * crypto or stream, or to the browserify packages directly.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClientImportGraph } from '../scripts/ci/lib/clientImportGraph.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const graph = createClientImportGraph(ROOT);

// /hub/poker-near-me and /hub/marketplace are server redirects to the lobby and
// the Diamond Store, so those destination pages are what a browser bundles.
const WORLD_ROOTS = [
  'pages/hub/bankroll-manager.js',
  'pages/hub/preflop-charts.js',
  'pages/hub/poker-near-me/lobby.js',
  'pages/hub/personal-assistant/index.js',
  'pages/hub/training.js',
  'pages/hub/news.js',
  'pages/hub/trivia/index.js',
  'pages/hub/video-library.js',
  'pages/hub/poker-tools.js',
  'pages/hub/social-pages/index.js',
  'pages/hub/toke-tracker/index.js',
  'pages/hub/diamond-store.js',
  'pages/hub/social-media/index.js',
];
// Guest pages a World root links to with prefetch, and the page the
// equity-calculator law also covers.
const PREFETCHED_GUEST_PAGES = [
  'pages/auth/login.js',
  'pages/auth/signup.js',
  'pages/auth/callback.js',
  'pages/auth/reset-password.js',
  'pages/hub/verify-phone.js',
  'pages/hub/training/equity-calculator.js',
];
const ENTRIES = ['pages/_app.js', ...WORLD_ROOTS, ...PREFETCHED_GUEST_PAGES];

const FORBIDDEN_BUILTINS = new Set(['crypto', 'stream']);
const FORBIDDEN_PACKAGES = /^(crypto-browserify|stream-browserify|readable-stream|browserify-\w+|create-hash|create-hmac|cipher-base|hash-base)$/;

test('the walker reads a real graph and sees Node crypto where it is', () => {
  const app = graph.walk('pages/_app.js');
  assert.ok(app.files.size > 100, `pages/_app.js graph has only ${app.files.size} files; the walker is broken`);
  assert.ok(app.packages.size > 3, 'the walker resolved almost no node_modules packages; it is broken');
  // The server-side signer must still be seen importing crypto, or this law
  // could pass by detecting nothing.
  const signer = graph.walk('src/lib/promoCampaigns/promoSignupToken.mjs');
  assert.ok(signer.builtins.some((b) => b.name === 'crypto'), 'the walker no longer detects a Node crypto import');
});

for (const entry of ENTRIES) {
  test(`${entry} has no static path to Node crypto or stream`, () => {
    const g = graph.walk(entry);
    assert.ok(g.files.size > 5, `${entry}: graph has only ${g.files.size} files; the walker is broken`);
    for (const b of g.builtins) {
      assert.ok(!FORBIDDEN_BUILTINS.has(b.name), `${entry} imports Node '${b.name}' in the browser bundle: ${g.chainTo(b.from)} -> ${b.name}. ` +
        'Use Web Crypto (crypto.subtle, crypto.randomUUID, crypto.getRandomValues), move the server code out of the client module, or load it with import().');
    }
    for (const pkg of g.packages) {
      assert.ok(!FORBIDDEN_PACKAGES.test(pkg), `${entry} bundles ${pkg}, a Node crypto/stream polyfill`);
    }
  });
}
