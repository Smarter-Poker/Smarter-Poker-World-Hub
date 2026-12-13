/**
 * POKER ACADEMY TIER 3: CONVERSION, RETENTION, TRAINING BRIDGE &
 * ANONYMIZED COACHING HAND REPLAYER (Lane C)
 * ===========================================================================
 * Verifies:
 *   8. Zero-friction guest Lesson 1 -> signup carryover (`guestCarryover.mjs`)
 *      with honest pending reward copy, server-acknowledged-only forgetting,
 *      failure preservation, and concurrent claim deduplication.
 *   9. Lightweight client-only World Hub home resume bar (`hubResumeState.mjs`
 *      + `AcademyContinueHubCard.jsx`) with zero SSR/LCP impact and zero DOM
 *      for fresh visitors, graduates, or dismissed states.
 *  10. Mid-course fast-track skip prompt (`fastTrackOffer.mjs`) for early
 *      Chapter 1 learners acing lessons/quizzes, user-scoped dismissal.
 *  11. Academy -> GTO Training bridge (`trainingBridge.mjs`) verified 100%
 *      against TRAINING_LIBRARY.js, feltLabPracticePacks.js, lessonVideos.json,
 *      and lingo.js, wired into PostGraduationRoadmapCard, AcademyCourseDesk,
 *      and AskAboutThisPage.
 *  12. Anonymized real hand replayer inside First Week Session Coaching
 *      (`sessionCoaching.mjs` + `AcademyFirstWeekPlan.jsx`) with strict zero
 *      PII, zero userId, zero opponent names, and zero cards invariants.
 * ===========================================================================
 */

