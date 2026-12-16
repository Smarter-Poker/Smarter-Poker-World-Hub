import { academyNavigationTitle, academyAssessmentTitle } from '../src/content/academy/es/navigation.mjs';
/**
 * SPANISH POKER ACADEMY (2026-12-09)
 * ═══════════════════════════════════════════════════════════════════════════
 * The course can be read in Spanish. English stays the authority: Spanish is a
 * string overlay (src/content/academy/es/overlay.mjs) that never changes a
 * card, number, id, answer or page. This file pins:
 *   1. the overlay (replacement, non-string preservation, English fallback);
 *   2. reader parity: a Spanish lesson has the same pages, question pages and
 *      clip pages as the English one the server checks receipts against;
 *   3. the content contract for every es/*.es.mjs file present in the tree
 *      (so translated volumes are checked as soon as they land);
 *   4. the assessment and grade APIs in Spanish, with no answer leak;
 *   5. the course language preference and the toggle wiring.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { parse } from '@babel/parser';

import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import {
  LESSON_SLOTS, TOPIC_CONTENT_VOLUMES, lessonIdForTopic, lessonSlotForId, topicForLessonId,
} from '../src/content/academy/lessonRegistry.mjs';
import {
  localizeGradedPayload, localizeGradedResult, localizeSanitizedQuestion, localizeSanitizedQuestions,
  normalizeCourseLang, overlayLesson, overlayPractice, overlayStrings, relabelQuestions,
} from '../src/content/academy/es/overlay.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../src/content/academy/es/loadSpanish.mjs';
import { READER_EXTRAS_ES } from '../src/content/academy/es/readerExtras.es.mjs';
import { ACADEMY_UI_TEXT, academyUi } from '../src/content/academy/es/readerUi.mjs';
import { buildLessonReaderPages, lessonReaderLayout, readerPageNarration } from '../src/components/training/academy/lessonReaderPages.mjs';
import { BEGINNER_PRACTICE_TOPICS } from '../src/components/training/academy/beginnerPracticeLessons.mjs';
import * as questionBankMod from '../src/content/academy/questionBank.server.js';
import * as curriculumMod from '../src/content/academy/curriculum.js';
import * as academyEngineMod from '../src/lib/academy/academyEngine.server.js';
import * as readerCheckpointMod from '../src/lib/academy/readerCheckpoint.server.mjs';
import * as recentStudyFocusMod from '../src/lib/academy/recentStudyFocus.mjs';
import * as assessmentAttemptMod from '../src/lib/academy/assessmentAttempt.server.mjs';
import * as rewardLedgerMod from '../src/lib/academy/academyRewardLedger.server.mjs';
import { LESSONS_ES_PHASE_1 as LESSON_FIXTURE } from './fixtures/academy-es/lessons.phase1.es.mjs';
import { QUESTIONS_ES_PHASE_1 as QUESTION_FIXTURE } from './fixtures/academy-es/questions.phase1.es.mjs';
import { PRACTICE_ES_PHASE_1 as PRACTICE_FIXTURE } from './fixtures/academy-es/practice.phase1.es.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ES_DIR = path.join(ROOT, 'src/content/academy/es');
const { PLACEMENT_QUESTIONS, COURSE_QUIZ_BANKS, PHASE_EXAM_BANKS, CAPSTONE_QUESTIONS, ALL_ACADEMY_QUESTIONS } = questionBankMod;
const clone = (value) => JSON.parse(JSON.stringify(value));

function strings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => strings(item, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((item) => strings(item, out));
  return out;
}

// ─── 1. Overlay ─────────────────────────────────────────────────────────────

test('a Spanish lesson replaces strings, keeps every non-string and falls back to English per string', () => {
  const en = getLessonContent(lessonIdForTopic('spot-a-pair'));
  const before = clone(en);
  const es = overlayLesson(en, LESSON_FIXTURE['spot-a-pair']);
  assert.deepEqual(en, before, 'the English lesson is never mutated');

  assert.equal(es.headline, 'Reconoce Un Par');
  assert.equal(es.summary, en.summary, 'a blank Spanish string falls back to English');
  assert.equal(es.sections.length, en.sections.length);
  assert.equal(es.sections[0].heading, 'Las Cuatro Manos Más Comunes');
  assert.match(es.sections[0].paragraphs[0], /^En la lección 1/);
  assert.equal(es.sections[0].bullets.length, 4);
  assert.match(es.sections[0].bullets[2], /^Doble par/);
  assert.equal(es.sections[0].bullets[3], en.sections[0].bullets[3], 'a missing array item falls back to English');
  assert.deepEqual(es.sections[1], en.sections[1], 'an untranslated section stays English');
  assert.equal(es.sections[0].cards.caption, 'Trío (8-8-8-K-7) le gana a doble par (K-K-7-7-8).');
  assert.deepEqual(es.sections[0].cards.hero, en.sections[0].cards.hero, 'card codes come from English');
  assert.deepEqual(es.sections[0].cards.board, en.sections[0].cards.board);
  assert.equal(es.quickCheck.options.length, en.quickCheck.options.length, 'extra Spanish options are ignored');
  assert.equal(es.quickCheck.options[3], 'Se reparten el bote.');
  assert.equal(es.quickCheck.answerIndex, en.quickCheck.answerIndex, 'answers come from English');
  assert.equal(es.keyTakeaways.length, en.keyTakeaways.length);
  assert.equal(es.keyTakeaways[1], en.keyTakeaways[1]);
  assert.deepEqual(es.transferExample, en.transferExample);
  assert.deepEqual(es.lingoSlugs, en.lingoSlugs);
  assert.equal(es.id, en.id);
  assert.equal(es.durationMin, en.durationMin);
  assert.equal(es.notAnEnglishKey, undefined, 'keys the English lesson lacks are dropped');
  assert.equal(es.lang, 'es');
  for (const text of strings(es)) assert.ok(text.trim().length > 0, 'no blank string reaches the reader');
});

test('narrated clips follow their block into Spanish and open on the same page', () => {
  const en = getLessonContent(lessonIdForTopic('spot-a-pair'));
  const es = lessonForCourseLang(en, 'es', { 'spot-a-pair': { lesson: LESSON_FIXTURE['spot-a-pair'] } });
  assert.equal(es.sections[0].clips[0].at, es.sections[0].bullets[0]);
  assert.equal(es.sections[0].clips[1].at, es.sections[0].bullets[2]);
  assert.equal(es.sections[0].clips[1].videoId, en.sections[0].clips[1].videoId);
  const enPages = buildLessonReaderPages(en);
  const esPages = buildLessonReaderPages(es);
  assert.deepEqual(esPages.map((p) => p.videoId || null), enPages.map((p) => p.videoId || null));
});

test('practice and question overlays never carry Spanish data or answers', () => {
  const en = {
    title: 'Read A Card And Find A Pair',
    rounds: [{ prompt: 'What does the A tell you?', cards: [{ rank: 'A', suit: 's' }], options: ['Its rank', 'Its suit', 'Its chip value'], answer: 0, hint: 'Look.', feedback: 'A is the rank.' }],
  };
  const es = overlayPractice(en, PRACTICE_FIXTURE['meet-the-cards']);
  assert.equal(es.title, 'Lee Una Carta Y Encuentra Un Par');
  assert.deepEqual(es.rounds[0].options, ['Su valor', 'Su palo', 'Su valor en fichas']);
  assert.equal(es.rounds[0].answer, 0);
  assert.deepEqual(es.rounds[0].cards, [{ rank: 'A', suit: 's' }]);
  assert.equal(overlayPractice(en, null), en);

  const pl1 = PLACEMENT_QUESTIONS.find((q) => q.id === 'pl-1');
  const sanitized = academyEngineMod.sanitizeQuestionForClient(pl1, 'learner-1');
  const localized = localizeSanitizedQuestion(sanitized, QUESTION_FIXTURE['pl-1']);
  assert.deepEqual(Object.keys(localized).sort(), Object.keys(sanitized).sort(), 'nothing is added to a blind question');
  assert.deepEqual(localized.options.map((o) => o.id), sanitized.options.map((o) => o.id), 'option order is unchanged');
  for (const option of localized.options) assert.equal(option.label, QUESTION_FIXTURE['pl-1'].options[option.id]);
  assert.match(localized.prompt, /^En el showdown/);
  assert.deepEqual(localized.visual, sanitized.visual);
  const blind = JSON.stringify(localized);
  assert.doesNotMatch(blind, /correctOptionId|explanation|caption/);
  assert.ok(!blind.includes(QUESTION_FIXTURE['pl-1'].explanation));
  assert.ok(!blind.includes(QUESTION_FIXTURE['pl-1'].caption));

  const pl2 = academyEngineMod.sanitizeQuestionForClient(PLACEMENT_QUESTIONS.find((q) => q.id === 'pl-2'), 'learner-1');
  const partial = localizeSanitizedQuestion(pl2, QUESTION_FIXTURE['pl-2']);
  assert.equal(partial.prompt, pl2.prompt);
  assert.equal(partial.options.find((o) => o.id === 'a').label, 'Opción A en español');
  for (const option of partial.options.filter((o) => o.id !== 'a')) {
    assert.equal(option.label, pl2.options.find((o) => o.id === option.id).label);
  }
  assert.equal(partial.options.length, pl2.options.length);

  const result = { questionId: 'pl-1', prompt: pl1.prompt, explanation: pl1.explanation, visual: pl1.visual,
    correctOptionId: pl1.correctOptionId, selectedOptionId: 'a', isCorrect: false,
    options: pl1.options.map((o) => ({ id: o.id, label: o.label })) };
  const graded = localizeGradedResult(result, QUESTION_FIXTURE['pl-1']);
  assert.equal(graded.explanation, QUESTION_FIXTURE['pl-1'].explanation);
  assert.equal(graded.visual.caption, QUESTION_FIXTURE['pl-1'].caption);
  assert.deepEqual(graded.visual.heroCards, pl1.visual.heroCards);
  assert.equal(graded.correctOptionId, pl1.correctOptionId);
  assert.equal(graded.isCorrect, false);
  assert.equal(localizeGradedPayload({ results: [result] }, 'en', QUESTION_FIXTURE).results[0], result);
  assert.equal(localizeSanitizedQuestions([sanitized], 'en', QUESTION_FIXTURE)[0], sanitized);
});

test('a language switch on screen relabels questions without moving answers', () => {
  const current = [
    { id: 'q1', versionId: 'v1', prompt: 'One', options: [{ id: 'b', label: 'B' }, { id: 'a', label: 'A' }] },
    { id: 'q2', versionId: 'v1', prompt: 'Two', options: [{ id: 'a', label: 'A' }] },
  ];
  const fetched = [
    { id: 'q1', versionId: 'v1', prompt: 'Uno', options: [{ id: 'a', label: 'A es' }, { id: 'b', label: 'B es' }] },
    { id: 'q2', versionId: 'v2', prompt: 'Dos', options: [{ id: 'a', label: 'A es' }] },
  ];
  const next = relabelQuestions(current, fetched);
  assert.equal(next[0].prompt, 'Uno');
  assert.deepEqual(next[0].options, [{ id: 'b', label: 'B es' }, { id: 'a', label: 'A es' }]);
  assert.equal(next[1], current[1], 'a different question version is never relabelled');
  assert.equal(normalizeCourseLang(' ES '), 'es');
  assert.equal(normalizeCourseLang('pt'), null);
});

// ─── 2. Reader parity ───────────────────────────────────────────────────────

// A full, longer "translation" of every string, the worst case for page breaks.
function stretched(value) {
  if (typeof value === 'string') return 'ES ' + value + ' ' + 'x'.repeat(Math.ceil(value.length * 0.4));
  if (Array.isArray(value)) return value.map(stretched);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stretched(v)]));
  return value;
}

test('every Spanish lesson has the same pages, questions and answers as the English authority', () => {
  for (const slot of LESSON_SLOTS) {
    const en = getLessonContent(slot.id);
    const es = lessonForCourseLang(en, 'es', { [slot.topic]: { lesson: stretched(en), reader: READER_EXTRAS_ES[slot.topic] } });
    assert.notEqual(es, en, slot.id);
    const enPages = buildLessonReaderPages(en);
    const esPages = buildLessonReaderPages(es);
    assert.equal(esPages.length, enPages.length, `${slot.id} page count`);
    assert.deepEqual(esPages.map((p) => p.kind), enPages.map((p) => p.kind), slot.id);
    assert.deepEqual(esPages.map((p) => p.question?.answerIndex ?? null), enPages.map((p) => p.question?.answerIndex ?? null), slot.id);
    assert.deepEqual(esPages.map((p) => p.question?.options?.length ?? 0), enPages.map((p) => p.question?.options?.length ?? 0), slot.id);
    assert.deepEqual(esPages.map((p) => (p.blocks || []).length), enPages.map((p) => (p.blocks || []).length), slot.id);
    assert.deepEqual(esPages.map((p) => JSON.stringify(p.cards && (Array.isArray(p.cards) ? p.cards : [p.cards.hero, p.cards.board, p.cards.villain]))),
      enPages.map((p) => JSON.stringify(p.cards && (Array.isArray(p.cards) ? p.cards : [p.cards.hero, p.cards.board, p.cards.villain]))), slot.id);
    assert.deepEqual(es.readerLayout, lessonReaderLayout(en));
    assert.ok(readerPageNarration(esPages[0], 'es').length > 0);
  }
  // English is returned untouched for English readers.
  const en = getLessonContent('lesson-1-1-1');
  assert.equal(lessonForCourseLang(en, 'en', { 'meet-the-cards': { lesson: {} } }), en);
  assert.equal(lessonForCourseLang(en, 'es', {}), en);
});

test('Spanish reader extras fit the English opening pages they translate', () => {
  for (const [topic, extras] of Object.entries(READER_EXTRAS_ES)) {
    const id = lessonIdForTopic(topic);
    assert.ok(id, `unknown topic ${topic}`);
    const en = getLessonContent(id);
    const enFirst = buildLessonReaderPages(en)[0];
    const es = lessonForCourseLang(en, 'es', { [topic]: { reader: extras } });
    const esPages = buildLessonReaderPages(es);
    for (const text of strings(extras)) {
      assert.ok(text.trim(), `${topic} blank`);
      assert.doesNotMatch(text, /[–—]/, `${topic} dash`);
    }
    if (extras.situation) {
      assert.ok(enFirst.situation, `${topic} has no English situation`);
      assert.deepEqual(extras.situation.map((row) => row.length), enFirst.situation.map((row) => row.length), topic);
      assert.deepEqual(esPages[0].situation, extras.situation, topic);
    }
    if (extras.introCaption) {
      assert.ok(enFirst.cards?.caption, `${topic} has no English caption`);
      assert.equal(esPages[0].cards.caption, extras.introCaption);
      assert.deepEqual(esPages[0].cards.hero, enFirst.cards.hero);
    }
    if (extras.introTableHighlight) {
      assert.deepEqual(esPages[0].tableHighlight.seats, enFirst.tableHighlight.seats);
      assert.equal(esPages[0].tableHighlight.note, extras.introTableHighlight.note);
    }
    if (extras.foundationPages) {
      const enPages = buildLessonReaderPages(en);
      assert.equal(extras.foundationPages.length, enPages.filter((p) => p.examples).length);
      esPages.forEach((page, index) => {
        if (!page.examples) return;
        assert.equal(page.examples.length, enPages[index].examples.length);
        page.examples.forEach((example, i) => {
          assert.deepEqual(example.cards, enPages[index].examples[i].cards);
          assert.deepEqual(example.highlight, enPages[index].examples[i].highlight);
        });
      });
      assert.equal(esPages[0].title, 'Conoce Las Cartas');
      assert.equal(esPages[0].examples[0].annotations.rank, 'Q = reina');
    }
  }
  // Every English opening situation and caption has its Spanish text.
  for (const slot of LESSON_SLOTS) {
    const first = buildLessonReaderPages(getLessonContent(slot.id))[0];
    if (first.situation) assert.ok(READER_EXTRAS_ES[slot.topic]?.situation, `${slot.topic} situation`);
    if (first.cards?.caption) assert.ok(READER_EXTRAS_ES[slot.topic]?.introCaption, `${slot.topic} caption`);
  }
});

// ─── 3. Content contract for es/*.es.mjs ────────────────────────────────────

const CARD_TOKEN = /(?:10|[AKQJT2-9])[♠♥♦♣]/g;
const CARD_CODE = /\b(?:10|[AKQJT2-9])[shdc]\b/g;
const NUMBER = /\d+(?:[.,]\d+)*/g;
const DATA_KEYS = new Set(['id', 'phaseNumber', 'durationMin', 'lingoSlugs', 'answerIndex', 'answer', 'href', 'videoId',
  'seats', 'active', 'hero', 'board', 'villain', 'denomination', 'count', 'correctOptionId', 'versionId']);

