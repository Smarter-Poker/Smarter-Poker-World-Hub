/**
 * WAVE 20 FORENSIC HARDENING & ANTI-REGRESSION LAW SUITE
 * ============================================================================
 * Permanent, executable regression laws locking every P0/P1 root-cause fix and
 * hardening upgrade landed in Wave 20 across:
 *   Law 1: Exact PKO & Malmuth-Harville ICM Math Fortress
 *   Law 2: PLO Taxonomy, Multiway Equity, Outbox, NL Parser & 5-Pillar Radar
 *   Law 3: Training & OG API Security, Isolation, Provenance & RFC 9110
 *   Law 4: Cross-Surface Training & Personal Assistant UI Wiring
 *   Law 5: Organic Discovery, Poker Math Accuracy, Triple Markdown Parity,
 *          Conflict-Free hreflang, IndexNow, AI Corpora & OpenClaw Ops
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function absPath(rel) {
  return path.join(ROOT, rel);
}

function readText(rel) {
  return fs.readFileSync(absPath(rel), 'utf8');
}

function listJsFiles(dirRel) {
  const out = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(js|jsx|mjs)$/.test(entry.name)) {
        out.push(full);
      }
    }
  }
  walk(absPath(dirRel));
  return out;
}

// ============================================================================
// LAW 1: EXACT PKO & MALMUTH-HARVILLE ICM MATH FORTRESS
// ============================================================================
test('Law 1: Exact PKO & Malmuth-Harville ICM Math Conservation & Monotonicity', async () => {
  const {
    computeMalmuthHarvilleEquities,
    computePkoBountyAdjustment,
    computePkoBubbleFactorMatrix,
  } = await import('../src/lib/training/pkoBountyIcmEngine.mjs');

  // 1a. Eliminated-player payout conservation (P0 bug: 0-stack players previously vanished payouts!)
  const eqWithElim = computeMalmuthHarvilleEquities([50, 50, 0], [60, 40]);
  assert.equal(eqWithElim.length, 3);
  assert.equal(eqWithElim[2], 0, 'Eliminated player must have 0 equity');
  const sumElim = eqWithElim[0] + eqWithElim[1] + eqWithElim[2];
  assert.ok(Math.abs(sumElim - 100) < 1e-6, `Active equities must conserve full prize pool (got ${sumElim})`);
  assert.ok(Math.abs(eqWithElim[0] - 50) < 1e-6 && Math.abs(eqWithElim[1] - 50) < 1e-6);

  // 1b. Exact bitmask DP conservation across n=2..9 (including 9-handed final table)
  const nineStacks = [180, 150, 120, 100, 85, 70, 55, 40, 25];
  const ninePayouts = [300, 200, 140, 100, 75, 55, 45, 35, 25];
  const nineEq = computeMalmuthHarvilleEquities(nineStacks, ninePayouts);
  const nineSum = nineEq.reduce((a, b) => a + b, 0);
  const ninePayoutSum = ninePayouts.reduce((a, b) => a + b, 0);
  assert.ok(
    Math.abs(nineSum - ninePayoutSum) < 1e-4,
    `9-player exact bitmask DP must conserve total payouts (${nineSum} vs ${ninePayoutSum})`,
  );
  // Strictly monotonic equities with strictly monotonic stacks
  for (let i = 0; i < nineEq.length - 1; i += 1) {
    assert.ok(nineEq[i] > nineEq[i + 1], `Larger stack (${nineStacks[i]}) must hold higher ICM equity than smaller stack (${nineStacks[i + 1]})`);
  }

  // 1c. Heads-up zero-bounty exact Bubble Factor === 1.000
  const huZero = computePkoBubbleFactorMatrix([100, 100], [0, 0], [60, 40]);
  assert.ok(
    Math.abs(huZero.matrix[0][1] - 1.0) < 1e-3,
    `Heads-up zero-bounty Bubble Factor must equal 1.000 (got ${huZero.matrix[0][1]})`,
  );

  // 1d. Classic 3-way symmetric ICM Bubble Factor: [50,50,50] / [50,30,20] -> exact 1.333
  const threeWay = computePkoBubbleFactorMatrix([50, 50, 50], [0, 0, 0], [50, 30, 20]);
  assert.ok(
    Math.abs(threeWay.matrix[0][1] - 1.333) < 0.01,
    `3-way [50,50,50]/[50,30,20] pure ICM BF must be ~1.333 (got ${threeWay.matrix[0][1]})`,
  );

  // 1e. Missing bounties must default to 0 (never fake startingBounty!)
  const omittedBounties = computePkoBubbleFactorMatrix([50, 50, 50], [], [50, 30, 20]);
  assert.ok(
    Math.abs(omittedBounties.matrix[0][1] - threeWay.matrix[0][1]) < 1e-6,
    'Omitted bounties array must match explicit zero bounties',
  );

  // 1f. No discontinuous cliff around totalBounties = n * 10; explicit currency unit is smooth & monotonic
  const bfLow = computePkoBubbleFactorMatrix([100, 80, 60], [8, 8, 8], [500, 300, 200], {
    bountyUnit: 'currency',
  }).matrix[0][1];
  const bfMid = computePkoBubbleFactorMatrix([100, 80, 60], [11, 11, 11], [500, 300, 200], {
    bountyUnit: 'currency',
  }).matrix[0][1];
  const bfHigh = computePkoBubbleFactorMatrix([100, 80, 60], [50, 50, 50], [500, 300, 200], {
    bountyUnit: 'currency',
  }).matrix[0][1];
  assert.ok(bfLow >= bfMid && bfMid >= bfHigh, `Bounty currency BF must decrease smoothly with bounty size (${bfLow} >= ${bfMid} >= ${bfHigh})`);
  assert.ok(Math.abs(bfLow - bfMid) < 0.15, `No discontinuous cliff across totalBounties = n * 10 (${bfLow} vs ${bfMid})`);

  // 1g. Eliminated villain (villainStack === 0) must never report coversVillain: true
  const elimVillain = computePkoBountyAdjustment({
    heroStack: 50,
    villainStack: 0,
    villainBounty: 100,
    startingStack: 50,
    startingBounty: 25,
    potSize: 20,
    callAmount: 10,
  });
  assert.equal(elimVillain.coversVillain, false, 'Zero-stack eliminated villain cannot be covered for a bounty');
});

// ============================================================================
// LAW 2: PLO TAXONOMY, MULTIWAY EQUITY, OUTBOX, NL PARSER & 5-PILLAR RADAR
// ============================================================================
test('Law 2: PLO Taxonomy, Multiway, Outbox, NL Parser, Question Contract & 5-Pillar Radar', async () => {
  const { classifyPloHand, PLO_VARIANT_CARD_COUNTS } = await import('../src/lib/training/ploHandTaxonomy.mjs');
  const { computeMultiwayMdfAndDefense, estimateMultiwayHandEquity } = await import('../src/lib/training/multiwayEquityEngine.mjs');
  const outbox = await import('../src/lib/training/gtoTrainerOutbox.mjs');
  const core = await import('../src/lib/training/wave16Core.mjs');
  const { computeLeakIndexFromAnswers, DIAGNOSTIC_PILLARS } = await import('../src/lib/training/wave8Logic.mjs');
  const { validateTrainingQuestion } = await import('../src/lib/training/questionContract.mjs');

  // 2a. Strict PLO variant card counts
  assert.equal(PLO_VARIANT_CARD_COUNTS.plo4, 4);
  assert.equal(PLO_VARIANT_CARD_COUNTS.plo5, 5);
  assert.equal(PLO_VARIANT_CARD_COUNTS.plo6, 6);
  assert.equal(PLO_VARIANT_CARD_COUNTS.plo8, 4);
  const wrongLen = classifyPloHand({ holeCards: ['As', 'Kh', 'Qd', 'Jc'], variant: 'plo5' });
  assert.equal(wrongLen.ok, false, 'PLO5 must reject 4-card hand');

  // 2b. Rainbow flop must NEVER set hasNutFlushBlocker: true
  const rainbowAces = classifyPloHand({
    holeCards: ['As', 'Ah', 'Kd', 'Qc'],
    boardCards: ['Ks', '9d', '4c'],
    variant: 'plo4',
  });
  assert.equal(rainbowAces.hasNutFlushBlocker, false, 'Rainbow flop cannot have a nut flush blocker');

  // 2c. King-high nut flush blocker when Ace of the flush suit is on board
  const kingBlocker = classifyPloHand({
    holeCards: ['Ks', 'Qh', 'Jd', 'Tc'],
    boardCards: ['As', '9s', '4d'],
    variant: 'plo4',
  });
  assert.equal(kingBlocker.hasNutFlushBlocker, true, 'Ks must be recognized as nut flush blocker when As is on two-tone board');

  // 2d. 5/6-card pocket Aces must preserve Aces identity instead of collapsing to pure Rundown
  const plo5Aces = classifyPloHand({
    holeCards: ['As', 'Ah', 'Ks', 'Qh', 'Jc'],
    variant: 'plo5',
  });
  assert.match(String(plo5Aces.bucketLabel || ''), /Aces/i, 'PLO5 double-suited Aces with broadway sidecards must retain Aces identity');

  // 2e. PLO8 live lowEligible vs madeLowNow distinction + cleanWrapOuts
  const plo8Draw = classifyPloHand({
    holeCards: ['As', '2h', '3d', 'Kc'],
    boardCards: ['7s', '4d', 'Qh'],
    variant: 'plo8',
  });
  assert.equal(plo8Draw.lowEligible, true, 'PLO8 A23 on 74Q flop has live low draw');
  assert.equal(plo8Draw.madeLowNow, false, 'PLO8 A23 on 74Q flop does not yet have a made 3-card board low');
  assert.ok('cleanWrapOuts' in plo8Draw && 'nutWrapOuts' in plo8Draw && 'totalWrapOuts' in plo8Draw);

  // 2f. Multiway equity engine edge cases: potBb <= 0, seed = 0, villainRanges
  const zeroPot = computeMultiwayMdfAndDefense({ potBb: 0, betBb: 5, activePlayers: 3 });
  assert.ok(Number.isFinite(zeroPot.aggregateMdfPct) && Number.isFinite(zeroPot.perPlayerMdfPct) && Number.isFinite(zeroPot.potOddsPct));
  assert.equal(zeroPot.aggregateMdfPct, 0, 'potBb <= 0 must return 0 aggregateMdfPct instead of NaN or 100');
  const eqSeed0A = estimateMultiwayHandEquity({ heroCards: ['As', 'Kd'], villainRangesCount: 2, iterations: 200, seed: 0 });
  const eqSeed0B = estimateMultiwayHandEquity({ heroCards: ['As', 'Kd'], villainRangesCount: 2, iterations: 200, seed: 0 });
  const eqDefaultSeed = estimateMultiwayHandEquity({ heroCards: ['As', 'Kd'], villainRangesCount: 2, iterations: 200 });
  assert.equal(eqSeed0A.ok, true);
  assert.equal(eqSeed0A.heroEquityPct, eqSeed0B.heroEquityPct, 'seed=0 must be deterministic');
  assert.notEqual(
    `${eqSeed0A.heroEquityPct}|${eqSeed0A.tiePct}`,
    `${eqDefaultSeed.heroEquityPct}|${eqDefaultSeed.tiePct}`,
    'seed=0 must not be clobbered to the default fallback seed',
  );
  const eqTightVillain = estimateMultiwayHandEquity({
    heroCards: ['As', 'Kd'],
    villainRangesCount: 1,
    iterations: 200,
    seed: 42,
    villainRanges: [['AA', 'KK', 'QQ']],
  });
  const eqAtcVillain = estimateMultiwayHandEquity({
    heroCards: ['As', 'Kd'],
    villainRangesCount: 1,
    iterations: 200,
    seed: 42,
  });
  assert.equal(eqTightVillain.ok, true);
  assert.ok(
    eqTightVillain.heroEquityPct < eqAtcVillain.heroEquityPct - 15,
    `AKo must have much lower equity vs {AA,KK,QQ} (${eqTightVillain.heroEquityPct}%) than vs ATC (${eqAtcVillain.heroEquityPct}%)`,
  );

  // 2g. Outbox cross-user isolation, empty idempotencyKey fallback, >50 capacity
  const storeMap = new Map();
  const mockStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => storeMap.set(k, String(v)),
    removeItem: (k) => storeMap.delete(k),
  };
  outbox.enqueueOutboxAnswer('user-a', { userId: 'user-b', idempotencyKey: 'k-cross', questionId: 'q1', action: 'call' }, 50, mockStorage);
  assert.equal(outbox.loadTrainingOutbox('user-a', null, mockStorage).length, 0, 'Cross-user entry must be rejected');
  outbox.enqueueOutboxAnswer('user-a', { userId: 'user-a', idempotencyKey: '', submissionId: 'sub-fallback-1', questionId: 'q1', action: 'call' }, 50, mockStorage);
  const loadedA = outbox.loadTrainingOutbox('user-a', null, mockStorage);
  assert.equal(loadedA.length, 1, 'Empty idempotencyKey must fall back to submissionId');
  assert.equal(loadedA[0].submissionId, 'sub-fallback-1');
  outbox.removeOutboxEntry('user-a', 'sub-fallback-1', null, mockStorage);
  assert.equal(outbox.loadTrainingOutbox('user-a', null, mockStorage).length, 0, 'removeOutboxEntry must match submissionId fallback key');
  const many = Array.from({ length: 65 }, (_, idx) => ({
    userId: 'user-c',
    idempotencyKey: `k-${idx}`,
    questionId: `q-${idx}`,
    enqueuedAt: Date.now(),
  }));
  outbox.saveTrainingOutbox('user-c', many, 100, mockStorage);
  assert.equal(outbox.loadTrainingOutbox('user-c', null, mockStorage).length, 65, 'loadTrainingOutbox must not hard-truncate at 50 when maxItems is null');

  // 2h. useGTOTrainer.js no stale flush clobber & preserves 401/408/429
  const hookSrc = readText('src/hooks/useGTOTrainer.js');
  assert.match(hookSrc, /removeOutboxEntry|loadTrainingOutbox/, 'useGTOTrainer must update live outbox without stale snapshot overwrite');
  // TRAINING-REQUEST-CAPS-1 (2026-12-20): the re-send loop moved out of the hook into the paced sender so a
  // refusal stops the run and waits for Retry-After. 401 and 408 are still retained by the
  // status test; 429 is retained by the branch that stops the run before any removal.
  const outboxSenderSrc = readText('src/lib/training/answerRecordingTransport.mjs');
  assert.match(hookSrc, /return flushAnswerOutbox\(trainingFetchFn, activeUserId, options\);/, 'useGTOTrainer must re-send queued answers through the paced sender');
  assert.match(outboxSenderSrc, /response\.status !== 401\s*&& response\.status !== 408;/, 'the outbox sender must retain entries on 401/408');
  assert.match(outboxSenderSrc, /if \(response\.status === 429\) \{\s*pacer\.gate\.close\(await refusalWaitMs\(response\)\);\s*break;\s*\}/, 'the outbox sender must retain entries on 429 and stop the run');

  // 2i. wave16Core NL parser & single-sided nut share fix
  const compactBoard = core.parseLivePokerNaturalLanguage('Hero BTN opens 2.5bb, BB calls. Flop Ks9d4c, hero bets 1/2 pot.');
  assert.equal(compactBoard.board.length, 3, 'Compact 6-char board Ks9d4c must parse cleanly');
  assert.notEqual(compactBoard.stakes, '1/2', '"1/2 pot" must not be misread as 1/2 stakes');
  const bet255 = core.parseLivePokerNaturalLanguage('Flop K♠ 9♦ 4♣, villain bets 255 into $55 pot.');
  assert.equal(bet255.board.length, 3, 'Unicode suit board K♠ 9♦ 4♣ must parse cleanly');
  assert.notEqual(bet255.heroHand, '55', '"$55 pot" or "bets 255" must not be misread as pocket 55');
  const singleSidedNut = core.computeRangeAdvantageAndEQR({
    oopEquityPct: 50,
    ipEquityPct: 50,
    ipNutSharePct: 35,
    isInPosition: true,
  });
  assert.equal(singleSidedNut.nutAdvantageLeader, 'EVEN', 'Single-sided ipNutSharePct without oopNutSharePct must resolve to EVEN, never invert to OOP');

  // 2j. questionContract rejects empty strings and booleans in actionEVs & evLoss
  const badEvQuestion = {
    id: 'q-bad-ev',
    gameId: 'cash-001',
    question: 'Hero faces a c-bet on Ks 9d 4c. Best GTO action?',
    correctAnswer: 'Call',
    options: ['Fold', 'Call', 'Raise'],
    actionEVs: { Fold: 0, Call: '', Raise: true },
    evLoss: '',
  };
  const contractRes = validateTrainingQuestion(badEvQuestion);
  assert.equal(contractRes.valid, false, 'Empty string or boolean in actionEVs/evLoss must fail questionContract');

  // 2k. wave8Logic 5th ICM pillar
  assert.ok(DIAGNOSTIC_PILLARS.some((p) => /icm/i.test(p.id)), 'DIAGNOSTIC_PILLARS must include MTT/ICM pillar');
  const diag = computeLeakIndexFromAnswers([
    { game_id: 'mtt-001', is_correct: true, ev_loss: 0.05 },
    { game_id: 'mtt-010', is_correct: false, ev_loss: 0.45 },
    { game_id: 'cash-001', is_correct: true, ev_loss: 0.0 },
  ]);
  assert.ok(diag.byPillar && diag.byPillar.icm && diag.byPillar.icm.hands === 2, 'computeLeakIndexFromAnswers must compute real 5th icm pillar');
  assert.equal(diag.icmPillar.accuracyPct, 50, '5th icmPillar must compute real accuracy from MTT/ICM answers');
});

// ============================================================================
// LAW 3: TRAINING & OG API SECURITY, ISOLATION, PROVENANCE & RFC 9110
// ============================================================================
test('Law 3: Training & OG API Security, User Scoping, Provenance & RFC 9110 Compliance', () => {
  const opsFunnel = readText('pages/api/training/ops-funnel.js');
  assert.match(opsFunnel, /user_id/, 'ops-funnel.js must scope non-admin queries to user.id');
  assert.match(opsFunnel, /TRAINING_JOURNEY_STAGES|decision-ready/, 'ops-funnel.js must align with canonical journey stages and decision-ready latency');

  const replay = readText('pages/api/training/replay-hand-drill.js');
  assert.match(replay, /artifactId/, 'replay-hand-drill.js must emit artifactId on sister drillHref');
  assert.match(replay, /syncedHandVerified/, 'replay-hand-drill.js must gate syncedHandId on syncedHandVerified');
  assert.match(replay, /readPioV31Spot|validateSolverRowIdentity/, 'replay-hand-drill.js must validate sister spots via Pio V31 solver identity');

  const roi = readText('pages/api/training/roi-correlation.js');
  assert.match(roi, /useEvMetric\s*\?\s*-Number\(w\.avgEvLossBb\)\s*:\s*Number\(w\.accuracyPct\)/, 'roi-correlation.js must not mix -avgEvLossBb and accuracyPct in one Pearson series');

  const prefs = readText('pages/api/training/preferences.js');
  assert.match(prefs, /existingPrefs|existingRow|merge/i, 'preferences.js must deep-merge partial updates with existing DB row');

  const coachAssign = readText('pages/api/training/coach-assignments.js');
  assert.match(coachAssign, /groupId|group_id/, 'coach-assignments.js must support groupId filtering');
  assert.match(coachAssign, /progress/, 'coach-assignments.js must accept progress on PATCH');

  const rangeLib = readText('pages/api/training/range-library.js');
  assert.match(rangeLib, /UTG\+2/, 'range-library.js must support UTG+2');
  assert.match(rangeLib, /Object\.keys\([^)]*\)\.length\s*===?\s*0|empty/i, 'range-library.js must reject empty grids');

  const browse = readText('pages/api/training/browse-solutions.js');
  assert.match(browse, /W\//, 'browse-solutions.js must strip RFC 9110 weak ETag W/ prefix');

  const sotd = readText('pages/api/training/spot-of-the-day.js');
  assert.match(sotd, /rendezvous|highestRandomWeight|hrw|score/i, 'spot-of-the-day.js must use Rendezvous/HRW daily hashing');

  for (const ogRel of ['pages/api/og/training-diagnostic-card.js', 'pages/api/og/training-daily-card.js']) {
    const src = readText(ogRel);
    assert.match(src, /default-src 'none';\s*sandbox/i, `${ogRel} must emit strict SVG Content-Security-Policy sandbox`);
    assert.match(src, /nosniff/i, `${ogRel} must emit X-Content-Type-Options: nosniff`);
  }
  const diagOg = readText('pages/api/og/training-diagnostic-card.js');
  assert.match(diagOg, /Calibrating/, 'training-diagnostic-card.js must show Calibrating when bb100 is omitted');
  const dailyOg = readText('pages/api/og/training-daily-card.js');
  assert.match(dailyOg, /getTodayCST/, 'training-daily-card.js must use CST date helper');
});

// ============================================================================
// LAW 4: CROSS-SURFACE TRAINING & PERSONAL ASSISTANT UI WIRING
// ============================================================================
test('Law 4: Cross-Surface Training & PA UI Wiring, Permalinks & Zero Signed-Out 401s', () => {
  // Signed-out auth guards on Training & PA pages
  for (const rel of [
    'pages/hub/training/equity-calculator.js',
    'pages/hub/training/custom-solve.js',
    'pages/hub/training/pvp-lobby.js',
    'pages/hub/training/multi-table.js',
    'pages/hub/training/coach-mode.js',
    'pages/hub/training/hand-history-upload.js',
    'pages/hub/training/preflop-charts.js',
  ]) {
    const src = readText(rel);
    assert.match(src, /getFreshAccessToken/, `${rel} must guard authed API calls with getFreshAccessToken`);
  }

  const leaksSrc = readText('pages/hub/personal-assistant/leaks.js');
  assert.doesNotMatch(leaksSrc, /\bgetAccessToken\b/, 'personal-assistant/leaks.js must not reference deprecated getAccessToken');
  assert.match(leaksSrc, /from=leak-finder/, 'personal-assistant/leaks.js must carry leak-finder provenance to Arena');
  assert.match(leaksSrc, /returnTo/, 'personal-assistant/leaks.js must include returnTo param');

  const paIndex = readText('pages/hub/personal-assistant/index.js');
  assert.match(paIndex, /fetchPriority=["']high["']/, 'personal-assistant/index.js must use camelCase fetchPriority="high"');

  // Permalink hydration & cross-surface routing
  const eqCalc = readText('pages/hub/training/equity-calculator.js');
  assert.match(eqCalc, /markdownUrl/, 'equity-calculator.js must expose markdownUrl');
  assert.match(eqCalc, /\bq\.hands\b|query\.hands|params\.get\(['"]hands['"]\)/, 'equity-calculator.js must hydrate hands= permalink');

  const icmCalc = readText('pages/hub/training/icm-calculator.js');
  assert.match(icmCalc, /pko|bounty/i, 'icm-calculator.js must serialize/hydrate PKO permalink params');

  const spotLab = readText('pages/hub/training/spot-lab.js');
  assert.match(spotLab, /scenarioHash/, 'spot-lab.js must hydrate scenarioHash query param');

  const studyGroup = readText('pages/hub/training/study-group.js');
  assert.match(studyGroup, /pinSpot/, 'study-group.js must hydrate pinSpot query param');

  const weakness = readText('pages/hub/training/weakness-scanner.js');
  assert.match(weakness, /exploitArchetype=/, 'weakness-scanner.js must pass exploitArchetype= to Arena');
  const arenaPage = readText('pages/hub/training/arena/[gameId].js');
  assert.match(arenaPage, /query\.exploit/, 'arena/[gameId].js must accept exploit alias alongside exploitArchetype');

  const customSolve = readText('pages/hub/training/custom-solve.js');
  for (const variant of ['PLO4', 'PLO5', 'PLO6', 'PLO8']) {
    assert.match(customSolve, new RegExp(variant), `custom-solve.js must expose ${variant} selector`);
  }

  const diagPage = readText('pages/hub/training/diagnostic.js');
  assert.match(diagPage, /icm/i, 'diagnostic.js must wire 5th ICM radar pillar');

  const exploitCard = readText('src/components/training/games/ArenaExploitDeltaCard.jsx');
  assert.doesNotMatch(exploitCard, /\+\$\{[^}]*evGain/, 'ArenaExploitDeltaCard must never render +-0.25 double sign');

  const mistakeModal = readText('src/components/training/games/ArenaMistakeReviewModal.jsx');
  assert.match(mistakeModal, /Escape/, 'ArenaMistakeReviewModal must handle Escape key natively');
});

// ============================================================================
// LAW 5: ORGANIC DISCOVERY, POKER MATH, TRIPLE MARKDOWN PARITY & INDEXNOW
// ============================================================================
test('Law 5: SEO Launchers, Poker Math Accuracy, Triple Markdown Parity, hreflang & IndexNow', async () => {
  // 5a. Zero broken legacy url=/topic= props on AiPromptLauncher / CitationBacklinkBox across all pages/
  const pageFiles = listJsFiles('pages');
  for (const file of pageFiles) {
    const src = fs.readFileSync(file, 'utf8');
    if (src.includes('<AiPromptLauncher') || src.includes('<CitationBacklinkBox')) {
      const blocks = src.match(/<(?:AiPromptLauncher|CitationBacklinkBox)[\s\S]*?\/>/g) || [];
      for (const block of blocks) {
        assert.doesNotMatch(
          block,
          /\b(?:url|topic)=/,
          `${path.relative(ROOT, file)} passes broken legacy url=/topic= prop to AiPromptLauncher or CitationBacklinkBox`,
        );
      }
    }
  }
  const launcherSrc = readText('src/components/seo/AiPromptLauncher.js');
  assert.match(launcherSrc, /isBareOrigin[\s\S]{0,160}llms\.txt/, 'AiPromptLauncher must guard bare origin from generating https://smarter.poker.md');

  // 5b. Club Arena plain <a> anchor in compare/[slug].js + tool-card.js explicit override
  const compareSlug = readText('pages/compare/[slug].js');
  assert.match(compareSlug, /href === ['"]\/hub\/club-arena['"]|\/hub\/club-arena/, 'compare/[slug].js must render plain <a> for /hub/club-arena');
  const toolCardApi = readText('pages/api/og/tool-card.js');
  assert.match(toolCardApi, /customTitle\s*=\s*stripUnsafeText\(getParam\('title'\)\)/, 'tool-card.js must allow explicit title/subtitle/badge overrides');
  assert.match(toolCardApi, /customSubtitle\s*=\s*stripUnsafeText\(getParam\('subtitle'\)\)/, 'tool-card.js must allow explicit subtitle override');
  assert.match(toolCardApi, /customBadge\s*=\s*stripUnsafeText\(getParam\('badge'\)\)/, 'tool-card.js must allow explicit badge override');

  // 5c. All 12 Push/Fold spots (24 ranges): exact 1326-combo percentage & monotonicity + 13x13 grid
  const { PUSH_FOLD_SPOTS, parsePushFoldRangeSet } = await import('../src/content/tools/pushFoldSpots.mjs');
  assert.equal(PUSH_FOLD_SPOTS.length, 12);
  for (const spot of PUSH_FOLD_SPOTS) {
    for (const [label, rangeStr, statedPct] of [
      ['shove', spot.shoveRange, spot.shovePct],
      ['bbCall', spot.bbCallRange, spot.bbCallPct],
    ]) {
      const hands = parsePushFoldRangeSet(rangeStr);
      let combos = 0;
      for (const h of hands) {
        if (h.length === 2) combos += 6;
        else if (h.endsWith('s')) combos += 4;
        else if (h.endsWith('o')) combos += 12;
      }
      const exactPct = (combos / 1326) * 100;
      const numericStated = parseFloat(String(statedPct));
      assert.ok(
        Number.isFinite(numericStated) && Math.abs(exactPct - numericStated) <= 0.15,
        `${spot.slug} ${label}Pct mismatch: stated ${statedPct} vs exact ${exactPct.toFixed(2)}% (${combos}/1326 combos)`,
      );
    }
    assert.doesNotMatch(JSON.stringify(spot), /\/hub\/training\/plo-trainer/, `${spot.slug} must not link to nonexistent /hub/training/plo-trainer`);
  }
  const pfPage = readText('pages/tools/push-fold/[slug].js');
  assert.match(pfPage, /PUSH_FOLD_MATRIX_RANKS/, 'push-fold/[slug].js must render SSR 13x13 Nash Hand Grid');

  // 5d. All 12 PLO Matchup spots: zero duplicate cards, equity sum === 100, exact rainbow AA72r & 5-card PLO5
  const { PLO_MATCHUP_SPOTS } = await import('../src/content/tools/ploMatchupSpots.mjs');
  assert.equal(PLO_MATCHUP_SPOTS.length, 12);
  for (const spot of PLO_MATCHUP_SPOTS) {
    const allCards = [...spot.heroCards, ...spot.villainCards, ...(spot.boardCards || [])];
    assert.equal(new Set(allCards).size, allCards.length, `${spot.slug} contains duplicate cards: ${allCards.join(', ')}`);
    const sum = spot.heroEquityPct + spot.villainEquityPct + spot.tiePct;
    assert.ok(Math.abs(sum - 100) <= 0.15, `${spot.slug} equity sum must be 100% (got ${sum})`);
  }
  const aa72r = PLO_MATCHUP_SPOTS.find((s) => s.slug === 'plo4-double-suited-rundowns');
  assert.equal(new Set(aa72r.villainCards.map((c) => c[1])).size, 4, 'plo4-double-suited-rundowns AA72r must be true 4-suit rainbow');
  const plo5Spot = PLO_MATCHUP_SPOTS.find((s) => s.slug === 'plo4-vs-plo5-equity-run-closer');
  assert.equal(plo5Spot.heroCards.length, 5, 'plo4-vs-plo5-equity-run-closer must use a 5-card PLO5 hand');
  const ploPage = readText('pages/tools/plo-matchups/[slug].js');
  assert.match(ploPage, /hands=/, 'plo-matchups/[slug].js must forward hands= in equityUrl');

  // 5e. Triple Markdown parity + Edge CDN Cache + hreflang conflict fix
  const nextCfg = readText('next.config.js');
  for (const routeToken of [
    '/tools/plo-matchups/:slug',
    '/tools/push-fold/:slug',
    '/hub/personal-assistant/review',
    '/es/poker-academy',
    '/pt/poker-academy',
    '/research/2027-us-live-poker-room-and-tournament-index',
    '/hub/training/gto-vs-exploitative',
    '/hub/personal-assistant/leaks',
  ]) {
    assert.ok(nextCfg.includes(routeToken), `next.config.js must configure ${routeToken}`);
  }
  const vercelCfg = JSON.parse(readText('vercel.json'));
  assert.ok((vercelCfg.crons || []).length <= 16, 'vercel.json must stay at or below 16 crons');
  const vercelHeadersStr = JSON.stringify(vercelCfg.headers || []);
  assert.ok(vercelHeadersStr.includes('/hub/training/gto-vs-exploitative'));
  assert.ok(vercelHeadersStr.includes('/hub/personal-assistant/leaks'));

  const seoHeadSrc = readText('src/components/seo/SEOHead.js');
  assert.match(seoHeadSrc, /suppressDefaultHreflang|disableDefaultHreflang/, 'SEOHead.js must suppress conflicting en-US/x-default hreflang on localized routes');

  // 5f. IndexNow chunking + timeout + results + 502 fail-closed + OpenClaw registration
  const { submitToIndexNow, INDEXNOW_MAX_BATCH_SIZE } = await import('../src/lib/seo/indexingService.mjs');
  assert.equal(INDEXNOW_MAX_BATCH_SIZE, 10000);
  const dryRes = await submitToIndexNow(['https://smarter.poker/tools'], { dryRun: true });
  assert.equal(dryRes.ok, true);
  assert.ok(Array.isArray(dryRes.results), 'submitToIndexNow must return results array');

  const cronIndexNow = readText('pages/api/cron/seo-indexnow.js');
  assert.ok(cronIndexNow.includes('sitemap-authority.xml'), 'seo-indexnow cron must include sitemap-authority.xml');
  assert.ok(cronIndexNow.includes('sitemap-learn.xml'), 'seo-indexnow cron must include sitemap-learn.xml');
  assert.match(cronIndexNow, /502/, 'seo-indexnow cron must return 502 if all sitemap fetches fail');

  const openclaw = readText('scripts/openclaw-cron-dispatcher.py');
  assert.ok(openclaw.includes("'/api/cron/seo-indexnow'"), 'OpenClaw dispatcher must register /api/cron/seo-indexnow in CRITICAL_JOBS and JOB_TIMEOUTS');

  // 5g. Freshness ledger real SHA-256 (zero toy hashes) + RAG chunks dynamic counts
  const freshness = readText('pages/api/ai/freshness-ledger.js');
  assert.match(freshness, /createHash\(['"]sha256['"]\)/, 'freshness-ledger.js must compute real SHA-256 digests');
  assert.doesNotMatch(freshness, /a1b2c3d4|deadbeef|1234567890abcdef/i, 'freshness-ledger.js must contain zero toy placeholder hashes');

  const ragChunks = readText('pages/api/ai/rag-chunks.js');
  assert.doesNotMatch(ragChunks, /category_counts\s*=\s*\{\s*[\r\n]+\s*[a-z_]+:\s*\d+/i, 'rag-chunks.js must compute category_counts dynamically from allChunks');
});
