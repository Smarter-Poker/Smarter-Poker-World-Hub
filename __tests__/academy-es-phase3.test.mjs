/**
 * SPANISH POKER ACADEMY, PHASE 3 PARITY (2026-12-09)
 *
 * src/content/academy/es/*.phase3.es.mjs carry the Spanish text for the 20
 * Phase 3 lessons (with transfer examples), the Phase 3 beginner practice
 * sequences and every graded question that reviews a Phase 3 lesson. This
 * test keeps them structurally identical to the English they translate:
 * every topic and question present, the same keys, the same array lengths,
 * non-empty strings, the same numbers in every string, card codes and range
 * shorthand preserved, and no em or en dashes, emoji or "bot".
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { lessonSlotsForPhase } from '../src/content/academy/lessonRegistry.mjs';
import {
  CAPSTONE_QUESTIONS,
  COURSE_QUIZ_BANKS,
  PHASE_EXAM_BANKS,
} from '../src/content/academy/questionBank.server.js';
import { LESSONS_ES_PHASE_3 } from '../src/content/academy/es/lessons.phase3.es.mjs';
import { QUESTIONS_ES_PHASE_3 } from '../src/content/academy/es/questions.phase3.es.mjs';
import { PRACTICE_ES_PHASE_3 } from '../src/content/academy/es/practice.phase3.es.mjs';

const SLOTS = lessonSlotsForPhase('phase-3');
const TOPICS = SLOTS.map((slot) => slot.topic);
const TOPIC_SET = new Set(TOPICS);

// Keys that hold data, not prose: they stay in the English module only.
const DATA_KEYS = new Set(['id', 'phaseNumber', 'durationMin', 'lingoSlugs', 'cards', 'seats', 'active', 'answerIndex', 'answer', 'visual']);

const NUMBERS = /\d+(?:[.,]\d+)?/g;
// Card codes with suit symbols (K♥, 10♣), letter-suit codes (Jc, 9h) and range
// shorthand (AKs, A7s+, 66+, QTo).
const CARD_CODES = /(?:10|[2-9TJQKA])[♠♥♦♣]|(?<![A-Za-z])(?:10|[2-9TJQKA])[shdc](?![a-z])|(?<![A-Za-z])[2-9TJQKA]{2}[so]?\+?(?![A-Za-z])/g;
// Card suit symbols are pictographic too, and lessons use them on purpose.
const EMOJI = /(?![♠♥♦♣])\p{Extended_Pictographic}/u;
// Letter-aware boundaries, so the Spanish "botón" (button) is not a bot.
const BOT_WORD = /(?<!\p{L})bots?(?!\p{L})/iu;

const sorted = (text, re) => (text.match(re) || []).sort();

function cardCodesIn(english) {
  // A sentence that opens with "As" ("As action folds...") uses the English
  // word, not the ace of spades.
  return english.replace(/(^|[.!?]\s+)As\b/g, '$1  ').match(CARD_CODES) || [];
}

function checkString(en, es, where) {
  assert.equal(typeof es, 'string', `${where}: Spanish string missing`);
  assert.ok(es.trim().length > 0, `${where}: Spanish string is empty`);
  assert.notEqual(es.trim(), '', where);
  assert.deepEqual(sorted(es, NUMBERS), sorted(en, NUMBERS), `${where}: numbers differ\n  en: ${en}\n  es: ${es}`);
  const codes = cardCodesIn(en);
  for (const code of new Set(codes)) {
    const need = codes.filter((c) => c === code).length;
    const have = (es.match(CARD_CODES) || []).filter((c) => c === code).length;
    assert.ok(have >= need, `${where}: card code ${code} appears ${need}x in English and ${have}x in Spanish`);
  }
  assert.ok(!/[–—]/.test(es), `${where}: em or en dash in Spanish copy`);
  assert.ok(!EMOJI.test(es), `${where}: emoji in Spanish copy`);
  assert.ok(!BOT_WORD.test(es), `${where}: horses are never called bots`);
}

// Walks the English value and requires the Spanish value to mirror every
// translatable string, with the same keys and array lengths, and nothing extra.
function mirror(en, es, where) {
  if (typeof en === 'string') return checkString(en, es, where);
  if (Array.isArray(en)) {
    assert.ok(Array.isArray(es), `${where}: Spanish must be an array`);
    assert.equal(es.length, en.length, `${where}: array length differs`);
    en.forEach((item, i) => mirror(item, es[i], `${where}[${i}]`));
    return;
  }
  if (en && typeof en === 'object') {
    assert.ok(es && typeof es === 'object' && !Array.isArray(es), `${where}: Spanish must be an object`);
    const keys = Object.keys(en).filter((key) => !DATA_KEYS.has(key) && hasProse(en[key]));
    assert.deepEqual(Object.keys(es).sort(), [...keys].sort(), `${where}: keys differ`);
    for (const key of keys) mirror(en[key], es[key], `${where}.${key}`);
  }
}

function hasProse(value) {
  if (typeof value === 'string') return true;
  if (Array.isArray(value)) return value.some(hasProse);
  if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => !DATA_KEYS.has(k) && hasProse(v));
  return false;
}

test('every Phase 3 lesson topic has a Spanish lesson, in course order', () => {
  assert.equal(TOPICS.length, 20);
  assert.deepEqual(Object.keys(LESSONS_ES_PHASE_3), TOPICS);
});

test('Spanish lessons mirror the English lesson and transfer example string for string', () => {
  for (const slot of SLOTS) {
    const english = getLessonContent(slot.id);
    assert.ok(english, `${slot.id} English lesson`);
    assert.ok(english.transferExample, `${slot.topic} has a transfer example`);
    const spanish = LESSONS_ES_PHASE_3[slot.topic];
    mirror(english, spanish, slot.topic);
    assert.ok(spanish.transferExample.options.length >= 2, `${slot.topic} transfer options`);
    assert.equal(spanish.quickCheck.options.length, english.quickCheck.options.length, `${slot.topic} quick check`);
    assert.equal(new Set(spanish.quickCheck.options).size, spanish.quickCheck.options.length, `${slot.topic} quick check options are distinct`);
  }
});

test('the math wording keeps the exact Phase 3 rules', () => {
  const price = LESSONS_ES_PHASE_3['price-of-a-call'];
  assert.match(price.summary, /Divide las fichas que debes igualar entre el bote después de tu call/);
  assert.match(price.sections[0].paragraphs[0], /Apuesta ÷ \(Bote antes de la apuesta \+ 2 × Apuesta\)/);
  const draw = LESSONS_ES_PHASE_3['estimate-a-draw'];
  assert.match(draw.sections[0].bullets[0], /Outs × 4/);
  assert.match(draw.sections[0].bullets[1], /Outs × 2/);
  assert.match(draw.sections[0].bullets[2], /outs × 2 solo para la siguiente carta/);
  const outs = LESSONS_ES_PHASE_3['count-helpful-cards'];
  assert.match(outs.summary, /Un out es una carta no vista/);
  assert.match(outs.mythBuster.truth, /15 outs, no 17/);
  const spr = LESSONS_ES_PHASE_3['stacks-and-the-pot'];
  assert.match(spr.sections[0].paragraphs[0], /SPR = Stack efectivo ÷ Bote en el flop/);
  // Range shorthand is explained once and copied, never translated.
  const tiers = LESSONS_ES_PHASE_3['compare-starting-hands'].sections[0].paragraphs[3];
  for (const range of ['TT-88', 'AQs-ATs', 'JTs-76s', '66+', 'A7s+', 'AQ+']) assert.ok(tiers.includes(range), range);
});

function phase3Questions() {
  return [
    ...Object.entries(COURSE_QUIZ_BANKS).filter(([id]) => id.startsWith('course-3-')).flatMap(([, list]) => list),
    ...PHASE_EXAM_BANKS['phase-3'],
    ...CAPSTONE_QUESTIONS.filter((q) => TOPIC_SET.has(q.reviewTopic)),
  ];
}

test('every graded question that reviews a Phase 3 lesson has Spanish text', () => {
  const english = phase3Questions();
  assert.equal(english.length, 63);
  for (const q of english) assert.ok(TOPIC_SET.has(q.reviewTopic), `${q.id} reviews a Phase 3 topic`);
  assert.deepEqual(Object.keys(QUESTIONS_ES_PHASE_3).sort(), english.map((q) => q.id).sort());
});

test('Spanish questions mirror prompt, options, explanation and caption without moving the answer', () => {
  for (const q of phase3Questions()) {
    const es = QUESTIONS_ES_PHASE_3[q.id];
    const keys = ['prompt', 'options', 'explanation', ...(q.visual?.caption ? ['caption'] : [])];
    assert.deepEqual(Object.keys(es).sort(), keys.sort(), `${q.id} keys`);
    checkString(q.prompt, es.prompt, `${q.id}.prompt`);
    checkString(q.explanation, es.explanation, `${q.id}.explanation`);
    if (q.visual?.caption) checkString(q.visual.caption, es.caption, `${q.id}.caption`);
    assert.deepEqual(Object.keys(es.options), q.options.map((o) => o.id), `${q.id} option ids`);
    for (const option of q.options) checkString(option.label, es.options[option.id], `${q.id}.${option.id}`);
    assert.equal(new Set(Object.values(es.options)).size, q.options.length, `${q.id} options are distinct`);
    assert.ok(!('correctOptionId' in es), `${q.id} carries no answer`);
  }
});

// The English practice sequences live in a JSX component; read them as data.
function toValue(node) {
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'ArrayExpression':
      return node.elements.map(toValue);
    case 'ObjectExpression':
      return Object.fromEntries(node.properties.map((p) => [p.key.name ?? p.key.value, toValue(p.value)]));
    case 'CallExpression':
      return toValue(node.arguments[0]);
    default:
      throw new Error(`Practice data must be literal, found ${node.type}`);
  }
}

function englishPractice() {
  const file = path.join(process.cwd(), 'src/components/training/academy/AcademyBeginnerPractice.jsx');
  const ast = parse(fs.readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
  const decl = ast.program.body
    .filter((n) => n.type === 'VariableDeclaration')
    .flatMap((n) => n.declarations)
    .find((d) => d.id.name === 'PRACTICE');
  const all = toValue(decl.init);
  return Object.fromEntries(Object.entries(all).filter(([topic]) => TOPIC_SET.has(topic)));
}

test('Spanish beginner practice mirrors every Phase 3 sequence round for round', () => {
  const english = englishPractice();
  assert.equal(Object.keys(english).length, 10);
  assert.deepEqual(Object.keys(PRACTICE_ES_PHASE_3), Object.keys(english));
  for (const [topic, sequence] of Object.entries(english)) {
    const es = PRACTICE_ES_PHASE_3[topic];
    assert.deepEqual(Object.keys(es).sort(), ['rounds', 'title'], `${topic} keys`);
    checkString(sequence.title, es.title, `${topic}.title`);
    assert.equal(es.rounds.length, sequence.rounds.length, `${topic} round count`);
    sequence.rounds.forEach((round, i) => {
      const where = `${topic}.rounds[${i}]`;
      const spanish = es.rounds[i];
      assert.deepEqual(Object.keys(spanish).sort(), ['feedback', 'hint', 'options', 'prompt'], `${where} keys`);
      for (const key of ['prompt', 'hint', 'feedback']) checkString(round[key], spanish[key], `${where}.${key}`);
      assert.equal(spanish.options.length, round.options.length, `${where} option count`);
      round.options.forEach((option, j) => checkString(option, spanish.options[j], `${where}.options[${j}]`));
      // Options are React keys in the component, so they must stay distinct.
      assert.equal(new Set(spanish.options).size, spanish.options.length, `${where} options are distinct`);
    });
  }
});

test('the parity checks catch a dropped number, a lost card code and an em dash', () => {
  assert.throws(() => checkString('Call 2.5 into 6.5', 'Iguala 2.5 en el bote'), /numbers differ/);
  assert.throws(() => checkString('You hold A♠ K♠', 'Tienes as y rey'), /card code/);
  assert.throws(() => checkString('Raise 3', 'Sube 3 — ya'), /dash/);
  assert.throws(() => checkString('Raise', 'Sube contra el bot'), /bots/);
  assert.doesNotThrow(() => checkString('Button', 'Botón'));
  assert.throws(() => mirror({ bullets: ['a', 'b'] }, { bullets: ['a'] }, 'x'), /array length/);
});
