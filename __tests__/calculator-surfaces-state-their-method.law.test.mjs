/**
 * LAW: a machine surface says whether its number is exact.
 *
 * Follow-up to the 2026-12-17 calculator audit
 * (docs/changelog/2026-12-17-every-calculator-audited.md). Three surfaces
 * still presented a sample or a sign-blind figure as a fact:
 *   - the MCP calculate_poker_odds tool described itself as "exact" but dealt
 *     every preflop spot from an unseeded random generator;
 *   - the public /api/ai/icm route switched to simulation above twelve players
 *     without saying so;
 *   - the Academy matchup widget printed "+" in front of a net EV that can be
 *     negative.
 * Each now reads the shared module and reports its method. These tests fail
 * if any of them drifts back.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { exactSpotEquity } from '../src/lib/poker/tools/poker-odds-calculator.mjs';
import { formatSignedBb } from '../src/lib/seo/matchupMathInsights.mjs';
import { ICM_EXACT_MAX_PLAYERS } from '../src/lib/poker/tools/icm-calculator.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

const odds = async (args) => JSON.parse((await executeMcpTool('calculate_poker_odds', args)).content[0].text);

test('MCP odds: heads-up preflop Hold\'em is enumerated exactly and matches the reference', async () => {
  const r = await odds({ hands: ['AhKd', '2c2s'] });
  assert.equal(r.method, 'exact');
  assert.equal(r.evaluated_runouts, 1712304);
  // Exact AKo (Ah Kd) vs 22 (2c 2s): 46.96% / 53.04%, the published matchup figure.
  assert.equal(r.seats[0].equity_percent, 46.96);
  assert.equal(r.seats[1].equity_percent, 53.04);
  // Same answer twice: an exact method has no run-to-run noise.
  const again = await odds({ hands: ['AhKd', '2c2s'] });
  assert.deepEqual(again.seats, r.seats);
});

test('MCP odds: a three-way preflop spot is exact too', async () => {
  const r = await odds({ hands: [['Ah', 'Ad'], ['Kc', 'Ks'], ['Qh', 'Qd']] });
  assert.equal(r.method, 'exact');
  assert.equal(r.evaluated_runouts, 1370754);
  assert.deepEqual(r.seats.map((s) => s.equity_percent), [66.51, 18.88, 14.62]);
});

test('MCP odds: a spot too large to enumerate is labelled a sample', async () => {
  const r = await odds({ game: 'plo4', hands: ['AhAdKhQs', 'JcTc9d8d'], iterations: 500 });
  assert.equal(r.method, 'sampled');
  assert.match(r.method_note, /^Random sample of 500 deals/);
  assert.equal(exactSpotEquity({ game: 'plo4', hands: [['Ah', 'Ad', 'Kh', 'Qs'], ['Jc', 'Tc', '9d', '8d']] }), null);
  // With a flop the same Omaha spot is small enough to deal every board.
  const flop = await odds({ game: 'plo4', hands: ['AhAdKhQs', 'JcTc9d8d'], board: '2c,7h,Ks' });
  assert.equal(flop.method, 'exact');
  assert.equal(flop.evaluated_runouts, 820);
});

test('MCP odds description no longer calls a sample exact', () => {
  const src = read('src/lib/mcp/mcpServer.mjs');
  assert.doesNotMatch(src, /Calculate exact equity, win, and tie probabilities/);
  assert.doesNotMatch(src, /exact Monte Carlo/);
});

test('/api/ai/icm reads the shared module and states exact versus simulated', async () => {
  const src = read('pages/api/ai/icm.js');
  assert.match(src, /icm-calculator\.mjs/);
  assert.doesNotMatch(src, /engines\/ICMCalculator/);
  const { default: handler } = await import('../pages/api/ai/icm.js');
  const call = async (stacks, payouts) => {
    let status = 0;
    let body = null;
    const res = {
      setHeader() {},
      status(c) { status = c; return this; },
      json(b) { body = b; return this; },
      end() { return this; },
    };
    await handler({ method: 'GET', query: { stacks: stacks.join(','), payouts: payouts.join(',') }, headers: {} }, res);
    return { status, body };
  };
  const small = await call([50000, 30000, 20000], [5000, 3000, 2000]);
  assert.equal(small.status, 200);
  assert.equal(small.body.method, 'exact');
  assert.match(small.body.method_label, /Exact/);
  const many = Array.from({ length: ICM_EXACT_MAX_PLAYERS + 3 }, (_, i) => 10000 + i * 1000);
  const big = await call(many, [5000, 3000, 2000]);
  assert.equal(big.status, 200);
  assert.notEqual(big.body.method, 'exact');
  assert.match(big.body.method_label, /Not Exact/);
  assert.ok(big.body.simulated_trials > 0);
});

test('a net EV prints its true sign', () => {
  assert.equal(formatSignedBb(1.254), '+1.25 BB');
  assert.equal(formatSignedBb(-0.4), '-0.40 BB');
  assert.equal(formatSignedBb(0), '0.00 BB');
  assert.equal(formatSignedBb(-0.001), '0.00 BB');
  const widget = read('src/components/training/academy/AcademyInlineWidgets.jsx');
  assert.doesNotMatch(widget, /\+\{insights\.netEv100BB\}/);
  assert.match(widget, /formatSignedBb\(insights\.netEv100BB\)/);
});

test('MCP board texture guide returns every guideline field, never a silently dropped blank', async () => {
  // 2026-12-17: the guide dataset renamed its fields and the tool kept reading the
  // old names; JSON dropped the undefined values and the tool returned no c-bet
  // data at all while its test still passed. Every field must be present and filled.
  const fields = [
    'cbet_guideline_label', 'cbet_guideline', 'cbet_frequency', 'cbet_size',
    'cbet_guideline_check_percent', 'cbet_guideline_small_bet_percent',
    'cbet_guideline_big_bet_percent', 'cbet_guideline_total_bet_percent', 'defender_check_raise',
  ];
  const { BOARD_TEXTURES } = await import('../src/content/learn/boardTextures.js');
  assert.ok(BOARD_TEXTURES.length >= 12);
  for (const t of BOARD_TEXTURES) {
    const r = JSON.parse((await executeMcpTool('get_flop_board_texture_guide', { slug: t.slug })).content[0].text);
    for (const f of fields) {
      assert.ok(r[f] !== undefined && r[f] !== null && r[f] !== '', `${t.slug}: ${f} missing`);
    }
    assert.match(r.cbet_guideline_label, /Not Solver Output/);
  }
  const src = read('src/lib/mcp/mcpServer.mjs');
  assert.doesNotMatch(src, /t\.(gtoCbetFreq|optimalCbetSize|checkRaiseFreq)\b/);
});

test('MCP tax description is built from the tax module, not typed', () => {
  const src = read('src/lib/mcp/mcpServer.mjs');
  const i = src.indexOf("name: 'calculate_poker_taxes_w2g'");
  assert.ok(i > 0);
  const block = src.slice(i, i + 1500);
  assert.match(block, /\$\{POKER_TAX_LOSS_RULE_SHORT\}/);
  assert.match(block, /\$\{POKER_TAX_W2G_CONFIRM_LINE\}/);
  assert.doesNotMatch(block, /5,000 dollars is a working figure/);
});

test('no page says 24% is withheld from every poker tournament win', async () => {
  // IRS Instructions for Forms W-2G and 5754 (Rev. January 2026): when the payer
  // files Form W-2G for a poker tournament winner, regular gambling withholding
  // does not apply; 24% backup withholding applies only without a taxpayer ID.
  // 13 travel-corridor labels said "24% Federal W-2G On Net Tournament Wins".
  const { POKER_TAX_TOURNAMENT_WITHHOLDING_SHORT } = await import('../src/lib/poker/tools/poker-tax-calculator.mjs');
  assert.match(POKER_TAX_TOURNAMENT_WITHHOLDING_SHORT, /Backup Withholding Only If No Taxpayer ID/);
  const { readdirSync, statSync } = await import('node:fs');
  const files = [];
  const walk = (rel) => {
    for (const name of readdirSync(path.join(root, rel))) {
      const child = `${rel}/${name}`;
      if (statSync(path.join(root, child)).isDirectory()) walk(child);
      else if (/\.(js|jsx|mjs)$/.test(name)) files.push(child);
    }
  };
  walk('pages');
  walk('src');
  files.push('public/llms.txt', 'public/llms-full.txt');
  assert.ok(files.length > 3000, `scan read only ${files.length} files`);
  const bad = [];
  for (const rel of files) {
    for (const line of read(rel).split('\n')) {
      if (/24% (Federal )?(W-2G|Withholding)|Withhold(s|ing)? 24%/i.test(line) && !/backup|no (ssn|tin|taxpayer)|without a/i.test(line)) {
        bad.push(`${rel}: ${line.trim().slice(0, 120)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
