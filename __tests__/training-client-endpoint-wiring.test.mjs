import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

test('every signed Training delivery and grading endpoint is private and uncacheable', () => {
  for (const endpoint of [
    'pages/api/training/batch-preload.js',
    'pages/api/training/custom-train.js',
    'pages/api/training/get-question.js',
    'pages/api/training/next-street.js',
    'pages/api/training/record-question.js',
    'pages/api/training/reissue-questions.js',
    'pages/api/training/save-progress.js',
    'pages/api/training/save-session.js',
  ]) {
    const source = read(endpoint);
    assert.match(source, /setHeader\('Cache-Control', 'private, no-store'\)/, endpoint);
    assert.match(source, /setHeader\('Vary', 'Authorization'\)/, endpoint);
  }
});

test('the Arena carries one stable signed-delivery session through every endpoint', () => {
  const hook = read('src/hooks/useGTOTrainer.js');

  assert.match(hook, /const trainingSessionIdRef = useRef\(null\)/);
  assert.match(hook, /trainingSessionGameIdRef\.current !== gameId/);
  assert.match(hook, /externalSessionId = null/);
  assert.match(hook, /externalSessionIdRef\.current !== normalizedExternalSessionId/);
  assert.match(hook, /trainingSessionIdRef\.current = normalizedExternalSessionId \|\| createClientTrainingSessionId\(\)/);
  assert.match(hook, /trainingSessionId,/);
  assert.match(hook, /sessionId: trainingSessionId/g);
  assert.match(hook, /sessionId: submission\.sessionId/);
  assert.match(hook, /attemptId: submission\.attemptId/);
  assert.match(hook, /snapshotKey: submission\.snapshotKey/);
  assert.match(hook, /sessionTargetHands: submission\.sessionTargetHands/);
  assert.match(hook, /decisionOrdinal: submission\.decisionOrdinal/);
  assert.match(hook, /assertSignedTrainingDelivery\(data, trainingSessionId/);

  const signedChecks = hook.match(/assertSignedTrainingDelivery\(/g) || [];
  assert.ok(signedChecks.length >= 6, 'every live, prefetch, continuation, and offline path is sealed');
});

test('custom requests carry config while next-street sends only the signed parent receipt', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  const preloadStart = hook.indexOf("const preloadAllQuestions = useCallback");
  const customStart = hook.indexOf("if (isCustomTrainerConfig(trainerConfig))", preloadStart);
  const customEnd = hook.indexOf('} else {', customStart);
  const custom = hook.slice(customStart, customEnd);

  assert.match(custom, /gameId,/);
  assert.match(custom, /level: effectiveLevel\.toString\(\)/);
  assert.match(custom, /difficulty: resolveDeliveryDifficulty\(trainerConfig\)/);
  assert.match(custom, /sessionId: trainingSessionId/);
  assert.match(custom, /trainerConfig\.targetStreet \|\| trainerConfig\.street/);
  assert.match(custom, /trainerConfig\.spotType/);
  assert.match(custom, /trainerConfig\.questionsCount/);

  const nextStreetStart = hook.indexOf('const advanceToNextStreet = useCallback');
  const nextStreetEnd = hook.indexOf('/**\n   * Save progress to database', nextStreetStart);
  const nextStreet = hook.slice(nextStreetStart, nextStreetEnd);
  const requestStart = hook.indexOf('function requestNextTrainingStreet(');
  const request = hook.slice(requestStart, hook.indexOf('\n}', requestStart));
  assert.match(nextStreet, /requestNextTrainingStreet\(activeContext\)/);
  assert.match(hook.slice(preloadStart, customStart), /requestNextTrainingStreet\(parentContext\)/);
  assert.match(request, /trainingFetch\('\/api\/training\/next-street', \{/);
  assert.match(request, /method: 'POST'/);
  assert.match(request, /JSON\.stringify\(\{ gradingReceipt: activeContext\.receipt \}\)/);
  assert.match(nextStreet, /attemptId: activeContext\.attemptId/);
  assert.match(nextStreet, /decisionOrdinal: Number\(activeContext\.decisionOrdinal\) \+ 1/);
  assert.match(nextStreet, /assertSignedTrainingDelivery\(data, activeContext\.sessionId, \{/);
  assert.doesNotMatch(nextStreet, /new URLSearchParams/);
  assert.doesNotMatch(nextStreet, /heroHand: hand\.heroHand/);
  assert.doesNotMatch(nextStreet, /pot: hand\.pot\.toString/);
  assert.match(nextStreet, /setAnswerSaveError\(/);
  assert.match(nextStreet, /const nextQ = hand\.applyServerContinuation\(data\)/);
  assert.match(nextStreet, /response\.status === 404 && data\?\.code === 'TRAINING_CONTINUATION_SOLVER_MISS'/);
  assert.match(nextStreet, /hand\.finishAtSolverBoundary\(data\.code\)/);
  assert.match(nextStreet, /return 'solver-boundary'/);
  assert.match(nextStreet, /return null/);
  assert.doesNotMatch(nextStreet, /setIsMultiStreetActive\(false\)/);
  assert.doesNotMatch(nextStreet, /multiStreetHandRef\.current = null/);

  const nextQuestionStart = hook.indexOf('const nextQuestion = useCallback');
  const nextQuestionEnd = hook.indexOf('/**\n   * Start next level', nextQuestionStart);
  const nextQuestion = hook.slice(nextQuestionStart, nextQuestionEnd);
  assert.match(nextQuestion, /const advanced = await advanceToNextStreet\(\)/);
  assert.match(nextQuestion, /if \(advanced === true\) return/);
  assert.match(nextQuestion, /advanced === null \|\| advanced === false[\s\S]*setShowFeedback\(true\)[\s\S]*return/);
  assert.match(nextQuestion, /advanced === 'solver-boundary'[\s\S]*completedHandSummary = finishedHand\.getHandSummary\(\)/);
  assert.match(nextQuestion, /await saveProgress[\s\S]*if \(completedHandSummary\) setHandSummary\(completedHandSummary\)[\s\S]*setIsMultiStreetActive\(false\)/);
  assert.doesNotMatch(
    nextQuestion.slice(
      nextQuestion.indexOf("if (advanced === 'solver-boundary')"),
      nextQuestion.indexOf('if (questionNumber >= effectiveQuestionsPerLevel)'),
    ),
    /setIsMultiStreetActive\(false\)|multiStreetHandRef\.current = null/,
    'a failed completion retry must retain the exact completed hand',
  );
});

test('configuration changes rotate the attempt and reset it before refetching', () => {
  const hook = read('src/hooks/useGTOTrainer.js');

  assert.match(hook, /const deliveryContractKey = createDeliveryContractKey\([\s\S]*gameId,[\s\S]*trainingSessionId,[\s\S]*trainerConfig,[\s\S]*selectedLevel/);
  assert.match(hook, /const sessionConfigContractKey = createDeliveryFamilyKey\(gameId, selectedLevel, trainerConfig\)/);
  assert.match(hook, /questionsCount: Number\(trainerConfig\?\.questionsCount\)/);
  assert.match(hook, /spotType: String\(trainerConfig\?\.spotType \|\| 'any'\)\.toLowerCase\(\)/);
  assert.match(hook, /loadedSessionConfigContractRef\.current !== sessionConfigContractKey/);
  assert.match(hook, /pendingSessionConfigContractRef\.current = sessionConfigContractKey/);
  assert.match(hook, /persistenceResult\?\.ok !== true[\s\S]*return;[\s\S]*pendingConfigContract[\s\S]*resetAttemptRuntimeRef\.current\(\)[\s\S]*activateFreshTrainingSession\('config'\)/);
  assert.match(hook, /loadedDeliveryContractRef\.current === deliveryContractKey/);
  assert.match(hook, /if \(showFeedback\) return/);
  assert.match(hook, /preloadRef\.current\(\)/);
  assert.doesNotMatch(hook, /applyDifficultyToQuestion/);
});

test('stale delivery responses cannot overwrite a newer session generation', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  assert.match(hook, /const deliveryGenerationRef = useRef\(0\)/);
  assert.match(hook, /deliveryGenerationRef\.current \+= 1/);
  assert.match(hook, /const captureTrainingLease = useCallback/);
  assert.match(hook, /lease\.generation === deliveryGenerationRef\.current/);
  assert.match(hook, /lease\.sessionId === trainingSessionIdRef\.current/);
  assert.ok((hook.match(/isTrainingLeaseActive\(requestLease\)/g) || []).length >= 12);
  assert.match(hook, /RECOVERABLE_ATTEMPT_START_CODES\.has\(err\?\.code\)/);
  assert.match(hook, /budget\.familyKey === familyKey && budget\.used/);
  assert.match(hook, /activateFreshTrainingSession\('attempt-recovery'\)/);
});

test('manual Next cannot outrun an immutable signed answer retry', () => {
  const hook = read('src/hooks/useGTOTrainer.js');

  assert.match(hook, /gradingReceipt: gradingContext\.receipt/);
  assert.match(hook, /submissionId: gradingContext\.submissionId/);
  assert.match(hook, /sessionId: gradingContext\.sessionId/);
  assert.match(hook, /attemptId: gradingContext\.attemptId/);
  assert.match(hook, /snapshotKey: gradingContext\.snapshotKey/);
  assert.match(hook, /countsTowardCompletion: gradingContext\.countsTowardCompletion/);
  assert.match(hook, /practiceOnly: gradingContext\.practiceOnly/);
  assert.match(hook, /assertRecordedAnswerAcknowledgement\(payload, submission\)/);
  assert.match(hook, /payload\?\.success !== true[\s\S]*payload\?\.submissionId[\s\S]*payload\?\.sessionId[\s\S]*payload\?\.attemptId[\s\S]*payload\?\.snapshotKey/);
  assert.match(hook, /if \(persistenceResult\?\.ok !== true\)[\s\S]*setAnswerSaveError[\s\S]*return/);
  assert.match(hook, /retryAnswerPersistence[\s\S]*persistPendingAnswer\(entry, \{ retry: true \}\)/);
  assert.match(hook, /navigator\.onLine === false[\s\S]*cannot be graded or credited/);
  assert.match(hook, /if \(!userId \|\| !gameId\) \{[\s\S]*ok: false/);
  assert.doesNotMatch(hook, /skipped: true/);
});

test('an expired signed hand has an explicit fresh-hand recovery and never retries the stale receipt', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  const arena = read('src/components/training/GodModeArena.jsx');
  const retryStart = hook.indexOf('const retryAnswerPersistence = useCallback');
  const retryEnd = hook.indexOf('/**\n   * Submit answer', retryStart);
  const retry = hook.slice(retryStart, retryEnd);

  assert.match(hook, /setAnswerSaveRequiresRefresh\(true\)/);
  assert.match(retry, /if \(entry\.result\?\.refreshRequired\)/);
  assert.match(retry, /await fetchSingleQuestion\(selectedLevel, questionNumber, \{ throwOnError: true \}\)/);
  assert.match(retry, /pendingAnswerPersistenceRef\.current = null/);
  assert.ok(
    retry.indexOf('await fetchSingleQuestion') < retry.indexOf('pendingAnswerPersistenceRef.current = null'),
    'the recovery token must survive until the fresh signed hand arrives',
  );
  assert.match(retry, /Keep the expired entry as a recovery token/);
  assert.doesNotMatch(
    retry.slice(retry.indexOf('if (entry.result?.refreshRequired)'), retry.indexOf('const result = await persistPendingAnswer')),
    /recordAnswer\(|persistPendingAnswer\(/,
  );
  assert.match(arena, /answerSaveRequiresRefresh \? 'Hand Expired'/);
  assert.match(arena, /answerSaveRequiresRefresh \? 'Load Fresh Hand' : 'Retry Save'/);
  assert.match(arena, /No Result Was Recorded\. Load A Fresh Signed Hand To Continue\./);
});

test('failed manual transitions keep answer persistence and initial-load errors in separate retry channels', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  const arena = read('src/components/training/GodModeArena.jsx');
  const fetchStart = hook.indexOf('const fetchSingleQuestion = useCallback');
  const fetchEnd = hook.indexOf('const reissueSignedQuestions = useCallback', fetchStart);
  const singleFetch = hook.slice(fetchStart, fetchEnd);
  const nextStart = hook.indexOf('const nextQuestion = useCallback');
  const nextEnd = hook.indexOf('/**\n   * Start next level', nextStart);
  const next = hook.slice(nextStart, nextEnd);

  assert.match(singleFetch, /if \(!throwOnError\) setError\(null\)/);
  assert.match(singleFetch, /if \(!throwOnError\) setError\(err\);\s*if \(throwOnError\) throw err/);
  assert.match(hook, /kind: 'continuation'/);
  assert.match(next, /kind: 'completion'/);
  assert.match(next, /kind: 'next-hand'/);
  assert.match(next, /fetchSingleQuestion\([\s\S]*questionNumber \+ 1,[\s\S]*throwOnError: true/);
  assert.match(next, /setQuestionNumber\(\(prev\) => prev \+ 1\)/);
  assert.ok(
    next.indexOf('setQuestionNumber((prev) => prev + 1)') > next.indexOf('await fetchSingleQuestion'),
    'the hand ordinal must advance only after the same-ordinal recovery succeeds',
  );
  assert.match(hook, /retryTransition: nextQuestion/);
  assert.match(arena, /data-testid="training-transition-error"/);
  assert.match(arena, /data-testid="training-transition-retry"/);
  assert.match(arena, /onClick=\{retryTransition\}/);
  assert.match(arena, /Retry Next Street/);
  assert.match(arena, /Retry Completion/);
  assert.match(arena, /Retry Next Hand/);
  assert.match(arena, /onNextHand=\{answerSaveError \? null : handleNextQuestion\}/);
});

test('lobby readiness is derived from the active question and resets after invalidation', () => {
  const arena = read('src/components/training/GodModeArena.jsx');

  assert.match(arena, /const splashReady = gamePhase === 'splash' && Boolean\(currentQuestion\) && !loading && !error/);
  assert.doesNotMatch(arena, /const \[splashReady, setSplashReady\]/);
  assert.match(arena, /const loadFailed = gamePhase === 'splash' && !currentQuestion && !loading && Boolean\(error\)/);
  assert.match(arena, /onClick=\{loadFailed \? handleRetryLoad : handleStartTraining\}/);
  assert.match(arena, /loadErrorCode === 'TRAINING_RESUME_AUTH'/);
  assert.match(arena, /trainingSignInHref\(window\.location\.pathname \+ window\.location\.search\)/);
  assert.match(arena, /'TRAINING_RESUME_EXPIRED', 'TRAINING_RESUME_UNSUPPORTED', 'TRAINING_RESUME_NOT_FOUND'/);
  assert.match(arena, /onClick=\{savedSessionUnavailable \? retryLevel : handleRetryLoad\}/);
  assert.match(arena, /disabled=\{!splashReady && !loadFailed\}/);
});

test('optional browser projections cannot suppress a persisted server verdict', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  const start = hook.indexOf('const finalizePersistedAnswer =');
  const end = hook.indexOf('// Preserve one immutable submission', start);
  const finalize = hook.slice(start, end);

  assert.match(finalize, /const finalizePersistedAnswer = \(recorded\) =>/);
  assert.match(finalize, /server has already graded and persisted/);
  assert.match(finalize, /catch \(projectionError\)/);
  assert.match(finalize, /finally \{[\s\S]*setFeedbackResult\(isCorrect \? 'correct' : 'wrong'\)/);
  assert.match(finalize, /const feedback = recorded\?\.feedback \|\| null/);
  assert.match(finalize, /finally \{[\s\S]*setExplanation\(feedback\.explanation \|\| renderedExplanation\)/);
  assert.match(finalize, /setShowFeedback\(true\)/);
  assert.match(finalize, /setLastSelectedAction\(selectedOptionId\)/);
});

test('completion rewards displayed by the Arena come only from the settled server result', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  const arena = read('src/components/training/GodModeArena.jsx');

  assert.match(hook, /setDiamondsEarned\(Number\(completion\.diamondsEarned\) \|\| 0\)/);
  assert.match(hook, /setGameComplete\(true\)[\s\S]*try \{[\s\S]*trainingSounds\.play[\s\S]*catch \(soundError\)[\s\S]*Completion sound failed \(non-critical\)/);
  assert.match(arena, /diamondReward: diamondsEarned/);
  assert.match(arena, /const totalReward = Number\(diamondsEarned\) \|\| 0/);
  assert.match(hook, /const dailyCapNotice = trainingDailyCapNotice[\s\S]*await postAttempt\('\/api\/training\/save-session'/);
  assert.match(hook, /setDiamondDailyCapReached\(trainingDailyCapNotice\(trainingAttemptBrowserStorage\(\), resumeKey, resume, completion\)\)/);
  assert.match(hook, /setDiamondDailyCapReached\(completion\.dailyCapNotice\)/);
  assert.match(arena, /diamondDailyCapReached\s*\? 'Session saved\. Daily Diamond limit reached\.'/);
  assert.doesNotMatch(arena, /calculateSessionDiamonds|getDiamondReward|checkSpeedBonus|speedBonusDiamonds/);
});

test('legacy questionGenerator is unreachable and cannot create unsigned submissions', () => {
  const utilityPath = path.join(ROOT, 'src/components/training/utils/questionGenerator.js');
  const utility = fs.readFileSync(utilityPath, 'utf8');
  const roots = ['src', 'pages'];
  const reachableImports = [];

  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(fullPath);
      else if (/\.(?:js|jsx|mjs|ts|tsx)$/.test(entry.name) && fullPath !== utilityPath) {
        const source = fs.readFileSync(fullPath, 'utf8');
        if (/from\s+['"][^'"]*questionGenerator|require\(['"][^'"]*questionGenerator/.test(source)) {
          reachableImports.push(path.relative(ROOT, fullPath));
        }
      }
    }
  };
  for (const root of roots) visit(path.join(ROOT, root));

  assert.deepEqual(reachableImports, []);
  assert.match(utility, /gameId,/);
  assert.match(utility, /gradingReceipt/);
  assert.match(utility, /submissionId/);
  assert.match(utility, /sessionId/);
  assert.match(utility, /attemptId/);
  assert.match(utility, /snapshotKey/);
  assert.match(utility, /sessionTargetHands/);
  assert.match(utility, /decisionOrdinal/);
  assert.match(utility, /A signed training question is required/);
  assert.match(utility, /const immutableSubmission = JSON\.stringify/);
  // TRAINING-REQUEST-CAPS-1 (2026-12-20): the helper's own loop re-sent a refused (429) answer 250 ms later,
  // inside the refused minute. Retrying now lives in the paced sender.
  assert.match(utility, /sendAnswerRecording\(\(\) => authedFetch\('\/api\/training\/record-question', \{/);
  assert.match(utility, /payload\?\.success !== true[\s\S]*payload\?\.attemptId[\s\S]*payload\?\.snapshotKey/);
  assert.doesNotMatch(utility, /catch \(err\).*Handled exception/);
});

test('every Arena host supplies one render-stable session identity', () => {
  const arena = read('src/components/training/GodModeArena.jsx');
  const warmup = read('pages/hub/training/quick-warmup.js');
  const autopilot = read('pages/hub/training/autopilot.js');
  const directArena = read('pages/hub/training/arena/[gameId].js');

  assert.match(arena, /useGTOTrainer\(gameId, engineType, level, trainerConfig, sessionId\)/);
  assert.match(warmup, /setArenaSessionId\(createWarmupRunId\(\)\)/);
  assert.match(warmup, /sessionId=\{arenaSessionId\}/);
  assert.doesNotMatch(warmup, /sessionId=\{`warmup-\$\{Date\.now\(\)\}`\}/);
  assert.match(autopilot, /setAutopilotRunId\(createAutopilotRunId\(\)\)/);
  assert.match(autopilot, /sessionId=\{`\$\{autopilotRunId\}-\$\{currentSpotIdx\}`\}/);
  assert.match(autopilot, /key=\{`\$\{autopilotRunId\}:\$\{currentSpotIdx\}:/);
  assert.doesNotMatch(autopilot, /sessionId=\{`autopilot-\$\{Date\.now\(\)\}`\}/);
  assert.match(directArena, /userId=\{userId\}/);
});

test('preload-only callers cannot discard receipts or outlive them', () => {
  const intro = read('src/components/training/GameIntroSplash.jsx');
  const preloader = read('pages/hub/training/gto-preloader.js');
  const cache = read('src/lib/training/offlineQuestionCache.js');

  assert.doesNotMatch(intro, /\/api\/training\/get-question/);
  assert.match(preloader, /const levelSessionId = `\$\{packSessionId\}-level-\$\{level\}`/);
  assert.match(preloader, /sessionId: levelSessionId/);
  assert.match(preloader, /assertSignedPackPayload\(payload, levelSessionId\)/);
  assert.match(preloader, /levelSessionIds/);
  assert.match(preloader, /version: 3/);
  assert.match(cache, /export const OFFLINE_QUESTION_CACHE_VERSION = 3/);
  assert.match(preloader, /OFFLINE_PACK_DELIVERY_CONTRACT/);
  assert.match(cache, /deliveryContract/);
  assert.match(cache, /questions\.every\(hasCompleteOfflineGradingContext\)/);
  assert.match(cache, /Math\.min\(\.\.\.expiries\)/);
  assert.match(cache, /RECEIPT_EXPIRY_SAFETY_MS/);
  assert.match(cache, /offlineQuestionCacheKey\(gameId, level, userId, contract\)/);
  assert.match(cache, /consumeOfflineQuestion/);
});

test('offline cache accepts only one complete signed attempt with unique JTIs', async () => {
  const {
    createOfflineQuestionCacheContract,
    getOfflineQuestionCacheTtl,
    offlineQuestionCacheKey,
  } = await import('../src/lib/training/offlineQuestionCache.js');
  const now = 1_000_000;
  const makeQuestion = (id, handOrdinal) => ({
    id,
    _gradingContext: {
      receipt: `receipt-${id}`,
      submissionId: `jti-${id}`,
      sessionId: 'session-one',
      attemptId: 'attempt-one',
      snapshotKey: `snapshot-${id}`,
      sessionKind: 'campaign',
      difficultyMode: 'grouped',
      sessionTargetHands: 20,
      handOrdinal,
      decisionOrdinal: 1,
      countsTowardCompletion: true,
      practiceOnly: false,
      expiresAt: new Date(now + 10 * 60 * 1000).toISOString(),
    },
  });
  const valid = Array.from(
    { length: 20 },
    (_, index) => makeQuestion(`q${index + 1}`, index + 1),
  );

  assert.equal(getOfflineQuestionCacheTtl(valid, now), 9 * 60 * 1000);
  assert.equal(getOfflineQuestionCacheTtl(valid.slice(1), now), 0);
  assert.equal(getOfflineQuestionCacheTtl(valid.map((question, index) => (
    index === 1
      ? { ...question, _gradingContext: { ...question._gradingContext, attemptId: 'attempt-two' } }
      : question
  )), now), 0);
  assert.equal(getOfflineQuestionCacheTtl(valid.map((question, index) => (
    index === 1
      ? { ...question, _gradingContext: { ...question._gradingContext, submissionId: 'jti-q1' } }
      : question
  )), now), 0);
  assert.equal(getOfflineQuestionCacheTtl(valid.map((question, index) => (
    index === 0
      ? { ...question, _gradingContext: { ...question._gradingContext, snapshotKey: null } }
      : question
  )), now), 0);
  assert.equal(getOfflineQuestionCacheTtl(valid.map((question, index) => (
    index === 1
      ? { ...question, _gradingContext: { ...question._gradingContext, snapshotKey: 'snapshot-q1' } }
      : question
  )), now), 0);
  assert.equal(getOfflineQuestionCacheTtl(valid.map((question, index) => (
    index === 1
      ? { ...question, _gradingContext: { ...question._gradingContext, difficultyMode: 'exact' } }
      : question
  )), now), 0);

  const fullContract = createOfflineQuestionCacheContract({
    difficulty: 'standard', gameMode: 'full', handSelection: 'all',
  });
  const riverContract = createOfflineQuestionCacheContract({
    difficulty: 'expert', gameMode: 'street', handSelection: 'all', targetStreet: 'river',
  });
  assert.notEqual(fullContract, riverContract);
  assert.notEqual(
    offlineQuestionCacheKey('cash-001', 1, 'user-one', fullContract),
    offlineQuestionCacheKey('cash-001', 1, 'user-one', riverContract),
  );
});

test('cache recovery preserves its attempt while deliberate replays remain practice-only', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  const arena = read('src/components/training/GodModeArena.jsx');

  assert.match(hook, /trainingFetch\('\/api\/training\/reissue-questions'/);
  assert.match(hook, /const reissueBody = \{[\s\S]*questionIds,[\s\S]*sessionId: sessionIdOverride/);
  assert.match(hook, /sessionKind,[\s\S]*parentAttemptId,[\s\S]*requestedHands: questionIds\.length/);
  assert.match(hook, /if \(attemptId\) reissueBody\.attemptId = attemptId/);
  assert.match(hook, /attemptId: cachedAttemptId/);
  assert.match(hook, /activateFreshTrainingSession\('offline-resume', cachedSessionId\)/);
  assert.match(hook, /assertSignedTrainingDelivery\(cachedPayload, cachedSessionId\)/);
  assert.match(hook, /createChildTrainingSessionId\(trainingSessionIdRef\.current, 'retrain'\)/);
  assert.match(hook, /const prefetchSessionId = createChildTrainingSessionId\([\s\S]*`prefetch-L\$\{nextLevel\}`/);
  assert.match(hook, /assertSignedTrainingDelivery\(data, prefetchSessionId\)/);
  assert.match(hook, /reissueSignedQuestions\(mistakes, nextSessionId, selectedLevel, \{/);
  assert.match(hook, /parentAttemptId: parentAttemptIds\[0\]/);
  assert.match(hook, /activateFreshTrainingSession\('retry'\)/);
  assert.match(hook, /activateFreshTrainingSession\('reset'\)/);
  assert.match(hook, /Using signed prefetch for level/);
  assert.doesNotMatch(hook, /reissueSignedQuestions\(\s*prefetched\.questions/);
  assert.match(hook, /setEffectiveQuestionsPerLevel\(signedTargetHands\)/);
  assert.match(hook, /const loadedQuestion = await fetchSingleQuestion\([\s\S]*setQuestionNumber\(\(prev\) => prev \+ 1\)/);
  assert.doesNotMatch(hook, /setEffectiveQuestionsPerLevel\(Math\.min\(/);
  assert.match(arena, /sessionId: trainingSessionId \|\| sessionId \|\| null/);
});

test('Results offers replay only when there is a wrong opening decision to reissue', () => {
  const arena = read('src/components/training/GodModeArena.jsx');
  const hook = read('src/hooks/useGTOTrainer.js');
  const replayButtons = [...arena.matchAll(/<(?:motion\.)?button\b[\s\S]*?<\/(?:motion\.)?button>/g)]
    .filter(match => match[0].includes('retrainMistakes('));
  assert.equal(replayButtons.length, 3);
  for (const button of replayButtons) {
    assert.match(arena.slice(0, button.index), /canReplayMistakes && \(\s*$/);
  }
  assert.match(hook, /canReplayMistakes: mistakeQuestionsRef\.current\.length > 0/);
  assert.match(arena, /Drill My \$\{replayableMistakeCount\}/);
});

test('the session takeaway prefers an explained, server-graded miss over a general score headline', async () => {
  const { recordedDecisionTakeaway } = await import('../src/lib/training/handHistoryEntry.js');
  const correct = { handOrdinal: 1, isCorrect: true, explanation: 'Check from the big blind.' };
  const missed = { handData: { handOrdinal: 7, isCorrect: false, explanation: 'Count suits before calling.' } };
  assert.equal(recordedDecisionTakeaway([correct, missed]), 'Hand 7: Count suits before calling.');
  assert.equal(recordedDecisionTakeaway([correct]), 'Hand 1: Check from the big blind.');
  assert.equal(recordedDecisionTakeaway([{ handOrdinal: 2, explanation: 'Unverified' }, { isCorrect: false }]), null);
  assert.match(read('src/components/training/GodModeArena.jsx'), /const topTakeaway = recordedDecisionTakeaway\(handHistory\)/);
});

test('a new level retains its verified prefetch and clears the previous level’s Results and replay candidates', () => {
  const hook = read('src/hooks/useGTOTrainer.js');
  const nextLevel = hook.slice(hook.indexOf('const startNextLevel ='), hook.indexOf('const retryLevel ='));
  assert.match(nextLevel, /prefetchedQuestions = prefetched.questions[\s\S]*?resetAttemptRuntimeRef\.current\(\);[\s\S]*?activateFreshTrainingSession\('level'[\s\S]*?setPreloadedQuestions\(prefetchedQuestions\)/);
  assert.match(nextLevel, /setEffectiveQuestionsPerLevel\(prefetchedQuestions.length\)/);
  const reset = hook.slice(hook.indexOf('resetAttemptRuntimeRef.current = () => {'), hook.indexOf('const preloadRef ='));
  assert.match(reset, /mistakeQuestionsRef.current = \[\]/);
  assert.match(reset, /gtowScoring.resetScore\(\)/);
});

// Run the production preload callback without mounting the Arena. Substitute
// its browser, network and state boundaries, retaining its actual branching,
// launch identity, request construction and signed envelope checks.
async function runPreload(config, { status = 200, offline = false, length = 10, kind = 'custom', stale = false } = {}) {
  const hook = read('src/hooks/useGTOTrainer.js');
  const helpers = hook.slice(hook.indexOf('function trainingApiResponseError('), hook.indexOf('function assertRecordedAnswerAcknowledgement('));
  const marker = 'const preloadAllQuestions = useCallback(';
  const start = hook.indexOf(marker) + marker.length;
  const preload = hook.slice(start, hook.indexOf('\n  }, [', start) + 4);
  const trace = { urls: [], cache: 0, resume: 0, fallback: 0, saves: 0 };
  const sessionId = 'session-123', attemptId = 'attempt-1', gameId = 'cash-022';
  const questions = Array.from({ length }, (_, index) => ({
    id: 'q' + index, policyChecksum: 'a'.repeat(64),
    _gradingContext: {
      sessionId, attemptId, sessionKind: kind, sessionTargetHands: length, submissionId: 'sub' + index,
      snapshotKey: 'key' + index, receipt: 'test', decisionOrdinal: 1, handOrdinal: index + 1,
      countsTowardCompletion: true, practiceOnly: false, expiresAt: '2099-01-01T00:00:00Z',
    },
  }));
  const payload = status === 200 ? {
    sessionId, attemptId, gameId, sessionKind: kind, targetHands: length, questions,
    ...(config.syncedHandId ? { syncedHand: {
      handId: stale ? 'stale' : config.syncedHandId, participantVerified: true, gameId, sessionId,
    } } : {}),
  } : { error: 'Access denied', code: 'PARTICIPANT_ACCESS_DENIED' };
  const { isCustomTrainerConfig } = await import('../src/lib/training/trainerConfigMode.mjs');
  const scope = {
    gameId, selectedLevel: 1, trainerConfig: { difficulty: 'standard', ...config }, trainingSessionId: sessionId,
    effectiveQuestionsPerLevel: 20, QUESTIONS_PER_LEVEL: 20, questionNumber: 1, userId: 'user',
    isCustomTrainerConfig, navigator: { onLine: !offline }, console: { warn() {} }, window: undefined,
    captureTrainingLease: () => ({ sessionId }), isTrainingLeaseActive: () => true,
    setLoading() {}, setPreloadComplete() {}, setError: error => { trace.error = error?.message || error; },
    resumeKey: 'same-launch', launchFamily: 'family', trainingAttemptBrowserStorage: () => ({}),
    readTrainingAttemptResume: () => { trace.resume++; return null; },
    rememberTrainingAttempt: () => { trace.saves++; }, terminalRecoveryBudgetRef: {}, getWeakSpots: () => [],
    offlineCacheContract: 'shared', getOfflineQuestions: async () => { trace.cache++; return []; },
    setOfflineQuestions: async () => { trace.cache++; }, sendQuestionPreload: send => send(),
    trainingFetch: async url => {
      trace.urls.push(url);
      if (offline) throw new Error('Connection lost');
      return { status, ok: status === 200, text: async () => JSON.stringify(payload) };
    },
    RECOVERABLE_ATTEMPT_START_CODES: new Set(), fetchSingleQuestion: () => { trace.fallback++; },
    applyStreetFilter: rows => rows, setPreloadedQuestions: rows => { trace.loaded = rows.length; },
    setEffectiveQuestionsPerLevel() {}, activateNewTrainingQuestion: q => { trace.first = q.id; },
  };
  const { load, family } = Function(...Object.keys(scope), helpers +
    '\nreturn { load: ' + preload + ', family: createDeliveryFamilyKey(gameId, 1, trainerConfig) };')(...Object.values(scope));
  await load();
  return { ...trace, family };
}

test('bound drills never resume, cache or fall back to a different campaign after denial or lost connectivity', async () => {
  for (const config of [{ configType: 'catalog-preset', questionsCount: 10 }, { syncedHandId: 'hand-1' }, { duelToken: 'token' }]) {
    for (const failure of [{ status: 403 }, { offline: true }, { length: 20, kind: 'campaign' }]) {
      const result = await runPreload(config, failure);
      assert.ok(result.error, JSON.stringify(result));
      assert.equal(result.loaded, undefined);
      assert.equal(result.first, undefined);
      assert.equal(result.urls.length, 1);
      assert.deepEqual([result.resume, result.cache, result.fallback, result.saves], [0, 0, 0, 0]);
    }
    const served = await runPreload(config);
    assert.equal(served.error, null);
    assert.equal(served.loaded, 10);
    assert.equal(served.first, 'q0');
    const url = new URL(served.urls[0], 'https://example.test');
    assert.equal(url.pathname, '/api/training/batch-preload');
    assert.equal(url.searchParams.get('count'), '10');
    for (const key of ['duelToken', 'syncedHandId']) assert.equal(url.searchParams.get(key), config[key] || null);
    assert.deepEqual([served.resume, served.cache, served.fallback, served.saves], [0, 0, 0, 0]);
  }
  const stale = await runPreload({ syncedHandId: 'hand-1' }, { stale: true });
  assert.ok(stale.error);
  assert.equal(stale.first, undefined);
});

test('a 20-hand campaign keeps its own identity, signed delivery, resume, cache and independent fallback', async () => {
  const preset = { configType: 'catalog-preset', questionsCount: 20 };
  const campaign = await runPreload(preset, { length: 20, kind: 'campaign' });
  const warmup = await runPreload({ ...preset, questionsCount: 10 });
  assert.notEqual(campaign.family, warmup.family);
  assert.equal(campaign.error, null);
  assert.equal(campaign.loaded, 20);
  assert.deepEqual([campaign.resume, campaign.cache, campaign.saves], [1, 1, 1]);
  assert.equal((await runPreload(preset, { status: 503 })).fallback, 1);
  assert.equal((await runPreload(preset, { offline: true })).fallback, 1);

  // A signed linked pack has its own endpoint even if it also lists ten hands.
  const linked = await runPreload({ drillPackToken: 'signed-pack', questionsCount: 10 });
  assert.deepEqual([linked.urls.length, linked.fallback], [0, 1]);
});
