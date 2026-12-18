/**
 * LAW (calculator audit, batch A2): the ICM, chop, bubble factor, M-ratio and
 * blind structure calculators each have ONE source of truth, and every surface
 * that shows their numbers (page, Markdown twin, share card, MCP tool, stream
 * command) reads it.
 *
 *   src/lib/poker/tools/icm-calculator.mjs             ICM equity + pairwise bubble factor
 *   src/lib/poker/tools/chop-calculator.mjs            ICM chop, chip chop, save deal
 *   src/lib/poker/tools/bubble-factor-calculator.mjs   defaults + parsing for the BF table
 *   src/lib/poker/tools/m-ratio-calculator.mjs         M, effective M, Q, zone boundaries
 *   src/lib/poker/tools/blind-structure-calculator.mjs ladder, finish estimate, colour-up
 *
 * Why this exists: the 2026-12-17 audit found the surfaces disagreeing with
 * each other and with the model. `!bf` returned two constants, `!chop` used
 * pow(share, 0.82) under the label "ICM", the Markdown chop table was typed in
 * and wrong, the share card valued a covered player's bust at $0, the PKO panel
 * used hand-tuned terms without an estimate label, M of exactly 10 was Orange
 * on the page and Yellow everywhere else, and the blind tool reported the last
 * row of a fixed ladder as the finish when the ladder never got there.
 *
 * The references in this file are written independently of the modules: a
 * brute-force walk of every finishing order, and arithmetic shown in comments.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  ICM_EXACT_MAX_PLAYERS,
  icmEquities,
  icmMethod,
  pairwiseBubbleFactor,
  parseIcmQuery,
  solveIcm,
} from '../src/lib/poker/tools/icm-calculator.mjs';
import { chopBenchmarkRows, solveChop } from '../src/lib/poker/tools/chop-calculator.mjs';
import {
  BUBBLE_FACTOR_DEFAULTS,
  bubbleFactorEquityRows,
  parseBubbleFactorQuery,
  solveBubbleFactorTable,
  solveStreamBubbleFactor,
} from '../src/lib/poker/tools/bubble-factor-calculator.mjs';
import { HARRINGTON_ZONES, harringtonZone, solveMRatio, zoneReferenceRows } from '../src/lib/poker/tools/m-ratio-calculator.mjs';
import {
  CHIP_DENOMINATIONS,
  FINISH_BIG_BLINDS_IN_PLAY,
  buildBlindSchedule,
  startingChipBreakdown,
} from '../src/lib/poker/tools/blind-structure-calculator.mjs';
import {
  PKO_CHIP_MODEL,
  computePkoBountyAdjustment,
  computePkoBubbleFactorMatrix,
  pkoBountyChipMultiplier,
} from '../src/lib/training/pkoBountyIcmEngine.mjs';
import { calculateICMPressure } from '../src/engines/ICMCalculator.js';
import { tournamentEquity } from '../src/lib/poker/tournamentEquity.js';
import {
  renderBlindStructureCalculatorMarkdown,
  renderChopCalculatorMarkdown,
  renderIcmCalculatorMarkdown,
  renderMRatioCalculatorMarkdown,
} from '../src/lib/seo/markdownIngestion.mjs';
import { computeValidatedSolvedSpot } from '../src/lib/seo/solvedSpotEngine.js';
import { executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { evaluateStreamCommand } from '../pages/api/stream/cmd.js';
import { renderHubToolMarkdown } from '../pages/api/hub-tool-markdown.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const mcp = async (name, args) => JSON.parse((await executeMcpTool(name, args)).content[0].text);

// ---------------------------------------------------------------------------
// Independent references
// ---------------------------------------------------------------------------

/**
 * Malmuth-Harville by walking every finishing order. Players with no chips
 * are out: they take the lowest places and split those prizes equally.
 */
function bruteForceIcm(stacks, payouts) {
  const n = stacks.length;
  const prizes = Array.from({ length: n }, (_, i) => Number(payouts[i]) || 0);
  const out = new Array(n).fill(0);
  const live = [...stacks.keys()].filter((i) => stacks[i] > 0);
  const dead = [...stacks.keys()].filter((i) => !(stacks[i] > 0));
  if (dead.length) {
    const pool = prizes.slice(live.length).reduce((a, b) => a + b, 0);
    for (const i of dead) out[i] = pool / dead.length;
  }
  const walk = (remaining, prob, place) => {
    if (place >= live.length || remaining.length === 0) return;
    const chips = remaining.reduce((sum, i) => sum + stacks[i], 0);
    for (const i of remaining) {
      const p = (prob * stacks[i]) / chips;
      out[i] += p * prizes[place];
      walk(remaining.filter((x) => x !== i), p, place + 1);
    }
  };
  walk(live, 1, 0);
  return out;
}

/** Bubble factor from the brute-force ICM: dollars lost / dollars won, effective stack at risk. */
function bruteForceBubbleFactor(stacks, payouts, hero, villain, winBonus = 0) {
  const risk = Math.min(stacks[hero], stacks[villain]);
  const base = bruteForceIcm(stacks, payouts)[hero];
  const win = stacks.slice();
  win[hero] += risk;
  win[villain] -= risk;
  const lose = stacks.slice();
  lose[hero] -= risk;
  lose[villain] += risk;
  const gain = bruteForceIcm(win, payouts)[hero] + (stacks[hero] >= stacks[villain] ? winBonus : 0) - base;
  const loss = base - bruteForceIcm(lose, payouts)[hero];
  return loss / gain;
}

const BUBBLE_PRESET = { stacks: [25000, 20000, 18000, 15000, 12000], payouts: [2000, 1350, 950, 700] };
const FT_STACKS = [50, 32, 22, 8];
const FT_PAYOUTS = [45000, 30000, 18000, 11000];

// ---------------------------------------------------------------------------
// icm-calculator
// ---------------------------------------------------------------------------

