import assert from 'node:assert/strict';
import test from 'node:test';
import { courseLabRun, addCompletedCourseLabs } from '../src/lib/academy/courseLabResult.mjs';
import {
  OFFLINE_QUEUE_KEY, getOfflineCompletionQueue, queueOfflineLessonCompletion, flushOfflineCompletionQueue,
} from '../src/lib/academy/offlineCache.js';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';

const context = { courseId: 'course-1-1', phaseId: 'phase-1', labId: 'chip-stack-speed' };

test('a lab records observed answers, never a made-up perfect score or streak', () => {
  for (const invalid of [null, {}, { answered: 7 }, { correctCount: 3, totalCount: 2 }]) {
    assert.equal(courseLabRun(invalid, context), null);
  }
  const run = courseLabRun({ correctCount: 1, totalCount: 4, accuracyPct: 100, mode: 'bb', completed: false }, context);
  assert.equal(run.accuracyPct, 25);
  assert.equal(run.bestStreak, 0);
  assert.equal(run.metadata.completed, false);
  assert.equal(run.mode, 'bb');
});

test('a shared practice lab credits only its actual course and preserves older course receipts', () => {
  const result = {};
  addCompletedCourseLabs(result, [
    { lab_id: 'chip-stack-speed', metadata: { source: 'course_player', courseId: 'course-1-1' } },
    { lab_id: 'chip-stack-speed', metadata: { source: 'course_player', courseId: 'course-2-4', completed: false } },
    { lab_id: 'felt-lab-orbit', metadata: { source: 'course_player', courseId: 'course-5-4', courseLabId: 'felt-lab' } },
    { lab_id: 'chip-stack-speed', metadata: {} },
  ]);
  assert.deepEqual(result, { 'course-1-1': ['chip-stack-speed'], 'course-5-4': ['felt-lab'] });
});

test('each displayed stack uses a playable chip denomination and each card is unique within a deal', () => {
  for (const lesson of Object.values(ALL_LESSON_CONTENT)) {
    for (const section of lesson.sections) {
      for (const chip of section.chips || []) {
        assert.ok([1, 5, 25, 100, 500, 1000].includes(chip.denomination), lesson.id);
        assert.ok(Number.isInteger(chip.count) && chip.count > 0, lesson.id);
      }
      if (section.cards && !Array.isArray(section.cards)) {
        const dealt = ['hero','board','villain'].flatMap(key => section.cards[key] || []);
        assert.equal(new Set(dealt).size, dealt.length, lesson.id);
      }
    }
  }
});

function storageFixture(t) {
  const entries = new Map();
  const storage = {
    get length() { return entries.size; },
    key: index => [...entries.keys()][index],
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
  t.mock.method(storage, 'setItem');
  const original = globalThis.window;
  globalThis.window = { localStorage: storage };
  t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original; });
  return storage;
}

test('unavailable local storage never reports that an offline lesson was queued', t => {
  const storage = storageFixture(t);
  storage.setItem.mock.mockImplementation(() => { throw new Error('quota'); });
  assert.deepEqual(queueOfflineLessonCompletion({ lessonId: 'lesson-1-1-1' }, 'user-a'), []);
});

test('legacy queue migration and simultaneous replay retain other lessons and other accounts', async t => {
  const storage = storageFixture(t);
  storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify({ userId: 'a', items: [{ lessonId: 'first', labCompleted: false, queuedAt: '2026-01-01' }] }));
  queueOfflineLessonCompletion({ lessonId: 'private' }, 'b');
  let calls = 0;
  const fetch = async () => {
    calls++;
    queueOfflineLessonCompletion({ lessonId: 'next' }, 'a');
    queueOfflineLessonCompletion({ lessonId: 'first', labCompleted: true }, 'a');
    return { ok: true, json: async () => ({ success: true, userId: 'a' }) };
  };
  const flush = () => flushOfflineCompletionQueue(fetch, 'a', () => 'a');
  const [first, second] = await Promise.all([flush(), flush()]);
  assert.equal(calls, 1);
  assert.equal(first.flushedCount, 1);
  assert.deepEqual(first, second);
  assert.deepEqual(getOfflineCompletionQueue('b').map(x => x.lessonId), ['private']);
  assert.equal(getOfflineCompletionQueue('a').length, 2);
  assert.equal(getOfflineCompletionQueue('a').find(x => x.lessonId === 'first').labCompleted, true);
  await flushOfflineCompletionQueue(() => assert.fail('wrong account replay'), 'a', () => 'b');
  assert.equal(getOfflineCompletionQueue('a').length, 2);
});

import { foundationDrillState } from '../src/lib/academy/foundationPractice.mjs';
import { feltWagerLimits } from '../src/lib/academy/feltWagers.mjs';

