/**
 * LAW: the shot-taking, poker-tax and promo-EV calculators each have ONE pure
 * module (src/lib/poker/tools/<slug>.mjs) and every surface that prints their
 * numbers imports it.
 *
 * Why this exists: the 2026-12-17 calculator audit (report E) found
 *   - shot-taking: a "stick probability" with a hidden 88 standard deviation,
 *     a made-up 0.85 fallback and a 5%-95% clamp, three different move-down
 *     floors and two rebuild-hours formulas across page, engine and MCP;
 *   - poker-tax: the whole poker profit taxed at the single top bracket rate
 *     (40,000 other income + 26,000 profit showed $5,720; bracket by bracket
 *     it is $5,005), and an MCP handler that turned `losses: 0` into 22,000;
 *   - promo-ev: five surfaces with five models, typed-in qualifier odds
 *     (1 in 68,000 for quad 8s beaten; the exact showdown ceiling 9-handed is
 *     1 in 238,294) and a breakeven table 4x to 23x away from the tool's own
 *     formula.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  SHOT_TAKING_DEFAULTS,
  reachTargetBeforeFloorProbability,
  riskOfRuinProbability,
  shotReferenceRows,
  solveShotPlan,
} from '../src/lib/poker/tools/shot-taking-calculator.mjs';
import {
  POKER_TAX_ILLUSTRATIVE_FIGURES,
  POKER_TAX_ILLUSTRATIVE_LINE,
  POKER_TAX_LOSS_RULE_LINE,
  POKER_TAX_MODEL_LINE,
  POKER_TAX_W2G_CONFIRM_LINE,
  estimatePokerTax,
  progressiveTax,
  taxYearLabel,
} from '../src/lib/poker/tools/poker-tax-calculator.mjs';
import {
  BBJ_QUALIFIER_TIERS,
  PROMO_EV_ODDS_LABEL,
  bbjHitProbability,
  formatOneIn,
  formatPromoMoney,
  promoEvBenchmarkRows,
  resolveBbjTierId,
  solvePromoEv,
} from '../src/lib/poker/tools/promo-ev-calculator.mjs';
import { BBJ_QUALIFIER_ODDS_DATA } from '../src/lib/poker/tools/bbjQualifierOdds.data.mjs';
import {
  BBJ_TIER_DEFINITIONS,
  BBJ_TOTAL_TWO_PLAYER_DEALS,
  enumerateBbjQualifierCounts,
  qualifyingPairCountsOnBoard,
} from '../src/lib/poker/tools/bbjQualifierEnumeration.mjs';
import { computeValidatedSolvedSpot } from '../src/lib/seo/solvedSpotEngine.js';
import { executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { renderPokerTaxCalculatorMarkdown, renderPromoEvCalculatorMarkdown } from '../src/lib/seo/markdownIngestion.mjs';
import { evaluateStreamCommand } from '../pages/api/stream/cmd.js';
import { renderHubToolMarkdown } from '../pages/api/hub-tool-markdown.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b} (eps ${eps})`);
const mcp = async (name, args) => JSON.parse((await executeMcpTool(name, args)).content[0].text);

const SURFACES = {
  markdown: 'src/lib/seo/markdownIngestion.mjs',
  engine: 'src/lib/seo/solvedSpotEngine.js',
  mcp: 'src/lib/mcp/mcpServer.mjs',
  cmd: 'pages/api/stream/cmd.js',
  route: 'pages/api/hub-tool-markdown.js',
};

/* ───────────────────────────── SHOT-TAKING ───────────────────────────── */

/**
 * Independent reference: solve the boundary value problem the formula comes
 * from, (s^2 / 2) u'' + w u' = 0 with u(-down) = 0 and u(up) = 1, by finite
 * differences on a grid (Thomas algorithm). u(0) is the stick probability.
 */
function stickByFiniteDifferences(wr, sd, down, up, cellsPerUnit = 4) {
  const n = Math.round((down + up) * cellsPerUnit);
  const h = (down + up) / n;
  const diffusion = (sd * sd) / 2 / (h * h);
  const drift = wr / (2 * h);
  const lower = diffusion - drift;
  const upper = diffusion + drift;
  const diag = -2 * diffusion;
  // Unknowns u[1..n-1]; u[0] = 0, u[n] = 1.
  const c = new Float64Array(n);
  const d = new Float64Array(n);
  for (let i = 1; i < n; i += 1) {
    const rhs = i === n - 1 ? -upper : 0;
    const denom = diag - lower * (i > 1 ? c[i - 1] : 0);
    c[i] = upper / denom;
    d[i] = (rhs - lower * (i > 1 ? d[i - 1] : 0)) / denom;
  }
  // The boundary value u[n] = 1 is already on the right-hand side of row n - 1.
  const u = new Float64Array(n + 1);
  u[n - 1] = d[n - 1];
  for (let i = n - 2; i >= 1; i -= 1) u[i] = d[i] - c[i] * u[i + 1];
  return u[Math.round(down * cellsPerUnit)];
}

test('shot-taking: stick probability matches a finite-difference solve of the Brownian barrier problem', () => {
  const cases = [
    [4.5, 85, 300, 500],
    [6, 85, 300, 500],
    [3, 100, 400, 500],
    [0, 85, 300, 500],
    [-2, 85, 300, 500],
    [12, 70, 100, 800],
    [0.2, 88, 100, 500],
  ];
  for (const [wr, sd, down, up] of cases) {
    close(reachTargetBeforeFloorProbability(wr, sd, down, up), stickByFiniteDifferences(wr, sd, down, up), 2e-4);
  }
});

test('shot-taking: the stated closed form, the zero-winrate case and the no-target limit', () => {
  // Closed form typed out directly from the stated formula.
  const w = 4.5; const s = 85; const a = 300; const b = 500;
  const direct = (1 - Math.exp((-2 * w * a) / (s * s))) / (1 - Math.exp((-2 * w * (a + b)) / (s * s)));
  close(reachTargetBeforeFloorProbability(w, s, a, b), direct, 1e-12);
  // w = 0: a / (a + b) = 300 / 800.
  close(reachTargetBeforeFloorProbability(0, s, a, b), 0.375, 1e-12);
  // Continuous through zero.
  close(reachTargetBeforeFloorProbability(1e-9, s, a, b), 0.375, 1e-6);
  close(reachTargetBeforeFloorProbability(-1e-9, s, a, b), 0.375, 1e-6);
  // With the target infinitely far away, failing the shot is plain risk of
  // ruin from a bankroll of `a`: exp(-2 w a / s^2).
  close(1 - reachTargetBeforeFloorProbability(w, s, a, 1e9), riskOfRuinProbability(w, s, a), 1e-9);
  // A losing player never escapes ruin.
  assert.equal(riskOfRuinProbability(0, s, a), 1);
  assert.equal(riskOfRuinProbability(-3, s, a), 1);
});

