/**
 * LAW: side pots, pot-limit raises, geometric sizing, SPR and the multi-street
 * barrel tree are each computed in exactly one module under
 * src/lib/poker/tools/, and every surface (page, Markdown, solved-spot card,
 * MCP tool, stream command) shows that module's numbers.
 *
 * Why this exists: the 2026-12-17 calculator audit found, for these five
 * tools, a side pot calculator that put every folded chip in the main pot
 * (600 where the rule gives 400), an MCP twin that refunded a folded player,
 * pot-limit twins that subtracted 2 x the hero's chips (30.5 where the rule
 * gives 37.5), blind presets that counted the big blind twice (4.5 for a 3.5
 * open), alpha printed as the "balanced bluff ratio" (50% where the share is
 * 33.3%), and typed-in tables that disagreed with the formula beside them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  computeSidePots,
  parseSidePotQuery,
  sidePotReferenceRows,
  solveSidePotQuery,
} from '../src/lib/poker/tools/side-pot-calculator.mjs';
import {
  bombPotCall,
  parsePloQuery,
  ploHeadsUpLadder,
  ploPresets,
  ploProgressionRows,
  potLimitRaise,
} from '../src/lib/poker/tools/plo-bet-calculator.mjs';
import {
  alphaForBet,
  bluffShareForBet,
  geometricFraction,
  mdfForBet,
  parseGeometricQuery,
  solveGeometric,
} from '../src/lib/poker/tools/geometric-bet-calculator.mjs';
import { solveSpr, sprReferenceRows, parseSprQuery, sprZone } from '../src/lib/poker/tools/spr-calculator.mjs';
import {
  barrelBenchmarkRows,
  barrelReferenceRows,
  mdfLine,
  parseBarrelQuery,
  solveBarrelLine,
} from '../src/lib/poker/tools/multi-street-ev-calculator.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

const md = await import('../src/lib/seo/markdownIngestion.mjs');
const mcp = await import('../src/lib/mcp/mcpServer.mjs');
const solved = await import('../src/lib/seo/solvedSpotEngine.js');
const cmd = await import('../pages/api/stream/cmd.js');
const hub = await import('../pages/api/hub-tool-markdown.js');
const tool = async (name, args) => JSON.parse((await mcp.executeMcpTool(name, args)).content[0].text);

const SURFACES = {
  markdown: 'src/lib/seo/markdownIngestion.mjs',
  solved: 'src/lib/seo/solvedSpotEngine.js',
  mcp: 'src/lib/mcp/mcpServer.mjs',
  cmd: 'pages/api/stream/cmd.js',
  hub: 'pages/api/hub-tool-markdown.js',
};
const importsModule = (rel, slug) =>
  assert.match(read(rel), new RegExp(`from '[./]+(?:src/lib/)?poker/tools/${slug}\\.mjs'`), `${rel} must import ${slug}.mjs`);

/* ------------------------------------------------------------------ */
/* side-pot-calculator                                                 */
/* ------------------------------------------------------------------ */

/**
 * Independent reference: deal the chips out one at a time. Chip number c of
 * every player who put in at least c goes to the pot owned by the set of live
 * players who also put in at least c. A chip only one live player put in goes
 * back. A chip no live player can claim stays with the highest live pot.
 */
function bruteForceSidePots(players) {
  const pots = new Map(); // key -> chips
  const order = [];
  let returned = 0;
  const max = Math.max(...players.map((p) => p.amount));
  let lastKey = null;
  for (let c = 1; c <= max; c += 1) {
    const paying = players.filter((p) => p.amount >= c);
    const live = paying.filter((p) => !p.folded);
    if (paying.length === 1 && live.length === 1) {
      returned += 1;
      continue;
    }
    const key = live.length ? live.map((p) => p.name).join('+') : lastKey;
    if (key === null) continue;
    if (!pots.has(key)) {
      pots.set(key, 0);
      order.push(key);
    }
    pots.set(key, pots.get(key) + paying.length);
    lastKey = key;
  }
  return { pots: order.map((k) => ({ eligible: k.split('+'), amount: pots.get(k) })), returned };
}

