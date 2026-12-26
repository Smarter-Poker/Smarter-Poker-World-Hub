/**
 * World Hub SEOHead: the shared component, plus the product share card.
 *
 * DISCOVERABILITY PHASE 6 (2026-09-17). Every page shared the one site card
 * (og-card.jpg), so a Club Commander link on Facebook, X, iMessage or Slack
 * showed the generic Smarter.Poker poster and nothing said "Club Commander".
 * A page under /hub/commander now defaults to the Club Commander card unless
 * it names its own image. The default is decided here, in the one wrapper
 * every page imports, so the 37 Club Commander pages cannot drift. Poker
 * Arena's card is set in its own app (Smarter-Poker-Club-Arena src/lib/seo.ts)
 * and served from /images/og-poker-arena.jpg here.
 */
import { useRouter } from 'next/router';
import SharedSEOHead, {
  schemas,
  normalizeCanonicalUrl,
  toJsonLdDocument,
} from '@smarter-poker/commander-shared/components/seo/SEOHead';
import { productOgImage } from '../../lib/seo/productOgImage';

const SOLVED_SPOT_QUERY_SCHEMAS = {
  'pot-odds-calculator': ['pot', 'bet', 'outs', 'street'],
  'outs-calculator': ['outs', 'street', 'pot', 'call'],
  'icm-calculator': ['stacks', 'payouts', 'save'],
  'chop-calculator': ['stacks', 'payouts', 'save'],
  'variance-calculator': ['wr', 'sd', 'winrate', 'stddev', 'hands', 'hph', 'bb'],
  'poker-tax-calculator': ['wins', 'losses', 'winnings', 'status', 'expenses', 'other', 'tourney', 'stateTax', 'seTax'],
  'staking-calculator': ['package', 'buyins', 'markup', 'sold', 'share', 'cashes', 'roi'],
  'iso-calculator': ['bb', 'limpers', 'pos', 'oop', 'stack', 'env'],
  'home-game-kit': ['format', 'players', 'set', 'preset', 'buyin', 'stack'],
  'push-fold-calculator': ['stack', 'bb', 'pos', 'ante'],
  'bankroll-calculator': ['wr', 'sd', 'bi', 'dollars', 'winrate', 'stddev', 'ror', 'stake'],
  'bounty-calculator': ['startStack', 'startBounty', 'targetBounty', 'bountyVal', 'pot', 'call', 'format'],
  'poker-winrate-calculator': ['profit', 'bb', 'hours', 'hph', 'won', 'hands'],
  'winrate-calculator': ['profit', 'bb', 'hours', 'hph', 'won', 'hands'],
  'side-pot-calculator': ['stacks', 'deadMoney', 'dead'],
  'spr-calculator': ['pot', 'stack'],
  'plo-bet-calculator': ['pot', 'bet', 'trail', 'hero', 'bomb', 'call', 'calls'],
  'plo-calculator': ['pot', 'bet', 'trail', 'calls'],
  'rake-calculator': ['bb', 'pct', 'rakePct', 'cap', 'promo', 'hph', 'pots', 'time', 'timeFee', 'vpip', 'avgPot'],
  '3bet-calculator': ['open', 'callers', 'stack', 'pos', 'ip3b', 'oop3b'],
  'blind-structure-calculator': ['players', 'hours', 'stack', 'mins', 'ante'],
  'payout-calculator': ['entries', 'rebuys', 'buyIn', 'buyin', 'fee', 'added', 'preset', 'paidPct'],
  'tournament-payout-calculator': ['entries', 'rebuys', 'buyIn', 'buyin', 'fee', 'added', 'preset', 'paidPct'],
  'poker-odds-calculator': ['game', 'board', 'dead', 'hands', 'h0', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
  'board-texture-analyzer': ['flop', 'scenario'],
  'm-ratio-calculator': ['stack', 'sb', 'bb', 'ante', 'players', 'avg'],
  'satellite-calculator': ['total', 'start', 'seats', 'val', 'rem', 'hero', 'bb'],
  'session-planner': ['stake', 'wr', 'hrs', 'sess', 'wks', 'comp', 'exp'],
  'straddle-calculator': ['blinds', 'type', 'stack', 'vpip', 'ante', 'players', 'fmt'],
  'promo-ev-calculator': ['pool', 'qual', 'loser', 'winner', 'table', 'drop', 'hh'],
  'who-wins-calculator': ['board', 'p1', 'p2'],
  'hand-converter': ['stakes', 'stack', 'hero', 'villain', 'cards', 'flop'],
  'mixed-game-placards': ['preset', 'orbit', 'hand'],
  'poker-iq-test': ['score', 'ans'],
  'gto-leak-finder': ['score', 'leak'],
  'format-quiz': ['hours', 'br', 'var', 'focus', 'env'],
  'preflop-ranges': ['pos', 'action', 'depth'],
  'geometric-bet-calculator': ['pot', 'stack', 'mode'],
  'late-reg-calculator': ['buyin', 'rake', 'entries', 'rem', 'bb', 'roi'],
  'mtt-grind-planner': ['mtts', 'abi', 'bullets', 'field', 'roi', 'br'],
  'plo-outs-calculator': ['wrap', 'outs', 'nut', 'pot', 'bet'],
  'poker-trip-planner': ['days', 'flight', 'hotel', 'food', 'buyins', 'bullets', 'roi', 'chrs', 'crate'],
  'shot-clock': ['primary', 'bank'],
  'table-selection-calculator': ['stake', 'recs', 'depth', 'straddle', 'bomb', 'rake'],
  'winrate-confidence-calculator': ['mode', 'wr', 'sd', 'hands', 'hph'],
  'multiway-all-in-calculator': ['p1', 'p2', 'p3', 'eq1', 'eq2', 'eq3', 'dead'],
  'mystery-bounty-tracker': ['pool', 'topBounty', 'envelopes', 'players', 'startChips', 'fee'],
  'bubble-factor-calculator': ['s1', 's2', 's3', 's4', 'p1', 'p2', 'p3', 'p4'],
  'bluff-catching-calculator': ['pot', 'bet', 'valueCombos', 'bluffCombos', 'blockerPct'],
  'multi-street-ev-calculator': ['pot', 'fBet', 'fFold', 'tBet', 'tFold', 'rBet', 'rFold', 'eq'],
  'heads-up-push-fold-calculator': ['bb', 'role', 'ante'],
  'blind-vs-blind-calculator': ['bb', 'action', 'sizing'],
  'shot-taking-calculator': ['bankroll', 'baseBb', 'shotBb', 'stopLossBi', 'wrBase', 'wrShot'],
  'warmup-cooldown-routine': ['game', 'duration', 'tiltScore', 'focusScore'],
  'home-game-director': ['players', 'buyin', 'rebuys', 'addons', 'stack', 'levelMins'],
};

export {
  schemas,
  toJsonLdDocument,
  normalizeCanonicalUrl,
} from '@smarter-poker/commander-shared/components/seo/SEOHead';

/**
 * Serialize JSON-LD safely for embedding inside an HTML <script type="application/ld+json">
 * element. Escapes `<`, `>`, `&`, U+2028, and U+2029 as unicode escapes so
 * user-authored strings containing `</script>` or `<!--` can never break out of `<head>`.
 */
export function serializeJsonLd(jsonLd) {
  return JSON.stringify(toJsonLdDocument(jsonLd))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export { PRODUCT_OG_IMAGES, productOgImage } from '../../lib/seo/productOgImage';

import { ORGANIZATION_LISTINGS } from '../../lib/seo/listingProfiles.mjs';
import { reviewerForPath, reviewerPerson } from '../../content/reviewers.mjs';

export const ORGANIZATION_SAME_AS = [
  // Verified marketplace profiles of the company (src/lib/seo/listingProfiles.mjs).
  ...ORGANIZATION_LISTINGS,
  'https://github.com/Smarter-Poker',
  'https://github.com/Smarter-Poker/smarter-poker-open-datasets',
  'https://github.com/Smarter-Poker/smarter-poker-mcp',
  'https://twitter.com/SmarterPoker',
  'https://x.com/SmarterPoker',
  'https://bsky.app/profile/smarterpoker.bsky.social',
  'https://mastodon.social/@SmarterPoker',
  'https://www.reddit.com/r/SmarterPoker/',
  'https://www.reddit.com/user/SmarterPoker/',
  'https://www.youtube.com/@SmarterPokerOfficial',
  'https://www.twitch.tv/smarterpoker',
  'https://kick.com/smarterpoker',
  'https://rumble.com/user/SmarterPoker',
  'https://glama.ai/mcp/servers/Smarter-Poker/smarter-poker-mcp',
  'https://doi.org/10.5281/zenodo.24115647',
  'https://doi.org/10.5281/zenodo.24115636',
  'https://doi.org/10.5281/zenodo.24115447',
  'https://doi.org/10.5281/zenodo.24115452',
  'https://doi.org/10.5281/zenodo.24115453',
  'https://doi.org/10.5281/zenodo.24115454',
  'https://doi.org/10.5281/zenodo.24095048',
  'https://doi.org/10.5281/zenodo.24095056',
  'https://zenodo.org/records/24115647',
  'https://zenodo.org/records/24115636',
  'https://archive.softwareheritage.org/swh:1:snp:ff23640ad24a3a825d320bae8621fd50ba58c16f',
  'https://archive.softwareheritage.org/swh:1:snp:02b8992833424620305edcfb730b3cf8add15747',
];

/**
 * The founder, linked from the Organization node and the About page.
 * Owner-stated facts (2026-11-09): founded October 2025. The LinkedIn link
 * gives site visitors a way to connect with the founder, which is also what
 * lets LinkedIn create the Smarter.Poker company page.
 */
export const FOUNDER = Object.freeze({
  name: 'Daniel Bekavac',
  firstName: 'Daniel',
  linkedin: 'https://www.linkedin.com/in/daniel-bekavac-78060944a/',
});

if (schemas && schemas.organization) {
  schemas.organization.sameAs = ORGANIZATION_SAME_AS;
  schemas.organization.knowsAbout = [
    'Texas Holdem Poker',
    'Pot-Limit Omaha',
    'Game Theory Optimal Poker',
    'Independent Chip Model (ICM)',
    'Poker Odds And Equity',
    'Live Poker Room Discovery',
    'Poker Bankroll Management',
    'Poker Tournament Schedules',
    'Free Online Poker Education',
    'Pot-Limit Omaha (PLO4, PLO5, PLO6, PLO8)',
    'Progressive Knockout (PKO) Bounty ICM',
    'Multiway Poker Equity And MDF',
    'PioSOLVER Verified GTO Solutions',
  ];
  schemas.organization.foundingDate = '2025-10';
  schemas.organization.founder = {
    '@type': 'Person',
    '@id': 'https://smarter.poker/about#founder',
    name: FOUNDER.name,
    jobTitle: 'Founder',
    sameAs: [FOUNDER.linkedin],
  };
}

/**
 * Ensure every Article, NewsArticle, TechArticle, or BlogPosting node rendered
 * through SEOHead carries an absolute Google Rich Results compliant `image`
 * (defaulting to the page's resolved Open Graph image when omitted).
 */
/**
 * Clamp oversized meta descriptions cleanly at a sentence or word boundary so
 * Google SERP snippets never truncate mid-word (leaving <= 165-char descriptions
 * untouched and preserving full-length descriptions inside JSON-LD).
 */
export function clampMetaDescription(raw, maxLen = 160) {
  if (typeof raw !== 'string') return raw;
  const clean = raw.replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim();
  if (!clean || clean.length <= maxLen + 5) return clean;
  const candidate = clean.slice(0, maxLen - 3);
  const lastSentenceEnd = Math.max(candidate.lastIndexOf('. '), candidate.lastIndexOf('! '), candidate.lastIndexOf('? '));
  if (lastSentenceEnd >= 100) {
    return candidate.slice(0, lastSentenceEnd + 1).trim();
  }
  const wordCut = candidate.replace(/\s+\S*$/, '').replace(/[,;:\-]+$/, '').trim();
  return `${wordCut || candidate.trim()}...`;
}

const ARTICLE_SCHEMA_TYPES = new Set(['Article', 'NewsArticle', 'TechArticle', 'BlogPosting']);

function toAbsoluteMediaUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `https://smarter.poker${trimmed}`;
  return trimmed;
}

function enrichArticleNodeImage(node, defaultImage, imageMetadata) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
  const rawType = node['@type'];
  const types = Array.isArray(rawType) ? rawType : [rawType];
  if (!types.some((t) => ARTICLE_SCHEMA_TYPES.has(t))) return node;

  if (node.image) {
    if (typeof node.image === 'string' && node.image.startsWith('/')) {
      return { ...node, image: toAbsoluteMediaUrl(node.image) };
    }
    return node;
  }

  const fallbackUrl = toAbsoluteMediaUrl(defaultImage) || 'https://smarter.poker/images/og-default.png';
  return {
    ...node,
    image: {
      '@type': 'ImageObject',
      url: fallbackUrl,
      contentUrl: fallbackUrl,
      width: imageMetadata?.width || 1200,
      height: imageMetadata?.height || 630,
      license: 'https://smarter.poker/terms',
      acquireLicensePage: 'https://smarter.poker/terms',
      creditText: 'Smarter.Poker',
      copyrightNotice: 'Copyright Smarter Software Inc.',
      creator: {
        '@type': 'Organization',
        '@id': 'https://smarter.poker/#organization',
        name: 'Smarter.Poker',
      },
    },
  };
}

