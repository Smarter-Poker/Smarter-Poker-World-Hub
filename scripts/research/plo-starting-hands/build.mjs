#!/usr/bin/env node
/**
 * Builds the PLO5 / PLO6 starting-hand equity tables.
 *
 *   node scripts/research/plo-starting-hands/build.mjs
 *
 * Needs a C compiler. simulate.c does the dealing because the tables take
 * hundreds of millions of deals. Before anything is written, a separate run of
 * its deals is re-scored one by one with the calculator's own engine
 * (src/lib/poker/pokerOddsEngine.js), and one disagreement stops the build.
 * Seeds and deal counts are fixed, so a rerun writes the same files byte for byte.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { calculateEquity, cardFromId } from '../../../src/lib/poker/pokerOddsEngine.js';
import { toCsv } from '../../../src/lib/research/ploStartingHands.mjs';

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '../../..');
const DEALS = 200_000_000;
const RUN_DEALS = 20_000_000;
const CHECKED = 20_000;
const SEED = 20261223;

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'plo-'));
const bin = path.join(work, 'simulate');
execFileSync('cc', ['-O3', '-ffp-contract=off', '-o', bin, path.join(HERE, 'simulate.c')]);
const run = (...args) => execFileSync(bin, args.map(String), { maxBuffer: 1 << 28 })
  .toString().trim().split('\n').map((line) => JSON.parse(line));

function checkAgainstSiteEngine(cards) {
  const game = `plo${cards}`;
  run(cards, CHECKED, 7, 'verify').forEach((deal, i) => {
    const seat = (p) => deal.cards.slice(p * cards, (p + 1) * cards).map(cardFromId);
    const board = deal.cards.slice(cards * 4).map(cardFromId);
    const share = (seats) => calculateEquity({ game, hands: seats.map(seat), board })[0].equity / 100;
    const [hu, four] = [share([0, 1]), share([0, 1, 2, 3])];
    if (Math.abs(hu - deal.hu) > 1e-9 || Math.abs(four - deal.four) > 1e-9) {
      throw new Error(`${game} deal ${i}: simulate.c says ${deal.hu}/${deal.four}, the site engine says ${hu}/${four}`);
    }
  });
  console.log(`${game}: ${CHECKED} deals agree with the site engine`);
}

const pct = (x) => Number((x * 100).toFixed(2));
/** 95% margin of error, in points, rounded up so it is never understated. */
const margin = (n, sum, squares) => Math.max(0.01, Math.ceil(196 * Math.sqrt((squares / n - (sum / n) ** 2) / n) * 100) / 100);
const measured = (c) => ({
  deals: c.n,
  headsUp: pct(c.hu / c.n), headsUpError: margin(c.n, c.hu, c.hu2),
  fourWay: pct(c.four / c.n), fourWayError: margin(c.n, c.four, c.four2),
});

const games = {};
for (const cards of [5, 6]) {
  checkAgainstSiteEngine(cards);
  const counts = run(cards, 'count');
  const total = counts.reduce((sum, c) => sum + c.hands, 0);
  const cells = run(cards, DEALS, SEED);
  const all = cells.reduce((a, c) => ({ n: a.n + c.n, hu: a.hu + c.hu, hu2: a.hu2 + c.hu2, four: a.four + c.four, four2: a.four2 + c.four2 }));
  games[`plo${cards}`] = {
    holeCards: cards,
    startingHands: total,
    deals: DEALS,
    straightDeals: RUN_DEALS,
    overall: measured(all),
    classes: counts.map(({ pair, suits, hands }) => ({
      pair, suits, hands, share: Number(((hands / total) * 100).toFixed(3)),
      ...measured(cells.find((c) => c.pair === pair && c.suits === suits)),
    })),
    straights: Array.from({ length: 14 - cards + 1 }, (_, i) => 12 - i)
      .map((high) => ({ high, ...measured(run(cards, RUN_DEALS, SEED + 1 + high, high)[0]) })),
  };
  console.log(`plo${cards}: done`);
}

const data = { seed: SEED, checkedDeals: CHECKED, games };
fs.writeFileSync(path.join(ROOT, 'src/content/research/ploStartingHands.json'), `${JSON.stringify(data, null, 1)}\n`);
fs.writeFileSync(path.join(ROOT, 'public/data/plo5-plo6-starting-hand-equity.csv'), toCsv(data));
fs.rmSync(work, { recursive: true });
