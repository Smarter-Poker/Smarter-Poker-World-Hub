// Spanish Poker Academy, Phase 4: structural parity with the English source.
//
// The Spanish lesson and question files are translations, so every string
// they carry must have an English counterpart in the same place, and the
// facts a learner is graded on (card codes, suit symbols, numbers, chip
// amounts) must survive translation unchanged. This test fails when a topic
// or question is missing, an array changes length, a string is empty, a card
// code or number differs from the English string it translates, or an em or
// en dash appears.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { LESSON_SLOTS } from '../src/content/academy/lessonRegistry.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import {
  COURSE_QUIZ_BANKS,
  PHASE_EXAM_BANKS,
  CAPSTONE_QUESTIONS,
} from '../src/content/academy/questionBank.server.js';
import { LESSONS_ES_PHASE_4 } from '../src/content/academy/es/lessons.phase4.es.mjs';
import { QUESTIONS_ES_PHASE_4 } from '../src/content/academy/es/questions.phase4.es.mjs';

const PHASE_4_SLOTS = LESSON_SLOTS.filter((slot) => slot.id.startsWith('lesson-4-'));
const PHASE_4_TOPICS = PHASE_4_SLOTS.map((slot) => slot.topic);

// Card codes such as 'Kd' or 'Ts'. Unicode-aware boundaries so Spanish words
// like "Así" never read as the ace of spades.
const CARD_CODE = /(?<![\p{L}\p{N}])[2-9TJQKA][shdc](?![\p{L}\p{N}])/gu;
const SUIT_SYMBOL = /[♠♥♦♣]/gu;
const NUMBER = /\d+(?:\.\d+)?/g;
const DASHES = /[–—]/;

function tokens(text, pattern) {
  return (String(text).match(pattern) || []).slice().sort();
}

function assertFacts(es, en, where) {
  assert.equal(typeof es, 'string', `${where} must be a string`);
  assert.ok(es.trim().length > 0, `${where} must not be empty`);
  assert.ok(!DASHES.test(es), `${where} contains an em or en dash`);
  assert.deepEqual(tokens(es, CARD_CODE), tokens(en, CARD_CODE), `${where}: card codes differ from English`);
  assert.deepEqual(tokens(es, SUIT_SYMBOL), tokens(en, SUIT_SYMBOL), `${where}: suit symbols differ from English`);
  assert.deepEqual(tokens(es, NUMBER), tokens(en, NUMBER), `${where}: numbers differ from English`);
}

function assertStringArray(es, en, where) {
  assert.ok(Array.isArray(es), `${where} must be an array`);
  assert.equal(es.length, en.length, `${where} length`);
  es.forEach((value, i) => assertFacts(value, en[i], `${where}[${i}]`));
}

const PLAIN_FIELDS = ['headline', 'summary', 'workedExample', 'beginnerTrap', 'proTip'];

test('every Phase 4 topic has a Spanish lesson, in course order, and nothing else', () => {
  assert.equal(PHASE_4_TOPICS.length, 20);
  assert.deepEqual(Object.keys(LESSONS_ES_PHASE_4), PHASE_4_TOPICS);
  assert.ok(Object.isFrozen(LESSONS_ES_PHASE_4));
});

