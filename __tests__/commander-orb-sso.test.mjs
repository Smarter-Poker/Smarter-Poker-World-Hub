/**
 * GUARD: __tests__/commander-orb-sso.test.mjs
 *
 * 2026-11-27, Dan: Club Commander kept asking for a password when opened from
 * the hub instead of staying signed in. Root cause: the Commander card read
 * localStorage['smarter-poker-auth'].session.access_token. supabase-js v2
 * stores the session flat, so the token was always undefined, the SSO hop
 * never ran, and every click landed on the Commander password form.
 *
 * These pins keep the card on the SDK session and the one-time SSO endpoint.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('the Commander card opens through openClubCommander', () => {
  const hub = code(read('src/world/WorldHub.tsx'));
  const block = hub.slice(hub.indexOf("orbId === 'club-commander'"), hub.indexOf("orbId === 'club-arena'"));
  assert.match(block, /openClubCommander\(\)/);
  assert.doesNotMatch(block, /smarter-poker-auth/, 'never read the raw storage blob for the token');
});

test('nothing reads the non-existent .session wrapper from the stored v2 session', () => {
  const hub = code(read('src/world/WorldHub.tsx'));
  assert.doesNotMatch(hub, /auth\??\.session\??\.access_token/);
});

test('openClubCommander takes the token from supabase.auth.getSession() and calls the SSO endpoint', () => {
  const src = code(read('src/lib/commander/openClubCommander.js'));
  assert.match(src, /supabase\.auth\.getSession\(\)/);
  assert.match(src, /data\?\.session\?\.access_token/);
  assert.match(src, /\/api\/auth\/commander-sso/);
  assert.match(src, /Authorization: `Bearer \$\{accessToken\}`/);
  assert.doesNotMatch(src, /localStorage/);
});

test('openClubCommander stays same-origin inside installed standalone/fullscreen PWAs', () => {
  const src = code(read('src/lib/commander/openClubCommander.js'));
  assert.match(src, /export function isInstalledStandalonePwa/);
  assert.match(src, /export function resolveCommanderHref/);
  assert.match(src, /navigator\?\.standalone === true/);
  assert.match(src, /display-mode: standalone/);
  assert.match(src, /display-mode: fullscreen/);
  assert.match(src, /if \(isInstalledStandalonePwa\(\)\)\s*\{\s*window\.location\.href = '\/commander\/login';\s*return;\s*\}/);
});

test('Home Games launch buttons route through resolveCommanderHref instead of hardcoding commander.smarter.poker', () => {
  for (const relPath of [
    'src/components/poker-near-me/CreateHomeGame.jsx',
    'src/components/poker-near-me/HostHomeGameButton.jsx',
    'pages/hub/social-pages/create.js',
    'pages/hub/commander/home-games/index.js',
  ]) {
    const src = code(read(relPath));
    assert.match(src, /resolveCommanderHref\(/, `${relPath} must use resolveCommanderHref`);
    assert.doesNotMatch(src, /window\.location\.href\s*=\s*['"`]https:\/\/commander\.smarter\.poker/, `${relPath} must not hardcode commander.smarter.poker in window.location.href`);
  }
});

test('Home Games static SEO pages intercept Commander links via handleCommanderLinkClick in standalone PWAs', () => {
  const helperSrc = code(read('src/lib/commander/openClubCommander.js'));
  assert.match(helperSrc, /export function handleCommanderLinkClick/);
  for (const relPath of [
    'pages/hub/home-games/in/index.js',
    'pages/hub/home-games/in/[state]/index.js',
    'pages/hub/home-games/in/[state]/[city].js',
    'pages/hub/home-games/near-me.js',
  ]) {
    const src = code(read(relPath));
    assert.match(src, /handleCommanderLinkClick\(/, `${relPath} must wire handleCommanderLinkClick for standalone PWA`);
  }
});