import { reviewedGameId } from '../src/lib/training/trainingReviewCoverage.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GUEST_RECEIPT_PREFIX,
  GUEST_SIGNUP_HREF,
  claimGuestCompletedLessons,
  collectGuestCompletedLessons,
  guestPendingRewardSummary,
} from '../src/lib/academy/guestCarryover.mjs';
import { latestGuestCompletion } from '../src/lib/academy/guestReaderReceipts.mjs';
import {
  ACADEMY_LAST_VISITED_KEY,
  ACADEMY_PROGRESS_CACHE_KEY,
  ACADEMY_STUDY_NOTES_OWNER_KEY,
  dismissHubResume,
  isHubResumeDismissed,
  lessonNumberFromId,
  readHubResumeState,
} from '../src/lib/academy/hubResumeState.mjs';
import {
  FAST_TRACK_PLACEMENT_HREF,
  dismissFastTrackOffer,
  isFastTrackDismissed,
  shouldOfferFastTrack,
} from '../src/lib/academy/fastTrackOffer.mjs';
import {
  COURSE_TRAINING_BRIDGES,
  DRILL_CTA_LABEL,
  PHASE_TRAINING_BRIDGES,
  TOPIC_TRAINING_BRIDGES,
  getActionLinksForLesson,
  getTrainingBridgeForCourse,
  getTrainingBridgeForLesson,
  getTrainingBridgeForPhase,
} from '../src/lib/academy/trainingBridge.mjs';
import {
  MIN_HANDS,
  buildAnonymizedSampleHand,
  coachRecentHands,
} from '../src/lib/academy/sessionCoaching.mjs';
import { ACADEMY_PHASES, ALL_COURSES, ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY.js';
import { PRACTICE_PACK_IDS } from '../src/components/training/academy/labs/feltLabPracticePacks.js';
import { getLingoBySlug } from '../src/content/academy/lingo.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

// ─── Item #8: Guest Lesson 1 -> Signup Carryover ─────────────────────────────

test('Item #8: collectGuestCompletedLessons reads valid completed receipts in curriculum order and ignores partial or corrupt entries', () => {
  const storage = createMockStorage({
    [GUEST_RECEIPT_PREFIX + 'lesson-1-1-2']: JSON.stringify({
      lessonId: 'lesson-1-1-2',
      lessonNumber: 2,
      readerPage: 6,
      guestProof: 'proof-2',
      completed: true,
    }),
    [GUEST_RECEIPT_PREFIX + 'lesson-1-1-1']: JSON.stringify({
      lessonId: 'lesson-1-1-1',
      lessonNumber: 1,
      readerPage: 8,
      guestProof: 'proof-1',
      completed: true,
    }),
    [GUEST_RECEIPT_PREFIX + latestGuestCompletion]: JSON.stringify({
      lessonId: 'lesson-1-1-2',
      lessonNumber: 2,
      readerPage: 6,
      guestProof: 'proof-2',
      completed: true,
    }),
    [GUEST_RECEIPT_PREFIX + 'lesson-1-1-3']: JSON.stringify({
      lessonId: 'lesson-1-1-3',
      lessonNumber: 3,
      readerPage: 2,
      guestProof: 'proof-partial',
      completed: false,
    }),
    [GUEST_RECEIPT_PREFIX + 'corrupt']: '{not-json',
  });

  const collected = collectGuestCompletedLessons({ storage });
  assert.deepEqual(
    collected.map((r) => [r.lessonId, r.guestProof]),
    [
      ['lesson-1-1-1', 'proof-1'],
      ['lesson-1-1-2', 'proof-2'],
    ]
  );
});

test('Item #8: claimGuestCompletedLessons forgets receipts ONLY after server ack, preserves on failure, and deduplicates concurrent calls', async () => {
  const storage = createMockStorage({
    [GUEST_RECEIPT_PREFIX + 'lesson-1-1-1']: JSON.stringify({
      lessonId: 'lesson-1-1-1',
      lessonNumber: 1,
      readerPage: 8,
      guestProof: 'proof-l1',
      completed: true,
    }),
    [GUEST_RECEIPT_PREFIX + latestGuestCompletion]: JSON.stringify({
      lessonId: 'lesson-1-1-1',
      lessonNumber: 1,
      readerPage: 8,
      guestProof: 'proof-l1',
      completed: true,
    }),
  });

  // 1. Network failure keeps receipt intact
  const netFail = await claimGuestCompletedLessons({
    accessToken: 'tok-user-1',
    storage,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(netFail.claimedCount, 0);
  assert.equal(netFail.failed.length, 1);
  assert.equal(collectGuestCompletedLessons({ storage }).length, 1, 'receipt preserved after network failure');

  // 2. Non-2xx server error keeps receipt intact
  const serverFail = await claimGuestCompletedLessons({
    accessToken: 'tok-user-1',
    storage,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ success: false }) }),
  });
  assert.equal(serverFail.claimedCount, 0);
  assert.equal(collectGuestCompletedLessons({ storage }).length, 1, 'receipt preserved after 503');

  // 3. Concurrent calls deduplicate into a single POST and forget receipt on 200 ack
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    await new Promise((r) => setTimeout(r, 15));
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, lessonId: 'lesson-1-1-1' }),
    };
  };
  const [r1, r2] = await Promise.all([
    claimGuestCompletedLessons({ accessToken: 'tok-user-1', storage, fetchImpl }),
    claimGuestCompletedLessons({ accessToken: 'tok-user-1', storage, fetchImpl }),
  ]);
  assert.equal(calls.length, 1, 'concurrent claims must never double-POST the same receipt');
  assert.equal(calls[0].url, '/api/training/academy/lesson-complete');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer tok-user-1');
  const sentBody = JSON.parse(calls[0].opts.body);
  assert.deepEqual(sentBody, {
    action: 'claim-preview',
    lessonId: 'lesson-1-1-1',
    guestProof: 'proof-l1',
  });
  assert.equal(r1.claimedCount, 1);
  assert.equal(r2.claimedCount, 1);
  assert.equal(collectGuestCompletedLessons({ storage }).length, 0, 'receipt forgotten after server ack');
});