test('side pots: the layered algorithm matches a chip-by-chip reference on uneven stacks', () => {
  const tables = [
    [{ name: 'A', amount: 100 }, { name: 'B', amount: 500 }, { name: 'C', amount: 500 }, { name: 'D', amount: 300, folded: true }],
    [{ name: 'A', amount: 100 }, { name: 'B', amount: 500 }, { name: 'D', amount: 300, folded: true }],
    [{ name: 'A', amount: 25 }, { name: 'B', amount: 180 }, { name: 'C', amount: 60 }, { name: 'D', amount: 400 }, { name: 'E', amount: 90, folded: true }, { name: 'F', amount: 10, folded: true }],
    [{ name: 'A', amount: 70 }, { name: 'B', amount: 70 }, { name: 'C', amount: 70 }],
    [{ name: 'A', amount: 40 }, { name: 'B', amount: 220 }, { name: 'C', amount: 220, folded: true }, { name: 'D', amount: 130 }],
    [{ name: 'A', amount: 50 }, { name: 'B', amount: 90 }, { name: 'C', amount: 300, folded: true }],
    [{ name: 'A', amount: 33 }, { name: 'B', amount: 77 }, { name: 'C', amount: 15 }, { name: 'D', amount: 77 }, { name: 'E', amount: 120 }, { name: 'F', amount: 5, folded: true }, { name: 'G', amount: 64, folded: true }],
  ];
  for (const players of tables) {
    const got = computeSidePots({ players });
    const ref = bruteForceSidePots(players);
    assert.deepEqual(
      got.pots.map((p) => ({ eligible: p.eligible, amount: p.amount })),
      ref.pots,
      JSON.stringify(players)
    );
    assert.equal(got.uncalledReturn ? got.uncalledReturn.amount : 0, ref.returned);
    // Conservation: every chip is in a pot or returned.
    const total = players.reduce((s, p) => s + p.amount, 0);
    assert.equal(got.pots.reduce((s, p) => s + p.amount, 0) + ref.returned, total);
    assert.equal(got.totalCommitted, total);
  }
});

test('side pots: the audit example is 400 / 1,000, not 600 / 800', () => {
  // All-ins 100 / 500 / 500 and a folded 300.
  // Layer 0-100: 4 contributors x 100 = 400 (A, B, C eligible).
  // Layer 100-300: 3 x 200 = 600, layer 300-500: 2 x 200 = 400, both B and C only -> 1,000.
  const r = computeSidePots({
    players: [
      { name: 'A', amount: 100 },
      { name: 'B', amount: 500 },
      { name: 'C', amount: 500 },
      { name: 'D', amount: 300, folded: true },
    ],
  });
  assert.deepEqual(r.pots.map((p) => p.amount), [400, 1000]);
  assert.equal(r.players.find((p) => p.name === 'A').maxWin, 400);
  assert.equal(r.uncalledReturn, null);
});

test('side pots: a folded player is never refunded and only the unmatched excess goes back', () => {
  // A all-in 100, B live 500, D folded after 300.
  // Main 3 x 100 = 300. Layer 100-300: B 200 + D 200 = 400, only B can win it.
  // Layer 300-500: only B paid it -> 200 back to B. D gets nothing.
  const r = computeSidePots({
    players: [{ name: 'A', amount: 100 }, { name: 'B', amount: 500 }, { name: 'D', amount: 300, folded: true }],
  });
  assert.deepEqual(r.pots.map((p) => [p.amount, p.eligible]), [[300, ['A', 'B']], [400, ['B']]]);
  assert.deepEqual(r.uncalledReturn, { player: 'B', amount: 200 });
  assert.equal(r.totalInPots, 700);
});

test('side pots: antes sit in the main pot, zero dead money stays zero, decimals stay exact', () => {
  const r = solveSidePotQuery({ stacks: '2000,5000,9000', deadMoney: '300' });
  assert.deepEqual(r.pots.map((p) => p.amount), [6300, 6000]);
  assert.equal(r.uncalledReturn.amount, 4000);
  assert.equal(r.contestedPotCount, 2);
  assert.equal(solveSidePotQuery({ stacks: '100,200', deadMoney: '0' }).deadMoney, 0);
  assert.equal(parseSidePotQuery({}).deadMoney, 450); // page default spot only
  assert.deepEqual(computeSidePots({ players: [{ amount: 0.5 }, { amount: 1.5 }, { amount: 1.5 }] }).pots.map((p) => p.amount), [1.5, 2]);
});

