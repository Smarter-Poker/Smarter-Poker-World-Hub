/**
 * LAW: the bankroll, variance, winrate-confidence, poker-winrate and staking
 * calculators each compute from ONE module under src/lib/poker/tools/, and
 * every surface (page, Markdown twin, share card, MCP tool, stream command)
 * imports it. Reference tables and FAQ figures are generated from the module.
 *
 * Why this exists: the 2026-12-17 calculator audit found the live formulas
 * right and the things around them wrong. The bankroll page printed a typed-in
 * buy-in table that disagreed with its own formula on every cash row (25
 * buy-ins sold as "5% Risk Of Ruin" is 6.28%), the variance page quoted
 * 137,088 hands where its own formula gives 137,064 and called an
 * ever-reached drop a "career downswing risk", the winrate-confidence route
 * read `winrate` while the page wrote `wr`, the poker-winrate Markdown twin
 * was a different calculator with different parameters, and an explicit 0%
 * staking ROI was silently turned into 25%.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  bankrollBbForRisk,
  bankrollBenchmarkRows,
  buyInsForRisk,
  finiteOr,
  riskOfRuin,
  solveBankroll,
} from '../src/lib/poker/tools/bankroll-calculator.mjs';
import {
  Z_70,
  Z_95,
  Z_99,
  dropBuyInsEverReached,
  minHandsFor95,
  normalCdf,
  solveVariance,
  varianceBenchmarkRows,
} from '../src/lib/poker/tools/variance-calculator.mjs';
import {
  handsForTargetMarginNlh,
  margin95Bb100,
  marginTableRows,
  solveWinrateConfidence,
} from '../src/lib/poker/tools/winrate-confidence-calculator.mjs';
import {
  bb100FromBbPerHour,
  sampleSizeRows,
  solvePokerWinrate,
  stakesBenchmarkRows,
} from '../src/lib/poker/tools/poker-winrate-calculator.mjs';
import {
  breakevenRoiPct,
  markupBenchmarkRows,
  solveStaking,
  stakingMarkdownTable,
} from '../src/lib/poker/tools/staking-calculator.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b} (tolerance ${eps})`);

/** Independent reference: Simpson integration of the normal density. */
function normalCdfBySimpson(z) {
  const pdf = (x) => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
  const steps = 20000;
  const a = -12;
  const h = (z - a) / steps;
  let sum = pdf(a) + pdf(z);
  for (let i = 1; i < steps; i += 1) sum += pdf(a + i * h) * (i % 2 === 0 ? 2 : 4);
  return (sum * h) / 3;
}

/**
 * Independent reference for risk of ruin: the exact gambler's-ruin answer for
 * a simple random walk, taken to a fine time step. Split each 100-hand block
 * into n equal steps of +s or -s big blinds with up-probability p, chosen so
 * the walk has the same mean and variance per block. The chance such a walk
 * ever loses B is ((1 - p) / p) ^ (B / s) exactly, with no exponential in
 * sight. As n grows it must converge on the Brownian formula.
 */
function ruinByRandomWalk(winrate, stdDev, bankrollBb, n = 1e7) {
  const mean = winrate / n;
  const variance = (stdDev * stdDev) / n;
  const s = Math.sqrt(variance + mean * mean);
  const p = (1 + mean / s) / 2;
  return Math.pow((1 - p) / p, bankrollBb / s);
}

const mcpModule = () => import('../src/lib/mcp/mcpServer.mjs');
const callMcp = async (name, args) => {
  const { executeMcpTool } = await mcpModule();
  return JSON.parse((await executeMcpTool(name, args)).content[0].text);
};

// ───────────────────────────── shared pieces ─────────────────────────────

test('normal CDF matches an independent numerical integration', () => {
  for (const z of [-4, -2.576, -1.96, -1.1838, -1.036, -0.3, 0, 0.5, 1, 1.96, 3]) {
    close(normalCdf(z), normalCdfBySimpson(z), 2e-7);
  }
  // The interval multipliers really are 70%, 95% and 99% two-sided.
  close(normalCdfBySimpson(Z_70) - normalCdfBySimpson(-Z_70), 0.7, 5e-4);
  close(normalCdfBySimpson(Z_95) - normalCdfBySimpson(-Z_95), 0.95, 5e-4);
  close(normalCdfBySimpson(Z_99) - normalCdfBySimpson(-Z_99), 0.99, 5e-4);
});

test('zero is a value: the shared parser keeps 0 and only defaults blanks', () => {
  assert.equal(finiteOr(0, 5), 0);
  assert.equal(finiteOr('0', 5), 0);
  assert.equal(finiteOr('', 5), 5);
  assert.equal(finiteOr(undefined, 5), 5);
  assert.equal(finiteOr('abc', 5), 5);
  assert.equal(finiteOr(['7'], 5), 7);
});

// ───────────────────────────── bankroll-calculator ─────────────────────────────

