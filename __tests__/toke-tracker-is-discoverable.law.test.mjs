// LAW (2026-12-23): /hub/toke-tracker is a public, indexable product page.
// Private shift, analytics, vault and venue pages stay noindex.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TOKE_PUBLIC_DESCRIPTION,
  TOKE_PUBLIC_H1,
  TOKE_PUBLIC_PATH,
  TOKE_PUBLIC_TITLE,
  TOKE_PRICING_SENTENCE,
  tokePublicSchema,
} from '../src/lib/bankroll/tokePublicPage.mjs';
import { VENUE_COUNT_LABEL, publicVenueTotalLabel } from '../src/lib/venueCount.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('the public Toke Tracker page is indexable and names itself', () => {
  const page = read('pages/hub/toke-tracker/index.js');
  const landing = read('src/components/bankroll/toke/TokePublicLanding.jsx');
  assert.match(page, /TOKE_PUBLIC_TITLE/);
  assert.match(page, /canonical=\{TOKE_PUBLIC_PATH\}/);
  assert.doesNotMatch(page, /noindex(?:\s|=|\/)/);
  assert.match(landing, /<h1[^>]*>\{TOKE_PUBLIC_H1\}<\/h1>/);
  assert.equal(TOKE_PUBLIC_TITLE, 'Poker Dealer Toke Tracker: Track Downs, Shifts And Tip Income');
  assert.equal(TOKE_PUBLIC_H1, 'Poker Dealer Toke Tracker');
  assert.equal(TOKE_PUBLIC_PATH, '/hub/toke-tracker');
  assert.match(TOKE_PUBLIC_DESCRIPTION, /Diamonds Or VIP/);
  assert.match(TOKE_PUBLIC_DESCRIPTION, /Every Player Gets 500\+ Free Diamonds When They Sign Up/);
  assert.match(TOKE_PRICING_SENTENCE, /Every Player Gets 500\+ Free Diamonds When They Sign Up/);
  assert.doesNotMatch(TOKE_PUBLIC_DESCRIPTION, /Gets 500 Free Diamonds/);
  assert.doesNotMatch(TOKE_PRICING_SENTENCE, /Gets 500 Free Diamonds/);
  const words = landing.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean);
  assert.ok(words.length >= 300, `public landing needs a few hundred crawlable words, found ${words.length}`);
  assert.doesNotMatch(landing, /[—]/);
  assert.doesNotMatch(landing, /play chips|no real money|18\+/i);
  const schema = tokePublicSchema();
  const types = schema.flatMap((node) => (Array.isArray(node['@type']) ? node['@type'] : [node['@type']]));
  assert.ok(types.includes('SoftwareApplication'));
  assert.match(JSON.stringify(schema), /Every Player Gets 500\+ Free Diamonds When They Sign Up/);
  assert.doesNotMatch(JSON.stringify(schema), /Gets 500 Free Diamonds/);
});

test('the Toke Tracker signup line says 500+ on the page, metadata, schema, hub card and features card', () => {
  const sentence = 'Every Player Gets 500+ Free Diamonds When They Sign Up';
  const surfaces = [
    'src/lib/bankroll/tokePublicPage.mjs',
    'src/components/bankroll/toke/TokePublicLanding.jsx',
    'src/content/product/facts/poker-dealer-toke-tracker.mjs',
    'pages/features/poker-dealer-toke-tracker.js',
    'pages/features/index.js',
    'src/orbs/manifest/registry.ts',
  ];
  for (const rel of surfaces) {
    const src = read(rel);
    assert.match(src, new RegExp(sentence.replace(/[+]/g, '\\+')), rel);
    assert.doesNotMatch(src, /Gets 500 Free Diamonds When They Sign Up/, rel);
  }
});

test('the guest Toke home is the public landing and the signed-in workspace keeps its destinations', () => {
  const spec = read('e2e/029-bankroll-toke-smarterdesign.spec.ts');
  const start = spec.indexOf("test('Toke destinations retain readable navigation and an accessible tax sheet'");
  const slice = spec.slice(start, spec.indexOf('// #3256:', start));
  assert.match(slice, /Poker Dealer Toke Tracker/);
  assert.match(slice, /Sign In To Open Toke Tracker/);
  assert.match(slice, /installBankrollSession\(page\)/);
  assert.match(slice, /review\(page, 'Toke Tracker'/);
});

test('private Toke Tracker pages stay noindex', () => {
  for (const page of ['shift', 'analytics', 'vault', 'venues']) {
    const src = read(`pages/hub/toke-tracker/${page}.js`);
    assert.match(src, /\bnoindex\b/, page);
  }
});

test('the sitemap lists the public Toke Tracker URL', () => {
  assert.match(read('pages/sitemap.xml.js'), /path: '\/hub\/toke-tracker'/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /path: '\/hub\/toke-tracker'/);
});

test('Toke Tracker pricing copy no longer claims a blanket free forever offer', () => {
  const files = [
    'pages/features/poker-dealer-toke-tracker.js',
    'pages/api/ai/toke-tracker.js',
    'src/lib/seo/markdownIngestion.mjs',
    'src/content/seo/aiFanOutWave2Guides.mjs',
    'src/components/bankroll/toke/TokePublicLanding.jsx',
    'src/content/product/facts/poker-dealer-toke-tracker.mjs',
  ];
  for (const rel of files) {
    const src = read(rel);
    if (rel.includes('markdownIngestion')) {
      const start = src.indexOf('export function renderTokeTrackerMarkdown');
      const end = src.indexOf('export function renderPokerAiCoachMarkdown');
      const slice = src.slice(start, end);
      assert.match(slice, /toke\.price|toke\.answer|Free With Diamonds Or VIP/);
      assert.doesNotMatch(slice, /100% Free/);
    } else if (rel.includes('aiFanOutWave2Guides')) {
      const start = src.indexOf("'best-poker-dealer-toke-tracker-apps'");
      const slice = src.slice(start, start + 4000);
      assert.match(slice, /Free With Diamonds Or VIP/);
    } else if (rel.includes('pages/api/ai/toke-tracker.js')) {
      assert.match(src, /pricing: toke\.price/);
      assert.match(read('src/content/product/facts/poker-dealer-toke-tracker.mjs'), /Free With Diamonds Or VIP/);
    } else {
      assert.match(src, /Diamonds Or VIP|TOKE_PRICING_SENTENCE/);
      assert.doesNotMatch(src, /100% Free Forever/);
    }
  }
});

test('the national venue total is the exact listed directory count', () => {
  assert.equal(VENUE_COUNT_LABEL, '524');
  assert.equal(publicVenueTotalLabel(524), '524');
  assert.equal(publicVenueTotalLabel(500), '500');
  const publicFiles = [
    'public/llms.txt',
    'public/.well-known/ai-facts.json',
    'src/components/poker-near-me/DiscoveryStatusRail.jsx',
    'src/components/poker-near-me/lobby/LobbyOverlay.jsx',
    'src/components/poker-near-me/PokerNearMeLocationPage.jsx',
  ];
  for (const rel of publicFiles) {
    const src = read(rel);
    assert.doesNotMatch(src, /520\+/);
    if (rel.endsWith('ai-facts.json')) {
      assert.match(src, /"listedVenuesLabel": "524"/);
    } else {
      assert.doesNotMatch(src, /\b500\+ (?:Live )?(?:Poker )?(?:Rooms|Venues)\b/);
    }
  }
});
