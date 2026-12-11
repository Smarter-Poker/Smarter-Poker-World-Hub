import { test, expect, Page } from '@playwright/test';
import { FIRST_TABLE_SKILLS, firstTableLessonHref } from '../src/lib/academy/firstTablePath.mjs';
import { academyCourseOrder } from '../src/lib/academy/courseOrder.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { foundationPages } from '../src/content/academy/cardFoundations.mjs';
import { exerciseLesson } from '../scripts/ci/academy-mobile-lessons.mjs';
import { getAssessmentQuestions } from '../src/content/academy/questionBank.server.js';
import { gradeAssessment, sanitizeQuestionForClient } from '../src/lib/academy/academyEngine.server.js';
import { getTransferExample } from '../src/content/academy/transferExamples.js';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { advanceGuestCheckpoint } from './fixtures/academyGuestCheckpoint';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';
import { VOICE_BASE, VOICE_M4A } from './fixtures/academyVoice';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
test.setTimeout(60000);

test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
});

const matchingText = (text: string) => new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const MOCK_UID = '00000000-0000-4000-8000-00000000a001';
const mockTokenFor = (userId: string) => {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'e2e-hero@smarter.poker',
      exp: Math.floor(Date.now() / 1000) + 86400,
    })
  ).toString('base64url');
  return `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payload}.e2e_mock_signature`;
};

async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  return res;
}

const lessonReader = (page: Page) => page.locator('article[data-academy-reader]');
const lessonPages = (page: Page) => lessonReader(page).getByRole('navigation', { name: 'Lesson pages' });
const nextPage = (page: Page) => lessonPages(page).getByRole('button', { name: /^Next\b/ });
const previousPage = (page: Page) => lessonPages(page).getByRole('button', { name: /^Previous\b/ });
const screen = (page: Page, stage: 'teaching' | 'practice' | 'check') =>
  lessonReader(page).locator(`[data-reader-screen="${stage}"]`);
const checkChoices = (page: Page) => screen(page, 'check').locator('button[aria-pressed]');

