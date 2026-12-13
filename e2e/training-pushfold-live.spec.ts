/**
 * training-pushfold-live: signed-in check of the PUBLISHED push/fold training
 * games on https://smarter.poker, at a 375px phone viewport.
 *
 * It signs in as the platform service account (TEST_USER_EMAIL, never Dan's
 * account; the auth setup refuses to guess), pins the deployment it is looking
 * at, and then:
 *
 *   1. opens /hub/training and checks the lobby names the "Computed Push/Fold"
 *      question type on the push/fold game and offers the "Question Type"
 *      filter;
 *   2. opens /hub/training/arena/mtt-001, starts the game and, for the first
 *      question, checks four distinct choices against its signed server delivery,
 *      no sizing preset row, no slider, and a recorded hero starting stack of
 *      8 to 13 BB; answers it and checks a Correct/Incorrect result with an
 *      explanation appears;
 *   3. does the same for one question of spins-004 (three-handed, 6 to 12 BB).
 *
 * READ-MOSTLY. Answering a question writes ordinary training progress for the
 * test account and nothing else: e2e/fixtures/trainingPushfoldLiveGuard.mjs
 * classifies every request, lets only the arena's own play routes write, and
 * aborts and fails anything that would spend or claim diamonds or write
 * anywhere else. The suite clicks one answer per game and no other control
 * that saves anything.
 *
 * Written without a browser to run it in. Every check therefore reports what
 * it actually found (buttons, stacks, headings, blocked requests), and a
 * viewport screenshot of each question and each result is saved, so one CI
 * run says what to fix.
 *
 * Run only through playwright.training-pushfold-live.config.ts (the
 * `training-pushfold-live` suite of .github/workflows/e2e-tests.yml). The
 * default config ignores it.
 * The explicit concepts-only mode checks the five reviewed concept banks,
 * records one answer and advances once. It never completes a round.
 */
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { PIO_V31_CATALOG_GAME_IDS } from '../src/lib/training/pioV31GameIds.mjs';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';
import {
  APP_ORIGIN,
  PUSHFOLD_GAMES,
  classifyTrainingRequest,
  describeRequest,
  normaliseSha,
  pushfoldAnswerKind,
  pushfoldQuestionProblems,
  pushfoldResultProblems,
  pushfoldTableProblems,
  solverTableProblems,
  solverAccountingProblems,
  observePublicTrainingDeals,
  trainingChoiceProblems,
  recordedTableProblems,
  conceptWriteAllowed,
  conceptDeliveryProblems,
  conceptQuestionProblems,
  conceptAnswerProblems,
  installTrainingConceptNetworkGuard,
} from './fixtures/trainingPushfoldLiveGuard.mjs';

const EXPECTED_SHA = normaliseSha(process.env.TRAINING_PUSHFOLD_LIVE_EXPECTED_SHA);
const OUTPUT_DIR = path.resolve(__dirname, '../test-results/training-pushfold-live');
const SCREENSHOT_DIR = path.join(OUTPUT_DIR, 'screenshots');
const RECEIPT_DIR = path.join(OUTPUT_DIR, 'receipts');
// Non-training global signed-in shell background pings that fire automatically
// on page mount (alongside /api/rewards/eggs/evaluate and /api/auth/ensure-profile).
// They are still aborted so nothing mutates server state, and recorded under
// guard.shell instead of guard.outsideWrites so live runs do not false-fail.
const SHELL_BACKGROUND_ALLOWLIST = new Set<string>([
  '/api/rewards/daily-login',
  '/api/rewards/eggs/evaluate',
  '/api/auth/ensure-profile',
]);
let startingHealth: { ok: boolean; sha: string | null; deploymentId: string } | undefined;

type Guard = {
  pageErrors: string[];
  trainingPlay: string[];
  spend: string[];
  outsideWrites: string[];
  shell: string[];
  telemetry: number;
  sessionRefreshes: number;
  network?: { firstPartyOnly: boolean; blockedThirdPartyRequests: string[]; blockedWebSockets: string[] };
};

async function readHealth() {
  const response = await fetch(`${APP_ORIGIN}/api/health`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000) });
  const body: any = await response.json();
  return { ok: response.ok && body?.status === 'ok', sha: normaliseSha(body?.commitSha), deploymentId: String(body?.deploymentId || '') };
}

async function guardPage(page: Page, gradeGate?: Promise<void>, conceptOnly = false): Promise<Guard> {
  const guard: Guard = { pageErrors: [], trainingPlay: [], spend: [], outsideWrites: [], shell: [], telemetry: 0, sessionRefreshes: 0 };
  let conceptAnswers = 0;
  if (conceptOnly) guard.network = await installTrainingConceptNetworkGuard(page.context());
  else await installRealtimeSessionGuard(page.context());
  // The page tutorial prompt is a local-only first-visit card; mark it seen so
  // it never covers a control. No server state is involved.
  await page.addInitScript(() => {
    try {
      localStorage.setItem('training_tutorial_seen_v1', '1');
      localStorage.setItem('training_tutorial_seen_v1:prompt', '1');
    } catch {}
  });
  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const kind = classifyTrainingRequest(request.method(), request.url(), request.headers(), { firstPartyOnly: conceptOnly });
    if (kind === 'read') return route.continue();
    if (kind === 'session') { guard.sessionRefreshes += 1; return route.continue(); }
    const label = describeRequest(request.method(), request.url());
    if (kind === 'training-play') {
      const pathname = new URL(request.url()).pathname;
      if (conceptOnly && !conceptWriteAllowed(request.method(), pathname, conceptAnswers)) {
        guard.outsideWrites.push(label);
        return route.abort('blockedbyclient');
      }
      if (conceptOnly && pathname === '/api/training/record-question') conceptAnswers += 1;
      guard.trainingPlay.push(label);
      if (gradeGate && new URL(request.url()).pathname === '/api/training/record-question') await gradeGate;
      return route.continue();
    }
    if (kind === 'spend') guard.spend.push(label);
    else if (kind === 'outside-write') {
      let isShellBackground = false;
      try {
        const parsed = new URL(request.url());
        isShellBackground = parsed.origin === APP_ORIGIN && SHELL_BACKGROUND_ALLOWLIST.has(parsed.pathname);
      } catch {
        isShellBackground = false;
      }
      if (isShellBackground) guard.shell.push(label);
      else guard.outsideWrites.push(label);
    }
    else if (kind === 'shell') guard.shell.push(label);
    else guard.telemetry += 1;
    return route.abort('blockedbyclient');
  });
  page.on('pageerror', (error) => guard.pageErrors.push(String(error?.message || error).slice(0, 300)));
  return guard;
}

