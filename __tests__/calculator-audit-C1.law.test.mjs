/**
 * LAW (calculator audit, batch C1): each of these calculators has ONE pure
 * module under src/lib/poker/tools/, every surface imports it, and nothing
 * published is a typed-in figure.
 *
 *   poker-odds-calculator   (the static matchup registries)
 *   outs-calculator
 *   plo-outs-calculator
 *   who-wins-calculator
 *   multiway-all-in-calculator
 *   pot-odds-calculator
 *   bluff-catching-calculator
 *   board-texture-analyzer  (facts exact; c-bet mix labelled as a guideline)
 *
 * Each block checks the module against an INDEPENDENT reference written in
 * this file, pins the wrong-versus-right example the audit found, and checks
 * that the page, the Markdown renderer, the share card, the MCP tool and the
 * stream command read the module.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as SD from '../src/lib/poker/tools/exactShowdown.mjs';
import * as ODDS from '../src/lib/poker/tools/poker-odds-calculator.mjs';
import * as OUTS from '../src/lib/poker/tools/outs-calculator.mjs';
import * as PLO from '../src/lib/poker/tools/plo-outs-calculator.mjs';
import * as WHO from '../src/lib/poker/tools/who-wins-calculator.mjs';
import * as MW from '../src/lib/poker/tools/multiway-all-in-calculator.mjs';
import * as POT from '../src/lib/poker/tools/pot-odds-calculator.mjs';
import * as BC from '../src/lib/poker/tools/bluff-catching-calculator.mjs';
import * as BT from '../src/lib/poker/tools/board-texture-analyzer.mjs';
import { HAND_MATCHUP_COUNTS } from '../src/content/tools/handMatchupCounts.generated.mjs';
import { TOOL_HAND_MATCHUPS } from '../src/content/tools/handMatchups.js';
import { HAND_MATCHUPS, getMatchupBySlug } from '../src/content/learn/matchups.js';
import { calculateEquity, makeCard } from '../src/lib/poker/pokerOddsEngine.js';
import {
  renderOutsCalculatorMarkdown,
  renderPotOddsCalculatorMarkdown,
  renderWhoWinsCalculatorMarkdown,
  renderBoardTextureAnalyzerMarkdown,
  renderPokerOddsCalculatorMarkdown,
} from '../src/lib/seo/markdownIngestion.mjs';
import { computeValidatedSolvedSpot } from '../src/lib/seo/solvedSpotEngine.js';
import { executeMcpTool, CANONICAL_HAND_MATCHUPS_FALLBACK } from '../src/lib/mcp/mcpServer.mjs';
import { evaluateStreamCommand as runStreamCommand } from '../pages/api/stream/cmd.js';
import { renderHubToolMarkdown } from '../pages/api/hub-tool-markdown.js';
import { computeMatchupMathInsights } from '../src/lib/seo/matchupMathInsights.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const P = (s) => SD.parseCardList(s).cards;
const evaluateStreamCommand = (cmd, q) => runStreamCommand({ cmd, q });
const mcp = async (name, args) => JSON.parse((await executeMcpTool(name, args)).content[0].text);

const SURFACES = {
  md: 'src/lib/seo/markdownIngestion.mjs',
  spot: 'src/lib/seo/solvedSpotEngine.js',
  mcp: 'src/lib/mcp/mcpServer.mjs',
  cmd: 'pages/api/stream/cmd.js',
  route: 'pages/api/hub-tool-markdown.js',
};
function assertImports(rel, slug) {
  assert.match(read(rel), new RegExp(`poker/tools/${slug}\\.mjs`), `${rel} must import the ${slug} module`);
}

// ── Independent reference evaluator ────────────────────────────────────────
// Written differently from the module on purpose: it scores each of the 21
// five-card subsets from rank counts and keeps the best, where the module
// ranks all seven cards at once from suit bitmasks.
const REF_CAT = 13 ** 5;
function refFive(cards) {
  const ranks = cards.map((c) => c >> 2).sort((a, b) => b - a);
  const flush = cards.every((c) => (c & 3) === (cards[0] & 3));
  const uniq = [...new Set(ranks)];
  let straightHigh = -1;
  if (uniq.length === 5) {
    if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
    else if (ranks.join(',') === '12,3,2,1,0') straightHigh = 3;
  }
  const count = new Map();
  for (const r of ranks) count.set(r, (count.get(r) || 0) + 1);
  const groups = [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  let cat;
  let tie;
  if (flush && straightHigh >= 0) { cat = 8; tie = [straightHigh]; }
  else if (shape === '41') { cat = 7; tie = groups.map((g) => g[0]); }
  else if (shape === '32') { cat = 6; tie = groups.map((g) => g[0]); }
  else if (flush) { cat = 5; tie = ranks; }
  else if (straightHigh >= 0) { cat = 4; tie = [straightHigh]; }
  else if (shape === '311') { cat = 3; tie = groups.map((g) => g[0]); }
  else if (shape === '221') { cat = 2; tie = groups.map((g) => g[0]); }
  else if (shape === '2111') { cat = 1; tie = groups.map((g) => g[0]); }
  else { cat = 0; tie = ranks; }
  // Tie-break lists have the same length inside a category, so base 13 orders them.
  return cat * REF_CAT + tie.reduce((acc, r) => acc * 13 + r, 0);
}
const refCategory = (score) => Math.floor(score / REF_CAT);
function refBest(cards) {
  let best = -1;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++) for (let b = a + 1; b < n - 3; b++) for (let c = b + 1; c < n - 2; c++)
    for (let d = c + 1; d < n - 1; d++) for (let e = d + 1; e < n; e++) {
      const v = refFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
      if (v > best) best = v;
    }
  return best;
}
function refOmaha(hole, board) {
  let best = -1;
  for (let a = 0; a < hole.length - 1; a++) for (let b = a + 1; b < hole.length; b++)
    for (let i = 0; i < board.length - 2; i++) for (let j = i + 1; j < board.length - 1; j++) for (let k = j + 1; k < board.length; k++) {
      const v = refFive([hole[a], hole[b], board[i], board[j], board[k]]);
      if (v > best) best = v;
    }
  return best;
}
// Deterministic shuffles so the test never flakes.
const rnd = SD.seededRandom(7);
function deal(n) {
  const d = [...Array(52).keys()];
  for (let i = 0; i < n; i++) { const j = i + Math.floor(rnd() * (52 - i)); [d[i], d[j]] = [d[j], d[i]]; }
  return d.slice(0, n);
}

// ═══ shared evaluator ══════════════════════════════════════════════════════
test('shared evaluator orders 20,000 random seven-card showdowns like the brute-force reference', () => {
  for (let t = 0; t < 20000; t++) {
    const d = deal(9);
    const board = d.slice(0, 5);
    const a = [...d.slice(5, 7), ...board];
    const b = [...d.slice(7, 9), ...board];
    assert.equal(Math.sign(SD.rankCards(a) - SD.rankCards(b)), Math.sign(refBest(a) - refBest(b)), `${a} vs ${b}`);
  }
});

test('shared evaluator agrees with pokerOddsEngine on exact flop spots (the interactive calculator engine)', () => {
  const R = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const S = { 0: 'spades', 1: 'hearts', 2: 'diamonds', 3: 'clubs' };
  const toEngine = (id) => makeCard(R[id >> 2], S[id & 3]);
  for (let t = 0; t < 12; t++) {
    const d = deal(7);
    const mine = SD.enumerateEquity({ hands: [d.slice(0, 2), d.slice(2, 4)], board: d.slice(4, 7) });
    const engine = calculateEquity({ game: 'nlhe', hands: [d.slice(0, 2).map(toEngine), d.slice(2, 4).map(toEngine)], board: d.slice(4, 7).map(toEngine) });
    assert.equal(engine[0].exact, true);
    close(mine.equity[0] * 100, engine[0].equity, 1e-9);
    assert.equal(mine.boards, 990);
  }
});

// ═══ poker-odds-calculator: static matchup registries ═════════════════════
test('matchup registry: every published win / loss / tie equals its generated count', () => {
  assert.equal(TOOL_HAND_MATCHUPS.length, 150);
  for (const m of TOOL_HAND_MATCHUPS) {
    const c = HAND_MATCHUP_COUNTS[`tools:${m.slug}`];
    assert.ok(c, `counts for ${m.slug}`);
    assert.equal(c.a, m.handACards, `${m.slug} cards changed: rerun scripts/tools/generate-hand-matchup-equities.mjs`);
    assert.equal(c.b, m.handBCards || '');
    assert.equal(c.winA + c.winB + c.tie, c.boards);
    const p = SD.headsUpPercentages(c);
    assert.deepEqual([m.winA, m.winB, m.tie, m.equityA, m.equityB], [p.winA, p.winB, p.tie, p.equityA, p.equityB], m.slug);
    assert.equal(m.equityMethod, c.method);
  }
  const sampled = TOOL_HAND_MATCHUPS.filter((m) => m.equityMethod !== 'exact').map((m) => m.slug);
  assert.deepEqual(sampled, ['aakk-vs-random-plo4'], 'only Omaha against a random hand is sampled');
});

test('matchup registry: audit examples are re-enumerated here with the reference evaluator', () => {
  // AsKh v 2d2c was published 49.23 / 50.11 / 0.66 (AK shown as a 49.56% hand);
  // dealing all 1,712,304 boards gives 46.67 / 52.75 / 0.58.
  const count = (a, b) => {
    const used = new Set([...a, ...b]);
    const deck = [...Array(52).keys()].filter((c) => !used.has(c));
    let wa = 0, wb = 0, t = 0;
    for (let i = 0; i < 44; i++) for (let j = i + 1; j < 45; j++) for (let k = j + 1; k < 46; k++) for (let l = k + 1; l < 47; l++) for (let m = l + 1; m < 48; m++) {
      const board = [deck[i], deck[j], deck[k], deck[l], deck[m]];
      const x = refBest([...a, ...board]);
      const y = refBest([...b, ...board]);
      if (x > y) wa++; else if (y > x) wb++; else t++;
    }
    return { boards: wa + wb + t, winA: wa, winB: wb, tie: t };
  };
  const ref = count(P('As Kh'), P('2d 2c'));
  assert.equal(ref.boards, 1712304);
  const stored = HAND_MATCHUP_COUNTS['tools:ako-vs-22'];
  assert.deepEqual([stored.winA, stored.winB, stored.tie], [ref.winA, ref.winB, ref.tie]);
  const row = TOOL_HAND_MATCHUPS.find((m) => m.slug === 'ako-vs-22');
  assert.deepEqual([row.winA, row.winB, row.tie, row.equityA], [46.67, 52.75, 0.58, 46.96]);
  // The module's enumerator returns the same counts.
  assert.deepEqual(SD.enumerateHeadsUp(P('As Kh'), P('2d 2c')), { exact: true, ...ref });
  // Known public benchmark: As Ah v Kd Kc = 1,388,072 / 317,694 / 6,538.
  assert.deepEqual(SD.enumerateHeadsUp(P('As Ah'), P('Kd Kc')), { exact: true, boards: 1712304, winA: 1388072, winB: 317694, tie: 6538 });
});

test('matchup registry: other audit pins (AKs v AQo, A3s v random, Short Deck, PLO)', () => {
  const by = (slug) => TOOL_HAND_MATCHUPS.find((m) => m.slug === slug);
  assert.deepEqual([by('aks-vs-aqo').winA, by('aks-vs-aqo').winB, by('aks-vs-aqo').tie], [73.35, 22.24, 4.41]); // was 71.52 / 23.68 / 4.80
  assert.equal(by('a3s-vs-random').equityA, 58.22); // was 59.3
  assert.equal(HAND_MATCHUP_COUNTS['tools:a3s-vs-random'].boards, 2097572400); // every board x every opposing hand
  assert.equal(HAND_MATCHUP_COUNTS['tools:aa-vs-kk-short-deck'].boards, 201376);
  // A PLO5 entry checked on a sample of boards with the reference Omaha evaluator.
  const plo = by('kkqqj-vs-t9876-plo5');
  const a = P(plo.handACards);
  const b = P(plo.handBCards);
  for (let t = 0; t < 300; t++) {
    const used = new Set([...a, ...b]);
    const deck = [...Array(52).keys()].filter((c) => !used.has(c));
    for (let i = 0; i < 5; i++) { const j = i + Math.floor(rnd() * (deck.length - i)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const board = deck.slice(0, 5);
    assert.equal(Math.sign(SD.rankOmaha(a, board) - SD.rankOmaha(b, board)), Math.sign(refOmaha(a, board) - refOmaha(b, board)));
  }
  assert.equal(plo.equityA, 58); // was 58.60
});

test('learn matchups: suit-averaged class figures come from counts; the reversed favourite and the alias bug are fixed', () => {
  for (const m of HAND_MATCHUPS) {
    const c = HAND_MATCHUP_COUNTS[`learn:${m.slug}`];
    assert.ok(c, m.slug);
    const p = SD.headsUpPercentages(c);
    assert.deepEqual([m.handAWinPct, m.handBWinPct, m.tiePct, m.handAEquity, m.handBEquity], [p.winA, p.winB, p.tie, p.equityA, p.equityB], m.slug);
    assert.equal(c.boards, c.pairings * 1712304);
  }
  // Independent: average QQ v AKs over the pairings by fixing QQ's suits (one suit orbit).
  const qq = ODDS.exactMatchup('QQ', 'AKs');
  const stored = ODDS.classMatchup('qq-vs-aks');
  close(qq.equityA, stored.equityA, 1e-9);
  // 55 v KTs was published 50.84 / 48.68 with 55 as the favourite; KTs is ahead.
  const fives = HAND_MATCHUPS.find((m) => m.slug === '55-vs-kts');
  assert.ok(fives.handBEquity > fives.handAEquity);
  // 'jj-vs-aks' used to be aliased to the AQs matchup.
  assert.equal(getMatchupBySlug('jj-vs-aks'), null);
});

test('poker odds: stream strings, MCP fallback table, share card and Markdown all read the counts', async () => {
  assertImports(SURFACES.cmd, 'poker-odds-calculator');
  assertImports(SURFACES.mcp, 'poker-odds-calculator');
  assertImports(SURFACES.spot, 'poker-odds-calculator');
  assertImports(SURFACES.md, 'poker-odds-calculator');
  const cmd = read(SURFACES.cmd);
  assert.doesNotMatch(cmd, /93\.2% vs 6\.8%|19\.6% Turn Only|17\.4% Turn Only|53\.7% Win vs 45\.9% Win/, 'typed odds strings are gone');
  const aa = evaluateStreamCommand('odds', 'AA vs KK');
  assert.ok(aa.text.includes(ODDS.classEquityLine('aa-vs-kk')));
  assert.equal(ODDS.classEquityLine('aa-vs-kk'), '81.9% vs 18.1%');
  // 9 outs: 9/47 = 19.1% on the turn (19.6% is the river card, 9/46).
  assert.ok(evaluateStreamCommand('odds', 'flush draw').text.includes('35.0% Flop To River (19.1% Turn Only)'));
  for (const row of CANONICAL_HAND_MATCHUPS_FALLBACK) {
    const m = ODDS.classMatchup(`${row.handA}-vs-${row.handB}`);
    assert.ok(m, `counts for ${row.slug}`);
    close(row.winA, m.winA, 0.006);
    close(row.tie, m.tie, 0.006);
  }
  const jj = await mcp('lookup_hand_matchup', { slug: 'jj-vs-aks' });
  assert.equal(jj.handA, 'JJ');
  assert.equal(jj.handB, 'AKs');
  const spot = computeValidatedSolvedSpot('poker-odds-calculator', { hand1: 'AsAh', hand2: 'KdKc' });
  assert.match(spot.statValue, /81\.26% Vs KDKC 18\.74%/);
  assert.doesNotMatch(read(SURFACES.spot), /Combinatorial Equity Simulation/);
  const md = renderPokerOddsCalculatorMarkdown({ hand1: 'AsAh', hand2: 'KdKc' });
  assert.match(md, /Exact Equity\*\*: AsAh 81\.26% Vs KdKc 18\.74%/);
  // The calculator's own deep link is h0 / h1.
  assert.match(read('pages/tools/poker-odds-calculator.js'), /query\?\.h0/);
  assert.match(renderHubToolMarkdown('/tools/poker-odds-calculator', { h0: 'AsAh', h1: 'KdKc' }), /AsAh 81\.26%/);
  // Net EV with 50BB each is half the gap between the two pot shares.
  const ins = computeMatchupMathInsights({ handA: 'AA', handB: 'KK', equityA: 82, equityB: 18, winA: 81.5, winB: 17.5, tie: 1, game: 'nlhe' });
  assert.equal(ins.netEv100BB, 32); // 0.82 * 100 - 50
});

// ═══ outs-calculator ═══════════════════════════════════════════════════════
test('outs: hypergeometric figures match a brute-force count of every turn and river', () => {
  for (const outs of [1, 2, 4, 8, 9, 12, 15, 21]) {
    // Label cards 0..46; the first `outs` are outs. Count ordered-free pairs.
    let hit = 0;
    let total = 0;
    for (let a = 0; a < 47; a++) for (let b = a + 1; b < 47; b++) { total++; if (a < outs || b < outs) hit++; }
    close(OUTS.hitProbability(outs, 47, 2), hit / total, 1e-12);
    close(OUTS.hitProbability(outs, 47, 1), outs / 47, 1e-12);
    close(OUTS.hitProbability(outs, 46, 1), outs / 46, 1e-12);
  }
});

test('outs: a normal flop call is priced against the next card, the two-card figure only when all-in', () => {
  // Audit example: 9 outs, flop, pot 100, call 50. Price 50 / 150 = 33.33%.
  // Old page: compared 34.97% (two cards) -> "+EV Direct Call", $0 implied.
  // Right: one call buys the turn, 9 / 47 = 19.15% < 33.33%;
  // implied money needed = 50 / (9 / 47) - 150 = 261.11 - 150 = 111.11.
  const s = OUTS.solveOutsSpot({ outs: 9, street: 'flop', pot: 100, call: 50 });
  close(s.required, 1 / 3, 1e-12);
  close(s.nextCard, 9 / 47, 1e-12);
  assert.equal(s.isDirectCallProfitable, false);
  assert.equal(Math.round(s.minImpliedOdds), 111);
  assert.equal(s.isAllInCallProfitable, true);
  close(s.flopToRiver, 0.34967622571692875, 1e-12);
  // Turn: the river card is both the headline and the priced figure.
  const t = OUTS.solveOutsSpot({ outs: 9, street: 'turn', pot: 100, call: 20 });
  close(t.nextCard, 9 / 46, 1e-12);
  assert.equal(t.isDirectCallProfitable, true);
  // Zero is a value: a call of 0 stays 0.
  assert.equal(OUTS.solveOutsSpot({ call: 0 }).call, 0);
  assert.equal(OUTS.numberOr('0', 9), 0);
});

test('outs: every surface uses the module and the typed table is gone', async () => {
  const page = read('pages/tools/outs-calculator.js');
  assert.match(page, /poker\/tools\/outs-calculator\.mjs/);
  assert.doesNotMatch(page, /flopToRiverPct: '34\.97% \(1\.86 : 1\)'/);
  assert.doesNotMatch(page, /Number\(q\.outs\) \|\| 9/);
  assert.match(page, /If The Call Is All-In On The Flop \(Two Cards To Come\)/);
  for (const k of ['md', 'spot', 'mcp', 'cmd']) assertImports(SURFACES[k], 'outs-calculator');
  const rows = OUTS.outsReferenceRows();
  assert.equal(rows.find((r) => r.outs === 9).flopToRiverPct, '34.97');
  assert.equal(rows.find((r) => r.outs === 15).flopToRiverPct, '54.12');
  const md = renderOutsCalculatorMarkdown({ outs: 9, street: 'flop', pot: 100, call: 50 });
  assert.match(md, /One Call Buys The Turn Card Only, Which Hits 19\.15% \(Needs \$111 More/);
  const tool = await mcp('calculate_draw_outs', { outs: 9, street: 'flop' });
  assert.equal(tool.exact_flop_to_river_percent, 34.97);
  assert.equal(tool.next_card_percent, 19.15);
  assert.match(computeValidatedSolvedSpot('outs-calculator', { outs: 9 }).statValue, /34\.97% By River/);
  assert.ok(evaluateStreamCommand('outs', '9').text.includes('Turn = 19.1% | River = 19.6% | Flop-To-River = 35.0%'));
});

// ═══ plo-outs-calculator ═══════════════════════════════════════════════════
test('PLO outs: table cells are the hypergeometric formula (13 outs is 49.9%, not the 50.1% miss rate)', () => {
  // 13 outs: miss both = (32/45) * (31/44) = 992/1980 = 0.50101; hit = 0.49899.
  close(PLO.ploHitProbabilities(13).flopToRiver, 1 - (32 * 31) / (45 * 44), 1e-12);
  const rows = Object.fromEntries(PLO.ploHitReferenceRows().map((r) => [r.outs, r.flopToRiverPct]));
  assert.deepEqual(rows, { 9: '36.4', 13: '49.9', 16: '59.0', 17: '61.8', 20: '69.7', 24: '78.8' });
  const page = read('pages/tools/plo-outs-calculator.js');
  assert.doesNotMatch(page, /50\.1%|61\.9%|flopToRiver: '59\.1%'/);
});

test('PLO outs: example out counts are enumerated and match a reference count', () => {
  // Reference: deal each of the 45 turn cards; an out makes a straight or better.
  const refCount = (hole, flop) => {
    const h = P(hole);
    const f = P(flop);
    const used = new Set([...h, ...f]);
    let outs = 0;
    for (let c = 0; c < 52; c++) {
      if (used.has(c)) continue;
      if (refCategory(refOmaha(h, [...f, c])) >= 4) outs++;
    }
    return outs;
  };
  const cat = Object.fromEntries(PLO.ploWrapCatalog().map((w) => [w.id, w]));
  // id: [claimed on the old page, enumerated]
  assert.equal(cat.wrap13.totalOuts, 13);
  assert.equal(cat.wrap16.totalOuts, 17); // page said 16 outs, 12 nut
  assert.equal(cat.wrap16.nutOuts, 11);
  assert.equal(cat.wrap17.totalOuts, 13); // page said 17 outs, 14 nut
  assert.equal(cat.wrap20.totalOuts, 20);
  assert.equal(cat.wrap20.nutOuts, 14); // page said 17 nut
  assert.equal(cat.dsFlushWrap.totalOuts, 19); // page said 24
  assert.equal(refCount('Js Th 9d 4c', '8s 7c 2d'), 13);
  assert.equal(refCount('Qs Jh 8d 6c', 'Ts 9c 2d'), 17);
  assert.equal(refCount('As Kh Jd Tc', 'Qs 9c 3d'), 13);
  assert.equal(refCount('Qs Jh 8d 7c', 'Ts 9c 2d'), 20);
  assert.equal(refCount('As Js Th 9h', '8s 7s 2h'), 19);
});

test('PLO outs: equity is enumerated (820 runouts), and the 0.5 discount and x10 clamp are gone', () => {
  // Reference equity for the 13-out wrap against top set.
  const hero = P('Js Th 9d 4c');
  const vill = P('8h 8d Ac Kh');
  const flop = P('8s 7c 2d');
  const used = new Set([...hero, ...vill, ...flop]);
  const deck = [...Array(52).keys()].filter((c) => !used.has(c));
  let share = 0;
  let n = 0;
  for (let i = 0; i < deck.length - 1; i++) for (let j = i + 1; j < deck.length; j++) {
    const b = [...flop, deck[i], deck[j]];
    const x = refOmaha(hero, b);
    const y = refOmaha(vill, b);
    share += x > y ? 1 : x === y ? 0.5 : 0;
    n++;
  }
  assert.equal(n, 820);
  const w = PLO.ploWrapById('wrap13');
  close(w.equityVsHand, share / n, 1e-12);
  // The old table called this spot "Coin-Flip Equity (49%)"; it is about 41%.
  assert.equal((w.equityVsHand * 100).toFixed(1), '41.0');
  // Default preset used to print "Up To $1200" (pot x 10). Hit rate >= 50% has no upper limit.
  const s = PLO.solvePloOutsSpot({ outs: 20, nutOuts: 17, pot: 120, bet: 120 });
  assert.equal(s.maxCallOnNutOuts, Infinity);
  const low = PLO.solvePloOutsSpot({ outs: 9, nutOuts: 9, pot: 100, bet: 100 });
  // p = 1 - (36/45)(35/44) = 4/11; B = p * pot / (1 - 2p) = (400/11) / (3/11) = 133.33
  close(low.maxCallOnNutOuts, 400 / 3, 1e-9);
  const page = read('pages/tools/plo-outs-calculator.js');
  assert.doesNotMatch(page, /dirtyOuts \* 0\.5|safePot \* 10|Nut-Adjusted Realizable Equity|Flop-To-River Combined Equity/);
  assert.match(page, /poker\/tools\/plo-outs-calculator\.mjs/);
});

test('PLO outs: MCP, stream command, share card and Markdown route read the module', async () => {
  for (const k of ['spot', 'mcp', 'cmd', 'route']) assertImports(SURFACES[k], 'plo-outs-calculator');
  assert.doesNotMatch(read(SURFACES.mcp), /flopToRiverEquityPct >= 52\.5/);
  assert.doesNotMatch(read(SURFACES.cmd), /nutOutsMap/);
  const tool = await mcp('calculate_plo_wrap_outs', { wrap_type: '20' });
  assert.equal(tool.flop_to_river_completion_percent, 69.7);
  assert.equal(tool.nut_straight_outs, 14);
  assert.equal(tool.is_favorite_vs_bare_top_set, PLO.ploWrapById('wrap20').equityVsHand > 0.5);
  const flush = await mcp('calculate_plo_wrap_outs', { wrap_type: '13', flush_draw: 'double' });
  assert.equal(flush.total_unique_outs, 22); // 13 + at most 9, never +14
  assert.equal(flush.extra_flush_outs_is_upper_bound, true);
  assert.ok(evaluateStreamCommand('wrap', '13').text.includes('49.9% Flop-To-River Hit Probability'));
  const md = renderHubToolMarkdown('/tools/plo-outs-calculator', { outs: '13', nut: '13' });
  assert.match(md, /Flop-To-River Hit Probability\*\*: \*\*49\.9%\*\*/);
  assert.doesNotMatch(md, /50\.1%|80\.1%|\+14 Outs/);
  assert.match(computeValidatedSolvedSpot('plo-outs-calculator', { outs: 13, nut: 13 }).statValue, /49\.9% By River/);
});

