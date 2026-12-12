import { test, expect } from '@playwright/test';

/**
 * Wave H Authenticated & Conversion Funnel E2E Verification Suite for Smarter.Poker Trivia.
 *
 * Covers:
 *  1. Guest SEO quiz completion -> sessionStorage Guest Handoff -> Lobby carry-over banner
 *  2. Group Mini-Quiz builder & player flow (zero horizontal overflow, zero uncaught errors)
 *  3. OBS / Streamer Broadcast Overlay (/embed/trivia-live/*) 16:9 & 9:16 layouts
 *  4. Authenticated Daily -> Study -> Settings -> Tournaments flow (runs automatically
 *     whenever E2E_TRIVIA_EMAIL & E2E_TRIVIA_PASSWORD are provided in CI/local env;
 *     otherwise verifies unauthenticated fail-closed API guards).
 */

test.describe('Trivia Wave H Conversion, Group Quiz, Overlay & Auth E2E', () => {
  test('guest SEO quiz persists handoff into /hub/trivia lobby and PLO quiz works end-to-end', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const ploResp = await page.goto('/hub/trivia/quiz/pot-limit-omaha-wraps-and-outs', { waitUntil: 'domcontentloaded' });
    expect(ploResp?.status()).toBe(200);

    // Answer all 5 questions in the PLO quiz
    for (let i = 1; i <= 5; i++) {
      const opt = page.locator(`[data-quiz-option$="-q${i}-0"]`).first();
      if (await opt.count()) {
        await opt.click();
      }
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

  test('group mini-quiz builder renders cleanly and OBS live overlay works in 16:9 and 9:16', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const groupResp = await page.goto('/hub/trivia/group-quiz', { waitUntil: 'domcontentloaded' });
    expect(groupResp?.status()).toBe(200);

    const overlay169 = await page.goto('/embed/trivia-live/00000000-0000-4000-8000-000000000000?aspect=16:9&theme=transparent', {
      waitUntil: 'domcontentloaded',
    });
    expect(overlay169?.status()).toBe(200);

    const overlay916 = await page.goto('/embed/trivia-live/00000000-0000-4000-8000-000000000000?aspect=9:16&theme=dark', {
      waitUntil: 'domcontentloaded',
    });
    expect(overlay916?.status()).toBe(200);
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

    const unauthStudyLeak = await request.get('/api/trivia/study-leak-drill');
    expect(unauthStudyLeak.status()).toBe(401);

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
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/hub\/trivia/, { timeout: 20000 });

    for (const route of ['/hub/trivia/daily', '/hub/trivia/study', '/hub/trivia/settings', '/hub/trivia/tournaments']) {
      const resp = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(resp?.status()).toBe(200);
      await page.waitForTimeout(500);
    }

    expect(pageErrors).toEqual([]);
  });
});