async function assertSignedIn(page: Page, expectedPath: string) {
  const signedIn = await page.evaluate(() => {
    try {
      const session = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
      const expiresAt = Number(session?.expires_at || 0);
      return Boolean(session?.user?.id) && (!expiresAt || expiresAt * 1000 > Date.now());
    } catch {
      return false;
    }
  });
  expect(signedIn, 'the service-account session is missing or expired: the page would be checked logged out').toBe(true);
  expect(new URL(page.url()).pathname, `the page redirected away from ${expectedPath}`).toBe(expectedPath);
}

/** What is on the screen right now, for a failure message. No tokens: text and labels only. */
async function describePage(page: Page): Promise<string> {
  const seen = await page.evaluate(() => {
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const cs = getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const texts = (selector: string, limit: number) => Array.from(document.querySelectorAll(selector))
      .filter(visible)
      .map((el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, limit);
    const table = document.querySelector('[data-training-ui]');
    return {
      path: location.pathname + location.search,
      title: document.title,
      trainingUi: Array.from(document.querySelectorAll('[data-training-ui]')).map((el) => el.getAttribute('data-training-ui')),
      visualState: table?.getAttribute('data-training-visual-state') || null,
      headings: texts('h1, h2, h3', 8),
      dialogs: texts('[role="dialog"], dialog[open]', 4),
      alerts: texts('[role="alert"], [data-testid="training-answer-save-error"], [data-testid="training-transition-error"]', 4),
      buttons: texts('button, [role="button"]', 24),
    };
  }).catch((error) => ({ unreadable: String(error?.message || error).slice(0, 200) }));
  return JSON.stringify(seen);
}

function context(guard: Guard) {
  return JSON.stringify({
    trainingPlay: guard.trainingPlay,
    blockedSpend: guard.spend,
    blockedOutsideWrites: guard.outsideWrites,
    blockedShell: guard.shell,
    pageErrors: guard.pageErrors.slice(0, 5),
    network: guard.network,
  });
}

async function saveViewport(page: Page, testInfo: TestInfo, name: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const file = path.join(SCREENSHOT_DIR, `${name}.png`);
  // The viewport, never a full-page capture: a fixed bar paints mid-page in one.
  await page.screenshot({ path: file, fullPage: false });
  await testInfo.attach(name, { path: file, contentType: 'image/png' });
  return path.relative(OUTPUT_DIR, file);
}

function writeReceipt(name: string, receipt: Record<string, unknown>) {
  fs.mkdirSync(RECEIPT_DIR, { recursive: true });
  fs.writeFileSync(path.join(RECEIPT_DIR, `${name}.json`), `${JSON.stringify(receipt, null, 2)}\n`);
}

/** Everything the question checks read, in one pass over the live table. */
async function readQuestion(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const cs = getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const clean = (value: string | null | undefined) => String(value || '').replace(/\s+/g, ' ').trim();
    const table = document.querySelector('[data-training-ui="club-arena-table"]');
    const actionBar = document.querySelector('.sp-club-gto-actions');
    // Not filtered by visibility: the index is used to click the same button.
    const actions = Array.from(document.querySelectorAll('.sp-club-gto-actions [data-action]'))
      .map((el) => ({
        visible: visible(el),
        action: el.getAttribute('data-action'),
        optionId: el.getAttribute('data-training-option-id'),
        choiceLabel: clean(el.querySelector(':scope > span:first-child')?.textContent),
        ariaLabel: clean(el.getAttribute('aria-label')),
        label: clean(el.textContent).slice(0, 40),
        disabled: (el as HTMLButtonElement).disabled === true,
      }));
    // The retired sizing bar: its markers, and any preset-looking control that
    // is not one of the answer buttons.
    const sizingPresets = [
      ...Array.from(document.querySelectorAll(
        '[data-club-arena-preset], [data-club-arena-raise-panel], [data-club-arena-raise-slider], [data-club-arena-raise-confirm]',
      )).filter(visible).map((el) => `marker ${el.tagName.toLowerCase()} "${clean(el.textContent).slice(0, 30)}"`),
      ...Array.from(document.querySelectorAll('button, [role="button"]'))
        .filter((el) => visible(el) && !(actionBar && actionBar.contains(el)))
        .map((el) => clean(el.textContent))
        .filter((text) => /^(?:2x|2\.5x|3x|4x|1\/2 pot|half pot|pot|all[- ]?in|min)$/i.test(text))
        .map((text) => `button "${text}"`),
    ];
    const stacks = Array.from(document.querySelectorAll('[data-seat-stack-display="true"]')).map((el) => ({
      hero: el.getAttribute('data-seat-is-hero') === 'true',
      bb: el.getAttribute('data-stack-bb'),
      text: clean(el.textContent).slice(0, 24),
      visible: visible(el),
    }));
    // Every seat on the felt: its position, plate, fold state and badge.
    const seats = Array.from(document.querySelectorAll('[data-training-seat]')).map((el) => {
      const plate = el.querySelector('[data-seat-stack-display="true"]');
      const bubble = el.querySelector('[data-training-seat-action="true"]');
      const chip = table?.querySelector(`[data-training-chip-seat-index="${el.getAttribute('data-training-seat-index')}"]`);
      return {
        position: el.getAttribute('data-training-seat-position') || '',
        hero: el.getAttribute('data-training-seat') === 'hero',
        folded: el.getAttribute('data-training-seat-folded') === 'true',
        stackBb: plate ? Number(plate.getAttribute('data-stack-bb')) : null,
        stackVisible: Boolean(plate && visible(plate)),
        committed: chip ? Number(chip.getAttribute('data-training-chip-amount')) : 0,
        actionText: bubble && visible(bubble) ? clean(bubble.textContent) : '',
      };
    });
    const hero = stacks.find((stack) => stack.hero) || null;
    const heroAttribute = hero ? Number(hero.bb) : NaN;
    const heroFromText = hero ? Number((hero.text.match(/(\d+(?:\.\d+)?)\s*BB/i) || [])[1]) : NaN;
    return {
      gameId: table?.getAttribute('data-training-game-id') || null,
      questionId: table?.getAttribute('data-training-question-id') || null,
      street: table?.getAttribute('data-training-street') || null,
      playerCount: Number(table?.getAttribute('data-training-player-count')),
      visualState: table?.getAttribute('data-training-visual-state') || null,
      pot: table?.querySelector('.sp-club-gto-pot')?.getAttribute('data-training-pot') || null,
      livePot: table?.querySelector('.sp-club-gto-pot')?.getAttribute('data-training-live-pot') || null,
      actions,
      seats,
      tableChip: clean(document.querySelector('[data-preset-active-summary="true"]')?.textContent),
      prompt: clean(document.querySelector('[data-training-question-text="true"]')?.textContent),
      promptStructured: Boolean(document.querySelector('[data-training-structured-question="true"]')),
      promptCardCount: document.querySelectorAll('[data-training-question-text="true"] img').length,
      subtitle: clean(document.querySelector('[data-training-question-context="true"]')?.textContent),
      chartNode: table?.getAttribute('data-training-chart-node') || null,
      chartDepth: Number(table?.getAttribute('data-training-chart-depth')),
      chartOpener: table?.getAttribute('data-training-chart-opener') || null,
      // The pot panel's own tags (ante, and formerly SPR and the ICM tag).
      tableText: `${clean(document.querySelector('[data-club-arena-street-pot-pill="true"]')?.textContent)} ${clean(table?.querySelector('.sp-club-gto-pot')?.textContent)}${document.querySelector('[data-training-icm-badge="true"]') ? ' ICM' : ''}`,
      rangeInputs: Array.from(document.querySelectorAll('input[type="range"]')).length,
      sizingPresets,
      heroStackBb: Number.isFinite(heroAttribute) ? heroAttribute : heroFromText,
      heroStackAttribute: hero?.bb ?? null,
      heroStackText: hero?.text ?? null,
      heroStackVisible: hero?.visible ?? false,
      stacks,
      viewportWidth: window.innerWidth,
    };
  });
}