// ═══ who-wins-calculator ═══════════════════════════════════════════════════
test('who wins: winner matches the reference on 5,000 random showdowns; duplicates are refused', async () => {
  for (let t = 0; t < 5000; t++) {
    const d = deal(9);
    const r = WHO.resolveHoldemShowdown({ board: d.slice(0, 5), hands: [d.slice(5, 7), d.slice(7, 9)] });
    const x = refBest([...d.slice(5, 7), ...d.slice(0, 5)]);
    const y = refBest([...d.slice(7, 9), ...d.slice(0, 5)]);
    assert.equal(r.winner, x > y ? 0 : y > x ? 1 : -1);
    // The five cards shown really are that hand.
    assert.equal(refBest(r.players[0].best5), x);
  }
  // Was accepted and ruled "Four Of A Kind, Aces".
  const dup = WHO.resolveHoldemShowdown({ board: 'As As As As As', hands: ['Kd Kd', '2c 3c'] });
  assert.equal(dup.valid, false);
  assert.match(dup.error, /Only Once/);
  const tool = await mcp('resolve_holdem_showdown_winner', { board: 'As As As As As', hand_a: 'Kd Kd', hand_b: '2c 3c' });
  assert.equal(tool.showdown_result, 'Not Evaluated');
});

test('who wins: preset label is true, MCP aliases work, page and twins share the module', async () => {
  const rows = WHO.whoWinsReferenceRows();
  const fh = rows.find((r) => r.id === 'full_house_over');
  assert.match(fh.p1Name, /^Full House/);
  assert.match(fh.p2Name, /^Full House/); // the preset used to give player 2 four eights
  assert.equal(fh.winner, 1);
  const page = read('pages/tools/who-wins-calculator.js');
  assert.match(page, /poker\/tools\/who-wins-calculator\.mjs/);
  assert.doesNotMatch(page, /function evaluate5CardHand|p2: '8s 8h'/);
  for (const k of ['md', 'spot', 'mcp']) assertImports(SURFACES[k], 'who-wins-calculator');
  assert.doesNotMatch(read(SURFACES.mcp), /const bestOf7 = \(seven\)/);
  // player1_cards / player2_cards used to be ignored (default hands were judged).
  const alias = await mcp('resolve_holdem_showdown_winner', { board: 'Ah Kd Qh Js 9c', player1_cards: 'Tc 8c', player2_cards: 'Ac Kc' });
  assert.deepEqual(alias.player_a.hole_cards, ['Tc', '8c']);
  assert.equal(alias.showdown_result, 'Player A Wins');
  const named = await mcp('resolve_holdem_showdown_winner', { board: 'Ah Kd Qh Js 9c', hand_a: 'Tc 8c', hand_b: 'Ac Kc' });
  assert.equal(named.showdown_result, alias.showdown_result);
  const md = renderWhoWinsCalculatorMarkdown({ board: 'Ah Kd Qh Js 9c', p1: 'Tc 8c', p2: 'Ac Kc' });
  assert.match(md, /Ruling: Player 1 Wins With Straight, Ace High/);
  assert.doesNotMatch(md, /Four Eights/);
  assert.match(computeValidatedSolvedSpot('who-wins-calculator', { board: 'Ah Kd Qh Js 9c', p1: 'Tc 8c', p2: 'Ac Kc' }).statValue, /Player 1 Wins/);
});