test('side pots: every surface shows the module numbers', async () => {
  for (const rel of ['pages/tools/side-pot-calculator.js', SURFACES.markdown, SURFACES.solved, SURFACES.mcp]) {
    importsModule(rel, 'side-pot-calculator');
  }
  const page = read('pages/tools/side-pot-calculator.js');
  assert.ok(!page.includes('const deadAdded = idx === 0 ? safeDead : 0'), 'the retired page formula is gone');
  assert.ok(!page.includes('Always Goes Into The Main Pot'));
  assert.match(page, /folded: folded\.join\(','\)/, 'the folded seats are written back to the URL');
  assert.match(page, /SIDE_POT_METHOD_LINE/);
  assert.match(page, /const SIDE_POT_BENCHMARKS = sidePotReferenceRows\(\)/);
  assert.ok(!read(SURFACES.mcp).includes("if (eligible.length >= 2 || pots.length === 0)"), 'the retired MCP algorithm is gone');
  assert.ok(!read(SURFACES.markdown).includes('const deadAdded = idx === 0 ? safeDead : 0'));

  const q = { stacks: '100,500,500,300', folded: '4' };
  const text = md.renderSidePotCalculatorMarkdown(q);
  assert.match(text, /\| Main Pot \| 0 To 100 \| 4 \| 0 \| 400 \|/);
  assert.match(text, /\| Side Pot 1 \| 100 To 500 \| 3 \| 0 \| 1,000 \|/);
  assert.ok(hub.renderHubToolMarkdown('/tools/side-pot-calculator', q).includes('| 400 |'));
  const spot = solved.computeValidatedSolvedSpot('side-pot-calculator', q);
  assert.ok(spot.statValue.includes('Main Pot 400'));
  assert.ok(spot.summaryText.includes('Side Pot 1 1,000'));
  assert.equal(spot.normalizedQuery.folded, '4');

  const json = await tool('calculate_side_pots', {
    contributions: [{ name: 'A', amount: 100 }, { name: 'B', amount: 500 }, { name: 'D', amount: 300, folded: true }],
  });
  assert.deepEqual(json.pots.map((p) => p.amount), [300, 400]);
  assert.deepEqual(json.uncalled_returns, [{ player: 'B', returned_chips: 200 }]);

  // The reference table is the module's own output.
  const rows = sidePotReferenceRows();
  assert.ok(rows[3].mainPot.startsWith('400 '));
  assert.ok(rows[4].sidePot2.includes('20 Returned Uncalled'));
});

/* ------------------------------------------------------------------ */
/* plo-bet-calculator                                                  */
/* ------------------------------------------------------------------ */

/**
 * Independent reference: play the action out seat by seat instead of using
 * the 3x shortcut. Count every chip on the table, have the hero call, and the
 * raise on top is whatever is then in the middle.
 */
function potLimitByCounting({ dead, bettor, callers, hero }) {
  let pot = dead + bettor + callers.reduce((a, b) => a + b, 0) + hero;
  const call = bettor - hero;
  pot += call; // hero calls
  return bettor + pot; // total hero has in front after raising the pot
}

test('pot limit: the module equals a count-the-chips reference', () => {
  const spots = [
    { dead: 0.5, bettor: 1, callers: [], hero: 0 }, // UTG open
    { dead: 0.5, bettor: 1, callers: [1], hero: 0 }, // over a limper
    { dead: 0.5, bettor: 3.5, callers: [], hero: 1 }, // big blind re-pots an open
    { dead: 1.5, bettor: 3.5, callers: [3.5, 3.5], hero: 0 }, // squeeze
    { dead: 1.5, bettor: 12, callers: [], hero: 3.5 }, // opener 4-bets
    { dead: 20, bettor: 15, callers: [], hero: 0 },
    { dead: 44, bettor: 0, callers: [], hero: 0 }, // first to act: bet the pot
    { dead: 7, bettor: 22, callers: [22, 22, 22], hero: 9 },
  ];
  for (const s of spots) {
    const r = potLimitRaise({
      previousPot: s.dead,
      lastBet: s.bettor,
      trailCalls: s.callers.reduce((a, b) => a + b, 0),
      heroAlreadyIn: s.hero,
    });
    close(r.maxRaiseTo, potLimitByCounting(s));
    close(r.additionalChips, r.maxRaiseTo - s.hero);
  }
});

test('pot limit: the audit examples', () => {
  // Opener (3.5 in) facing a 12 BB 3-bet, blinds 1.5: pot 17, call 8.5 -> 25.5, raise 25.5 on top -> 37.5.
  assert.equal(potLimitRaise({ previousPot: 1.5, lastBet: 12, heroAlreadyIn: 3.5 }).maxRaiseTo, 37.5); // retired twins said 30.5
  // Big blind (1 in) facing a 3.5 open: 3.5 + (0.5 + 3.5 + 1 + 2.5) = 11.
  assert.equal(potLimitRaise({ previousPot: 0.5, lastBet: 3.5, heroAlreadyIn: 1 }).maxRaiseTo, 11); // retired MCP said 9
  // Blind presets no longer count the big blind twice.
  const presets = Object.fromEntries(ploPresets().map((p) => [p.id, p]));
  assert.equal(potLimitRaise(presets['utg-open']).maxRaiseTo, 3.5); // was 4.5
  assert.equal(potLimitRaise(presets['pot-vs-caller']).maxRaiseTo, 4.5); // was 5.5
  assert.equal(potLimitRaise(presets['3bet-squeeze']).maxRaiseTo, 19); // description said 19.5
  assert.ok(presets['3bet-squeeze'].description.endsWith('(19.0 BB)'));
  assert.ok(presets['utg-open'].description.endsWith('(3.5 BB)'));
});