/** The graded result as the player sees it. */
async function readResult(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element | null) => {
      if (!el) return false;
      const r = (el as HTMLElement).getBoundingClientRect();
      const cs = getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const clean = (value: string | null | undefined) => String(value || '').replace(/\s+/g, ' ').trim();
    const popup = document.querySelector('[data-training-result-popup][data-training-feedback="verdict"]');
    const label = popup?.getAttribute('aria-label') || '';
    const text = clean(popup?.textContent);
    const fromLabel = (label.match(/^(Correct|Incorrect)\b/i) || [])[1];
    const fromText = (text.match(/\b(Incorrect|Correct)\b/i) || [])[1];
    const explanations = Array.from((popup || document).querySelectorAll('[data-training-feedback="explanation"]'));
    const shown = explanations.find((el) => visible(el)) || explanations[0] || null;
    return {
      popup: popup?.getAttribute('data-training-result-popup') || null,
      label,
      verdict: fromLabel || fromText || '',
      correctAction: popup?.getAttribute('data-correct-action') || null,
      selectedAction: popup?.getAttribute('data-selected-action') || null,
      explanation: clean(shown?.textContent).slice(0, 600),
      explanationVisible: visible(shown),
      text: text.slice(0, 300),
    };
  });
}

test.beforeAll(async () => {
  expect(EXPECTED_SHA, 'TRAINING_PUSHFOLD_LIVE_EXPECTED_SHA must be the full deployed commit SHA').not.toBeNull();
  const health = await readHealth();
  expect(health.ok, 'https://smarter.poker/api/health is not healthy').toBe(true);
  expect(health.sha, `the published deployment is ${health.sha}, not the expected ${EXPECTED_SHA}`).toBe(EXPECTED_SHA);
  startingHealth = health;
});

test.afterAll(async () => {
  const health = await readHealth();
  if (process.env.TRAINING_CONCEPTS_ONLY === '1') {
    writeReceipt('concept-deployment', { expectedSha: EXPECTED_SHA, before: startingHealth, after: health });
    expect(health.ok, 'the published deployment became unhealthy during the concept check').toBe(true);
  }
  expect(health.sha, `the deployment changed during the run: now ${health.sha}, expected ${EXPECTED_SHA}`).toBe(EXPECTED_SHA);
});

test('lobby: the push/fold game is labelled Computed Push/Fold and the Question Type filter is offered', async ({ page }, testInfo) => {
  const guard = await guardPage(page);
  const receipt: Record<string, unknown> = { check: 'lobby', expectedSha: EXPECTED_SHA, viewport: page.viewportSize() };
  try {
    await page.goto('/hub/training', { waitUntil: 'domcontentloaded' });
    await assertSignedIn(page, '/hub/training');

    const openFilters = page.locator('[data-open-filters-sheet="true"]').first();
    await expect(openFilters, `the lobby has no Filters button. On screen: ${await describePage(page)}`).toBeVisible({ timeout: 90_000 });
    await openFilters.scrollIntoViewIfNeeded();
    await openFilters.click();

    const sheet = page.locator('[data-training-filters-sheet="true"]');
    await expect(sheet, `the filter sheet did not open. On screen: ${await describePage(page)}`).toBeVisible({ timeout: 30_000 });
    const legends = (await sheet.locator('legend').allTextContents()).map((text) => text.trim());
    receipt.filterGroups = legends;
    expect(legends, `the filter sheet has no "Question Type" group. Groups found: ${legends.join(' | ')}`).toContain('Question Type');
    const questionType = sheet.locator('fieldset', { has: page.locator('legend', { hasText: /^Question Type$/ }) });
    const options = (await questionType.locator('button').allTextContents()).map((text) => text.trim());
    receipt.questionTypeOptions = options;
    expect(options, `the Question Type filter has no "Computed Push/Fold" option. Options found: ${options.join(' | ')}`).toContain('Computed Push/Fold');

    // Narrow the lobby to that question type (page state only, nothing saved)
    // so the push/fold game is on screen whatever the default ordering is.
    const computed = questionType.getByRole('button', { name: 'Computed Push/Fold', exact: true });
    await computed.scrollIntoViewIfNeeded();
    await computed.click();
    await expect(computed).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: /^Show \d+ Games?$/ }).click();
    await expect(sheet).toBeHidden({ timeout: 15_000 });

    const cards = page.locator('[data-training-game-card]');
    await expect(cards.first(), `no game card after filtering by Computed Push/Fold. On screen: ${await describePage(page)}`).toBeVisible({ timeout: 30_000 });
    const cardIds = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-training-game-card')));
    const labels = await page.locator('[data-training-game-card] [data-training-answer-source]').evaluateAll((nodes) => nodes.map((node) => (
      `${node.closest('[data-training-game-card]')?.getAttribute('data-training-game-card')}: ${node.getAttribute('data-training-answer-source')} "${(node.textContent || '').trim()}"`
    )));
    receipt.filteredCards = cardIds;
    receipt.cardLabels = labels;
    expect(cardIds, `mtt-001 is not among the Computed Push/Fold games. Cards found: ${cardIds.join(', ')}`).toContain('mtt-001');
    const label = page.locator('[data-training-game-card="mtt-001"] [data-training-answer-source]').first();
    await label.scrollIntoViewIfNeeded();
    await expect(label, `mtt-001 shows no question-type label. Labels found: ${labels.join(' | ')}`).toBeVisible();
    await expect(label, `Labels found: ${labels.join(' | ')}`).toHaveAttribute('data-training-answer-source', 'computed_charts');
    await expect(label, `Labels found: ${labels.join(' | ')}`).toHaveText('Computed Push/Fold');
    const everyLabel = labels.every((entry) => /computed_charts "Computed Push\/Fold"$/.test(entry));
    expect(everyLabel, `a game in the filtered list is not labelled Computed Push/Fold: ${labels.join(' | ')}`).toBe(true);

    receipt.screenshot = await saveViewport(page, testInfo, 'lobby-computed-pushfold');
    expect(guard.pageErrors, `uncaught page errors on the lobby. ${context(guard)}`).toEqual([]);
    expect(guard.spend, `the lobby attempted a diamond spend or claim (blocked). ${context(guard)}`).toEqual([]);
    expect(guard.outsideWrites, `the lobby attempted a write outside training play (blocked). ${context(guard)}`).toEqual([]);
    receipt.passed = true;
  } finally {
    writeReceipt('lobby', { ...receipt, requests: JSON.parse(context(guard)), telemetryBlocked: guard.telemetry, sessionRefreshes: guard.sessionRefreshes });
  }
});

