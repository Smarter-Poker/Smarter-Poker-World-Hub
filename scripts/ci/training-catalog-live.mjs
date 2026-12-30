import { formatTrainingQuestionPrompt } from '../../src/lib/training/formatQuestionPrompt.mjs';
import { lessons } from '../../src/lib/training/catalogLessons.mjs';
import { gradeCanonicalPolicyDecision } from '../../src/lib/training/cacheTruthContract.mjs';
import { applyDifficultyToQuestion } from '../../src/lib/training/difficultyQuestionContract.mjs';
import { trainingQuestionDigest } from '../../src/lib/training/gradingReceipt.mjs';
import { readablePokerCard } from '../../src/lib/pokerCardMarkup.js';
import { trainingCardImage } from '../../src/lib/training/questionPresentation.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { TRAINING_LIBRARY } from '../../src/data/TRAINING_LIBRARY.js';
import { createSlidingWindowRequestPacer, readDeploymentIdentity, validateImmutableDeploymentUrl,
  installAttestationProtectionBypassRoute, closeAttestationBrowserContext } from '../training-phase6-production-delivery-attestation.mjs';

import { installCatalogTiming, readCatalogTiming, summarizeCatalogTiming } from './training-catalog-timing.mjs';
import { catalogMathProof, completeCatalogMathProof, requiresCatalogMathProof } from './training-catalog-math-proof.mjs';

export const CATALOG_ORIGIN = 'https://smarter.poker';
const ANSWER_TIMEOUT = 20_000;
const DECISION_SELECTOR = '.sp-club-gto-actions button[data-action], button[data-training-answer-option]';
const RECOVERY_HANDS = 20;
const START_PATHS = ['/api/training/batch-preload', '/api/training/get-question', '/api/training/custom-train'];
const COMPLETION_PATHS = ['/api/training/save-progress', '/api/training/save-session'];
const RESUME_PATH = '/api/training/resume-attempt';
const REISSUE_PATH = '/api/training/reissue-questions';

export function summarizeCatalogTimeout(error) {
  if (error?.name !== 'TimeoutError') return null;
  const log = error.message || '';
  if (/intercepts pointer events/.test(log)) return 'pointer-intercepted';
  if (/element is not stable/.test(log)) return 'moving-control';
  if (/element is outside of the viewport/.test(log)) return 'outside-viewport';
  if (/element is not enabled/.test(log)) return 'disabled-control';
  if (/element is not visible/.test(log)) return 'hidden-control';
  if (/element was detached/.test(log)) return 'detached-control';
  return 'condition-not-met';
}

async function readFailureState(page, gameId) {
  return page.evaluate(({ gameId, decisionSelector }) => {
    const surface = document.querySelector(`[data-training-game-id="${gameId}"]`);
    const entry = document.querySelector(`[data-training-play-game="${gameId}"]`);
    const play = entry?.matches('button') ? entry : entry?.querySelector('[data-play-game]');
    const controls = Array.from(surface?.querySelectorAll(decisionSelector) || []);
    const saveStatus = surface?.querySelector('[data-training-answer-status]')
      ?.getAttribute('data-training-answer-status');
    const hitTest = element => {
      if (!element) return 'absent';
      const box = element.getBoundingClientRect();
      const x = Math.max(0, box.left) + Math.min(window.innerWidth, box.right);
      const y = Math.max(0, box.top) + Math.min(window.innerHeight, box.bottom);
      if (!box.width || !box.height) return 'hidden';
      if (box.right <= 0 || box.bottom <= 0 || box.left >= window.innerWidth
        || box.top >= window.innerHeight) return 'offscreen';
      const hit = document.elementFromPoint(x / 2, y / 2);
      return element.contains(hit) ? 'clear' : 'obscured';
    };
    return {
      hasStoredSession: Boolean(localStorage.getItem('smarter-poker-auth')),
      arenaState: {
        foldConfirmation: Boolean(surface?.querySelector('[data-training-fold-confirmation="true"]')),
        transitionError: Boolean(document.querySelector('[data-testid="training-transition-error"]')),
        answerSaveError: Boolean(document.querySelector('[data-testid="training-answer-save-error"]')),
        saveStatus: ['ready', 'saving', 'loading-hand', 'error'].includes(saveStatus) ? saveStatus : null,
        answerControls: controls.length,
        enabledAnswerControls: controls.filter(element => !element.matches(':disabled')).length,
        feedbackVisible: Boolean(surface?.querySelector('[data-training-feedback="verdict"]')?.getClientRects().length),
      },
      hitTests: {
        play: hitTest(play),
        answer: hitTest(controls.find(element => !element.matches(':disabled'))),
      },
    };
  }, { gameId, decisionSelector: DECISION_SELECTOR }).catch(() => null);
}

export const RESULTS_VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 } },
};

const TRAINING_REQUEST_PATHS = new Set([
  ...START_PATHS,
  ...COMPLETION_PATHS,
  '/api/training/record-question',
  RESUME_PATH,
  REISSUE_PATH,
]);

export function assertCatalogRecovery(payload, identity, { completed, diamondsEarned, practiceHands, savedHands }) {
  assert.ok(payload?.success === true, 'the server did not recover the attempt');
  assert.equal(payload.state, completed ? 'complete' : 'open', 'the recovered attempt has the wrong lifecycle state');
  assert.ok(payload.attemptId === identity.attemptId && payload.sessionId === identity.sessionId
    && payload.gameId === identity.gameId, 'the recovered attempt differs from the original');
  const targetHands = practiceHands ?? RECOVERY_HANDS;
  const answeredHands = completed ? targetHands : (savedHands ?? targetHands - 1);
  assert.equal(payload.targetHands, targetHands, 'recovery changed the signed session length');
  if (practiceHands !== undefined) {
    assert.ok(payload.sessionKind === 'replay' && payload.practiceOnly === true, 'recovery lost the practice entitlement');
    if (completed) {
      assert.ok(payload.completion?.practiceOnly === true && payload.completion?.passed === true,
        'reopening Results lost the passing practice-only verdict');
      assert.equal(payload.completion.correct, practiceHands, 'reopening Results changed the practice score');
    }
  }
  assert.equal(payload.answeredHands, answeredHands, 'recovery skipped or repeated a saved hand');
  assert.equal(payload.answers?.length, answeredHands, 'recovery is missing saved decisions');
  assert.equal(payload.nextHandOrdinal, completed ? null : answeredHands + 1, 'recovery resumed the wrong hand');
  assert.equal(payload.questions?.length, completed ? 0 : targetHands - answeredHands, 'recovery returned unexpected decisions');
  if (completed) {
    assert.equal(payload.completion?.hasResults, true, 'the original Session Results were not saved');
    assert.equal(payload.completion?.diamondsEarned, diamondsEarned, 'recovery changed the saved award');
  } else {
    const context = payload.questions[0]?._gradingContext;
    assert.ok(context?.receipt && context.attemptId === identity.attemptId && context.sessionId === identity.sessionId,
      'the recovered signed question belongs to a different attempt');
    assert.equal(context?.handOrdinal, answeredHands + 1, 'the recovered signed question has the wrong ordinal');
    assert.equal(context?.decisionOrdinal, 1, 'recovery verifies single-decision hands only');
    if (practiceHands !== undefined) assert.equal(context.practiceOnly, true, 'recovered hand must remain practice-only');
  }
}

