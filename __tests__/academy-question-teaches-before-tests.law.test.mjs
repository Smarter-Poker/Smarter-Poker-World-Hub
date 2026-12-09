// LAW: a graded Academy question never uses a glossary word the course has not taught yet.
//
// A beginner who has read the lessons up to a question's reviewLessonId must be able to
// read every glossary term in that question. A term counts as taught by a lesson when it
// is in the lesson's lingoSlugs or appears in the lesson's own text. Glossary words are
// found exactly the way the Academy inline lingo highlighter finds them, by running the
// highlighter's own matcher (lifted from InlineLingoHighlighter.jsx below), so the words
// this law checks are the words a learner sees underlined.
//
// Scope of what may already be taught:
//   - course quiz: every lesson up to the question's review lesson or the end of its
//     course, whichever is later (a quiz is taken after the whole course);
//   - phase exam: every lesson up to the end of that phase;
//   - placement and capstone: any lesson in the course (they sit outside the order), but
//     the term must still be taught somewhere.
// Fix a failing question by rewording it in plain language or by pointing it at the
// lesson that teaches the term. Do not add a glossary term to the allowlist below unless
// it is an everyday English word that collides with a glossary entry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ACADEMY_LINGO } from '../src/content/academy/lingo.js';
import { ALL_LESSONS } from '../src/content/academy/curriculum.js';
import { PHASE_1_LESSONS } from '../src/content/academy/phases/phase1.js';
import { PHASE_2_LESSONS } from '../src/content/academy/phases/phase2.js';
import { PHASE_3_LESSONS } from '../src/content/academy/phases/phase3.js';
import { PHASE_4_LESSONS } from '../src/content/academy/phases/phase4.js';
import { PHASE_5_LESSONS } from '../src/content/academy/phases/phase5.js';
import {
  ALL_ACADEMY_QUESTIONS,
  CAPSTONE_QUESTIONS,
  COURSE_QUIZ_BANKS,
  PHASE_EXAM_BANKS,
  PLACEMENT_QUESTIONS,
} from '../src/content/academy/questionBank.server.js';

// Everyday English words that collide with a glossary phrase. Each needs a reason.
const EVERYDAY_WORDS = Object.freeze({
  turn: 'Also means whose turn it is to act ("your turn"), which every lesson uses from the first hand.',
});

// ─── The highlighter's own matcher ──────────────────────────────────────────

function loadHighlighterMatcher() {
  const source = readFileSync(
    new URL('../src/components/training/academy/InlineLingoHighlighter.jsx', import.meta.url),
    'utf8',
  );
  const start = source.indexOf('function escapeRegexChars');
  const end = source.indexOf('let cachedMatcher');
  assert.ok(start >= 0 && end > start, 'InlineLingoHighlighter.jsx no longer defines buildLingoMatcher where this law expects it');
  const body = source.slice(start, end);
  assert.match(body, /function buildLingoMatcher\(/);
  // The extracted block is plain JavaScript: two helper functions, no JSX and no imports.
  return new Function(`${body}\nreturn buildLingoMatcher;`)();
}

const buildLingoMatcher = loadHighlighterMatcher();
const matcher = buildLingoMatcher(ACADEMY_LINGO);

function glossaryTermsIn(text) {
  const found = new Map();
  const re = new RegExp(matcher.regex.source, matcher.regex.flags);
  for (const match of String(text).matchAll(re)) {
    const phrase = match[0].toLowerCase();
    if (Object.hasOwn(EVERYDAY_WORDS, phrase)) continue;
    const item = matcher.phraseMap.get(phrase);
    if (item && !found.has(item.slug)) found.set(item.slug, match[0]);
  }
  return found;
}

// ─── What each lesson teaches ───────────────────────────────────────────────

const LESSON_CONTENT = { ...PHASE_1_LESSONS, ...PHASE_2_LESSONS, ...PHASE_3_LESSONS, ...PHASE_4_LESSONS, ...PHASE_5_LESSONS };

function lessonStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => lessonStrings(item, out));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'id' || key === 'lingoSlugs') continue;
      lessonStrings(item, out);
    }
  }
  return out;
}

const ORDER = ALL_LESSONS.map((lesson) => lesson.id);
const META = new Map(ALL_LESSONS.map((lesson) => [lesson.id, lesson]));

function taughtByLesson(id) {
  const lesson = LESSON_CONTENT[id];
  const taught = new Set(lesson?.lingoSlugs || []);
  const text = [...lessonStrings(lesson), META.get(id)?.title || ''].join('\n');
  for (const slug of glossaryTermsIn(text).keys()) taught.add(slug);
  return taught;
}

const TAUGHT_THROUGH = [];
{
  const running = new Set();
  for (const id of ORDER) {
    for (const slug of taughtByLesson(id)) running.add(slug);
    TAUGHT_THROUGH.push(new Set(running));
  }
}
const TAUGHT_ANYWHERE = TAUGHT_THROUGH[TAUGHT_THROUGH.length - 1];

function lastIndexWhere(predicate) {
  let last = -1;
  ORDER.forEach((id, index) => { if (predicate(META.get(id))) last = index; });
  return last;
}

function questionText(question) {
  return [
    question.prompt,
    ...question.options.map((option) => option.label),
    question.explanation,
    question.visual?.caption || '',
  ].join('\n');
}

