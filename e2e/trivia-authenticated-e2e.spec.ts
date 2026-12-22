import { test, expect, type Page } from '@playwright/test';
import { typePassword } from './fixtures/typePassword';

/**
 * Trivia Waves H-K conversion, offline, distribution and authenticated checks.
 *
 * Covers:
 *  1. Guest SEO quiz completion -> sessionStorage Guest Handoff -> Lobby carry-over banner
 *  2. Group Mini-Quiz builder & player flow (zero horizontal overflow, zero uncaught errors)
 *  3. OBS / Streamer Broadcast Overlay (/embed/trivia-live/*) 16:9 & 9:16 layouts
 *  4. Authenticated Daily -> Study -> Settings -> Tournaments flow (runs automatically
 *     whenever E2E_TRIVIA_EMAIL & E2E_TRIVIA_PASSWORD are provided in CI/local env;
 *     otherwise verifies unauthenticated fail-closed API guards).
 */

async function installLocalPublicReadFixtures(page: Page, baseURL?: string) {
  if (!baseURL || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)) return;
  // These are explicit empty public-read/third-party boundaries for the local
  // production build. Quiz content, Save All, storage, grading, modal behavior,
  // embeds and local API authorization all run their real application code.
  // The credential-backed test deliberately does not install these fixtures.
  const headers = { 'access-control-allow-origin': '*' };
  for (const table of ['trivia_scores', 'trivia_streaks']) {
    await page.route(`**/rest/v1/${table}?*`, route => route.request().method() === 'GET'
      ? route.fulfill({ json: [], headers }) : route.fallback());
  }
  await page.route('**/api/trivia/daily-leaderboard?*', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { entries: [], totalFinishers: 0, viewer: null } }) : route.fallback());
  await page.route('**/auth/v1/health', route => route.fulfill({ json: { name: 'Local Auth Health Fixture' }, headers }));
  await page.route('https://connect.facebook.net/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  // The global shell warms destinations outside this scoped Trivia build.
  // A real navigation to them is never intercepted or represented as tested.
  await page.route('**/hub/club-arena', route => route.request().isNavigationRequest()
    ? route.fallback() : route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Prefetch Fixture</title>' }));
  await page.route(/\/_next\/data\/[^/]+\/hub\.json(?:\?.*)?$/, route => route.fulfill({ json: { pageProps: {} } }));
}

test.describe('Trivia Waves H-K Conversion, Group Quiz, Overlay & Auth E2E', () => {
  test('guest SEO quiz persists handoff into /hub/trivia lobby and PLO quiz works end-to-end', async ({ page, baseURL }) => {
    await installLocalPublicReadFixtures(page, baseURL);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const ploResp = await page.goto('/hub/trivia/quiz/pot-limit-omaha-wraps-and-outs', { waitUntil: 'domcontentloaded' });
    expect(ploResp?.status()).toBe(200);

    // Every answer must be exercised; a missing selector must fail this journey.
    for (let i = 1; i <= 5; i++) {
      const opt = page.locator(`[data-quiz-option$="-q${i}-0"]`).first();
      await expect(opt).toBeVisible();
      await opt.click();
    }

    const handoffStored = await page.evaluate(() => {
      try {
        return Boolean(window.sessionStorage.getItem('sp-trivia-guest-quiz-handoff-v1'));
      } catch {
        return false;
      }
    });
    expect(handoffStored).toBe(true);

    // Navigate to Lobby and verify guest quiz handoff carry-over banner renders cleanly
    const lobbyResp = await page.goto('/hub/trivia', { waitUntil: 'domcontentloaded' });
    expect(lobbyResp?.status()).toBe(200);
    await expect(page.locator('[data-lobby-extra-modes="true"]')).toBeVisible();
    await expect(page.locator('[data-guest-quiz-handoff-banner="true"]')).toBeVisible();

    // Navigate to Daily Trivia with explicit quiz handoff URL params and verify banner renders cleanly
    const dailyResp = await page.goto(
      '/hub/trivia/daily?quizTopic=icm-bubble-basics&quizScore=4&quizTotal=5',
      { waitUntil: 'domcontentloaded' },
    );
    expect(dailyResp?.status()).toBe(200);
    await expect(page.locator('[data-guest-quiz-handoff-banner="true"]')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('group mini-quiz builder renders cleanly and OBS live overlay works in 16:9 and 9:16', async ({ page, baseURL }) => {
    await installLocalPublicReadFixtures(page, baseURL);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const groupResp = await page.goto('/hub/trivia/group-quiz', { waitUntil: 'domcontentloaded' });
    expect(groupResp?.status()).toBe(200);
    await expect(page.locator('[data-group-quiz-share-url="true"]')).toContainText('/hub/trivia/group-quiz?');
    await page.locator('[data-group-quiz-play="true"]').click();
    const player = page.locator('[data-group-quiz-player="true"]');
    for (let i = 1; i <= 5; i++) {
      await expect(player).toContainText(`Question ${i} Of 5`);
      await page.keyboard.press('1');
      await expect(player.getByRole('region', { name: 'Answer Explanation' })).toBeVisible();
      await player.getByRole('button', {
        name: i === 5 ? 'View Score Breakdown' : 'Next Question', exact: true,
      }).click();
    }
    await expect(page.locator('[data-group-quiz-results="true"]')).toContainText('Of 5 Correct');

    const overlay169 = await page.goto('/embed/trivia-live/00000000-0000-4000-8000-000000000000?aspect=16:9&theme=transparent', {
      waitUntil: 'domcontentloaded',
    });
    expect(overlay169?.status()).toBe(200);
    await expect(page.locator('[data-trivia-live-embed]')).toBeVisible();

    const overlay916 = await page.goto('/embed/trivia-live/00000000-0000-4000-8000-000000000000?aspect=9:16&theme=dark', {
      waitUntil: 'domcontentloaded',
    });
    expect(overlay916?.status()).toBe(200);
    await expect(page.locator('[data-trivia-live-embed]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);
  });

  test('Wave H public & admin APIs obey fail-closed validation contracts', async ({ request }) => {
    const badHighlights = await request.get('/api/trivia/tournament-highlights?tournamentId=not-a-uuid');
    expect(badHighlights.status()).toBe(400);

    const badSplit = await request.get('/api/trivia/community-split?ids=not-a-uuid');
    expect(badSplit.status()).toBe(400);

    const unauthTelemetry = await request.get('/api/admin/trivia-telemetry');
    expect(unauthTelemetry.status()).toBe(401);

    const unauthTelemetryPost = await request.post('/api/admin/trivia-telemetry', {
      data: { action: 'quarantine_question', questionId: '00000000-0000-4000-8000-000000000000' },
    });
    expect(unauthTelemetryPost.status()).toBe(401);

    const unauthStudySrs = await request.get('/api/trivia/study-srs');
    expect(unauthStudySrs.status()).toBe(401);

    const badStudyLeakMethod = await request.get('/api/trivia/study-leak-drill');
    expect(badStudyLeakMethod.status()).toBe(405);
    const unauthStudyLeak = await request.post('/api/trivia/study-leak-drill', { data: {} });
    expect(unauthStudyLeak.status()).toBe(401);

    const unauthCoachDeck = await request.post('/api/trivia/coach-decks', { data: { action: 'create' } });
    expect(unauthCoachDeck.status()).toBe(401);
    const unauthWeeklyQuests = await request.get('/api/trivia/weekly-quests');
    expect(unauthWeeklyQuests.status()).toBe(401);
    const unauthEditor = await request.post('/api/admin/trivia-question-edit', { data: {} });
    expect(unauthEditor.status()).toBe(401);

    const badAiMethod = await request.post('/api/ai/trivia', { data: {} });
    expect(badAiMethod.status()).toBe(405);
    expect(badAiMethod.headers()['allow'] || '').toContain('GET');

    const badRumMethod = await request.get('/api/trivia/rum-beacon');
    expect(badRumMethod.status()).toBe(405);

    const okRum = await request.post('/api/trivia/rum-beacon', {
      data: { surface: 'e2e_smoke', lcpMs: 820, inpMs: 42, cls: 0.01 },
    });
    expect(okRum.status()).toBe(204);
  });

  test('authenticated player journey (Daily -> Study -> Settings -> Tournaments)', async ({ page }) => {
    const email = process.env.E2E_TRIVIA_EMAIL || '';
    const password = process.env.E2E_TRIVIA_PASSWORD || '';
    test.skip(!email || !password, 'Set E2E_TRIVIA_EMAIL and E2E_TRIVIA_PASSWORD to run full authenticated player E2E');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/auth/login?redirect=/hub/trivia', { waitUntil: 'domcontentloaded' });
    await page.fill('input[type="email"]', email);
    await typePassword(page.locator('input[type="password"]'), password);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/hub\/trivia/, { timeout: 20000 });

    for (const route of ['/hub/trivia/daily', '/hub/trivia/study', '/hub/trivia/settings', '/hub/trivia/tournaments']) {
      const resp = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(resp?.status()).toBe(200);
      await page.waitForTimeout(500);
    }

    expect(pageErrors).toEqual([]);
  });

  test('offline quiz runner saves decks locally, runs completely offline, and grades answers', async ({ page, context, baseURL }) => {
    await installLocalPublicReadFixtures(page, baseURL);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const resp = await page.goto('/hub/trivia/quiz', { waitUntil: 'domcontentloaded' });
    expect(resp?.status()).toBe(200);
    await expect(page.locator('[data-offline-ready-badge="true"]')).toBeVisible();

    const saveAllBtn = page.locator('[data-save-all-offline-btn="true"]');
    await expect(saveAllBtn).toBeEnabled();
    await saveAllBtn.click();
    // Only the application's Save All action may populate the deck. A broken
    // import or persistence path must fail, never be concealed by fixture data.
    const playOfflineBtn = page.locator('[data-play-offline-quiz-btn="icm-bubble-basics"]');
    await expect(playOfflineBtn).toBeVisible();
    await expect(saveAllBtn).toHaveText(/All \d+ Saved Offline/, { timeout: 15000 });
    const saved = await page.evaluate(() => JSON.parse(window.localStorage.getItem('sp-trivia-offline-quizzes-v1') || '{}'));
    const questions = saved['icm-bubble-basics'].questions;
    expect(questions).toHaveLength(5);
    // Reload while online to prove the app can read its persisted real deck.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(playOfflineBtn).toBeVisible();

    try {
      await context.setOffline(true);
      await playOfflineBtn.click();

      const modal = page.locator('[data-offline-quiz-runner-modal="true"]');
      await expect(modal).toBeVisible();

      for (let i = 0; i < questions.length; i++) {
        await modal.locator('ol > li').nth(i).getByRole('button').nth(questions[i].correctIndex).click();
      }
      await expect(modal).toContainText('Answered: 5 / 5');
      await expect(modal).toContainText('Score: 5 / 5');
      await expect(modal.getByRole('status').last()).toContainText('Offline Quiz Complete: 5 Of 5 Correct');
      const handoff = await page.evaluate(() => JSON.parse(window.sessionStorage.getItem('sp-trivia-guest-quiz-handoff-v1') || 'null'));
      expect(handoff).toMatchObject({ topicSlug: 'icm-bubble-basics', score: 5, total: 5, source: 'offline_quiz' });
    } finally {
      await context.setOffline(false);
    }

    expect(pageErrors).toEqual([]);
  });

  test('embed builder, oEmbed API, compact OBS overlay, and ES/PT localized hubs work cleanly', async ({ page, request, baseURL }) => {
    await installLocalPublicReadFixtures(page, baseURL);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const embedsResp = await page.goto('/hub/trivia/embeds', { waitUntil: 'domcontentloaded' });
    expect(embedsResp?.status()).toBe(200);
    await expect(page.locator('[data-trivia-embed-builder="true"]')).toBeVisible();

    await page.locator('[data-embed-tab="obs"]').click();
    await page.locator('[data-toggle-compact="true"]').check();
    await page.locator('[data-toggle-hide-pool="true"]').check();
    const snippetVal = await page.locator('[data-embed-html-snippet="true"]').inputValue();
    expect(snippetVal).toContain('compact=1');
    expect(snippetVal).toContain('hidePool=1');

    const oembedRes = await request.get('/api/trivia/oembed?url=https%3A%2F%2Fsmarter.poker%2Fembed%2Ftrivia-quiz%2Fpot-odds-and-equity');
    expect(oembedRes.status()).toBe(200);
    const oembedBody = await oembedRes.json();
    expect(oembedBody.type).toBe('rich');
    expect(String(oembedBody.html || '')).toContain('<iframe');

    const compactOverlay = await page.goto('/embed/trivia-live/latest?compact=1&hidePool=1', { waitUntil: 'domcontentloaded' });
    expect(compactOverlay?.status()).toBe(200);
    expect(compactOverlay?.headers()['x-frame-options']).toBeUndefined();
    await expect(page.locator('[data-trivia-live-embed]')).toBeVisible();

    for (const localePath of ['/es/poker-trivia', '/pt/poker-trivia']) {
      const locResp = await page.goto(localePath, { waitUntil: 'domcontentloaded' });
      expect(locResp?.status()).toBe(200);
      const html = await page.content();
      expect(html).toContain('hreflang="es"');
      expect(html).toContain('hreflang="pt"');
      const firstMiniOpt = page.locator('[data-localized-quiz-option]').first();
      await firstMiniOpt.click();
      await expect(page.locator('[data-localized-mini-quiz] [role="status"]').first()).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
  });

  test('keyboard accessibility: Escape closes the offline runner and Tab/Enter answers a public quiz', async ({ page, baseURL }) => {
    await installLocalPublicReadFixtures(page, baseURL);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`${msg.text()} (${msg.location().url})`);
    });

    const resp = await page.goto('/hub/trivia/quiz', { waitUntil: 'domcontentloaded' });
    expect(resp?.status()).toBe(200);

    const saveAllBtn = page.locator('[data-save-all-offline-btn="true"]');
    await expect(saveAllBtn).toBeEnabled();
    await saveAllBtn.click();
    const playOfflineBtn = page.locator('[data-play-offline-quiz-btn]').first();
    await expect(playOfflineBtn).toBeVisible();
    await expect(saveAllBtn).toHaveText(/All \d+ Saved Offline/, { timeout: 15000 });
    await playOfflineBtn.click();
    await expect(page.locator('[data-offline-quiz-runner-modal="true"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-offline-quiz-runner-modal="true"]')).toHaveCount(0);

    const topicResp = await page.goto('/hub/trivia/quiz/icm-bubble-basics', { waitUntil: 'domcontentloaded' });
    expect(topicResp?.status()).toBe(200);
    const firstAnswer = page.locator('[data-quiz-option="icm-q1-0"]');
    await firstAnswer.focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-quiz-option="icm-q1-1"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-quiz-explanation="icm-q1"]')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