async function reloadSavedAttempt(page, origin, identity, expectation) {
  const [response, navigation] = await Promise.all([
    page.waitForResponse(candidate => {
      const url = new URL(candidate.url());
      return url.origin === origin && url.pathname === RESUME_PATH && candidate.request().method() === 'POST';
    }, { timeout: ANSWER_TIMEOUT }),
    page.reload({ waitUntil: 'domcontentloaded', timeout: ANSWER_TIMEOUT }),
  ]);
  assert.ok(navigation?.ok(), 'Training did not reload successfully');
  assert.ok(response.ok(), 'Training recovery request failed');
  const request = response.request().postDataJSON();
  assert.ok(request.attemptId === identity.attemptId && request.sessionId === identity.sessionId
    && request.gameId === identity.gameId, 'reload requested a different attempt');
  assertCatalogRecovery(await response.json(), identity, expectation);
}

export function orderCatalogGames(games) {
  const categoryStarters = [...new Set(games.map(game => game.category))]
    .map(category => games.find(game => game.category === category));
  const remaining = games.filter(game => !categoryStarters.includes(game));
  return { categoryStarters, gamesInOrder: [...categoryStarters, ...remaining] };
}

export function selectCatalogGames(games, selection) {
  if (!selection?.trim()) return games;
  const requested = selection.split(',').map(id => id.trim());
  const ids = new Set(requested);
  assert.equal(ids.size, requested.length, 'duplicate Training game in requested selection');
  const selected = games.filter(game => ids.has(game.id));
  assert.equal(selected.length, requested.length, 'unknown Training game in requested selection');
  return selected;
}

// Compare what the player sees with the server's post-answer reveal for that decision.
export function checkStrategyReveal(feedback, state, rows) {
  const frequencies = feedback.gtoFrequencies;
  if (state === 'unavailable') {
    assert.equal(rows.length, 0, 'an unavailable strategy showed numeric bars');
    assert.ok(!feedback.solverVerified || !frequencies || !Object.keys(frequencies).length,
      'a measured strategy disappeared');
    return;
  }
  assert.equal(state, 'verified', 'unknown chart state');
  assert.equal(feedback.solverVerified, true, 'an unmeasured decision showed a strategy chart');
  assert.ok(frequencies && rows.length, 'a verified chart has no action frequencies');
  const seen = new Set();
  for (const { action, percent, text } of rows) {
    assert.ok(!seen.has(action) && Object.hasOwn(frequencies, action), 'unexpected chart action');
    seen.add(action);
    assert.ok(percent !== null && percent !== '' && Number.isFinite(Number(percent)), 'missing chart value');
    const measured = frequencies[action];
    assert.ok(typeof measured === 'number' && Number.isFinite(measured), 'missing measured action value');
    assert.equal(Number(percent), measured, 'bar differs from the measured action frequency');
    const visible = text.match(/([\d.]+)\s*%\s*$/);
    assert.ok(visible && Math.abs(Number(visible[1]) - measured) <= 0.051,
      'visible percentage differs from measured frequency');
  }
  assert.deepEqual([...seen].sort(), Object.keys(frequencies).sort(), 'chart omitted measured actions');
}

async function verifyCoachingReveal(surface, verdict, receipt, request) {
  const { feedback } = receipt;
  assert.ok(feedback?.correctAnswer, 'missing server answer key');
  assert.equal(await verdict.getAttribute('data-correct-action'), feedback.correctAnswer,
    'visible answer key differs from the graded action');
  assert.equal(await verdict.getAttribute('data-selected-action'), request.answerId ?? request.selectedAnswer,
    'visible selection differs from the submitted action');
  const visibleText = value => String(value).replace(/\s+/g, ' ').trim().toLowerCase();
  assert.ok(visibleText(await verdict.innerText()).includes(visibleText(feedback.correctAnswerText)),
    'graded answer label is missing from the verdict');
  const explanation = verdict.locator('[data-training-feedback="explanation"]');
  await explanation.waitFor({ timeout: ANSWER_TIMEOUT });
  const coaching = visibleText(await explanation.innerText());
  assert.ok(coaching.length && (!feedback.explanation || coaching.includes(visibleText(feedback.explanation))),
    'visible coaching differs from the server explanation');
  if (!(await verdict.evaluate(node => node.classList.contains('sp-training-feedback')))) return 'verdict';
  const expand = surface.getByRole('button', { name: 'Show Coaching Details', exact: true });
  if (await expand.isVisible()) await expand.click();
  return verifyStrategyChart(surface, feedback);
}

async function verifyStrategyChart(surface, feedback) {
  const chart = surface.locator('[data-training-feedback="strategy"]');
  await chart.waitFor({ timeout: ANSWER_TIMEOUT });
  const state = await chart.getAttribute('data-frequency-state');
  const rows = await chart.locator('[data-frequency-action]').evaluateAll(nodes => nodes.map(node => ({
    action: node.getAttribute('data-frequency-action'),
    percent: node.getAttribute('data-frequency-percent'),
    text: node.innerText,
  })));
  checkStrategyReveal(feedback, state, rows);
  return state;
}

function traceArenaRequests(page, origin) {
  const responses = [];
  const pageErrors = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin === origin && TRAINING_REQUEST_PATHS.has(url.pathname)) {
      if (responses.length === 12) responses.splice(1, 1);
      responses.push({ path: url.pathname, http: response.status() });
    }
  });
  page.on('pageerror', error => {
    if (pageErrors.length < 4) {
      pageErrors.push(['ReferenceError', 'TypeError', 'SyntaxError'].includes(error.name) ? error.name : 'Error');
    }
  });
  return { responses, pageErrors };
}

