// The mock signed-in learner the Academy browser specs share: a fabricated
// session (kept off live Realtime by realtimeSessionGuard, which every spec
// using this must install), the learner's progress, and the Academy API routes
// answered in the browser. Moved out of training-poker-academy.spec.ts so the
// device pass (academy-mobile-devices.spec.ts) drives the same learner.
import { Page } from '@playwright/test';
import { academyCourseOrder } from '../../src/lib/academy/courseOrder.mjs';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { getAssessmentQuestions } from '../../src/content/academy/questionBank.server.js';
import { gradeAssessment, sanitizeQuestionForClient } from '../../src/lib/academy/academyEngine.server.js';
import { getLessonContent } from '../../src/content/academy/lessonsIndex.js';

export const MOCK_UID = '00000000-0000-4000-8000-00000000a001';
export const mockTokenFor = (userId: string) => {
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

export function buildMockProgress(completedLessonIds: string[] = ['lesson-1-1-1'], userId = MOCK_UID) {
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

export async function installMockAuthAndAcademyRoutes(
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
    const attempt = reqUrl.searchParams.get('attempt') || crypto.randomUUID();
    const previous = order().previousUnit(targetId);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        targetId,
        attempt: { id: attempt, token: attempt },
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
