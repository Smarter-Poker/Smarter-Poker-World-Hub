/**
 * LAW (calculator audit, batch F1): session-planner, table-selection-calculator,
 * mtt-grind-planner and poker-trip-planner each have ONE pure module under
 * src/lib/poker/tools/, and the page, the Markdown route, the share card, the
 * MCP tool and the stream command all call it.
 *
 * Why this exists (audit of 2026-12-17):
 *  - session-planner: the page's own Markdown twin read a BB/hr win rate as
 *    dollars per hour ($8.00/hr and $9,216/yr where the page said $44.00 and
 *    $50,688), and the benchmark table was typed in and off its own formula.
 *  - table-selection: five surfaces carried four scoring formulas, so one
 *    table was graded B, C/D, S and A, under "Projected Net Hourly Winrate".
 *  - mtt-grind-planner: "Probability Of Zero Cashes" used an ITM rate guessed
 *    from ROI by a hidden curve; the "100 ABI" card multiplied by a field
 *    factor; bullets=0 and roi=0 links restored as 30 and 22.
 *  - poker-trip-planner: expense rake % was overhead / total action on the
 *    page and overhead / base buy-ins everywhere else (18.4% against 24.8%);
 *    flight=0 and hotel=0 restored as $480 and $165.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  SESSION_DEFAULTS,
  sessionNum,
  sessionPlan,
  sessionBenchmarkRows,
  riskOfRuinBankrollBb,
} from '../src/lib/poker/tools/session-planner.mjs';
import {
  TABLE_RULE_TEXT,
  TABLE_TIERS,
  tableEstimate,
  tableTierFor,
} from '../src/lib/poker/tools/table-selection-calculator.mjs';
import {
  MTT_DEFAULTS,
  mttNum,
  mttGrindPlan,
  zeroCashProbability,
  signedDollars,
} from '../src/lib/poker/tools/mtt-grind-planner.mjs';
import { TRIP_RAKE_LABEL, tripNum, tripBudget } from '../src/lib/poker/tools/poker-trip-planner.mjs';

import { renderSessionPlannerMarkdown } from '../src/lib/seo/markdownIngestion.mjs';
import { computeValidatedSolvedSpot } from '../src/lib/seo/solvedSpotEngine.js';
import { executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { evaluateStreamCommand } from '../pages/api/stream/cmd.js';
import { renderHubToolMarkdown } from '../pages/api/hub-tool-markdown.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const mcp = async (name, args) => JSON.parse((await executeMcpTool(name, args)).content[0].text);

const SURFACES = {
  markdown: 'src/lib/seo/markdownIngestion.mjs',
  engine: 'src/lib/seo/solvedSpotEngine.js',
  mcp: 'src/lib/mcp/mcpServer.mjs',
  stream: 'pages/api/stream/cmd.js',
  route: 'pages/api/hub-tool-markdown.js',
};
const importsModule = (file, slug) => assert.ok(read(file).includes(`poker/tools/${slug}.mjs'`), `${file} must import the ${slug} module`);

// ───────────────────────────── session-planner ─────────────────────────────

test('session-planner: module matches a session-by-session walk of the year', () => {
  // Independent reference: add up every session of the year one at a time.
  const cases = [
    { stake: '2/5', bb: 5, wrBbHr: 9, hrs: 6, sess: 4, weeks: 48, comp: 2, exp: 18 },
    { stake: '1/3', bb: 3, wrBbHr: 12, hrs: 8, sess: 5, weeks: 48, comp: 3, exp: 40 },
    { stake: '10/25', bb: 25, wrBbHr: 6, hrs: 5, sess: 3, weeks: 40, comp: 0, exp: 0 },
    { stake: '1/2', bb: 2, wrBbHr: -4, hrs: 7, sess: 2, weeks: 52, comp: 1.5, exp: 22 },
  ];
  for (const c of cases) {
    let total = 0;
    let hours = 0;
    for (let week = 0; week < c.weeks; week += 1) {
      for (let s = 0; s < c.sess; s += 1) {
        let sessionProfit = -c.exp;
        for (let h = 0; h < c.hrs; h += 1) sessionProfit += c.wrBbHr * c.bb + c.comp;
        total += sessionProfit;
        hours += c.hrs;
      }
    }
    const plan = sessionPlan(c);
    close(plan.annualNet, total, 1e-6);
    close(plan.annualHours, hours);
    close(plan.netHourly, total / hours, 1e-9);
  }
});

test('session-planner: the audit example is $44.00/hr and $50,688, on every surface', async () => {
  // Hand arithmetic: $2/$5 at 9 BB/hr = $45.00 gross; + $2.00 comps; - $18 / 6 hrs = $3.00;
  // net $44.00/hr. 6 x 4 x 48 = 1,152 hours. 44 x 1,152 = 50,688.
  const q = { stake: '2/5', wr: '9', hrs: '6', sess: '4', comp: '2', exp: '18' };
  const plan = sessionPlan({ stake: '2/5', wrBbHr: 9, hrs: 6, sess: 4, comp: 2, exp: 18 });
  assert.equal(plan.netHourly, 44);
  assert.equal(plan.annualNet, 50688);

  // The renderer takes the page's own URL keys; `wr` is BB per hour.
  const md = renderSessionPlannerMarkdown(q);
  assert.match(md, /Net Hourly Winrate Is \$44\.00\/Hr/);
  assert.match(md, /Annual Net Income Is \$50,688/);
  assert.doesNotMatch(md, /\$8\.00\/Hr|\$9,216|\$9\/Hr Gross/); // the old unit error

  // The API route used to print the defaults ($44.50/hr) for any link, then a
  // different answer in the appended live block.
  const routeMd = renderHubToolMarkdown('/tools/session-planner', { stake: '1/3', wr: '12', hrs: '8', sess: '5', comp: '3', exp: '40' });
  assert.match(routeMd, /Net Hourly Winrate Is \$34\.00\/Hr/); // 36 + 3 - 40/8
  assert.match(routeMd, /Net \$34\.00\/Hr/);
  assert.doesNotMatch(routeMd, /\$44\.50\/Hr/);

  const spot = computeValidatedSolvedSpot('session-planner', q);
  assert.equal(spot.statValue, `Net $${plan.netHourly.toFixed(2)}/Hr \u2022 +$${Math.round(plan.netPerSession)}/Session`);

  // A link carrying only stake, wr, hrs uses the page's $18 default, not 25 or 15.
  const bare = computeValidatedSolvedSpot('session-planner', { stake: '2/5', wr: '9', hrs: '6' });
  assert.match(bare.statValue, /^Net \$44\.00\/Hr/);

  const tool = await mcp('calculate_cash_session_plan', { big_blind_dollars: 5, winrate_bb_per_hour: 9, comps_per_hour_dollars: 2, expenses_per_hour_dollars: 3, hours_per_month: 96 });
  assert.equal(tool.net_hourly_dollars, 44);
  assert.equal(tool.projected_annual_net_dollars, 50688); // 96 x 12 = 1,152 hours
});

test('session-planner: benchmark table is generated, and zero is a value', () => {
  const rows = sessionBenchmarkRows();
  assert.equal(rows.length, 5);
  const hours = SESSION_DEFAULTS.hrs * SESSION_DEFAULTS.sess * SESSION_DEFAULTS.weeks;
  for (const row of rows) {
    const gross = row.benchmarkWrBbHr * row.bb;
    close(row.plan.annualNet, (gross + SESSION_DEFAULTS.comp - SESSION_DEFAULTS.exp / SESSION_DEFAULTS.hrs) * hours, 1e-6);
    assert.equal(row.plan.stopLossBuyIns, 3); // 100 BB buy-in: 3.0 at every stake (the typed table said 2.5 for two rows)
  }
  const md = renderSessionPlannerMarkdown({});
  for (const row of rows) assert.ok(md.includes(`$${Math.round(row.plan.annualNet).toLocaleString('en-US')} / Year`));

  const page = read('pages/tools/session-planner.js');
  for (const typed of ['$21,500 / Year', '$31,200 / Year', '$171,000 / Year', '2.5 Buy-Ins ($500)']) {
    assert.ok(!page.includes(typed), `typed-in table value ${typed} must be gone from the page`);
    assert.ok(!md.includes(typed), `typed-in table value ${typed} must be gone from the Markdown`);
  }
  assert.ok(page.includes('sessionBenchmarkRows()'));

  // comp=0 and exp=0 are real inputs.
  assert.equal(sessionNum('0', 2, 0, 20), 0);
  assert.equal(sessionNum('', 2, 0, 20), 2);
  assert.equal(sessionNum('abc', 2, 0, 20), 2);
  assert.equal(sessionPlan({ stake: '2/5', wrBbHr: 9, comp: 0, exp: 0 }).netHourly, 45);
  assert.doesNotMatch(page, /Number\(q\.(comp|exp|wr|hrs|sess|weeks|buyin)\) \|\|/);
  // Every restored key is written back.
  const sync = page.slice(page.indexOf('useSolvedSpotUrlSync({'), page.indexOf('const metrics'));
  for (const key of ['stake', 'buyin:', 'wr:', 'hrs:', 'sess:', 'weeks:', 'comp:', 'exp:']) assert.ok(sync.includes(key), `url sync must write ${key}`);
  // The page's own Markdown branch passes the page's keys (it used to pass winRateHr: query.wr).
  assert.ok(!page.includes('winRateHr: query?.wr'));
  assert.ok(page.includes('wr: query?.wr'));
});

test('session-planner: 5% risk-of-ruin bankroll inverts the standard formula', async () => {
  // Reference: risk = exp(-2 x winrate x bankroll / sd^2), so plugging the
  // module's bankroll back in must return the 5% target.
  for (const [wr, sd] of [[8, 75], [4, 90], [30, 70]]) {
    const b = riskOfRuinBankrollBb({ wrBb100: wr, sdBb100: sd, risk: 0.05 });
    close(Math.exp((-2 * wr * b) / (sd * sd)), 0.05, 1e-12);
  }
  assert.equal(riskOfRuinBankrollBb({ wrBb100: 0, sdBb100: 75 }), null);
  // 75^2 / 16 x ln(20) = 351.5625 x 2.99573 = 1,053.2 BB = 11 buy-ins of 100 BB.
  // The MCP tool used to floor this at 15 buy-ins under the same "5% RoR" label.
  const tool = await mcp('calculate_cash_session_plan', { big_blind_dollars: 5 });
  assert.equal(tool.five_percent_ror_bankroll_buyins, 11);
  assert.equal(tool.five_percent_ror_bankroll_dollars, 5500);
});

test('session-planner: every surface imports the module and the old formulas are gone', () => {
  importsModule('pages/tools/session-planner.js', 'session-planner');
  importsModule(SURFACES.markdown, 'session-planner');
  importsModule(SURFACES.engine, 'session-planner');
  importsModule(SURFACES.mcp, 'session-planner');
  importsModule(SURFACES.route, 'session-planner');
  assert.ok(!read(SURFACES.markdown).includes('safeWr + safeComp - safeExp / safeHrs'));
  assert.ok(!read(SURFACES.engine).includes('(grossHr + comp) * hrs - exp'));
  assert.ok(!read('pages/tools/session-planner.js').includes('grossHourly + safeComp - hourlyExpenseDrag'));
  assert.ok(!read(SURFACES.mcp).includes('Math.max(15, Math.ceil(ror5BankrollBb / 100))'));
});

// ──────────────────────── table-selection-calculator ────────────────────────

/** The rule re-derived independently (logs instead of Math.pow, explicit clamps). */
function tableReference({ bb, recs, depth, straddle, bomb, rake }) {
  let factor = Math.exp(0.42 * Math.log(depth / 100));
  if (factor < 0.55) factor = 0.55;
  if (factor > 1.55) factor = 1.55;
  const before = 1.8 * factor + 2.15 * recs * factor + (2.8 * straddle) / 100 + 2.4 * bomb;
  return before - (3.3 * rake) / bb;
}