test('ICM equity matches a brute-force walk of every finishing order', () => {
  const tables = [
    [BUBBLE_PRESET.stacks, BUBBLE_PRESET.payouts],
    [[500000, 300000, 200000], [50000, 30000, 20000]],
    [[90, 10, 40, 25, 61, 3, 77], [500, 300, 200]],
    [[60, 0, 30, 15], [50000, 30000, 20000, 9000]], // seat 2 already out: paid 4th
    [[1, 2, 3], [50, 30, 20, 10, 5]], // two prizes nobody can be paid
  ];
  for (const [stacks, payouts] of tables) {
    const got = icmEquities(stacks, payouts);
    const want = bruteForceIcm(stacks, payouts);
    got.forEach((v, i) => close(v, want[i]));
  }
  // A busted player is paid the next place instead of vanishing.
  assert.equal(icmEquities([60, 0, 30, 15], [50000, 30000, 20000, 9000])[1], 9000);
  // Prizes beyond the number of players are not counted (the pool used to read $115).
  assert.equal(solveIcm({ stacks: [1, 2, 3], payouts: [50, 30, 20, 10, 5] }).totalPrizePool, 100);
});

test('the audit bubble preset: every twin shows the 5-handed answer, not a 4-handed one', async () => {
  // Reference (brute force above): $1,204.08 / $1,079.00 / $1,018.99 / $913.99 / $783.94.
  const want = bruteForceIcm(BUBBLE_PRESET.stacks, BUBBLE_PRESET.payouts);
  assert.equal(want[0].toFixed(2), '1204.08');
  assert.equal(want[1].toFixed(2), '1079.00');

  const q = { stacks: BUBBLE_PRESET.stacks.join(','), payouts: BUBBLE_PRESET.payouts.join(',') };
  // Share card / solved spot: used to cut the table to 4 players and print P1 $1359.22.
  const spot = computeValidatedSolvedSpot('icm-calculator', q);
  assert.equal(spot.hasValidatedSpot, true);
  assert.match(spot.statLabel, /5-HANDED/);
  assert.match(spot.statValue, /P1 \$1204\.08/);
  assert.match(spot.statValue, /P2 \$1079\.00/);
  assert.doesNotMatch(spot.statValue, /1359\.22/);

  // Markdown twin, including the page's own share form (percentages + prizePool).
  const md = renderIcmCalculatorMarkdown(q);
  assert.match(md, /\| Player 1 \| 25,000 \| 27\.8% \| \$1388\.89 \| \$1204\.08 \|/);
  const mdShare = renderIcmCalculatorMarkdown({ stacks: q.stacks, payouts: '40,27,19,14', prizePool: '5000' });
  assert.match(mdShare, /\$1204\.08/);
  assert.deepEqual(parseIcmQuery({ stacks: q.stacks, payouts: '40,27,19,14', prizePool: 5000 }).payouts, [2000, 1350, 950, 700]);

  // The whole .md route: one document, one answer.
  const routeMd = renderHubToolMarkdown('/tools/icm-calculator', q);
  assert.match(routeMd, /P1 \$1204\.08/);
  assert.doesNotMatch(routeMd, /1359\.22/);

  // MCP and the page's own engine.
  const tool = await mcp('calculate_icm_payouts', BUBBLE_PRESET);
  assert.equal(tool.players[0].icm_dollar_equity, 1204.08);
  assert.equal(tool.icm_method, 'exact');
  const page = tournamentEquity({ stacks: BUBBLE_PRESET.stacks, prizes: [40, 27, 19, 14], prizePool: 5000 });
  assert.equal(page.results[0].icmDollars, 1204.08);
  assert.equal(page.bubbleFactor, 1.97); // brute force: 1.9686
  close(bruteForceBubbleFactor(BUBBLE_PRESET.stacks, BUBBLE_PRESET.payouts, 0, 1), 1.9686, 1e-4);
});

test('above the exact limit the MCP result is labelled a simulation estimate with its trial count', async () => {
  const stacks = [90, 80, 70, 60, 50, 40, 30, 25, 20, 15, 12, 10, 8, 5]; // 14 players
  const payouts = [30000, 20000, 14000, 10000, 8000, 6000, 5000, 4000, 3000, 2500];
  assert.ok(stacks.length > ICM_EXACT_MAX_PLAYERS);
  assert.equal(icmMethod(stacks).method, 'monte_carlo_estimate');
  const tool = await mcp('calculate_icm_payouts', { stacks, payouts });
  assert.equal(tool.icm_method, 'monte_carlo_estimate');
  assert.equal(tool.monte_carlo_trials, 4000);
  assert.match(tool.icm_method_note, /Simulation Estimate/);
  const chop = await mcp('calculate_tournament_chop', { stacks, payouts });
  assert.equal(chop.icm_method, 'monte_carlo_estimate');
  assert.equal(chop.monte_carlo_trials, 4000);
  // Twelve players or fewer, and equal stacks of any count, are exact.
  assert.equal(icmMethod(stacks.slice(0, 12)).method, 'exact');
  assert.equal(icmMethod(new Array(20).fill(1000)).method, 'exact');
  // Bubble factors are never computed from a sampled table.
  assert.throws(() => pairwiseBubbleFactor(stacks, payouts, 0, 1), /exact ICM/);
});

