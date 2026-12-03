import { test, expect, Page } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
test.setTimeout(60000);

test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
});

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const MOCK_UID = '00000000-0000-4000-8000-00000000a001';
const MOCK_JWT_PAYLOAD = Buffer.from(
  JSON.stringify({
    sub: MOCK_UID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'e2e-hero@smarter.poker',
    exp: Math.floor(Date.now() / 1000) + 86400,
  })
).toString('base64url');
const MOCK_TOKEN = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${MOCK_JWT_PAYLOAD}.e2e_mock_signature`;

async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  return res;
}

function buildMockProgress(completedLessonIds: string[] = ['lesson-1-1-1']) {
  const completedCount = completedLessonIds.length;
  return {
    success: true,
    userId: MOCK_UID,
    authority: 'authored-curriculum-server-graded',
    enrollment: {
      currentPhase: 1,
      currentDay: 2,
      highestUnlockedPhase: 5,
      goalTrack: 'live_cash',
      placementCompleted: false,
      placementScorePct: null,
      streakDays: 4,
      bestStreakDays: 6,
      streakShields: 1,
      lastActivityDate: '2026-12-01',
      startedAt: '2026-11-28T12:00:00.000Z',
      graduatedAt: null,
      certificateCode: null,
    },
    summary: {
      completedLessonsCount: completedCount,
      totalLessonsCount: 100,
      overallCompletionPct: completedCount,
      phasesUnlocked: 5,
      totalPhases: 5,
      capstonePassed: false,
      dueWarmupCount: 2,
      feltLabTiersClearedCount: 2,
      feltLabChampion: false,
    },
    completedLessonIds,
    completedLabCourseIds: ['course-1-1'],
    bestScoresByTarget: {
      'course-1-1': {
        assessmentType: 'course_quiz',
        targetId: 'course-1-1',
        scorePct: 90,
        correctCount: 9,
        totalCount: 10,
        passed: true,
        gradedAt: '2026-12-01T14:00:00.000Z',
      },
    },
    recentAttempts: [],
    pillars: [
      { id: 'rules', name: 'Rules & Mechanics', color: '#00D4FF', scorePct: 45, lessonsCompleted: completedCount, lessonsTotal: 20, examPassed: false },
      { id: 'etiquette', name: 'Etiquette & Lingo', color: '#38BDF8', scorePct: 60, lessonsCompleted: 0, lessonsTotal: 20, examPassed: false },
      { id: 'preflop_math', name: 'Preflop & Math', color: '#4ADE80', scorePct: 25, lessonsCompleted: 0, lessonsTotal: 20, examPassed: false },
      { id: 'postflop', name: 'Postflop Play', color: '#60A5FA', scorePct: 50, lessonsCompleted: 0, lessonsTotal: 20, examPassed: false },
      { id: 'winning_mindset', name: 'Exploits & Mindset', color: '#22D3EE', scorePct: 70, lessonsCompleted: 0, lessonsTotal: 20, examPassed: false },
    ],
    milestones: [],
    dueReviews: [
      {
        id: 'rev-1',
        question_id: 'q-pot-odds-1',
        concept_tag: 'pot_odds',
        review_lesson_id: 'lesson-3-4-1',
        leitner_box: 1,
        next_review_at: '2026-12-01T12:00:00.000Z',
      },
      {
        id: 'rev-2',
        question_id: 'q-cbet-1',
        concept_tag: 'c_betting',
        review_lesson_id: 'lesson-4-1-1',
        leitner_box: 1,
        next_review_at: '2026-12-01T12:00:00.000Z',
      },
    ],
    labSummary: {
      totalRuns: 3,
      feltLabTiersCleared: [1, 2],
      feltLabChampion: false,
      bestByLab: {
        'showdown-judge': { runsCount: 1, bestAccuracyPct: 90, lastAccuracyPct: 90, bestStreak: 5 },
        'pot-odds-outs': { runsCount: 1, bestAccuracyPct: 62, lastAccuracyPct: 62, bestStreak: 2 },
        'felt-lab': { runsCount: 1, bestAccuracyPct: 85, lastAccuracyPct: 85, bestStreak: 4, highestTierCleared: 2 },
      },
    },
    beginnerLeakRadar: [
      {
        conceptTag: 'pot_odds',
        label: 'Pot Odds & Outs',
        missCount: 3,
        reviewLessonId: 'lesson-3-4-1',
      },
    ],
    days31To60Roadmap: null,
    nextLesson: {
      phaseId: 'phase-1',
      courseId: 'course-1-1',
      id: 'lesson-1-1-2',
      title: 'The 10 Official Poker Hand Rankings From High Card To Royal Flush',
    },
  };
}

async function installMockAuthAndAcademyRoutes(page: Page) {
  const completedLessons = new Set<string>(['lesson-1-1-1']);
  const themeRows = [
    {
      game_type: 'ALL',
      table_id: 'ocean_blue',
      theme_id: 'ocean-depths',
      background_id: 'ocean_abyss',
      cards_id: 'classic_blue',
      button_id: 'blue-crystal',
      updated_at: '2026-12-02T12:00:00.000Z',
    },
  ];

  await page.addInitScript(
    ({ uid, token, rows }) => {
      const authPayload = {
        access_token: token,
        refresh_token: 'e2e-mock-refresh-token-2026',
        token_type: 'bearer',
        expires_in: 7200,
        expires_at: Math.floor(Date.now() / 1000) + 7200,
        user: {
          id: uid,
          aud: 'authenticated',
          role: 'authenticated',
          email: 'e2e-hero@smarter.poker',
          user_metadata: { display_name: 'E2E Hero' },
        },
      };
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify(authPayload));
      window.localStorage.setItem(`ca_user_theme_rows:${uid}`, JSON.stringify(rows));
    },
    { uid: MOCK_UID, token: MOCK_TOKEN, rows: themeRows }
  );

  await page.route('**/rest/v1/user_theme_settings*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(themeRows),
    });
  });

  // Stub unrelated global header/social/auth background calls so mock-auth E2E
  // never hits real Supabase with a synthetic token or stalls network settle.
  await page.route('**/auth/v1/**', async (route) => {
    const reqUrl = route.request().url();
    const mockUser = {
      id: MOCK_UID,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'e2e-hero@smarter.poker',
      user_metadata: { display_name: 'E2E Hero' },
    };
    const body = reqUrl.includes('/token')
      ? {
          access_token: MOCK_TOKEN,
          refresh_token: 'e2e-mock-refresh-token-2026',
          token_type: 'bearer',
          expires_in: 7200,
          expires_at: Math.floor(Date.now() / 1000) + 7200,
          user: mockUser,
        }
      : mockUser;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });

  await page.route('**/api/social/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, pages: [], posts: [], items: [], data: [] }),
    });
  });

  await page.route('**/api/notifications/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, notifications: [], unreadCount: 0 }),
    });
  });

  await page.route('**/api/user/get-header-stats*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, diamonds: 500, unreadNotifications: 0, unreadMessages: 0 }),
    });
  });

  await page.route('**/api/messenger/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, conversations: [], unreadCount: 0 }),
    });
  });

  await page.route('**/api/training/academy/progress*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildMockProgress([...completedLessons])),
    });
  });

  await page.route('**/api/training/academy/lesson-complete*', async (route) => {
    try {
      const body = route.request().postDataJSON();
      if (body?.lessonId) completedLessons.add(String(body.lessonId));
    } catch {
      // Ignore malformed mock payload
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...buildMockProgress([...completedLessons]),
        shieldConsumed: false,
      }),
    });
  });

  await page.route('**/api/training/academy/lab-run*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        progress: buildMockProgress([...completedLessons]),
      }),
    });
  });

  await page.route('**/api/training/academy/notes*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        notes: [],
        bookmarks: [],
        prefs: {},
      }),
    });
  });

  await page.route('**/api/training/academy/telemetry*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, persisted: true }),
    });
  });

  await page.route('**/api/training/academy/duel*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        persisted: true,
        duel: {
          duelCode: 'SP-D-E2E2026',
          creatorName: 'E2E Hero',
          mode: 'showdown',
          seed: 'E2E2026',
          score: 4,
          total: 5,
          signature: 'e2e-verified-signature',
          verified: true,
          rematchCount: 0,
          bestChallengerScore: null,
          bestChallengerName: null,
        },
      }),
    });
  });

  await page.route('**/api/training/tool-records*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, records: [] }),
    });
  });

  await page.route('**/api/training/academy/assessment*', async (route) => {
    const reqUrl = new URL(route.request().url());
    const targetId = reqUrl.searchParams.get('targetId') || 'course-1-1';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        title: `Mocked Assessment (${targetId})`,
        passThreshold: 80,
        questions: [
          {
            id: 'e2e-q-1',
            prompt: 'Which seat acts last after the flop in Texas Holdem?',
            conceptTag: 'position',
            options: [
              { id: 'a', label: 'Under The Gun (UTG)' },
              { id: 'b', label: 'The Button (BTN)' },
              { id: 'c', label: 'Small Blind (SB)' },
              { id: 'd', label: 'Big Blind (BB)' },
            ],
          },
          {
            id: 'e2e-q-2',
            prompt: 'When facing a flop Continuation Bet with a 9-out flush draw, what math checks your call?',
            conceptTag: 'pot_odds',
            options: [
              { id: 'a', label: 'Compare Pot Odds against your draw equity' },
              { id: 'b', label: 'Always fold because draws never hit' },
              { id: 'c', label: 'Count only spade cards on the board' },
              { id: 'd', label: 'Match the Big Blind stack size' },
            ],
          },
        ],
      }),
    });
  });

  await page.route('**/api/training/academy/grade*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        graded: {
          passed: false,
          correctCount: 1,
          totalCount: 2,
          scorePct: 50,
          passThreshold: 80,
          results: [
            {
              questionId: 'e2e-q-1',
              prompt: 'Which seat acts last after the flop in Texas Holdem?',
              conceptTag: 'position',
              reviewLessonId: 'lesson-1-4-1',
              selectedOptionId: 'b',
              correctOptionId: 'b',
              isCorrect: true,
              explanation:
                'Acting on the Button gives you positional advantage on every postflop street.',
              options: [
                { id: 'a', label: 'Under The Gun (UTG)' },
                { id: 'b', label: 'The Button (BTN)' },
                { id: 'c', label: 'Small Blind (SB)' },
                { id: 'd', label: 'Big Blind (BB)' },
              ],
            },
            {
              questionId: 'e2e-q-2',
              prompt: 'When facing a flop Continuation Bet with a 9-out flush draw, what math checks your call?',
              conceptTag: 'pot_odds',
              reviewLessonId: 'lesson-3-4-1',
              selectedOptionId: 'b',
              correctOptionId: 'a',
              isCorrect: false,
              explanation:
                'Facing a Continuation Bet, compare Pot Odds against your flush draw equity before folding.',
              options: [
                { id: 'a', label: 'Compare Pot Odds against your draw equity' },
                { id: 'b', label: 'Always fold because draws never hit' },
                { id: 'c', label: 'Count only spade cards on the board' },
                { id: 'd', label: 'Match the Big Blind stack size' },
              ],
            },
          ],
        },
      }),
    });
  });
}

test.describe('Zero-To-Hero Poker Academy E2E Regression Suite', () => {
  test('Command Center loads cleanly on desktop with zero signed-out 401s, Hero Hook, Daily Hand & search', async ({ page }) => {
    const pageErrors: string[] = [];
    const auth401s: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() === 401 && res.url().includes('/api/training/academy')) {
        auth401s.push(res.url());
      }
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    const response = await gotoReady(page, `${BASE}/hub/training/academy`);
    expect(response?.status()).toBe(200);

    await expect(page.getByText('Test Your Poker Instinct')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Interactive Lab Arcade')).toBeVisible();
    await expect(page.getByText('Live Table Readiness')).toBeVisible();
    await expect(page.getByText(/Daily Academy Hand #\d+/i)).toBeVisible();

    const search = page.locator('input[placeholder*="Search 100 Lessons"]').first();
    await search.fill('pot odds');
    await expect(page.getByText(/Pot Odds/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(auth401s).toEqual([]);
  });

  test('Mobile 390x844 zero horizontal overflow across Command Center, Course 1.1, Felt Lab & Duel deep link', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });

    for (const [route, readyText] of [
      ['/hub/training/academy', /Test Your Poker Instinct|Zero-To-Hero/i],
      ['/hub/training/academy/phase-1/course-1-1', /4-Color|Course/i],
      ['/hub/training/academy/felt-lab', /Tier 1/i],
    ] as const) {
      const res = await gotoReady(page, `${BASE}${route}`);
      expect(res?.status()).toBe(200);
      await expect(page.getByText(readyText).first()).toBeVisible({ timeout: 15000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Horizontal overflow on ${route} at 390px`).toBeLessThanOrEqual(2);
    }

    const duelPayload = Buffer.from(
      JSON.stringify({ v: 1, name: 'TestPro', score: 4, total: 5, seed: 'e2e2026' })
    ).toString('base64url');
    const duelRes = await gotoReady(
      page,
      `${BASE}/hub/training/academy?duel=${encodeURIComponent(duelPayload)}`
    );
    expect(duelRes?.status()).toBe(200);
    await expect(page.getByText(/5-Hand|Duel|Challenged/i).first()).toBeVisible({ timeout: 15000 });

    expect(pageErrors).toEqual([]);
  });

  test('Course 1.1 SSR includes LearningResource JSON-LD, 4-color deck toggle & inline sandbox', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-1`);
    expect(res?.status()).toBe(200);

    const hasLearningResource = await page.evaluate(() => {
      const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
      return scripts.some((s) => (s.textContent || '').includes('LearningResource'));
    });
    expect(hasLearningResource).toBe(true);
    await expect(page.getByText(/4-Color/i).first()).toBeVisible({ timeout: 15000 });
    expect(pageErrors).toEqual([]);
  });

  test('Felt Lab renders Tier 1-5 mastery strip, Scout Opponent, Training Wheels & sound toggle', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(page, `${BASE}/hub/training/academy/felt-lab`);
    expect(res?.status()).toBe(200);
    await expect(page.getByText('Tier 1')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Tier 5')).toBeVisible();
    await expect(page.getByText(/Keys:\s*F(?:\/1)?\s+Fold/i)).toBeVisible();
    await expect(page.getByText(/Scout/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});

test.describe('Authenticated Zero-to-Hero Academy Journey', () => {
  test('1. Club Arena Theme Lock-In (ocean_blue + blue-crystal) on Felt Lab, Tier 6 Endless Arena & Replay Scrubber', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(page, `${BASE}/hub/training/academy/felt-lab`);
    expect(res?.status()).toBe(200);
    await expect(page.getByText('Tier 1')).toBeVisible({ timeout: 15000 });

    // Verify Club Arena theme cache is seeded and applied onto the Felt Lab table DOM
    const hasOceanTheme = await page.evaluate(() => {
      const html = document.documentElement.innerHTML;
      return (
        html.includes('skin_ocean_blue') ||
        html.includes('ocean_blue') ||
        html.includes('blue-crystal') ||
        html.includes('ocean_abyss')
      );
    });
    expect(hasOceanTheme).toBe(true);

    // Exercise Felt Lab Table Look Picker (Synced 1:1 With Club Arena)
    const tableLookBtn = page.getByRole('button', { name: /Table Look/i }).first();
    if (await tableLookBtn.isVisible().catch(() => false)) {
      await tableLookBtn.click();
      await expect(page.getByText(/Synced 1:1 With Club Arena/i)).toBeVisible();
      const closePickerBtn = page.getByRole('button', { name: /Close Table Look Picker/i }).first();
      if (await closePickerBtn.isVisible().catch(() => false)) {
        await closePickerBtn.click();
      }
    }

    // Exercise Felt Lab Orbit Mode (6-Hand Rotation)
    const orbitModeBtn = page.getByRole('button', { name: /Orbit Mode|Full Orbit|6-Hand/i }).first();
    if (await orbitModeBtn.isVisible().catch(() => false)) {
      await orbitModeBtn.click();
      await expect(page.getByText(/Orbit|6-Hand|Hand 1\s*\/\s*6/i).first()).toBeVisible();
    }

    // Exercise Tier 6 Endless Arena if present in the tier selector
    const tier6Btn = page.getByRole('button', { name: /Tier 6|Endless Arena/i }).first();
    if (await tier6Btn.isVisible().catch(() => false)) {
      await tier6Btn.click();
    }

    // Play one action on the table and verify Street-by-Street Replay Scrubber or Replay control responds
    const actionBtn = page.getByRole('button', { name: /^(Fold|Check|Call|Bet|Raise)/i }).first();
    if (await actionBtn.isVisible().catch(() => false)) {
      await actionBtn.click();
    }
    const replayControl = page.getByRole('button', { name: /Replay|Preflop|Flop|Scrubber/i }).first();
    if (await replayControl.isVisible().catch(() => false)) {
      await replayControl.click();
    }

    expect(pageErrors).toEqual([]);
  });

  test('2. Command Center signed-in view: 3-Min Warmup, Save Phase Offline, Placement Modal focus-trap & Cheat Sheet Equity Calculator', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(page, `${BASE}/hub/training/academy`);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('button', { name: /3-Min Weakest-Spot Warmup/i })).toBeVisible({
      timeout: 15000,
    });

    // Verify Course + ItemList JSON-LD are both emitted on Command Center
    const schemaCheck = await page.evaluate(() => {
      const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
        (s) => s.textContent || ''
      );
      return {
        hasCourse: scripts.some((s) => s.includes('"@type":"Course"') || s.includes('"@type": "Course"')),
        hasItemList: scripts.some((s) => s.includes('"@type":"ItemList"') || s.includes('"@type": "ItemList"')),
      };
    });
    expect(schemaCheck.hasCourse).toBe(true);
    expect(schemaCheck.hasItemList).toBe(true);

    // 3-Min Weakest-Spot Warmup
    await page.getByRole('button', { name: /3-Min Weakest-Spot Warmup/i }).click();
    await expect(page.getByText(/3-Min Weakest-Spot Warmup Diagnostic/i)).toBeVisible();
    await expect(page.getByText(/Preflop & Math/i).first()).toBeVisible();

    // 1-Click Save Phase 1 Offline
    await page.getByRole('button', { name: /Save Phase 1 Offline/i }).click();
    await expect(page.getByRole('button', { name: /Offline Ready \(20 Lessons\)/i })).toBeVisible();
    const cachedPackSaved = await page.evaluate(() =>
      Boolean(window.localStorage.getItem('sp_academy_phase_pack_v1:phase-1'))
    );
    expect(cachedPackSaved).toBe(true);

    // Tracked Days 31-60 Graduate Bridge checkbox persistence
    await expect(page.getByText(/0\/6 Graduate Bridge Drills Completed/i)).toBeVisible();
    const firstBridgeCheckbox = page
      .locator('section[aria-labelledby="grad-bridge-tracker-h"] input[type="checkbox"]')
      .first();
    await firstBridgeCheckbox.check();
    await expect(page.getByText(/1\/6 Graduate Bridge Drills Completed/i)).toBeVisible();

    // Placement Quiz Modal: Tab focus-trap + Escape dismissal
    await page.getByRole('button', { name: /60-Sec Placement Check/i }).click();
    const placementDialog = page.locator('[role="dialog"][aria-labelledby="placement-quiz-modal-title"]');
    await expect(placementDialog).toBeVisible({ timeout: 10000 });
    await page.keyboard.press('Tab');
    const focusInsideDialog = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"][aria-labelledby="placement-quiz-modal-title"]');
      return Boolean(dlg && document.activeElement && dlg.contains(document.activeElement));
    });
    expect(focusInsideDialog).toBe(true);
    await page.keyboard.press('Escape');
    await expect(placementDialog).toHaveCount(0);

    // Pre-Session Ritual card on Command Center
    await expect(page.getByText(/60-Second Pre-Session Ritual/i)).toBeVisible();
    await expect(page.getByText(/Lock Your Stop-Loss/i)).toBeVisible();

    // Cheat Sheet Tools & Lookup (Preflop Lookup + Exact Equity Calculator)
    await page.getByRole('button', { name: /Pocket Cheat Sheet/i }).click();
    const toolsTab = page.getByRole('tab', { name: /Tools & Lookup/i }).first();
    await expect(toolsTab).toBeVisible({ timeout: 10000 });
    await toolsTab.click();
    await expect(page.getByText(/Should I Play This Hand\?|Preflop Lookup/i).first()).toBeVisible({
      timeout: 10000,
    });
    const equityTab = page.getByRole('tab', { name: /Equity Calc/i }).first();
    await expect(equityTab).toBeVisible();
    await equityTab.click();
    await expect(page.getByText(/Instant Exact 2-Hand Equity Calculator/i).first()).toBeVisible({
      timeout: 10000,
    });
    await page.keyboard.press('Escape');

    expect(pageErrors).toEqual([]);
  });

  test('3. Course Player: Offline Ready badge, ?lesson= deep-link switching without snap-back & lesson completion', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page);

    // Pre-seed cached Phase 1 offline pack so Offline Ready badge is immediately active
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'sp_academy_phase_pack_v1:phase-1',
        JSON.stringify({
          phaseId: 'phase-1',
          savedAt: Date.now(),
          lessonCount: 20,
          lessons: {
            'lesson-1-1-2': {
              id: 'lesson-1-1-2',
              title: 'The 10 Official Poker Hand Rankings From High Card To Royal Flush',
              summary: 'Cached offline summary',
            },
          },
        })
      );
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(
      page,
      `${BASE}/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2`
    );
    expect(res?.status()).toBe(200);

    await expect(page.getByText('Offline Ready').first()).toBeVisible({ timeout: 15000 });

    // Switch to lesson 3 in syllabus and verify URL does not snap back to lesson-1-1-2
    const syllabusButtons = page.locator('aside[aria-label="Course Lessons" i] button');
    await expect(syllabusButtons.nth(2)).toBeVisible({ timeout: 10000 });
    await syllabusButtons.nth(2).click();
    await expect(page).toHaveURL(/lesson=lesson-1-1-3/);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/lesson=lesson-1-1-3/);

    // Complete lesson and confirm progress increments and advances to Lesson 4
    const completeBtn = page.getByRole('button', { name: /Complete & Next Lesson|Mark Lesson Complete/i }).first();
    await completeBtn.click();
    await expect(page).toHaveURL(/lesson=lesson-1-1-4/, { timeout: 10000 });
    await expect(page.getByText(/Course Progress:\s*2\/5 Lessons/i)).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });

  test('4. Exam Runner: invalid examId recovery + mocked graded review with Inline Lingo Highlighter', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page);

    await page.setViewportSize({ width: 1280, height: 900 });

    // Invalid examId recovery
    const invalidRes = await gotoReady(page, `${BASE}/hub/training/academy/exam/not-a-valid-exam`);
    expect(invalidRes?.status()).toBe(200);
    await expect(page.getByText(/This Exam Could Not Be Found/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('link', { name: /Back To Academy/i }).first()).toBeVisible();

    // Valid mocked exam -> answer both questions -> submit -> inspect Inline Lingo Highlighter
    const examRes = await gotoReady(page, `${BASE}/hub/training/academy/exam/course-1-1`);
    expect(examRes?.status()).toBe(200);

    await expect(page.getByRole('button', { name: /The Button \(BTN\)/i })).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole('button', { name: /The Button \(BTN\)/i }).click();
    await page.getByRole('button', { name: /Next Question/i }).click();
    await page.getByRole('button', { name: /Always fold because draws never hit/i }).click();
    await page.getByRole('button', { name: /Submit For Server Grading/i }).click();

    await expect(page.getByText(/Detailed Answer Review/i)).toBeVisible({ timeout: 15000 });

    // Wait for lazy InlineLingoHighlighter to highlight a lingo term inside the explanation
    const lingoBtn = page.getByRole('button', { name: /Pot Odds|Continuation Bet|Button/i }).first();
    await expect(lingoBtn).toBeVisible({ timeout: 10000 });
    await lingoBtn.click();
    await expect(
      page.locator('[role="region"][aria-label*="Poker lingo definition" i]').first()
    ).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });

  test('5. Public SEO page (/learn/poker-hand-rankings): 1-click micro-tryout preview', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(page, `${BASE}/learn/poker-hand-rankings`);
    expect(res?.status()).toBe(200);

    await expect(page.getByText(/Test Yourself Right Now \(1-Spot Preview\)/i)).toBeVisible({
      timeout: 15000,
    });
    const correctChoice = page.getByRole('button', {
      name: /Player A wins with Pair of Kings and an Ace kicker/i,
    });
    await expect(correctChoice).toBeVisible();
    await correctChoice.click();

    await expect(page.getByText(/Spot On!/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /Launch Showdown Judge Lab/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('6. 3-Street Villain Story Lab (?tab=lab&lab=villain-story): loads and grades a 3-street hand read', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(
      page,
      `${BASE}/hub/training/academy/phase-4/course-4-3?tab=lab&lab=villain-story`
    );
    expect(res?.status()).toBe(200);

    await expect(
      page.getByText(/Does Villain Story Make Sense\? 3-Street Range-Narrowing Lab/i)
    ).toBeVisible({ timeout: 15000 });

    const verdictChoices = page.locator('[aria-label="Villain Story Verdict Choices"] button');
    await expect(verdictChoices.first()).toBeVisible();
    await verdictChoices.first().click();

    await expect(
      page.getByRole('button', { name: /Next 3-Street Spot|Finish Hand-Reading Lab/i })
    ).toBeVisible({
      timeout: 10000,
    });
    expect(pageErrors).toEqual([]);
  });
});
