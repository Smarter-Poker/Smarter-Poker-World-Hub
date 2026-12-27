#!/usr/bin/env node
/**
 * Write docs/seo/route-inventory.md from the page tree, the public hub
 * catalog, and the sitewide discovery list.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOINDEX_HUB_ROUTES, PUBLIC_HUB_STATIC_ROUTES } from '../../src/lib/seo/publicHubRoutes.mjs';
import { SITEWIDE_DISCOVERY_PATHS } from '../../src/lib/seo/sitewideDiscoveryPages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'api' && dir.endsWith(`${path.sep}pages`)) continue;
      walk(full, acc);
    } else if (/\.(js|jsx|tsx|ts)$/.test(ent.name) && !ent.name.startsWith('_')) {
      acc.push(full);
    }
  }
  return acc;
}

function fileToRoute(file) {
  let rel = path.relative(path.join(ROOT, 'pages'), file).replace(/\\/g, '/').replace(/\.(js|jsx|tsx|ts)$/, '');
  if (rel.endsWith('/index')) rel = rel.slice(0, -6);
  return rel === 'index' ? '/' : `/${rel}`;
}

function classify(route, src) {
  if (
    route === '/admin' || route.startsWith('/admin/')
    || route === '/hub/admin' || route.startsWith('/hub/admin/')
    || route === '/auth' || route.startsWith('/auth/')
    || route === '/commander' || route.startsWith('/commander/')
  ) {
    return { indexable: false, reason: 'Staff, auth or private operator surface' };
  }
  if (route.startsWith('/sitemap') || route.endsWith('.xml') || route.endsWith('rss.xml')) {
    return { indexable: false, reason: 'Sitemap or feed document, not a public HTML page' };
  }
  if (NOINDEX_HUB_ROUTES.includes(route) || /noindex=\{true\}|noindex, nofollow|content="noindex/.test(src)) {
    return { indexable: false, reason: 'Account, personal dashboard, or explicit noindex' };
  }
  if (/redirect:\s*\{/.test(src) && /getServerSideProps/.test(src) && !/SEOHead/.test(src)) {
    return { indexable: false, reason: 'Redirect shim, not a document' };
  }
  if (route.includes('[')) {
    return { indexable: true, reason: 'Dynamic public family; concrete URLs expand from live data' };
  }
  if (PUBLIC_HUB_STATIC_ROUTES.some((item) => item.path === route) || SITEWIDE_DISCOVERY_PATHS.includes(route)) {
    return { indexable: true, reason: 'Public catalog route' };
  }
  if (/SEOHead|FeatureLanderLayout|AiFanOutGuidePage|DailyTournamentFilterHubPage|PokerToolsPage|ICMCalculatorPage|AiQuickAnswerBox|SpanishLanding|<title/.test(src)) {
    return { indexable: true, reason: 'Public page with its own head' };
  }
  return { indexable: false, reason: 'No public document contract found' };
}

const sitemapSrc = [
  'pages/sitemap.xml.js',
  'src/lib/seo/sitemapBuilders.mjs',
  'src/lib/seo/publicHubRoutes.mjs',
].map((file) => fs.readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8')
  + fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');

const rows = walk(path.join(ROOT, 'pages')).map((file) => {
  const src = fs.readFileSync(file, 'utf8');
  const route = fileToRoute(file);
  const verdict = classify(route, src);
  return {
    route,
    file: path.relative(ROOT, file),
    ...verdict,
    title: /title\s*[:=]|<title/.test(src) || /TrainingGameEntry|AiFanOutGuidePage|FeatureLanderLayout|SpanishLanding|PokerToolsPage|ICMCalculatorPage/.test(src),
    description: /description\s*[:=]/.test(src) || /TrainingGameEntry|AiFanOutGuidePage|FeatureLanderLayout|SpanishLanding|PokerToolsPage|ICMCalculatorPage/.test(src),
    canonical: /canonical/.test(src) || /TrainingGameEntry|AiFanOutGuidePage|FeatureLanderLayout|SpanishLanding|PokerToolsPage|ICMCalculatorPage/.test(src),
    jsonLd: /jsonLd|ld\+json|hubProductSchema|HubPageSummary|AiFanOutGuidePage|FeatureLanderLayout/.test(src) || /TrainingGameEntry/.test(src),
    sitemap: sitemapSrc.includes(`'${route}'`) || sitemapSrc.includes(`"${route}"`),
    llms: llms.includes(route),
    newlyFixed: SITEWIDE_DISCOVERY_PATHS.includes(route),
  };
}).sort((a, b) => a.route.localeCompare(b.route));

const indexable = rows.filter((row) => row.indexable);
const noindex = rows.filter((row) => !row.indexable);
const newlyFixed = rows.filter((row) => row.newlyFixed);

const lines = [
  '# Route Inventory',
  '',
  'Generated from the World Hub page tree. Poker Arena routes live in the Club Arena repository and its own sitemap at `/hub/club-arena/sitemap.xml`.',
  '',
  `- Total Routes: ${rows.length}`,
  `- Indexable: ${indexable.length}`,
  `- Intentionally Noindex: ${noindex.length}`,
  `- Newly Fixed In This Change: ${newlyFixed.length}`,
  '',
  '## Newly Fixed Public Tools',
  '',
  '| Route | Title | Description | Canonical | JSON-LD | Sitemap | llms.txt |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...newlyFixed.map((row) => `| ${row.route} | ${row.title ? 'yes' : 'no'} | ${row.description ? 'yes' : 'no'} | ${row.canonical ? 'yes' : 'no'} | ${row.jsonLd ? 'yes' : 'no'} | ${row.sitemap ? 'yes' : 'no'} | ${row.llms ? 'yes' : 'no'} |`),
  '',
  '## Intentionally Noindex',
  '',
  '| Route | Why |',
  '| --- | --- |',
  ...noindex.map((row) => `| ${row.route} | ${row.reason} |`),
  '',
  '## Indexable Routes',
  '',
  '| Route | Why | Title | Description | Canonical | JSON-LD | Sitemap | llms.txt |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...indexable.map((row) => `| ${row.route} | ${row.reason} | ${row.title ? 'yes' : 'no'} | ${row.description ? 'yes' : 'no'} | ${row.canonical ? 'yes' : 'no'} | ${row.jsonLd ? 'yes' : 'no'} | ${row.sitemap ? 'yes' : 'no'} | ${row.llms ? 'yes' : 'no'} |`),
  '',
];

fs.mkdirSync(path.join(ROOT, 'docs/seo'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/seo/route-inventory.md'), lines.join('\n'));
console.log(`wrote docs/seo/route-inventory.md (${rows.length} routes, ${indexable.length} indexable, ${noindex.length} noindex, ${newlyFixed.length} newly fixed)`);