test('PKO panel: a stated chip-EV rule of thumb, real bounty dollars in the matrix, no clamp', () => {
  // Stated model: 50% of the buy-in is bounty, 50% of a bounty is paid now.
  // Cash now per starting bounty = 0.5 x 0.5 = 0.25 buy-ins. A starting stack is
  // priced at the regular share (0.5) plus the own bounty its holder keeps
  // (0.5 x 0.5 = 0.25) = 0.75 buy-ins. 0.25 / 0.75 = 1/3 of a starting stack.
  assert.deepEqual({ ...PKO_CHIP_MODEL }, { bountyShareOfBuyIn: 0.5, immediateCashShare: 0.5 });
  close(pkoBountyChipMultiplier(), 1 / 3, 1e-12);

  // Audit example: hero 40bb, villain 20bb, pot 23.5, call 20, start 100bb, 1.0x bounty.
  // Old output: 28.86 bb and "+30.26% Calling Range Widening" from 0.25 + 0.07*stage + 0.03*leverage and x1.65.
  const adj = computePkoBountyAdjustment({
    heroStackBb: 40, villainStackBb: 20, potBb: 23.5, callAmountBb: 20,
    startingStackBb: 100, villainBountyRatio: 1.0, totalRemainingBounties: 6, avgStackBb: 30,
  });
  assert.equal(adj.bountyChipValueBb, 33.33); // 100 x 1.0 x 1/3
  assert.equal(adj.rawPotOddsPct, 45.98); // 20 / 43.5
  assert.equal(adj.bountyAdjustedOddsPct, 26.03); // 20 / (43.5 + 33.33)
  assert.equal(adj.oddsDiscountPct, 19.95);
  assert.equal(adj.callingRangeWideningPct, adj.oddsDiscountPct); // no x1.65
  assert.equal(adj.isEstimate, true);
  assert.match(adj.modelLine, /Rule Of Thumb/);
  // Stage and average stack no longer move the number.
  const other = computePkoBountyAdjustment({
    heroStackBb: 40, villainStackBb: 20, potBb: 23.5, callAmountBb: 20,
    startingStackBb: 100, villainBountyRatio: 1.0, totalRemainingBounties: 400, avgStackBb: 5,
  });
  assert.equal(other.bountyChipValueBb, adj.bountyChipValueBb);

  const engine = read('src/lib/training/pkoBountyIcmEngine.mjs');
  assert.doesNotMatch(engine, /0\.07 \* stageFactor/);
  assert.doesNotMatch(engine, /oddsDiscountPct \* 1\.65/);
  assert.doesNotMatch(engine, /clampFinite\(rawBf, 0\.5, 5\.0/);
  assert.match(engine, /poker\/tools\/icm-calculator\.mjs/);

  // Satellite preset (4 seats of $1,000, five left): Seat 1 v Seat 2 used to show the clamp, 5.00.
  const sat = { stacks: [20000, 18000, 15000, 12000, 10000], payouts: [1000, 1000, 1000, 1000] };
  const wantSat = bruteForceBubbleFactor(sat.stacks, sat.payouts, 0, 1);
  assert.equal(wantSat.toFixed(2), '5.90');
  const satMatrix = computePkoBubbleFactorMatrix(sat.stacks, [0, 0, 0, 0, 0], sat.payouts);
  close(satMatrix.matrix[0][1], wantSat, 5e-4);
  assert.ok(satMatrix.matrix[0][1] > 5);

  // Bounties in real dollars move the answer; the reference adds half the bounty to a win.
  const s = BUBBLE_PRESET.stacks;
  const p = BUBBLE_PRESET.payouts;
  const bf = (ratio) => computePkoBubbleFactorMatrix(s, s.map((_, i) => (i === 1 ? ratio * 50 : 50)), p, { bountyUnit: 'currency' }).matrix[0][1];
  close(bf(2), bruteForceBubbleFactor(s, p, 0, 1, 0.5 * 100), 5e-4);
  close(bf(0.25), bruteForceBubbleFactor(s, p, 0, 1, 0.5 * 12.5), 5e-4);
  assert.ok(bf(0.25) - bf(2) > 0.15, 'the bounty slider must move the bubble factor, not its third decimal');

  // The page passes dollars and says what the numbers are.
  const page = read('pages/hub/training/icm-calculator.js');
  assert.match(page, /pkoVillainBountyRatio \* startBounty/);
  assert.match(page, /bountyUnit: 'currency'/);
  assert.match(page, /PKO_CHIP_MODEL_LINE/);
  assert.match(page, /PKO_MATRIX_MODEL_LINE/);
  assert.match(page, /ICM_METHOD_LINE/);
  assert.match(page, /Bounty Chip Value \(Estimate\)/);
  assert.doesNotMatch(page, /Calling Range Widening/);
  assert.doesNotMatch(page, /PKO Bounty-Adjusted ICM Mode/);
  assert.match(read('src/components/seo/CompareMiniTryout.jsx'), /Chip EV Estimate/);
  assert.doesNotMatch(read('src/components/seo/CompareMiniTryout.jsx'), /Compute Exact Bounty Chip Value/);
  assert.match(read('pages/hub/training/tournament-prep.js'), /Chip EV Estimate/);
});

test('the engine pressure helper pays a busted player the next place and reports the real risk premium', () => {
  // Audit: 20 / 50 / 30 / 10 with 45k / 30k / 18k / 11k. The helper said BF 3.505 and
  // "risk premium" 71.5% because a bust was valued at $0 and the premium was (BF-1)/BF.
  const stacks = [20, 50, 30, 10];
  const want = bruteForceBubbleFactor(stacks, FT_PAYOUTS, 0, 1);
  assert.equal(want.toFixed(3), '1.900');
  const got = calculateICMPressure(20, stacks, FT_PAYOUTS, 4);
  close(got.bubbleFactor, want, 1e-9);
  close(got.riskPremium, want / (want + 1) - 0.5, 1e-9); // 15.5%
  assert.equal((got.riskPremium * 100).toFixed(1), '15.5');
});

// ---------------------------------------------------------------------------
// bubble-factor-calculator
// ---------------------------------------------------------------------------

test('pairwise bubble factor matches the brute-force reference on the default table', () => {
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      if (i === j) continue;
      close(pairwiseBubbleFactor(FT_STACKS, FT_PAYOUTS, i, j).bubbleFactor, bruteForceBubbleFactor(FT_STACKS, FT_PAYOUTS, i, j), 1e-9);
    }
  }
  const table = solveBubbleFactorTable({ stacks: FT_STACKS, payouts: FT_PAYOUTS });
  assert.equal(table.matrix[1][0].bubbleFactor.toFixed(2), '2.23');
  assert.equal(table.matrix[1][0].requiredEquityPct.toFixed(1), '69.0');
  assert.equal(table.matrix[0][1].bubbleFactor.toFixed(2), '1.37');
  assert.equal(table.matrix[0][1].requiredEquityPct.toFixed(1), '57.8');
  assert.equal(table.matrix[2][1].bubbleFactor.toFixed(2), '1.74');
  // 4 left for 3 paid: the busted player is paid 0, and that is still a real value.
  const bubble = { stacks: [60, 35, 30, 15], payouts: [50000, 30000, 20000, 0] };
  close(pairwiseBubbleFactor(bubble.stacks, bubble.payouts, 3, 0).bubbleFactor, bruteForceBubbleFactor(bubble.stacks, bubble.payouts, 3, 0), 1e-9);
  assert.deepEqual(parseBubbleFactorQuery({ p4: '0' }).payouts, [45000, 30000, 18000, 0]);
  assert.deepEqual(parseBubbleFactorQuery({}).stacks, [...BUBBLE_FACTOR_DEFAULTS.stacks]);
});