// ═══ multiway-all-in-calculator ════════════════════════════════════════════
test('multiway: side-pot equity is enumerated among eligible players, not rescaled main-pot equity', () => {
  // Reference: walk every board with the brute-force evaluator on a FLOP spot
  // (keeps the reference fast), with three unequal stacks.
  const hands = [P('As Ah'), P('Kd Kc'), P('Qh Qs')];
  const flop = P('7c 4d 2s');
  const used = new Set([...hands.flat(), ...flop]);
  const deck = [...Array(52).keys()].filter((c) => !used.has(c));
  const main = [0, 0, 0];
  const side = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < deck.length - 1; i++) for (let j = i + 1; j < deck.length; j++) {
    const b = [...flop, deck[i], deck[j]];
    const sc = hands.map((h) => refBest([...h, ...b]));
    const top = Math.max(...sc);
    const w = sc.filter((s) => s === top).length;
    sc.forEach((s, p) => { if (s === top) main[p] += 1 / w; });
    const top2 = Math.max(sc[1], sc[2]);
    const w2 = (sc[1] === top2) + (sc[2] === top2);
    if (sc[1] === top2) side[1] += 1 / w2;
    if (sc[2] === top2) side[2] += 1 / w2;
    n++;
  }
  const r = MW.solveMultiwayAllIn({ dead: 2.5, board: '7c 4d 2s', players: [{ stack: 35, cards: 'As Ah' }, { stack: 80, cards: 'Kd Kc' }, { stack: 110, cards: 'Qh Qs' }] });
  assert.equal(r.boards, n);
  r.players.forEach((p, i) => close(p.potEquity[0], main[i] / n, 1e-12));
  close(r.players[1].potEquity[1], side[1] / n, 1e-12);
  close(r.players[2].potEquity[1], side[2] / n, 1e-12);
  // Pots: main 3 x 35 + 2.5 = 107.5; side 2 x (80 - 35) = 90; 110 - 80 = 30 returned.
  assert.deepEqual(r.pots.map((p) => p.amount), [107.5, 90]);
  assert.deepEqual(r.uncalled, [0, 0, 30]);
  close(r.players[1].netEv, (main[1] / n) * 107.5 + (side[1] / n) * 90 - 80, 1e-9);
});