test('table-selection: the module is the stated rule, and the tier is read off that one number', () => {
  for (const bb of [2, 3, 5, 10]) {
    for (const recs of [0, 1, 3, 5, 8]) {
      for (const depth of [30, 60, 100, 150, 220, 500]) {
        for (const [straddle, bomb, rake] of [[0, 0, 5], [65, 1, 6], [100, 3, 0], [20, 0, 9]]) {
          const est = tableEstimate({ bb, recs, depth, straddle, bomb, rake });
          const ref = tableReference({ bb, recs, depth, straddle, bomb, rake });
          close(est.netBbHr, ref, 1e-9);
          const expected = ref >= 13 ? 'S' : ref >= 9 ? 'A' : ref >= 5.5 ? 'B' : ref >= 2.5 ? 'C' : 'F';
          assert.equal(est.tierLetter, expected);
        }
      }
    }
  }
  assert.deepEqual(TABLE_TIERS.map((t) => t.letter), ['S', 'A', 'B', 'C', 'F']);
  assert.equal(tableTierFor(13).letter, 'S');
  assert.equal(tableTierFor(12.999).letter, 'A');
  assert.equal(tableTierFor(2.5).letter, 'C');
  assert.equal(tableTierFor(2.499).letter, 'F');
  // Zero and junk: 0 recreational players is a value; "abc" falls back instead of NaN.
  assert.equal(tableEstimate({ recs: '0' }).recs, 0);
  assert.ok(Number.isFinite(tableEstimate({ recs: 'abc', depth: 'x' }).netBbHr));
});