test('share card: a covered hero is paid 4th place, and the twin uses the page defaults', () => {
  // ?s1=32&s2=50... used to print "BF 3.61x - 78.3% Req Equity". Reference: 2.23x / 69.0%.
  const covered = computeValidatedSolvedSpot('bubble-factor-calculator', {
    s1: '32', s2: '50', s3: '22', s4: '8', p1: '45000', p2: '30000', p3: '18000', p4: '11000',
  });
  assert.equal(covered.statValue, 'BF 2.23x • 69.0% Req Equity');
  assert.equal(bruteForceBubbleFactor([32, 50, 22, 8], FT_PAYOUTS, 0, 1).toFixed(2), '2.23');
  // Only two stacks given: the other seats and the prizes are the PAGE defaults
  // (the twin used s4=13 and 42k/27k/18k/13k, and the route used 40/25/22/13).
  const partial = computeValidatedSolvedSpot('bubble-factor-calculator', { s1: '50', s2: '32' });
  assert.equal(partial.statValue, 'BF 1.37x • 57.8% Req Equity');
  assert.deepEqual(partial.normalizedQuery, { s1: 50, s2: 32, s3: 22, s4: 8, p1: 45000, p2: 30000, p3: 18000, p4: 11000 });
  // /tools/bubble-factor-calculator.md?s1=50&s2=32 used to print "BF 1.32x - 56.9%".
  const md = renderHubToolMarkdown('/tools/bubble-factor-calculator', { s1: '50', s2: '32' });
  assert.match(md, /BF 1\.37x • 57\.8% Req Equity/);
  assert.doesNotMatch(md, /1\.32x/);
  // The conversion table is computed: 1.35 / 2.35 = 57.4%, 4.5 / 5.5 = 81.8%.
  const rows = bubbleFactorEquityRows();
  assert.equal(rows.find((r) => r.bubbleFactor === 1.35).requiredEquityPct.toFixed(1), '57.4');
  assert.equal(rows.find((r) => r.bubbleFactor === 4.5).requiredEquityPct.toFixed(1), '81.8');
  assert.match(md, /\| \*\*2\.40x\*\* \| 70\.6% Equity \| \+20\.6% \|/);
});

test('!bf computes the bubble factor from ICM for the stacks typed', async () => {
  // Old replies: `!bf 40 25` 1.62x, `!bf 90 5` 1.62x, `!bf 10 11` 1.94x (two constants).
  const cases = [
    ['40 25', [40, 25, 22, 8], '1.35', '57.5'],
    ['90 5', [90, 5, 22, 8], '1.01', '50.4'],
    ['10 11', [10, 11, 22, 8], '1.49', '59.8'],
  ];
  for (const [q, stacks, bf, eq] of cases) {
    const want = bruteForceBubbleFactor(stacks, FT_PAYOUTS, 0, 1);
    assert.equal(want.toFixed(2), bf);
    const text = evaluateStreamCommand({ cmd: 'bf', q }).text;
    assert.ok(text.includes(`Bubble Factor = ${bf}x`), text);
    assert.ok(text.includes(`Required All-In Equity = ${eq}%`), text);
    assert.ok(text.includes('Others 22BB/8BB'), 'the reply names the table it used');
    assert.ok(text.includes('$45K/$30K/$18K/$11K'));
  }
  assert.equal(solveStreamBubbleFactor([40, 25, 30, 10]).stacks.join('/'), '40/25/30/10');
  const cmd = read('pages/api/stream/cmd.js');
  assert.doesNotMatch(cmd, /'1\.62' : '1\.94'/);
  // !icm quotes a computed example, not an editorial range.
  assert.doesNotMatch(cmd, /1\.65x-2\.40x/);
  assert.ok(evaluateStreamCommand({ cmd: 'icm', q: '' }).text.includes('2.23x Bubble Factor (Needs 69.0% Equity'));
  // MCP reads the same function.
  const tool = await mcp('calculate_bubble_factor_matrix', {});
  const p2v1 = tool.pairwise_bubble_factors.find((x) => x.hero.startsWith('Player 2') && x.villain.startsWith('Player 1'));
  assert.equal(p2v1.bubble_factor, 2.23);
  assert.equal(p2v1.required_all_in_equity_percent, 69);
});

// ---------------------------------------------------------------------------
// chop-calculator
// ---------------------------------------------------------------------------

