/**
 * LAW (calculator audit, batch B1): push-fold-calculator (and /tools/push-fold/[slug]),
 * heads-up-push-fold-calculator and blind-vs-blind-calculator each publish numbers from
 * ONE module, and no hand-score formula is published under a Nash, solver or exact label.
 *
 * Why this exists: until 2026-12-17 these pages said "Exact Nash", "Nash Solver",
 * "Verified Nash" and "Solver-Backed" over magic-constant curves. Heads-up at 10 BB the
 * page showed 64.1% push / 45.4% call (Nash is about 58% / 37%), showed the big blind
 * folding AA at 19 BB and above, and five surfaces carried five different formulas.
 * Blind versus blind printed MDF as 1.5 / (size + 0.5): 42.9% at 3 BB, where pot / (pot +
 * risk) is 37.5%.
 *
 * Now: heads-up push or fold is a generated Nash table (fictitious play over exactly
 * enumerated equity); seats with more than one player behind are an approximate
 * single-caller chart and say so; the blind-versus-blind chart is labelled a rule of thumb.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  HAND_GRID,
  HEADS_UP_NASH_META,
  PUSH_CHART_META,
  headsUpNashSpot,
  normalizeAnte,
  normalizeStackBb,
  rangeNotation,
  singleCallerChartSpot,
  storedPercentages,
} from '../src/lib/poker/tools/pushFoldTables.mjs';
import {
  headsUpReferenceRows,
  normalizeHeadsUpRole,
  solveHeadsUpPushFold,
} from '../src/lib/poker/tools/heads-up-push-fold-calculator.mjs';
import {
  normalizePushFoldPosition,
  pushFoldReferenceTable,
  solvePushFold,
} from '../src/lib/poker/tools/push-fold-calculator.mjs';
import {
  BVB_REFERENCE_NODES,
  bbMinimumDefencePct,
  bbRequiredEquityPct,
  bvbHandScore,
  normalizeBvbAction,
  normalizeBvbSizing,
  normalizeBvbStack,
  solveBlindVsBlind,
} from '../src/lib/poker/tools/blind-vs-blind-calculator.mjs';
import { PUSH_FOLD_SPOTS, parsePushFoldRangeSet } from '../src/content/tools/pushFoldSpots.mjs';
import { bestHand, cardFromId } from '../src/lib/poker/pokerOddsEngine.js';
import { PREMIUM_EQUITY_VS_RANDOM_HAND } from '../src/lib/poker/satelliteIcm.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps, label = '') => assert.ok(Math.abs(a - b) <= eps, `${label} ${a} vs ${b} (tolerance ${eps})`);

/* ------------------------------------------------------------------ */
/* Independent reference: a separate evaluator and a seeded Monte Carlo */
/* ------------------------------------------------------------------ */

// Deterministic generator so the test never flakes.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RANK_CHARS = '23456789TJQKA';
/** Class label ("AKs", "77", "T9o") of two card ids, using pokerOddsEngine's id layout (rank * 4 + suit). */
function classOf(a, b) {
  const ra = a >> 2; const rb = b >> 2;
  if (ra === rb) return RANK_CHARS[ra] + RANK_CHARS[rb];
  const hi = Math.max(ra, rb); const lo = Math.min(ra, rb);
  return `${RANK_CHARS[hi]}${RANK_CHARS[lo]}${(a & 3) === (b & 3) ? 's' : 'o'}`;
}
/** One concrete combination of a class. */
function comboOf(label) {
  const hi = RANK_CHARS.indexOf(label[0]); const lo = RANK_CHARS.indexOf(label[1]);
  if (label.length === 2) return [hi * 4, hi * 4 + 1];
  return label[2] === 's' ? [hi * 4, lo * 4] : [hi * 4, lo * 4 + 1];
}
/** 1, 0.5 or 0 for hero on one random board, scored by pokerOddsEngine (not by the generator's evaluator). */
function showdown(hero, villain, rng) {
  const used = new Set([...hero, ...villain]);
  const board = [];
  while (board.length < 5) {
    const c = Math.floor(rng() * 52);
    if (!used.has(c)) { used.add(c); board.push(c); }
  }
  const h = bestHand([...hero, ...board].map(cardFromId)).score;
  const v = bestHand([...villain, ...board].map(cardFromId)).score;
  return h > v ? 1 : h === v ? 0.5 : 0;
}
function randomOpponent(hero, rng) {
  for (;;) {
    const a = Math.floor(rng() * 52); const b = Math.floor(rng() * 52);
    if (a !== b && !hero.includes(a) && !hero.includes(b)) return [a, b];
  }
}

