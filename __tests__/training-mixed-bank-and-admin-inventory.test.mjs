import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import TRAINING_LIBRARY from '../src/data/TRAINING_LIBRARY.js';
import { APPROVED_TRAINING_QUESTION_REVIEWS } from '../src/lib/training/approvedQuestionReviews.mjs';
import {
  hasReviewedExerciseBank,
  isReviewedExerciseQuestionId,
  isReviewedExerciseRow,
  reviewedBankComposition,
} from '../src/lib/training/questionReviewGate.mjs';
import { filterCachedRowsForGame } from '../src/lib/training/cacheContract.mjs';
import {
  ORIGINAL_QUESTION_TARGET,
  buildTrainingAdminCoverageSummary,
  searchTrainingReviewInventory,
} from '../src/lib/training/adminReviewInventory.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeSyntheticLedger(entries) {
  return {
    contractVersion: 'training-question-review.1',
    reviews: entries.map((entry, idx) => ({
      reviewId: `rev-test-${idx + 1}`,
      status: 'approved',
      questionFingerprint: String(idx + 1).padStart(64, 'a'),
      reviewedAt: '2026-12-15T00:00:00.000Z',
      reviewer: { id: 'qa-test', name: 'QA Reviewer' },
      evidence: {
        kind: entry.evidenceKind || 'exact_arithmetic',
        reference: 'test://fixture',
        rationale: 'Synthetic contract verification fixture for unit testing.',
        checks: { choices: true, answer: true, explanation: true, source: true },
        ...(entry.artifactChecksum ? { artifactChecksum: entry.artifactChecksum } : {}),
        ...(entry.node ? { node: entry.node } : {}),
      },
      ...entry,
    })),
  };
}

test('reviewedBankComposition distinguishes exercise-only, mixed, and standard banks', () => {
  assert.equal(reviewedBankComposition('cash-001', APPROVED_TRAINING_QUESTION_REVIEWS).mode, 'exercise-only');
  assert.equal(hasReviewedExerciseBank('cash-001', APPROVED_TRAINING_QUESTION_REVIEWS), true);

  assert.equal(reviewedBankComposition('cash-002', APPROVED_TRAINING_QUESTION_REVIEWS).mode, 'standard');
  assert.equal(hasReviewedExerciseBank('cash-002', APPROVED_TRAINING_QUESTION_REVIEWS), false);

  assert.equal(reviewedBankComposition('psy-001', APPROVED_TRAINING_QUESTION_REVIEWS).mode, 'standard');
  assert.equal(reviewedBankComposition('unknown-game', APPROVED_TRAINING_QUESTION_REVIEWS).mode, 'standard');

  const mixedLedger = makeSyntheticLedger([
    { gameId: 'cash-001', questionId: 'curated_cash-001_L1_exercise_01' },
    { gameId: 'cash-001', questionId: 'curated_cash-001_L1_exercise_02' },
    { gameId: 'cash-001', questionId: 'pio31:cash-001:art-1:AsKs', evidenceKind: 'solver_tree' },
  ]);
  const mixed = reviewedBankComposition('cash-001', mixedLedger);
  assert.equal(mixed.mode, 'mixed');
  assert.equal(mixed.totalCount, 3);
  assert.equal(mixed.exerciseCount, 2);
  assert.equal(mixed.nonExerciseCount, 1);
  assert.equal(hasReviewedExerciseBank('cash-001', mixedLedger), false);

  // Revoking the sole solver entry restores exercise-only cleanly.
  const revokedSolverFp = mixedLedger.reviews[2].questionFingerprint;
  const revertedLedger = makeSyntheticLedger([
    ...mixedLedger.reviews,
    {
      gameId: 'cash-001',
      questionId: 'pio31:cash-001:art-1:AsKs',
      questionFingerprint: revokedSolverFp,
      status: 'revoked',
      revocationReason: 'Defect confirmed in test fixture',
    },
  ]);
  const reverted = reviewedBankComposition('cash-001', revertedLedger);
  assert.equal(reverted.mode, 'exercise-only');
  assert.equal(reverted.exerciseCount, 2);
  assert.equal(reverted.nonExerciseCount, 0);
});