for (const game of PUSHFOLD_GAMES) {
  test(`${game.gameId}: the first question has four genuine server choices and is graded with an explanation`, async ({ page }, testInfo) => {
    let releaseGrade = () => {};
    const gradeGate = game.gameId === 'mtt-001' ? new Promise<void>(resolve => { releaseGrade = resolve; }) : undefined;
    const guard = await guardPage(page, gradeGate);
    const deals = observePublicTrainingDeals(page);
    const arenaPath = `/hub/training/arena/${game.gameId}`;
    const receipt: Record<string, unknown> = { check: game.gameId, expectedSha: EXPECTED_SHA, expected: game, viewport: page.viewportSize() };
    try {
      await page.goto(arenaPath, { waitUntil: 'domcontentloaded' });
      await assertSignedIn(page, arenaPath);

      // The arena either shows an intro with a start button or goes straight
      // to the first question (it did on 2026-11-30). Take whichever comes.
      const start = page.locator('.sp-arena-lobby__start');
      const table = page.locator('[data-training-ui="club-arena-table"]');
      await expect(start.or(table).first(), `neither the arena intro nor a question appeared. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 90_000 });
      const introShown = !(await table.isVisible().catch(() => false)) && await start.isVisible().catch(() => false);
      receipt.introShown = introShown;
      if (introShown) {
        // The intro names where this game's answers come from.
        const answerSource = page.locator('.sp-arena-lobby__heading [data-training-answer-source]').first();
        await expect(answerSource, `the arena intro shows no question-type label. On screen: ${await describePage(page)}`)
          .toHaveAttribute('data-training-answer-source', 'computed_charts', { timeout: 30_000 });
        await expect(answerSource).toHaveText('Computed Push/Fold');
        await expect(start, `the start button never became ready. On screen: ${await describePage(page)}`).toBeEnabled({ timeout: 90_000 });
        const startText = ((await start.textContent()) || '').replace(/\s+/g, ' ').trim();
        receipt.startButton = startText;
        expect(startText, `the game failed to load its questions: the start button reads "${startText}". ${context(guard)}`).not.toMatch(/retry|try again/i);
        await start.click();
      }

      await expect(table, `the table did not appear after starting. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 90_000 });
      const answers = page.locator('.sp-club-gto-actions [data-action]');
      await expect(answers.first(), `the table shows no answer buttons. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 60_000 });
      await expect(table, `the table is not waiting for an answer. On screen: ${await describePage(page)}`).toHaveAttribute('data-training-visual-state', 'action', { timeout: 30_000 });
      // Let the deal-in settle so the screenshot and the read see the same table.
      await page.waitForTimeout(1_500);

      const question = await readQuestion(page);
      receipt.question = question;
      receipt.questionScreenshot = await saveViewport(page, testInfo, `${game.gameId}-question`);
      expect(question.viewportWidth, 'the suite must run at a 375px-wide phone viewport').toBe(375);
      expect(question.gameId, `the table is for ${question.gameId}, not ${game.gameId}`).toBe(game.gameId);
      await expect.poll(() => deals.has(question.questionId), { message: 'waiting for the signed server question displayed on the table' }).toBe(true);
      const delivered = deals.get(question.questionId);
      const questionProblems = [...pushfoldQuestionProblems(question, game, delivered), ...pushfoldTableProblems(question, game, delivered)];
      expect(questionProblems, `${game.gameId} question. Found: ${JSON.stringify(question)}`).toEqual([]);

      // Grade the explicit Fold option from this signed four-choice delivery.
      // A withheld or two-action question cannot satisfy this gameplay certificate.
      const foldIndex = question.actions.findIndex((action) => pushfoldAnswerKind(action.action, action.label) === 'fold');
      expect(foldIndex, `no fold answer to click. Found: ${JSON.stringify(question.actions)}`).toBeGreaterThanOrEqual(0);
      const fold = answers.nth(foldIndex);
      await expect(fold, `the fold answer is not enabled. Found: ${JSON.stringify(question.actions)}`).toBeEnabled({ timeout: 15_000 });
      if (game.gameId === 'mtt-001') {
        await page.evaluate(() => window.scrollTo(0, 0));
        for (const answer of await answers.all()) await expect(answer).toBeInViewport({ ratio: 1 });
        const customize = table.locator('[data-customize-table-toggle]');
        const units = table.locator('[data-unit-toggle-entry="toolbar"]').first();
        await expect(customize).toHaveAttribute('aria-expanded', 'false');
        await expect(units).toBeHidden();
        await customize.click();
        await expect(units).toBeVisible();
        await customize.click();
        await expect(table.locator('[data-training-seat-folded="true"] [data-seat-stack-display]:visible')).toHaveCount(question.seats.filter(seat => seat.folded).length);
        const definition = page.getByRole('button', { name: 'Define BB', exact: true }).last();
        await definition.click();
        await expect(page.locator('[data-training-term-definition]')).toContainText('Big blind');
        await definition.click();
        // A short viewport forces the document to scroll even with the compact felt.
        await page.setViewportSize({ width: 375, height: 420 });
        await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
        await expect(fold).not.toBeInViewport({ ratio: 1 });
        await page.keyboard.press('PageDown');
        await expect(fold).toBeInViewport({ ratio: 1 });
        receipt.scrolledToAnswer = true;
      }
      await fold.click();
      if (gradeGate) {
        try {
          await expect(table.locator('[data-training-answer-status="saving"]')).toBeVisible();
          for (const answer of await answers.all()) await expect(answer).toBeDisabled();
        } finally {
          releaseGrade();
        }
      }

      const result = page.locator('[data-training-result-popup][data-training-feedback="verdict"]').first();
      const saveError = page.locator('[data-testid="training-answer-save-error"], [data-testid="training-transition-error"]').first();
      await expect(result.or(saveError).first(), `no result appeared after answering. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 90_000 });
      if (await saveError.isVisible().catch(() => false)) {
        const errorText = ((await saveError.textContent()) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        receipt.saveError = errorText;
        throw new Error(`${game.gameId}: the answer was not graded, the page shows "${errorText}". Requests: ${context(guard)}`);
      }
      // The explanation is filled in with the verdict; allow it a moment.
      await expect.poll(async () => (await readResult(page)).explanation.length, {
        timeout: 30_000,
        message: `${game.gameId}: the result shows no explanation text`,
      }).toBeGreaterThanOrEqual(20).catch(() => {});
      await page.waitForTimeout(800);
      const graded = await readResult(page);
      receipt.result = graded;
      receipt.resultScreenshot = await saveViewport(page, testInfo, `${game.gameId}-result`);
      const resultProblems = pushfoldResultProblems(graded);
      expect(resultProblems, `${game.gameId} result. Found: ${JSON.stringify(graded)} On screen: ${await describePage(page)}`).toEqual([]);
      expect(String(graded.selectedAction || ''), `the result is for a different answer than the fold that was clicked: ${JSON.stringify(graded)}`).toMatch(/^(?:f|fold)$/i);

      // Still no sizing controls once the answer is graded.
      const after = await readQuestion(page);
      expect(after.rangeInputs, 'a slider appeared with the result').toBe(0);
      expect(after.sizingPresets, 'a sizing preset row appeared with the result').toEqual([]);

      if (game.gameId === 'mtt-001') {
        await expect(page.locator('[data-startup-prompt="install"]')).toHaveCount(0);
        await expect(result).toBeFocused();
        await expect(result.locator('[data-training-takeaway]')).toBeVisible();
        const body = result.locator('[data-training-feedback-body]');
        await body.focus();
        await page.keyboard.press('PageDown');
        await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
        await result.getByRole('button', { name: 'View This Chart' }).click();
        const chart = result.locator('[data-training-answered-chart]');
        await expect(chart.getByRole('button', { name: 'Inspect Q6s', exact: true })).toBeVisible();
        await chart.getByRole('button', { name: 'Inspect Q6s', exact: true }).click();
        await expect(chart.getByRole('region', { name: 'Q6s strategy' })).toContainText('%');
        await result.locator('[data-training-next-decision]').click();
        await expect(table).toHaveAttribute('data-training-question-number', '2');
        const nextQuestion = table.locator('[data-training-question-text]').first();
        await expect(nextQuestion).toBeFocused();
        await expect(nextQuestion).toBeInViewport({ ratio: 1 });
        expect(guard.trainingPlay.filter(label => label.includes('/record-question'))).toHaveLength(1);
        await expect.poll(() => nextQuestion.evaluate(el => {
          const rect = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + 2));
        })).toBe(true);
        receipt.reachedNextQuestion = true;
      }

      expect(guard.pageErrors, `uncaught page errors in ${game.gameId}. ${context(guard)}`).toEqual([]);
      expect(guard.spend, `${game.gameId} attempted a diamond spend or claim (blocked). ${context(guard)}`).toEqual([]);
      expect(guard.outsideWrites, `${game.gameId} attempted a write outside training play (blocked). ${context(guard)}`).toEqual([]);
      receipt.passed = true;
    } finally {
      writeReceipt(game.gameId, { ...receipt, requests: JSON.parse(context(guard)), telemetryBlocked: guard.telemetry, sessionRefreshes: guard.sessionRefreshes });
    }
  });
}

