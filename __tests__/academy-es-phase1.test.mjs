/**
 * SPANISH POKER ACADEMY, PHASE 1: STRUCTURAL PARITY WITH ENGLISH
 * ===========================================================================
 * The Spanish files under src/content/academy/es/ are read by the reader in
 * place of the English text. A missing string, a shorter options array or a
 * changed number would show a Spanish learner a different lesson (or a
 * different graded answer) from the English one, so this test walks the
 * English source and requires the Spanish mirror to match it exactly in
 * shape:
 *   - every Phase 1 topic, in course order, for lessons and transfer examples;
 *   - every Phase 1 graded question (placement, course-1-N quizzes, phase-1
 *     exam, capstone questions reviewed in Phase 1) and nothing else;
 *   - every Phase 1 beginner practice sequence in AcademyBeginnerPractice.jsx;
 *   - each English string has a non-empty Spanish string at the same path,
 *     arrays have the same length, and Spanish adds no stray strings;
 *   - card codes (Ah, Kd), card symbols (A♠) and numbers are preserved;
 *   - no em or en dashes, no emoji, never the word "bot".
 * ===========================================================================
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from '@babel/parser';
import { LESSON_SLOTS, lessonIdForTopic } from '../src/content/academy/lessonRegistry.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import {
  PLACEMENT_QUESTIONS,
  COURSE_QUIZ_BANKS,
  PHASE_EXAM_BANKS,
  CAPSTONE_QUESTIONS,
} from '../src/content/academy/questionBank.server.js';
import { LESSONS_ES_PHASE_1 } from '../src/content/academy/es/lessons.phase1.es.mjs';
import { QUESTIONS_ES_PHASE_1 } from '../src/content/academy/es/questions.phase1.es.mjs';
import { PRACTICE_ES_PHASE_1 } from '../src/content/academy/es/practice.phase1.es.mjs';

const PHASE_1_TOPICS = LESSON_SLOTS.filter((slot) => slot.id.startsWith('lesson-1-')).map((slot) => slot.topic);

// Lesson keys that hold data, not prose: they stay in the English lesson only.
const NON_TEXT_KEYS = new Set([
  'id', 'phaseNumber', 'durationMin', 'lingoSlugs', 'answerIndex',
  'hero', 'villain', 'board', 'seats', 'active', 'clips',
]);

// Walks the English value and returns every translatable string path.
function textPaths(value, path = '', out = new Map()) {
  if (typeof value === 'string') {
    out.set(path, value);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => textPaths(item, `${path}[${index}]`, out));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (NON_TEXT_KEYS.has(key)) continue;
      // An array of card codes ('As', 'Kd') under `cards` is data.
      if (key === 'cards' && Array.isArray(child)) continue;
      textPaths(child, path ? `${path}.${key}` : key, out);
    }
  }
  return out;
}

function arrayLengths(value, path = '', out = new Map()) {
  if (Array.isArray(value)) {
    out.set(path, value.length);
    value.forEach((item, index) => arrayLengths(item, `${path}[${index}]`, out));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (NON_TEXT_KEYS.has(key)) continue;
      if (key === 'cards' && Array.isArray(child)) continue;
      arrayLengths(child, path ? `${path}.${key}` : key, out);
    }
  }
  return out;
}

// Spanish keeps every card and number exactly. Card codes are matched only as
// standalone two-letter tokens with an upper-case rank, so the Spanish word
// "as" and "Así" are not cards, and a chip denomination written "(5s)" is
// not one either. "As" is also an English word ("As a beginner") and the
// capitalised Spanish word for ace ("Dónde Encaja El As"), so it counts as the
// ace of spades only beside another card code ("As Js", "As-Ks-Qs").
const CARD_CODE = /(?<![\p{L}\d(])(?!As)[2-9TJQKA][shdc](?![\p{L})])/gu;
const ACE_OF_SPADES = /(?<![\p{L}\d])As(?=[ -][2-9TJQKA][shdc](?!\p{L}))|(?<=[2-9TJQKA][shdc][ -])As(?!\p{L})/gu;
const CARD_SYMBOL = /(?:10|[2-9TJQKA])[♠♥♦♣]/g;
const NUMBER = /\d+(?:[.,]\d+)*/g;
const tokens = (text, pattern) => (text.match(pattern) || []).sort();

function assertSameText(en, es, where) {
  assert.equal(typeof es, 'string', `${where}: Spanish string missing`);
  assert.ok(es.trim().length > 0, `${where}: Spanish string is empty`);
  assert.deepEqual(tokens(es, CARD_CODE), tokens(en, CARD_CODE), `${where}: card codes changed`);
  assert.deepEqual(tokens(es, ACE_OF_SPADES), tokens(en, ACE_OF_SPADES), `${where}: ace of spades code changed`);
  assert.deepEqual(tokens(es, CARD_SYMBOL), tokens(en, CARD_SYMBOL), `${where}: card symbols changed`);
  assert.deepEqual(tokens(es, NUMBER), tokens(en, NUMBER), `${where}: numbers changed`);
  assert.doesNotMatch(es, /[–—]/, `${where}: em or en dash`);
  // Card suit symbols are pictographic code points but are allowed text.
  assert.doesNotMatch(es, /(?![♠♥♦♣])\p{Extended_Pictographic}/u, `${where}: emoji`);
  assert.doesNotMatch(es, /(?<!\p{L})bots?(?!\p{L})/iu, `${where}: horses are never called bots`);
}

