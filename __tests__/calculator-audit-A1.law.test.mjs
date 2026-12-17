/**
 * LAW (calculator audit A1): /tools/late-reg-calculator and
 * /tools/payout-calculator each have ONE source of truth, and nothing either
 * tool shows is an invented number under an exact-sounding label.
 *
 * Why this exists: until 2026-12-17
 *  - the late-registration page presented `pow(fieldRemaining, -0.235)` as
 *    "Malmuth-Harville ICM", and four twin surfaces carried four other
 *    formulas (a linear 0.24 term, a 0.24 power, and a constant 1.139). For
 *    400 entries with half left the page showed +17.7%; exact ICM gives +3.3%.
 *  - the payout page labelled a house power curve "Official TDA Standard",
 *    showed `1 + minCash / pool * 2.4` as a "Money Bubble ICM Factor", paid
 *    out more than the prize pool ($205 from a $200 pool) and three surfaces
 *    computed three different pools for one link.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { heroFinishDistribution, heroIcmEquity } from '../src/lib/poker/heroFinishIcm.mjs';
import {
  PAYOUT_CURVE_NAME,
  PAYOUT_STRUCTURE_PRESETS,
  allocateLargestRemainder,
  buildPayoutStructure,
  moneyBubbleFactor,
  payoutFieldBenchmarks,
  resolvePayoutPreset,
  tournamentPrizePool,
} from '../src/lib/poker/tools/payout-calculator.mjs';
import {
  LATE_REG_DEFAULTS,
  lateRegReferenceLadder,
  solveLateRegSpot,
} from '../src/lib/poker/tools/late-reg-calculator.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ''} expected ${expected}, got ${actual}`);

/**
 * Independent reference: walk every finishing order of the Malmuth-Harville
 * model player by player (no grouping, no dynamic programme) and record where
 * player 0 lands.
 */
function bruteForceHeroDistribution(stacks, places) {
  const out = new Array(places).fill(0);
  const walk = (remaining, prob, depth) => {
    if (depth === places || remaining.length === 0) return;
    const chips = remaining.reduce((sum, i) => sum + stacks[i], 0);
    for (const i of remaining) {
      const p = (prob * stacks[i]) / chips;
      if (i === 0) out[depth] += p;
      else walk(remaining.filter((j) => j !== i), p, depth + 1);
    }
  };
  walk(stacks.map((_, i) => i), 1, 0);
  return out;
}

// ───────────────────────────── shared ICM helper ─────────────────────────────

test('hero finishing distribution matches a brute-force walk of every finishing order', () => {
  const tables = [
    { stacks: [1, 2, 2, 2, 2], places: 5 },
    { stacks: [3, 1, 1, 4, 4, 2], places: 4 },
    { stacks: [1, 6, 4, 3, 2.5, 2, 1.5], places: 3 },
    { stacks: [5, 5], places: 2 },
    { stacks: [2, 7, 7, 7, 1, 1, 3], places: 7 },
  ];
  for (const { stacks, places } of tables) {
    const ref = bruteForceHeroDistribution(stacks, places);
    const plain = heroFinishDistribution({ heroStack: stacks[0], opponents: stacks.slice(1), places });
    // The same table with equal opponent stacks merged into groups.
    const counts = new Map();
    for (const s of stacks.slice(1)) counts.set(s, (counts.get(s) || 0) + 1);
    const grouped = heroFinishDistribution({
      heroStack: stacks[0],
      opponents: [...counts].map(([stack, count]) => ({ stack, count })),
      places,
    });
    for (let k = 0; k < places; k += 1) {
      close(plain[k], ref[k], 1e-12, `plain ${stacks.join('/')} place ${k + 1}:`);
      close(grouped[k], ref[k], 1e-12, `grouped ${stacks.join('/')} place ${k + 1}:`);
    }
  }
});

