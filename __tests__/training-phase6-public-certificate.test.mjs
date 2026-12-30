import { buildEvArithmeticQuestion } from '../src/lib/training/evArithmetic.mjs';
import { buildComboArithmeticQuestion } from '../src/lib/training/comboArithmetic.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateConfig, AUDIT_UUID, collectPublic } from '../scripts/ci/training-phase6-public-certificate.mjs';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { verifyCatalogDisplay, catalogReviewFiles, readFlopExplanation, verifyCatalogFlop, verifyCatalogConcept, assertCatalogRecovery, checkStrategyReveal, orderCatalogGames, selectCatalogGames, summarizeCatalogTimeout } from '../scripts/ci/training-catalog-live.mjs';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { collectCourseViewReceipts, verifyLessonCoverage } from '../scripts/ci/academy-mobile-lessons.mjs';
import { openWarmupProgress } from '../scripts/qa/academy-mobile-assessments.mjs';
import { readDeploymentIdentity } from '../scripts/training-phase6-production-delivery-attestation.mjs';
import { planCatalogResume } from '../scripts/ci/training-catalog-resume.mjs';
import {
  buildTrainingReleaseJobs, resolveTrainingReleasePlan, validateTrainingReleaseRequest,
  writeTrainingReleaseOutputs,
} from '../scripts/ci/training-catalog-release-plan.mjs';
import { lessons, buildCatalogExercise } from '../src/lib/training/catalogExercises.mjs';
import { historicalCatalogMathProof, catalogMathProof, completeCatalogMathProof, requiresCatalogMathProof } from '../scripts/ci/training-catalog-math-proof.mjs';
import {
  buildClockManagementDrill, buildLateRegIcmDrill,
  buildMultiwayPostflopDrill, buildPlo4CashMathDrill,
} from '../src/lib/training/deterministicMathGames.mjs';
import { formatTrainingQuestionPrompt } from '../src/lib/training/formatQuestionPrompt.mjs';
const base = { GITHUB_REF: 'refs/heads/main', GITHUB_SHA: 'a'.repeat(40), EXPECTED_SHA: 'a'.repeat(40), TEST_USER_EMAIL: 'configured', TEST_USER_PASSWORD: 'fixture', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture', NEXT_PUBLIC_SUPABASE_URL: 'https://kuklfnapbkmacvwxktbh.supabase.co', RUNNER_TEMP: '/fixture', PUBLIC_EVIDENCE: '/fixture/public.json', DEPLOYMENT_URL: 'https://hub-vanguard-abc-smarter-poker.vercel.app' };
test('fixed designated audit identity and refusal boundaries', () => {
  assert.equal(validateConfig(base).expectedSha, base.EXPECTED_SHA);
  // The Academy runs as the isolated learner: its own credential, never TEST_USER_*.
  const academyEnv = { ...base, TEST_USER_EMAIL: '', TEST_USER_PASSWORD: '', ACADEMY_QA_SESSION_FILE: '/fixture/session.json' };
  assert.equal(validateConfig({ ...academyEnv, TRAINING_VERIFICATION: 'academy' }).expectedSha, base.EXPECTED_SHA);
  assert.equal(validateConfig({ ...academyEnv, TRAINING_VERIFICATION: 'academy' }).academy, true);
  assert.throws(() => validateConfig({ ...academyEnv, TRAINING_VERIFICATION: 'academy', TRAINING_GAME_IDS: 'cash-001' }), /game filters/);
  assert.doesNotThrow(() => validateConfig({ ...academyEnv, TRAINING_VERIFICATION: 'academy-full' }));
  assert.throws(() => validateConfig({ ...base, TRAINING_VERIFICATION: 'academy-full' }), /ACADEMY_QA_SESSION_FILE required/);
  assert.equal(AUDIT_UUID, '2d1cd6c3-5700-4af9-a271-d4863fdab20d');
  for (const changed of [{ GITHUB_REF: 'refs/heads/feature' }, { EXPECTED_SHA: 'b'.repeat(40) }, { TEST_USER_PASSWORD: '' }, { NEXT_PUBLIC_SUPABASE_URL: 'https://other.supabase.co' }, { DEPLOYMENT_URL: 'https://example.com' }]) assert.throws(() => validateConfig({ ...base, ...changed }));
});
test('actual identity mismatch refuses collector and removes private session directory', async () => {
  const dir = await mkdtemp(join(process.cwd(), '.public-certificate-test-'));
  let called = false;
  try {
    await assert.rejects(collectPublic({ ...base, RUNNER_TEMP: dir }, {
      createClient: () => ({ auth: {
        signInWithPassword: async () => ({ data: { session: { access_token: 'fixture' } } }),
        getUser: async () => ({ data: { user: { id: 'owner-not-audit', email: base.TEST_USER_EMAIL } } }),
      } }),
      collect: async () => { called = true; },
    }), /designated audit identity mismatch/);
    assert.equal(called, false);
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test('workflow connects maintained public collector without exporting session or declaring admin success', () => {
  const workflow = readFileSync(new URL('../.github/workflows/training-phase6-public-certificate.yml', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../scripts/ci/training-phase6-public-certificate.mjs', import.meta.url), 'utf8');
  assert.match(workflow, /node scripts\/ci\/training-phase6-public-certificate.mjs/);
  assert.match(workflow, /vars.TEST_USER_EMAIL \|\| secrets.TEST_USER_EMAIL/);
  assert.match(workflow, /verify_recovery:[\s\S]*?type: boolean/);
  assert.match(workflow, /REQUESTED_VERIFY_RECOVERY: \$\{\{ inputs.verify_recovery \}\}/);
  assert.match(workflow, /TRAINING_VERIFY_RECOVERY: \$\{\{ matrix.verify_recovery \}\}/);
  assert.match(workflow, /push:\s+branches: \[main\]\s+paths: \['\.github\/training-release-verification\.json'\]/);
  assert.match(workflow, /test "\$GITHUB_REF_PROTECTED" = true/);
  assert.match(workflow, /request_file=\.github\/training-release-verification\.json/);
  assert.match(workflow, /git diff --name-only HEAD\^1 HEAD -- "\$request_file"/);
  assert.match(workflow, /\[ "\$previous" = "\$requested" \]/);
  assert.match(workflow, /group: training-phase6-public-certificate\s+cancel-in-progress: false/);
  assert.match(workflow, /fail-fast: false\s+max-parallel: 1/);
  assert.match(workflow, /name: training-phase6-public-\$\{\{ github.run_id \}\}-\$\{\{ github.run_attempt \}\}\$\{\{ matrix.artifact_suffix \}\}/);
  assert.match(source, /auth.getUser/);
  assert.match(source, /mode: 0o600/);
  assert.match(source, /runProductionDeliveryAttestation/);
  assert.match(source, /await rm\(privateDir/);
  // The Academy mint step alone may hold the service credential.
  const publicSteps = workflow.split(/\n      - /).filter((step) => !/academy-qa-learner\.mjs mint-session/.test(step)).join('\n');
  assert.doesNotMatch(publicSteps, /path:.*state|ADMIN_DATABASE|SERVICE_ROLE/);
  assert.doesNotMatch(source, /releaseGateReady\s*[:=]\s*true/);
  const safety = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  assert.match(safety, /run: node --test __tests__\/training-phase6-public-certificate\.test\.mjs/);
});

test('catalog verification uses the designated browser session and never invokes the authority collector', async () => {
  const dir = await mkdtemp(join(process.cwd(), '.catalog-certificate-test-'));
  const payload = Buffer.from(JSON.stringify({ sub: AUDIT_UUID })).toString('base64url');
  const session = { access_token: 'header.' + payload + '.fixture', refresh_token: 'fixture', user: { id: AUDIT_UUID } };
  const origin = new URL(base.DEPLOYMENT_URL).origin;
  try {
    const result = await collectPublic({ ...base, RUNNER_TEMP: dir, TRAINING_VERIFICATION: 'catalog' }, {
      createClient: () => ({ auth: {
        signInWithPassword: async () => ({ data: { session } }),
        getUser: async () => ({ data: { user: { id: AUDIT_UUID, email: base.TEST_USER_EMAIL } } }),
      } }),
      collect: () => assert.fail('catalog path must not run the authority cohort'),
      verifyCatalog: async ({ state, expectedSha, origin: receivedOrigin }) => {
        assert.equal(receivedOrigin, origin);
        assert.equal(expectedSha, base.EXPECTED_SHA);
        assert.equal(state.origins[0].origin, 'https://smarter.poker');
        assert.equal(JSON.parse(state.origins[0].localStorage[0].value).user.id, AUDIT_UUID);
        assert.ok(state.origins[0].localStorage.some(item => item.name === `sp_firstrun_notif_v2_${AUDIT_UUID}`));
        return 'catalog';
      },
    });
    assert.equal(result, 'catalog');
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('public catalog identity requires the same expected deployment and source revision', async () => {
  const expectedDeploymentOrigin = base.DEPLOYMENT_URL;
  const health = {
    status: 'ok', commitSha: base.EXPECTED_SHA, version: base.EXPECTED_SHA,
    deploymentUrl: new URL(expectedDeploymentOrigin).host, deploymentId: 'dpl_expected',
    checks: { db: { status: 'ok' }, trainingGradingReceipt: { status: 'ok' } },
  };
  const approve = await readDeploymentIdentity('https://smarter.poker', base.EXPECTED_SHA, {
    expectedDeploymentOrigin,
    fetchFn: async (url, options) => {
      assert.equal(new URL(url).origin, 'https://smarter.poker');
      assert.deepEqual(options.headers, { 'cache-control': 'no-cache' });
      return Response.json(health);
    },
  });
  assert.equal(approve.deploymentUrl, expectedDeploymentOrigin);
  await assert.rejects(readDeploymentIdentity('https://smarter.poker', base.EXPECTED_SHA, {
    expectedDeploymentOrigin,
    fetchFn: async () => Response.json({ ...health, deploymentUrl: 'hub-vanguard-different-smarter-poker.vercel.app' }),
  }), /different immutable deployment/);
});

test('catalog verifies one entry per category first and preserves the full remainder', () => {
  const games = [
    { id: 'mtt-001', category: 'MTT' },
    { id: 'mtt-002', category: 'MTT' },
    { id: 'cash-001', category: 'CASH' },
    { id: 'psy-001', category: 'PSYCHOLOGY' },
    { id: 'cash-002', category: 'CASH' },
  ];
  const { categoryStarters, gamesInOrder } = orderCatalogGames(games);
  assert.deepEqual(categoryStarters.map(game => game.id), ['mtt-001', 'cash-001', 'psy-001']);
  assert.deepEqual(gamesInOrder.map(game => game.id), ['mtt-001', 'cash-001', 'psy-001', 'mtt-002', 'cash-002']);
});

test('results follow-ups can select exact canonical games without dropping unknown IDs', () => {
  const games = [{ id: 'mtt-001' }, { id: 'cash-001' }, { id: 'psy-001' }];
  assert.deepEqual(selectCatalogGames(games, 'cash-001, mtt-001'), games.slice(0, 2));
  assert.deepEqual(selectCatalogGames(games, ''), games);
  assert.throws(() => selectCatalogGames(games, 'cash-001,cash-001'), /duplicate/);
  assert.throws(() => selectCatalogGames(games, 'cash-001,missing'), /unknown/);
  assert.throws(() => validateConfig({ ...base, TRAINING_GAME_IDS: 'cash-001' }), /game filters/);
  assert.doesNotThrow(() => validateConfig({ ...base, TRAINING_GAME_IDS: 'cash-001', TRAINING_VERIFICATION: 'results-mobile' }));
});

test('recovery is opt-in and requires explicitly selected results games', () => {
  assert.equal(validateConfig(base).verifyRecovery, false);
  const recovery = { ...base, TRAINING_VERIFY_RECOVERY: 'true' };
  assert.throws(() => validateConfig(recovery), /results mode and explicit game IDs/);
  assert.throws(() => validateConfig({ ...recovery, TRAINING_VERIFICATION: 'results-desktop' }), /explicit game IDs/);
  const selected = { ...recovery, TRAINING_VERIFICATION: 'results-mobile', TRAINING_GAME_IDS: 'psy-001' };
  assert.equal(validateConfig(selected).verifyRecovery, true);
  assert.throws(() => validateConfig({ ...selected, TRAINING_VERIFY_RECOVERY: 'yes' }), /must be a boolean/);
});

test('recovery certificates require the same signed hand, saved result and original award', () => {
  const identity = { attemptId: 'expected-attempt', sessionId: 'expected-nonce', gameId: 'psy-001' };
  const open = {
    ...identity, success: true, state: 'open', targetHands: 20,
    answeredHands: 19, nextHandOrdinal: 20, answers: Array(19).fill({}),
    questions: [{ _gradingContext: { ...identity, receipt: 'fixture', handOrdinal: 20, decisionOrdinal: 1 } }],
  };
  assert.doesNotThrow(() => assertCatalogRecovery(open, identity, { completed: false }));
  assert.throws(() => assertCatalogRecovery({ ...open, attemptId: 'new-attempt' }, identity, { completed: false }), /original/);
  assert.throws(() => assertCatalogRecovery({ ...open, sessionId: 'new-nonce' }, identity, { completed: false }), /original/);
  assert.throws(() => assertCatalogRecovery({ ...open, nextHandOrdinal: 19 }, identity, { completed: false }), /wrong hand/);
  const complete = {
    ...open, state: 'complete', answeredHands: 20, nextHandOrdinal: null,
    answers: Array(20).fill({}), questions: [], completion: { hasResults: true, diamondsEarned: 3 },
  };
  assert.doesNotThrow(() => assertCatalogRecovery(complete, identity, { completed: true, diamondsEarned: 3 }));
  assert.throws(() => assertCatalogRecovery(complete, identity, { completed: true, diamondsEarned: 0 }), /saved award/);
  assert.throws(() => assertCatalogRecovery({
    ...complete, completion: { ...complete.completion, hasResults: false },
  }, identity, { completed: true, diamondsEarned: 3 }), /were not saved/);
});

test('the results browser paces answer clicks using the existing production pacer', () => {
  const runner = readFileSync(new URL('../scripts/ci/training-catalog-live.mjs', import.meta.url), 'utf8');
  assert.match(runner, /resultsViewport \? createSlidingWindowRequestPacer\(\)/);
  assert.match(runner, /await recordPacer\.waitForSlot\(\);[\s\S]{0,950}choice\.click/);
  assert.match(runner, /training-fold-confirmation[\s\S]*?if \(!answerOutcome\) await choice\.click/);
});

test('catalog reports actionability categories without leaking Playwright DOM or request details', () => {
  const error = { name: 'TimeoutError', message: 'waiting for button; <div data-private="example"> intercepts pointer events' };
  assert.equal(summarizeCatalogTimeout(error), 'pointer-intercepted');
  for (const [message, category] of [
    ['element is not stable', 'moving-control'],
    ['element is outside of the viewport', 'outside-viewport'],
    ['element is not enabled', 'disabled-control'],
    ['element is not visible', 'hidden-control'],
    ['element was detached from the DOM', 'detached-control'],
    ['locator was not found', 'condition-not-met'],
  ]) assert.equal(summarizeCatalogTimeout({ ...error, message }), category);
  assert.equal(summarizeCatalogTimeout(new Error(error.message)), null);
});

test('catalog results traversal searches the category when its first page omits the game', () => {
  const runner = readFileSync(new URL('../scripts/ci/training-catalog-live.mjs', import.meta.url), 'utf8');
  assert.match(runner, /getByRole\('searchbox', \{ name: \/\^Search \/ \}\)/);
  assert.match(runner, /search\.fill\(game\.name\)[\s\S]*?entry\.waitFor/);
  assert.match(runner, /button\[data-play-game=/);
  assert.match(runner, /await play\.waitFor/);
  assert.match(runner, /const play = await findCatalogPlayButton\(page, game\)/);
});

test('catalog compares rendered frequencies with the revealed action IDs, including a measured zero', () => {
  const measured = { solverVerified: true, gtoFrequencies: { raise_pot: 100, fold: 0 } };
  const rows = [
    { action: 'fold', percent: '0', text: 'Fold 0%' },
    { action: 'raise_pot', percent: '100', text: 'Raise 100% Pot 100%' },
  ];
  checkStrategyReveal(measured, 'verified', rows);
  checkStrategyReveal({ solverVerified: false, gtoFrequencies: null }, 'unavailable', []);
  assert.throws(() => checkStrategyReveal(measured, 'unavailable', []), /disappeared/);
  assert.throws(() => checkStrategyReveal(measured, 'verified', rows.slice(1)), /omitted/);
  assert.throws(() => checkStrategyReveal(measured, 'verified', [rows[0], { ...rows[1], text: 'Raise Pot 0%' }]), /visible percentage/);
  assert.throws(() => checkStrategyReveal({ solverVerified: false }, 'unavailable', rows), /numeric bars/);
});


test('full Academy certificate requires distinct mobile interactions on all canonical lessons', () => {
  const rows = ALL_LESSONS.map(({ id }) => ({
    id, stage: 'passed', learn: { sections: 2 },
    practice: { widget: 'Practice', rounds: id === 'lesson-1-1-1' ? 3 : 2, modes: [{ label: 'Change mode', changed: true }], control: 'Test action', before: 'a'.repeat(64), after: 'b'.repeat(64) },
    check: { correct: true, correction: true, transfer: true }, completion: { receipt: true, next: '/next' }, mobileFit: true,
  }));
  assert.doesNotThrow(() => verifyLessonCoverage(rows));
  assert.throws(() => verifyLessonCoverage([{ ...rows[0], practice: { ...rows[0].practice, rounds: 1 } }, ...rows.slice(1)]), /Every beginner practice round/);
  assert.throws(() => verifyLessonCoverage(rows.slice(1)), /100 lesson records/);
  assert.throws(() => verifyLessonCoverage([rows[1], ...rows.slice(1)]));
  const inert = { ...rows[0].practice, modes: [{ label: 'Unresponsive mode', changed: false }] };
  assert.throws(() => verifyLessonCoverage([{ ...rows[0], practice: inert }, ...rows.slice(1)]), /Unresponsive control/);
  for (const broken of [
    { stage: 'phase locked' }, { mobileFit: false },
    { completion: { receipt: false, next: '/next' } },
    { practice: { ...rows[0].practice, after: rows[0].practice.before } },
    { check: { correct: true, correction: false, transfer: true } },
    { check: { correct: true, correction: true, transfer: false } },
  ]) {
    assert.throws(() => verifyLessonCoverage([{ ...rows[0], ...broken }, ...rows.slice(1)]), /Incomplete touch evidence/);
  }
});

test('course navigation waits for late HTTP acknowledgments and identifies missing views', async () => {
  const lessons = [{ id: 'lesson-1-1-1', stage: 'passed' }, { id: 'lesson-1-1-2', stage: 'passed' }];
  const received = new Set([lessons[0].id]);
  assert.deepEqual(await collectCourseViewReceipts(lessons, received, 0), {
    expected: 2, missing: ['lesson-1-1-2'],
  });
  const result = collectCourseViewReceipts(lessons, received);
  setTimeout(() => received.add(lessons[1].id), 10);
  assert.deepEqual(await result, { expected: 2, missing: [] });
});


test('warmup opens and reopens against the new document’s own progress receipt', async () => {
  const origin = 'https://smarter.poker';
  let documentURL = origin + '/hub/training/academy/felt-lab';
  let pending;
  let due = 1;
  const page = {
    async goto(url) {
      documentURL = url;
      if (url === 'about:blank') return;
      assert.equal(url, origin + '/hub/poker-academy');
      pending({ url: () => origin + '/api/training/academy/progress',
        request: () => ({ method: () => 'GET' }), status: () => 200,
        json: async () => ({ userId: AUDIT_UUID, summary: { dueWarmupCount: due } }) });
    },
    waitForResponse(matches) {
      assert.equal(documentURL, 'about:blank', 'departing document must be unloaded before subscribing');
      return new Promise(resolve => { pending = response => { assert.ok(matches(response)); resolve(response); }; });
    },
  };
  assert.equal((await openWarmupProgress(page, origin, AUDIT_UUID)).summary.dueWarmupCount, 1);
  due = 0;
  assert.equal((await openWarmupProgress(page, origin, AUDIT_UUID)).summary.dueWarmupCount, 0);
  await assert.rejects(openWarmupProgress(page, origin, 'wrong-account'));
});

test('Results recovery uses the dedicated header Back action and verifies catalog search', () => {
  const runner = readFileSync(new URL('../scripts/ci/training-catalog-live.mjs', import.meta.url), 'utf8');
  assert.match(runner, /\.sp-arena-review__header.*name: '← Back', exact: true/);
  assert.match(runner, /candidate\.searchParams\.get\('resumeCatalog'\) === '1'/);
  assert.match(runner, /input\.value === name/);
});

test('resume selects only complete, requested production results at the requested viewport', async () => {
  const url = base.DEPLOYMENT_URL;
  const sha = base.EXPECTED_SHA;
  const target = { expected_sha: sha, deployment_url: url, verification: 'results-mobile',
    catalog: ['a','b','c','d'].map(id => ({ id })) };
  const pass = id => ({ gameId: id, status: 'passed', recordedDecisions: 20, diamondsEarned: 0, diamondDailyCapRefused: true });
  const report = { expectedSha: sha, deployment: { version: sha, commitSha: sha, deploymentId: 'dpl_test', deploymentUrl: url },
    viewport: 'mobile', requestedGames: ['a','b','c','d'], results: [
      pass('a'), { ...pass('b'), status: 'failed' }, { ...pass('c'), recordedDecisions: 19 }, { ...pass('d'), diamondsEarned: 2 },
    ] };
  const all = { ...report, results: report.requestedGames.map(pass) };
  const plan = (...reports) => planCatalogResume({ ...target, reports });
  assert.equal(plan(report, { ...all, viewport: 'desktop' }).workflow_inputs.game_ids, 'b,c,d');
  assert.deepEqual(plan({ ...all, results: [
    { ...pass('a'), recordedHands: 20, recordedDecisions: 23 },
    { ...pass('b'), recordedHands: 19, recordedDecisions: 20 },
    { ...pass('c'), recordedDecisions: 23 },
    { ...pass('d'), recordedHands: 20, recordedDecisions: 19 },
  ] }).workflow_inputs.game_ids, 'b,c,d');
  assert.equal(plan(report, { ...all, verifyRecovery: true }).tested_on_target, 0);
  assert.equal(plan(all, { ...report, results: [{ ...pass('a'), status: 'failed' }] }).workflow_inputs.game_ids, 'a');
  assert.deepEqual(plan(report, all), { games: 4, tested_on_target: 4, reviewed_earlier: 0, remaining: 0, workflow_inputs: null });
  assert.equal(plan({ ...all, verifyRecovery: true,
    results: [ { ...pass('a'), recoveryVerified: true, catalogReturnVerified: true } ] }).tested_on_target, 1);
  assert.throws(() => plan({ ...report, results: [pass('not-requested')] }), /unrequested/);
  assert.throws(() => plan({ ...report, results: [pass('a'), pass('a')] }), /duplicated/);
  assert.throws(() => plan({ ...report, deployment: { ...report.deployment, version: 'b'.repeat(40) } }), /disagrees/);
});

test('resume binds cross-build credit to both deployments, individual games and a distinct runtime review', async () => {
  const target = { sha: base.EXPECTED_SHA, url: base.DEPLOYMENT_URL };
  const older = { sha: 'b'.repeat(40), url: 'https://hub-vanguard-old-smarter-poker.vercel.app' };
  const makeReport = (build, status) => ({ expectedSha: build.sha, viewport: 'desktop', requestedGames: ['a','b'],
    deployment: { commitSha: build.sha, version: build.sha, deploymentId: 'dpl_test', deploymentUrl: build.url },
    results: ['a','b'].map(gameId => ({ gameId, status, recordedDecisions: 20, diamondsEarned: 5, diamondDailyCapRefused: false })) });
  const report = makeReport(older, 'passed');
  const review = { from: older, to: target, game_ids: ['a'],
    source_evidence: 'https://github.com/Smarter-Poker/Smarter-Poker-World-Hub/compare/' + older.sha + '...' + target.sha,
    runtime_evidence: 'https://example.org/review/production-configuration-and-content' };
  const plan = (reports, reviews = []) => planCatalogResume({ expected_sha: target.sha, deployment_url: target.url,
    verification: 'results-desktop', catalog: [{ id: 'a' }, { id: 'b' }], reports, reviews });
  assert.equal(plan([report]).workflow_inputs.game_ids, 'a,b');
  assert.equal(plan([makeReport({ ...target, url: older.url }, 'passed')]).tested_on_target, 0);
  assert.equal(plan([report], [review]).workflow_inputs.game_ids, 'b');
  assert.equal(plan([report], [review]).reviewed_earlier, 1);
  assert.equal(plan([makeReport(target, 'failed'), report], [review]).workflow_inputs.game_ids, 'a,b');
  assert.equal(plan([makeReport({ ...older, url: target.url }, 'passed')], [review]).reviewed_earlier, 0);
  assert.throws(() => plan([report], [{ ...review, to: older }]), /target deployment differs/);
  assert.throws(() => plan([report], [{ ...review, runtime_evidence: review.source_evidence }]), /runtime equivalence/);
  assert.throws(() => plan([report], [{ ...review, game_ids: ['unknown'] }]), /outside the target catalog/);
});

test('focused replay dispatch uses only Preflop Blueprint and keeps ordinary catalog sweeps independent', () => {
  for (const mode of ['replay-mobile', 'replay-desktop']) {
    assert.equal(validateConfig({ ...base, TRAINING_VERIFICATION: mode }).verifyReplay, true);
    assert.throws(() => validateConfig({ ...base, TRAINING_VERIFICATION: mode, TRAINING_GAME_IDS: 'mtt-001' }), /game filters/);
    assert.throws(() => validateConfig({ ...base, TRAINING_VERIFICATION: mode, TRAINING_VERIFY_RECOVERY: 'true' }), /recovery verification/);
  }
  assert.equal(validateConfig({ ...base, TRAINING_VERIFICATION: 'results-mobile' }).verifyReplay, false);
});

test('practice certificate binds the reviewed answers to the missed parent hands and the new signed order', async () => {
  const { practiceAnswersForDelivery, assertPracticeCompletion } = await import('../scripts/ci/training-catalog-live.mjs');
  const parent = { gameId: 'cash-001', attemptId: 'campaign', sessionId: 'campaign-session' };
  const request = { gameId: 'cash-001', parentAttemptId: 'campaign', sessionKind: 'replay', sessionId: 'replay-session' };
  const missed = new Map([['q-old','fold'], ['q-new','raise']]);
  const delivery = { success: true, gameId: 'cash-001', sessionId: 'replay-session', attemptId: 'practice',
    sessionKind: 'replay', targetHands: 2, questions: ['q-new','q-old'].map((id, i) => ({ id,
      _gradingContext: { practiceOnly: true, attemptId: 'practice', sessionId: 'replay-session', handOrdinal: i + 1, decisionOrdinal: 1 },
    })) };
  assert.deepEqual(practiceAnswersForDelivery(delivery, request, parent, missed), [
    { questionId: 'q-new', answerId: 'raise' }, { questionId: 'q-old', answerId: 'fold' },
  ]);
  assert.throws(() => practiceAnswersForDelivery(delivery, { ...request, parentAttemptId: 'unrelated' }, parent, missed));
  assert.throws(() => practiceAnswersForDelivery({ ...delivery, attemptId: parent.attemptId }, request, parent, missed));
  assert.throws(() => practiceAnswersForDelivery({ ...delivery, questions: [...delivery.questions].reverse() }, request, parent, missed));
  assert.throws(() => practiceAnswersForDelivery(delivery, request, parent, new Map([['other','fold'],['q-new','raise']])));
  const completed = { practiceOnly: true, passed: true, requiredQuestions: 2, answered: 2, correct: 2, diamondsEarned: 0 };
  assert.doesNotThrow(() => assertPracticeCompletion(completed, 2));
  for (const change of [{ practiceOnly: false }, { passed: false }, { diamondsEarned: 5 }, { correct: 1 }, { answered: 1 }])
    assert.throws(() => assertPracticeCompletion({ ...completed, ...change }, 2));
});

test('practice recovery accepts a one-hand replay or a partially played replay, and reopens only the same passing result', () => {
  const id = { attemptId: 'practice', sessionId: 'replay-session', gameId: 'cash-001' };
  const open = (total, saved) => ({ ...id, success: true, state: 'open', sessionKind: 'replay', practiceOnly: true,
    targetHands: total, answeredHands: saved, nextHandOrdinal: saved + 1, answers: Array(saved).fill({}),
    questions: Array.from({ length: total - saved }, (_,i) => ({ _gradingContext: { ...id, receipt: 'fixture',
      handOrdinal: saved + i + 1, decisionOrdinal: 1, practiceOnly: true } })) });
  for (const [total,saved] of [[1,0],[3,1]]) {
    const payload = open(total, saved);
    const expected = { completed: false, practiceHands: total, savedHands: saved };
    assert.doesNotThrow(() => assertCatalogRecovery(payload, id, expected));
    assert.throws(() => assertCatalogRecovery({ ...payload, practiceOnly: false }, id, expected));
  }
  const result = { ...open(2,2), state: 'complete', nextHandOrdinal: null,
    completion: { hasResults: true, practiceOnly: true, passed: true, correct: 2, diamondsEarned: 0 } };
  const expected = { completed: true, practiceHands: 2, diamondsEarned: 0 };
  assert.doesNotThrow(() => assertCatalogRecovery(result, id, expected));
  assert.throws(() => assertCatalogRecovery({ ...result, completion: { ...result.completion, practiceOnly: false } }, id, expected));
  assert.throws(() => assertCatalogRecovery({ ...result, completion: { ...result.completion, passed: false } }, id, expected));
});

test('a release covers every game exactly once per width with the targeted recovery and practice proofs', () => {
  const ids = planCatalogResume({ verification: 'results-mobile', expected_sha: base.EXPECTED_SHA,
    deployment_url: base.DEPLOYMENT_URL, reports: [] }).workflow_inputs.game_ids.split(',');
  const jobs = buildTrainingReleaseJobs(ids);
  assert.equal(ids.length, 107);
  assert.equal(jobs.length, 10);
  assert.equal(new Set(jobs.map(job => job.artifact_suffix)).size, jobs.length);
  assert.ok(jobs.every(job => /^-[a-z0-9-]+$/.test(job.artifact_suffix)));
  for (const width of ['mobile', 'desktop']) {
    const results = jobs.filter(job => job.verification === 'results-' + width);
    const all = results.flatMap(job => job.game_ids.split(','));
    assert.deepEqual(all.toSorted(), ids.toSorted());
    const recovery = results.filter(job => job.verify_recovery);
    assert.equal(recovery.length, 1);
    assert.deepEqual(recovery[0].game_ids.split(',').sort(), ['cash-001', 'mtt-013']);
    assert.deepEqual(results.filter(job => !job.verify_recovery).map(job => job.game_ids.split(',').length), [35, 35, 35]);
    const practice = jobs.filter(job => job.verification === 'replay-' + width);
    assert.equal(practice.length, 1);
    assert.equal(practice[0].game_ids, '');
    assert.equal(practice[0].verify_recovery, false);
  }
  assert.throws(() => buildTrainingReleaseJobs([...ids, ids[0]]));
  assert.throws(() => buildTrainingReleaseJobs(ids.filter(id => id !== 'cash-001')));
});

test('a release request accepts only the reviewed suite and request identifier', () => {
  const declaration = JSON.parse(readFileSync(new URL('../.github/training-release-verification.json', import.meta.url)));
  assert.doesNotThrow(() => validateTrainingReleaseRequest(declaration));
  for (const invalid of [
    {}, { ...declaration, suite: 'all-actions' }, { ...declaration, request: 'bad\nname' },
    { ...declaration, deployment_url: 'https://example.org' },
  ]) assert.throws(() => validateTrainingReleaseRequest(invalid));
});

test('a protected release waits for promotion and requires two healthy observations of the identical deployment', async () => {
  const env = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main', GITHUB_REF_PROTECTED: 'true', GITHUB_SHA: base.EXPECTED_SHA };
  const current = {
    status: 'ok', version: env.GITHUB_SHA, commitSha: env.GITHUB_SHA,
    deploymentUrl: new URL(base.DEPLOYMENT_URL).hostname, deploymentId: 'dpl_abc123',
    checks: { db: { status: 'ok' }, trainingGradingReceipt: { status: 'ok' } },
  };
  const old = { ...current, commitSha: 'b'.repeat(40) };
  const changingId = { ...current, deploymentId: 'dpl_changing' };
  const observations = [old, current, changingId, current, current];
  let time = 0;
  const dependencies = {
    readRequest: async () => ({ request: 'release-test', suite: 'full-catalog' }),
    now: () => time, sleep: async milliseconds => { time += milliseconds; },
    fetchFn: async (address, options) => {
      assert.equal(new URL(address).origin, 'https://smarter.poker');
      assert.equal(options.redirect, 'error');
      assert.equal(options.cache, 'no-store');
      const health = observations.shift();
      assert.ok(health, 'unexpected extra health lookup');
      return { status: 200, json: async () => health };
    },
  };
  const plan = await resolveTrainingReleasePlan(env, dependencies);
  assert.deepEqual(observations, []);
  assert.equal(plan.expected_sha, env.GITHUB_SHA);
  assert.equal(plan.deployment_url, base.DEPLOYMENT_URL);
  assert.equal(plan.matrix.include.length, 10);
  for (const width of ['mobile', 'desktop']) {
    const verification = 'results-' + width;
    const expected = planCatalogResume({ verification, expected_sha: env.GITHUB_SHA, deployment_url: plan.deployment_url, reports: [] });
    const assigned = plan.matrix.include.filter(job => job.verification === verification).flatMap(job => job.game_ids.split(','));
    assert.deepEqual(assigned.toSorted(), expected.workflow_inputs.game_ids.split(',').sort());
  }
  const untrustedOrigin = { ...current, deploymentUrl: 'https://example.org' };
  await assert.rejects(() => resolveTrainingReleasePlan(env, {
    ...dependencies, fetchFn: async () => ({ status: 200, json: async () => untrustedOrigin }),
  }));
  await assert.rejects(() => resolveTrainingReleasePlan(env, {
    ...dependencies, fetchFn: async () => ({ status: 200, json: async () => old }),
  }), /deadline/);
});

test('manual certificate inputs keep their public artifact name and stay pinned to protected main', async () => {
  const env = {
    GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main',
    GITHUB_REF_PROTECTED: 'true', GITHUB_SHA: base.EXPECTED_SHA,
    REQUESTED_EXPECTED_SHA: base.EXPECTED_SHA, REQUESTED_DEPLOYMENT_URL: base.DEPLOYMENT_URL,
    REQUESTED_VERIFICATION: 'results-mobile', REQUESTED_GAME_IDS: 'cash-001,mtt-013',
    REQUESTED_VERIFY_RECOVERY: 'true',
  };
  const plan = await resolveTrainingReleasePlan(env);
  assert.deepEqual(plan.matrix.include, [{
    verification: 'results-mobile', game_ids: 'cash-001,mtt-013',
    verify_recovery: true, artifact_suffix: '',
  }]);
  assert.equal(plan.expected_sha, base.EXPECTED_SHA);
  assert.equal(plan.deployment_url, base.DEPLOYMENT_URL);
  const dir = await mkdtemp(join(process.cwd(), '.catalog-certificate-test-'));
  try {
    const file = join(dir, 'outputs');
    await writeTrainingReleaseOutputs(file, plan);
    const lines = readFileSync(file, 'utf8').trimEnd().split('\n');
    assert.equal(lines.length, 3);
    assert.ok(lines.includes('expected_sha=' + base.EXPECTED_SHA));
    assert.ok(lines.includes('deployment_url=' + base.DEPLOYMENT_URL));
    assert.deepEqual(JSON.parse(lines.find(line => line.startsWith('matrix=')).slice(7)), plan.matrix);
  } finally { await rm(dir, { recursive: true, force: true }); }
  for (const overrides of [
    { GITHUB_REF: 'refs/heads/topic' }, { GITHUB_REF_PROTECTED: 'false' },
    { GITHUB_EVENT_NAME: 'pull_request' }, { REQUESTED_EXPECTED_SHA: 'b'.repeat(40) },
    { REQUESTED_DEPLOYMENT_URL: 'https://example.org' },
    { REQUESTED_VERIFICATION: 'results-mobile\ninjected=true' },
  ]) await assert.rejects(() => resolveTrainingReleasePlan({ ...env, ...overrides }));
});

test('full-default curriculum receipts bind the visible problem to the graded authored slot', () => {
  const families = [
    ['adv-006', '_ev_math_v3', buildEvArithmeticQuestion],
    ['adv-013', '_combo_math_v3', buildComboArithmeticQuestion],
    ['cash-005', '_plo4_cash_math_v3', buildPlo4CashMathDrill],
    ['cash-016', '_multiway_math_v2', buildMultiwayPostflopDrill],
    ['mtt-022', '_clock_math_v2', buildClockManagementDrill],
    ['mtt-023', '_registration_math_v2', buildLateRegIcmDrill],
  ];
  assert.equal(requiresCatalogMathProof('cash-001'), true);
  assert.equal(requiresCatalogMathProof('mtt-018'), true);
  const complete = { openingHands: 20, canonicalHands: 20, distinctSlots: 20, matchingPrompts: 20, distinctPrompts: 20 };
  for (const [gameId, suffix, build] of families) {
    assert.equal(requiresCatalogMathProof(gameId), true);
    const hands = Array.from({ length: 20 }, (_, n) => {
      const slot = n === 19 ? 58 : n;
      const revision = gameId === 'cash-005' && slot === 58 ? '_stack_options_v2' : '';
      const id = 'curated_' + gameId + '_L1_math_' + slot + revision + suffix;
      return { displayedId: id, gradedId: id, text: formatTrainingQuestionPrompt(build(slot, 1).question) };
    });
    const proof = edited => historicalCatalogMathProof(gameId, edited);
    assert.equal(completeCatalogMathProof(catalogMathProof(gameId, hands)), !Object.hasOwn(lessons, gameId));
    assert.deepEqual(proof(hands), complete);
    assert.equal(completeCatalogMathProof(proof(hands)), true);
    const replaceLast = change => [...hands.slice(0, -1), { ...hands[19], ...change }];
    const stale = gameId === 'cash-005' ? hands[19].gradedId.replace('_stack_options_v2', '') : 'curated_legacy';
    for (const edits of [
      { gradedId: stale, displayedId: stale },
      { gradedId: hands[19].gradedId.replace('_L1_', '_L2_'), displayedId: hands[19].gradedId.replace('_L1_', '_L2_') },
      { displayedId: hands[0].gradedId },
      { text: 'An unrelated but unique question' },
      { text: hands[0].text.replace(/ /g, '   ') },
      hands[0],
    ]) assert.equal(completeCatalogMathProof(proof(replaceLast(edits))), false, gameId);
    assert.equal(completeCatalogMathProof(proof(hands.slice(1))), false);
  }
});

test('resume requires curriculum evidence before crediting a finite game on either width', () => {
  const games = ['mtt-023', 'cash-002'];
  const rows = games.map(gameId => ({ gameId, status: 'passed', recordedHands: 20,
    recordedDecisions: 20, diamondsEarned: 0, diamondDailyCapRefused: true }));
  for (const viewport of ['mobile', 'desktop']) {
    const report = { expectedSha: base.EXPECTED_SHA, viewport, requestedGames: games, results: rows,
      deployment: { commitSha: base.EXPECTED_SHA, version: base.EXPECTED_SHA, deploymentId: 'dpl_test', deploymentUrl: base.DEPLOYMENT_URL } };
    const plan = results => planCatalogResume({ expected_sha: base.EXPECTED_SHA, deployment_url: base.DEPLOYMENT_URL,
      verification: 'results-' + viewport, catalog: games.map(id => ({ id })), reports: [{ ...report, results }] });
    assert.equal(plan(rows).workflow_inputs.game_ids, 'mtt-023');
    const proof = { openingHands: 20, canonicalHands: 20, distinctSlots: 20, matchingPrompts: 20, distinctPrompts: 20 };
    assert.equal(plan([{ ...rows[0], mathCurriculum: { ...proof, distinctPrompts: 17 } }, rows[1]]).tested_on_target, 1);
    assert.equal(plan([{ ...rows[0], mathCurriculum: proof }, rows[1]]).tested_on_target, 2);
  }
});

test('academy live certificate checks section#video-library presence on /hub/poker-academy', () => {
  const live = readFileSync(new URL('../scripts/ci/academy-browser-live.mjs', import.meta.url), 'utf8');
  assert.match(live, /page\.goto\(base \+ '\/hub\/poker-academy'/);
  assert.match(live, /page\.locator\('section#video-library'\)/);
  assert.match(live, /videoLibrarySection:\s*true/);
});

test('browser timing starts on trusted pointer or keyboard activation, survives a hand reload and includes saving', async t => {
  const { chromium } = await import('playwright');
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) return t.skip('requires the catalog certificate Chromium installation');
  const { installCatalogTiming, readCatalogTiming, summarizeCatalogTiming } = await import('../scripts/ci/training-catalog-timing.mjs');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  await t.test('flop explanation retains visible card identity and accessible names', async () => {
    const page = await browser.newPage();
    try {
      await page.route('https://cards.test/**', route => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"/>',
      }));
      await page.setContent(`<div>With <span><img alt="Ace of spades" src="https://cards.test/hub/club-arena/cards/4color/spades_a.webp"><img alt="King of diamonds" src="https://cards.test/hub/club-arena/cards/4color/diamonds_k.png"></span>check.</div>`);
      const reveal = () => readFlopExplanation(page.locator('div'), { heroCards: ['As', 'Kd'] });
      assert.equal(await reveal(), 'With As Kd check.');
      await page.locator('img').first().evaluate(img => { img.alt = 'Ace of clubs'; });
      assert.equal(await reveal(), '');
    } finally {
      await page.close();
    }
  });
  const origin = 'http://timing.test';
  const options = { origin, gameId: 'fixture', decisionSelector: 'button[data-training-answer-option]' };
  const samples = [];
  for (const keyboardPlay of [true, false]) {
    const page = await browser.newPage();
    try {
      await page.addInitScript(installCatalogTiming, options);
      await page.route(origin + '/**', route => route.fulfill({
        contentType: 'text/html',
        body: new URL(route.request().url()).pathname === '/' ? `
          <button data-training-play-game="fixture" onclick="if (event.isTrusted) location.href='/arena'">Play</button>` : `
          <main data-training-game-id="fixture">
            <button hidden data-training-answer-option>Answer</button>
          </main>
          <section hidden data-training-visual-state="completion"><h1>Session Results</h1></section>
          <script>
            const answer = document.querySelector('main button');
            setTimeout(() => answer.hidden = false, 60);
            answer.onclick = event => {
              if (!event.isTrusted) return;
              if (!sessionStorage.getItem('fixture-prior-hand')) {
                sessionStorage.setItem('fixture-prior-hand', 'saved');
                return;
              }
              window.finalActivation = performance.timeOrigin + event.timeStamp;
              answer.disabled = true;
              setTimeout(() => {
                window.saved = performance.timeOrigin + performance.now();
                setTimeout(() => document.querySelector('section').hidden = false, 55);
              }, 100);
            };
          </script>`,
      }));
      await page.goto(origin);
      const play = page.getByRole('button', { name: 'Play' });
      await play.evaluate(button => button.click());
      assert.equal(await page.evaluate(() => sessionStorage.length), 0);
      if (keyboardPlay) await play.press('Enter'); else await play.click();
      const decision = page.getByRole('button', { name: 'Answer' });
      await decision.waitFor();
      await page.waitForFunction(() => JSON.parse(sessionStorage.getItem('training-certificate-timing-v1'))?.decisionAt);
      await decision.click();
      await page.reload();
      await decision.waitFor();
      if (keyboardPlay) await decision.click(); else await decision.press('Enter');
      const sample = await readCatalogTiming(page, 5000);
      const observed = await page.evaluate(() => {
        const clock = JSON.parse(sessionStorage.getItem('training-certificate-timing-v1'));
        return {
          finalActivation: window.finalActivation, saved: window.saved,
          rendered: clock.resultsAt, firstVisible: clock.decisionAt, play: clock.playAt,
        };
      });
      assert.equal(sample.playToFirstVisibleDecisionMs, Math.round(observed.firstVisible - observed.play));
      assert.equal(sample.finalActivationToVisibleResultsMs, Math.round(observed.rendered - observed.finalActivation));
      assert.ok(observed.saved - observed.finalActivation >= 90, 'the simulated save completed after the final activation');
      assert.ok(observed.rendered - observed.saved >= 45, 'hidden Results were excluded');
      samples.push(sample);
    } finally {
      await page.close();
    }
  }
  const summary = summarizeCatalogTiming(samples);
  assert.deepEqual(Object.keys(summary), ['sampleCount', 'playToFirstVisibleDecisionMs', 'finalActivationToVisibleResultsMs']);
  assert.equal(summary.sampleCount, 2);
  for (const field of Object.keys(samples[0])) assert.equal(Object.values(summary[field]).reduce((a, b) => a + b, 0), 2);
});


test('live catalog compares the signed grade and rendered concept coaching to reviewed source', () => {
  const question = { id: 'q', gameId: 'psy-003', options: [{ id: 'a' }, { id: 'b' }], correctAnswer: 'b', explanation: 'Known answer' };
  const request = { gameId: question.gameId, questionId: 'q', selectedAnswer: 'a' };
  const feedback = { correctAnswer: 'b', explanation: question.explanation };
  const evidence = { isCorrect: false, solverVerified: false, evLossMeasured: false };
  const check = (selection = request, grade = evidence, shown = question.explanation, reply = feedback) =>
    verifyCatalogConcept(question, selection, { evidence: grade, feedback: reply }, shown);
  check();
  check({ ...request, selectedAnswer: 'b' }, { ...evidence, isCorrect: true });
  for (const key of Object.keys(evidence)) assert.throws(() => check(request, { ...evidence, [key]: true }));
  for (const key of Object.keys(request)) assert.throws(() => check({ ...request, [key]: 'wrong' }));
  assert.throws(() => check(request, evidence, 'stale'));
  for (const key of Object.keys(feedback)) assert.throws(() => check(request, evidence, question.explanation, { ...feedback, [key]: 'stale' }));
});

test('flop certificate binds the signed policy, measured EV, coaching and displayed decisions', async () => {
  const { randomBytes } = await import('node:crypto');
  const { sealCanonicalTrainingQuestion } = await import('../tests/helpers/canonicalTrainingPolicyFixture.mjs');
  const { createTrainingGradingReceiptService } = await import('../src/lib/training/gradingReceipt.mjs');
  const { coachingForServedAnswer } = await import('../src/lib/training/decisionCoaching.mjs');
  const actionEVs = { check: 1.2, b25: 1.25, b50: 1.23, b75: 1.1 };
  const question = sealCanonicalTrainingQuestion({
    id: 'four-action-flop', gameId: 'cash-002', generatorVersion: 'training-pio-v31-question.1',
    question: 'Which play is used at least 5% of the time?', source: 'PIO',
    heroCards: ['As', 'Kd'], boardCards: ['Qs', 'Jh', '2c'],
    scenario: { street: 'flop', heroPosition: 'BTN', villainPosition: 'BB', nodeType: 'checked_to_hero', pot: 10, stackDepth: 100 },
    options: ['Check', 'Bet 25% Pot', 'Bet 50% Pot', 'Bet 75% Pot'].map((text, i) => ({ id: Object.keys(actionEVs)[i], text })),
    correctAnswer: 'b50', gtoFrequencies: { check: 5, b25: 0.5, b50: 94.5, b75: 0 },
    evData: { actionEVs, actionEVsMeasured: true, unit: 'big_blinds' }, actionEVs,
    explanation: 'The quarter-pot bet has the highest EV but falls below the 5% threshold.',
  }, { measuredActionEv: true, sourceArtifactSystem: 'solved_spots_gold_v2' });
  const { artifactId, scenarioHash } = question.solverPolicy.sourceArtifact;
  question.solverProvenance = { artifactId, scenarioHash };
  const packet = { question, review: { evidence: { policyChecksum: question.policyChecksum } } };
  const { prepareTrainingQuestionForDelivery } = createTrainingGradingReceiptService({
    assertQuestionReviewed: q => assert.equal(q.id, question.id),
  });
  const identity = { attemptId: 'attempt', sessionId: 'session', snapshotKey: 'snapshot', handOrdinal: 1, decisionOrdinal: 1 };
  const delivered = prepareTrainingQuestionForDelivery({ ...identity, gameId: question.gameId, userId: 'fixture',
    canonicalQuestion: question, level: 1, sessionTargetHands: 20, difficultyMode: 'exact', secret: randomBytes(32).toString('hex') });
  const { receipt: gradingReceipt, submissionId } = delivered._gradingContext;
  const request = { ...identity, gameId: question.gameId, questionId: question.id, policyChecksum: delivered.policyChecksum,
    selectedAnswer: 'b25', gradingMode: 'exact', gradingReceipt, submissionId };
  const coach = q => coachingForServedAnswer(q, true, q.gtoFrequencies);
  assert.equal(coach(question).explanation, question.explanation);
  for (const change of [{ gameId: 'cash-003' }, { generatorVersion: 'legacy' }]) {
    assert.match(coach({ ...question, ...change }).explanation, /^The solver uses/);
  }
  const feedback = { ...coach(question), solverVerified: true, correctAnswer: 'b50', artifactId, scenarioHash,
    frequencies: question.frequencies, gtoFrequencies: question.gtoFrequencies, actionEVs, evData: question.evData };
  const evidence = { solverVerified: true, evLossMeasured: true, evLoss: 0, selectedFrequency: 0.5, optimalFrequency: 94.5,
    optimalAction: 'b50', classification: 'blunder', canonicalSolverClassification: 'blunder', isCorrect: false,
    difficultyMode: 'exact', gradeMode: 'solver-decision' };
  const receipt = { ...identity, success: true, submissionId, artifactId, scenarioHash, feedback, evidence };
  const shown = { key: 'b50', selected: 'b25', result: 'Incorrect Answer Result', verdict: 'Most Frequent Bet 50% Pot',
    options: Object.keys(actionEVs), explanation: question.explanation };
  verifyCatalogFlop(packet, request, receipt, shown);
  verifyCatalogFlop(packet, { ...request, selectedAnswer: 'check' }, { ...receipt, evidence: { ...evidence,
    selectedFrequency: 5, isCorrect: true, classification: 'correct', canonicalSolverClassification: 'correct', evLoss: 0.05,
  } }, { ...shown, result: 'Correct Answer Result', selected: 'check' });
  const forged = structuredClone(packet);
  forged.question.question = 'A different prompt';
  assert.throws(() => verifyCatalogFlop(forged, request, receipt, shown), /signed decision/);
  for (const subject of [request, identity, feedback, evidence, shown]) {
    for (const key of Object.keys(subject)) {
      const copy = structuredClone({ request, receipt, shown });
      const target = subject === identity ? copy.receipt : subject === request ? copy.request : subject === shown
        ? copy.shown : subject === evidence ? copy.receipt.evidence : copy.receipt.feedback;
      delete target[key];
      assert.throws(() => verifyCatalogFlop(packet, copy.request, copy.receipt, copy.shown), undefined, key);
    }
  }
  assert.throws(() => verifyCatalogFlop(packet, request, { ...receipt, evidence: { ...evidence, evLoss: 0.02 } }, shown));
  assert.throws(() => verifyCatalogFlop(packet, request, { ...receipt, feedback: {
    ...feedback, actionEVs: { ...actionEVs, check: 0 },
  } }, shown));
  assert.throws(() => verifyCatalogFlop(packet, request, receipt, { ...shown, options: ['check', 'b25', 'b50', 'b50'] }));
});

test('catalog evidence selects the exact review banks and binds 80 current curricula', async () => {
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const ids = Object.keys(lessons);
  assert.equal(ids.length, 80);
  assert.equal(TRAINING_LIBRARY.length, 107);
  const files = TRAINING_LIBRARY.map(game => catalogReviewFiles(game.id));
  assert.equal(files.filter(names => names.includes('2026-12-13-mental-skills')).length, 13);
  assert.deepEqual(catalogReviewFiles('cash-006'), ['2026-12-13-position-power']);
  assert.deepEqual(catalogReviewFiles('cash-022'), ['2026-12-13-texture-reading']);
  assert.deepEqual(catalogReviewFiles('psy-003'), ['2026-12-09-cooler-cage', '2026-12-13-cooler-cage']);
  assert.throws(() => catalogReviewFiles('unknown'));
  for (const id of ids) {
    const group = ['tournament-prep', 'final-table-sim'].includes(id) ? 'mtt'
      : /^(mtt|spins|cash)-/.exec(id)?.[1] || 'adv';
    assert.deepEqual(catalogReviewFiles(id), ['2026-12-13-catalog-' + group]);
    assert.equal(requiresCatalogMathProof(id), true);
    const hands = Array.from({ length: 30 }, (_, i) => {
      const question = buildCatalogExercise(id, i);
      return { displayedId: question.id, gradedId: question.id, text: question.question };
    });
    const complete = batch => completeCatalogMathProof(catalogMathProof(id, batch));
    assert(complete(hands.slice(0, 20)), id);
    assert(complete(hands.slice(10)), id);
    for (const edit of [hands[0], { displayedId: 'stale' }, { gradedId: 'wrong' }, { text: hands[20].text }]) {
      assert(!complete([...hands.slice(0, 19), { ...hands[19], ...edit }]), id);
    }
  }
});

test('catalog binds visible context, prompt and choice text after shuffling', () => {
  const question = {
    id: 'mental-sample', question: 'Which cue matters?', scenario: { isPsychology: true, description: 'Plan A', context: 'Situation B' },
    options: ['a', 'b', 'c', 'd'].map(id => ({ id, text: 'Choice ' + id })),
  };
  const shown = {
    displayedId: question.id, context: 'Plan A\nSituation B', text: formatTrainingQuestionPrompt(question.question),
    options: [...question.options].reverse(),
  };
  verifyCatalogDisplay(question, shown);
  for (const patch of [
    { displayedId: 'different' }, { context: 'Plan A' }, { text: 'unrelated question' },
    { options: shown.options.slice(1) }, { options: [...shown.options.slice(1), shown.options[1]] },
    { options: shown.options.map((o, i) => ({ ...o, text: question.options[i].text })) },
  ]) assert.throws(() => verifyCatalogDisplay(question, { ...shown, ...patch }));
});

test('calculated prompts preserve casing and stated units even when the general formatter would rewrite them', () => {
  const source = buildCatalogExercise('mtt-001', 0);
  const question = { ...source, question: 'What is the cost in bb?' };
  const shown = { displayedId: question.id, text: question.question, options: question.options };
  verifyCatalogDisplay(question, shown);
  assert.throws(() => verifyCatalogDisplay(question, { ...shown, text: 'What Is The Cost In BB?' }));
});

test('production catalog locks all ten batches to the same deployment attested twice by the public site', async () => {
  const env = {
    GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main', GITHUB_REF_PROTECTED: 'true',
    GITHUB_SHA: base.EXPECTED_SHA, REQUESTED_EXPECTED_SHA: base.EXPECTED_SHA,
    REQUESTED_DEPLOYMENT_URL: base.DEPLOYMENT_URL, REQUESTED_VERIFICATION: 'production-catalog',
  };
  const live = { status: 'ok', version: env.GITHUB_SHA, commitSha: env.GITHUB_SHA,
    deploymentUrl: new URL(base.DEPLOYMENT_URL).host, deploymentId: 'dpl_active123',
    checks: { db: { status: 'ok' }, trainingGradingReceipt: { status: 'ok' } } };
  let calls = 0;
  const fetchFn = async (address, options) => {
    assert.equal(new URL(address).origin, 'https://smarter.poker');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    calls++;
    return { status: 200, json: async () => live };
  };
  const plan = await resolveTrainingReleasePlan(env, { fetchFn });
  assert.equal(calls, 2);
  assert.equal(plan.deployment_url, base.DEPLOYMENT_URL);
  assert.equal(plan.matrix.include.length, 10);
  assert.ok(plan.matrix.include.every(job => job.production_id === live.deploymentId));
  for (const extra of [{ REQUESTED_GAME_IDS: 'cash-001' }, { REQUESTED_VERIFY_RECOVERY: 'true' },
    { GITHUB_REF_PROTECTED: 'false' }, { REQUESTED_EXPECTED_SHA: '7'.repeat(40) },
    { REQUESTED_DEPLOYMENT_URL: 'https://hub-vanguard-different-smarter-poker.vercel.app' }]) {
    await assert.rejects(resolveTrainingReleasePlan({ ...env, ...extra }, { fetchFn }));
  }
  const workflow = readFileSync(new URL('../.github/workflows/training-phase6-public-certificate.yml', import.meta.url), 'utf8');
  assert.match(workflow, /options: \[.*production-catalog/);
  assert.match(workflow, /TRAINING_PRODUCTION_ID: \$\{\{ matrix.production_id \}\}/);
  assert.doesNotMatch(workflow, /inputs\.production_id/);
});

test('production browser refuses a mismatched immutable deployment before opening a game', async () => {
  const { catalogTarget } = await import('../scripts/ci/training-catalog-live.mjs');
  const config = { origin: base.DEPLOYMENT_URL, expectedSha: base.EXPECTED_SHA,
    productionId: 'dpl_active123', protectionBypassSecret: 'fixture' };
  const live = { status: 'ok', version: base.EXPECTED_SHA, commitSha: base.EXPECTED_SHA,
    deploymentUrl: new URL(base.DEPLOYMENT_URL).host, deploymentId: config.productionId,
    checks: { db: { status: 'ok' }, trainingGradingReceipt: { status: 'ok' } } };
  const target = catalogTarget(config, async (address, options) => {
    assert.equal(new URL(address).origin, base.DEPLOYMENT_URL);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['x-vercel-protection-bypass'], 'fixture');
    return { status: 200, json: async () => live };
  });
  assert.equal(target.origin, base.DEPLOYMENT_URL);
  assert.equal((await target.read()).deploymentId, config.productionId);
  live.deploymentId = 'dpl_other';
  await assert.rejects(target.read(), /deployment ID/);
  assert.throws(() => catalogTarget({ ...config, origin: 'https://example.org' }));
  assert.throws(() => catalogTarget({ ...config, protectionBypassSecret: '' }));
  const ordinary = catalogTarget({ ...config, productionId: undefined });
  assert.equal(ordinary.origin, 'https://smarter.poker');
});

test('the designated session follows only the admitted production origin and protection never enters storage', async () => {
  const dir = await mkdtemp(join(process.cwd(), '.catalog-certificate-test-'));
  const env = { ...base, RUNNER_TEMP: dir, TRAINING_VERIFICATION: 'results-desktop',
    TRAINING_GAME_IDS: 'mtt-001', GITHUB_REF_PROTECTED: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch',
    TRAINING_PRODUCTION_ID: 'dpl_verified123', VERCEL_AUTOMATION_BYPASS_SECRET: 'private-fixture' };
  const payload = Buffer.from(JSON.stringify({ sub: AUDIT_UUID })).toString('base64url');
  const session = { access_token: 'header.' + payload + '.fixture', refresh_token: 'fixture', user: { id: AUDIT_UUID } };
  try {
    for (const change of [{ GITHUB_EVENT_NAME: 'push' }, { GITHUB_REF_PROTECTED: 'false' },
      { TRAINING_PRODUCTION_ID: 'bad' }, { VERCEL_AUTOMATION_BYPASS_SECRET: '' }, { TRAINING_VERIFICATION: 'authority' }]) {
      assert.throws(() => validateConfig({ ...env, ...change }));
    }
    const receipt = await collectPublic(env, {
      createClient: () => ({ auth: {
        signInWithPassword: async () => ({ data: { session } }),
        getUser: async () => ({ data: { user: { id: AUDIT_UUID, email: env.TEST_USER_EMAIL } } }),
      } }),
      verifyCatalog: async ({ productionId, state, origin, protectionBypassSecret, resultsViewport }) => {
        assert.equal(productionId, env.TRAINING_PRODUCTION_ID);
        assert.equal(origin, env.DEPLOYMENT_URL);
        assert.deepEqual(state.origins.map(item => item.origin), [origin]);
        assert.equal(resultsViewport, 'desktop');
        assert.equal(protectionBypassSecret, env.VERCEL_AUTOMATION_BYPASS_SECRET);
        assert.ok(!JSON.stringify(state).includes(protectionBypassSecret));
        return 'scoped';
      },
    });
    assert.equal(receipt, 'scoped');
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
