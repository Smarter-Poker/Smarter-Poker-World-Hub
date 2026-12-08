import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PIO_V31_CATALOG_GAME_IDS } from '../src/lib/training/pioV31GameIds.mjs';
import test from 'node:test';

import {
  ANSWER_SOURCE,
  ANSWER_SOURCE_LABELS,
  ANSWER_SOURCE_ORDER,
  CONCEPTS_ONLY_START_NOTE,
  SOLVER_MIXED_START_NOTE,
  SOLVER_SPOT_TYPE_HASH_PATTERNS,
  VERIFIED_SOLVER_CATALOG_SPOTS,
  classifyGameAnswerSource,
  createGameAnswerSourceResolver,
  describeAnswerSource,
  reachableVerifiedSolverSpots,
} from '../src/lib/training/gameAnswerSource.mjs';
import {
  DEFAULT_LOBBY_FILTERS,
  countAdvancedFilters,
  filterAndSortTrainingGames,
} from '../src/lib/training/trainingLobbyFilter.mjs';

const read = (file) => fs.readFileSync(file, 'utf8');

// GameScenarioMap is TypeScript; read its rows as data so this runs on every
// Node the repo's jobs use.
function loadScenarioMap() {
  const rows = new Map();
  const source = read('src/config/GameScenarioMap.ts');
  const listOf = (line, key) => {
    const match = line.match(new RegExp(`${key}: \\[([^\\]]*)\\]`));
    if (!match) return undefined;
    return match[1].split(',').map((item) => item.trim().replace(/'/g, '')).filter(Boolean);
  };
  for (const line of source.split('\n')) {
    const id = line.match(/\{ gameId: '([^']+)'/);
    if (!id) continue;
    rows.set(id[1], {
      gameId: id[1],
      spotTypes: listOf(line, 'spotTypes') || [],
      stackDepths: listOf(line, 'stackDepths')?.map(Number),
      positions: listOf(line, 'positions'),
    });
  }
  return rows;
}

async function loadWorld() {
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const { pioQueryService } = await import('../src/services/PIOQueryService.js');
  const scenarioMap = loadScenarioMap();
  assert.ok(TRAINING_LIBRARY.length > 0, 'the training library must not be empty');
  assert.ok(scenarioMap.size > 0, 'the scenario map must not parse to nothing');
  const allowlist = read('src/services/SolverPolicyService.js')
    .match(/export const SOLVER_POLICY_FAMILY_STACKS = Object\.freeze\(\{([\s\S]*?)\n\}\);/);
  assert.ok(allowlist, 'SOLVER_POLICY_FAMILY_STACKS must be readable');
  const familyStacks = {};
  for (const [, family, stacks] of allowlist[1].matchAll(/(\w+): Object\.freeze\(\[([^\]]*)\]\)/g)) {
    familyStacks[family] = stacks.split(',').map((value) => Number(value.trim()));
  }
  assert.ok(Object.keys(familyStacks).length > 0, 'the reader allowlist must not parse to nothing');
  const resolve = createGameAnswerSourceResolver({
    getGameConfig: (id) => pioQueryService.getGameConfig(id),
    getScenarioConfig: (id) => scenarioMap.get(id),
    familyStacks,
  });
  return { TRAINING_LIBRARY, pioQueryService, scenarioMap, familyStacks, resolve };
}

test('every library game is classified and the classes add up', async () => {
  const { TRAINING_LIBRARY, pioQueryService, scenarioMap, resolve } = await loadWorld();
  const byClass = Object.fromEntries(ANSWER_SOURCE_ORDER.map((id) => [id, []]));
  for (const game of TRAINING_LIBRARY) {
    assert.ok(pioQueryService.getGameConfig(game.id), `${game.id} has a solver contract`);
    assert.ok(scenarioMap.has(game.id), `${game.id} has a scenario map row`);
    const source = resolve(game.id);
    assert.ok(byClass[source.id], `${game.id} resolved to a known class`);
    assert.equal(source.label, ANSWER_SOURCE_LABELS[source.id]);
    byClass[source.id].push(game.id);
  }
  const total = ANSWER_SOURCE_ORDER.reduce((sum, id) => sum + byClass[id].length, 0);
  assert.equal(total, TRAINING_LIBRARY.length);
  assert.equal(TRAINING_LIBRARY.length, 107);

  assert.deepEqual(byClass.computed_charts.sort(), ['mtt-001', 'mtt-005', 'mtt-008', 'mtt-009', 'mtt-011', 'mtt-016', 'mtt-020', 'spins-004', 'spins-007']);

  const psychology = TRAINING_LIBRARY.filter((game) => game.category === 'PSYCHOLOGY').map((game) => game.id);
  assert.equal(psychology.length, 20);
  for (const id of psychology) assert.equal(resolve(id).id, ANSWER_SOURCE.SCENARIO_QUIZ, id);
  assert.deepEqual(byClass.scenario_quiz.sort(), [...psychology, 'cash-020'].sort());

  // Every remaining game is either proven to reach a catalog spot or asks concepts.
  assert.equal(byClass.solver_spots.length + byClass.solver_mixed.length + byClass.concepts_only.length, 107 - 9 - 21);
  for (const id of byClass.concepts_only) assert.equal(resolve(id).startNote, CONCEPTS_ONLY_START_NOTE, id);
  for (const id of byClass.solver_mixed) assert.equal(resolve(id).startNote, SOLVER_MIXED_START_NOTE, id);
  for (const id of [...byClass.computed_charts, ...byClass.scenario_quiz, ...byClass.solver_spots]) {
    assert.equal(resolve(id).startNote, null, id);
  }

  // The postflop cash games declared on the validated V31 Pio catalog serve
  // those solver spots at every level (600 per game): they are solver games.
  assert.deepEqual(byClass.solver_spots.sort(), [...PIO_V31_CATALOG_GAME_IDS].sort());
  // Every game that reaches the two hu_cash 100 BB catalog spots is now a V31
  // catalog game, so no game is left mixed.
  assert.deepEqual(byClass.solver_mixed, []);
  const reached = (id) => reachableVerifiedSolverSpots(pioQueryService.getGameConfig(id), {
    scenarioConfig: scenarioMap.get(id),
  }).map((spot) => spot.scenarioHash);
  assert.deepEqual(reached('cash-002'), ['hu_cash_BTN_100bb_2c4c7c']);
  assert.deepEqual(reached('cash-011'), ['hu_cash_BTN_100bb_2c4c7c']);
  assert.deepEqual(reached('cash-004'), ['turn_hu_cash_BTN_100bb_2c4c7c2d']);
  assert.deepEqual(reached('cash-013'), ['turn_hu_cash_BTN_100bb_2c4c7c2d']);
  // Same family and stack, but a subject the legacy two-spot catalog does not cover
  // and not yet on the V31 solver catalog: still concepts.
  for (const id of ['cash-001', 'cash-016']) {
    assert.equal(resolve(id).id, ANSWER_SOURCE.CONCEPTS_ONLY, id);
    assert.deepEqual(reached(id), [], id);
  }
  // Wave 2, Wave 5 & Wave 6 PioSOLVER 3.8.0 catalog games are now SOLVER_SPOTS.
  for (const id of ['cash-007', 'cash-008', 'cash-009', 'cash-015', 'cash-019', 'mtt-010', 'mtt-019', 'adv-003', 'adv-015', 'adv-016', 'adv-019']) {
    assert.equal(resolve(id).id, ANSWER_SOURCE.SOLVER_SPOTS, id);
  }
});

test('a game is solver_spots only when every serving gate admits a catalog spot', async () => {
  const { TRAINING_LIBRARY, pioQueryService, scenarioMap, familyStacks, resolve } = await loadWorld();
  for (const game of TRAINING_LIBRARY) {
    if (![ANSWER_SOURCE.SOLVER_SPOTS, ANSWER_SOURCE.SOLVER_MIXED].includes(resolve(game.id).id)) continue;
    const config = pioQueryService.getGameConfig(game.id);
    // A V31 catalog game is admitted by its declaration; the catalog rows
    // themselves pass every serving gate (training-pio-v31-serving.test.mjs).
    if (config.validatedPioCatalog === true) continue;
    const spots = reachableVerifiedSolverSpots(config, { scenarioConfig: scenarioMap.get(game.id), familyStacks });
    assert.ok(spots.length > 0, game.id);
    assert.ok(VERIFIED_SOLVER_CATALOG_SPOTS.some((spot) => (
      spot.gameType === config.pioGameType && spot.stackDepth === config.pioStackDepth
    )), `${game.id} sits on a catalog family and stack`);
  }

  const huCash = { id: 'x', sourceOfTruth: 'PioSOLVER', pioGameType: 'hu_cash', pioStackDepth: 100 };
  // Two spots at three hands each cannot fill a twenty-question round.
  assert.equal(classifyGameAnswerSource(huCash, { familyStacks }), ANSWER_SOURCE.SOLVER_MIXED);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: [], stackDepths: [100] }, familyStacks }), ANSWER_SOURCE.SOLVER_MIXED);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: ['cbet'] }, familyStacks }), ANSWER_SOURCE.SOLVER_MIXED);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: ['turn_barrel'] }, familyStacks }), ANSWER_SOURCE.SOLVER_MIXED);
  // Seven reachable spots fill a round: only then is a game a solver game.
  const seven = Array.from({ length: 7 }, (_, index) => ({
    ...VERIFIED_SOLVER_CATALOG_SPOTS[0], scenarioHash: `hu_cash_BTN_100bb_board${index}`,
  }));
  assert.equal(classifyGameAnswerSource(huCash, { catalogSpots: seven }), ANSWER_SOURCE.SOLVER_SPOTS);
  assert.equal(classifyGameAnswerSource(huCash, { catalogSpots: seven.slice(0, 6) }), ANSWER_SOURCE.SOLVER_MIXED);
  // Each gate, closed one at a time.
  assert.equal(classifyGameAnswerSource({ ...huCash, pioStackDepth: 200 }, { familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource({ ...huCash, pioGameType: 'postflop_complete' }, { familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource({ ...huCash, pioStreet: 'preflop' }, { familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource({ ...huCash, pioStreet: 'river' }, { familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: ['rfi', 'bb_defense'] }, familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: ['check_raise', 'river_value'] }, familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  // A spot whose node is unrecorded has no type, so a typed game cannot reach it.
  const untyped = VERIFIED_SOLVER_CATALOG_SPOTS.map(({ node, ...spot }) => spot);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: ['cbet', 'turn_barrel'] }, catalogSpots: untyped }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: [], positions: ['SB', 'BB'] }, familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource(huCash, { scenarioConfig: { spotTypes: [], stackDepths: [200] }, familyStacks }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource(huCash, { familyStacks: { hu_cash: [40] } }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource(huCash, { catalogSpots: [] }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource(null), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(classifyGameAnswerSource({ sourceOfTruth: 'PioSOLVER' }), ANSWER_SOURCE.CONCEPTS_ONLY);
  assert.equal(describeAnswerSource('nonsense').id, ANSWER_SOURCE.CONCEPTS_ONLY);
});

test('the catalog mirror stays inside the reader allowlist and the engine spot-type gate', async () => {
  const { familyStacks } = await loadWorld();
  assert.ok(VERIFIED_SOLVER_CATALOG_SPOTS.length > 0);
  for (const spot of VERIFIED_SOLVER_CATALOG_SPOTS) {
    assert.ok(familyStacks[spot.gameType]?.includes(spot.stackDepth), `${spot.gameType}@${spot.stackDepth} is on the reader allowlist`);
  }
  // One copy of the spot-type gate: the engine, its runtime patches (the pool
  // fetch production runs) and this classifier all read solverSpotTypes.mjs.
  assert.ok(Object.keys(SOLVER_SPOT_TYPE_HASH_PATTERNS).length > 0);
  const files = ['src/engines/DeterministicGTOEngine.js', 'src/engines/deterministicEnginePatches.js'];
  for (const file of files) {
    const source = read(file);
    assert.match(source, /from '\.\.\/lib\/training\/solverSpotTypes\.mjs'/, file);
    assert.match(source, /filterSolverRowsBySpotTypes\(allData, spotTypes\)/, file);
    assert.doesNotMatch(source, /spotTypePatterns/, `${file} keeps no private pattern table`);
  }
  assert.match(read('src/lib/training/gameAnswerSource.mjs'), /solverRowMatchesSpotTypes\(spot, spotTypes\)/);
});

test('player copy is short, plain and carries no banned characters', () => {
  assert.deepEqual({ ...ANSWER_SOURCE_LABELS }, {
    computed_charts: 'Computed Push/Fold',
    solver_spots: 'Solver Spots',
    solver_mixed: 'Solver + Concepts',
    scenario_quiz: 'Mindset Quiz',
    concepts_only: 'Concept Questions',
  });
  for (const text of [...Object.values(ANSWER_SOURCE_LABELS), CONCEPTS_ONLY_START_NOTE, SOLVER_MIXED_START_NOTE]) {
    assert.doesNotMatch(text, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    assert.ok(text.length <= 120, text);
  }
});

test('the lobby card, the arena intro and the filter sheet show the answer source', () => {
  const surfaces = {
    'src/components/training/lobby/TrainingGameCard.jsx': /data-training-answer-source=\{item\.answerSource\}>\{answerSourceLabel\}/,
    'pages/hub/training/category/[categoryId].js': /getAnswerSource: \(id\) => getGameAnswerSource\(id\)\.id/,
    'src/components/training/GameAnswerSourceNote.jsx': /answerSource\.startNote/,
    'src/components/training/GodModeArena.jsx': /<GameAnswerSourceNote gameId=\{gameId\} showNote \/>/,
    'src/components/training/lobby/TrainingFiltersSheet.jsx': /field: 'answerSource'/,
    'pages/hub/training.js': /getAnswerSource: \(gameId\) => getGameAnswerSource\(gameId\)\.id/,
  };
  const files = Object.keys(surfaces);
  assert.ok(files.length > 0);
  for (const file of files) assert.match(read(file), surfaces[file], file);
  // No yellow, purple or pink text on the new surface.
  assert.doesNotMatch(
    read('src/components/training/GameAnswerSourceNote.jsx'),
    /gold|amber|yellow|purple|violet|lavender|magenta|pink|#f(?:fd|bb|59e|ac)[0-9a-f]*/i,
  );
});

test('the lobby can filter by answer source', async () => {
  const { TRAINING_LIBRARY, resolve } = await loadWorld();
  assert.equal(DEFAULT_LOBBY_FILTERS.answerSource, 'ALL');
  assert.equal(countAdvancedFilters({ ...DEFAULT_LOBBY_FILTERS, answerSource: 'computed_charts' }), 1);
  const ctx = { getAnswerSource: (id) => resolve(id).id };
  const charts = filterAndSortTrainingGames(TRAINING_LIBRARY, { answerSource: 'computed_charts' }, ctx);
  assert.deepEqual(charts.map((item) => item.game.id).sort(), ['mtt-001', 'mtt-005', 'mtt-008', 'mtt-009', 'mtt-011', 'mtt-016', 'mtt-020', 'spins-004', 'spins-007']);
  assert.equal(filterAndSortTrainingGames(TRAINING_LIBRARY, { answerSource: 'scenario_quiz' }, ctx).length, 21);
  const all = filterAndSortTrainingGames(TRAINING_LIBRARY, {}, ctx);
  assert.equal(all.length, TRAINING_LIBRARY.length);
  for (const item of all) assert.equal(item.answerSource, resolve(item.game.id).id);
});