async function openCourseMenu(page: Page) {
  await page.getByRole('button', { name: 'Course Menu', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Course Menu', exact: true });
  await expect(menu).toBeVisible();
  return menu;
}

async function openMenuSection(page: Page, name: string) {
  const menu = await openCourseMenu(page);
  const summary = menu.locator('summary').filter({ hasText: new RegExp('^' + name + '$', 'i') });
  await summary.click();
  return menu;
}

async function chooseOutlineLesson(page: Page, index: number) {
  const menu = await openMenuSection(page, 'Course Outline · 5 Lessons');
  await menu.getByRole('complementary', { name: 'Course lessons' }).getByRole('button').nth(index).click();
  await expect(menu).not.toBeVisible();
}

const clickNext = (page: Page) => nextPage(page).click();
const clickGuestNext = (page: Page) => advanceGuestCheckpoint(nextPage(page));

async function advanceLessonToPractice(page: Page, advance = clickNext) {
  await expect(screen(page, 'teaching')).toBeVisible();
  const topic = lessonReader(page).locator('[data-reader-screen]');
  while (await topic.getAttribute('data-reader-screen') === 'teaching') {
    const pageNumber = Number(await topic.getAttribute('data-reader-page'));
    await advance(page);
    await expect(topic).toHaveAttribute('data-reader-page', String(pageNumber + 1));
  }
  await expect(screen(page, 'practice')).toBeVisible();
}

async function advanceLessonToCheck(page: Page, advance = clickNext) {
  await advanceLessonToPractice(page, advance);
  const practice = screen(page, 'practice');
  const lessonId = new URL(page.url()).searchParams.get('lesson')!;
  const item = getTransferExample(lessonId);
  await practice.locator(`button[data-option-id="${item.answerIndex}"]`).click();
  await advance(page);
  await expect(screen(page, 'check')).toBeVisible();
}

function buildMockProgress(completedLessonIds: string[] = ['lesson-1-1-1'], userId = MOCK_UID) {
  const completedCount = completedLessonIds.length;
  return {
    success: true,
    userId,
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
      title: getLessonContent('lesson-1-1-2').headline,
    },
  };
}

async function installMockAuthAndAcademyRoutes(
  page: Page, userId = MOCK_UID, nextId = 'lesson-1-1-2', readerPages: Record<string, number> = {},
) {
  const token = mockTokenFor(userId);
  // Seed only contiguous, earned curriculum units. Labs, placement and test-outs never unlock lessons.
  const completedLessons = new Set<string>();
  const passed: Record<string, { passed: boolean }> = {};
  const order = () => academyCourseOrder([...completedLessons], passed);
  for (let unit = order().next; unit.id !== nextId; unit = order().next) {
    if (unit.kind === 'complete') throw Error('Unknown fixture frontier: ' + nextId);
    if (unit.kind === 'lesson') completedLessons.add(unit.id);
    else passed[unit.id] = { passed: true };
  }
  const snapshot = () => ({
    ...buildMockProgress([...completedLessons], userId), bestScoresByTarget: passed, readerPages,
  });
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
    { uid: userId, token, rows: themeRows }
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
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'e2e-hero@smarter.poker',
      user_metadata: { display_name: 'E2E Hero' },
    };
    const body = reqUrl.includes('/token')
      ? {
          access_token: token,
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
      body: JSON.stringify(snapshot()),
    });
  });

  await page.route('**/api/training/academy/lesson-complete*', async route => {
    const { lessonId, action, page: position, answerIndex } = route.request().postDataJSON();
    const next = order().next;
    const pages = buildLessonReaderPages(getLessonContent(lessonId));
    const frontier = completedLessons.has(lessonId) ? pages.length : readerPages[lessonId] || 1;
    const topic = pages[position - 1];
    if (!order().canReadLesson(lessonId) || !topic || position > frontier) {
      return route.fulfill({ status: 409, json: { success: false, code: 'ACADEMY_SEQUENCE_LOCKED', nextHref: next.href, readerPage: frontier } });
    }
    if (topic.question && answerIndex !== topic.question.answerIndex) {
      return route.fulfill({ status: 422, json: { success: false, code: 'ACADEMY_ANSWER_REQUIRED', readerPage: frontier } });
    }
    if (action === 'advance' && position < pages.length) {
      readerPages[lessonId] = Math.max(frontier, position + 1);
    } else if (position === pages.length && !action) {
      completedLessons.add(lessonId);
    } else {
      return route.fulfill({ status: 409, json: { success: false, code: 'ACADEMY_SEQUENCE_LOCKED', readerPage: frontier } });
    }
    await route.fulfill({ json: { ...snapshot(), lessonId, readerPage: readerPages[lessonId] || pages.length, shieldConsumed: false } });
  });

  await page.route('**/api/training/academy/lab-run*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        run: { id: 'academy-test-receipt', accuracy_pct: route.request().postDataJSON().accuracyPct },
        progress: snapshot(),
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
    const assessmentType = reqUrl.searchParams.get('type');
    if (assessmentType === 'course_testout' || (['course_quiz', 'phase_exam', 'capstone'].includes(assessmentType || '') && !passed[targetId] && order().next.id !== targetId)) {
      return route.fulfill({ status: 409, json: { success: false, code: 'ACADEMY_SEQUENCE_LOCKED', nextHref: order().next.href } });
    }
    if (assessmentType === 'placement') {
      const items = getAssessmentQuestions('placement', 'placement');
      return route.fulfill({ json: { success: true, targetId: 'placement', questions: items.map(sanitizeQuestionForClient) } });
    }
    const previous = order().previousUnit(targetId);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        targetId,
        previousHref: previous ? previous.href + (previous.kind === 'lesson' ? '&' : '?') + 'step=last' : null,
        passedBefore: Boolean(passed[targetId]),
        nextHref: passed[targetId] ? order().nextAfter(targetId).href : null,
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
    const data = route.request().postDataJSON();
    if (data.assessmentType === 'placement') {
      const questions = getAssessmentQuestions('placement', 'placement');
      const graded = gradeAssessment({ assessmentType: 'placement', targetId: 'placement', questions, submittedAnswers: data.answers });
      return route.fulfill({ json: { success: true, graded, progress: snapshot() } });
    }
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

    const start = page.getByRole('link', { name: 'Start My First Lesson' });
    await expect(start).toHaveAttribute('href', /course-1-1\?lesson=lesson-1-1-1$/);
    const nav = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
    await page.getByRole('link', { name: 'Try A Sample Hand', exact: true }).click();
    const hand = page.getByRole('region', { name: 'An Illustrated Hold’em Hand' });
    for (const [action, cards] of [['Deal The Flop', 3], ['Deal The Turn', 4], ['Deal The River', 5], ['Show Both Hands', 5], ['Deal Again', 0]] as const) {
      await hand.getByRole('button', { name: action }).click();
      await expect(hand.getByLabel(`${cards} shared cards`)).toBeVisible();
    }
    await nav.getByRole('link', { name: 'Chapters', exact: true }).click();
    await page.getByRole('button', { name: 'Chapter 2 Table Rules' }).click();
    await expect(page.locator('#academy-chapter h3')).toHaveText('Table Rules');
    await expect(page.locator('#academy-chapter')).toContainText(/Preview this chapter/i);
    await nav.getByRole('link', { name: 'Practice', exact: true }).click();
    const practice = page.getByRole('region', { name: 'Test Your Poker Instinct' });
    await practice.getByRole('button', { name: 'Call 15' }).click();
    await expect(practice.getByRole('status')).toContainText(/dealer returns 85 chips/i);
    await practice.getByRole('button', { name: 'Try The Other Question' }).click();
    await practice.getByRole('button', { name: 'My King Wins' }).click();
    await expect(practice.getByRole('status')).toContainText(/tie-breaking card is called a kicker/i);
    await expect(page.getByText('Interactive Lab Arcade')).toBeVisible();
    await expect(page.getByText(/Daily Academy Hand #\d+/i)).toBeVisible();

    await nav.getByRole('link', { name: 'My Study', exact: true }).click();
    await page.getByText('Review & Warm Up', { exact: true }).click();
    await expect(page.getByText('Live Table Readiness')).toBeVisible();
    await page.getByText('Glossary & Study Tools', { exact: true }).click();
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
      ['/hub/poker-academy', /Meet The Cards/i],
      ['/hub/training/academy/phase-1/course-1-1', /^Meet The Cards$/i],
      ['/hub/training/academy/felt-lab', /^Your Turn$/i],
    ] as const) {
      const res = await gotoReady(page, `${BASE}${route}`);
      expect(res?.status()).toBe(200);
      await expect(page.getByText(readyText).first()).toBeVisible({ timeout: 15000 });
      if (route.endsWith('course-1-1')) await expect(page.getByRole('button', { name: 'Course Menu' })).toBeVisible();
      else await expect(page.locator('.sp-header-frame'), route).toHaveCount(1);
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

  test('opening a lesson paints one topic and one usable pager before the course tools open', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await gotoReady(page, BASE + '/hub/poker-academy');
    const start = page.getByRole('link', { name: 'Start My First Lesson', exact: true });
    const href = await start.getAttribute('href');
    expect(href).toBe('/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1');
    const html = await (await page.request.get(BASE + href)).text();
    const initial = await page.evaluate(markup => {
      const doc = new DOMParser().parseFromString(markup, 'text/html');
      const article = doc.querySelector('article[data-academy-reader]');
      return {
        topics: [...(article?.querySelectorAll('[data-reader-screen]') || [])].map(item => item.getAttribute('data-reader-screen')),
        heading: article?.querySelector('h1')?.textContent,
        pages: [...(article?.querySelectorAll('nav[aria-label="Lesson pages"] button') || [])].map(b => b.textContent?.trim()),
        openMenu: Boolean(doc.querySelector('#academy-reader-menu[open]')),
        references: [...doc.querySelectorAll('[data-course-seo-geo-aeo]')].map(ref => ref.closest('dialog')?.id),
      };
    }, html);
    expect(initial).toEqual({
      topics: ['teaching'], heading: 'Meet The Cards', pages: ['Previous', 'Next'],
      openMenu: false, references: ['academy-reader-menu'],
    });
    await page.clock.install();
    await start.click();
    const reader = lessonReader(page);
    const title = reader.getByRole('heading', { level: 1 });
    const nav = lessonPages(page);
    await expect(title).toHaveText('Meet The Cards');
    await expect(reader.locator('[data-reader-screen]')).toHaveCount(1);
    await expect(reader.getByRole('navigation')).toHaveCount(1);
    await expect(nav.getByRole('button')).toHaveText(['Previous', 'Next']);
    await expect(previousPage(page)).toBeDisabled();
    await expect(nextPage(page)).toBeInViewport();
    await expect(screen(page, 'teaching')).toContainText(/number or letter is its rank/i);
    await expect(screen(page, 'teaching').locator('[data-foundation]').getByRole('img', { name: 'queen of spades' })).toBeInViewport();
    await expect(page.getByRole('navigation', { name: 'Poker Academy', exact: true })).toBeHidden();
    await expect(page.getByRole('region', { name: 'How to begin this lesson' })).toBeHidden();
    await expect(page.getByRole('group', { name: 'Lesson steps' })).toBeHidden();
    await expect(page.getByRole('complementary', { name: 'Course lessons' })).toBeHidden();
    await expect(page.getByText(/^Course Progress:/i)).toBeHidden();
    await expect(page.getByText('Reading & Audio Settings', { exact: true })).toBeHidden();
    await page.clock.fastForward(1500);
    await expect(page.getByRole('dialog', { name: 'Tutorial Offer For Training Games' })).toHaveCount(0);
    await expect(page.locator('[data-course-seo-geo-aeo]')).toBeHidden();
    const menu = await openCourseMenu(page);
    await menu.locator('[data-course-seo-geo-aeo] > summary').click();
    await expect(menu.locator('#course-aeo-summary')).toBeVisible();
    await menu.getByRole('button', { name: 'Close Course Menu' }).click();

    await clickGuestNext(page);
    await expect(title).toHaveText('Reading Card Ranks', { ignoreCase: true });
    await expect(screen(page, 'teaching').getByRole('figure', { name: 'Illustrated card example' }).getByRole('img')).toHaveCount(13);
    await expect(page).toHaveURL(/[?&]step=2(?:&|$)/);
    await page.reload();
    await expect(title).toHaveText('Reading Card Ranks', { ignoreCase: true });
    await previousPage(page).click();
    await expect(title).toHaveText('Meet The Cards');
    await expect(previousPage(page)).toBeDisabled();
    await clickGuestNext(page);
    await clickGuestNext(page);
    await expect(title).toHaveText('The Four Suits', { ignoreCase: true });
    await expect(screen(page, 'teaching').locator('[data-foundation]').getByRole('img', { name: /^queen of /i })).toHaveCount(4);
    await previousPage(page).click();
    await expect(title).toHaveText('Reading Card Ranks', { ignoreCase: true });
  });

  test('the pager crosses a lesson boundary both ways and a backward visit never grants credit', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-1');
    const completed: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/training/academy/lesson-complete' && !request.postDataJSON().action) {
        completed.push(request.postDataJSON().lessonId);
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    const first = BASE + '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1';
    const second = BASE + '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2';
    await gotoReady(page, first + '&step=last');
    await expect(page).toHaveURL(first);
    await expect(screen(page, 'teaching').getByRole('heading', { level: 1 })).toHaveText(/meet the cards/i);
    await advanceLessonToCheck(page);
    expect(completed).toEqual([]);
    await checkChoices(page).nth(getLessonContent('lesson-1-1-1').quickCheck.answerIndex).click();
    await nextPage(page).click();
    await expect(page).toHaveURL(second);
    await previousPage(page).click();
    await expect(screen(page, 'check')).toBeVisible();
    await previousPage(page).click();
    await expect(screen(page, 'practice')).toBeVisible();
    await nextPage(page).click();
    await page.reload();
    await expect(nextPage(page)).toBeEnabled();
    await nextPage(page).click();
    await expect(page).toHaveURL(second);
    expect(completed).toEqual(['lesson-1-1-1']);
  });

  test('Course 1.1 teaches one idea at a time and keeps the large reference optional', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    const res = await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-1`);
    expect(res?.status()).toBe(200);

    const hasLearningResource = await page.evaluate(() => {
      const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
      return scripts.some((s) => (s.textContent || '').includes('LearningResource'));
    });
    expect(hasLearningResource).toBe(true);
    await expect(previousPage(page)).toBeDisabled();
    await expect(screen(page, 'teaching').getByRole('heading', { name: 'Meet The Cards', level: 1 })).toBeVisible();
    const teaching = screen(page, 'teaching');
    // Lesson 1 is the deck, the deal, the best five of seven and a one-page
    // preview of the hand ladder. Every hand ranking is taught in course 1.2.
    expect(foundationPages.map(topic => topic.id)).toEqual([
      'read-card', 'ranks', 'suits', 'deal', 'best-five', 'hand-ladder',
    ]);
    let activityCardsSeen = 0;
    for (const [index, topic] of foundationPages.entries()) {
      await expect(teaching).toHaveAttribute('data-reader-page', String(index + 1));
      await expect(teaching.getByRole('heading', { level: 1 })).toHaveText(matchingText(topic.title));
      const illustration = teaching.locator(`[data-foundation="${topic.id}"]`);
      await expect(illustration.getByRole('img')).toHaveCount(topic.examples.flatMap(example => example.cards).length);
      // The page activity under the illustration legitimately has pressed
      // buttons; the illustration itself stays a picture, not a control.
      await expect(illustration.locator('button[aria-pressed]')).toHaveCount(0);
      await expect(teaching.locator('[data-academy-activity]')).toHaveCount(1);
      // Every card in the page activity is drawn at a real size on a phone.
      // A reader rule once made the card wrapper a size container with no
      // width, so the activity showed a dot and Tap The Card could not be played.
      for (const card of await teaching.locator('[data-academy-activity] [role="img"][data-suit]').all()) {
        const box = await card.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(30);
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
        activityCardsSeen += 1;
      }
      const demo = teaching.getByRole('button', { name: 'Watch The Demonstration' });
      await demo.click();
      const video = teaching.locator('video');
      // A re-made card clip carries a cache revision (?v=..., videoEdition.mjs).
      await expect(video).toHaveAttribute('src', new RegExp('^/academy/foundations/' + topic.videoId + '\\.mp4(?:\\?v=\\d+)?$'));
      await expect(video.locator('track[kind="captions"][srclang="en"]')).toHaveAttribute('src', new RegExp('^/academy/foundations/' + topic.videoId + '\\.vtt(?:\\?v=\\d+)?$'));
      if (index === 0) {
        await expect(illustration.getByRole('img', { name: 'queen of spades' })).toBeVisible();
        await expect(illustration.locator('dd')).toHaveText([/Q = queen/i, /♠ = spades/i]);
        await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.readyState)).toBeGreaterThanOrEqual(1);
      }
      await nextPage(page).click();
    }
    // Lesson 1.1.1 asks about cards on every page: read a suit, then tap a card.
    expect(activityCardsSeen).toBeGreaterThan(0);
    const transfer = screen(page, 'practice');
    await expect(transfer).toContainText(/which two cards make the pair/i);
    await transfer.getByRole('button', { name: /^the two clubs$/i }).click();
    await expect(transfer.getByRole('status')).toContainText(/two fives make a pair/i);
    await transfer.getByRole('button', { name: /^the two queens$/i }).click();
    await expect(transfer.getByRole('status')).toContainText(/both queens carry the letter Q/i);
    await nextPage(page).click();
    await expect(screen(page, 'check')).toContainText(/which cards make your hand/i);
    await expect(screen(page, 'check').getByRole('button', { name: /the best five of all seven cards/i })).toBeVisible();
    const menu = await openMenuSection(page, 'Practice Tools');
    const practice = menu.getByRole('region', { name: 'Practice: Read A Card And Find A Pair' });
    await expect(practice).toBeVisible();
    await practice.getByRole('button', { name: 'Its Suit', exact: true }).click();
    await expect(practice.getByRole('status')).toContainText(/look at the letter and the shape separately/i);
    await expect(practice.getByRole('button', { name: 'Next Example' })).toHaveCount(0);
    await practice.getByRole('button', { name: 'Its Rank', exact: true }).click();
    await expect(practice.getByRole('status')).toContainText(/A is the rank/i);
    await practice.getByRole('button', { name: 'Next Example' }).click();
    await expect(practice).toContainText('Example 2 Of 3');
    await practice.getByRole('button', { name: 'Hearts', exact: true }).click();
    await practice.getByRole('button', { name: 'Next Example' }).click();
    await expect(practice).toContainText('Example 3 Of 3');
    await practice.getByRole('button', { name: /^the two fours$/i }).click();
    await expect(practice).toContainText('Practice Complete');
    expect(pageErrors).toEqual([]);
  });

  test('Page voice: Listen plays the recorded page, the next page continues, and a page without a file falls back to speech', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.addInitScript(() => {
      // Record the speech fallback instead of using a speaker.
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
        speaking: false,
        cancel() {},
        speak(utterance: SpeechSynthesisUtterance) { sessionStorage.setItem('test-voice-fallback', utterance.text); },
      } });
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    const hashes = ['a1'.repeat(32), 'b2'.repeat(32)];
    const file = (hash: string) => VOICE_BASE + '/en/' + hash + '.m4a';
    await page.route('**/academy/voice/phase-1.json', (route) => route.fulfill({ json: {
      group: 'phase-1', base: VOICE_BASE,
      lessons: { [authoredKeyFor('lesson-1-1-1') as string]: { 0: { en: hashes[0] }, 1: { en: hashes[1] } } },
    } }));
    const audioRequests: string[] = [];
    await page.route(VOICE_BASE + '/**', (route) => {
      audioRequests.push(route.request().url());
      return route.fulfill({ status: 200, body: VOICE_M4A, headers: {
        'content-type': 'audio/mp4', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=31536000, immutable',
      } });
    });

    const res = await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1`);
    expect(res?.status()).toBe(200);
    const voice = lessonReader(page).locator('[data-academy-voice]');
    const audio = voice.locator('audio');
    const listen = voice.getByRole('button', { name: 'Listen', exact: true });
    await expect(listen).toHaveAttribute('aria-pressed', 'false');
    await expect(voice.getByRole('button', { name: 'Auto-Read', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(voice.getByRole('button', { name: 'Voice Speed 1x' })).toBeVisible();
    // Nothing plays with sound before the learner's first gesture. The only
    // voice request is the quiet prefetch of the NEXT page (one page ahead),
    // which never sets a source on the page's audio element.
    await expect.poll(() => audioRequests).toContain(file(hashes[1]));
    expect(audioRequests.filter((url) => url !== file(hashes[1]))).toEqual([]);
    expect(await audio.getAttribute('src')).toBeNull();
    for (const button of await voice.getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect((box?.x || 0) + (box?.width || 0)).toBeLessThanOrEqual(375);
    }

    await listen.click();
    await expect(voice).toHaveAttribute('data-voice-status', 'playing');
    await expect(voice.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime > 0)).toBe(true);
    expect(audioRequests).toContain(file(hashes[0]));
    expect(await audio.getAttribute('src')).toBe(file(hashes[0]));

    // Turning the page stops this page's voice and auto-read continues on the next.
    await nextPage(page).click();
    await expect(screen(page, 'teaching')).toHaveAttribute('data-reader-page', '2');
    await expect.poll(() => audio.getAttribute('src')).toBe(file(hashes[1]));
    await expect(voice).toHaveAttribute('data-voice-status', 'playing');
    await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime > 0)).toBe(true);
    expect(audioRequests).toContain(file(hashes[1]));

    // Pause stops it; the page keeps its position.
    await voice.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(voice).toHaveAttribute('data-voice-status', 'paused');
    expect(await audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
    await listen.click();
    await expect(voice).toHaveAttribute('data-voice-status', 'playing');

    // Page 3 has no recording: the browser's speech reads it instead.
    await nextPage(page).click();
    await expect(screen(page, 'teaching')).toHaveAttribute('data-reader-page', '3');
    await expect.poll(() => page.evaluate(() => (sessionStorage.getItem('test-voice-fallback') || '').toLowerCase()))
      .toContain(foundationPages[2].title.toLowerCase());
    expect(await audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('Read-along highlights the sentence the recorded voice is saying and clears on pause and page turn', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    // A controllable media clock: the read-along reads currentTime and
    // duration from the page's <audio> element, so the test sets them.
    await page.addInitScript(() => {
      const clock = { time: 0, duration: 30, playing: new WeakSet<HTMLMediaElement>() };
      (window as unknown as { __voiceClock: typeof clock }).__voiceClock = clock;
      Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get(this: HTMLMediaElement) { return !clock.playing.has(this); } });
      Object.defineProperty(HTMLMediaElement.prototype, 'ended', { configurable: true, get() { return false; } });
      Object.defineProperty(HTMLMediaElement.prototype, 'duration', { configurable: true, get() { return clock.duration; } });
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get() { return clock.time; }, set(value: number) { clock.time = value; } });
      HTMLMediaElement.prototype.load = function load() {};
      HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
        clock.playing.add(this);
        this.dispatchEvent(new Event('playing'));
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function pause(this: HTMLMediaElement) {
        clock.playing.delete(this);
        this.dispatchEvent(new Event('pause'));
      };
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    await page.route(VOICE_BASE + '/**', (route) => route.fulfill({ status: 200, body: VOICE_M4A, headers: {
      'content-type': 'audio/mp4', 'access-control-allow-origin': '*',
    } }));
    // The real manifest: the read-along runs only for the recording made from this page's text.
    await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1&step=2`);
    const reader = lessonReader(page);
    await expect(screen(page, 'teaching')).toHaveAttribute('data-reader-page', '2');
    const voice = reader.locator('[data-academy-voice]');
    const highlighted = () => page.evaluate(() => {
      const marked = document.querySelector('[data-read-along]');
      const range = (CSS as unknown as { highlights?: Map<string, Set<Range>> }).highlights?.get('academy-read-along');
      const text = range ? [...range][0]?.toString() : '';
      return { field: marked?.getAttribute('data-narration') || null, text: text || '' };
    });
    await voice.getByRole('button', { name: 'Listen', exact: true }).click();
    await expect(voice).toHaveAttribute('data-voice-status', 'playing');
    // The start of the file: the page title.
    await expect.poll(highlighted).toEqual({ field: 'title', text: 'Reading Card Ranks' });
    // Later in the file: a sentence of the copy, never the whole paragraph.
    await page.evaluate(() => { (window as unknown as { __voiceClock: { time: number } }).__voiceClock.time = 7; });
    await expect.poll(async () => (await highlighted()).field).toBe('copy');
    const sentence = (await highlighted()).text;
    const copyText = await reader.locator('[data-narration="copy"]').innerText();
    expect(copyText).toContain(sentence);
    expect(sentence.length).toBeGreaterThan(10);
    expect(sentence.length).toBeLessThan(copyText.length);
    // Pause clears it; the page turn clears it.
    await voice.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect.poll(highlighted).toEqual({ field: null, text: '' });
    await voice.getByRole('button', { name: 'Listen', exact: true }).click();
    await expect.poll(async () => (await highlighted()).field).toBe('copy');
    await nextPage(page).click();
    await expect(screen(page, 'teaching')).toHaveAttribute('data-reader-page', '3');
    await page.evaluate(() => { (window as unknown as { __voiceClock: { time: number } }).__voiceClock.time = 0; });
    await expect.poll(async () => (await highlighted()).field).not.toBe('copy');
    expect(pageErrors).toEqual([]);
  });

  test('Text Size in the header settings enlarges lesson text without widening a phone page', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    const course = `${BASE}/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1`;
    const reader = lessonReader(page);
    const copySize = () => reader.locator('[data-narration="copy"]').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    await gotoReady(page, course + '&step=2');
    await expect(screen(page, 'teaching')).toHaveAttribute('data-reader-page', '2');
    let previous = await copySize();
    for (const [value, label] of [['lg', 'Large'], ['xl', 'Extra Large']] as const) {
      // The reader is full screen; the global header (and its Academy
      // settings) shows on the course's other tabs.
      await gotoReady(page, course + '&tab=lab');
      await page.getByRole('button', { name: /^Open .*Command Menu$/i }).first().click();
      const group = page.locator('[data-academy-setting="sp-academy-text-size"]');
      await expect(group).toBeVisible();
      await group.getByRole('button', { name: label, exact: true }).click();
      await expect(group.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await gotoReady(page, course + '&step=2');
      await expect(reader).toHaveAttribute('data-text-size', value);
      await expect.poll(copySize).toBeGreaterThan(previous);
      previous = await copySize();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    }
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sp_academy_prefs_v1') || '{}').fontSize)).toBe('xl');
  });

  test('a brand-new signup lands on the Academy with Lesson 1 first and a way to skip', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-1');
    await gotoReady(page, `${BASE}/hub/training/academy?welcome=signup`);
    const skip = page.getByRole('link', { name: 'Skip To The World Hub', exact: true });
    await expect(skip).toBeVisible({ timeout: 30000 });
    await expect(skip).toHaveAttribute('href', '/hub');
    await expect(page.getByRole('link', { name: /Start My First Lesson/i }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    if (process.env.ACADEMY_SHOTS) await page.screenshot({ path: process.env.ACADEMY_SHOTS + '/signup-welcome.png' });
  });

  test('Ask About This Page explains the page in a sheet and returns focus when closed', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    const course = `${BASE}/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1`;
    await gotoReady(page, course + '&step=1');
    await expect(screen(page, 'teaching')).toHaveAttribute('data-reader-page', '1');
    const ask = page.getByRole('button', { name: 'Ask About This Page', exact: true });
    await expect(ask).toBeVisible();
    if (process.env.ACADEMY_SHOTS) await page.screenshot({ path: process.env.ACADEMY_SHOTS + '/ask-01-button.png' });
    const tutorRequest = page.waitForRequest((request) => request.url().endsWith('/api/training/academy/tutor') && request.method() === 'POST');
    await ask.click();
    const sheet = page.getByRole('dialog', { name: /Asking About:/ });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Explain this page like I am brand new' }).first().click();
    const sent = (await tutorRequest).postDataJSON();
    expect(sent).toMatchObject({ lessonId: 'lesson-1-1-1', pageIndex: 0 });
    await expect(sheet.getByText(/This Page In Plain Words/)).toBeVisible({ timeout: 45000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    if (process.env.ACADEMY_SHOTS) await page.screenshot({ path: process.env.ACADEMY_SHOTS + '/ask-02-sheet.png' });
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(ask).toBeFocused();
  });

  test('Ask About This Page arrives without moving the page at 320, 375 and 390 with every Text Size', async ({ browser }) => {
    for (const width of [320, 375, 390]) for (const fontSize of ['sm', 'md', 'lg', 'xl']) {
      const context = await browser.newContext({ viewport: { width, height: 812 } });
      const page = await context.newPage();
      await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
      // Records where the page text starts while the reserved slot is showing,
      // before the Ask button's script arrives.
      await page.addInitScript((size) => {
        try { localStorage.setItem('sp_academy_prefs_v1', JSON.stringify({ fontSize: size })); } catch { /* storage blocked */ }
        const w = window as any;
        const record = () => {
          const slot = document.querySelector('[data-ask-slot]');
          const screen = document.querySelector('section[data-reader-screen]');
          if (slot && screen && !w.__askSlot) w.__askSlot = { top: screen.getBoundingClientRect().top + scrollY, height: slot.getBoundingClientRect().height };
        };
        new MutationObserver(record).observe(document, { childList: true, subtree: true });
      }, fontSize);
      await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1&step=1`);
      const ask = page.getByRole('button', { name: 'Ask About This Page', exact: true });
      await expect(ask).toBeVisible();
      const slot = await page.evaluate(() => (window as any).__askSlot);
      expect(slot, `${width}px ${fontSize}: the slot was rendered first`).toBeTruthy();
      const now = await page.evaluate(() => ({
        top: document.querySelector('section[data-reader-screen]')!.getBoundingClientRect().top + scrollY,
        height: document.querySelector('[data-ask-about-page]')!.parentElement!.getBoundingClientRect().height,
      }));
      expect(now.height, `${width}px ${fontSize}: row height`).toBeCloseTo(slot.height, 1);
      expect(now.top, `${width}px ${fontSize}: the page text did not move`).toBeCloseTo(slot.top, 1);
      await context.close();
    }
  });

  test('a Course 1 graduate sees Take Your First Seat first, linked to the Club Arena first twenty hands', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-1');
    // Registered after the fixture, so it answers first: the same learner, graduated.
    await page.route('**/api/training/academy/progress*', async (route) => {
      const progress = buildMockProgress([], MOCK_UID) as any;
      progress.enrollment = { ...(progress.enrollment || {}), graduatedAt: '2026-12-01T12:00:00Z' };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(progress) });
    });
    await gotoReady(page, `${BASE}/hub/training/academy`);
    const card = page.locator('[data-academy-first-seat]');
    await expect(card.getByRole('heading', { name: 'Take Your First Seat' })).toBeVisible({ timeout: 30000 });
    const seat = card.getByRole('link', { name: 'Take My Seat', exact: true });
    await expect(seat).toHaveAttribute('href', /^\/hub\/club-arena\/clubs\/kings-club\?academy=first20&track=/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    if (process.env.ACADEMY_SHOTS) await page.screenshot({ path: process.env.ACADEMY_SHOTS + '/first-seat.png' });
  });

  test('Felt Lab teaches a first hand, deals only visible cards and preserves all practice levels', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page, `${BASE}/hub/training/academy/felt-lab`);

    const table = page.locator('[data-arena-table="true"]');
    await expect(table).toBeVisible();
    await expect(table.locator('[data-arena-seat]')).toHaveCount(6);
    await expect(table.locator('[data-arena-hero-cards] [data-arena-card]')).toHaveCount(2);
    await expect(table.locator('[data-arena-board] [data-arena-card]')).toHaveCount(0);
    const actions = await page.locator('.sp-fl-actions-row button').evaluateAll(buttons =>
      buttons.map(button => {
        const rect = button.getBoundingClientRect();
        return { y: rect.y, height: rect.height, width: rect.width };
      }));
    expect(actions).toHaveLength(3);
    expect(actions.every(action => Math.abs(action.y - actions[0].y) <= 1 && action.height >= 44 && action.width >= 44)).toBeTruthy();
    await table.locator('[data-arena-wordmark]').evaluate(async node => (node as HTMLImageElement).decode());
    await page.getByRole('button', { name: /^Raise To/ }).click();
    await expect(table.locator('[data-arena-board] [data-arena-card]')).toHaveCount(3);
    // Compare the stable slot measured inside the felt, independent of card deal motion and page scroll.
    const boardLeft = () => table.locator('[data-arena-board]').evaluate(node => {
      const lane = node as HTMLElement;
      return lane.offsetLeft - lane.offsetWidth / 2 + (lane.firstElementChild as HTMLElement).offsetLeft;
    });
    const flopLeft = await boardLeft();
    await expect(page.getByText('Coach Feedback', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Check/ }).click();
    await expect(table.locator('[data-arena-board] [data-arena-card]')).toHaveCount(4);
    await page.getByRole('button', { name: /^Check/ }).click();
    await expect(table.locator('[data-arena-board] [data-arena-card]')).toHaveCount(5);
    const riverLeft = await boardLeft();
    expect(Math.abs(riverLeft - flopLeft)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: /^Check/ }).click();
    await expect(page.getByRole('heading', { name: 'Hand Result' })).toBeVisible();
    await expect(page.getByText('Replay This Hand', { exact: true })).toBeVisible();
    await page.getByText('Table Settings And Practice Levels', { exact: true }).click();
    await expect(page.getByText(/Keys:\s*F(?:\/1)?\s+Fold/i)).toBeVisible();
    await page.getByText('Seats And Opponents', { exact: true }).click();
    await expect(page.getByText('Scout Opponent', { exact: true })).toBeVisible();
    await page.getByText('Practice Progress And Reference', { exact: true }).click();
    await expect(page.getByText('Tier 5', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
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
    await expect(page.getByRole('heading', { name: 'Your Turn' })).toBeVisible({ timeout: 15000 });
    await page.getByText('Table Settings And Practice Levels', { exact: true }).click();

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

    await page.getByRole('button', { name: /Toggle Table Look Theme Picker/i }).click();
    await expect(page.getByText(/Synced 1:1 With Club Arena/i)).toBeVisible();
    await page.getByRole('button', { name: /Close Table Look Picker/i }).click();
    await page.getByRole('tab', { name: /Orbit Mode/ }).click();
    await expect(page.getByRole('region', { name: '6-Max Rotating Orbit Tracker' })).toBeVisible();
    await page.getByRole('tab', { name: /Endless Arena/ }).click();
    await expect(page.getByText(/Procedural Hand #1/)).toBeVisible();
    await page.getByRole('button', { name: /^Fold/ }).click();
    await expect(page.getByRole('heading', { name: 'Hand Result' })).toBeVisible();
    await expect(page.locator('[data-arena-board] [data-arena-card]')).toHaveCount(0);
    await page.getByRole('button', { name: /Street.by.Street.*Replay/i }).click();
    await expect(page.getByRole('region', { name: 'Street-By-Street Hand Replay' }).getByText(/Coach Note/i)).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Felt Lab confirms an endless save only after receiving the stored run', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page);
    await page.setViewportSize({width: 320, height: 740});
    let writes = 0;
    await page.route('**/api/training/academy/lab-run*', async route => {
      const payload = route.request().postDataJSON();
      expect(payload.mode).toBe('endless_tier6');
      expect(payload.metadata.completed).toBe(false);
      expect(payload.totalCount).toBe(1);
      writes++;
      await route.fulfill({json: writes === 1 ? {success: true} : {success: true, run: {id: 'saved-run'}}});
    });
    await gotoReady(page, `${BASE}/hub/training/academy/felt-lab?tier=6`);
    await page.getByRole('button', {name: /^Fold/}).click();
    await expect(page.getByRole('heading', {name: 'Hand Result'})).toBeVisible();
    await page.getByText('Table Settings And Practice Levels', {exact: true}).click();
    const save = page.getByRole('button', {name: 'Save Endless Session'});
    await save.click();
    await expect(page.getByText('We Could Not Confirm Your Practice Results Were Saved.')).toBeVisible();
    await save.click();
    await expect(page.getByRole('button', {name: /Saved Endless Session/})).toBeDisabled();
    expect(writes).toBe(2);
  });

  test('First-hand walkthrough and position drills use selectable Poker Arena seats', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-1?tab=lab`);
    const flow = page.getByRole('region', { name: 'Table Flow and Chip Stack Lab' });
    await expect(flow.locator('[data-arena-seat]')).toHaveCount(6);
    await flow.getByRole('button', { name: 'Deal Hole Cards' }).click();
    await expect(flow.locator('[data-arena-hero-cards] [data-arena-card]')).toHaveCount(2);
    const pot = await flow.locator('[data-arena-pot]').boundingBox();
    const bet = await flow.locator('[data-arena-seat-bet="villain_3"]').boundingBox();
    const bettingSeat = await flow.locator('[data-arena-seat="villain-4"]').boundingBox();
    expect(pot && bet && pot.y >= bet.y + bet.height).toBeTruthy();
    expect(bettingSeat && bet && bettingSeat.x >= bet.x + bet.width).toBeTruthy();
    await flow.getByRole('button', { name: /^Call 6 chips$/i }).click();
    await expect(flow.locator('[data-arena-board] [data-arena-card]')).toHaveCount(3);
    await flow.getByRole('button', { name: 'Show Big Blinds' }).click();
    await expect(flow.locator('[data-arena-pot]')).toContainText('7.5 BB');
    await flow.getByRole('button', { name: 'Restart Hand' }).click();
    await expect(flow.locator('[data-arena-board] [data-arena-card]')).toHaveCount(0);

    await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-4?tab=lab`);
    const radar = page.getByRole('region', { name: 'Rotating Dealer Button Position Radar' });
    await expect(radar.locator('[data-arena-seat]')).toHaveCount(6);
    await radar.getByRole('button', { name: 'Seat 4', exact: true }).click();
    await expect(radar.locator('.pr-seat-btn.correct')).toHaveAccessibleName('Seat 4');
    await radar.getByRole('button', { name: '9-Max Full Ring' }).click();
    await expect(radar.locator('[data-arena-seat]')).toHaveCount(9);
    await radar.getByRole('button', { name: 'Seat 9', exact: true }).click();
    await expect(radar.getByRole('button', { name: 'Seat 9', exact: true })).toBeDisabled();
    await expect(radar.locator('[data-arena-pot]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
  });

  test('2. Command Center signed-in view: 3-Min Warmup, Save Chapter Offline, Placement Modal focus-trap & Cheat Sheet Equity Calculator', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    const res = await gotoReady(page, `${BASE}/hub/training/academy`);
    expect(res?.status()).toBe(200);
    const nav = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
    await nav.getByRole('link', { name: 'My Study', exact: true }).click();
    await page.getByText('Review & Warm Up', { exact: true }).click();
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

    // This project deliberately blocks service workers. Never claim the pack is usable.
    await nav.getByRole('link', { name: 'Chapters', exact: true }).click();
    await page.getByRole('button', { name: /Save Chapter 1 Offline/i }).click();
    await expect(page.getByText(/Offline Reader Is Not Available On This Device Yet/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Offline Ready/i })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('sp_academy_phase_pack_v1:phase-1'))).toBeNull();

    await nav.getByRole('link', { name: 'My Study', exact: true }).click();
    await page.getByText('Review & Warm Up', { exact: true }).click();
    await page.getByText('Graduation & Next Steps', { exact: true }).click();
    // Tracked Days 31-60 Graduate Bridge checkbox persistence
    await expect(page.getByText(/0\/6 Graduate Bridge Drills Completed/i)).toBeVisible();
    const firstBridgeCheckbox = page
      .locator('section[aria-labelledby="grad-bridge-tracker-h"] input[type="checkbox"]')
      .first();
    await firstBridgeCheckbox.check();
    await expect(page.getByText(/1\/6 Graduate Bridge Drills Completed/i)).toBeVisible();

    // Placement Quiz Modal: Tab focus-trap + Escape dismissal
    await page.getByRole('button', { name: /Study Diagnostic/i }).click();
    const placementDialog = page.locator('[role="dialog"][aria-labelledby="placement-quiz-modal-title"]');
    await expect(placementDialog).toBeVisible({ timeout: 10000 });
    await page.keyboard.press('Tab');
    const focusInsideDialog = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"][aria-labelledby="placement-quiz-modal-title"]');
      return Boolean(dlg && document.activeElement && dlg.contains(document.activeElement));
    });
    expect(focusInsideDialog).toBe(true);
    const diagnostic = getAssessmentQuestions('placement', 'placement');
    const answer = placementDialog.getByRole('button', { name: matchingText(diagnostic[0].options[0].label) });
    await answer.click();
    await expect(answer).toHaveAttribute('aria-pressed', 'true');
    const diagnosticPages = placementDialog.getByRole('navigation', { name: 'Diagnostic Questions' });
    await diagnosticPages.getByRole('button', { name: 'Next' }).click();
    await expect(placementDialog.getByText(matchingText(diagnostic[1].prompt))).toBeVisible();
    await expect(diagnosticPages.getByRole('button', { name: 'Next' })).toBeDisabled();
    await diagnosticPages.getByRole('button', { name: 'Previous' }).click();
    await expect(answer).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(placementDialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Study Diagnostic/i })).toBeFocused();

    // Pre-Session Ritual card on Command Center
    await expect(page.getByText(/60-Second Pre-Session Ritual/i)).toBeVisible();
    await expect(page.getByText(/Lock Your Stop-Loss/i)).toBeVisible();

    await page.getByText('Glossary & Study Tools', { exact: true }).click();
    const glossaryTrigger = page.getByRole('button', { name: 'Poker Glossary' });
    await glossaryTrigger.click();
    const glossary = page.getByRole('dialog', { name: 'Poker Glossary' });
    await glossary.getByRole('searchbox').fill('flop');
    await expect(glossary.getByText('Flop', { exact: true }).first()).toBeVisible();
    for (const [term, notation] of [['suited', '"s" Like AKs'], ['offsuit', '"o" Like AKo']]) {
      await glossary.getByRole('searchbox').fill(term);
      await expect(glossary.locator('p').filter({ hasText: /written with a lowercase/i }).first())
        .toContainText(notation, { useInnerText: true });
    }
    await glossary.getByRole('button', { name: 'Close Poker Glossary' }).click();
    await expect(glossaryTrigger).toBeFocused();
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
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Showdown' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(equityTab).toBeFocused();
    await expect(page.getByText(/Instant Exact 2-Hand Equity Calculator/i).first()).toBeVisible({
      timeout: 10000,
    });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Pocket Cheat Sheet/i })).toBeFocused();

    for (const name of ['Pocket Cheat Sheet', 'Poker Glossary', 'Study Diagnostic']) {
      const trigger = page.getByRole('button', { name, exact: true });
      await trigger.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.mouse.click(2, 2);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }

    expect(pageErrors).toEqual([]);
  });

  test('3. Course Player: Offline Ready badge, ?lesson= deep-link switching without snap-back & lesson completion', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-3');

    await page.addInitScript(() => {
      // Headless Chromium has no speaker. Record the exact utterance sent to its browser API.
      if (!window.SpeechSynthesisUtterance) {
        Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {
          constructor(public text: string) {}
        } });
      }
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
        cancel() { sessionStorage.setItem('test-speech-cancelled', 'true'); },
        speak(utterance: SpeechSynthesisUtterance) {
          sessionStorage.removeItem('test-speech-cancelled');
          sessionStorage.setItem('test-spoken-lesson', JSON.stringify({ text: utterance.text, rate: utterance.rate }));
        },
      } });
    });

    // Listen To Lesson plays the recorded page files. Record each play (its
    // file and speed) and each pause instead of using a speaker.
    await page.addInitScript(() => {
      const played: Array<{ src: string; rate: number }> = [];
      const playing = new WeakSet<HTMLMediaElement>();
      Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
        configurable: true,
        get(this: HTMLMediaElement) { return !playing.has(this); },
      });
      HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
        playing.add(this);
        played.push({ src: this.src, rate: this.playbackRate });
        sessionStorage.setItem('test-played-lesson', JSON.stringify(played));
        sessionStorage.removeItem('test-audio-paused');
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function pause(this: HTMLMediaElement) {
        playing.delete(this);
        sessionStorage.setItem('test-audio-paused', 'true');
      };
    });
    const lessonHash = 'c3'.repeat(32);
    await page.route('**/academy/voice/phase-1.json', (route) => route.fulfill({ json: {
      group: 'phase-1', base: VOICE_BASE,
      lessons: { [authoredKeyFor('lesson-1-1-2') as string]: { 0: { en: lessonHash } } },
    } }));
    // Serve the recording itself, so the element loads it as it would live
    // (an unanswered file fires an error and the lesson falls back to speech).
    await page.route(VOICE_BASE + '/**', (route) => route.fulfill({ status: 200, body: VOICE_M4A, headers: {
      'content-type': 'audio/mp4', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=31536000, immutable',
    } }));

    // A legacy localStorage fragment has no service-worker receipt or complete chapter.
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
              title: 'How a Hand Is Won',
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
    await page.waitForLoadState('load');

    const resources = await openMenuSection(page, 'Course Resources');
    await expect(resources.getByText('Offline Ready', { exact: true })).toHaveCount(0);
    await resources.getByRole('button', { name: 'Close Course Menu' }).click();

    const settings = await openMenuSection(page, 'Reading & Audio Settings');
    await settings.getByRole('button', { name: 'Set narration playback speed to 1.25x' }).click();
    await settings.getByRole('button', { name: 'Listen To Lesson' }).click();
    // The whole-lesson voice plays the same recorded file as the page, at the chosen speed.
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('test-played-lesson') || '[]')))
      .toContainEqual({ src: VOICE_BASE + '/en/' + lessonHash + '.m4a', rate: 1.25 });
    expect(await page.evaluate(() => sessionStorage.getItem('test-spoken-lesson'))).toBeNull();
    await settings.getByRole('button', { name: 'Stop Audio' }).click();
    expect(await page.evaluate(() => sessionStorage.getItem('test-audio-paused'))).toBe('true');
    await settings.getByRole('button', { name: 'Close Course Menu' }).click();

    const reader = lessonReader(page);
    await expect(reader.getByRole('img', { name: /^queen of diamonds(, |$)/i })).toBeVisible();
    const interactive = await openMenuSection(page, 'Practice Tools');
    const hand = interactive.getByRole('region', { name: 'An Illustrated Hold’em Hand' });
    await expect(hand.getByRole('img', { name: 'king of clubs' })).toHaveCount(0);
    for (const action of ['Deal The Flop', 'Deal The Turn', 'Deal The River', 'Show Both Hands']) {
      await hand.getByRole('button', { name: action }).click();
    }
    await expect(hand.getByRole('img', { name: 'king of clubs' })).toBeVisible();
    await expect(hand.getByText(/your pair of queens beats king-high/i)).toBeVisible();
    await interactive.getByRole('button', { name: 'Close Course Menu' }).click();
    const full = await openMenuSection(page, 'Full Lesson Text');
    const term = full.getByRole('button', { name: 'Showdown', exact: true }).first();
    await term.click();
    const definition = full.getByRole('region', { name: 'Poker lingo definition for Showdown' });
    await expect(definition).toBeVisible();
    await expect(definition).toContainText(/showdown/i);
    await definition.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('Escape');
    await expect(term).toBeFocused();
    await expect(definition).toHaveCount(0);
    await full.getByRole('button', { name: 'Close Course Menu' }).click();
    await advanceLessonToPractice(page);
    const transfer = screen(page, 'practice');
    await transfer.getByRole('button', { name: 'No', exact: true }).click();
    await expect(transfer.getByRole('status')).toContainText('One Opponent Still Has Cards');
    const practiceMenu = await openMenuSection(page, 'Practice Tools');
    const practice = practiceMenu.getByRole('region', { name: 'Practice: Follow One Hand To Its End' });
    await practice.getByRole('button', { name: /You Collect It Now/i }).click();
    await expect(practice.getByRole('status')).toContainText(/last player with cards/i);
    await practice.getByRole('button', { name: 'Next Example' }).click();
    await practice.getByRole('button', { name: /They Compare Their Best Five Cards/i }).click();
    await expect(practice.getByRole('status')).toContainText(/best five-card hand/i);
    await practiceMenu.getByRole('button', { name: 'Close Course Menu' }).click();
    await nextPage(page).click();
    await reader.getByRole('button', { name: 'The dealer puts out one more shared card.' }).click();
    await expect(reader.getByRole('status')).toContainText(/Let’s look at the answer/i);
    await expect(page).toHaveURL(/lesson=lesson-1-1-2/);
    await reader.getByRole('button', { name: /You collect the pot immediately/i }).click();
    await expect(reader.getByRole('status')).toContainText(/That’s right/i);
    // The course outline is explicit navigation. Selecting a lesson closes the menu.
    await chooseOutlineLesson(page, 2);
    await expect(page).toHaveURL(/lesson=lesson-1-1-3/);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/lesson=lesson-1-1-3/);

    // Complete lesson and confirm progress increments and advances to Lesson 4
    await expect(screen(page, 'check')).toHaveCount(0);
    await advanceLessonToCheck(page);
    await expect(nextPage(page)).toBeDisabled();
    await checkChoices(page)
      .nth(getLessonContent('lesson-1-1-3').quickCheck.answerIndex).click();
    const completeBtn = nextPage(page);
    await completeBtn.click();
    await expect(page).toHaveURL(/lesson=lesson-1-1-4/, { timeout: 10000 });
    // Course resources are a review feature; verify the saved total on the lesson just earned.
    await previousPage(page).click();
    await expect(screen(page, 'check')).toBeVisible();
    await expect(page).toHaveURL(/lesson=lesson-1-1-3/);
    const updated = await openMenuSection(page, 'Course Resources');
    await expect(updated.getByText(/Course Progress:\s*3\/5 Lessons/i)).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });

  test('Lesson reader on a phone shows example cards, practice, and the full table turn order', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-3-1-2');
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page, `${BASE}/hub/training/academy/phase-3/course-3-1?lesson=lesson-3-1-1`);
    const reader = lessonReader(page);
    await expect(reader.getByRole('img', { name: /^ace of spades(, |$)/i }).first()).toBeVisible();
    await advanceLessonToCheck(page);
    await expect(screen(page, 'check')).toBeVisible();

    await gotoReady(page, `${BASE}/hub/training/academy/phase-1/course-1-4?lesson=lesson-1-4-1`);
    const positions = screen(page, 'teaching').getByRole('figure', { name: /table positions|6.max|9.max/i });
    await expect(positions).toBeVisible();
    const practiceMenu = await openMenuSection(page, 'Practice Tools');
    const tables = practiceMenu.locator('[data-arena-table]');
    await expect(tables).toHaveCount(2);
    await expect(tables.nth(0).locator('[data-arena-seat]')).toHaveCount(6);
    await expect(tables.nth(1).locator('[data-arena-seat]')).toHaveCount(9);
    const diagram = tables.nth(1).locator('xpath=ancestor::section[1]');
    await diagram.getByRole('button', { name: 'After the Flop' }).click();
    await expect(diagram.getByText(/First to act/i)).toContainText('SB');
    await diagram.getByRole('button', { name: 'Show the Next Seat' }).click();
    await expect(diagram.getByText(/Next to act/i)).toContainText('BB');
    await practiceMenu.getByRole('button', { name: 'Close Course Menu' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(screen(page, 'check')).toHaveCount(0);
    await advanceLessonToCheck(page);
    await expect(nextPage(page)).toBeEnabled();
    await nextPage(page).click();
    await expect(page).toHaveURL(/lesson=lesson-1-4-2/);
  });

  test('Academy hand exercises use Arena seats and deal their authored cards', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const course = (path: string) => gotoReady(page, `${BASE}/hub/training/academy/${path}`);
    const table = page.locator('[data-arena-table]');
    const board = table.locator('[data-arena-board] [data-arena-card]');
    await course('phase-1/course-1-2?tab=lab');
    await expect(board).toHaveCount(5);
    await expect(table.locator('[data-arena-seat]')).toHaveCount(2);
    await page.getByRole('button', { name: /Player A Wins/i }).click();
    await expect(page.getByText('Compare the Winning Five Cards')).toBeVisible();

    await course('phase-4/course-4-1?tab=lab');
    await page.getByRole('tab', { name: /C-Bet & Action/i }).click();
    await expect(board).toHaveCount(3);
    await expect(table.locator('[data-arena-seat]')).toHaveCount(2);
    await page.getByRole('tab', { name: /Multi-Way & Limps/i }).click();
    await expect(board).toHaveCount(0);
    await expect(table.locator('[data-arena-seat]')).toHaveCount(6);

    await course('phase-5/course-5-4?tab=lab&lab=plo-variant-trap');
    await expect(board).toHaveCount(5);
    await expect(table.locator('[data-arena-hero-cards] [data-arena-card]')).toHaveCount(4);
  });

  test('4. Exam Runner: invalid examId recovery + mocked graded review with Inline Lingo Highlighter', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'course-1-1');
    await page.route('**/rest/v1/table_seats?**', route => route.fulfill({
      json: [{ id: 'study-seat', table_id: 'study-table', tables: { name: 'Practice Table' } }],
    }));
    await page.route('**/rest/v1/rpc/fn_lightning_my_sessions', route => route.fulfill({ json: [] }));

    await page.setViewportSize({ width: 390, height: 844 });

    // Invalid examId recovery
    const invalidRes = await gotoReady(page, `${BASE}/hub/training/academy/exam/not-a-valid-exam`);
    expect(invalidRes?.status()).toBe(200);
    await expect(page.getByText(/This Exam Could Not Be Found/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('link', { name: /Back To Academy/i }).first()).toBeVisible();

    // Valid mocked exam -> answer both questions -> submit -> inspect Inline Lingo Highlighter
    const examRes = await gotoReady(page, `${BASE}/hub/training/academy/exam/course-1-1?question=e2e-q-2&step=last`);
    expect(examRes?.status()).toBe(200);

    const exam = page.getByRole('article', { name: 'Assessment' });
    const turns = exam.getByRole('navigation', { name: 'Assessment pages' });
    const advance = turns.getByRole('button', { name: /^Next\b/ });
    await expect(turns.getByRole('button')).toHaveText(['Previous', 'Next']);
    await expect(advance).toBeDisabled();
    const back = turns.getByRole('button', { name: 'Previous' });
    await expect(back).toBeEnabled();
    await back.click();
    await expect(page).toHaveURL(/lesson=lesson-1-1-5&step=(?:last|\d+)/);
    await expect(screen(page, 'check')).toBeVisible();
    await expect(nextPage(page)).toBeEnabled();
    await nextPage(page).click();
    await expect(page).toHaveURL(/exam\/course-1-1$/);
    await expect(exam.getByRole('heading', { level: 1 })).toHaveText(/which seat acts last/i);
    await expect(exam.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'All Questions' })).toBeHidden();
    await expect(page.getByRole('button', { name: /The Button \(BTN\)/i })).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole('button', { name: /The Button \(BTN\)/i }).click();
    await expect(page.getByRole('button', { name: /The Button \(BTN\)/i })).toHaveAttribute('aria-pressed', 'true');
    await advance.click();
    await expect(advance).toBeDisabled();
    const answer = page.getByRole('button', { name: /Always fold because draws never hit/i });
    await answer.click();
    await back.click();
    await expect(exam.getByRole('button', { name: /The Button \(BTN\)/i })).toHaveAttribute('aria-pressed', 'true');
    await advance.click();
    await expect(answer).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(answer).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const returnToSeat = page.getByRole('button', { name: 'Sit Down: Practice Table' });
    await expect(returnToSeat).toBeHidden();
    await page.route('**/api/training/academy/grade', route =>
      route.fulfill({ status: 503, json: { success: false, error: 'Grading temporarily unavailable.' } }), { times: 1 });
    await advance.click();
    await expect(page.getByRole('alert').filter({ hasText: /Grading temporarily unavailable/i })).toBeVisible();
    await expect(answer).toHaveAttribute('aria-pressed', 'true');
    await advance.click();

    await page.locator('summary').filter({ hasText: /^Detailed Answer Review$/i }).click();
    await expect(page.getByRole('heading', { name: /Detailed Answer Review/i })).toBeVisible();

    // Wait for lazy InlineLingoHighlighter to highlight a lingo term inside the explanation
    const lingoBtn = page.getByRole('button', { name: /Pot Odds|Continuation Bet|Button/i }).first();
    await expect(lingoBtn).toBeVisible({ timeout: 10000 });
    await lingoBtn.click();
    await expect(
      page.locator('[role="region"][aria-label*="Poker lingo definition" i]').first()
    ).toBeVisible({ timeout: 10000 });

    await gotoReady(page, BASE + '/hub/poker-academy');
    await expect(returnToSeat).toBeInViewport();
    await returnToSeat.click({ trial: true });
    expect(pageErrors).toEqual([]);
  });

  test('a completed quiz can be reviewed backward from the next lesson and returned to without another grade', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-2-1');
    const grades: string[] = [];
    page.on('request', req => {
      if (req.url().endsWith('/api/training/academy/grade')) grades.push(req.url());
    });
    const nextCourse = '/hub/training/academy/phase-1/course-1-2?lesson=lesson-1-2-1';
    await gotoReady(page, BASE + nextCourse);
    await previousPage(page).click();
    await expect(page).toHaveURL(/exam\/course-1-1\?step=last$/);
    const exam = page.getByRole('article', { name: 'Assessment' });
    const nav = exam.getByRole('navigation', { name: 'Assessment pages' });
    await expect(exam.getByRole('heading', { level: 1 })).toHaveText(/when facing a flop/i);
    await nav.getByRole('button', { name: 'Previous' }).click();
    await expect(exam.getByRole('heading', { level: 1 })).toHaveText(/which seat acts last/i);
    await exam.getByRole('button', { name: /The Button \(BTN\)/i }).click();
    await nav.getByRole('button', { name: 'Next' }).click();
    await exam.getByRole('button', { name: /Compare Pot Odds/i }).click();
    await nav.getByRole('button', { name: 'Next' }).click();
    await expect(page).toHaveURL(BASE + nextCourse);
    expect(grades).toEqual([]);
  });

  test('a study diagnostic answers all six questions without granting later course access', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-1');
    await page.setViewportSize({ width: 360, height: 780 });
    await gotoReady(page, BASE + '/hub/poker-academy?tab=study');
    await page.getByText('Review & Warm Up', { exact: true }).click();
    await page.getByRole('button', { name: 'Study Diagnostic', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Study Diagnostic' });
    const nav = dialog.getByRole('navigation', { name: 'Diagnostic Questions' });
    for (const [i, q] of getAssessmentQuestions('placement', 'placement').entries()) {
      await expect(dialog.getByLabel('Question ' + (i + 1) + ' Of 6', { exact: true })).toBeVisible();
      await expect(dialog.getByText(matchingText(q.prompt))).toBeVisible();
      await expect(nav.getByRole('button', { name: 'Next' })).toBeDisabled();
      await dialog.getByRole('button', { name: matchingText(q.options.find(option => option.id === q.correctOptionId).label) }).click();
      await nav.getByRole('button', { name: 'Next' }).click();
    }
    await expect(dialog.getByLabel('6-Axis Diagnostic Breakdown')).toBeVisible();
    await dialog.getByRole('button', { name: 'Return To My Study' }).click();
    await gotoReady(page, BASE + '/hub/training/academy/phase-2/course-2-1?lesson=lesson-2-1-1');
    await expect(page.getByRole('link', { name: 'Go To My Next Page' })).toHaveAttribute('href', /lesson-1-1-1$/);
  });

  test('an exam submission rejected by the course checkpoint returns one reachable next step', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'phase-1');
    await gotoReady(page, BASE + '/hub/training/academy/exam/phase-1');
    const exam = page.getByRole('article', { name: 'Assessment' });
    const nav = exam.getByRole('navigation', { name: 'Assessment pages' });
    await nav.getByRole('button', { name: 'Previous' }).click();
    await expect(page).toHaveURL(/course-1-4\?step=last$/);
    await nav.getByRole('button', { name: 'Next' }).click();
    await expect(page).toHaveURL(/exam\/phase-1$/);
    await exam.getByRole('button', { name: /The Button \(BTN\)/i }).click();
    await nav.getByRole('button', { name: 'Next' }).click();
    await exam.getByRole('button', { name: /Compare Pot Odds/i }).click();
    const nextHref = '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1';
    await page.route('**/api/training/academy/grade', route => route.fulfill({ status: 409, json: {
      success: false, code: 'ACADEMY_SEQUENCE_LOCKED', nextHref,
    }}));
    await nav.getByRole('button', { name: 'Next' }).click();
    await expect(exam).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Go To My Next Page' })).toHaveAttribute('href', nextHref);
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

    const board = page.locator('[data-arena-board] [data-arena-card]');
    await expect(board).toHaveCount(5);
    await page.getByRole('button', { name: 'Previous Street' }).click();
    await expect(board).toHaveCount(4);
    await page.getByRole('button', { name: 'Next Street' }).click();
    await expect(board).toHaveCount(5);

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


test('World Hub Academy home connects Training Games, the practice table and study roadmaps', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The Poker Academy card lives on the Training Games My Study Plan tab.
  await gotoReady(page, `${BASE}/hub/training?tab=plan`);
  await page.getByRole('link', { name: 'Open Poker Academy', exact: true }).click();
  await expect(page).toHaveURL(/\/hub\/poker-academy$/);
  const navigation = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
  await navigation.getByRole('link', { name: 'Practice', exact: true }).click();
  await expect(page.locator('main a[href="/hub/training/academy/felt-lab"]').first()).toBeVisible();
  await navigation.getByRole('link', { name: 'My Study', exact: true }).click();
  await page.locator('main a[href="/learn/roadmaps"]').first().click();
  await page.getByRole('link', { name: /Live Cash Foundations/ }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Live Cash Foundations');
  await navigation.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Start My First Lesson' })).toBeVisible();
});

test('A phone can retry a failed account-progress read without being told to pass an exam', async ({ page }) => {
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-4-1-1');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('**/api/training/academy/progress*', route => route.fulfill({ status: 503, json: { success: false } }), { times: 1 });
  await gotoReady(page, BASE + '/hub/training/academy/phase-4/course-4-1');
  await expect(page.getByRole('heading', { name: 'Your Progress Could Not Be Loaded' })).toBeVisible();
  await page.getByRole('button', { name: 'Try Again', exact: true }).click();
  await expect(lessonPages(page)).toBeVisible();
});

test('one complete lab on a phone emits one measured run and reports an unconfirmed save', async ({ page }) => {
  await installMockAuthAndAcademyRoutes(page);
  await page.setViewportSize({ width: 360, height: 740 });
  const submissions: Record<string, any>[] = [];
  await page.route('**/api/training/academy/lab-run*', async route => {
    submissions.push(route.request().postDataJSON());
    await route.fulfill({ status: 503, json: { success: false } });
  });
  await gotoReady(page, BASE + '/hub/training/academy/phase-4/course-4-3?tab=lab&lab=villain-story');
  const choices = page.getByLabel('Villain Story Verdict Choices').getByRole('button');
  await expect(choices.first()).toBeVisible();
  expect(await academyEventCount(page, 'lesson_view')).toBe(0);
  for (let question = 0; question < 8; question++) {
    await choices.nth(question % 3).click();
    await page.getByRole('button', { name: /Next 3-Street Spot|Finish Hand-Reading Lab/i }).click();
  }
  await expect(page.getByText(/We Could Not Confirm Your Score Was Saved/)).toBeVisible();
  await expect(page.getByText('Practice Score Saved To Your Profile.')).toHaveCount(0);
  expect(await academyEventCount(page, 'lab_complete')).toBe(1);
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ labId: 'villain-story', mode: 'story_reading', totalCount: 8,
    metadata: { courseId: 'course-4-3', courseLabId: 'villain-story', completed: true } });
  expect(submissions[0].accuracyPct).toBe(Math.round(100 * submissions[0].correctCount / 8));
});