function proseProblems(en, es, where) {
  const problems = [];
  if (typeof es !== 'string' || !es.trim()) return [`${where}: missing or blank`];
  if (/[–—]/.test(es)) problems.push(`${where}: em or en dash`);
  if (/\p{Extended_Pictographic}/u.test(es.replace(/[♠♥♦♣]/g, ''))) problems.push(`${where}: emoji`);
  // Unicode-aware: "botón" (the dealer button) is not the forbidden word.
  if (/(?<![\p{L}])bots?(?![\p{L}])/iu.test(es)) problems.push(`${where}: says bot`);
  for (const token of en.match(CARD_TOKEN) || []) if (!es.includes(token)) problems.push(`${where}: card ${token} missing`);
  // A chip denomination written "(5s)" is a plural number, not the five of spades,
  // nor is "red 5s" (a stack of chips); and "As" counts as the ace of spades
  // only beside another card code ("As 5h"), never as the English word.
  for (const token of en.replace(/\((?:10|[2-9])s\)/g, '').replace(/(?<!\b(?:10|[AKQJT2-9])[shdc][ ,]{1,2})\bAs\b(?![ ,]{1,2}(?:10|[AKQJT2-9])[shdc]\b)/g, '').replace(/\b(red|green|black|white|blue|pink|yellow|of) (?:10|[2-9])s\b/gi, '$1').match(CARD_CODE) || []) if (!es.includes(token)) problems.push(`${where}: card code ${token} missing`);
  const numbers = new Set((es.match(NUMBER) || []).map((n) => n.replace(/,/g, '.')));
  for (const n of en.match(NUMBER) || []) if (!numbers.has(n.replace(/,/g, '.'))) problems.push(`${where}: number ${n} missing`);
  return problems;
}