/**
 * EV in big blinds of pushing `label` from the small blind at stack S with dead ante A against a
 * calling range, re-derived here: fold costs the 0.5 posted; a push that is folded to wins the
 * big blind and the ante (1 + A); a called push wins equity x (2S + A) - S.
 */
function monteCarloPushEdge(label, callSet, S, A, samples, rng) {
  const hero = comboOf(label);
  let total = 0;
  for (let i = 0; i < samples; i += 1) {
    const villain = randomOpponent(hero, rng);
    total += callSet.has(classOf(villain[0], villain[1]))
      ? showdown(hero, villain, rng) * (2 * S + A) - S
      : 1 + A;
  }
  return total / samples - -0.5;
}
/** EV edge of calling with `label` in the big blind: equity x (2S + A) - S against folding (-1). */
function monteCarloCallEdge(label, pushSet, S, A, samples, rng) {
  const hero = comboOf(label);
  let total = 0; let n = 0;
  while (n < samples) {
    const villain = randomOpponent(hero, rng);
    if (!pushSet.has(classOf(villain[0], villain[1]))) continue;
    total += showdown(hero, villain, rng) * (2 * S + A) - S;
    n += 1;
  }
  return total / n - -1;
}

/* ------------------------------------------------------------------ */
/* Generated tables                                                    */
/* ------------------------------------------------------------------ */

test('the generator and both data files exist and state how they were made', () => {
  assert.ok(existsSync(path.join(root, 'scripts/tools/generate-heads-up-nash.mjs')));
  const gen = read('scripts/tools/generate-heads-up-nash.mjs');
  assert.doesNotMatch(gen, /Math\.random/, 'the generator must be deterministic');
  assert.match(gen, /BOARDS_PER_MATCHUP = 1712304/);
  assert.match(HEADS_UP_NASH_META.method, /Fictitious Play/);
  assert.match(HEADS_UP_NASH_META.equitySource, /Exact Enumeration/);
  assert.match(PUSH_CHART_META.notNash, /Not A Full Multi-Player Nash Solve/);
  assert.ok(PUSH_CHART_META.assumptions.some((a) => /At Most One Player Calls/.test(a)));
});

test('every stored percentage equals the combination count of its stored range', () => {
  const rows = storedPercentages();
  assert.equal(rows.length, 40 + 5 * 40, '20 stacks x 2 antes heads-up, plus 5 seats');
  for (const row of rows) {
    for (const [stated, counted] of row.pairs) {
      assert.equal(stated, counted, `${row.table} ${row.ante} ${row.stack} BB`);
    }
  }
});

test('pure-range rounding cost is small and reported: heads-up under 0.05 BB, chart under 0.25 BB', () => {
  for (const row of storedPercentages()) {
    const limit = row.table === 'headsUp' ? 0.05 : 0.25;
    assert.ok(row.epsilonBb >= 0 && row.epsilonBb <= limit, `${row.table} ${row.ante} ${row.stack}: ${row.epsilonBb}`);
  }
});

test('the exact equity matrix agrees with independent values', () => {
  const checks = HEADS_UP_NASH_META.equityChecks;
  // src/lib/poker/satelliteIcm.mjs carries enumerated equity against one random hand: AA 85.2%.
  const aa = PREMIUM_EQUITY_VS_RANDOM_HAND.find((h) => h.hand === 'AA').equityPct;
  close(checks['AA v Random'] * 100, aa, 0.06, 'AA v random');
  // Independent Monte Carlo with pokerOddsEngine's evaluator: 72o against a random hand.
  const rng = mulberry32(20261217);
  const hero = comboOf('72o');
  let sum = 0;
  const n = 6000;
  for (let i = 0; i < n; i += 1) sum += showdown(hero, randomOpponent(hero, rng), rng);
  // Standard error is about sqrt(0.25 / 6000) = 0.0065; allow four of them.
  close(sum / n, checks['72o v Random'], 0.026, '72o v random');
  // Complementary matchups must sum to one in an exact matrix; AA v KK is the classic 82 / 18.
  close(checks['AA v KK'], 0.8195, 0.0006, 'AA v KK');
});

/* ------------------------------------------------------------------ */
/* Heads-up push or fold                                               */
/* ------------------------------------------------------------------ */

test('heads-up 10 BB no ante matches the published Nash anchor (58.3% push, 37.4% call)', () => {
  const r = solveHeadsUpPushFold({ stackBb: 10, ante: 0 });
  close(r.pushPct, 58.3, 0.5, 'push');
  close(r.callPct, 37.4, 0.5, 'call');
  // The retired page formula showed 64.1% / 45.4% here.
  assert.ok(Math.abs(r.pushPct - 64.1) > 5 && Math.abs(r.callPct - 45.4) > 7);
});