// ── Postflop cash games served from the validated V31 Pio catalog ─────────
// One question each: four distinct answers are the solved node's own actions,
// the table is drawn at the table size the spot was solved at, the
// prompt states the whole line, and the graded result explains the solver's
// strategy for the hand. Answering writes ordinary training progress only.
const SOLVER_GAMES = [
  { gameId: 'cash-025', tableSizes: [2, 6] },
  { gameId: 'cash-007', tableSizes: [6] },
  { gameId: 'cash-008', tableSizes: [6] },
  { gameId: 'cash-010', tableSizes: [9] },
  { gameId: 'cash-015', tableSizes: [6] },
  { gameId: 'cash-004', tableSizes: [2, 6, 9] },
  { gameId: 'spins-003', tableSizes: [3] },
  { gameId: 'spins-010', tableSizes: [3] },
  { gameId: 'mtt-003' },
  { gameId: 'mtt-010', tableSizes: [9] },
  { gameId: 'mtt-019', tableSizes: [9] },
  { gameId: 'spins-002', tableSizes: [3] },
  { gameId: 'adv-003', tableSizes: [6] },
  { gameId: 'cash-002', tableSizes: [6] },
];
const ACTIVE_SOLVER_GAMES = process.env.TRAINING_ALL_SOLVER_GAMES === '1'
  ? PIO_V31_CATALOG_GAME_IDS.map(gameId => SOLVER_GAMES.find(game => game.gameId === gameId) || { gameId })
  : SOLVER_GAMES;
// The answer button appends its key hint and chip amount to the label
// ("Check2", "Call 7.5 BB17.5 BB"), and grouped difficulty mode renders
// sizing-band labels ("Medium Bet · 41-80% Pot", "Large Bet · 81-100% Pot",
// "Overbet · More Than 100% Pot"), so match both exact and grouped solver labels.
const SOLVER_ANSWER_LABEL = /^(?:fold|check|call|bet|raise|all[- ]?in|yes|no|(?:small|medium|large)\s+(?:bet|raise)|overbet)(?![a-z])/i;