function hasStrings(value, key = '') {
  if (DATA_KEYS.has(key)) return false;
  if (key === 'cards' && Array.isArray(value)) return false;
  if (key === 'clips' || key === 'at') return false;
  if (typeof value === 'string') return true;
  if (Array.isArray(value)) return value.some((item) => hasStrings(item));
  if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => hasStrings(v, k));
  return false;
}

// Mirrors the English structure: every translatable English string must have
// its Spanish string, at the same key and array position, and nothing else.
function mirrorProblems(en, es, where, key = '') {
  if (typeof en === 'string') return proseProblems(en, es, where);
  if (Array.isArray(en)) {
    if (!Array.isArray(es)) return [`${where}: expected an array of ${en.length}`];
    if (es.length !== en.length) return [`${where}: ${es.length} items, English has ${en.length}`];
    return en.flatMap((item, index) => (hasStrings(item) ? mirrorProblems(item, es[index], `${where}[${index}]`) : []));
  }
  if (en && typeof en === 'object') {
    if (!es || typeof es !== 'object' || Array.isArray(es)) return [`${where}: expected an object`];
    const problems = [];
    for (const k of Object.keys(es)) {
      if (!Object.hasOwn(en, k)) problems.push(`${where}.${k}: not in the English lesson`);
      else if (!hasStrings(en[k], k)) problems.push(`${where}.${k}: data, never translated`);
    }
    for (const [k, v] of Object.entries(en)) {
      if (hasStrings(v, k)) problems.push(...mirrorProblems(v, es[k], `${where}.${k}`, k));
    }
    return problems;
  }
  return key ? [] : [];
}

function lessonVolumeProblems(volume, table) {
  const topics = TOPIC_CONTENT_VOLUMES[volume] || [];
  if (!table || typeof table !== 'object') return [`LESSONS_ES_PHASE_${volume} is not exported`];
  const problems = [];
  for (const topic of Object.keys(table)) if (!topics.includes(topic)) problems.push(`${topic}: not a phase ${volume} topic`);
  for (const topic of topics) {
    if (!table[topic]) { problems.push(`${topic}: missing`); continue; }
    problems.push(...mirrorProblems(getLessonContent(lessonIdForTopic(topic)), table[topic], topic));
  }
  return problems;
}

function questionPhase(question) {
  if (PLACEMENT_QUESTIONS.some((q) => q.id === question.id)) return 1;
  for (const [courseId, bank] of Object.entries(COURSE_QUIZ_BANKS)) if (bank.some((q) => q.id === question.id)) return Number(courseId.split('-')[1]);
  for (const [phaseId, bank] of Object.entries(PHASE_EXAM_BANKS)) if (bank.some((q) => q.id === question.id)) return Number(phaseId.split('-')[1]);
  if (CAPSTONE_QUESTIONS.some((q) => q.id === question.id)) return lessonSlotForId(lessonIdForTopic(question.reviewTopic))?.phaseNumber ?? null;
  return null;
}
const ALL_GRADED = [...new Map([...PLACEMENT_QUESTIONS, ...ALL_ACADEMY_QUESTIONS].map((q) => [q.id, q])).values()];