async function academyEventCount(page: Page, type: string): Promise<number> {
  return page.evaluate(event => JSON.parse(sessionStorage.getItem('sp_academy_funnel_session_v1') || '{}').counts?.[event] || 0, type);
}

test('a direct practice link returns to its lesson and each lesson view counts once', async ({ page }) => {
  await installMockAuthAndAcademyRoutes(page);
  await gotoReady(page, BASE + '/hub/training/academy/phase-1/course-1-1?tab=lab');
  const lessonSteps = lessonPages(page);
  await expect(lessonSteps).toHaveCount(0);
  await expect.poll(() => academyEventCount(page, 'lesson_view')).toBe(0);
  await page.getByRole('button', { name: 'Return To The Lesson', exact: true }).click();
  await expect(lessonSteps).toBeVisible();
  await expect.poll(() => academyEventCount(page, 'lesson_view')).toBe(1);
  await expect(page.getByText('Optional Course Tools And Quizzes', { exact: true })).toHaveCount(0);
  await expect(page.locator('main a[href="/hub/training/spot-lab"]')).toHaveCount(0);
  await chooseOutlineLesson(page, 1);
  await expect.poll(() => academyEventCount(page, 'lesson_view')).toBe(2);
  await chooseOutlineLesson(page, 0);
  await expect.poll(() => academyEventCount(page, 'lesson_view')).toBe(3);
});