for (const game of ACTIVE_SOLVER_GAMES) {
  test(`${game.gameId}: a validated Pio spot is dealt with its own solver actions and graded with the solver's strategy`, async ({ page }, testInfo) => {
    const fixedFlop = game.gameId === 'cash-002';
    const guard = await guardPage(page, undefined, fixedFlop);
    const deals = observePublicTrainingDeals(page);
    const arenaPath = `/hub/training/arena/${game.gameId}` + (fixedFlop ? '?level=1&start=1' : '');
    const receipt: Record<string, unknown> = { check: game.gameId, expectedSha: EXPECTED_SHA, expected: game, viewport: page.viewportSize() };
    try {
      await page.goto(arenaPath, { waitUntil: 'domcontentloaded' });
      await assertSignedIn(page, arenaPath);
      const start = page.locator('.sp-arena-lobby__start');
      const table = page.locator('[data-training-ui="club-arena-table"]');
      await expect(start.or(table).first(), `neither the arena intro nor a question appeared. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 90_000 });
      const introShown = !(await table.isVisible().catch(() => false)) && await start.isVisible().catch(() => false);
      receipt.introShown = introShown;
      if (introShown) {
        const answerSource = page.locator('.sp-arena-lobby__heading [data-training-answer-source]').first();
        await expect(answerSource, `the arena intro shows no question-type label. On screen: ${await describePage(page)}`)
          .toHaveAttribute('data-training-answer-source', 'solver_spots', { timeout: 30_000 });
        await expect(answerSource).toHaveText('Solver Spots');
        await expect(start, `the start button never became ready. On screen: ${await describePage(page)}`).toBeEnabled({ timeout: 90_000 });
        const startText = ((await start.textContent()) || '').replace(/\s+/g, ' ').trim();
        receipt.startButton = startText;
        expect(startText, `the game failed to load its questions: the start button reads "${startText}". ${context(guard)}`).not.toMatch(/retry|try again/i);
        await start.click();
      }
      await expect(table, `the table did not appear after starting. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 90_000 });
      const answers = page.locator('.sp-club-gto-actions [data-action]');
      await expect(answers.first(), `the table shows no answer buttons. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 60_000 });
      await expect(table, `the table is not waiting for an answer. On screen: ${await describePage(page)}`).toHaveAttribute('data-training-visual-state', 'action', { timeout: 30_000 });
      await page.waitForTimeout(1_500);

      const question = await readQuestion(page);
      receipt.question = question;
      receipt.questionScreenshot = await saveViewport(page, testInfo, `${game.gameId}-question`);
      expect(question.viewportWidth, 'the suite must run at a 375px-wide phone viewport').toBe(375);
      expect(question.gameId, `the table is for ${question.gameId}, not ${game.gameId}`).toBe(game.gameId);
      const shown = question.actions.filter((action) => action.visible);
      const questionId = await table.getAttribute('data-training-question-id');
      await expect.poll(() => deals.has(questionId), { message: 'waiting for the public solver deal displayed on the table' }).toBe(true);
      const problems: string[] = [...solverTableProblems(question, game), ...solverAccountingProblems(question, deals.get(questionId)),
        ...trainingChoiceProblems(question, deals.get(questionId)), ...recordedTableProblems(question, deals.get(questionId))];
      for (const action of shown) {
        if (!SOLVER_ANSWER_LABEL.test(action.label)) problems.push(`answer "${action.label}" is not a solver action`);
      }
      if (!['flop', 'turn', 'river'].includes(String(question.street || '').toLowerCase())) problems.push(`street "${question.street}" is not postflop`);
      // The structured prompt places the actual hero card images in the preflop line.
      if (!/preflop:/i.test(question.prompt) || !question.promptStructured || question.promptCardCount < 2) problems.push(`the prompt does not state the line and the hand: "${question.prompt.slice(0, 200)}"`);
      if (question.rangeInputs !== 0) problems.push('a sizing slider is on the table');
      if (question.sizingPresets.length) problems.push(`sizing presets are on the table: ${question.sizingPresets.join(', ')}`);
      expect(problems, `${game.gameId} question. Found: ${JSON.stringify(question)}`).toEqual([]);

      const packet = fixedFlop ? JSON.parse(fs.readFileSync(
        path.resolve(__dirname, '../docs/training/reviews/2026-12-13-flop.json'), 'utf8'
      )).packets.find((entry: any) => entry.question.id === questionId) : null;
      if (fixedFlop) {
        expect(packet?.question?.id).toBe(questionId);
        expect(question.prompt).toMatch(/80 BB effective on the flop/i);
        expect(shown.map(a => a.optionId).sort()).toEqual(packet.question.options.map((a: any) => a.id).sort());
      }
      const chosenIndex = question.actions.findIndex(a => a.visible && (!fixedFlop || a.optionId === packet.question.correctAnswer));
      expect(chosenIndex).toBeGreaterThanOrEqual(0);
      const first = answers.nth(chosenIndex);
      await expect(first).toBeEnabled({ timeout: 15_000 });
      const acknowledgment = fixedFlop ? page.waitForResponse(r =>
        r.url() === APP_ORIGIN + '/api/training/record-question' && r.request().method() === 'POST'
      ) : null;
      await first.click();
      if (acknowledgment) {
        const response = await acknowledgment;
        expect(response.ok()).toBe(true);
        expect(response.request().postDataJSON()).toMatchObject({ questionId, selectedAnswer: packet.question.correctAnswer });
        const payload = await response.json();
        expect(payload.evidence).toMatchObject({ isCorrect: true, solverVerified: true, evLossMeasured: true });
        receipt.verifiedGrade = true;
      }
      const result = page.locator('[data-training-result-popup][data-training-feedback="verdict"]').first();
      const saveError = page.locator('[data-testid="training-answer-save-error"], [data-testid="training-transition-error"]').first();
      await expect(result.or(saveError).first(), `no result appeared after answering. On screen: ${await describePage(page)} Requests: ${context(guard)}`).toBeVisible({ timeout: 90_000 });
      if (await saveError.isVisible().catch(() => false)) {
        const errorText = ((await saveError.textContent()) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        receipt.saveError = errorText;
        throw new Error(`${game.gameId}: the answer was not graded, the page shows "${errorText}". Requests: ${context(guard)}`);
      }
      await expect.poll(async () => (await readResult(page)).explanation.length, {
        timeout: 30_000,
        message: `${game.gameId}: the result shows no explanation text`,
      }).toBeGreaterThanOrEqual(20).catch(() => {});
      await page.waitForTimeout(800);
      const graded = await readResult(page);
      receipt.result = graded;
      receipt.resultScreenshot = await saveViewport(page, testInfo, `${game.gameId}-result`);
      expect(graded.verdict, `${game.gameId}: no Correct or Incorrect verdict. Found: ${JSON.stringify(graded)}`).toMatch(/^(?:Correct|Incorrect)$/i);
      expect(graded.explanation, `${game.gameId}: the explanation is not the solver's strategy for the hand. Found: ${JSON.stringify(graded)}`).toMatch(/solver/i);

      if (fixedFlop) {
        expect(graded.verdict).toMatch(/^correct$/i);
        await result.locator('[data-training-next-decision]').click();
        await expect.poll(async () => {
          const id = await table.getAttribute('data-training-question-id');
          return Boolean(id && id !== questionId && deals.has(id));
        }).toBe(true);
        expect(guard.trainingPlay.filter(line => line.endsWith('/api/training/record-question'))).toHaveLength(1);
        receipt.advanced = true;
      }
      expect(guard.pageErrors, `uncaught page errors in ${game.gameId}. ${context(guard)}`).toEqual([]);
      expect(guard.spend, `${game.gameId} attempted a diamond spend or claim (blocked). ${context(guard)}`).toEqual([]);
      expect(guard.outsideWrites, `${game.gameId} attempted a write outside training play (blocked). ${context(guard)}`).toEqual([]);
      receipt.passed = true;
    } finally {
      writeReceipt(game.gameId, { ...receipt, requests: JSON.parse(context(guard)), telemetryBlocked: guard.telemetry, sessionRefreshes: guard.sessionRefreshes });
    }
  });
}