test('shot-taking: no hidden 88, no 0.85 fallback, no 5%-95% clamp (audit examples)', () => {
  // Audit: a shot winrate of 0 or -2 showed "15.0%" (the invented 0.85).
  // Model: 3 buy-ins down, 5 up, w = 0 gives 300 / 800 = 37.5%.
  close(solveShotPlan({ wrShot: 0 }).stickProbability, 0.375, 1e-12);
  assert.ok(solveShotPlan({ wrShot: -2 }).stickProbability < 0.375);
  // Audit: wrShot 30 with 15 buy-ins was clamped to 95.0%. Unclamped it is above 99%.
  assert.ok(solveShotPlan({ bankroll: 100000, wrShot: 30, stopLossBi: 15 }).stickProbability > 0.99);
  // Audit: wrShot 0.2 with a 1 buy-in stop was clamped to exactly 5% failure-complement.
  const thin = solveShotPlan({ wrShot: 0.2, stopLossBi: 1 }).stickProbability;
  close(thin, reachTargetBeforeFloorProbability(0.2, 85, 100, 500), 1e-12);
  // The standard deviation is an input and moves the answer.
  assert.notEqual(solveShotPlan({ sdBb100: 60 }).stickProbability, solveShotPlan({ sdBb100: 120 }).stickProbability);
  assert.equal(SHOT_TAKING_DEFAULTS.sdBb100, 85);
});

test('shot-taking: one move-down floor and one rebuild formula on every surface', async () => {
  // Audit: $2,000 bankroll, $500 base buy-in, $1,000 shot buy-in, 3 buy-ins.
  // Page said $2,500, engine $0, MCP $10,000. The stop-loss ($3,000) is more
  // than the bankroll, so there is no floor.
  const plan = solveShotPlan({ bankroll: 2000, baseBb: 5, shotBb: 10, stopLossBi: 3 });
  assert.equal(plan.affordable, false);
  assert.equal(plan.moveDownFloorDollars, 0);
  const viaMcp = await mcp('calculate_bankroll_shot_taking_plan', {
    current_bankroll_dollars: 2000, current_stake_buyin_dollars: 500, target_stake_buyin_dollars: 1000, shot_buyins_allocated: 3,
  });
  assert.equal(viaMcp.mandatory_move_down_bankroll_dollars, 0);
  assert.equal(viaMcp.shot_is_affordable, false);
  const viaEngine = computeValidatedSolvedSpot('shot-taking-calculator', { bankroll: '2000', baseBb: '5', shotBb: '10', stopLossBi: '3' });
  assert.ok(viaEngine.statValue.includes('Not Affordable'), viaEngine.statValue);

  // Affordable case: floor = bankroll - stop-loss, identical everywhere.
  // 12,000 - 3 x 500 = 10,500.
  const ok = solveShotPlan({ bankroll: 12000, baseBb: 3, shotBb: 5, stopLossBi: 3 });
  assert.equal(ok.moveDownFloorDollars, 10500);
  const okMcp = await mcp('calculate_bankroll_shot_taking_plan', {});
  assert.equal(okMcp.mandatory_move_down_bankroll_dollars, 10500);
  assert.ok(computeValidatedSolvedSpot('shot-taking-calculator', { bankroll: '12000', baseBb: '3', shotBb: '5' }).statValue.includes('$10,500 Floor'));
  assert.ok(evaluateStreamCommand({ cmd: 'shot', q: '12000 300 500' }).text.includes('Move Down At $10,500'));

  // Audit: online preset ($5,000, 100NL to 200NL, 4 buy-ins, 5.5 BB/100) was
  // 73 hours on the page and 485 in the engine. Hands per hour is an input:
  // $800 / (5.5 / 100 x 200 hands x $1) = 72.7 hours; at 30 hands it is 484.8.
  close(solveShotPlan({ bankroll: 5000, baseBb: 1, shotBb: 2, stopLossBi: 4, wrBase: 5.5, handsPerHour: 200 }).rebuildHours, 800 / 11, 1e-9);
  close(solveShotPlan({ bankroll: 5000, baseBb: 1, shotBb: 2, stopLossBi: 4, wrBase: 5.5, handsPerHour: 30 }).rebuildHours, 800 / 1.65, 1e-9);
  const shared = computeValidatedSolvedSpot('shot-taking-calculator', { bankroll: '5000', baseBb: '1', shotBb: '2', stopLossBi: '4', wrBase: '5.5', wrShot: '3', hph: '200' });
  assert.ok(shared.summaryText.includes('Rebuild 73 Hours'), shared.summaryText);
  assert.equal(solveShotPlan({ wrBase: 0 }).rebuildHours, null);
  // Zero is a value on a shared link.
  assert.ok(computeValidatedSolvedSpot('shot-taking-calculator', { bankroll: '15000', baseBb: '5', shotBb: '10', wrShot: '0' }).summaryText.includes('37.5% To Gain 5 Shot Buy-Ins'));
});