test('PLO completion emits a single course event', async ({ page }) => {
  await installMockAuthAndAcademyRoutes(page);
  await gotoReady(page, BASE + '/hub/training/academy/phase-5/course-5-4?tab=lab&lab=plo-variant-trap');
  const choices = page.getByRole('group', { name: 'PLO hand choices' }).getByRole('button');
  for (let hand = 0; hand < 8; hand++) {
    await choices.first().click();
    await page.getByRole('button', { name: /Next PLO Hand|View PLO Summary/i }).click();
  }
  await expect.poll(() => academyEventCount(page, 'lab_complete')).toBe(1);
});

for (const [entry, path] of [
  ['course', '/hub/training/academy/phase-5/course-5-4?tab=lab'],
  ['standalone', '/hub/training/academy/felt-lab'],
]) {
  test(`Felt Lab emits a single completion event from its ${entry} entry`, async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page);
    await gotoReady(page, BASE + path);
    await page.getByText('Table Settings And Practice Levels', { exact: true }).click();
    await page.getByRole('tab', { name: /Phase 1/i }).click();
    await page.getByText('Table Settings And Practice Levels', { exact: true }).click();
    for (let hand = 0; hand < 5; hand++) {
      await page.getByRole('button', { name: /^Fold/i }).click();
      await page.getByRole('button', { name: /^Deal Hand|^View Jarvis Coaching Scorecard/i }).click();
    }
    await expect.poll(() => academyEventCount(page, 'lab_complete')).toBe(1);
  });
}