test('chop: ICM chop, chip chop and the save deal against independent arithmetic', () => {
  const stacks = [450000, 320000, 210000, 120000];
  const payouts = [15000, 10000, 7000, 5000];
  const deal = solveChop({ stacks, payouts, save: 3000 });
  const icm = bruteForceIcm(stacks, payouts);
  deal.players.forEach((pl, i) => close(pl.icmChop, icm[i]));
  // Chip chop: 5,000 each, the other 17,000 by chip share. Seat 1: 5000 + 17000 x 450/1100 = 11,954.55.
  assert.equal(deal.players[0].chipChop.toFixed(2), '11954.55');
  // Save deal: jumps above 5,000 are 10,000 / 5,000 / 2,000 / 0 (17,000). Scaled by 14,000/17,000:
  // ladder 13,235.29 / 9,117.65 / 6,647.06 / 5,000, split by ICM.
  const scaled = payouts.map((p) => 5000 + (p - 5000) * (14000 / 17000));
  const saveIcm = bruteForceIcm(stacks, scaled);
  deal.players.forEach((pl, i) => close(pl.saveChop, saveIcm[i]));
  assert.deepEqual(deal.players.map((pl) => Math.round(pl.saveChop)), [9992, 9087, 8046, 6874]);
  close(deal.players.reduce((a, pl) => a + pl.saveChop, 0), 37000 - 3000);
  close(deal.players.reduce((a, pl) => a + pl.icmChop, 0), 37000);
  close(deal.players.reduce((a, pl) => a + pl.chipChop, 0), 37000);
  // No save: the save deal is the ICM chop. A save can never exceed the money above the smallest prize.
  const noSave = solveChop({ stacks, payouts });
  noSave.players.forEach((pl) => assert.equal(pl.saveChop, pl.icmChop));
  assert.equal(solveChop({ stacks, payouts, save: 999999 }).saveAmount, 17000);
  // Heads-up, ICM equals chip chop: 10,000 + 5,000 x 2/3 = 13,333.33.
  const hu = solveChop({ stacks: [2, 1], payouts: [15000, 10000] });
  close(hu.players[0].icmChop, 13333.333333, 1e-4);
  close(hu.players[0].chipChop, 13333.333333, 1e-4);
});

test('chop twins: the Markdown table, !chop, the MCP save deal and the share card are the module', async () => {
  // Markdown "Exact ICM Chop" table was typed in: $38,333.33 / $33,214.29 / $28,452.38.
  const ref = bruteForceIcm([500000, 300000, 200000], [50000, 30000, 20000]);
  assert.deepEqual(ref.map((v) => v.toFixed(2)), ['38392.86', '32750.00', '28857.14']);
  const md = renderChopCalculatorMarkdown({});
  assert.match(md, /\| \*\*Seat 1\*\* \| 500,000 \(50\.0%\) \| \$50,000 \(1st\) \| \$38,392\.86 \| \$40,000\.00 \| -\$1,607\.14 \|/);
  assert.match(md, /\$32,750\.00/);
  assert.match(md, /\$28,857\.14/);
  for (const stale of ['38,333.33', '33,214.29', '28,452.38']) assert.ok(!md.includes(stale), stale);
  // The table follows the parameters (it used to print the 500k rows for any stacks).
  const mdBig = renderChopCalculatorMarkdown({ stacks: '900000,50000,50000', payouts: '50000,30000,20000' });
  assert.match(mdBig, /\| \*\*Seat 1\*\* \| 900,000 \(90\.0%\) \| \$50,000 \(1st\) \| \$47,947\.37 \|/);
  assert.ok(!mdBig.includes('500,000 (50.0%)'));

  // !chop: 900k / 50k / 50k used to pay P1 $53,700, above the $50,000 first prize.
  const big = bruteForceIcm([900000, 50000, 50000], [50000, 30000, 20000]);
  assert.equal(Math.round(big[0]), 47947);
  const text = evaluateStreamCommand({ cmd: 'chop', q: '900000,50000,50000 50000,30000,20000' }).text;
  assert.ok(text.includes('ICM Chop (P1: $47947, P2: $26026, P3: $26026)'), text);
  assert.ok(evaluateStreamCommand({ cmd: 'chop', q: '500000,300000,200000 50000,30000,20000' }).text.includes('P1: $38393, P2: $32750, P3: $28857'));
  assert.doesNotMatch(read('pages/api/stream/cmd.js'), /Math\.pow\(share, 0\.82\)/);

  // MCP save figure used to be a chip chop of the surplus minus the save: 10,727.27.
  const tool = await mcp('calculate_tournament_chop', {
    stacks: [450000, 320000, 210000, 120000], payouts: [15000, 10000, 7000, 5000], saveAmount: 3000,
  });
  assert.deepEqual(tool.players.map((pl) => pl.save_amount_chop_dollars), [9992.43, 9086.81, 8046.27, 6874.49]);
  assert.equal(tool.players[0].chip_chop_dollars, 11954.55);
  assert.equal(tool.icm_method, 'exact');

  // Share card: "Chip Chop" is the chip chop (it used to print the save-reduced $10727.27 under that name).
  const spot = computeValidatedSolvedSpot('chop-calculator', {
    stacks: '450000,320000,210000,120000', payouts: '15000,10000,7000,5000', save: '3000',
  });
  assert.match(spot.summaryText, /P1 ICM \$11062\.23 \(Chip Chop \$11954\.55, Save Deal \$9992\.43\)/);

  // Page benchmark row is computed: a 55% leader gets 33.0% by ICM and 38.8% by chip chop
  // (the typed row said 38.5% to 41.2% and 46.0% to 50.5%).
  const leader = chopBenchmarkRows()[1];
  assert.match(leader.icmShare, /\$12,205 \(33\.0% Of Pool\)/);
  assert.match(leader.chipChopShare, /\$14,350 \(38\.8% Of Pool\)/);
  close(bruteForceIcm([55, 15, 15, 15], [15000, 10000, 7000, 5000])[0], 12205, 1);
  const page = read('pages/tools/chop-calculator.js');
  assert.doesNotMatch(page, /38\.5% To 41\.2%/);
  assert.doesNotMatch(page, /function computeExactIcmEquities/);
  assert.match(page, /CHOP_METHOD_LINE/);
});