test('psy-003: reviewed Cooler Cage concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'psy-003');
});

test('psy-001: reviewed Tilt Control concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'psy-001');
});

test('adv-013: reviewed Combo Counting concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'adv-013');
});

test('psy-019: reviewed Autopilot Escape concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'psy-019');
});

test('psy-020: reviewed Mind Master concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'psy-020');
});

test('psy-011: reviewed Session Stamina concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'psy-011');
});

test('psy-014: reviewed Bankroll Mind concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'psy-014');
});

test('psy-015: reviewed Winners Tilt concepts save one answer and advance once', async ({ page }, testInfo) => {
  await verifyConceptRound(page, testInfo, 'psy-015');
});

const conceptSlugs = {
  'psy-003': 'cooler-cage', 'psy-001': 'tilt-control', 'adv-013': 'combo-counting',
  'psy-011': 'session-stamina', 'psy-014': 'bankroll-mind', 'psy-015': 'winners-tilt',
  'psy-019': 'autopilot-escape', 'psy-020': 'mind-master',
} as const;

async function verifyConceptRound(page: Page, testInfo: TestInfo, gameId: keyof typeof conceptSlugs) {
  const guard = await guardPage(page, undefined, true);
  const deliveryResponses: Record<string, unknown>[] = [];
  const deals = observePublicTrainingDeals(page, deliveryResponses);
  // Read the maintained review evidence only for this explicit live mode. It
  // contains the exact authored packet, not a replacement production approval.
  const slug = conceptSlugs[gameId];
  const shared = ['psy-011', 'psy-014', 'psy-015'].includes(gameId);
  const file = shared ? 'session-limits' : slug;
  const current = JSON.parse(fs.readFileSync(path.resolve(__dirname, `../docs/training/reviews/2026-12-13-${file}.json`), 'utf8'));
  const packets = gameId === 'psy-003'
    ? [...JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/training/reviews/2026-12-09-cooler-cage.json'), 'utf8')).packets, ...current.packets]
    : shared ? current.packets.filter((p: any) => p.question.gameId === gameId) : current.packets;
  const reviewed = new Map<string, any>(packets.map((packet: any) => [packet.question.id, packet.question]));
  const arenaPath = `/hub/training/arena/${gameId}`;
  const receipt: Record<string, unknown> = { check: `${slug}-concepts`, expectedSha: EXPECTED_SHA, health: startingHealth, viewport: page.viewportSize() };
  const screen = page.locator('[data-training-ui="psychology-scenario"]');
  const answers = screen.locator('[data-training-answer-option="true"]');
  const progress = screen.getByRole('progressbar', { name: 'Round Completion' });

  const readConcept = () => screen.evaluate((root) => {
    const clean = (value: string | null | undefined) => String(value || '').replace(/\s+/g, ' ').trim();
    const scenario = root.querySelector('[data-training-scenario-context="true"]');
    return {
      gameId: root.getAttribute('data-training-game-id'),
      kind: root.getAttribute('data-training-question-kind'),
      prompt: clean(scenario?.nextElementSibling?.textContent),
      scenario: clean(scenario?.textContent),
      text: clean(root.textContent),
      tableCount: root.querySelectorAll('[data-club-arena-table-stage], [data-training-ui="club-arena-table"], [data-club-arena-racetrack]').length,
      cardCount: root.querySelectorAll('img, [aria-label="Hero Cards"], [aria-label="Board Cards"]').length,
      seatCount: root.querySelectorAll('[data-training-seat], [data-seat-stack-display]').length,
      progress: Number(root.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')),
      viewportWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      actions: Array.from(root.querySelectorAll('[data-training-answer-option="true"]')).map(el => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          optionId: el.getAttribute('data-training-option-id'),
          choiceLabel: clean(el.querySelector(':scope > span:last-child')?.textContent),
          disabled: (el as HTMLButtonElement).disabled,
          visible: box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none',
          width: box.width, height: box.height,
        };
      }),
    };
  });

  try {
    expect(reviewed.size, 'the maintained concept proof must bind every reviewed packet').toBe(gameId === 'adv-013' ? 60 : 30);
    await page.goto(`${arenaPath}?level=1&hands=20&start=1`, { waitUntil: 'domcontentloaded' });
    await assertSignedIn(page, arenaPath);
    const designatedIdentity = await page.evaluate(expectedEmail => {
      try {
        const user = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.user;
        const aliases = [user?.user_metadata?.username, user?.user_metadata?.display_name, user?.user_metadata?.full_name];
        return Boolean(expectedEmail) && String(user?.email || '').toLowerCase() === expectedEmail.toLowerCase()
          && !aliases.some(value => /^king\s*fish$/i.test(String(value || '').trim()));
      } catch { return false; }
    }, process.env.TEST_USER_EMAIL || '');
    expect(designatedIdentity, 'the concept proof requires the configured service identity, never KingFish').toBe(true);
    receipt.designatedIdentity = true;

    const start = page.locator('.sp-arena-lobby__start');
    const awaitingReview = page.getByRole('heading', { name: 'Questions Under Review', exact: true });
    await expect(start.or(screen).or(awaitingReview).first()).toBeVisible({ timeout: 35_000 }).catch(async () => {
      throw new Error(`The concept intro or question did not appear: ${await describePage(page)} Delivery: ${JSON.stringify(deliveryResponses)}`);
    });
    expect(await awaitingReview.isVisible(), `The reviewed concept round was refused: ${JSON.stringify(deliveryResponses)}`).toBe(false);
    if (!(await screen.isVisible()) && await start.isVisible()) {
      await expect(start).toBeEnabled({ timeout: 35_000 });
      await expect(start).not.toHaveText(/retry|try again/i);
      await start.click();
    }
    await expect(screen).toBeVisible({ timeout: 35_000 });
    await expect(answers).toHaveCount(4);
    await expect(answers.first()).toBeEnabled();
    await expect.poll(() => deals.size, { message: 'waiting for the twenty signed reviewed concepts' }).toBe(20);
    expect([...deals.keys()].filter(id => reviewed.get(id)?.gameId !== gameId),
      'every signed question must belong to this reviewed bank').toEqual([]);
    expect([...deals.values()].map(deal => deal.handOrdinal).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    for (const deal of deals.values()) {
      expect(conceptDeliveryProblems(deal, reviewed.get(deal.questionId), deal.handOrdinal), `reviewed concept ${deal.questionId}`).toEqual([]);
    }
    const firstDeals = [...deals.values()].filter(deal => deal.handOrdinal === 1);
    expect(firstDeals).toHaveLength(1);
    const delivered = firstDeals[0];
    const source = reviewed.get(delivered.questionId);
    const question = await readConcept();
    expect(conceptQuestionProblems(question, delivered, source, 1), 'the live first concept must match its signed reviewed packet').toEqual([]);
    await expect(screen).toContainText('Question 1/20');
    await expect(progress).toHaveAttribute('aria-valuenow', '0');
    await expect(page.locator('[data-play-full-hand-pio]')).toHaveCount(0);
    receipt.question = { questionId: delivered.questionId, ...question };
    receipt.deliveredQuestionIds = [...deals.keys()];
    receipt.questionScreenshot = await saveViewport(page, testInfo, `${slug}-question`);

    const acknowledged = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.origin === APP_ORIGIN && url.pathname === '/api/training/record-question' && response.request().method() === 'POST';
    }, { timeout: 35_000 });
    // Choose one actual signed option. The server retains sole grading and
    // persistence authority; the source packet supplies the independent expected result.
    await screen.locator(`[data-training-answer-option="true"][data-training-option-id="${source.correctAnswer}"]`).click();
    const response = await acknowledged;
    expect(response.ok(), 'the normal record-question request did not succeed').toBe(true);
    const submission = response.request().postDataJSON();
    const payload = await response.json();
    expect(submission.selectedAnswer).toBe(source.correctAnswer);
    expect(conceptAnswerProblems(payload, submission, source), 'the server must acknowledge this exact authored answer without solver evidence').toEqual([]);
    receipt.acknowledgment = { status: response.status(), exactBinding: true, isCorrect: payload.evidence.isCorrect, solverVerified: payload.evidence.solverVerified, evLossMeasured: payload.evidence.evLossMeasured };

    const result = screen.locator('[data-training-feedback="verdict"]');
    const explanation = result.locator('[data-training-feedback="explanation"]');
    await expect(result).toBeVisible({ timeout: 30_000 });
    await expect(result).toHaveAttribute('data-correct-action', source.correctAnswer);
    await expect(result).toHaveAttribute('data-selected-action', source.correctAnswer);
    await expect(result.getByText('Correct', { exact: true })).toBeVisible();
    await expect(explanation).toBeVisible();
    await expect(explanation).toHaveText(source.explanation);
    await expect(result).not.toContainText(/\b(?:EV|GTO|solver|PioSOLVER)\b/i);
    await expect(progress).toHaveAttribute('aria-valuenow', '5');
    await expect(screen.getByText('5% Complete', { exact: true })).toBeVisible();
    await expect(page.locator('[data-play-full-hand-pio]')).toHaveCount(0);
    receipt.result = { verdict: 'Correct', explanation: await explanation.innerText(), completedPercent: 5 };
    receipt.resultScreenshot = await saveViewport(page, testInfo, `${slug}-result`);

    const next = result.locator('[data-training-next-decision]');
    await expect(next).toHaveText('Next Question');
    await next.click();
    await expect(result).toBeHidden();
    await expect(screen).toContainText('Question 2/20');
    await expect(answers).toHaveCount(4);
    await expect(answers.first()).toBeEnabled();
    const nextDeals = [...deals.values()].filter(deal => deal.handOrdinal === 2);
    expect(nextDeals).toHaveLength(1);
    const nextDeal = nextDeals[0];
    expect(nextDeal.questionId).not.toBe(delivered.questionId);
    const nextQuestion = await readConcept();
    expect(conceptQuestionProblems(nextQuestion, nextDeal, reviewed.get(nextDeal.questionId), 2), 'Next must show the next reviewed four-choice concept at 5% completion').toEqual([]);
    await expect(page.locator('[data-play-full-hand-pio]')).toHaveCount(0);
    receipt.next = { questionId: nextDeal.questionId, ...nextQuestion };
    receipt.nextScreenshot = await saveViewport(page, testInfo, `${slug}-next`);

    // One negative control per signed run avoids repeating the same rejected launch.
    if (gameId === 'psy-003') {
      // Exercise the other side of admission after the approved concept: the
      // reported Bubble Pressure bank still has no individually approved hands.
      // This navigation selects no answer and must stop before an attempt write.
      const beforeWithheld = deliveryResponses.length;
      await page.goto('/hub/training/arena/mtt-003?level=1&hands=20&start=1', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Questions Under Review', exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('heading', { name: 'Questions Under Review', exact: true })).toHaveCSS('color', 'rgb(242, 247, 255)');
      await expect(page.locator('[data-training-answer-option="true"]')).toHaveCount(0);
      await expect.poll(() => deliveryResponses.slice(beforeWithheld).some(response =>
        response.status === 422 && response.code === 'TRAINING_QUESTION_REVIEW_REQUIRED'), {
        message: 'the unreviewed tournament bank must be refused by the real delivery API',
      }).toBe(true);
      receipt.unreviewedBank = { gameId: 'mtt-003', status: 422, code: 'TRAINING_QUESTION_REVIEW_REQUIRED', answerCount: 0 };
    }
    expect(guard.trainingPlay.filter(label => label.endsWith('/api/training/record-question'))).toHaveLength(1);
    expect(guard.pageErrors, context(guard)).toEqual([]);
    expect(guard.spend, context(guard)).toEqual([]);
    expect(guard.outsideWrites, context(guard)).toEqual([]);
    receipt.passed = true;
  } finally {
    writeReceipt(`${slug}-concepts`, { ...receipt, deliveryResponses, requests: JSON.parse(context(guard)), telemetryBlocked: guard.telemetry, sessionRefreshes: guard.sessionRefreshes });
  }
}
