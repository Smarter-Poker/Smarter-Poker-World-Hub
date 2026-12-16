/**
 * WAVE 16 PERMANENT MASTER HARDENING LAWS
 * -----------------------------------------------------------------------------
 * Locks down every Wave 16 root-cause contract across:
 *   Law 1: 100% Pre-Serve Q&A Validation Fortress, PreflopCharts & chartHandMix
 *   Law 2: Wave 16 Core Engine Math & CurriculumLite Parity
 *   Law 3: Wave 16 API Security, ETag/304, Cache, OG Cards & Schema Laws
 *   Law 4: Arena Lazy-Load Perf, Glossary, EQR, Exploit & Forensic Reports
 *   Law 5: Training Hub & 10 Flagship Pages Wave 16 Wiring Laws
 *   Law 6: Zero Em/En Dashes, Zero Banned Colors, Live E2E Shell Guard & TS Contracts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const absPath = (rel) => path.join(ROOT, rel);
const readText = (rel) => fs.readFileSync(absPath(rel), 'utf8');

const BANNED_HEX_PARTS = [
  '7c3aed',
  'a855f7',
  '8b5cf6',
  'c084fc',
  'd946ef',
  'ec4899',
  'fbbf24',
  'f59e0b',
  'eab308',
  'd97706',
];
const BANNED_COLOR_RE = new RegExp(`#(?:${BANNED_HEX_PARTS.join('|')})\\b`, 'i');

function makeValidFlopQuestion(overrides = {}) {
  const baseScenario = {
    street: 'flop',
    heroPosition: 'BTN',
    villainPosition: 'BB',
    heroHand: 'AsKh',
    board: 'Ks 7d 2c',
    pot: 6.5,
    stackDepth: 100,
    facingBet: 0,
  };
  const mergedScenario = overrides.scenario
    ? { ...baseScenario, ...overrides.scenario }
    : baseScenario;
  const base = {
    id: 'wave16-valid-flop-001',
    gameId: 'cash-002',
    question: 'Hero holds As Kh on the BTN facing a BB check on Ks 7d 2c flop. What is the optimal action?',
    explanation: 'Top pair top kicker on a dry King-high flop bets small frequently for thin value and protection.',
    correctAnswer: 'b33',
    options: [
      { id: 'x', text: 'Check' },
      { id: 'b33', text: 'Bet 33% Pot' },
      { id: 'b75', text: 'Bet 75% Pot' },
      { id: 'b125', text: 'Bet 125% Pot' },
    ],
    gtoFrequencies: { x: 25, b33: 55, b75: 15, b125: 5 },
    heroCards: ['As', 'Kh'],
    board: ['Ks', '7d', '2c'],
    scenario: mergedScenario,
  };
  return { ...base, ...overrides, scenario: mergedScenario };
}

test('Law 1: 100% Pre-Serve Q&A Validation Fortress, PreflopCharts & chartHandMix parity', async () => {
  const { validateQuestionBeforePublicServe } = await import('../src/lib/training/questionContract.mjs');
  const { getHandAction } = await import('../src/lib/sandbox/PreflopCharts.js');
  const { chartHandMix } = await import('../src/lib/training/chartHandMix.mjs');

  // Baseline valid question passes cleanly
  const validRes = validateQuestionBeforePublicServe(makeValidFlopQuestion());
  assert.equal(validRes.valid, true, `Baseline valid flop question must pass: ${validRes.issues.join(' | ')}`);

  // Class 1: Duplicate hero/board cards
  const dupHeroBoard = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    heroCards: ['Ks', 'Ah'],
    board: ['Ks', '7d', '2c'],
    scenario: { heroHand: 'KsAh', board: 'Ks 7d 2c' },
  }));
  assert.equal(dupHeroBoard.valid, false, 'Duplicate hero/board card must be rejected');

  // Class 2: Case and Unicode suit duplicates
  const dupHeroCaseUnicode = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    heroCards: ['A\u2660', 'as'],
    scenario: { heroHand: 'AsAs' },
  }));
  assert.equal(dupHeroCaseUnicode.valid, false, 'Case/Unicode duplicate inside heroCards must be rejected');

  const dupCrossUnicode = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    heroCards: ['ks', 'Ah'],
    board: ['K\u2660', '7d', '2c'],
    scenario: { heroHand: 'KsAh', board: 'Ks 7d 2c' },
  }));
  assert.equal(dupCrossUnicode.valid, false, 'Case/Unicode collision between hero and board must be rejected');

  // Class 3: Wrong street board length
  const flopFourCards = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    board: ['Ks', '7d', '2c', 'Jh'],
    scenario: { street: 'flop', board: 'Ks 7d 2c Jh' },
  }));
  assert.equal(flopFourCards.valid, false, 'Flop with 4 board cards must be rejected');

  const turnThreeCards = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    board: ['Ks', '7d', '2c'],
    scenario: { street: 'turn', board: 'Ks 7d 2c' },
  }));
  assert.equal(turnThreeCards.valid, false, 'Turn with 3 board cards must be rejected');

  const preflopWithBoard = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    board: ['Ks', '7d', '2c'],
    scenario: { street: 'preflop', board: 'Ks 7d 2c' },
  }));
  assert.equal(preflopWithBoard.valid, false, 'Preflop with board cards must be rejected');

  // Class 4: correctAnswer != gtoFrequencies argmax
  const argmaxMismatch = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    gtoFrequencies: { x: 20, b33: 65, b75: 10, b125: 5 },
    correctAnswer: 'x',
  }));
  assert.equal(argmaxMismatch.valid, false, 'correctAnswer disagreeing with gtoFrequencies argmax must be rejected');

  // Class 5: Illegal check facing bet / fold with free check
  const checkFacingBet = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    question: 'Hero holds As Kh on the BTN facing a BB bet of 4 BB on Ks 7d 2c flop. What is the optimal action?',
    correctAnswer: 'c',
    options: [
      { id: 'f', text: 'Fold' },
      { id: 'x', text: 'Check' },
      { id: 'c', text: 'Call 4 BB' },
      { id: 'r', text: 'Raise to 12 BB' },
    ],
    gtoFrequencies: { f: 5, x: 10, c: 65, r: 20 },
    scenario: { facingBet: 4 },
  }));
  assert.equal(checkFacingBet.valid, false, 'Check option while facing a bet must be rejected');

  const foldFreeCheck = validateQuestionBeforePublicServe({
    id: 'wave16-free-check-fold',
    gameId: 'cash-001',
    question: 'Hero holds 7s 2d in the BB after SB limps and faces no raise. What is the optimal action?',
    explanation: 'Checking is free in the Big Blind when facing no raise.',
    correctAnswer: 'f',
    options: [
      { id: 'f', text: 'Fold' },
      { id: 'x', text: 'Check' },
      { id: 'r3', text: 'Raise to 3 BB' },
      { id: 'r5', text: 'Raise to 5 BB' },
    ],
    gtoFrequencies: { f: 60, x: 30, r3: 10, r5: 0 },
    heroCards: ['7s', '2d'],
    board: [],
    scenario: {
      street: 'preflop',
      heroPosition: 'BB',
      villainPosition: 'SB',
      heroHand: '7s2d',
      board: '',
      pot: 2,
      stackDepth: 100,
      facingBet: 0,
    },
  });
  assert.equal(foldFreeCheck.valid, false, 'Recommending Fold with free check available must be rejected');

  // Class 6: NaN / out-of-range / sum-drifted frequencies
  const nanFreq = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    gtoFrequencies: { x: Number.NaN, b33: 100, b75: 0, b125: 0 },
  }));
  assert.equal(nanFreq.valid, false, 'NaN frequency must be rejected');

  const outOfRangeFreq = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    gtoFrequencies: { x: -5, b33: 105, b75: 0, b125: 0 },
  }));
  assert.equal(outOfRangeFreq.valid, false, 'Out-of-range frequency must be rejected');

  const sumDriftedFreq = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    gtoFrequencies: { x: 10, b33: 50, b75: 5, b125: 5 },
  }));
  assert.equal(sumDriftedFreq.valid, false, 'Sum-drifted gtoFrequencies (70 != 100) must be rejected');

  // Class 7: Blank / [object Object] prompt or missing explanation
  const corruptPrompt = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    question: '[object Object]',
  }));
  assert.equal(corruptPrompt.valid, false, '[object Object] prompt must be rejected');

  const blankPrompt = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    question: '   ',
  }));
  assert.equal(blankPrompt.valid, false, 'Blank prompt must be rejected');

  const noExplanationQ = makeValidFlopQuestion();
  delete noExplanationQ.explanation;
  const missingExpl = validateQuestionBeforePublicServe(noExplanationQ);
  assert.equal(missingExpl.valid, false, 'Missing explanation must be rejected before public serve');

  // Class 8: Top-level vs scenario contradiction
  const boardContradiction = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    board: ['Ks', '7d', '2c'],
    scenario: { board: 'Qh 8d 3c' },
  }));
  assert.equal(boardContradiction.valid, false, 'Top-level board contradicting scenario.board must be rejected');

  const handContradiction = validateQuestionBeforePublicServe(makeValidFlopQuestion({
    heroCards: ['As', 'Kh'],
    scenario: { heroHand: 'QdQc' },
  }));
  assert.equal(handContradiction.valid, false, 'Top-level heroCards contradicting scenario.heroHand must be rejected');

  // PreflopCharts sanity invariants
  assert.deepEqual(getHandAction('AA', 'HJ', 'rfi'), { action: 'raise', inRange: true }, 'AA on HJ must raise');
  assert.deepEqual(getHandAction('55', 'MP', 'rfi'), { action: 'raise', inRange: true }, '55 on MP must raise');
  assert.deepEqual(getHandAction('K2s', 'SB', 'rfi'), { action: 'raise', inRange: true }, 'K2s on SB must raise');

  // chartHandMix shove key parity
  assert.deepEqual(
    chartHandMix({ shove: 0.75, fold: 0.25 }, false),
    chartHandMix({ push: 0.75, fold: 0.25 }, false),
    'chartHandMix must treat shove and push identically',
  );
  assert.deepEqual(
    chartHandMix({ shove: 1 }, false),
    { play: 1, fold: 0 },
    'chartHandMix single-sided shove=1 must resolve to play=1, fold=0',
  );
});

test('Law 2: Wave 16 Core Engine & Math Laws + curriculumLite parity', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');
  const lite = await import('../src/lib/training/curriculumLite.mjs');
  const w13 = await import('../src/lib/training/wave13Engines.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');

  // 2a. computeRangeAdvantageAndEQR
  const ipMetrics = core.computeRangeAdvantageAndEQR({
    oopEquityPct: 42,
    ipEquityPct: 58,
    oopNutSharePct: 35,
    ipNutSharePct: 65,
    heroPosition: 'BTN',
    street: 'flop',
    isInPosition: true,
  });
  const oopMetrics = core.computeRangeAdvantageAndEQR({
    oopEquityPct: 42,
    ipEquityPct: 58,
    oopNutSharePct: 35,
    ipNutSharePct: 65,
    heroPosition: 'BB',
    street: 'flop',
    isInPosition: false,
  });
  assert.equal(ipMetrics.rangeAdvantageLeader, 'IP');
  assert.equal(ipMetrics.nutAdvantageLeader, 'IP');
  assert.ok(Number.isFinite(ipMetrics.heroEqrPct) && Number.isFinite(oopMetrics.heroEqrPct));
  assert.ok(ipMetrics.heroEqrPct > oopMetrics.heroEqrPct, 'IP with range & nut lead must realize higher EQR than OOP');
  assert.doesNotMatch(ipMetrics.summary, /[\u2014\u2013]/, 'Range advantage summary must contain zero em/en dashes');

  // 2b. parseLivePokerNaturalLanguage
  const parsed = core.parseLivePokerNaturalLanguage(
    'Live 2/5 100bb effective. BTN opens 2.5bb, hero in SB 3-bets As Ks to 10bb, BTN calls. Flop Qs 7s 2d, hero c-bets 6bb.',
  );
  assert.equal(parsed.ok, true, 'Valid live NL hand description must parse cleanly');
  assert.equal(parsed.street, 'flop');
  assert.equal(parsed.board.length, 3);
  assert.match(String(parsed.spotLabHref || ''), /^\/hub\/training\/spot-lab\?/);
  assert.match(String(parsed.arenaHref || ''), /^\/hub\/training\/arena\//);

  // 2c. buildSpoilerFreeDailyShareText (zero em dashes, zero en dashes, zero emojis)
  const sharePerfect = core.buildSpoilerFreeDailyShareText({
    dailyId: '2026-12-11',
    streak: 14,
    isCorrect: true,
    evLossBb: 0,
    accuracyPct: 100,
  });
  assert.ok(typeof sharePerfect === 'string' && sharePerfect.length > 20);
  assert.doesNotMatch(sharePerfect, /[\u2014\u2013]/, 'Daily share text must contain zero em/en dashes');
  assert.doesNotMatch(sharePerfect, /\p{Extended_Pictographic}/u, 'Daily share text must contain zero emojis');
  assert.match(sharePerfect, /\[PERFECT\]/);

  // 2d. buildExploitArchetypeDelta
  for (const archetypeId of ['live_1_2_station', 'overfolding_nit', 'underbluffing_river_reg', 'hyper_lag_3bettor']) {
    const delta = core.buildExploitArchetypeDelta({
      archetypeId,
      gtoFrequencies: { Check: 35, 'Bet 50%': 45, Call: 15, Fold: 5 },
      street: 'river',
      heroAction: 'Bet 50%',
    });
    assert.equal(delta.archetype.id, archetypeId);
    assert.ok(Number.isFinite(delta.gtoFreqPct) && Number.isFinite(delta.exploitFreqPct));
    assert.ok(Number.isFinite(delta.estimatedEvGainBb) && delta.estimatedEvGainBb >= 0);
    assert.ok(typeof delta.coachingNote === 'string' && delta.coachingNote.length > 10);
    assert.doesNotMatch(delta.coachingNote, /[\u2014\u2013]/);
  }

  // 2e. computeSolverCoverageGaps
  const gaps = core.computeSolverCoverageGaps([
    { gameType: 'cash_6max', stackDepth: 100, street: 'flop', count: 500 },
    { gameType: 'cash_6max', stackDepth: 40, street: 'river', count: 12 },
    { gameType: 'mtt_9max', stackDepth: 25, street: 'turn', count: 40 },
  ]);
  assert.equal(gaps.totalSpots, 552);
  assert.equal(gaps.sparseBuckets[0].count, 12, 'Lowest-count bucket must appear first in sparseBuckets');
  assert.ok(gaps.sparseBuckets[0].deficit > 0);

  // 2f. extractPokerGlossaryTerms
  const terms = core.extractPokerGlossaryTerms('Check your SPR and ICM pressure before firing a river C-Bet for EV.');
  assert.ok(Array.isArray(terms) && terms.length >= 2, 'Glossary extractor must recognize canonical poker terms');
  for (const entry of terms) {
    assert.ok(entry.term && entry.slug && (entry.shortDef || entry.definition));
  }

  // 2g. normalizeUserPreferences
  const normPrefs = core.normalizeUserPreferences({
    textScale: 9.9,
    feltTheme: 'invalid_theme',
    displayMode: 'bogus',
    audioCoaching: true,
    reducedMotion: true,
    handedness: 'LEFT',
    untimedMode: false,
    decisionTimerSeconds: 250,
    customHotkeys: { fold: 'F', nextHand: 'Enter' },
  });
  assert.equal(normPrefs.textScale, 1.35, 'textScale must clamp to max 1.35');
  assert.equal(normPrefs.feltTheme, 'obsidian', 'Invalid feltTheme must fall back to obsidian');
  assert.equal(normPrefs.displayMode, 'bb', 'Invalid displayMode must fall back to bb');
  assert.equal(normPrefs.audioCoaching, true);
  assert.equal(normPrefs.reducedMotion, true);
  assert.equal(normPrefs.handedness, 'left');
  assert.equal(normPrefs.untimedMode, false);
  assert.equal(normPrefs.decisionTimerSeconds, 120, 'decisionTimerSeconds must clamp to max 120');
  assert.equal(normPrefs.customHotkeys.fold, 'F');
  const untimedPrefs = core.normalizeUserPreferences({ untimedMode: true, decisionTimerSeconds: 45, handedness: 'invalid' });
  assert.equal(untimedPrefs.untimedMode, true);
  assert.equal(untimedPrefs.decisionTimerSeconds, 0, 'untimedMode must force decisionTimerSeconds to 0');
  assert.equal(untimedPrefs.handedness, 'right', 'Invalid handedness must fall back to right');
  const defaultPrefs = core.normalizeUserPreferences();
  assert.equal(defaultPrefs.reducedMotion, false);
  assert.equal(defaultPrefs.handedness, 'right');
  assert.equal(defaultPrefs.untimedMode, false);
  assert.equal(defaultPrefs.decisionTimerSeconds, 30);

  // 2g-2. scoreStarterDiagnostic (zero fabricated scores) & lobby truthClassification filter
  const { filterAndSortTrainingGames } = await import('../src/lib/training/trainingLobbyFilter.mjs');
  const starterLow = core.scoreStarterDiagnostic([
    { category: 'preflop', isCorrect: false },
    { category: 'pot_odds', isCorrect: false },
    { category: 'flop', isCorrect: true },
  ]);
  assert.equal(starterLow.completedCount, 3);
  assert.equal(starterLow.accuracyPct, 33);
  assert.equal(starterLow.recommendedDifficulty, 'simple');
  assert.deepEqual(starterLow.recommendedGames.slice(0, 2), ['cash-001', 'adv-006']);
  assert.match(starterLow.caveat, /3 of 5/);

  const starterHigh = core.scoreStarterDiagnostic([
    { category: 'preflop', isCorrect: true },
    { category: 'flop', isCorrect: true },
    { category: 'turn_river', isCorrect: true },
    { category: 'pot_odds', isCorrect: true },
    { category: 'mental_game', isCorrect: false },
  ]);
  assert.equal(starterHigh.accuracyPct, 80);
  assert.equal(starterHigh.recommendedDifficulty, 'exact');
  assert.equal(starterHigh.recommendedGames[0], 'psy-001');

  const solverOnly = filterAndSortTrainingGames(TRAINING_LIBRARY, { truthClassification: 'SOLVER_VERIFIED' });
  assert.equal(solverOnly.length, 4);
  const compOnly = filterAndSortTrainingGames(TRAINING_LIBRARY, { truthClassification: 'SOLVER_COMPARISON' });
  assert.equal(compOnly.length, 1);
  const conceptOnly = filterAndSortTrainingGames(TRAINING_LIBRARY, { truthClassification: 'EDUCATIONAL_CONCEPT' });
  assert.equal(conceptOnly.length, 20);
  const mathOnly = filterAndSortTrainingGames(TRAINING_LIBRARY, { truthClassification: 'MATHEMATICALLY_EXACT' });
  assert.equal(mathOnly.length, 82);

  // 2g-3. Daily study goal contract & PII-free coach share CSV export
  const goalLight = core.evaluateDailyStudyGoal({ handsToday: 6, goalTier: 'light', currentStreak: 4, streakFreezeAvailable: false });
  assert.equal(goalLight.targetHands, 10);
  assert.equal(goalLight.remainingHands, 4);
  assert.equal(goalLight.progressPct, 60);
  assert.equal(goalLight.goalMet, false);
  const goalGrinder = core.evaluateDailyStudyGoal({ handsToday: 55, goalTier: 'grinder', currentStreak: 9, streakFreezeAvailable: true });
  assert.equal(goalGrinder.targetHands, 50);
  assert.equal(goalGrinder.remainingHands, 0);
  assert.equal(goalGrinder.progressPct, 100);
  assert.equal(goalGrinder.goalMet, true);

  const coachCsv = core.buildCoachShareReportCsv({
    windowDays: 7,
    decisionsInWindow: 14,
    accuracyPct: 71,
    sm2DueTotal: 3,
    calibration: { sampleCount: 5, avgBrierScore: 0.14, overconfidentMissCount: 1, wellCalibratedCount: 4 },
    topLeaks: [{ gameId: '=cash-002', position: 'BTN', street: 'flop', missCount: 3, avgEvLossBb: 0.45 }],
  });
  assert.match(coachCsv, /^section,metric,value,detail\n/);
  assert.match(coachCsv, /'=cash-002 \(BTN flop\)/, 'Coach CSV export must neutralize spreadsheet formula prefixes');
  assert.match(coachCsv, /Avg Measured EV Loss: 0\.45 BB/);

  // UI wiring verification for Content Basis filter, Weekly Digest, and Admin Confusion Flags
  const filterSheetSrc = readText('src/components/training/lobby/TrainingFiltersSheet.jsx');
  assert.match(filterSheetSrc, /truthClassification/);
  assert.match(filterSheetSrc, /Content Basis/);
  const dashSrc = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashSrc, /data-training-weekly-digest="true"/);
  assert.match(dashSrc, /data-training-admin-confusion="true"/);
  assert.match(dashSrc, /buildCoachShareReportCsv/);
  assert.match(dashSrc, /evaluateDailyStudyGoal/);

  // 2h. buildForensicSpotReportBundle (PII/token sanitization)
  const bundle = core.buildForensicSpotReportBundle({
    question: makeValidFlopQuestion(),
    attemptId: 'att-123',
    snapshotKey: 'snap-456',
    commitSha: 'abcdef1234567890',
    viewport: { width: 375, height: 812, dpr: 2 },
    trainerConfig: { difficulty: 'hard', accessToken: 'secret-jwt-value', authorization: 'Bearer supersecret' },
    actionTimeline: [{ street: 'flop', action: 'b33' }],
  });
  assert.equal(bundle.schemaVersion, 'wave16.forensic.v1');
  assert.equal(bundle.attemptId, 'att-123');
  assert.equal(bundle.viewport.width, 375);
  assert.doesNotMatch(JSON.stringify(bundle), /secret-jwt-value|supersecret/, 'Forensic bundle must strip sensitive auth fields');

  // 2i. curriculumLite.mjs parity with wave13Engines.mjs & canonical TRAINING_LIBRARY IDs
  const validGameIds = new Set(TRAINING_LIBRARY.map((g) => g.id));
  const emptyLite = lite.buildAdaptiveStudyCurriculum({ leaks: [], sm2Queue: [], recentSessions: [] });
  const emptyW13 = w13.buildAdaptiveStudyCurriculum({ leaks: [], sm2Queue: [], recentSessions: [] });
  assert.deepEqual(
    (emptyLite.blocks || []).map((b) => b.gameId),
    (emptyW13.blocks || []).map((b) => b.gameId),
    'curriculumLite empty curriculum must match wave13Engines parity',
  );

  const leakInput = {
    leaks: [
      { title: 'River Bluff-Catching Leak', street: 'river', accuracyPct: 48, evLossBb: 0.72 },
      { title: 'Turn Barrel Defense', street: 'turn', accuracyPct: 55, evLossBb: 0.44 },
    ],
    sm2Queue: [{ spotId: 's1' }, { spotId: 's2' }],
    recentSessions: [{ gameId: 'cash-002', accuracyPct: 64 }],
    targetMinutes: 20,
  };
  const leakLite = lite.buildAdaptiveStudyCurriculum(leakInput);
  const leakW13 = w13.buildAdaptiveStudyCurriculum(leakInput);
  assert.deepEqual(
    (leakLite.blocks || []).map((b) => b.gameId),
    (leakW13.blocks || []).map((b) => b.gameId),
    'curriculumLite leak curriculum must match wave13Engines parity',
  );
  for (const block of [...(emptyLite.blocks || []), ...(leakLite.blocks || [])]) {
    assert.ok(validGameIds.has(block.gameId), `curriculumLite emitted non-canonical gameId: ${block.gameId}`);
  }
});

test('Law 3: Wave 16 API Security, ETag/304, Cache, OG Cards & Schema Laws', () => {
  const wave16ApiRoutes = [
    'pages/api/training/preferences.js',
    'pages/api/training/range-library.js',
    'pages/api/training/coach-assignments.js',
    'pages/api/training/ops-funnel.js',
    'pages/api/training/health.js',
    'pages/api/training/browse-solutions.js',
    'pages/api/training/batch-preload.js',
    'pages/api/og/training-daily-card.js',
    'pages/api/og/training-diagnostic-card.js',
  ];

  const authRoutes = new Set([
    'pages/api/training/preferences.js',
    'pages/api/training/range-library.js',
    'pages/api/training/coach-assignments.js',
    'pages/api/training/ops-funnel.js',
  ]);

  for (const rel of wave16ApiRoutes) {
    assert.ok(fs.existsSync(absPath(rel)), `Missing Wave 16 API route: ${rel}`);
    const src = readText(rel);

    assert.doesNotMatch(
      src,
      /\.auth\.getUser\(/,
      `${rel} must use getServerUserWithFallback instead of raw supabase.auth.getUser()`,
    );
    assert.doesNotMatch(
      src,
      /\.single\(\)/,
      `${rel} must never use .single() (use .maybeSingle())`,
    );
    assert.doesNotMatch(
      src,
      /\.select\(\s*['"]\*['"]\s*\)/,
      `${rel} must never use .select('*') (specify explicit columns)`,
    );
    assert.doesNotMatch(
      src,
      /import\(\s*['"][^'"]*trainingApiUtils/,
      `${rel} must never dynamically import trainingApiUtils (breaks webpack server chunking)`,
    );
    assert.match(src, /withTiming\(\s*res\s*\)/, `${rel} must call withTiming(res)`);
    assert.match(src, /applyRateLimit\(/, `${rel} must enforce applyRateLimit`);

    if (/\.status\(\s*405\s*\)/.test(src)) {
      assert.match(
        src,
        /setHeader\(\s*['"]Allow['"]/,
        `${rel} returns 405 and must set RFC 9110 Allow header`,
      );
    }

    if (authRoutes.has(rel)) {
      assert.match(src, /getServerUserWithFallback/, `${rel} must authenticate with getServerUserWithFallback`);
      assert.match(src, /private,\s*no-store/i, `${rel} must set Cache-Control: private, no-store`);
      assert.match(src, /Vary['"]\s*,\s*['"]Authorization['"]/i, `${rel} must set Vary: Authorization`);
    }
  }

  // browse-solutions.js ETag + 304 conditional caching
  const browseSrc = readText('pages/api/training/browse-solutions.js');
  assert.match(browseSrc, /ETag/i, 'browse-solutions.js must emit ETag header');
  assert.match(browseSrc, /304/, 'browse-solutions.js must support 304 Not Modified responses');

  // health.js solver coverage gap telemetry
  const healthSrc = readText('pages/api/training/health.js');
  assert.match(healthSrc, /coverageGaps/, 'health.js must expose coverageGaps telemetry');

  // OG SVG card endpoints
  for (const ogRel of ['pages/api/og/training-daily-card.js', 'pages/api/og/training-diagnostic-card.js']) {
    const ogSrc = readText(ogRel);
    assert.match(ogSrc, /image\/svg\+xml/, `${ogRel} must serve Content-Type image/svg+xml`);
    assert.match(ogSrc, /<svg/, `${ogRel} must render SVG markup`);
  }
});

test('Law 4: Wave 16 Arena Perf, Glossary, EQR, Exploit & Forensic Report Laws', () => {
  const udt = readText('src/components/training/games/UniversalDynamicTable.jsx');
  const report = readText('src/components/training/TrainingQuestionReport.jsx');

  // Lazy-loading heavy Arena overlays via next/dynamic
  assert.match(udt, /const\s+RangeGrid\s*=\s*dynamic\(/, 'UniversalDynamicTable must lazy-load RangeGrid via dynamic(');
  assert.match(udt, /const\s+AnsweredChartRange\s*=\s*dynamic\(/, 'UniversalDynamicTable must lazy-load AnsweredChartRange via dynamic(');
  assert.match(udt, /const\s+TrainingQuestionReport\s*=\s*dynamic\(/, 'UniversalDynamicTable must lazy-load TrainingQuestionReport via dynamic(');

  // Wave 16 Arena component wiring
  assert.match(udt, /ArenaGlossaryText/, 'UniversalDynamicTable must wire ArenaGlossaryText');
  assert.match(udt, /ArenaRangeAdvantageBar/, 'UniversalDynamicTable must wire ArenaRangeAdvantageBar');
  assert.match(udt, /ArenaPvpLiveHud/, 'UniversalDynamicTable must wire ArenaPvpLiveHud');

  // Wave 16 Arena accessibility, voice & exploit markers (toggles extracted to ArenaUtilityToolbar)
  const toolbar = readText('src/components/training/games/ArenaUtilityToolbar.jsx');
  assert.match(udt, /ArenaUtilityToolbar/, 'UniversalDynamicTable must wire ArenaUtilityToolbar');
  assert.match(toolbar, /data-arena-text-scale-toggle/, 'ArenaUtilityToolbar must render data-arena-text-scale-toggle');
  assert.match(toolbar, /data-arena-voice-toggle/, 'ArenaUtilityToolbar must render data-arena-voice-toggle');
  assert.match(udt, /data-arena-exploit-banner/, 'UniversalDynamicTable must render data-arena-exploit-banner');

  // Forensic report bundle wiring
  assert.match(report, /buildForensicSpotReportBundle/, 'TrainingQuestionReport must wire buildForensicSpotReportBundle');
});

test('Law 5: Wave 16 Training Hub & Flagship Pages Wiring Laws', () => {
  const hubSrc = readText('pages/hub/training.js');
  assert.match(hubSrc, /curriculumLite\.mjs/, 'pages/hub/training.js must import lightweight curriculumLite.mjs');
  assert.doesNotMatch(
    hubSrc,
    /import\s+[^;]*from\s+['"][^'"]*wave13Engines\.mjs['"]/,
    'pages/hub/training.js must not statically import heavy wave13Engines.mjs',
  );
  assert.match(hubSrc, /data-training-daily-warmup/, 'pages/hub/training.js must render data-training-daily-warmup');

  const pageMarkerChecks = [
    ['pages/hub/training/spot-lab.js', [/data-runout-texture-filters/, /data-spot-lab-eqr-strip/]],
    ['pages/hub/training/diagnostic.js', [/data-diagnostic-pos-street-heatmap/, /data-diagnostic-share-card/]],
    ['pages/hub/training/daily-challenge.js', [/data-daily-spoiler-free-share/, /data-earned-streak-shield/]],
    ['pages/hub/training/range-builder.js', [/data-personal-range-library/]],
    ['pages/hub/training/hand-history-upload.js', [/data-live-nl-spot-entry/]],
    ['pages/hub/training/pvp-lobby.js', [/data-pvp-anti-stall-clock/, /data-pvp-auto-match/, /data-pvp-postmatch-replay/]],
    ['pages/hub/training/study-group.js', [/coach-assignments/]],
    ['pages/hub/training/custom-solve.js', [/data-duplicate-spot-hint/, /data-custom-solve-realtime/]],
    ['pages/hub/training/gto-preloader.js', [/data-offline-autosync-banner/, /data-offline-daily-warmup/, /data-offline-storage-meter/]],
    ['pages/hub/training/session-dashboard.js', [/ops-funnel/]],
  ];

  for (const [rel, patterns] of pageMarkerChecks) {
    assert.ok(fs.existsSync(absPath(rel)), `Missing Training flagship page: ${rel}`);
    const src = readText(rel);
    for (const pattern of patterns) {
      assert.match(src, pattern, `${rel} must contain Wave 16 contract marker ${pattern}`);
    }
  }
});

test('Law 6: Zero Em/En Dashes, Zero Banned Colors, Live E2E Shell Guard & TS Contracts', () => {
  // Always present (survives .vercelignore)
  assert.ok(fs.existsSync(absPath('src/lib/training/wave16Contracts.d.ts')), 'wave16Contracts.d.ts must exist');
  assert.ok(readText('src/lib/training/wave16Contracts.d.ts').trim().length > 100, 'wave16Contracts.d.ts must define Wave 16 contracts');

  assert.ok(
    fs.existsSync(absPath('scripts/check-training-performance-budget.mjs')),
    'scripts/check-training-performance-budget.mjs must exist',
  );
  const budgetSrc = readText('scripts/check-training-performance-budget.mjs');
  assert.match(budgetSrc, /\/hub\/training['"]:\s*850_000/);
  assert.match(budgetSrc, /\/hub\/training\/arena\/\[gameId\]['"]:\s*950_000/);

  // E2E files are excluded from Vercel upload by .vercelignore; enforce in full repo / CI checkouts.
  const hasFullE2eCheckout = fs.existsSync(absPath('e2e/mobile-budget.spec.ts'));
  if (hasFullE2eCheckout) {
    const pushfoldLive = readText('e2e/training-pushfold-live.spec.ts');
    assert.match(
      pushfoldLive,
      /\/api\/rewards\/daily-login/,
      'e2e/training-pushfold-live.spec.ts must allowlist /api/rewards/daily-login in non-training shell background guard',
    );
    assert.ok(
      fs.existsSync(absPath('e2e/training-wave16-mobile-and-flows.spec.ts')),
      'e2e/training-wave16-mobile-and-flows.spec.ts must exist',
    );
  }

  // scripts/ci/* is excluded from Vercel upload by .vercelignore; enforce in full repo / CI checkouts.
  const hasFullScriptsCi = fs.existsSync(absPath('scripts/ci/check-vercelignore-parity.mjs'));
  if (hasFullScriptsCi) {
    assert.ok(
      fs.existsSync(absPath('scripts/ci/training-post-deploy-canary.mjs')),
      'scripts/ci/training-post-deploy-canary.mjs must exist',
    );
  }

  // Zero em dashes, zero en dashes, and zero banned colors across ALL new Wave 16 files
  const newWave16Files = [
    'src/lib/training/wave16Core.mjs',
    'src/lib/training/curriculumLite.mjs',
    'src/lib/training/wave16Contracts.d.ts',
    'src/components/training/games/ArenaGlossaryText.jsx',
    'src/components/training/games/ArenaRangeAdvantageBar.jsx',
    'src/components/training/games/ArenaPvpLiveHud.jsx',
    'pages/api/training/preferences.js',
    'pages/api/training/range-library.js',
    'pages/api/training/coach-assignments.js',
    'pages/api/training/ops-funnel.js',
    'pages/api/og/training-daily-card.js',
    'pages/api/og/training-diagnostic-card.js',
    'scripts/check-training-performance-budget.mjs',
    ...(hasFullScriptsCi ? ['scripts/ci/training-post-deploy-canary.mjs'] : []),
    ...(hasFullE2eCheckout ? ['e2e/training-wave16-mobile-and-flows.spec.ts'] : []),
  ];

  for (const rel of newWave16Files) {
    assert.ok(fs.existsSync(absPath(rel)), `Expected new Wave 16 file to exist: ${rel}`);
    const src = readText(rel);
    assert.doesNotMatch(src, /\u2014/, `${rel} must contain ZERO em dashes`);
    assert.doesNotMatch(src, /\u2013/, `${rel} must contain ZERO en dashes`);
    assert.doesNotMatch(src, BANNED_COLOR_RE, `${rel} must contain ZERO banned gold/amber/purple/pink hex colors`);
  }
});

// =============================================================================
// LAW 7: Wave O-R Arena Controls, Confidence & Severity Wiring, Methodology,
//        Anki TSV Export, Club Arena Matcher, Ledger Integrity & RTA Gate
// =============================================================================

test('Law 7: Wave O-R engines, UI wiring, ledger integrity audit, and RTA/admin fail-closed contracts', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');
  const wave8 = await import('../src/lib/training/wave8Logic.mjs');

  // 7a. Fatigue/tilt pacing alert
  const steady = [
    { isCorrect: true, decisionMs: 6500 },
    { isCorrect: true, decisionMs: 7000 },
    { isCorrect: false, decisionMs: 6200 },
    { isCorrect: true, decisionMs: 6800 },
    { isCorrect: true, decisionMs: 6400 },
    { isCorrect: false, decisionMs: 5900 },
  ];
  assert.equal(core.evaluateSessionFatigueAlert(steady).shouldAlert, false);

  const tilted = [
    { isCorrect: true, decisionMs: 8000 },
    { isCorrect: true, decisionMs: 7500 },
    { isCorrect: false, decisionMs: 1100 },
    { isCorrect: false, decisionMs: 900 },
    { isCorrect: true, decisionMs: 1200 },
    { isCorrect: false, decisionMs: 1000 },
    { isCorrect: false, decisionMs: 850 },
  ];
  const fatigue = core.evaluateSessionFatigueAlert(tilted);
  assert.equal(fatigue.shouldAlert, true);
  assert.equal(fatigue.severity, 'high');
  assert.equal(fatigue.recentMisses, 4);

  // 7b. Stakes EV translation & pot-odds scratchpad
  assert.ok(core.STAKES_PRESETS.length >= 4);
  assert.equal(core.formatEvLossInStakes(0.45, 0).displayLabel, '-0.45 BB');
  const twoFive = core.formatEvLossInStakes(0.4, 5);
  assert.equal(twoFive.perHandDollars, 2);
  assert.equal(twoFive.per100HandsDollars, 200);

  const halfPot = core.computePotOddsScratchpad({ potSize: 10, betSize: 5 });
  assert.equal(halfPot.ok, true);
  assert.equal(halfPot.breakEvenEquityPct, 25);
  assert.equal(halfPot.mdfPct, 66.7);
  assert.equal(core.computePotOddsScratchpad({ potSize: 0, betSize: 5 }).ok, false);

  // 7c. Formula-safe PII-free Anki TSV & honest Club Arena matcher
  const tsv = core.buildAnkiStudyDeckTsv([
    { gameId: '=cash-002', position: 'BTN', street: 'flop', evLossBb: 0.35, correctConcept: '+Bet 33% Pot' },
  ]);
  assert.match(tsv, /^#separator:tab/m);
  assert.ok(tsv.includes("'=cash-002"));
  assert.ok(!tsv.includes('\u2014'));

  const riverMatch = core.matchClubArenaHandToTrainingGame({ gameType: 'cash', street: 'river', potType: 'srp', effectiveStackBb: 100 });
  assert.equal(riverMatch.gameId, 'cash-012');
  assert.match(riverMatch.caveat, /not a live solver calculation/i);

  // 7d. UI wiring checks
  const arena = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(arena, /data-arena-a11y-reduced-motion="true"/);
  assert.match(arena, /data-arena-a11y-handedness="true"/);
  assert.match(arena, /data-arena-a11y-untimed="true"/);
  assert.match(arena, /data-arena-stakes-ev-toggle="true"/);
  assert.match(arena, /data-arena-pot-odds-scratchpad-toggle="true"/);
  assert.match(arena, /data-arena-confidence-picker="true"/);
  assert.match(arena, /data-training-severity-tier=/);
  assert.match(arena, /!untimedMode && !externalModalOpen/);

  const hook = readText('src/hooks/useGTOTrainer.js');
  assert.match(hook, /confidencePct/);
  assert.match(hook, /serverEvidence:\s*\{/);

  const entry = readText('src/components/training/TrainingGameEntry.jsx');
  assert.match(entry, /\/hub\/training\/glossary\?section=methodology/);

  const glossary = readText('pages/hub/training/glossary.js');
  assert.match(glossary, /data-training-methodology-hero="true"/);
  assert.match(glossary, /data-training-board-texture-explorer="true"/);
  assert.match(glossary, /countLabel\(item\.games,\s*'Game'\)/);

  const dashboard = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashboard, /data-training-export-anki="true"/);
  assert.match(dashboard, /data-training-club-arena-matcher="true"/);
  assert.match(dashboard, /data-admin-health-check="true"/);
  assert.match(dashboard, /\/api\/training\/admin-inventory\?view=health/);

  // 7e. RTA gate & admin-inventory health view fail-closed checks
  const blocked = wave8.evaluateActiveTableRtaGate([
    { table_id: 'tbl-live-1', status: 'active', is_sitting_out: false, left_at: null },
  ]);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.reason, 'ACTIVE_LIVE_TABLE_SEAT');
  assert.equal(wave8.evaluateActiveTableRtaGate([{ table_id: 'tbl-live-1', status: 'active', is_sitting_out: true, left_at: null }]).blocked, false);
  assert.equal(wave8.evaluateActiveTableRtaGate([]).blocked, false);

  const adminSrc = readText('pages/api/training/admin-inventory.js');
  assert.match(adminSrc, /if \(view === 'health'\)/);
  assert.match(adminSrc, /duplicateActiveApprovals/);

  // 7f. Full ledger integrity audit (when full scripts/ci checkout is present)
  const auditScript = absPath('scripts/ci/audit-training-ledger-integrity.mjs');
  if (fs.existsSync(auditScript)) {
    const { execFileSync } = await import('node:child_process');
    const rawOut = execFileSync(process.execPath, [auditScript], { encoding: 'utf8' });
    const audit = JSON.parse(rawOut);
    assert.equal(audit.ok, true, `Ledger integrity audit failed: ${(audit.failures || []).join('; ')}`);
    assert.equal(audit.totalGames, 107);
    assert.equal(audit.playableGames, 107);
    assert.equal(audit.duplicateActiveApprovals, 0);
    assert.equal(audit.invalidFingerprints, 0);
    assert.equal(audit.leakedRevokedSelections, 0);
  }
});

// =============================================================================
// LAW 8: Root-Cause Hardening Guards — Prevents Regression Of All 8 Audited
//        Wiring, Layout, Truth-Labeling, Error-Handling & Cold-Start Fixes
// =============================================================================

test('Law 8: Root-cause hardening prevents regression of reducedMotion, grid span, handedness, methodology scroll, drills truth badge, admin error surface, Anki empty guard, and spot-of-the-day index scan', () => {
  const arena = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(
    arena,
    /const reduceMotion = Boolean\(osReduceMotion \|\| reducedMotion\)/,
    'In-arena reducedMotion toggle must feed into effective reduceMotion',
  );
  assert.match(
    arena,
    /data-arena-handedness=\{handedness\}/,
    'Action grid must reflect handedness layout mirroring',
  );
  for (const attr of ['data-arena-fatigue-banner="true"', 'data-arena-pot-odds-scratchpad="true"', 'data-arena-confidence-picker="true"']) {
    const idx = arena.indexOf(attr);
    assert.ok(idx !== -1, `Expected ${attr} in UniversalDynamicTable.jsx`);
    const slice = arena.slice(idx, idx + 260);
    assert.match(slice, /gridColumn:\s*'1 \/ -1'/, `${attr} must span full action grid width (gridColumn: 1 / -1)`);
  }

  const glossary = readText('pages/hub/training/glossary.js');
  assert.match(
    glossary,
    /router\.query\?\.section !== 'methodology'/,
    'Glossary page must auto-scroll to #methodology when ?section=methodology is passed',
  );
  assert.match(glossary, /scrollIntoView/);

  const drills = readText('pages/hub/training/drills/[gameId].js');
  assert.match(drills, /trainingTruthClassificationForGame/);
  assert.match(drills, /data-drill-truth-code=/);
  assert.match(drills, /data-training-methodology-link="true"/);

  const dashboard = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashboard, /data-admin-health-error="true"/, 'Admin integrity check must surface failures visibly');
  assert.match(dashboard, /setAdminHealthError\(/);
  assert.match(
    dashboard,
    /data-training-export-anki="true"[\s\S]{0,160}disabled=\{!Array\.isArray\(weeklyDigest\?\.topLeaks\)/,
    'Export Anki TSV must disable cleanly when no missed spots exist',
  );

  const sotd = readText('pages/api/training/spot-of-the-day.js');
  assert.match(sotd, /\.eq\('game_type',\s*bucket\.gameType\)/, 'Spot-of-the-day must query indexed leading column game_type');
  assert.match(sotd, /\.eq\('stack_depth',\s*bucket\.stackDepth\)/, 'Spot-of-the-day must query indexed leading column stack_depth');
  assert.doesNotMatch(sotd, /\.like\('scenario_hash',\s*'v31:%'\)/, 'Spot-of-the-day must never regress to unindexed LIKE v31:% sequential scan');
});

// =============================================================================
// LAW 9: Wave T Health Timeout Guard, Position x Street Heatmap, Opt-In
//        Difficulty Promotion, Streak Payload, JSON Backup & 18-Check Canary
// =============================================================================

test('Law 9: Wave T engines, health timeout safeguard, dashboard wiring, and 18-check post-deploy canary', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');

  // 9a. Position x Street leak heatmap
  const map = core.buildPositionStreetLeakHeatmap([
    { gameId: 'cash-012', position: 'BB', street: 'river', missCount: 5, avgEvLossBb: 0.42 },
    { gameId: 'cash-002', position: 'BTN', street: 'flop', missCount: 2, avgEvLossBb: 0.18 },
  ]);
  assert.equal(map.positions.length, 6);
  assert.equal(map.streets.length, 4);
  assert.equal(map.cells.length, 24);
  const bbRiver = map.cells.find((c) => c.position === 'BB' && c.street === 'river');
  assert.equal(bbRiver.severity, 'hot');
  assert.equal(bbRiver.missCount, 5);
  assert.equal(bbRiver.drillGameId, 'cash-012');

  // 9b. Opt-in difficulty promotion prompt
  const noPromo = core.evaluateDifficultyPromotionPrompt({
    recentSessions: [{ accuracy: 90 }, { accuracy: 88 }, { accuracy: 70 }],
    currentDifficulty: 'simple',
  });
  assert.equal(noPromo.shouldPrompt, false);

  const promo = core.evaluateDifficultyPromotionPrompt({
    recentSessions: [{ accuracy: 92 }, { accuracy: 86 }, { accuracy: 89 }],
    currentDifficulty: 'grouped',
  });
  assert.equal(promo.shouldPrompt, true);
  assert.equal(promo.nextDifficulty, 'exact');
  assert.match(promo.headline, /Ready For Exact Sizing/i);

  // 9c. Streak-at-risk payload & JSON backup snapshot & spoiler-free card URL
  const reminder = core.buildStreakAndLeakNotificationPayload({
    dailyStudyGoal: { remainingHands: 5, currentStreak: 4, tierLabel: 'Standard (25 Hands)' },
    sm2DueTotal: 3,
    pushPrefs: { streakAtRisk: true },
  });
  assert.equal(reminder.shouldNotify, true);
  assert.equal(reminder.kind, 'streak_at_risk');

  const muted = core.buildStreakAndLeakNotificationPayload({
    dailyStudyGoal: { remainingHands: 5, currentStreak: 4 },
    sm2DueTotal: 3,
    pushPrefs: { streakAtRisk: false },
  });
  assert.equal(muted.shouldNotify, false);

  const jsonStr = core.buildWeeklyProgressJsonSnapshot({
    weeklyDigest: { windowDays: 7, decisionsInWindow: 40, accuracyPct: 82, topLeaks: [] },
    dailyStudyGoal: { tierId: 'standard', targetHands: 25, handsToday: 20, progressPct: 80, currentStreak: 4 },
    heatmap: map,
  });
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.piiFree, true);
  assert.equal(parsed.decisionsInWindow, 40);
  assert.ok(parsed.hotCells.length >= 2);

  const cardUrl = core.buildSpoilerFreeSpotCardUrl({
    gameId: 'cash-002',
    street: 'flop',
    heroPosition: 'BTN',
    villainPosition: 'BB',
    stackDepth: 80,
    boardCards: ['As', '7d', '2c'],
  });
  assert.match(cardUrl, /^\/api\/og\/training-daily-card\?/);
  assert.match(cardUrl, /spoilerFree=1/);

  // 9d. Health timeout guard + session-dashboard wiring + 18-check canary
  const healthSrc = readText('pages/api/training/health.js');
  assert.match(healthSrc, /HEALTH_QUERY_TIMEOUT_MS/);
  assert.match(healthSrc, /Promise\.race\(/);
  assert.match(healthSrc, /TRAINING_DATABASE_TIMEOUT/);

  const dashSrc = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashSrc, /data-training-pos-street-heatmap="true"/);
  assert.match(dashSrc, /data-training-difficulty-promo="true"/);
  assert.match(dashSrc, /data-training-streak-alert="true"/);
  assert.match(dashSrc, /data-training-export-json="true"/);
  assert.match(dashSrc, /data-training-spoiler-free-card="true"/);

  if (fs.existsSync(absPath('scripts/ci/training-post-deploy-canary.mjs'))) {
    const canarySrc = readText('scripts/ci/training-post-deploy-canary.mjs');
    assert.match(canarySrc, /\/api\/training\/admin-inventory\?view=health/);
    assert.match(canarySrc, /\/hub\/training\/glossary/);
    assert.match(canarySrc, /\/hub\/training\/drills\/cash-002/);
  }
});

test('Law 10: Wave U API Timeout Guards, DB Index Migration, Jarvis Curriculum & 20-Check Canary', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');

  // 10a. API timeout guards on spot-of-the-day & ops-funnel
  const spotSrc = readText('pages/api/training/spot-of-the-day.js');
  assert.match(spotSrc, /SPOT_DB_TIMEOUT_MS/);
  assert.match(spotSrc, /Promise\.race\(/);
  assert.match(spotSrc, /X-Spot-Fallback/);

  const funnelSrc = readText('pages/api/training/ops-funnel.js');
  assert.match(funnelSrc, /OPS_FUNNEL_TIMEOUT_MS/);
  assert.match(funnelSrc, /Promise\.race\(/);
  assert.match(funnelSrc, /TRAINING_FUNNEL_TIMEOUT/);

  // 10b. Deterministic Jarvis 3-step adaptive study curriculum & quick prompts
  const curr = core.buildJarvisStudyCurriculum({
    topLeak: { gameId: 'cash-002', variant: 'nlh', street: 'river', position: 'BB', avgEvLossBb: 0.62 },
    hasVerifiedLeak: true,
    drillHref: '/hub/training/arena/cash-002?street=river',
  });
  assert.equal(curr.basis, 'verified-history');
  assert.equal(curr.steps.length, 3);
  assert.equal(curr.steps[0].href, '/hub/training/glossary?section=methodology');
  assert.match(curr.steps[1].href, /^\/hub\/training\/spot-lab\?street=river&position=BB/);
  assert.equal(curr.steps[2].href, '/hub/training/arena/cash-002?street=river');
  assert.match(curr.steps[2].summary, /0\.62 BB\/hand/);
  assert.equal(curr.quickPrompts.length, 3);
  assert.ok(curr.quickPrompts.every((p) => typeof p.prompt === 'string' && p.prompt.includes('BB')));

  // 10c. Jarvis page wiring
  const jarvisSrc = readText('pages/hub/training/jarvis.js');
  assert.match(jarvisSrc, /buildJarvisStudyCurriculum/);
  assert.match(jarvisSrc, /data-jarvis-study-curriculum="true"/);
  assert.match(jarvisSrc, /data-jarvis-quick-prompts="true"/);

  // 10d. DB index migration (when full repo migrations dir is present)
  if (fs.existsSync(absPath('supabase/migrations'))) {
    const migPath = 'supabase/migrations/20261215203000_training_events_reports_indexes.sql';
    assert.ok(fs.existsSync(absPath(migPath)), `Missing Wave U index migration: ${migPath}`);
    const migSql = readText(migPath);
    assert.match(migSql, /idx_training_events_type_created/);
    assert.match(migSql, /idx_training_question_reports_created/);
  }

  // 10e. 20-check canary coverage
  if (fs.existsSync(absPath('scripts/ci/training-post-deploy-canary.mjs'))) {
    const canarySrc = readText('scripts/ci/training-post-deploy-canary.mjs');
    assert.match(canarySrc, /\/hub\/training\/jarvis/);
    assert.match(canarySrc, /\/hub\/training\/session-dashboard/);
  }
});

test('Law 11: Wave V Timeout Sweep (Admin Inventory & Recommendations), Daily 7-Day Strip & Spot Lab Jarvis Handoff', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');

  // 11a. Timeout safeguards on admin-inventory and recommendations
  const adminSrc = readText('pages/api/training/admin-inventory.js');
  assert.match(adminSrc, /ADMIN_INVENTORY_TIMEOUT_MS/);
  assert.match(adminSrc, /TRAINING_ADMIN_INVENTORY_TIMEOUT/);
  assert.match(adminSrc, /Promise\.race\(/);

  const recSrc = readText('pages/api/training/recommendations.js');
  assert.match(recSrc, /RECOMMENDATIONS_TIMEOUT_MS/);
  assert.match(recSrc, /TRAINING_RECOMMENDATIONS_TIMEOUT/);
  assert.match(recSrc, /Promise\.race\(/);

  // 11b. Deterministic 7-day Daily Challenge consistency strip
  const strip = core.buildDailyConsistencyStrip({
    completedDays: ['2026-12-15', '2026-12-14', { daily_id: '2026-12-11' }],
    todayDateKey: '2026-12-15',
    days: 7,
  });
  assert.equal(strip.days, 7);
  assert.equal(strip.slots.length, 7);
  assert.equal(strip.completedCount, 3);
  assert.equal(strip.consistencyPct, 43);
  assert.equal(strip.slots[6].dateKey, '2026-12-15');
  assert.equal(strip.slots[6].isToday, true);
  assert.equal(strip.slots[6].completed, true);
  assert.equal(strip.slots[0].dateKey, '2026-12-09');
  assert.equal(strip.slots[0].completed, false);

  // 11c. Daily Challenge & Spot Lab Jarvis handoff wiring
  const dailySrc = readText('pages/hub/training/daily-challenge.js');
  assert.match(dailySrc, /buildDailyConsistencyStrip/);
  assert.match(dailySrc, /data-daily-7day-strip="true"/);
  assert.match(dailySrc, /data-daily-ask-jarvis="true"/);

  const spotLabSrc = readText('pages/hub/training/spot-lab.js');
  assert.match(spotLabSrc, /data-spot-lab-ask-jarvis="true"/);
});

test('Law 12: Wave W Forensic Hardening (Spoiler-Free Spot OG Consumer, Jarvis context=spot Handoff, Leaderboard Timeout & 21-Check Canary)', () => {
  // 12a. OG card endpoint must honor spoilerFree=1, spot, street, board, and gameId
  const ogSrc = readText('pages/api/og/training-daily-card.js');
  assert.match(ogSrc, /isSpotCardMode/);
  assert.match(ogSrc, /req\.query\?\.spoilerFree/);
  assert.match(ogSrc, /req\.query\?\.spot/);
  assert.match(ogSrc, /req\.query\?\.board/);
  assert.match(ogSrc, /req\.query\?\.gameId/);
  assert.match(ogSrc, /SMARTER\.POKER GTO STUDY SPOT/);

  // 12b. Jarvis must support first-class context=spot handoff for Daily Challenge & Spot Lab
  const jarvisSrc = readText('pages/hub/training/jarvis.js');
  assert.match(jarvisSrc, /rawContext === 'spot'/);
  assert.match(jarvisSrc, /Daily Challenge Handoff/);
  assert.match(jarvisSrc, /Spot Lab Handoff/);
  assert.match(jarvisSrc, /Back To Daily Challenge/);
  assert.match(jarvisSrc, /Back To Spot Lab/);

  const dailySrc = readText('pages/hub/training/daily-challenge.js');
  assert.match(dailySrc, /context:\s*'spot'/);
  assert.match(dailySrc, /source:\s*'daily-challenge'/);

  const spotLabSrc = readText('pages/hub/training/spot-lab.js');
  assert.match(spotLabSrc, /context=spot&source=spot-lab/);

  // 12c. Leaderboard API timeout safeguard
  const lbSrc = readText('pages/api/training/leaderboard.js');
  assert.match(lbSrc, /LEADERBOARD_TIMEOUT_MS/);
  assert.match(lbSrc, /TRAINING_LEADERBOARD_TIMEOUT/);
  assert.match(lbSrc, /Promise\.race\(/);

  // 12d. 21-check canary includes spoilerFree=1 OG card consumer assertion
  if (fs.existsSync(absPath('scripts/ci/training-post-deploy-canary.mjs'))) {
    const canarySrc = readText('scripts/ci/training-post-deploy-canary.mjs');
    assert.match(canarySrc, /spoilerFree=1/);
    assert.match(canarySrc, /BTN vs BB 80BB/);
  }
});

test('Law 13: Wave X Shared Timeout Helper, 6-API Resilience Sweep, Spot Lab Hand-Class Jump, Canary SLO Budgets & Single-Question Quarantine Proof', async () => {
  const apiUtils = await import('../src/utils/trainingApiUtils.js');

  // 13a. Shared withTrainingQueryTimeout resolves fast & rejects with exact code on timeout
  const fastVal = await apiUtils.withTrainingQueryTimeout(Promise.resolve({ ok: true }), 500, 'TEST_TIMEOUT');
  assert.deepEqual(fastVal, { ok: true });
  await assert.rejects(
    () => apiUtils.withTrainingQueryTimeout(new Promise(() => {}), 25, 'TEST_TIMEOUT_EXACT'),
    (err) => err && err.code === 'TEST_TIMEOUT_EXACT',
  );

  // 13b. All 6 newly hardened API routes wire withTrainingQueryTimeout
  for (const rel of [
    'pages/api/training/preferences.js',
    'pages/api/training/achievements.js',
    'pages/api/training/challenges.js',
    'pages/api/training/ask-matrix.js',
    'pages/api/training/range-library.js',
    'pages/api/training/coach-assignments.js',
  ]) {
    const src = readText(rel);
    assert.match(src, /withTrainingQueryTimeout/, `${rel} must use shared withTrainingQueryTimeout`);
  }

  // 13c. Spot Lab hand-class quick jump wiring
  const spotLabSrc = readText('pages/hub/training/spot-lab.js');
  assert.match(spotLabSrc, /data-spot-lab-hand-search="true"/);

  // 13d. Canary latency SLO budgets
  if (fs.existsSync(absPath('scripts/ci/training-post-deploy-canary.mjs'))) {
    const canarySrc = readText('scripts/ci/training-post-deploy-canary.mjs');
    assert.match(canarySrc, /latencyBudgetMsForCheck/);
    assert.match(canarySrc, /overBudgetCount/);
    assert.match(canarySrc, /--strict-slo/);
  }

  // 13e. Zero-downtime single-question quarantine proof on cloned ledger
  const { APPROVED_TRAINING_QUESTION_REVIEWS } = await import('../src/lib/training/approvedQuestionReviews.mjs');
  const { trainingReviewCandidateIds } = await import('../src/lib/training/questionReviewContract.mjs');
  const cash002Before = trainingReviewCandidateIds(APPROVED_TRAINING_QUESTION_REVIEWS, 'cash-002');
  assert.ok(cash002Before.length >= 30, 'cash-002 must have at least 30 approved questions');
  const victimId = cash002Before[0];
  const victimRecord = APPROVED_TRAINING_QUESTION_REVIEWS.reviews.find(
    (entry) => entry && entry.gameId === 'cash-002' && entry.questionId === victimId && entry.status === 'approved',
  );
  assert.ok(victimRecord && victimRecord.questionFingerprint, 'Must locate approved fingerprint for victim question');
  const clonedWithRevocation = {
    ...APPROVED_TRAINING_QUESTION_REVIEWS,
    reviews: [
      ...APPROVED_TRAINING_QUESTION_REVIEWS.reviews,
      {
        ...victimRecord,
        reviewId: 'synthetic-quarantine-proof',
        status: 'revoked',
        reviewedBy: 'automated-quarantine-law',
        reviewedAt: '2026-12-16T00:00:00Z',
        rationale: 'Synthetic quarantine isolation proof',
      },
    ],
  };
  const cash002After = trainingReviewCandidateIds(clonedWithRevocation, 'cash-002');
  assert.ok(!cash002After.includes(victimId), 'Revoking a single question ID must immediately exclude it');
  assert.equal(cash002After.length, cash002Before.length - 1, 'Parent game must remain playable with all other approved questions intact');
});

test('Law 14: Wave Y Category Skill Index, Personal Hand Notes & Arena Colorblind/Shortcuts Controls', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');

  // 14a. Deterministic Category Skill Ratings
  const ratings = core.buildCategorySkillRatings({
    sessions: [
      { game_id: 'cash-002', accuracy: 88, hands_played: 20, created_at: '2026-12-15T10:00:00Z' },
      { game_id: 'cash-006', accuracy: 84, hands_played: 20, created_at: '2026-12-14T10:00:00Z' },
      { game_id: 'cash-002', accuracy: 72, hands_played: 20, created_at: '2026-12-13T10:00:00Z' },
      { game_id: 'cash-002', accuracy: 70, hands_played: 20, created_at: '2026-12-12T10:00:00Z' },
      { game_id: 'mtt-003', accuracy: 58, hands_played: 15, created_at: '2026-12-15T09:00:00Z' },
    ],
  });
  assert.equal(ratings.categories.length, 4);
  const cash = ratings.categories.find((c) => c.id === 'cash');
  const mtt = ratings.categories.find((c) => c.id === 'mtt');
  const spins = ratings.categories.find((c) => c.id === 'spins');
  assert.equal(cash.sessionsCount, 4);
  assert.equal(cash.trend, 'Improving');
  assert.ok(cash.trainingIndex > 1100);
  assert.equal(mtt.trend, 'Needs Focus');
  assert.equal(spins.trend, 'Calibrating');

  // 14b. Personal Hand Note sanitization
  const noteRec = core.buildPersonalHandNoteRecord({
    gameId: 'cash-002',
    questionId: 'q-123',
    tag: '#overbluff',
    note: 'Over-bluffed dry K72r flop — check back weak Ace-highs.',
  });
  assert.equal(noteRec.tag, '#overbluff');
  assert.doesNotMatch(noteRec.note, /\u2014/);

  // 14c. UI wiring in session-dashboard.js and UniversalDynamicTable.jsx
  const dashSrc = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashSrc, /buildCategorySkillRatings/);
  assert.match(dashSrc, /data-training-category-ratings="true"/);

  const arenaSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(arenaSrc, /data-arena-colorblind-toggle="true"/);
  assert.match(arenaSrc, /data-arena-shortcuts-trigger="true"/);
  assert.match(arenaSrc, /data-arena-colorblind=/);
});

test('Law 15: Wave Z Academy API Timeout Guards & Legacy TrainingGameEntry Shim Integrity', () => {
  // 15a. Core Academy API routes enforce bounded query timeouts and 503 codes
  const academyRoutes = [
    ['pages/api/training/academy/progress.js', 'ACADEMY_PROGRESS_TIMEOUT'],
    ['pages/api/training/academy/assessment.js', 'ACADEMY_ASSESSMENT_TIMEOUT'],
    ['pages/api/training/academy/grade.js', 'ACADEMY_GRADE_TIMEOUT'],
  ];
  for (const [rel, code] of academyRoutes) {
    const src = readText(rel);
    assert.match(src, /withTrainingQueryTimeout/, `${rel} must use withTrainingQueryTimeout`);
    assert.match(src, new RegExp(code), `${rel} must emit ${code}`);
    assert.match(src, /res\.status\(503\)/, `${rel} must return 503 on timeout`);
  }

  // 15b. Every legacy TrainingGameEntry shim under pages/hub/training/ has valid title, gameId, and /hub/training/ gameHref
  const trainingPagesDir = absPath('pages/hub/training');
  const shimFiles = fs
    .readdirSync(trainingPagesDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => path.join('pages/hub/training', f))
    .filter((rel) => readText(rel).includes('TrainingGameEntry'));
  assert.ok(shimFiles.length >= 15, `Expected at least 15 TrainingGameEntry shims, found ${shimFiles.length}`);
  for (const rel of shimFiles) {
    const src = readText(rel);
    assert.match(src, /title="[^"]+"/, `${rel} must declare a non-empty title`);
    assert.match(src, /gameId="[a-z0-9-]+"/, `${rel} must declare a valid gameId`);
    assert.match(src, /gameHref="\/hub\/training\/[^"]+"/, `${rel} must target a valid /hub/training/ href`);
  }
});

test('Law 16: Wave AA Personal Hand Notes UI Wiring & Core Training API Timeout Sweep', async () => {
  // 16a. Account-isolated Personal Hand Notes storage helpers
  const core = await import('../src/lib/training/wave16Core.mjs');
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
  };
  core.savePersonalHandNote('user-a', {
    gameId: 'cash-002',
    questionId: 'q-1',
    tag: '#overbluff',
    note: 'Check back weak Ace-highs on K72r',
  }, mockStorage);
  assert.equal(core.personalHandNotesStorageKey('user-a'), 'sp_training_hand_notes_v1::user-a');
  assert.equal(core.readPersonalHandNotes('user-a', mockStorage).length, 1);
  assert.equal(core.readPersonalHandNotes('user-b', mockStorage).length, 0, 'Notes must stay isolated per userId');
  const afterDelete = core.deletePersonalHandNote('user-a', 'cash-002::q-1', mockStorage);
  assert.equal(afterDelete.length, 0);

  // 16b. Arena composer & Dashboard vault UI wiring
  const arenaSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(arenaSrc, /data-arena-hand-note-composer="true"/);
  assert.match(arenaSrc, /savePersonalHandNote/);

  const dashSrc = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashSrc, /data-training-hand-notes-vault="true"/);
  assert.match(dashSrc, /readPersonalHandNotes/);
  assert.match(dashSrc, /deletePersonalHandNote/);

  // 16c. 6 high-traffic Training APIs enforce withTrainingQueryTimeout + 503 codes
  const guardedApis = [
    ['pages/api/training/get-progress.js', 'TRAINING_PROGRESS_TIMEOUT'],
    ['pages/api/training/leak-review-queue.js', 'TRAINING_LEAK_QUEUE_TIMEOUT'],
    ['pages/api/training/bookmark-solution.js', 'TRAINING_BOOKMARK_TIMEOUT'],
    ['pages/api/training/game-favorites.js', 'TRAINING_FAVORITES_TIMEOUT'],
    ['pages/api/training/coaching-summary.js', 'TRAINING_COACHING_SUMMARY_TIMEOUT'],
    ['pages/api/training/roi-correlation.js', 'TRAINING_ROI_TIMEOUT'],
  ];
  for (const [rel, code] of guardedApis) {
    const src = readText(rel);
    assert.match(src, /withTrainingQueryTimeout/, `${rel} must use withTrainingQueryTimeout`);
    assert.match(src, new RegExp(code), `${rel} must emit ${code}`);
    assert.match(src, /res\.status\(503\)/, `${rel} must return 503 on timeout`);
  }
});

test('Law 17: Wave AB Personal Hand Notes CSV Export, Static Study-Groups Import & 6-API Timeout Sweep', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');

  // 17a. CSV export neutralizes spreadsheet formula injection and escapes quotes
  const csv = core.buildPersonalHandNotesExportCsv([
    {
      savedAt: '2026-12-16T00:00:00Z',
      gameId: 'cash-002',
      questionId: 'q-99',
      tag: '#overbluff',
      note: '=SUM(A1:A2) "quoted" — check back',
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'SavedAt,GameId,QuestionId,Tag,Note');
  assert.match(lines[1], /"'=SUM\(A1:A2\) ""quoted"" - check back"/);
  assert.doesNotMatch(csv, /\u2014/);

  // 17b. Dashboard exports & searches Personal Hand Notes
  const dashSrc = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashSrc, /buildPersonalHandNotesExportCsv/);
  assert.match(dashSrc, /data-training-hand-notes-export="true"/);

  // 17c. study-groups.js no longer dynamically imports trainingApiUtils
  const groupsSrc = readText('pages/api/training/study-groups.js');
  assert.doesNotMatch(groupsSrc, /import\(\s*['"][^'"]*trainingApiUtils/);

  // 17d. 6 more Training APIs enforce withTrainingQueryTimeout + 503 codes
  const guardedApis = [
    ['pages/api/training/tournaments.js', 'TRAINING_TOURNAMENTS_TIMEOUT'],
    ['pages/api/training/pvp-match.js', 'TRAINING_PVP_MATCH_TIMEOUT'],
    ['pages/api/training/study-groups.js', 'TRAINING_STUDY_GROUPS_TIMEOUT'],
    ['pages/api/training/replay-hand-drill.js', 'TRAINING_REPLAY_DRILL_TIMEOUT'],
    ['pages/api/training/tool-records.js', 'TRAINING_TOOL_RECORDS_TIMEOUT'],
    ['pages/api/training/report-question.js', 'TRAINING_REPORT_QUESTION_TIMEOUT'],
  ];
  for (const [rel, code] of guardedApis) {
    const src = readText(rel);
    assert.match(src, /withTrainingQueryTimeout/, `${rel} must use withTrainingQueryTimeout`);
    assert.match(src, new RegExp(code), `${rel} must emit ${code}`);
    assert.match(src, /res\.status\(503\)/, `${rel} must return 503 on timeout`);
  }
});

test('Law 18: Wave AC Forensic Root-Cause Hardening (userId Prop Chain, Draft Reset, Zero Dynamic trainingApiUtils, Chart-Study Cache-Control, 6-API Timeout Sweep)', () => {
  // 18a. Full userId prop chain: GodModeArena -> GameUIRouter -> UniversalDynamicTable
  const godModeSrc = readText('src/components/training/GodModeArena.jsx');
  const gameUiMatches = godModeSrc.match(/<GameUIRouter[\s\S]{0,220}userId=\{userId\}/g) || [];
  assert.ok(gameUiMatches.length >= 2, 'Both GodModeArena <GameUIRouter /> call sites must forward userId={userId}');
  const routerSrc = readText('src/components/training/GameUIRouter.jsx');
  assert.match(routerSrc, /userId\s*=\s*null/, 'GameUIRouter must accept userId prop');
  assert.match(routerSrc, /<UniversalDynamicTable[\s\S]{0,180}userId=\{userId\}/, 'GameUIRouter must forward userId to UniversalDynamicTable');

  // 18b. UniversalDynamicTable resets handNoteDraft & handNoteSavedKey on hand/account transitions
  const arenaSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(
    arenaSrc,
    /setHandNoteDraft\(''\)[\s\S]{0,80}setHandNoteSavedKey\(''\)[\s\S]{0,80}\[question\?\.id,\s*questionNumber,\s*userId\]/,
    'UniversalDynamicTable must reset hand note draft and saved state on question or userId change',
  );

  // 18c. Zero dynamic import(...trainingApiUtils) anywhere in pages/api/training/
  const walkApiJs = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkApiJs(full));
      else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
  };
  const apiFiles = walkApiJs(absPath('pages/api/training'));
  for (const full of apiFiles) {
    const src = fs.readFileSync(full, 'utf8');
    assert.doesNotMatch(
      src,
      /import\(\s*['"][^'"]*trainingApiUtils/,
      `${path.relative(ROOT, full)} must never dynamically import trainingApiUtils`,
    );
  }

  // 18d. chart-study.js sets explicit private no-store + Vary: Authorization
  const chartStudySrc = readText('pages/api/training/chart-study.js');
  assert.match(chartStudySrc, /Cache-Control.*private,\s*no-store/);
  assert.match(chartStudySrc, /Vary.*Authorization/);

  // 18e. 6 more Training APIs enforce withTrainingQueryTimeout
  const waveAcApis = [
    ['pages/api/training/study-groups/[groupId].js', 'TRAINING_STUDY_GROUP_DETAIL_TIMEOUT'],
    ['pages/api/training/study-groups/[groupId]/messages.js', 'TRAINING_STUDY_GROUP_MESSAGES_TIMEOUT'],
    ['pages/api/training/daily-bonus.js', 'TRAINING_DAILY_BONUS_TIMEOUT'],
    ['pages/api/training/diagnostic.js', 'TRAINING_DIAGNOSTIC_TIMEOUT'],
    ['pages/api/training/drill-pack.js', 'TRAINING_DRILL_PACK_TIMEOUT'],
    ['pages/api/training/share.js', 'TRAINING_SHARE_TIMEOUT'],
  ];
  for (const [rel, code] of waveAcApis) {
    const src = readText(rel);
    assert.match(src, /withTrainingQueryTimeout/, `${rel} must use withTrainingQueryTimeout`);
    assert.match(src, new RegExp(code), `${rel} must emit ${code}`);
  }
});

test('Law 19: Wave AD Cross-Device Hand Notes Sync, Live M1/M2 Admin Liveness & 100% Academy API Timeout Coverage', async () => {
  const core = await import('../src/lib/training/wave16Core.mjs');

  // 19a. Conflict-safe mergePersonalHandNotes keeps newest savedAt per id
  const merged = core.mergePersonalHandNotes(
    [
      { id: 'cash-002::q1', gameId: 'cash-002', tag: '#overbluff', note: 'Older local note', savedAt: '2026-12-15T10:00:00Z' },
      { id: 'cash-006::q2', gameId: 'cash-006', tag: '#thin-value', note: 'Local only note', savedAt: '2026-12-15T12:00:00Z' },
    ],
    [
      { id: 'cash-002::q1', gameId: 'cash-002', tag: '#overbluff', note: 'Newer cloud note', savedAt: '2026-12-16T01:00:00Z' },
      { id: 'mtt-003::q3', gameId: 'mtt-003', tag: '#icm-fold', note: 'Cloud only note', savedAt: '2026-12-15T11:00:00Z' },
    ],
  );
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, 'cash-002::q1');
  assert.equal(merged[0].note, 'Newer cloud note');

  // 19b. Arena & Dashboard wire cross-device tool-records sync for personal-hand-notes
  const arenaSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(arenaSrc, /tool_id:\s*'personal-hand-notes'/);
  const dashSrc = readText('pages/hub/training/session-dashboard.js');
  assert.match(dashSrc, /toolId=personal-hand-notes/);
  assert.match(dashSrc, /mergePersonalHandNotes/);

  // 19c. Admin Inventory view=health exposes live M1/M2 solver_worker_liveness
  const adminSrc = readText('pages/api/training/admin-inventory.js');
  assert.match(adminSrc, /solver_worker_liveness/);
  assert.match(adminSrc, /isIdleOver24h/);
  assert.match(adminSrc, /solverLiveness/);

  // 19d. 100% of DB-backed Academy API routes under pages/api/training/academy/ enforce withTrainingQueryTimeout
  const academyDir = absPath('pages/api/training/academy');
  const academyFiles = fs.readdirSync(academyDir).filter((f) => f.endsWith('.js'));
  assert.ok(academyFiles.length >= 10, `Expected at least 10 Academy APIs, found ${academyFiles.length}`);
  for (const file of academyFiles) {
    const rel = path.join('pages/api/training/academy', file);
    const src = readText(rel);
    if (src.includes('.from(')) {
      assert.match(src, /withTrainingQueryTimeout/, `${rel} must use withTrainingQueryTimeout`);
    }
  }
});

test('Law 20: Wave AE 100% Directory-Wide Training & Academy API Timeout Coverage + Arena EV Sparkline & A11y Announcer', () => {
  // 20a. Every DB-backed route under pages/api/training/ (excluding HMAC solver-worker ingest) enforces a bounded timeout guard
  const walkApiJs = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkApiJs(full));
      else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
  };
  const TIMEOUT_GUARD_RE = /withTrainingQueryTimeout|runTrainingPersistenceQuery|Promise\.race|withAdminTimeout/;
  const apiFiles = walkApiJs(absPath('pages/api/training'));
  assert.ok(apiFiles.length >= 45, `Expected at least 45 Training API routes, found ${apiFiles.length}`);
  const unguarded = [];
  for (const full of apiFiles) {
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (rel === 'pages/api/training/solver-worker.js') continue;
    const src = fs.readFileSync(full, 'utf8');
    if (src.includes('.from(') && !TIMEOUT_GUARD_RE.test(src)) {
      unguarded.push(rel);
    }
  }
  assert.deepEqual(unguarded, [], `Unguarded Training DB API routes found: ${unguarded.join(', ')}`);

  // 20b. Arena 10-Hand EV-Loss Momentum Sparkline & ARIA live-region move announcer
  const arenaSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(arenaSrc, /data-arena-ev-sparkline="true"/);
  assert.match(arenaSrc, /data-arena-a11y-announcer="true"/);
  assert.match(arenaSrc, /aria-live="polite"/);
});
