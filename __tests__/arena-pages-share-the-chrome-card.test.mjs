/**
 * Poker Arena's own pages share the forged-chrome card (2026-12-31).
 * They kept one static September picture while tables, tournaments and
 * Lightning links had moved to the dynamic card.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ARENA_PAGE_CARDS, arenaPageCard, fitOgFactValue, fitOgSubtitle, fitOgTitle, promoMultiple,
} from '../src/lib/sharedOgTypography.js';

const route = fs.readFileSync(path.join(process.cwd(), 'pages/api/og/club-game.js'), 'utf8');

test('every public arena page has a card whose words fit without being cut', () => {
  assert.deepEqual(Object.keys(ARENA_PAGE_CARDS).sort(), [
    'fair-gaming', 'help', 'home', 'legal', 'privacy', 'promo-chips', 'promotions', 'tos',
  ]);
  for (const key of Object.keys(ARENA_PAGE_CARDS)) {
    const card = arenaPageCard(key, { fees: '4', wins: '2' });
    assert.equal(fitOgTitle(card.title).text, card.title);
    assert.equal(fitOgSubtitle(card.subtitle).text, card.subtitle);
    assert.equal(card.facts.length, 3, key);
    for (const f of card.facts) assert.equal(fitOgFactValue(f.value).singleLine, true, f.value);
    assert.ok(card.badge && card.cta);
  }
});

test('the promo card prints the multiples it is given, and only whole numbers from 1 to 99', () => {
  const values = (o) => arenaPageCard('promo-chips', o).facts.map((f) => f.value);
  assert.deepEqual(values({ fees: '4', wins: '2' }), ['Play Right Away', '4x In Fees', '2x In Fees']);
  assert.deepEqual(values({}), ['Play Right Away', 'Pay Fees', 'Pay Fees']);
  for (const bad of ['0', '-4', '4.5', '100', '4x', '<b>', '', null]) assert.equal(promoMultiple(bad), null);
});

test('an unknown page is the Poker Arena card, never an error or the words in the address', () => {
  for (const key of ['nope', '', null, '__proto__', 'constructor']) {
    assert.equal(arenaPageCard(key), ARENA_PAGE_CARDS.home);
  }
});

test('the route draws the approved chassis and takes no words from the address', () => {
  assert.match(route, /runtime:\s*'edge'/);
  assert.match(route, /club-arena-invite-bg\.jpg/);
  // Text boxes tall enough for the tails of p, y and J.
  for (const file of ['club-game', 'club-tournament']) {
    const card = fs.readFileSync(path.join(process.cwd(), `pages/api/og/${file}.js`), 'utf8');
    for (const [, h] of card.matchAll(/lineHeight: (?:singleLine \? )?([\d.]+)/g)) assert.ok(Number(h) >= 1.3, `${file} ${h}`);
  }
  assert.deepEqual(
    [...route.matchAll(/searchParams\.get\('([^']+)'\)/g)].map((m) => m[1]).sort(),
    ['fees', 'id', 'kind', 'page', 'wins']
  );
  assert.doesNotMatch(route, /[\u2013\u2014]/);
});