// ---------------------------------------------------------------------------
// m-ratio-calculator
// ---------------------------------------------------------------------------

test('M-ratio: formulas by hand, and one zone boundary rule on every surface', async () => {
  // 24,000 at 400/800/800, 9-handed, average 60,000:
  // orbit = 2,000; M = 12; effective M = 12 x 0.9 = 10.8; Q = 0.4; hands = 12 x 9 = 108.
  const m = solveMRatio({ stack: 24000, sb: 400, bb: 800, ante: 800, players: 9, avg: 60000, handsPerHour: 27 });
  assert.equal(m.orbitCost, 2000);
  close(m.mRatio, 12);
  close(m.effectiveM, 10.8);
  close(m.qRatio, 0.4);
  close(m.handsBeforeBlindOut, 108);
  close(m.minutesBeforeBlindOut, 240); // 108 hands at 27 an hour
  // An ante of 0 is a value: orbit = 400 + 800.
  assert.equal(solveMRatio({ stack: 24000, sb: 400, bb: 800, ante: 0 }).orbitCost, 1200);

  // A boundary belongs to the higher zone.
  assert.equal(harringtonZone(20).id, 'green');
  assert.equal(harringtonZone(19.999).id, 'yellow');
  assert.equal(harringtonZone(10).id, 'yellow');
  assert.equal(harringtonZone(9.999).id, 'orange');
  assert.equal(harringtonZone(6).id, 'orange');
  assert.equal(harringtonZone(5.999).id, 'red');
  assert.equal(harringtonZone(1).id, 'red');
  assert.equal(harringtonZone(0.999).id, 'dead');
  assert.deepEqual(HARRINGTON_ZONES.map((z) => z.min), [20, 10, 6, 1, 0]);
  // Reference rows are derived: with a big blind ante an orbit is 2.5 big blinds, so M 10 = 25 BB.
  assert.equal(zoneReferenceRows()[1].approxBb, '25 To Under 50 Big Blinds');

  // Audit spot: 20,000 at 400/800/800, 10-handed, M = 10.0. The page said Orange; every surface now says Yellow.
  const at10 = { stack: 20000, sb: 400, bb: 800, ante: 800, players: 10 };
  assert.equal(solveMRatio(at10).zone.id, 'yellow');
  const strQ = Object.fromEntries(Object.entries(at10).map(([k, v]) => [k, String(v)]));
  assert.match(computeValidatedSolvedSpot('m-ratio-calculator', strQ).statValue, /Eff M = 10\.0 \(Yellow Zone\)/);
  assert.match((await mcp('calculate_tournament_m_ratio', at10)).harrington_zone, /^Yellow Zone/);
  assert.ok(evaluateStreamCommand({ cmd: 'mratio', q: '20000 400 800 800 10' }).text.includes('= 10.0 (Yellow Zone)'));
  assert.match(renderMRatioCalculatorMarkdown(at10), /Effective M Is 10\.00 \(Yellow Zone\)/);
  assert.match(renderHubToolMarkdown('/tools/m-ratio-calculator', strQ), /Harrington Zone Verdict\*\*: \*\*Yellow Zone\*\*/);
  const page = read('pages/tools/m-ratio-calculator.js');
  assert.doesNotMatch(page, /effectiveM <= 10/);
  assert.doesNotMatch(page, /effectiveM <= 20/);
  assert.match(page, /M_RATIO_METHOD_LINE/);
  // Every input the page restores is written back to the URL.
  assert.match(page, /level: levelMins,/);
  assert.match(page, /hph: handsPerHour,/);

  // The route honours the page's `avg` key: it used to print "Q-Ratio Is 0.69" (default 35,000).
  const md = renderHubToolMarkdown('/tools/m-ratio-calculator', { stack: '24000', sb: '400', bb: '800', ante: '800', players: '9', avg: '60000' });
  assert.match(md, /Q-Ratio Is 0\.40/);
  assert.doesNotMatch(md, /Q-Ratio Is 0\.69/);
  // No average stack, no Q-ratio: the MCP tool no longer invents one from stack x 1.4.
  assert.equal((await mcp('calculate_tournament_m_ratio', at10)).q_ratio, null);
  assert.equal((await mcp('calculate_tournament_m_ratio', { ...at10, average_stack: 40000 })).q_ratio, 0.5);
});

// ---------------------------------------------------------------------------
// blind-structure-calculator
// ---------------------------------------------------------------------------