function questionVolumeProblems(volume, table) {
  if (!table || typeof table !== 'object') return [`QUESTIONS_ES_PHASE_${volume} is not exported`];
  const expected = ALL_GRADED.filter((q) => questionPhase(q) === volume);
  const problems = [];
  const ids = new Set(expected.map((q) => q.id));
  for (const id of Object.keys(table)) if (!ids.has(id)) problems.push(`${id}: not a phase ${volume} question`);
  for (const q of expected) {
    const entry = table[q.id];
    if (!entry) { problems.push(`${q.id}: missing`); continue; }
    const allowed = new Set(['prompt', 'options', 'explanation', 'caption']);
    for (const key of Object.keys(entry)) if (!allowed.has(key)) problems.push(`${q.id}.${key}: not part of the contract`);
    problems.push(...proseProblems(q.prompt, entry.prompt, `${q.id}.prompt`));
    problems.push(...proseProblems(q.explanation, entry.explanation, `${q.id}.explanation`));
    const optionIds = q.options.map((o) => o.id);
    if (!entry.options || typeof entry.options !== 'object' || Array.isArray(entry.options)) problems.push(`${q.id}.options: expected { a, b, c, d }`);
    else {
      if (JSON.stringify(Object.keys(entry.options).sort()) !== JSON.stringify([...optionIds].sort())) problems.push(`${q.id}.options: ids differ from English`);
      for (const option of q.options) problems.push(...proseProblems(option.label, entry.options[option.id], `${q.id}.options.${option.id}`));
    }
    if (q.visual?.caption) problems.push(...proseProblems(q.visual.caption, entry.caption, `${q.id}.caption`));
    else if (entry.caption !== undefined) problems.push(`${q.id}.caption: the English question has no caption`);
  }
  return problems;
}

function loadEnglishPractice() {
  const ast = parse(read('src/components/training/academy/AcademyBeginnerPractice.jsx'), { sourceType: 'module', plugins: ['jsx'] });
  const decl = ast.program.body.filter((n) => n.type === 'VariableDeclaration').flatMap((n) => n.declarations).find((d) => d.id.name === 'PRACTICE');
  const value = (node) => {
    switch (node.type) {
      case 'StringLiteral': case 'NumericLiteral': case 'BooleanLiteral': return node.value;
      case 'ArrayExpression': return node.elements.map(value);
      case 'ObjectExpression': return Object.fromEntries(node.properties.map((p) => [p.key.name ?? p.key.value, value(p.value)]));
      case 'CallExpression': return value(node.arguments[0]);
      default: throw new Error(node.type);
    }
  };
  return value(decl.init);
}
const ENGLISH_PRACTICE = loadEnglishPractice();

function practiceVolumeProblems(volume, table) {
  if (!table || typeof table !== 'object') return [`PRACTICE_ES_PHASE_${volume} is not exported`];
  const topics = BEGINNER_PRACTICE_TOPICS.filter((topic) => (TOPIC_CONTENT_VOLUMES[volume] || []).includes(topic));
  const problems = [];
  for (const topic of Object.keys(table)) if (!topics.includes(topic)) problems.push(`${topic}: no phase ${volume} practice sequence`);
  for (const topic of topics) {
    if (!table[topic]) problems.push(`${topic}: missing`);
    else problems.push(...mirrorProblems(ENGLISH_PRACTICE[topic], table[topic], topic));
  }
  return problems;
}

const KINDS = {
  lessons: { exportName: (n) => `LESSONS_ES_PHASE_${n}`, check: lessonVolumeProblems },
  questions: { exportName: (n) => `QUESTIONS_ES_PHASE_${n}`, check: questionVolumeProblems },
  practice: { exportName: (n) => `PRACTICE_ES_PHASE_${n}`, check: practiceVolumeProblems },
};

test('the contract checks reject each kind of broken translation (validator self-test)', () => {
  const topic = 'meet-the-cards';
  const volume1 = Object.fromEntries(TOPIC_CONTENT_VOLUMES[1].map((t) => [t, stretched(getLessonContent(lessonIdForTopic(t)))]));
  // A faithful synthetic translation needs only its strings: strip data keys.
  const stripData = (value, key = '') => {
    if (Array.isArray(value)) return hasStrings(value, key) ? value.map((v) => stripData(v)) : undefined;
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([k, v]) => hasStrings(v, k)).map(([k, v]) => [k, stripData(v, k)]));
    }
    return value;
  };
  const good = Object.fromEntries(Object.entries(volume1).map(([t, l]) => [t, stripData(l)]));
  assert.deepEqual(lessonVolumeProblems(1, good), []);
  const broken = clone(good);
  delete broken['spot-a-pair'];
  broken[topic].sections[0].paragraphs.pop();
  broken[topic].quickCheck.prompt = broken[topic].quickCheck.prompt.replace('A♣', 'A♠X').replace('♣', '');
  broken[topic].summary = 'Una carta — dos';
  broken[topic].quickCheck.answerIndex = 1;
  broken['read-a-hand-name'] = {};
  const problems = lessonVolumeProblems(1, broken);
  for (const pattern of [/spot-a-pair: missing/, /paragraphs: \d+ items, English has/, /quickCheck\.prompt: card/, /summary: em or en dash/,
    /quickCheck\.answerIndex: data/, /read-a-hand-name: not a phase 1 topic/]) {
    assert.ok(problems.some((p) => pattern.test(p)), `${pattern} in ${problems.slice(0, 8).join(' | ')}`);
  }

  const goodQuestions = Object.fromEntries(ALL_GRADED.filter((q) => questionPhase(q) === 1).map((q) => [q.id, {
    prompt: 'ES ' + q.prompt, explanation: 'ES ' + q.explanation,
    options: Object.fromEntries(q.options.map((o) => [o.id, 'ES ' + o.label])),
    ...(q.visual?.caption ? { caption: 'ES ' + q.visual.caption } : {}),
  }]));
  assert.ok(goodQuestions['pl-1'] && Object.keys(goodQuestions).length > 20);
  assert.deepEqual(questionVolumeProblems(1, goodQuestions), []);
  const badQuestions = clone(goodQuestions);
  badQuestions['pl-1'].options = { a: 'x', b: 'y', c: 'z' };
  badQuestions['pl-1'].correctOptionId = 'a';
  badQuestions['pl-2'].prompt = badQuestions['pl-2'].prompt.replace(/\d+/g, 'N');
  const qProblems = questionVolumeProblems(1, badQuestions);
  for (const pattern of [/pl-1\.options: ids differ/, /pl-1\.correctOptionId: not part/, /pl-2\.prompt: number/]) {
    assert.ok(qProblems.some((p) => pattern.test(p)), String(pattern));
  }
  assert.ok(questionVolumeProblems(2, goodQuestions).some((p) => /pl-1: not a phase 2 question/.test(p)));

  const goodPractice = Object.fromEntries(BEGINNER_PRACTICE_TOPICS.filter((t) => TOPIC_CONTENT_VOLUMES[1].includes(t))
    .map((t) => [t, stripData(stretched(ENGLISH_PRACTICE[t]))]));
  assert.deepEqual(practiceVolumeProblems(1, goodPractice), []);
  const badPractice = clone(goodPractice);
  badPractice['meet-the-cards'].rounds[0].options.push('extra');
  assert.ok(practiceVolumeProblems(1, badPractice).some((p) => /options: 4 items/.test(p)));
  // Every graded question belongs to exactly one phase file.
  for (const q of ALL_GRADED) assert.ok([1, 2, 3, 4, 5].includes(questionPhase(q)), q.id);
});