test('pot limit: progression rows are computed, zero is kept, the page keys are read', () => {
  const rows = ploProgressionRows();
  assert.deepEqual(rows.map((r) => r.result.maxRaiseTo), [3.5, 4.5, 12, 15.5, 37.5, 114]);
  // Row 1 if the big blind calls: 3.5 + 3.5 + 0.5 small blind = 7.5 (the typed-in table said 8.5).
  assert.equal(rows[0].result.potIfLastBettorCalls, 7.5);
  assert.deepEqual(rows.slice(1, 5).map((r) => r.result.potIfLastBettorCalls), [10.5, 25.5, 36, 76.5]);
  // 5-bet is capped by 100 BB stacks: 100 + 100 + 1.5 blinds.
  assert.equal(rows[5].result.potIfLastBettorCallsAfterCap, 201.5);
  // SPR after the 3-bet is called: 88 behind into 25.5 (the typed-in Markdown said 3.6).
  close(rows[2].sprIfCalled, 88 / 25.5);
  assert.deepEqual(ploHeadsUpLadder(), [3.5, 12, 37.5, 114]);

  assert.deepEqual(parsePloQuery({ pot: '20', bet: '15', calls: '10', hero: '0' }), { previousPot: 20, lastBet: 15, trailCalls: 10, heroAlreadyIn: 0 });
  assert.equal(parsePloQuery({ pot: '0', bet: '5' }).previousPot, 0);
  assert.equal(potLimitRaise({ previousPot: 0, lastBet: 5 }).maxRaiseTo, 15);

  // Bomb pot: 120 into 160 needs 120 / 400 = 30%; 100% + 25% boards = 62.5% -> EV 0.625 x 400 - 120 = 130.
  const b = bombPotCall({ pool: 160, bet: 120, board1EquityPct: 100, board2EquityPct: 25 });
  close(b.requiredEquityPct, 30);
  close(b.callEv, 130);
  close(b.quarteredResult, -20);
  assert.equal(bombPotCall({ pool: 0, bet: 0 }).requiredEquityPct, 0);
});

test('pot limit: every surface shows the module numbers', async () => {
  for (const rel of ['pages/tools/plo-bet-calculator.js', SURFACES.markdown, SURFACES.solved, SURFACES.mcp, SURFACES.cmd]) {
    importsModule(rel, 'plo-bet-calculator');
  }
  for (const rel of [SURFACES.markdown, SURFACES.mcp]) {
    assert.ok(!read(rel).includes('- 2 * heroIn'), `${rel}: retired formula`);
    assert.ok(!read(rel).includes('- 2 * safeHero'), `${rel}: retired formula`);
    assert.ok(!/2 \* Hero (Already In|Chips)/.test(read(rel)), `${rel}: retired wording`);
  }
  const page = read('pages/tools/plo-bet-calculator.js');
  assert.ok(!page.includes("maxPotBet: '3.5 BB Total'"), 'no typed-in progression table');
  assert.ok(!page.includes('8.5 BB (Heads-Up Vs BB)'));
  assert.match(page, /const PLO_PREFLOP_PROGRESSION_TABLE = ploProgressionRows\(\)/);
  assert.match(page, /PLO_METHOD_LINE/);
  assert.ok(!page.includes('Math.min(8, Math.round'), 'trail calls are chips and are no longer capped at 8');

  const q = { pot: '1.5', bet: '12', hero: '3.5' };
  assert.ok(md.renderPloBetCalculatorMarkdown(q).includes('Raise Total Is 37.5 BB'));
  assert.ok(md.renderPloBetCalculatorMarkdown({ previousPot: 1.5, lastBet: 12, heroAlreadyIn: 3.5 }).includes('Raise Total Is 37.5 BB'));
  // The shared link the page writes (pot, bet, calls, hero) reaches the Markdown route.
  const routed = hub.renderHubToolMarkdown('/tools/plo-bet-calculator', { pot: '20', bet: '15', calls: '10', hero: '0' });
  assert.ok(routed.includes('Previous Pot = 20 BB, Facing Bet = 15 BB, Trail Calls = 10 BB'));
  assert.ok(routed.includes('Raise Total Is 75.0 BB'));
  assert.ok(!routed.includes('41.0 BB'), 'the cold-raiser table is gone');

  const spot = solved.computeValidatedSolvedSpot('plo-bet-calculator', { pot: '1.5', bet: '3.5', calls: '7' });
  assert.ok(spot.summaryText.includes('3 x 3.5 Last Bet + 7 Trail Calls + 1.5 Previous Pot = 19 Max'));
  assert.equal(spot.normalizedQuery.calls, 7);

  const json = await tool('calculate_plo_max_bet_and_rake', { previous_pot: 1.5, facing_bet: 12, hero_already_in: 3.5 });
  assert.equal(json.plo_max_bet_calculation.max_pot_raise_total, 37.5);
  assert.equal(json.plo_max_bet_calculation.additional_chips_from_hero, 34);
  const zero = await tool('calculate_plo_max_bet_and_rake', { previous_pot: 0, facing_bet: 5 });
  assert.equal(zero.plo_max_bet_calculation.max_pot_raise_total, 15);

  const text = cmd.evaluateStreamCommand({ cmd: 'plo' }).text;
  assert.ok(text.includes('3.5BB -> 12BB -> 37.5BB -> 114BB'));
});

