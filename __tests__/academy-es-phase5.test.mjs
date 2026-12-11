// Spanish Phase 5 lessons and graded questions mirror the English source.
// Run: node --test __tests__/academy-es-phase5.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

import { LESSON_SLOTS } from '../src/content/academy/lessonRegistry.mjs';
import { getLessonContent } from '../src/content/academy/lessonsIndex.js';
import { getTransferExample } from '../src/content/academy/transferExamples.js';
import { ALL_ACADEMY_QUESTIONS } from '../src/content/academy/questionBank.server.js';
import { LESSONS_ES_PHASE_5 } from '../src/content/academy/es/lessons.phase5.es.mjs';
import { QUESTIONS_ES_PHASE_5 } from '../src/content/academy/es/questions.phase5.es.mjs';

const PHASE5_SLOTS = LESSON_SLOTS.filter((slot) => slot.id.startsWith('lesson-5-'));
const PHASE5_QUESTIONS = ALL_ACADEMY_QUESTIONS.filter((q) => String(q.reviewLessonId).startsWith('lesson-5-'));
const DASHES = /[–—]/;
// Emoji pictographs; card suit symbols (U+2660 to U+2667) are allowed.
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2700}-\u{27BF}\u{FE0F}]/u;

// Card codes such as 'Kd' or 'As'. A code followed by an ordinary word (not
// another card code) is the English word 'As', not the ace of spades.
function cardCodes(text) {
  const out = [];
  const re = /\b([2-9TJQKA][shdc])\b(?!\s+(?![2-9TJQKA][shdc]\b)[A-Za-z])/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1]);
  return out;
}
const SUIT_CARDS = /(?:10|[2-9TJQKA])[♠♥♦♣]/g;
const numbers = (text) => text.match(/\d+(?:[.,]\d+)*/g) || [];

function assertCarriesTokens(en, es, where) {
  assert.equal(typeof es, 'string', `${where}: missing Spanish string`);
  assert.ok(es.trim().length > 0, `${where}: empty Spanish string`);
  assert.ok(!DASHES.test(es), `${where}: em or en dash`);
  assert.ok(!EMOJI.test(es), `${where}: emoji`);
  // 'botón' (button) is fine; the word 'bot' is not.
  assert.ok(!/(?<!\p{L})bots?(?!\p{L})/iu.test(es), `${where}: says bot`);
  const esNumbers = new Set(numbers(es));
  for (const n of numbers(en)) assert.ok(esNumbers.has(n), `${where}: number ${n} not preserved`);
  const esCards = cardCodes(es);
  for (const c of new Set(cardCodes(en))) {
    const need = cardCodes(en).filter((x) => x === c).length;
    assert.ok(esCards.filter((x) => x === c).length >= need, `${where}: card code ${c} not preserved`);
  }
  const esSuits = es.match(SUIT_CARDS) || [];
  for (const c of en.match(SUIT_CARDS) || []) assert.ok(esSuits.includes(c), `${where}: card ${c} not preserved`);
}

function assertStringArray(en, es, where) {
  assert.ok(Array.isArray(es), `${where}: not an array`);
  assert.equal(es.length, en.length, `${where}: length differs from English`);
  en.forEach((item, i) => assertCarriesTokens(item, es[i], `${where}[${i}]`));
}

test('every Phase 5 topic has a Spanish lesson, in course order, and nothing else', () => {
  assert.equal(PHASE5_SLOTS.length, 20);
  assert.deepEqual(Object.keys(LESSONS_ES_PHASE_5), PHASE5_SLOTS.map((slot) => slot.topic));
});