test('guided practice shows the winning five, a successful fold and real chip amounts on a phone', async ({ page }) => {
  await page.setViewportSize({width: 360, height: 780});
  await gotoReady(page, BASE + '/hub/training/academy/felt-lab?drill=showdown&lesson=lesson-1-2-3&path=first-table');
  const table = page.locator('[data-arena-table]');
  await expect(table.locator('[data-arena-card-backs] img')).toHaveCount(2);
  await expect(table.locator('[data-arena-villain-cards]')).toHaveCount(0);
  await page.getByRole('link', {name: /^Turn Over the Hands$/i}).click();
  await expect(table.locator('[data-arena-villain-cards] [data-arena-card]')).toHaveCount(2);
  await page.getByRole('link', {name: 'You Win'}).click();
  await expect(table.locator('[data-winning-card=true]')).toHaveCount(5);
  await expect(table.locator('[data-winning-card=false]')).toHaveCount(4);
  await expect(page.getByRole('link', {name: /Back to Lesson/i})).toHaveAttribute('href', /lesson=lesson-1-2-3&path=first-table/);
  await page.getByRole('link', {name: /^Replay This Decision$/i}).click();
  await expect(table.locator('[data-arena-villain-cards]')).toHaveCount(0);
  await page.getByText(/^Choose a Hand$/i).click();
  await page.getByRole('link', {name: /^Make a Good Fold$/i}).click();
  await expect(table.locator('[data-arena-pot]')).toHaveText(/80 chips/i);
  await page.getByRole('link', {name: /Fold · Add 0/}).click();
  await expect(page.getByRole('heading', {name: 'Good Fold'})).toBeVisible();
  await expect(table.locator('[data-arena-pot]')).toHaveText(/20 chips/i);
  await expect(table.locator('[data-arena-villain-cards]')).toHaveCount(0);
  await page.getByRole('link', {name: /^Explore a Possible River$/i}).click();
  await expect(table.locator('[data-arena-board] [data-arena-card]')).toHaveCount(5);
  await expect(table.locator('[data-arena-villain-cards] [data-arena-card]')).toHaveCount(2);
  await expect(table.locator('[data-winning-card=true]')).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('guided hands stay readable with larger text and keyboard play on a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoReady(page, BASE + '/hub/training/academy/felt-lab?drill=fold');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const fold = page.getByRole('link', { name: /Fold · Add 0/i });
  await fold.focus();
  await expect(fold).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: /Good Fold/i })).toBeVisible();
  const replay = page.getByRole('link', { name: /Replay This Decision/i });
  expect((await replay.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await replay.focus();
  await page.keyboard.press('Enter');
  await expect(fold).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('an all-in at the practice table runs straight to showdown with legal chips', async ({ page }) => {
  await gotoReady(page, BASE + '/hub/training/academy/felt-lab');
  await page.getByText('What Do My Actions Cost?', {exact: true}).click();
  await expect(page.getByText(/Call adds 2 chips to the 3 already/i)).toBeVisible();
  await page.getByText('Change Bet Size', {exact:true}).click();
  await page.getByRole('button', {name:/^All-In \(200 chips\)/i}).click();
  await page.getByRole('button', {name:/Raise To 200 chips/i}).click();
  await expect(page.getByRole('heading', {name:'Hand Result'})).toBeVisible();
  await expect(page.locator('[data-arena-pot]')).toContainText(/401 chips/i);
  await expect(page.locator('[data-arena-board] [data-arena-card]')).toHaveCount(5);
});

test.describe('First table touch path', () => {
  test.use({ hasTouch: true });
  const first = '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1';

  test('a new account cannot skip ahead through optional skill links, a quiz link or the course directory', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-1');
    await page.setViewportSize({ width: 390, height: 844 });
    const completions: string[] = [];
    page.on('request', req => {
      if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/training/academy/lesson-complete') completions.push(req.url());
    });
    for (const skill of FIRST_TABLE_SKILLS) {
      await gotoReady(page, BASE + firstTableLessonHref(skill.id));
      await expect(page.getByRole('heading', { name: 'Complete The Previous Lesson First' })).toBeVisible();
      await expect(lessonReader(page)).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Go To My Next Page' })).toHaveAttribute('href', first);
    }
    await gotoReady(page, BASE + '/hub/training/academy/exam/course-1-1?question=e2e-q-2');
    await expect(page.getByRole('link', { name: 'Go To My Next Page' })).toHaveAttribute('href', first);
    await expect(page.getByRole('article', { name: 'Assessment' })).toHaveCount(0);
    await gotoReady(page, BASE + '/hub/poker-academy');
    const jump = page.getByRole('region', { name: 'Jump To Page' });
    await jump.getByLabel('Page Number').fill('20');
    await expect(jump.getByRole('button', { name: 'Go', exact: true })).toBeDisabled();
    await jump.getByLabel('Page Number').press('Enter');
    await expect(page).toHaveURL(BASE + '/hub/poker-academy');
    expect(completions).toEqual([]);
  });

  test('a guest must earn the opening preview before a later link or last-topic URL can open', async ({ page }) => {
    await gotoReady(page, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2&step=last');
    await expect(page.getByRole('link', { name: 'Go To My Next Page' })).toHaveAttribute('href', first);
    await page.getByRole('link', { name: 'Go To My Next Page' }).tap();
    await gotoReady(page, BASE + first + '&step=99');
    await expect(page).toHaveURL(BASE + first);
    await expect(screen(page, 'teaching').getByRole('heading', { level: 1 })).toHaveText(/meet the cards/i);
    await advanceGuestCheckpoint(nextPage(page), 'tap');
    await expect(page).toHaveURL(/step=2/);
    await gotoReady(page, BASE + first + '&step=last');
    await expect(page).toHaveURL(BASE + first + '&step=2');
    await expect(screen(page, 'teaching').getByRole('heading', { level: 1 })).toHaveText(/reading card ranks/i);
    await page.reload();
    await expect(screen(page, 'teaching').getByRole('heading', { level: 1 })).toHaveText(/reading card ranks/i);
  });

  test('failed receipts, account switches and optional practice cannot award course progress', async ({ page, context }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-1');
    await gotoReady(page, BASE + first);
    await advanceLessonToCheck(page);
    await checkChoices(page).nth(getLessonContent('lesson-1-1-1').quickCheck.answerIndex).tap();
    await page.route('**/api/training/academy/lesson-complete', route => route.fulfill({
      json: { ...buildMockProgress([], MOCK_UID), lessonId: 'lesson-1-1-1' },
    }), { times: 1 });
    await nextPage(page).tap();
    await expect(page.getByRole('status').filter({ hasText: /could not be confirmed/i })).toBeVisible();
    await expect(screen(page, 'check')).toBeVisible();
    await nextPage(page).tap();
    await expect(page).toHaveURL(/lesson=lesson-1-1-2$/);
    // Release the former mock-auth document before signing into the new account
    // in the same browser profile. Its persisted Academy receipt stays on disk.
    await page.goto('about:blank');
    const other = await context.newPage();
    await installMockAuthAndAcademyRoutes(other, '00000000-0000-4000-8000-00000000a002', 'lesson-1-1-1');
    await gotoReady(other, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2');
    await expect(other.getByRole('link', { name: 'Go To My Next Page' })).toHaveAttribute('href', first);
    await gotoReady(other, BASE + '/hub/training/academy/felt-lab?mode=free');
    await expect(other.locator('[data-arena-table]').first()).toBeVisible();
    await gotoReady(other, BASE + firstTableLessonHref(FIRST_TABLE_SKILLS[0].id));
    await expect(other.getByRole('link', { name: 'Go To My Next Page' })).toHaveAttribute('href', first);
    await other.close();
  });
});

  test('course help reports the exact lesson, survives a failed submission, and opens the reported spot', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page);
    const reports: Array<{ currentPage: string; subject: string }> = [];
    await page.route('**/api/live-help/report-bug', async route => {
      reports.push(route.request().postDataJSON());
      await route.fulfill({ status: reports.length === 1 ? 503 : 200, json: reports.length === 1 ? { success: false } : { success: true, ticketId: 'test-receipt' } });
    });
    await gotoReady(page, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2');
    await openCourseMenu(page);
    const reportButton = page.getByRole('button', { name: 'Report A Confusing Spot' });
    await reportButton.click();
    await expect(page.getByRole('button', { name: 'Retry Report' })).toBeVisible();
    await page.getByRole('button', { name: 'Retry Report' }).click();
    await expect(page.getByRole('button', { name: 'Report Sent' })).toBeDisabled();
    expect(reports).toHaveLength(2);
    const link = new URL(reports[1].currentPage);
    expect(link.searchParams.get('lesson')).toBe('lesson-1-1-2');
    expect(link.origin).toBe('https://smarter.poker');
    await page.goto(BASE + link.pathname + link.search + link.hash);
    await expect(page.getByRole('complementary', { name: 'Reported Academy Spot' })).toBeVisible();
    await page.getByRole('button', { name: 'Close Reported Spot' }).click();
    await expect(lessonPages(page)).toBeVisible();
  });

  test('a reported Felt decision contains only the dealt hand and visible street', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page);
    let payload: { description?: string; currentPage?: string } = {};
    await page.route('**/api/live-help/report-bug', async route => {
      payload = route.request().postDataJSON();
      await route.fulfill({ json: { success: true, ticketId: 'test-receipt' } });
    });
    await gotoReady(page, BASE + '/hub/training/academy/felt-lab');
    await expect(page.getByRole('heading', { name: 'Your Turn' })).toBeVisible();
    await page.getByRole('button', { name: 'Help For Practice Table' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Report A Confusing Spot' }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Report Sent' })).toBeDisabled();
    expect(payload.description).toMatch(/Hand h1 .*preflop/i);
    expect(payload.description).toContain('Shared cards: none');
    const link = new URL(payload.currentPage!);
    await page.goto(BASE + link.pathname + link.search + link.hash);
    await expect(page.getByRole('complementary', { name: 'Reported Academy Spot' })).toContainText('preflop');
});


