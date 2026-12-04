import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { TRAINING_LIBRARY } from '../../src/data/TRAINING_LIBRARY.js';
import { createSlidingWindowRequestPacer, readDeploymentIdentity } from '../training-phase6-production-delivery-attestation.mjs';

export const CATALOG_ORIGIN = 'https://smarter.poker';
const ANSWER_TIMEOUT = 20_000;
const DECISION_SELECTOR = '.sp-club-gto-actions button[data-action], button[data-training-answer-option]';
const RECOVERY_HANDS = 20;
const START_PATHS = ['/api/training/batch-preload', '/api/training/get-question', '/api/training/custom-train'];
const COMPLETION_PATHS = ['/api/training/save-progress', '/api/training/save-session'];
const RESUME_PATH = '/api/training/resume-attempt';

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
]);

export function assertCatalogRecovery(payload, identity, { completed, diamondsEarned }) {
  assert.ok(payload?.success === true, 'the server did not recover the attempt');
  assert.equal(payload.state, completed ? 'complete' : 'open', 'the recovered attempt has the wrong lifecycle state');
  assert.ok(payload.attemptId === identity.attemptId && payload.sessionId === identity.sessionId
    && payload.gameId === identity.gameId, 'the recovered attempt differs from the original');
  const answeredHands = completed ? RECOVERY_HANDS : RECOVERY_HANDS - 1;
  assert.equal(payload.targetHands, RECOVERY_HANDS, 'recovery verifies standard 20-hand sessions only');
  assert.equal(payload.answeredHands, answeredHands, 'recovery skipped or repeated a saved hand');
  assert.equal(payload.answers?.length, answeredHands, 'recovery is missing saved decisions');
  assert.equal(payload.nextHandOrdinal, completed ? null : RECOVERY_HANDS, 'recovery resumed the wrong hand');
  assert.equal(payload.questions?.length, completed ? 0 : 1, 'recovery returned unexpected decisions');
  if (completed) {
    assert.equal(payload.completion?.hasResults, true, 'the original Session Results were not saved');
    assert.equal(payload.completion?.diamondsEarned, diamondsEarned, 'recovery changed the saved award');
  } else {
    const context = payload.questions[0]?._gradingContext;
    assert.ok(context?.receipt && context.attemptId === identity.attemptId && context.sessionId === identity.sessionId,
      'the recovered signed question belongs to a different attempt');
    assert.equal(context?.handOrdinal, RECOVERY_HANDS, 'the recovered signed question has the wrong ordinal');
    assert.equal(context?.decisionOrdinal, 1, 'recovery verifies single-decision hands only');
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

function traceArenaRequests(page) {
  const responses = [];
  const pageErrors = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin === CATALOG_ORIGIN && TRAINING_REQUEST_PATHS.has(url.pathname)) {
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

async function verifyBrowserSession(context) {
  const page = await context.newPage();
  try {
    const opened = await page.goto(`${CATALOG_ORIGIN}/hub/training`, { waitUntil: 'domcontentloaded' });
    assert.ok(opened?.ok() && new URL(page.url()).origin === CATALOG_ORIGIN, 'Training Home did not load');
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

async function verifyGame(page, origin, game, entry, throughResults, recordPacer, verifyRecovery) {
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
  if (verifyRecovery) {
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
  let attemptId;
  let sessionId;
  let resumedAfterDecision19 = false;
  const seen = new Set();
  for (let step = 0; step < (throughResults ? 250 : 1); step++) {
    entry.stage = step === 0 ? 'first-decision' : 'decision-or-results';
    await decision.or(results).first().waitFor({ timeout: ANSWER_TIMEOUT });
    if (await results.isVisible()) {
      assert.ok(throughResults && seen.size > 1, 'results appeared before completing a session');
      entry.stage = 'completion-receipts';
      for (const endpoint of COMPLETION_PATHS) {
        const response = completionResponses.find(candidate => new URL(candidate.url()).pathname === endpoint
          && candidate.request().postDataJSON()?.attemptId === attemptId);
        assert.ok(response?.ok(), 'missing successful completion response');
        const receipt = await response.json();
        assert.equal(receipt.success, true);
        assert.equal(receipt.attemptId, attemptId);
        if (endpoint === '/api/training/save-progress') {
          assert.ok(Number.isInteger(receipt.requiredQuestions) && receipt.requiredQuestions > 0);
          assert.equal(receipt.answered, receipt.requiredQuestions);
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
      if (entry.diamondDailyCapRefused) {
        await results.getByText('Session saved. Daily Diamond limit reached.', { exact: true }).waitFor({ timeout: ANSWER_TIMEOUT });
      }
      assert.ok(await results.getByRole('button', { name: 'Play Again', exact: true }).isEnabled());
      entry.recordedDecisions = seen.size;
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
      return;
    }

    entry.stage = 'answer-action';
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
      decision.click({ timeout: ANSWER_TIMEOUT }),
    ]);
    if (!answerOutcome) await decision.click({ timeout: ANSWER_TIMEOUT });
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
    if (verifyRecovery) {
      assert.equal(receipt.handOrdinal, seen.size + 1, 'recovery replayed or jumped over a hand');
      assert.equal(receipt.decisionOrdinal, 1, 'recovery verifies single-decision hands only');
    }
    assert.ok(!seen.has(receipt.submissionId), 'decision was already counted');
    seen.add(receipt.submissionId);
    entry.stage = 'verdict';
    const verdict = surface.locator('[data-training-feedback="verdict"]');
    await verdict.waitFor({ timeout: ANSWER_TIMEOUT });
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

export async function verifyLiveTrainingCatalog({ origin: expectedDeploymentOrigin, expectedSha, state, output, resultsViewport, gameIds, verifyRecovery = false }) {
  assert.ok(!verifyRecovery || (Object.hasOwn(RESULTS_VIEWPORTS, resultsViewport) && gameIds?.trim()),
    'recovery verification requires results mode and explicit game IDs');
  const games = selectCatalogGames(TRAINING_LIBRARY, gameIds);
  const recordPacer = resultsViewport ? createSlidingWindowRequestPacer() : null;
  const options = { expectedDeploymentOrigin };
  const identity = await readDeploymentIdentity(CATALOG_ORIGIN, expectedSha, options);
  console.log('TRAINING_CATALOG_SERVING_DEPLOYMENT_CONFIRMED');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const results = [];
  const saveEvidence = () => writeFile(output, JSON.stringify({
    expectedSha,
    deployment: identity,
    viewport: resultsViewport,
    ...(verifyRecovery ? { verifyRecovery } : {}),
    requestedGames: games.map(game => game.id),
    results,
  }, null, 2));
  try {
    const context = await browser.newContext({ storageState: state, ...RESULTS_VIEWPORTS[resultsViewport], reducedMotion: 'reduce' });
    await verifyBrowserSession(context);
    const { categoryStarters, gamesInOrder } = orderCatalogGames(games);
    for (const game of gamesInOrder) {
      if (recordPacer) {
        const serving = await readDeploymentIdentity(CATALOG_ORIGIN, expectedSha, options);
        assert.deepEqual(serving, identity, 'serving deployment changed before the game');
      }
      const page = await context.newPage();
      const entry = { gameId: game.id, status: 'failed' };
      const trace = traceArenaRequests(page);
      try {
        await verifyGame(page, CATALOG_ORIGIN, game, entry, Boolean(resultsViewport), recordPacer, verifyRecovery);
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
        const serving = await readDeploymentIdentity(CATALOG_ORIGIN, expectedSha, options);
        assert.deepEqual(serving, identity, 'serving deployment changed during the game');
      }
      results.push(entry);
      console.log(JSON.stringify(entry));
      if (recordPacer) await saveEvidence();
      if (results.length === categoryStarters.length && !results.some(gameResult => gameResult.status === 'passed')) {
        throw new Error('No Training category reached a verified decision. Inspect the bounded browser diagnostics.');
      }
    }
  } finally {
    await browser.close();
    await saveEvidence();
  }
  const finalIdentity = await readDeploymentIdentity(CATALOG_ORIGIN, expectedSha, options);
  assert.deepEqual(finalIdentity, identity, 'serving deployment changed during the catalog run');
  assert.ok(results.length === games.length && results.every(result => result.status === 'passed'), 'catalog verification incomplete');
}