/* ------------------------------------------------------------------ */
/* geometric-bet-calculator and spr-calculator                         */
/* ------------------------------------------------------------------ */

/** Independent reference: find g by bisection on "does betting g every street use exactly the stack". */
function geometricByBisection(pot, stack, streets) {
  const spent = (g) => {
    let p = pot;
    let total = 0;
    for (let i = 0; i < streets; i += 1) {
      const bet = p * g;
      total += bet;
      p += 2 * bet;
    }
    return total;
  };
  let lo = 0;
  let hi = 1e6;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (spent(mid) < stack) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Independent reference for the bluff share: the caller's EV of calling is zero. */
function bluffShareByIndifference(g) {
  // Caller wins 1 + g against a bluff and loses g against value: x (1 + g) - (1 - x) g = 0.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 100; i += 1) {
    const x = (lo + hi) / 2;
    if (x * (1 + g) - (1 - x) * g < 0) lo = x;
    else hi = x;
  }
  return (lo + hi) / 2;
}

test('geometric: the closed form equals a bisection on the betting line', () => {
  for (const [pot, stack, n] of [[6.5, 97, 3], [6.5, 97, 2], [100, 100, 1], [20.5, 90, 3], [10, 195, 3], [0.5, 97, 3], [100, 400, 2]]) {
    close(geometricFraction(pot, stack, n), geometricByBisection(pot, stack, n), 1e-7);
    const r = solveGeometric({ pot, stack, streets: n, mode: `${n}e` });
    close(r.rows[r.rows.length - 1].potAfterCall, pot + 2 * stack, 1e-7);
    close(r.rows[r.rows.length - 1].remainingStack, 0, 1e-7);
  }
});

test('geometric: bluff share is g / (1 + 2g), alpha is g / (1 + g), and they are labelled apart', () => {
  for (const g of [0.25, 0.33, 0.5, 0.75, 1, 1.068, 2.277]) {
    close(bluffShareForBet(g), bluffShareByIndifference(g), 1e-9);
    close(alphaForBet(g) + mdfForBet(g), 1);
  }
  // Audit: pot 100, stack 100, one street (a pot-sized bet). The page said 50.0%.
  const pot = solveGeometric({ pot: 100, stack: 100, streets: 1, mode: '1e' });
  close(pot.fraction, 1);
  close(pot.bluffShare, 1 / 3);
  close(pot.alpha, 0.5);
  // Default preset 6.5 / 97 / 3 streets: g 106.8%, bluff share 34.1% (the page said 51.6%).
  const d = solveGeometric({ pot: 6.5, stack: 97, mode: '3e' });
  assert.equal((d.fraction * 100).toFixed(1), '106.8');
  assert.equal((d.bluffShare * 100).toFixed(1), '34.1');
  assert.equal((d.alpha * 100).toFixed(1), '51.6');

  const page = read('pages/tools/geometric-bet-calculator.js');
  assert.ok(!page.includes('alphaBluffFreqPct'), 'the mislabelled field is gone');
  assert.ok(!page.includes('Balanced Bluff Ratio'));
  assert.ok(!page.includes('Balanced Bluff Frequency (Alpha)'));
  assert.match(page, /Balanced Bluff Share Of Betting Range: \{metrics\.bluffSharePct\}%/);
  assert.match(page, /Break-Even Fold Frequency \(Alpha\): \{metrics\.alphaPct\}%/);
  assert.match(page, /GEOMETRIC_METHOD_LINE/);
});

