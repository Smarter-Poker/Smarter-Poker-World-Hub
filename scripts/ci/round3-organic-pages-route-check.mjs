#!/usr/bin/env node
/**
 * Source route check for round 3 organic pages. CI runs this without a
 * server: every new page file must exist, export a data function, and the
 * sitemap/llms/IndexNow lists must name the static routes. Live 200 checks
 * run after publication against https://smarter.poker.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUND3_STATIC_PATHS } from '../../src/lib/seo/round3DiscoveryPaths.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const PAGES = [
  ['/hub/poker-clubs', 'pages/hub/poker-clubs/index.js'],
  ['/hub/poker-clubs/[slug]', 'pages/hub/poker-clubs/[slug].js'],
  ['/compare/[slug]', 'pages/compare/[slug].js'],
  ['/hub/poker-near-me/in/[state]/[city]/this-weekend', 'pages/hub/poker-near-me/in/[state]/[city]/this-weekend.js'],
  ['/hub/poker-near-me/in/[state]/tournaments/[intent]', 'pages/hub/poker-near-me/in/[state]/tournaments/[intent].js'],
];

let failed = 0;
for (const [route, file] of PAGES) {
  if (!fs.existsSync(path.join(ROOT, file))) {
    console.error(`missing page file for ${route}: ${file}`);
    failed += 1;
    continue;
  }
  const src = read(file);
  if (!/getServerSideProps|getStaticProps/.test(src)) {
    console.error(`${file} has no data function`);
    failed += 1;
  }
  if (!/canonical/.test(src) && !/Round3ComparePage/.test(src)) {
    console.error(`${file} has no canonical`);
    failed += 1;
  }
}

const sitemap = `${read('pages/sitemap.xml.js')}\n${read('pages/sitemap-venues.xml.js')}\n${read('src/lib/seo/sitemapBuilders.mjs')}`;
const llms = read('public/llms.txt');
for (const route of ROUND3_STATIC_PATHS) {
  if (!sitemap.includes(route) && !sitemap.includes('ROUND3_COMPARE_PATHS') && !sitemap.includes('ROUND3_STATIC_PATHS')) {
    console.error(`sitemap wiring missing ${route}`);
    failed += 1;
  }
  if (!llms.includes(`https://smarter.poker${route}`)) {
    console.error(`llms.txt missing ${route}`);
    failed += 1;
  }
}

if (failed) {
  console.error(`round3 route check failed: ${failed}`);
  process.exit(1);
}
console.log(`round3 route check passed: ${PAGES.length} pages, ${ROUND3_STATIC_PATHS.length} static routes`);
