/**
 * LAW: every satellite seat number Smarter.Poker publishes is exact
 * Malmuth-Harville ICM from src/lib/poker/satelliteIcm.mjs.
 *
 * Why this exists: until 2026-12-17 the calculator page, its Markdown twin,
 * the share card, the MCP tool and the stream command each carried a
 * different hand-tuned formula, and the page printed a typed-in reference
 * table. A tournament-site owner tested the page against exact ICM and found a
 * 30,000-chip stack shown at "15% to 28%" where the model gives about 57%.
 * See docs/changelog/2026-12-17-satellite-seat-math-is-exact-icm.md.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  SATELLITE_ICM_MAX_EXPLICIT_STACKS,
  formatBubbleFactor,
  parseStackList,
  premiumRuling,
  satelliteReferenceLadder,
  seatProbabilities,
  seatProbabilitiesByGroup,
  solveSatelliteSpot,
} from '../src/lib/poker/satelliteIcm.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

/** Independent reference: walk every finishing order of the Harville model. */
function bruteForce(stacks, seats) {
  const out = new Array(stacks.length).fill(0);
  const walk = (remaining, prob, depth) => {
    if (depth === seats) return;
    const chips = remaining.reduce((sum, i) => sum + stacks[i], 0);
    for (const i of remaining) {
      const p = (prob * stacks[i]) / chips;
      out[i] += p;
      walk(remaining.filter((x) => x !== i), p, depth + 1);
    }
  };
  walk([...stacks.keys()], 1, 0);
  return out;
}

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('matches a brute-force walk of every finishing order', () => {
  const tables = [
    [[220000, 150000, 110000, 80000, 50000, 30000], 5],
    [[5000, 5000, 5000, 5000], 2],
    [[90000, 10000, 40000, 25000, 61000, 3000, 77000], 3],
    [[1, 1000000, 500], 1],
  ];
  for (const [stacks, seats] of tables) {
    const exact = seatProbabilities(stacks, seats);
    const reference = bruteForce(stacks, seats);
    exact.forEach((p, i) => close(p, reference[i]));
    close(exact.reduce((a, b) => a + b, 0), seats, 1e-9);
  }
});

test('the reported table: reproduces the independent exact-ICM figures that exposed the old numbers', () => {
  // Five seats, six left. The site owner's own exact-ICM run gave the 100k
  // stack 93.5% to win a seat, the 30k stack 56.9% (the old table said 15% to
  // 28%), and 75.9% required equity for the 100k stack to call the 60k shove.
  const stacks = [220000, 150000, 100000, 60000, 40000, 30000];
  const p = seatProbabilities(stacks, 5);
  assert.equal((p[2] * 100).toFixed(1), '93.5');
  assert.equal((p[5] * 100).toFixed(1), '56.9');
  const call = solveSatelliteSpot({ seats: 5, stacks, heroIndex: 2, villainIndex: 3 });
  assert.equal(call.requiredEquityPct.toFixed(1), '75.9');
});

test('equal stacks split the seats equally and grouping changes nothing', () => {
  seatProbabilities([7000, 7000, 7000, 7000, 7000], 2).forEach((p) => close(p, 0.4));
  const grouped = seatProbabilitiesByGroup([{ stack: 105000, count: 1 }, { stack: 50000, count: 7 }], 5);
  const listed = seatProbabilities([105000, ...Array(7).fill(50000)], 5);
  close(grouped[0], listed[0]);
  close(grouped[1], listed[1]);
});

test('edges: everyone seated, busted players, one seat is plain chip share', () => {
  assert.deepEqual(seatProbabilities([100, 200], 2), [1, 1]);
  assert.deepEqual(seatProbabilities([100, 0, 200], 2), [1, 0, 1]);
  const one = seatProbabilities([300, 100, 600], 1);
  close(one[0], 0.3);
  close(one[2], 0.6);
});

test('more chips never lowers seat probability', () => {
  let last = 0;
  for (let hero = 5000; hero <= 400000; hero += 5000) {
    const p = solveSatelliteSpot({ seats: 10, playersRemaining: 12, totalChips: 1000000, heroStack: hero }).seatProbability;
    assert.ok(p >= last - 1e-12, `dropped at ${hero}`);
    last = p;
  }
});

test('calling equity and bubble factor are derived from the three outcomes', () => {
  const s = solveSatelliteSpot({ seats: 10, playersRemaining: 12, totalChips: 1000000, heroStack: 105000, seatValue: 1500 });
  const fold = s.seatProbability;
  const win = s.seatProbabilityIfCallWins;
  const lose = s.seatProbabilityIfCallLoses;
  assert.ok(lose < fold && fold < win);
  close(s.requiredEquity, (fold - lose) / (win - lose));
  close(s.bubbleFactor, (fold - lose) / (win - fold));
  close(s.requiredEquity, s.bubbleFactor / (s.bubbleFactor + 1));
  assert.equal(s.seatEquityDollars, Math.round(fold * 1500));
  assert.equal(s.basis, 'equal-opponents');
});