test('blind structure: the finish level is a real level, and the target hours set the ladder', () => {
  const inputs = [
    {},
    { players: 80, stack: 30000, mins: 30, hours: 4 }, // the old 80-player preset
    { players: 80, stack: 30000, mins: 30, hours: 10 },
    { players: 200, stack: 20000 },
    { players: 9, stack: 10000, mins: 15, hours: 3 },
    { players: 27, hours: 5 },
    { players: 500, stack: 50000, mins: 40, hours: 14 },
    { players: 6, stack: 5000, mins: 10, hours: 2, ante: 'none' },
  ];
  for (const input of inputs) {
    const plan = buildBlindSchedule(input);
    const label = JSON.stringify(input);
    // Strictly rising, payable with the chips in play.
    plan.schedule.forEach((l, i) => {
      if (i > 0) assert.ok(l.bb > plan.schedule[i - 1].bb, `${label}: level ${l.level} must rise`);
      assert.equal(l.sb % 100, 0);
      assert.equal(l.bb % 100, 0);
      assert.ok(l.sb <= l.bb / 2 && l.sb >= 100);
      assert.equal(l.ante, plan.useBbAnte ? l.bb : 0);
      assert.equal(l.orbitCost, l.sb + l.bb + l.ante);
    });
    // Independent finish rule: the FIRST level with chips in play / big blind <= 25, and it exists.
    const chips = plan.players * plan.startingStack;
    const first = plan.schedule.find((l) => chips / l.bb <= FINISH_BIG_BLINDS_IN_PLAY);
    assert.ok(first, `${label}: the ladder must reach the finish big blind`);
    assert.equal(plan.finishLevel, first.level, label);
    assert.ok(plan.finishBbsInPlay <= 25, label);
    assert.equal(plan.playMinutesToFinish, plan.finishLevel * plan.levelMinutes);
    // Colour-up, checked independently: after a denomination leaves, every later
    // blind and ante is a whole number of the next denomination up.
    plan.colorUps.forEach((c, d) => {
      const next = CHIP_DENOMINATIONS[d + 1];
      if (c.removeAfterLevel === null || !next) return;
      for (const l of plan.schedule.filter((row) => row.level > c.removeAfterLevel)) {
        for (const amount of [l.sb, l.bb, l.ante]) {
          assert.equal(amount % next.value, 0, `${label}: ${c.value} chips removed after level ${c.removeAfterLevel} but level ${l.level} needs them`);
        }
      }
      assert.ok(plan.schedule[c.removeAfterLevel - 1].breakAfter, 'chips come off at a break');
    });
    assert.equal(plan.chips.totalValue, plan.startingStack, label);
  }

  // Audit: the 80-player preset reported "Level 18 (~9.0 Hrs)" with 53 big blinds still in play.
  const old = buildBlindSchedule({ players: 80, stack: 30000, mins: 30, hours: 10 });
  assert.equal(old.finishLevel, 20); // 10 hours of 30-minute levels
  assert.equal(old.finishBbsInPlay, 24); // 2,400,000 / 100,000
  assert.equal(old.playMinutesToFinish, 600);
  // Audit: 200 players x 20,000 had 133 big blinds in play at the reported finish.
  assert.ok(buildBlindSchedule({ players: 200, stack: 20000 }).finishBbsInPlay <= 25);

  // Target hours is a live input: 4 hours of 20-minute levels = 12 levels, 6 hours = 18.
  assert.equal(buildBlindSchedule({ hours: 4 }).finishLevel, 12);
  assert.equal(buildBlindSchedule({ hours: 6 }).finishLevel, 18);
  assert.notDeepEqual(
    buildBlindSchedule({ hours: 4 }).schedule.map((l) => l.bb),
    buildBlindSchedule({ hours: 6 }).schedule.map((l) => l.bb),
  );
  // When the slowest chip-friendly ladder finishes early, the module says so instead of hiding it.
  const early = buildBlindSchedule({ players: 9, stack: 10000, mins: 15, hours: 4 });
  assert.ok(early.minutesVersusTarget < 0);
  assert.equal(early.levelMinutesToFillTarget, 20); // 240 minutes over 12 levels

  // Starting chips: ten 100s, eight 500s, ten 1,000s and one 5,000 make 20,000 with 29 chips.
  const chips = startingChipBreakdown(20000);
  assert.deepEqual(chips.rows.map((r) => r.count), [10, 8, 10, 1]);
  assert.equal(chips.totalChips, 29);
  assert.deepEqual(startingChipBreakdown(10000).rows.map((r) => r.count), [10, 8, 5, 0]);
});

test('blind structure twins: page, Markdown, share card and MCP emit the same ladder', async () => {
  // Audit: a 10,000 stack gave three different schedules on three surfaces.
  const args = { players: 18, stack: 10000, mins: 20, hours: 4, ante: 'bba' };
  const plan = buildBlindSchedule(args);
  const tool = await mcp('generate_blind_structure', { players: 18, starting_stack: 10000, level_minutes: 20, target_hours: 4, ante_format: 'bba' });
  assert.deepEqual(
    tool.schedule.map((l) => [l.level, l.small_blind, l.big_blind, l.big_blind_ante]),
    plan.schedule.map((l) => [l.level, l.sb, l.bb, l.ante]),
  );
  assert.equal(tool.estimated_finish_level, plan.finishLevel);
  assert.equal(tool.starting_big_blinds, 50); // 10,000 / 200
  const md = renderBlindStructureCalculatorMarkdown({ players: 18, startingStack: 10000, levelMinutes: 20, targetHours: 4 });
  for (const l of plan.schedule) {
    assert.ok(
      md.includes(`| ${l.sb.toLocaleString('en-US')} | ${l.bb.toLocaleString('en-US')} | ${l.ante.toLocaleString('en-US')} | ${l.orbitCost.toLocaleString('en-US')} |`),
      `Markdown is missing level ${l.level}`,
    );
  }
  assert.ok(md.includes(`| Level ${plan.finishLevel} (Estimated Finish) |`));
  const spot = computeValidatedSolvedSpot('blind-structure-calculator', { players: '18', hours: '4', stack: '10000', mins: '20' });
  assert.ok(spot.statValue.includes(`Est Finish Level ${plan.finishLevel}`));
  assert.doesNotMatch(spot.statLabel, /TDA/);

  // The .md route reads the page's URL keys: ?stack=40000&mins=30&ante=none used to print
  // a 20,000 stack, 20-minute levels and a big blind ante.
  const routeMd = renderHubToolMarkdown('/tools/blind-structure-calculator', { players: '18', hours: '4', stack: '40000', mins: '30', ante: 'none' });
  assert.match(routeMd, /40,000 Starting Stack/);
  assert.match(routeMd, /With 30-Minute Levels/);
  assert.match(routeMd, /\| Level 1 \| 100 \| 200 \| 0 \| 300 \|/);
  assert.match(routeMd, /\| Level 2 \| [\d,]+ \| [\d,]+ \| 0 \|/);
  // `no-ante` (the page state) and `none` (the URL value) both switch the ante off.
  assert.equal(buildBlindSchedule({ ante: 'no-ante' }).useBbAnte, false);
  assert.equal(buildBlindSchedule({ ante: 'none' }).useBbAnte, false);
  assert.equal(buildBlindSchedule({ ante: 'bba' }).useBbAnte, true);

  const page = read('pages/tools/blind-structure-calculator.js');
  assert.doesNotMatch(page, /BASE_BLIND_PROGRESSION/);
  assert.doesNotMatch(page, /TDA_CHIP_DISTRIBUTION/);
  assert.doesNotMatch(page, /End Of Level 6 \(Before 500\/1,000\)/);
  assert.doesNotMatch(page, /schedule\[schedule\.length - 1\]/);
  assert.doesNotMatch(page, /25% And 50% Per Level/);
  assert.match(page, /Target Hours Of Play/);
  assert.match(page, /setTargetHours\(Number\(e\.target\.value\)\)/);
  assert.match(page, /BLIND_STRUCTURE_METHOD_LINE/);
  assert.doesNotMatch(read('src/lib/seo/markdownIngestion.mjs'), /End Of Level 10 \(Before 1,500\/3,000\)/);
});