test('geometric: the route honours mode and the 0.5 pot floor; every surface uses the module', async () => {
  for (const rel of ['pages/tools/geometric-bet-calculator.js', SURFACES.solved, SURFACES.mcp, SURFACES.cmd, SURFACES.hub]) {
    importsModule(rel, 'geometric-bet-calculator');
  }
  assert.deepEqual(parseGeometricQuery({ pot: '6.5', stack: '97', mode: '2e' }), { pot: 6.5, stack: 97, streets: 2, mode: '2e' });
  assert.equal(parseGeometricQuery({ pot: '6.5', stack: '97', mode: 'check_2e' }).streets, 2);
  assert.equal(parseGeometricQuery({ pot: '100', stack: '300', streets: '2' }).streets, 2);

  const twoStreet = hub.renderHubToolMarkdown('/tools/geometric-bet-calculator', { pot: '6.5', stack: '97', mode: '2e' });
  assert.ok(twoStreet.includes('Target Streets (2e)'));
  assert.ok(twoStreet.includes('227.7% Of Pot Per Street'), 'was 106.8% because the route ignored mode');
  const tiny = hub.renderHubToolMarkdown('/tools/geometric-bet-calculator', { pot: '0.5', stack: '97' });
  assert.ok(tiny.includes('**Starting Pot**: 0.5') && tiny.includes('315.0% Of Pot Per Street'), 'was floored to a pot of 1');
  assert.ok(!read(SURFACES.hub).includes('const geoFrac = (Math.pow((2 * stack + pot) / pot, 1 / streets) - 1) / 2;'));

  const spot = solved.computeValidatedSolvedSpot('geometric-bet-calculator', { pot: '6.5', stack: '97', mode: '2e' });
  assert.ok(spot.statValue.startsWith('227.7% Pot Per Street'));
  const json = await tool('calculate_geometric_bet_sizing', { pot_size: 100, effective_stack: 100, streets: 1 });
  assert.equal(json.geometric_bet_percent_of_pot, 100);
  assert.equal(json.street_by_street_plan[0].optimal_polarized_bluff_frequency_percent, 33.3);
  assert.equal(json.street_by_street_plan[0].break_even_fold_frequency_alpha_percent, 50);
  assert.ok(cmd.evaluateStreamCommand({ cmd: 'geo', q: '6.5 97 3' }).text.includes('Bet 106.8% Of Pot'));
});

test('spr: the reference table is the formula, including the three cells that were typed in wrong', () => {
  const rows = Object.fromEntries(sprReferenceRows().map((r) => [r.sprValue, r]));
  // 1 + 2 x 13 = 27 and the cube root of 27 is 3, so s = (3 - 1) / 2 = 100% exactly.
  assert.equal(rows[13].geo3, '100.0% Pot'); // table said 99.3%
  // 14^(1/3) = 2.41014..., (2.41014 - 1) / 2 = 70.5%.
  assert.equal(rows[6.5].geo3, '70.5% Pot'); // table said 70.1%
  // 41^(1/3) = 3.44822..., (3.44822 - 1) / 2 = 122.4%.
  assert.equal(rows[20].geo3, '122.4% Pot'); // table said 121.0%
  assert.equal(rows[4].geo2, '100.0% Pot'); // sqrt(9) = 3
  for (const row of sprReferenceRows()) {
    for (const [n, key] of [[1, 'geo1'], [2, 'geo2'], [3, 'geo3']]) {
      assert.equal(row[key], `${(geometricByBisection(1, row.sprValue, n) * 100).toFixed(1)}% Pot`);
    }
  }
  const page = read('pages/tools/spr-calculator.js');
  assert.match(page, /const SPR_BENCHMARK_TABLE = sprReferenceRows\(\)/);
  for (const stale of ["geo3: '99.3% Pot'", "geo3: '70.1% Pot'", "geo3: '121.0% Pot'", '22BB Committed, 45BB Flop Pot']) {
    assert.ok(!page.includes(stale), stale);
  }
  const markdown = read(SURFACES.markdown);
  for (const stale of ['99.3% Pot', '| 70.1% Pot', '121.0% Pot']) assert.ok(!markdown.includes(stale), stale);
  assert.match(page, /SPR_METHOD_LINE/);
});

test('spr: one set of zone bands, the route honours stack, every surface uses the module', async () => {
  for (const rel of ['pages/tools/spr-calculator.js', SURFACES.markdown, SURFACES.solved, SURFACES.mcp, SURFACES.hub]) {
    importsModule(rel, 'spr-calculator');
  }
  assert.equal(sprZone(2.5).key, 'low');
  assert.equal(sprZone(2.9).key, 'medium');
  assert.equal(sprZone(6.5).key, 'medium');
  assert.equal(sprZone(6.6).key, 'deep');
  // Stack 290 into 100: the MCP said "Low SPR", the page "Medium". Now both medium.
  const json = await tool('calculate_spr_sizing', { effective_stack: 290, pot_size: 100 });
  assert.ok(json.commitment_zone.startsWith('Medium SPR'));
  assert.equal(json.three_street_geometric_pct, Number((solveSpr({ pot: 100, stack: 290 }).geo3 * 100).toFixed(1)));
  assert.ok(!read(SURFACES.mcp).includes('Low SPR (<= 3.0) - Auto-Commit Zone'));

  assert.deepEqual(parseSprQuery({ pot: '100', stack: '250' }), { pot: 100, stack: 250 });
  const routed = hub.renderHubToolMarkdown('/tools/spr-calculator', { pot: '100', stack: '250' });
  assert.ok(routed.includes('**Effective Remaining Stack**: 250'), 'was 450 because the route ignored stack');
  assert.ok(routed.includes('**Exact Stack-To-Pot Ratio (SPR)**: 2.50'));
  assert.ok(!routed.includes('4.50'));
  const r = solveSpr({ pot: 100, stack: 250 });
  assert.ok(md.renderSprCalculatorMarkdown({ pot: 100, effectiveStack: 250 }).includes(`${(r.geo3 * 100).toFixed(1)}% Of Pot Per Street`));
  const spot = solved.computeValidatedSolvedSpot('spr-calculator', { pot: '100', stack: '250' });
  assert.ok(spot.statValue.includes(`${(r.geo3 * 100).toFixed(1)}% 3-St Geo`));
  assert.equal(solveSpr({ pot: 100, stack: 0 }).spr, 0);
});

