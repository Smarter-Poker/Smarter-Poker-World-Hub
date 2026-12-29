import test from 'node:test';
import assert from 'node:assert/strict';
import games from '../src/data/TRAINING_LIBRARY.js';
import { trainingExtraExample, extraCount } from '../src/lib/training/trainingExtraExample.mjs';
import { trainingSampleLesson } from '../src/lib/training/trainingSampleLessons.mjs';
import { trainingSampleSpanish } from '../src/lib/training/trainingSampleSpanish.mjs';

test('each lesson offers three distinct bilingual practice spots with the same answer position', () => {
  const seen = { en: new Set(), es: new Set() };
  for (const { id } of games) {
    assert.equal(extraCount(id), 3, id);
    const positions = new Set();
    for (let index = 0; index < 3; index++) {
      const english = trainingExtraExample(id, 'en', index);
      const spanish = trainingExtraExample(id, 'es', index);
      assert.equal(english.choices.indexOf(english.answer), spanish.choices.indexOf(spanish.answer));
      assert.notEqual(english.question, spanish.question);
      positions.add(english.choices.indexOf(english.answer));
      for (const [lang, sample, original] of [
        ['en', english, trainingSampleLesson(id)], ['es', spanish, trainingSampleSpanish(id)],
      ]) {
        assert.equal(sample.principle, original.principle);
        assert.notDeepEqual(sample.facts, original.facts);
        assert.ok(!seen[lang].has(sample.facts.join('|')), id + ' ' + index);
        seen[lang].add(sample.facts.join('|'));
        assert.equal(sample.choices.length, 2);
        assert.equal(new Set(sample.choices).size, 2);
        assert.ok(sample.choices.includes(sample.answer));
        for (const value of [...sample.facts, ...sample.choices, sample.why, sample.question]) {
          assert.ok(typeof value === 'string' && value.trim());
          assert.doesNotMatch(value, /undefined|NaN|Infinity/);
        }
      }
    }
    assert.equal(positions.size, 2);
  }
  assert.equal(seen.es.size, 321);
  assert.equal(seen.en.size, 321);
});

test('unrecognized games and invalid indices do not substitute exercises', () => {
  for (const id of ['__proto__', 'constructor', '', 'unknown', null, 42]) {
    assert.equal(extraCount(id), 0);
    assert.equal(trainingExtraExample(id, 'en', 0), null);
  }
  for (const index of [3, -1, 1.5, '0', undefined, Infinity]) {
    assert.equal(trainingExtraExample('cash-001', 'es', index), null);
  }
});

test('worked numeric examples match independently checked results for each variation', () => {
  const groups = {
    cash: [
      '18 33 52', null, '20% 16.7% 14.3%', '5 18 30', '120 160 200', null,
      '8 12 16', '24 36 48', '140 150 160', '12 18 24', '100 150 200', '−12 0 −8',
      '25% 50% 75%', '20 60 120', '150% 175% 200%', '60 90 120', '114 155 191',
      '6 12 20', '8 12 16', '5 7 9', '5 7 9', null, '4/46 8/46 12/46', '80 120 160', '20% 16.7% 14.3%',
    ],
    mtt: [
      '16.7% 14.3% 12.5%', '20% 30% 40%', '20% 30% 40%', '70 90 110', '160 140 120',
      '2 3 4', '140 150 160', '4 6 8', '16 24 32', '26 39 52', '100 150 200', 'A B A',
      '60 90 120', '26.7% 32.3% 34.3%', '80 90 100', '6 9 12', '300 600 1000',
      '66.7% 75% 80%', '20% 16.7% 14.3%', '60 90 120', '220 330 440', '4 5 5',
      '120 80 40', '160 240 320', '14 16 18',
    ],
    spins: ['180 330 520', '30 45 60', '20 30 40', '60 90 120', '8 12 16', '80 120 160',
      '55% 65% 75%', '−10 +10 +30', '300 450 600', '50 70 90'],
    adv: ['20% 30% 40%', null, '45 35 25', '12 16 20', '20% 30% 40%', '0 +10 +20',
      null, '30% 35% 40%', '20% 30% 40%', '80% 70% 60%', '2 3 4', '80% 70% 60%',
      '6 3 1', '60 90 120', '42.5% 45% 47.5%', '10 20 30', '4 6 8', '20% 30% 40%',
      '4 6 8', '−20 −5 +20'],
  };
  const checks = {
    'tournament-prep': '60 40 30', 'quiz-gauntlet': '172 235 291', 'study-group': '20% 30% 40%',
    'hand-lab': '2/46 5/46 15/46', 'mixed-strategy-lab': '75% 65% 55%', 'bluff-catcher': '25% 20% 16.7%',
  };
  for (const [category, series] of Object.entries(groups)) {
    series.forEach((values, i) => {
      if (values) checks[category + '-' + String(i + 1).padStart(3, '0')] = values;
    });
  }
  for (const [id, series] of Object.entries(checks)) {
    for (const lang of ['en', 'es']) {
      const answers = [0, 1, 2].map(index => trainingExtraExample(id, lang, index).answer.replaceAll(' ', '').replace(',', '.'));
      assert.deepEqual(answers, series.split(' '), id);
    }
  }
});

test('psychology scenarios explain both sound and risky decisions in each language', () => {
  for (const { id } of games.filter(game => game.id.startsWith('psy-'))) {
    for (const lang of ['en', 'es']) {
      const items = [0, 1, 2].map(i => trainingExtraExample(id, lang, i));
      assert.equal(new Set(items.map(item => item.why)).size, 3);
      assert.deepEqual(new Set(items.map(item => item.answer)), new Set(['No', lang === 'es' ? 'Sí' : 'Yes']));
    }
  }
});
