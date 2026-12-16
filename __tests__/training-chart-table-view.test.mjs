import { TRAINING_SEAT_CONFIGS } from '../src/lib/training/clubArenaTableGeometry.mjs';
// A push/fold chart question draws the table its chart was solved for: one
// table size, one depth on every plate, one all-in at most, the seats in
// front folded, and a pot with the all-in in it. Seen live on 2026-11-30: a
// nine-handed chart at 12 BB drew stacks of 59, 26, 21, 24, 50, 45 and 23 BB,
// an "ALL-IN 9 BB" badge (the 9 of "9-handed") and a 2.5 BB pot; a
// three-handed blind-versus-blind chart drew two seats, "Heads-Up" and a
// small-blind jammer labelled the button with 31 BB.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInThisContext } from 'node:vm';
import {
  CHART_SEAT_ORDER,
  chartOptionPresentation,
  chartScenarioFields,
  chartTableSize,
  deriveChartTable,
  feltSeatName,
  isChartScenario,
  normalizeChartSeat,
} from '../src/lib/training/chartTableView.mjs';
import { committedFor, computeDisplayPot, computeTableSeatStacks } from '../src/components/training/games/potMath.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const SEATS = {
  9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'],
  6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
  3: ['BTN', 'SB', 'BB'],
  2: ['BTN/SB', 'BB'],
};
const ring = (size) => SEATS[size].map((name) => ({ name }));

// Exactly what a question cached BEFORE the explicit fields carries.
const legacy = (overrides) => ({
  street: 'preflop', chartGameType: 'Tournament_9max_bba', tableSize: 9, stackDepth: 12,
  heroStack: 12, villainStack: 12, pot: 2.5, ante: 1, anteIncluded: true, ...overrides,
});

test('the live nine-handed spot: small blind facing an under-the-gun jam at 12 BB', () => {
  const table = deriveChartTable(legacy({
    heroPosition: 'SB', villainPosition: 'UTG',
    action: '9-handed table, 1 BB big-blind ante, every stack started the hand at 12 BB. Under The Gun is first to act and moves all-in. Everyone between folds. You are in the Small Blind, with the Big Blind still to act behind you',
  }), { optionIds: ['call', 'fold'] });
  assert.equal(table.tableSize, 9);
  assert.equal(table.equalStackBb, 12);
  assert.equal(table.chartNode, 'facing_jam');
  assert.equal(table.openerSeat, 'UTG');
  assert.deepEqual(table.foldedSeats, ['UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN']);
  assert.deepEqual(table.seatsBehind, ['BB']);
  // 0.5 small blind + 1 big blind + 1 ante + the 12 BB all-in.
  assert.equal(table.potBb, 14.5);
  assert.equal(table.subtitle, 'Small Blind • vs Under The Gun All-In • 12 BB • Preflop');
  assert.deepEqual(table.actionHistory[0], { position: 'UTG', action: 'All-In', amount: 12 });
  assert.equal(table.actionHistory.filter((entry) => entry.action === 'Fold').length, 6);

  // The felt's own math agrees: chips in front of seats sum to the pot pill.
  const seats = ring(9);
  assert.equal(committedFor({ name: 'UTG' }, table.actionHistory, true), 12, 'the jammer has the chart depth in front of him, never 9');
  assert.equal(committedFor({ name: 'SB' }, table.actionHistory, true), 0.5);
  assert.equal(committedFor({ name: 'CO' }, table.actionHistory, true), 0);
  assert.equal(computeDisplayPot({
    scenarioPot: 2.5, streetLabel: 'PREFLOP', seats, actionHistory: table.actionHistory, isTournament: true, anteIncluded: true,
  }), 14.5);
});

