/**
 * LAW: Club Arena reaches players through ONE rewrite, never through a copy.
 *
 * Until 2026-09-03 the Vite bundle was committed into this repo's
 * public/hub/club-arena/ - 1,383 files - and every Club Arena merge produced a
 * `chore(club-arena): sync build` commit here plus a 4-5 minute rebuild of the
 * entire World Hub, about twenty times a day, before a player saw the change.
 *
 * Now the Club Arena repo publishes to its own static origin and this repo
 * proxies it. Two things must stay true, and neither is obvious to someone
 * reading a single file:
 *
 *   1. The rewrite exists and points at the origin. Delete it and every Club
 *      Arena route 404s instantly.
 *   2. The copy does not come back. A well-meaning "let's vendor it again"
 *      would silently take precedence over the rewrite for any path that
 *      matched a file - Next.js serves public/ before afterFiles rewrites -
 *      so production would serve a stale bundle with no error anywhere.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ORIGIN = 'https://ca-static.smarter.poker';
const config = readFileSync(join(ROOT, 'next.config.js'), 'utf8');

test('the rewrite proxies /hub/club-arena to the Club Arena origin', () => {
  assert.match(
    config,
    /source: '\/hub\/club-arena',\s*destination: 'https:\/\/ca-static\.smarter\.poker\/index\.html'/,
    'the bare /hub/club-arena rewrite is missing — the lobby would 404'
  );
  assert.match(
    config,
    /source: '\/hub\/club-arena\/:path\*',\s*destination: 'https:\/\/ca-static\.smarter\.poker\/:path\*'/,
    'the /hub/club-arena/:path* rewrite is missing — every asset and SPA route would 404'
  );
});

test('the rewrite is in afterFiles, so a real file would still win (and there must be none)', () => {
  const after = config.slice(config.indexOf('afterFiles:'), config.indexOf('fallback:'));
  assert.ok(after.includes(ORIGIN), 'the Club Arena rewrite is not in afterFiles');
});

test('the vendored copy has not come back', () => {
  assert.equal(
    existsSync(join(ROOT, 'public/hub/club-arena')),
    false,
    'public/hub/club-arena/ exists again. Next.js serves public/ BEFORE afterFiles rewrites, ' +
      'so this directory silently overrides the origin and production would serve whatever is ' +
      'in it. Club Arena publishes to its own origin; delete this and let the rewrite work.'
  );
  const tracked = execSync('git ls-files public/hub/club-arena | head -5', { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.equal(tracked, '', `public/hub/club-arena is tracked again:\n${tracked}`);
});

test('nothing in this repo still expects to build or sync the bundle', () => {
  for (const gone of [
    'scripts/sync-club-arena.sh',
    'scripts/build-club-arena.sh',
    'scripts/ci/check-ca-build-provenance.mjs',
    'scripts/ci/check-ca-protected-features.mjs',
    'scripts/ci/check-ca-throwables-freshness.mjs',
    'scripts/hooks/pre-push-club-arena.sh',
    '.github/workflows/club-arena-scheduled-deploy.yml',
  ]) {
    assert.equal(existsSync(join(ROOT, gone)), false, `${gone} is back — it only made sense while the bundle lived here`);
  }
});

function walkSourceFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(?:js|jsx|ts|tsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('no page or component uses Next.js client navigation (<Link> or router.push/replace) to /hub/club-arena', () => {
  const files = [...walkSourceFiles(join(ROOT, 'pages')), ...walkSourceFiles(join(ROOT, 'src'))];
  const linkViolations = [];
  const routerViolations = [];
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

  for (const file of files) {
    const rel = relative(ROOT, file);
    const src = stripComments(readFileSync(file, 'utf8'));
    if (/<Link\b[^>]*\bhref\s*=\s*(?:\{\s*)?["'`]\/hub\/club-arena\b/.test(src)) {
      linkViolations.push(rel);
    }
    if (/\brouter\.(?:push|replace)\(\s*["'`]\/hub\/club-arena\b/.test(src)) {
      routerViolations.push(rel);
    }
  }

  assert.deepEqual(
    linkViolations,
    [],
    `<Link href="/hub/club-arena..."> attempts client-side Next.js routing across a reverse-proxy rewrite; use <a href="/hub/club-arena"> instead:\n  ${linkViolations.join('\n  ')}`
  );
  assert.deepEqual(
    routerViolations,
    [],
    `router.push/replace('/hub/club-arena...') attempts client-side Next.js routing across a reverse-proxy rewrite; use window.location.assign('/hub/club-arena') instead:\n  ${routerViolations.join('\n  ')}`
  );

  const quickActions = readFileSync(join(ROOT, 'src/world/components/Geeves/DynamicQuickActions.tsx'), 'utf8');
  assert.match(
    quickActions,
    /action\.navigate\.startsWith\('\/hub\/club-arena'\)[\s\S]{0,120}window\.location\.assign\(action\.navigate\)/,
    'DynamicQuickActions must hard-navigate /hub/club-arena via window.location.assign'
  );

  // Every dynamic notification/banner navigator must hard-navigate `/hub/club-arena*`
  // via `window.location.assign(...)` instead of Next.js client `router.push(...)`,
  // and no source file may emit the non-existent singular `/hub/club-arena/club/` path
  // (Club Arena mounts `clubs/:clubId`).
  for (const [relPath, pattern, msg] of [
    [
      'src/components/notifications/HubNotificationsFeed.jsx',
      /localPath\.startsWith\('\/hub\/club-arena\/'\)[\s\S]{0,600}window\.location\.assign\(localPath\)/,
      'HubNotificationsFeed must hard-navigate /hub/club-arena* via window.location.assign',
    ],
    [
      'pages/hub/social-media/index.js',
      /target\.startsWith\('\/hub\/club-arena\/'\)[\s\S]{0,240}window\.location\.assign\(target\)/,
      'social-media notification modal must hard-navigate /hub/club-arena* via window.location.assign',
    ],
    [
      'src/components/seo/KingsClubOfferBanner.jsx',
      /dest\.startsWith\('\/hub\/club-arena'\)[\s\S]{0,120}window\.location\.assign\(dest\)/,
      'KingsClubOfferBanner must hard-navigate /hub/club-arena* via window.location.assign',
    ],
  ]) {
    assert.match(readFileSync(join(ROOT, relPath), 'utf8'), pattern, msg);
  }

  const singularClubPathViolations = [];
  for (const file of files) {
    const rel = relative(ROOT, file);
    const src = stripComments(readFileSync(file, 'utf8'));
    if (/['"`]\/hub\/club-arena\/club\//.test(src)) {
      singularClubPathViolations.push(rel);
    }
  }
  assert.deepEqual(
    singularClubPathViolations,
    [],
    `Club Arena mounts /hub/club-arena/clubs/:clubId (plural), never /hub/club-arena/club/:clubId:\n  ${singularClubPathViolations.join('\n  ')}`
  );
});