test('table-selection: one table, one answer on all five surfaces (it was B, C/D, S and A)', async () => {
  // 3 recreational players, 150 BB, $5 cap, $2/$5, no straddle, no bomb pots.
  // depth factor 1.5^0.42 = 1.1857; (1.8 + 6.45) x 1.1857 = 9.78; rake 3.3 x 5 / 5 = 3.30; 6.48 BB/hr -> B.
  const est = tableEstimate({ stake: '2_5', recs: 3, depth: 150, straddle: 0, bomb: 0, rake: 5 });
  assert.equal(est.netBbHr.toFixed(1), '6.5');
  assert.equal(est.tierLabel, 'B Solid Grind');

  const spot = computeValidatedSolvedSpot('table-selection-calculator', { stake: '2_5', recs: '3', depth: '150', straddle: '0', bomb: '0', rake: '5' });
  assert.equal(spot.statValue, 'B Solid Grind (About 6.5 BB/Hr)');
  assert.match(spot.statLabel, /^RULE-OF-THUMB TABLE ESTIMATE/);
  assert.ok(spot.summaryText.includes(TABLE_RULE_TEXT));
  assert.doesNotMatch(spot.statValue + spot.summaryText, /\/100|Score/);

  // The route's old alias keys (whales, stack) still work and give the same number.
  for (const q of [
    { stake: '2_5', recs: '3', depth: '150', straddle: '0', bomb: '0', rake: '5' },
    { stake: '2_5', whales: '3', stack: '150', straddle: '0', bomb: '0', rake: '5' },
  ]) {
    const md = renderHubToolMarkdown('/tools/table-selection-calculator', q);
    assert.match(md, /Rule-Of-Thumb Estimate\*\*: \*\*6\.5 BB\/Hr After Rake\*\*/);
    assert.match(md, /\*\*B Solid Grind\*\*/);
    assert.ok(md.includes(TABLE_RULE_TEXT));
    assert.doesNotMatch(md, /Table Profitability Score|\*\*\d+ \/ 100\*\*|0-100 Quantitative/);
  }

  const chat = evaluateStreamCommand({ cmd: 'table', q: '3 150 5' }).text;
  assert.match(chat, /Rule-Of-Thumb Estimate = 6\.5 BB\/Hr After Rake, Tier B Solid Grind/);
  assert.match(chat, /Rule: /);
  assert.doesNotMatch(chat, /S-Tier \(|Winrate Multiplier|\/100/);

  const tool = await mcp('score_live_table_selection', { vpip_whales_count: 3, avg_stack_bb: 150, rake_cap_dollars: 5, big_blind_dollars: 5, straddle_frequency_percent: 0, bomb_pots_per_orbit: 0 });
  assert.equal(tool.rule_of_thumb_estimate_bb_per_hour, 6.5);
  assert.equal(tool.table_grade, 'B Solid Grind');
  assert.equal(tool.result_type, 'Rule-Of-Thumb Estimate');
  assert.equal(tool.rule, TABLE_RULE_TEXT);
  assert.equal(tool.table_profitability_score_100, undefined);
  assert.equal(tool.estimated_winrate_multiplier, undefined);
});

test('table-selection: every surface imports the module, the four old formulas and the exact-sounding labels are gone', () => {
  const page = read('pages/tools/table-selection-calculator.js');
  importsModule('pages/tools/table-selection-calculator.js', 'table-selection-calculator');
  for (const file of [SURFACES.engine, SURFACES.mcp, SURFACES.stream, SURFACES.route]) importsModule(file, 'table-selection-calculator');

  assert.ok(!page.includes('safeRecs * 2.15'));
  assert.ok(!read(SURFACES.engine).includes('safeRecs * 12 + Math.min(25, depth / 10)'));
  assert.ok(!read(SURFACES.stream).includes('whales * 22'));
  assert.ok(!read(SURFACES.route).includes('whales * 22'));
  assert.ok(!read(SURFACES.mcp).includes('vpipWhalesCount * 22'));
  assert.ok(!read(SURFACES.mcp).includes('0.45 + (rawScore / 100) * 1.35'));
  assert.ok(!read(SURFACES.stream).includes('0.45 + (score / 100) * 1.35'));

  assert.ok(page.includes('Rule-Of-Thumb Estimate (After Rake)'));
  assert.ok(page.includes('{TABLE_RULE_TEXT}'), 'the rule is printed beside the number');
  for (const banned of ['Projected Net Hourly Winrate', 'Projected Winrate', 'Expected Hourly Table EV', 'Pre-Rake Gross Winrate', 'Solver', 'badgeType="gto"', 'Postflop GTO']) {
    assert.ok(!page.includes(banned), `"${banned}" must not appear on the table selection page`);
  }
  assert.doesNotMatch(page, /Number\(q\.(recs|depth|straddle|bomb|rake)\) \|\|/);
  assert.ok(!page.includes('Number(recPlayers) ?? 5'));
});

// ───────────────────────────── mtt-grind-planner ─────────────────────────────

test('mtt-grind-planner: zero-cash probability is the binomial zero term for the ITM you enter', () => {
  // Independent reference: 1 minus the sum of every "at least one cash" binomial term.
  const choose = (n, k) => {
    let c = 1;
    for (let i = 1; i <= k; i += 1) c = (c * (n - k + i)) / i;
    return c;
  };
  for (const [p, n] of [[0.15, 14], [0.18, 10], [0.25, 6], [0.11, 40], [0, 9], [1, 3]]) {
    let atLeastOne = 0;
    for (let k = 1; k <= n; k += 1) atLeastOne += choose(n, k) * p ** k * (1 - p) ** (n - k);
    close(zeroCashProbability(p, n), 1 - atLeastOne, 1e-12);
    close(mttGrindPlan({ mtts: n, itm: p * 100 }).zeroCashProb, 1 - atLeastOne, 1e-12);
  }
  // (1 - 0.18)^10 = 13.7%, the figure in the page's own FAQ.
  assert.equal((zeroCashProbability(0.18, 10) * 100).toFixed(1), '13.7');
  // ROI no longer moves it. The hidden curve gave 10.3% / 6.5% / 3.5% for ROI 0 / 22 / 50 at 14 MTTs.
  const values = [0, 22, 50].map((roi) => mttGrindPlan({ mtts: 14, roi, itm: 15 }).zeroCashPct.toFixed(1));
  assert.deepEqual(values, ['10.3', '10.3', '10.3']); // 0.85^14 = 0.10277
  assert.equal(MTT_DEFAULTS.itm, 15);
});

test('mtt-grind-planner: the 100 / 200 ABI card computes 100 and 200 effective ABIs', () => {
  // $55 ABI + 30% bullets = $71.50 effective. 100 x 71.50 = 7,150; 200 x 71.50 = 14,300.
  // The page used to show $6,078 (field 300) and $8,938 (field 1,500) under "100 ABI".
  for (const field of [300, 800, 1500]) {
    const plan = mttGrindPlan({ abi: 55, bullets: 30, field });
    assert.equal(plan.bankroll100, 7150);
    assert.equal(plan.bankroll200, 14300);
  }
  // The field-size adjustment survives only as a labelled rule of thumb with its real multiple.
  const big = mttGrindPlan({ abi: 55, bullets: 30, field: 1500 });
  assert.equal(big.fieldAbiLow, 125);
  close(big.fieldBankrollLow, 125 * 71.5, 1e-9);
  const small = mttGrindPlan({ abi: 55, bullets: 30, field: 300 });
  assert.equal(small.fieldAbiLow, 85);
  close(small.fieldBankrollLow, 85 * 71.5, 1e-9);
});

test('mtt-grind-planner: bullets=0 and roi=0 restore as 0, on the page and the share card', async () => {
  assert.equal(mttNum('0', 30, 0, 200), 0);
  assert.equal(mttNum('0', 22, -100, 1000), 0);
  assert.equal(mttNum('', 30, 0, 200), 30);
  // 14 x $55 freezeouts = $770 at risk, +$0 at 0% ROI (the page restored $1,001 and +$220.22).
  const plan = mttGrindPlan({ mtts: '14', abi: '55', bullets: '0', roi: '0' });
  assert.equal(plan.totalExposure, 770);
  assert.equal(plan.expectedProfit, 0);
  const spot = computeValidatedSolvedSpot('mtt-grind-planner', { mtts: '14', abi: '55', bullets: '0', roi: '0' });
  assert.equal(spot.statValue, '$770 Slate Risk \u2022 +$0 Expected');
  // Defaults: 14 x 55 x 1.30 = 1,001; x 22% = 220.22.
  const def = mttGrindPlan({});
  close(def.totalExposure, 1001, 1e-9);
  close(def.expectedProfit, 220.22, 1e-9);
  assert.equal(signedDollars(-220.22, 2), '-$220.22'); // used to print "+$-220.22"
  assert.equal(signedDollars(220.22, 2), '+$220.22');

  const tool = await mcp('calculate_mtt_session_abi_plan', { tournaments_count: 14, average_buy_in_dollars: 55, expected_bullets_per_mtt: 1.3, itm_rate_percent: 15, expected_roi_percent: 22 });
  assert.equal(tool.total_session_exposure_dollars, 1001);
  assert.equal(tool.probability_of_zero_cashes_brick_session_percent, Number(def.zeroCashPct.toFixed(2)));
  assert.equal(tool.expected_session_ev_profit_dollars, 220);
  assert.equal(tool.bankroll_at_100_effective_abis_dollars, 7150);

  const md = renderHubToolMarkdown('/tools/mtt-grind-planner', { mtts: '14', abi: '55', bullets: '0', roi: '0' });
  assert.match(md, /\$770 Slate Risk/);
  assert.match(md, /10\.3% Chance Of Zero Cashes At A 15% ITM Rate/);
});

test('mtt-grind-planner: every surface imports the module; the hidden curve and the Solver badge are gone', () => {
  const page = read('pages/tools/mtt-grind-planner.js');
  importsModule('pages/tools/mtt-grind-planner.js', 'mtt-grind-planner');
  for (const file of [SURFACES.engine, SURFACES.mcp, SURFACES.route]) importsModule(file, 'mtt-grind-planner');
  assert.ok(!page.includes('0.15 * (1 + safeRoi / 120)'));
  assert.ok(!page.includes('fieldMult'));
  assert.ok(!page.includes('Solver'));
  assert.doesNotMatch(page, /Number\(q\.(bullets|roi|mtts|abi|field|br)\) \|\|/);
  assert.ok(!page.includes('Number(bulletAllowancePct) ?? 30'));
  assert.ok(page.includes('itm: itmRatePct'), 'the ITM input is written back to the URL');
  assert.ok(page.includes('Your ITM Rate'), 'ITM is an explicit input');
  assert.ok(page.includes('Bankroll At 100 / 200 Effective ABIs'));
  assert.ok(!read(SURFACES.engine).includes('safeMtts * abi * (1 + bullets / 100)'));
  assert.ok(!read(SURFACES.mcp).includes('Math.pow(1 - itmRatePct / 100, mttCount)'));
});

// ───────────────────────────── poker-trip-planner ─────────────────────────────

test('poker-trip-planner: module matches a day-by-day ledger', () => {
  // Independent reference: build the trip as a ledger of individual charges.
  const cases = [
    { days: 10, flight: 480, hotel: 165, food: 85, buyins: 12000, bullets: 1.35, roi: 22, chrs: 2, crate: 45 },
    { days: 3, flight: 0, hotel: 0, food: 50, buyins: 2000, bullets: 1, roi: 0, chrs: 0, crate: 0 },
    { days: 7, flight: 420, hotel: 210, food: 95, buyins: 8500, bullets: 1.3, roi: -10, chrs: 3, crate: 50 },
  ];
  for (const c of cases) {
    const ledger = [c.flight];
    let cash = 0;
    for (let d = 0; d < c.days; d += 1) {
      ledger.push(c.hotel, c.food);
      cash += c.chrs * c.crate;
    }
    const overhead = ledger.reduce((a, b) => a + b, 0);
    const action = c.buyins * c.bullets;
    const trip = tripBudget(c);
    close(trip.overhead, overhead, 1e-9);
    close(trip.totalAction, action, 1e-9);
    close(trip.expenseRakePct, (100 * overhead) / action, 1e-9);
    close(trip.breakEven, action + overhead, 1e-9);
    close(trip.netProfit, (action * c.roi) / 100 + cash - overhead, 1e-6);
  }
  assert.equal(tripBudget({ buyins: 0 }).expenseRakePct, null);
});

test('poker-trip-planner: one expense-rake definition everywhere (it was 18.4% against 24.8%)', async () => {
  // 480 + 10 x (165 + 85) = 2,980 overhead. 12,000 x 1.35 = 16,200 total action.
  // 2,980 / 16,200 = 18.4%. Break-even 16,200 + 2,980 = 19,180.
  // (2,980 / 12,000 = 24.8% was the other surfaces' answer for the same link.)
  const q = { days: '10', flight: '480', hotel: '165', food: '85', buyins: '12000', bullets: '1.35' };
  const trip = tripBudget(q);
  assert.equal(trip.overhead, 2980);
  assert.equal(trip.expenseRakePct.toFixed(1), '18.4');
  assert.equal(trip.breakEven, 19180);

  const spot = computeValidatedSolvedSpot('poker-trip-planner', q);
  assert.equal(spot.statValue, '$2,980 Travel (18.4% Of Total Action)');
  assert.match(spot.summaryText, /Break-Even Gross Winnings \$19,180/);
  assert.doesNotMatch(spot.statValue + spot.summaryText, /24\.8%|14,980/);

  const md = renderHubToolMarkdown('/tools/poker-trip-planner', q);
  assert.match(md, /18\.4% Of Total Action/);
  assert.ok(md.includes(TRIP_RAKE_LABEL));

  const chat = evaluateStreamCommand({ cmd: 'trip', q: '10 2980 12000 1.35' }).text;
  assert.match(chat, /Expense Rake = 18\.4% Of Total Action \| Breakeven Target = \$19,180/);
  // Three-number form is unchanged in value: 1,500 / 5,000 = 30.0%, break-even 6,500.
  assert.match(evaluateStreamCommand({ cmd: 'trip', q: '5 1500 5000' }).text, /Expense Rake = 30\.0% Of Total Action \| Breakeven Target = \$6,500/);

  const tool = await mcp('calculate_poker_trip_budget', { nights: 10, flight_dollars: 480, hotel_per_night_dollars: 165, food_per_day_dollars: 85, ground_transport_dollars: 0, planned_buyins_dollars: 12000, bullets_multiplier: 1.35 });
  assert.equal(tool.total_travel_overhead_dollars, 2980);
  assert.equal(tool.effective_expense_overhead_rake_percent, 18.4);
  assert.equal(tool.breakeven_gross_winnings_required_dollars, 19180);
  assert.equal(tool.expense_rake_denominator, TRIP_RAKE_LABEL);
});

test('poker-trip-planner: flight=0 and hotel=0 restore as 0', async () => {
  assert.equal(tripNum('0', 480, 0, 1000000), 0);
  assert.equal(tripNum('', 480, 0, 1000000), 480);
  // A 3-day drive-in trip with a free room: 3 x $50 = $150 (the page restored $1,125).
  const trip = tripBudget({ days: '3', flight: '0', hotel: '0', food: '50', buyins: '2000' });
  assert.equal(trip.overhead, 150);
  const spot = computeValidatedSolvedSpot('poker-trip-planner', { days: '3', flight: '0', hotel: '0', food: '50', buyins: '2000' });
  assert.match(spot.statValue, /^\$150 Travel/);
  const tool = await mcp('calculate_poker_trip_budget', { nights: 3, flight_dollars: 0, hotel_per_night_dollars: 0, food_per_day_dollars: 50, ground_transport_dollars: 0, planned_buyins_dollars: 2000 });
  assert.equal(tool.total_travel_overhead_dollars, 150);

  const page = read('pages/tools/poker-trip-planner.js');
  assert.doesNotMatch(page, /Number\(q\.(flight|hotel|food|roi|chrs|crate|days|buyins|bullets)\) \|\|/);
  assert.ok(page.includes('tripNum(q.flight'));
  assert.ok(page.includes('tripNum(q.hotel'));
});

test('poker-trip-planner: every surface imports the module; old denominators and the typed table are gone', () => {
  const page = read('pages/tools/poker-trip-planner.js');
  importsModule('pages/tools/poker-trip-planner.js', 'poker-trip-planner');
  for (const file of [SURFACES.engine, SURFACES.mcp, SURFACES.stream, SURFACES.route]) importsModule(file, 'poker-trip-planner');
  assert.ok(!read(SURFACES.engine).includes('(travelCost / buyins) * 100'));
  assert.ok(!read(SURFACES.stream).includes('(expenses / buyins) * 100'));
  assert.ok(!read(SURFACES.mcp).includes('totalTravelOverheadDollars / plannedBuyInsDollars'));
  assert.ok(!page.includes('totalTripOverhead / totalTournamentAction'));
  assert.ok(page.includes('{TRIP_RAKE_LABEL}'), 'the denominator is stated in the label');
  assert.ok(!page.includes('% Of Buy-Ins'));
  for (const typed of ['$2,500 To $3,400 Overhead', 'Under 20% Expense Drag', '$950 To $1,300 Overhead']) assert.ok(!page.includes(typed));
  assert.ok(page.includes('TRIP_PRESETS.map('), 'the reference table is generated from the presets');
});
