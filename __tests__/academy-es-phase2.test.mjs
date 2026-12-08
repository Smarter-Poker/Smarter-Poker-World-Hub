// Spanish Poker Academy, Phase 2: structural parity with the English source.
// The Spanish lesson and graded-question files must mirror every translatable
// English string (same keys, same array lengths, same order), keep card codes,
// card symbols and numbers exactly, and never use em or en dashes, emoji or
// the word "bot".
import assert from 'node:assert/strict';
import test from 'node:test';
import { LESSON_SLOTS } from '../src/content/academy/lessonRegistry.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import {
  CAPSTONE_QUESTIONS,
  COURSE_QUIZ_BANKS,
  PHASE_EXAM_BANKS,
} from '../src/content/academy/questionBank.server.js';
import { LESSONS_ES_PHASE_2 } from '../src/content/academy/es/lessons.phase2.es.mjs';
import { QUESTIONS_ES_PHASE_2 } from '../src/content/academy/es/questions.phase2.es.mjs';

const PHASE_SLOTS = LESSON_SLOTS.filter(slot => slot.id.startsWith('lesson-2-'));
const PHASE_TOPICS = PHASE_SLOTS.map(slot => slot.topic);
const TOPIC_SET = new Set(PHASE_TOPICS);

// Strings in the English lesson that are data, not prose: card codes, seat
// abbreviations, link targets and ids. They are not repeated in Spanish.
const NON_TRANSLATABLE_PATHS = [
  /\.cards\.(hero|board)$/,
  /\.tableHighlight\.(seats|active)$/,
  /\.actionLinks\[\d+\]\.href$/,
  /^\.(id|lingoSlugs)$/,
];

function isDataPath(path) {
  return NON_TRANSLATABLE_PATHS.some(pattern => pattern.test(path.replace(/\[\d+\]$/, '')));
}

// The English translatable shape: only string leaves, arrays and objects that
// contain at least one translatable string.
function translatableShape(value, path = '') {
  if (typeof value === 'string') return isDataPath(path) ? undefined : value;
  if (Array.isArray(value)) {
    if (isDataPath(path)) return undefined;
    const items = value.map((item, index) => translatableShape(item, `${path}[${index}]`));
    return items.some(item => item !== undefined) ? items : undefined;
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      const shaped = translatableShape(item, `${path}.${key}`);
      if (shaped !== undefined) out[key] = shaped;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return undefined;
}

function englishLesson(topic) {
  const slot = PHASE_SLOTS.find(item => item.topic === topic);
  return translatableShape(getLessonContent(slot.id));
}

const DIGITS = /\d+(?:\.\d+)?/g;
const CARD_SYMBOLS = /(?:10|[2-9TJQKA])[♠♥♦♣]/g;
// Hand codes with a broadway rank (AKs, QJo, KK, A9s); all-digit codes such as
// 87s are already covered by the number check.
const HAND_CODES = /\b(?=[2-9]?[TJQKA])[2-9TJQKA]{2}[so]?\b/g;
const CARD_CODES = /\b[2-9TJQKA][shdc](?:\s+[2-9TJQKA][shdc])+\b/g;
const tokens = (text, pattern) => (text.match(pattern) || []).sort();

function assertSameShape(en, es, path) {
  if (typeof en === 'string') {
    assert.equal(typeof es, 'string', `${path} must be a string`);
    assert.ok(es.trim().length > 0, `${path} must not be empty`);
    assert.deepEqual(tokens(es, DIGITS), tokens(en, DIGITS), `${path} must keep every number`);
    assert.deepEqual(tokens(es, CARD_SYMBOLS), tokens(en, CARD_SYMBOLS), `${path} must keep every card`);
    assert.deepEqual(tokens(es, HAND_CODES), tokens(en, HAND_CODES), `${path} must keep every hand code`);
    assert.deepEqual(tokens(es, CARD_CODES), tokens(en, CARD_CODES), `${path} must keep every card code`);
    return;
  }
  if (Array.isArray(en)) {
    assert.ok(Array.isArray(es), `${path} must be an array`);
    assert.equal(es.length, en.length, `${path} must have ${en.length} items`);
    en.forEach((item, index) => {
      if (item === undefined) return;
      assertSameShape(item, es[index], `${path}[${index}]`);
    });
    return;
  }
  assert.ok(es && typeof es === 'object' && !Array.isArray(es), `${path} must be an object`);
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort(), `${path} must have the English keys`);
  for (const key of Object.keys(en)) assertSameShape(en[key], es[key], `${path}.${key}`);
}

function allStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach(item => allStrings(item, out));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => allStrings(item, out));
  return out;
}

function assertCleanCopy(strings, label) {
  for (const text of strings) {
    assert.ok(!/[–—]/.test(text), `${label}: no em or en dashes: ${text}`);
    const withoutSuits = text.replace(/[♠♥♦♣×]/g, '');
    assert.ok(!/\p{Extended_Pictographic}/u.test(withoutSuits), `${label}: no emoji: ${text}`);
    assert.ok(!/(?<!\p{L})bots?(?!\p{L})/iu.test(text), `${label}: AI players are horses: ${text}`);
  }
}

test('every Phase 2 topic has a Spanish lesson, in course order, and nothing else', () => {
  assert.equal(PHASE_TOPICS.length, 20);
  assert.deepEqual(Object.keys(LESSONS_ES_PHASE_2), PHASE_TOPICS);
  assert.ok(Object.isFrozen(LESSONS_ES_PHASE_2));
});

test('each Spanish lesson mirrors the English lesson and its transfer example exactly', () => {
  for (const topic of PHASE_TOPICS) {
    const en = englishLesson(topic);
    assert.ok(en.transferExample, `${topic} has an English transfer example`);
    assertSameShape(en, LESSONS_ES_PHASE_2[topic], topic);
  }
});

test('Spanish lesson copy has no dashes, emoji or bots', () => {
  for (const topic of PHASE_TOPICS) assertCleanCopy(allStrings(LESSONS_ES_PHASE_2[topic]), topic);
});

function phaseTwoQuestions() {
  const course = Object.entries(COURSE_QUIZ_BANKS)
    .filter(([id]) => id.startsWith('course-2-'))
    .flatMap(([, questions]) => questions);
  const exam = PHASE_EXAM_BANKS['phase-2'];
  const capstone = CAPSTONE_QUESTIONS.filter(question => TOPIC_SET.has(question.reviewTopic));
  return [...course, ...exam, ...capstone];
}

test('every Phase 2 graded question has a Spanish version and nothing else', () => {
  const questions = phaseTwoQuestions();
  assert.equal(questions.length, 60);
  assert.deepEqual(Object.keys(QUESTIONS_ES_PHASE_2).sort(), questions.map(q => q.id).sort());
  assert.ok(Object.isFrozen(QUESTIONS_ES_PHASE_2));
});

test('each Spanish question mirrors prompt, options, explanation and caption', () => {
  for (const question of phaseTwoQuestions()) {
    const en = {
      prompt: question.prompt,
      options: Object.fromEntries(question.options.map(option => [option.id, option.label])),
      explanation: question.explanation,
    };
    if (question.visual?.caption) en.caption = question.visual.caption;
    const es = QUESTIONS_ES_PHASE_2[question.id];
    assertSameShape(en, es, question.id);
    assertCleanCopy(allStrings(es), question.id);
  }
});

test('Spanish options stay close in length so length never gives away the answer', () => {
  for (const question of phaseTwoQuestions()) {
    const es = QUESTIONS_ES_PHASE_2[question.id];
    const lengths = Object.values(es.options).map(label => label.length);
    const enLengths = question.options.map(option => option.label.length);
    const correct = es.options[question.correctOptionId].length;
    const enCorrect = question.options.find(option => option.id === question.correctOptionId).label.length;
    const longestEs = correct === Math.max(...lengths) && lengths.filter(n => n === correct).length === 1;
    const longestEn = enCorrect === Math.max(...enLengths) && enLengths.filter(n => n === enCorrect).length === 1;
    if (longestEs && !longestEn) {
      const others = lengths.filter(n => n !== correct);
      assert.ok(correct <= Math.max(...others) * 1.25,
        `${question.id}: the correct Spanish option must not stand out as the longest`);
    }
  }
});