test('the live three-handed spot: big blind facing the small blind jam at 9 BB is 3-max, never heads-up', () => {
  const table = deriveChartTable(legacy({
    chartGameType: 'Tournament_bba', tableSize: 3, stackDepth: 9, heroStack: 9, villainStack: 9,
    heroPosition: 'BB', villainPosition: 'SB', action: 'Action folds to the Small Blind, who raises all-in',
  }), { optionIds: ['call', 'fold'] });
  assert.equal(table.tableSize, 3);
  assert.equal(table.openerSeat, 'SB');
  assert.equal(table.openerFeltSeat, 'SB', 'the jammer is the small blind, not the button');
  assert.deepEqual(table.foldedSeats, ['BTN'], 'the button is drawn, folded');
  assert.deepEqual(table.seatsBehind, []);
  // 1 big blind + 1 ante + the 9 BB all-in (the posted 0.5 is part of it).
  assert.equal(table.potBb, 11);
  assert.equal(table.subtitle, 'Big Blind • vs Small Blind All-In • 9 BB • Preflop');
  assert.deepEqual([...table.actionHistory], [
    { position: 'BTN', action: 'Fold' },
    { position: 'SB', action: 'All-In', amount: 9 },
  ]);
  // A blind-versus-blind chart names no table size: the game's own count is used.
  const noSize = legacy({ chartGameType: 'Tournament_bba', tableSize: undefined, stackDepth: 9, heroPosition: 'BB', villainPosition: 'SB' });
  assert.equal(deriveChartTable(noSize, { optionIds: ['call', 'fold'], fallbackTableSize: 3 }).tableSize, 3);
  assert.equal(deriveChartTable(noSize, { optionIds: ['call', 'fold'], fallbackTableSize: 9 }).foldedSeats.length, 7);
  assert.equal(deriveChartTable(noSize, { optionIds: ['call', 'fold'] }), null, 'no table size anywhere: not guessed');
});