test('multiway: the audit preset (AA 35 / KK 80 / QQ 110) flips KK from a loser to a winner', () => {
  const r = MW.solveMultiwayAllIn({ dead: 2.5, players: [{ stack: 35, cards: 'As Ah' }, { stack: 80, cards: 'Kd Kc' }, { stack: 110, cards: 'Qh Qs' }] });
  assert.equal(r.boards, 1370754);
  // Old tool: KK got 17.8 / (17.8 + 15.0) = 54.27% of the side pot -> KK net EV -12.02 BB.
  // Exact: KK beats QQ for the side pot 81.05% of the time -> KK net EV is positive.
  assert.equal((r.players[1].potEquity[1] * 100).toFixed(2), '81.05');
  assert.equal((r.players[0].overallEquity * 100).toFixed(2), '66.51');
  assert.equal((r.players[1].overallEquity * 100).toFixed(2), '18.88');
  assert.equal((r.players[2].overallEquity * 100).toFixed(2), '14.62');
  assert.ok(r.players[1].netEv > 0);
  assert.equal(r.players[1].netEv.toFixed(2), '13.24');
  // Chips are conserved: net EVs sum to the dead money.
  close(r.players.reduce((a, p) => a + p.netEv, 0), 2.5, 1e-9);
  const rows = MW.multiwayBenchmarkRows();
  assert.equal(rows[0].p1Eq, '66.51% (AA)'); // typed table said 67.2 / 17.8 / 15.0
  assert.equal(rows[1].p1Eq, '70.87% (AA)'); // typed table said 68.4
  assert.equal((1 - rows[1].sideEquity).toFixed(4), '0.6279'); // "JJ With 59.2% Share" was 62.79%
});