function assertMirror(en, es, where) {
  const enPaths = textPaths(en);
  const esPaths = textPaths(es);
  for (const [path, text] of enPaths) assertSameText(text, esPaths.get(path), `${where} ${path}`);
  for (const path of esPaths.keys()) assert.ok(enPaths.has(path), `${where} ${path}: no English counterpart`);
  const enLengths = arrayLengths(en);
  for (const [path, length] of arrayLengths(es)) {
    assert.equal(length, enLengths.get(path), `${where} ${path}: array length differs from English`);
  }
}

test('every Phase 1 lesson has a Spanish mirror in course order', () => {
  assert.equal(PHASE_1_TOPICS.length, 20);
  assert.deepEqual(Object.keys(LESSONS_ES_PHASE_1), PHASE_1_TOPICS);
  assert.ok(Object.isFrozen(LESSONS_ES_PHASE_1));
});

test('each Spanish lesson and transfer example mirrors every English string', () => {
  for (const topic of PHASE_1_TOPICS) {
    const english = getLessonContent(lessonIdForTopic(topic));
    assert.ok(english, topic);
    assert.ok(english.transferExample, `${topic}: English transfer example`);
    const spanish = LESSONS_ES_PHASE_1[topic];
    for (const key of ['headline', 'summary', 'workedExample', 'sections', 'keyTakeaways', 'mythBuster', 'beginnerTrap', 'proTip', 'quickCheck', 'transferExample']) {
      assert.ok(spanish[key], `${topic}: ${key}`);
    }
    assertMirror(english, spanish, topic);
  }
});

function phase1Questions() {
  const phase1 = new Set(PHASE_1_TOPICS);
  return [
    ...PLACEMENT_QUESTIONS,
    ...Object.entries(COURSE_QUIZ_BANKS).filter(([id]) => id.startsWith('course-1-')).flatMap(([, bank]) => bank),
    ...PHASE_EXAM_BANKS['phase-1'],
    ...CAPSTONE_QUESTIONS.filter((question) => phase1.has(question.reviewTopic)),
  ];
}

test('every Phase 1 graded question, and only those, has Spanish text', () => {
  const questions = phase1Questions();
  assert.equal(questions.length, 66);
  assert.deepEqual(Object.keys(QUESTIONS_ES_PHASE_1).sort(), questions.map((q) => q.id).sort());
  assert.ok(Object.isFrozen(QUESTIONS_ES_PHASE_1));
});

test('each Spanish question mirrors the English prompt, options, explanation and caption', () => {
  for (const question of phase1Questions()) {
    const spanish = QUESTIONS_ES_PHASE_1[question.id];
    const english = {
      prompt: question.prompt,
      options: Object.fromEntries(question.options.map((option) => [option.id, option.label])),
      explanation: question.explanation,
      ...(question.visual?.caption ? { caption: question.visual.caption } : {}),
    };
    assert.deepEqual(Object.keys(spanish).sort(), Object.keys(english).sort(), question.id);
    assert.deepEqual(Object.keys(spanish.options), Object.keys(english.options), `${question.id}: option ids`);
    assertMirror(english, spanish, question.id);
    // The answer key never travels with the translation: the key list above
    // admits only display text, so no correctOptionId or answer field.
  }
});

function literal(node) {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'ArrayExpression':
      return node.elements.map(literal);
    case 'ObjectExpression':
      return Object.fromEntries(node.properties.map((p) => [p.key.name ?? p.key.value, literal(p.value)]));
    case 'CallExpression':
      return literal(node.arguments[0]);
    default:
      throw new Error(`Practice data must be literal, found ${node.type}`);
  }
}

function englishPractice() {
  const source = fs.readFileSync(new URL('../src/components/training/academy/AcademyBeginnerPractice.jsx', import.meta.url), 'utf8');
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const decl = ast.program.body
    .filter((node) => node.type === 'VariableDeclaration')
    .flatMap((node) => node.declarations)
    .find((d) => d.id.name === 'PRACTICE');
  return literal(decl.init);
}

test('each Phase 1 beginner practice sequence has a Spanish mirror', () => {
  const english = englishPractice();
  const phase1Practice = PHASE_1_TOPICS.filter((topic) => Object.hasOwn(english, topic));
  assert.ok(phase1Practice.length >= 8);
  assert.deepEqual(Object.keys(PRACTICE_ES_PHASE_1), phase1Practice);
  for (const topic of phase1Practice) {
    const en = english[topic];
    const textOnly = {
      title: en.title,
      rounds: en.rounds.map(({ prompt, options, hint, feedback }) => ({ prompt, options, hint, feedback })),
    };
    assertMirror(textOnly, PRACTICE_ES_PHASE_1[topic], `practice ${topic}`);
    PRACTICE_ES_PHASE_1[topic].rounds.forEach((round, index) => {
      assert.deepEqual(Object.keys(round).sort(), ['feedback', 'hint', 'options', 'prompt'], `practice ${topic} round ${index}`);
      assert.equal(new Set(round.options).size, round.options.length, `practice ${topic} round ${index}: options must stay distinct`);
    });
  }
});