test('a guest opening a graded quiz can start a playable preview on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await gotoReady(page, BASE + '/hub/training/academy/exam/course-3-4');
  await expect(page.getByRole('heading', { level: 1, name: 'Start With Your First Lesson' })).toBeVisible();
  const signInOptions = page.getByText('Already Have An Account?', { exact: true });
  await expect(page.getByRole('link', { name: 'Sign In To Take This Quiz' })).toBeHidden();
  await signInOptions.click();
  await expect(page.getByRole('link', { name: 'Sign In To Take This Quiz' }))
    .toHaveAttribute('href', '/auth/login?redirect=%2Fhub%2Ftraining%2Facademy%2Fexam%2Fcourse-3-4');
  await Promise.all([
    page.waitForURL('**/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1'),
    page.getByRole('link', { name: 'Start My First Lesson' }).click(),
  ]);
  await expect(screen(page, 'teaching').getByRole('heading', { level: 1, name: 'Meet The Cards' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Course Menu' })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 360, height: 780 });
  await advanceLessonToPractice(page, clickGuestNext);
  await expect(screen(page, 'practice')).toContainText(/which two cards make the pair/i);
  await screen(page, 'practice').getByRole('button', { name: /^the two queens$/i }).click();
  await clickGuestNext(page);
  await expect(nextPage(page)).toBeDisabled();
});

test.describe('Production Academy lesson audit', () => {
  test.use({ hasTouch: true });
  test('the live audit driver can finish the opening lesson on a phone', async ({ page }) => {
    const id = 'lesson-1-1-1';
    await page.setViewportSize({ width: 390, height: 844 });
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, id);
    await gotoReady(page, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=' + id);
    await exerciseLesson(page, { id }, {});
    await expect(nextPage(page)).toBeEnabled();
  });
});

test('A lesson demonstration plays inline only when its worked example is opened', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-3');
  const clipRequests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/academy/clips/')) clipRequests.push(request.url());
  });
  await gotoReady(page, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2');
  const menu = await openCourseMenu(page);
  const summary = menu.locator('summary').filter({ hasText: /^Worked Example & Video$/i });
  await expect(summary).toBeVisible();
  const video = page.locator('video[aria-label^="One hand from deal to pot" i]');
  await expect(video).toHaveCount(0);
  expect(clipRequests).toEqual([]);
  await summary.click();
  await expect(video).toBeVisible();
  // The clip is mounted only when the worked example opens, so nothing is
  // fetched before; once open it reads metadata only until Play.
  await expect(video).toHaveAttribute('preload', 'metadata');
  await expect(video.locator('track[default]')).toHaveAttribute('kind', 'captions');
  await page.getByText('Transcript', { exact: true }).click();
  await expect(page.getByText(/A Round Disc Called The Dealer Button Marks The Dealer/)).toBeVisible();
  await video.evaluate(async (el: HTMLVideoElement) => { el.muted = true; await el.play(); });
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0);
  await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1.25');
  expect(await video.evaluate((el: HTMLVideoElement) => el.playbackRate)).toBe(1.25);
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.textTracks[0].cues?.length || 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await summary.click();
  await expect(video).toHaveCount(0);
  await menu.getByRole('button', { name: 'Close Course Menu' }).click();
  await advanceLessonToPractice(page);
  await expect(nextPage(page)).toBeVisible();
});