test('multiway: typed equities are used per pot and a side pot without one stays unknown', async () => {
  const manual = MW.solveMultiwayAllIn({ dead: 2.5, players: [{ stack: 35 }, { stack: 80 }, { stack: 110 }], potEquities: [[67.2, 17.8, 15]] });
  assert.equal(manual.exact, false);
  close(manual.players[0].netEv, 0.672 * 107.5 - 35, 1e-9);
  assert.equal(manual.players[1].netEv, null);
  const withSide = MW.solveMultiwayAllIn({ dead: 2.5, players: [{ stack: 35 }, { stack: 80 }, { stack: 110 }], potEquities: [[67.2, 17.8, 15], [81, 19]] });
  close(withSide.players[1].netEv, 0.178 * 107.5 + 0.81 * 90 - 80, 1e-9);
  // Equal stacks: one pot, no side pot, nothing returned.
  const eq = MW.buildPots([100, 100, 100], 15);
  assert.deepEqual(eq.pots.map((p) => p.amount), [315]);
  // Duplicate cards are refused.
  assert.equal(MW.solveMultiwayAllIn({ players: [{ stack: 10, cards: 'As Ah' }, { stack: 10, cards: 'As Kd' }] }).valid, false);

  const page = read('pages/tools/multiway-all-in-calculator.js');
  assert.match(page, /poker\/tools\/multiway-all-in-calculator\.mjs/);
  assert.doesNotMatch(page, /side1EligibleA\.eq \/ side1EqSum|p1Eq: '67\.2% \(AA\)'|Exact Net Expected Value \(EV\) Per Stack/);
  for (const k of ['spot', 'mcp', 'cmd', 'route']) assertImports(SURFACES[k], 'multiway-all-in-calculator');
  assert.doesNotMatch(read(SURFACES.mcp), /equities\[idx\] \/ eligibleEqSum/);
  assert.doesNotMatch(read(SURFACES.spot), /p1SideShare/);

  const exact = await mcp('calculate_multiway_all_in_ev', { stacks: [35, 80, 110], dead_money: 2.5, hole_cards: ['As Ah', 'Kd Kc', 'Qh Qs'] });
  assert.equal(exact.player_ev_summary[1].net_profit_ev, 13.24);
  assert.equal(exact.pots_breakdown[1].player_ev_shares[0].relative_equity_pct, 81.05);
  const typed = await mcp('calculate_multiway_all_in_ev', { stacks: [35, 80, 110], equities_percent: [67.2, 17.8, 15], dead_money: 2.5 });
  assert.equal(typed.player_ev_summary[1].net_profit_ev, null);
  assert.equal(typed.all_pots_known, false);
  const spot = computeValidatedSolvedSpot('multiway-all-in-calculator', { p1: 35, p2: 80, p3: 110, h1: 'As Ah', h2: 'Kd Kc', h3: 'Qh Qs', dead: 2.5 });
  assert.match(spot.statValue, /P1 EV \+36\.49 BB/);
  const md = renderHubToolMarkdown('/tools/multiway-all-in-calculator', { p1: '35', p2: '80', p3: '110', h1: 'As Ah', h2: 'Kd Kc', h3: 'Qh Qs', dead: '2.5' });
  assert.match(md, /Side Pot 1 81\.05%; Net EV \+13\.24 BB/);
  assert.doesNotMatch(md, /36\.0% \(AA Vs KK Vs AKs\)/);
  // 100BB x 3 + 15 dead: 45% of 315 minus 100 = 41.75.
  assert.ok(evaluateStreamCommand('3way', '45 30').text.includes('Hero Net EV = +41.8BB (Breakeven = 31.7% Equity)'));
});