test('bankroll: risk of ruin matches the gambler\'s-ruin limit of a fine random walk', () => {
  const cases = [
    [5, 85, 3000],
    [4, 85, 2500],
    [8, 70, 2500],
    [4.5, 135, 9000],
    [5, 165, 7000],
    [1, 100, 500],
  ];
  for (const [wr, sd, bb] of cases) {
    const model = riskOfRuin(wr, sd, bb);
    const reference = ruinByRandomWalk(wr, sd, bb);
    close(model, reference, 1e-6 + model * 1e-4);
  }
  // Hand arithmetic: exp(-2 * 5 * 3000 / 85^2) = exp(-30000 / 7225) = exp(-4.15225) = 0.015729.
  close(riskOfRuin(5, 85, 3000), 0.015729, 5e-7);
  assert.equal(riskOfRuin(0, 85, 3000), 1);
  assert.equal(riskOfRuin(-2, 85, 3000), 1);
  assert.equal(riskOfRuin(5, 85, 0), 1);
});

test('bankroll: a required buy-in count is the smallest whole count that meets the risk', () => {
  for (const [wr, sd] of [[4, 85], [8, 70], [4.5, 135], [5, 165], [5, 85], [2.5, 90]]) {
    for (const p of [0.01, 0.05]) {
      const n = buyInsForRisk(p, wr, sd);
      assert.ok(riskOfRuin(wr, sd, n * 100) <= p + 1e-12, `${n} buy-ins must reach ${p}`);
      assert.ok(riskOfRuin(wr, sd, (n - 1) * 100) > p, `${n - 1} buy-ins must not reach ${p}`);
      close(riskOfRuin(wr, sd, bankrollBbForRisk(p, wr, sd)), p, 1e-12);
    }
  }
  assert.equal(buyInsForRisk(0.01, 0, 85), null);
});

test('bankroll: the reference table is computed, and the old typed-in rows are gone', () => {
  // Audit example: the page sold 25 buy-ins as "Shot-Taking (5% RoR)" for a
  // 4.0 BB/100, 85 SD player. exp(-2 * 4 * 2500 / 7225) = exp(-2.76817) = 6.28%.
  assert.equal((riskOfRuin(4, 85, 2500) * 100).toFixed(2), '6.28');
  // And 90 buy-ins as "<1% RoR" for PLO4 at 4.5 / 135: 1.17%, not under 1%.
  assert.equal((riskOfRuin(4.5, 135, 9000) * 100).toFixed(2), '1.17');

  const rows = Object.fromEntries(bankrollBenchmarkRows().map((r) => [r.id, [r.buyInsForOnePct, r.buyInsForFivePct]]));
  // -ln(0.01) * 85^2 / (2 * 4) / 100 = 4.60517 * 7225 / 800 = 41.59 -> 42; 5%: 2.99573 * 7225 / 800 = 27.06 -> 28.
  assert.deepEqual(rows['nlh-6max-online'], [42, 28]);
  // 4.60517 * 4900 / 1600 = 14.10 -> 15; 2.99573 * 4900 / 1600 = 9.17 -> 10.
  assert.deepEqual(rows['nlh-live-full-ring'], [15, 10]);
  // 4.60517 * 18225 / 900 = 93.25 -> 94; 2.99573 * 18225 / 900 = 60.66 -> 61.
  assert.deepEqual(rows['plo4-6max'], [94, 61]);
  // 4.60517 * 27225 / 1000 = 125.38 -> 126; 2.99573 * 27225 / 1000 = 81.56 -> 82.
  assert.deepEqual(rows['plo5-deep'], [126, 82]);

  const page = read('pages/tools/bankroll-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/bankroll-calculator\.mjs'/);
  assert.match(page, /const VARIANCE_BENCHMARKS = bankrollBenchmarkRows\(\)/);
  for (const retired of ['conservativeBr', 'aggressiveBr', '4.60517', '2.99573', '25 To 45 Buy-Ins', '180% ROI SD', 'Kelly']) {
    assert.ok(!page.includes(retired), `bankroll page still carries "${retired}"`);
  }
  assert.match(page, /BANKROLL_MODEL_NOTE/);
});