test('every Spanish content file in the tree honours the translators contract', async () => {
  const files = fs.existsSync(ES_DIR) ? fs.readdirSync(ES_DIR) : [];
  // All five phases are translated: 5 lesson files, 5 question files, 2 practice files.
  assert.ok(files.filter((f) => /\.phase[1-5]\.es\.mjs$/.test(f)).length >= 12, `expected the 12 Spanish volumes, found ${files.length} files`);
  let checked = 0;
  for (const file of files) {
    const match = /^(lessons|questions|practice)\.phase([1-5])\.es\.mjs$/.exec(file);
    if (!match) continue;
    const [, kind, n] = match;
    const volume = Number(n);
    if (kind === 'practice') assert.ok([1, 3].includes(volume), `${file}: practice exists only for phases 1 and 3`);
    const mod = await import(pathToFileURL(path.join(ES_DIR, file)).href);
    const table = mod[KINDS[kind].exportName(volume)];
    const problems = KINDS[kind].check(volume, table);
    assert.deepEqual(problems.slice(0, 25), [], `${file} has ${problems.length} contract problems`);
    checked += 1;
  }
  // Recorded so a run shows how many volumes were checked.
  assert.ok(checked >= 0);
});

// ─── 4. Loader ──────────────────────────────────────────────────────────────

test('Spanish volumes load lazily, per volume, and a missing file reads as English', async () => {
  const calls = [];
  const loader = createSpanishLoader(async (kind, volume) => {
    calls.push(`${kind}:${volume}`);
    if (kind === 'lessons' && volume === 1) return { LESSONS_ES_PHASE_1: LESSON_FIXTURE };
    if (kind === 'questions' && volume === 1) return { QUESTIONS_ES_PHASE_1: QUESTION_FIXTURE };
    if (kind === 'practice' && volume === 1) return { PRACTICE_ES_PHASE_1: PRACTICE_FIXTURE };
    if (kind === 'reader') return { READER_EXTRAS_ES };
    throw new Error('Cannot find module');
  });
  const phase1 = await loader.lessonsForPhase('phase-1');
  assert.deepEqual(calls.sort(), ['lessons:1', 'reader:0']);
  assert.equal(phase1['spot-a-pair'].lesson, LESSON_FIXTURE['spot-a-pair']);
  assert.equal(phase1['meet-the-cards'].reader, READER_EXTRAS_ES['meet-the-cards']);
  assert.equal(Object.keys(phase1).every((t) => TOPIC_CONTENT_VOLUMES[1].includes(t)), true);
  await loader.lessonsForPhase('phase-1');
  assert.equal(calls.filter((c) => c === 'lessons:1').length, 1, 'a volume loads once');
  const phase2 = await loader.lessonsForPhase('phase-2');
  assert.ok(Object.values(phase2).every((entry) => !entry.lesson), 'a missing volume has no lesson text');
  const questions = await loader.allQuestions();
  assert.equal(questions['pl-1'], QUESTION_FIXTURE['pl-1']);
  assert.equal(await loader.practiceForTopic('meet-the-cards'), PRACTICE_FIXTURE['meet-the-cards']);
  assert.equal(await loader.practiceForTopic('read-a-starting-hand-chart'), null);
  assert.equal(await loader.practiceForTopic('no-such-topic'), null);
});

// ─── 5. APIs ────────────────────────────────────────────────────────────────

function loadApi(relPath) {
  const absPath = path.join(ROOT, relPath);
  const transpiled = ts.transpileModule(read(relPath), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  }, fileName: absPath }).outputText;
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier.includes('curriculum')) return curriculumMod;
    if (specifier.includes('questionBank.server')) return questionBankMod;
    if (specifier.includes('academyEngine.server')) return academyEngineMod;
    if (specifier.includes('readerCheckpoint.server')) return readerCheckpointMod;
    if (specifier.includes('recentStudyFocus')) return recentStudyFocusMod;
    if (specifier.includes('assessmentAttempt.server')) return assessmentAttemptMod;
    if (specifier.includes('academyRewardLedger.server')) return rewardLedgerMod;
    if (specifier.endsWith('/assessmentSummary.mjs')) return createRequire(absPath)(specifier);
    if (specifier === './progress' || specifier === './progress.js') return { loadAcademyProgressSnapshot: async () => ({}) };
    if (specifier.includes('es/assessmentLanguage')) throw new Error('the Spanish kit must be injected in tests');
    // Tests pass deps.supabase; the caller-token client is never built here.
    if (specifier.includes('server/callerSupabase')) return { callerSupabase: () => { throw new Error('unmocked caller client'); } };
    if (specifier.includes('supabaseServerClient')) return { createClient: () => null };
    if (specifier.includes('serverAuth')) return { getServerUserWithFallback: async () => ({ user: null, error: new Error('unmocked') }) };
    if (specifier.includes('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
    if (specifier.includes('trainingApiUtils')) return { withTiming: () => {}, withTrainingQueryTimeout: (p) => p };
    if (specifier.includes('apiErrorHandler')) return { reportApiError: () => {} };
    if (specifier.includes('awardGuard')) return { safeAward: async () => ({ ok: false, data: null }) };
    return require(specifier);
  };
  new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

const { createAcademyAssessmentHandler } = loadApi('pages/api/training/academy/assessment.js');
const { createAcademyGradeHandler } = loadApi('pages/api/training/academy/grade.js');

function makeRes() {
  return { statusCode: 200, body: null, setHeader() {}, status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; } };
}

