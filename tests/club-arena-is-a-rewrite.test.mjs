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
  const singularClubPathViolations = [];
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const parsedFiles = files.map((file) => {
    const rel = relative(ROOT, file).replace(/\\/g, '/');
    const raw = readFileSync(file, 'utf8');
    const src = stripComments(raw);
    return { rel, raw, src };
  });

  for (const { rel, src } of parsedFiles) {
    if (/<Link\b[^>]*\bhref\s*=\s*(?:\{\s*)?["'`]\/hub\/club-arena\b/.test(src)) {
      linkViolations.push(rel);
    }
    if (/\brouter\.(?:push|replace)\(\s*["'`]\/hub\/club-arena\b/.test(src)) {
      routerViolations.push(rel);
    }
    if (/['"`]\/hub\/club-arena\/club\//.test(src)) {
      singularClubPathViolations.push(rel);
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

  const rawByRel = new Map(parsedFiles.map((f) => [f.rel, f.raw]));
  const readCached = (relPath) => rawByRel.get(relPath) ?? readFileSync(join(ROOT, relPath), 'utf8');

  const quickActions = readCached('src/world/components/Geeves/DynamicQuickActions.tsx');
  assert.match(
    quickActions,
    /action\.navigate\.startsWith\('\/hub\/club-arena'\)[\s\S]{0,120}window\.location\.assign\(action\.navigate\)/,
    'DynamicQuickActions must hard-navigate /hub/club-arena via window.location.assign'
  );

  // Every dynamic notification/banner/product/SEO navigator must hard-navigate `/hub/club-arena*`
  // via `<a href={...}>` or `window.location.assign(...)` instead of Next.js client `<Link>` / `router.push(...)`,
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
    [
      'pages/404.js',
      /isClubArenaHref\(item\.href\)\s*\?\s*'a'\s*:\s*Link/,
      'pages/404.js RECOVERY_ROUTES must render <a href> for /hub/club-arena*',
    ],
    [
      'src/components/landing/LandingProductSummary.js',
      /isClubArenaHref\(product\.href\)\s*\?\s*\(\s*<a\b[^>]*href=\{product\.href\}/,
      'LandingProductSummary LANDING_PRODUCTS must render <a href> for /hub/club-arena*',
    ],
    [
      'src/components/seo/HubPageSummary.js',
      /isClubArenaHref\(link\.href\)\s*\?\s*\(\s*<a\b[^>]*href=\{link\.href\}/,
      'HubPageSummary entry.links must render <a href> for /hub/club-arena*',
    ],
    [
      'pages/sitemap.js',
      /isClubArenaHref\(item\.href\)\s*\?\s*\(\s*<a\b[^>]*href=\{item\.href\}/,
      'pages/sitemap.js CORE_HUB_LINKS must render <a href> for /hub/club-arena*',
    ],
    [
      'src/components/features/FeatureLanderLayout.js',
      /isClubArenaHref\(primaryCtaHref\)\s*\?\s*\(\s*<a\b[^>]*href=\{primaryCtaHref\}[\s\S]*isClubArenaHref\(t\.href\)\s*\?\s*\(\s*<a\b[^>]*href=\{t\.href\}/,
      'FeatureLanderLayout primaryCtaHref and tools must render <a href> for /hub/club-arena*',
    ],
    [
      'pages/features/index.js',
      /isClubArenaHref\(feat\.appHref\)\s*\?\s*\(\s*<a\b[^>]*href=\{feat\.appHref\}/,
      'pages/features/index.js feat.appHref must render <a href> for /hub/club-arena*',
    ],
    [
      'pages/compare/decision-matrix.js',
      /isClubArenaHref\(d\.winnerHref\)\s*\?\s*\(\s*<a\b[^>]*href=\{d\.winnerHref\}/,
      'pages/compare/decision-matrix.js d.winnerHref must render <a href> for /hub/club-arena*',
    ],
    [
      'pages/hub/training/academy/[phaseId]/[courseId].js',
      /isClubArenaHref\(phase5Coaching\.ctaHref\)\s*\?\s*<a\b[^>]*href=\{phase5Coaching\.ctaHref\}[\s\S]*isClubArenaHref\(phase5CourseNote\.actionHref\)\s*\?\s*<a\b[^>]*href=\{phase5CourseNote\.actionHref\}/,
      'Academy course page phase5Coaching.ctaHref and phase5CourseNote.actionHref must render <a href> for /hub/club-arena*',
    ],
    [
      'src/world/PremiumHub.tsx',
      /route === '\/hub\/club-arena'[\s\S]{0,120}window\.location\.assign\(route\)/,
      'PremiumHub handleCardClick must hard-navigate /hub/club-arena* via window.location.assign',
    ],
  ]) {
    assert.match(readCached(relPath), pattern, msg);
  }

  // Generalized class-wide guard: any page/component in pages/ or src/ that defines
  // non-asset `/hub/club-arena` navigation targets (or consumes a shared navigation data
  // module whose exported links include `/hub/club-arena`) and also invokes `<Link` or
  // `router.push` / `router.replace` MUST have an explicit `/hub/club-arena` hard-navigation
  // guard (`<a href={...}>` or `window.location.assign/replace/href`).
  const CA_DATA_IMPORT_PATTERNS = [
    /\b(?:HUB_PAGE_SUMMARIES|getHubPageSummary)\b[\s\S]{0,160}hubPageSummariesData/,
    /\bPOKER_ROADMAPS\b[\s\S]{0,160}content\/learn\/roadmaps/,
    /\bGLOSSARY_TERMS\b[\s\S]{0,160}content\/glossary\/terms/,
    /\bPRODUCTS\b[\s\S]{0,160}content\/compare\/(?:pages|facts)/,
    /\b(?:getPhase5Coaching|PHASE_5_COACHING|getGoalTrackPhase5CourseNote|GOAL_TRACK_PHASE5_NOTES)\b[\s\S]{0,200}content\/academy\/curriculum/,
    /\b(?:arenaCard|arenaSteps|arenaDestinations|afterPhoneReward)\b[\s\S]{0,200}arenaRewards/,
  ];
  const hasNonAssetClubArenaLiteral = (src) => {
    if (!src.includes('/hub/club-arena')) return false;
    const withoutNonNavigationRefs = src
      .replace(/<link\b[^>]*\brel\s*=\s*["']prefetch["'][^>]*>/g, ' ')
      .replace(/['"`]\/hub\/club-arena\/[^'"`]*\.(?:webp|png|jpe?g|svg|gif|mp3|wav|ogg|mp4|vtt|json)['"`]/gi, ' ')
      .replace(/['"`]\/hub\/club-arena\/(?:cards|card-backs|chips|sounds|images|assets|felt|avatars)\/[^'"`]*['"`]/g, ' ')
      .replace(/\bpath\s*===\s*['"`]\/hub\/club-arena['"`]\s*\|\|\s*path\.startsWith\(['"`]\/hub\/club-arena\/['"`]\)/g, ' ');
    return /['"`]\/hub\/club-arena(?:[/?#][^'"`]*)?['"`]/.test(withoutNonNavigationRefs);
  };
  const usesClientRouterOrDynamicLink = (src) =>
    /<Link\b[^>]*\bhref\s*=\s*\{/.test(src) || /\brouter\.(?:push|replace)\s*\(/.test(src);
  const hasExplicitClubArenaHardNavGuard = (src) =>
    /\bisClubArenaHref\b/.test(src) ||
    /\bisClubArena\b/.test(src) ||
    /\bsafeClubArenaPath\b/.test(src) ||
    /\bneedsHardNav\b/.test(src) ||
    /\bHARD_NAV_PREFIXES\b/.test(src) ||
    /\bArenaRewardMessage\b/.test(src) ||
    /window\.location\.(?:assign|replace|href)\s*(?:\(|\s*=)\s*['"`]\/hub\/club-arena/.test(src) ||
    /\/hub\/club-arena['"`/)\]]*[\s\S]{0,280}window\.location\.(?:assign|replace|href)/.test(src) ||
    /(?:startsWith\(['"`]\/hub\/club-arena|\\\/hub\\\/club-arena)[\s\S]{0,320}(?:<a\b|\?\s*['"]a['"]\s*:|externalAnchor|hardNav|window\.location\.(?:assign|replace|href))/.test(src) ||
    /<a\b[^>]*\bhref\s*=\s*(?:["'`]\/hub\/club-arena|\{(?:step|action|product|item|route|link|feat|d)\.href\})/.test(src);

  const unguardedDynamicConsumers = [];
  for (const { rel, src } of parsedFiles) {
    if (rel.startsWith('pages/api/') || rel.startsWith('src/lib/') || rel.startsWith('src/content/') || rel.startsWith('src/config/')) {
      continue;
    }
    if (!usesClientRouterOrDynamicLink(src)) continue;

    const directCa = hasNonAssetClubArenaLiteral(src);
    const importedCa = CA_DATA_IMPORT_PATTERNS.some((re) => {
      if (!re.test(src)) return false;
      // Glossary / roadmaps index pages only link to `/glossary/<slug>` or `/learn/roadmaps/<slug>`, never `.relatedTools` or `step.href`.
      if (re.source.includes('GLOSSARY_TERMS') && !/\.relatedTools\b/.test(src)) return false;
      if (re.source.includes('POKER_ROADMAPS') && !/\bsteps\b[\s\S]{0,200}\.href\b/.test(src)) return false;
      return true;
    });

    if ((directCa || importedCa) && !hasExplicitClubArenaHardNavGuard(src)) {
      unguardedDynamicConsumers.push(rel);
    }
  }

  assert.deepEqual(
    unguardedDynamicConsumers,
    [],
    `Dynamic <Link href={...}> or router.push/replace in a /hub/club-arena consumer lacks an explicit hard-navigation (<a href> or window.location.assign) guard:\n  ${unguardedDynamicConsumers.join('\n  ')}`
  );

  assert.deepEqual(
    singularClubPathViolations,
    [],
    `Club Arena mounts /hub/club-arena/clubs/:clubId (plural), never /hub/club-arena/club/:clubId:\n  ${singularClubPathViolations.join('\n  ')}`
  );
});