export function enrichArticleJsonLdImages(jsonLd, defaultImage, imageMetadata) {
  if (!jsonLd) return jsonLd;
  if (typeof jsonLd === 'object' && !Array.isArray(jsonLd) && Array.isArray(jsonLd['@graph'])) {
    return {
      ...jsonLd,
      '@graph': enrichArticleJsonLdImages(jsonLd['@graph'], defaultImage, imageMetadata),
    };
  }
  if (Array.isArray(jsonLd)) {
    return jsonLd.map((node) => enrichArticleNodeImage(node, defaultImage, imageMetadata));
  }
  return enrichArticleNodeImage(jsonLd, defaultImage, imageMetadata);
}

/**
 * Normalize a JSON-LD graph array so that:
 * 1. Child nodes inside @graph never carry a redundant @context key.
 * 2. Any @graph that references https://smarter.poker/#organization or
 *    https://smarter.poker/#website by @id includes the target entity node
 *    when not already present in the array.
 */
export function normalizeJsonLdGraph(jsonLd) {
  if (jsonLd && typeof jsonLd === 'object' && !Array.isArray(jsonLd) && Array.isArray(jsonLd['@graph'])) {
    return {
      ...jsonLd,
      '@context': jsonLd['@context'] || 'https://schema.org',
      '@graph': normalizeJsonLdGraph(jsonLd['@graph']),
    };
  }
  if (!Array.isArray(jsonLd)) return normalizeEventStructuredData(jsonLd);
  const cleaned = jsonLd
    .filter(Boolean)
    .map((node) => {
      if (node && typeof node === 'object' && !Array.isArray(node) && '@context' in node) {
        const { '@context': _removedContext, ...rest } = node;
        return normalizeEventStructuredData(rest);
      }
      return normalizeEventStructuredData(node);
    });
  const serialized = JSON.stringify(cleaned);
  const hasOrgNode = cleaned.some((n) => n && n['@id'] === 'https://smarter.poker/#organization');
  const hasWebsiteNode = cleaned.some((n) => n && n['@id'] === 'https://smarter.poker/#website');
  const prefix = [];
  const needsWebsite = !hasWebsiteNode && serialized.includes('https://smarter.poker/#website');
  if (!hasOrgNode && (needsWebsite || serialized.includes('https://smarter.poker/#organization'))) {
    const { '@context': _orgCtx, ...orgNode } = schemas.organization;
    prefix.push(orgNode);
  }
  if (needsWebsite) {
    const { '@context': _webCtx, ...websiteNode } = schemas.website;
    prefix.push(websiteNode);
  }
  return prefix.length > 0 ? [...prefix, ...cleaned] : cleaned;
}

