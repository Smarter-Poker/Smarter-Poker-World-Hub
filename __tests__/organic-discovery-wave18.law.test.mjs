/**
 * WAVE 18 PERMANENT ORGANIC DISCOVERY, SEO, AEO & GEO HARDENING LAWS
 * -----------------------------------------------------------------------------
 * Locks down every Wave 18 organic search & AI recommendation contract so
 * Smarter.Poker remains crawlable, cited, and surfaced across browsers & LLMs:
 *   Law 1: 5 Commercial "Best Free [Category]" Hubs (Schema, SEO Budget, Compliance)
 *   Law 2: 5 Head-To-Head Competitor Teardowns + Organization sameAs & knowsAbout
 *   Law 3: Flagship Training Indexability (Zero pvp-lobby noindex, gto-vs-exploitative indexable, SSR Depth)
 *   Law 4: Full Sitemap, HTML Sitemap & HubPageSummary Internal Link Mesh Parity
 *   Law 5: AI Corpora Parity (llms.txt, llms-full.txt, ai-plugin.json) & Live Canary / IndexNow Wiring
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const absPath = (rel) => path.join(ROOT, rel);
const readText = (rel) => fs.readFileSync(absPath(rel), 'utf8');

const BANNED_HEX_RE = /#(?:7c3aed|a855f7|8b5cf6|c084fc|d946ef|ec4899|fbbf24|f59e0b|eab308|d97706)\b/i;

const WAVE18_COMMERCIAL_HUBS = [
  'pages/compare/best-free-gto-wizard-alternatives.js',
  'pages/compare/best-free-plo-trainers-and-calculators.js',
  'pages/compare/best-free-pko-bounty-calculators.js',
  'pages/compare/best-free-poker-preflop-charts-and-range-trainers.js',
  'pages/compare/best-free-online-poker-clubs-with-friends.js',
];

const WAVE18_VERSUS_SLUGS = [
  'smarter-poker-vs-dto-poker',
  'smarter-poker-vs-gto-plus',
  'smarter-poker-vs-pokernow',
  'smarter-poker-vs-plo-mastermind',
  'smarter-poker-vs-freebetrange',
];

const WAVE18_TRAINING_ROUTES = [
  '/hub/training/spot-lab',
  '/hub/training/diagnostic',
  '/hub/training/pvp-lobby',
  '/hub/training/gto-vs-exploitative',
];

test('Law 1: 5 Wave 18 Commercial "Best Free [Category]" Hubs Carry Full Schema, SEO Budgets & Compliance', () => {
  const compareIndex = readText('pages/compare/index.js');

  for (const rel of WAVE18_COMMERCIAL_HUBS) {
    assert.ok(fs.existsSync(absPath(rel)), `Missing Wave 18 commercial hub: ${rel}`);
    const src = readText(rel);
    const routePath = `/${rel.replace(/^pages\//, '').replace(/\.js$/, '')}`;

    assert.match(src, /'@type':\s*'Article'/, `${rel} must emit Article JSON-LD`);
    assert.match(src, /'@type':\s*'ItemList'/, `${rel} must emit ItemList JSON-LD`);
    assert.match(src, /'@type':\s*'FAQPage'/, `${rel} must emit FAQPage JSON-LD`);
    assert.match(src, /'@type':\s*'BreadcrumbList'/, `${rel} must emit BreadcrumbList JSON-LD`);
    assert.match(src, /CitationBacklinkBox/, `${rel} must include CitationBacklinkBox`);
    assert.match(src, /AiPromptLauncher/, `${rel} must include AiPromptLauncher`);
    assert.doesNotMatch(src, /\u2014/, `${rel} must contain ZERO em dashes`);
    assert.doesNotMatch(src, /\u2013/, `${rel} must contain ZERO en dashes`);
    assert.doesNotMatch(src, BANNED_HEX_RE, `${rel} must contain ZERO banned hex colors`);
    assert.ok(compareIndex.includes(routePath), `pages/compare/index.js must link ${routePath}`);

    const titleMatch = src.match(/<SEOHead[\s\S]*?title="([^"]+)"/);
    assert.ok(titleMatch, `${rel} must declare <SEOHead title="...">`);
    assert.ok(titleMatch[1].length <= 44, `${rel} raw SEOHead title (${titleMatch[1].length}) must fit <= 60 shipped chars`);
    assert.doesNotMatch(titleMatch[1], /&/, `${rel} SEOHead title must not contain & (avoids &amp; overflow)`);

    const descMatch = src.match(/<SEOHead[\s\S]*?description="([^"]+)"/);
    assert.ok(descMatch, `${rel} must declare <SEOHead description="...">`);
    assert.ok(
      descMatch[1].length >= 120 && descMatch[1].length <= 159,
      `${rel} description length (${descMatch[1].length}) must stay within 120-159 chars`,
    );
  }

  const clubsHub = readText('pages/compare/best-free-online-poker-clubs-with-friends.js');
  assert.match(clubsHub, /No Real-Money Gambling|Zero Real-Money Gambling/i, 'Clubs hub must state no real-money gambling');
  assert.match(clubsHub, /No Cash Value/i, 'Clubs hub must state play credits have no cash value');
});

test('Law 2: 5 New Head-To-Head Competitor Pages & Expanded Organization sameAs/knowsAbout', async () => {
  const { CARRIED_COMPARISONS, COMPARE_PAGES } = await import('../src/content/compare/pages.js');
  const slugSet = new Set(COMPARE_PAGES.map((p) => p.slug));

  for (const slug of WAVE18_VERSUS_SLUGS) {
    assert.ok(slugSet.has(slug), `COMPARE_PAGES must include ${slug}`);
  }
  // Seven were merged into pages that answer the same search (one-page-per-search.law).
  const comparisons = COMPARE_PAGES.length + CARRIED_COMPARISONS.length;
  assert.ok(comparisons >= 43, `Expected >= 43 comparisons, got ${comparisons}`);

  const gtoWizard = COMPARE_PAGES.find((p) => p.slug === 'smarter-poker-vs-gto-wizard');
  assert.ok(gtoWizard, 'smarter-poker-vs-gto-wizard must exist');
  const gtoWizardBlob = JSON.stringify(gtoWizard);
  assert.match(gtoWizardBlob, /Spot Lab|Runout Shift Matrix/i, 'GTO Wizard comparison must highlight Pro Spot Lab');
  assert.match(gtoWizardBlob, /PKO|Bubble Factor/i, 'GTO Wizard comparison must highlight PKO Bounty ICM');
  assert.match(gtoWizardBlob, /PLO4|PLO5|PLO6|PLO8/i, 'GTO Wizard comparison must highlight PLO4-PLO8 support');

  const seoHeadSrc = readText('src/components/seo/SEOHead.js');
  for (const channel of [
    'https://www.twitch.tv/smarterpoker',
    'https://kick.com/smarterpoker',
    'https://rumble.com/user/SmarterPoker',
  ]) {
    assert.ok(seoHeadSrc.includes(channel), `ORGANIZATION_SAME_AS must include ${channel}`);
  }
  for (const topic of [
    'Pot-Limit Omaha (PLO4, PLO5, PLO6, PLO8)',
    'Progressive Knockout (PKO) Bounty ICM',
    'Multiway Poker Equity And MDF',
    'PioSOLVER Verified GTO Solutions',
  ]) {
    assert.ok(seoHeadSrc.includes(topic), `schemas.organization.knowsAbout must include "${topic}"`);
  }
});

test('Law 3: Flagship Training Pages Are Fully Indexable With Rich SSR Guides & Intent Metadata', () => {
  const pvpSrc = readText('pages/hub/training/pvp-lobby.js');
  assert.doesNotMatch(pvpSrc, /noindex/i, 'pages/hub/training/pvp-lobby.js must NOT emit noindex');
  assert.match(pvpSrc, /<SEOHead\b/, 'pages/hub/training/pvp-lobby.js must render <SEOHead>');
  assert.match(pvpSrc, /data-pvp-seo-guide="true"/, 'pages/hub/training/pvp-lobby.js must render crawlable SSR guide');

  const gtoVsExploitSrc = readText('pages/hub/training/gto-vs-exploitative.js');
  assert.match(gtoVsExploitSrc, /indexable=\{true\}/, 'gto-vs-exploitative.js must pass indexable={true}');
  assert.match(gtoVsExploitSrc, /canonical="\/hub\/training\/gto-vs-exploitative"/, 'gto-vs-exploitative.js must declare canonical');

  const icmSrc = readText('pages/hub/training/icm-calculator.js');
  assert.match(icmSrc, /PKO Bounty/i, 'icm-calculator.js SEO metadata must advertise PKO Bounty');

  const eqSrc = readText('pages/hub/training/equity-calculator.js');
  assert.match(eqSrc, /PLO4.*PLO5/i, 'equity-calculator.js SEO metadata must advertise PLO4/PLO5');
  assert.match(eqSrc, /MDF/i, 'equity-calculator.js SEO metadata must advertise Multiway MDF');

  const preflopSrc = readText('pages/hub/training/preflop-charts.js');
  assert.match(preflopSrc, /Range Diff/i, 'preflop-charts.js SEO metadata must advertise Range Diff');

  const solutionsSrc = readText('pages/hub/training/solutions.js');
  assert.match(solutionsSrc, /data-solutions-seo-guide="true"/, 'solutions.js must render rich SSR guide');

  const multiTableSrc = readText('pages/hub/training/multi-table.js');
  assert.match(multiTableSrc, /data-multitable-seo-guide="true"/, 'multi-table.js must render rich SSR guide');
});

test('Law 4: Sitemaps, HTML Sitemap & HubPageSummary Link All Wave 18 Discovery Surfaces', () => {
  const sitemapBuildersSrc = readText('src/lib/seo/sitemapBuilders.mjs');
  const sitemapXmlSrc = readText('pages/sitemap.xml.js');
  const htmlSitemapSrc = readText('pages/sitemap.js');
  const hubSummarySrc = readText('src/components/seo/HubPageSummary.js');

  for (const route of WAVE18_TRAINING_ROUTES) {
    assert.ok(sitemapBuildersSrc.includes(route), `sitemapBuilders.mjs must list ${route}`);
    assert.ok(sitemapXmlSrc.includes(route), `pages/sitemap.xml.js must list ${route}`);
    assert.ok(htmlSitemapSrc.includes(route), `pages/sitemap.js must link ${route}`);
    assert.ok(hubSummarySrc.includes(route), `HubPageSummary.js must link ${route}`);
  }

  for (const rel of WAVE18_COMMERCIAL_HUBS) {
    const routePath = `/${rel.replace(/^pages\//, '').replace(/\.js$/, '')}`;
    assert.ok(sitemapBuildersSrc.includes(routePath), `sitemapBuilders.mjs must list ${routePath}`);
    assert.ok(sitemapXmlSrc.includes(routePath), `pages/sitemap.xml.js must list ${routePath}`);
    assert.ok(htmlSitemapSrc.includes(routePath), `pages/sitemap.js must link ${routePath}`);
  }
});

test('Law 5: AI Discovery Corpora (llms.txt, llms-full.txt, ai-plugin.json) & IndexNow/Canary Stay In Sync', () => {
  const llmsTxt = readText('public/llms.txt');
  const llmsFullTxt = readText('public/llms-full.txt');
  const aiPlugin = readText('public/.well-known/ai-plugin.json');

  const requiredTerms = [
    'GTO Wizard',
    'DTO Poker',
    'PokerNow',
    'PLO Mastermind',
    'FreeBetRange',
    'PLO4',
    'PLO5',
    'PLO6',
    'PLO8',
    'PKO',
    'Spot Lab',
    'Personal Assistant',
    '107',
  ];

  for (const term of requiredTerms) {
    assert.ok(llmsTxt.includes(term), `public/llms.txt must cover "${term}"`);
    assert.ok(llmsFullTxt.includes(term), `public/llms-full.txt must cover "${term}"`);
    assert.ok(aiPlugin.includes(term), `public/.well-known/ai-plugin.json must cover "${term}"`);
  }

  for (const rel of WAVE18_COMMERCIAL_HUBS) {
    const slug = rel.replace(/^pages\/compare\//, '').replace(/\.js$/, '');
    assert.ok(llmsTxt.includes(`/compare/${slug}`), `public/llms.txt must link /compare/${slug}`);
  }

  // scripts/seo/* is excluded from Vercel uploads via .vercelignore; verify in full repo checkouts.
  if (fs.existsSync(absPath('scripts/seo/ping-indexnow.mjs'))) {
    const indexNowSrc = readText('scripts/seo/ping-indexnow.mjs');
    assert.ok(indexNowSrc.includes('WAVE18_DISCOVERY_PATHS'), 'ping-indexnow.mjs must export WAVE18_DISCOVERY_PATHS');
    assert.ok(indexNowSrc.includes('sitemap-compare.xml'), 'ping-indexnow.mjs must include sitemap-compare.xml');
    assert.ok(indexNowSrc.includes('/compare/best-free-gto-wizard-alternatives'), 'ping-indexnow.mjs must prioritize best-free-gto-wizard-alternatives');
    assert.ok(indexNowSrc.includes('/hub/training/spot-lab'), 'ping-indexnow.mjs must prioritize /hub/training/spot-lab');
  }

  if (fs.existsSync(absPath('scripts/seo/verify-live-seo-surface.mjs'))) {
    const canarySrc = readText('scripts/seo/verify-live-seo-surface.mjs');
    assert.ok(canarySrc.includes('wave18-commercial-category-hubs'), 'verify-live-seo-surface.mjs must run check #59');
    assert.ok(canarySrc.includes('wave18-training-pvp-and-flagship-indexability'), 'verify-live-seo-surface.mjs must run check #60');
    assert.ok(canarySrc.includes('wave18-sitemap-training-and-compare-coverage'), 'verify-live-seo-surface.mjs must run check #61');
  }
});