test('a second device resumes the topic a signed-in learner deliberately revisited before leaving', async ({ browser }) => {
  const lesson = 'lesson-1-1-1';
  const readerPages: Record<string, number> = {};
  const records = new Map<string, { record_key: string; payload: { lastVisited?: { readerPage: number } } }>();

  async function openDevice() {
    const device = await browser.newContext({ serviceWorkers: 'block' });
    await installRealtimeSessionGuard(device);
    const page = await device.newPage();
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, lesson, readerPages);
    await page.route('**/api/training/tool-records*', async route => {
      if (route.request().method() === 'GET') {
        if (new URL(route.request().url()).searchParams.get('tool_id') !== 'academy-study-notes') return route.fallback();
        return route.fulfill({ json: { success: true, records: [...records.values()] } });
      }
      const body = route.request().postDataJSON();
      if (body?.tool_id !== 'academy-study-notes') return route.fallback();
      expect(body.expectedUserId).toBe(MOCK_UID);
      records.set(body.record_key, { record_key: body.record_key, payload: body.payload });
      return route.fulfill({ json: { success: true } });
    });
    return { device, page };
  }

  const source = await openDevice();
  try {
    await gotoReady(source.page, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=' + lesson);
    const article = lessonReader(source.page);
    await nextPage(source.page).click();
    await expect(article.getByRole('heading', { level: 1 })).toHaveText(/reading card ranks/i);
    await nextPage(source.page).click();
    await expect(article.getByRole('heading', { level: 1 })).toHaveText(/the four suits/i);
    expect(readerPages[lesson]).toBe(3);
    await expect.poll(() => records.get('reader-position')?.payload.lastVisited?.readerPage).toBe(3);
    await previousPage(source.page).click();
    await expect(article.getByRole('heading', { level: 1 })).toHaveText(/reading card ranks/i);
    await expect.poll(() => records.get('reader-position')?.payload.lastVisited?.readerPage).toBe(2);
  } finally {
    await source.device.close();
  }

  const fresh = await openDevice();
  try {
    await gotoReady(fresh.page, BASE + '/hub/poker-academy');
    const resume = fresh.page.getByRole('link', { name: 'Continue Learning', exact: true });
    await expect(resume).toHaveAttribute('href', /lesson=lesson-1-1-1&step=2$/);
    await resume.click();
    await expect(lessonReader(fresh.page).getByRole('heading', { level: 1 })).toHaveText(/reading card ranks/i);
    expect(readerPages[lesson]).toBe(3);
  } finally {
    await fresh.device.close();
  }
});

test('a guest continues through both opening lessons and can resume sign-in from course home', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1');
  await expect(nextPage(page)).toBeVisible();
  await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now()) + 30_000));
  await page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    window.dispatchEvent(new Event('scroll'));
  });
  await expect(page.getByTestId('guest-conversion-bar')).toHaveCount(0);
  await expect(page.getByTestId('engaged-conversion-prompt')).toHaveCount(0);
  const credits = () => page.evaluate(() => JSON.parse(localStorage.getItem('sp_academy_guest_progress_v1') || '{}').previewedLessons || []);
  expect(await credits()).toEqual([]);
  for (const [i, id] of ['lesson-1-1-1', 'lesson-1-1-2'].entries()) {
    await advanceLessonToCheck(page, clickGuestNext);
    const finish = nextPage(page);
    await expect(finish).toBeDisabled();
    const options = checkChoices(page);
    const question = getLessonContent(id).quickCheck;
    await options.nth((question.answerIndex + 1) % question.options.length).click();
    await expect(finish).toBeDisabled();
    await options.nth(question.answerIndex).click();
    await advanceGuestCheckpoint(finish);
    if (i === 0) {
      await expect(page).toHaveURL(/lesson=lesson-1-1-2$/);
      expect(await credits()).toEqual(['lesson-1-1-1']);
    }
  }
  await expect(page).toHaveURL(/\/auth\/login\?redirect=/);
  const target = '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-3';
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(target);
  expect(await credits()).toEqual(['lesson-1-1-1', 'lesson-1-1-2']);
  await gotoReady(page, BASE + '/hub/poker-academy');
  const intro = page.getByRole('region').filter({ has: page.getByRole('link', { name: 'Sign In To Continue' }) });
  // Reader titles render in Title Case, so match the headline without case.
  await expect(intro).toContainText(new RegExp(getLessonContent('lesson-1-1-3').headline.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  await expect(intro.getByRole('link', { name: 'Sign In To Continue' })).toHaveAttribute('href', '/auth/login?redirect=' + encodeURIComponent(target));
});

test('entering Poker Academy clears the global signup prompt already showing on Training', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The Poker Academy card lives on the Training Games My Study Plan tab.
  await gotoReady(page, BASE + '/hub/training?tab=plan');
  const openAcademy = page.getByRole('link', { name: 'Open Poker Academy', exact: true });
  await expect(openAcademy).toBeVisible();
  await expect(async () => {
    await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now()) + 30_000));
    await page.evaluate(() => window.dispatchEvent(new Event('sp:seo-tool-engaged')));
    await expect(page.getByTestId('engaged-conversion-prompt')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 5000 });
  await openAcademy.press('Enter');
  await expect(page).toHaveURL(/\/hub\/poker-academy$/);
  await expect(page.getByTestId('engaged-conversion-prompt')).toHaveCount(0);
  await expect(page.getByTestId('guest-conversion-bar')).toHaveCount(0);
  await page.getByRole('link', { name: 'Start My First Lesson' }).click();
  await clickGuestNext(page);
  await expect(screen(page, 'teaching').getByRole('heading', { name: 'Reading Card Ranks' })).toBeVisible();
});

test('practice pack links open the right table on a phone and an unknown pack stays on guided hands', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });

  await gotoReady(page, BASE + '/hub/training/academy/felt-lab?pack=bubble');
  await expect(page.getByRole('button', { name: /^Push All-In/ })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('button', { name: /^Raise To/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(2);

  await gotoReady(page, BASE + '/hub/training/academy/felt-lab?spot=lesson-4-2-5');
  await expect(page.getByText('From Your Lesson')).toBeVisible({ timeout: 20000 });

  await gotoReady(page, BASE + '/hub/training/academy/felt-lab?pack=not-a-pack&spot=lesson-9-9-9');
  await expect(page.locator('[data-arena-table]').first()).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('From Your Lesson')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Push All-In/ })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('a delayed account refresh preserves an earned topic URL and a confirmed Next survives an offline reload', async ({ page }) => {
  const lessonId = 'lesson-1-1-1';
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, lessonId);
  const oldProgress = { ...buildMockProgress([]), readerPages: {} };
  await page.addInitScript(({ uid, progress }) => {
    if (!localStorage.getItem('sp_academy_progress_cache_v1')) {
      localStorage.setItem('sp_academy_progress_cache_v1', JSON.stringify({ userId: uid, data: progress }));
    }
  }, { uid: MOCK_UID, progress: oldProgress });
  let release!: () => void;
  const fresh = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/training/academy/progress*', async route => {
    await fresh;
    await route.fulfill({ json: { ...oldProgress, readerPages: { [lessonId]: 2 } } });
  });
  const pending = page.waitForRequest(req => req.url().includes('/api/training/academy/progress'));
  const url = BASE + '/hub/training/academy/phase-1/course-1-1?lesson=' + lessonId + '&step=2';
  await gotoReady(page, url);
  await pending;
  await expect(nextPage(page)).toBeDisabled({ timeout: 3000 });
  release();
  await expect(lessonReader(page).getByRole('heading', { level: 1 })).toHaveText(/reading card ranks/i);
  await page.route('**/api/training/academy/lesson-complete', route => route.fulfill({
    json: { success: true, userId: MOCK_UID, lessonId, readerPage: 3 },
  }));
  await nextPage(page).click();
  await expect(page).toHaveURL(/step=3$/);
  await page.route('**/api/training/academy/progress*', route => route.abort('failed'));
  await page.reload();
  await expect(lessonReader(page).getByRole('heading', { level: 1 })).toHaveText(/the four suits/i);
  await expect(page).toHaveURL(/step=3$/);
});

test('quiz flags survive a reload and identify the exact questions in the graded review', async ({ page }) => {
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'course-1-1');
  await page.addInitScript(uid => {
    const key = 'sp_academy_exam_v1:' + uid + ':course-1-1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ answers: {}, index: 0, elapsedSec: 70 }));
  }, MOCK_UID);
  await gotoReady(page, BASE + '/hub/training/academy/exam/course-1-1');
  const article = page.getByRole('article', { name: 'Assessment', exact: true });
  const next = article.getByRole('button', { name: /^Next\b/ });
  const menu = await openCourseMenu(page);
  await menu.getByRole('button', { name: 'Flag For Review', exact: true }).click();
  await menu.getByRole('button', { name: 'Close Course Menu' }).click();
  await article.getByRole('button', { name: /The Button \(BTN\)/i }).click();
  await next.click();
  await page.reload();
  await article.getByRole('button', { name: /^Previous\b/ }).click();
  await openCourseMenu(page);
  await expect(menu.getByRole('button', { name: 'Flagged', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', { name: 'Close Course Menu' }).click();
  await next.click();
  await article.getByRole('group').getByRole('button').first().click();
  await next.click();
  await expect(page.getByRole('heading', { name: 'Review And Try Again' })).toBeVisible();
  await expect(page.getByText(/Study Pace: 01:/)).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Detailed Answer Review' }).click();
  await page.getByRole('button', { name: 'Flagged (1)', exact: true }).click();
  await expect(page.locator('[data-review-question]')).toHaveCount(1);
  await expect(page.locator('[data-review-question]')).toHaveAttribute('data-review-question', 'e2e-q-1');
});

test('a passed final exam can retry its certificate without grading the exam twice', async ({ page }) => {
  await page.clock.install();
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'capstone');
  let grades = 0;
  let certificates = 0;
  let release!: () => void;
  const graded = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/training/academy/grade', async route => {
    grades += 1;
    await graded;
    return route.fulfill({ json: { success: true, graded: {
      passed: true, correctCount: 2, totalCount: 2, scorePct: 100, passThreshold: 85, results: [],
    } } });
  });
  await page.route('**/api/training/academy/certificate', route => {
    certificates += 1;
    return certificates === 1 ? route.abort('failed') : route.fulfill({ json: {
      success: true, certificate: { code: 'E2E-FINAL-CERTIFICATE', recipientName: 'Academy Graduate' },
    } });
  });
  await gotoReady(page, BASE + '/hub/training/academy/exam/capstone');
  const article = page.getByRole('article', { name: 'Assessment', exact: true });
  const next = article.getByRole('button', { name: /^Next\b/ });
  for (let i = 0; i < 2; i += 1) {
    await article.getByRole('group').getByRole('button').first().click();
    await next.click();
  }
  await expect.poll(() => grades).toBe(1);
  const answeredAt = await page.evaluate(uid => JSON.parse(localStorage.getItem('sp_academy_exam_v1:' + uid + ':capstone') || '{}').elapsedSec, MOCK_UID);
  await page.clock.runFor(3200);
  release();
  await expect(page.getByRole('heading', { name: 'Assessment Passed' })).toBeVisible();
  const pace = await page.getByText(/Study Pace: /).innerText();
  const [, minutes, seconds] = /Study Pace:\s*(\d+):(\d+)/i.exec(pace) || [];
  expect(Number(minutes) * 60 + Number(seconds)).toBeLessThanOrEqual(answeredAt + 1);
  await page.getByRole('button', { name: 'Retry Certificate', exact: true }).click({ timeout: 5000 });
  await expect(page.getByText('Verified ID: E2E-FINAL-CERTIFICATE')).toBeVisible();
  await expect(page.getByText(/Could Not Confirm That This Attempt Was Graded/i)).toHaveCount(0);
  expect(grades).toBe(1);
});

test('a completed lesson save cannot pull a reviewer away from a different lesson', async ({ page }) => {
  const lessonId = 'lesson-1-1-2';
  const firstLesson = 'lesson-1-1-1';
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, lessonId);
  const content = getLessonContent(lessonId);
  const last = buildLessonReaderPages(content).length;
  await page.route('**/api/training/academy/progress*', route => route.fulfill({
    json: { ...buildMockProgress([firstLesson]), readerPages: { [lessonId]: last } },
  }));
  let release!: () => void;
  const receipt = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/training/academy/lesson-complete', async route => {
    await receipt;
    await route.fulfill({ json: { ...buildMockProgress([firstLesson, lessonId]), lessonId } });
  });
  await gotoReady(page, BASE + '/hub/training/academy/phase-1/course-1-1?lesson=' + lessonId + '&step=' + last);
  await checkChoices(page).nth(content.quickCheck.answerIndex).click();
  const saving = page.waitForRequest(req => req.url().includes('/api/training/academy/lesson-complete'));
  await nextPage(page).click();
  await saving;
  await chooseOutlineLesson(page, 0);
  await expect(page).toHaveURL(/lesson=lesson-1-1-1$/);
  release();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sp_academy_progress_cache_v1') || '{}').data?.completedLessonIds || []))
    .toContain(lessonId);
  await expect(lessonReader(page).getByRole('heading', { level: 1 })).toHaveText(/meet the cards/i);
  await expect(page).toHaveURL(/lesson=lesson-1-1-1$/);
});

test('reopening a quiz keeps earned answers and a reported question link respects the reached question', async ({ page, context }) => {
  const examUrl = BASE + '/hub/training/academy/exam/course-1-1';
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'course-1-1');
  await gotoReady(page, examUrl + '?question=e2e-q-2');
  const article = page.getByRole('article', { name: 'Assessment', exact: true });
  await expect(article.getByRole('heading')).toHaveText(/which seat acts last/i);
  await article.getByRole('button', { name: /The Button \(BTN\)/ }).click();
  await article.getByRole('button', { name: /^Next\b/ }).click();
  await expect(article.getByRole('heading')).toHaveText(/what math/i);
  const reopened = await context.newPage();
  await installMockAuthAndAcademyRoutes(reopened, MOCK_UID, 'course-1-1');
  await gotoReady(reopened, examUrl);
  const resumed = reopened.getByRole('article', { name: 'Assessment', exact: true });
  await expect(resumed.getByRole('heading')).toHaveText(/what math/i);
  await gotoReady(reopened, examUrl + '?question=e2e-q-1');
  await expect(resumed.getByRole('heading')).toHaveText(/which seat acts last/i);
  await expect(resumed.getByRole('button', { name: /The Button \(BTN\)/ })).toHaveAttribute('aria-pressed', 'true');
  await page.close();
  await gotoReady(reopened, examUrl);
  await expect(resumed.getByRole('heading')).toHaveText(/which seat acts last/i);
  await reopened.close();
});

test('the current quiz can retry a failed question load in place', async ({ page }) => {
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'course-1-1');
  await page.route('**/api/training/academy/assessment*', route => route.abort('failed'), { times: 1 });
  await gotoReady(page, BASE + '/hub/training/academy/exam/course-1-1');
  await page.getByRole('button', { name: 'Retry Assessment', exact: true }).click({ timeout: 5000 });
  await expect(page.getByRole('article', { name: 'Assessment', exact: true }).getByRole('heading')).toHaveText(/which seat acts last/i);
});

