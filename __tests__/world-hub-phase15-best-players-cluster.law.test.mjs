import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(process.cwd());
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Phase 15 Best Poker Players sister cluster pages exist, carry ItemList + FAQPage + UnlockGate, and are wired into sitemap & llms', () => {
  const sitemap = read('pages/sitemap.xml.js');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');

  for (const slug of [
    'most-wsop-bracelets',
    'best-cash-game-poker-players',
    'best-tournament-poker-players',
  ]) {
    const rel = `pages/learn/${slug}.js`;
    const src = read(rel);
    assert.ok(src.includes("'@type': 'ItemList'"), `${rel} must emit ItemList JSON-LD`);
    assert.ok(src.includes("'@type': 'FAQPage'"), `${rel} must emit FAQPage JSON-LD`);
    assert.ok(src.includes('SmarterAccountUnlockGate'), `${rel} must render SmarterAccountUnlockGate`);
    assert.ok(sitemap.includes(`path: '/learn/${slug}'`), `sitemap.xml.js must list /learn/${slug}`);
    assert.ok(llms.includes(`https://smarter.poker/learn/${slug}`), `llms.txt must link /learn/${slug}`);
    assert.ok(llmsFull.includes(`https://smarter.poker/learn/${slug}`), `llms-full.txt must link /learn/${slug}`);
  }
});
