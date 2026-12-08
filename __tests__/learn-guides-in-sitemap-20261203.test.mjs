/**
 * The six /learn strategy guides are in the learn sitemap builder (2026-12-03).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEARN_PAGES } from '../src/lib/seo/sitemapBuilders.mjs';

const SLUGS = [
  'ace-jack-facing-a-3-bet',
  'why-limping-loses-money',
  'c-betting-dry-vs-wet-boards',
  'how-to-play-pocket-pairs-preflop',
  'bankroll-discipline-for-poker-players',
  'pot-odds-made-simple',
];

test('LEARN_PAGES lists all six strategy guides', () => {
  const paths = new Set(LEARN_PAGES.map((page) => page.path));
  for (const slug of SLUGS) {
    assert.ok(paths.has(`/learn/${slug}`), `/learn/${slug} is missing from LEARN_PAGES`);
  }
});

test('llms.txt lists all six strategy guide URLs', () => {
  const text = fs.readFileSync('public/llms.txt', 'utf8');
  for (const slug of SLUGS) {
    assert.ok(text.includes(`https://smarter.poker/learn/${slug}`), `llms.txt is missing /learn/${slug}`);
  }
});
