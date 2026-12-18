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
  assert.match(widget, /formatSigned\(insights\.netEv100BB\)\} BB/);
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

test('MCP matchup lookup: fallback prose is computed and every link resolves', async () => {
  // The fallback table carried typed flop shifts and stack-off notes; an audit
  // found most wrong and 55 vs JTs with the favourite backwards. They are now
  // taken from the tools registry's enumerated notes, and links go to the page
  // that actually carries the matchup instead of a 404 under /learn/matchups.
  const { CANONICAL_HAND_MATCHUPS_FALLBACK, matchupPagePath } = await import('../src/lib/mcp/mcpServer.mjs');
  const { getHandMatchupBySlug } = await import('../src/content/learn/matchups.js');
  const { getToolHandMatchup } = await import('../src/content/tools/handMatchups.js');
  assert.ok(CANONICAL_HAND_MATCHUPS_FALLBACK.length >= 20);
  const src = read('src/lib/mcp/mcpServer.mjs');
  const table = src.slice(src.indexOf('export const CANONICAL_HAND_MATCHUPS_FALLBACK'), src.indexOf(']));', src.indexOf('export const CANONICAL_HAND_MATCHUPS_FALLBACK')));
  assert.doesNotMatch(table, /flopShifts:|stackOffNotes:|\d+(\.\d+)?%/);
  for (const m of CANONICAL_HAND_MATCHUPS_FALLBACK) {
    const p = matchupPagePath(m.slug);
    const slug = p.split('/').pop();
    const ok = (p.startsWith('/learn/matchups/') && getHandMatchupBySlug(slug))
      || (p.startsWith('/tools/odds/') && getToolHandMatchup(slug))
      || p === '/tools/poker-odds-calculator';
    assert.ok(ok, `${m.slug} links to ${p}, which does not exist`);
    const r = JSON.parse((await executeMcpTool('lookup_hand_matchup', { slug: m.slug })).content[0].text);
    assert.equal(r.citation_url, `https://smarter.poker${matchupPagePath(r.slug)}`);
  }
  const fives = JSON.parse((await executeMcpTool('lookup_hand_matchup', { slug: '55-vs-jts' })).content[0].text);
  assert.ok(fives.handB_equity_percent > fives.handA_equity_percent, 'JTs is the favourite over 55');
  assert.doesNotMatch(fives.category, /50\/50/);
});

test('/api/ai/odds enumerates exactly where it can and states its method', async () => {
  // The public odds route sampled every preflop spot with 5,000 unseeded deals
  // (about 0.7 points of noise) although an exact answer takes about 100 ms.
  const { default: handler } = await import('../pages/api/ai/odds.js');
  const call = async (query) => {
    let body = null;
    let status = 0;
    const res = { setHeader() {}, status(c) { status = c; return this; }, json(b) { body = b; return this; }, end() { return this; } };
    await handler({ method: 'GET', query, headers: {} }, res);
    return { status, body };
  };
  const hu = await call({ hands: 'AhKd;2c2s' });
  assert.equal(hu.status, 200);
  assert.equal(hu.body.method, 'exact');
  assert.deepEqual(hu.body.seats.map((s) => s.equity_percent), [46.96, 53.04]);
  const plo = await call({ hands: 'AhAdKhQs;JcTc9d8d', game: 'plo4', iterations: '500' });
  assert.equal(plo.body.method, 'sampled');
  assert.match(plo.body.method_note, /^Random sample of 500 deals/);
});
