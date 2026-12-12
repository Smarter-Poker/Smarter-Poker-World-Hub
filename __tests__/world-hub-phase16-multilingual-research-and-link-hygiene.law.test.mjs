import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(process.cwd());
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Phase 16 Spanish and Portuguese Poker Academy pages emit Course + FAQPage + bidirectional hreflang and are wired into sitemap & llms', () => {
  const es = read('pages/es/poker-academy.js');
  const pt = read('pages/pt/poker-academy.js');
  const en = read('pages/hub/training/academy/index.js');
  const sitemap = read('pages/sitemap.xml.js');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');

  for (const [label, src, lang] of [
    ['es', es, 'es'],
    ['pt', pt, 'pt'],
  ]) {
    assert.ok(src.includes("'@type': 'Course'"), `${label} page must emit Course JSON-LD`);
    assert.ok(src.includes("'@type': 'FAQPage'"), `${label} page must emit FAQPage JSON-LD`);
    assert.ok(src.includes(`inLanguage: '${lang}'`), `${label} page must set inLanguage: '${lang}'`);
    assert.ok(src.includes('SmarterAccountUnlockGate'), `${label} page must render SmarterAccountUnlockGate`);
    assert.ok(src.includes('hrefLang="en"') && src.includes('hrefLang="es"') && src.includes('hrefLang="pt"'), `${label} page must emit bidirectional hreflang`);
  }
  assert.ok(en.includes('/es/poker-academy') && en.includes('/pt/poker-academy'), 'English Academy page must link es/pt hreflang alternates');
  assert.ok(sitemap.includes("path: '/es/poker-academy'") && sitemap.includes("path: '/pt/poker-academy'"), 'sitemap.xml.js must list /es/poker-academy and /pt/poker-academy');
  assert.ok(llms.includes('https://smarter.poker/es/poker-academy') && llms.includes('https://smarter.poker/pt/poker-academy'), 'llms.txt must link es/pt Academy pages');
  assert.ok(llmsFull.includes('https://smarter.poker/es/poker-academy') && llmsFull.includes('https://smarter.poker/pt/poker-academy'), 'llms-full.txt must link es/pt Academy pages');
});

test('Phase 16 2027 U.S. Live Poker Data Study exists with Dataset + Article + FAQPage + UnlockGate and zero redirected internal links', () => {
  const study = read('pages/research/2027-us-live-poker-room-and-tournament-index.js');
  const sitemap = read('pages/sitemap.xml.js');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');

  assert.ok(study.includes("'@type': 'Dataset'"), 'study must emit Dataset JSON-LD');
  assert.ok(study.includes("'@type': 'Article'"), 'study must emit Article JSON-LD');
  assert.ok(study.includes("'@type': 'FAQPage'"), 'study must emit FAQPage JSON-LD');
  assert.ok(study.includes('SmarterAccountUnlockGate'), 'study must render SmarterAccountUnlockGate');
  assert.ok(study.includes('CitationBacklinkBox'), 'study must include CitationBacklinkBox');
  assert.ok(sitemap.includes("path: '/research/2027-us-live-poker-room-and-tournament-index'"), 'sitemap.xml.js must list study');
  assert.ok(llms.includes('https://smarter.poker/research/2027-us-live-poker-room-and-tournament-index'), 'llms.txt must list study');
  assert.ok(llmsFull.includes('https://smarter.poker/research/2027-us-live-poker-room-and-tournament-index'), 'llms-full.txt must list study');

  // Zero-redirect-hop check across new Phase 14-16 pages
  const bannedRedirectHops = ['/poker-academy', '/academy', '/felt-lab', '/poker-lingo', '/hub/felt-lab', '/hub/poker-academy/courses'];
  for (const rel of [
    'pages/es/poker-academy.js',
    'pages/pt/poker-academy.js',
    'pages/research/2027-us-live-poker-room-and-tournament-index.js',
    'pages/learn/best-poker-players-of-all-time.js',
    'pages/learn/most-wsop-bracelets.js',
    'pages/learn/best-cash-game-poker-players.js',
    'pages/learn/best-tournament-poker-players.js',
  ]) {
    const src = read(rel);
    for (const hop of bannedRedirectHops) {
      assert.ok(!src.includes(`href="${hop}"`), `${rel} must not link to redirected vanity path ${hop}`);
    }
  }
});