async function verifyBrowserSession(context, origin) {
  const page = await context.newPage();
  try {
    const opened = await page.goto(`${origin}/hub/training`, { waitUntil: 'domcontentloaded' });
    assert.ok(opened?.ok() && new URL(page.url()).origin === origin, 'Training Home did not load');
    const probe = await page.evaluate(async () => {
      const session = JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null');
      if (!session?.access_token) return { status: null, success: false };
      const response = await fetch('/api/training/get-sessions?limit=1', {
        headers: { Authorization: `Bearer ${session.access_token}` },
        signal: AbortSignal.timeout(15000),
      });
      const body = await response.json().catch(() => null);
      return { status: response.status, success: body?.success === true };
    });
    console.log(JSON.stringify({ event: 'training-catalog-browser-session', ...probe }));
    assert.ok(probe.success, 'the production browser did not establish an authenticated Training session');
  } finally {
    await page.close();
  }
}

export async function findCatalogPlayButton(page, game) {
  const entry = page.locator(`[data-training-play-game="${game.id}"]`);
  await page.locator('[data-training-play-game]').first().waitFor({ timeout: ANSWER_TIMEOUT });
  if (!await entry.count()) {
    // Search the category's full catalog, independent of the current order or page.
    const search = page.getByRole('main').getByRole('searchbox', { name: /^Search / });
    await search.fill(game.name);
    await entry.waitFor({ timeout: ANSWER_TIMEOUT });
  }
  const play = page.locator(
    `button[data-training-play-game="${game.id}"], [data-training-play-game="${game.id}"] button[data-play-game="${game.id}"]`,
  );
  await play.waitFor({ timeout: ANSWER_TIMEOUT });
  return play;
}

export function practiceAnswersForDelivery(delivery, request, parent, missedAnswers) {
  assert.ok(request.parentAttemptId === parent.attemptId && request.gameId === parent.gameId
    && request.sessionKind === 'replay', 'replay did not select this completed campaign');
  assert.ok(delivery?.success === true && delivery.sessionKind === 'replay' && delivery.gameId === parent.gameId
    && delivery.attemptId && delivery.attemptId !== parent.attemptId
    && delivery.sessionId && delivery.sessionId !== parent.sessionId
    && request.sessionId === delivery.sessionId, 'replay must start a distinct practice attempt');
  assert.ok(missedAnswers.size > 0 && delivery.targetHands === missedAnswers.size
    && delivery.questions?.length === missedAnswers.size, 'replay must cover the missed hands');
  assert.deepEqual(new Set(delivery.questions.map(question => question.id)), new Set(missedAnswers.keys()),
    'replay includes a different question');
  return delivery.questions.map((question, index) => {
    const context = question._gradingContext;
    assert.ok(context?.practiceOnly === true && context.attemptId === delivery.attemptId
      && context.sessionId === delivery.sessionId && context.handOrdinal === index + 1
      && context.decisionOrdinal === 1, 'invalid signed replay order or practice entitlement');
    return { questionId: question.id, answerId: missedAnswers.get(question.id) };
  });
}

export function assertPracticeCompletion(completion, hands) {
  assert.ok(hands > 0 && completion.practiceOnly === true && completion.passed === true
    && completion.requiredQuestions === hands && completion.answered === hands
    && completion.correct === hands && completion.diamondsEarned === 0, 'expected a passing, zero-Diamond practice replay');
}

const flopFiles = new Map([
  ['cash-002', ['2026-12-13-flop']],
  ['cash-021', ['2026-12-13-mixed-strategies']],
  ['cash-006', ['2026-12-13-position-power']],
  ['cash-022', ['2026-12-13-texture-reading']],
]);

const reviewedFiles = new Map([
  ...flopFiles,
  ...Object.keys(lessons).map(id => {
    const game = TRAINING_LIBRARY.find(item => item.id === id);
    const group = { ADVANCED: 'adv', CASH: 'cash', MTT: 'mtt', SPINS: 'spins' }[game.category];
    assert.ok(group, 'missing exercise packet group');
    return [id, ['2026-12-13-catalog-' + group]];
  }),
  ...TRAINING_LIBRARY.filter(game => game.category === 'PSYCHOLOGY')
    .map(game => [game.id, ['2026-12-13-mental-skills']]),
  ['psy-003', ['2026-12-09-cooler-cage', '2026-12-13-cooler-cage']],
  ['psy-001', ['2026-12-13-tilt-control']],
  ['adv-002', ['2026-12-13-suit-comparisons']],
  ['adv-006', ['2026-12-13-ev-calculations']],
  ['adv-013', ['2026-12-13-combo-counting']],
  ['psy-019', ['2026-12-13-autopilot-escape']],
  ['psy-020', ['2026-12-13-mind-master']],
  ...['psy-011', 'psy-014', 'psy-015'].map(id => [id, ['2026-12-13-session-limits']]),
]);

export function catalogReviewFiles(gameId) {
  const files = reviewedFiles.get(gameId);
  assert.ok(files, 'missing catalog review files');
  return [...files];
}

async function loadReviewedPackets(gameId) {
  const files = catalogReviewFiles(gameId);
  const bank = new Map();
  for (const file of files) {
    const url = new URL('../../docs/training/reviews/' + file + '.json', import.meta.url);
    for (const packet of JSON.parse(await readFile(url, 'utf8')).packets) {
      const { question } = packet;
      if (question.gameId !== gameId) continue;
      assert.ok(!bank.has(question.id), 'duplicate reviewed question');
      bank.set(question.id, packet);
    }
  }
  assert.ok(bank.size >= 20, 'incomplete reviewed bank');
  return bank;
}

// Bind the question before the click. The public report keeps only counts.
export function verifyCatalogDisplay(question, shown) {
  const clean = text => String(text || '').replace(/\s+/gu, ' ').trim();
  assert.ok(question?.id && question.id === shown?.displayedId, 'incorrect visible question');
  const expected = question.scenario?.isSuitComparison || question.scenario?.isCatalogExercise
    ? question.question : formatTrainingQuestionPrompt(question.question);
  assert.ok(clean(expected) && clean(shown.text) === clean(expected), 'incorrect visible prompt');
  if (question.scenario?.isPsychology) {
    const visible = clean(shown.context + ' ' + shown.text).toLowerCase();
    for (const value of [question.scenario.description, question.scenario.context, question.scenario.action]) {
      if (clean(value)) assert.ok(visible.includes(clean(value).toLowerCase()), 'missing mental exercise context');
    }
  }
  const choices = new Map(shown.options.map(option => [option.id, clean(option.text)]));
  assert.ok(shown.options.length === 4 && choices.size === 4 && question.options.length === 4
    && question.options.every(option => clean(option.text) && choices.get(option.id) === clean(option.text)),
    'incorrect visible choices');
}