test('first in: the seats in front are folded, the rest are behind, the pot is blinds plus ante', () => {
  const co = deriveChartTable(legacy({ heroPosition: 'CO', villainPosition: 'BB', action: 'Action folds to you' }), { optionIds: ['all_in', 'fold'] });
  assert.equal(co.chartNode, 'first_in');
  assert.equal(co.openerSeat, null);
  assert.deepEqual(co.foldedSeats, ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ']);
  assert.deepEqual(co.seatsBehind, ['BTN', 'SB', 'BB']);
  assert.equal(co.potBb, 2.5);
  assert.equal(co.subtitle, 'Cutoff • First In • 12 BB • Preflop');
  assert.ok(co.actionHistory.every((entry) => entry.action === 'Fold'));

  const utg = deriveChartTable(legacy({ heroPosition: 'UTG', villainPosition: 'BB', action: 'You are first to act' }), { optionIds: ['all_in', 'fold'] });
  assert.deepEqual(utg.foldedSeats, []);
  assert.equal(utg.seatsBehind.length, 8);

  const btn3 = deriveChartTable(legacy({ chartGameType: 'Tournament_3max_bba', tableSize: 3, stackDepth: 8, heroPosition: 'BTN', villainPosition: 'BB' }), { optionIds: ['all_in', 'fold'] });
  assert.equal(btn3.tableSize, 3);
  assert.deepEqual(btn3.foldedSeats, []);
  assert.deepEqual(btn3.seatsBehind, ['SB', 'BB']);
  assert.equal(btn3.subtitle, 'Button • First In • 8 BB • Preflop');

  const sbBvb = deriveChartTable(legacy({ chartGameType: 'Tournament_bba', tableSize: 9, stackDepth: 10, heroPosition: 'SB', villainPosition: 'BB' }), { optionIds: ['all_in', 'fold'] });
  assert.equal(sbBvb.foldedSeats.length, 7, 'everyone in front of the small blind has folded');
  assert.deepEqual(sbBvb.seatsBehind, ['BB']);
  assert.equal(sbBvb.potBb, 2.5);

  // A cash chart has no ante.
  const cash = deriveChartTable(legacy({ chartGameType: 'Cash', tableSize: 6, ante: 0, anteIncluded: false, heroPosition: 'MP', villainPosition: 'BB' }), { optionIds: ['all_in', 'fold'] });
  assert.equal(cash.potBb, 1.5);
  assert.equal(cash.heroSeat, 'HJ', 'six-handed, MP is the hijack seat');
  assert.deepEqual(cash.foldedSeats, ['UTG']);
});

test('the node is read from explicit fields, then the answers, then the action text', () => {
  const base = legacy({ heroPosition: 'BB', villainPosition: 'BTN' });
  assert.equal(deriveChartTable({ ...base, chartNode: 'facing_jam' }).chartNode, 'facing_jam');
  assert.equal(deriveChartTable({ ...base, chartNode: 'first_in' }, { optionIds: ['call', 'fold'] }).chartNode, 'first_in');
  assert.equal(deriveChartTable(base, { optionIds: ['call', 'fold'] }).chartNode, 'facing_jam');
  assert.equal(deriveChartTable(base, { optionIds: ['all_in', 'fold'] }).chartNode, 'first_in');
  assert.equal(deriveChartTable({ ...base, action: 'Folds to the Button, who moves all-in' }).chartNode, 'facing_jam');
  assert.equal(deriveChartTable({ ...base, action: 'Action folds to you' }).chartNode, 'first_in');
  // Explicit opener wins over the legacy villain field.
  assert.equal(deriveChartTable({ ...base, chartNode: 'facing_jam', openerSeat: 'CO' }).openerSeat, 'CO');
});

test('a scenario that cannot be placed is refused, and other questions are never chart tables', () => {
  assert.equal(deriveChartTable(null), null);
  assert.equal(deriveChartTable({ street: 'flop', heroPosition: 'BTN', stackDepth: 100 }), null, 'not a chart question');
  assert.equal(isChartScenario({ chartGameType: '' }), false);
  assert.equal(deriveChartTable(legacy({ heroPosition: 'ZZ', villainPosition: 'BB' })), null);
  assert.equal(deriveChartTable(legacy({ heroPosition: 'SB', villainPosition: 'UTG', stackDepth: 0, heroStack: 0 })), null);
  // A jam from a seat that acts after the hero is not a spot these charts hold.
  assert.equal(deriveChartTable(legacy({ heroPosition: 'SB', villainPosition: 'BB' }), { optionIds: ['call', 'fold'] }), null);
  assert.equal(deriveChartTable(legacy({ chartGameType: 'Tournament_3max_bba', tableSize: 3, heroPosition: 'BB', villainPosition: 'UTG' }), { optionIds: ['call', 'fold'] }), null);
  // The chart family's size beats a stale scenario value.
  assert.equal(chartTableSize({ chartGameType: 'Tournament_3max_bba', tableSize: 6 }), 3);
  assert.equal(chartTableSize({ chartGameType: 'Cash', tableSize: 7 }, 6), 6);
});

test('heads-up the small blind is the button seat, and seat names match the felt ring', () => {
  const hu = deriveChartTable(legacy({ chartGameType: 'Tournament_bba', tableSize: 2, stackDepth: 10, heroPosition: 'BB', villainPosition: 'SB' }), { optionIds: ['call', 'fold'] });
  assert.equal(hu.tableSize, 2);
  assert.deepEqual(hu.foldedSeats, []);
  assert.equal(hu.openerFeltSeat, 'BTN/SB');
  assert.deepEqual([...hu.actionHistory], [{ position: 'BTN/SB', action: 'All-In', amount: 10 }]);
  assert.equal(committedFor({ name: 'BTN/SB' }, hu.actionHistory, true), 10);
  assert.equal(hu.potBb, 12); // big blind 1 + ante 1 + the 10 BB all-in
  assert.equal(normalizeChartSeat('BTN', 2), 'SB');
  assert.equal(feltSeatName('SB', 3), 'SB');
  // Every seat the module can name exists on the felt ring of that size.
  for (const size of [9, 6, 3, 2]) {
    assert.deepEqual([...CHART_SEAT_ORDER[size]].map((seat) => feltSeatName(seat, size)).sort(), [...SEATS[size]].sort(), `${size}-handed`);
  }
  for (const size of [9, 6, 3, 2]) {
    assert.deepEqual(TRAINING_SEAT_CONFIGS[size].map(seat => seat.name), [...SEATS[size]]);
  }
});

test('every plate shows the chart depth, and other tables keep their varied stacks', () => {
  for (const size of [9, 6, 3, 2]) {
    const stacks = computeTableSeatStacks({ seats: ring(size), heroSeatIndex: 1, villainSeatIndex: 0, heroStack: 12, villainStack: 12, equalStackBb: 12, seed: 'mtt-001:q1', isTournament: true });
    assert.deepEqual(stacks, new Array(size).fill(12), `${size}-handed`);
  }
  assert.deepEqual(computeTableSeatStacks({ seats: ring(3), heroSeatIndex: 2, equalStackBb: 7.5 }), [7.5, 7.5, 7.5]);
  const varied = computeTableSeatStacks({ seats: ring(9), heroSeatIndex: 1, villainSeatIndex: 3, heroStack: 12, villainStack: 12, seed: 'mtt-001:q1', isTournament: true });
  assert.equal(varied[1], 12);
  assert.ok(new Set(varied).size > 1, 'a non-chart table is untouched');
  for (const bad of [null, undefined, 0, -3, NaN, 'x']) {
    assert.ok(new Set(computeTableSeatStacks({ seats: ring(9), heroSeatIndex: 1, heroStack: 12, equalStackBb: bad, seed: 's' })).size > 1, String(bad));
  }
});

test('the engine stamps the same table it derives, and a stamped question derives identically', () => {
  const scenario = legacy({ heroPosition: 'BB', villainPosition: 'CO', chartNode: 'facing_jam' });
  const table = deriveChartTable(scenario);
  assert.deepEqual(table.actionHistory, [
    ...['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ'].map(position => ({ position, action: 'Fold' })),
    { position: 'CO', action: 'All-In', amount: 12 },
    { position: 'BTN', action: 'Fold' },
    { position: 'SB', action: 'Fold' },
  ]);
  const fields = chartScenarioFields(table);
  assert.deepEqual(fields, {
    tableSize: 9, equalStackBb: 12, chartNode: 'facing_jam', openerSeat: 'CO',
    foldedSeats: ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'BTN', 'SB'], seatsBehind: [], potBb: 14.5,
  });
  assert.deepEqual(chartScenarioFields(null), {});
  const again = deriveChartTable({ ...scenario, ...fields, pot: fields.potBb });
  assert.deepEqual({ ...again }, { ...table });
  const engine = read('src/engines/DeterministicGTOEngine.js');
  assert.match(engine, /import \{ chartScenarioFields, deriveChartTable \} from '\.\.\/lib\/training\/chartTableView\.mjs';/);
  assert.match(engine, /\.\.\.chartScenarioFields\(chartTable\),/);
  assert.match(engine, /pot: chartTable \? chartTable\.potBb : \(isTournamentChart \? 2\.5 : 1\.5\),/);
});