test('heads-up ranges are best responses when re-derived with a separate evaluator', () => {
  const rng = mulberry32(58337);
  for (const [S, anteKey, A] of [[10, 'none', 0], [8, 'bba', 1]]) {
    const spot = headsUpNashSpot(S, anteKey);
    const callSet = new Set(spot.call.hands);
    const pushSet = new Set(spot.push.hands);
    const samples = 5000;
    // Hands far from the boundary, so sampling noise cannot flip the sign.
    for (const hand of ['AA', 'A9o', '33', 'KTs']) {
      assert.ok(pushSet.has(hand), `${hand} is pushed at ${S} BB`);
      assert.ok(monteCarloPushEdge(hand, callSet, S, A, samples, rng) > 0, `${hand} push must beat fold at ${S} BB ${anteKey}`);
    }
    for (const hand of S === 10 ? ['72o', '83o', 'T2o'] : ['72o', '32o']) {
      assert.ok(!pushSet.has(hand), `${hand} is folded at ${S} BB`);
      assert.ok(monteCarloPushEdge(hand, callSet, S, A, samples, rng) < 0, `${hand} push must lose to fold at ${S} BB ${anteKey}`);
    }
    for (const hand of ['AA', '77', 'A8o', 'KJo']) {
      assert.ok(callSet.has(hand), `${hand} calls at ${S} BB`);
      assert.ok(monteCarloCallEdge(hand, pushSet, S, A, samples, rng) > 0, `${hand} call must beat fold at ${S} BB ${anteKey}`);
    }
    for (const hand of ['72o', '63o', '94o']) {
      assert.ok(!callSet.has(hand), `${hand} folds at ${S} BB`);
      assert.ok(monteCarloCallEdge(hand, pushSet, S, A, samples, rng) < 0, `${hand} call must lose to fold at ${S} BB ${anteKey}`);
    }
  }
});

test('heads-up: the big blind never folds aces, frequencies fall with depth and rise with an ante', () => {
  for (let stack = 1; stack <= 20; stack += 1) {
    for (const ante of ['none', 'bba']) {
      const spot = headsUpNashSpot(stack, ante);
      assert.ok(spot.call.hands.includes('AA') && spot.push.hands.includes('AA'), `AA at ${stack} BB ${ante}`);
    }
    const none = headsUpNashSpot(stack, 'none');
    const bba = headsUpNashSpot(stack, 'bba');
    assert.ok(bba.push.pct >= none.push.pct && bba.call.pct >= none.call.pct, `ante widens at ${stack} BB`);
    if (stack > 1) {
      // Rounded mixed hands can wobble by a combination or two; allow one percentage point.
      assert.ok(none.push.pct <= headsUpNashSpot(stack - 1, 'none').push.pct + 1, `push falls with depth at ${stack}`);
      assert.ok(none.call.pct <= headsUpNashSpot(stack - 1, 'none').call.pct + 1, `call falls with depth at ${stack}`);
    }
  }
  // The retired page showed "Nash Call Frequency 0.0%" at 20 BB.
  close(solveHeadsUpPushFold({ stackBb: 20, role: 'BB_CALL', ante: 0 }).actionPct, 21.7, 0.6, '20 BB call');
});

test('heads-up inputs: zero is a value, old links still open the right spot', () => {
  assert.equal(normalizeAnte(0), 'none');
  assert.equal(normalizeAnte('0'), 'none');
  assert.equal(normalizeAnte(12.5), 'bba');
  assert.equal(normalizeAnte('bba'), 'bba');
  assert.equal(normalizeAnte(undefined, 'bba'), 'bba');
  assert.equal(normalizeAnte('junk', 'none'), 'none');
  assert.equal(normalizeStackBb('7'), 7);
  assert.equal(normalizeStackBb(25), 20);
  assert.equal(normalizeStackBb(0), 1);
  assert.equal(normalizeStackBb('', 10), 10);
  assert.equal(normalizeHeadsUpRole('bb_call'), 'BB_CALL');
  assert.equal(normalizeHeadsUpRole('BB_CALL'), 'BB_CALL');
  assert.equal(normalizeHeadsUpRole('sb'), 'SB_PUSH');
  assert.equal(normalizeHeadsUpRole(undefined), 'SB_PUSH');
  const rows = headsUpReferenceRows([10], 'none');
  assert.equal(rows[0].pushPct, solveHeadsUpPushFold({ stackBb: 10 }).pushPct);
});

/* ------------------------------------------------------------------ */
/* Push/fold by seat                                                   */
/* ------------------------------------------------------------------ */