// Compare the actual signed submission and visible coaching with the independent
// editorial packet. Do not store a private answer or token in public evidence.
export function verifyCatalogConcept(question, request, receipt, visibleExplanation) {
  const clean = value => String(value || '').replace(/\s+/gu, ' ').trim();
  assert.ok(question && question.gameId === request.gameId && question.id === request.questionId,
    'unreviewed or mismatched concept');
  assert.ok(question.options.some(option => option.id === request.selectedAnswer), 'unknown choice');
  assert.equal(receipt.evidence?.isCorrect, request.selectedAnswer === question.correctAnswer, 'incorrect grade');
  assert.ok(receipt.feedback?.correctAnswer === question.correctAnswer, 'incorrect answer key');
  assert.ok(clean(question.explanation) && clean(receipt.feedback.explanation) === clean(question.explanation)
    && clean(visibleExplanation) === clean(question.explanation), 'coaching differs from reviewed explanation');
  assert.ok(receipt.evidence.solverVerified === false && receipt.evidence.evLossMeasured === false,
    'concept was graded as a measured solver hand');
}

// The API validates the signature. Independently bind the accepted envelope to
// the reviewed packet and the decision on screen, without reporting its contents.
export function verifyCatalogFlop(packet, request, receipt, shown) {
  const question = packet?.question;
  const checksum = packet?.review?.evidence?.policyChecksum;
  const valid = (value, label) => assert.ok(value, 'flop verification failed: ' + label);
  valid(flopFiles.has(question?.gameId) && request.gameId === question.gameId
    && request.questionId === question.id && receipt.success === true, 'reviewed question');
  valid(/^[a-f0-9]{64}$/.test(checksum) && checksum === request.policyChecksum
    && checksum === question.policyChecksum, 'policy checksum');
  const { evidence, feedback } = receipt;
  const mode = request.gradingMode;
  valid(['simple', 'grouped', 'exact'].includes(mode) && evidence?.difficultyMode === mode
    && evidence.gradeMode === 'solver-decision' && !evidence.rng && !request.rng, 'standard grading');
  valid(/^[\w-]+\.[\w-]+$/.test(request.gradingReceipt), 'missing signed envelope');
  let signed;
  try {
    signed = JSON.parse(Buffer.from(request.gradingReceipt.split('.')[0], 'base64url').toString());
  } catch {
    assert.fail('unreadable signed envelope');
  }
  valid(signed?.jti && signed.jti === request.submissionId && signed.jti === receipt.submissionId
    && signed.gameId === request.gameId && signed.questionId === request.questionId
    && signed.difficultyMode === mode && signed.decisionOrdinal === 1
    && signed.questionDigest === trainingQuestionDigest(applyDifficultyToQuestion(question, mode)), 'signed decision');
  for (const key of ['attemptId', 'sessionId', 'snapshotKey', 'handOrdinal', 'decisionOrdinal']) {
    valid(signed[key] && signed[key] === request[key] && signed[key] === receipt[key], key);
  }
  for (const key of ['artifactId', 'scenarioHash']) {
    const source = question.solverProvenance?.[key] ?? question.scenario?.[key];
    valid(source && receipt[key] === source && feedback?.[key] === source, key);
  }

  const policy = question.solverPolicy;
  const actions = policy?.actions || [];
  const ids = new Set(actions.map(action => action.id));
  valid(ids.size === 4 && actions.length === 4 && ids.has(request.selectedAnswer)
    && Array.isArray(shown.options) && shown.options.length === ids.size && new Set(shown.options).size === ids.size
    && shown.options.every(id => ids.has(id)), 'legal action controls');
  valid(evidence.solverVerified === true && feedback.solverVerified === true
    && evidence.evLossMeasured === true && policy.chipEv?.measuredByAction === true
    && feedback.evData?.actionEVsMeasured === true && feedback.evData.unit === 'big_blinds', 'measured EV');
  for (const [key, map] of Object.entries({
    frequencies: feedback.frequencies, gtoFrequencies: feedback.gtoFrequencies,
    actionEVs: feedback.actionEVs, measured: feedback.evData.actionEVs,
  })) {
    valid(map && Object.keys(map).length === ids.size && actions.every(({ id, frequency, chipEvBb, legal }) => {
      if (!legal || !Number.isFinite(map[id])) return false;
      if (key === 'frequencies') return map[id] === question.frequencies[id] && Math.abs(map[id] - frequency) < 1e-7;
      if (key === 'gtoFrequencies') return map[id] === question.gtoFrequencies[id] && Math.abs(map[id] - frequency * 100) < 1e-5;
      return map[id] === question.actionEVs[id] && chipEvBb === policy.chipEv.byAction[id]
        && Math.abs(map[id] - chipEvBb) <= 0.00005001;
    }), key);
  }
  const canonical = gradeCanonicalPolicyDecision(policy, request.selectedAnswer);
  valid(canonical.valid && canonical.solverVerified && canonical.evLossMeasured
    && evidence.canonicalSolverClassification === canonical.classification, 'canonical grade');
  for (const key of ['optimalAction', 'evLoss', 'classification', 'isCorrect', 'selectedFrequency', 'optimalFrequency']) {
    valid(evidence[key] === canonical[key], key);
  }
  const selected = actions.find(action => action.id === request.selectedAnswer);
  const modal = actions.find(action => action.id === canonical.optimalAction);
  valid(evidence.isCorrect === (selected.frequency >= 0.05) && shown.selected === selected.id
    && shown.key === modal.id && feedback.correctAnswer === modal.id && modal.id === question.correctAnswer
    && feedback.correctAnswerText === modal.label && shown.verdict?.includes('Most Frequent')
    && shown.result === (evidence.isCorrect ? 'Correct Answer Result' : 'Incorrect Answer Result')
    && shown.verdict.includes(modal.label), 'frequency verdict');
  const clean = text => String(text || '').replace(/\s+/gu, ' ').trim();
  valid(feedback.structuredExplanation === null && clean(question.explanation) && clean(question.explanation) === clean(feedback.explanation)
    && clean(shown.explanation) === clean(question.explanation), 'reviewed explanation');
}

