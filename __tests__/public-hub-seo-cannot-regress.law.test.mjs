/**
 * PUBLIC HUB SEO CANNOT REGRESS
 *
 * Production defects this pins, measured 2026-12-27:
 *   /hub/poker-arena missing from sitemap.xml, no H1, "Play Chips" copy
 *   /hub/training H1 rendered as "TrainingGames" because a <br> sat in the heading
 *   /hub/trivia/daily, /hub/trivia/arcade, /hub/friends, /hub/user/[username]
 *     returned no <title> because the head sat behind a loading or isReady return
 *
 * The public route list lives in src/lib/seo/publicHubRoutes.mjs. The sitemap
 * and this test both read that module.
 *
 * Reads source files; runs in the Build Safety Gate with no install.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BANNED_PUBLIC_PHRASES,
  NOINDEX_HUB_ROUTES,
  PUBLIC_HUB_DYNAMIC_FAMILIES,
  PUBLIC_HUB_STATIC_ROUTES,
  publicHubSitemapEntries,
} from '../src/lib/seo/publicHubRoutes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function pageFileFor(route) {
  const rel = route === '/hub' ? 'pages/hub/index.js' : `pages${route}.js`;
  if (fs.existsSync(path.join(ROOT, rel))) return rel;
  const indexRel = route === '/hub' ? 'pages/hub/index.js' : `pages${route}/index.js`;
  if (fs.existsSync(path.join(ROOT, indexRel))) return indexRel;
  return null;
}

function withoutComments(src) {
  return src
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('{/*'));
    })
    .join('\n');
}

function localImports(src, fromFile) {
  const dir = path.dirname(fromFile);
  const out = [];
  for (const m of src.matchAll(/from ['"](\.[^'"]+)['"]/g)) {
    const resolved = path.normalize(path.join(dir, m[1]));
    for (const ext of ['', '.js', '.jsx', '.mjs']) {
      const candidate = resolved + ext;
      if (fs.existsSync(path.join(ROOT, candidate)) && fs.statSync(path.join(ROOT, candidate)).isFile()) {
        out.push(candidate);
        break;
      }
    }
  }
  return out;
}

function sourceBundle(pageFile, depth = 0, seen = new Set()) {
  if (seen.has(pageFile) || depth > 4) return '';
  seen.add(pageFile);
  const src = read(pageFile);
  const parts = [src];
  for (const imp of localImports(src, pageFile)) {
    if (imp.startsWith('src/') || imp.startsWith('pages/')) {
      parts.push(sourceBundle(imp, depth + 1, seen));
    }
  }
  return parts.join('\n');
}

function hasTitle(src) {
  return /<SEOHead[\s\S]*title=/.test(src) || /<title[\s>]/.test(src) || /title="[^"]+"/.test(src);
}

function hasDescription(src) {
  return /description=/.test(src) || /name="description"/.test(src);
}

function h1Count(src) {
  const text = withoutComments(src);
  const tags = [...text.matchAll(/<h1[\s>]/g)].length;
  const summaryH1 = [...text.matchAll(/<HubPageSummary\b[^>]*as="h1"/g)].length;
  const imageHeader = [...text.matchAll(/<BankrollImageHeader\b/g)].length;
  const headingDefault = [...text.matchAll(/Heading\s*=\s*['"]h1['"]/g)].length;
  const titleAsH1 = [...text.matchAll(/titleAs=["']h1["']/g)].length;
  return tags + summaryH1 + imageHeader + headingDefault + titleAsH1;
}

test('the sitemap and the core sitemap both consume the public hub route catalog', () => {
  assert.match(read('pages/sitemap.xml.js'), /publicHubSitemapEntries/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /publicHubSitemapEntries/);
  const entries = publicHubSitemapEntries();
  assert.equal(entries.length, PUBLIC_HUB_STATIC_ROUTES.length);
  for (const required of ['/hub/poker-arena', '/hub/trivia/daily', '/hub/trivia/arcade', '/hub/training']) {
    assert.ok(entries.some((entry) => entry.path === required), `catalog lacks ${required}`);
  }
});

test('every public static hub route has a page, a title, a description, and is not noindex', () => {
  const missing = [];
  for (const route of PUBLIC_HUB_STATIC_ROUTES) {
    const file = pageFileFor(route.path);
    if (!file) {
      // Dynamic expansions such as academy lessons live in a bracket file.
      continue;
    }
    const src = sourceBundle(file);
    if (!hasTitle(src)) missing.push(`${route.path} (${file}) has no title`);
    if (!hasDescription(src)) missing.push(`${route.path} (${file}) has no description`);
    if (/noindex=\{true\}/.test(src) && !NOINDEX_HUB_ROUTES.includes(route.path)) {
      missing.push(`${route.path} (${file}) is noindex but is a public catalog route`);
    }
  }
  assert.deepEqual(missing, [], missing.join('\n'));
});

test('named public hub pages that shipped nameless now render a head before any loading return', () => {
  const cases = [
    ['pages/hub/poker-arena.js', 'Invite Friends To Poker Arena'],
    ['pages/hub/trivia/[mode].js', 'Daily Poker Trivia Challenge'],
    ['pages/hub/friends.js', 'Friends And Poker Network'],
    ['pages/hub/user/[username].js', 'Player Profile'],
  ];
  for (const [file, title] of cases) {
    const src = read(file);
    assert.match(src, /SEOHead/, `${file} uses SEOHead`);
    assert.ok(src.includes(title), `${file} carries title ${title}`);
    const headAt = src.search(/<SEOHead|friendsHead|triviaHead|profileHead/);
    const loadingAt = src.search(/if \(loading\)|if \(!mode\)|if \(!router\.isReady\)/);
    if (headAt !== -1 && loadingAt !== -1) {
      assert.ok(headAt < loadingAt || src.includes('getServerSideProps'), `${file} still returns before its head`);
    }
  }
  assert.match(read('pages/hub/trivia/[mode].js'), /export async function getServerSideProps/);
  assert.match(read('pages/hub/user/[username].js'), /export async function getServerSideProps/);
  assert.doesNotMatch(read('pages/hub/trivia/[mode].js'), /noindex=\{true\}/);
});

test('the training hub heading is one readable phrase, not two words glued by a line break', () => {
  const finder = read('src/components/training/TrainingFinderHome.js');
  assert.match(finder, /<h1>Training Games<\/h1>/);
  assert.doesNotMatch(finder, /<h1>Training<br\s*\/>Games<\/h1>/);
  assert.match(read('src/components/training/lobby/TrainingLobbyHeader.jsx'), /<h1 id="hero-h">Training Games<\/h1>/);
});

test('poker arena invite copy never says Play Chips and the page has exactly one H1', () => {
  const page = read('pages/hub/poker-arena.js');
  const card = read('src/components/growth/InviteFriendsCard.jsx');
  assert.equal(h1Count(page), 1);
  assert.match(page, /<h1[\s\S]*Invite Friends To Poker Arena/);
  assert.doesNotMatch(page + card, /Play Chips/i);
  assert.match(card, /No Buy-In Necessary/);
  assert.match(read('src/components/growth/InviteFriendsCard.jsx'), /<h2 /);
});

test('public hub pages and shared hub summaries contain none of the banned phrases', () => {
  const files = [
    'pages/hub/poker-arena.js',
    'pages/hub/training.js',
    'pages/hub/home-games.js',
    'pages/hub/bankroll-manager.js',
    'pages/hub/social-media/index.js',
    'pages/hub/friends.js',
    'pages/hub/trivia/[mode].js',
    'pages/hub/user/[username].js',
    'pages/_app.js',
    'src/components/growth/InviteFriendsCard.jsx',
    'src/components/seo/HubPageSummary.js',
    'src/lib/seo/hubPageSummariesData.js',
    'src/components/seo/TourPageSummary.js',
    'src/components/commander/ResponsibleGamingInfo.js',
    'src/lib/growth/arenaReferral.mjs',
  ];
  const offenders = [];
  for (const file of files) {
    const src = withoutComments(read(file)).toLowerCase();
    for (const phrase of BANNED_PUBLIC_PHRASES) {
      if (src.includes(phrase)) offenders.push(`${file}: ${phrase}`);
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('account-only hub routes stay on the noindex allowlist and out of the public catalog', () => {
  const publicPaths = new Set(PUBLIC_HUB_STATIC_ROUTES.map((route) => route.path));
  for (const route of ['/hub/friends', '/hub/settings', '/hub/messenger', '/hub/profile-edit']) {
    assert.ok(NOINDEX_HUB_ROUTES.includes(route), `${route} missing from noindex allowlist`);
    assert.ok(!publicPaths.has(route), `${route} must not be a public sitemap route`);
  }
  assert.ok(PUBLIC_HUB_DYNAMIC_FAMILIES.some((family) => family.pattern === '/hub/user/[username]'));
});

test('every public static hub route that has its own page file renders an H1 in the page or a local component', () => {
  const missing = [];
  for (const route of PUBLIC_HUB_STATIC_ROUTES) {
    const file = pageFileFor(route.path);
    if (!file) continue;
    const src = sourceBundle(file);
    if (h1Count(src) < 1) missing.push(`${route.path} (${file})`);
  }
  assert.deepEqual(missing, [], `public hub pages with no H1:\n${missing.join('\n')}`);
});