test('certificate verification retries a temporary outage and copies the scannable verification link on a phone', async ({ page }) => {
  const code = 'SP-Z2H-2026-BAC123';
  const path = '/hub/training/academy/verify/' + code;
  const canonical = 'https://smarter.poker' + path;
  let requests = 0;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
      sessionStorage.setItem('certificate-test-shared', 'yes');
    } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => sessionStorage.setItem('certificate-test-copied', text),
    } });
  });
  // Simulate an unavailable initial lookup on client navigation, without touching a graduate's record.
  await page.route('**/_next/data/**/verify/' + code + '.json*', route => route.fulfill({ json: {
    pageProps: { initialCode: code, initialCertificate: null, initialError: null, ssrChecked: false }, __N_SSP: true,
  } }));
  await page.route('**/api/training/academy/certificate?code=' + code, route => {
    requests += 1;
    return requests === 1
      ? route.fulfill({ status: 503, json: { success: false } })
      : route.fulfill({ json: { success: true, verified: true, certificate: {
        code, recipientName: 'Course Test Graduate', graduatedAt: '2026-12-01T12:00:00Z',
        goalTrack: 'live_cash', bestStreakDays: 3, capstoneScorePct: 95, badgesEarned: [],
      } } });
  });
  await gotoReady(page, BASE + '/hub/poker-academy');
  await page.waitForFunction(() => Boolean((window as any).next?.router?.isReady));
  await page.evaluate(href => (window as any).next.router.push(href), path);
  await expect(page.getByText('Verification Unavailable', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Try Again' }).click();
  const qr = page.getByRole('region', { name: 'Scannable Verification QR Code' }).getByRole('img');
  await expect(qr).toBeVisible();
  await expect(page.getByRole('link', { name: canonical, exact: true })).toHaveAttribute('href', canonical);
  const src = await qr.getAttribute('src');
  expect(src).toBeTruthy();
  const qrResponse = await page.request.get(new URL(src!, BASE).href);
  expect(qrResponse.status()).toBe(200);
  expect(qrResponse.headers()['x-qr-destination']).toBe(canonical);
  const svg = await qrResponse.text();
  expect(svg).toContain('<svg');
  expect(svg).toContain('<path');
  await page.getByText('More Ways To Share', { exact: true }).click();
  await page.getByRole('button', { name: 'Copy Verification Link' }).click();
  await expect(page.getByText('Copied!', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('certificate-test-copied'))).toBe(canonical);
  expect(await page.evaluate(() => sessionStorage.getItem('certificate-test-shared'))).toBeNull();
  expect(requests).toBe(2);
});

test('an interrupted chapter award resumes the existing pass and retries only on request', async ({ page }) => {
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'phase-1');
  await page.route('**/api/training/academy/assessment*', route => route.fulfill({ json: {
    success: true, targetId: 'phase-1', title: 'Chapter Quiz', recoverPass: true, questions: [],
  } }));
  const payloads: unknown[] = [];
  await page.route('**/api/training/academy/grade', route => {
    payloads.push(route.request().postDataJSON());
    return payloads.length === 1 ? route.fulfill({ status: 503, json: { success: false } }) :
      route.fulfill({ json: { success: true, progress: buildMockProgress([], MOCK_UID), graded: {
        passed: true, correctCount: 17, totalCount: 20, scorePct: 85, passThreshold: 85, results: [],
      } } });
  });
  await gotoReady(page, BASE + '/hub/training/academy/exam/phase-1');
  await expect(page.getByRole('main').getByRole('alert').filter({ hasText: /passing score is saved/i })).toBeVisible();
  expect(payloads).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry Assessment', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Assessment Passed' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Continue To/i })).toBeVisible();
  const restore = { expectedUserId: MOCK_UID, targetId: 'phase-1', assessmentType: 'phase_exam', restoreRecordedPass: true };
  expect(payloads).toEqual([restore, restore]);
});

test('leaving an unanswered quiz from its menu saves active study time before client navigation', async ({ page }) => {
  await page.clock.install();
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'course-1-1');
  await gotoReady(page, BASE + '/hub/training/academy/exam/course-1-1');
  await expect(page.getByRole('article', { name: 'Assessment', exact: true })).toBeVisible();
  await page.clock.runFor(3000);
  const menu = await openCourseMenu(page);
  await menu.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/hub\/poker-academy$/);
  const saved = await page.evaluate(uid => JSON.parse(localStorage.getItem('sp_academy_exam_v1:' + uid + ':course-1-1') || '{}'), MOCK_UID);
  expect(saved.elapsedSec).toBeGreaterThanOrEqual(2);
  expect(saved.answers).toEqual({});
});

for (const entry of ['reader', 'home'] as const) {
  test('a temporary sign-in transfer failure preserves the earned third topic from ' + entry, async ({ page }) => {
    const lesson = 'lesson-1-1-1';
    const target = BASE + '/hub/training/academy/phase-1/course-1-1?lesson=' + lesson + '&step=3';
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, lesson);
    await page.addInitScript(id => {
      if (sessionStorage.getItem('guest-transfer-fixture-seeded')) return;
      sessionStorage.setItem('guest-transfer-fixture-seeded', '1');
      localStorage.setItem('sp_academy_guest_topic_receipt_v1:' + id, JSON.stringify({
        lessonId: id, lessonNumber: 1, readerPage: 3, guestProof: 'fixture-earned-third-topic', completed: false,
      }));
    }, lesson);
    let saved = false;
    let allowRetry = false;
    let claims = 0;
    await page.route('**/api/training/academy/progress*', route => route.fulfill({ json: {
      ...buildMockProgress([]), readerPages: saved ? { [lesson]: 3 } : {}, bestScoresByTarget: {},
    } }));
    await page.route('**/api/training/academy/lesson-complete', async route => {
      const payload = route.request().postDataJSON();
      expect(payload).toMatchObject({ action: 'claim-preview-page', lessonId: lesson, expectedUserId: MOCK_UID });
      claims++;
      if (!allowRetry) return route.fulfill({ status: 503, json: { success: false } });
      saved = true;
      return route.fulfill({ json: { success: true, userId: MOCK_UID, lessonId: lesson, readerPage: 3 } });
    });
    await gotoReady(page, entry === 'reader' ? target : BASE + '/hub/poker-academy');
    const retry = page.getByRole('button', { name: entry === 'reader' ? 'Try Again' : 'Retry Progress', exact: true });
    await expect(retry).toBeVisible();
    await expect(page.getByRole('link', { name: 'Start My First Lesson' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Continue Learning' })).toHaveCount(0);
    if (entry === 'reader') {
      await expect(lessonReader(page)).toHaveCount(0);
      await expect(page).toHaveURL(/step=3$/);
    }
    const failedClaims = claims;
    allowRetry = true;
    await retry.click();
    if (entry === 'reader') {
      await expect(lessonReader(page).getByRole('heading', { level: 1 })).toHaveText(/the four suits/i);
      await page.getByRole('link', { name: 'Poker Academy', exact: true }).click();
    }
    const resume = page.getByRole('link', { name: 'Continue Learning', exact: true });
    await expect(resume).toHaveAttribute('href', /lesson=lesson-1-1-1&step=3$/);
    await resume.click();
    await expect(lessonReader(page).getByRole('heading', { level: 1 })).toHaveText(/the four suits/i);
    expect(claims).toBe(failedClaims + 1);
  });
}

test('phone dictionary keeps every translation and pronunciation control readable without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await gotoReady(page, BASE + '/hub/poker-academy/lingo');
  const term = page.locator('article[id^="term-"]').first();
  const definition = term.locator('p').first();
  await expect(definition).toBeVisible();
  expect(await definition.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(18);
  expect((await term.getByRole('button').first().boundingBox())?.height).toBeGreaterThanOrEqual(44);
  const row = page.locator('table tbody tr').first();
  await expect(row.getByRole('cell')).toHaveCount(5);
  for (const cell of await row.getByRole('cell').all()) {
    const box = await cell.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(321);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
});

test('short teaching pages scale into spare phone space and dense capstone pages scroll to every answer', async ({ page }) => {
  const capstone = 'lesson-5-4-3';
  const base = BASE + '/hub/training/academy';
  await installMockAuthAndAcademyRoutes(page, MOCK_UID, capstone, { [capstone]: 12 });
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, base + '/phase-1/course-1-4?lesson=lesson-1-4-1&step=8');
  const brief = lessonReader(page).locator('[data-reader-screen="teaching"]');
  const takeaway = brief.locator(':scope > ul').getByRole('listitem');
  await expect(takeaway).toHaveText(/small blind.*big blind/i);
  // The page voice bar above the page takes its share of the phone screen,
  // so the takeaway grows into what is left (body text is 16px).
  expect(await takeaway.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(26);
  expect(await brief.evaluate(el => el.getBoundingClientRect().bottom -
    el.lastElementChild!.getBoundingClientRect().bottom)).toBeLessThan(140);

  await page.setViewportSize({ width: 320, height: 568 });
  const lateLesson = base + '/phase-5/course-5-4?lesson=' + capstone;
  await gotoReady(page, lateLesson + '&step=3');
  // The page's own worked formula, not the activity options that reuse it.
  const formula = lessonReader(page).locator('figcaption').getByText(/12 of 46 unseen cards/i);
  await expect(formula).toBeVisible();
  await formula.scrollIntoViewIfNeeded();
  await expect(formula).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);

  await gotoReady(page, lateLesson + '&step=12');
  const answers = screen(page, 'check').getByRole('button');
  await expect(answers).toHaveCount(3);
  for (const answer of await answers.all()) {
    await answer.scrollIntoViewIfNeeded();
    await expect(answer).toBeInViewport();
  }
  await answers.nth(getLessonContent(capstone).quickCheck.answerIndex).click();
  await expect(nextPage(page)).toBeEnabled();
});

test.describe('Installed Academy reader', () => {
  test.use({ serviceWorkers: 'allow' });
  test('an interrupted chapter resumes, opens a cold offline bookmark and detects eviction', async ({ page, context }) => {
    test.setTimeout(180000);
    await page.goto(BASE + '/hub/poker-academy');
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.getByRole('link', { name: 'Chapters', exact: true }).click();
    await page.evaluate(() => {
      const original = window.fetch.bind(window);
      let interrupt = true;
      window.fetch = (input, init) => {
        if (typeof input === 'string' && init?.credentials === 'omit') {
          sessionStorage.setItem('download:' + input, String(Number(sessionStorage.getItem('download:' + input)) + 1));
          if (interrupt && input === '/cards/hearts_a.png') {
            interrupt = false;
            return Promise.resolve(new Response('', { status: 503 }));
          }
        }
        return original(input, init);
      };
    });
    const home = '/hub/training/academy/phase-1/course-1-1';
    await page.getByRole('button', { name: 'Save Chapter 1 Offline' }).click();
    await expect(page.getByText(/Retry To Finish Missing Files/)).toBeVisible({ timeout: 75000 });
    expect(await page.evaluate(() => localStorage.getItem('sp_academy_phase_pack_v1:phase-1'))).toBeNull();
    await page.getByRole('button', { name: 'Save Chapter 1 Offline' }).click();
    await expect(page.getByRole('button', { name: 'Offline Ready (20 Lessons)' })).toBeVisible({ timeout: 75000 });
    expect(await page.evaluate(route => [sessionStorage.getItem('download:' + route), sessionStorage.getItem('download:/cards/hearts_a.png')], home))
      .toEqual(['1', '2']);
    await page.close();
    await context.setOffline(true);
    // A device connected to Wi-Fi can lose the server while the browser still
    // reports an active connection. The cached document must select study mode.
    await context.addInitScript(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }));
    const reader = await context.newPage();
    const bookmark = BASE + home + '?lesson=lesson-1-1-1';
    expect((await reader.goto(bookmark))?.status()).toBe(200);
    await expect(reader.getByRole('heading', { name: 'Meet The Cards' })).toBeVisible();
    await expect(reader.getByText(/Offline Study.*Reconnect To Verify/i)).toBeVisible();
    await reader.getByRole('button', { name: /^Next\b/ }).click();
    await expect(reader.getByRole('heading', { name: 'Reading Card Ranks' })).toBeVisible();
    // The page's own cards load offline, and so do the cards of its activity.
    await expect.poll(() => reader.locator('[data-foundation] [data-arena-card] img').evaluateAll(cards =>
      cards.filter(img => (img as HTMLImageElement).naturalWidth > 0).length)).toBe(13);
    const activityCards = reader.locator('[data-academy-activity] [data-arena-card] img');
    await expect.poll(() => activityCards.evaluateAll(cards =>
      cards.length > 0 && cards.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
    expect(await reader.evaluate(async () => {
      const stylesheet = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')?.href;
      const art = await fetch('/images/smarterdesign/chrome-readout.webp', { referrer: stylesheet, cache: 'reload' });
      return art.ok && art.headers.get('content-type')?.startsWith('image/') && (await art.blob()).size > 0;
    })).toBe(true);
    await reader.close();
    const resumed = await context.newPage();
    expect((await resumed.goto(bookmark + '&step=2'))?.status()).toBe(200);
    await expect(resumed.getByRole('heading', { name: 'Reading Card Ranks' })).toBeVisible();
    expect(await resumed.evaluate(() => fetch('/api/training/academy/assessment').then(() => true, () => false))).toBe(false);
    await context.setOffline(false);
    await resumed.evaluate(async () => {
      const pack = JSON.parse(localStorage.getItem('sp_academy_phase_pack_v1:phase-1') || '{}');
      await (await caches.open(pack.cacheName)).delete('/cards/hearts_a.png');
    });
    await resumed.goto(BASE + '/hub/poker-academy');
    await resumed.getByRole('link', { name: 'Chapters', exact: true }).click();
    await expect(resumed.getByRole('button', { name: 'Save Chapter 1 Offline' })).toBeVisible();
  });
});