// Minimal in-memory Supabase for the placement path.
function createDb(uid) {
  const state = {
    academy_enrollments: [{ user_id: uid, current_phase: 1, current_day: 1, highest_unlocked_phase: 1, goal_track: 'live_cash',
      streak_days: 0, best_streak_days: 0, streak_shields: 1, last_activity_date: null }],
    academy_assessment_attempts: [], academy_review_queue: [], academy_milestones: [], academy_lesson_progress: [],
  };
  let nextId = 1;
  const from = (table) => {
    state[table] ||= [];
    const rows = state[table];
    const filters = [];
    let action = 'select', payload = null, limit = null;
    const run = async (single) => {
      if (action === 'insert' || action === 'upsert') {
        const items = (Array.isArray(payload) ? payload : [payload]).map((item) => ({ id: item.id || `${table}-${nextId++}`, ...item }));
        rows.push(...items);
        return { data: single ? items[0] : items, error: null };
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (action === 'update') { matched.forEach((r) => Object.assign(r, payload)); return { data: single ? matched[0] ?? null : matched, error: null }; }
      const out = (limit === null ? matched : matched.slice(0, limit)).map((r) => ({ ...r }));
      return { data: single ? out[0] ?? null : out, error: null };
    };
    const b = {
      select() { return b; }, insert(p) { action = 'insert'; payload = p; return b; },
      upsert(p) { action = 'upsert'; payload = p; return b; }, update(p) { action = 'update'; payload = p; return b; },
      eq(c, v) { filters.push((r) => r[c] === v); return b; }, neq(c, v) { filters.push((r) => r[c] !== v); return b; },
      is(c, v) { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return b; },
      lte() { return b; }, gt() { return b; }, lt() { return b; }, in() { return b; }, order() { return b; },
      limit(n) { limit = n; return b; }, maybeSingle() { return run(true); },
      then(ok, fail) { return run(false).then(ok, fail); },
    };
    return b;
  };
  return { state, from, rpc: async () => ({ data: true, error: null }) };
}

const SPANISH_KIT = {
  academyAssessmentTitle,
  loadSpanishQuestions: async () => QUESTION_FIXTURE,
  localizeSanitizedQuestions,
  localizeGradedPayload,
};

function apiDeps(uid, db) {
  return { supabase: db, rateLimitFn: () => true, serviceRoleConfigured: true, courseLanguageKit: SPANISH_KIT,
    getUser: async () => ({ user: { id: uid }, error: null }), loadProgressSnapshotFn: async () => ({ userId: uid }),
    safeAwardFn: async () => ({ ok: true, data: { awarded: 0, reason: 'ok' } }) };
}

test('the assessment API serves Spanish prompts and options blind, and English by default', async () => {
  const uid = '00000000-0000-4000-8000-0000000000e5';
  const handler = createAcademyAssessmentHandler(apiDeps(uid, createDb(uid)));
  const get = async (query) => {
    const res = makeRes();
    await handler({ method: 'GET', headers: { authorization: 'Bearer t' }, query }, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    return res.body;
  };
  const english = await get({ type: 'placement', targetId: 'placement' });
  const spanish = await get({ type: 'placement', targetId: 'placement', lang: 'es' });
  assert.equal(english.lang, 'en');
  assert.equal(spanish.lang, 'es');
  assert.equal(spanish.questions.length, english.questions.length);
  const enPl1 = english.questions.find((q) => q.id === 'pl-1');
  const esPl1 = spanish.questions.find((q) => q.id === 'pl-1');
  assert.equal(enPl1.prompt, PLACEMENT_QUESTIONS[0].prompt);
  assert.equal(esPl1.prompt, QUESTION_FIXTURE['pl-1'].prompt);
  assert.equal(esPl1.versionId, enPl1.versionId);
  assert.deepEqual(esPl1.options.map((o) => o.id), enPl1.options.map((o) => o.id), 'same option order for the learner');
  for (const option of esPl1.options) assert.equal(option.label, QUESTION_FIXTURE['pl-1'].options[option.id]);
  for (const q of spanish.questions.filter((item) => !QUESTION_FIXTURE[item.id])) {
    assert.deepEqual(q, english.questions.find((e) => e.id === q.id), `${q.id} falls back to English`);
  }
  assert.equal(spanish.title, 'Diagnóstico Inicial De 60 Segundos');
  const wire = JSON.stringify(spanish);
  assert.doesNotMatch(wire, /correctOptionId|"explanation"|"caption"/, 'no answer key, explanation or caption before grading');
  assert.ok(!wire.includes(QUESTION_FIXTURE['pl-1'].explanation));
  assert.ok(!wire.includes(QUESTION_FIXTURE['pl-1'].caption));
  // Unknown languages read English.
  assert.deepEqual((await get({ type: 'placement', targetId: 'placement', lang: 'fr' })).questions, english.questions);
});

test('the grade API grades by option id and returns Spanish explanations only when asked', async () => {
  const uid = '00000000-0000-4000-8000-0000000000e6';
  const answers = PLACEMENT_QUESTIONS.map((q) => ({ questionId: q.id, selectedOptionId: q.correctOptionId }));
  const grade = async (lang) => {
    const db = createDb(uid);
    const handler = createAcademyGradeHandler(apiDeps(uid, db));
    const res = makeRes();
    await handler({ method: 'POST', headers: { authorization: 'Bearer t' },
      body: { assessmentType: 'placement', targetId: 'placement', answers, ...(lang ? { lang } : {}) } }, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    return { body: res.body, db };
  };
  const english = await grade();
  const spanish = await grade('es');
  assert.equal(spanish.body.graded.correctCount, english.body.graded.correctCount);
  assert.equal(spanish.body.graded.scorePct, english.body.graded.scorePct);
  const enResult = english.body.graded.results.find((r) => r.questionId === 'pl-1');
  const esResult = spanish.body.graded.results.find((r) => r.questionId === 'pl-1');
  assert.equal(enResult.explanation, PLACEMENT_QUESTIONS[0].explanation);
  assert.equal(esResult.explanation, QUESTION_FIXTURE['pl-1'].explanation);
  assert.equal(esResult.visual.caption, QUESTION_FIXTURE['pl-1'].caption);
  assert.equal(esResult.prompt, QUESTION_FIXTURE['pl-1'].prompt);
  assert.equal(esResult.correctOptionId, enResult.correctOptionId);
  assert.equal(esResult.isCorrect, enResult.isCorrect);
  const pl3 = spanish.body.graded.results.find((r) => r.questionId === 'pl-3');
  assert.deepEqual(pl3, english.body.graded.results.find((r) => r.questionId === 'pl-3'), 'untranslated results stay English');
  // The stored attempt keeps the English text.
  const stored = spanish.db.state.academy_assessment_attempts[0].submitted_answers.find((a) => a.questionId === 'pl-1');
  assert.equal(stored.explanation, PLACEMENT_QUESTIONS[0].explanation);
  assert.equal(stored.prompt, PLACEMENT_QUESTIONS[0].prompt);
});

// ─── 6. Preference, toggle and wiring ───────────────────────────────────────

test('the course language preference is separate from the glossary language and defaults to English', async () => {
  const store = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  try {
    const prefs = await import('../src/lib/academy/academyPrefs.js');
    assert.equal(prefs.DEFAULT_ACADEMY_PREFS.courseLang, 'en');
    assert.equal(prefs.loadAcademyPrefs().courseLang, 'en');
    assert.equal(prefs.saveAcademyPrefs({ courseLang: 'es' }).courseLang, 'es');
    assert.equal(prefs.loadAcademyPrefs().courseLang, 'es');
    assert.equal(prefs.loadAcademyPrefs().lingoLang, 'en', 'the glossary language does not follow');
    assert.equal(prefs.saveAcademyPrefs({ courseLang: 'pt' }).courseLang, 'es', 'only English and Spanish are course languages');
    assert.equal(prefs.saveAcademyPrefs({ lingoLang: 'pt' }).courseLang, 'es');
    assert.equal(JSON.parse(store.get(prefs.ACADEMY_PREFS_KEY)).courseLang, 'es', 'persisted on the device (and synced with prefs)');
    assert.equal(prefs.resolveCourseLang('en', { courseLang: 'es' }), 'en', 'an explicit ?lang wins');
    assert.equal(prefs.resolveCourseLang(['es'], { courseLang: 'en' }), 'es');
    assert.equal(prefs.resolveCourseLang('xx', { courseLang: 'es' }), 'es');
    assert.equal(prefs.resolveCourseLang(undefined, {}), 'en');
  } finally {
    if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous;
  }
});

test('interface text exists in both languages and English keeps the original words', () => {
  const { en, es } = ACADEMY_UI_TEXT;
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort());
  for (const [key, value] of Object.entries(es)) {
    const sample = typeof value === 'function' ? value(1, 2, 3, 4) : value;
    if (typeof sample === 'string') {
      assert.ok(sample.trim(), key);
      assert.doesNotMatch(sample, /[–—]/, key);
    }
  }
  // The English words other tests and players already know.
  assert.equal(en.correct, 'Correct');
  assert.equal(en.notThisOne, 'Not This One');
  assert.equal(en.correctLead, 'Correct. ');
  assert.equal(en.notQuite, 'Not Quite. ');
  assert.equal(en.lessonPages, 'Lesson pages');
  assert.equal(en.previousPage, 'Previous Page');
  assert.equal(en.previousLesson, 'Previous Lesson');
  assert.equal(en.nextFinish, 'Next, Finish This Lesson');
  assert.equal(en.nextPage, 'Next Page');
  assert.equal(en.previousQuestion, 'Previous Question');
  assert.equal(en.nextQuestion, 'Next Question');
  assert.equal(en.assessmentPages, 'Assessment pages');
  assert.equal(en.previous, 'Previous');
  assert.equal(en.next, 'Next');
  assert.equal(en.rank, 'Rank');
  assert.equal(en.suit, 'Suit');
  assert.equal(en.listenLesson, 'Listen To Lesson');
  assert.equal(en.exampleCounter(1, 3), 'Example 1 Of 3');
  assert.match(en.practiceComplete, /^Practice Complete/);
  assert.equal(en.lessonCounter(4, 100, 2, 9), 'Lesson 4 Of 100 · Page 2 Of 9');
  assert.equal(es.lessonCounter(4, 100, 2, 9), 'Lección 4 De 100 · Página 2 De 9');
  assert.equal(en.lessonCounter(58, 100, 2, 9, '3.4.3'), 'Lesson 3.4.3 · 58 Of 100 · Page 2 Of 9');
  assert.equal(es.lessonCounter(58, 100, 2, 9, '3.4.3'), 'Lección 3.4.3 · 58 De 100 · Página 2 De 9');
  assert.equal(academyUi('es'), es);
  assert.equal(academyUi('pt'), en);
});

test('the language toggle renders English and Español and reports the choice', async () => {
  const absPath = path.join(ROOT, 'src/components/training/academy/AcademyCourseLanguageToggle.jsx');
  const { outputText } = ts.transpileModule(read('src/components/training/academy/AcademyCourseLanguageToggle.jsx'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: absPath,
  });
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier.endsWith('.module.css')) return new Proxy({}, { get: (_t, key) => String(key) });
    if (specifier === 'lucide-react') return { Languages: () => null };
    if (specifier.includes('readerUi.mjs')) return { academyUi };
    return require(specifier);
  };
  new vm.Script(`(function(exports, require, module) {\n${outputText}\n})`, { filename: absPath })
    .runInThisContext()(mod.exports, localRequire, mod);
  const Toggle = mod.exports.default;
  const html = renderToStaticMarkup(React.createElement(Toggle, { lang: 'es', onChange: () => {} }));
  assert.match(html, /role="group" aria-label="Idioma Del Curso"/);
  assert.match(html, /<button[^>]*lang="en"[^>]*aria-pressed="false"[^>]*>English<\/button>/);
  assert.match(html, /<button[^>]*lang="es"[^>]*aria-pressed="true"[^>]*>Español<\/button>/);
  const englishHtml = renderToStaticMarkup(React.createElement(Toggle, { lang: 'en' }));
  assert.match(englishHtml, /aria-label="Course Language"/);
  assert.match(englishHtml, /lang="en"[^>]*aria-pressed="true"/);
  // The click handler reports only a change of language.
  const seen = [];
  const element = Toggle({ lang: 'en', onChange: (code) => seen.push(code) });
  const buttons = React.Children.toArray(element.props.children).filter((child) => child.type === 'button');
  buttons[0].props.onClick();
  buttons[1].props.onClick();
  assert.deepEqual(seen, ['es']);
});