test('hero finishing distribution is a probability distribution and scale invariant', () => {
  const full = heroFinishDistribution({ heroStack: 1, opponents: [{ stack: 2.5, count: 39 }], places: 40 });
  close(full.reduce((a, b) => a + b, 0), 1, 1e-12, 'all 40 places sum:');
  const scaled = heroFinishDistribution({ heroStack: 20000, opponents: [{ stack: 50000, count: 39 }], places: 40 });
  full.forEach((p, k) => close(scaled[k], p, 1e-12, `scaled place ${k + 1}:`));
  // Closed form for first place: chip share.
  close(full[0], 1 / (1 + 2.5 * 39), 1e-15, 'first place is chip share:');
  assert.deepEqual(heroFinishDistribution({ heroStack: 0, opponents: [1, 1], places: 2 }), [0, 0]);
});

// ───────────────────────────── late-reg-calculator ─────────────────────────────

test('late-reg: the audit example is exact Malmuth-Harville, not a power curve', () => {
  // 24 entries at $100 with 10% fee ($90 net), top 3 paid 50/30/20 of $2,160,
  // half the field left: hero holds 1 starting stack, 11 opponents share 23.
  const payouts = [1080, 648, 432];
  const spot = solveLateRegSpot({ buyIn: 100, rakePct: 10, entries: 24, remPct: 50, payouts });
  assert.equal(spot.playersRemaining, 12);
  assert.equal(spot.prizePool, 2160);
  close(spot.opponentStackStarts, 23 / 11, 1e-12, 'opponent stack:');

  // Independent closed form re-derived here: with equal opponents, the hero is
  // k-th when k-1 opponents are drawn first, then the hero.
  const a = 23 / 11;
  let alive = 1;
  let expected = 0;
  for (let k = 0; k < 3; k += 1) {
    const chips = 1 + (11 - k) * a;
    expected += alive * (1 / chips) * payouts[k];
    alive *= ((11 - k) * a) / chips;
  }
  close(spot.icmEntryValue, expected, 1e-9, 'closed form:');
  // And the full brute force over all 12 individual players.
  const brute = bruteForceHeroDistribution([1, ...new Array(11).fill(a)], 3);
  close(spot.icmEntryValue, brute[0] * 1080 + brute[1] * 648 + brute[2] * 432, 1e-9, 'brute force:');

  // Audit report: exact value $93.28 = 1.036x. The page printed 1.177x.
  assert.equal(spot.icmEntryValue.toFixed(2), '93.28');
  assert.equal(spot.icmMultiplier.toFixed(3), '1.036');
  const retiredPowerCurve = Math.pow(0.5, -0.235);
  assert.equal(retiredPowerCurve.toFixed(3), '1.177');
  assert.ok(Math.abs(spot.icmMultiplier - retiredPowerCurve) > 0.1, 'the retired curve was not ICM');
});

test('late-reg: payout ladder matters (winner-take-all gives no boost) and uneven stacks are priced by the helper', () => {
  const wta = solveLateRegSpot({ buyIn: 100, rakePct: 10, entries: 24, remPct: 50, payouts: [2160] });
  close(wta.icmMultiplier, 1, 1e-12, 'winner-take-all multiplier:');
  assert.equal(solveLateRegSpot({ payout: 'wta-hu' }).icmMultiplier.toFixed(6), '1.000000');

  // Audit report, uneven opponents: $98.19.
  const uneven = heroIcmEquity({
    heroStack: 1,
    opponents: [6, 4, 3, 2.5, 2, 1.5, 1.2, 1, 0.8, 0.5, 0.5],
    payouts: [1080, 648, 432],
  });
  assert.equal(uneven.toFixed(2), '98.19');
});