test('bankroll: a shared link (wr, sd, bi) gives the same answer on every surface', async () => {
  // Audit example: ?wr=8&sd=70&bi=25 rendered the default 1.57% in the body.
  // exp(-2 * 8 * 2500 / 4900) = exp(-8.163) = 0.03%, shown as "< 0.05".
  const solved = solveBankroll({ wr: '8', sd: '70', bi: '25' });
  assert.equal((solved.riskOfRuinPct).toFixed(2), '0.03');
  assert.equal(solved.riskOfRuinDisplay, '< 0.05');
  assert.equal(solved.buyInsForOnePct, 15);

  const { renderBankrollCalculatorMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  const md = renderBankrollCalculatorMarkdown({ wr: '8', sd: '70', bi: '25' });
  assert.match(md, /\*\*Exact Risk Of Ruin \(RoR\)\*\*: < 0\.05%/);
  assert.ok(!md.includes('1.57%'), 'the default scenario must not leak into a shared link');
  assert.match(md, /\| 6-Max Online No-Limit Hold'em \(100BB\) \| 85 BB\/100 \| 4\.0 BB\/100 \| 42 Buy-Ins \| 28 Buy-Ins \|/);
  // The older long parameter names still work.
  assert.match(renderBankrollCalculatorMarkdown({ winrate: 5, stdDev: 85, buyIns: 30 }), /\*\*Exact Risk Of Ruin \(RoR\)\*\*: 1\.57%/);

  const { renderHubToolMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  const routed = renderHubToolMarkdown('/tools/bankroll-calculator', { wr: '8', sd: '70', bi: '25' });
  assert.ok(!routed.includes('1.57%'));
  assert.match(routed, /<0\.05% RoR/);

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const spot = computeValidatedSolvedSpot('bankroll-calculator', { wr: '5', sd: '85', bi: '30' });
  assert.match(spot.statValue, /^1\.57% RoR • 34 BI/);

  const mcp = await callMcp('calculate_bankroll_risk_of_ruin', { winrate_bb100: 5, std_dev_bb100: 85, buy_ins: 30 });
  assert.equal(mcp.risk_of_ruin_percent, Number(solveBankroll({ wr: 5, sd: 85, bi: 30 }).riskOfRuinPct.toFixed(2)));
  assert.equal(mcp.required_buy_ins_1pct_ror, 34);
  assert.equal(mcp.required_buy_ins_5pct_ror, 22);
  // Zero winrate used to become the default 5 BB/100 (1.57%). It is certain ruin.
  const zero = await callMcp('calculate_bankroll_risk_of_ruin', { winrate_bb100: 0, std_dev_bb100: 85, buy_ins: 30 });
  assert.equal(zero.winrate_bb100, 0);
  assert.equal(zero.risk_of_ruin_percent, 100);
  assert.equal(zero.required_buy_ins_1pct_ror, null);

  const { evaluateStreamCommand } = await import('../pages/api/stream/cmd.js');
  assert.match(evaluateStreamCommand({ cmd: 'winrate' }).text, /5% Risk-Of-Ruin Requires 22 Buy-Ins/);

  const page = read('pages/tools/bankroll-calculator.js');
  assert.match(page, /renderBankrollCalculatorMarkdown\(query \|\| \{\}\)/);
  assert.match(page, /const initial = solveBankroll\(query \|\| \{\}\)/);
  assert.match(page, /\{ wr: winrate, sd: stdDev, bi: buyIns, dollars: buyInDollars \}/);
});

// ───────────────────────────── variance-calculator ─────────────────────────────

test('variance: sample math matches hand arithmetic and the independent normal CDF', () => {
  const s = solveVariance({ wr: 4.5, sd: 85, hands: 50000 });
  // 500 blocks: EV = 500 * 4.5 = 2,250 BB; SD = sqrt(500) * 85 = 22.36068 * 85 = 1,900.66 BB.
  close(s.evBb, 2250, 1e-9);
  close(s.sdBb, 1900.6578, 1e-3);
  close(s.probLoss, normalCdfBySimpson(-2250 / 1900.6578), 1e-6);
  // The page's Direct Answer said 12.0%. It is 11.8%.
  assert.equal(s.probLossPct.toFixed(1), '11.8');
  close(s.ci95LowBb, 2250 - 1.96 * 1900.6578, 1e-2);
  // At the minimum sample the 95% lower bound sits on zero.
  const n = minHandsFor95(4.5, 85);
  const edge = solveVariance({ wr: 4.5, sd: 85, hands: n });
  close(edge.ci95LowBb, 0, 0.5);
});

test('variance: 137,064 hands, not the typed-in 137,088, and the table states its winrate', () => {
  // (1.96 * 85 / 4.5)^2 * 100 = (166.6 / 4.5)^2 * 100 = 37.02222^2 * 100 = 137,064.49.
  assert.equal(minHandsFor95(4.5, 85), 137064);
  assert.equal(minHandsFor95(0, 85), null);
  const rows = Object.fromEntries(varianceBenchmarkRows().map((r) => [r.id, r]));
  // (1.96 * 65 / 4)^2 * 100 = 31.85^2 * 100 = 101,442.25.
  assert.equal(rows['nlhe-fr-online'].handsFor95, 101442);
  assert.equal(rows['nlhe-6max-online'].handsFor95, 137064);
  // (1.96 * 135 / 4.5)^2 * 100 = 58.8^2 * 100 = 345,744.
  assert.equal(rows['plo4-6max'].handsFor95, 345744);
  // (1.96 * 165 / 5)^2 * 100 = 64.68^2 * 100 = 418,350.24 (the Markdown twin had 418,329).
  assert.equal(rows['plo5'].handsFor95, 418350);
  for (const row of Object.values(rows)) {
    assert.ok(row.winrate > 0 && row.stdDev > 0, 'every row carries the inputs it was computed from');
    assert.equal(row.handsFor95, Math.round(Math.pow((1.96 * row.stdDev) / row.winrate, 2) * 100));
  }

  const page = read('pages/tools/variance-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/variance-calculator\.mjs'/);
  assert.match(page, /const VARIANCE_BENCHMARK_TABLE = varianceBenchmarkRows\(\)/);
  for (const retired of ['137,088', 'handsFor95ConfAt4Bb', '138,000 Hands', '522,000 Hands', 'typicalDownswing', '12.0% Probability', 'Variance Squared', 'function normalCDF']) {
    assert.ok(!page.includes(retired), `variance page still carries "${retired}"`);
  }
  assert.match(page, /VARIANCE_MODEL_NOTE/);
});

test('variance: the drop card is labelled as what it computes', () => {
  // The formula is risk of ruin with the drop as the bankroll: at 4.5 / 85 a
  // 50% drop is ln(2) * 7225 / 9 = 556.4 BB = 5.6 buy-ins, and the chance of
  // ever losing a 556.4 BB bankroll is exactly 50%.
  const half = dropBuyInsEverReached(0.5, 4.5, 85);
  assert.equal(half.toFixed(1), '5.6');
  close(riskOfRuin(4.5, 85, half * 100), 0.5, 1e-12);
  close(riskOfRuin(4.5, 85, dropBuyInsEverReached(0.05, 4.5, 85) * 100), 0.05, 1e-12);
  assert.equal(dropBuyInsEverReached(0.5, 0, 85), null);

  const page = read('pages/tools/variance-calculator.js');
  assert.ok(!page.includes('Career Downswing Risk'));
  assert.ok(!page.includes('Severe Downswing Thresholds'));
  assert.match(page, /Chance Of Ever Dropping This Far Below Your Current Bankroll/);
  assert.match(page, /VARIANCE_DROP_NOTE/);
});

test('variance: every surface returns the module\'s numbers and keeps a zero winrate', async () => {
  const solved = solveVariance({ wr: 5, sd: 85, hands: 100000 });
  const mcp = await callMcp('simulate_poker_variance', { winrateBb100: 5, stdDevBb100: 85, handsPlayed: 100000 });
  assert.equal(mcp.expected_value_bb, 5000);
  assert.equal(mcp.min_hands_for_95pct_confidence, solved.minHands95);
  assert.equal(mcp.min_hands_for_95pct_confidence, 111022);
  assert.equal(mcp.probability_of_loss_percent, Number(solved.probLossPct.toFixed(2)));
  assert.deepEqual(mcp.confidence_intervals_bb.ci_95_percent, [
    Number(solved.ci95LowBb.toFixed(1)),
    Number(solved.ci95HighBb.toFixed(1)),
  ]);
  const zero = await callMcp('simulate_poker_variance', { winrateBb100: 0, stdDevBb100: 85, handsPlayed: 100000 });
  assert.equal(zero.expected_value_bb, 0);
  assert.equal(zero.probability_of_loss_percent, 50);

  const { renderVarianceCalculatorMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  const md = renderVarianceCalculatorMarkdown({ wr: '0', sd: '85', hands: '100000' });
  assert.match(md, /True Winrate Of 0 BB\/100/);
  const table = renderVarianceCalculatorMarkdown();
  assert.match(table, /\| 85 BB\/100 \| 4\.5 BB\/100 \| 137,064 Hands \|/);
  assert.match(table, /\| 165 BB\/100 \| 5\.0 BB\/100 \| 418,350 Hands \|/);
  for (const retired of ['111,025', '280,052', '418,329']) assert.ok(!table.includes(retired));

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const spot = computeValidatedSolvedSpot('variance-calculator', { wr: '5', sd: '85', hands: '100000' });
  assert.equal(spot.statValue, `+5000 BB ([${Math.round(solved.ci95LowBb)}, +${Math.round(solved.ci95HighBb)}] BB)`);

  const { evaluateStreamCommand } = await import('../pages/api/stream/cmd.js');
  const line = evaluateStreamCommand({ cmd: 'variance', q: '5 85 100000' }).text;
  assert.ok(line.includes(`95% CI = [${Math.round(solved.ci95LowBb)} BB, +${Math.round(solved.ci95HighBb)} BB]`));
  assert.ok(line.includes(`Loss Prob = ${solved.probLossPct.toFixed(1)}%`));
});

// ───────────────────────────── winrate-confidence-calculator ─────────────────────────────

test('winrate-confidence: intervals match hand arithmetic in both modes', () => {
  // SE = 95 / sqrt(15,000 / 100) = 95 / 12.2474 = 7.7567; 1.96 * SE = 15.2032.
  const live = solveWinrateConfidence({ mode: 'bb100', wr: 9, sd: 95, hands: 15000, hph: 30 });
  close(live.standardError, 7.7567, 1e-4);
  assert.equal(live.ci95.low.toFixed(2), '-6.20');
  assert.equal(live.ci95.high.toFixed(2), '24.20');
  close(live.probTrueLosing, normalCdfBySimpson(-9 / 7.7567), 1e-5);

  // Hourly: 9,000 hands at 30 per hour is 300 hours. SE = 450 / sqrt(300) = 25.9808; 1.96 * SE = 50.9223.
  const hourly = solveWinrateConfidence({ mode: 'hourly', wr: 45, sd: 450, hands: 9000, hph: 30 });
  assert.equal(hourly.unitLabel, '$/Hr');
  assert.equal(hourly.ci95.low.toFixed(2), '-5.92');
  assert.equal(hourly.ci95.high.toFixed(2), '95.92');
  // Zero leaves the interval after (1.96 * 450 / 45)^2 = 19.6^2 = 384.16 hours.
  assert.equal(hourly.hoursToExcludeZero, 384);
  // A dollar SD cannot produce a BB/100 target, so none is invented.
  assert.equal(hourly.handsForTargetMargin, null);

  // An observed winrate of exactly 0 is kept.
  const zero = solveWinrateConfidence({ wr: '0', sd: '85', hands: '50000' });
  assert.equal(zero.winrate, 0);
  close(zero.probTrueLosing, 0.5, 1e-9);
});

test('winrate-confidence: 693,889 hands, not the typed-in 694,300, and the table is computed', () => {
  // (1.96 * 85 / 2)^2 = 83.3^2 = 6,938.89 blocks = 693,889 hands.
  assert.equal(handsForTargetMarginNlh(), 693889);
  assert.equal(solveWinrateConfidence({ wr: 5, sd: 85, hands: 50000 }).handsForTargetMargin, 693889);
  // 1.96 * 85 / sqrt(100) = 16.66; 1.96 * 130 / sqrt(100) = 25.48.
  close(margin95Bb100(85, 10000), 16.66, 1e-9);
  close(margin95Bb100(130, 10000), 25.48, 1e-9);
  const rows = marginTableRows();
  assert.deepEqual(rows.map((r) => r.hands), [10000, 25000, 50000, 100000, 693889]);
  close(rows[4].nlhMargin95, 2, 1e-4);
  for (const row of rows) close(row.nlhMargin95, (1.96 * 85) / Math.sqrt(row.hands / 100), 1e-9);

  const page = read('pages/tools/winrate-confidence-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/winrate-confidence-calculator\.mjs'/);
  assert.match(page, /const SAMPLE_BENCHMARK_TABLE = marginTableRows\(\)/);
  for (const retired of ['6,943', '694,300', '694,000 Hands', "unitMode === 'bb100' ? safeSd : 85", 'function normalCdf', 'Sample To Prove +/- 2 BB/100']) {
    assert.ok(!page.includes(retired), `winrate-confidence page still carries "${retired}"`);
  }
  assert.match(page, /q\.wr \?\? q\.winrate/);
  assert.match(page, /WINRATE_CONFIDENCE_MODEL_NOTE/);
});

test('winrate-confidence: the route reads the page\'s wr, keeps winrate as an alias, and twins respect hourly mode', async () => {
  const { renderHubToolMarkdown, computeLiveScenarioMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  // Audit example: ?mode=bb100&wr=9&sd=95&hands=15000 printed "5 BB/100 ... [-10.20, +20.20]".
  const routed = renderHubToolMarkdown('/tools/winrate-confidence-calculator', { mode: 'bb100', wr: '9', sd: '95', hands: '15000', hph: '30' });
  assert.match(routed, /\*\*Observed Winrate\*\*: 9 BB\/100/);
  assert.match(routed, /\*\*\[-6\.20, \+24\.20 BB\/100\]\*\*/);
  assert.ok(!routed.includes('-10.20'));
  // `winrate` still works, and so does a link that carries only wr.
  assert.match(computeLiveScenarioMarkdown('/tools/winrate-confidence-calculator', { winrate: '5', sd: '85', hands: '50000' }), /\*\*\[-2\.45, \+12\.45 BB\/100\]\*\*/);
  assert.match(computeLiveScenarioMarkdown('/tools/winrate-confidence-calculator', { wr: '9', sd: '95' }), /\*\*Observed Winrate\*\*: 9 BB\/100/);
  // Hourly preset: page [-5.92, 95.92] $/Hr.
  const hourlyMd = renderHubToolMarkdown('/tools/winrate-confidence-calculator', { mode: 'hourly', wr: '45', sd: '450', hands: '9000', hph: '30' });
  assert.match(hourlyMd, /\*\*\[-5\.92, 95\.92 \$\/Hr\]\*\*/);
  assert.match(routed, /\| 693,889 Hands/);

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  // The share card used to print "[-16.98, +106.98] BB/100" for the hourly preset.
  const hourlySpot = computeValidatedSolvedSpot('winrate-confidence-calculator', { mode: 'hourly', wr: 45, sd: 450, hands: 9000, hph: 30 });
  assert.equal(hourlySpot.statValue, '[-5.92, 95.92] $/Hr (±50.92)');
  assert.ok(!hourlySpot.summaryText.includes('BB/100'));
  assert.equal(hourlySpot.normalizedQuery.mode, 'hourly');
  assert.equal(computeValidatedSolvedSpot('winrate-confidence-calculator', { wr: '5', sd: '85', hands: '50000' }).statValue, '[-2.45, +12.45] BB/100 (±7.45)');

  // MCP: bounds from the unrounded standard error with the page's multipliers.
  const mcp = await callMcp('calculate_winrate_confidence_interval', { observed_winrate_bb100: 5.5, std_dev_bb100: 85, hands_sample: 50000 });
  const solved = solveWinrateConfidence({ wr: 5.5, sd: 85, hands: 50000 });
  assert.deepEqual(mcp.confidence_interval_70_bb100, [1.56, 9.44]);
  assert.deepEqual(mcp.confidence_interval_99_bb100, [Number(solved.ci99.low.toFixed(2)), 15.29]);
  assert.deepEqual(mcp.confidence_interval_95_bb100, [Number(solved.ci95.low.toFixed(2)), Number(solved.ci95.high.toFixed(2))]);

  const { evaluateStreamCommand } = await import('../pages/api/stream/cmd.js');
  assert.match(evaluateStreamCommand({ cmd: 'confidence', q: '9 95 15000' }).text, /\[-6\.20, \+24\.20 BB\/100\]/);

  const route = read('pages/api/hub-tool-markdown.js');
  assert.ok(!route.includes('Number(query.winrate ?? 5)'));
});

// ───────────────────────────── poker-winrate-calculator ─────────────────────────────

test('poker-winrate: BB/100 and dollars per hour match hand arithmetic', () => {
  // 300 hours * 28 hands = 8,400 hands. $9,000 / $5 = 1,800 BB. 1,800 / 8,400 * 100 = 21.43 BB/100. $9,000 / 300 = $30/hr.
  const s = solvePokerWinrate({ profit: 9000, bb: 5, hours: 300, hph: 28 });
  assert.equal(s.totalHands, 8400);
  assert.equal(s.bbPer100.toFixed(2), '21.43');
  assert.equal(s.hourlyDollars.toFixed(2), '30.00');
  assert.equal(s.hourlyBb.toFixed(2), '6.00');
  // Interval: 80 / sqrt(84) = 8.7287; * 1.96 = 17.108.
  close(s.ci95Margin, 17.108, 1e-3);
  // A break-even result is a real input, not a request for the default profit.
  const even = solvePokerWinrate({ profit: 0, bb: 5, hours: 300, hph: 28 });
  assert.equal(even.profit, 0);
  assert.equal(even.bbPer100, 0);
  // Identity that does not go through the solver: $/hr = BB/100 * hands per hour / 100 * big blind.
  close((s.bbPer100 * 28 * 5) / 100, s.hourlyDollars, 1e-9);
  // $50/Hr at $2/$5 is 10 BB/Hr; at 28 hands per hour that is 10 / 28 * 100 = 35.7 BB/100.
  assert.equal(bb100FromBbPerHour(10, 28).toFixed(1), '35.7');
});

test('poker-winrate: both reference tables are computed', () => {
  for (const row of stakesBenchmarkRows()) {
    close(row.solidBbPerHour, (row.solidWinrate * row.handsPerHour) / 100, 1e-12);
    close(row.crusherBbPerHour, (row.crusherWinrate * row.handsPerHour) / 100, 1e-12);
  }
  for (const row of sampleSizeRows()) {
    const se = 85 / Math.sqrt(row.hands / 100);
    close(row.stdError, se, 1e-12);
    close(row.ci95Margin, 1.96 * se, 1e-12);
    close(row.probLossPct / 100, normalCdfBySimpson(-4 / se), 1e-6);
  }
  // 25,000 hands: SE 5.376, z = -0.7441, Phi = 22.84%. The page had 22.9% typed in.
  assert.equal(sampleSizeRows().find((r) => r.hands === 25000).probLossPct.toFixed(1), '22.8');

  const page = read('pages/tools/poker-winrate-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/poker-winrate-calculator\.mjs'/);
  assert.match(page, /const STAKES_WINRATE_BENCHMARKS = stakesBenchmarkRows\(\)/);
  assert.match(page, /const SAMPLE_SIZE_CONFIDENCE = sampleSizeRows\(\)/);
  for (const retired of ['22.9% Chance In Red', "solidBbPerHr: '2.24 BB/Hr'", 'stdError85', 'annualProjection2000Hrs', '80 / Math.sqrt']) {
    assert.ok(!page.includes(retired), `poker-winrate page still carries "${retired}"`);
  }
  assert.match(page, /POKER_WINRATE_MODEL_NOTE/);
});

test('poker-winrate: the Markdown twin and both routes compute what the page computes', async () => {
  const { renderPokerWinrateCalculatorMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  // Audit example: the page's own keys rendered "True Winrate 8 BB/100, $11.20/Hr".
  const md = renderPokerWinrateCalculatorMarkdown({ profit: '9000', bb: '5', hours: '300', hph: '28' });
  assert.match(md, /\*\*True Winrate\*\*: 21\.43 BB\/100/);
  assert.match(md, /\*\*Hourly Winrate\*\*: \$30\.00\/Hr \(6\.00 BB\/Hr\)/);
  assert.ok(!md.includes('$11.20'));
  for (const retired of ['25.5 BB/100 Crusher', '19.5 BB/100 Crusher']) assert.ok(!md.includes(retired));
  // The long names the page's own server code used to pass.
  assert.match(
    renderPokerWinrateCalculatorMarkdown({ profitDollars: 9000, bigBlindDollars: 5, hoursPlayed: 300, handsPerHour: 28 }),
    /\*\*True Winrate\*\*: 21\.43 BB\/100/
  );
  // The renderer's older parameters stay meaningful: a stated BB/100 comes back out.
  const legacy = renderPokerWinrateCalculatorMarkdown({ bigBlindDollars: 5, winrateBb100: 8, handsPerHour: 28, hoursPerMonth: 120 });
  assert.match(legacy, /\*\*True Winrate\*\*: 8\.00 BB\/100/);
  assert.match(legacy, /\*\*Hourly Winrate\*\*: \$11\.20\/Hr/);
  assert.match(legacy, /Projected Monthly Result \(120 Hrs\)\*\*: \$1,344/);

  const { renderHubToolMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  const routed = renderHubToolMarkdown('/tools/poker-winrate-calculator', { profit: '9000', bb: '5', hours: '300', hph: '28' });
  assert.match(routed, /\*\*True Winrate\*\*: 21\.43 BB\/100/);
  assert.match(routed, /21\.43 BB\/100 • \$30\.00\/Hr/);
  assert.ok(!routed.includes('8 BB/100'), 'body and live block must agree');

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  assert.equal(
    computeValidatedSolvedSpot('poker-winrate-calculator', { profit: 9000, bb: 5, hours: 300, hph: 28 }).statValue,
    '21.43 BB/100 • $30.00/Hr'
  );

  const page = read('pages/tools/poker-winrate-calculator.js');
  assert.match(page, /renderPokerWinrateCalculatorMarkdown\(query \|\| \{\}\)/);
  assert.match(page, /const initial = readPokerWinrateInputs\(query \|\| \{\}\)/);
  assert.match(page, /\{ profit: profitDollars, bb: bigBlindDollars, hours: hoursPlayed, hph: handsPerHour \}/);
  const ingestion = read('src/lib/seo/markdownIngestion.mjs');
  assert.ok(!ingestion.includes('winrateBb100 = 8,'), 'the old BB/100-to-dollars renderer signature is retired');
});

// ───────────────────────────── staking-calculator ─────────────────────────────

test('staking: the split conserves money and breakeven is where investor EV is zero', () => {
  const cases = [
    { package: 10000, markup: 1.15, sold: 50, share: 10, cashes: 24000, roi: 25 },
    { package: 5000, markup: 1.0, sold: 100, share: 25, cashes: 0, roi: 0 },
    { package: 22000, markup: 1.35, sold: 37, share: 3, cashes: 61000, roi: -40 },
  ];
  for (const input of cases) {
    const s = solveStaking(input);
    // Independent reference: follow the dollars. Everyone's net together must
    // equal what the tournaments paid minus what the entries cost.
    const allInvestorsNet = (input.cashes * input.sold) / 100 - s.totalSoldActionCollected;
    close(allInvestorsNet + s.playerTotalNetProfit, input.cashes - input.package, 1e-6);
    close(s.totalPayoutToAllInvestors + s.playerRetainedCashes, input.cashes, 1e-6);
    close(s.singleInvestorNetProfit, (input.cashes * input.share) / 100 - (input.package * input.share * input.markup) / 100, 1e-6);
    // At the breakeven ROI the backer's expected value is exactly zero.
    close(solveStaking({ ...input, roi: breakevenRoiPct(input.markup) }).investorExpectedNetEv, 0, 1e-6);
  }
  // Hand arithmetic: 10% of $10,000 at 1.15 costs $1,150. At +25% ROI the share
  // returns $12,500 * 10% = $1,250, so EV is +$100. At 0% ROI it returns $1,000: EV -$150.
  assert.equal(solveStaking({ package: 10000, markup: 1.15, share: 10, roi: 25 }).investorExpectedNetEv.toFixed(2), '100.00');
  assert.equal(solveStaking({ package: 10000, markup: 1.15, share: 10, roi: 0 }).investorExpectedNetEv.toFixed(2), '-150.00');
});

test('staking: an explicit 0 percent ROI and $0 cashes are kept on every surface', async () => {
  const s = solveStaking({ roi: '0', cashes: '0' });
  assert.equal(s.roiPct, 0);
  assert.equal(s.cashes, 0);

  // The MCP tool used to turn ROI 0 into 25 and report +$100 instead of -$150.
  const mcp = await callMcp('calculate_staking_markup_split', {
    package_buyins_dollars: 10000,
    markup: 1.15,
    investor_share_percent: 10,
    estimated_player_roi_percent: 0,
    gross_cashes_dollars: 0,
  });
  assert.equal(mcp.estimated_player_roi_percent, 0);
  assert.equal(mcp.investor_expected_ev_at_target_roi_dollars, -150);
  assert.equal(mcp.settlement_breakdown.gross_cashes_dollars, 0);
  // The shorter argument names an existing test passes are honoured, not ignored.
  const alias = await callMcp('calculate_staking_markup_split', {
    package_buyins: 20000,
    markup: 1.2,
    action_sold_pct: 40,
    investor_share_pct: 5,
    gross_cashes: 25000,
  });
  assert.equal(alias.package_buyins_dollars, 20000);
  assert.equal(alias.investor_share_cost_dollars, 1200);
  assert.equal(alias.settlement_breakdown.investor_gross_payout_dollars, 1250);

  const page = read('pages/tools/staking-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/staking-calculator\.mjs'/);
  assert.ok(!page.includes('Number(q.roi) || 25'));
  assert.ok(!page.includes('Number(q.cashes) || 24000'));
  assert.ok(!page.includes("investorEvAt20Roi: '+11.1% Net Return'"));
  assert.match(page, /STAKING_MODEL_NOTE/);
  const mcpSource = read('src/lib/mcp/mcpServer.mjs');
  assert.ok(!mcpSource.includes('?? 25) || 25'));
});

test('staking: tables are computed and every surface agrees', async () => {
  // Investor return at a 20% player ROI is 1.2 / markup - 1.
  assert.deepEqual(markupBenchmarkRows(20).map((r) => r.investorRoiPct.toFixed(1)), ['20.0', '11.1', '4.3', '-4.0', '-11.1']);
  const table = stakingMarkdownTable().join('\n');
  assert.match(table, /\| \*\*1\.10x \(Standard Mid-Major\)\*\* \| \$110\.00 \| \+10\.0% ROI \| \+\$15\.00 Per 1% \(\+13\.6% Investor ROI\) \|/);
  assert.match(table, /\| \*\*1\.25x \(Elite Crusher Cap\)\*\* \| \$125\.00 \| \+25\.0% ROI \| \$0\.00 Per 1% \(0\.0% Investor ROI\) \|/);

  const { renderStakingCalculatorMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  assert.ok(renderStakingCalculatorMarkdown().includes(table));

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const spot = computeValidatedSolvedSpot('staking-calculator', { package: '10000', markup: '1.2', share: '10', cashes: '24000' });
  assert.equal(spot.statValue, '10% Cost $1,200 • Payout $2,400');

  const { evaluateStreamCommand } = await import('../pages/api/stream/cmd.js');
  assert.match(evaluateStreamCommand({ cmd: 'stake', q: '5000 1.15 10' }).text, /10% Share = \$575 \| Investor Breakeven ROI = \+15\.0%/);
});

// ───────────────────────────── one source of truth ─────────────────────────────

test('every twin surface imports the tool modules and carries no private formula', () => {
  const surfaces = {
    'src/lib/seo/markdownIngestion.mjs': ['bankroll-calculator', 'variance-calculator', 'poker-winrate-calculator', 'staking-calculator'],
    'src/lib/seo/solvedSpotEngine.js': ['bankroll-calculator', 'variance-calculator', 'winrate-confidence-calculator', 'poker-winrate-calculator', 'staking-calculator'],
    'src/lib/mcp/mcpServer.mjs': ['bankroll-calculator', 'variance-calculator', 'winrate-confidence-calculator', 'staking-calculator'],
    'pages/api/stream/cmd.js': ['bankroll-calculator', 'variance-calculator', 'winrate-confidence-calculator', 'staking-calculator'],
    'pages/api/hub-tool-markdown.js': ['winrate-confidence-calculator', 'poker-winrate-calculator'],
  };
  for (const [file, slugs] of Object.entries(surfaces)) {
    const source = read(file);
    for (const slug of slugs) {
      assert.match(source, new RegExp(`from '[./]+(?:src/lib/)?poker/tools/${slug}\\.mjs'`), `${file} must import ${slug}.mjs`);
    }
  }

  const engine = read('src/lib/seo/solvedSpotEngine.js');
  for (const retired of [
    'Math.exp((-2 * wr * bankrollBb) / (sd * sd))',
    'const se = sd / Math.sqrt(safeHands / 100);',
    'const totalSdBb = Math.sqrt(nBlocks) * sd;',
    'const bbPer100 = ((profit / bb) / totalHands) * 100;',
    'const shareCost = pkg * (share / 100) * markup;',
  ]) {
    assert.ok(!engine.includes(retired), `share-card engine still carries "${retired}"`);
  }
  const mcp = read('src/lib/mcp/mcpServer.mjs');
  for (const retired of [
    'Math.exp((-2 * winrate * bankrollBB) / variance)',
    '1.04 * standardErrorBb100',
    '2.58 * standardErrorBb100',
    'const sampleStdDevBb = Number((stdDev * Math.sqrt(chunks)).toFixed(2));',
    'packageBuyIns * (investorSharePct / 100) * markup',
  ]) {
    assert.ok(!mcp.includes(retired), `MCP server still carries "${retired}"`);
  }
  const cmd = read('pages/api/stream/cmd.js');
  for (const retired of ['~22 Buy-Ins', 'const sampleSd = sd * Math.sqrt(chunks);', 'const cost = Math.round(pkg * (pct / 100) * markup);', 'const se = sd / Math.sqrt(hands / 100);']) {
    assert.ok(!cmd.includes(retired), `stream command still carries "${retired}"`);
  }
  const ingestion = read('src/lib/seo/markdownIngestion.mjs');
  for (const retired of ['| 45 Buy-Ins | 25 Buy-Ins |', '150 Buy-Ins | 100 Buy-Ins', '(4.60517 * sd * sd)', '| 85 BB/100 | 111,025 Hands |']) {
    assert.ok(!ingestion.includes(retired), `Markdown twin still carries "${retired}"`);
  }
});

test('records exist for every tool in the batch', async () => {
  const methods = (await import('../src/content/tools/methods/E1.mjs')).default;
  for (const slug of ['bankroll-calculator', 'variance-calculator', 'winrate-confidence-calculator', 'poker-winrate-calculator', 'staking-calculator']) {
    assert.ok(methods[slug]?.method && methods[slug]?.notModelled, `method record for ${slug}`);
    assert.ok(methods[slug].method.length < 220 && methods[slug].notModelled.length < 220, `${slug} record under 220 characters`);
  }
  const corrections = (await import('../src/content/corrections/E1.mjs')).default;
  assert.ok(corrections.length >= 5);
  for (const entry of corrections) {
    assert.equal(entry.date, '2026-12-17');
    assert.equal(entry.guard, '__tests__/calculator-audit-E1.law.test.mjs');
    assert.ok(entry.id && entry.title && entry.whatWasWrong && entry.whatItSaysNow && entry.affected.length > 0);
  }
});