test('push-fold: the small blind is the heads-up Nash table; every other seat is the labelled approximate chart', () => {
  for (const stack of [5, 10, 15, 20]) {
    const sb = solvePushFold({ stackBb: stack, position: 'SB', ante: 'bba' });
    const hu = headsUpNashSpot(stack, 'bba');
    assert.equal(sb.isNash, true);
    assert.equal(sb.shovePct, hu.push.pct);
    assert.equal(sb.bbCallPct, hu.call.pct);
    for (const seat of ['BTN', 'CO', 'HJ', 'MP', 'UTG']) {
      const r = solvePushFold({ stackBb: stack, position: seat, ante: 'bba' });
      assert.equal(r.isNash, false);
      assert.match(r.modelLabel, /Approximate/);
      assert.doesNotMatch(r.modelLabel, /Nash|Exact|Solver|Verified/);
      assert.equal(r.shovePct, singleCallerChartSpot(seat, stack, 'bba').push.pct);
    }
  }
  // The audit's concrete example: SB 10 BB with a 1 BB dead ante. The page showed a 36.0% big blind call; Nash is about 53.5%.
  const sb10 = solvePushFold({ stackBb: 10, position: 'SB', ante: 'bba' });
  close(sb10.shovePct, 71.1, 0.6, 'SB 10 BB push');
  close(sb10.bbCallPct, 53.5, 0.6, 'SB 10 BB call');
});

test('push-fold: more players behind means a tighter push, and the arithmetic lines are exact', () => {
  for (const stack of [6, 10, 14, 18]) {
    const pcts = ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB'].map((p) => solvePushFold({ stackBb: stack, position: p, ante: 'bba' }).shovePct);
    for (let i = 1; i < pcts.length; i += 1) assert.ok(pcts[i] > pcts[i - 1], `${stack} BB: ${pcts.join(' < ')}`);
  }
  const r = solvePushFold({ stackBb: 10, position: 'BTN', ante: 'bba' });
  assert.equal(r.deadMoneyBb, 2.5); // 0.5 + 1 + 1 ante
  assert.equal(r.mRatio, 4); // 10 / 2.5
  close(r.zeroEquityFoldPct, 80, 1e-9); // 10 / (10 + 2.5)
  assert.equal(solvePushFold({ stackBb: 10, position: 'BTN', ante: 0 }).deadMoneyBb, 1.5);
});

test('push-fold: range shorthand parses back to exactly the stored hands', () => {
  for (const stack of [1, 4, 9, 13, 20]) {
    for (const seat of ['UTG', 'CO', 'BTN', 'SB']) {
      const r = solvePushFold({ stackBb: stack, position: seat, ante: 'bba' });
      const parsed = parsePushFoldRangeSet(r.shoveRange);
      const want = r.grid.filter((c) => c.push).map((c) => c.label);
      assert.equal(parsed.size, want.length, `${stack} ${seat}`);
      for (const hand of want) assert.ok(parsed.has(hand), `${stack} ${seat} ${hand}`);
    }
  }
  assert.equal(rangeNotation(HAND_GRID.map(() => false)), 'No Hands');
  assert.equal(normalizePushFoldPosition('SB Vs BB'), 'SB');
  assert.equal(normalizePushFoldPosition('button'), 'BTN');
  assert.equal(normalizePushFoldPosition('nonsense'), 'BTN');
});