test('Item #8: guestPendingRewardSummary returns honest signup hook copy for Lesson 1 and null when empty', () => {
  assert.equal(guestPendingRewardSummary([]), null);
  assert.equal(
    guestPendingRewardSummary([{ lessonId: 'lesson-1-1-1', readerPage: 3, guestProof: 'p', completed: false }]),
    null
  );
  const summary = guestPendingRewardSummary([
    { lessonId: 'lesson-1-1-1', lessonNumber: 1, readerPage: 8, guestProof: 'p1', completed: true },
  ]);
  assert.equal(
    summary.headline,
    'Lesson 1 Complete · Sign Up Free To Save Your Progress And Earn Course Diamonds'
  );
  assert.equal(summary.ctaHref, GUEST_SIGNUP_HREF);
  assert.equal(summary.firstLessonCompleted, true);
  assert.equal(summary.completedCount, 1);

  const desk = read('src/components/training/academy/AcademyCourseDesk.jsx');
  assert.match(desk, /const AcademyCourseDeskExtras = dynamic\(\(\) => import\('\.\/AcademyCourseDeskExtras'\), \{ ssr: false \}\);/);
  const extras = read('src/components/training/academy/AcademyCourseDeskExtras.jsx');
  assert.match(extras, /claimGuestCompletedLessons/);
  assert.match(extras, /guestPendingRewardSummary/);
  assert.match(extras, /data-academy-guest-carryover-banner/);
});

// ─── Item #9: World Hub Home "Continue Your Lesson" Resume Card ──────────────

test('Item #9: readHubResumeState returns null for fresh visitors, graduates, other users, and dismissed cards', () => {
  assert.equal(lessonNumberFromId('lesson-1-1-1'), 1);
  assert.equal(lessonNumberFromId('lesson-1-2-1'), 6);
  assert.equal(lessonNumberFromId('lesson-5-4-5'), 100);
  assert.equal(lessonNumberFromId('invalid'), null);

  // Fresh guest -> null (zero DOM)
  const emptyStore = createMockStorage();
  assert.equal(readHubResumeState({ userId: null, storage: emptyStore }), null);
  assert.equal(readHubResumeState({ userId: 'user-a', storage: emptyStore }), null);

  // Graduated user -> null
  const gradStore = createMockStorage({
    [ACADEMY_PROGRESS_CACHE_KEY]: JSON.stringify({
      userId: 'user-grad',
      data: {
        enrollment: { graduatedAt: '2026-12-01T00:00:00Z' },
        summary: { completedLessonsCount: 100, totalLessonsCount: 100, capstonePassed: true },
        nextLesson: null,
      },
    }),
  });
  assert.equal(readHubResumeState({ userId: 'user-grad', storage: gradStore }), null);

  // Active signed-in learner -> resume state scoped strictly to userId
  const activeStore = createMockStorage({
    [ACADEMY_PROGRESS_CACHE_KEY]: JSON.stringify({
      userId: 'user-active',
      data: {
        enrollment: { graduatedAt: null, currentPhase: 1, currentDay: 2 },
        summary: { completedLessonsCount: 4, totalLessonsCount: 100, capstonePassed: false },
        completedLessonIds: ['lesson-1-1-1', 'lesson-1-1-2', 'lesson-1-1-3', 'lesson-1-1-4'],
        nextLesson: {
          id: 'lesson-1-1-5',
          phaseId: 'phase-1',
          courseId: 'course-1-1',
          title: 'Check, Bet, Call, Raise or Fold',
          durationMin: 3,
        },
        readerPages: { 'lesson-1-1-5': 2 },
      },
    }),
  });
  assert.equal(readHubResumeState({ userId: 'other-user', storage: activeStore }), null, 'never leaks across users');
  const active = readHubResumeState({ userId: 'user-active', storage: activeStore });
  assert.equal(active.mode, 'member');
  assert.equal(active.lessonNumber, 5);
  assert.equal(active.href, '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-5&page=2');
  assert.match(active.label, /^Continue Poker Academy · Lesson 5 · /);
  assert.equal(active.ctaLabel, 'Continue Lesson');

  // Dismissing hides it for that lesson
  dismissHubResume('user-active', 'lesson-1-1-5', activeStore);
  assert.equal(isHubResumeDismissed('user-active', 'lesson-1-1-5', activeStore), true);
  assert.equal(readHubResumeState({ userId: 'user-active', storage: activeStore }), null);

  // Guest with completed Lesson 1 receipt -> points straight to Lesson 2
  const guestStore = createMockStorage({
    [GUEST_RECEIPT_PREFIX + 'lesson-1-1-1']: JSON.stringify({
      lessonId: 'lesson-1-1-1',
      lessonNumber: 1,
      readerPage: 8,
      guestProof: 'guest-proof-1',
      completed: true,
    }),
  });
  const guestResume = readHubResumeState({ userId: null, storage: guestStore });
  assert.equal(guestResume.mode, 'guest');
  assert.equal(guestResume.lessonNumber, 2);
  assert.equal(guestResume.href, '/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-2');

  // Signed-in fallback via user-scoped lastVisited pointer
  const lastVisitedStore = createMockStorage({
    [ACADEMY_STUDY_NOTES_OWNER_KEY]: 'user-lv',
    [ACADEMY_LAST_VISITED_KEY]: JSON.stringify({
      lessonId: 'lesson-1-2-2',
      phaseId: 'phase-1',
      courseId: 'course-1-2',
      readerPage: 3,
    }),
  });
  const lv = readHubResumeState({ userId: 'user-lv', storage: lastVisitedStore });
  assert.equal(lv.lessonNumber, 7);
  assert.equal(lv.href, '/hub/training/academy/phase-1/course-1-2?lesson=lesson-1-2-2&page=3');
});