test('a covering all-in that busts the hero leaves zero when lost', () => {
  const s = solveSatelliteSpot({ seats: 5, stacks: [110000, 220000, 150000, 80000, 50000, 30000], heroIndex: 0 });
  assert.equal(s.basis, 'every-stack');
  assert.equal(s.villainStack, 220000);
  assert.equal(s.seatProbabilityIfCallLoses, 0);
  assert.ok(s.requiredEquityPct > 85);
  assert.match(premiumRuling(s), /Fold Everything/);
});

test('when winning adds nothing, no call is profitable and nothing divides by zero', () => {
  const s = solveSatelliteSpot({ seats: 3, stacks: [500, 400, 300], heroIndex: 0 });
  assert.equal(s.seatProbability, 1);
  assert.equal(s.callCanProfit, false);
  assert.equal(s.requiredEquityPct, 100);
  assert.equal(formatBubbleFactor(s.bubbleFactor), null);
  assert.match(premiumRuling(s), /Fold Every Hand/);
});

test('stack lists parse the ways people type them and are capped', () => {
  assert.deepEqual(parseStackList('220k, 150000 90,000 30k; 1.5m'), [220000, 150000, 90000, 30000, 1500000]);
  assert.deepEqual(parseStackList(''), []);
  assert.throws(() => seatProbabilities(new Array(SATELLITE_ICM_MAX_EXPLICIT_STACKS + 1).fill(1000), 3), RangeError);
});

test('large fields with equal opponents solve instantly', () => {
  const started = Date.now();
  const s = solveSatelliteSpot({ seats: 500, playersRemaining: 520, totalChips: 5200000, heroStack: 9000 });
  assert.ok(s.seatProbability > 0 && s.seatProbability < 1);
  assert.ok(Date.now() - started < 500);
});

test('the reference ladder is computed from the same solver', () => {
  const ladder = satelliteReferenceLadder({ seats: 10, playersRemaining: 12, totalChips: 1000000 });
  assert.equal(ladder.length, 5);
  for (const row of ladder) {
    const direct = solveSatelliteSpot({ seats: 10, playersRemaining: 12, totalChips: 1000000, heroStack: row.heroStack });
    close(row.seatProbability, direct.seatProbability);
  }
});

// ---- wiring: every surface uses the module and none carries its own formula ----

const SURFACES = [
  'pages/tools/satellite-calculator.js',
  'src/lib/seo/markdownIngestion.mjs',
  'src/lib/seo/solvedSpotEngine.js',
  'src/lib/mcp/mcpServer.mjs',
  'pages/api/stream/cmd.js',
];

test('all five surfaces import the shared module', () => {
  for (const file of SURFACES) {
    assert.match(read(file), /satelliteIcm\.mjs/, `${file} must use src/lib/poker/satelliteIcm.mjs`);
  }
});

test('the retired hand-tuned formulas and typed-in tables stay gone', () => {
  const retired = [
    /Math\.pow\(Math\.min\(1\.3, targetRatio\), 0\.78\)/, // page seat lock
    /proximityBonus/,
    /SATELLITE_BENCHMARK_TABLE/,
    /targetSeatStack \* 1\.15\)\) \* 100/, // markdown lock
    /avgSeatStack \* 0\.88/, // share card
    /seatLockRatio/, // mcp
    /2\.4 \* \(seats \/ remaining\)/, // stream command
    /98\.5% To 99\.9% Locked/,
    /15\.0% To 28\.0% Locked/,
    /92\.0% - 97\.5% Locked/,
  ];
  for (const file of SURFACES) {
    const src = read(file);
    for (const pattern of retired) assert.doesNotMatch(src, pattern, `${file} still contains ${pattern}`);
  }
});

test('the surfaces agree with each other on one spot', async () => {
  const { renderSatelliteCalculatorMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  const spot = solveSatelliteSpot({ seats: 10, playersRemaining: 12, totalChips: 1000000, heroStack: 90000 });
  const md = renderSatelliteCalculatorMarkdown({ totalPlayers: 100, startingStack: 10000, seatsAwarded: 10, playersRemaining: 12, heroStack: 90000 });
  assert.ok(md.includes(`${spot.seatProbabilityPct.toFixed(1)}% Of The Time`), 'markdown seat probability');
  assert.ok(md.includes(`${spot.requiredEquityPct.toFixed(1)}% Equity`), 'markdown required equity');
  assert.match(md, /Malmuth-Harville ICM, Enumerated Exactly/);

  const exactMd = renderSatelliteCalculatorMarkdown({ seatsAwarded: 5, heroStack: 30000, stacks: '220000-150000-110000-80000-50000' });
  const exact = solveSatelliteSpot({ seats: 5, stacks: [30000, 220000, 150000, 110000, 80000, 50000], heroIndex: 0 });
  assert.ok(exactMd.includes(`${exact.seatProbabilityPct.toFixed(1)}% Of The Time`));
  assert.match(exactMd, /Exact For This Table/);
});