test('late-reg: default page spot, field and payout structure all enter the math', () => {
  const spot = solveLateRegSpot(LATE_REG_DEFAULTS);
  // $500, 10% fee, 400 entries, 200 left, top-15 curve: prize pool 400 x 450.
  assert.equal(spot.prizePool, 180000);
  assert.equal(spot.playersRemaining, 200);
  assert.equal(spot.placesPaid, 60);
  assert.equal(spot.level1StackValue, 450);
  // Before: 450 x 0.5^-0.235 = $529.61 (+17.7%). Exact ICM: $464.76 (+3.3%).
  assert.equal((450 * Math.pow(0.5, -0.235)).toFixed(2), '529.61');
  assert.equal(spot.icmEntryValue.toFixed(2), '464.76');
  assert.equal(spot.freeIcmPct.toFixed(1), '3.3');

  // The ladder used is the payout calculator's ladder for that field.
  const ladder = buildPayoutStructure({ entries: 400, rebuys: 0, buyIn: 500, fee: 50, added: 0, preset: 'top-15' }).payouts;
  close(
    spot.icmEntryValue,
    heroIcmEquity({ heroStack: 1, opponents: [{ stack: 399 / 199, count: 199 }], payouts: ladder }),
    1e-9,
    'ladder from payout module:'
  );

  // Everyone still in: equal stacks, no boost, whatever the ladder.
  close(solveLateRegSpot({ ...LATE_REG_DEFAULTS, remPct: 100 }).icmMultiplier, 1, 1e-9, 'full field:');
  // Inputs that used to be ignored now change the answer.
  assert.notEqual(solveLateRegSpot({ ...LATE_REG_DEFAULTS, entries: 40 }).icmMultiplier.toFixed(4), spot.icmMultiplier.toFixed(4));
  assert.notEqual(solveLateRegSpot({ ...LATE_REG_DEFAULTS, payout: 'top-20-flat' }).icmMultiplier.toFixed(4), spot.icmMultiplier.toFixed(4));
  // Fewer survivors, more value; the reference ladder is computed, in order.
  const values = lateRegReferenceLadder(LATE_REG_DEFAULTS).map((r) => r.icmEntryValue);
  for (let i = 1; i < values.length; i += 1) assert.ok(values[i] > values[i - 1]);
});

test('late-reg: zero is a value and the projection uses the stated rule', () => {
  const noFee = solveLateRegSpot({ ...LATE_REG_DEFAULTS, rakePct: 0, roiPct: 0, keepPct: 0 });
  assert.equal(noFee.rakePct, 0);
  assert.equal(noFee.roiPct, 0);
  assert.equal(noFee.keepPct, 0);
  assert.equal(noFee.level1StackValue, 500);
  assert.equal(noFee.feeRecoveredPct, null);
  // Stated rule: late EV = ICM value + kept share of (buy-in x (1 + ROI) - Level 1 stack value) - buy-in.
  const s = solveLateRegSpot({ ...LATE_REG_DEFAULTS, roiPct: 18, keepPct: 50 });
  close(s.level1NetEv, 90, 1e-9, 'level 1 EV = 500 x 18%:');
  close(s.lateRegNetEv, s.icmEntryValue + 0.5 * (500 * 1.18 - 450) - 500, 1e-9, 'late EV:');
  // Keeping the whole edge with the whole field left is the Level 1 entry.
  close(solveLateRegSpot({ ...LATE_REG_DEFAULTS, remPct: 100, keepPct: 100 }).lateRegNetEv, 90, 1e-9, 'identity:');
  // Break-even edge = (buy-in - stack value) / stack value: 50 / 450 at Level 1.
  close(s.breakEvenEdgeLevel1Pct, (50 / 450) * 100, 1e-9, 'level 1 edge:');
});