/* ------------------------------------------------------------------ */
/* multi-street-ev-calculator                                          */
/* ------------------------------------------------------------------ */

/**
 * Independent reference: enumerate the four ways the hand ends and track the
 * hero's chip position directly (chips won minus chips put in), instead of the
 * module's grouped formula.
 */
function barrelEvByEnumeration({ pot, bets, folds, eq }) {
  let ev = 0;
  let reach = 1;
  let p = pot;
  let invested = 0;
  for (let street = 0; street < 3; street += 1) {
    const bet = p * bets[street];
    // Villain folds now: hero takes the pot as it stood, which holds `invested` of the villain's calls.
    ev += reach * folds[street] * (pot + invested);
    reach *= 1 - folds[street];
    invested += bet;
    p += 2 * bet;
  }
  // Showdown: hero wins the final pot (which includes the hero's own bets) with probability eq.
  ev += reach * (eq * p - invested);
  return { ev, reach, finalPot: p, invested };
}

test('multi-street: the EV tree equals an outcome enumeration', () => {
  const lines = [
    { pot: 6.5, fBet: 33, fFold: 32, tBet: 75, tFold: 42, rBet: 100, rFold: 48, eq: 12 },
    { pot: 8.5, fBet: 33, fFold: 28, tBet: 66, tFold: 40, rBet: 150, rFold: 58, eq: 8 },
    { pot: 21.5, fBet: 25, fFold: 24, tBet: 50, tFold: 38, rBet: 85, rFold: 46, eq: 15 },
    { pot: 10, fBet: 50, fFold: 25, tBet: 75, tFold: 30, rBet: 100, rFold: 22, eq: 6 },
    { pot: 10, fBet: 50, fFold: 0, tBet: 75, tFold: 0, rBet: 100, rFold: 0, eq: 0 },
  ];
  for (const l of lines) {
    const got = solveBarrelLine(l);
    const ref = barrelEvByEnumeration({
      pot: l.pot,
      bets: [l.fBet / 100, l.tBet / 100, l.rBet / 100],
      folds: [l.fFold / 100, l.tFold / 100, l.rFold / 100],
      eq: l.eq / 100,
    });
    close(got.ev, ref.ev, 1e-9);
    close(got.pots.final, ref.finalPot, 1e-9);
    close(got.totalRisked, ref.invested, 1e-9);
    close(got.showdownReachPct, ref.reach * 100, 1e-9);
  }
  // Default preset: +2.08 BB at 12% equity and +0.09 BB as a pure bluff (audit-verified).
  assert.equal(solveBarrelLine({}).ev.toFixed(2), '2.08');
  assert.equal(solveBarrelLine({ eq: 0 }).ev.toFixed(2), '0.09');
  // Never folds and no equity: the hero simply loses every chip bet.
  const never = solveBarrelLine({ pot: 10, fBet: 50, fFold: 0, tBet: 75, tFold: 0, rBet: 100, rFold: 0, eq: 0 });
  close(never.ev, -never.totalRisked);
});

test('multi-street: zero is a value and the reference tables are computed', () => {
  // The page restored fFold=0 as 32 and eq=0 as 12.
  const q = parseBarrelQuery({ pot: '6.5', fBet: '33', fFold: '0', eq: '0' });
  assert.equal(q.fFold, 0);
  assert.equal(q.eq, 0);
  assert.equal(parseBarrelQuery({}).rBet, 100); // the solved-spot card used to default the river to 120
  assert.equal(parseBarrelQuery({ pot: '0.6' }).pot, 0.6); // used to be floored to 1

  // 50% / 75% / 125%: pot x 2 x 2.5 x 3.5 = 17.5 (the typed-in row said 16.25x).
  const rows = barrelReferenceRows();
  assert.ok(rows[2].potGrowth.includes('17.50x'));
  close(mdfLine(1, [50, 75, 125]).multiples[3], 2 * 2.5 * 3.5);
  // 33/75/100 at MDF: 1 / (1.33 x 1.75 x 2) = 21.48%.
  close(mdfLine(1, [33, 75, 100]).reachPct, 100 / (1.33 * 1.75 * 2));
  assert.ok(rows[1].cumulativeContinue.startsWith('21.5%'));

  // Markdown benchmark, 10 BB pot. 33/66/75: bets 3.3, 10.956, 28.884 = 43.14 risked;
  // final pot 10 x 1.66 x 2.32 x 2.5 = 96.28; reach 1 / (1.33 x 1.66 x 1.75) = 25.88%.
  const bench = barrelBenchmarkRows(10);
  close(bench[0].totalRisked, 3.3 + 10.956 + 28.884, 1e-9);
  close(bench[0].riverPot, 10 * 1.66 * 2.32 * 2.5, 1e-9);
  close(bench[0].reachPct, 100 / (1.33 * 1.66 * 1.75), 1e-9);
  close(bench[2].totalRisked, 6.6 + 15.312 + 53.824, 1e-9); // 66/66/100: the table said 82.0
});

