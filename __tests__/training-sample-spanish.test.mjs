import test from 'node:test';
import assert from 'node:assert/strict';
import games from '../src/data/TRAINING_LIBRARY.js';
import { trainingSampleSpanish } from '../src/lib/training/trainingSampleSpanish.mjs';
import { trainingSampleLesson } from '../src/lib/training/trainingSampleLessons.mjs';
import { questionCardTokens } from '../src/lib/training/questionPresentation.mjs';

const numbers = text => (text.match(/[+−]?\d+(?:[.,]\d+)?%?/g) || []).map(n => n.replace(',', '.'));
const cards = text => questionCardTokens(text).flatMap(token => token.cards || []);

test('Spanish keeps every teaching example, fact, calculation, card and correct choice position', () => {
  const prompts = new Set();
  for (const { id } of games) {
    const en = trainingSampleLesson(id);
    const es = trainingSampleSpanish(id);
    assert.ok(es, id);
    assert.equal(es.facts.length, en.facts.length, id);
    assert.equal(new Set(es.facts).size, es.facts.length, id);
    assert.equal(es.choices.length, en.choices.length, id);
    assert.equal(new Set(es.choices).size, es.choices.length, id);
    assert.equal(es.choices.indexOf(es.answer), en.choices.indexOf(en.answer), id);
    assert.match(es.question, /¿.+\?$/, id);
    prompts.add(es.question);
    for (const field of ['question', 'principle', 'why']) {
      assert.ok(es[field].length > 5, id);
      assert.notEqual(es[field], en[field], id);
    }
    for (const field of ['question', 'principle', 'why', 'facts', 'choices', 'answer']) {
      const a = [en[field]].flat();
      const b = [es[field]].flat();
      assert.deepEqual(b.map(numbers), a.map(numbers), id + ' ' + field);
      assert.deepEqual(b.map(cards), a.map(cards), id + ' ' + field);
    }
    for (const item of es.choices) {
      if (!/^([+−]?\d|No$)/.test(item)) assert.equal(en.choices.includes(item), false, id);
    }
  }
  assert.equal(prompts.size, games.length);
  for (const id of ['unknown', null, '', '__proto__', 'constructor']) assert.equal(trainingSampleSpanish(id), null);
});

test('Spanish preserves fractional prices and safe pause advice', () => {
  const call = trainingSampleSpanish('cash-003');
  assert.equal(call.answer, '25%');
  assert.ok(call.choices.includes('33,3%'));
  assert.match(call.why, /200.*propio pago/);
  assert.equal(trainingSampleSpanish('mtt-014').answer, 'Un tercio');
  assert.equal(trainingSampleSpanish('mtt-018').answer, 'Dos tercios');
  assert.equal(trainingSampleSpanish('mtt-019').answer, 'Un cuarto');
  assert.equal(trainingSampleSpanish('psy-014').answer, 'Parar');
  assert.equal(trainingSampleSpanish('psy-020').answer, 'Dejar el juego');
});