// QuestionCardText renders a card pair as images, while glossary prose uses
// literal notation. Verify the actual artwork and alternative text in the former.
export async function readFlopExplanation(coaching, question) {
  const cards = question.heroCards.map(code => ({
    code, alt: readablePokerCard(...code), path: trainingCardImage(code),
  }));
  return coaching.evaluate(async (node, expected) => {
    if (!node.querySelector('img')) return node.innerText;
    const images = [...node.querySelectorAll('img')];
    await Promise.all(images.map(img => img.decode()));
    if (images.length !== expected.length || !images.every((img, i) =>
      img.alt === expected[i].alt && img.getClientRects().length &&
      [expected[i].path, expected[i].path.replace('.webp', '.png')].includes(new URL(img.src).pathname)
    )) return '';
    const copy = node.cloneNode(true);
    [...copy.querySelectorAll('img')].forEach((img, i) => img.replaceWith(expected[i].code + ' '));
    return copy.textContent;
  }, cards);
}

async function verifyGame(page, origin, game, entry, throughResults, recordPacer, verifyRecovery, verifyReplay) {
  const flop = flopFiles.has(game.id);
  const reviewed = flop || (throughResults && !verifyReplay) ? await loadReviewedPackets(game.id) : null;
  if (throughResults) await page.addInitScript(installCatalogTiming, { origin, gameId: game.id, decisionSelector: DECISION_SELECTOR });
  entry.stage = 'open';
  const url = new URL('/hub/training/arena/' + encodeURIComponent(game.id), origin);
  url.searchParams.set('start', '1');
  const entryUrl = throughResults
    ? new URL('/hub/training/category/' + game.category.toLowerCase(), origin)
    : url;
  const opened = await page.goto(entryUrl.href, { waitUntil: 'domcontentloaded' });
  assert.ok(opened?.ok(), 'game entry did not load');
  if (throughResults) {
    entry.stage = 'locate-play';
    if (verifyRecovery) {
      await page.getByRole('main').getByRole('searchbox', { name: /^Search / }).fill(game.name);
    }
    const play = await findCatalogPlayButton(page, game);
    entry.stage = 'click-play';
    await play.click({ timeout: ANSWER_TIMEOUT });
    entry.stage = 'play-navigation';
    await page.waitForURL(candidate => candidate.origin === origin && candidate.pathname === url.pathname
      && candidate.searchParams.get('start') === '1', { timeout: ANSWER_TIMEOUT });
  }

  const surface = page.locator('[data-training-game-id="' + game.id + '"]');
  const decision = surface.locator(
    DECISION_SELECTOR.split(', ').map(selector => `${selector}:enabled:visible`).join(', '),
  ).first();
  const results = page.locator('[data-training-visual-state="completion"]:visible');
  const completionResponses = [];
  const requests = [];
  if (verifyRecovery || verifyReplay) {
    page.on('request', request => {
      const target = new URL(request.url());
      if (target.origin === origin && TRAINING_REQUEST_PATHS.has(target.pathname)) requests.push(target.pathname);
    });
  }
  page.on('response', response => {
    const target = new URL(response.url());
    if (target.origin === origin && COMPLETION_PATHS.includes(target.pathname)) {
      completionResponses.push(response);
    }
  });
  let campaignTiming;
  let attemptId;
  let sessionId;
  let resumedAfterDecision19 = false;
  const seen = new Set();
  let lastHand = 0;
  let lastDecision = 0;
  const mathHands = throughResults && !verifyReplay && requiresCatalogMathProof(game.id) ? [] : null;
  const missedAnswers = new Map();
  let practiceAnswers;
  let practiceResumed = false;
  async function resumePractice() {
    entry.stage = 'reload-practice';
    const before = requests.length;
    await reloadSavedAttempt(page, origin, { gameId: game.id, attemptId, sessionId },
      { completed: false, practiceHands: practiceAnswers.length, savedHands: seen.size });
    await decision.waitFor({ timeout: ANSWER_TIMEOUT });
    assert.deepEqual(requests.slice(before), [RESUME_PATH], 'resuming practice allocated or wrote an attempt');
    practiceResumed = true;
  }
  for (let step = 0; step < (throughResults ? 250 : 1); step++) {
    entry.stage = step === 0 ? 'first-decision' : 'decision-or-results';
    await decision.or(results).first().waitFor({ timeout: ANSWER_TIMEOUT });
    if (await results.isVisible()) {
      assert.ok(throughResults && (practiceAnswers ? seen.size === practiceAnswers.length : seen.size > 1), 'results appeared before completing a session');
      entry.stage = 'completion-receipts';
      for (const endpoint of COMPLETION_PATHS) {
        const response = completionResponses.find(candidate => new URL(candidate.url()).pathname === endpoint
          && candidate.request().postDataJSON()?.attemptId === attemptId);
        assert.ok(response?.ok(), 'missing successful completion response');
        const receipt = await response.json();
        assert.equal(receipt.success, true);
        assert.equal(receipt.attemptId, attemptId);
        if (endpoint === '/api/training/save-progress') {
          if (practiceAnswers) {
            assertPracticeCompletion(receipt, practiceAnswers.length);
            continue;
          }
          if (verifyReplay) assert.equal(receipt.practiceOnly, false, 'expected a campaign source for mistake replay');
          assert.ok(Number.isInteger(receipt.requiredQuestions) && receipt.requiredQuestions > 0);
          assert.equal(receipt.answered, receipt.requiredQuestions);
          assert.equal(lastHand, receipt.answered, 'saved hands differ from the opening decisions played');
          entry.recordedHands = lastHand;
          if (verifyRecovery) assert.equal(receipt.requiredQuestions, RECOVERY_HANDS);
          assert.ok(Number.isInteger(receipt.diamondsEarned) && receipt.diamondsEarned >= 0);
          entry.diamondsEarned = receipt.diamondsEarned;
          entry.diamondDailyCapRefused = receipt.rewardVerdict?.reason === 'daily_cap'
            && receipt.rewardVerdict.success === false
            && receipt.rewardVerdict.requested > 0
            && receipt.rewardVerdict.awarded === 0
            && receipt.diamondsEarned === 0;
        }
      }
      entry.stage = 'results';
      await results.getByRole('heading', { name: 'Session Results', exact: true }).waitFor({ timeout: ANSWER_TIMEOUT });
      await results.locator('h1:focus').waitFor({ timeout: ANSWER_TIMEOUT });
      if (practiceAnswers) {
        entry.stage = 'reopen-practice-results';
        assert.ok(practiceResumed, 'practice completed without verifying an interrupted session');
        const award = results.locator('.sp-arena-review__reward').getByText('+0', { exact: true });
        const nextLevel = results.getByRole('button', { name: /Next Level/i });
        await award.waitFor({ timeout: ANSWER_TIMEOUT });
        assert.equal(await nextLevel.count(), 0, 'practice offered a campaign level');
        const beforeReload = requests.length;
        await reloadSavedAttempt(page, origin, { gameId: game.id, attemptId, sessionId },
          { completed: true, diamondsEarned: 0, practiceHands: seen.size });
        await results.getByRole('heading', { name: 'Session Results', exact: true }).waitFor({ timeout: ANSWER_TIMEOUT });
        await award.waitFor({ timeout: ANSWER_TIMEOUT });
        assert.equal(await nextLevel.count(), 0, 'reopened practice offered a campaign level');
        assert.deepEqual(requests.slice(beforeReload), [RESUME_PATH], 'reopening practice Results allocated or wrote an attempt');
        entry.practiceReplay = { recordedDecisions: seen.size, passed: true, diamondsEarned: 0,
          nextLevelOffered: false, inProgressRecoveryVerified: true, resultsRecoveryVerified: true };
        return campaignTiming;
      }
      campaignTiming = await readCatalogTiming(page, ANSWER_TIMEOUT);
      if (entry.diamondDailyCapRefused) {
        await results.getByText('Session saved. Daily Diamond limit reached.', { exact: true }).waitFor({ timeout: ANSWER_TIMEOUT });
      }
      assert.ok(await results.getByRole('button', { name: 'Play Again', exact: true }).isEnabled());
      entry.recordedDecisions = seen.size;
      if (mathHands) {
        entry.stage = 'curriculum-fidelity';
        entry.mathCurriculum = catalogMathProof(game.id, mathHands);
        assert.ok(completeCatalogMathProof(entry.mathCurriculum), 'incomplete exact curriculum proof');
      }
      if (verifyReplay) {
        entry.stage = 'start-practice-replay';
        assert.equal(seen.size, RECOVERY_HANDS, 'expected a complete 20-hand source campaign');
        assert.ok(missedAnswers.size, 'campaign had no missed hands to replay');
        const [response] = await Promise.all([
          page.waitForResponse(candidate => candidate.url() === origin + REISSUE_PATH
            && candidate.request().method() === 'POST', { timeout: ANSWER_TIMEOUT }),
          results.getByRole('button', { name: 'Practice Missed Hands', exact: true }).click({ timeout: ANSWER_TIMEOUT }),
        ]);
        assert.ok(response.ok(), 'practice replay delivery failed');
        const delivery = await response.json();
        practiceAnswers = practiceAnswersForDelivery(delivery, response.request().postDataJSON(),
          { gameId: game.id, attemptId, sessionId }, missedAnswers);
        attemptId = delivery.attemptId;
        sessionId = delivery.sessionId;
        seen.clear();
        lastHand = 0;
        lastDecision = 0;
        await decision.waitFor({ timeout: ANSWER_TIMEOUT });
        if (practiceAnswers.length === 1) await resumePractice();
        continue;
      }
      if (verifyRecovery) {
        assert.ok(resumedAfterDecision19, 'the attempt completed without verifying recovery at hand 19');
        assert.equal(seen.size, RECOVERY_HANDS, 'recovery expects exactly 20 acknowledged decisions');
        entry.stage = 'reload-results';
        const award = results.locator('.sp-arena-review__reward')
          .getByText('+' + entry.diamondsEarned, { exact: true });
        await award.waitFor({ timeout: ANSWER_TIMEOUT });
        const beforeReload = requests.length;
        await reloadSavedAttempt(page, origin, { gameId: game.id, attemptId, sessionId },
          { completed: true, diamondsEarned: entry.diamondsEarned });
        await results.getByRole('heading', { name: 'Session Results', exact: true }).waitFor({ timeout: ANSWER_TIMEOUT });
        await award.waitFor({ timeout: ANSWER_TIMEOUT });
        const dailyCapNotice = results.getByText('Session saved. Daily Diamond limit reached.', { exact: true });
        assert.equal(await dailyCapNotice.isVisible(), entry.diamondDailyCapRefused, 'reopening Results changed the daily cap notice');
        assert.deepEqual(requests.slice(beforeReload), [RESUME_PATH], 'reopening results exceeded the read-only recovery path');
        entry.recoveryVerified = true;
        entry.stage = 'return-to-catalog';
        const back = results.locator('.sp-arena-review__header').getByRole('button', { name: '← Back', exact: true });
        await back.click({ timeout: ANSWER_TIMEOUT });
        await page.waitForURL(candidate => candidate.origin === origin
          && candidate.pathname === entryUrl.pathname && candidate.searchParams.get('resumeCatalog') === '1',
        { timeout: ANSWER_TIMEOUT });
        await page.waitForFunction(name => Array.from(document.querySelectorAll('main input[type="search"]'))
          .some(input => input.value === name), game.name, { timeout: ANSWER_TIMEOUT });
        entry.catalogReturnVerified = true;
      }
      return campaignTiming;
    }

    // Capture the visible prompt before clicking. The later grading receipt
    // independently binds this observation to the question actually answered.
    const comparison = game.id === 'adv-002' && reviewed ? {
      prompt: await surface.locator('[data-training-question-text]:visible').textContent({ timeout: ANSWER_TIMEOUT }),
      cards: await surface.locator('[data-comparison-cards]:visible').evaluateAll(
        nodes => nodes.map(node => node.getAttribute('data-comparison-cards'))),
    } : null;
    let displayedMath;
    if (mathHands || (reviewed && !flop)) {
      entry.stage = 'curriculum-prompt';
      const prompt = surface.locator('[data-training-question-text]:visible');
      displayedMath = await prompt.evaluate(node => {
        const card = node.closest('[data-training-question-id]');
        return {
          displayedId: card?.getAttribute('data-training-question-id'),
          text: node.innerText,
          context: card?.querySelector('[data-training-scenario-context]')?.innerText || '',
          options: [...(card?.querySelectorAll('button[data-training-answer-option]') || [])]
            .filter(button => button.getClientRects().length && !button.disabled)
            .map(button => ({ id: button.getAttribute('data-training-option-id'), text: button.lastElementChild?.innerText })),
        };
      }, undefined, { timeout: ANSWER_TIMEOUT });
    }
    entry.stage = 'answer-action';
    const flopOptions = flop ? await surface.locator('button[data-training-option-id]:enabled:visible')
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-training-option-id'))) : null;
    let choice = decision;
    if (practiceAnswers) {
      const correct = practiceAnswers[seen.size];
      assert.ok(correct, 'practice continued beyond its signed hands');
      const controls = surface.locator('button[data-training-option-id]:enabled:visible');
      const ids = await controls.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-training-option-id')));
      const index = ids.indexOf(correct.answerId);
      assert.ok(index >= 0 && index === ids.lastIndexOf(correct.answerId), 'the previously revealed answer has no unique control');
      choice = controls.nth(index);
    }
    if (recordPacer) await recordPacer.waitForSlot();
    const receiptPromise = page.waitForResponse(candidate => {
      const target = new URL(candidate.url());
      return target.origin === origin
        && target.pathname === '/api/training/record-question'
        && candidate.request().method() === 'POST'
        && candidate.request().postDataJSON()?.gameId === game.id;
    }, { timeout: ANSWER_TIMEOUT });
    const confirmation = surface.locator('[data-training-fold-confirmation="true"]');
    const [answerOutcome] = await Promise.all([
      Promise.race([
        receiptPromise,
        confirmation.waitFor({ timeout: ANSWER_TIMEOUT }).then(() => null),
      ]),
      choice.click({ timeout: ANSWER_TIMEOUT }),
    ]);
    if (!answerOutcome) await choice.click({ timeout: ANSWER_TIMEOUT });
    const response = answerOutcome || await receiptPromise;

    entry.stage = 'receipt';
    assert.ok(response.ok(), 'grading request failed with HTTP ' + response.status());
    const request = response.request().postDataJSON();
    const receipt = await response.json();
    assert.equal(receipt.success, true, 'server did not confirm the decision');
    assert.ok(request.submissionId && request.attemptId, 'decision identity missing');
    assert.equal(receipt.submissionId, request.submissionId);
    assert.equal(receipt.attemptId, request.attemptId);
    assert.equal(receipt.sessionId, request.sessionId);
    if (step === 0) {
      attemptId = receipt.attemptId;
      sessionId = receipt.sessionId;
      assert.equal(receipt.handOrdinal, 1);
      assert.equal(receipt.decisionOrdinal, 1);
    }
    assert.equal(receipt.attemptId, attemptId);
    assert.equal(receipt.sessionId, sessionId);
    if (lastHand > 0 && receipt.handOrdinal === lastHand) {
      assert.equal(receipt.decisionOrdinal, lastDecision + 1, 'continuation skipped or repeated a decision');
    } else {
      assert.equal(receipt.handOrdinal, lastHand + 1, 'session skipped or repeated a hand');
      assert.equal(receipt.decisionOrdinal, 1, 'hand did not start at its opening decision');
    }
    if (mathHands && receipt.decisionOrdinal === 1) {
      mathHands.push({ ...displayedMath, gradedId: request.questionId });
    }
    lastHand = receipt.handOrdinal;
    lastDecision = receipt.decisionOrdinal;
    if (verifyReplay) {
      assert.equal(receipt.practiceOnly, Boolean(practiceAnswers), 'grading receipt has the wrong practice entitlement');
      assert.equal(receipt.decisionOrdinal, 1);
      assert.equal(receipt.handOrdinal, seen.size + 1);
      if (practiceAnswers) {
        assert.equal(request.questionId, practiceAnswers[seen.size].questionId, 'practice graded a different hand');
        assert.equal(request.selectedAnswer, practiceAnswers[seen.size].answerId, 'practice submitted a different choice');
        assert.equal(receipt.evidence?.isCorrect, true, 'the repeated, revealed answer did not grade correct');
      } else if (receipt.evidence?.isCorrect === false) {
        assert.ok(typeof request.questionId === 'string' && typeof receipt.feedback?.correctAnswer === 'string',
          'the graded campaign mistake must reveal an answer');
        missedAnswers.set(request.questionId, receipt.feedback.correctAnswer);
      }
    }
    if (verifyRecovery) {
      assert.equal(receipt.handOrdinal, seen.size + 1, 'recovery replayed or jumped over a hand');
      assert.equal(receipt.decisionOrdinal, 1, 'recovery verifies single-decision hands only');
    }
    assert.ok(!seen.has(receipt.submissionId), 'decision was already counted');
    seen.add(receipt.submissionId);
    entry.stage = 'verdict';
    const verdict = surface.locator('[data-training-feedback="verdict"]');
    await verdict.waitFor({ timeout: ANSWER_TIMEOUT });
    if (reviewed) {
      entry.stage = 'reviewed-coaching';
      const coaching = verdict.locator('[data-training-feedback="explanation"]:visible');
      await coaching.waitFor({ timeout: ANSWER_TIMEOUT });
      const packet = reviewed.get(request.questionId);
      const key = await verdict.getAttribute('data-correct-action');
      const selected = await verdict.getAttribute('data-selected-action');
      if (flop) {
        assert.ok(packet, 'unreviewed solver hand');
        verifyCatalogFlop(packet, request, receipt, {
          key, selected, options: flopOptions, result: await verdict.getAttribute('aria-label'),
          verdict: await verdict.innerText(),
          explanation: await readFlopExplanation(coaching, packet.question),
        });
        const toggle = verdict.locator('[data-result-details-toggle][aria-expanded="false"]');
        if (await toggle.isVisible()) await toggle.click();
        entry.coaching = await verifyStrategyChart(surface, receipt.feedback);
        if (!throughResults) return;
      } else {
        verifyCatalogDisplay(packet?.question, displayedMath);
        assert.equal(key, receipt.feedback?.correctAnswer);
        assert.equal(selected, request.selectedAnswer);
        if (comparison) {
          const { flopText, holdingA, holdingB } = packet.question.scenario;
          assert.equal(comparison.prompt, packet.question.question, 'comparison prompt mismatch');
          assert.deepEqual(comparison.cards, [flopText, holdingA, holdingB], 'comparison cards mismatch');
          entry.comparisonsVerified = (entry.comparisonsVerified || 0) + 1;
        }
        verifyCatalogConcept(packet?.question, request, receipt, await coaching.textContent({ timeout: ANSWER_TIMEOUT }));
      }
      entry.reviewedDecisions = (entry.reviewedDecisions || 0) + 1;
    }
    if (practiceAnswers && practiceAnswers.length > 1 && seen.size === 1) {
      await resumePractice();
      continue;
    }
    if (verifyRecovery && receipt.handOrdinal === RECOVERY_HANDS - 1) {
      entry.stage = 'reload-hand-19';
      const beforeReload = requests.length;
      await reloadSavedAttempt(page, origin, { gameId: game.id, attemptId, sessionId }, { completed: false });
      await decision.waitFor({ timeout: ANSWER_TIMEOUT });
      assert.deepEqual(requests.slice(beforeReload), [RESUME_PATH], 'hand recovery made a fresh allocation or write');
      resumedAfterDecision19 = true;
      continue;
    }
    if (!throughResults) {
      entry.stage = 'coaching';
      entry.coaching = await verifyCoachingReveal(surface, verdict, receipt, request);
      return;
    }
    entry.stage = 'advance';
    const next = page.locator('[data-training-next-decision]:visible').first();
    await next.or(results).first().waitFor({ timeout: ANSWER_TIMEOUT });
    if (!(await results.isVisible())) await next.click({ timeout: ANSWER_TIMEOUT });
  }
  throw new Error('Session exceeded the bounded decision count');
}