test('multi-street: every surface shows the module numbers', async () => {
  for (const rel of ['pages/tools/multi-street-ev-calculator.js', SURFACES.solved, SURFACES.mcp, SURFACES.cmd, SURFACES.hub]) {
    importsModule(rel, 'multi-street-ev-calculator');
  }
  const page = read('pages/tools/multi-street-ev-calculator.js');
  assert.ok(!page.includes('16.25x'));
  assert.ok(!page.includes('Number(v) || 32'));
  assert.match(page, /const BARREL_BENCHMARK_TABLE = barrelReferenceRows\(\)/);
  assert.match(page, /BARREL_METHOD_LINE/);
  const route = read(SURFACES.hub);
  for (const stale of ['38.6 BB | 40.9 BB', '41.6 BB | 65.3 BB', '58.0 BB | 82.0 BB']) assert.ok(!route.includes(stale), stale);

  const text = hub.renderHubToolMarkdown('/tools/multi-street-ev-calculator', {});
  assert.ok(text.includes('| 96.3 BB | 43.1 BB | 25.9% Reach Showdown | **74.1% Cumulative Folds** |'));
  assert.ok(text.includes('| 161.5 BB | 75.7 BB | 18.1% Reach Showdown | **81.9% Cumulative Folds** |'));

  const input = { pot: '6.5', fBet: '33', fFold: '32', tBet: '75', tFold: '42', rBet: '100', rFold: '48', eq: '12' };
  const r = solveBarrelLine(input);
  const spot = solved.computeValidatedSolvedSpot('multi-street-ev-calculator', input);
  assert.ok(spot.statValue.includes(`${r.cumulativeFoldPct.toFixed(1)}% Cumul Fold`));
  assert.ok(spot.summaryText.includes('Line EV +2.08 BB'));
  assert.ok(hub.renderHubToolMarkdown('/tools/multi-street-ev-calculator', input).includes('Line EV +2.08 BB'));

  const json = await tool('calculate_multi_street_barrel_ev', {
    starting_pot: 6.5, flop_bet_pct: 33, turn_bet_pct: 75, river_bet_pct: 100,
    flop_fold_pct: 32, turn_fold_pct: 42, river_fold_pct: 48, hero_equity_pct: 12,
  });
  assert.equal(json.zero_equity_triple_barrel_ev, 0.09);
  assert.equal(json.line_ev_with_hero_equity, 2.08);
  assert.equal(json.cumulative_fold_equity_percent, Number(r.cumulativeFoldPct.toFixed(1)));
  const zeroFold = await tool('calculate_multi_street_barrel_ev', { flop_fold_pct: 0, turn_fold_pct: 0, river_fold_pct: 0 });
  assert.equal(zeroFold.cumulative_fold_equity_percent, 0);

  assert.ok(cmd.evaluateStreamCommand({ cmd: 'barrel', q: '33 75 100' }).text.includes('= 78.5% By River'));
});

/* ------------------------------------------------------------------ */
/* records                                                             */
/* ------------------------------------------------------------------ */

test('records: a method note for each tool and a correction for each wrong published number', async () => {
  const methods = (await import('../src/content/tools/methods/D1.mjs')).default;
  const corrections = (await import('../src/content/corrections/D1.mjs')).default;
  const slugs = ['side-pot-calculator', 'plo-bet-calculator', 'geometric-bet-calculator', 'spr-calculator', 'multi-street-ev-calculator'];
  for (const slug of slugs) {
    assert.ok(methods[slug], slug);
    for (const key of ['method', 'notModelled']) {
      assert.ok(methods[slug][key].length > 20 && methods[slug][key].length < 220, `${slug}.${key}`);
    }
    assert.ok(corrections.some((c) => c.affected.includes(`/tools/${slug}`)), `correction for ${slug}`);
  }
  for (const c of corrections) {
    assert.equal(c.date, '2026-12-17');
    assert.equal(c.guard, '__tests__/calculator-audit-D1.law.test.mjs');
    for (const key of ['id', 'title', 'whatWasWrong', 'whatItSaysNow']) assert.ok(c[key] && c[key].length > 5, key);
  }
});
