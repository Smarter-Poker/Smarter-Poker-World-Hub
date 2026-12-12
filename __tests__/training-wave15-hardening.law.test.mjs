/**
 * WAVE 15 PERMANENT HARDENING LAWS
 * -----------------------------------------------------------------------------
 * Locks down every root-cause bug, security gap, anti-cheat bypass, math/parity
 * divergence, cross-user storage leak, broken query handoff, signed-out 401,
 * modal z-index/keyboard collision, and UI craft defect fixed in Wave 15 so
 * none of them can ever regress again.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkFiles(relDir, extSet) {
  const out = [];
  const stack = [path.join(ROOT, relDir)];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (extSet.has(path.extname(entry.name))) {
        out.push(path.relative(ROOT, full));
      }
    }
  }
  return out.sort();
}

test('1. API HARDENING LAWS: withTiming Server-Timing, sanitizeIdentifier colon preservation, zero SQL error leaks, zero raw auth.getUser, Allow on 405, and CDN Vary hygiene', async () => {
  const { sanitizeIdentifier, withTiming } = await import('../src/utils/trainingApiUtils.js');
  assert.equal(
    sanitizeIdentifier('v31:training-wave8:btn-vs-bb:Ks9d4c'),
    'v31:training-wave8:btn-vs-bb:Ks9d4c',
    'sanitizeIdentifier must preserve colons for V31 scenario hashes and question IDs',
  );
  assert.equal(sanitizeIdentifier('pio31:cash_002:12345'), 'pio31:cash_002:12345');

  const headers = {};
  const mockRes = {
    headersSent: false,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
  withTiming(mockRes);
  await new Promise((resolve) => setTimeout(resolve, 12));
  mockRes.json({ ok: true });
  assert.match(String(headers['server-timing'] || ''), /^app;dur=\d+$/, 'withTiming must emit Server-Timing header');
  assert.match(String(headers['x-response-time'] || ''), /^\d+ms$/, 'withTiming must emit X-Response-Time header');

  const apiFiles = walkFiles('pages/api/training', new Set(['.js']));
  assert.ok(apiFiles.length >= 80, `expected 80+ training API routes, found ${apiFiles.length}`);

  for (const rel of apiFiles) {
    const src = readText(rel);
    assert.doesNotMatch(
      src,
      /\.auth\.getUser\(/,
      `${rel} must use getServerUserWithFallback instead of direct supabase.auth.getUser`,
    );
    assert.doesNotMatch(
      src,
      /res\.status\(50[03]\)\.json\(\{[^}]*(?:error|err)\.message/,
      `${rel} must never leak raw error.message in 500/503 responses`,
    );
    if (/\.status\(405\)/.test(src)) {
      assert.match(
        src,
        /setHeader\(\s*['"]Allow['"]/,
        `${rel} returns 405 and must set RFC 9110 Allow header`,
      );
    }
    assert.doesNotMatch(
      src,
      /sanitizeParam\([^)]*(?:scenarioHash|questionId)/,
      `${rel} must use sanitizeIdentifier (not sanitizeParam) for colon-delimited scenarioHash/questionId`,
    );
  }

  // Specific P0/P1 API anti-cheat & reliability checks
  assert.match(readText('pages/api/training/tool-records.js'), /training_attempts/, 'tool-records async-duel must verify attempt ownership');
  assert.match(readText('pages/api/training/tool-records.js'), /ev_loss_measured/, 'tool-records async-duel must check ev_loss_measured');
  assert.match(readText('pages/api/training/pvp-match.js'), /PVP_ATTEMPT_PRECEDES_ROOM|started_at/, 'pvp-match must enforce started_at >= roomCreatedAt on preferredAttemptId');
  assert.match(readText('pages/api/training/pvp-match.js'), /removeHeader\(\s*['"]Vary['"]\s*\)/, 'pvp-match public GET must strip Vary');
  assert.match(readText('pages/api/training/ask-matrix.js'), /sanitizeIdentifier/, 'ask-matrix must preserve colons in scenarioHash');
  assert.match(readText('pages/api/training/bookmark-solution.js'), /hasOwnProperty\.call|Object\.hasOwn/, 'bookmark-solution must guard omitted notes from wiping saved notes');
  assert.match(readText('pages/api/training/journey.js'), /withTiming\(res\)/, 'journey.js must use withTiming(res) instead of synchronous 0ms Server-Timing');
  assert.doesNotMatch(readText('pages/api/training/chart-study.js'), /NEXT_PUBLIC_SUPABASE_ANON_KEY/, 'chart-study.js must not fall back to ANON_KEY');
  assert.doesNotMatch(readText('pages/api/training/academy/duel.js'), /['"]sp-academy-duel-v1['"]/, 'academy/duel.js must never use a hardcoded HMAC fallback secret');
  assert.match(readText('pages/api/training/roi-correlation.js'), /solver_verified/, 'roi-correlation.js must verify solver_verified === true');
  assert.match(readText('pages/api/training/health.js'), /perGameRes\.error/, 'health.js must fail closed on cache floor RPC errors');
  assert.match(readText('pages/api/training/texture-aggregate.js'), /\.order\(\s*['"]scenario_hash['"]/, 'texture-aggregate must order deterministically');
  assert.match(readText('pages/api/training/custom-solve-queue.js'), /Number\.isFinite\(rawRakePct\)/, 'custom-solve-queue must reject NaN rakePct with 400');
  assert.match(readText('pages/api/training/study-groups.js'), /Number\.isInteger\(rawMaxMembers\)/, 'study-groups must reject non-integer maxMembers with 400');
  assert.match(readText('pages/api/training/progress.js'), /if \(!gameId\)/, 'progress.js must require gameId (400)');
});

test('2. WAVE 13-15 ENGINE MATH & PARITY HARDENING LAWS: Multi-street bot, Nodelock, Range I/O, Null-EV honesty, Postgres midpoint/tie parity, BoardTexture, Deck, ICM, EV, ActionTree', async () => {
  const w13 = await import('../src/lib/training/wave13Engines.mjs');
  const { roundHalfAwayFromZero } = await import('../src/lib/training/difficultyQuestionContract.mjs');
  const { gradeCanonicalPolicyDecision } = await import('../src/lib/training/cacheTruthContract.mjs');
  const { analyzeConnectivity } = await import('../src/engines/BoardTextureEngine.js');
  const { DeckEngine, normalizeCard } = await import('../src/engines/DeckEngine.js');
  const { PAYOUT_STRUCTURES } = await import('../src/engines/ICMCalculator.js');
  const { ActionNode } = await import('../src/engines/ActionTreeEngine.js');
  const { calculateActionEVs } = await import('../src/engines/EVCalculator.js');
  const { getBossGames, CATEGORIES, TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');

  // 2a. Multi-street Pio bot: all-in call adds both stacks, bet_33 parsed, wet board accurate
  const shoveStep = w13.buildMultiStreetBotAction({
    heroHand: 'AhKs',
    board: ['Qs', 'Js', 'Ts'],
    street: 'flop',
    potBb: 10,
    stackBb: 50,
    heroAction: 'All-In',
    seed: 1,
  });
  if (String(shoveStep.botAction || '').toLowerCase().includes('call')) {
    assert.equal(shoveStep.potBb, 110, 'Hero shove 50BB + Bot Call 50BB must add 100BB to 10BB pot');
    assert.equal(shoveStep.stackBb, 0, 'All-in call must leave 0 effective stack');
  }
  const bet33Step = w13.buildMultiStreetBotAction({
    heroHand: 'AhKd',
    board: ['Ks', '7d', '2c'],
    street: 'flop',
    potBb: 10,
    stackBb: 90,
    heroAction: 'bet_33',
    seed: 7,
  });
  assert.ok(bet33Step.heroWagerBb >= 3.2 && bet33Step.heroWagerBb <= 3.4, `bet_33 solver ID must wager ~3.3BB (got ${bet33Step.heroWagerBb})`);

  // 2b. Population Exploit Nodelock: never clobbers { frequency: 35 } to 100, preserves evBb, handles Pio short codes, 0 shift => 0 EV gain
  const overlaid = w13.applyPopulationExploitOverlay(
    {
      AKs: { combos: 4, evBb: 1.42, reach: 0.8, frequencies: { b75: 60, x: 40 } },
      QJs: { frequency: 35 },
    },
    'overfold_river',
  );
  assert.equal(overlaid.adjustedGrid.AKs.evBb, 1.42, 'Nodelock must preserve evBb untouched');
  assert.notEqual(overlaid.adjustedGrid.QJs.frequency, 100, 'Nodelock must never clobber { frequency: 35 } to 100');
  const zeroShift = w13.applyPopulationExploitOverlay({}, 'overfold_river');
  assert.equal(zeroShift.estimatedEvGainBb100, 0, 'Zero cell shift must yield 0 estimatedEvGainBb100');

  // 2c. Range parser & formatter: reject AAs-KKs, preserve left-to-right Flopzilla order, round-trip 1% and 0.4%
  const badPair = w13.parseSolverRangeString('AAs-KKs, AA');
  assert.equal(badPair.weights.AAs, undefined, 'AAs must never be emitted as a valid hand key');
  assert.equal(badPair.weights.KKs, undefined, 'KKs must never be emitted as a valid hand key');
  assert.equal(badPair.weights.AA, 100);
  const fz = w13.parseSolverRangeString('AKo, [50]AKo[/50]');
  assert.equal(fz.weights.AKo, 50, 'Later Flopzilla [50]AKo[/50] must override earlier AKo');
  const formattedSimple = w13.formatSolverRangeString({ AA: 100, KK: 1, QQ: 0.4 }, 'simple');
  const reparsedSimple = w13.parseSolverRangeString(formattedSimple);
  assert.ok(Math.abs((reparsedSimple.weights.KK || 0) - 1) <= 0.1, `1% must round-trip in simple format (got ${reparsedSimple.weights.KK})`);
  assert.ok((reparsedSimple.weights.QQ || 0) > 0, '0.4% must not be silently deleted on round-trip');

  // 2d. Null-EV truthfulness in Anki TSV, Fatigue, Counterfactual Why
  const tsv = w13.exportFlashcardsToAnkiTsv([{
    heroHand: 'AhKd',
    board: ['Ks', '7d', '2c'],
    correctAction: 'Bet 33%',
    evLossBb: null,
  }]);
  assert.doesNotMatch(tsv, /0\.00 BB/, 'Anki TSV must never fabricate 0.00 BB for evLossBb: null');
  const whyNoEv = w13.buildCounterfactualWhyNot({
    heroHand: 'AhKd',
    board: ['Ks', '7d', '2c'],
    options: [{ id: 'b33', text: 'Bet 33%' }, { id: 'x', text: 'Check' }],
    gtoFrequencies: { b33: 75, x: 25 },
    chosenActionId: 'x',
    bestActionId: 'b33',
  });
  assert.equal(whyNoEv.evDeltaBb, null, 'Counterfactual why without actionEVs must return evDeltaBb: null');

  // 2e. Adaptive curriculum emits ONLY canonical TRAINING_LIBRARY game IDs
  const validIds = new Set(TRAINING_LIBRARY.map((g) => g.id));
  const emptyCurriculum = w13.buildAdaptiveStudyCurriculum({ leakProfile: null, dueSpotsCount: 0 });
  const leakCurriculum = w13.buildAdaptiveStudyCurriculum({
    leakProfile: { weakPositions: ['BB', 'BTN'], weakestStreet: 'river', accuracyPct: 58 },
    dueSpotsCount: 6,
  });
  for (const block of [...(emptyCurriculum.blocks || []), ...(leakCurriculum.blocks || [])]) {
    assert.ok(validIds.has(block.gameId), `Curriculum emitted non-canonical gameId: ${block.gameId}`);
  }

  // 2f. Postgres midpoint & tie-breaking parity
  assert.equal(roundHalfAwayFromZero(35.855, 2), 35.86, '35.855 must round half-away-from-zero to 35.86');
  assert.equal(roundHalfAwayFromZero(-35.855, 2), -35.86, '-35.855 must round half-away-from-zero to -35.86');
  assert.equal(roundHalfAwayFromZero(128.005, 2), 128.01, '128.005 must round half-away-from-zero to 128.01');
  const { sealCanonicalTrainingQuestion } = await import('../tests/helpers/canonicalTrainingPolicyFixture.mjs');
  const tiedQuestion = sealCanonicalTrainingQuestion({
    id: 'wave15-tie-test',
    gameId: 'cash-002',
    question: 'Hero holds AsKd on Ks 7d 2c.',
    options: [
      { id: 'x', text: 'Check' },
      { id: 'b33', text: 'Bet 33%' },
    ],
    gtoFrequencies: { x: 50, b33: 50 },
    correctAnswer: 'b33',
    scenario: {
      heroHand: 'AsKd',
      board: 'Ks 7d 2c',
      heroPosition: 'BTN',
      villainPosition: 'BB',
      street: 'flop',
      pot: 10,
      stackDepth: 100,
    },
  });
  const tieGrade = gradeCanonicalPolicyDecision(tiedQuestion.solverPolicy, 'b33');
  assert.equal(tieGrade.valid, true, 'sealed 50/50 policy must be valid');
  assert.equal(tieGrade.optimalAction, 'b33', '50/50 tie must break alphabetically ascending matching Postgres');

  // 2g. Core poker engines
  assert.equal(analyzeConnectivity(['As', 'Kh', 'Qd']).connectivity, 'connected', 'AKQ must classify as connected');
  assert.equal(analyzeConnectivity(['As', '5h', '4d']).connectivity, 'connected', 'A54 must classify as connected');
  assert.equal(normalizeCard('as'), 'As');
  const deck = new DeckEngine({ seed: 42, deadCards: ['as', 'KH', null] });
  const dealt = deck.deal(50);
  assert.ok(!dealt.includes('As') && !dealt.includes('Kh'), 'DeckEngine must exclude case-varied dead cards');
  for (const n of [19, 20, 50, 100]) {
    const payouts = PAYOUT_STRUCTURES.standard_mtt(100, n);
    const sum = payouts.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 100 * n) < 1e-6, `standard_mtt(${n}) must distribute 100% of prize pool`);
  }
  const shortNode = new ActionNode({ street: 'flop', potSize: 20, effectiveStack: 5, currentBet: 10, playerInvested: 0 });
  const shortActions = shortNode.getActions();
  assert.ok(!shortActions.some((a) => a.action === 'call'), 'ActionTreeNode must not emit unaffordable Call when toCall >= stack');
  const evRes = calculateActionEVs({
    holeCards: ['As', 'Ks'],
    board: ['Qh', '7d', '2c'],
    position: 'BTN',
    street: 'flop',
    potSize: 10,
    effectiveStack: 90,
    facingBet: false,
    currentBet: 0,
  });
  const freqSum = Object.values(evRes.actions || {}).reduce((acc, a) => acc + (Number(a.frequency) || 0), 0);
  assert.ok(Math.abs(freqSum - 1) < 1e-6, `EVCalculator action frequencies must sum to 1.0 (got ${freqSum})`);

  // 2h. TRAINING_LIBRARY boss games + zero banned colors
  assert.equal(getBossGames().length, 5, 'getBossGames() must return all 5 Level 10 boss games');
  for (const cat of Object.values(CATEGORIES)) {
    assert.doesNotMatch(String(cat.color || ''), /#(?:9C27B0|FFD700|7c3aed|a855f7|fbbf24|f59e0b)/i);
  }
});

test('3. CROSS-USER ISOLATION & TIMEOUT SAFETY LAWS: Outbox, trainingPresets, offlineIndexedDbCache, trainingCatalogReturn, boundedTrainingFetch', async () => {
  const { saveTrainingPreferences, loadTrainingPreferences, saveResumableTrainingSession, loadResumableTrainingSession } =
    await import('../src/lib/training/trainingPresets.mjs');
  const { rememberTrainingCatalog, consumeTrainingCatalog } =
    await import('../src/lib/training/trainingCatalogReturn.mjs');

  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] ?? null,
  };
  const prevWindow = globalThis.window;
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  try {
    globalThis.localStorage = mockStorage;
    globalThis.sessionStorage = mockStorage;
    globalThis.window = { localStorage: mockStorage, sessionStorage: mockStorage };

    saveTrainingPreferences('cash-002', { difficulty: 'hard' }, 'user-alpha');
    const betaPrefs = loadTrainingPreferences('cash-002', 'user-beta');
    assert.notEqual(betaPrefs?.difficulty, 'hard', 'User A preferences must never leak to User B');

    saveResumableTrainingSession({ gameId: 'cash-002', level: 4, userId: 'user-alpha' }, 'user-alpha');
    const betaResume = loadResumableTrainingSession('user-beta');
    assert.equal(betaResume, null, 'User A resumable session must never leak to User B');

    rememberTrainingCatalog('/hub/training', 'u1', { variant: 'plo4', category: 'CASH', viewMode: 'list', query: '' });
    const restored = consumeTrainingCatalog('/hub/training', 'u1');
    assert.equal(restored?.variant, 'plo4', 'Catalog return must preserve lowercase plo4 variant');
  } finally {
    globalThis.window = prevWindow;
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
  }

  assert.match(readText('src/hooks/useGTOTrainer.js'), /getOutboxStorageKey\(userId\)/, 'useGTOTrainer outbox must be scoped per userId');
  assert.match(readText('src/lib/training/offlineIndexedDbCache.js'), /onblocked/, 'offlineIndexedDbCache must handle IDB onblocked');
  assert.match(readText('src/lib/training/boundedTrainingFetch.js'), /\.catch\(\(\) => \{\}\)/, 'boundedTrainingFetch must suppress abort unhandled rejections');
  assert.match(readText('src/lib/training/trainingPersistence.mjs'), /\.catch\(\(\) => \{\}\)/, 'trainingPersistence must suppress timeout unhandled rejections');
  assert.match(readText('src/lib/training/horseBrainTrainingAdapter.js'), /heroIsInPosition/, 'horseBrainTrainingAdapter must delegate IP check to heroIsInPosition');
  assert.doesNotMatch(readText('src/lib/training/wave8Logic.mjs'), /\u2014/, 'wave8Logic.mjs must emit zero em dashes');
});

test('4. ARENA CORE, ERGONOMICS & COMPONENTS HARDENING LAWS: Zero dead CTAs, modifier-guarded hotkeys, Mistake Review zIndex, removed thumb-mode controls, real spot props, zero banned chip colors', () => {
  const godMode = readText('src/components/training/GodModeArena.jsx');
  const router = readText('src/components/training/GameUIRouter.jsx');
  const udt = readText('src/components/training/games/UniversalDynamicTable.jsx');
  const ergo = readText('src/components/training/games/ArenaErgonomicsBar.jsx');
  const whyPanel = readText('src/components/training/games/ArenaCounterfactualWhyPanel.jsx');
  const psy = readText('src/components/training/games/PsychologyTiltControlUI.jsx');
  const qCard = readText('src/components/training/GTOQuestionCard.jsx');
  const perfTrends = readText('src/components/training/PerformanceTrends.jsx');
  const blocker = readText('src/components/training/BlockerScorePanel.jsx');
  const css = readText('src/styles/worlds/training.css');

  assert.match(godMode, /onHotkeysChange=/, 'GodModeArena must wire onHotkeysChange to ArenaErgonomicsBar');
  assert.match(godMode, /onOpenMultiStreetSim=/, 'GodModeArena must pass onOpenMultiStreetSim through GameUIRouter');
  assert.match(router, /onNavigateLinkedNodeInline/, 'GameUIRouter must forward onNavigateLinkedNodeInline');
  assert.match(router, /dealingNextStreet/, 'GameUIRouter must forward dealingNextStreet');
  assert.match(router, /customHotkeys/, 'GameUIRouter must forward customHotkeys');
  assert.match(router, /onExit/, 'GameUIRouter must forward onExit to PsychologyTiltControlUI');

  assert.match(udt, /e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey/, 'UniversalDynamicTable keydown must ignore browser modifier shortcuts');
  assert.match(udt, /zIndex:\s*1350/, 'Mistake Review overlay must render above TrainingResultPopupModal (zIndex > 1200)');
  assert.match(udt, /chosenActionId=/, 'TrainingResultPopupModal must pass chosenActionId to ArenaTrustAndJarvisDrawer');
  assert.match(udt, /Strict RNG \(Shift\+R\)/, 'Strict RNG button label must match Shift+R binding');
  assert.doesNotMatch(udt, /#7c3aed|#f59e0b|#fbbf24|#d4a017/i, 'UniversalDynamicTable chips must contain zero banned purple/gold/amber hexes');

  assert.match(ergo, /capture:\s*true/, 'ArenaErgonomicsBar remap listener must use capture phase');
  assert.doesNotMatch(whyPanel, /id:\s*['"]bet_33['"]/, 'ArenaCounterfactualWhyPanel must not ship fabricated mock fallback actions');
  assert.match(psy, /\.catch\(/, 'PsychologyTiltControlUI theme/avatar fetches must attach .catch()');
  assert.match(qCard, /__spUnifiedKeyboard/, 'GTOQuestionCard must coordinate window.__spUnifiedKeyboard to prevent double-submit');
  assert.match(qCard, /e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey/, 'GTOQuestionCard must ignore modifier shortcuts');
  assert.match(perfTrends, /getAccessToken|getSessionToken/, 'useTrainingAnalytics must guard with access token before fetching /api/training/analytics');
  assert.doesNotMatch(blocker, /s:\s*['"]#e2e8f0['"]/, 'BlockerScorePanel spades on white card must use dark ink');
  assert.doesNotMatch(css, /\.sp-arena-thumb-(?:left|right)/, 'removed Thumb Mode must not keep narrowing actions through stale styles');
  assert.doesNotMatch(ergo, /Thumb Mode|sp_arena_thumb_mode|onThumbModeChange/, 'the owner removed Thumb Mode from the settings workflow');
  assert.doesNotMatch(godMode, /arenaThumbMode|data-thumb-mode/, 'the Arena must not restore a removed thumb preference');
});

test('5. TRAINING PAGES HARDENING LAWS: Query handoffs, zero signed-out 401s, zero duplicate Head+SEOHead, zero raw fetch with Authorization, WCAG contrast, zero bare /auth/login', () => {
  assert.match(readText('pages/hub/training/arena/[gameId].js'), /router\.query\.preset/, 'arena/[gameId].js must ingest ?preset= from Spot Lab');
  assert.match(readText('pages/hub/training/drill-builder.js'), /router\.query\.position/, 'drill-builder.js must ingest ?position= from Position Mastery');
  assert.doesNotMatch(readText('pages/hub/training/drill-builder.js'), /\.select\(\s*['"]\*['"]\s*\)/, 'drill-builder.js must not use .select(*)');
  assert.match(readText('pages/hub/training/jarvis.js'), /router\.query/, 'jarvis.js must ingest ?context=weakness and ?context=mistake');
  assert.doesNotMatch(readText('pages/hub/training/replay-theater.js'), /window\.location\.href\s*=\s*['"]\/hub\/training\//, 'replay-theater.js must use router.push, not full reload');

  assert.match(readText('pages/hub/training/study-group.js'), /getAccessToken/, 'study-group.js must guard polling with getAccessToken');
  assert.match(readText('pages/hub/training/custom-solve.js'), /get(?:Fresh)?AccessToken/, 'custom-solve.js must guard custom-solve-queue mount fetch with getFreshAccessToken or getAccessToken');
  assert.match(readText('pages/hub/training/icm-simulator.js'), /getAccessToken/, 'icm-simulator.js must guard tool-records POST with getAccessToken');
  assert.match(readText('pages/hub/training/icm-simulator.js'), /href=\{icmArenaHref\}/, 'icm-simulator.js must render the computed icmArenaHref CTA');
  assert.doesNotMatch(readText('pages/hub/training/pvp-lobby.js'), /\?\?\s*\(chalCorrect \? 0 : 0\.65\)/, 'pvp-lobby.js must not fabricate 0.65 BB EV loss');
  assert.doesNotMatch(readText('pages/hub/training/academy/[phaseId]/[courseId].js'), /background:\s*['"]#00D4FF['"][^}]*color:\s*['"]#fff(?:fff)?['"]/i, 'White text on #00D4FF cyan fails WCAG AA');

  const pageFiles = walkFiles('pages/hub/training', new Set(['.js', '.jsx']));
  pageFiles.push('pages/hub/training.js');
  for (const rel of pageFiles) {
    const src = readText(rel);
    const codeOnly = src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    if (/<SEOHead\b/.test(codeOnly)) {
      assert.doesNotMatch(
        codeOnly,
        /<Head>/,
        `${rel} renders <SEOHead> and must not also render a duplicate bare <Head> block`,
      );
    }
    assert.doesNotMatch(
      src,
      /\bfetch\(\s*['"`]\/api\/[^'"`]+['"`]\s*,\s*\{[^}]*Authorization/s,
      `${rel} must use authedFetch instead of raw fetch with manual Authorization header`,
    );
  }
});