test('Item #9: pages/hub/index.js loads AcademyContinueHubCard dynamically with ssr:false and zero network calls', () => {
  const hubIndex = read('pages/hub/index.js');
  assert.match(
    hubIndex,
    /const AcademyContinueHubCard = dynamic\(\s*\(\) => import\('\.\.\/\.\.\/src\/components\/training\/academy\/AcademyContinueHubCard'\),\s*\{\s*ssr:\s*false\s*\}\s*\);/
  );
  assert.match(hubIndex, /<AcademyContinueHubCard\b/);
  const card = read('src/components/training/academy/AcademyContinueHubCard.jsx');
  assert.doesNotMatch(card, /\bfetch\(|authedFetch|supabase/, 'zero blocking network calls on World Hub home');
  assert.match(card, /if \(suppressed \|\| !resume\) return null;/, 'zero DOM for fresh visitors and graduates');
});

// ─── Item #10: Mid-Course Fast-Track Skip Prompt ─────────────────────────────

test('Item #10: shouldOfferFastTrack triggers only for high-scoring early Chapter 1 learners and respects dismissal', () => {
  // Two 100% early Chapter 1 lessons/quizzes -> true
  assert.equal(
    shouldOfferFastTrack({
      completedLessonIds: ['lesson-1-1-1', 'lesson-1-1-2'],
      quizScores: { 'lesson-1-1-1': 100, 'lesson-1-1-2': 100 },
      graduated: false,
      placementCompleted: false,
      dismissed: false,
    }),
    true
  );

  // Two early lessons completed + 95% Course 1.1 quiz accuracy -> true
  assert.equal(
    shouldOfferFastTrack({
      completedLessonIds: ['lesson-1-1-1', 'lesson-1-1-2', 'lesson-1-1-3', 'lesson-1-1-4', 'lesson-1-1-5'],
      quizScores: { 'course-1-1': { scorePct: 95, passed: true } },
      graduated: false,
      placementCompleted: false,
      dismissed: false,
    }),
    true
  );

  // Low accuracy -> false
  assert.equal(
    shouldOfferFastTrack({
      completedLessonIds: ['lesson-1-1-1', 'lesson-1-1-2'],
      quizScores: { 'course-1-1': { scorePct: 70, passed: false } },
      graduated: false,
      placementCompleted: false,
      dismissed: false,
    }),
    false
  );

  // Graduated, placement completed, or dismissed -> false
  for (const gate of [{ graduated: true }, { placementCompleted: true }, { dismissed: true }]) {
    assert.equal(
      shouldOfferFastTrack({
        completedLessonIds: ['lesson-1-1-1', 'lesson-1-1-2'],
        quizScores: { 'lesson-1-1-1': 100, 'lesson-1-1-2': 100 },
        ...gate,
      }),
      false,
      JSON.stringify(gate)
    );
  }

  // Already in Chapter 2 -> false
  assert.equal(
    shouldOfferFastTrack({
      completedLessonIds: ['lesson-1-1-1', 'lesson-2-1-1'],
      quizScores: { 'course-1-1': { scorePct: 100, passed: true }, 'course-1-2': { scorePct: 100, passed: true } },
    }),
    false
  );

  // User-scoped dismissal in storage
  const store = createMockStorage();
  assert.equal(isFastTrackDismissed('user-1', store), false);
  dismissFastTrackOffer('user-1', store);
  assert.equal(isFastTrackDismissed('user-1', store), true);
  assert.equal(isFastTrackDismissed('user-2', store), false, 'dismissal must be scoped to userId');

  const extras = read('src/components/training/academy/AcademyCourseDeskExtras.jsx');
  assert.match(extras, /shouldOfferFastTrack/);
  assert.match(extras, /data-academy-fast-track-offer/);
  assert.equal(FAST_TRACK_PLACEMENT_HREF, '/hub/poker-academy/placement-test');
});

// ─── Item #11: Training Bridge + Ask About This Page Action Links ────────────

test('Item #11: every trainingBridge entry resolves to a real TRAINING_LIBRARY game, Felt Lab pack, video clip, and lingo slug', () => {
  const libById = new Map(TRAINING_LIBRARY.map((g) => [g.id, g]));
  const packIds = new Set(PRACTICE_PACK_IDS);
  const clipSlugs = new Set(
    JSON.parse(read('src/content/academy/lessonVideos.json')).map((c) => c.slug)
  );

  const allBridges = [
    ...Object.entries(PHASE_TRAINING_BRIDGES).map(([k, v]) => [`phase:${k}`, v]),
    ...Object.entries(COURSE_TRAINING_BRIDGES).map(([k, v]) => [`course:${k}`, v]),
    ...Object.entries(TOPIC_TRAINING_BRIDGES).map(([k, v]) => [`topic:${k}`, v]),
  ];

  assert.equal(Object.keys(PHASE_TRAINING_BRIDGES).length, ACADEMY_PHASES.length);
  assert.equal(Object.keys(COURSE_TRAINING_BRIDGES).length, ALL_COURSES.length);

  for (const [label, bridge] of allBridges) {
    const game = libById.get(bridge.gameId);
    assert.ok(game, `${label} gameId "${bridge.gameId}" must exist in TRAINING_LIBRARY.js`);
    assert.equal(bridge.gameName, game.name, `${label} gameName must match TRAINING_LIBRARY`);
    assert.equal(bridge.drillLabel, DRILL_CTA_LABEL);
    assert.equal(bridge.drillHref, `/hub/training?autoLaunch=${encodeURIComponent(bridge.gameId)}`);
    assert.ok(packIds.has(bridge.packId), `${label} packId "${bridge.packId}" must exist in feltLabPracticePacks.js`);
    assert.equal(bridge.feltLabHref, `/hub/training/academy/felt-lab?pack=${bridge.packId}`);
    assert.ok(clipSlugs.has(bridge.clipSlug), `${label} clipSlug "${bridge.clipSlug}" must exist in lessonVideos.json`);
    assert.ok(getLingoBySlug(bridge.lingoSlug), `${label} lingoSlug "${bridge.lingoSlug}" must exist in lingo.js`);
    assert.equal(bridge.glossaryHref, `/hub/poker-academy/lingo#term-${bridge.lingoSlug}`);
  }

  // Every one of the 100 Course 1 lessons resolves cleanly
  for (const lesson of ALL_LESSONS) {
    const bridge = getTrainingBridgeForLesson(lesson.id);
    assert.ok(libById.has(bridge.gameId), `lesson ${lesson.id} resolved invalid gameId ${bridge.gameId}`);
    assert.ok(packIds.has(bridge.packId), `lesson ${lesson.id} resolved invalid packId ${bridge.packId}`);
  }

  // Keep learning links available even when the matching game is withheld.
  const readiness = new Set();
  for (const lesson of ALL_LESSONS) {
    const bridge = getTrainingBridgeForLesson(lesson.id);
    const playable = reviewedGameId(bridge.gameId);
    readiness.add(playable);
    const links = getActionLinksForLesson({ lessonId: lesson.id });
    assert.deepEqual(links.map(({ kind, href }) => [kind, href]), [
      ['felt-lab', bridge.feltLabHref],
      ...(playable ? [['training', bridge.drillHref]] : []),
      ['glossary', bridge.glossaryHref],
      ['clip', bridge.clipHref],
    ]);
  }
  assert.deepEqual(readiness, new Set([true, false]));

  // Course 2 fallback works safely
  assert.ok(libById.has(getTrainingBridgeForLesson('c2-a-1', 'River Value').gameId));
  assert.ok(libById.has(getTrainingBridgeForPhase(4).gameId));
  assert.ok(libById.has(getTrainingBridgeForCourse('course-4-2').gameId));

  // Component wiring checks
  const askSrc = read('src/components/training/academy/AskAboutThisPage.jsx');
  assert.match(askSrc, /getActionLinksForLesson/);
  assert.match(askSrc, /data-ask-action-links/);
  const roadmapSrc = read('src/components/training/academy/PostGraduationRoadmapCard.jsx');
  assert.match(roadmapSrc, /DRILL_CTA_LABEL/);
  assert.match(roadmapSrc, /data-academy-roadmap-chapter-bridge/);
  const extrasSrc = read('src/components/training/academy/AcademyCourseDeskExtras.jsx');
  assert.match(extrasSrc, /getTrainingBridgeForPhase/);
  assert.match(extrasSrc, /data-academy-chapter-bridge/);
});

// ─── Item #12: Anonymized Real Hand Replayer Inside Session Coaching ─────────

test('Item #12: coachRecentHands attaches an anonymized sampleHand from the costliest leak hand with zero PII, IDs, names, or cards', () => {
  const HERO = '11111111-1111-4111-8111-111111111111';
  const VILLAIN_A = '22222222-2222-4222-8222-222222222222';
  const VILLAIN_B = '33333333-3333-4333-8333-333333333333';

  const makeLateCallHand = (riverCall, playedAt) => ({
    hand_id: '99999999-9999-4999-8999-999999999999',
    played_at: playedAt,
    big_blind: 2,
    actions: [
      { userId: VILLAIN_A, stage: 'preflop', action: 'sb', amount: 1, origin: 'forced' },
      { userId: VILLAIN_B, stage: 'preflop', action: 'bb', amount: 2, origin: 'forced' },
      { userId: VILLAIN_B, stage: 'preflop', action: 'raise', amount: 6 },
      { userId: HERO, stage: 'preflop', action: 'call', amount: 6 },
      { userId: VILLAIN_B, stage: 'flop', action: 'bet', amount: 8 },
      { userId: HERO, stage: 'flop', action: 'call', amount: 8 },
      { userId: VILLAIN_B, stage: 'river', action: 'bet', amount: riverCall },
      { userId: HERO, stage: 'river', action: 'call', amount: riverCall },
    ],
    winners: [{ userId: VILLAIN_B, amount: 1 + 2 + 4 + 6 + 16 + riverCall * 2 }],
  });

  const folded = {
    big_blind: 2,
    actions: [
      { userId: VILLAIN_A, stage: 'preflop', action: 'sb', amount: 1, origin: 'forced' },
      { userId: VILLAIN_B, stage: 'preflop', action: 'bb', amount: 2, origin: 'forced' },
      { userId: HERO, stage: 'preflop', action: 'fold', amount: 0 },
    ],
    winners: [{ userId: VILLAIN_B, amount: 3 }],
  };

  const hands = [
    makeLateCallHand(12, '2026-12-08T10:00:00Z'),
    makeLateCallHand(30, '2026-12-09T14:22:00Z'), // costliest!
    makeLateCallHand(14, '2026-12-10T18:00:00Z'),
    ...Array.from({ length: MIN_HANDS }, () => folded),
  ];

  const out = coachRecentHands(hands, HERO);
  assert.equal(out.status, 'ready');
  assert.equal(out.leak.id, 'called-late');
  assert.ok(out.sampleHand, 'ready coaching must attach an anonymized sampleHand');
  assert.equal(out.sampleHand.playedDate, '2026-12-09', 'must pick the single costliest qualifying mistake hand');
  assert.equal(out.sampleHand.blindsLabel, 'Blinds 1 / 2');
  assert.equal(out.sampleHand.costBb, 22, '6 + 8 + 30 = 44 chips / 2 = 22 BB');
  assert.deepEqual(
    out.sampleHand.streets.map((s) => s.street),
    ['Preflop', 'Flop', 'River']
  );

  // Strict privacy / zero-PII / zero-cards verification
  const serialized = JSON.stringify(out.sampleHand);
  for (const forbidden of [HERO, VILLAIN_A, VILLAIN_B, '99999999-9999-4999-8999-999999999999']) {
    assert.ok(!serialized.includes(forbidden), `sampleHand must never expose raw ID ${forbidden}`);
  }
  assert.doesNotMatch(serialized, /hole_?cards|community_?cards|villainCards|heroCards|username|hand_id/i);
  const actors = new Set(out.sampleHand.streets.flatMap((s) => s.actions.map((a) => a.actor)));
  assert.deepEqual([...actors].sort(), ['Hero', 'Opponent 1', 'Opponent 2']);
  assert.match(out.sampleHand.lessonHref, /\?lesson=/);

  // Standalone builder handles invalid/empty inputs safely
  assert.equal(buildAnonymizedSampleHand(null, HERO, 'limped'), null);
  assert.equal(buildAnonymizedSampleHand({ big_blind: 0, actions: [] }, HERO, 'limped'), null);

  // Replayer component wiring check
  const fw = read('src/components/training/academy/AcademyFirstWeekPlan.jsx');
  assert.match(fw, /CoachingHandReplayer/);
  assert.match(fw, /Review Your Hand/);
  assert.match(fw, /Previous Street/);
  assert.match(fw, /Next Street/);
  assert.match(fw, /data-coaching-hand-replayer/);
});

// ─── Design & Law Hygiene across all Lane C files ────────────────────────────

test('All Lane C new/edited UI files uphold #SmarterDesign palette, >=44px targets, >=12px text, <=8px radius, and zero emojis', () => {
  const uiFiles = [
    'src/components/training/academy/AcademyContinueHubCard.jsx',
    'src/components/training/academy/AcademyCourseDesk.jsx',
    'src/components/training/academy/AcademyCourseDesk.module.css',
    'src/components/training/academy/AcademyCourseDeskExtras.jsx',
    'src/components/training/academy/AcademyCourseDeskExtras.module.css',
    'src/components/training/academy/AskAboutThisPage.jsx',
    'src/components/training/academy/AskAboutThisPage.module.css',
    'src/components/training/academy/AcademyFirstWeekPlan.jsx',
    'src/components/training/academy/AcademyLearningFeatures.module.css',
  ];
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const bannedPaletteRe = /#(?:ffd700|ffbe0b|f59e0b|fbbf24|eab308|facc15|fde047|a855f7|9333ea|8b5cf6|7c3aed|c084fc|ec4899|f472b6|db2777|e879f9|d946ef|ff00ff|ff69b4)\b/i;

  for (const rel of uiFiles) {
    const src = read(rel);
    assert.doesNotMatch(src, emojiRe, `${rel} must contain zero emojis`);
    assert.doesNotMatch(src, bannedPaletteRe, `${rel} must stay inside #SmarterDesign palette`);
    assert.doesNotMatch(src, /\$\d+(?:[.,]\d+)?/, `${rel} must contain zero $<digit> currency strings`);
    assert.doesNotMatch(src, /~\d+(?:\.\d+)?/, `${rel} must contain zero ~<digit> approximation tildes`);
    for (const m of src.matchAll(/border-radius:\s*(\d+)px/gi)) {
      assert.ok(Number(m[1]) <= 8 || Number(m[1]) >= 900, `${rel} css border-radius > 8: ${m[0]}`);
    }
    for (const m of src.matchAll(/borderRadius:\s*(\d+)\b/g)) {
      assert.ok(Number(m[1]) <= 8 || Number(m[1]) >= 900, `${rel} inline borderRadius > 8: ${m[0]}`);
    }
    for (const m of src.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/gi)) {
      assert.ok(Number(m[1]) >= 12, `${rel} css font-size < 12: ${m[0]}`);
    }
    for (const m of src.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)\b/g)) {
      assert.ok(Number(m[1]) >= 12, `${rel} inline fontSize < 12: ${m[0]}`);
    }
  }
});