function useRouterSnapshot() {
  try {
    // Pages router: the route pattern (dynamic segments unexpanded), which is
    // what the prefix match needs. Null outside a router context (tests).
    const router = useRouter();
    return { pathname: router?.pathname, query: router?.query || {} };
  } catch {
    return { pathname: undefined, query: {} };
  }
}

import Head from 'next/head';
import { absoluteShareImage, shareImageMetadata } from '../../lib/seo/shareImageMetadata.mjs';
import { normalizeEventStructuredData } from '../../lib/seo/eventSchemaHelpers.mjs';

const PUBLIC_DYNAMIC_OG_VERTICALS = Object.freeze([
  { prefix: '/tools', tool: 'tools', statLabel: 'POKER TOOL', statValue: '100% FREE' },
  { prefix: '/learn', tool: 'learn', statLabel: 'STRATEGY GUIDE', statValue: 'GTO AUDITED' },
  { prefix: '/research', tool: 'research', statLabel: 'EMPIRICAL STUDY', statValue: '2026 DATA' },
  { prefix: '/rules', tool: 'rules', statLabel: 'OFFICIAL RULES', statValue: 'VERIFIED' },
  { prefix: '/games', tool: 'games', statLabel: 'POKER VARIANT', statValue: 'FULL GUIDE' },
  { prefix: '/glossary', tool: 'glossary', statLabel: 'POKER GLOSSARY', statValue: 'DEFINED' },
  { prefix: '/poker-rooms', tool: 'pnm', statLabel: 'LIVE POKER', statValue: 'VERIFIED' },
  { prefix: '/poker-series', tool: 'series', statLabel: 'TOURNAMENT GUIDE', statValue: '2026 SERIES' },
  { prefix: '/compare', tool: 'compare', statLabel: '2026 AUDIT', statValue: 'VERIFIED' },
  { prefix: '/authors', tool: 'about', statLabel: 'AUDIT DESK', statValue: 'E-E-A-T' },
  { prefix: '/facts', tool: 'about', statLabel: 'FACT SHEET', statValue: 'VERIFIED' },
  { prefix: '/press', tool: 'about', statLabel: 'PRESS ROOM', statValue: 'OFFICIAL' },
  { prefix: '/verification-methodology', tool: 'about', statLabel: 'METHODOLOGY', statValue: 'AUDITED' },
  { prefix: '/editorial-standards', tool: 'about', statLabel: 'STANDARDS', statValue: 'E-E-A-T' },
  { prefix: '/search', tool: 'tools', statLabel: 'KNOWLEDGE BASE', statValue: '750+ PAGES' },
  { prefix: '/hub/daily-tournaments', tool: 'series', statLabel: 'DAILY SCHEDULES', statValue: 'LIVE TODAY' },
  { prefix: '/hub/events-calendar', tool: 'series', statLabel: 'EVENTS CALENDAR', statValue: 'US POKER' },
  { prefix: '/hub/tours', tool: 'series', statLabel: 'POKER TOUR', statValue: '2026 STOPS' },
  { prefix: '/hub/video-library', tool: 'learn', statLabel: 'VIDEO LIBRARY', statValue: '1,600+ CLIPS' },
  { prefix: '/hub/news', tool: 'research', statLabel: 'POKER NEWS', statValue: 'LIVE WIRE' },
  { prefix: '/hub/preflop-charts', tool: 'tools', statLabel: 'GTO CHARTS', statValue: '13X13 MATRIX' },
  { prefix: '/hub/tournaments', tool: 'series', statLabel: 'WEEKEND EVENTS', statValue: 'LIVE POKER' },
  { prefix: '/features', tool: 'about', statLabel: 'PLATFORM SUITE', statValue: 'FREE TO JOIN' },
  { prefix: '/daily-spot', tool: 'learn', statLabel: 'DAILY GTO SPOT', statValue: 'SOLVER QUIZ' },
  { prefix: '/daily-tournaments', tool: 'series', statLabel: 'DAILY SCHEDULES', statValue: 'LIVE TODAY' },
  { prefix: '/sitemap', tool: 'tools', statLabel: 'SITE DIRECTORY', statValue: 'FULL INDEX' },
]);

