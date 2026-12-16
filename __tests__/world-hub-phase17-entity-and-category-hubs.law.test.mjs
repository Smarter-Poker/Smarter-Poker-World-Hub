import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const COMPARE_ROUTES = [
  {
    path: '/compare/best-free-poker-odds-calculators',
    file: 'pages/compare/best-free-poker-odds-calculators.js',
  },
  {
    path: '/compare/best-free-poker-icm-calculators',
    file: 'pages/compare/best-free-poker-icm-calculators.js',
  },
  {
    path: '/compare/best-live-poker-room-finders',
    file: 'pages/compare/best-live-poker-room-finders.js',
  },
  {
    path: '/compare/best-free-poker-courses',
    file: 'pages/compare/best-free-poker-courses.js',
  },
];

test('Phase 17: Root Organization JSON-LD includes expanded sameAs social graph and knowsAbout entity topics', () => {
  const seoHead = read('src/components/seo/SEOHead.js');
  for (const url of [
    'https://bsky.app/profile/smarterpoker.bsky.social',
    'https://mastodon.social/@SmarterPoker',
    'https://www.reddit.com/r/SmarterPoker/',
    'https://www.reddit.com/user/SmarterPoker/',
    'https://www.youtube.com/@SmarterPokerOfficial',
  ]) {
    assert.ok(seoHead.includes(url), `SEOHead.js ORGANIZATION_SAME_AS must include ${url}`);
  }
  assert.ok(seoHead.includes('schemas.organization.knowsAbout'), 'SEOHead.js schemas.organization must declare knowsAbout');
  assert.ok(
    seoHead.includes('Poker Odds And Equity'),
    'SEOHead.js knowsAbout must include Poker Odds And Equity',
  );
  assert.ok(
    seoHead.includes('Free Online Poker Education'),
    'SEOHead.js knowsAbout must include Free Online Poker Education',
  );
});

test('Phase 17: All 4 "Best Free [Category]" comparison hubs exist with ItemList, FAQPage, BreadcrumbList, and SmarterAccountUnlockGate', () => {
  for (const route of COMPARE_ROUTES) {
    const abs = path.join(ROOT, route.file);
    assert.ok(fs.existsSync(abs), `Missing comparison hub file: ${route.file}`);
    const src = read(route.file);
    assert.ok(src.includes("'@type': 'ItemList'") || src.includes('"@type": "ItemList"'), `${route.file} must emit ItemList JSON-LD`);
    assert.ok(src.includes("'@type': 'FAQPage'") || src.includes('"@type": "FAQPage"'), `${route.file} must emit FAQPage JSON-LD`);
    assert.ok(src.includes("'@type': 'BreadcrumbList'") || src.includes('"@type": "BreadcrumbList"'), `${route.file} must emit BreadcrumbList JSON-LD`);
    assert.ok(src.includes('<SmarterAccountUnlockGate'), `${route.file} must render SmarterAccountUnlockGate`);
    assert.ok(src.includes('variant="video-drill"'), `${route.file} must use valid variant="video-drill"`);
    assert.ok(!src.includes('—'), `${route.file} must not contain raw em dashes`);
    assert.ok(!src.includes('getStaticProps'), `${route.file} must remain a pure static page without empty getStaticProps`);
  }
});

test('Phase 17: All 4 comparison hubs are wired in sitemap.xml.js, llms.txt, llms-full.txt, and live SEO canary', () => {
  const sitemap = read('pages/sitemap.xml.js');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');
  const canary = read('scripts/seo/verify-live-seo-surface.mjs');

  for (const route of COMPARE_ROUTES) {
    assert.ok(sitemap.includes(`'${route.path}'`), `pages/sitemap.xml.js must list ${route.path}`);
    assert.ok(llms.includes(`https://smarter.poker${route.path}`), `public/llms.txt must list ${route.path}`);
    assert.ok(llmsFull.includes(`https://smarter.poker${route.path}`), `public/llms-full.txt must list ${route.path}`);
  }
  assert.ok(
    canary.includes('phase17-organization-sameas-and-knowsabout'),
    'verify-live-seo-surface.mjs must include phase17-organization-sameas-and-knowsabout',
  );
  assert.ok(
    canary.includes('phase17-best-free-category-comparison-hubs'),
    'verify-live-seo-surface.mjs must include phase17-best-free-category-comparison-hubs',
  );
});