function untaughtTerms(question, taught) {
  return [...glossaryTermsIn(questionText(question))]
    .filter(([slug]) => !taught.has(slug))
    .map(([slug, word]) => `${slug} ("${word}")`);
}

// Returns one line per question that uses a glossary term its learner has not met yet.
function findViolations({ placement, courseBanks, phaseBanks, capstone }) {
  const problems = [];
  const report = (question, scope, taught) => {
    const terms = untaughtTerms(question, taught);
    if (terms.length) problems.push(`${question.id} [${scope}, review ${question.reviewLessonId}]: ${terms.join(', ')}`);
  };
  for (const question of placement) report(question, 'placement', TAUGHT_ANYWHERE);
  for (const question of capstone) report(question, 'capstone', TAUGHT_ANYWHERE);
  for (const [courseId, questions] of Object.entries(courseBanks)) {
    const courseEnd = lastIndexWhere((lesson) => lesson.courseId === courseId);
    for (const question of questions) {
      const review = ORDER.indexOf(question.reviewLessonId);
      report(question, courseId, TAUGHT_THROUGH[Math.max(review, courseEnd)]);
    }
  }
  for (const [phaseId, questions] of Object.entries(phaseBanks)) {
    const phaseEnd = lastIndexWhere((lesson) => lesson.phaseId === phaseId);
    for (const question of questions) {
      const review = ORDER.indexOf(question.reviewLessonId);
      report(question, phaseId, TAUGHT_THROUGH[Math.max(review, phaseEnd)]);
    }
  }
  return problems;
}

// ─── The law ────────────────────────────────────────────────────────────────

test('the law reads the real glossary, the real lessons and every graded question', () => {
  assert.ok(matcher.regex instanceof RegExp);
  assert.ok(matcher.phraseMap.size > 100, `only ${matcher.phraseMap.size} glossary phrases matched`);
  assert.equal(ORDER.length, 100);
  for (const id of ORDER) assert.ok(LESSON_CONTENT[id], `${id} has no lesson content`);
  assert.equal(ALL_ACADEMY_QUESTIONS.length, 316);
  for (const question of ALL_ACADEMY_QUESTIONS) {
    assert.ok(META.has(question.reviewLessonId), `${question.id} reviews unknown lesson ${question.reviewLessonId}`);
  }
  // Every allowlisted word must still be a glossary phrase, or the entry is dead weight.
  for (const word of Object.keys(EVERYDAY_WORDS)) {
    assert.ok(matcher.phraseMap.has(word), `"${word}" is no longer a glossary phrase; drop it from EVERYDAY_WORDS`);
    assert.ok(EVERYDAY_WORDS[word].length > 20, `"${word}" needs a real reason`);
  }
});

test('course quizzes and phase exams review a lesson inside their own course or phase', () => {
  for (const [courseId, questions] of Object.entries(COURSE_QUIZ_BANKS)) {
    for (const question of questions) {
      assert.equal(META.get(question.reviewLessonId)?.courseId, courseId, `${question.id} reviews a lesson outside ${courseId}`);
    }
  }
  for (const [phaseId, questions] of Object.entries(PHASE_EXAM_BANKS)) {
    for (const question of questions) {
      assert.equal(META.get(question.reviewLessonId)?.phaseId, phaseId, `${question.id} reviews a lesson outside ${phaseId}`);
    }
  }
});

test('every graded question uses only glossary terms already taught by its point in the course', () => {
  const problems = findViolations({
    placement: PLACEMENT_QUESTIONS,
    courseBanks: COURSE_QUIZ_BANKS,
    phaseBanks: PHASE_EXAM_BANKS,
    capstone: CAPSTONE_QUESTIONS,
  });
  assert.deepEqual(problems, [], `Questions using glossary terms before the lessons teach them:\n${problems.join('\n')}`);
});

test('the checker catches a question that uses a term before its lesson', () => {
  const early = (id, text) => ({
    id,
    reviewLessonId: 'lesson-1-1-2',
    prompt: text,
    options: [{ id: 'a', label: 'Fold' }, { id: 'b', label: 'Call' }],
    explanation: 'Plain words only.',
  });
  // Shapes of real pre-fix questions: an overbet in placement before any lesson taught it,
  // pot odds in a first-day quiz (taught in Phase 3), and a phase 1 exam that said Hero/Villain.
  const problems = findViolations({
    placement: [{ ...early('probe-placement', 'Overbet 150% pot to force out every pair.'), reviewLessonId: 'lesson-4-2-2' }],
    courseBanks: { 'course-1-1': [early('probe-course', 'Check your pot odds before you call.')] },
    phaseBanks: { 'phase-1': [{ ...early('probe-exam', 'Hero has 75 chips and Villain has 250.'), reviewLessonId: 'lesson-1-3-4' }] },
    capstone: [],
  });
  assert.equal(problems.length, 3, problems.join('\n'));
  assert.match(problems[0], /^probe-placement .*overbet/);
  assert.match(problems[1], /^probe-course .*pot-odds/);
  assert.match(problems[2], /^probe-exam .*hero.*villain/);
  // A term the same lesson teaches passes: lesson 1-1-2 teaches showdown.
  assert.deepEqual(findViolations({
    placement: [], phaseBanks: {}, capstone: [],
    courseBanks: { 'course-1-1': [early('probe-taught', 'Who wins at showdown?')] },
  }), []);
});