test('the reader, course page, exam runner and APIs are wired to the course language', () => {
  const header = read('src/components/training/academy/AcademyReaderHeader.jsx');
  assert.match(header, /typeof onCourseLangChange === 'function' && <div className=\{styles\.language\}>\s*<AcademyCourseLanguageToggle lang=\{courseLang\} onChange=\{onCourseLangChange\} \/>/);
  const course = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(course, /const \[courseLang, setCourseLang\] = useCourseLanguage\(router\)/);
  assert.match(course, /<AcademyReaderHeader courseReference=\{courseReference\} courseLang=\{courseLang\} onCourseLangChange=\{setCourseLang\}>/);
  assert.match(course, /const lessonContent = lessonForCourseLang\(englishLessonContent, courseLang, spanishByTopic\)/);
  assert.match(course, /lesson=\{lessonContent\}\s*lang=\{courseLang\}/);
  assert.match(course, /getServerSideProps\(\{ params, res, query \}\)/);
  assert.match(course, /loadSpanishLessonsForPhase\(phase\.id\)/);
  const canvas = read('src/components/training/academy/LessonCanvas.jsx');
  assert.match(canvas, /<AcademyBeginnerPractice lessonId=\{lessonId\} lang=\{courseLang\} \/>/);
  assert.match(canvas, /utterance\.lang = /);
  const exam = read('pages/hub/training/academy/exam/[examId].js');
  assert.match(exam, /<AcademyReaderHeader courseLang=\{courseLang\} onCourseLangChange=\{setCourseLang\}>/);
  // English requests stay byte-identical to before: lang is sent only for Spanish.
  assert.match(exam, /assessment\?type=\$\{resolved\.type\}&targetId=\$\{resolved\.targetId\}\$\{courseLangRef\.current === 'es' \? '&lang=es' : ''\}/);
  assert.match(exam, /submissionId: assessment\.submissionId,\s*\.\.\.\(courseLang === 'es' \? \{ lang: 'es' \} : \{\}\),/);
  assert.match(exam, /restoreRecordedPass: true,\s*\.\.\.\(courseLangRef\.current === 'es' \? \{ lang: 'es' \} : \{\}\) \}/);
  assert.doesNotMatch(exam, /lang: courseLang(?:Ref\.current)?[,\s}]/);
  // A language switch resumes the same attempt and swaps only the text (examRequestGuard.mjs).
  assert.match(exam, /applyLanguageSwitch\(current, data, \{ accountId: assessmentOwner, language: courseLang \}\) \|\| current/);
  assert.match(read('src/lib/academy/examRequestGuard.mjs'), /questions: relabelQuestions\(current\.questions, fetched\.questions\)/);
  const hook = read('src/lib/academy/useCourseLanguage.js');
  assert.match(hook, /resolveCourseLang\(query, prefs\)/);
  assert.match(hook, /syncAcademyExtendedState\(\{ prefs: nextPrefs \}/);
  // English readers never load Spanish text: only lazy, template-literal imports.
  const loader = read('src/content/academy/es/loadSpanish.mjs');
  assert.doesNotMatch(loader, /^import .*\.es\.mjs/m);
  for (const api of ['pages/api/training/academy/assessment.js', 'pages/api/training/academy/grade.js']) {
    const src = read(api);
    assert.doesNotMatch(src, /^import .*\/es\//m, `${api} loads Spanish only for lang=es`);
    assert.match(src, /import\('\.\.\/\.\.\/\.\.\/\.\.\/src\/content\/academy\/es\/assessmentLanguage\.mjs'\)/);
  }
  assert.equal(topicForLessonId('lesson-1-1-1'), 'meet-the-cards');
});