test('the felt uses the recorded table and never invents seat stacks', () => {
  const table = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(table, /const chartTable = useMemo\(\(\) => deriveChartTable\(question\?\.scenario, \{\s*optionIds: [^\n]+\n\s*fallbackTableSize: getPlayerCount\(gameId\),/);
  // Table size, seats and stacks.
  // A chart's own table comes first; only a solver question that states its
  // solved table size may sit between it and the game-format defaults.
  assert.match(table, /if \(chartTable\) return chartTable\.tableSize;\s*(?:\/\/[^\n]*\n\s*)*const solvedTableSize = Number\(question\?\.scenario\?\.tableSize\);\s*if \(question\?\.scenario\?\.solverTableExplicit === true && SEAT_CONFIGS\[solvedTableSize\]\) \{\s*return solvedTableSize;\s*\}\s*if \(activeGameFormat === 'hu'\) return 2;/);
  assert.match(table, /const heroPosition = chartTable\s*\? chartFeltPosition\(chartTable\.heroSeat\)/);
  assert.match(table, /const villainPosition = chartTable\s*\? \(chartTable\.openerSeat \? chartFeltPosition\(chartTable\.openerSeat\) : 'BB'\)/);
  assert.match(table, /const heroStack = chartTable\s*\? chartTable\.equalStackBb/);
  assert.match(table, /const villainStack = chartTable\s*\? chartTable\.equalStackBb/);
  assert.match(table, /const recorded = scenario\.stackVector \? scenario : question\?\.solverPolicy\?\.key;/);
  assert.match(table, /recordedSeatStackBb\(recorded, seat\.name \|\| seat\.position\)/);
  assert.match(table, /const stackSize = tableSeatStacks\[index\] \?\? null;/);
  assert.doesNotMatch(table, /computeTableSeatStacks/);
  assert.doesNotMatch(table, /data-training-seat-folded='true'[^}]+data-seat-stack-display[^}]+display: none/s);
  assert.doesNotMatch(table, /stackSize === null \? <span>Folded<\/span>/);
  // The all-in and the folds come from the table, never from prompt text.
  assert.match(table, /if \(chartTable\) return chartTable\.actionHistory\.map\(\(entry\) => \(\{ \.\.\.entry \}\)\);/);
  // Pot with the all-in in it, no SPR, no ICM tag, a short subtitle.
  assert.match(table, /const displayPot = useMemo\(\(\) => \(chartTable \? chartTable\.potBb : computeDisplayPot\(\{/);
  assert.match(table, /if \(chartTable\) return null;\s*if \(displayPot <= 0\) return null;\s*return \(effectiveStack \/ displayPot\)\.toFixed\(1\);/);
  assert.match(table, /if \(!isIcmSpot \|\| chartTable\) return null;/);
  assert.match(table, /if \(chartTable\) return chartTable\.subtitle;/);
  assert.match(table, /if \(visibleBoard\.length > 0 \|\| chartTable\) \{/);
  // The concise summary names the real seat count.
  assert.match(table, /playerCount === 2 \? 'Heads-Up' : `\$\{playerCount\}-Handed`/);
  // Every chart branch is gated on chartTable: a non-chart question takes none.
  assert.equal(deriveChartTable({ street: 'preflop', heroPosition: 'CO', stackDepth: 20, tableSize: 9 }, { optionIds: ['all_in', 'fold'] }), null);
});


test('call labels show only payable chips and keep the signed option ID across unit changes', () => {
  const option = Object.freeze({ id: 'call', text: 'Yes' });
  for (const [heroSeat, anteBb, equalStackBb, due] of [
    ['BB', 1, 10, 8], ['BB', 0, 10, 9], ['SB', 1, 10, 9.5], ['CO', 1, 10, 10],
  ]) {
    const table = { chartNode: 'facing_jam', heroSeat, anteBb, equalStackBb };
    for (const fmt of [v => v + ' BB', v => v * 100 + ' CHIPS', v => '$' + v * 2]) {
      assert.deepEqual(chartOptionPresentation(table, option, fmt), { id: 'call', text: 'Call ' + fmt(due), chartAmountBb: due });
      assert.deepEqual(chartOptionPresentation(table, { id: 'fold', text: 'No' }, fmt), { id: 'fold', text: 'Fold' });
    }
  }
  for (const chartNode of ['first_in', 'facing_raise']) {
    const table = { chartNode, heroSeat: 'SB', anteBb: 1, equalStackBb: 12 };
    assert.deepEqual(chartOptionPresentation(table, { id: 'all_in', text: 'Push All-In' }, String),
      { id: 'all_in', text: 'All-in', chartAmountBb: 11.5 });
  }
  assert.equal(chartOptionPresentation(null, option, String), option);
});

test('answered chart retries until it receives the matching audited artifact and exposes sparse folds', async (t) => {
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act, create } = require('react-test-renderer');
  const component = fileURLToPath(new URL('../src/components/training/AnsweredChartRange.jsx', import.meta.url));
  const compiled = require('esbuild').buildSync({
    entryPoints: [component], platform: 'node', format: 'cjs', bundle: true, packages: 'external', external: ['../../lib/authUtils'], write: false,
  }).outputFiles[0].text;
  const mod = { exports: {} };
  const requireComponent = id => id === '../../lib/authUtils' ? { authedFetch: (...args) => fetch(...args) } : require(id);
  runInThisContext(`(function(require,module,exports){${compiled}\n})`)(requireComponent, mod, mod.exports);
  const AnsweredChartRange = mod.exports.default;
  const scenario = {
    chartScenarioHash: 'chart|Tournament_9max_bba|sb_push|BB|10',
    chartArtifactId: 'answered-row',
    // Older saved questions can retain the signed chart identity without the display-only chartNode.
  };
  const row = {
    chart_id: 'answered-row', game_type: 'Tournament_9max_bba', villain_action: 'sb_push',
    hero_position: 'BB', stack_depth: 10, hand_matrix: { AA: { call: 1 }, AQs: { fold: 0.25 }, JTs: { call: 0.89, fold: 0.11 }, J9s: { withheld: true } },
  };
  const responses = [
    { authority: 'CHART_AUDITED', charts: [{ ...row, chart_id: 'another-row' }] },
    { authority: 'UNVERIFIED', charts: [row] },
    { authority: 'CHART_AUDITED', charts: [row] },
  ];
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    requests.push(new URL(url, 'https://example.test'));
    assert.equal(signal.aborted, false);
    return { ok: true, json: async () => responses.shift() };
  });
  let tree;
  await act(async () => {
    tree = create(React.createElement(AnsweredChartRange, { scenario, heroHand: 'Q6s' }));
  });
  t.after(() => act(() => tree.unmount()));
  for (let i = 0; i < 2; i++) {
    assert.match(tree.root.findByProps({ role: 'status' }).children[0], /unavailable/i);
    assert.equal(tree.root.findAllByProps({ 'aria-label': 'Inspect Q6s' }).length, 0);
    const retry = tree.root.findByType('button');
    assert.equal(retry.children.join(''), 'Retry Chart');
    await act(async () => retry.props.onClick());
  }
  assert.equal(requests.length, 3);
  for (const request of requests) {
    assert.equal(request.pathname, '/api/training/pushfold-chart-library');
    assert.deepEqual(Object.fromEntries(request.searchParams), {
      gameType: row.game_type, villainAction: row.villain_action, heroPosition: 'BB', stackDepth: '10',
    });
  }
  const grid = tree.root.find(node => Boolean(node.props.gridData));
  assert.equal(Object.keys(grid.props.gridData).length, 169);
  assert.deepEqual(grid.props.gridData.AA, { call: 100, fold: 0 });
  assert.deepEqual(grid.props.gridData.AQs, { call: 75, fold: 25 });
  assert.deepEqual(grid.props.gridData.Q6s, { call: 0, fold: 100 });
  for (const hand of ['JTs', 'J9s']) {
    assert.equal(grid.props.gridData[hand], null);
    assert.equal(tree.root.findAllByProps({ 'aria-label': 'Inspect ' + hand }).length, 0);
  }
  const cell = tree.root.findByProps({ 'aria-label': 'Inspect Q6s' });
  act(() => cell.props.onClick());
  assert.ok(tree.root.findByProps({ 'aria-label': 'Q6s strategy' }));
});

test('Training names card groups and reads card ranks and suits aloud', () => {
  const table = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(table, /role="group" aria-label="Your hole cards"[\s\S]*?alt=\{cardName\(card\)\}/);
  assert.match(table, /role="group" aria-label="Community cards"[\s\S]*?alt=\{cardName\(card\)\}/);
  const arena = read('src/components/training/GodModeArena.jsx');
  assert.match(arena, /gameComplete && isFocused\) resultsHeadingRef.current\?\.focus/);
  assert.match(arena, /<h1\s+ref=\{resultsHeadingRef\}\s+tabIndex=\{-1\}[\s\S]*?Session Results/);
});

test('Tournament guard markers cannot verify a hand or imply a sparse fold', async () => {
  const { findMemoryChartMatch } = await import('../src/lib/training/directSolverMatcher.mjs');
  const row = {
    chart_id: 'guarded', game_type: 'Tournament_9max_bba', hero_position: 'MP+1',
    stack_depth: 12, villain_action: 'fold_to_hero',
    hand_matrix: { '98s': { push: 0.89, fold: 0.11 }, AA: { push: 1, fold: 0 } },
  };
  const db = { from: () => ({
    select() { return this; },
    eq(k, v) { assert.equal(row[k], v); return this; },
    maybeSingle() { return { data: row }; },
  }) };
  const match = holeCards => findMemoryChartMatch(db,
    { tableSize: 9, format: 'tournament', effectiveStackBb: 12 },
    { position: 'MP+1', nodeClass: 'preflop_open', holeCards, action: 'fold', street: 'preflop' });
  assert.ok(await match(['Ah', 'As']));
  assert.ok(await match(['7h', '2s']));
  for (const entry of [row.hand_matrix['98s'], { push: 0.11, fold: 0.89 }, { withheld: true }, null]) {
    row.hand_matrix['98s'] = entry;
    assert.equal(await match(['9h', '8h']), null);
  }
});

test('Chart reference preserves uncertain keys and previews only supported plays', async () => {
  const { chartReferenceMatrix } = await import('../src/lib/training/chartHandMix.mjs');
  const input = {
    AA: { push: 1, fold: 0 }, '98s': { push: 0.89, fold: 0.11 },
    '43s': { push: 0.11, fold: 0.89 }, KJs: { push: 0.55, fold: 0.45 }, QTs: null,
  };
  const safe = chartReferenceMatrix(input, false, 'Tournament_9max_bba');
  assert.deepEqual(safe.AA, input.AA);
  for (const hand of ['98s', '43s', 'KJs', 'QTs']) assert.deepEqual(safe[hand], { withheld: true });
  assert.deepEqual(chartReferenceMatrix(safe, false, 'Tournament_9max_bba'), safe);
  assert.equal(safe['72o'], undefined);
  assert.deepEqual(chartReferenceMatrix({ AA: { call: 1 } }, true), { AA: { call: 1 } });
  assert.equal(chartReferenceMatrix([], false), null);
  const blind = chartReferenceMatrix(input, false, 'Tournament_bba');
  assert.deepEqual(blind.KJs, input.KJs);
  assert.deepEqual(blind['98s'], { withheld: true });
  assert.deepEqual(chartReferenceMatrix(input, false, 'Cash')['98s'], input['98s']);
  const narrow = { AKo: { push: 0.95, fold: 0.05 } };
  assert.deepEqual(chartReferenceMatrix(narrow, false, 'Tournament_9max_bba'), narrow);
});

test('the public library redacts guard frequencies without deleting sparse keys', async () => {
  const require = createRequire(import.meta.url);
  const gameType = 'Tournament_9max_bba';
  const row = {
    game_type: gameType, villain_action: 'btn_push',
    hand_matrix: { TT: { call: 1 }, T9s: { call: 0.11, fold: 0.89 } },
  };
  const db = {
    from(table) { assert.equal(table, 'memory_charts_gold'); return this; },
    select() { return this; }, eq() { return this; }, order() { return this; },
    limit() { return { data: [row] }; },
  };
  const mocks = {
    '../../../src/lib/supabaseServerClient': { createClient: () => db },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
    '../../../src/utils/trainingApiUtils': {
      withTiming() {},
      sanitizeParam: value => value,
      withTrainingQueryTimeout: async (promiseOrFactory) =>
        typeof promiseOrFactory === 'function' ? promiseOrFactory() : promiseOrFactory,
    },
    '../../../src/lib/apiErrorHandler': { reportApiError(error) { throw error; } },
  };
  const compiled = require('esbuild').buildSync({
    entryPoints: [fileURLToPath(new URL('../pages/api/training/pushfold-chart-library.js', import.meta.url))],
    platform: 'node', format: 'cjs', bundle: true, packages: 'external', external: Object.keys(mocks),
    define: { 'process.env.NEXT_PUBLIC_SUPABASE_URL': '"mock"', 'process.env.SUPABASE_SERVICE_ROLE_KEY': '"mock"' },
    write: false,
  }).outputFiles[0].text;
  const mod = { exports: {} };
  runInThisContext(`(function(require,module,exports){${compiled}\n})`)(id => mocks[id] || require(id), mod, mod.exports);
  const response = await mod.exports.default({ method: 'GET', query: { gameType } }, {
    setHeader() {}, status(code) { assert.equal(code, 200); return this; }, json(body) { return body; },
  });
  assert.deepEqual(response.charts[0].hand_matrix, { TT: { call: 1 }, T9s: { withheld: true } });
  assert.equal(row.hand_matrix.T9s.call, 0.11);
});