/**
 * Synthesize a tailored, Edge-cached 1200x630 /api/og/tool-card URL for public
 * SEO vertical pages that do not explicitly name an ogImage, replacing the
 * generic static fallback while leaving homepage, hub, auth, and noindex routes
 * untouched.
 */
export function resolvePublicSeoOgImage({ pathname = '', canonical = '', title = '', description = '', noindex = false } = {}) {
  if (noindex) return undefined;
  let routePath = '';
  if (typeof canonical === 'string' && canonical.trim()) {
    routePath = canonical.trim().replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  } else if (typeof pathname === 'string' && pathname.trim()) {
    routePath = pathname.trim().split(/[?#]/)[0];
  }
  if (!routePath || routePath === '/') return undefined;
  const hit = PUBLIC_DYNAMIC_OG_VERTICALS.find(
    ({ prefix }) => routePath === prefix || routePath.startsWith(`${prefix}/`)
  );
  if (!hit) return undefined;
  const cleanTitle = String(title || '')
    .replace(/\s*\|\s*Smarter\.Poker\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
  if (!cleanTitle) return undefined;
  const cleanSub = String(description || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
  const params = new URLSearchParams();
  params.set('tool', hit.tool);
  params.set('title', cleanTitle);
  if (cleanSub) params.set('subtitle', cleanSub);
  params.set('statLabel', hit.statLabel);
  params.set('statValue', hit.statValue);
  return `https://smarter.poker/api/og/tool-card?${params.toString()}`;
}

const EDITORIAL_DESK_ENTITIES = Object.freeze({
  solver: {
    slug: 'quantitative-solver-desk',
    name: 'Smarter.Poker Quantitative Solver Desk',
    url: 'https://smarter.poker/authors/quantitative-solver-desk',
    id: 'https://smarter.poker/authors/quantitative-solver-desk#author',
  },
  venues: {
    slug: 'live-venue-intelligence-team',
    name: 'Smarter.Poker Live Venue Intelligence Team',
    url: 'https://smarter.poker/authors/live-venue-intelligence-team',
    id: 'https://smarter.poker/authors/live-venue-intelligence-team#author',
  },
  tournaments: {
    slug: 'tournament-icm-research-group',
    name: 'Smarter.Poker Tournament And ICM Research Group',
    url: 'https://smarter.poker/authors/tournament-icm-research-group',
    id: 'https://smarter.poker/authors/tournament-icm-research-group#author',
  },
  protocol: {
    slug: 'ai-mcp-protocol-engineering',
    name: 'Smarter.Poker AI And MCP Protocol Engineering',
    url: 'https://smarter.poker/authors/ai-mcp-protocol-engineering',
    id: 'https://smarter.poker/authors/ai-mcp-protocol-engineering#author',
  },
});

const EDITORIAL_FRESHNESS_ISO = '2026-12-02';

export function resolveEditorialDeskEntity({ pathname = '', canonical = '', noindex = false } = {}) {
  if (noindex) return null;
  let routePath = '';
  if (typeof canonical === 'string' && canonical.trim()) {
    routePath = canonical.trim().replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  } else if (typeof pathname === 'string' && pathname.trim()) {
    routePath = pathname.trim().split(/[?#]/)[0];
  }
  const p = routePath.toLowerCase();
  if (!p || p === '/' || p === '/authors' || p.startsWith('/authors/') || p.startsWith('/hub')) {
    return null;
  }
  const isPublicVertical = PUBLIC_DYNAMIC_OG_VERTICALS.some(
    ({ prefix }) => p === prefix || p.startsWith(`${prefix}/`)
  );
  if (!isPublicVertical && p !== '/freerolls') return null;

  if (
    p.startsWith('/poker-rooms') ||
    p === '/research/us-live-poker-room-rake-and-jackpot-benchmark' ||
    p === '/research/las-vegas-vs-texas-poker-economics'
  ) {
    return EDITORIAL_DESK_ENTITIES.venues;
  }
  if (
    p.startsWith('/poker-series') ||
    p === '/daily-tournaments' ||
    p.startsWith('/daily-tournaments/') ||
    p === '/freerolls' ||
    p.startsWith('/learn/tournament-stages') ||
    p === '/tools/icm-calculator' ||
    p === '/tools/bounty-calculator' ||
    p === '/tools/push-fold-calculator' ||
    p === '/tools/blind-structure-calculator' ||
    p === '/tools/payout-calculator' ||
    p === '/tools/chop-calculator' ||
    p === '/tools/m-ratio-calculator' ||
    p === '/tools/satellite-calculator' ||
    p === '/tools/late-reg-calculator' ||
    p === '/tools/mtt-grind-planner' ||
    p === '/tools/mystery-bounty-tracker' ||
    p === '/tools/bubble-factor-calculator' ||
    p === '/tools/heads-up-push-fold-calculator'
  ) {
    return EDITORIAL_DESK_ENTITIES.tournaments;
  }
  if (
    p === '/facts' ||
    p === '/press' ||
    p === '/verification-methodology' ||
    p === '/editorial-standards' ||
    p === '/compare' ||
    p.startsWith('/compare/') ||
    p === '/tools/embeds' ||
    p === '/tools/hand-converter' ||
    p === '/research/annual-state-of-poker-2026' ||
    p === '/research/benchmarks'
  ) {
    return EDITORIAL_DESK_ENTITIES.protocol;
  }
  return EDITORIAL_DESK_ENTITIES.solver;
}

const EDITORIAL_ENRICHABLE_TYPES = new Set([
  'Article',
  'BlogPosting',
  'NewsArticle',
  'TechArticle',
  'Report',
  'Dataset',
  'HowTo',
  'SoftwareApplication',
  'WebApplication',
  'CollectionPage',
  'DefinedTerm',
]);

function enrichEditorialNode(node, desk, reviewed) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
  const rawType = node['@type'];
  const types = Array.isArray(rawType) ? rawType : [rawType];
  if (!types.some((t) => EDITORIAL_ENRICHABLE_TYPES.has(t))) return node;

  const deskRef = {
    '@type': 'Organization',
    '@id': desk.id,
    name: desk.name,
    url: desk.url,
  };

  const next = { ...node };
  // A desk writes a page; only a named person who read it has reviewed it.
  if (reviewed) next.reviewedBy = reviewerPerson(reviewed.reviewer);
  if (!next.author && !types.includes('DefinedTerm')) {
    next.author = deskRef;
  } else if (
    next.author &&
    typeof next.author === 'object' &&
    !Array.isArray(next.author) &&
    !next.author.url &&
    /smarter\.poker/i.test(String(next.author.name || ''))
  ) {
    next.author = {
      ...next.author,
      '@id': next.author['@id'] || desk.id,
      url: desk.url,
    };
  }
  if (!next.dateModified && !types.includes('DefinedTerm')) {
    next.dateModified = EDITORIAL_FRESHNESS_ISO;
  }
  return next;
}

export function enrichEditorialAuthorityJsonLd(jsonLd, routeInfo = {}) {
  if (!jsonLd) return jsonLd;
  const desk = resolveEditorialDeskEntity(routeInfo);
  if (!desk) return jsonLd;
  const reviewed = reviewerForPath(routeInfo.canonical || routeInfo.pathname, routeInfo.reviewers);
  if (Array.isArray(jsonLd)) {
    return jsonLd.map((node) => enrichEditorialNode(node, desk, reviewed));
  }
  if (typeof jsonLd === 'object' && Array.isArray(jsonLd['@graph'])) {
    return {
      ...jsonLd,
      '@graph': jsonLd['@graph'].map((node) => enrichEditorialNode(node, desk, reviewed)),
    };
  }
  return enrichEditorialNode(jsonLd, desk, reviewed);
}

export default function SEOHead(props) {
  const { pathname, query: routerQuery } = useRouterSnapshot();
  let solvedSpotOgImage = null;
  let sharedResultUrl = null;
  if (!props.ogImage && pathname && typeof pathname === 'string') {
    const cleanPath = pathname.split('?')[0].replace(/\/+$/, '');
    if (cleanPath.startsWith('/tools/')) {
      const slug = cleanPath.replace('/tools/', '').toLowerCase();
      const keys = SOLVED_SPOT_QUERY_SCHEMAS[slug];
      if (keys && routerQuery && typeof routerQuery === 'object') {
        const params = new URLSearchParams();
        params.set('tool', slug);
        let matched = 0;
        for (const k of keys) {
          const raw = routerQuery[k];
          const val = Array.isArray(raw) ? raw[0] : raw;
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            params.set(k, String(val).trim().slice(0, 120));
            matched += 1;
          }
        }
        if (matched > 0) {
          solvedSpotOgImage = `https://smarter.poker/api/og/tool-card?${params.toString()}`;
          params.delete('tool');
          sharedResultUrl = `https://smarter.poker${cleanPath}?${params.toString()}`;
        }
      }
    }
  }
  const baseOgImage = props.ogImage || productOgImage(pathname);
  const autoDynamicOgImage = !baseOgImage && !solvedSpotOgImage
    ? resolvePublicSeoOgImage({
        pathname,
        canonical: props.canonical,
        title: props.title,
        description: props.description,
        noindex: Boolean(props.noindex),
      })
    : undefined;
  const ogImage = absoluteShareImage(solvedSpotOgImage || baseOgImage || autoDynamicOgImage);
  const imageMetadata = shareImageMetadata(ogImage);
  const { geoRegion, geoPlacename, geoPosition, markdownUrl, calendarUrl } = props;

  // Auto-resolve markdownUrl for known routes that serve clean .md representations.
  // Never emit unexpanded Next.js dynamic route brackets (e.g. [state], [slug]) to crawlers.
  let resolvedMarkdownUrl = markdownUrl;
  const safeMarkdownFallback = (pathCandidate) =>
    typeof pathCandidate === 'string' && !/\[[^\]]+\]/.test(pathCandidate)
      ? `https://smarter.poker${pathCandidate}.md`
      : undefined;
  if (!resolvedMarkdownUrl && typeof pathname === 'string') {
    const rawCanon = typeof props.canonical === 'string'
      ? (props.canonical.startsWith('http') ? props.canonical : `https://smarter.poker${props.canonical}`)
      : null;
    const cleanCanon = rawCanon && !/\[[^\]]+\]/.test(rawCanon) ? rawCanon : null;
    if (pathname.startsWith('/features/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/features') {
      resolvedMarkdownUrl = 'https://smarter.poker/features.md';
    } else if (pathname.startsWith('/compare/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/compare') {
      resolvedMarkdownUrl = 'https://smarter.poker/compare.md';
    } else if (pathname.startsWith('/glossary/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/glossary') {
      resolvedMarkdownUrl = 'https://smarter.poker/glossary.md';
    } else if (pathname.startsWith('/learn/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/learn') {
      resolvedMarkdownUrl = 'https://smarter.poker/learn.md';
    } else if (pathname === '/tools/embeds') {
      resolvedMarkdownUrl = 'https://smarter.poker/tools/embeds.md';
    } else if (pathname === '/tools' || pathname === '/tools/index') {
      resolvedMarkdownUrl = 'https://smarter.poker/tools.md';
    } else if (
      pathname === '/tools/pot-odds-calculator' ||
      pathname === '/tools/bankroll-calculator' ||
      pathname === '/tools/push-fold-calculator' ||
      pathname === '/tools/bounty-calculator' ||
      pathname === '/tools/poker-winrate-calculator' ||
      pathname === '/tools/side-pot-calculator' ||
      pathname === '/tools/blind-structure-calculator' ||
      pathname === '/tools/spr-calculator' ||
      pathname === '/tools/plo-bet-calculator' ||
      pathname === '/tools/payout-calculator' ||
      pathname === '/tools/rake-calculator' ||
      pathname === '/tools/3bet-calculator' ||
      pathname === '/tools/chop-calculator' ||
      pathname === '/tools/variance-calculator' ||
      pathname === '/tools/outs-calculator' ||
      pathname === '/tools/poker-tax-calculator' ||
      pathname === '/tools/staking-calculator' ||
      pathname === '/tools/iso-calculator' ||
      pathname === '/tools/home-game-kit' ||
      pathname === '/tools/format-quiz' ||
      pathname === '/tools/board-texture-analyzer' ||
      pathname === '/tools/m-ratio-calculator' ||
      pathname === '/tools/session-planner' ||
      pathname === '/tools/straddle-calculator' ||
      pathname === '/tools/hand-converter' ||
      pathname === '/tools/satellite-calculator' ||
      pathname === '/tools/promo-ev-calculator' ||
      pathname === '/tools/who-wins-calculator' ||
      pathname === '/tools/mixed-game-placards' ||
      pathname === '/tools/poker-iq-test' ||
      pathname === '/tools/gto-leak-finder' ||
      pathname === '/tools/geometric-bet-calculator' ||
      pathname === '/tools/late-reg-calculator' ||
      pathname === '/tools/mtt-grind-planner' ||
      pathname === '/tools/plo-outs-calculator' ||
      pathname === '/tools/poker-trip-planner' ||
      pathname === '/tools/shot-clock' ||
      pathname === '/tools/table-selection-calculator' ||
      pathname === '/tools/winrate-confidence-calculator' ||
      pathname === '/tools/multiway-all-in-calculator' ||
      pathname === '/tools/mystery-bounty-tracker' ||
      pathname === '/tools/bubble-factor-calculator' ||
      pathname === '/tools/bluff-catching-calculator' ||
      pathname === '/tools/multi-street-ev-calculator' ||
      pathname === '/tools/heads-up-push-fold-calculator' ||
      pathname === '/tools/blind-vs-blind-calculator' ||
      pathname === '/tools/shot-taking-calculator' ||
      pathname === '/tools/warmup-cooldown-routine' ||
      pathname === '/tools/home-game-director' ||
      pathname === '/rules' ||
      pathname.startsWith('/rules/') ||
      pathname === '/games' ||
      pathname.startsWith('/games/') ||
      pathname === '/poker-rooms' ||
      pathname === '/poker-rooms/guides' ||
      pathname.startsWith('/poker-rooms/guides/') ||
      pathname === '/poker-rooms/states' ||
      pathname.startsWith('/poker-rooms/states/') ||
      pathname === '/poker-rooms/international' ||
      pathname.startsWith('/poker-rooms/international/') ||
      pathname === '/poker-rooms/corridors' ||
      pathname.startsWith('/poker-rooms/corridors/') ||
      pathname === '/poker-rooms/by-game' ||
      pathname.startsWith('/poker-rooms/by-game/') ||
      pathname === '/poker-rooms/seasonal-calendar' ||
      pathname === '/poker-rooms/security-and-disputes-guide' ||
      pathname === '/poker-rooms/comps-and-tipping-guide' ||
      pathname === '/poker-rooms/first-time-guide' ||
      pathname === '/poker-series/guides' ||
      pathname.startsWith('/poker-series/guides/') ||
      pathname === '/press' ||
      pathname === '/search'
    ) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/tools/poker-odds-calculator' || pathname === '/hub/poker-tools') {
      resolvedMarkdownUrl = 'https://smarter.poker/tools/poker-odds-calculator.md';
    } else if (pathname === '/hub/venues/[id]' || /^\/hub\/venues\/[^/]+$/.test(pathname)) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : undefined;
    } else if (pathname === '/hub/series/[id]' || /^\/hub\/series\/[^/]+$/.test(pathname)) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : undefined;
    } else if (pathname === '/hub/tours/[code]' || /^\/hub\/tours\/[^/]+$/.test(pathname)) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : undefined;
    } else if (pathname === '/research/2027-us-live-poker-room-and-tournament-index') {
      resolvedMarkdownUrl = 'https://smarter.poker/research/2027-us-live-poker-room-and-tournament-index.md';
    } else if (pathname === '/research' || pathname.startsWith('/research/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/es/herramientas-poker') {
      resolvedMarkdownUrl = 'https://smarter.poker/es/herramientas-poker.md';
    } else if (pathname === '/pt/ferramentas-poker') {
      resolvedMarkdownUrl = 'https://smarter.poker/pt/ferramentas-poker.md';
    } else if (pathname === '/es/poker-academy') {
      resolvedMarkdownUrl = 'https://smarter.poker/es/poker-academy.md';
    } else if (pathname === '/pt/poker-academy') {
      resolvedMarkdownUrl = 'https://smarter.poker/pt/poker-academy.md';
    } else if (pathname === '/es/poker-trivia') {
      resolvedMarkdownUrl = 'https://smarter.poker/es/poker-trivia.md';
    } else if (pathname === '/pt/poker-trivia') {
      resolvedMarkdownUrl = 'https://smarter.poker/pt/poker-trivia.md';
    } else if (pathname === '/daily-spot') {
      resolvedMarkdownUrl = 'https://smarter.poker/daily-spot.md';
    } else if (
      pathname === '/daily-tournaments' ||
      pathname === '/daily-tournaments/index' ||
      pathname === '/daily-tournaments/[state]' ||
      pathname === '/daily-tournaments/[state]/[city]' ||
      pathname.startsWith('/daily-tournaments/')
    ) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : 'https://smarter.poker/daily-tournaments.md';
    } else if (
      pathname === '/poker-series/2027' ||
      pathname === '/poker-series/2027/index' ||
      pathname === '/poker-series/2027/[slug]' ||
      pathname.startsWith('/poker-series/2027/')
    ) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : 'https://smarter.poker/poker-series/2027.md';
    } else if (pathname === '/tools/plo-matchups/[slug]' || pathname.startsWith('/tools/plo-matchups/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/tools/push-fold/[slug]' || pathname.startsWith('/tools/push-fold/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/editorial-standards') {
      resolvedMarkdownUrl = 'https://smarter.poker/editorial-standards.md';
    } else if (pathname === '/verification-methodology') {
      resolvedMarkdownUrl = 'https://smarter.poker/verification-methodology.md';
    } else if (pathname === '/tools/icm-calculator' || pathname === '/hub/training/icm-calculator') {
      resolvedMarkdownUrl = 'https://smarter.poker/tools/icm-calculator.md';
    } else if (pathname === '/tools/preflop-ranges' || pathname === '/tools/preflop-ranges/index') {
      resolvedMarkdownUrl = 'https://smarter.poker/tools/preflop-ranges.md';
    } else if (pathname === '/tools/preflop-ranges/[position]' || pathname.startsWith('/tools/preflop-ranges/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : 'https://smarter.poker/tools/preflop-ranges.md';
    } else if (pathname === '/tools/odds/[matchup]' || pathname.startsWith('/tools/odds/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/about') {
      resolvedMarkdownUrl = 'https://smarter.poker/about.md';
    } else if (pathname === '/freerolls' || pathname === '/hub/freerolls') {
      resolvedMarkdownUrl = 'https://smarter.poker/freerolls.md';
    } else if (pathname === '/hub/messenger') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/messenger.md';
    } else if (pathname === '/hub/home-games') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/home-games.md';
    } else if (pathname === '/hub/poker-near-me' || pathname === '/hub/poker-near-me/lobby') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-near-me.md';
    } else if (pathname === '/hub/club-arena') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/club-arena.md';
    } else if (pathname === '/hub/reels' || pathname === '/hub/social-media') {
      if (!props.noindex && (!cleanCanon || !cleanCanon.includes('?id='))) {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/reels.md';
      }
    } else if (pathname === '/hub/preflop-charts') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/preflop-charts.md';
    } else if (pathname === '/hub/video-library') {
      if (!props.noindex && (!cleanCanon || !cleanCanon.includes('/hub/video-library/watch/'))) {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/video-library.md';
      }
    } else if (
      pathname === '/hub/video-library/watch/[videoId]/[[...slug]]' ||
      pathname.startsWith('/hub/video-library/watch/')
    ) {
      if (!props.noindex && cleanCanon) {
        resolvedMarkdownUrl = `${cleanCanon}.md`;
      }
    } else if (pathname === '/hub') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub.md';
    } else if (pathname === '/hub/bankroll-manager') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/bankroll-manager.md';
    } else if (pathname === '/hub/commander') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/commander.md';
    } else if (pathname === '/hub/training') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/training.md';
    } else if (pathname === '/hub/trivia') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/trivia.md';
    } else if (pathname === '/hub/training/jarvis') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/training/jarvis.md';
    } else if (pathname === '/hub/training/equity-calculator') {
      resolvedMarkdownUrl = 'https://smarter.poker/tools/poker-odds-calculator.md';
    } else if (pathname === '/hub/personal-assistant' || pathname.startsWith('/hub/personal-assistant/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/hub/install') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/install.md';
    } else if (pathname === '/hub/vip-membership/compare') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/vip-membership/compare.md';
    } else if (pathname === '/hub/training/drills/[gameId]' || pathname.startsWith('/hub/training/drills/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (/^\/hub\/training\/[a-z0-9-]+$/.test(pathname)) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (/^\/hub\/trivia\/[a-z0-9-]+$/.test(pathname)) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (
      pathname === '/hub/commander/venues' ||
      pathname === '/hub/commander/tournaments' ||
      pathname === '/hub/commander/home-games' ||
      pathname === '/hub/commander/leagues' ||
      pathname === '/hub/commander/faq' ||
      pathname === '/hub/commander/responsible-gaming'
    ) {
      resolvedMarkdownUrl = `https://smarter.poker${pathname}.md`;
    } else if (
      pathname === '/hub/vip-membership' ||
      pathname.startsWith('/hub/vip-membership/') ||
      pathname === '/hub/diamond-store' ||
      pathname === '/hub/smarter-rewards' ||
      pathname === '/hub/merch-store' ||
      pathname === '/hub/club-shop' ||
      pathname === '/hub/tournaments/this-weekend' ||
      pathname === '/hub/preflop-charts/leaderboard' ||
      pathname === '/hub/preflop-charts/tutorial' ||
      pathname === '/hub/news' ||
      pathname === '/hub/news/sources' ||
      pathname === '/hub/leaderboards' ||
      pathname === '/hub/promotions' ||
      pathname === '/hub/lives' ||
      pathname === '/hub/help' ||
      pathname === '/hub/pages' ||
      pathname === '/hub/social-pages' ||
      pathname === '/terms' ||
      pathname === '/privacy' ||
      pathname === '/legal/official-rules' ||
      pathname === '/hub/home-games/in' ||
      pathname === '/hub/home-games/near-me' ||
      pathname.startsWith('/hub/home-games/in/') ||
      pathname === '/hub/home-games/[slug]'
    ) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    } else if (pathname === '/hub/daily-tournaments') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/daily-tournaments.md';
    } else if (pathname === '/hub/events-calendar') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/events-calendar.md';
    } else if (pathname === '/hub/poker-tours') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-tours.md';
    } else if (pathname === '/hub/poker-series') {
      resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-series.md';
    } else if (pathname === '/hub/poker-near-me/[pnmTab]') {
      if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/venues') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-near-me/venues.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/daily-tournaments') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/daily-tournaments.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/events-calendar') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/events-calendar.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/poker-tours' || cleanCanon === 'https://smarter.poker/hub/poker-near-me/tours') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-tours.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/poker-series' || cleanCanon === 'https://smarter.poker/hub/poker-near-me/series') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-series.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/live-games') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-near-me/live-games.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/map') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-near-me/map.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/roadtrip') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-near-me/roadtrip.md';
      } else if (cleanCanon === 'https://smarter.poker/hub/poker-near-me/alerts') {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-near-me/alerts.md';
      } else {
        resolvedMarkdownUrl = 'https://smarter.poker/hub/poker-near-me.md';
      }
    } else if (pathname === '/hub/poker-near-me/in' || pathname.startsWith('/hub/poker-near-me/in/')) {
      resolvedMarkdownUrl = cleanCanon ? `${cleanCanon}.md` : safeMarkdownFallback(pathname);
    }
  }
  if (resolvedMarkdownUrl && /\[[^\]]+\]/.test(resolvedMarkdownUrl)) {
    resolvedMarkdownUrl = undefined;
  }

  // Auto-resolve calendarUrl for known routes that serve clean .ics calendar feeds
  const cleanCanonForCal = typeof props.canonical === 'string' && props.canonical.startsWith('http')
    ? props.canonical.replace(/\/$/, '')
    : typeof props.canonical === 'string' && props.canonical.startsWith('/')
    ? `https://smarter.poker${props.canonical.replace(/\/$/, '')}`
    : null;
  let resolvedCalendarUrl = calendarUrl;
  if (!resolvedCalendarUrl && typeof pathname === 'string') {
    if (pathname === '/freerolls' || pathname === '/hub/freerolls') {
      resolvedCalendarUrl = 'https://smarter.poker/freerolls.ics';
    } else if (pathname === '/hub/tours/[code]' || /^\/hub\/tours\/[^/]+$/.test(pathname)) {
      if (!props.noindex && cleanCanonForCal) {
        resolvedCalendarUrl = `${cleanCanonForCal}.ics`;
      }
    }
  }

  const normalizedJsonLd = props.jsonLd
    ? enrichEditorialAuthorityJsonLd(
        enrichArticleJsonLdImages(normalizeJsonLdGraph(props.jsonLd), ogImage, imageMetadata),
        { pathname, canonical: props.canonical, noindex: Boolean(props.noindex) }
      )
    : props.jsonLd;

  const resolvedDescription =
    typeof props.description === 'string' ? clampMetaDescription(props.description) : props.description;

  const normalizedCanonical = normalizeCanonicalUrl(props.canonical || props.path);
  const canonicalRoutePath = normalizedCanonical
    ? normalizedCanonical.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0]
    : typeof pathname === 'string'
      ? pathname.split(/[?#]/)[0]
      : '';
  const isSpanishRoute = canonicalRoutePath === '/es' || canonicalRoutePath.startsWith('/es/');
  const isPortugueseRoute = canonicalRoutePath === '/pt' || canonicalRoutePath.startsWith('/pt/');
  const isLocalizedRoute = isSpanishRoute || isPortugueseRoute;
  const customHreflangAlternates = Array.isArray(props.hreflangAlternates)
    ? props.hreflangAlternates.filter((alt) => alt && alt.hrefLang && alt.href)
    : [];
  const suppressDefaultHreflang = Boolean(
    props.disableDefaultHreflang || customHreflangAlternates.length > 0 || isLocalizedRoute
  );
  const localizedOgLocale = isSpanishRoute ? 'es_ES' : isPortugueseRoute ? 'pt_BR' : null;

  return (
    <SharedSEOHead {...props} description={resolvedDescription} ogImage={ogImage} jsonLd={undefined} {...(suppressDefaultHreflang ? { canonical: undefined, path: undefined } : {})}>
      {normalizedJsonLd && (
        <script
          key="seo-jsonld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(normalizedJsonLd) }}
        />
      )}
      {suppressDefaultHreflang && normalizedCanonical && (
        <>
          <link key="canonical" rel="canonical" href={normalizedCanonical} />
          <meta key="og-url" property="og:url" content={normalizedCanonical} />
        </>
      )}
      {/* Facebook and LinkedIn preview whatever og:url names. Naming the bare tool
          made a shared result show the tool's generic picture. The canonical
          link stays on the tool, so a result is never its own search page. */}
      {(sharedResultUrl || props.shareUrl) && <meta key="og-url" property="og:url" content={sharedResultUrl || props.shareUrl} />}
      {localizedOgLocale && <meta key="og-locale" property="og:locale" content={localizedOgLocale} />}
      {imageMetadata.type && <meta key="og-image-type" property="og:image:type" content={imageMetadata.type} />}
      {imageMetadata.width && <meta key="og-image-width" property="og:image:width" content={String(imageMetadata.width)} />}
      {imageMetadata.height && <meta key="og-image-height" property="og:image:height" content={String(imageMetadata.height)} />}
      {props.ogDescription && (
        <>
          <meta key="og-description" property="og:description" content={props.ogDescription} />
          <meta key="twitter-description" name="twitter:description" content={props.ogDescription} />
        </>
      )}
      <meta key="og-image-alt" property="og:image:alt" content={props.ogImageAlt || props.title || 'Smarter.Poker'} />
      {geoRegion && <meta key="geo-region" name="geo.region" content={geoRegion} />}
      {geoPlacename && <meta key="geo-placename" name="geo.placename" content={geoPlacename} />}
      {geoPosition && (
        <>
          <meta key="geo-position" name="geo.position" content={geoPosition} />
          <meta key="icbm" name="ICBM" content={geoPosition.replace(';', ', ')} />
        </>
      )}
      {!props.noindex && cleanCanonForCal && !suppressDefaultHreflang && (
        <>
          <link key="hreflang-en" rel="alternate" hrefLang="en" href={cleanCanonForCal} />
          <link key="hreflang-default" rel="alternate" hrefLang="x-default" href={cleanCanonForCal} />
        </>
      )}
      {!props.noindex &&
        customHreflangAlternates.map((alt) => (
          <link
            key={`hreflang-alt-${alt.hrefLang}`}
            rel="alternate"
            hrefLang={alt.hrefLang}
            href={alt.href}
          />
        ))}
      {resolvedMarkdownUrl && (
        <link
          key="alternate-markdown"
          rel="alternate"
          type="text/markdown"
          title="Markdown"
          href={resolvedMarkdownUrl}
        />
      )}
      {resolvedCalendarUrl && (
        <link
          key="alternate-calendar"
          rel="alternate"
          type="text/calendar"
          title="iCalendar Schedule"
          href={resolvedCalendarUrl}
        />
      )}
      {!props.noindex && (
        <link
          key="alternate-rss"
          rel="alternate"
          type="application/rss+xml"
          title="Smarter.Poker Poker News, Research And Tools RSS"
          href="https://smarter.poker/feed.xml"
        />
      )}
      {!props.noindex && (
        <link
          key="alternate-llms"
          rel="alternate"
          type="text/plain"
          title="Smarter.Poker LLMs.txt"
          href="https://smarter.poker/llms.txt"
        />
      )}
      {!props.noindex && (
        <link
          key="alternate-json-feed"
          rel="alternate"
          type="application/feed+json"
          title="Smarter.Poker Research & Tools JSON Feed"
          href="https://smarter.poker/api/feeds/research"
        />
      )}
      {!props.noindex && cleanCanonForCal && (
        <link
          key="alternate-oembed"
          rel="alternate"
          type="application/json+oembed"
          title="Smarter.Poker oEmbed Profile"
          href={`https://smarter.poker/api/seo/oembed?url=${encodeURIComponent(cleanCanonForCal)}&format=json`}
        />
      )}
      {!props.noindex && (
        <link
          key="opensearch-description"
          rel="search"
          type="application/opensearchdescription+xml"
          title="Smarter.Poker Search"
          href="https://smarter.poker/opensearch.xml"
        />
      )}
      {props.children}
    </SharedSEOHead>
  );
}