test('course navigation matches every Spanish lesson and names every assessment', async () => {
  const catalog = await Promise.all([1, 2, 3, 4, 5].map(async volume => {
    const mod = await import(`../src/content/academy/es/lessons.phase${volume}.es.mjs`);
    return mod[`LESSONS_ES_PHASE_${volume}`];
  }));
  const lessons = Object.assign({}, ...catalog);
  for (const phase of curriculumMod.ACADEMY_PHASES) {
    assert.notEqual(academyNavigationTitle('es', phase.id, phase.title), phase.title);
    assert.notEqual(academyAssessmentTitle('es', 'phase_exam', phase.id, phase.examTitle), phase.examTitle);
    for (const course of phase.courses) {
      const title = academyNavigationTitle('es', course.id, course.title);
      assert.notEqual(title, course.title);
      for (const kind of ['course_quiz', 'course_testout']) {
        const translated = academyAssessmentTitle('es', kind, course.id, 'English');
        assert.ok(translated.includes(course.number) && translated.endsWith(title), translated);
      }
      for (const lesson of course.lessons) {
        assert.equal(academyNavigationTitle('es', lesson.id, lesson.title), lessons[topicForLessonId(lesson.id)].headline);
        assert.equal(academyNavigationTitle('en', lesson.id, lesson.title), lesson.title);
      }
    }
  }
  assert.equal(academyAssessmentTitle('es', 'warmup', 'mistake-vault', ''), 'Repaso De Errores En Dos Minutos');
  assert.equal(academyAssessmentTitle('es', 'capstone', 'capstone', ''), 'Examen Final De Graduación Del Día 30');
});

test('first-deal narration names all Spanish cards, with both code and symbol suits', async () => {
  const { cardAccessibleName } = await import('../src/components/training/academy/cardAccessibleName.mjs');
  const suits = new Map([['s','picas'], ['h','corazones'], ['c','tréboles'], ['d','diamantes']]);
  for (const rank of '23456789TJQKA') {
    for (const [suit, name] of suits) {
      assert.ok(cardAccessibleName(rank, suit, 'es').endsWith(' de ' + name));
    }
  }
  assert.equal(cardAccessibleName('Q♠', undefined, 'es'), 'reina de picas');
  assert.equal(cardAccessibleName('10♦', undefined, 'es'), 'diez de diamantes');
});

test('the Spanish placement and warm-up screens request and submit in the selected language', async () => {
  const React = require('react');
  const renderer = require('react-test-renderer');
  const previousWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  try {
    for (const type of ['placement', 'warmup']) {
      const component = type === 'placement' ? 'PlacementQuizModal' : 'MistakeVaultWarmup';
      const pathToComponent = path.join(ROOT, 'src/components/training/academy', component + '.jsx');
      const source = fs.readFileSync(pathToComponent, 'utf8');
      const js = ts.transpileModule(source, { fileName: pathToComponent, compilerOptions: {
        module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
      } }).outputText;
      const calls = [];
      const fetch = async (url, init) => {
        calls.push({ url, body: init?.body && JSON.parse(init.body) });
        const graded = { correctCount: 1, totalCount: 1, scorePct: 100, results: [{
          questionId: 'pl-1', isCorrect: true, explanation: 'Una pareja gana.', prompt: '¿Qué mano gana?',
        }] };
        return { ok: true, status: 200, json: async () => init?.body ? { success: true, graded } : {
          success: true, questions: [{ id: 'pl-1', prompt: '¿Qué mano gana?', options: [{ id: 'a', label: 'Una pareja' }] }],
        } };
      };
      const noop = () => null;
      const module = { exports: {} };
      const fromComponent = createRequire(pathToComponent);
      function localRequire(id) {
        if (id.endsWith('.mjs')) return fromComponent(id);
        if (id.endsWith('curriculum')) return curriculumMod;
        if (id.endsWith('/academyPrefs')) return { useAcademyPrefs: () => [{}] };
        if (id.endsWith('/authUtils')) return { getAuthUser: () => ({ id: 'learner' }), getAccessToken: () => 'token', authedFetch: fetch };
        if (id.endsWith('/academyTelemetry')) return { recordAcademyFunnelEvent: noop };
        if (id.endsWith('/trainingSounds')) return { trainingSounds: { play: noop } };
        if (id.endsWith('/useHaptics')) return { useHaptics: () => noop };
        if (id.endsWith('.css')) return {};
        if (id === './AcademySpotReport') return { AcademySpotHelp: noop };
        if (id.startsWith('./Academy')) return { __esModule: true, default: noop, ACADEMY_VISUALLY_HIDDEN: {} };
        return fromComponent(id);
      }
      new vm.Script(`(function(exports, require, module) {\n${js}\n})`, { filename: pathToComponent })
        .runInThisContext()(module.exports, localRequire, module);
      let view;
      await renderer.act(async () => {
        view = renderer.create(React.createElement(module.exports.default, type === 'placement'
          ? { isOpen: true, userId: 'learner', lang: 'es', courseOrder: { canReadLesson: () => false } }
          : { dueCount: 1, lang: 'es' }));
      });
      try {
        if (type === 'warmup') {
          assert.match(JSON.stringify(view.toJSON()), /Iniciar Repaso De Dos Minutos/);
          await renderer.act(() => view.root.findByType('button').props.onClick());
        }
        assert.equal(new URL(calls[0].url, 'https://example.test').searchParams.get('lang'), 'es');
        assert.match(JSON.stringify(view.toJSON()), /¿Qué mano gana\?/);
        const answer = view.root.findAll(node => node.type === 'button' && node.props['aria-pressed'] === false)[0];
        await renderer.act(() => answer.props.onClick());
        const submit = view.root.findAllByType('button').find(node => type === 'placement'
          ? node.props['aria-label'] === 'Siguiente, Enviar Diagnóstico'
          : node.children.includes('Calificar El Repaso Y Actualizar Las Cajas'));
        assert.ok(submit && !submit.props.disabled);
        await renderer.act(async () => { await submit.props.onClick(); });
        assert.deepEqual(calls.at(-1).body.answers, [{ questionId: 'pl-1', selectedOptionId: 'a' }]);
        assert.equal(calls.at(-1).body.lang, 'es');
        assert.match(JSON.stringify(view.toJSON()), type === 'placement' ? /Resultados De Los Seis Temas/ : /Repaso Finalizado/);
      } finally { await renderer.act(() => view.unmount()); }
    }
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});


test('the course and exam first-load bundles do not import the Spanish navigation index eagerly', () => {
  const reader = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  const exam = read('pages/hub/training/academy/exam/[examId].js');
  for (const page of [reader, exam]) assert.doesNotMatch(page, /^import .*es\/navigation\.mjs/m);
  assert.match(reader, /spanishByTopic\[topicForLessonId\(meta.id\)\]\?\.lesson\?\.headline/);
  assert.match(exam, /if \(!gradedPayload \|\| courseLang !== 'es' \|\| reviewTitles\)/);
  assert.match(exam, /import\('.*es\/navigation\.mjs'\)/);
});

test('completed lesson tools and the course lab load outside the initial reading bundle', () => {
  const canvas = fs.readFileSync(path.join(ROOT, 'src/components/training/academy/LessonCanvas.jsx'), 'utf8');
  const page = fs.readFileSync(path.join(ROOT, 'pages/hub/training/academy/[phaseId]/[courseId].js'), 'utf8');
  for (const name of ['AcademyWorkedExample', 'AcademyFirstHand']) {
    assert.ok(canvas.includes("dynamic(() => import('./" + name + "'))"), name);
    assert.ok(!canvas.includes('import ' + name + ' from'), name);
  }
  assert.match(page, /const LabDispatcher = dynamic\(\(\) => import\(.*?labs\/LabDispatcher/);
  assert.doesNotMatch(page, /import LabDispatcher from/);
});