for (const slot of PHASE5_SLOTS) {
  test(`Spanish lesson mirrors English: ${slot.topic}`, () => {
    const en = getLessonContent(slot.id);
    const es = LESSONS_ES_PHASE_5[slot.topic];
    assert.ok(en && es, `${slot.topic}: lesson missing`);
    for (const key of ['headline', 'summary', 'workedExample', 'beginnerTrap', 'proTip']) {
      assertCarriesTokens(en[key], es[key], `${slot.topic}.${key}`);
    }
    assertStringArray(en.keyTakeaways, es.keyTakeaways, `${slot.topic}.keyTakeaways`);
    assertCarriesTokens(en.mythBuster.myth, es.mythBuster.myth, `${slot.topic}.mythBuster.myth`);
    assertCarriesTokens(en.mythBuster.truth, es.mythBuster.truth, `${slot.topic}.mythBuster.truth`);

    assert.equal(es.sections.length, en.sections.length, `${slot.topic}: section count`);
    en.sections.forEach((enSection, i) => {
      const esSection = es.sections[i];
      const where = `${slot.topic}.sections[${i}]`;
      for (const key of Object.keys(esSection)) {
        assert.ok(key in enSection, `${where}: key ${key} not in English`);
      }
      assertCarriesTokens(enSection.heading, esSection.heading, `${where}.heading`);
      for (const key of ['paragraphs', 'bullets']) {
        if (enSection[key]) assertStringArray(enSection[key], esSection[key], `${where}.${key}`);
      }
      if (enSection.mathBox) {
        for (const key of ['formula', 'inputs', 'result']) {
          if (typeof enSection.mathBox[key] === 'string') {
            assertCarriesTokens(enSection.mathBox[key], esSection.mathBox?.[key], `${where}.mathBox.${key}`);
          }
        }
      }
      if (enSection.tableHighlight) {
        for (const key of ['label', 'note']) {
          assertCarriesTokens(enSection.tableHighlight[key], esSection.tableHighlight?.[key], `${where}.tableHighlight.${key}`);
        }
      }
    });

    if (en.actionLinks) {
      assert.equal(es.actionLinks?.length, en.actionLinks.length, `${slot.topic}: actionLinks length`);
      en.actionLinks.forEach((link, i) => assertCarriesTokens(link.label, es.actionLinks[i].label, `${slot.topic}.actionLinks[${i}]`));
    } else {
      assert.equal(es.actionLinks, undefined, `${slot.topic}: actionLinks not in English`);
    }

    assertCarriesTokens(en.quickCheck.prompt, es.quickCheck.prompt, `${slot.topic}.quickCheck.prompt`);
    assertStringArray(en.quickCheck.options, es.quickCheck.options, `${slot.topic}.quickCheck.options`);
    assertCarriesTokens(en.quickCheck.feedback, es.quickCheck.feedback, `${slot.topic}.quickCheck.feedback`);

    const transfer = getTransferExample(slot.id);
    assert.ok(transfer, `${slot.topic}: English transfer example missing`);
    for (const key of ['prompt', 'explanation', 'retryExample']) {
      assertCarriesTokens(transfer[key], es.transferExample[key], `${slot.topic}.transferExample.${key}`);
    }
    assertStringArray(transfer.options, es.transferExample.options, `${slot.topic}.transferExample.options`);
  });
}

test('every graded question reviewed in Phase 5 has Spanish text, and nothing else', () => {
  assert.equal(PHASE5_QUESTIONS.length, 62);
  assert.deepEqual(Object.keys(QUESTIONS_ES_PHASE_5).sort(), PHASE5_QUESTIONS.map((q) => q.id).sort());
  for (const id of ['cap-q21', 'cap-q22', 'cap-q23', 'cap-q24', 'cap-q25']) {
    assert.ok(QUESTIONS_ES_PHASE_5[id], `${id}: capstone question reviewed in Phase 5 is missing`);
  }
});

for (const question of PHASE5_QUESTIONS) {
  test(`Spanish question mirrors English: ${question.id}`, () => {
    const es = QUESTIONS_ES_PHASE_5[question.id];
    assert.ok(es, `${question.id}: missing`);
    assert.deepEqual(Object.keys(es).sort(), ['explanation', 'options', 'prompt', ...(question.visual?.caption ? ['caption'] : [])].sort());
    assertCarriesTokens(question.prompt, es.prompt, `${question.id}.prompt`);
    assertCarriesTokens(question.explanation, es.explanation, `${question.id}.explanation`);
    assert.deepEqual(Object.keys(es.options), question.options.map((o) => o.id), `${question.id}: option ids`);
    for (const option of question.options) {
      assertCarriesTokens(option.label, es.options[option.id], `${question.id}.options.${option.id}`);
    }
    if (question.visual?.caption) assertCarriesTokens(question.visual.caption, es.caption, `${question.id}.caption`);
  });
}