// ---------------------------------------------------------------------------
// Every twin imports the module; the records exist
// ---------------------------------------------------------------------------

test('every surface imports the shared modules', () => {
  const wants = {
    'pages/tools/chop-calculator.js': ['poker/tools/chop-calculator.mjs'],
    'pages/tools/bubble-factor-calculator.js': ['poker/tools/bubble-factor-calculator.mjs'],
    'pages/tools/m-ratio-calculator.js': ['poker/tools/m-ratio-calculator.mjs'],
    'pages/tools/blind-structure-calculator.js': ['poker/tools/blind-structure-calculator.mjs'],
    'pages/hub/training/icm-calculator.js': ['poker/tools/icm-calculator.mjs'],
    'src/lib/poker/tournamentEquity.js': ['./tools/icm-calculator.mjs'],
    'src/lib/training/pkoBountyIcmEngine.mjs': ['poker/tools/icm-calculator.mjs'],
    'src/lib/seo/markdownIngestion.mjs': [
      'poker/tools/icm-calculator.mjs', 'poker/tools/chop-calculator.mjs', 'poker/tools/m-ratio-calculator.mjs', 'poker/tools/blind-structure-calculator.mjs',
    ],
    'src/lib/seo/solvedSpotEngine.js': [
      'poker/tools/icm-calculator.mjs', 'poker/tools/chop-calculator.mjs', 'poker/tools/m-ratio-calculator.mjs',
      'poker/tools/blind-structure-calculator.mjs', 'poker/tools/bubble-factor-calculator.mjs',
    ],
    'src/lib/mcp/mcpServer.mjs': [
      'poker/tools/icm-calculator.mjs', 'poker/tools/chop-calculator.mjs', 'poker/tools/m-ratio-calculator.mjs',
      'poker/tools/blind-structure-calculator.mjs', 'poker/tools/bubble-factor-calculator.mjs',
    ],
    'pages/api/stream/cmd.js': ['poker/tools/chop-calculator.mjs', 'poker/tools/m-ratio-calculator.mjs', 'poker/tools/bubble-factor-calculator.mjs'],
    'pages/api/hub-tool-markdown.js': ['poker/tools/m-ratio-calculator.mjs', 'poker/tools/bubble-factor-calculator.mjs'],
  };
  for (const [file, modules] of Object.entries(wants)) {
    const src = read(file);
    for (const mod of modules) {
      assert.ok(new RegExp(`from '[^']*${mod.replace(/[./]/g, '\\$&')}'`).test(src), `${file} must import ${mod}`);
    }
  }
  // The bubble factor page no longer carries its own four-handed bust handling.
  assert.doesNotMatch(read('pages/tools/bubble-factor-calculator.js'), /computeMalmuthHarvilleIcm/);
  // The shared files' per-surface formulas for these tools are gone.
  const spot = read('src/lib/seo/solvedSpotEngine.js');
  // The share-card engine no longer keeps a private ICM routine beside the shared module.
  assert.doesNotMatch(spot, /function computeMalmuthHarvilleIcm/);
  assert.doesNotMatch(spot, /const count = Math\.min\(stacks\.length, payouts\.length\);/);
  assert.doesNotMatch(spot, /clampNum\(q\.p1, 10, 100000000, 42000\)/);
  const mcpSrc = read('src/lib/mcp/mcpServer.mjs');
  assert.doesNotMatch(mcpSrc, /minPayout \+ distributableSurplus \* chipShare/);
  assert.doesNotMatch(mcpSrc, /const scale = Math\.max\(1, Math\.round\(startingStack \/ 20000\)\);/);
});

test('method and correction records cover the batch', async () => {
  const methods = (await import('../src/content/tools/methods/A2.mjs')).default;
  const slugs = ['icm-calculator', 'chop-calculator', 'bubble-factor-calculator', 'm-ratio-calculator', 'blind-structure-calculator'];
  for (const slug of slugs) {
    assert.ok(methods[slug], `method record for ${slug}`);
    for (const key of ['method', 'notModelled']) {
      assert.equal(typeof methods[slug][key], 'string');
      assert.ok(methods[slug][key].length > 20 && methods[slug][key].length < 220, `${slug}.${key} length ${methods[slug][key].length}`);
      assert.doesNotMatch(methods[slug][key], /[\u2014\u2013]/);
    }
  }
  const corrections = (await import('../src/content/corrections/A2.mjs')).default;
  assert.equal(corrections.length, 5);
  for (const c of corrections) {
    assert.equal(c.date, '2026-12-17');
    assert.equal(c.guard, '__tests__/calculator-audit-A2.law.test.mjs');
    assert.ok(c.affected.every((a) => slugs.includes(a.replace('/tools/', ''))));
    for (const key of ['id', 'title', 'whatWasWrong', 'whatItSaysNow']) assert.ok(c[key] && !/[\u2014\u2013]/.test(c[key]));
  }
});