test('the 12 spot pages are built from the module and only the heads-up spots say Nash', () => {
  assert.equal(PUSH_FOLD_SPOTS.length, 12);
  const src = read('src/content/tools/pushFoldSpots.mjs');
  assert.match(src, /from '\.\.\/\.\.\/lib\/poker\/tools\/push-fold-calculator\.mjs'/);
  assert.doesNotMatch(src, /shovePct: '\d/, 'no typed-in percentage');
  assert.doesNotMatch(src, /shoveRange: '/, 'no typed-in range');
  for (const spot of PUSH_FOLD_SPOTS) {
    const solved = solvePushFold({ stackBb: spot.stackBb, position: spot.seat, ante: 'bba' });
    assert.equal(spot.shovePct, `${solved.shovePct.toFixed(1)}%`, spot.slug);
    assert.equal(spot.bbCallPct, `${solved.bbCallPct.toFixed(1)}%`, spot.slug);
    assert.equal(spot.shoveRange, solved.shoveRange, spot.slug);
    assert.equal(spot.isNash, spot.seat === 'SB', spot.slug);
    const text = JSON.stringify(spot);
    assert.doesNotMatch(text, /Verified|Solver/, spot.slug);
    if (!spot.isNash) {
      assert.doesNotMatch(text, /Exact/, spot.slug);
      assert.doesNotMatch(`${spot.title} ${spot.h1}`, /Nash/, `${spot.slug} title must not claim Nash`);
      assert.match(spot.description, /Approximate/, spot.slug);
      assert.match(spot.description, /Not Nash|Not A Multi-Player Nash Solve/, spot.slug);
    }
    assert.ok(spot.title.length <= 44, `${spot.slug} title length`);
  }
  // The audit's concrete example: this page said 63.5% / 42.4%; computed Nash with 1 BB dead is about 71.1% / 53.5%.
  const sb = PUSH_FOLD_SPOTS.find((s) => s.slug === '10bb-sb-vs-bb-push-fold');
  close(parseFloat(sb.shovePct), 71.1, 0.6);
  close(parseFloat(sb.bbCallPct), 53.5, 0.6);
});

/* ------------------------------------------------------------------ */
/* Blind versus blind                                                  */
/* ------------------------------------------------------------------ */

test('blind-vs-blind: MDF is pot / (pot + risk) and required equity is call / final pot', () => {
  // Hand arithmetic. Open to 3.0: SB risks 2.5 more to win 1.5 -> 1.5 / (1.5 + 2.5) = 37.5%.
  close(bbMinimumDefencePct(3.0), 37.5, 1e-9);
  // Open to 2.5: risk 2.0 -> 1.5 / 3.5 = 42.857%. Open to 2.0: risk 1.5 -> 1.5 / 3.0 = 50%.
  close(bbMinimumDefencePct(2.5), (1.5 / 3.5) * 100, 1e-9);
  close(bbMinimumDefencePct(2.0), 50, 1e-9);
  // The retired formula 1.5 / (size + 0.5) gave 42.9%, 50.0% and 60.0%.
  assert.ok(Math.abs(bbMinimumDefencePct(3.0) - 42.857) > 5);
  // Independent derivation: MDF is one minus the fold share that makes a zero-equity open break even.
  for (const size of [2, 2.5, 3, 3.5, 4, 5]) {
    const risk = size - 0.5;
    const breakEvenFolds = risk / (risk + 1.5);
    close(bbMinimumDefencePct(size), (1 - breakEvenFolds) * 100, 1e-9);
    // BB calls (size - 1) and the final pot is 2 x size.
    close(bbRequiredEquityPct(size), ((size - 1) / (size + size)) * 100, 1e-9);
  }
  const r = solveBlindVsBlind({ stackBb: 100, action: 'SB_RFI', sizing: 3 });
  close(r.bbMdfPct, 37.5, 1e-9);
  close(r.bbRequiredEquityPct, 100 / 3, 1e-9);
});

test('blind-vs-blind: chart shares are counted from the chart, and the chart is labelled a rule of thumb', () => {
  for (const node of BVB_REFERENCE_NODES) {
    const r = solveBlindVsBlind(node);
    let raise = 0; let passive = 0;
    for (const cell of r.grid) {
      if (cell.cellType === 'RAISE') raise += cell.combos;
      if (cell.cellType === 'LIMP_CALL' || cell.cellType === 'CHECK') passive += cell.combos;
    }
    close(r.raisePct, Math.round((raise / 1326) * 1000) / 10, 1e-9);
    close(r.passivePct, Math.round((passive / 1326) * 1000) / 10, 1e-9);
    assert.match(r.chartLabel, /Approximate/);
    assert.doesNotMatch(r.chartLabel, /Solver|GTO|Nash|Exact|Equilibrium/);
  }
  // The preset used to be labelled "42.8% RFI" while its own grid counted 58.5%. The label is now the grid's number.
  assert.equal(solveBlindVsBlind({ stackBb: 100, action: 'SB_RFI', sizing: 3 }).raisePct, 58.5);
  // Score re-derived by hand for AKs at 100 BB, 3.0 BB: 14 x 2.1 + 13 x 1.1 + 4.2 = 47.9.
  close(bvbHandScore(0, 1, 3.0, 100), 47.9, 1e-9);
});

test('blind-vs-blind: page and route share one action vocabulary, and zero-like inputs are handled', () => {
  assert.equal(normalizeBvbAction('SB_RFI'), 'SB_RFI');
  assert.equal(normalizeBvbAction('bb_defend'), 'BB_DEFEND');
  assert.equal(normalizeBvbAction('sb_first_in'), 'SB_RFI');
  assert.equal(normalizeBvbAction('sb_first_in', 'limp_mix'), 'SB_MIXED_LIMP');
  assert.equal(normalizeBvbAction('bb_vs_limp'), 'BB_ISO_VS_LIMP');
  assert.equal(normalizeBvbAction('limp'), 'BB_ISO_VS_LIMP');
  assert.equal(normalizeBvbAction('bb_vs_raise'), 'BB_DEFEND');
  assert.equal(normalizeBvbAction(undefined), 'SB_RFI');
  assert.equal(normalizeBvbStack(40), 50);
  assert.equal(normalizeBvbStack(undefined), 100);
  assert.equal(normalizeBvbSizing('3.0bb'), 3);
  assert.equal(normalizeBvbSizing('limp_mix', 3.5), 3.5);
  assert.equal(normalizeBvbSizing(9), 5);
});

/* ------------------------------------------------------------------ */
/* One source of truth on every surface                                */
/* ------------------------------------------------------------------ */

const SURFACES = {
  'push-fold-calculator': [
    ['pages/tools/push-fold-calculator.js', /src\/lib\/poker\/tools\/push-fold-calculator\.mjs/],
    ['src/content/tools/pushFoldSpots.mjs', /lib\/poker\/tools\/push-fold-calculator\.mjs/],
    ['src/lib/seo/markdownIngestion.mjs', /poker\/tools\/push-fold-calculator\.mjs/],
    ['src/lib/seo/solvedSpotEngine.js', /poker\/tools\/push-fold-calculator\.mjs/],
    ['src/lib/mcp/mcpServer.mjs', /poker\/tools\/push-fold-calculator\.mjs/],
    ['pages/api/stream/cmd.js', /src\/lib\/poker\/tools\/push-fold-calculator\.mjs/],
  ],
  'heads-up-push-fold-calculator': [
    ['pages/tools/heads-up-push-fold-calculator.js', /src\/lib\/poker\/tools\/heads-up-push-fold-calculator\.mjs/],
    ['pages/api/hub-tool-markdown.js', /src\/lib\/poker\/tools\/heads-up-push-fold-calculator\.mjs/],
    ['src/lib/seo/solvedSpotEngine.js', /poker\/tools\/heads-up-push-fold-calculator\.mjs/],
    ['src/lib/mcp/mcpServer.mjs', /poker\/tools\/heads-up-push-fold-calculator\.mjs/],
    ['pages/api/stream/cmd.js', /src\/lib\/poker\/tools\/heads-up-push-fold-calculator\.mjs/],
  ],
  'blind-vs-blind-calculator': [
    ['pages/tools/blind-vs-blind-calculator.js', /src\/lib\/poker\/tools\/blind-vs-blind-calculator\.mjs/],
    ['pages/api/hub-tool-markdown.js', /src\/lib\/poker\/tools\/blind-vs-blind-calculator\.mjs/],
    ['src/lib/seo/solvedSpotEngine.js', /poker\/tools\/blind-vs-blind-calculator\.mjs/],
    ['src/lib/mcp/mcpServer.mjs', /poker\/tools\/blind-vs-blind-calculator\.mjs/],
    ['pages/api/stream/cmd.js', /src\/lib\/poker\/tools\/blind-vs-blind-calculator\.mjs/],
  ],
};

test('every surface imports the one module for its tool', () => {
  for (const [slug, files] of Object.entries(SURFACES)) {
    for (const [rel, pattern] of files) assert.match(read(rel), pattern, `${rel} must import the ${slug} module`);
  }
  // Only the table reader touches the generated data.
  for (const rel of ['pages/tools/push-fold-calculator.js', 'pages/tools/heads-up-push-fold-calculator.js', 'src/lib/seo/solvedSpotEngine.js', 'src/lib/mcp/mcpServer.mjs', 'pages/api/stream/cmd.js', 'pages/api/hub-tool-markdown.js']) {
    assert.doesNotMatch(read(rel), /generated\.json/, `${rel} must read the tables through the module`);
  }
});

test('the retired formulas and the exact-sounding labels are gone', () => {
  const retired = [
    ['pages/tools/push-fold-calculator.js', [/Math\.pow\(10 \/ safeBb, 0\.58\)/, /base10bb/, /callTightness/, /POSITION_SHOVE_BENCHMARKS/, /JENNINGS_SKLANSKY_THRESHOLDS/, /Exact Nash/, /Exact Chip-EV/, /Nash Equilibrium Solver/, /Optimal Nash Shove/]],
    ['pages/tools/heads-up-push-fold-calculator.js', [/getHuNashThresholdBb/, /highVal \* 1\.9/, /baseMaxBb \* 0\.72/, /HU_NASH_BENCHMARK_TABLE/, /Nash Solver/, /Solver-Approved/, /Limp-Trap/, /66\.4%/]],
    ['pages/tools/blind-vs-blind-calculator.js', [/1\.5 \/ \(safeSizing \+ 0\.5\)/, /handStrength/, /BVB_BENCHMARK_TABLE/, /Solver-Backed/, /Solver-Approved/, /Solver GTO/, /42\.8%/, /3\.5:1/]],
    ['pages/tools/push-fold/[slug].js', [/Verified Nash/, /Nash Push\/Fold Verified/, /Exact 1,326-Combo/]],
    ['src/lib/seo/solvedSpotEngine.js', [/posMap\[pos\] \* Math\.pow\(10 \/ stack, 0\.58\)/, /38 \+ \(25 - bb\) \* 2\.4/, /'42\.8% RFI'/, /Solver Equilibrium \$\{vpip\}/, /NASH PUSH\/FOLD SOLVER/]],
    ['src/lib/mcp/mcpServer.mjs', [/100 - stackBb \* 2\.6/, /open_raise_3x_pct: 42\.5/, /3\.75:1 immediate pot odds/]],
    ['pages/api/stream/cmd.js', [/100 - stackBb \* 2\.5/, /BTN ~44%, SB ~62%/, /42\.5% RFI, 0% Open-Limp/]],
    ['pages/api/hub-tool-markdown.js', [/78\.5% Push/, /100BB High Rake \(Live \/ Low Stakes\)/, /Verified Nash Reference/]],
    ['src/lib/seo/markdownIngestion.mjs', [/39\.8% \(22\+, A2s\+, A4o\+/, /6-Max Nash Equilibrium Shove Frequencies/]],
  ];
  for (const [rel, patterns] of retired) {
    const src = read(rel);
    for (const pattern of patterns) assert.doesNotMatch(src, pattern, `${rel} still carries ${pattern}`);
  }
});

test('pages state the model next to the results and restore every input they write to the address bar', () => {
  const pf = read('pages/tools/push-fold-calculator.js');
  assert.match(pf, /push-fold-method-line/);
  assert.match(pf, /\{ stack: stackBb, pos: position, ante \}/);
  assert.match(pf, /initialStackBb: normalizeStackBb\(query\?\.stack \?\? query\?\.stackBb/, 'the server reads the key the page writes');
  assert.match(pf, /stackBb: query\?\.stack \?\? query\?\.stackBb/, 'the Markdown branch reads the key the page writes');
  const hu = read('pages/tools/heads-up-push-fold-calculator.js');
  assert.match(hu, /hu-method-line/);
  assert.match(hu, /\{ bb, role, ante \}/);
  const bvb = read('pages/tools/blind-vs-blind-calculator.js');
  assert.match(bvb, /bvb-method-line/);
  assert.match(bvb, /action: \(v\) => setAction\(/, 'the action handler must set state, not just return a value');
  assert.match(read('pages/tools/push-fold/[slug].js'), /push-fold-spot-method-line/);
  const route = read('pages/api/hub-tool-markdown.js');
  assert.match(route, /normalizedQuery\.action = normalizeBvbAction\(query\.action, query\.sizing\)/);
  assert.doesNotMatch(route, /return withLiveScenario\(renderPushFoldCalculatorMarkdown\(query\)\)/, 'the renderer must be given the names it destructures');
});

test('Markdown, share card, MCP and stream command return the module numbers', async () => {
  const { renderPushFoldCalculatorMarkdown } = await import('../src/lib/seo/markdownIngestion.mjs');
  const { renderHubToolMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const { executeMcpTool } = await import('../src/lib/mcp/mcpServer.mjs');
  const { evaluateStreamCommand } = await import('../pages/api/stream/cmd.js');

  // push-fold: the audit's broken link ?stack=15&pos=SB rendered "10 Big Blinds, BTN".
  const sb15 = solvePushFold({ stackBb: 15, position: 'SB', ante: 'bba' });
  const routeMd = renderHubToolMarkdown('/tools/push-fold-calculator', { stack: '15', pos: 'SB' });
  assert.match(routeMd, /Effective Stack Depth\*\*: 15 Big Blinds/);
  assert.match(routeMd, /Table Position\*\*: SB/);
  assert.ok(routeMd.includes(`Nash Push Frequency**: ${sb15.shovePct.toFixed(1)}%`));
  const btn10 = solvePushFold({ stackBb: 10, position: 'BTN', ante: 'bba' });
  const md = renderPushFoldCalculatorMarkdown({ stackBb: 10, position: 'BTN' });
  assert.ok(md.includes(`Approximate Push Frequency**: ${btn10.shovePct.toFixed(1)}%`));
  assert.doesNotMatch(md, /Nash Push Frequency\*\*/, 'a button number is never labelled Nash');
  const card = computeValidatedSolvedSpot('push-fold-calculator', { stack: 10, pos: 'BTN' });
  assert.ok(card.statValue.includes(`Push ${btn10.shovePct.toFixed(1)}%`));
  assert.match(card.statLabel, /APPROXIMATE/);
  assert.doesNotMatch(card.summaryText, /Unexploitable|Exact|Solved/);
  assert.ok(evaluateStreamCommand({ cmd: 'pushfold', q: '10 btn' }).text.includes(`${btn10.shovePct.toFixed(1)}%`));
  // Zero ante is kept, not replaced by the default.
  assert.equal(computeValidatedSolvedSpot('push-fold-calculator', { stack: 10, pos: 'BTN', ante: 0 }).normalizedQuery.ante, 'none');

  // heads-up
  const hu10 = solveHeadsUpPushFold({ stackBb: 10, ante: 'none' });
  const huCard = computeValidatedSolvedSpot('heads-up-push-fold-calculator', { bb: 10, role: 'sb_push', ante: 0 });
  assert.ok(huCard.statValue.startsWith(`${hu10.pushPct.toFixed(1)}%`));
  const huMcp = JSON.parse((await executeMcpTool('solve_heads_up_push_fold_nash', { stack_bb: 10, role: 'sb_push', ante_pct_bb: 0 })).content[0].text);
  assert.equal(huMcp.nash_equilibrium_frequency_percent, hu10.pushPct);
  assert.equal(huMcp.bb_call_frequency_percent, hu10.callPct);
  const huCall = JSON.parse((await executeMcpTool('solve_heads_up_push_fold_nash', { stack_bb: 10, role: 'bb_call', ante_pct_bb: 0 })).content[0].text);
  assert.equal(huCall.nash_equilibrium_frequency_percent, hu10.callPct);
  const threeMax = JSON.parse((await executeMcpTool('solve_heads_up_push_fold_nash', { stack_bb: 10, role: 'btn_3max_push' })).content[0].text);
  assert.equal(threeMax.is_nash, false);
  assert.equal(threeMax.nash_equilibrium_frequency_percent, undefined, 'the three-handed button is not published as Nash');
  assert.equal(threeMax.approximate_push_frequency_percent, btn10.shovePct);
  const huCmd = evaluateStreamCommand({ cmd: 'hu', q: '10' }).text;
  assert.ok(huCmd.includes(`Pushes ${hu10.pushPct.toFixed(1)}%`) && huCmd.includes(`Calls ${hu10.callPct.toFixed(1)}%`));
  const huMd = renderHubToolMarkdown('/tools/heads-up-push-fold-calculator', { bb: 10, role: 'sb', ante: 0 });
  assert.ok(huMd.includes(`| **10 BB** | ${hu10.pushPct.toFixed(1)}% | ${hu10.callPct.toFixed(1)}% |`));

  // blind versus blind
  const bvb = solveBlindVsBlind({ stackBb: 100, action: 'SB_RFI', sizing: 3 });
  const bvbCard = computeValidatedSolvedSpot('blind-vs-blind-calculator', { bb: 100, action: 'sb_first_in' });
  assert.match(bvbCard.statValue, /MDF 37\.5%/);
  assert.equal(bvbCard.normalizedQuery.action, 'SB_RFI');
  assert.doesNotMatch(bvbCard.summaryText, /Solver Equilibrium|GTO/);
  const bvbMcp = JSON.parse((await executeMcpTool('solve_blind_vs_blind_matrix', { stack_bb: 100, format: 'cash_raked' })).content[0].text);
  assert.equal(bvbMcp.exact_pot_arithmetic.bb_minimum_defence_frequency_pct, 37.5);
  assert.equal(bvbMcp.approximate_chart.raise_pct, bvb.raisePct);
  assert.match(bvbMcp.equilibrium_matrix.label, /Approximate/);
  assert.match(evaluateStreamCommand({ cmd: 'bvb', q: '100 cash' }).text, /MDF 37\.5%/);
  const bvbMd = renderHubToolMarkdown('/tools/blind-vs-blind-calculator', { bb: 100, action: 'SB_RFI', sizing: 3 });
  assert.ok(bvbMd.includes('| **3.0 BB** | 2.00 : 1 | 33.3% | 37.5% |'));
  assert.ok(bvbMd.includes(`Raise ${bvb.raisePct.toFixed(1)}%`));

  // spot page Markdown
  const spotMd = renderHubToolMarkdown('/tools/push-fold/10bb-btn-push-fold', {});
  assert.ok(spotMd.includes(`| **Approximate Push Frequency** | ${btn10.shovePct.toFixed(1)}% |`));
  assert.doesNotMatch(spotMd, /Verified Nash|Nash Shove/);
});

test('reference tables are generated from the module', () => {
  const table = pushFoldReferenceTable([10], 'bba');
  for (const row of table) {
    assert.equal(row.cells[0].shovePct, solvePushFold({ stackBb: 10, position: row.position, ante: 'bba' }).shovePct);
  }
  assert.match(read('pages/tools/push-fold-calculator.js'), /pushFoldReferenceTable\(REFERENCE_STACKS, 'bba'\)/);
  assert.match(read('pages/tools/heads-up-push-fold-calculator.js'), /headsUpReferenceRows\(/);
  assert.match(read('pages/tools/blind-vs-blind-calculator.js'), /bvbReferenceRows\(\)/);
});