// ═══ pot-odds-calculator ═══════════════════════════════════════════════════
test('pot odds: the bluff column is the caller-indifference share, not alpha', () => {
  // Independent derivation: with bluff share s the caller's EV is
  // s * (pot + bet) - (1 - s) * bet = 0  =>  s = bet / (pot + 2 bet).
  for (const { fraction } of POT.STANDARD_BET_FRACTIONS) {
    const pot = 100;
    const bet = pot * fraction;
    const s = POT.solvePotOdds({ pot, bet }).bluffShare;
    close(s * (pot + bet) - (1 - s) * bet, 0, 1e-9);
    close(POT.solvePotOdds({ pot, bet }).alpha, bet / (pot + bet), 1e-12);
  }
  const rows = Object.fromEntries(POT.betSizeRows().map((r) => [r.label.split(' ')[0], r.bluffRatio]));
  // Was 25.0 / 33.3 / 42.9 / 50.0 / 66.7 (those are alpha).
  assert.equal(rows['33%'], '20.0% Bluffs / 80.0% Value');
  assert.equal(rows['50%'], '25.0% Bluffs / 75.0% Value');
  assert.equal(rows['75%'], '30.0% Bluffs / 70.0% Value');
  assert.equal(rows['100%'], '33.3% Bluffs / 66.7% Value');
  assert.equal(rows['200%'], '40.0% Bluffs / 60.0% Value');
  const hundred = POT.betSizeRows().find((r) => r.pct === 100);
  assert.deepEqual([hundred.ratio, hundred.reqEquity, hundred.mdf, hundred.alpha], ['2.0 : 1', '33.3%', '50.0%', '50.0%']);
  // Zero outs is a value, not nine.
  assert.equal(POT.solvePotOdds({ outs: 0 }).outs, 0);
  assert.equal(POT.solvePotOdds({ outs: 0 }).turnHit, 0);
});

