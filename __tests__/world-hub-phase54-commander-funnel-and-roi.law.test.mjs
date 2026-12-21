import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { COMMANDER_HUB_CARDS } from '../src/content/commander/hubMeta.mjs';
import { COMMANDER_PAGES, findCommanderPage } from '../src/content/commander/seoCatalog.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 54 Law: Club Commander B2B pricing & charity/social pages + interactive ROI calculator + zero-orphan internal PageRank funnels', () => {
  const pricing = findCommanderPage('pricing');
  const charity = findCommanderPage('charity-and-social-clubs');
  assert.ok(pricing, 'pricing page must exist in COMMANDER_PAGES');
  assert.ok(charity, 'charity-and-social-clubs page must exist in COMMANDER_PAGES');
  assert.ok(pricing.title.length <= 44, `pricing title must be <= 44c, got ${pricing.title.length}`);
  assert.ok(charity.title.length <= 44, `charity title must be <= 44c, got ${charity.title.length}`);
  assert.ok(Array.isArray(pricing.comparisonRows) && pricing.comparisonRows.length >= 4, 'pricing must ship comparison table rows');
  assert.equal(COMMANDER_HUB_CARDS.length, COMMANDER_PAGES.length, 'hubMeta cards and seoCatalog pages must stay in 1:1 parity');

  const roiSrc = read('src/components/commander/CommanderRoiCalculator.jsx');
  assert.match(roiSrc, /minHeight:\s*44/);
  assert.match(roiSrc, /borderRadius:\s*0/);
  assert.ok(!/[\u2014\u2013]/.test(roiSrc), 'CommanderRoiCalculator must have zero em/en dashes');

  const hubPage = read('pages/club-commander/index.js');
  const slugPage = read('pages/club-commander/[slug].js');
  assert.match(hubPage, /<CommanderRoiCalculator\s*\/>/);
  assert.match(slugPage, /page\.slug === 'pricing' \? <CommanderRoiCalculator \/> : null/);

  const htmlSitemap = read('pages/sitemap.js');
  for (const href of [
    '/club-commander',
    '/club-commander/pricing',
    '/club-commander/charity-and-social-clubs',
    '/daily-tournaments/tonight',
    '/daily-tournaments/plo',
    '/daily-tournaments/guaranteed',
    '/daily-tournaments/seniors',
  ]) {
    assert.ok(htmlSitemap.includes(`'${href}'`), `pages/sitemap.js must link ${href}`);
  }

  const dailyIndex = read('pages/daily-tournaments/index.js');
  for (const href of ['/daily-tournaments/tonight', '/daily-tournaments/plo', '/daily-tournaments/guaranteed', '/daily-tournaments/seniors', '/club-commander']) {
    assert.ok(dailyIndex.includes(`href="${href}"`), `pages/daily-tournaments/index.js must link ${href}`);
  }

  const roomsIndex = read('pages/poker-rooms/index.js');
  assert.ok(roomsIndex.includes('href="/club-commander"'), 'pages/poker-rooms/index.js must link /club-commander');
  assert.ok(roomsIndex.includes('href="/club-commander/pricing"'), 'pages/poker-rooms/index.js must link /club-commander/pricing');

  const xmlSitemap = read('src/lib/seo/sitemapBuilders.mjs');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');
  const facts = read('pages/api/ai/facts.js');
  for (const slug of ['pricing', 'charity-and-social-clubs']) {
    assert.ok(xmlSitemap.includes(`'/club-commander/${slug}'`), `sitemapBuilders must include /club-commander/${slug}`);
    assert.ok(llms.includes(`/club-commander/${slug}`), `llms.txt must include /club-commander/${slug}`);
    assert.ok(llmsFull.includes(`/club-commander/${slug}`), `llms-full.txt must include /club-commander/${slug}`);
  }
  assert.ok(facts.includes('https://smarter.poker/club-commander/pricing'), '/api/ai/facts must include pricingUrl');
  assert.ok(facts.includes('https://smarter.poker/club-commander/charity-and-social-clubs'), '/api/ai/facts must include charityAndSocialClubsUrl');
});