test('filterCachedRowsForGame preserves verified exercise rows and prioritizes solver rows in mixed mode', () => {
  const exerciseRow = {
    question_id: 'curated_cash-001_L1_exercise_01',
    engine_type: 'PIO',
    source_classification: 'CURATED',
    question_data: {
      id: 'curated_cash-001_L1_exercise_01',
      gameId: 'cash-001',
      source: 'CURATED_SCENARIO',
      scenario: { isCatalogExercise: true, isConceptQuestion: true },
    },
  };
  const forgedExerciseRow = {
    question_id: 'curated_cash-001_L1_exercise_99',
    engine_type: 'PIO',
    source_classification: 'CURATED',
    question_data: {
      id: 'curated_cash-001_L1_exercise_99',
      gameId: 'cash-003', // Wrong gameId must be rejected
      source: 'CURATED_SCENARIO',
      scenario: { isCatalogExercise: true, isConceptQuestion: true },
    },
  };
  const flopPacket = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/training/reviews/2026-12-13-flop.json'), 'utf8'));
  const realSolverQuestion = flopPacket.packets?.[0]?.question;
  assert.ok(realSolverQuestion?.solverPolicy, 'Expected canonical solver question in 2026-12-13-flop.json');
  const solverRow = {
    question_id: realSolverQuestion.id,
    engine_type: 'PIO',
    source_classification: 'SOLVER_EXACT',
    question_data: realSolverQuestion,
  };

  assert.equal(isReviewedExerciseQuestionId('cash-001', exerciseRow.question_id), true);
  assert.equal(isReviewedExerciseRow(exerciseRow, 'cash-001'), true);
  assert.equal(isReviewedExerciseRow(forgedExerciseRow, 'cash-001'), false);
  assert.equal(isReviewedExerciseRow(solverRow, 'cash-001'), false);

  const filtered = filterCachedRowsForGame(
    [exerciseRow, forgedExerciseRow, solverRow],
    { sourceOfTruth: 'PIO', validatedPioCatalog: true },
    { allowMixedExerciseGameId: 'cash-001' },
  );
  assert.deepEqual(
    filtered.map((r) => r.question_id),
    [realSolverQuestion.id, 'curated_cash-001_L1_exercise_01'],
  );
});

test('buildTrainingAdminCoverageSummary reconciles all 107 production games and report counts', () => {
  const summary = buildTrainingAdminCoverageSummary({
    library: TRAINING_LIBRARY,
    ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
    reportRows: [
      { game_id: 'cash-002', resolved_at: null },
      { game_id: 'cash-002', resolved_at: '2026-12-14T12:00:00.000Z' },
      { game_id: 'mtt-003', resolved_at: null },
    ],
  });

  assert.equal(summary.totals.totalGames, 107);
  assert.equal(summary.totals.playableGames, 107);
  assert.equal(summary.totals.gamesBelowMinimum, 0);
  assert.equal(summary.totals.projectionMismatchCount, 0);
  assert.equal(summary.totals.totalApproved, 3297);
  assert.equal(summary.totals.targetQuestions, ORIGINAL_QUESTION_TARGET);
  assert.equal(summary.totals.gapToTarget, ORIGINAL_QUESTION_TARGET - 3297);
  assert.equal(summary.totals.solverBackedGames, 4);
  assert.equal(summary.totals.sourceTotals.solver_tree, 139);

  const cbet = summary.games.find((g) => g.gameId === 'cash-002');
  assert.equal(cbet.openReportCount, 1);
  assert.equal(cbet.totalReportCount, 2);
  assert.equal(cbet.bankMode, 'standard');
  assert.equal(cbet.sourceBreakdown.solver_tree, 35);

  const bubble = summary.games.find((g) => g.gameId === 'mtt-003');
  assert.equal(bubble.openReportCount, 1);
  assert.equal(bubble.bankMode, 'exercise-only');
});

test('searchTrainingReviewInventory supports shared artifactChecksum lookup and strips answer payloads', () => {
  const solverEntry = APPROVED_TRAINING_QUESTION_REVIEWS.reviews.find(
    (entry) => entry.status === 'approved' && entry.evidence?.kind === 'solver_tree' && entry.evidence?.artifactChecksum,
  );
  assert.ok(solverEntry, 'Expected at least one approved solver_tree entry in production ledger');

  const byArtifact = searchTrainingReviewInventory({
    ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
    artifactChecksum: solverEntry.evidence.artifactChecksum,
    limit: 50,
  });
  assert.ok(byArtifact.totalMatches >= 1);
  for (const item of byArtifact.items) {
    assert.equal(item.artifactChecksum, solverEntry.evidence.artifactChecksum);
    assert.equal('options' in item, false);
    assert.equal('correctAnswer' in item, false);
    assert.equal('explanation' in item, false);
  }

  const byQuery = searchTrainingReviewInventory({
    ledger: APPROVED_TRAINING_QUESTION_REVIEWS,
    gameId: 'cash-002',
    sourceKind: 'solver_tree',
    limit: 10,
    offset: 0,
  });
  assert.equal(byQuery.totalMatches, 35);
  assert.equal(byQuery.items.length, 10);
});