for (const slot of PHASE_4_SLOTS) {
  test(`Spanish lesson mirrors the English lesson: ${slot.topic}`, () => {
    const en = getLessonContent(slot.id);
    const es = LESSONS_ES_PHASE_4[slot.topic];
    assert.ok(en, `English lesson ${slot.id} exists`);
    assert.ok(es, `Spanish lesson ${slot.topic} exists`);

    for (const field of PLAIN_FIELDS) assertFacts(es[field], en[field], `${slot.topic}.${field}`);

    assert.equal(es.sections.length, en.sections.length, `${slot.topic}.sections length`);
    en.sections.forEach((enSection, i) => {
      const esSection = es.sections[i];
      const where = `${slot.topic}.sections[${i}]`;
      assertFacts(esSection.heading, enSection.heading, `${where}.heading`);
      for (const key of ['paragraphs', 'bullets']) {
        if (enSection[key]) assertStringArray(esSection[key], enSection[key], `${where}.${key}`);
        else assert.equal(esSection[key], undefined, `${where}.${key} only where English has it`);
      }
      const enCaption = enSection.cards && !Array.isArray(enSection.cards) ? enSection.cards.caption : undefined;
      if (enCaption) assertFacts(esSection.cards?.caption, enCaption, `${where}.cards.caption`);
      else assert.equal(esSection.cards, undefined, `${where}.cards only where English has a caption`);
      if (enSection.mathBox) {
        for (const key of ['formula', 'inputs', 'result']) {
          assertFacts(esSection.mathBox?.[key], enSection.mathBox[key], `${where}.mathBox.${key}`);
        }
      } else {
        assert.equal(esSection.mathBox, undefined, `${where}.mathBox only where English has it`);
      }
    });

    assertStringArray(es.keyTakeaways, en.keyTakeaways, `${slot.topic}.keyTakeaways`);
    assertFacts(es.mythBuster.myth, en.mythBuster.myth, `${slot.topic}.mythBuster.myth`);
    assertFacts(es.mythBuster.truth, en.mythBuster.truth, `${slot.topic}.mythBuster.truth`);

    assertFacts(es.quickCheck.prompt, en.quickCheck.prompt, `${slot.topic}.quickCheck.prompt`);
    assertStringArray(es.quickCheck.options, en.quickCheck.options, `${slot.topic}.quickCheck.options`);
    assertFacts(es.quickCheck.feedback, en.quickCheck.feedback, `${slot.topic}.quickCheck.feedback`);

    assert.ok(en.transferExample, `English transfer example for ${slot.topic}`);
    for (const key of ['prompt', 'explanation', 'retryExample']) {
      assertFacts(es.transferExample[key], en.transferExample[key], `${slot.topic}.transferExample.${key}`);
    }
    assertStringArray(es.transferExample.options, en.transferExample.options, `${slot.topic}.transferExample.options`);
  });
}

const PHASE_4_QUESTIONS = [
  ...['course-4-1', 'course-4-2', 'course-4-3', 'course-4-4'].flatMap((id) => COURSE_QUIZ_BANKS[id]),
  ...PHASE_EXAM_BANKS['phase-4'],
  ...CAPSTONE_QUESTIONS.filter((q) => PHASE_4_TOPICS.includes(q.reviewTopic)),
];

test('every Phase 4 graded question has a Spanish translation and nothing else', () => {
  assert.equal(PHASE_4_QUESTIONS.length, 65);
  assert.deepEqual(
    Object.keys(QUESTIONS_ES_PHASE_4).sort(),
    PHASE_4_QUESTIONS.map((q) => q.id).sort(),
  );
  assert.ok(Object.isFrozen(QUESTIONS_ES_PHASE_4));
});

for (const q of PHASE_4_QUESTIONS) {
  test(`Spanish question mirrors the English question: ${q.id}`, () => {
    const es = QUESTIONS_ES_PHASE_4[q.id];
    assert.ok(es, `Spanish question ${q.id} exists`);
    assertFacts(es.prompt, q.prompt, `${q.id}.prompt`);
    assertFacts(es.explanation, q.explanation, `${q.id}.explanation`);
    assert.deepEqual(Object.keys(es.options), q.options.map((o) => o.id), `${q.id} option ids and order`);
    for (const option of q.options) assertFacts(es.options[option.id], option.label, `${q.id}.options.${option.id}`);
    if (q.visual?.caption) assertFacts(es.caption, q.visual.caption, `${q.id}.caption`);
    else assert.equal(es.caption, undefined, `${q.id}.caption only where English has one`);
    // Translation never carries or moves the answer key.
    assert.equal(es.correctOptionId, undefined);
  });
}
