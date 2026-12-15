/**
 * WAVE 17 PERMANENT MASTER HARDENING LAWS
 * -----------------------------------------------------------------------------
 * Locks down every Wave 17 root-cause contract across:
 *   Law 1: PLO Taxonomy, PKO Bounty ICM, Multiway MDF/Equity & Outbox Engine Math
 *   Law 2: Replay-Hand Sister-Spots API Security & Contract
 *   Law 3: Cross-Surface PA <-> Training bluff-catcher Alignment
 *   Law 4: Arena Modular Decomposition & PLO Taxonomy Wiring
 *   Law 5: All 8 Upgraded Flagship Pages Wiring & Zero Signed-Out 401s
 *   Law 6: Canary, E2E Specs, TS Contracts, Zero Em Dashes & Zero Banned Colors
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

function createMockSessionStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
  };
}

test('Law 1: PLO Taxonomy, PKO Bounty ICM, Multiway MDF/Equity & Outbox Engine Math', async () => {
  const { classifyPloHand } = await import('../src/lib/training/ploHandTaxonomy.mjs');
  const {
    computePkoBountyAdjustment,
    computePkoBubbleFactorMatrix,
  } = await import('../src/lib/training/pkoBountyIcmEngine.mjs');
  const {
    computeMultiwayMdfAndDefense,
    estimateMultiwayHandEquity,
  } = await import('../src/lib/training/multiwayEquityEngine.mjs');
  const {
    enqueueOutboxAnswer,
    loadTrainingOutbox,
    removeOutboxEntry,
    outboxKeyForUser,
  } = await import('../src/lib/training/gtoTrainerOutbox.mjs');

  // 1a. PLO4 double-suited rundown
  const plo4Rundown = classifyPloHand({
    holeCards: ['Js', 'Ts', '9h', '8h'],
    variant: 'plo4',
  });
  assert.equal(plo4Rundown.ok, true, 'PLO4 double-suited rundown must classify cleanly');
  assert.equal(plo4Rundown.variant, 'plo4');
  assert.equal(plo4Rundown.structure, 'double-suited');
  assert.equal(plo4Rundown.connectivity, 'rundown');
  assert.equal(plo4Rundown.tier, 'Premium');
  assert.doesNotMatch(plo4Rundown.coachingNote, /[\u2014\u2013]/);

  // 1b. 5-card PLO5
  const plo5Hand = classifyPloHand({
    holeCards: ['As', 'Ks', 'Qh', 'Jh', 'Td'],
    variant: 'plo5',
  });
  assert.equal(plo5Hand.ok, true, '5-card PLO5 hand must classify cleanly');
  assert.equal(plo5Hand.variant, 'plo5');
  assert.equal(plo5Hand.holeCards.length, 5);
  assert.equal(plo5Hand.structure, 'double-suited');
  assert.equal(plo5Hand.connectivity, 'rundown');

  // 1c. Nut flush blocker detection on two-tone board
  const withBlocker = classifyPloHand({
    holeCards: ['As', 'Kd', 'Qc', 'Jh'],
    boardCards: ['9s', '7s', '2d'],
    variant: 'plo4',
  });
  assert.equal(withBlocker.ok, true);
  assert.equal(withBlocker.hasNutFlushBlocker, true, 'As on two-spade board must flag hasNutFlushBlocker=true');

  const withoutBlocker = classifyPloHand({
    holeCards: ['Ks', 'Kd', 'Qc', 'Jh'],
    boardCards: ['9s', '7s', '2d'],
    variant: 'plo4',
  });
  assert.equal(withoutBlocker.ok, true);
  assert.equal(withoutBlocker.hasNutFlushBlocker, false, 'Holding Ks without As must flag hasNutFlushBlocker=false');

  // 1d. Exact Omaha 2-hole + 3-board wrap outs
  const wrapHand = classifyPloHand({
    holeCards: ['Jd', 'Tc', '9h', '6s'],
    boardCards: ['8s', '7d', '2c'],
    variant: 'plo4',
  });
  assert.equal(wrapHand.ok, true);
  assert.equal(
    wrapHand.wrapOuts,
    16,
    'JT96 on 872 flop must count exactly 16 Omaha straight wrap outs (5x4 + 6x3 + 9x3 + Tx3 + Jx3)',
  );

  // 1e. PLO8 low eligibility
  const plo8Low = classifyPloHand({
    holeCards: ['As', '2h', 'Kd', 'Qc'],
    boardCards: ['8d', '5c', '3s'],
    variant: 'plo8',
  });
  assert.equal(plo8Low.ok, true);
  assert.equal(plo8Low.lowEligible, true, 'A2KQ on 853 board must be PLO8 low-eligible');

  const plo8HighBoard = classifyPloHand({
    holeCards: ['As', '2h', 'Kd', 'Qc'],
    boardCards: ['Ks', 'Qh', 'Jd'],
    variant: 'plo8',
  });
  assert.equal(plo8HighBoard.ok, true);
  assert.equal(plo8HighBoard.lowEligible, false, 'A2KQ on KQJ board must not be PLO8 low-eligible');

  // 1f. Duplicate-card fail-closed rejection
  const dupHole = classifyPloHand({ holeCards: ['As', 'As', 'Kd', 'Qh'], variant: 'plo4' });
  assert.equal(dupHole.ok, false, 'Duplicate hole card must fail closed');

  const dupBoard = classifyPloHand({
    holeCards: ['As', 'Kd', 'Qh', 'Jc'],
    boardCards: ['As', '7d', '2c'],
    variant: 'plo4',
  });
  assert.equal(dupBoard.ok, false, 'Hole/board card collision must fail closed');

  // 1g. PKO Bounty ICM: covering stack vs covered stack
  const covering = computePkoBountyAdjustment({
    heroStackBb: 60,
    villainStackBb: 25,
    potBb: 30,
    callAmountBb: 20,
    startingStackBb: 100,
    villainBountyRatio: 1.5,
    totalRemainingBounties: 9,
    avgStackBb: 40,
  });
  assert.equal(covering.coversVillain, true);
  assert.ok(covering.bountyChipValueBb > 0, 'Covering stack must receive positive bounty chip value');
  assert.ok(
    covering.bountyAdjustedOddsPct < covering.rawPotOddsPct,
    'Covering stack must receive lower bounty-adjusted calling odds than raw pot odds',
  );
  assert.ok(covering.oddsDiscountPct > 0);
  assert.ok(covering.callingRangeWideningPct > 0);
  assert.doesNotMatch(covering.coachingSummary, /[\u2014\u2013]/);

  const covered = computePkoBountyAdjustment({
    heroStackBb: 20,
    villainStackBb: 60,
    potBb: 30,
    callAmountBb: 20,
    startingStackBb: 100,
    villainBountyRatio: 1.5,
    totalRemainingBounties: 9,
    avgStackBb: 40,
  });
  assert.equal(covered.coversVillain, false);
  assert.equal(covered.bountyChipValueBb, 0, 'Covered stack must receive strictly 0 bounty chip value');
  assert.equal(covered.oddsDiscountPct, 0, 'Covered stack must receive strictly 0 odds discount');
  assert.equal(covered.callingRangeWideningPct, 0);
  assert.equal(covered.bountyAdjustedOddsPct, covered.rawPotOddsPct);

  // 1h. PKO Bubble Factor Matrix finiteness
  const bfMatrix = computePkoBubbleFactorMatrix(
    [45, 30, 18, 12],
    [2.5, 1.5, 1.0, 0.5],
    [500, 300, 200, 0],
  );
  assert.equal(bfMatrix.playerCount, 4);
  assert.equal(bfMatrix.icmEquities.length, 4);
  assert.equal(bfMatrix.matrix.length, 4);
  for (const eq of bfMatrix.icmEquities) {
    assert.ok(Number.isFinite(eq) && eq >= 0, 'All ICM equities must be finite and non-negative');
  }
  for (const row of bfMatrix.matrix) {
    assert.equal(row.length, 4);
    for (const cell of row) {
      assert.ok(Number.isFinite(cell) && cell > 0, 'All PKO bubble factor cells must be finite and positive');
    }
  }
  for (const pair of bfMatrix.pairs) {
    assert.ok(Number.isFinite(pair.bubbleFactor) && Number.isFinite(pair.riskPremiumPct));
  }

  // 1i. Multiway MDF & Burden of Defense
  const huMdf = computeMultiwayMdfAndDefense({ potBb: 10, betBb: 10, activeDefenders: 1 });
  assert.equal(huMdf.aggregateMdfPct, 50, 'HU pot-sized bet MDF must equal pot/(pot+bet) = 50%');
  assert.equal(huMdf.perPlayerMdfPct, 50);

  const threeWayMdf = computeMultiwayMdfAndDefense({ potBb: 10, betBb: 10, activeDefenders: 2 });
  assert.equal(threeWayMdf.aggregateMdfPct, 50);
  assert.ok(
    threeWayMdf.perPlayerMdfPct < huMdf.perPlayerMdfPct,
    '3-way per-player MDF must be strictly smaller than HU MDF',
  );
  const foldProduct = Math.pow(1 - threeWayMdf.perPlayerMdfPct / 100, 2);
  const targetBluffRatio = 10 / (10 + 10);
  assert.ok(
    Math.abs(foldProduct - targetBluffRatio) < 0.002,
    `3-way (1 - d)^N must equal bet/(pot+bet): got ${foldProduct}, expected ${targetBluffRatio}`,
  );
  assert.doesNotMatch(threeWayMdf.coachingSummary, /[\u2014\u2013]/);

  // 1j. Multiway deterministic seeded equity engine
  const eqRun1 = estimateMultiwayHandEquity({
    heroCards: ['As', 'Ah'],
    villainRangesCount: 2,
    boardCards: ['Kd', '7c', '2s'],
    iterations: 600,
    seed: 1701,
  });
  const eqRun2 = estimateMultiwayHandEquity({
    heroCards: ['As', 'Ah'],
    villainRangesCount: 2,
    boardCards: ['Kd', '7c', '2s'],
    iterations: 600,
    seed: 1701,
  });
  assert.equal(eqRun1.ok, true);
  assert.deepEqual(eqRun1, eqRun2, 'estimateMultiwayHandEquity must be 100% deterministic for identical seed');
  assert.ok(eqRun1.heroEquityPct > 60, 'AA on K72 rainbow 3-way must hold >60% equity');
  const eqSum = eqRun1.heroEquityPct + eqRun1.perOpponentAvgEquityPct * 2;
  assert.ok(
    Math.abs(eqSum - 100) <= 0.15,
    `Multiway equities must sum cleanly to ~100% (got ${eqSum})`,
  );

  const dupEq = estimateMultiwayHandEquity({
    heroCards: ['As', 'Ah'],
    boardCards: ['As', '7c', '2s'],
    villainRangesCount: 2,
  });
  assert.equal(dupEq.ok, false, 'Duplicate hero/board card in equity estimator must fail closed');

  // 1k. User-scoped gtoTrainerOutbox isolation (userA cannot read userB)
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const prevWindow = globalThis.window;
  try {
    globalThis.window = { sessionStorage: createMockSessionStorage() };
    assert.notEqual(outboxKeyForUser('user-A'), outboxKeyForUser('user-B'));

    enqueueOutboxAnswer('user-A', { submissionId: 'sub-a-1', gameId: 'cash-002', selectedAction: 'b33' });
    enqueueOutboxAnswer('user-B', { submissionId: 'sub-b-1', gameId: 'bluff-catcher', selectedAction: 'call' });

    const queueA = loadTrainingOutbox('user-A');
    const queueB = loadTrainingOutbox('user-B');
    assert.equal(queueA.length, 1);
    assert.equal(queueA[0].userId, 'user-A');
    assert.equal(queueA[0].submissionId, 'sub-a-1');
    assert.equal(queueB.length, 1);
    assert.equal(queueB[0].userId, 'user-B');
    assert.equal(queueB[0].submissionId, 'sub-b-1');
    assert.deepEqual(loadTrainingOutbox('user-C'), [], 'Unrelated user must read empty outbox');

    removeOutboxEntry('user-A', 'sub-a-1');
    assert.deepEqual(loadTrainingOutbox('user-A'), []);
    assert.equal(loadTrainingOutbox('user-B').length, 1, 'Removing userA entry must never affect userB');
  } finally {
    if (hadWindow) {
      globalThis.window = prevWindow;
    } else {
      delete globalThis.window;
    }
  }
});

test('Law 2: Replay-Hand Sister-Spots API Security & Contract', () => {
  const rel = 'pages/api/training/replay-hand-drill.js';
  assert.ok(fs.existsSync(absPath(rel)), `Missing Wave 17 API route: ${rel}`);
  const src = readText(rel);

  assert.match(src, /getServerUserWithFallback/, `${rel} must authenticate via getServerUserWithFallback`);
  assert.doesNotMatch(src, /\.auth\.getUser\(/, `${rel} must never call raw supabase.auth.getUser()`);
  assert.doesNotMatch(src, /\.single\(\)/, `${rel} must never use .single() (use .maybeSingle())`);
  assert.doesNotMatch(src, /\.select\(\s*['"]\*['"]\s*\)/, `${rel} must never use .select('*')`);
  assert.doesNotMatch(
    src,
    /import\(\s*['"][^'"]*trainingApiUtils/,
    `${rel} must never dynamically import trainingApiUtils`,
  );
  assert.match(src, /withTiming\(\s*res\s*\)/, `${rel} must call withTiming(res)`);
  assert.match(src, /applyRateLimit\(/, `${rel} must enforce applyRateLimit`);
  assert.match(
    src,
    /setHeader\(\s*['"]Allow['"]\s*,\s*['"]GET,\s*POST['"]\s*\)/,
    `${rel} must set Allow: GET, POST on 405 responses`,
  );
  assert.match(src, /private,\s*no-store/i, `${rel} must set Cache-Control: private, no-store`);
  assert.match(src, /Vary['"]\s*,\s*['"]Authorization['"]/i, `${rel} must set Vary: Authorization`);
  assert.match(src, /\.eq\(\s*['"]user_id['"]\s*,\s*user\.id\s*\)/, `${rel} must scope hand reads to user.id`);
  assert.doesNotMatch(
    src,
    /\.json\(\s*\{[^}]*(?:err|error)\??\.message/,
    `${rel} must never leak raw error.message to HTTP responses`,
  );
});

test('Law 3: Cross-Surface PA <-> Training bluff-catcher Alignment', async () => {
  const { resolveSolverRecommendedDrill } = await import('../src/lib/training/solverDecisionEvidence.js');
  const { LEAK_PATTERNS } = await import('../src/lib/personal-assistant/leakRecord.js');

  const facingBetRiver = resolveSolverRecommendedDrill({
    gameId: 'cash-002',
    street: 'river',
    spotType: 'facing_river_bet',
    dominantPlayerAction: 'fold',
  });
  assert.equal(
    facingBetRiver,
    'bluff-catcher',
    'Cash river facing-bet spot must map to bluff-catcher (NOT legacy cash-005 PLO)',
  );

  const riverBluffCatch = resolveSolverRecommendedDrill({
    gameId: 'training',
    street: 'river',
    spotType: 'river_bluff_catcher',
    dominantPlayerAction: 'call',
  });
  assert.equal(riverBluffCatch, 'bluff-catcher');

  const coachingSrc = readText('src/lib/personal-assistant/coachingIntelligence.mjs');
  assert.match(
    coachingSrc,
    /riverDefenseCashGameId:\s*['"]bluff-catcher['"]/,
    'coachingIntelligence.mjs must declare riverDefenseCashGameId: "bluff-catcher"',
  );

  assert.equal(
    LEAK_PATTERNS.river_overfold.recommendedDrill,
    'bluff-catcher',
    'leakRecord.js river_overfold pattern must map to bluff-catcher',
  );
  const leakRecordSrc = readText('src/lib/personal-assistant/leakRecord.js');
  assert.doesNotMatch(
    leakRecordSrc,
    /recommendedDrill:\s*['"]cash-005['"]/,
    'leakRecord.js must not map river bluff-catching to legacy cash-005',
  );
});

test('Law 4: Arena Modular Decomposition & PLO Taxonomy Wiring', () => {
  const extractedComponents = [
    'src/components/training/games/ArenaMistakeReviewModal.jsx',
    'src/components/training/games/ArenaExploitDeltaCard.jsx',
    'src/components/training/games/ArenaUtilityToolbar.jsx',
  ];
  for (const rel of extractedComponents) {
    assert.ok(fs.existsSync(absPath(rel)), `Missing Wave 17 extracted Arena component: ${rel}`);
  }

  const udt = readText('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(
    udt,
    /const\s+ArenaMistakeReviewModal\s*=\s*dynamic\(/,
    'UniversalDynamicTable must lazy-load ArenaMistakeReviewModal via dynamic(',
  );
  assert.match(
    udt,
    /const\s+ArenaExploitDeltaCard\s*=\s*dynamic\(/,
    'UniversalDynamicTable must lazy-load ArenaExploitDeltaCard via dynamic(',
  );
  assert.match(udt, /ArenaUtilityToolbar/, 'UniversalDynamicTable must wire ArenaUtilityToolbar');
  assert.match(udt, /data-arena-plo-taxonomy/, 'UniversalDynamicTable must render data-arena-plo-taxonomy');

  const trainerHook = readText('src/hooks/useGTOTrainer.js');
  assert.match(
    trainerHook,
    /gtoTrainerOutbox\.mjs/,
    'useGTOTrainer.js must delegate outbox persistence to gtoTrainerOutbox.mjs',
  );
});

test('Law 5: All 8 Upgraded Flagship Pages Wiring & Zero Signed-Out 401s', () => {
  const pageMarkerChecks = [
    ['pages/hub/training/multi-table.js', [/data-multitable-live-ticker/]],
    ['pages/hub/training/solutions.js', [/data-solutions-texture-filters/]],
    ['pages/hub/training/preflop-charts.js', [/data-preflop-range-diff/, /data-preflop-save-range/, /getFreshAccessToken/]],
    ['pages/hub/training/icm-calculator.js', [/data-icm-pko-mode/]],
    ['pages/hub/training/equity-calculator.js', [/data-equity-multiway-panel/, /data-equity-plo-taxonomy/]],
    ['pages/hub/training/tournament-prep.js', [/data-tournament-pko-slider/]],
    ['pages/hub/training/weakness-scanner.js', [/data-weakness-exploit-match/, /data-weakness-assign-homework/]],
    ['pages/hub/training/coach-mode.js', [/data-coach-mode-homework/]],
  ];

  for (const [rel, patterns] of pageMarkerChecks) {
    assert.ok(fs.existsSync(absPath(rel)), `Missing upgraded Wave 17 page: ${rel}`);
    const src = readText(rel);
    for (const pattern of patterns) {
      assert.match(src, pattern, `${rel} must contain Wave 17 marker ${pattern}`);
    }
  }

  // Zero signed-out 401 law: ChartStudyProgress must verify getAccessToken() before POST /api/training/chart-study
  const chartStudySrc = readText('src/components/training/ChartStudyProgress.jsx');
  assert.match(
    chartStudySrc,
    /if\s*\(\s*!getAccessToken\(\)\s*\)\s*return\s*\{\s*signedOut:\s*true\s*\}/,
    'ChartStudyProgress.jsx must guard /api/training/chart-study with getAccessToken() so signed-out visitors never receive 401s',
  );
});

test('Law 6: Canary, E2E Specs, TS Contracts, Zero Em Dashes & Zero Banned Colors', async () => {
  // Always present (survives .vercelignore)
  assert.ok(
    fs.existsSync(absPath('src/lib/training/wave17Contracts.d.ts')),
    'src/lib/training/wave17Contracts.d.ts must exist',
  );
  const contractsSrc = readText('src/lib/training/wave17Contracts.d.ts');
  assert.ok(contractsSrc.trim().length > 100, 'wave17Contracts.d.ts must declare Wave 17 types');
  assert.match(contractsSrc, /PloHandTaxonomyResult/);
  assert.match(contractsSrc, /PkoBountyAdjustment/);
  assert.match(contractsSrc, /MultiwayMdfResult/);

  // scripts/ci/* is excluded from Vercel upload by .vercelignore; enforce in full repo / CI checkouts.
  const hasFullScriptsCi = fs.existsSync(absPath('scripts/ci/check-vercelignore-parity.mjs'));
  if (hasFullScriptsCi) {
    const canaryRel = 'scripts/ci/training-post-deploy-canary.mjs';
    assert.ok(fs.existsSync(absPath(canaryRel)), `${canaryRel} must exist`);
    const canarySrc = readText(canaryRel);
    assert.match(canarySrc, /slo\?\.gamesBelowFloor/, 'Canary must read body.slo?.gamesBelowFloor');
    assert.match(canarySrc, /\/api\/training\/replay-hand-drill/, 'Canary must verify /api/training/replay-hand-drill 401');

    // Behavioral check on runTrainingPostDeployCanary with slo.gamesBelowFloor + 15 checks
    // Loaded via runtime file URL inside the hasFullScriptsCi guard so .vercelignore deploy-parity stays clean.
    const { runTrainingPostDeployCanary } = await import(pathToFileURL(absPath(canaryRel)).href);
    const mockFetch = async (url, init = {}) => {
      const parsed = new URL(url);
      const method = (init.method || 'GET').toUpperCase();
      if (parsed.pathname === '/api/health') {
        return new Response(JSON.stringify({ commitSha: 'abc123def' }), { status: 200 });
      }
      if (parsed.pathname === '/api/training/health' && method === 'PUT') {
        return new Response(JSON.stringify({ error: 'Method not allowed' }), {
          status: 405,
          headers: { Allow: 'GET' },
        });
      }
      if (parsed.pathname === '/api/training/health') {
        return new Response(
          JSON.stringify({ status: 'ok', slo: { gamesBelowFloor: [] } }),
          { status: 200, headers: { 'Server-Timing': 'total;dur=12' } },
        );
      }
      if (parsed.pathname === '/api/training/spot-of-the-day') {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      if (parsed.pathname.startsWith('/api/og/')) {
        const isSpoilerFree = parsed.searchParams.get('spoilerFree') === '1';
        const svgBody = isSpoilerFree
          ? '<svg xmlns="http://www.w3.org/2000/svg"><text>BTN vs BB 80BB</text><text>As 7d 2c</text><text>cash-002</text></svg>'
          : '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
        return new Response(svgBody, {
          status: 200,
          headers: { 'Content-Type': 'image/svg+xml' },
        });
      }
      if (parsed.pathname.startsWith('/api/training/')) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
      }
      if (parsed.pathname === '/hub/training/glossary') {
        return new Response(
          '<html><body>Proof Of Math<div data-training-board-texture-explorer="true"></div></body></html>',
          { status: 200, headers: { 'Content-Type': 'text/html' } },
        );
      }
      if (parsed.pathname === '/hub/training/drills/cash-002') {
        return new Response(
          '<html><body><span data-drill-truth-code="SOLVER_VERIFIED"></span><a data-training-methodology-link="true">Proof Of Math</a></body></html>',
          { status: 200, headers: { 'Content-Type': 'text/html' } },
        );
      }
      if (parsed.pathname === '/hub/training/jarvis') {
        return new Response(
          '<html><body><section data-jarvis-study-curriculum="true"><div data-jarvis-quick-prompts="true"></div></section></body></html>',
          { status: 200, headers: { 'Content-Type': 'text/html' } },
        );
      }
      if (parsed.pathname === '/hub/training/session-dashboard') {
        return new Response(
          '<html><body><script id="__NEXT_DATA__" type="application/json">{}</script></body></html>',
          { status: 200, headers: { 'Content-Type': 'text/html' } },
        );
      }
      return new Response(
        '<html><head><script type="application/ld+json">{"@type":"WebPage"}</script></head></html>',
        { status: 200, headers: { 'Content-Type': 'text/html' } },
      );
    };
    const receipt = await runTrainingPostDeployCanary({
      baseUrl: 'https://smarter.poker',
      fetchImpl: mockFetch,
    });
    assert.equal(receipt.ok, true, `Canary must pass all checks: ${JSON.stringify(receipt.checks.filter((c) => !c.ok))}`);
    assert.equal(receipt.checks.length, 21, 'Canary must execute all 21 checks including Wave W Spoiler-Free Spot OG Card');
  }

  // e2e/* is excluded from Vercel upload by .vercelignore; enforce in full repo / CI checkouts.
  const hasFullE2eCheckout = fs.existsSync(absPath('e2e/mobile-budget.spec.ts'));
  if (hasFullE2eCheckout) {
    const wave16E2e = readText('e2e/training-wave16-mobile-and-flows.spec.ts');
    assert.match(
      wave16E2e,
      /storageState:\s*\{\s*cookies:\s*\[\]\s*,\s*origins:\s*\[\]\s*\}/,
      'e2e/training-wave16-mobile-and-flows.spec.ts must configure empty storageState for --no-deps execution',
    );
    assert.ok(
      fs.existsSync(absPath('e2e/training-wave17-interactive.spec.ts')),
      'e2e/training-wave17-interactive.spec.ts must exist',
    );
  }

  // Zero em dashes, zero en dashes, and zero banned colors across ALL new Wave 17 files
  const newWave17Files = [
    'src/lib/training/ploHandTaxonomy.mjs',
    'src/lib/training/pkoBountyIcmEngine.mjs',
    'src/lib/training/multiwayEquityEngine.mjs',
    'src/lib/training/gtoTrainerOutbox.mjs',
    'src/lib/training/wave17Contracts.d.ts',
    'pages/api/training/replay-hand-drill.js',
    'src/components/training/games/ArenaMistakeReviewModal.jsx',
    'src/components/training/games/ArenaExploitDeltaCard.jsx',
    'src/components/training/games/ArenaUtilityToolbar.jsx',
    ...(hasFullScriptsCi ? ['scripts/ci/training-post-deploy-canary.mjs'] : []),
    ...(hasFullE2eCheckout ? ['e2e/training-wave17-interactive.spec.ts'] : []),
  ];

  for (const rel of newWave17Files) {
    assert.ok(fs.existsSync(absPath(rel)), `Expected new Wave 17 file to exist: ${rel}`);
    const src = readText(rel);
    assert.doesNotMatch(src, /\u2014/, `${rel} must contain ZERO em dashes`);
    assert.doesNotMatch(src, /\u2013/, `${rel} must contain ZERO en dashes`);
    assert.doesNotMatch(src, BANNED_COLOR_RE, `${rel} must contain ZERO banned gold/amber/purple/pink hex colors`);
  }
});