async function loadAdminInventoryHandler({ user, authError = null, authStatus = 200, reportRows = [], reportsError = null }) {
  const filePath = path.join(ROOT, 'pages/api/training/admin-inventory.js');
  const source = fs.readFileSync(filePath, 'utf8');
  const context = vm.createContext({
    console,
    process: { ...process, env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' } },
    URL,
    URLSearchParams,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Error,
    Promise,
  });
  const mod = new vm.SourceTextModule(source, { identifier: filePath, context });
  const fakeSupabase = {
    from() {
      return {
        select() { return this; },
        order() { return this; },
        limit() {
          if (reportsError) return Promise.resolve({ data: null, error: reportsError });
          return Promise.resolve({ data: reportRows, error: null });
        },
      };
    },
  };
  const mocks = {
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async () => ({ user, error: authError, status: authStatus }),
    },
    '../../../src/lib/supabaseServerClient': {
      createClient: () => fakeSupabase,
    },
    '../../../src/lib/apiRateLimit': {
      applyRateLimit: () => true,
      LIMITS: { read: {} },
    },
    '../../../src/utils/trainingApiUtils': {
      withTiming: () => {},
    },
    '../../../src/lib/apiErrorHandler': {
      reportApiError: () => {},
    },
    '../../../src/data/TRAINING_LIBRARY': {
      default: TRAINING_LIBRARY,
    },
    '../../../src/lib/training/approvedQuestionReviews.mjs': {
      APPROVED_TRAINING_QUESTION_REVIEWS,
    },
    '../../../src/lib/training/adminReviewInventory.mjs': {
      buildTrainingAdminCoverageSummary,
      searchTrainingReviewInventory,
    },
  };

  await mod.link(async (specifier) => {
    const mock = mocks[specifier];
    if (!mock) throw new Error(`Unexpected import: ${specifier}`);
    const synth = new vm.SyntheticModule(Object.keys(mock), function init() {
      for (const [k, v] of Object.entries(mock)) this.setExport(k, v);
    }, { context });
    await synth.evaluate();
    return synth;
  });
  await mod.evaluate();
  return mod.namespace.default;
}

function makeRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    headersSent: false,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.headersSent = true; return this; },
  };
  return res;
}

test('admin-inventory API enforces 401/403/405 fail-closed and serves verified admins', async () => {
  // 405 on POST
  const adminHandler = await loadAdminInventoryHandler({
    user: { id: 'admin-1', app_metadata: { role: 'admin' } },
  });
  const res405 = makeRes();
  await adminHandler({ method: 'POST', headers: { authorization: 'Bearer tok' }, query: {} }, res405);
  assert.equal(res405.statusCode, 405);

  // 401 without Bearer token
  const res401 = makeRes();
  await adminHandler({ method: 'GET', headers: {}, query: {} }, res401);
  assert.equal(res401.statusCode, 401);

  // 403 for ordinary player even with forged user_metadata.role
  const playerHandler = await loadAdminInventoryHandler({
    user: { id: 'user-1', user_metadata: { role: 'admin', is_admin: true }, app_metadata: {} },
  });
  const res403 = makeRes();
  await playerHandler({ method: 'GET', headers: { authorization: 'Bearer tok' }, query: {} }, res403);
  assert.equal(res403.statusCode, 403);

  // 200 coverage for verified admin, even when reports table is unavailable
  const degradedHandler = await loadAdminInventoryHandler({
    user: { id: 'admin-1', app_metadata: { is_admin: true } },
    reportsError: { message: 'timeout' },
  });
  const resCoverage = makeRes();
  await degradedHandler({ method: 'GET', headers: { authorization: 'Bearer tok' }, query: { view: 'coverage' } }, resCoverage);
  assert.equal(resCoverage.statusCode, 200);
  assert.equal(resCoverage.body.totals.totalGames, 107);
  assert.equal(resCoverage.body.reportCoverage.available, false);
  assert.equal(resCoverage.body.reportCoverage.sampleCount, null);

  // 200 search for verified admin
  const resSearch = makeRes();
  await adminHandler({
    method: 'GET',
    headers: { authorization: 'Bearer tok' },
    query: { view: 'search', gameId: 'cash-002', sourceKind: 'solver_tree', limit: '5' },
  }, resSearch);
  assert.equal(resSearch.statusCode, 200);
  assert.equal(resSearch.body.totalMatches, 35);
  assert.equal(resSearch.body.items.length, 5);
});
