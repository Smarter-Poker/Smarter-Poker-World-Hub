import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { spanishPracticeText } from '../src/content/academy/es/inlinePractice.es.mjs';
import { PRACTICE_ES_PHASE_1 } from '../src/content/academy/es/practice.phase1.es.mjs';
import { PRACTICE_ES_PHASE_3 } from '../src/content/academy/es/practice.phase3.es.mjs';
import { TALK } from '../src/content/academy/es/phaseFinalWidgets.mjs';

test('la ciega pequeña junto al botón presupone más de dos jugadores', () => {
  const { prompt } = PRACTICE_ES_PHASE_1['find-button-and-blinds'].rounds[0];
  assert.match(prompt, /mesa de seis/i);
});

test('las probabilidades del flop incluyen el turn y el river y se redondean', () => {
  const rounds = PRACTICE_ES_PHASE_3['estimate-a-draw'].rounds;
  for (const [index, outs, digits] of [[0, 9, 0], [5, 15, 1]]) {
    const { prompt, feedback } = rounds[index];
    // Count unordered two-card runouts in which at least one card is an out.
    const pairs = n => n * (n - 1) / 2;
    const probability = (pairs(47) - pairs(47 - outs)) / pairs(47);
    assert.ok(feedback.includes((100 * probability).toFixed(digits) + '%'));
    assert.match(feedback, /redondead|aproximadamente/i);
    assert.doesNotMatch(prompt, /antes del river/i);
  }
  assert.match(rounds[5].prompt, /turn o en el river/i);
});

test('una ficha sin anuncio iguala cuando ya hay una apuesta que cubrir', () => {
  const sentence = TALK.find(s => s.id === 'live-rules').parts.map(p => p.text ?? p.label).join('');
  assert.match(sentence, /ante una apuesta[^.]+una (?:sola )?ficha[^.]+sin (?:decir|anunciar)/i);
});

test('una señal de juego emocional mantiene el singular en la frase completa', () => {
  const suffix = ' Checked. Protect Your Bankroll Today - Close The Table, Run The 60-Second Reset, And Review 2 Key Hands Calmly.';
  assert.match(spanishPracticeText('1 Tilt Trigger' + suffix), /^1 señal de juego emocional\./);
  assert.match(spanishPracticeText('2 Tilt Triggers' + suffix), /^2 señales de juego emocional\./);
});

test('retirarse no se presenta como una pérdida de valor esperado cuando igualar pierde', () => {
  const input = 'FOLD (-EV) - Your 8% Exact Equity Falls Short Of The 20% Break-Even Threshold By 12% (Needs Implied Odds To Continue).';
  assert.match(spanishPracticeText(input), /^RETIRARSE\. Igualar pierde valor\./);
});

test('English and Spanish drills agree about board timing, blinds and chip values', () => {
  const file = new URL('../src/components/training/academy/AcademyBeginnerPractice.jsx', import.meta.url);
  const literal = readFileSync(file, 'utf8').match(/const PRACTICE = Object.freeze\((\{[\s\S]*?\n\})\);/)[1];
  const practice = vm.runInNewContext('(' + literal + ')');
  assert.match(practice['find-button-and-blinds'].rounds[0].prompt, /six-player/i);
  const draws = practice['estimate-a-draw'].rounds;
  for (const i of [0, 5]) assert.match(draws[i].feedback, /about|rounded|approximately/i);
  assert.match(draws[5].prompt, /turn or (?:the )?river/i);
  for (const topic of ['count-your-chips', 'read-a-stack']) {
    for (const [index, round] of practice[topic].rounds.entries()) {
      if (!round.chips) continue;
      const amount = round.chips.reduce((sum, chip) => sum + chip.count * chip.denomination, 0);
      assert.equal(round.options[round.answer], String(amount));
      assert.equal(PRACTICE_ES_PHASE_1[topic].rounds[index].options[round.answer], String(amount));
    }
  }
});

test('the tournament slider keeps its Spanish denominations after English typography changes', () => {
  const source = readFileSync(new URL('../src/components/training/academy/AcademyInlineWidgets.jsx', import.meta.url), 'utf8');
  const labels = [...source.matchAll(/<span>((?:5|12|20|25) BB \([^)]+\))<\/span>/g)].map(match => match[1]);
  assert.deepEqual(labels.map(spanishPracticeText), [
    '5 ciegas (pocas fichas)',
    '12 ciegas (transición del ejemplo)',
    '20 ciegas (resubida all-in)',
    '25 ciegas (apertura normal)',
  ]);
});