// Ordinary checks follow the public alias. For the full production sweep
// retain the immutable host attested at admission, even across a later rollout.
export function catalogTarget({ origin: expectedDeploymentOrigin, expectedSha, productionId, protectionBypassSecret }, fetchFn) {
  const origin = productionId ? validateImmutableDeploymentUrl(expectedDeploymentOrigin) : CATALOG_ORIGIN;
  if (productionId) assert.ok(protectionBypassSecret, 'protected deployment access required');
  return {
    origin,
    async read() {
      const identity = await readDeploymentIdentity(origin, expectedSha, {
        expectedDeploymentOrigin, fetchFn, protectionBypassSecret: productionId ? protectionBypassSecret : '',
      });
      if (productionId) assert.equal(identity.deploymentId, productionId, 'production deployment ID changed');
      return identity;
    },
  };
}

export async function verifyLiveTrainingCatalog({ origin: expectedDeploymentOrigin, expectedSha, productionId, protectionBypassSecret, state, output, resultsViewport, gameIds, verifyRecovery = false, verifyReplay = false }) {
  assert.ok(!verifyReplay || (!verifyRecovery && gameIds === 'cash-001' && Object.hasOwn(RESULTS_VIEWPORTS, resultsViewport)),
    'practice replay verification requires the dedicated Preflop Blueprint results mode');
  assert.ok(!verifyRecovery || (Object.hasOwn(RESULTS_VIEWPORTS, resultsViewport) && gameIds?.trim()),
    'recovery verification requires results mode and explicit game IDs');
  const games = selectCatalogGames(TRAINING_LIBRARY, gameIds);
  const recordPacer = resultsViewport ? createSlidingWindowRequestPacer() : null;
  const target = catalogTarget({ origin: expectedDeploymentOrigin, expectedSha, productionId, protectionBypassSecret });
  const { origin } = target;
  if (productionId) assert.deepEqual(state.origins.map(item => item.origin), [origin], 'unexpected audit session origin');
  const identity = await target.read();
  console.log('TRAINING_CATALOG_SERVING_DEPLOYMENT_CONFIRMED');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const results = [];
  const timingSamples = [];
  const saveEvidence = () => writeFile(output, JSON.stringify({
    expectedSha,
    deployment: identity,
    ...(productionId ? { verifiedOrigin: origin, admittedOn: CATALOG_ORIGIN } : {}),
    viewport: resultsViewport,
    ...(resultsViewport ? { browserTiming: summarizeCatalogTiming(timingSamples) } : {}),
    ...(verifyRecovery ? { verifyRecovery } : {}),
    ...(verifyReplay ? { verifyReplay } : {}),
    requestedGames: games.map(game => game.id),
    results,
  }, null, 2));
  let context;
  try {
    context = await browser.newContext({ storageState: state, ...RESULTS_VIEWPORTS[resultsViewport], reducedMotion: 'reduce',
      ...(productionId ? { serviceWorkers: 'block' } : {}) });
    if (productionId) await installAttestationProtectionBypassRoute(context, origin, protectionBypassSecret);
    await verifyBrowserSession(context, origin);
    const { categoryStarters, gamesInOrder } = orderCatalogGames(games);
    for (const game of gamesInOrder) {
      if (recordPacer) {
        const serving = await target.read();
        assert.deepEqual(serving, identity, 'serving deployment changed before the game');
      }
      const page = await context.newPage();
      const entry = { gameId: game.id, status: 'failed' };
      const trace = traceArenaRequests(page, origin);
      let timing;
      try {
        timing = await verifyGame(page, origin, game, entry, Boolean(resultsViewport), recordPacer, verifyRecovery, verifyReplay);
        entry.status = 'passed';
        delete entry.stage;
      } catch (error) {
        // Publish bounded diagnostic descriptions only. Playwright errors can include
        // full request URLs and page markup, which do not belong in public evidence.
        const message = error?.message || '';
        const location = new URL(page.url());
        const path = location.pathname.startsWith('/auth/')
          ? 'auth'
          : location.pathname.startsWith('/hub/training/arena/') ? 'arena' : 'other';
        const state = await readFailureState(page, game.id);
        entry.diagnostics = { ...trace, path, ...state, timeout: summarizeCatalogTimeout(error) };
        entry.reason = message.startsWith('grading request failed with HTTP ')
          ? message
          : error?.name === 'TimeoutError' ? 'Decision or feedback timed out' : 'Arena or grading assertion failed';
      } finally {
        await page.close();
      }
      if (recordPacer) {
        // Both results and failure diagnostics must belong to the pinned build.
        // Older certified game receipts remain available after a release shift.
        const serving = await target.read();
        assert.deepEqual(serving, identity, 'serving deployment changed during the game');
      }
      if (entry.status === 'passed' && timing) timingSamples.push(timing);
      results.push(entry);
      console.log(JSON.stringify(entry));
      if (recordPacer) await saveEvidence();
      if (results.length === categoryStarters.length && !results.some(gameResult => gameResult.status === 'passed')) {
        throw new Error('No Training category reached a verified decision. Inspect the bounded browser diagnostics.');
      }
    }
  } finally {
    try {
      if (productionId) await closeAttestationBrowserContext(context);
    } finally {
      await browser.close();
      await saveEvidence();
    }
  }
  const finalIdentity = await target.read();
  assert.deepEqual(finalIdentity, identity, 'serving deployment changed during the catalog run');
  assert.ok(results.length === games.length && results.every(result => result.status === 'passed'), 'catalog verification incomplete');
}