test('late-reg: every twin surface imports the module and returns its number', async () => {
  for (const file of [
    'pages/tools/late-reg-calculator.js',
    'src/lib/seo/markdownIngestion.mjs',
    'src/lib/seo/solvedSpotEngine.js',
    'src/lib/mcp/mcpServer.mjs',
    'pages/api/stream/cmd.js',
    'pages/api/hub-tool-markdown.js',
  ]) {
    assert.match(read(file), /poker\/tools\/late-reg-calculator\.mjs'/, `${file} must import the late-reg module`);
  }
  // Retired formulas are gone.
  const page = read('pages/tools/late-reg-calculator.js');
  assert.ok(!page.includes('-0.235'), 'power curve removed from the page');
  assert.ok(!page.includes('depthEdgeRetention'), 'hidden skill-retention curve removed');
  assert.ok(!page.includes('LATE_REG_BENCHMARK_TABLE'), 'typed-in table removed');
  assert.ok(!/Number\([^)]*\)\s*\|\|/.test(page), 'no Number(x) || default on the page');
  assert.ok(page.includes('LATE_REG_MODEL_LINE'), 'model line shown on the page');
  assert.ok(!read('pages/tools/index.js').includes('^(-0.235)'), 'published formula removed from the tools index');
  assert.ok(!read('src/lib/seo/solvedSpotEngine.js').includes('((100 - rem) / 100) * 0.24'));
  assert.ok(!read('src/lib/mcp/mcpServer.mjs').includes('Math.pow(remainingFieldRatio, 0.24)'));
  assert.ok(!read('pages/api/stream/cmd.js').includes('netPool * 1.139'));
  assert.ok(!read('pages/api/hub-tool-markdown.js').includes('0.9 * 1.139'));
  // The page writes back every input it restores.
  for (const key of ['buyin', 'rake', 'entries', 'rem', 'bb', 'roi', 'keep', 'payout']) {
    assert.ok(new RegExp(`q\\.${key} !== undefined`).test(page), `page restores ${key}`);
    assert.ok(new RegExp(`\\n    ${key}: `).test(page), `page writes ${key}`);
  }

  // One link, one number, on every surface: $1,000, 10% fee, 25% of 400 left.
  const expected = solveLateRegSpot({ buyIn: 1000, rakePct: 10, entries: 400, remPct: 25, bb: 20 });
  assert.equal(expected.icmEntryValue.toFixed(2), '1013.32');
  const query = { buyin: '1000', rake: '10', entries: '400', rem: '25', bb: '20' };

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const card = computeValidatedSolvedSpot('late-reg-calculator', query);
  assert.equal(card.hasValidatedSpot, true);
  assert.ok(card.statValue.includes('$1013.32'), card.statValue);
  assert.ok(card.summaryText.includes('Equal Opponent Stacks'));

  const { renderHubToolMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  const md = renderHubToolMarkdown('/tools/late-reg-calculator', query);
  assert.ok(md.includes('**$1,013.32**'), 'markdown shows the module value');
  assert.ok(md.includes('Equal Stack') || md.includes('Equal Opponent Stacks'), 'markdown states the assumption');
  assert.ok(!md.includes('+5% To +14%'), 'typed-in range removed from the markdown summary');

  const { renderLateRegCalculatorMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  assert.ok(renderLateRegCalculatorMarkdown({ buyIn: 1000, remPct: 25, bb: 20 }).includes('$1,013.32'));

  const { executeMcpTool } = await import('../src/lib/mcp/mcpServer.mjs');
  const mcp = JSON.parse(
    (await executeMcpTool('calculate_late_reg_icm_ev', { buy_in_dollars: 1000, field_eliminated_percent: 75, late_entry_stack_bb: 20 })).content[0].text
  );
  assert.equal(mcp.late_reg_instant_icm_equity_dollars, 1013.32);
  assert.equal(mcp.method, 'exact_malmuth_harville_icm_equal_opponent_stacks');
  // Explicit ladder through MCP reproduces the audit example.
  const mcpAudit = JSON.parse(
    (await executeMcpTool('calculate_late_reg_icm_ev', {
      buy_in_dollars: 100, rake_percent: 10, total_entries: 24, field_eliminated_percent: 50, payouts: [1080, 648, 432],
    })).content[0].text
  );
  assert.equal(mcpAudit.late_reg_instant_icm_equity_dollars, 93.28);

  const { evaluateStreamCommand } = await import('../pages/api/stream/cmd.js');
  const reply = evaluateStreamCommand({ cmd: 'latereg', q: '1000 20 75' }).text;
  assert.ok(reply.includes('$1,013'), reply);
  assert.ok(reply.includes('Equal Opponent Stacks Assumed'), 'stream reply states the assumption');
  // Default "!latereg 1000 20" keeps its 42%-out table: 232 of 400 left.
  const byDefault = solveLateRegSpot({ buyIn: 1000, bb: 20, remPct: 58 });
  assert.ok(evaluateStreamCommand({ cmd: 'latereg', q: '1000 20' }).text.includes(`$${Math.round(byDefault.icmEntryValue).toLocaleString()}`));
});

// ───────────────────────────── payout-calculator ─────────────────────────────

test('payout: one prize pool formula, hand-checked', () => {
  // 45 x (100 - 15) + 15 x 100 + 500 = 3,825 + 1,500 + 500 = 5,825
  assert.equal(tournamentPrizePool({ entries: 45, rebuys: 15, buyIn: 100, fee: 15, added: 500 }).prizePool, 5825);
  // 100 x (150 - 15) + 20 x 150 + 500 = 13,500 + 3,000 + 500 = 17,000
  assert.equal(tournamentPrizePool({ entries: 100, rebuys: 20, buyIn: 150, fee: 15, added: 500 }).prizePool, 17000);
  // Zero is a value: no fee, no rebuys, nothing added.
  const plain = tournamentPrizePool({ entries: 100, rebuys: 0, buyIn: 150, fee: 0, added: 0 });
  assert.equal(plain.prizePool, 15000);
  assert.equal(plain.houseFeeRetained, 0);
  assert.equal(tournamentPrizePool({ entries: '100', rebuys: '0', buyIn: '150', fee: '0', added: '0' }).prizePool, 15000);
});

test('payout: places always sum exactly to the pool, never rise down the ladder, for every entry count', () => {
  const configs = [
    { buyIn: 100, fee: 0, added: 0 },
    { buyIn: 100, fee: 15, added: 500 },
    { buyIn: 100, fee: 50, added: 0 },
    { buyIn: 109, fee: 9, added: 0 },
    { buyIn: 33.5, fee: 3.5, added: 0 },
    { buyIn: 250, fee: 35, added: 1500 },
  ];
  let checked = 0;
  for (const preset of PAYOUT_STRUCTURE_PRESETS) {
    for (const cfg of configs) {
      for (let entries = 2; entries <= 5000; entries += entries < 400 ? 1 : 41) {
        const st = buildPayoutStructure({ entries, rebuys: entries % 7, ...cfg, preset: preset.id });
        const sumCents = st.payouts.reduce((sum, p) => sum + Math.round(p * 100), 0);
        assert.equal(sumCents, Math.round(st.prizePool * 100), `${preset.id} ${JSON.stringify(cfg)} ${entries} entries`);
        assert.equal(st.payouts.length, st.placesPaid);
        assert.ok(st.placesPaid < st.entries, 'never pays the whole field');
        for (let i = 0; i < st.payouts.length; i += 1) {
          assert.ok(st.payouts[i] > 0);
          if (i > 0) assert.ok(st.payouts[i] <= st.payouts[i - 1], `${preset.id} ${entries}: place ${i + 1} above place ${i}`);
        }
        checked += 1;
      }
    }
  }
  assert.ok(checked > 10000);

  // Audit examples that used to over-pay. 2 entries at $100: pool $200, was $105 + $100 = $205.
  assert.deepEqual(buildPayoutStructure({ entries: 2, rebuys: 0, buyIn: 100, fee: 0, added: 0 }).payouts, [200]);
  // 3 entries at $100: pool $300.
  assert.deepEqual(buildPayoutStructure({ entries: 3, rebuys: 0, buyIn: 100, fee: 0, added: 0 }).payouts, [200, 100]);
  // Top 20% flat, 1,958 entries, $100 with $50 fee: pool $97,900, was $97,905.
  const flat = buildPayoutStructure({ entries: 1958, rebuys: 0, buyIn: 100, fee: 50, added: 0, preset: 'top-20-flat' });
  assert.equal(flat.prizePool, 97900);
  assert.equal(flat.payouts.reduce((a, b) => a + b, 0), 97900);
});

test('payout: largest-remainder rounding against a hand-worked case', () => {
  // 1000 split 3 ways by 50/30/20 in units of 7: 142 units and 6 loose.
  // Raw units 71.43, 42.86, 28.57 -> floors 71, 42, 28 (141); one unit left
  // goes to the largest remainder (0.86): 71, 43, 28 -> 497, 301, 196, and the
  // 6 that do not fill a unit go to first: 503, 301, 196 = 1000.
  assert.deepEqual(allocateLargestRemainder([500, 300, 200], 1000, 7), [503, 301, 196]);
  assert.deepEqual(allocateLargestRemainder([333.4, 333.3, 333.3], 1000, 1), [334, 333, 333]);
});

test('payout: the curve is the stated house formula, labelled as an estimate', () => {
  assert.equal(PAYOUT_CURVE_NAME, 'Smarter.Poker Default Payout Curve');
  // Independent re-derivation for 100 entries at $100 with no fee: 15 places,
  // weight 1 / k^1.0224, no place under the $100 floor.
  const st = buildPayoutStructure({ entries: 100, rebuys: 0, buyIn: 100, fee: 0, added: 0, preset: 'top-15' });
  assert.equal(st.placesPaid, 15);
  const weights = Array.from({ length: 15 }, (_, i) => (i + 1) ** -1.0224);
  const total = weights.reduce((a, b) => a + b, 0);
  st.payouts.forEach((p, i) => close(p, (10000 * weights[i]) / total, 5, `place ${i + 1} within one $5 unit:`));
  assert.ok(st.minCash >= 100, 'min-cash is at least the buy-in');
  // The old alias in shared links still resolves; no preset claims a standard.
  assert.equal(resolvePayoutPreset('top-15-tda').id, 'top-15');
  for (const preset of PAYOUT_STRUCTURE_PRESETS) {
    assert.ok(!/TDA|Official Tournament/.test(`${preset.label} ${preset.description}`.replace('Not An Official Standard', '')), preset.id);
  }
  // Min-cash floor: 5,000 entries would pay under one buy-in on the bare curve.
  const big = buildPayoutStructure({ entries: 5000, rebuys: 0, buyIn: 100, fee: 0, added: 0 });
  assert.equal(big.minCash, 100);
  assert.equal(big.payouts.reduce((a, b) => a + b, 0), 500000);
});

test('payout: the money bubble factor is real ICM on stated stacks', () => {
  // 9-max SNG preset: $50 with $5 fee, pool $405, 2 paid 270 / 135.
  const sng = buildPayoutStructure({ entries: 9, rebuys: 0, buyIn: 50, fee: 5, added: 0 });
  assert.deepEqual(sng.payouts, [270, 135]);
  // By hand, 3 equal stacks: fold = 405 / 3 = 135. Win the all-in: 2 chips v 1,
  // equity = (2/3) x 270 + (1/3) x 135 = 225. Lose: 0.
  // Factor = (135 - 0) / (225 - 135) = 1.50. The page printed 1.8x.
  close(sng.moneyBubble.bubbleFactor, 1.5, 1e-12, 'SNG bubble factor:');
  close(sng.moneyBubble.requiredEquityPct, 60, 1e-9, 'required equity:');
  assert.equal(Number((1 + (135 / 405) * 2.4).toFixed(2)), 1.8, 'the retired formula gave 1.8');

  // Brute force on a 5-paid ladder with 6 equal stacks.
  const ladder = [500, 300, 200, 120, 80];
  const win = bruteForceHeroDistribution([2, 1, 1, 1, 1], 5).reduce((sum, p, k) => sum + p * ladder[k], 0);
  const base = 1200 / 6;
  close(moneyBubbleFactor(ladder).bubbleFactor, base / (win - base), 1e-12, 'brute-force bubble factor:');
  // Winner-take-all, heads up, equal stacks: 1.0 exactly.
  close(moneyBubbleFactor([1000]).bubbleFactor, 1, 1e-12, 'heads up:');
  // 1,000 entries used to print 1.0x (no pressure at all).
  assert.ok(payoutFieldBenchmarks().find((r) => r.entries === 1000).moneyBubble.bubbleFactor > 1.3);
});

test('payout: every twin surface imports the module and agrees for one link', async () => {
  for (const file of ['pages/tools/payout-calculator.js', 'src/lib/seo/markdownIngestion.mjs', 'src/lib/seo/solvedSpotEngine.js']) {
    assert.match(read(file), /poker\/tools\/payout-calculator\.mjs'/, `${file} must import the payout module`);
  }
  assert.match(read('src/lib/poker/tools/late-reg-calculator.mjs'), /from '\.\/payout-calculator\.mjs'/);

  const page = read('pages/tools/payout-calculator.js');
  assert.ok(!page.includes('exponent * 0.72'), 'per-page curve removed');
  assert.ok(!page.includes('* 2.4'), 'invented bubble factor removed');
  assert.ok(!page.includes('bubbleFactorEstimate'));
  assert.ok(!page.includes('TDA_FIELD_BENCHMARK_TABLE'), 'typed-in table removed');
  assert.ok(!/\bTDA\b/.test(page), 'no TDA attribution on the page');
  assert.ok(!page.includes('Tournament Directors Association'));
  assert.ok(!/Number\([^)]*\)\s*\|\|/.test(page), 'no Number(x) || default on the page');
  assert.ok(page.includes('PAYOUT_MODEL_LINE'), 'model line shown on the page');
  assert.ok(page.includes('payoutFieldBenchmarks('), 'reference table is generated');
  assert.ok(!read('src/lib/seo/solvedSpotEngine.js').includes('(Math.round(entries) + rebuys) * buyIn + added'));
  const ingestion = read('src/lib/seo/markdownIngestion.mjs');
  assert.ok(!ingestion.includes('const netPrizePool = safeEntries * safeBuyIn;'));
  assert.ok(!ingestion.includes("'| 1st Place | 27.50% | $2,750 |"), 'typed-in markdown table removed');
  assert.ok(!ingestion.includes('TDA-Compliant Tournament Prize Pool'));

  // The audit link: page $5,825, share card said $6,500, markdown said $4,500.
  const query = { entries: '45', rebuys: '15', buyIn: '100', fee: '15', added: '500', preset: 'top-15-tda' };
  const st = buildPayoutStructure(query);
  assert.equal(st.prizePool, 5825);

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const card = computeValidatedSolvedSpot('payout-calculator', query);
  assert.ok(card.statValue.startsWith('$5,825 Pool'), card.statValue);
  assert.ok(card.statValue.includes(`${st.placesPaid} Places Paid`));

  const { renderHubToolMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  const md = renderHubToolMarkdown('/tools/payout-calculator', query);
  assert.ok(md.includes('$5,825 Prize Pool'), 'markdown uses the same pool');
  assert.ok(md.includes('Smarter.Poker Default Payout Curve'));
  assert.ok(md.includes('Not An Official Standard'));
  assert.ok(md.includes(`| 1st Place | ${st.rows[0].sharePct.toFixed(2)}% | $${st.firstPrize.toLocaleString('en-US')} |`), 'markdown table is the module ladder');
  assert.ok(md.includes('All 7 Payouts Sum To Exactly $5,825'));
  // Keys the route used to drop now change the document.
  assert.ok(renderHubToolMarkdown('/tools/payout-calculator', { ...query, fee: '0' }).includes('$6,500 Prize Pool'));
  assert.ok(renderHubToolMarkdown('/tools/payout-calculator', { ...query, preset: 'wta-hu' }).includes('Pays The Top 1 Finishers'));

  // A link with no fee key takes the page default fee ($15), like the page.
  const noFeeKey = computeValidatedSolvedSpot('payout-calculator', { entries: '100', buyIn: '150', rebuys: '20', added: '500' });
  assert.ok(noFeeKey.statValue.includes('$17,000 Pool'), noFeeKey.statValue);
});

test('records: method and correction entries exist for both tools', async () => {
  const methods = (await import('../src/content/tools/methods/A1.mjs')).default;
  for (const slug of ['late-reg-calculator', 'payout-calculator']) {
    assert.ok(methods[slug], slug);
    assert.ok(methods[slug].method.length > 0 && methods[slug].method.length < 220);
    assert.ok(methods[slug].notModelled.length > 0 && methods[slug].notModelled.length < 220);
  }
  const corrections = (await import('../src/content/corrections/A1.mjs')).default;
  assert.deepEqual(corrections.map((c) => c.affected[0]).sort(), ['/tools/late-reg-calculator', '/tools/payout-calculator']);
  for (const c of corrections) {
    assert.equal(c.date, '2026-12-17');
    assert.equal(c.guard, '__tests__/calculator-audit-A1.law.test.mjs');
  }
});