test('shot-taking: reference table is generated and every surface imports the module', () => {
  const page = read('pages/tools/shot-taking-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/shot-taking-calculator\.mjs'/);
  assert.match(page, /shotReferenceRows\(\)/);
  assert.match(page, /SHOT_TAKING_MODEL_LINE/);
  for (const key of ['sd', 'hph', 'targetBi']) assert.match(page, new RegExp(`\\{ bankroll, baseBb, shotBb, stopLossBi, wrBase, wrShot, sd, hph, targetBi \\}`), key);
  for (const retired of ['sdBb100 = 88', ': 0.85;', 'Math.min(0.95, Math.max(0.05', 'safeBaseBb >= 2 ? 30 : 200', 'Approx 50 Live Hours', 'Exceeds 25%', 'baseBuyInDollars * 5']) {
    assert.ok(!page.includes(retired), `page still contains: ${retired}`);
  }
  for (const key of ['engine', 'mcp', 'cmd', 'route']) {
    assert.match(read(SURFACES[key]), /poker\/tools\/shot-taking-calculator\.mjs'/, `${key} must import the shot-taking module`);
  }
  assert.ok(!read(SURFACES.engine).includes('Math.max(0, bankroll - stopLossDollars)'));
  assert.ok(!read(SURFACES.mcp).includes('Math.max(baseBuyin * 20, currentBr - shotBudgetDollars)'));
  assert.ok(!read(SURFACES.cmd).includes('Math.max(baseBi * 20, br - 3 * targetBi)'));
  assert.ok(!read(SURFACES.route).includes('<1% Combined RoR'));
  // The Markdown table prints the module's own rows.
  const md = renderHubToolMarkdown('/tools/shot-taking-calculator', {});
  for (const { scenario, plan } of shotReferenceRows()) {
    assert.ok(md.includes(scenario.label));
    assert.ok(md.includes(`$${Math.round(plan.moveDownFloorDollars).toLocaleString('en-US')}`));
    assert.ok(md.includes(`${Math.round(plan.rebuildHours).toLocaleString('en-US')} Hours`));
  }
});

/* ────────────────────────────── POKER TAX ────────────────────────────── */

/** Independent reference: integrate the marginal rate in $25 slabs (every threshold is a multiple of 25). */
function taxBySlabs(income) {
  const rateAt = (x) => POKER_TAX_ILLUSTRATIVE_FIGURES.incomeTaxBrackets.find((b) => x <= b.upTo).rate;
  let tax = 0;
  for (let x = 0; x < income; x += 25) tax += Math.min(25, income - x) * rateAt(x + 12.5);
  return tax;
}

test('poker-tax: progressive tax matches a slab-by-slab integration', () => {
  for (const income of [0, 5000, 12400, 12425, 50400, 66000, 105700, 111000, 201775, 210000, 256225, 640600, 750000]) {
    close(progressiveTax(income), taxBySlabs(income), 1e-6);
  }
});

test('poker-tax: tax on poker is incremental, not profit times the top rate (audit table)', () => {
  // Tax year 2026, single filer: 10% to 12,400; 12% to 50,400; 22% to 105,700;
  // 24% to 201,775; 32% to 256,225; 35% to 640,600; 37% above.
  // 40,000 other + 26,000 poker. Old: 26,000 x 22% = 5,720.
  // Incremental: (50,400 - 40,000) x 12% + (66,000 - 50,400) x 22% = 1,248 + 3,432 = 4,680.
  assert.equal(estimatePokerTax({ wins: 26000, losses: 0, otherIncome: 40000 }).federalIncomeTaxOnPoker, 4680);
  // 85,000 + 26,000. Old 6,240. (105,700 - 85,000) x 22% + (111,000 - 105,700) x 24% = 4,554 + 1,272 = 5,826.
  assert.equal(estimatePokerTax({ wins: 26000, losses: 0, otherIncome: 85000 }).federalIncomeTaxOnPoker, 5826);
  // 90,000 + 120,000. Old 38,400. (105,700 - 90,000) x 22% + (201,775 - 105,700) x 24% + (210,000 - 201,775) x 32%
  // = 15,700 x 22% + 96,075 x 24% + 8,225 x 32% = 3,454 + 23,058 + 2,632 = 29,144.
  assert.equal(estimatePokerTax({ wins: 120000, losses: 0, otherIncome: 90000 }).federalIncomeTaxOnPoker, 29144);
  // 0 + 60,000. Old 13,200. 12,400 x 10% + 38,000 x 12% + 9,600 x 22% = 1,240 + 4,560 + 2,112 = 7,912.
  assert.equal(estimatePokerTax({ wins: 60000, losses: 0, otherIncome: 0 }).federalIncomeTaxOnPoker, 7912);
  // Never more than profit times the top bracket reached.
  const r = estimatePokerTax({ wins: 120000, losses: 0, otherIncome: 90000 });
  assert.ok(r.federalIncomeTaxOnPoker <= r.netGamblingProfit * (r.topBracketRatePct / 100));
});

test('poker-tax: only 90% of losses are deductible from tax year 2026, never more than winnings', () => {
  const fig = POKER_TAX_ILLUSTRATIVE_FIGURES;
  assert.equal(fig.lossDeductibleShare, 0.9);
  assert.equal(fig.lossDeductionCapShareOfWinnings, 1);
  // Break-even: 90% x 10,000 = 9,000 deductible, 10,000 - 9,000 = 1,000 taxable.
  const even = estimatePokerTax({ wins: 10000, losses: 10000, status: 'recreational', otherIncome: 0, tourneyNet: 0 });
  assert.equal(even.deductibleLossCap, 9000);
  assert.equal(even.netGamblingProfit, 1000);
  assert.equal(even.unallowedExcessLoss, 1000);
  // 1,000 alone sits in the 10% bracket: 100.
  assert.equal(even.federalIncomeTaxOnPoker, 100);
  // Winner: 90% x 10,000 = 9,000 deductible, 15,000 - 9,000 = 6,000 taxable.
  const winner = estimatePokerTax({ wins: 15000, losses: 10000, status: 'recreational', otherIncome: 0, tourneyNet: 0 });
  assert.equal(winner.deductibleLossCap, 9000);
  assert.equal(winner.netGamblingProfit, 6000);
  // Losing professional: losses 100,000 + expenses 30,000 = 130,000; 90% = 117,000,
  // capped at winnings of 100,000, so net 0 and 30,000 is not deductible.
  const pro = estimatePokerTax({ wins: 100000, losses: 100000, status: 'pro', expenses: 30000, otherIncome: 0, tourneyNet: 0 });
  assert.equal(pro.deductibleLossCap, 100000);
  assert.equal(pro.netGamblingProfit, 0);
  assert.equal(pro.unallowedExcessLoss, 30000);
  assert.equal(pro.totalEstimatedFederalTax, 0);
  // Recreational expenses are ignored: 90% x 100,000 = 90,000, net 10,000.
  assert.equal(estimatePokerTax({ wins: 100000, losses: 100000, status: 'recreational', expenses: 30000, otherIncome: 0 }).netGamblingProfit, 10000);
  // A share that is not a whole dollar stays exact to the cent: 90% x 12,345 = 11,110.50.
  assert.equal(estimatePokerTax({ wins: 50000, losses: 12345, otherIncome: 0 }).deductibleLossCap, 11110.5);
  // Default scenario: 90% x 22,000 = 19,800; 48,000 - 19,800 = 28,200 on top of 85,000.
  // (105,700 - 85,000) x 22% + (113,200 - 105,700) x 24% = 4,554 + 1,800 = 6,354.
  const d = estimatePokerTax({});
  assert.equal(d.deductibleLossCap, 19800);
  assert.equal(d.netGamblingProfit, 28200);
  assert.equal(d.federalIncomeTaxOnPoker, 6354);
});

test('poker-tax: zero is a value on every surface', async () => {
  // Audit: MCP wins 30,000, losses 0 returned net 8,000 (losses became 22,000).
  const out = await mcp('calculate_poker_taxes_w2g', { wins: 30000, losses: 0, income: 0, tourney: 0 });
  assert.equal(out.gross_losing_sessions_dollars, 0);
  assert.equal(out.schedule_a_recreational.net_taxable_gambling_income_dollars, 30000);
  assert.equal(out.other_taxable_income_dollars, 0);
  assert.equal(out.form_w2g_check.single_tournament_net_profit_dollars, 0);
  // 30,000 alone: 12,400 x 10% + (30,000 - 12,400) x 12% = 1,240 + 2,112 = 3,352.
  assert.equal(out.estimated_federal_income_tax_dollars, 3352);
  assert.equal(out.estimated_federal_income_tax_dollars, estimatePokerTax({ wins: 30000, losses: 0, otherIncome: 0, tourneyNet: 0 }).federalIncomeTaxOnPoker);
  const zeroWins = await mcp('calculate_poker_taxes_w2g', { wins: 0, losses: 0 });
  assert.equal(zeroWins.gross_winning_sessions_dollars, 0);
  // The argument names an older test used are now read.
  // 90% x 4,000 = 3,600 deductible; 10,000 - 3,600 = 6,400.
  const legacy = await mcp('calculate_poker_taxes_w2g', { gross_winnings: 10000, gross_losses: 4000, income: 0 });
  assert.equal(legacy.schedule_a_recreational.itemized_loss_deduction_cap_dollars, 3600);
  assert.equal(legacy.schedule_a_recreational.net_taxable_gambling_income_dollars, 6400);
  // Engine and stream command agree with the module.
  const spot = computeValidatedSolvedSpot('poker-tax-calculator', { wins: '30000', losses: '0', income: '0' });
  assert.ok(spot.summaryText.includes('$30,000 Net Taxable Gambling Income, About $3,352 Federal Tax'), spot.summaryText);
  assert.ok(evaluateStreamCommand({ cmd: 'tax', q: '30000 0' }).text.includes('Net Taxable = $30,000 (~$3,352'));
  // Break-even on the stream command: 1,000 taxable, 10% = 100.
  assert.ok(evaluateStreamCommand({ cmd: 'tax', q: '10000 10000' }).text.includes('Net Taxable = $1,000 (~$100'));
});

test('poker-tax: statutory figures are dated, sourced and the unverified ones are named', () => {
  const fig = POKER_TAX_ILLUSTRATIVE_FIGURES;
  assert.equal(fig.taxYear, 2026);
  assert.equal(fig.filingStatus, 'single');
  assert.equal(fig.source.verifiedOn, '2026-12-17');
  assert.match(fig.source.summary, /verified 2026-12-17/i);
  assert.deepEqual([...fig.source.urls], [
    'https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill',
    'https://www.irs.gov/instructions/iw2g',
  ]);
  // Tax year 2026, single filers (IRS inflation adjustments release, Rev. Proc. 2025-32).
  // Changing one means it was re-verified: record the year and source, then update this list.
  assert.deepEqual(fig.incomeTaxBrackets.map((b) => [b.upTo, b.rate]), [
    [12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37],
  ]);
  assert.equal(fig.standardDeductionSingleDollars, 16100);
  assert.equal(fig.backupWithholdingRate, 0.24);
  assert.equal(fig.lossDeductibleShare, 0.9);
  assert.equal(fig.lossDeductionCapShareOfWinnings, 1);
  // Not settled by the sources checked: kept as working figures and named as unverified.
  assert.equal(fig.w2gTournamentNetThresholdDollars, 5000);
  assert.equal(fig.w2gGeneralMinimumThresholdDollars, 2000);
  assert.equal(fig.selfEmploymentNetEarningsFactor, 0.9235);
  assert.equal(fig.selfEmploymentTaxRate, 0.153);
  assert.deepEqual([...fig.unverified], ['w2gTournamentNetThresholdDollars', 'selfEmploymentNetEarningsFactor', 'selfEmploymentTaxRate']);
  assert.ok(fig.unverified.includes('w2gTournamentNetThresholdDollars'));
  for (const verified of ['incomeTaxBrackets', 'backupWithholdingRate', 'lossDeductibleShare', 'lossDeductionCapShareOfWinnings']) {
    assert.ok(!fig.unverified.includes(verified), `${verified} is verified`);
  }
  // Existing consumers read the top-level flag: true while anything is unverified.
  assert.equal(fig.needsSourceVerification, true);
  assert.equal(taxYearLabel(), 'Tax Year 2026, Single Filer');
  const r = estimatePokerTax({});
  assert.equal(r.taxYear, 2026);
  assert.equal(r.w2gThresholdUnverified, true);
  // Self-employment tax is the plain product, with no cap (stated as not modelled).
  // Deductible = min(120,000, 90% x (55,000 + 12,000)) = 60,300; net 59,700.
  // 59,700 x 0.9235 x 0.153 = 8,435.3 -> 8,435.
  const pro = estimatePokerTax({ wins: 120000, losses: 55000, status: 'pro', expenses: 12000, otherIncome: 0 });
  assert.equal(pro.netGamblingProfit, 59700);
  assert.equal(pro.seTaxEstimate, 8435);
});

test('poker-tax: every surface imports the module, states Tax Year 2026 and the 90% rule, and flags the W-2G threshold', async () => {
  const page = read('pages/tools/poker-tax-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/poker-tax-calculator\.mjs'/);
  for (const used of ['POKER_TAX_ILLUSTRATIVE_LINE', 'POKER_TAX_MODEL_LINE', 'POKER_TAX_LOSS_RULE_LINE', 'POKER_TAX_W2G_CONFIRM_LINE', 'taxYearLabel()']) {
    assert.ok(page.includes(used), `page must use: ${used}`);
  }
  assert.match(page, /Tax Year 2026/);
  assert.match(page, /90% Loss Rule/);
  for (const retired of [
    'netGamblingProfit * marginalRate', 'estimateFederalBracketRate', 'Federal And State', 'up to Social Security cap',
    '11600', '12400', '0.9235', '> 5000', 'Carry No Verified Tax Year', 'Illustrative Figures', 'As The Page Was Written',
    '100% Of Gross Winning Sessions',
  ]) {
    assert.ok(!page.includes(retired), `page still contains: ${retired}`);
  }
  assert.match(POKER_TAX_ILLUSTRATIVE_LINE, /Tax Year 2026, Single Filer/);
  assert.match(POKER_TAX_ILLUSTRATIVE_LINE, /90% Loss Rule/);
  assert.match(POKER_TAX_ILLUSTRATIVE_LINE, /Form W-2G Poker Threshold And Self-Employment Tax Figures Are Still To Be Confirmed/);
  assert.match(POKER_TAX_ILLUSTRATIVE_LINE, /Current IRS Publications/);
  assert.match(POKER_TAX_ILLUSTRATIVE_LINE, /Not Tax Advice/);
  assert.match(POKER_TAX_MODEL_LINE, /Tax Year 2026 Single Filer Brackets/);
  assert.match(POKER_TAX_MODEL_LINE, /Deductible Losses Are 90% Of Losses, Never More Than Winnings/);
  assert.match(POKER_TAX_MODEL_LINE, /\$16,100 Single Filer Standard Deduction/);
  assert.match(POKER_TAX_LOSS_RULE_LINE, /Only 90% Of Gambling Losses Are Deductible, And Never More Than Winnings/);
  assert.match(POKER_TAX_W2G_CONFIRM_LINE, /IRS Publication 1099/);
  assert.match(POKER_TAX_W2G_CONFIRM_LINE, /Current Form W-2G Instructions/);
  assert.match(POKER_TAX_W2G_CONFIRM_LINE, /\$2,000 Minimum Reporting Threshold Took Effect For 2026 Payments/);
  for (const line of [POKER_TAX_ILLUSTRATIVE_LINE, POKER_TAX_MODEL_LINE, POKER_TAX_LOSS_RULE_LINE, POKER_TAX_W2G_CONFIRM_LINE]) {
    assert.ok(!/[\u2013\u2014]/.test(line), 'no dashes in a user-facing line');
  }
  for (const key of ['markdown', 'engine', 'mcp', 'cmd']) {
    assert.match(read(SURFACES[key]), /poker\/tools\/poker-tax-calculator\.mjs'/, `${key} must import the tax module`);
  }
  const mcpSrc = read(SURFACES.mcp);
  for (const retired of ['activeNetGamblingIncome * marginalRate', '?? 22000) || 22000', 'federal/state poker tax', 'carry no verified tax year', 'loss deduction capped at winnings)']) {
    assert.ok(!mcpSrc.includes(retired), `mcp still contains: ${retired}`);
  }
  assert.ok(!read(SURFACES.cmd).includes('netTaxable * 0.24'));
  assert.ok(!read(SURFACES.cmd).includes('Illustrative Brackets'));
  const md = renderPokerTaxCalculatorMarkdown({ wins: 26000, losses: 0, otherIncome: 40000, tourneyNet: 0 });
  assert.ok(md.includes(POKER_TAX_ILLUSTRATIVE_LINE));
  assert.ok(md.includes(POKER_TAX_LOSS_RULE_LINE));
  assert.ok(md.includes(POKER_TAX_W2G_CONFIRM_LINE));
  assert.ok(md.includes('Tax Year 2026, Single Filer'));
  assert.ok(md.includes('| 22% | Over $50,400 Up To $105,700 |'));
  assert.ok(md.includes('| 37% | Over $640,600 |'));
  assert.ok(md.includes('**Federal Income Tax Added By Poker**: $4,680'));
  for (const retired of ['Carry No Verified Tax Year', 'No Filing Status', 'Losing Sessions Up To Winnings', '$47,150']) {
    assert.ok(!md.includes(retired), `markdown still contains: ${retired}`);
  }
  // The break-even example on the renderer: 9,000 deductible, 1,000 taxable.
  const even = renderPokerTaxCalculatorMarkdown({ wins: 10000, losses: 10000, otherIncome: 0, tourneyNet: 0 });
  assert.ok(even.includes('**Net Taxable Gambling Profit**: $1,000 (Deductible Losses $9,000, Which Is 90% Of Losses And Never More Than Winnings; $1,000 Disallowed)'), even);
  // Shared link: the route maps the page's own URL keys.
  const routed = renderHubToolMarkdown('/tools/poker-tax-calculator', { wins: '26000', losses: '0', income: '40000', tourney: '0' });
  assert.ok(routed.includes('**Federal Income Tax Added By Poker**: $4,680'));
  // The statute digest does not assert a settled poker W-2G figure either.
  const digest = read(SURFACES.markdown);
  assert.ok(!digest.includes('Poker Tournament Winnings Over 5,000 Dollars Net Of The Buy-In Are Reported On Form W-2G'));
  // Since TX2 (2026-12-17) the digest line is built from the module's shared
  // wording, so check the source names those lines and the lines say it.
  assert.match(digest, /W-2G \(Statute\)\*\*: \$\{POKER_TAX_W2G_RULE_LINE\} \$\{POKER_TAX_LOSS_RULE_LINE\}/);
  const { POKER_TAX_W2G_RULE_LINE: w2gRuleLine } = await import('../src/lib/poker/tools/poker-tax-calculator.mjs');
  assert.match(w2gRuleLine, /The 2026 Poker Figure Is To Be Confirmed/);
  assert.match(POKER_TAX_LOSS_RULE_LINE, /Only 90% Of Gambling Losses Are Deductible/);
  const out = await mcp('calculate_poker_taxes_w2g', {});
  assert.equal(out.figures_need_source_verification, true);
  assert.deepEqual(out.unverified_figures, ['w2gTournamentNetThresholdDollars', 'selfEmploymentNetEarningsFactor', 'selfEmploymentTaxRate']);
  assert.equal(out.tax_year, 2026);
  assert.equal(out.bracket_filing_status, 'single');
  assert.equal(out.figures_are_illustrative, POKER_TAX_ILLUSTRATIVE_LINE);
  assert.equal(out.loss_deduction_rule, POKER_TAX_LOSS_RULE_LINE);
  assert.equal(out.loss_deductible_share_percent, 90);
  assert.equal(out.form_w2g_check.threshold_is_unverified, true);
  assert.equal(out.form_w2g_check.threshold_note, POKER_TAX_W2G_CONFIRM_LINE);
  // Default scenario through the tool: 19,800 deductible, 28,200 net, 6,354 tax.
  assert.equal(out.schedule_a_recreational.itemized_loss_deduction_cap_dollars, 19800);
  assert.equal(out.schedule_a_recreational.net_taxable_gambling_income_dollars, 28200);
  assert.equal(out.estimated_federal_income_tax_dollars, 6354);
  // Engine and stream command name the year, the rule and the open threshold.
  const spot = computeValidatedSolvedSpot('poker-tax-calculator', { wins: '10000', losses: '10000', income: '0' });
  assert.ok(spot.summaryText.includes('$1,000 Net Taxable Gambling Income'), spot.summaryText);
  assert.match(spot.summaryText, /Tax Year 2026 Single Filer Brackets, 90% Of Losses Deductible/);
  assert.match(spot.summaryText, /Confirm The 2026 Poker Form W-2G Threshold/);
  const cmdText = evaluateStreamCommand({ cmd: 'tax', q: '30000 0' }).text;
  assert.match(cmdText, /Tax Year 2026 Single Filer, 90% Of Losses Deductible/);
  assert.match(cmdText, /Confirm The 2026 Poker Threshold With The IRS/);
  // Corrections log and methods entry carry the change.
  const corrections = read('src/content/corrections/E2.mjs');
  assert.ok(corrections.includes("id: '2026-12-17-poker-tax-2026-figures'"));
  assert.match(read('src/content/tools/methods/E2.mjs'), /Tax Year 2026 Single Filer Brackets[^']*90% Of Losses, Never More Than Winnings/);
});

/* ────────────────────────────── PROMO EV ─────────────────────────────── */

/**
 * Independent reference evaluator: brute force over all 21 five-card hands,
 * written separately from the enumeration module (sort-and-classify).
 */
function fiveCardScore(cards) {
  const ranks = cards.map((c) => c >> 2).sort((x, y) => y - x);
  const flush = cards.every((c) => (c & 3) === (cards[0] & 3));
  const uniq = [...new Set(ranks)];
  let straightHigh = -1;
  if (uniq.length === 5) {
    if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
    else if (ranks.join(',') === '12,3,2,1,0') straightHigh = 3;
  }
  const groups = uniq.map((r) => [ranks.filter((x) => x === r).length, r]).sort((p, q) => q[0] - p[0] || q[1] - p[1]);
  if (flush && straightHigh >= 0) return ['SF', straightHigh];
  if (groups[0][0] === 4) return ['Q', groups[0][1], groups[1][1]];
  if (groups[0][0] === 3 && groups[1][0] === 2) return ['FH', groups[0][1], groups[1][1]];
  return null;
}
const ORDER = { FH: 6, Q: 7, SF: 8 };
const scoreNumber = (s) => (s ? ORDER[s[0]] * 10000 + s[1] * 100 + (s[2] ?? 0) : 0);

function fiveSubsets(seven) {
  const out = [];
  for (let i = 0; i < 7; i += 1) for (let j = i + 1; j < 7; j += 1) out.push(seven.filter((_, k) => k !== i && k !== j));
  return out;
}

/** Reference qualifying hand for one hole pair: [numeric value, descriptor] or null. */
function referenceHole(h1, h2, board) {
  const seven = [h1, h2, ...board];
  let best = null;
  let bestN = 0;
  let bothPlay = false;
  for (const five of fiveSubsets(seven)) {
    const s = fiveCardScore(five);
    const n = scoreNumber(s);
    if (n > bestN) { bestN = n; best = s; bothPlay = false; }
    if (n === bestN && n > 0 && five.includes(h1) && five.includes(h2)) bothPlay = true;
  }
  if (!best) return null;
  if (best[0] === 'Q') return (h1 >> 2) === best[1] && (h2 >> 2) === best[1] ? best : null;
  return bothPlay ? best : null;
}

const meetsTier = (tierId, s) => {
  if (s[0] === 'SF') return true;
  if (s[0] === 'Q') return s[1] >= { ACES_FULL_TENS: 0, ACES_FULL_KINGS: 0, QUAD_2S: 0, QUAD_8S: 6, QUAD_TENS: 8, QUAD_JACKS: 9 }[tierId];
  if (tierId === 'ACES_FULL_TENS') return s[1] === 12 && s[2] >= 8;
  if (tierId === 'ACES_FULL_KINGS') return s[1] === 12 && s[2] >= 11;
  return false;
};

function referencePairCounts(board) {
  const free = [];
  for (let c = 0; c < 52; c += 1) if (!board.includes(c)) free.push(c);
  const holes = [];
  for (let i = 0; i < free.length; i += 1) {
    for (let j = i + 1; j < free.length; j += 1) {
      const s = referenceHole(free[i], free[j], board);
      if (s) holes.push({ a: free[i], b: free[j], s, n: scoreNumber(s) });
    }
  }
  return BBJ_TIER_DEFINITIONS.map((tier) => {
    let count = 0;
    for (let i = 0; i < holes.length; i += 1) {
      for (let j = i + 1; j < holes.length; j += 1) {
        const x = holes[i]; const y = holes[j];
        if (x.a === y.a || x.a === y.b || x.b === y.a || x.b === y.b) continue;
        if (x.n === y.n) continue;
        const loser = x.n < y.n ? x : y;
        if (meetsTier(tier.id, loser.s)) count += 1;
      }
    }
    return count;
  });
}

const card = (text) => '23456789TJQKA'.indexOf(text[0]) * 4 + 'cdhs'.indexOf(text[1]);
const boardOf = (text) => text.split(' ').map(card);

test('promo-ev: per-board qualifier counts match an independent brute-force evaluator', () => {
  const boards = [
    '8c 8d 9h 9s 2c', // quads over quads
    'Ac Ad Th Ts 2c', // aces full, quads
    'Ac Ad Ah Ks 2c', // three aces on board
    'Ac Td Th 3s 2c',
    'Ac Ad Kh Qs Jc',
    '5h 6h 7h 2c 2d', // straight flush over quads
    '5h 6h 7h 8h 2d', // four to a straight flush
    'Ah 2h 3h 9c 9d', // wheel straight flush
    'Th Jh Qh Kh Ah', // royal on board: nobody plays both cards
    '9c 9d 9h 9s 2c', // quads on board
    'Kc Kd Kh 2s 2c',
    'Tc Td Jh Js Ac',
    '7s 8s 9s Ts 2c',
    '2c 7d 9h Js Kc', // nothing possible
  ].map(boardOf);
  // Deterministic pseudo-random boards.
  let seed = 20261217;
  const next = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; };
  while (boards.length < 110) {
    const b = new Set();
    while (b.size < 5) b.add(next() % 52);
    boards.push([...b]);
  }
  let nonZero = 0;
  for (const board of boards) {
    const expected = referencePairCounts(board);
    assert.deepEqual(qualifyingPairCountsOnBoard(board), expected, `board ${board.join(',')}`);
    if (expected[0] > 0) nonZero += 1;
  }
  assert.ok(nonZero >= 8, 'the sample must exercise qualifying boards');
});

test('promo-ev: the committed odds file is exactly what the enumeration produces', () => {
  // Walks all 2,598,960 boards (about 20 seconds). This is what makes the
  // data file a generated artefact instead of a typed-in table.
  const { boards, totals } = enumerateBbjQualifierCounts();
  assert.equal(boards, 2598960);
  assert.equal(BBJ_QUALIFIER_ODDS_DATA.boardsEnumerated, boards);
  // C(52,5) x C(47,2) x C(45,2) / 2 = 2,598,960 x 1,081 x 990 / 2.
  assert.equal(BBJ_QUALIFIER_ODDS_DATA.totalTwoPlayerDeals, 1390690501200);
  assert.equal(BBJ_TOTAL_TWO_PLAYER_DEALS, 1390690501200);
  assert.deepEqual(BBJ_QUALIFIER_ODDS_DATA.tiers.map((t) => t.id), BBJ_TIER_DEFINITIONS.map((t) => t.id));
  assert.deepEqual(BBJ_QUALIFIER_ODDS_DATA.tiers.map((t) => t.qualifyingTwoPlayerDeals), totals);
  // Closed-form floor: quads over quads alone. Two pocket pairs of different
  // ranks (C(13,2) rank pairs, 6 x 6 suit choices) and the one board holding
  // the other two cards of each rank plus any of the 44 remaining cards:
  // 78 x 36 x 44 = 123,552. Straight flushes add the rest.
  const quad2s = totals[BBJ_TIER_DEFINITIONS.findIndex((t) => t.id === 'QUAD_2S')];
  assert.ok(quad2s > 123552);
  // Tiers nest: a stricter minimum can only qualify fewer deals.
  const byId = Object.fromEntries(BBJ_TIER_DEFINITIONS.map((t, i) => [t.id, totals[i]]));
  assert.ok(byId.ACES_FULL_TENS > byId.ACES_FULL_KINGS && byId.ACES_FULL_KINGS > byId.QUAD_2S);
  assert.ok(byId.QUAD_2S > byId.QUAD_8S && byId.QUAD_8S > byId.QUAD_TENS && byId.QUAD_TENS > byId.QUAD_JACKS);
});

test('promo-ev: published odds are the enumerated ceiling, not the typed-in figures', () => {
  // Page used to print 1 in 11,500 / 32,000 / 68,000 / 125,000.
  // Ceiling 9-handed = 1 / (C(9,2) x deals / total).
  const oneIn = (id, n) => 1 / bbjHitProbability(id, n);
  close(oneIn('QUAD_8S', 9), 1390690501200 / (36 * 162112), 1e-6);
  assert.equal(Math.round(oneIn('ACES_FULL_TENS', 9)), 19552);
  assert.equal(Math.round(oneIn('QUAD_2S', 9)), 115279);
  assert.equal(Math.round(oneIn('QUAD_8S', 9)), 238294);
  assert.equal(Math.round(oneIn('QUAD_TENS', 9)), 346249);
  // Fewer players, fewer pairs: 8-handed is rarer by 36 / 28.
  close(oneIn('QUAD_8S', 8) / oneIn('QUAD_8S', 9), 36 / 28, 1e-9);
  // Every surface's spelling resolves to the one table.
  for (const [alias, id] of [['quads-8s', 'QUAD_8S'], ['quad_8s', 'QUAD_8S'], ['QUAD_8S', 'QUAD_8S'], ['quad_deuces', 'QUAD_2S'], ['quad_10s', 'QUAD_TENS'], ['quads-tens', 'QUAD_TENS'], ['aces-full-of-tens', 'ACES_FULL_TENS'], ['aces_full_kings', 'ACES_FULL_KINGS'], ['quads-jacks', 'QUAD_JACKS']]) {
    assert.equal(resolveBbjTierId(alias), id);
  }
  assert.equal(resolveBbjTierId('royal_flush'), null);
  assert.equal(BBJ_QUALIFIER_TIERS.length, 6);
  assert.match(PROMO_EV_ODDS_LABEL, /Showdown Ceiling/);
  assert.match(PROMO_EV_ODDS_LABEL, /Real Tables Hit Less Often/);
});

/** Independent reference: enumerate the seat's role when a table hits. */
function seatEvByRoles({ pool, loser, winner, table, room, players, tables, p }) {
  const whenMyTableHits =
    (1 / players) * pool * loser +
    (1 / players) * pool * winner +
    ((players - 2) / players) * ((pool * table) / (players - 2));
  // Each of the other tables hits at the same rate and splits the room share
  // across every seat at the remaining tables.
  const fromOtherTables = tables > 1 ? (tables - 1) * ((pool * room) / ((tables - 1) * players)) : 0;
  return p * (whenMyTableHits + fromOtherTables);
}

test('promo-ev: EV divides by players and matches a role-by-role enumeration', () => {
  const p = (36 * 162112) / 1390690501200;
  const r = solvePromoEv({ pool: 250000, tier: 'QUAD_8S', players: 9, drop: 2, highHand: 500, tables: 12 });
  close(r.bbjEvPerHand, seatEvByRoles({ pool: 250000, loser: 0.45, winner: 0.25, table: 0.15, room: 0.15, players: 9, tables: 12, p }), 1e-12);
  // 250,000 x 100% / 9 = 27,777.78 per seat when the table hits.
  close(r.seatPayoutWhenHit, 250000 / 9, 1e-9);
  // High hand: 500 / (12 x 9 seats) / 30 hands. Drop: 2 x 0.85 / 9.
  close(r.highHandEvPerHand, 500 / 108 / 30, 1e-12);
  close(r.dropCostPerHand, (2 * 0.85) / 9, 1e-12);
  close(r.netEvPerHand, r.bbjEvPerHand + r.highHandEvPerHand - r.dropCostPerHand, 1e-12);
  close(r.netEvPerHour, r.netEvPerHand * 30, 1e-12);
  // One table: nobody is left to collect the room share.
  const solo = solvePromoEv({ pool: 250000, tier: 'QUAD_8S', tables: 1, highHand: 0 });
  close(solo.bbjEvPerHand, seatEvByRoles({ pool: 250000, loser: 0.45, winner: 0.25, table: 0.15, room: 0.15, players: 9, tables: 1, p }), 1e-12);
  assert.equal(solo.seatSharePct, 85);
  // Zero is a value.
  assert.equal(solvePromoEv({ highHand: 0 }).highHandEvPerHand, 0);
  assert.equal(solvePromoEv({ drop: 0 }).dropCostPerHand, 0);
  // A room's own observed rate replaces the ceiling.
  close(solvePromoEv({ oneInHands: 500000 }).hitProbability, 1 / 500000, 1e-15);
});

test('promo-ev: breakeven is where the tool\'s own EV is zero; shares cannot exceed 100%', () => {
  for (const tier of ['ACES_FULL_TENS', 'QUAD_2S', 'QUAD_8S', 'QUAD_TENS']) {
    for (const drop of [1, 2]) {
      for (const highHand of [0, 100]) {
        const r = solvePromoEv({ tier, drop, highHand });
        if (r.breakevenPool > 0) close(solvePromoEv({ tier, drop, highHand, pool: r.breakevenPool }).netEvPerHand, 0, 1e-9);
        else assert.ok(solvePromoEv({ tier, drop, highHand, pool: 0 }).netEvPerHand >= 0);
      }
    }
  }
  // Audit: 70 + 40 + 40 + 40 = 190% of the pool was paid out. Now scaled to 100%.
  const over = solvePromoEv({ loserPct: 70, winnerPct: 40, tablePct: 40, roomPct: 40, highHand: 0 });
  assert.equal(over.sharesScaled, true);
  close(over.seatSharePct, 100, 1e-9);
  close(over.bbjEvPerHand, solvePromoEv({ highHand: 0 }).bbjEvPerHand, 1e-12);
  close(over.loserPayout + over.winnerPayout + (over.pool * (over.tablePct + over.roomPct)) / 100, over.pool, 1e-6);
});

test('promo-ev: benchmark table is the module and the audit numbers are pinned', () => {
  const rows = promoEvBenchmarkRows({ players: 9 });
  // Audit: the page table said $244,800 for Quad 8s at a $1 drop (3.6 x a
  // typed-in 68,000). From the formula: drop cost 0.85 / 9 per hand,
  // breakeven = 0.85 / 9 x 9 / p = 0.85 / p = 0.85 x 238,294.3 = 202,550.
  const quad8 = rows.find((r) => r.tierId === 'QUAD_8S');
  close(quad8.breakevenPool1Drop, 0.85 * (1390690501200 / (36 * 162112)), 1e-6);
  assert.equal(Math.round(quad8.breakevenPool1Drop), 202550);
  assert.equal(Math.round(quad8.breakevenPool2Drop), 405100);
  for (const row of rows) {
    close(row.breakevenPool1Drop, solvePromoEv({ tier: row.tierId, drop: 1, highHand: 0 }).breakevenPool, 1e-9);
    close(row.breakevenPool2Drop, 2 * row.breakevenPool1Drop, 1e-6);
  }
  const page = read('pages/tools/promo-ev-calculator.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/promo-ev-calculator\.mjs'/);
  assert.match(page, /promoEvBenchmarkRows\(/);
  assert.match(page, /PROMO_EV_MODEL_LINE/);
  assert.match(page, /PROMO_EV_ODDS_LABEL/);
  for (const retired of ['oneInHands: 11500', 'oneInHands: 68000', '$41,400 Pool', '$244,800 Pool', 'Exact Qualifier', 'Computes Exact Probability', "qual: qualifier", '(safeDrop * 0.85) / safePlayers', '$42,000 For Aces Full']) {
    assert.ok(!page.includes(retired), `page still contains: ${retired}`);
  }
  // The page writes back every key it restores (tier, not qual).
  for (const key of ['pool: jackpotPool', 'tier: qualifier', 'loser: loserPct', 'winner: winnerPct', 'table: tablePct', 'room: roomPct', 'players: playersAtTable', 'drop: promoDrop', 'hh: highHandPrize', 'tables: activeTables']) {
    assert.ok(page.includes(key), `page must sync ${key}`);
  }
});

test('promo-ev: engine, MCP, stream command and Markdown all print the module\'s numbers', async () => {
  for (const key of ['markdown', 'engine', 'mcp', 'cmd']) {
    assert.match(read(SURFACES[key]), /poker\/tools\/promo-ev-calculator\.mjs'/, `${key} must import the promo EV module`);
  }
  assert.ok(!read(SURFACES.engine).includes('oddsHands * drop * 1.45'));
  assert.ok(!read(SURFACES.engine).includes('(pool * 0.7) / oddsHands'));
  assert.ok(!read(SURFACES.mcp).includes('hands_per_hit: 32000'));
  assert.ok(!read(SURFACES.cmd).includes('breakevenPool = 37650'));
  assert.ok(!read(SURFACES.markdown).includes('~1 In 11,500 Hands'));

  // Audit input: $250,000 pool, quad 8s, $2 drop. Engine said "+$3.43/Hand,
  // BE $139,200" for every tier. Module (no high hand): BE $405,100, -$0.072/hand.
  const expected = solvePromoEv({ pool: 250000, tier: 'QUAD_8S', drop: 2, highHand: 0 });
  const spot = computeValidatedSolvedSpot('promo-ev-calculator', { pool: '250000', qual: 'quad_8s', drop: '2' });
  assert.ok(spot.statValue.includes(`BE ${formatPromoMoney(expected.breakevenPool)}`), spot.statValue);
  assert.ok(spot.statValue.includes('BE $405,100'));
  assert.ok(spot.statValue.startsWith('-EV (-$0.072/Hand'), spot.statValue);
  // The page's own ids now reach the engine and give different answers per tier.
  const values = ['ACES_FULL_TENS', 'QUAD_2S', 'QUAD_8S', 'QUAD_TENS'].map((tier) => computeValidatedSolvedSpot('promo-ev-calculator', { pool: '250000', tier, drop: '2' }).statValue);
  assert.equal(new Set(values).size, 4);

  const viaMcp = await mcp('calculate_bad_beat_jackpot_ev', {
    jackpot_pool_dollars: 250000, qualifier: 'quads-8s', promo_drop_dollars: 2, high_hand_prize_dollars: 0,
    loser_share_percent: 45, winner_share_percent: 25, table_share_percent: 15, room_share_percent: 15, active_tables_in_room: 12,
  });
  assert.equal(viaMcp.estimated_hands_per_jackpot_hit, 238294);
  assert.equal(viaMcp.breakeven_jackpot_pool_dollars, Math.round(expected.breakevenPool));
  close(viaMcp.net_promo_ev_per_hand_dollars, expected.netEvPerHand, 1e-4);
  assert.equal(viaMcp.qualifier_odds_basis, PROMO_EV_ODDS_LABEL);
  // The argument names an older test used are now read.
  const legacy = await mcp('calculate_bad_beat_jackpot_ev', { jackpot_pool: 250000, qualifier: 'quad_8s', promo_drop: 2 });
  assert.equal(legacy.qualifier_tier_id, 'QUAD_8S');
  assert.equal(legacy.jackpot_pool_dollars, 250000);
  close(legacy.player_promo_drop_cost_per_hand_dollars, (2 * 0.85) / 9, 1e-4);

  const stream = evaluateStreamCommand({ cmd: 'bbj', q: '250000' }).text;
  const streamExpected = solvePromoEv({ pool: 250000, tier: 'ACES_FULL_TENS', drop: 1, highHand: 0 });
  assert.ok(stream.includes(`Qualifier ${formatOneIn(streamExpected.oneInHands)} Hands`), stream);
  assert.ok(stream.includes(`Breakeven Pool ${formatPromoMoney(streamExpected.breakevenPool)}`), stream);

  // Shared link through the Markdown route: the page's URL keys are honoured.
  // Audit: ?pool=500000&drop=1&hh=0&tables=30&tier=QUAD_2S rendered the
  // default $250,000 / QUAD_8S / $500 / 12 tables scenario.
  const md = renderHubToolMarkdown('/tools/promo-ev-calculator', { pool: '500000', drop: '1', hh: '0', tables: '30', tier: 'QUAD_2S' });
  const linked = solvePromoEv({ pool: 500000, drop: 1, highHand: 0, tables: 30, tier: 'QUAD_2S' });
  assert.ok(md.includes('$500,000 Pool (Quad 2s+ Beaten, 9-Handed, $1 Drop)'));
  assert.ok(md.includes(`Breakeven Pool ${formatPromoMoney(linked.breakevenPool)}`));
  assert.ok(md.includes('High Hand $0/Hr Across 30 Tables'));
  assert.ok(!md.includes('$250,000'));
  const direct = renderPromoEvCalculatorMarkdown({});
  for (const row of promoEvBenchmarkRows({ players: 9 })) {
    assert.ok(direct.includes(`| **${row.label}** | ${formatOneIn(row.oneInHands)} Hands |`));
    assert.ok(direct.includes(formatPromoMoney(row.breakevenPool1Drop)));
  }
  assert.ok(direct.includes(PROMO_EV_ODDS_LABEL));
});

test('records: methods and corrections name every tool in this batch', async () => {
  const methods = (await import('../src/content/tools/methods/E2.mjs')).default;
  const corrections = (await import('../src/content/corrections/E2.mjs')).default;
  for (const slug of ['shot-taking-calculator', 'poker-tax-calculator', 'promo-ev-calculator']) {
    assert.ok(methods[slug].method.length > 0 && methods[slug].method.length < 220);
    assert.ok(methods[slug].notModelled.length > 0 && methods[slug].notModelled.length < 220);
    assert.ok(corrections.some((c) => c.affected.includes(`/tools/${slug}`)));
  }
  for (const c of corrections) {
    assert.equal(c.date, '2026-12-17');
    assert.equal(c.guard, '__tests__/calculator-audit-E2.law.test.mjs');
  }
});
