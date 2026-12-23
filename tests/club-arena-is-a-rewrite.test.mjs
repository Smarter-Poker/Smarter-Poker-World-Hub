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
import {
  CLUB_ARENA_PREFIX,
  IN_APP_CLUB_ARENA_TOP_ROUTES,
  isClubArenaHref,
  navigateFromHub,
} from '../src/lib/clubArenaNav.mjs';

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

const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const CA_LITERAL_RE =
  /['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena(?:[/?#'"`]|$)/;
const CA_URL_OBJECT_PATHNAME_RE =
  /\bpathname\s*:\s*['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena(?:[/?#'"`]|$)/;

/**
 * Extract balanced `( ... )` call expression chunks following `router.push(`,
 * `router.replace(`, `Router.push(`, or `Router.replace(`.
 */
function extractRouterNavCallArgs(src) {
  const args = [];
  const callRe = /\b[rR]outer\.(?:push|replace)\s*\(/g;
  let match;
  while ((match = callRe.exec(src)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    let quote = null;
    while (i < src.length && depth > 0) {
      const ch = src[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch;
      } else if (ch === '(') {
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
      }
      i += 1;
    }
    args.push(src.slice(start, Math.max(start, i - 1)));
  }
  return args;
}

/**
 * Extract `<Link ...>` opening JSX tags with brace-aware scanning so ternary `>`,
 * arrow functions `=>`, or nested `{ pathname: '/hub/club-arena' }` inside `href={...}`
 * never prematurely terminate tag extraction.
 */
function extractLinkHrefExpressions(src) {
  const exprs = [];
  const linkStartRe = /<Link\b/g;
  let match;
  while ((match = linkStartRe.exec(src)) !== null) {
    let i = match.index + match[0].length;
    const start = i;
    let braceDepth = 0;
    let quote = null;
    while (i < src.length) {
      const ch = src[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        break;
      }
      i += 1;
    }
    const tagAttrs = src.slice(start, i);
    const hrefIdx = tagAttrs.search(/\bhref\s*=/);
    if (hrefIdx === -1) continue;
    let cursor = hrefIdx + tagAttrs.slice(hrefIdx).indexOf('=') + 1;
    while (cursor < tagAttrs.length && /\s/.test(tagAttrs[cursor])) cursor += 1;
    if (tagAttrs[cursor] === '{') {
      let depth = 1;
      let j = cursor + 1;
      let q = null;
      while (j < tagAttrs.length && depth > 0) {
        const c = tagAttrs[j];
        if (q) {
          if (c === '\\') {
            j += 2;
            continue;
          }
          if (c === q) q = null;
        } else if (c === "'" || c === '"' || c === '`') {
          q = c;
        } else if (c === '{') {
          depth += 1;
        } else if (c === '}') {
          depth -= 1;
        }
        j += 1;
      }
      exprs.push(tagAttrs.slice(cursor, j));
    } else if (tagAttrs[cursor] === "'" || tagAttrs[cursor] === '"' || tagAttrs[cursor] === '`') {
      const q = tagAttrs[cursor];
      let j = cursor + 1;
      while (j < tagAttrs.length) {
        if (tagAttrs[j] === '\\') {
          j += 2;
          continue;
        }
        if (tagAttrs[j] === q) {
          j += 1;
          break;
        }
        j += 1;
      }
      exprs.push(tagAttrs.slice(cursor, j));
    }
  }
  return exprs;
}

// All 9 shared navigation/content data modules whose exported links include `/hub/club-arena*`.
export const CA_DATA_IMPORT_PATTERNS = [
  {
    name: 'hubPageSummariesData',
    re: /\b(?:HUB_PAGE_SUMMARIES|getHubPageSummaries|getHubPageSummary)\b[\s\S]{0,180}hubPageSummariesData/,
  },
  {
    name: 'content/learn/roadmaps',
    re: /\b(?:POKER_ROADMAPS|getRoadmapBySlug)\b[\s\S]{0,180}content\/learn\/roadmaps/,
  },
  {
    name: 'content/glossary/terms',
    re: /\b(?:GLOSSARY_TERMS|CATEGORY_PRODUCTS|getGlossaryTerm)\b[\s\S]{0,180}content\/glossary\/terms/,
  },
  {
    name: 'content/compare',
    re: /\bPRODUCTS\b[\s\S]{0,180}content\/compare\/(?:pages|facts)/,
  },
  {
    name: 'content/academy/curriculum',
    re: /\b(?:getPhase5Coaching|PHASE_5_COACHING|PHASE5_GOAL_TRACK_COACHING|getGoalTrackPhase5CourseNote|getGoalTrackPhase5Note|GOAL_TRACK_PHASE5_NOTES)\b[\s\S]{0,220}content\/academy\/curriculum/,
  },
  {
    name: 'arenaRewards',
    re: /\b(?:arenaCard|arenaSteps|arenaDestinations|afterPhoneReward|arenaCandidate)\b[\s\S]{0,200}arenaRewards/,
  },
  {
    name: 'hub/navigation',
    re: /\b(?:HUB_DESTINATIONS|getHubDestination|matchHubDestination|searchHubDestinations)\b[\s\S]{0,200}hub\/navigation/,
  },
  {
    name: 'seo/authorityLinkGraph',
    re: /\bpublicSources\b[\s\S]{0,200}authorityLinkGraph/,
  },
  {
    name: 'seo/backlinkCatalog',
    re: /\bDEAD_TOOL_REPLACEMENTS\b[\s\S]{0,200}backlinkCatalog/,
  },
];

export function scanClubArenaNavigationViolations(parsedFiles) {
  const linkViolations = [];
  const routerViolations = [];
  const singularClubPathViolations = [];
  const singularTournamentPathViolations = [];
  const unguardedDynamicConsumers = [];

  const hasNonAssetClubArenaLiteral = (src) => {
    if (!src.includes('/hub/club-arena')) return false;
    const withoutNonNavigationRefs = src
      .replace(/<link\b[^>]*\brel\s*=\s*["']prefetch["'][^>]*>/g, ' ')
      // Strip standalone `<a href="...">` / `<a href={...}>` anchor tags and verified
      // `<SmarterSeoMasthead|SmarterConversionCta secondaryHref="/hub/club-arena...">` props
      // so a page whose ONLY CA reference is already hard-navigated is not misclassified as
      // holding an unguarded CA variable, WITHOUT letting `<a href="/hub/club-arena">`
      // exempt a separate dynamic `<Link href={...}>` or `router.push(...)` in the same file.
      .replace(
        /<a\b[^>]*\bhref\s*=\s*(?:\{[^}]*\}|['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena[^'"`]*['"`])[^>]*>/g,
        ' '
      )
      .replace(
        /\bsecondaryHref\s*=\s*['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena[^'"`]*['"`]/g,
        ' '
      )
      .replace(/['"`]\/hub\/club-arena\/[^'"`]*\.(?:webp|png|jpe?g|svg|gif|mp3|wav|ogg|mp4|vtt|json)['"`]/gi, ' ')
      .replace(
        /['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena\/(?:cards|card-backs|chips|sounds|images|assets|felt|avatars)\/[^'"`]*['"`]/g,
        ' '
      )
      .replace(
        /\bpath\s*===\s*['"`]\/hub\/club-arena['"`]\s*\|\|\s*path\.startsWith\(['"`]\/hub\/club-arena\/['"`]\)/g,
        ' '
      );
    return /['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena(?:[/?#][^'"`]*)?['"`]/.test(
      withoutNonNavigationRefs
    );
  };

  const isGuaranteedNonClubArenaTemplate = (expr) =>
    /^`\/(?!hub\/club-arena(?:[/?#`]|$))(?:hub\/[A-Za-z0-9_-]+|[A-Za-z0-9_-]+)(?:\/|\?|$|`)/.test(expr.trim());

  const isDynamicLinkExpression = (expr, src) => {
    const raw = expr.trim();
    if (!raw) return false;
    const trimmed = raw.startsWith('{') && raw.endsWith('}') ? raw.slice(1, -1).trim() : raw;
    if (!trimmed) return false;
    if (/^['"][^'"]*['"]$/.test(trimmed)) return false;
    if (isGuaranteedNonClubArenaTemplate(trimmed)) return false;
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(trimmed)) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const initMatch = src.match(new RegExp(`\\bconst\\s+${escaped}\\s*=\\s*(\`[^\`]*\`)\\s*;`));
      if (initMatch && isGuaranteedNonClubArenaTemplate(initMatch[1])) return false;
    }
    return true;
  };

  const usesClientRouterOrDynamicLink = (src, linkHrefs, routerArgs) =>
    routerArgs.length > 0 || linkHrefs.some((expr) => isDynamicLinkExpression(expr, src));

  // NOTE: A static `<a href="/hub/club-arena">` in a mixed file does NOT count as a
  // dynamic hard-nav guard! Only runtime branching (`isClubArenaHref`, `navigateFromHub`,
  // `safeClubArenaPath`, `startsWith('/hub/club-arena')`, `/^\/hub\/club-arena[/?#]/`, etc.)
  // or a dedicated hard-nav wrapper qualifies.
  const hasExplicitClubArenaHardNavGuard = (src) =>
    /\bisClubArenaHref\b/.test(src) ||
    /\bnavigateFromHub\b/.test(src) ||
    /\bisClubArena\b/.test(src) ||
    /\bsafeClubArenaPath\b/.test(src) ||
    /\bneedsHardNav\b/.test(src) ||
    /\bHARD_NAV_PREFIXES\b/.test(src) ||
    /\bArenaRewardMessage\b/.test(src) ||
    /window\.location\.(?:assign|replace|href)\s*(?:\(|\s*=)\s*['"`]\/hub\/club-arena/.test(src) ||
    /\/hub\/club-arena['"`/)\]]*[\s\S]{0,280}window\.location\.(?:assign|replace|href)/.test(src) ||
    /(?:startsWith\(['"`]\/hub\/club-arena|\\\/hub\\\/club-arena)[\s\S]{0,320}(?:<a\b|\?\s*['"]a['"]\s*:|externalAnchor|hardNav|window\.location\.(?:assign|replace|href))/.test(
      src
    );

  for (const { rel, src } of parsedFiles) {
    const linkHrefs = extractLinkHrefExpressions(src);
    if (linkHrefs.some((expr) => CA_LITERAL_RE.test(expr) || CA_URL_OBJECT_PATHNAME_RE.test(expr))) {
      linkViolations.push(rel);
    }

    const routerArgs = extractRouterNavCallArgs(src);
    if (routerArgs.some((arg) => CA_LITERAL_RE.test(arg) || CA_URL_OBJECT_PATHNAME_RE.test(arg))) {
      routerViolations.push(rel);
    }

    if (/['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena\/club\//.test(src)) {
      singularClubPathViolations.push(rel);
    }
    if (/['"`](?:https?:\/\/(?:www\.)?smarter\.poker)?\/hub\/club-arena\/tournament(?:\/|[?#'"`])/.test(src)) {
      singularTournamentPathViolations.push(rel);
    }

    if (
      rel.startsWith('pages/api/') ||
      rel.startsWith('src/lib/') ||
      rel.startsWith('src/content/') ||
      rel.startsWith('src/config/')
    ) {
      continue;
    }
    if (!usesClientRouterOrDynamicLink(src, linkHrefs, routerArgs)) continue;

    const directCa = hasNonAssetClubArenaLiteral(src);
    const importedCa = CA_DATA_IMPORT_PATTERNS.some(({ name, re }) => {
      if (!re.test(src)) return false;
      // Glossary / roadmaps index pages only link to `/glossary/<slug>` or `/learn/roadmaps/<slug>`,
      // never `.relatedTools` / `CATEGORY_PRODUCTS` or `recommendedLinks` / `step.href`.
      if (name === 'content/glossary/terms' && !/\.(?:relatedTools|products)\b|\bCATEGORY_PRODUCTS\b/.test(src)) {
        return false;
      }
      if (
        name === 'content/learn/roadmaps' &&
        !/\b(?:steps|recommendedLinks)\b[\s\S]{0,200}\.href\b/.test(src)
      ) {
        return false;
      }
      return true;
    });

    if ((directCa || importedCa) && !hasExplicitClubArenaHardNavGuard(src)) {
      unguardedDynamicConsumers.push(rel);
    }
  }

  return {
    linkViolations,
    routerViolations,
    singularClubPathViolations,
    singularTournamentPathViolations,
    unguardedDynamicConsumers,
  };
}

test('no page or component uses Next.js client navigation (<Link> or router/Router.push/replace) to /hub/club-arena', () => {
  assert.equal(CA_DATA_IMPORT_PATTERNS.length, 9, 'all 9 /hub/club-arena data modules must be tracked');
  assert.equal(IN_APP_CLUB_ARENA_TOP_ROUTES.has('tournament'), false, 'singular /hub/club-arena/tournament is unmounted');
  assert.equal(IN_APP_CLUB_ARENA_TOP_ROUTES.has('club'), false, 'singular /hub/club-arena/club is unmounted');
  assert.equal(IN_APP_CLUB_ARENA_TOP_ROUTES.has('tournaments'), true);
  assert.equal(IN_APP_CLUB_ARENA_TOP_ROUTES.has('tournament-lobby'), true);
  assert.equal(IN_APP_CLUB_ARENA_TOP_ROUTES.has('tournament-results'), true);

  const files = [...walkSourceFiles(join(ROOT, 'pages')), ...walkSourceFiles(join(ROOT, 'src'))];
  const parsedFiles = files.map((file) => {
    const rel = relative(ROOT, file).replace(/\\/g, '/');
    const raw = readFileSync(file, 'utf8');
    const src = stripComments(raw);
    return { rel, raw, src };
  });

  const {
    linkViolations,
    routerViolations,
    singularClubPathViolations,
    singularTournamentPathViolations,
    unguardedDynamicConsumers,
  } = scanClubArenaNavigationViolations(parsedFiles);

  assert.deepEqual(
    linkViolations,
    [],
    `<Link href="/hub/club-arena..."> (including ternary, fallback, or UrlObject pathname) attempts client-side Next.js routing across a reverse-proxy rewrite; use <a href="/hub/club-arena"> instead:\n  ${linkViolations.join('\n  ')}`
  );
  assert.deepEqual(
    routerViolations,
    [],
    `router/Router.push/replace('/hub/club-arena...') (including ternary, fallback, or UrlObject pathname) attempts client-side Next.js routing across a reverse-proxy rewrite; use navigateFromHub or window.location.assign instead:\n  ${routerViolations.join('\n  ')}`
  );
  assert.deepEqual(
    singularClubPathViolations,
    [],
    `Club Arena mounts /hub/club-arena/clubs/:clubId (plural), never /hub/club-arena/club/:clubId:\n  ${singularClubPathViolations.join('\n  ')}`
  );
  assert.deepEqual(
    singularTournamentPathViolations,
    [],
    `Club Arena mounts /hub/club-arena/tournaments/:tournamentId (plural), never /hub/club-arena/tournament/:tournamentId:\n  ${singularTournamentPathViolations.join('\n  ')}`
  );
  assert.deepEqual(
    unguardedDynamicConsumers,
    [],
    `Dynamic <Link href={...}> or router/Router.push/replace in a /hub/club-arena consumer lacks an explicit hard-navigation (<a href> or window.location.assign / isClubArenaHref / navigateFromHub) guard:\n  ${unguardedDynamicConsumers.join('\n  ')}`
  );

  const rawByRel = new Map(parsedFiles.map((f) => [f.rel, f.raw]));
  const readCached = (relPath) => rawByRel.get(relPath) ?? readFileSync(join(ROOT, relPath), 'utf8');

  const quickActions = readCached('src/world/components/Geeves/DynamicQuickActions.tsx');
  assert.match(
    quickActions,
    /action\.navigate\.startsWith\('\/hub\/club-arena'\)[\s\S]{0,120}window\.location\.assign\(action\.navigate\)/,
    'DynamicQuickActions must hard-navigate /hub/club-arena via window.location.assign'
  );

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
      'pages/press.js',
      /isClubArenaHref\(row\.sourcePath\)\s*\?\s*\(\s*<a\b[^>]*href=\{row\.sourcePath\}/,
      'pages/press.js publicSources must render <a href> for /hub/club-arena*',
    ],
    [
      'pages/tools/embeds.js',
      /isClubArenaHref\(item\.replacementUrl\)\s*\?\s*\(\s*<a\b[^>]*href=\{item\.replacementUrl\}/,
      'pages/tools/embeds.js DEAD_TOOL_REPLACEMENTS must render <a href> for /hub/club-arena*',
    ],
    [
      'pages/press.js',
      /isClubArenaHref\(row\.sourcePath\)\s*\?\s*\(\s*<a\b[^>]*href=\{row\.sourcePath\}/,
      'pages/press.js publicSources must render <a href> for /hub/club-arena*',
    ],
    [
      'src/components/seo/SmarterSeoMasthead.jsx',
      /isClubArenaHref\(secondaryHref\)\s*\?\s*\(\s*<a\b[^>]*href=\{secondaryHref\}/,
      'SmarterSeoMasthead secondaryHref must render <a href> for /hub/club-arena*',
    ],
    [
      'src/components/seo/SmarterConversionCta.jsx',
      /isClubArenaHref\(resolvedSecondaryHref\)\s*\?\s*\(\s*<a\b[^>]*href=\{resolvedSecondaryHref\}/,
      'SmarterConversionCta resolvedSecondaryHref must render <a href> for /hub/club-arena*',
    ],
    [
      'src/world/PremiumHub.tsx',
      /route === '\/hub\/club-arena'[\s\S]{0,120}window\.location\.assign\(route\)/,
      'PremiumHub handleCardClick must hard-navigate /hub/club-arena* via window.location.assign',
    ],
  ]) {
    assert.match(readCached(relPath), pattern, msg);
  }
});

test('WH-P5-14: shared clubArenaNav helpers and negative self-tests catch all 5 scanner regression patterns', () => {
  // 1. Unit verification of shared `isClubArenaHref` and `navigateFromHub`:
  assert.equal(CLUB_ARENA_PREFIX, '/hub/club-arena');
  assert.equal(isClubArenaHref('/hub/club-arena'), true);
  assert.equal(isClubArenaHref('/hub/club-arena/tournaments/123'), true);
  assert.equal(isClubArenaHref('/hub/club-arena?create=club'), true);
  assert.equal(isClubArenaHref('/hub/club-arena#lobby'), true);
  assert.equal(isClubArenaHref('https://smarter.poker/hub/club-arena/cashier'), true);
  assert.equal(isClubArenaHref({ pathname: '/hub/club-arena/clubs/abc' }), true);
  assert.equal(isClubArenaHref('/hub/club-arena-guide'), false, 'must enforce strict path boundary');
  assert.equal(isClubArenaHref('/hub/training'), false);
  assert.equal(isClubArenaHref(null), false);

  const hardCalls = [];
  const routerCalls = [];
  const fakeWindow = {
    location: {
      assign: (u) => hardCalls.push(['assign', u]),
      replace: (u) => hardCalls.push(['replace', u]),
    },
  };
  const fakeRouter = {
    push: (u) => routerCalls.push(['push', u]),
    replace: (u) => routerCalls.push(['replace', u]),
  };

  assert.equal(
    navigateFromHub('/hub/club-arena/tournaments/99', { router: fakeRouter, windowObj: fakeWindow }),
    'hard'
  );
  assert.equal(
    navigateFromHub({ pathname: '/hub/club-arena/cashier', query: { tab: 'chips' } }, {
      router: fakeRouter,
      replace: true,
      windowObj: fakeWindow,
    }),
    'hard'
  );
  assert.equal(
    navigateFromHub('/hub/poker-academy', { router: fakeRouter, windowObj: fakeWindow }),
    'client'
  );
  assert.deepEqual(hardCalls, [
    ['assign', '/hub/club-arena/tournaments/99'],
    ['replace', '/hub/club-arena/cashier?tab=chips'],
  ]);
  assert.deepEqual(routerCalls, [['push', '/hub/poker-academy']]);

  // 2. Negative self-tests proving the static scanner flags all 5 regression patterns:
  const syntheticFixtures = [
    // Pattern 1: Singleton `Router.push` / `Router.replace`
    {
      rel: 'pages/reg-singleton-router.js',
      src: `import Router from 'next/router'; export default function P() { return <button onClick={() => Router.push('/hub/club-arena/cashier')} />; }`,
    },
    // Pattern 2: UrlObject `pathname: '/hub/club-arena...'` in `<Link>` and `router.replace`
    {
      rel: 'pages/reg-url-object.js',
      src: `import Link from 'next/link'; export default function P({ router }) { router.replace({ pathname: '/hub/club-arena/wallet' }); return <Link href={{ pathname: '/hub/club-arena/tournaments' }}>Go</Link>; }`,
    },
    // Pattern 3: Ternary / fallback expression inside `<Link href={...}>` and `router.push(...)`
    {
      rel: 'pages/reg-ternary-fallback.js',
      src: `import Link from 'next/link'; export default function P({ ok, router, custom }) { router.push(custom || '/hub/club-arena/tables'); return <Link href={ok ? '/hub/training' : '/hub/club-arena/cashier'}>Play</Link>; }`,
    },
    // Pattern 4: Singular `/hub/club-arena/tournament/` 404 path
    {
      rel: 'src/components/reg-singular-tournament.jsx',
      src: `export function T({ id }) { return <a href={\`/hub/club-arena/tournament/\${id}\`}>Open</a>; }`,
    },
    // Pattern 5: Mixed-file `<a href="/hub/club-arena">` exemption bypass alongside an unguarded dynamic CA data-module `<Link href={item.href}>`
    {
      rel: 'pages/reg-mixed-file-bypass.js',
      src: `import Link from 'next/link'; import { DEAD_TOOL_REPLACEMENTS } from '../src/lib/seo/backlinkCatalog.mjs'; export default function P() { return <div><a href="/hub/club-arena">Static Lobby</a>{DEAD_TOOL_REPLACEMENTS.map(item => <Link key={item.id} href={item.replacementUrl}>{item.legacyToolName}</Link>)}</div>; }`,
    },
  ];

  const report = scanClubArenaNavigationViolations(syntheticFixtures);
  assert.ok(report.routerViolations.includes('pages/reg-singleton-router.js'), 'must flag Router.push');
  assert.ok(report.routerViolations.includes('pages/reg-url-object.js'), 'must flag router.replace UrlObject');
  assert.ok(report.linkViolations.includes('pages/reg-url-object.js'), 'must flag <Link href={{ pathname }} />');
  assert.ok(report.routerViolations.includes('pages/reg-ternary-fallback.js'), 'must flag router.push fallback');
  assert.ok(report.linkViolations.includes('pages/reg-ternary-fallback.js'), 'must flag <Link href={cond ? a : ca} />');
  assert.ok(
    report.singularTournamentPathViolations.includes('src/components/reg-singular-tournament.jsx'),
    'must flag singular /hub/club-arena/tournament/ 404 path'
  );
  assert.ok(
    report.unguardedDynamicConsumers.includes('pages/reg-mixed-file-bypass.js'),
    'static <a href="/hub/club-arena"> in the same file must never exempt an unguarded dynamic <Link href={...}>'
  );
});