test('guided hands reveal only known cards, resolve exactly five, and distinguish returned from won chips', () => {
  assert.equal(foundationDrillState('showdown').showOpponent, false);
  const reveal = foundationDrillState('showdown', 'reveal', 'A');
  assert.equal(reveal.correct, true);
  assert.deepEqual(new Set(reveal.winningCards), new Set(['As', 'Ac', 'Kd', 'Qd', '8h']));
  const split = foundationDrillState('split', 'reveal', 'split');
  assert.equal(split.correct, true);
  assert.deepEqual(new Set(split.winningCards), new Set(split.board));
  assert.equal(foundationDrillState('check', 'reveal', 'check').pot, 4);
  assert.equal(foundationDrillState('check', 'reveal', 'raise').pot, 8);
  assert.equal(foundationDrillState('fold', 'reveal', 'fold').showOpponent, false);
  assert.equal(foundationDrillState('fold', 'reveal', 'fold').pot, 20);
  assert.equal(foundationDrillState('fold', 'replay', 'fold').judgment.winner, 'A');
  assert.equal(foundationDrillState('fold', 'reveal', 'call').pot, 140);
  assert.equal(foundationDrillState('uncalled', 'reveal', 'twenty').pot, 12);
  assert.equal(foundationDrillState('fold', 'replay', 'invalid').showOpponent, false);
});

test('calling and raising use posted chips, the last raise and effective stacks', () => {
  assert.deepEqual(feltWagerLimits({heroStack: 98, villainStack: 94, posted: 2, opponentBet: 6, preflop: true}),
    {call: 4, minimum: 10, maximum: 100, canRaise: true});
  assert.deepEqual(feltWagerLimits({heroStack: 9, villainStack: 45, opponentBet: 12}),
    {call: 9, minimum: 9, maximum: 9, canRaise: false});
  assert.deepEqual(feltWagerLimits({heroStack: 47, villainStack: 0, opponentBet: 8}),
    {call: 8, minimum: 8, maximum: 8, canRaise: false});
});

test('a lost endless-practice receipt can be recovered only by its owner with identical results', async () => {
  const { storePracticeRun, validPracticeRunId } = await import('../src/lib/academy/storePracticeRun.mjs');
  const id = '00000000-0000-4000-a000-000000000001';
  assert.equal(validPracticeRunId(id), true);
  assert.equal(validPracticeRunId('bad'), false);
  const values = { user_id: 'learner', lab_id: 'felt-lab', metadata: { hands: 2 }, created_at: 'first' };
  let stored;
  const db = { from() { return {
    insert(row) { return { select() { return { async maybeSingle() {
      if (stored) return { error: { code: '23505' } };
      stored = row;
      return { data: row };
    } }; } }; },
    select() {
      const filters = {};
      return { eq(key, value) { filters[key] = value; return this; }, async maybeSingle() {
        return { data: stored.id === filters.id && stored.user_id === filters.user_id ? stored : null };
      } };
    },
  }; } };
  assert.equal((await storePracticeRun(db, values, id)).id, id);
  assert.equal((await storePracticeRun(db, { ...values, created_at: 'retry' }, id)).id, id);
  assert.equal(await storePracticeRun(db, { ...values, metadata: { hands: 3 } }, id), null);
  assert.equal(await storePracticeRun(db, { ...values, user_id: 'other' }, id), null);
  assert.deepEqual(stored, { ...values, id });
});

test('the home action follows earned lesson progress for guests and signed-in learners', async () => {
  const { courseContinuation } = await import('../src/lib/academy/courseContinuation.mjs');
  const { ALL_LESSONS, ACADEMY_PHASES } = await import('../src/content/academy/curriculum.js');
  const [first, second, third] = ALL_LESSONS;
  const lastVisited = { phaseId: first.phaseId, courseId: first.courseId, lessonId: first.id, tab: 'lesson' };
  const guest = previewedLessons => courseContinuation({ signedIn: false, lastVisited, guestProgress: { previewedLessons } });
  const fresh = courseContinuation({ signedIn: false });
  assert.equal(fresh.label, 'Start My First Lesson');
  assert.equal(fresh.lesson.id, first.id);
  assert.equal(fresh.isFirstLesson, true);
  assert.equal(guest([]).label, 'Continue Learning');
  const labOnly = { ...lastVisited, tab: 'lab' };
  assert.equal(courseContinuation({ signedIn: false, lastVisited: labOnly }).isFirstLesson, true);
  const afterLab = courseContinuation({ signedIn: false, lastVisited: { ...labOnly, lastReadLessonId: second.id } });
  assert.equal(afterLab.label, 'Start My First Lesson');
  assert.equal(afterLab.lesson.id, first.id);
  assert.match(guest([first.id]).href, /lesson=lesson-1-1-2$/);
  const signIn = guest([first.id, second.id, third.id, 'unknown']);
  assert.equal(signIn.label, 'Sign In To Continue');
  assert.match(new URL(signIn.href, 'https://example.org').searchParams.get('redirect'), /lesson=lesson-1-1-3$/);
  const signed = (completedLessonIds, other = {}) => courseContinuation({
    signedIn: true,
    lastVisited: { ...lastVisited, tab: 'lab' },
    progress: { completedLessonIds, ...other },
  });
  const next = signed([first.id]);
  assert.match(next.href, /lesson=lesson-1-1-2$/);
  assert.ok(next.copy.includes(second.title));
  const firstChapterIds = ALL_LESSONS.filter(item => item.phaseNumber === 1).map(item => item.id);
  const passedCourses = Object.fromEntries(ACADEMY_PHASES.flatMap(phase => phase.courses.map(course => [course.id, { passed: true }])));
  assert.match(signed(firstChapterIds).href, /exam\/course-1-1$/);
  assert.match(signed(firstChapterIds, { bestScoresByTarget: passedCourses }).href, /exam\/phase-1$/);
  const allIds = ALL_LESSONS.map(item => item.id);
  const priorExams = { ...passedCourses, ...Object.fromEntries(ACADEMY_PHASES.map(phase => [phase.examId, { passed: true }])) };
  assert.match(signed(allIds, { bestScoresByTarget: priorExams }).href, /exam\/capstone$/);
  const graduate = signed(allIds, { bestScoresByTarget: { ...priorExams, capstone: { passed: true } } });
  assert.equal(graduate.title, 'Poker Academy Complete');
  assert.match(graduate.href, /lesson=lesson-1-1-1$/);
});