test('pot odds: page, Markdown, share card, MCP, stream command and route read the module', async () => {
  const page = read('pages/tools/pot-odds-calculator.js');
  assert.match(page, /poker\/tools\/pot-odds-calculator\.mjs/);
  assert.doesNotMatch(page, /50\.0% Bluffs \/ 50\.0% Value|Number\(outs\) \|\| 9/);
  for (const k of ['md', 'spot', 'mcp', 'cmd', 'route']) assertImports(SURFACES[k], 'pot-odds-calculator');
  const md = renderPotOddsCalculatorMarkdown({ pot: 100, call: 30, outs: 0 });
  assert.match(md, /Facing Bet \/ Call Size\*\*: 30/); // `call` used to be ignored (50 was printed)
  assert.match(md, /\| 100% Pot \(Full Pot\) \| 2\.0 : 1 \| 33\.3% \| 50\.0% \| 33\.3% Bluffs \/ 66\.7% Value \|/);
  assert.match(md, /0 Outs/);
  const tool = await mcp('calculate_pot_odds_and_mdf', { pot: 100, bet: 50, outs: 9 });
  assert.equal(tool.required_calling_equity_percent, 25);
  assert.equal(tool.optimal_polarized_bluff_share_percent, 25);
  assert.equal(tool.bluff_break_even_fold_percent_alpha, 33.33);
  assert.match(computeValidatedSolvedSpot('pot-odds-calculator', { pot: 100, bet: 50 }).statValue, /25\.0% Eq/);
  assert.ok(evaluateStreamCommand('potodds', '100 50').text.includes('Required Equity = 25.0%'));
});

// ═══ bluff-catching-calculator ═════════════════════════════════════════════
test('bluff catching: one blocker meaning everywhere (the share card used to remove bluffs)', async () => {
  // Hand arithmetic for pot 100, bet 75, 18 value, 14 bluffs, 25% of value blocked:
  // value left = 18 * 0.75 = 13.5; share = 14 / 27.5 = 0.50909;
  // EV = 0.50909 * 175 - 0.49091 * 75 = 89.0909 - 36.8182 = 52.27.
  const s = BC.solveBluffCatch({ pot: 100, bet: 75, valueCombos: 18, bluffCombos: 14, blockerPct: 25 });
  close(s.bluffShare, 14 / 27.5, 1e-12);
  close(s.callEv, (14 / 27.5) * 175 - (13.5 / 27.5) * 75, 1e-9);
  assert.equal(s.callEv.toFixed(2), '52.27');
  // The share card printed 36.8% bluffs and +17.11 for the same link.
  const spot = computeValidatedSolvedSpot('bluff-catching-calculator', { pot: 100, bet: 75, valueCombos: 18, bluffCombos: 14, blockerPct: 25 });
  assert.match(spot.statValue, /50\.9% Bluffs Vs 30\.0% Req \(EV \+\$52\.27\)/);
  // Defaults are the page's on every surface.
  const d = computeValidatedSolvedSpot('bluff-catching-calculator', { pot: 100, bet: 75 });
  assert.deepEqual([d.normalizedQuery.bluffCombos, d.normalizedQuery.blockerPct], [14, 25]);
  assert.doesNotMatch(read(SURFACES.spot), /effBluffs = bluffCombos \* \(1 - blockerPct \/ 100\)/);
  // Combo counts and percentages are the same arithmetic.
  const byCount = BC.solveBluffCatch({ pot: 100, bet: 75, valueCombos: 18, bluffCombos: 14, blockedValueCombos: 4.5 });
  close(byCount.callEv, s.callEv, 1e-9);
  const tool = await mcp('calculate_river_bluff_catch_ev', { pot_size: 100, bet_size: 75, villain_value_combos: 18, villain_bluff_combos: 14, hero_blocks_value_combos: 4.5 });
  assert.equal(tool.call_ev_units, 52.27);
  const pctTool = await mcp('calculate_river_bluff_catch_ev', { pot_size: 100, bet_size: 75, villain_value_combos: 18, villain_bluff_combos: 14, blocker_pct: 25 });
  assert.equal(pctTool.call_ev_units, 52.27);
  // A bluff blocker lowers the share.
  assert.ok(BC.solveBluffCatch({ bluffBlockerPct: 50 }).bluffShare < BC.solveBluffCatch({}).bluffShare);
  // Zero bluffs is a value.
  assert.equal(BC.solveBluffCatch({ bluffCombos: 0 }).bluffShare, 0);
});

