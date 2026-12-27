/**
 * PLO equity figures are computed, and stay equal to what was computed
 * (2026-12-23).
 *
 * What broke: /tools/plo-matchups said its figures were verified, but six of
 * nine preflop ones were off by up to 0.3 points (AAJJ against KKQQ said 61.4%;
 * every possible board gives 61.06%). They came from a 150,000-deal sample that
 * was not in the repo, printed to one more digit than such a sample supports.
 *
 * Now scripts/research/plo-starting-hands/simulate.c counts every board for
 * those pages and deals the tables of /research/plo5-plo6-starting-hand-equity.
 * Its deals are re-scored with the site engine before the data is written, and
 * this test repeats a sample of both with the site engine alone.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calculateEquity, cardFromId, fullDeck } from '../src/lib/poker/pokerOddsEngine.js';
import { PLO_MATCHUP_SPOTS } from '../src/content/tools/ploMatchupSpots.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const load = () => JSON.parse(read('src/content/research/ploStartingHands.json'));
const choose = (n, k) => (k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k);

/** `simulate <cards> exact <ids>`: the hero's equity over every possible board. */
const EXACT = {
  'aakk-ds-vs-jt98-ds': 61.5507,
  'aajj-ds-vs-kkqq-ds': 61.0596,
  'aa98-ds-vs-kqj10-ds': 60.8352,
  'kkqq-ds-vs-jt98-ds': 62.188,
  'top-plo4-starting-hands': 61.6321,
  'plo4-double-suited-rundowns': 49.9615,
  'plo5-double-suited-aces': 53.3187,
  'plo5-five-card-rundowns': 50.3611,
  'plo4-vs-plo5-equity-run-closer': 57.8937,
};

test('every preflop matchup page prints the full count, everywhere it names the figure', () => {
  for (const [slug, equity] of Object.entries(EXACT)) {
    const spot = PLO_MATCHUP_SPOTS.find((s) => s.slug === slug);
    assert.equal(spot.heroEquityPct.toFixed(1), equity.toFixed(1), slug);
    assert.equal((spot.heroEquityPct + spot.villainEquityPct + spot.tiePct).toFixed(1), '100.0', slug);
    assert.ok(spot.equitySummary.includes(`${equity.toFixed(1)}%`), slug);
  }
  const preflop = PLO_MATCHUP_SPOTS.filter((s) => /^plo[456]$/.test(s.variant) && !s.boardCards?.length && s.villainCards?.length);
  assert.deepEqual(preflop.map((s) => s.slug).filter((slug) => !EXACT[slug]), [], 'a new preflop page needs its full count here');
});

test('hand counts are the exact number of hands, and shares add up', () => {
  for (const g of Object.values(load().games)) {
    assert.equal(g.startingHands, Math.round(choose(52, g.holeCards)));
    assert.equal(g.classes.reduce((sum, c) => sum + c.hands, 0), g.startingHands);
    assert.ok(Math.abs(g.classes.reduce((sum, c) => sum + c.share, 0) - 100) < 0.05);
    assert.equal(g.classes.reduce((sum, c) => sum + c.deals, 0), g.deals);
  }
});

test('all hands together win their even share, inside the stated margin', () => {
  for (const { overall } of Object.values(load().games)) {
    assert.ok(Math.abs(overall.headsUp - 50) <= overall.headsUpError * 1.5, `${overall.headsUp}`);
    assert.ok(Math.abs(overall.fourWay - 25) <= overall.fourWayError * 1.5, `${overall.fourWay}`);
  }
});

test('the site engine alone reproduces rows of the table', () => {
  let seed = 11;
  const random = () => { // a plain LCG: the test needs repeatable, not elegant
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const deals = 2500;
  for (const [game, pair, suits] of [['plo5', 12, 2], ['plo5', 0, 1], ['plo6', 12, 3]]) {
    const g = load().games[game];
    const row = g.classes.find((c) => c.pair === pair && c.suits === suits);
    let won = 0;
    for (let i = 0; i < deals;) {
      const deck = fullDeck().map((c) => c.id);
      const draw = (n) => Array.from({ length: n }, () => cardFromId(deck.splice(Math.floor(random() * deck.length), 1)[0]));
      // Start from a random pair of the rank, then keep only hands of the class.
      const four = deck.filter((id) => Math.floor(id / 4) === pair);
      const [a] = four.splice(Math.floor(random() * 4), 1);
      const b = four[Math.floor(random() * 3)];
      for (const id of [a, b]) deck.splice(deck.indexOf(id), 1);
      const hand = [cardFromId(a), cardFromId(b), ...draw(g.holeCards - 2)];
      const ranks = hand.map((c) => c.value - 2);
      const count = (r) => ranks.filter((x) => x === r).length;
      const highest = Math.max(...ranks.filter((r) => count(r) > 1));
      const suited = ['spades', 'hearts', 'diamonds', 'clubs'].filter((s) => hand.filter((c) => c.suit === s).length > 1).length;
      // Three of the rank can be reached from three pairs, so count it a third as often.
      if (highest !== pair || suited !== suits || random() > 1 / choose(count(pair), 2)) continue;
      won += calculateEquity({ game, hands: [hand, draw(g.holeCards)], board: draw(5) })[0].equity / 100;
      i += 1;
    }
    const measured = (won / deals) * 100;
    assert.ok(Math.abs(measured - row.headsUp) < 4, `${game} ${pair}/${suits}: engine ${measured.toFixed(1)}, table ${row.headsUp}`); // four standard errors
  }
});

test('the CSV and the page print the data file, and the page offers it as a dataset', async () => {
  const lib = await import('../src/lib/research/ploStartingHands.mjs');
  const data = load();
  assert.equal(read(`public${lib.PLO_HANDS_CSV}`), lib.toCsv(data));
  const page = read(`pages${lib.PLO_HANDS_PATH}.js`);
  for (const needle of ["'@type': 'Dataset'", "'@type': 'DataDownload'", 'ploHandMethod(data)', 'ploHandFindings(data)']) assert.ok(page.includes(needle), needle);
  assert.doesNotMatch(page, /\d+\.\d+%/, 'no figure is typed into the page');
  assert.match(lib.renderPloHandsMarkdown(data), /## Method/);
  assert.ok(read('src/lib/seo/sitemapBuilders.mjs').includes('path: PLO_HANDS_PATH'));
  assert.ok(read('next.config.js').includes(`source: '${lib.PLO_HANDS_PATH}.md'`));
});

test('what the page claims about the best run and the second suit is what the table says', async () => {
  const { ploHandFindings, ploHandFaqs } = await import('../src/lib/research/ploStartingHands.mjs');
  const { plo5 } = load().games;
  const top = plo5.classes.reduce((a, b) => (b.headsUp > a.headsUp ? b : a));
  assert.deepEqual([top.pair, top.suits], [12, 2], 'double-suited aces are the best PLO5 group');
  assert.ok(plo5.classes.find((c) => c.pair === 0 && c.suits === 1).headsUp < 50, 'twos with one suit lose heads-up');
  assert.ok(ploHandFindings(load()).every((line) => !line.includes('NaN')));
  assert.equal(ploHandFaqs(load()).length, 4);
});