test('Home remembers the exact unfinished teaching page across lab visits and older bookmarks', async t => {
  const { loadLastVisited, saveLastVisited } = await import('../src/lib/academy/academyPrefs.js');
  const { courseContinuation } = await import('../src/lib/academy/courseContinuation.mjs');
  const { ALL_LESSONS } = await import('../src/content/academy/curriculum.js');
  const [first, second] = ALL_LESSONS;
  const storage = storageFixture(t);
  const guestKey = 'guest-reading', memberKey = 'member-reading';
  const visit = { phaseId: first.phaseId, courseId: first.courseId, lessonId: first.id, tab: 'lesson' };
  const resume = (key, extra) => courseContinuation({ signedIn: false, ...extra, lastVisited: loadLastVisited(key) });

  storage.setItem(guestKey, JSON.stringify(visit));
  assert.match(resume(guestKey).href, /lesson=lesson-1-1-1$/);
  saveLastVisited({ ...visit, readerPage: 3 }, guestKey);
  saveLastVisited({ ...visit, lessonId: second.id, readerPage: 2 }, memberKey);
  assert.match(resume(guestKey).href, /lesson=lesson-1-1-1&step=3$/);
  assert.match(resume(memberKey, { signedIn: true, progress: { completedLessonIds: [first.id], readerPages: { [second.id]: 2 } } }).href, /lesson=lesson-1-1-2&step=2$/);

  for (const labId of ['chip-stack-speed', 'felt-lab']) {
    saveLastVisited({ ...visit, lessonId: second.id, tab: 'lab', labId }, guestKey);
    assert.match(resume(guestKey).href, /lesson=lesson-1-1-1&step=3$/);
  }
  const completed = resume(guestKey, { guestProgress: { previewedLessons: [first.id] } });
  assert.match(completed.href, /lesson=lesson-1-1-2$/);
  assert.match(resume(memberKey, { signedIn: true, progress: { completedLessonIds: [first.id], readerPages: { [second.id]: 2 } } }).href, /lesson=lesson-1-1-2&step=2$/);
});

test('all lessons and assessments open in order, preserve adjacent review and stop at the first missing credit', async () => {
  const { academyCourseOrder } = await import('../src/lib/academy/courseOrder.mjs');
  const { courseContinuation } = await import('../src/lib/academy/courseContinuation.mjs');
  const { ACADEMY_PHASES } = await import('../src/content/academy/curriculum.js');
  const completed = [];
  const passed = {};
  const route = [];
  for (const phase of ACADEMY_PHASES) {
    for (const course of phase.courses) {
      route.push(...course.lessons.map(lesson => lesson.id), course.id);
    }
    route.push(phase.examId);
  }
  route.push('capstone');
  assert.equal(route.length, 126);
  for (const [index, id] of route.entries()) {
    const order = academyCourseOrder(completed, passed);
    const eligible = unit => unit.startsWith('lesson-') ? order.canReadLesson(unit) : order.canTakeAssessment(unit);
    assert.equal(order.next.id, id);
    assert.equal(eligible(id), true);
    for (const future of route.slice(index + 1)) assert.equal(eligible(future), false);
    if (index) {
      assert.equal(order.previousUnit(id).id, route[index - 1]);
      assert.equal(order.nextAfter(route[index - 1]).id, id);
    } else assert.equal(order.previousUnit(id), null);
    if (id.startsWith('lesson-')) completed.push(id);
    else passed[id] = { passed: true };
  }
  assert.equal(academyCourseOrder(completed, passed).next.kind, 'complete');
  const legacy = academyCourseOrder([route[3]], { [route[6]]: { passed: false } });
  assert.equal(legacy.canReadLesson(route[3]), true);
  assert.equal(legacy.nextAfter(route[3]).id, route[0]);
  const returned = courseContinuation({ signedIn: true, progress: { readerPages: { [route[0]]: 3 } } });
  assert.equal(returned.label, 'Continue Learning');
  assert.match(returned.href, /step=3$/);
});