test('bluff catching: benchmark rows are computed and every surface imports the module', () => {
  const rows = BC.bluffCatchBenchmarkRows();
  for (const r of rows) {
    const bet = r.bet;
    close(Number(r.requiredPct), (bet / (100 + 2 * bet)) * 100, 0.051);
    close(Number(r.mdfPct), (100 / (100 + bet)) * 100, 0.051);
  }
  const page = read('pages/tools/bluff-catching-calculator.js');
  assert.match(page, /poker\/tools\/bluff-catching-calculator\.mjs/);
  assert.doesNotMatch(page, /reqBluffFreq: '30\.0% Bluffs Required'|Number\(bluffCombos\) \?\? 14/);
  for (const k of ['spot', 'mcp', 'cmd', 'route']) assertImports(SURFACES[k], 'bluff-catching-calculator');
  const md = renderHubToolMarkdown('/tools/bluff-catching-calculator', {});
  assert.match(md, /\$33\.33\)\*\* \| \$166\.67 \| 20\.0% Bluffs Needed \| 75\.0% MDF/); // typed row said $166, 19.9%, 75.2%
  assert.doesNotMatch(md, /`Alpha = Bet \/ \(Pot \+ 2 \* Bet\)`/);
  assert.ok(evaluateStreamCommand('bluffcatch', '100 75').text.includes('>= 30.0% To Call | Defender MDF = 57.1%'));
});

// ═══ board-texture-analyzer ════════════════════════════════════════════════
test('board texture: draw density is an exact count (checked against a reference count)', () => {
  // Reference: count the two-card holdings that make a straight on J T 9.
  const flop = P('Jh Ts 9s');
  const deck = [...Array(52).keys()].filter((c) => !flop.includes(c));
  let straights = 0;
  let flushDraws = 0;
  let total = 0;
  for (let i = 0; i < deck.length - 1; i++) for (let j = i + 1; j < deck.length; j++) {
    total++;
    const cat = refCategory(refFive([...flop, deck[i], deck[j]]));
    if (cat === 4 || cat === 8) straights++;
    if ((deck[i] & 3) === 0 && (deck[j] & 3) === 0) flushDraws++; // two more spades
  }
  assert.equal(total, 1176);
  const a = BT.analyzeFlop('JhTs9s');
  assert.equal(a.holdings, 1176);
  assert.equal(a.madeStraightPct, Math.round((straights / total) * 1000) / 10);
  assert.equal(a.flushDrawPct, Math.round((flushDraws / total) * 1000) / 10); // C(11, 2) = 55 -> 4.7%
  assert.equal(a.suitClass, 'two-tone');
  assert.equal(BT.analyzeFlop('AsKh7d').drawDensity, 0);
  assert.equal(BT.analyzeFlop('KsQsJs').suitClass, 'monotone');
  assert.equal(BT.analyzeFlop('8c8d3h').pairClass, 'paired');
  // Duplicate cards used to be analyzed as "Monotone, Trips On Board".
  assert.equal(BT.analyzeFlop('AsAsAs').valid, false);
});

test('board texture: one guideline, labelled approximate, identical on all five surfaces', async () => {
  const flops = ['AsKh7d', 'KsQsJs', 'JhTs9s', '7h6h5c', '8c8d3h'];
  for (const flop of flops) {
    const a = BT.analyzeFlop(flop);
    assert.equal(a.checkPct + a.smallBetPct + a.bigBetPct, 100);
    const line = BT.guidelineLine(a);
    // page table
    assert.ok(BT.boardTextureBenchmarkRows().find((r) => r.flop === flop).strategy === line);
    // Markdown renderer
    assert.ok(renderBoardTextureAnalyzerMarkdown({ flop }).includes(line), `markdown ${flop}`);
    // `board` is accepted as well as `flop` (it used to print the default board).
    assert.ok(renderBoardTextureAnalyzerMarkdown({ board: flop }).includes(`On Board ${flop}`));
    // share card
    assert.ok(computeValidatedSolvedSpot('board-texture-analyzer', { flop }).summaryText.includes(line), `share ${flop}`);
    // MCP
    const tool = await mcp('analyze_flop_board_texture', { flop });
    assert.equal(tool.cbet_guideline, line);
    assert.equal(tool.cbet_guideline_total_bet_percent, a.totalBetPct);
    assert.match(tool.cbet_guideline_label, /Approximate Guideline/);
    assert.equal('recommended_gto_cbet_frequency_percent' in tool, false);
    // stream command
    assert.ok(evaluateStreamCommand('board', flop).text.includes(line), `cmd ${flop}`);
    // route live block
    assert.ok(renderHubToolMarkdown('/tools/board-texture-analyzer', { flop }).includes(line), `route ${flop}`);
  }
});

test('board texture: no GTO, solver or exact claim is attached to the guideline', () => {
  const page = read('pages/tools/board-texture-analyzer.js');
  assert.match(page, /poker\/tools\/board-texture-analyzer\.mjs/);
  assert.doesNotMatch(page, /gapScore|GTO C-Bet|Solver-Approved|C-Bet Solver|58% To 61% Equity|connectedness: '18 \/ 100/);
  assert.match(page, /BOARD_TEXTURE_GUIDELINE_LABEL/);
  assert.match(page, /BOARD_TEXTURE_GUIDELINE_BASIS/);
  for (const k of ['md', 'spot', 'mcp', 'cmd', 'route']) assertImports(SURFACES[k], 'board-texture-analyzer');
  const md = renderBoardTextureAnalyzerMarkdown({ flop: 'AsKh7d' });
  assert.doesNotMatch(md, /GTO|Optimal|92 \/ 100/);
  assert.match(md, /Not Solver Output/);
  assert.doesNotMatch(read(SURFACES.spot), /Recommended GTO C-Bet Strategy \$\{cbetSizing\}/);
  assert.doesNotMatch(read(SURFACES.cmd), /GTO C-Bet: \$\{cbet\}/);
  assert.doesNotMatch(read(SURFACES.route), /Recommended GTO C-Bet Strategy/);
  assert.doesNotMatch(read(SURFACES.mcp), /recommended_gto_cbet_sizing/);
  assert.match(BT.BOARD_TEXTURE_GUIDELINE_LABEL, /Rule Of Thumb, Not Solver Output/);
});

// ═══ generator ═════════════════════════════════════════════════════════════
test('the generator is committed and the registries carry no hand-typed provenance claim', () => {
  const gen = read('scripts/tools/generate-hand-matchup-equities.mjs');
  assert.match(gen, /enumerateHeadsUp/);
  assert.match(gen, /--check/);
  assert.doesNotMatch(read('src/content/tools/handMatchups.js'), /Math verified via Smarter\.Poker PokerOddsEngine and exact combinatoric tables/);
});
